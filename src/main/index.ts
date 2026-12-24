/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { app, BrowserWindow, Menu, Tray, ipcMain, shell, nativeImage, dialog, protocol, screen, powerSaveBlocker, powerMonitor, Notification, safeStorage, session } from 'electron';
import type { MessageBoxOptions, ThumbarButton } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { createHash, randomUUID } from 'crypto';
import { isPathSafe } from './pathUtils';
import { validateExternalUrl, validateNavigationUrl, isFetchableApiBase, summarizeUrlForLog, scrubErrorForLog, redactUrlsInText, isOwnDocument } from './urlValidator';
import { detectHubShapedBase, MIN_SERVER_VERSION, probeServerVersion, type ServerVersionCheck } from './versionCheck';
import {
  parseDeepLinkUrl,
  extractDeepLinkUrl,
  redactDeepLinkUrl,
  requiresDeepLinkConfirmation,
  createDeepLinkDeduper
} from './deepLinkValidator';
import { getMainLocale, setMainLocale, t } from './i18n';
import { resolveLaunchBackground, sanitizeLaunchBackground } from './launchTheme';
import { restoreWindow, type RestoreBoundsProbe } from './windowRestore';
import {
  createBoundsSaver,
  isBoundsOnScreen,
  resolveBootBounds,
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  type WindowBounds
} from './windowBounds';
import { validateNotificationText, createToastThrottle, createToastBudgets } from './notificationGuard';
import { installPermissionGuard, isLoopbackHostname } from './permissionGuard';
import { devServerOrigins, PHLIX_DEV_ORIGINS_ARGV_PREFIX } from '../shared/loopback';
import { trayTooltipFor } from './trayTooltip';
import { createSecretCustody, isVaultKeyAllowed } from './secretStore';
import type { SettingsSink } from './secretStore';
import log from 'electron-log';
import Store from 'electron-store';
import { autoUpdater } from 'electron-updater';

// windows-043 (S-win-030, review ELECTRON-006): the logger is initialised
// HERE, above every other statement of this module, because the lines below
// (the GPU arms, the cold-start deep-link notice) and any throw on the way to
// app ready are module-scope log calls — and a line emitted before
// initialize() ran could miss the file transport entirely, which is exactly
// the earliest-failure evidence a boot post-mortem needs. electron-log's
// initialize() defers only its renderer-side work to app 'ready'
// (node_modules/electron-log/src/main/ElectronExternalApi.js: onAppReady), so
// calling it this early is the documented shape, not a hazard: it registers
// the hook and returns. Pinned by tests/unit/bootOrdering.test.ts.
log.initialize();

// W4.12 + M-WINDOWS-15: GPU escape hatch — BOTH arms must run at module scope.
// Electron latches the hardware-acceleration decision when the GPU machinery
// starts; a disableHardwareAcceleration() call from inside app.whenReady() is a
// silent no-op on Windows (review windows__srphp). The env var is checked here
// (it always was); the stored preference is applied immediately below where the
// store itself is constructed — still module scope, still before readiness.
if (process.env.PHLIX_DISABLE_GPU === '1') {
  log.info('[gpu] Hardware acceleration disabled by PHLIX_DISABLE_GPU=1');
  app.disableHardwareAcceleration();
}

// Window bounds persistence schema + defaults + the debounce/on-screen laws
// now live in the PURE src/main/windowBounds.ts (S-windows-24 /
// phlix-windows-019), where tests/unit/windowBounds.test.ts executes them
// under fake timers and stubbed display frames. This file keeps only the
// Electron wiring. Re-exported below for the existing import surface.
export { createBoundsSaver, isBoundsOnScreen, resolveBootBounds, DEFAULT_WIDTH, DEFAULT_HEIGHT };
export type { WindowBounds };

// Re-export validateExternalUrl for backwards compatibility
export { validateExternalUrl };

// The canonical deep-link grammar lives in src/main/deepLinkValidator.ts
// (W3 unification: this file used to re-implement it inline — that fork is
// gone). Re-exported here for the existing unit-test import surface.
export { parseDeepLinkUrl, extractDeepLinkUrl };

// W-low(a): once-guard window — the same URL arriving twice inside this
// window (double OS delivery, double notification click) is delivered once.
const DEEPLINK_DEDUPE_WINDOW_MS = 2000;
const deepLinkDeduper = createDeepLinkDeduper(DEEPLINK_DEDUPE_WINDOW_MS);

// MW-121 [review windows__exploiter 3 — card w14/L4]: flood discipline.
// Dedup only catches BYTE-IDENTICAL urls; a protocol-launch flood of
// DISTINCT links used to (a) grow the pending queue without bound and
// (b) — for invite links — park a modal question per entry, locking the
// main window on demand. Four parts (the fourth is the MW-121c fold-in), one
// mechanism per vector:
//   * MAX_PENDING_DEEPLINKS — the queue is bounded; over-cap links are
//     dropped AT THE DOOR, redacted-logged, first one surfaced once.
//   * deepLinkDeliveryGate — how many parsed links may reach the renderer
//     (and, for invites, reach a CONFIRM DIALOG — the gate sits before the
//     confirm precisely because the dialog is the attacked resource) per
//     minute. 30/min is far past human click speed; the createToastThrottle
//     idiom matches the notification surface's own bound.
//   * deepLinkDropSurface — the NEW drop classes (rate + overflow) share
//     one honest warning per minute.
//   * deepLinkRejectSurface (MW-121c) — the parse-rejection class, which
//     M-WINDOWS-15 coalesces to one dialog PER DRAIN: true inside a burst,
//     but a WARM flood arrives as one pump per link, so per-drain law alone
//     farmed one dialog per link indefinitely. Its own 30/min dialog budget
//     closes that exposure (see the const below for why not the delivery
//     gate); the per-drain coalescing and the redacted per-link log lines
//     stay exactly as M-WINDOWS-15 shipped them.
const MAX_PENDING_DEEPLINKS = 32;
const deepLinkDeliveryGate = createToastThrottle({ limit: 30, windowMs: 60_000 });
const deepLinkDropSurface = createToastThrottle({ limit: 1, windowMs: 60_000 });
// MW-121c [BANK win-.25-fold]: the parse-REJECTION dialog (M-WINDOWS-15's
// honest failure surface) sat OUTSIDE every bound. Its one-per-DRAIN
// coalescing is real, but the warm shape — a live receiver drains one pump
// per arriving link — turned "one per drain" into "one per link": a flood of
// DISTINCT malformed links farmed a warning dialog forever. It now shares the
// flood discipline through its own 30/min dialog budget, deliberately NOT the
// delivery gate: reject-surfacing must never consume a grant meant for a
// confirm-path link (the two budgets attack different resources). 30/min is
// the same well-past-human-speed bound the delivery gate uses; each rejection
// keeps its redacted log line regardless of whether a dialog surfaces.
const deepLinkRejectSurface = createToastThrottle({ limit: 30, windowMs: 60_000 });
let deepLinkOverflowUrl: string | null = null;

// M-WINDOWS-06: pending-deeplink queue + renderer-receiver handshake.
// History: cold-start delivery was a fixed `setTimeout(…, 1000)` armed on
// 'browser-window-created'. That was a race, not a contract: the renderer
// subscribes to 'deeplink:open' only inside boot(), AFTER three IPC
// round-trips and an HTTP server-version check (src/renderer/main.ts), so a
// slow boot pushed the subscription past the 1000ms mark and Electron
// silently dropped the message — the link was lost with no error and no
// retry. Delivery is now event-driven: EVERY deep-link surface enqueues here
// and the drain runs only when the renderer announces (via the
// 'deeplink:ready' handshake) that its listener is actually live.
const pendingDeepLinks: string[] = [];
let deepLinkReceiverReady = false;
// M-WINDOWS-31: one pump at a time — while a confirm dialog is up, later
// enqueues just grow the queue and the SAME pump picks them up.
let deepLinkDrainActive = false;

/**
 * The single entry point for every deep link the app receives (cold start,
 * second-instance argv, notification click). Enqueue, then
 * attempt the drain: a warm, subscribed renderer receives the link on the
 * same tick; anything earlier waits in the queue for the handshake.
 */
function handleDeepLinkUrl(url: string): void {
  // MW-121: bounded queue — over-cap links are dropped at the door (never
  // queued), each drop keeps a redacted log line, and the first overflow of
  // a burst is surfaced once by the next drain's drop-surface below.
  if (pendingDeepLinks.length >= MAX_PENDING_DEEPLINKS) {
    log.warn(`[deeplink] Pending queue full (${MAX_PENDING_DEEPLINKS}); dropping ${redactDeepLinkUrl(url)}`);
    if (deepLinkOverflowUrl === null) {
      deepLinkOverflowUrl = url;
    }
    return;
  }
  pendingDeepLinks.push(url);
  drainPendingDeepLinks();
}

/**
 * M-WINDOWS-15 (windows__gameux M4): the user-visible surface for a deep link
 * the app RECEIVED but could not route. Before this, every parse rejection
 * (unknown host, malformed id/token, non-/app internal path, oversized link)
 * was a log-only drop — the clicking user saw nothing, which is the same
 * "silent no-op" failure shape the review condemns for the broken grammar.
 *
 * Redaction law (W3): the detail line carries ONLY the redacted form of the
 * link — a malformed accept-invite candidate may still contain a live secret.
 * Exported for tests (same seam idiom as showServerTooOldDialog).
 */
export function showDeepLinkRejectedDialog(url: string): void {
  const options: MessageBoxOptions = {
    type: 'warning',
    title: t('deeplink.failedTitle'),
    message: t('deeplink.failedMessage'),
    detail: redactDeepLinkUrl(url)
  };
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  if (parent) {
    dialog.showMessageBox(parent, options);
  } else {
    dialog.showMessageBox(options);
  }
}

/**
 * Deliver every queued link, FIFO, exactly once (drain-once semantics via
 * explicit state): each URL leaves the queue BEFORE its dispatch, so a
 * re-entrant or repeated handshake can never deliver it twice, and an
 * unparsable entry cannot poison the loop. Readiness is held only by the
 * renderer's 'deeplink:ready' handshake — load failures never announce it,
 * so the queue survives them and the next successful load's handshake
 * delivers (re-drain path per the did-start-loading re-arm in createWindow).
 */
function drainPendingDeepLinks(): void {
  if (deepLinkDrainActive) return; // a running pump picks up new entries itself
  if (!deepLinkReceiverReady) return; // the handshake will drain later
  if (!mainWindow || mainWindow.isDestroyed()) {
    // Stale announcement (window replaced or destroyed since): keep the
    // queue, wait for a live window's handshake instead of dropping.
    deepLinkReceiverReady = false;
    return;
  }
  void pumpPendingDeepLinks(mainWindow);
}

/**
 * M-WINDOWS-31 (review windows__exploiter MINOR-3): confirm-before-consume.
 * A route that REDEEMS a one-time secret (invite links) must not be silently
 * forwarded — the renderer would burn the token on mount without asking. The
 * pump parks such a link on a question dialog whose detail carries only the
 * REDACTED form; declining drops that entry while the queue keeps draining.
 * The pump is single-active (deepLinkDrainActive): links enqueued during an
 * open dialog are handled by the SAME pump's next iteration — one question at
 * a time, never a modal pile-up, and the drain-once law stands (a URL leaves
 * the queue before its confirm/dispatch, an answered-or-not entry is never
 * delivered twice).
 */
async function pumpPendingDeepLinks(win: BrowserWindow): Promise<void> {
  deepLinkDrainActive = true;
  const rejectedUrls: string[] = [];
  const rateDroppedUrls: string[] = [];
  try {
    while (pendingDeepLinks.length > 0) {
      if (win.isDestroyed()) {
        deepLinkReceiverReady = false; // a live window's handshake re-drains
        break;
      }
      // S-windows-11 (phlix-windows-065): the pump may be mid-await on a
      // confirm dialog when the renderer announces teardown (or flips
      // readiness via did-start-loading). Checked BEFORE the shift, a URL
      // still in the untouched queue is never consumed toward a dead
      // listener — it stays parked for the next 'deeplink:ready' re-drain.
      // (Checking after the shift would be a silent drop: the deduper
      // records-on-check, so an unshift-back-and-recheck would hit its own
      // mark.) Honest residual: a URL ALREADY past the shift when the flip
      // lands — the one parked at its confirm dialog — still dispatches to
      // the departed listener, exactly as a crashed renderer with a dialog
      // open always did.
      if (!deepLinkReceiverReady) {
        break;
      }
      const url = pendingDeepLinks.shift()!;
      if (deepLinkDeduper.suppresses(url)) {
        log.info(`[deeplink] Duplicate delivery suppressed within ${DEEPLINK_DEDUPE_WINDOW_MS}ms: ${redactDeepLinkUrl(url)}`);
        continue;
      }
      const path = parseDeepLinkUrl(url);
      if (!path) {
        // M-WINDOWS-15: the parser already logged the rejection (redacted); the
        // USER also gets told. One dialog per drain — a burst of bad links is a
        // single honest surface, not a modal pile-up (each rejection keeps its
        // redacted log line for diagnosis). MW-121c TRUTH-TIGHTENING: that law
        // only bounds a BURST INSIDE ONE PUMP; a warm flood arrives as many
        // pumps of one link each, so the surface is additionally bounded by
        // deepLinkRejectSurface's dialog budget at the tail below.
        rejectedUrls.push(url);
        continue;
      }
      // MW-121: the delivery gate sits BEFORE the confirm on purpose — the
      // question dialog IS the attacked resource (M-WINDOWS-31's serialization
      // bounds modals per drain, not grants per window). An invite past the
      // cap never earns its question; the drop is redacted-logged and joins
      // the drain's single shared drop-surface below.
      if (!deepLinkDeliveryGate(Date.now())) {
        log.warn(`[deeplink] Delivery rate limit reached; dropping ${redactDeepLinkUrl(url)}`);
        rateDroppedUrls.push(url);
        continue;
      }
      if (requiresDeepLinkConfirmation(path) && !(await confirmDeepLinkFollow(win, url))) {
        log.info(`[deeplink] Follow declined: ${redactDeepLinkUrl(url)}`);
        continue;
      }
      win.webContents.send('deeplink:open', path);
    }
  } finally {
    deepLinkDrainActive = false;
  }
  if (rejectedUrls.length > 0 && deepLinkRejectSurface(Date.now())) {
    // MW-121c: per-drain coalescing (M-WINDOWS-15) KEPT — one dialog for a
    // burst inside one pump — and the warm pump-per-link exposure is closed
    // by the 30/min budget. Past the budget the per-link redacted log lines
    // above stay as the diagnostic surface.
    showDeepLinkRejectedDialog(rejectedUrls[0]!);
  }
  // MW-121: the NEW drop classes (in-pump rate drops + door-dropped
  // overflow) share one honest surface per minute — a flood can neither
  // farm question dialogs nor farm warning dialogs. The overflow entry is
  // consumed here whether or not it surfaces (the burst already keeps its
  // redacted log line per dropped link).
  const dropSurfaceUrl: string | null = rateDroppedUrls.length > 0 ? rateDroppedUrls[0]! : deepLinkOverflowUrl;
  deepLinkOverflowUrl = null;
  if (dropSurfaceUrl !== null && deepLinkDropSurface(Date.now())) {
    showDeepLinkRejectedDialog(dropSurfaceUrl);
  }
}

/** The user's explicit YES to consuming a link-borne secret. Esc/Cancel declines. */
async function confirmDeepLinkFollow(win: BrowserWindow, url: string): Promise<boolean> {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: [t('deeplink.confirmAccept'), t('deeplink.confirmReject')],
    // windows__exploiter 5[i] (w08/L2): the INERT arm owns the keyboard
    // default. With defaultId 0 a key-mash (or Enter out of muscle memory)
    // silently accepted and burned a one-time invite secret, while
    // mouse-holding Cancel declined. Esc already mapped to Reject via
    // cancelId 1; now Enter does too. Only an explicit click on Accept — or
    // an arrow-key move onto it followed by Enter — answers response 0 and
    // forwards. Keep-forward semantics (response === 0) unchanged.
    defaultId: 1,
    cancelId: 1,
    // windows__gameux 1[m] (MW-086): consent surface, not a failure surface.
    // The old title recited failedTitle ("Could Not Open Link") for a link the
    // parser ACCEPTED — the dialog declared an error while the body asked a
    // question. confirmTitle names the ask; failedTitle stays exclusive to
    // showDeepLinkRejectedDialog — cited by symbol: coordinates rot.
    title: t('deeplink.confirmTitle'),
    message: t('deeplink.confirmMessage'),
    detail: redactDeepLinkUrl(url)
  });
  return response === 0;
}

/**
 * S-windows-35 (phlix-windows-001): an APPX/MSIX install runs with package
 * identity, and an HKCU setAsDefaultProtocolClient write from such a process
 * lands in the package's virtualised registry — it registers nothing the shell
 * honours. For APPX builds the phlix:// activation must be declared in the
 * package manifest: electron-builder's AppxTarget emits
 * <uap:Protocol Name="phlix"> only from the build.protocols config, and the
 * desktop-bridge then launches the full-trust exe with the URI among its
 * command-line arguments — the same argv shape the cold-start and
 * second-instance extractDeepLinkUrl scans already handle. Electron exposes no
 * identity API, so the package install directory is the observable proxy.
 *
 * windows-074 (S-win-002) anchors the proxy. The real rule: the executable
 * sits in a WindowsApps directory that is a direct child of the volume root
 * (a relocated PackagesRoot) or of that volume's Program Files (the default
 * root) — not merely a path with a WindowsApps segment anywhere in it, which
 * the old drive-agnostic substring test accepted and which mis-detected an
 * NSIS install under a coincidentally-named user directory, silently skipping
 * its phlix:// registration. windows-051: this docblock states the rule the
 * regex below enforces (the earlier prose claimed only the Program Files
 * shape while the code matched any segment).
 */
export function hasMsixPackageIdentity(execPath: string = process.execPath): boolean {
  // Normalise separators first: the rule is a Windows-path rule, and a
  // forward-slash-shaped input (hand-built argv, POSIX test fixture) must
  // not sneak past or trip the anchor.
  return /^[A-Za-z]:\\(?:Program Files\\)?WindowsApps\\/i.test(execPath.replace(/\//g, '\\'));
}

function setAsDefaultProtocolClient(): void {
  if (process.platform === 'win32') {
    // m16 (review windows__crossfe 4): M-WINDOWS-19's comment already told the
    // truth — in dev, execPath is the bare node_modules electron launcher and
    // an OS-clicked phlix:// link opens a stock Electron shell. Registering it
    // anyway left every dev machine with a stray HKCU class. Deep links are a
    // packaged-install feature; dev testing goes through `npm run dev` plus a
    // second instance spawn with the URL arg (second-instance path stays
    // live). One honest call, now a gated one.
    if (!app.isPackaged) {
      log.info('[deep-link] phlix:// registration skipped — not a packaged install (m16)');
      return;
    }
    // S-windows-35: under APPX package identity this HKCU write lands in the
    // virtualised container — the manifest uap:Protocol is the registration.
    if (hasMsixPackageIdentity()) {
      log.info('[deep-link] phlix:// HKCU registration skipped — APPX package identity (S-windows-35)');
      return;
    }
    // windows-071 (S-win-002): the argv pass-through is the PLAIN exec path.
    // Electron quotes each argument when it writes the command value; the old
    // hand-quoted argv form landed literal quote characters in the HKCU
    // command — registry residue around a removed binary on top of the
    // residue windows-071 is about.
    app.setAsDefaultProtocolClient('phlix', process.execPath, [process.execPath]);
  }
}

// windows-071 (S-win-002): uninstall-time cleanup. build/installer.nsh's
// customUnInstall macro re-executes this very binary with --unregister-protocol
// so the HKCU phlix:// handler Electron's setAsDefaultProtocolClient wrote is
// removed with the install, instead of pointing at a deleted exe. The arm
// sits ABOVE the single-instance lock (an uninstall run must neither hand off
// to, nor be blocked by, a live instance) and above app.whenReady (whose
// boot path would otherwise re-register the class being removed). It is
// argv-gated, so it never fires in dev, in the suite, or for a real user.
// removeAsDefaultProtocolClient is win32-scoped by Electron's own docs; the
// win32 guard mirrors the registration side's platform gate exactly.
if (process.argv.includes('--unregister-protocol')) {
  if (process.platform === 'win32') {
    app.removeAsDefaultProtocolClient('phlix');
    log.info('[deep-link] phlix:// HKCU registration removed (--unregister-protocol, windows-071)');
  }
  app.exit(0);
}

// Single-instance lock — ensures only one app window exists at a time.
// Deep links (W4.4) also arrive through the second-instance handler.
// windows-041 (S-win-030, review ELECTRON-004): the lock is asked BEFORE the
// cold-start URL is touched. app.quit() is asynchronous — a losing second
// instance used to process (queue, and under a late handshake even dialog)
// its own coldStartUrl while its teardown was still in flight, racing the
// primary, which receives the SAME URL through second-instance. That race is
// the double-dialog / dropped-link shape. Law now: only the lock winner
// processes a cold-start link; the loser hands its URL to the primary via the
// OS handoff and processes nothing.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // The loser's URL (if any) reaches the primary through the OS handoff —
  // second-instance — so this instance processes nothing. One honest,
  // W3-redacted line records the handoff when there was a link to hand off;
  // a plain re-launch with no URL stays silent (the icon-click-while-hidden
  // flow is normal traffic, not an event worth a line).
  const loserUrl = extractDeepLinkUrl(process.argv);
  if (loserUrl) {
    log.info(`[deeplink] losing instance hands off ${redactDeepLinkUrl(loserUrl)} to the primary (windows-041)`);
  }
  app.quit();
}

// Cold start: check if a deep link URL was passed via command line — gated
// on the lock above (windows-041): the loser's URL arrives at the primary
// through second-instance, never through this arm.
const coldStartUrl = gotLock ? extractDeepLinkUrl(process.argv) : null;
if (coldStartUrl) {
  // W3: never log a raw cold-start URL — it may carry a one-time invite token.
  log.info(`[deeplink] Cold start URL detected: ${redactDeepLinkUrl(coldStartUrl)}`);
  // This is the ONLY cold-start dispatch (W-low(a) law stands: the whenReady
  // callback must never add a second one). M-WINDOWS-06 replaced the former
  // 'browser-window-created' + setTimeout(1000) arm — a fixed delay racing
  // the renderer's late IPC subscription — with the pendingDeepLinks queue:
  // the link waits here until the renderer's 'deeplink:ready' handshake
  // drains it. Nothing time-driven remains on this path.
  handleDeepLinkUrl(coldStartUrl);
}

app.on('second-instance', (_event, argv, _workingDirectory) => {
  // M-WINDOWS-03: the lock keeps this the only live process, so clicking the
  // app icon while hidden-to-tray lands HERE. The previous body called
  // focus() on a hidden window — focus() does not un-hide (BrowserWindow
  // docs: show() is what "shows and gives focus"), which is exactly why the
  // icon click did nothing. restoreWindow() covers minimized/hidden/destroyed.
  restoreWindow(mainWindow, restoreProbe(mainWindow));
  // Handle deep link from second-instance (warm start on Windows).
  // M-WINDOWS-06: same queue + drain helper as every other surface — no
  // second bespoke timer. On a warm, subscribed app the drain delivers on
  // this very call; in the rare early window (renderer still booting) the
  // link waits for the handshake instead of being dropped.
  const url = extractDeepLinkUrl(argv);
  if (url) {
    handleDeepLinkUrl(url);
  }
});

// M-WINDOWS-06: the renderer's readiness handshake for deep-link delivery.
// boot() sends 'deeplink:ready' only AFTER api.onDeeplink(...) has actually
// subscribed to 'deeplink:open' (src/renderer/main.ts) — the one signal that
// matches when the receiver is live. did-finish-load/dom-ready were rejected
// as the drain trigger on purpose: they fire long before that subscription
// (boot awaits three IPC round-trips plus an HTTP version check), so draining
// on them would re-create the drop-the-message race with a new name.
// The sender must be the current main window's webContents: a stale signal
// from a replaced or destroyed webContents may not drain the queue anywhere.
ipcMain.on('deeplink:ready', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[deeplink] Ignored deeplink:ready from a non-current webContents');
    return;
  }
  deepLinkReceiverReady = true;
  drainPendingDeepLinks();
});

// S-windows-11 (phlix-windows-065): the inverse signal. The renderer
// announces that its receiver is being torn down — the MW-110
// incompatible-server gate swap, a beforeunload, or an HMR dispose.
// Readiness flips false so links arriving in the gap between that teardown
// and the next boot()'s 'deeplink:ready' handshake PARK in the pending
// queue and replay on the next handshake, instead of being sent to a dead
// listener and lost — the boundary the renderer's old self-disclosed
// comment described as links lost "exactly as they were to a crashed
// renderer". Trusted-sender only, same law as 'deeplink:ready' (the
// preload bridge is renderer-world only, but the current-webContents check
// keeps a stale frame from tearing down a live successor's readiness).
// Idempotent: flipping an already-false flag is inert, so a double announce
// (HMR dispose + beforeunload) is harmless. No drainPendingDeepLinks()
// call here — calling it would defeat the flip.
ipcMain.on('deeplink:teardown', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[deeplink] Ignored deeplink:teardown from a non-current webContents');
    return;
  }
  deepLinkReceiverReady = false;
});

// W-low(d): every key touched via store.get/set is declared here — previously
// hubUrl/activeServerId/connectionMode/serverUrl/deviceId/notificationsEnabled
// were used untyped (Store<> generic omitted them).
const store = new Store<{
  minimizeToTray: boolean;
  windowBounds?: WindowBounds;
  disableHardwareAcceleration: boolean;
  hubUrl?: string | null;
  activeServerId?: string | null;
  connectionMode?: string | null;
  serverUrl?: string | null;
  deviceId?: string;
  notificationsEnabled?: boolean;
  /** WIN-52: mirror of the active theme's --bg (see launchTheme.ts). */
  launchBackground?: string;
}>();

// M-WINDOWS-15: store-preference GPU arm at MODULE scope (see the env-arm note
// above) — applied before the app readiness callback exists, because calling
// disableHardwareAcceleration() from inside whenReady is a no-op on Windows.
// Effect is by definition next-launch: a running app has already chosen.
if (store.get('disableHardwareAcceleration', false)) {
  log.info('[gpu] Hardware acceleration disabled by preference (effective from next launch)');
  app.disableHardwareAcceleration();
}

// M-WINDOWS-11: safeStorage (DPAPI) custody for the persisted quasi-secrets.
// `deviceId` is the stable installation identifier echoed on the wire as
// X-Phlix-Device-ID; `serverUrl`/`hubUrl` are the auth endpoints the @phlix/ui
// ApiClient auto-attaches bearer tokens to. Before this fix all three lived
// PLAINTEXT in config.json (review windows__exploiter MAJOR-11). They now go
// through src/main/secretStore.ts: envelope values on disk, legacy plaintext
// rows migrated on first read (verify-after-write, never-orphan), and a
// DISCLOSED plaintext fallback only where OS encryption is unavailable.
// Non-secret preferences (minimizeToTray, windowBounds, GPU/power/notification
// toggles, connectionMode, activeServerId) deliberately stay plaintext.
// The custody key argument is confined by this compile-time whitelist — the
// casts in the sink adapter below do not widen it.
type ConfigSecretKey = 'deviceId' | 'serverUrl' | 'hubUrl';

const configCustody = createSecretCustody({
  safeStorage,
  settings: {
    get: (key: string) => store.get(key as ConfigSecretKey),
    set: (key: string, value: unknown) => store.set(key as ConfigSecretKey, value as string | null),
    delete: (key: string) => store.delete(key as ConfigSecretKey)
  } satisfies SettingsSink
});

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
// MW-114 [review windows__casualgamer 10]: liveness of the media session,
// learned from the validated playback:progress ticks. windows-009
// (S-win-010): the witness is the tick's explicit `live` field — the
// renderer's media-truth predicate (hasPlayableMedia) — NOT `total > 0`:
// a live/durationless item (Live-TV shapes) legitimately reports total 0,
// and the old inference locked its transport out of every shell surface.
// The transport surfaces (tray Play/Pause + Stop, the thumbar trio) mirror
// it — dead-but-clickable controls were the "row that lies" class m10 fixed
// for menu accelerators.
let transportSessionLive = false;
// windows-009 fix r1 (review d23gw major): the SEEK half of the mirror.
// `live` arms play-pause/stop on every surface, but a durationless live
// item has no timeline to seek along: the renderer hides its own seek
// affordances (hasSeekableTimeline, src/renderer/electronBridge.ts) and
// silently drops every shell seek press (playerCanSeek warn). Arming the
// thumbar prev/next and the menu rewind/FF rows on such a session re-opens
// that "row that lies" class. The wire carries only finite non-negative
// numbers (the m5 gate below), so `live && total > 0` mirrors the renderer
// predicate exactly; the tick's own `total` witness drives it, change-gated
// like transportSessionLive.
let transportSessionSeekable = false;
// windows-063 (S-win-010): the last progress-bar step actually reported to
// the live window, or null when nothing has been reported. The bar is
// rendered from a percentage nobody can resolve finer than ~1%, but the
// renderer mirror ticks every whole second — reporting each tick was a
// native ITaskbarList3 call per second for an unchanged display. Change-gated
// like M-WINDOWS-37's tooltip and the throttle posture above: the call rides
// percentage changes, never ticks. It is per-window state — both renderer
// death arms zero it alongside transportSessionLive so a recreated window
// never has its first update suppressed as a "no change".
let lastProgressBarStep: number | null = null;
// windows-006 (S-win-007): the background-throttling posture last handed to
// this window's renderer, or null when nothing has been applied yet.
// Change-gated like M-WINDOWS-37's tray tooltip — a setBackgroundThrottling
// call per progress tick would churn the renderer for no visible benefit.
// See applyRendererThrottling().
let rendererThrottled: boolean | null = null;
// M-WINDOWS-37: live tray-tooltip state — fed by power:update (renderer
// playing flag) and cleared by a stopped playback session. lastTrayTooltip
// makes the sync change-gated (setToolTip fires only on real transitions).
let trayTooltipPlaying = false;
let lastTrayTooltip = '';
let isQuitting = false;
let isPlaying = false;
let powerBlockerId: number | null = null;
// windows-013 (S-win-016): stall state for the unresponsive-renderer arm
// (see the webContents handlers in createWindow). rendererUnresponsive both
// de-duplicates the notice and stale-gates the SMTC mirror updates; the
// timer holds the armed timed reload prompt.
let rendererUnresponsive = false;
let _unresponsivePromptTimer: NodeJS.Timeout | null = null;
// How long a stall must outlive its notice before the shell offers the
// reload prompt. Short enough that a hung window is not a dead end; long
// enough that a hiccup which self-heals never earns a modal.
const UNRESPONSIVE_PROMPT_GRACE_MS = 10_000;

// W4.9: Auto-updater state
interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'error';
  version?: string;
  progress?: number;
  error?: string;
}

const updateState: UpdateState = { status: 'idle' };
let _updateCheckTimer: NodeJS.Timeout | null = null;
// phlix-windows-041: the packaged boot's one-shot initial check gets the
// same quit-time cancellation as the periodic timer — quitting inside the
// first 5s must not fire a checkForUpdates into a tearing-down app.
let _initialUpdateCheckTimer: NodeJS.Timeout | null = null;

// windows-053 (S-win-029): the download no-progress watchdog. A download that
// stops emitting progress used to pin the status at 'downloading' for the life
// of the process. BOTH manual entries early-return on 'downloading' (the Help
// menu row and the update:check-for-updates IPC) and the 6-hour periodic gate
// accepts only idle|error|available — so a stalled download was not merely
// ugly, it was unrecoverable: no recheck, no click, nothing but a restart.
// Every progress tick RE-ARMS this timer (it measures silence, not total
// download time — a slow-but-moving transfer is never convicted); if it fires
// while the status is still 'downloading' the download is declared stalled and
// the machine falls back to 'error', a status every recovery path accepts.
const DOWNLOAD_STALL_TIMEOUT_MS = 2 * 60 * 1000;
let _downloadStallTimer: NodeJS.Timeout | null = null;

// M-WINDOWS-12 [review windows__gameux M1]: a user-initiated check (menu
// "Check for updates" / the update:check-for-updates IPC) must ANSWER, even
// when the answer is "nothing new". The boot and 6-hour periodic checks never
// set this flag, so their success stays silent (W4.9 no-user-facing-noise
// doctrine for automatic paths). Any terminal updater event —
// update-available, update-not-available, or error — consumes it exactly once.
let manualUpdateCheckPending = false;

// windows__crossfe 4[i] (w08/L2): a PACKAGED app is never the dev shell,
// whatever the environment says — !app.isPackaged gates the whole expression,
// so a stray NODE_ENV=development can no longer unlock the :5173 boot URL or
// the dev-only menu rows inside an installed build. Unpackaged semantics
// (including the smoke test's PHLIX_FORCE_PRODUCTION posture) are unchanged.
const isDev = !app.isPackaged && (process.env.NODE_ENV === 'development' || !process.env.PHLIX_FORCE_PRODUCTION);

// windows-043: log.initialize() hoisted to the top of this module (above the
// first module-scope log call); the 'starting...' line keeps its position
// here because it reads isDev into no state — it is just the boot marker.
log.info('Phlix Windows starting...');

/**
 * w10/L1 (windows__casualgamer 4): the geometry probe every restoreWindow
 * call site hands the pure clamp law — live window bounds + the real display
 * frames. Construction is side-effect-free; a destroyed window never has its
 * methods touched because restoreWindow's isDestroyed() guard runs first.
 */
function restoreProbe(window: Electron.BrowserWindow | null | undefined): RestoreBoundsProbe | undefined {
  if (!window) return undefined;
  // WIN-S10: a fullscreen window's bounds ARE the display bounds, which fail
  // the title-bar band-depth law on a display with a top-docked taskbar (band
  // sits above the work area's y) — the clamp would setBounds a fullscreen
  // window. Fullscreen has no reachable-title-bar notion; skip the clamp and
  // let restoreWindow run its raise sequence untouched.
  if (window.isFullScreen()) return undefined;
  return {
    get: () => window.getBounds(),
    set: (next) => window.setBounds(next),
    displays: () => screen.getAllDisplays(),
    primary: () => screen.getPrimaryDisplay()
  };
}

// S-windows-24 (phlix-windows-019): the debounce law lives in the pure
// windowBounds.createBoundsSaver — fake-timer goldens execute it in
// tests/unit/windowBounds.test.ts. This is the Electron wiring: the timer
// callback re-reads the module-scoped window reference, honors the
// destroyed-window guard, and `before-quit` cancels a pending save.
const boundsSaver = createBoundsSaver(
  () => mainWindow,
  (bounds) => store.set('windowBounds', bounds)
);

/**
 * MW-120 (review windows__secnet #1): the window-title provenance law, as a
 * seam so both halves (own-document pass, foreign-document deny) are unit-
 * testable without booting a real BrowserWindow.
 *
 * The finding: validateNavigationUrl (src/main/urlValidator.ts) admits ANY
 * http(s) target to the main window, and Electron mirrors every document's
 * <title> into the window chrome — so a foreign page navigated to in-app
 * could relabel the titlebar to spoof provenance. The register offered two
 * cures; narrowing the navigation allowlist to the download-origin set is
 * DELIBERATELY REJECTED: the server ships OIDC/GitHub account linking, whose
 * redirect chains must load in this window, and a narrow list would silently
 * break today's and future upstream auth flows. The shipped cure separates
 * title control from navigation freedom: only OUR documents — the packaged
 * app://- shell (the app:// handler's prefix law serves it exclusively —
 * tests/unit/protocolHandler.test.ts) or the dev vite entry while dev mode is
 * live — may relabel the chrome. Everything else gets preventDefault and the
 * window keeps its last trusted label (the static `title: 'Phlix'` option at
 * construction, or the last own-document title). Empty/uncommitted URLs deny
 * too: fail closed.
 *
 * The renderer's own document.title writes (the ui router's suffixed titles,
 * the too-old screen's) land after their URLs commit, so they pass this gate.
 *
 * S-windows-20 fold: the classification itself moved to isOwnDocument in
 * src/main/urlValidator.ts, so the context-menu trim and the foreign-doc
 * chrome indicator below consult the SAME law the gate enforces.
 */
export function enforceTitleProvenance(
  event: { preventDefault: () => void },
  documentUrl: string,
  dev: boolean = isDev
): void {
  if (isOwnDocument(documentUrl, dev)) {
    return;
  }
  event.preventDefault();
}

/**
 * S-windows-20 (phlix-windows-046): the chrome-label half of foreign-document
 * containment, ADDITIVE to the MW-120 gate above (the gate's deny law is
 * untouched — own documents still control their own labels through it).
 *
 * The finding's residual canvas is that the window keeps its app icon and
 * 'Phlix' title while displaying foreign content — accepted for the OIDC/
 * GitHub redirect chains (see the gate's rejected-narrowing note), but the
 * admission should be VISIBLE. A foreign committed document therefore labels
 * the chrome 'Phlix — external page: <origin>': the app identity stays first,
 * and the REAL origin rides with it, so the spoof dies on the truthful host
 * the user can read. Only the parsed ORIGIN is shown — never href: redirect
 * chains carry codes/tokens in query strings, and a window title is durable
 * surface (taskbar, Alt-Tab, screenshots) that must not launder them. Own
 * documents return null (no forcing — the gate's pass arm owns their labels);
 * empty/unparseable URLs return null too, the same fail-closed nuance the
 * gate keeps for mid-transition documents: no evidence, no chrome change.
 */
export function foreignChromeTitle(documentUrl: string, dev: boolean = isDev): string | null {
  if (isOwnDocument(documentUrl, dev)) {
    return null;
  }
  try {
    const parsed = new URL(documentUrl);
    return `Phlix — external page: ${parsed.origin}`;
  } catch {
    return null;
  }
}

/**
 * Applies a composed chrome label to the live window; null means leave the
 * current label alone. setTitle is main-process-authored, so it is not (and
 * must not be) routed through the page-title-updated gate — that gate governs
 * what DOCUMENTS may write, this helper is what the SHELL writes.
 */
function applyChromeTitle(label: string | null): void {
  if (label === null) {
    return;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle(label);
  }
}

function createWindow(): void {
  log.info('Creating main window');

  // Read saved bounds and validate against current displays (S-windows-24:
  // the rejection law is the pure windowBounds.resolveBootBounds — executed
  // with stubbed frames in tests/unit/windowBounds.test.ts; the live path
  // feeds it the real display set).
  const savedBounds = store.get('windowBounds') as WindowBounds | undefined;
  const { useBounds, fellBack } = resolveBootBounds(savedBounds, screen.getAllDisplays());

  if (fellBack) {
    log.warn('Saved window bounds are off-screen, falling back to defaults');
  }

  const windowOptions: Electron.BrowserWindowConstructorOptions = {
    width: useBounds?.width ?? DEFAULT_WIDTH,
    height: useBounds?.height ?? DEFAULT_HEIGHT,
    x: useBounds?.x,
    y: useBounds?.y,
    minWidth: 960,
    minHeight: 690,
    // MW-120 (review windows__secnet #1), first half: a static window identity.
    // Second half is the page-title-updated provenance law registered below;
    // together they keep the chrome label trustworthy while navigation stays
    // open (see that block's comment for the narrowing rejection).
    title: 'Phlix',
    // WIN-52: persisted-theme mirror (default Nocturne when absent/invalid).
    backgroundColor: resolveLaunchBackground(store.get('launchBackground')),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // M-WINDOWS-16: this window keeps living in the tray (close button
      // hides by default) while it holds the authed session, the live
      // websocket, playback position reporting and the SyncPlay clock.
      // Chromium's background throttle would starve those timers the moment
      // the window is hidden — the exact moments they matter.
      // windows-006 (S-win-007): narrowed to what it always meant — active
      // sessions run full-rate. false is the boot posture; the throttle
      // re-arms while hidden with no live session (applyRendererThrottling).
      backgroundThrottling: false,
      // phlix-windows-050: pin the permissive autoplay policy EXPLICITLY.
      // The player calls play() without a fresh user gesture on the resume
      // and watch-party join paths; Electron's current default tolerates
      // that, but a future Chromium default flip must not silently break
      // those flows.
      autoplayPolicy: 'no-user-gesture-required',
      // R-WINDOWS-08: the ONLY sanctioned sync channel a sandboxed preload
      // can read packaged-ness from (its process.argv). The preload trust
      // gate denies every http: document when the flag is present — the dev
      // vite entry must be dead weight in a packaged shell.
      // S-win-025 (windows-037): the dev trust set rides the same channel —
      // main stamps the shared loopback × strict-port law (src/shared/
      // loopback.ts) as comma-joined URL origins, and ONLY in a dev shell.
      // The preload cannot import that module (a sandboxed preload's require
      // resolves nothing local), so argv is how one law feeds both trust
      // sites; an unstamped shell trusts no http: document at all.
      additionalArguments: [
        ...(app.isPackaged ? ['--phlix-packaged'] : []),
        ...(app.isPackaged ? [] : [`${PHLIX_DEV_ORIGINS_ARGV_PREFIX}${devServerOrigins().join(',')}`]),
        // WIN-S30: pre-JS html/splash tint (read by the preload; hex-only).
        `--phlix-launch-bg=${resolveLaunchBackground(store.get('launchBackground'))}`
      ]
    }
  };

  mainWindow = new BrowserWindow(windowOptions);

  // windows-006 (S-win-007): the throttle mirror is per-webContents, so a
  // replacement window starts un-recorded (the same zero-the-mirrors contract
  // m13/MW-114 fold apply on the death side). The new renderer ships the
  // boot posture — false — and the first transition re-derives it honestly
  // instead of being skipped as a no-op against the previous window's value.
  rendererThrottled = null;

  // Restore maximized state if it was maximized
  if (savedBounds?.isMaximized) {
    mainWindow.maximize();
  }

  // Load content
  // M-WINDOWS-06: any navigation swaps the document, and the previous
  // document's 'deeplink:open' subscription dies with it — drop readiness
  // immediately so links arriving across the navigation wait in the queue
  // instead of being sent into a listener-less renderer. A failed load never
  // announces readiness, so this same re-arm is what keeps the queue alive
  // across did-fail-load retries until the next successful document's
  // 'deeplink:ready' handshake drains it.
  mainWindow.webContents.on('did-start-loading', () => {
    deepLinkReceiverReady = false;
    // windows-013 fix r1 (review d23dw MAJ): a document swap ends the stall
    // as far as main can know. Electron pairs 'responsive' with a preceding
    // 'unresponsive' on the SAME RenderWidgetHost, and nothing guarantees one
    // for the fresh document — without this release, the reload the stall
    // prompt itself recommends (or any re-seat navigation) would leave
    // rendererUnresponsive latched, the mirror gate shut and the notice
    // dedupe armed for the life of the app. did-start-loading is the one
    // event every reload path passes through, so the gate cannot strand.
    rendererUnresponsive = false;
    if (_unresponsivePromptTimer) {
      clearTimeout(_unresponsivePromptTimer);
      _unresponsivePromptTimer = null;
    }
  });
  // MW-120 (review windows__secnet #1): the title half of the law — see
  // enforceTitleProvenance for the full rationale (incl. why the navigation
  // allowlist deliberately still admits every http(s) target).
  // S-windows-20 (phlix-windows-046) fold, additive: after the gate denies a
  // foreign document, the shell asserts the visible foreign-doc indicator.
  mainWindow.webContents.on('page-title-updated', (event) => {
    enforceTitleProvenance(event, mainWindow?.webContents.getURL() ?? '');
    applyChromeTitle(foreignChromeTitle(mainWindow?.webContents.getURL() ?? ''));
  });
  // S-windows-20 (phlix-windows-046): the title-event arm above only sees
  // documents that CHANGE their title; a foreign page with a static (or
  // absent) <title> would commit and leave the chrome naked-labeled 'Phlix' —
  // the exact canvas the finding names. did-navigate fires on every committed
  // main-frame navigation, so the indicator arms there too, and a committed
  // navigation back into the own shell restores the static identity until the
  // own document's gate-passing title write relabels.
  mainWindow.webContents.on('did-navigate', (_event, url) => {
    applyChromeTitle(isOwnDocument(url, isDev) ? 'Phlix' : foreignChromeTitle(url));
  });
  if (isDev) {
    // MW-124: vite base is '/app/', so the dev entry document lives at the
    // /app/ path too — dev and prod now share one route space, and the same
    // deep-reload behavior is exercised in dev that ships in prod.
    mainWindow.loadURL('http://localhost:5173/app/');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadURL(PROD_BOOT_URL);
  }

  // Show when ready
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    log.info('Main window ready');
    // W4.5: set up taskbar thumbnail toolbar buttons
    setupThumbarButtons();
  });

  // Handle close to tray
  mainWindow.on('close', (event) => {
    // Save window bounds before anything else
    if (mainWindow && !mainWindow.isDestroyed()) {
      store.set('windowBounds', {
        x: mainWindow.getBounds().x,
        y: mainWindow.getBounds().y,
        width: mainWindow.getBounds().width,
        height: mainWindow.getBounds().height,
        isMaximized: mainWindow.isMaximized()
      });
    }

    // windows-007 (S-win-008): the tray arm is evaluated BEFORE any blocker
    // release. A close that becomes a minimize-to-tray hides the window but
    // the transport keeps playing behind it — tearing the display-sleep
    // blocker down there let the display sleep mid-movie in the tray. The
    // release now runs only when the close genuinely proceeds (quitting, or
    // minimize-to-tray off); transport-end releases via power:update and the
    // exit path via before-quit, both already wired.
    if (!isQuitting && store.get('minimizeToTray', true)) {
      event.preventDefault();
      mainWindow?.hide();
    } else {
      // W4.6: release power blocker on window close
      ensurePowerBlocker(false);
    }
  });

  // windows-006 (S-win-007): the visibility half of the throttle law. Every
  // path that puts this shell out of sight — the close-to-tray arm above, the
  // minimize-to-tray IPC below, a tray double-click's show() — lands here
  // through Electron's own 'hide'/'show' events, so the posture is re-derived
  // once per real transition instead of being duplicated at each call site.
  mainWindow.on('hide', () => applyRendererThrottling());
  mainWindow.on('show', () => applyRendererThrottling());

  mainWindow.on('closed', () => {
    mainWindow = null;
    // M-WINDOWS-06: a dead window is not a receiver. Reset readiness; the
    // pending queue survives for a future window's 'deeplink:ready' drain
    // (createWindow on activate).
    deepLinkReceiverReady = false;
    // windows-013 fix r1 (review d23dw MAJ): the stall latch joins the
    // clean-story contract below — a future window starts from a clean
    // stall state, not the last session's hung one. Cancel the armed prompt
    // too: a window that closed inside the grace window must not nag.
    rendererUnresponsive = false;
    if (_unresponsivePromptTimer) {
      clearTimeout(_unresponsivePromptTimer);
      _unresponsivePromptTimer = null;
    }
    // m13: same mirror-zeroing contract as render-process-gone — a future
    // window starts from a clean playback story, not the last session's.
    isPlaying = false;
    trayTooltipPlaying = false;
    syncTrayTooltip();
    // MW-114 fold: the liveness mirror joins that contract (the tray
    // outlives the window; its transport rows must not wait for a tick
    // from a renderer that no longer exists).
    // windows-063: the quantized-bar step mirror is per-window state too —
    // a recreated window must not have its first update suppressed.
    lastProgressBarStep = null;
    transportSessionSeekable = false; // windows-009 fix r1: seekable ⇒ live, so the guard below refreshes for both
    if (transportSessionLive) {
      transportSessionLive = false;
      refreshTransportSurfaces();
    }
  });

  // Debounced resize/move handlers for live bounds persistence
  mainWindow.on('resize', () => boundsSaver.scheduleSaveBounds());
  mainWindow.on('move', () => boundsSaver.scheduleSaveBounds());

  // Handle external links
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (validateExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // M5 (review gameux #1): right-click clipboard surface (see
  // buildContextMenuTemplate). Registered alongside the other webContents
  // guards; pops only for editable targets or live selections.
  registerContextMenu(mainWindow);

  /**
   * Guards against renderer-initiated navigation to untrusted URL schemes.
   *
   * M-WINDOWS-18: the app's OWN app:// origin is self-navigation — the SPA
   * router and reload-style hops live there, and the old external-only law
   * blocked the shell's own pages while waving through arbitrary external
   * http(s). validateNavigationUrl inverts that back to sane: app: allowed,
   * http(s) per the existing external law, everything else (file:,
   * javascript:, data:, malformed) denied. The app:// handler behind this
   * origin only ever serves the packaged renderer (setupAppProtocolHandler's
   * prefix law), so allowing the origin cannot leak a new surface.
   */
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!validateNavigationUrl(url)) {
      event.preventDefault();
    }
  });

  // m14: see downloadUrlTrusted (default-deny, no silent drops from foreign
  // documents; refusal logs carry no raw URL — M-WINDOWS-44 law). Typed
  // structurally: Electron's event map keeps will-download on Session, but
  // WebContents emits it per-document and the local registration can read
  // the sender's own frame URL. Harness mocks' generic webContents.on no-ops.
  const downloadEmitter = mainWindow.webContents as unknown as {
    on(
      channel: 'will-download',
      listener: (event: { preventDefault(): void }, item: { getURL(): string }) => void
    ): void;
  };
  downloadEmitter.on('will-download', (event, item) => {
    const url = item.getURL();
    if (!downloadUrlTrusted(url)) {
      event.preventDefault();
      log.warn('[downloads] cancelled a download from an untrusted origin (m14 default-deny)');
      // windows-070 (S-win-023): the cancel was log-only — the click looked
      // dead. Same redaction law as the warn above (M-WINDOWS-44): the hint
      // names the scheme+host summary, never the raw URL, and rides its OWN
      // quiet budget so a retried click cannot toast-spam.
      const summary = summarizeUrlForLog(url);
      notifyUser(t('net.downloadTitle'), t('net.downloadBody', { url: summary }), { budget: 'blocked-download' });
    }
  });

  // W4.6: release power blocker if renderer process crashes
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    ensurePowerBlocker(false);
    // windows-013 fix r1 (review d23dw MAJ): process death also ENDS the
    // stall state machine — release the latch and cancel the armed grace
    // prompt. Unguarded, a hang that dies inside the grace window showed the
    // crash dialog immediately (this arm) and then a SECOND one when the
    // timer fired, and the latched flag kept the mirror gate shut for the
    // whole recovered session. The same cancellation law before-quit carries.
    rendererUnresponsive = false;
    if (_unresponsivePromptTimer) {
      clearTimeout(_unresponsivePromptTimer);
      _unresponsivePromptTimer = null;
    }
    // m13 (review windows__asphp MIN-2): a dead renderer stops sending the
    // mirror updates that would self-correct these — zero them NOW or the
    // tray/thumbar keep claiming "playing" over a corpse until a reload's
    // first tick (or forever, if the user declines the reload).
    isPlaying = false;
    trayTooltipPlaying = false;
    syncTrayTooltip();
    // MW-114 fold (w13L10 review minor #4): the transport-liveness mirror
    // obeys the same zero-on-death law — the m13 arm above covers the
    // PLAYBACK mirrors, but transportSessionLive stayed stale-true, leaving
    // the tray transport rows enabled and the thumbar claiming a session
    // over a corpse until a tick the dead renderer can never send.
    // windows-063: the quantized-bar step mirror zeroes with them.
    lastProgressBarStep = null;
    transportSessionSeekable = false; // windows-009 fix r1: seekable ⇒ live, so the guard below refreshes for both
    if (transportSessionLive) {
      transportSessionLive = false;
      refreshTransportSurfaces();
    }
    // M-WINDOWS-09: before this the user faced a permanently dead window in
    // silence. The power-blocker release stays; on top of it, a recovery
    // affordance: reload recovers the session view (reconnect + re-route are
    // the renderer's boot path), and the crash reason lands in the log.
    log.error(`[renderer] render process gone: ${details.reason}`);
    crashRecoveryDialog();
  });

  // windows-013 (S-win-016): the HUNG renderer. render-process-gone above
  // covers death; Chromium additionally reports 'unresponsive' when the
  // renderer's main thread stops servicing input while the process stays
  // alive — the user clicks a frozen window that will never answer. Same
  // recovery family as the gone arm, two honest differences: (1) a hang can
  // self-heal, so the first move is a notice (notifyUser's own budget class,
  // never a modal ambush) and the reload prompt is TIMED — offered only when
  // the stall outlives UNRESPONSIVE_PROMPT_GRACE_MS, riding the existing
  // crashRecoveryDialog affordance; (2) the media pipeline can keep running
  // through a hang, so the transport mirrors are NOT zeroed the way the
  // gone arm zeros them (that would lie the other way) — they are
  // stale-gated: mirror reports from the hung renderer stop being trusted
  // until the gate re-opens (see the thumbar:update, playback:progress and
  // power:update arms). Fix r1 (review d23dw MAJ): 'responsive' is not the
  // only way a hang ends — the gone arm, the closed arm and did-start-loading
  // (every reload and re-seat navigation) also release the latch and cancel
  // the armed prompt, so a hang that dies or is recovered by a document swap
  // cannot strand the gate shut for the life of the app. The
  // rendererUnresponsive flag both dedupes Electron's re-emits (one stall,
  // one notice) and carries that gate.
  mainWindow.webContents.on('unresponsive', () => {
    if (rendererUnresponsive) return;
    rendererUnresponsive = true;
    log.warn('[renderer] window unresponsive — notice sent, timed reload prompt armed');
    notifyUser(t('crash.stalledTitle'), t('crash.stalledBody'), { budget: 'renderer-stall' });
    _unresponsivePromptTimer = setTimeout(() => {
      _unresponsivePromptTimer = null;
      // Only a STILL-stalled window earns the modal; 'responsive' cancels.
      if (!rendererUnresponsive) return;
      log.warn('[renderer] still unresponsive after the grace window — offering reload');
      crashRecoveryDialog();
    }, UNRESPONSIVE_PROMPT_GRACE_MS);
  });

  mainWindow.webContents.on('responsive', () => {
    if (!rendererUnresponsive) return; // spurious clear; the state is honest
    rendererUnresponsive = false;
    if (_unresponsivePromptTimer) {
      clearTimeout(_unresponsivePromptTimer);
      _unresponsivePromptTimer = null;
    }
    log.info('[renderer] window responsive again — notice dedupe reset, mirror gate re-opened');
  });

  // M10 (review asphp MAJ-3): before this, a self-signed or corporate-MITM
  // cert broke the wss/https dial with NO main-side trace — the failure was
  // silently unattributable across electron-log, dialogs and the vendor's
  // generic socket surface. Default-deny is KEPT (callback(false) is exactly
  // what Electron does unheard); the listener adds only the diagnosis: a
  // summarizeUrlForLog-scoped warn (M-WINDOWS-44 law — scheme+host, never
  // path/token) plus one rate-limited toast carrying the same redaction.
  //
  // m7(b) (review casualgamer #4): did-fail-load was reasoned about in the
  // boot comment at the loadURL site but never wired — a rejected boot left
  // the pre-JS splash spinning forever. Same listener, two faces: app://
  // boot failures get the crashRecoveryDialog reload affordance (the
  // message wording fits: reload recovers a corrupt/partial renderer), and
  // external main-frame failures log + toast redacted. ERR_ABORTED (-3) is
  // every deliberate superseded navigation — Electron floods it on normal
  // SPA use, so it must stay silent.
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    const summary = summarizeUrlForLog(validatedURL);
    log.warn(`[net] main-frame load failed: net::${errorDescription} at ${summary}`);
    if (validatedURL.startsWith('app://')) {
      crashRecoveryDialog();
      return;
    }
    notifyUser(t('net.loadTitle'), t('net.loadBody', { url: summary }), { budget: 'net-load' });
  });

  // M11 (review crossfe #2): the preload law asserts "the SPA never runs
  // framed" but nothing enforced it — will-navigate guards top-level only,
  // and frame-ancestors cannot ride a <meta> tag. Header cure lives in the
  // app:// responder below; this is the belt: an app:// document may never
  // be the TARGET of a subframe navigation (not even from app://- itself —
  // the SPA has no framed surfaces, so the strictest reading is the honest
  // one). Main-frame navigations are the app's own boot/reload paths.
  mainWindow.webContents.on('will-frame-navigate', (frameDetails) => {
    if (frameDetails.isMainFrame) return;
    if (!frameDetails.url.startsWith('app://')) return;
    frameDetails.preventDefault();
    log.warn('[net] blocked a subframe navigation into an app:// document (M11 frame-ancestor belt)');
  });
}

/**
 * MW-115 (review windows__gameux 6): per-action 16x16 transport glyph loader.
 * The files are generated by scripts/generate-icons.mjs and committed under
 * build/ (same supply chain as icon.png/icon.ico). Robustness law: a missing
 * or undecodable glyph must NEVER crash the thumbar — the loader falls back
 * to the historical resized-app-icon path (and, failing that, the empty
 * placeholder), so a thin install degrades to the old look instead of dying.
 */
const THUMBAR_GLYPH_FILES = {
  'thumbar-previous': 'thumbar-previous.png',
  'thumbar-play': 'thumbar-play.png',
  'thumbar-pause': 'thumbar-pause.png',
  'thumbar-next': 'thumbar-next.png'
} as const;

type ThumbarGlyphName = keyof typeof THUMBAR_GLYPH_FILES;

// WIN-39: decode once per glyph — the thumbar rebuilds on every play-state
// flip, so the decoded NativeImage is memoized (the files never change at runtime).
const thumbarGlyphCache = new Map<ThumbarGlyphName, Electron.NativeImage>();

function loadThumbarGlyph(glyph: ThumbarGlyphName): Electron.NativeImage {
  const cached = thumbarGlyphCache.get(glyph);
  if (cached) return cached;
  const loaded = decodeThumbarGlyph(glyph);
  thumbarGlyphCache.set(glyph, loaded);
  return loaded;
}

function decodeThumbarGlyph(glyph: ThumbarGlyphName): Electron.NativeImage {
  const glyphImage = nativeImage.createFromPath(path.join(__dirname, '../../build', THUMBAR_GLYPH_FILES[glyph]));
  if (!glyphImage.isEmpty()) return glyphImage;
  const iconPath = path.join(__dirname, '../../build/icon.png');
  const baseIcon = nativeImage.createFromPath(iconPath);
  const fallbackIcon = nativeImage.createEmpty();
  const icon = baseIcon.isEmpty() ? fallbackIcon : baseIcon;
  return icon.resize({ width: 16, height: 16 });
}

/**
 * Creates the taskbar thumbnail toolbar buttons (rewind | play-pause |
 * forward — M-WINDOWS-50 truth pass: the outer buttons are ±SEEK_STEP_SECONDS
 * seeks. Clicks send media-rewind/media-forward and the renderer resolves them
 * to player.seekBy(±SEEK_STEP_SECONDS) (src/renderer/electronBridge.ts); they
 * do NOT change tracks. SMTC previous/next are no longer registered by this
 * shell at all (M-WINDOWS-35: the second installer that fed those phantom
 * buttons was removed; playlist management lives in @phlix/ui and the
 * vendored store gates its own SMTC actions). MW-115
 * (review windows__gameux 6): the trio no longer renders three copies of one
 * resized app square — each button loads its own 16x16 media glyph from
 * build/ (previous/play/pause/next), the center one switching with the play
 * state; the old resized-icon path survives ONLY as the missing-asset
 * fallback inside loadThumbarGlyph. MW-114: all three grey out
 * (flags:['disabled']) while no media session is live; windows-009 fix r1
 * (review d23gw major): the two SEEK buttons additionally grey out over a
 * durationless live stream — the renderer drops their presses (playerCanSeek),
 * so the shell must not offer them.
 * Called once after createWindow() and updated via thumbar:update IPC events.
 *
 * phlix-windows-014: the thumbar is Windows shell chrome. Electron tolerated
 * the call on other platforms as a SILENT no-op — on a Linux dev host that
 * told you nothing. The guard below makes the skip explicit; the Windows path
 * is unchanged.
 */
export function setupThumbarButtons(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (process.platform !== 'win32') return; // phlix-windows-014 — see docblock

  const buttons: ThumbarButton[] = [
    {
      tooltip: t('thumbar.previous'),
      icon: loadThumbarGlyph('thumbar-previous'),
      // MW-114: greyed with no live session — mirrors the tray transport rows.
      // windows-009 fix r1 (review d23gw major): the SEEK legs mirror the
      // SEEKABLE half (live && total > 0) — over a durationless live stream
      // the renderer drops every media-rewind press (playerCanSeek), so an
      // enabled button here would be a row that lies.
      // ThumbarButton carries no `enabled` field; Electron's Windows backend
      // reads the flags list ('disabled' greys the button natively).
      flags: transportSessionSeekable ? ['enabled'] : ['disabled'],
      click: () => mainWindow?.webContents.send('media-rewind')
    },
    {
      tooltip: isPlaying ? t('thumbar.pause') : t('thumbar.play'),
      icon: loadThumbarGlyph(isPlaying ? 'thumbar-pause' : 'thumbar-play'),
      flags: transportSessionLive ? ['enabled'] : ['disabled'],
      click: () => mainWindow?.webContents.send('media-play-pause')
    },
    {
      tooltip: t('thumbar.next'),
      icon: loadThumbarGlyph('thumbar-next'),
      // windows-009 fix r1: seek leg — see the previous button's comment.
      flags: transportSessionSeekable ? ['enabled'] : ['disabled'],
      click: () => mainWindow?.webContents.send('media-forward')
    }
  ];

  mainWindow.setThumbarButtons(buttons);
}

/**
 * Records the renderer's play/pause state and refreshes the thumbar trio.
 *
 * phlix-windows-048: the old docblock lied twice. (1) Electron offers no
 * in-place thumbar update — setThumbarButtons() is a full replacement, so
 * this DOES rebuild the button array; the prose now tells the truth.
 * (2) The renderer legitimately reports the same state twice per transition
 * (the reactive playback mirror and the synchronous send in
 * onMediaPlayPause — tests/unit/thumbar.test.ts pins both shapes), so the
 * native trio was rebuilt twice per play/pause. The change-gate below
 * collapses duplicate reports into exactly ONE rebuild per real state
 * transition; the thumbar:update IPC handler stays the single receiving
 * site.
 */
function updateThumbarPlayState(playing: boolean): void {
  if (playing === isPlaying) return;
  isPlaying = playing;
  setupThumbarButtons();
}

function ensurePowerBlocker(start: boolean): void {
  if (start) {
    if (powerBlockerId === null || !powerSaveBlocker.isStarted(powerBlockerId)) {
      powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
      log.info(`[power] Display sleep blocked (id: ${powerBlockerId})`);
    }
  } else {
    if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
      powerSaveBlocker.stop(powerBlockerId);
      log.info(`[power] Display sleep unblocked (id: ${powerBlockerId})`);
    }
    powerBlockerId = null;
  }
}

/**
 * S-windows-03 (phlix-windows-011): the single install path for a staged
 * update. Shared by the downloaded toast's click and the Help-menu row so
 * both surfaces mean the same command. `isQuitting` first (the before-quit
 * law then lets the exit through instead of hiding to tray); the two false
 * flags mean NON-silent — under the NSIS `oneClick: false` config this
 * opens the assisted installer wizard, it is not a silent swap.
 */
function installDownloadedUpdate(): void {
  isQuitting = true;
  autoUpdater.quitAndInstall(false, false);
}

/**
 * S-windows-03 (phlix-windows-011): the update-downloaded arm, extracted as
 * the single named handler (exported so S-windows-28's wiring work can
 * delegate rather than re-extract). Two changes beyond shape:
 *
 * 1. The install affordance no longer rides the toast. The old arm routed
 *    its ONLY quitAndInstall through `notifyUser`'s onClick and ignored the
 *    boolean return — with notifications off or unsupported the click never
 *    existed, so a user who opted out had NO way to install a staged
 *    update. `createMenu()` now runs BEFORE the toast attempt: the Help
 *    menu carries an install row for as long as the status is 'downloaded',
 *    independent of toast delivery (a menu rebuild is not a notification —
 *    the opt-out silence law stays honored; the tray keeps no install row,
 *    so only the application menu is rebuilt).
 * 2. The renderer 'update:downloaded' push is REMOVED (S-windows-04 audit,
 *    phlix-windows-068): no renderer surface consumes it and none is planned —
 *    the updater UX is main-driven end to end (Help-menu install row + native
 *    toast, both wired above). Item 1 (the extraction) is unchanged; only the
 *    send-into-void leg retires, together with its preload listener and doc
 *    row, per the step's audit law (subscriber or removed together).
 */
export function handleUpdateDownloaded(info: { version: string }): void {
  updateState.status = 'downloaded';
  updateState.version = info.version;
  // windows-053: a completed download retires the no-progress watchdog.
  clearDownloadStallWatchdog();
  log.info(`[updater] Update downloaded: ${info.version}`);

  // S-windows-04 (phlix-windows-068): the old 'W4.9: Notify renderer' send of
  // 'update:downloaded' is retired here — its last recorded law ("do NOT
  // auto-restart silently") is honored structurally: nothing restarts without
  // the explicit menu/toast click, and the renderer had no consumer.
  // phlix-windows-011: materialise the menu affordance BEFORE the toast is
  // even attempted, so it exists when notifyUser below declines.
  createMenu();

  // W4.7/M-WINDOWS-40: pref-gated install prompt — user chooses when to
  // restart; the click wiring shares the menu row's install path.
  notifyUser(t('updater.readyTitle'), t('updater.readyBody', { version: info.version }), {
    budget: 'updater',
    onClick: installDownloadedUpdate
  });
}

/**
 * windows-001 (S-win-001): the honest reply under MSIX package identity.
 * A Store-installed Phlix has no GitHub updater feed (the appx carries no
 * app-update.yml — CI-belted by scripts/assert-appx-no-feed.mjs) and
 * quitAndInstall against a containerised install is unsound, so the Store —
 * not this app — owns updates. Both manual-check entries (Help menu +
 * update:check-for-updates IPC) answer with this instead of arming a check
 * that could only ENOENT, and setupAutoUpdater skips all scheduling. Rides
 * answerManualCheck like every other owed reply: toast first, modal fallback
 * for the notifications-opted-out user (MW-112 law).
 */
function reportStoreManagedUpdates(): void {
  log.info('[updater] Update check declined — Microsoft Store package identity owns updates (windows-001)');
  answerManualCheck(t('updater.storeManagedTitle'), t('updater.storeManagedBody'));
}

/**
 * windows-054 (S-win-029): true when the RUNNING build is itself a semver
 * prerelease — a hyphen-led suffix after the MAJOR.MINOR.PATCH core
 * (e.g. 1.2.3-beta.1, 1.1.0-rc.1). Build metadata (+build) is not a
 * prerelease. This mirrors what electron-updater's own
 * hasPrereleaseComponents(currentVersion) computes in its constructor
 * (AppUpdater.js:218), so the channel decision stays semver-faithful without
 * pulling a new runtime dependency into the main process.
 */
function runningVersionIsPrerelease(): boolean {
  return /^\d+\.\d+\.\d+-/.test(app.getVersion());
}

/**
 * windows-053 (S-win-029): (re-)arm the no-progress watchdog. Called when a
 * download starts and on EVERY download-progress tick — the timer measures
 * silence between ticks, so an honest-but-slow download keeps resetting it and
 * is never convicted. A prior arm is always cleared first: one download, one
 * live timer.
 */
function armDownloadStallWatchdog(): void {
  clearDownloadStallWatchdog();
  _downloadStallTimer = setTimeout(() => {
    _downloadStallTimer = null;
    // The timer only convicts a status still parked at 'downloading'. A
    // terminal event that clears the arm (downloaded/error) or moves it on
    // (a newer check) runs first in those races, so 'downloading' here means
    // genuinely no progress for DOWNLOAD_STALL_TIMEOUT_MS.
    if (updateState.status !== 'downloading') return;
    log.warn(`[updater] Download stalled — no progress for ${DOWNLOAD_STALL_TIMEOUT_MS} ms; falling back to error so rechecks and manual clicks recover (windows-053)`);
    updateState.status = 'error';
    updateState.error = 'download-stalled';
    updateState.progress = undefined;
    // A stalled download of a MANUAL request owes the same visible answer the
    // non-offline error arm gives (M-WINDOWS-12 law: a request that ends must
    // answer). Automatic downloads never set manualUpdateCheckPending, so this
    // stays silent for the boot/6h paths (W4.9 no-noise doctrine).
    if (manualUpdateCheckPending) {
      manualUpdateCheckPending = false;
      answerManualCheck(t('updater.checkFailedTitle'), t('updater.checkFailedBody'));
    }
  }, DOWNLOAD_STALL_TIMEOUT_MS);
}

/** windows-053 (S-win-029): retire the watchdog. Safe to call from any arm —
 * clearing an unarmed timer is a no-op and the handle is nulled either way. */
function clearDownloadStallWatchdog(): void {
  if (_downloadStallTimer) {
    clearTimeout(_downloadStallTimer);
    _downloadStallTimer = null;
  }
}

// W4.9: Auto-updater — user-controlled update with notification on ready
function setupAutoUpdater(): void {
  autoUpdater.logger = log;
  autoUpdater.autoDownload = false;
  // windows-054 (S-win-029): the vendor AppUpdater constructor sets
  // allowPrerelease = hasPrereleaseComponents(currentVersion) (AppUpdater.js:218),
  // i.e. true for a prerelease build. The old UNCONDITIONAL `= false` here
  // hard-defeated that: a beta/prerelease install got NO updates at all (only
  // an exact-version stable would match), an undeclared dead channel. The
  // stable-only policy is for STABLE installs; a prerelease install keeps the
  // vendor-derived true so it stays on its own channel. Semver is decided
  // locally (runningVersionIsPrerelease) — no new runtime dep.
  if (!runningVersionIsPrerelease()) {
    autoUpdater.allowPrerelease = false;
  }

  autoUpdater.on('checking-for-update', () => {
    updateState.status = 'checking';
    updateState.error = undefined;
    // windows-053: a fresh check supersedes any in-flight download — retire a
    // stale watchdog so it cannot convict the new check's (not yet started)
    // download.
    clearDownloadStallWatchdog();
    log.info('[updater] Checking for updates...');
  });

  autoUpdater.on('update-available', (info) => {
    updateState.status = 'available';
    updateState.version = info.version;
    // M-WINDOWS-12: this arm's own "Update Available" toast IS the answer to
    // a manual request — consume the pending flag so the following
    // download-progress/update-downloaded cycle (or a later automatic
    // not-available) cannot fire a second "you're up to date" reply.
    // MW-112: capture the request state BEFORE consuming it — when the toast
    // path refuses (notifications opted out), the manual reply rides the
    // modal fallback instead of dying silent.
    const wasManualCheck = manualUpdateCheckPending;
    manualUpdateCheckPending = false;
    log.info(`[updater] Update available: ${info.version}`);

    // S-windows-04 (phlix-windows-068): renderer 'update:available' push
    // retired — zero consumers; the reply below (toast or manual-check modal)
    // is the user-facing surface.

    // M-WINDOWS-40: through notifyUser, so the notificationsEnabled opt-out
    // (and payload law) govern this origin too. Its own updater budget
    // (windows-040): trusted and rare, but never sharing a window with the
    // renderer path — in either starvation direction.
    if (wasManualCheck) {
      // WIN-8: the dialog fallback (notifications opted out) gets its own
      // body + a real Download button instead of the toast's "Click to download".
      answerManualCheck(t('updater.availableTitle'), t('updater.availableBody', { version: info.version }), () => {
        autoUpdater.downloadUpdate();
        updateState.status = 'downloading';
        // windows-053: a manual download is the case that must never strand the
        // user — arm the no-progress watchdog so a stall falls back to error
        // and re-opens both recovery paths.
        armDownloadStallWatchdog();
      }, {
        body: t('updater.availableDialogBody', { version: info.version }),
        downloadLabel: t('updater.downloadButton'),
        laterLabel: t('updater.laterButton')
      });
    } else {
      notifyUser(t('updater.availableTitle'), t('updater.availableBody', { version: info.version }), {
        budget: 'updater',
        onClick: () => {
          autoUpdater.downloadUpdate();
          updateState.status = 'downloading';
          // windows-053: same watchdog on the toast-click download.
          armDownloadStallWatchdog();
        }
      });
    }
  });

  // M-WINDOWS-12 [review windows__gameux M1]: the previously-missing arm.
  // "No updates" is the steady state of EVERY check, and without this handler
  // the status set by 'checking-for-update' never left 'checking' for the life
  // of the process: the menu guard and the 6-hour periodic check (both keyed
  // on idle/error) early-returned forever, making "Check for updates" a
  // permanent silent no-op after the first launch. Resetting to idle here
  // un-jams both paths; a user-requested check additionally gets the visible
  // reply below, delivered through the same main-process Notification surface
  // the update-available/update-downloaded arms already use (no renderer
  // channel, no new UI surface). The version shown is the one running — the
  // emitted UpdateInfo describes the latest feed release, which on a
  // downgrade-refusal may be older than current.
  autoUpdater.on('update-not-available', () => {
    updateState.status = 'idle';
    updateState.version = undefined;
    updateState.progress = undefined;
    updateState.error = undefined;
    log.info('[updater] No update available — already on the latest version');

    if (manualUpdateCheckPending) {
      manualUpdateCheckPending = false;
      // M-WINDOWS-40: pref-gated like every other origin (own-updater-budget
      // reply since windows-040).
      // MW-112: the reply is owed to a user who asked, so a refused toast
      // (opt-out / unsupported) falls through to the modal answer.
      answerManualCheck(t('updater.notAvailableTitle'), t('updater.notAvailableBody', { version: app.getVersion() }));
    }
  });

  autoUpdater.on('download-progress', (progress) => {
    updateState.status = 'downloading';
    updateState.progress = progress.percent;
    // windows-053: every tick re-arms the watchdog — it measures the GAP
    // between ticks, so only a download that goes silent convicts.
    armDownloadStallWatchdog();
    // S-windows-04 (phlix-windows-068): renderer 'update:progress' push
    // retired — zero consumers; progress state stays readable via the
    // update:get-status invoke (and the updater log).
  });

  // S-windows-03 (phlix-windows-011): thin registration — the arm body now
  // lives in the exported handleUpdateDownloaded above (menu affordance
  // independent of toast delivery + delegation point for S-windows-28).
  autoUpdater.on('update-downloaded', handleUpdateDownloaded);

  autoUpdater.on('error', (err) => {
    // M-WINDOWS-12: an error terminates the in-flight check; consume any
    // pending manual request so it cannot leak into a later automatic
    // not-available and fabricate a "you're up to date" toast.
    // R-WINDOWS-09: capture the pending state BEFORE consuming — a
    // NON-offline failure of a user-requested check now answers visibly
    // below, mirroring the M-WINDOWS-12 not-available reply.
    const wasManualCheck = manualUpdateCheckPending;
    manualUpdateCheckPending = false;
    // windows-053: an error (of any class) terminates the download too — retire
    // the no-progress watchdog so it cannot convict a later, unrelated state.
    clearDownloadStallWatchdog();
    // W4.9: Handle offline and rate-limited cases quietly — no user-facing noise
    const message = err.message ?? String(err);
    if (
      message.includes('net::ERR_') ||
      message.includes('rate limit') ||
      message.includes('404') ||
      message.includes('ENOTFOUND') ||
      message.includes('ECONNREFUSED') ||
      // M-WINDOWS-23: the dev failure mode — a manual check in an unpackaged
      // tree has no updater manifest to read. Quiet warn, not a scary error.
      message.includes('app-update.yml') ||
      message.includes('ENOENT')
    ) {
      log.warn(`[updater] Update check failed (likely offline): ${message}`);
      updateState.status = 'idle';
      updateState.error = undefined;
      // windows-053 [REL-005/WEBERR-006]: the offline arm used to reset to idle
      // in silence even for a manual request — a user who clicked "Check for
      // updates" while offline got NO reply (the genuine-error arm below always
      // answered). The no-noise doctrine is preserved for the AUTOMATIC path:
      // boot/6h checks never set manualUpdateCheckPending, so wasManualCheck is
      // false there and they stay quiet. Only the explicit click earns the
      // honest "could not check right now" answer (checkFailed copy — never
      // "you're up to date", which an offline failure cannot claim).
      if (wasManualCheck) {
        answerManualCheck(t('updater.checkFailedTitle'), t('updater.checkFailedBody'));
      }
    } else {
      log.error(`[updater] Error: ${message}`);
      updateState.status = 'error';
      updateState.error = message;
      // R-WINDOWS-09 [review riders W9]: the manual reply this check earned.
      // Before this arm, a genuine (non-offline) failure of a user-requested
      // check was log+state only — the user saw silence. Copy is generic on
      // purpose: err.message can carry URLs/provider internals, and raw
      // provider text is exactly what the notification payload law rejects.
      if (wasManualCheck) {
        // MW-112: same owed-answer fallback as the not-available reply.
        answerManualCheck(t('updater.checkFailedTitle'), t('updater.checkFailedBody'));
      }
    }
  });

  // M-WINDOWS-23: automatic update checks are a packaged-install behavior.
  // In dev, electron-updater hunts the packaging-time app-update.yml every
  // tick and only ever ENOENTs; the menu/IPC manual paths stay open below.
  // windows-001 (S-win-001): the gate is package identity, not packaging
  // alone — a Store install has no feed to check and the Store owns updates,
  // so BOTH the boot one-shot and the 6h periodic stay unscheduled there.
  if (app.isPackaged && !hasMsixPackageIdentity()) {
    // W4.9: Check after a short delay — do not block first paint
    // phlix-windows-041: handle stored; cleared in before-quit.
    _initialUpdateCheckTimer = setTimeout(() => {
      autoUpdater.checkForUpdates().catch((err) => {
        log.warn(`[updater] Initial check error: ${err.message}`);
      });
    }, 5000);

    // W4.9: Periodic check every 6 hours
    _updateCheckTimer = setInterval(() => {
      // WIN-9: 'available' re-arms too — a dismissed toast must not leave the
      // update undiscoverable; the re-check re-raises the available toast.
      if (updateState.status === 'idle' || updateState.status === 'error' || updateState.status === 'available') {
        autoUpdater.checkForUpdates().catch((err) => {
          log.warn(`[updater] Periodic check error: ${err.message}`);
        });
      }
    }, 6 * 60 * 60 * 1000);
  }
}

/**
 * M-WINDOWS-37: re-resolve the tray tooltip from the live playing state.
 * Change-gated — a per-progress-tick setToolTip would churn the native tray
 * with no visible benefit; the only interesting events are transitions.
 */
function syncTrayTooltip(): void {
  if (!tray) return;
  const label = trayTooltipFor(trayTooltipPlaying, {
    idle: t('tray.tooltip'),
    playing: t('tray.tooltipPlaying')
  });
  if (label === lastTrayTooltip) return;
  tray.setToolTip(label);
  lastTrayTooltip = label;
}

/**
 * M-WINDOWS-09: ask the user whether to reload after a renderer-process
 * death. Deliberately non-blocking (.then, never awaited): the gone-handler
 * must return. Quit-shutdown must not be nagged by a dying window, and the
 * reload rides the same did-start-loading re-arm the boot path uses (the
 * renderer re-announces 'deeplink:ready' after mounting).
 */
function crashRecoveryDialog(): void {
  if (isQuitting) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  dialog.showMessageBox(mainWindow, {
    type: 'error',
    title: t('crash.title'),
    message: t('crash.message'),
    buttons: [t('crash.reload'), t('crash.dismiss')],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  }).then((response) => {
    if (response.response === 0 && mainWindow && !mainWindow.isDestroyed()) {
      // w10/L1 (windows__exploiter 2): reload() re-commits whatever document
      // is current — and top-level http(s) navigations stay permitted by
      // design (M-WINDOWS-18), so a renderer can legitimately die on a
      // FOREIGN page. "Recovering" into that bridge-less corpse page is not
      // recovery: the route now mirrors the boot law — reload only our own
      // app:// shell, otherwise re-enter through PROD_BOOT_URL.
      if (mainWindow.webContents.getURL().startsWith('app://-')) {
        mainWindow.webContents.reload();
      } else {
        void mainWindow.loadURL(PROD_BOOT_URL);
      }
    }
  });
}

/**
 * The tray's right-click menu. Extracted (m11/M6) so `refreshShellMenus()` can
 * rebuild it in lockstep with the app menu whenever a shared toggle flips.
 */
export function buildTrayMenuTemplate(): Electron.MenuItemConstructorOptions[] {
  return [
    { label: t('tray.show'), click: () => restoreWindow(mainWindow, restoreProbe(mainWindow)) },
    { type: 'separator' },
    // MW-114: transport rows state the session truth — disabled (greyed, not
    // clickable) while the renderer has nothing loaded to receive them.
    { label: t('tray.playPause'), enabled: transportSessionLive, click: () => mainWindow?.webContents.send('media-play-pause') },
    { label: t('tray.stop'), enabled: transportSessionLive, click: () => mainWindow?.webContents.send('media-stop') },
    { type: 'separator' },
    makeToggleMenuItem('minimizeToTray', t('tray.minimizeToTray')),
    makeToggleMenuItem('notificationsEnabled', t('menu.notifications')),
    { type: 'separator' },
    { label: t('tray.quit'), click: () => {
      isQuitting = true;
      app.quit();
    }}
  ];
}

export function createTray(): void {
  // M-WINDOWS-14: prefer the multi-size .ico — the shell then picks the entry
  // that matches the taskbar DPI itself, instead of one forced 16px resize
  // (wrong at 125/150% scaling). nativeImage decodes ico on win32; where it
  // cannot (non-Windows test venues, odd installs) isEmpty() trips and the
  // PNG-master path below runs with its explicit resize.
  const icoPath = path.join(__dirname, '../../build/icon.ico');
  const pngPath = path.join(__dirname, '../../build/icon.png');
  const fromIco = nativeImage.createFromPath(icoPath);
  const icon = fromIco.isEmpty() ? nativeImage.createFromPath(pngPath) : fromIco;

  if (icon.isEmpty()) {
    log.error(`[tray] Icon not found at ${icoPath} or ${pngPath}, skipping tray creation`);
    return;
  }

  tray = new Tray(fromIco.isEmpty() ? icon.resize({ width: 16, height: 16 }) : icon);

  syncTrayTooltip();
  tray.setContextMenu(Menu.buildFromTemplate(buildTrayMenuTemplate()));

  // M-WINDOWS-03: while the window is hidden there is NO taskbar button to
  // click — Windows emits no restore event of its own (the macOS 'activate'
  // equivalent does not exist here), so the tray icon is the primary re-entry
  // surface and it must work. Double-click is the Windows tray idiom
  // (docs/api/tray.md: 'double-click' *macOS* *Windows*); single-click
  // restores too because most users try it first. A real double-click fires
  // click+click+double-click in burst; restoreWindow() is idempotent for a
  // live window (visible+focused → focus() only), so the burst is safe.
  // windows-072 (S-win-030, review XPLAT-003): this pair is WINDOWS tray
  // semantics by design. 'double-click' is emitted only on macOS/Windows
  // (docs/api/tray.md), and single-click-to-restore mirrors the Windows shell
  // habit this client ships for. The Linux dev leg exercises only a partial
  // tray — AppIndicator-style hosts vary in whether a 'click' event fires at
  // all — so nothing here may be load-bearing for packaged behavior, and no
  // Linux click semantics are promised by it.
  tray.on('click', () => {
    restoreWindow(mainWindow, restoreProbe(mainWindow));
  });
  tray.on('double-click', () => {
    restoreWindow(mainWindow, restoreProbe(mainWindow));
  });
}

/**
 * Built lazily (at createMenu time, after app-ready) so the labels resolve
 * through the i18n locale captured on ready. Exported for unit-testing of menu
 * configuration.
 * m10 (review gameux #3): the transport rows used to DISPLAY `Space`/`Left`/
 * `Right` while carrying `registerAccelerator: false` — a promise the menu
 * bound nothing; the keys work via the renderer-side document relay
 * (`src/renderer/electronBridge.ts`, window-scoped and text-input-aware) and
 * the player's own engine. A row that advertises a hotkey the shell does not
 * register breaks whenever focus sits elsewhere, so the transport rows carry
 * no accelerator at all. F11 stays: it IS a real registered menu accelerator.
 * w10/L1 (review windows__gameux 7): the discoverability the stripped hints
 * took away returns as a DISABLED info row naming the bare keys and their
 * scope — it registers nothing and responds to no click, so the m10 law stays
 * whole: no menu row promises a key the shell does not globally own.
 * windows-005: transport rows mirror the tray/thumbar MW-114 gate — enabled
 * only while a session is live; refreshTransportSurfaces() rebuilds this menu
 * on the transition. Fullscreen and the hint row are not transport commands.
 * windows-009 fix r1 (review d23gw major): rewind/fastForward ride the
 * SEEKABLE mirror (live && total > 0) — over a durationless stream the
 * renderer drops their IPC (playerCanSeek), so the rows must say so.
 */
export function buildPlaybackMenuTemplate(): Electron.MenuItemConstructorOptions[] {
  return [
    { label: t('menu.playPause'), enabled: transportSessionLive, click: () => mainWindow?.webContents.send('media-play-pause') },
    { label: t('menu.stop'), enabled: transportSessionLive, click: () => mainWindow?.webContents.send('media-stop') },
    { type: 'separator' },
    { label: t('menu.rewind'), enabled: transportSessionSeekable, click: () => mainWindow?.webContents.send('media-rewind') },
    { label: t('menu.fastForward'), enabled: transportSessionSeekable, click: () => mainWindow?.webContents.send('media-forward') },
    { type: 'separator' },
    { label: t('menu.fullscreen'), accelerator: 'F11', click: () => toggleFullscreen() },
    { type: 'separator' },
    { label: t('menu.keyboardShortcutsHint'), enabled: false }
  ];
}

/**
 * m11 (review gameux #4): the notification preference had a reader (`notifyUser`
 * gates on it) and NO writer anywhere — the in-app opt-out was un-flippable.
 * These checkbox items are the writer: one builder, shared by the tray context
 * menu and the View submenu, persisting on click and rebuilding both surfaces
 * so the two checkboxes never disagree. The toast gate reads the store live on
 * every notification, so a flip takes effect immediately.
 */
type TogglePrefsKey = 'minimizeToTray' | 'notificationsEnabled';

function makeToggleMenuItem(key: TogglePrefsKey, label: string): Electron.MenuItemConstructorOptions {
  return {
    label,
    type: 'checkbox',
    // Both prefs are default-on: minimizeToTray true, notificationsEnabled true
    // (the latter is the reader's default at notifyUser — kept in lockstep).
    checked: store.get(key, true),
    click: (menuItem) => {
      store.set(key, menuItem.checked);
      refreshShellMenus();
    }
  };
}

/**
 * M6 (review casualgamer): README taught "toggleable from the View menu" while
 * the only toggle lived in the tray context menu — a surface that exists only
 * while the icon is present and needs right-click knowledge. The View submenu
 * now carries the same checkboxes; refreshShellMenus() rebuilds both menus on
 * any flip so tray and View stay consistent.
 */
function refreshShellMenus(): void {
  createMenu();
  if (tray && !tray.isDestroyed()) {
    tray.setContextMenu(Menu.buildFromTemplate(buildTrayMenuTemplate()));
  }
}

/**
 * windows-006 (S-win-007): the conditional half of the M-WINDOWS-16 law —
 * active sessions run full-rate, an idle hidden renderer does not.
 *
 * `backgroundThrottling: false` is right for a window with work to do: a live
 * transport session keeps ticking playback:progress, holding the websocket
 * and driving the SyncPlay clock, and behind the tray those timers ARE the
 * app. It is wrong for a hidden window holding nothing — that renderer runs
 * its polling timers and Vue re-renders at full rate behind a surface nobody
 * can see, for a tray residency that has no promised end.
 *
 * The law is the conjunction: throttle only with NO live transport session
 * AND the window NOT visible. Either half alone is wrong — visible+idle is
 * someone browsing the library (throttling it stutters the UI), hidden+live
 * is exactly the tray-playback case M-WINDOWS-16 was written for. The
 * liveness half is also what keeps PiP and a tray/SMTC resume full-rate:
 * both imply media loaded, so a tick carrying the renderer's live witness
 * (windows-009: the `live` field, not total > 0) has already set
 * transportSessionLive and the throttle is off before the first frame is
 * asked for.
 *
 * Change-gated like the tray tooltip (M-WINDOWS-37) and the surfaces below
 * (MW-114): the call rides transitions, never ticks. rendererThrottled starts
 * null so the first evaluation always lands, whichever way it reads.
 */
function applyRendererThrottling(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  const throttle = !transportSessionLive && !mainWindow.isVisible();
  if (throttle === rendererThrottled) {
    return;
  }
  rendererThrottled = throttle;
  mainWindow.webContents.setBackgroundThrottling(throttle);
}

/**
 * MW-114 + windows-005: transport surfaces follow the session-liveness
 * transition — tray menu, the app-menu Playback transport rows, the thumbar
 * trio. Called ONLY from the change-gated progress arm, never per tick; the
 * boot templates already render the initial false state (no session yet).
 *
 * windows-006 (S-win-007): the renderer throttle joins this contract as the
 * fourth surface — this is the one transport-liveness transition point, so
 * the liveness half of the law needs no separate arm.
 */
function refreshTransportSurfaces(): void {
  // refreshShellMenus(): guarded tray rebuild + app-menu rebuild, whose
  // Playback transport rows now mirror transportSessionLive (windows-005).
  refreshShellMenus();
  setupThumbarButtons();
  applyRendererThrottling();
}

/**
 * M5 (review gameux #1): no Edit menu existed (native Clipboard rows) and no
 * context-menu handler was registered, so right-clicking a selection or an
 * input produced nothing — on Windows, right-click → Copy is THE platform
 * idiom. Edit-aware popup template: editable targets get the clipboard set +
 * Select All, selections (editable or not) get Cut/Copy, and a plain
 * non-editable click with no selection returns an empty template — nothing is
 * popped where a menu would be pure noise. Roles only: labels and accelerators
 * render through Electron's native, already-localized role strings.
 *
 * S-windows-20 (phlix-windows-045): the template is now provenance-aware —
 * see the trim arm inside.
 */
export function buildContextMenuTemplate(params: Electron.ContextMenuParams): Electron.MenuItemConstructorOptions[] {
  if (params.isEditable) {
    // S-windows-20 (phlix-windows-045): a foreign document's editable field
    // gets the reduced copy+paste pair ONLY. Undo/redo/cut/select-all are
    // this app's chrome capabilities leaking into a page the shell merely
    // hosts (the register's paste-into-attacker-page vector is weak — user
    // gesture required — but the menu itself is app-provenance-bound, so the
    // trim is the honest containment); copy stays (data out is the user's
    // right) and paste stays (the one write-gesture the user aims AT the
    // field themselves — suppressing it would strand autofill/paste on auth
    // pages). Register decision: TRIM, not suppress-off-persisted-base — the
    // desktop shell never renders the persisted base (or any server URL) as a
    // main-window document (thin-consumer law: the renderer is the local
    // app://- shell), so the only http(s) documents that can appear here ARE
    // foreign ones; a store-dependency classifier would add coupling for a
    // surface that only shows up mid-auth-redirect, where copy/paste of codes
    // is exactly what users need. The frame URL is classified through
    // isOwnDocument — the same law MW-120's title gate enforces. An ABSENT
    // frame URL (synthetic params; a real Electron context-menu event always
    // carries one) keeps the full template: absence is not evidence of
    // foreignness, and the M5 pins own that shape.
    if (params.frameURL && !isOwnDocument(params.frameURL, isDev)) {
      return [{ role: 'copy' }, { role: 'paste' }];
    }
    const template: Electron.MenuItemConstructorOptions[] = [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' }
    ];
    if (params.selectionText) {
      template.push({ role: 'cut' }, { role: 'copy' });
    }
    template.push({ role: 'paste' }, { role: 'selectAll' });
    return template;
  }
  if (params.selectionText) {
    return [{ role: 'copy' }];
  }
  return [];
}

function registerContextMenu(mainWindowRef: BrowserWindow): void {
  mainWindowRef.webContents.on('context-menu', (_event, params) => {
    const template = buildContextMenuTemplate(params);
    if (template.length === 0) return;
    const menu = Menu.buildFromTemplate(template);
    menu.popup({ window: mainWindowRef });
  });
}

/**
 * The application-menu template. Extracted and exported for law-testing
 * (m10/M5/M6/m11): M5 added the missing `editMenu` role submenu — Clipboard
 * rows with real, working accelerators and native localized labels; M6 and m11
 * added the two preference checkboxes to View so the documented toggle surface
 * actually exists. `createMenu()` below is the thin installer.
 */
export function buildAppMenuTemplate(): Electron.MenuItemConstructorOptions[] {
  // Role items below (quit/reload/forceReload/toggleDevTools/zoom/editMenu)
  // intentionally keep no explicit label — Electron renders roles with native,
  // already-localized strings, which beats anything this catalog could ship.
  // Fullscreen is NOT on that list: M-WINDOWS-41 removed its View-submenu role
  // entry so the labeled Playback row owns the F11 binding alone.
  return [
    {
      label: t('menu.file'),
      submenu: [
        { label: t('menu.settings'), accelerator: 'CmdOrCtrl+,', click: () => openSettings() },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    // M5 (review gameux #1): the Edit menu was simply absent — Undo/Redo/
    // Cut/Copy/Paste/Select-All had no menu surface at all.
    { role: 'editMenu' },
    {
      label: t('menu.playback'),
      submenu: buildPlaybackMenuTemplate()
    },
    {
      label: t('menu.view'),
      submenu: [
        // M-WINDOWS-32: the inspector trio is a development affordance. In a
        // production build it hands any keyboard user a DevTools shell and a
        // navigation reset, so it is compiled out of the menu at runtime —
        // zoom stays (end-user feature), dev builds keep everything.
        ...(isDev
          ? ([
              { role: 'reload' },
              { role: 'forceReload' },
              { role: 'toggleDevTools' },
              { type: 'separator' }
            ] satisfies Electron.MenuItemConstructorOptions[])
          : []),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        // M-WINDOWS-41: deliberately no togglefullscreen role entry here.
        // On Windows that role defaults to F11 — the same accelerator the
        // Playback submenu's labeled fullscreen row (above) binds explicitly —
        // so the old shape shipped one key on two menu rows with
        // last-registration-wins as Electron-internal trivia. The custom row
        // is now the single fullscreen entry: its label flows through the i18n
        // catalog, which native role labels cannot reach.
        { type: 'separator' },
        // M6/m11 (review casualgamer / gameux #4): the preference checkboxes —
        // README taught the View menu as the toggle surface ("toggleable from
        // the View menu") while only the tray context menu carried one, and
        // notificationsEnabled had no writer at all. Both prefs now flip from
        // either surface; refreshShellMenus() keeps tray and View in lockstep.
        makeToggleMenuItem('minimizeToTray', t('tray.minimizeToTray')),
        makeToggleMenuItem('notificationsEnabled', t('menu.notifications'))
      ]
    },
    {
      label: t('menu.help'),
      submenu: [
        { label: t('menu.about'), click: () => showAbout() },
        { type: 'separator' },
        // S-windows-03 (phlix-windows-011): install affordance independent of
        // toast delivery — materialised by handleUpdateDownloaded's menu
        // rebuild whenever a staged update is waiting. Opting out of
        // notifications must never strand a downloaded update un-installable.
        ...(updateState.status === 'downloaded'
          ? ([{
              label: t('menu.installUpdate', { version: updateState.version ?? '' }),
              click: () => installDownloadedUpdate()
            }] satisfies Electron.MenuItemConstructorOptions[])
          : []),
        { label: t('menu.checkForUpdates'), click: () => {
          // windows-001 (S-win-001): identity gate FIRST — under MSIX the
          // Store owns updates, so this row answers "managed by the Microsoft
          // Store" and never arms a check (no pending flag, no 'checking').
          if (hasMsixPackageIdentity()) {
            reportStoreManagedUpdates();
            return;
          }
          if (updateState.status === 'downloading' || updateState.status === 'checking') return;
          // M-WINDOWS-12: remember the user asked — the check's terminal
          // updater event answers (not-available → "latest version" toast).
          manualUpdateCheckPending = true;
          updateState.status = 'checking';
          autoUpdater.checkForUpdates().catch((err) => {
            log.warn(`[updater] Menu check error: ${err.message}`);
            manualUpdateCheckPending = false;
            updateState.status = 'idle';
          });
        }}
      ]
    }
  ];
}

function createMenu(): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildAppMenuTemplate()));
}

function openSettings(): void {
  mainWindow?.webContents.send('open-settings');
}

function toggleFullscreen(): void {
  if (!mainWindow) return;

  if (mainWindow.isFullScreen()) {
    mainWindow.setFullScreen(false);
  } else {
    mainWindow.setFullScreen(true);
  }
}

function showAbout(): void {
  const options: MessageBoxOptions = {
    type: 'info',
    title: t('about.title'),
    message: t('about.message'),
    detail: t('about.detail', { version: app.getVersion() })
  };
  // phlix-windows-039: sibling null-guard law (the answerManualCheck
  // pattern) — About is reachable while mainWindow is null (tray path,
  // closed window); the non-null assertion threw a TypeError there
  // instead of showing an unattached dialog.
  if (mainWindow) {
    dialog.showMessageBox(mainWindow, options);
  } else {
    dialog.showMessageBox(options);
  }
}

/**
 * M-WINDOWS-02: the explicit, user-facing surface for the version gate's ONE
 * blocking verdict (server reports a version below the minimum). Before this,
 * a too-old server produced only an electron-log line and a renderer boot
 * abort — permanently dark empty window, zero explanation.
 *
 * Enforcement policy is UNCHANGED (fail-open everywhere except the explicit
 * too-low report); this adds the missing explanation, nothing more. The
 * renderer complements the dialog with a persistent on-screen version
 * (src/renderer/main.ts renderIncompatibleServerScreen).
 *
 * Exported for tests (same seam idiom as setupAppProtocolHandler).
 */
export function showServerTooOldDialog(result: ServerVersionCheck): void {
  const options: MessageBoxOptions = {
    type: 'error',
    title: t('boot.tooOldTitle'),
    message: t('boot.tooOldMessage'),
    detail: t('boot.tooOldDetail', {
      serverVersion: result.serverVersion ?? t('boot.unknownVersion'),
      minimumVersion: result.minimumVersion
    })
  };
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  if (parent) {
    dialog.showMessageBox(parent, options);
  } else {
    dialog.showMessageBox(options);
  }
}

// IPC Handlers
// w10/L1 (review windows__exploiter 1, windows__secnet): deny-by-default
// sweep — the pure-read channels below answer NEUTRAL DEFAULTS to a foreign
// sender. The live in-app consumer is the preload-bridged main window, which
// always passes; a refusal only silences a hostile document's probing.
ipcMain.handle('get-app-path', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] get-app-path refused (m4)');
    return '';
  }
  return app.getPath('userData');
});

ipcMain.handle('get-version', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] get-version refused (m4)');
    return '';
  }
  return app.getVersion();
});

ipcMain.on('set-always-on-top', (event, value: unknown) => {
  if (!senderTrusted(event) || typeof value !== 'boolean') {
    log.warn('[ipc] set-always-on-top refused (m4 sender + m5 boolean-payload law)');
    return;
  }
  mainWindow?.setAlwaysOnTop(value);
});

ipcMain.on('minimize-to-tray', (event) => {
  // w10/L1: hiding the shell is a user-facing effect — the one pure-`on`
  // channel here was the sweep's most concrete gap (foreign document could
  // hide the window on demand). No return value, so refusal is simply silence.
  if (!senderTrusted(event)) {
    log.warn('[ipc] minimize-to-tray refused (m4 sender law)');
    return;
  }
  mainWindow?.hide();
});

ipcMain.handle('tray:get-minimize-to-tray', (event) => {
  // Refusal answers the store DEFAULT (true), never the live value — an
  // untrusted reader gets the same neutral answer a missing row would.
  if (!senderTrusted(event)) {
    log.warn('[ipc] tray:get-minimize-to-tray refused (m4)');
    return true;
  }
  return store.get('minimizeToTray', true);
});

ipcMain.on('tray:set-minimize-to-tray', (event, val: unknown) => {
  // m5: this key is read as a boolean at close time — a persisted stringified
  // 'false' would read truthy and silently turn every close into a hide.
  if (!senderTrusted(event) || typeof val !== 'boolean') {
    log.warn('[ipc] tray:set-minimize-to-tray refused (m4 sender + m5 boolean-payload law)');
    return;
  }
  store.set('minimizeToTray', val);
});

// Hub configuration handlers
// M-WINDOWS-11: hubUrl travels through encrypted custody (auth endpoint);
// activeServerId (opaque selection pointer) and connectionMode (enum) are
// not credential-bearing and stay plain store reads.
// M-WINDOWS-17: `hub:set-config` has zero callers — nothing shipped can enter hub
// mode (the thin-consumer renderer owns no settings form; the pinned @phlix/ui
// bundle never touches electronAPI). Machinery is live-tested and inert by design;
// README "Hub Mode (not yet enterable)" carries the user-facing truth, and the
// enterability seam is the v0.99.12-wave @phlix/ui rider (same wave as the
// tokenStore seam rider further down this file). Tripwires: tests/unit/hubModeStatus.test.ts.
ipcMain.handle('hub:get-config', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] hub:get-config refused — sender is not the current main window (m4)');
    return { hubUrl: null, activeServerId: null, connectionMode: 'direct' };
  }
  return {
    hubUrl: configCustody.read('hubUrl'),
    activeServerId: store.get('activeServerId', null),
    connectionMode: store.get('connectionMode', 'direct')
  };
});

// M-WINDOWS-34 (review windows__exploiter 6): config writes are validated AT
// THE BOUNDARY. Both handlers used to persist renderer-supplied values raw —
// file:/javascript:/cred-bearing URLs could poison the very inputs boot-time
// fetches and seeds trust, and non-string junk corrupted the store. Laws:
// hubUrl/serverUrl must be '' (the LEGAL clear-signal — main.ts
// onConnectionChange(url ?? '') depends on it) or pass isFetchableApiBase;
// activeServerId is an opaque id — a bounded non-blank string, deliberately
// NOT URL-shaped; connectionMode is the closed enum resolveConfig actually
// reads ({direct, hub}: anything !== 'direct' with a hubUrl enters hub mode,
// so invented values silently mis-route). Fields are judged independently —
// one malformed field cannot block its legal siblings. Refusal logs carry no
// raw values (M-WINDOWS-44 law). Returns true when every PRESENT field was
// accepted.
ipcMain.handle('hub:set-config', (event, config: { hubUrl?: string | null; activeServerId?: string | null; connectionMode?: string | null }) => {
  if (!senderTrusted(event)) {
    log.warn('[config] hub:set-config refused — sender is not the current main window (m4)');
    return false;
  }
  const raw = (config ?? {}) as Record<string, unknown>;
  let allAccepted = true;
  if (raw.hubUrl !== undefined) {
    // null keeps the legacy CLEAR meaning (store row becomes null = absent;
    // mainSecretCustody's no-phantom-envelope probe rides this path).
    if (raw.hubUrl === null || (typeof raw.hubUrl === 'string' && (raw.hubUrl === '' || isFetchableApiBase(raw.hubUrl)))) {
      configCustody.write('hubUrl', raw.hubUrl as string | null);
    } else {
      allAccepted = false;
      log.warn('[config] hub:set-config refused malformed hubUrl (http(s)/no-userinfo/host, empty-clear, or null law)');
    }
  }
  if (raw.activeServerId !== undefined) {
    if (raw.activeServerId === null || (typeof raw.activeServerId === 'string' && raw.activeServerId.trim().length > 0 && raw.activeServerId.length <= 512)) {
      store.set('activeServerId', raw.activeServerId as string | null);
    } else {
      allAccepted = false;
      log.warn('[config] hub:set-config refused malformed activeServerId (bounded non-blank string law)');
    }
  }
  if (raw.connectionMode !== undefined) {
    if (raw.connectionMode === null || raw.connectionMode === 'direct' || raw.connectionMode === 'hub') {
      store.set('connectionMode', raw.connectionMode as string | null);
    } else {
      allAccepted = false;
      log.warn('[config] hub:set-config refused unknown connectionMode (vocabulary: direct|hub)');
    }
  }
  return allAccepted;
});

// Direct server URL handlers — M-WINDOWS-11: custody-sealed (see hubUrl above).
ipcMain.handle('app:get-server-url', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] app:get-server-url refused — sender is not the current main window (m4)');
    return null;
  }
  return configCustody.read('serverUrl');
});

ipcMain.handle('app:set-server-url', (event, url: string | null) => {
  if (!senderTrusted(event)) {
    log.warn('[config] app:set-server-url refused — sender is not the current main window (m4)');
    return false;
  }
  // M-WINDOWS-34: same boundary law as hub:set-config — '' AND null are the
  // legal clears (null = legacy absent-row write the custody probes); any
  // other value must be a plain http(s) origin without userinfo.
  if (url !== null && (typeof url !== 'string' || (url !== '' && !isFetchableApiBase(url)))) {
    log.warn('[config] app:set-server-url refused non-http(s)/malformed value (http(s)/no-userinfo/host, empty- or null-clear law)');
    return false;
  }
  configCustody.write('serverUrl', url);
  return true;
});

// W7.6: runtime server version enforcement — verify server meets minimum version before boot completes
// M-WINDOWS-02: the gate now carries its own explanation — the handler returns the
// structured verdict (versions included) and raises an explicit error dialog on the
// sole blocking outcome, instead of the user seeing a permanently dark window.
ipcMain.handle('app:check-server-version', async (event, { apiBase }: { apiBase: string }): Promise<ServerVersionCheck> => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] app:check-server-version refused — sender is not the current main window (m4)');
    // The byte-identical 'probe could not run' verdict (versionCheck INACTIVE
    // arms): fail-closed here must not fabricate a blocking dialog.
    return { compatible: true, serverVersion: null, minimumVersion: MIN_SERVER_VERSION };
  }
  // m19 (review batch 10): this handler is a MAIN-PROCESS fetch primitive and
  // isFetchableApiBase deliberately keeps loopback legal — a renderer-supplied
  // base made the channel a LAN/loopback timing/error oracle that bypasses
  // CORS (main-process fetch, error-class echo). The probe is now constrained
  // to the PERSISTED serverUrl; the argument stays in the wire shape (preload
  // + docs unchanged for consumers) but is deliberately ignored.
  void apiBase;
  const persisted = configCustody.read('serverUrl') ?? '';
  // S-windows-07 (phlix-windows-008): ONE GET of /system/info per boot. The
  // probe carries the endpoint outcome; `result` is the pinned three-member
  // ServerVersionCheck wire shape (the parity guard's body stays at three —
  // the outcome rides the internal type, never the IPC payload).
  const probe = await probeServerVersion(persisted);
  const result: ServerVersionCheck = {
    compatible: probe.compatible,
    serverVersion: probe.serverVersion,
    minimumVersion: probe.minimumVersion
  };
  if (!probe.compatible) {
    showServerTooOldDialog(result);
    return result;
  }
  // S-win-017 (windows-015): probe-stack divergence, named once and visibly.
  // The gate now issues its GET through electron.net.fetch — the same
  // Chromium session/proxy stack this renderer runs on — so a base the probe
  // could not reach AT ALL (answered:false: refused/timeout, not an HTTP
  // answer) while the calling document has demonstrably loaded and is
  // executing (this IPC is itself the proof) means the two paths still
  // disagree. The fail-open posture is unchanged; this line is the operator
  // breadcrumb for that case. Value-free per the M-WINDOWS-44 log law.
  if (probe.systemInfo && !probe.systemInfo.answered) {
    log.warn('[ipc] app:check-server-version: probe-stack divergence — the gate could not reach the persisted base while the renderer loaded fine on the shared session stack; min-server-version enforcement INACTIVE for this boot');
  }
  // M7 (review batch 10): the gate did not run (serverVersion null). The
  // commonest reason is a HUB address persisted as serverUrl — the Connect
  // screen persists any URL, a hub has no /system/info, and the estate
  // fail-open law keeps the mismatch silent. Confirm the hub shape from the
  // route signatures (versionCheck.detectHubShapedBase) and NAME the mistake
  // through the pref-gated notification surface instead of leaving the user
  // staring at an empty Browse.
  //
  // S-windows-07 split: the confirmation runs ONLY when /system/info
  // actually answered with a not-OK status (a spoke-without-the-route host —
  // old server or hub). A host that never spoke (timeout/refused,
  // answered:false) is skipped entirely: it is unknown, not hub-shaped, and
  // interrogating a hung address again serialized the boot on up to three
  // 5s timers. The outcome from the gate's single fetch is passed as `prior`
  // so the detector never re-GETs /system/info (one-response reuse law in
  // versionCheck.ts).
  if (
    probe.serverVersion === null &&
    persisted &&
    isFetchableApiBase(persisted) &&
    probe.systemInfo?.answered &&
    await detectHubShapedBase(persisted, probe.systemInfo)
  ) {
    log.warn('[ipc] app:check-server-version: base is hub-shaped — desktop hub mode is not enterable (M7)');
    notifyUser(t('net.hubTitle'), t('net.hubBody'), { budget: 'hub' });
  }
  return result;
});

/**
 * Returns a stable, per-installation device identifier.
 *
 * On first call a UUID-based ID is generated and persisted through the
 * M-WINDOWS-11 encrypted custody (safeStorage/DPAPI-sealed envelope in
 * config.json; legacy plaintext rows migrate transparently on read).
 * Subsequent calls return the same ID for the lifetime of the installation.
 * The ID is sent to the server as `X-Phlix-Device-ID` via `buildPhlixHeaders`.
 */
ipcMain.handle('app:get-device-id', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] app:get-device-id refused — sender is not the current main window (m4)');
    return null;
  }
  let deviceId = configCustody.read('deviceId');
  if (!deviceId) {
    deviceId = `windows-${randomUUID()}`;
    configCustody.write('deviceId', deviceId);
  }
  return deviceId;
});

// ---------------------------------------------------------------------------
// M-WINDOWS-11 — renderer token vault (secrets.json, DPAPI-sealed).
//
// The auth tokens are minted and READ BY THE RENDERER via the vendored
// @phlix/ui; since review fix M4 (2026-11-03) boot() passes
// src/renderer/safeStorageTokenStore.ts through the v0.99.12+ `tokenStore`
// seam, so on packaged boots every token/user row seals through exactly
// these four channels into main-process safeStorage custody (plaintext
// pre-M4 localStorage rows are folded across on first boot, vault-wins).
// Browser-dev documents without the preload bridge keep the vendored
// localStorage store — a dev-context posture, never a packaged one.
//
// Protocol law:
//   - sendSync, not invoke: the ui TokenStore contract is synchronous, and
//     the main side of every handler here is pure in-memory crypto — no I/O
//     stall beyond electron-store's own (already synchronous) writes.
//   - a sender check mirrors the 'deeplink:ready' precedent: only the
//     CURRENT main window's webContents may open the vault (defense in
//     depth behind the M-WINDOWS-10 preload trust gate).
//   - keys/values are guarded by src/main/secretStore.ts; a rejected shape
//     answers null/false and never echoes the offending input to the log.
//   - windows-035 (APPSEC-003 / WEBAUTH-004): the KEY NAME is law in main,
//     not convention in the renderer — get/set/delete answer only for the
//     custody allowlist (VAULT_KEY_ALLOWLIST in secretStore.ts); any other
//     name fails closed null/false without touching the store.
//   - separate file from config.json: renderer-minted rows never interleave
//     with main-owned settings, and a corrupt vault cannot take the shell's
//     own preferences down with it.
// ---------------------------------------------------------------------------
const secretsStore = new Store<Record<string, string>>({ name: 'secrets' });

const vaultCustody = createSecretCustody({
  safeStorage,
  settings: {
    get: (key: string) => secretsStore.get(key),
    set: (key: string, value: unknown) => secretsStore.set(key, value as string),
    delete: (key: string) => secretsStore.delete(key)
  } satisfies SettingsSink
});

// m4 (review windows__exploiter 1 / secnet m1): the trust BOUNDARY is the
// preload gate (src/preload/index.ts withholds electronAPI from every
// document that is not this shell's own boot page — a foreign page has no
// bridge to call). senderTrusted is the defense-in-depth belt on top: it
// proves the sender is the current main window's webContents, NOT that the
// document inside it is ours (no URL provenance is checked here). Today inert
// (single window: setWindowOpenHandler always denies); the guards make that
// fact structural.
// w10/L1 (review windows__exploiter 1) completes the sweep: EVERY registered
// channel now passes this gate, including the pure reads (paths, version,
// tray/GPU/update preferences). Refusals answer neutral defaults — never the
// live value. The former exemptions were concrete: 'minimize-to-tray' let any
// committed document hide the shell on demand (user-facing DoS), and the
// read channels turned a hostile page into a config/updater probing oracle.
// Deny-by-default is now inventory-complete; a channel added without a check
// is a law violation, not an omission.
function senderTrusted(event: { sender?: unknown }): boolean {
  return mainWindow !== null && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents;
}

ipcMain.on('vault:get', (event, payload: { key?: unknown }) => {
  if (!senderTrusted(event)) {
    log.warn('[vault] get refused — sender is not the current main window');
    event.returnValue = null;
    return;
  }
  const key = payload?.key;
  if (!isVaultKeyAllowed(key)) {
    log.warn('[vault] get refused — key is not on the custody allowlist');
    event.returnValue = null;
    return;
  }
  try {
    event.returnValue = vaultCustody.read(key);
  } catch {
    log.warn('[vault] get rejected by the key guard');
    event.returnValue = null;
  }
});

ipcMain.on('vault:set', (event, payload: { key?: unknown; value?: unknown }) => {
  if (!senderTrusted(event)) {
    log.warn('[vault] set refused — sender is not the current main window');
    event.returnValue = false;
    return;
  }
  const key = payload?.key;
  if (!isVaultKeyAllowed(key)) {
    log.warn('[vault] set refused — key is not on the custody allowlist');
    event.returnValue = false; // foreign names fail closed — never persisted, never echoed
    return;
  }
  if (typeof payload?.value !== 'string') {
    event.returnValue = false; // invalid shapes fail closed — never coerced, never persisted
    return;
  }
  try {
    vaultCustody.write(key, payload.value);
    event.returnValue = true;
  } catch {
    log.warn('[vault] set rejected by the key/value guards');
    event.returnValue = false;
  }
});

ipcMain.on('vault:delete', (event, payload: { key?: unknown }) => {
  if (!senderTrusted(event)) {
    log.warn('[vault] delete refused — sender is not the current main window');
    event.returnValue = false;
    return;
  }
  const key = payload?.key;
  if (!isVaultKeyAllowed(key)) {
    log.warn('[vault] delete refused — key is not on the custody allowlist');
    event.returnValue = false; // foreign names fail closed — no row is ever removed
    return;
  }
  try {
    vaultCustody.remove(key);
    event.returnValue = true;
  } catch {
    log.warn('[vault] delete rejected by the key guard');
    event.returnValue = false;
  }
});

ipcMain.on('vault:is-available', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[vault] is-available refused — sender is not the current main window');
    event.returnValue = false;
    return;
  }
  event.returnValue = vaultCustody.isEncryptionAvailable();
});

// W4.5: thumbar buttons — renderer sends updated play state to refresh play/pause icon
/**
 * m14 (review windows__crossfe 2): default-deny download policy. The shell
 * never asked for Chromium-initiated file downloads from arbitrary documents;
 * with any https top-level navigation still permitted (M11's premise), an
 * unguarded default let a hostile navigated-to page drop files silently into
 * the user's downloads folder. Allowed sources: the local app:// document, the
 * dev-server origin, and the PERSISTED server/hub bases (legit media/export
 * downloads). Everything else is cancelled before it starts. Trusted
 * downloads still take Chromium's default save-path behavior.
 */
export function downloadUrlTrusted(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) return false;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol === 'app:') return url.host === '-';
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  // I-w1: loopback law single-sourced through permissionGuard.isLoopbackHostname
  // (bracket-aware: WHATWG yields '[::1]'; the bare '::1' arm was dead code).
  // WIN-56: loopback is pinned to the vite dev port (strictPort 5173); a
  // loopback media server/hub is trusted only via the persisted-base arm below
  // (exact origin = host:port), not by host alone.
  // phlix-windows-042: the :5173 admission is DEV POSTURE ONLY. A packaged
  // install runs no vite server; admitting the port there would let any
  // local process binding 5173 launder a hostile download. The loopback-pin
  // law above still governs the unpackaged dev shell.
  if (!app.isPackaged && isLoopbackHostname(url.hostname) && url.port === '5173') return true;
  const bases = [configCustody.read('serverUrl'), configCustody.read('hubUrl')];
  return bases.some((base) => {
    if (typeof base !== 'string' || base.length === 0) return false;
    try {
      return new URL(base).origin === url.origin;
    } catch {
      return false;
    }
  });
}

ipcMain.on('thumbar:update', (event, state: { playing?: unknown } | null) => {
  if (!senderTrusted(event) || typeof state?.playing !== 'boolean') {
    log.warn('[ipc] thumbar:update refused (m4 sender + m5 boolean-payload law)');
    return;
  }
  // windows-013 (S-win-016): stale-gate — while the renderer is hung, a
  // play-state report queued before the stall is a fossil, not a fact. The
  // last-known mirror holds until 'responsive' re-opens the gate.
  if (rendererUnresponsive) return;
  updateThumbarPlayState(state.playing);
});

// W4.5: taskbar progress bar — renderer sends current/total position plus
// its explicit media-truth witness (windows-009). The bar legs quantize
// through reportProgressBar (windows-063; its per-window step mirror is
// declared with the other session mirrors and zeroed by both death arms).

/**
 * windows-063: the ONE quantized setProgressBar reporter. Electron modes:
 * -1 clear, 2 indeterminate, 0..1 fraction. Non-win32 hosts skip EXPLICITLY
 * (phlix-windows-014 law: the silent no-op became a guard); the tray
 * tooltip/liveness legs at the call sites stay platform-neutral.
 */
function reportProgressBar(mode: number): void {
  if (process.platform !== 'win32') return;
  // Indeterminate (2) and clear (-1) pass through; a fraction rounds to the
  // 1% step actually displayed.
  const step = mode < 0 || mode > 1 ? mode : Math.round(mode * 100) / 100;
  if (step === lastProgressBarStep) return;
  lastProgressBarStep = step;
  mainWindow?.setProgressBar(step);
}

ipcMain.on('playback:progress', (event, progress: { current?: unknown; total?: unknown; live?: unknown } | null) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] playback:progress refused — sender is not the current main window (m4)');
    return;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const { current, total, live } = progress ?? {};
  // m5: NaN into setProgressBar throws; junk coerces silently. Finite
  // non-negative numbers only, refuse-and-warn otherwise. windows-009
  // (S-win-010) widens the strict shape: `live` is the session-truth
  // witness and must be a boolean — refuse, never coerce.
  if (
    typeof current !== 'number' || typeof total !== 'number' || typeof live !== 'boolean' ||
    !Number.isFinite(current) || !Number.isFinite(total) || current < 0 || total < 0
  ) {
    log.warn('[ipc] playback:progress refused (m5 finite non-negative number law)');
    return;
  }
  // windows-013 (S-win-016): stale-gate — during a hang these ticks are
  // frozen in time; neither the taskbar bar nor the MW-114 liveness mirror
  // may move on them. The last-known posture holds until 'responsive'
  // re-opens the gate (the renderer's first tick after recovery corrects).
  if (rendererUnresponsive) return;
  // phlix-windows-014: the taskbar progress bar is Windows shell chrome
  // (ITaskbarList3); the win32 guard lives inside reportProgressBar now
  // (windows-063 quantization). The tray tooltip/liveness legs below stay
  // platform-neutral.
  if (!live) {
    // No media loaded — the renderer mirror's documented clear ({0,0,false},
    // the closePlayer self-heal arm).
    reportProgressBar(-1);
    // M-WINDOWS-37: a cleared session also retires the playing tooltip.
    trayTooltipPlaying = false;
    syncTrayTooltip();
  } else if (total === 0 || current === 0) {
    // windows-009: a LOADED durationless item (live/Live-TV shape) has no
    // timeline to draw a percentage on — indeterminate (Windows mode 2),
    // exactly like the W4.5 start-of-playback-at-0 case it shares this arm
    // with. Both are live sessions; the transport surfaces arm on them.
    reportProgressBar(2);
  } else if (current < total) {
    reportProgressBar(current / total);
  } else {
    // End of a finite item: the bar retires (windows-063 "clear on end")
    // and the playing tooltip goes with it; the session itself stays as
    // live as the renderer's witness says it is.
    reportProgressBar(-1);
    trayTooltipPlaying = false;
    syncTrayTooltip();
  }
  // MW-114 + windows-009: the same validated tick carries the session-liveness
  // truth in its own field (live ⇔ the renderer's hasPlayableMedia lets
  // play/pause through — total no longer gates; a durationless live stream
  // is a live session).
  // windows-009 fix r1 (review d23gw major): the SEEK legs ride a second
  // mirror — live AND a positive timeline witness. The renderer hides its own
  // seek affordances without one (hasSeekableTimeline) and silently drops
  // shell seek presses (playerCanSeek), so an enabled-but-dead thumbar
  // prev/next or menu rewind/FF over a durationless stream is the "row that
  // lies" class again — the regression this arm cures. `total` is the same
  // witness the tick already carries; the m5 gate above makes `live && total
  // > 0` mirror the renderer predicate exactly (Infinity/NaN never ride the
  // wire — the bridge floors them to 0, the session's live-without-timeline
  // arm). Invariant: seekable ⇒ live, so both mirrors zero together.
  // Change-gated like M-WINDOWS-37's tooltip: per-tick menu/thumbar rebuilds
  // would churn the native surfaces with no visible benefit.
  const seekable = live && total > 0;
  if (live !== transportSessionLive || seekable !== transportSessionSeekable) {
    transportSessionLive = live;
    transportSessionSeekable = seekable;
    refreshTransportSurfaces();
  }
});

// W4.6: power save blocker — renderer sends playing state to block/unblock display sleep
ipcMain.on('power:update', (event, payload: { playing?: unknown } | null) => {
  if (!senderTrusted(event) || typeof payload?.playing !== 'boolean') {
    log.warn('[ipc] power:update refused (m4 sender + m5 boolean-payload law)');
    return;
  }
  // windows-013 fix r1 (review d23dw minor): power:update is the third
  // renderer mirror writer — the same renderer-derived playing flag feeds
  // the display-sleep blocker and the tray tooltip, so a report queued
  // before the stall is the same fossil the two arms above refuse. Gate it
  // alike; the blocker posture holds at its last trusted value until
  // 'responsive' (or a document swap / death / close) re-opens the gate.
  if (rendererUnresponsive) return;
  ensurePowerBlocker(payload.playing);
  // M-WINDOWS-37: the same live playing flag drives the tray tooltip.
  trayTooltipPlaying = payload.playing;
  syncTrayTooltip();
});

// S-windows-08 (phlix-windows-010): renderer fault forwarding — uncaught
// window errors and unhandled rejections arrive via the preload bridge and
// are persisted through electron-log's file transport (before this, a fault
// in a production build left no on-disk trace). m4 law: the sender must be
// the live main window — a forged frame gets one warn line and nothing else.
// m5 law: strict report shape, fail-closed. Dedup: an identical fingerprint
// (kind|message|source|line|col) logs once per suppression window, so a
// retry loop in the renderer cannot flood the log; the fingerprint map is
// itself capped (oldest-inserted eviction) so a hostile stream cannot grow
// main's memory without bound.
const RENDERER_ERROR_MESSAGE_CAP = 4000;
const RENDERER_ERROR_SOURCE_CAP = 1024;
const RENDERER_ERROR_SUPPRESSION_MS = 60_000;
const RENDERER_ERROR_FINGERPRINT_MAX = 100;
const rendererErrorFingerprints = new Map<string, number>();

/** True when this fingerprint has not been logged inside the suppression window. */
function rendererErrorShouldLog(fingerprint: string): boolean {
  const nowMs = Date.now();
  const lastMs = rendererErrorFingerprints.get(fingerprint);
  if (lastMs !== undefined && nowMs - lastMs < RENDERER_ERROR_SUPPRESSION_MS) {
    return false;
  }
  rendererErrorFingerprints.set(fingerprint, nowMs);
  if (rendererErrorFingerprints.size > RENDERER_ERROR_FINGERPRINT_MAX) {
    const oldest = rendererErrorFingerprints.keys().next();
    if (!oldest.done) {
      rendererErrorFingerprints.delete(oldest.value);
    }
  }
  return true;
}

ipcMain.on('shell:renderer-error', (event, report: { kind?: unknown; message?: unknown; source?: unknown; lineno?: unknown; colno?: unknown } | null) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] shell:renderer-error refused (m4 sender law)');
    return;
  }
  const kind = report?.kind;
  const message = report?.message;
  const source = report?.source;
  const lineno = report?.lineno;
  const colno = report?.colno;
  if (
    (kind !== 'error' && kind !== 'rejection')
    || typeof message !== 'string' || message.length === 0
    || typeof source !== 'string'
    || typeof lineno !== 'number' || !Number.isFinite(lineno) || lineno < 0
    || typeof colno !== 'number' || !Number.isFinite(colno) || colno < 0
  ) {
    log.warn('[ipc] shell:renderer-error refused (m5 report-shape law)');
    return;
  }
  // windows-005 (S-win-006): the caps above bound the LENGTH of what lands
  // in the log file; this bounds its CONTENT. A forwarded fault's source is
  // a URL (event.filename, or window.location.href on the rejection leg) and
  // its message can embed one (a failed fetch names its target) — either can
  // carry a signed media URL or a live one-time invite token, the exact
  // payload class redactDeepLinkUrl exists for (one-time-token law). The
  // redaction SSOT runs on both fields before log.error: query/fragment
  // dropped, invite tail replaced, prose and the script identity preserved.
  const boundedMessage = redactUrlsInText(
    message.length > RENDERER_ERROR_MESSAGE_CAP
      ? `${message.slice(0, RENDERER_ERROR_MESSAGE_CAP)}…[truncated]`
      : message,
    redactDeepLinkUrl
  );
  const boundedSource = redactDeepLinkUrl(
    source.length > RENDERER_ERROR_SOURCE_CAP
      ? `${source.slice(0, RENDERER_ERROR_SOURCE_CAP)}…[truncated]`
      : source
  );
  if (!rendererErrorShouldLog(`${kind}|${boundedMessage}|${boundedSource}|${lineno}|${colno}`)) {
    return;
  }
  log.error(`[renderer-error] ${kind} ${boundedSource}:${lineno}:${colno} ${boundedMessage}`);
});

// W4.7: native notifications — renderer requests native system notification
// M-WINDOWS-15 law for producers: `clickAction` MUST be an /app-rooted router
// path (e.g. '/app/settings'); anything else fails parseDeepLinkUrl's internal
// /app gate and surfaces as a rejection dialog instead of a silent no-op.
//
// M-WINDOWS-33: the clock is injected (Date.now here, a fake in tests) so
// the window edges are unit-deterministic.
//
// windows-040 (S-win-023): what used to be ONE 8/min window shared by every
// throttled surface is now a per-surface budget registry. The shared cap
// made cross-talk starvation a feature: a burst of 8 updater toasts silenced
// a security notice for the rest of the minute (and vice versa — the deep-
// link reject path already had to carry its own dialog budget for exactly
// this reason). Each class keeps its own bounded window; the renderer-facing
// class keeps the M-WINDOWS-33 numbers verbatim (8/min collapses a sustained
// hostile stream while passing every legitimate producer), and the trusted
// main-side origins get generous-but-bounded windows so no surface is ever
// unthrottled again.
// windows-070: the m14 blocked-download hint. A held click can be retried
// rapidly, so this is the quietest window by design — enough to answer a
// genuine click, far too little to toast-spam.
const NOTIFICATION_TOAST_BUDGETS = {
  // Renderer-driven toasts via the notification:show IPC (M-WINDOWS-33 law).
  renderer: { limit: 8, windowMs: 60_000 },
  // Security-relevant TLS refusal (M10): bounded, but never starved by
  // another surface — this is the class the finding names.
  'cert-error': { limit: 8, windowMs: 60_000 },
  // autoUpdater arms (M-WINDOWS-40): previously unthrottled "trusted, rare"
  // origins — windows-040 showed the other direction is real too, so they
  // now draw on their OWN window instead of sharing (or escaping) one.
  // 30/min is the MW-121 "far past legitimate rate" idiom and stays far
  // past the one-per-terminal-event legitimate flow.
  updater: { limit: 30, windowMs: 60_000 },
  // Main-side load failures (m7(b)) and the hub-address gate (M7): same
  // rationale as cert-error — their own window, never a renderer grant.
  'net-load': { limit: 8, windowMs: 60_000 },
  hub: { limit: 8, windowMs: 60_000 },
  'blocked-download': { limit: 2, windowMs: 60_000 },
  // windows-013 (S-win-016): the hung-renderer notice. The legitimate rate is
  // one per real stall (the rendererUnresponsive dedupe caps it at the
  // source), so a tight own window — matching the blocked-download class:
  // rare, user-facing, and never allowed to mute or be muted by another
  // surface (windows-040 law).
  'renderer-stall': { limit: 2, windowMs: 60_000 }
} as const;

/** One throttled toast surface — a key of the budget table above. */
type NotificationToastBudget = keyof typeof NOTIFICATION_TOAST_BUDGETS;

const allowNotificationToast = createToastBudgets(NOTIFICATION_TOAST_BUDGETS);

/**
 * M-WINDOWS-40 (review windows__gameux m6): the single toast surface this
 * process may raise. Before this, the three autoUpdater arms fired raw
 * `new Notification(...)` guarded only by Notification.isSupported(),
 * bypassing the notificationsEnabled preference — an explicit user opt-out
 * was silently ignored by exactly the loudest messages the app sends.
 * Every origin now funnels through the same gate order:
 *   platform support -> user preference -> payload validation (M-WINDOWS-33
 *   reject-not-truncate caps) -> per-surface rate limit (windows-040 budget
 *   class) -> show.
 *
 * windows-040: the rate limit is no longer one shared window — every call
 * site declares its OWN budget class, so a flood on one surface can never
 * mute another (the finding: 8 updater toasts used to silence a security
 * notice). No origin escapes a budget any more; the trusted updater arms
 * simply draw on a window nobody else shares. Payloads are `unknown` at this
 * boundary for the same reason the M-WINDOWS-33 law exists: callers are
 * boundaries, not authorities. Returns whether the toast was shown (the
 * notification:show contract).
 */
function notifyUser(
  title: unknown,
  body: unknown,
  options: { onClick?: () => void; budget: NotificationToastBudget }
): boolean {
  if (!Notification.isSupported()) {
    log.warn('[notification] Notifications not supported on this platform');
    return false;
  }
  if (!store.get('notificationsEnabled', true)) {
    log.info('[notification] Notifications disabled by user preference');
    return false;
  }
  const text = validateNotificationText(title, body);
  if (!text.ok) {
    log.warn(`[notification] Rejected payload: ${text.reason}`);
    return false;
  }
  if (!allowNotificationToast(options.budget, Date.now())) {
    log.warn(`[notification] Toast rate limit reached (${options.budget}) — dropped`);
    return false;
  }
  // The inner block shadows the `title`/`body` parameter names on purpose:
  // the validated narrowing destructures to them so the construction line
  // keeps its byte-pinned shape (`new Notification({ title, body })`).
  {
    const { title, body } = text;
    const notification = new Notification({ title, body });
    if (options.onClick) {
      notification.on('click', options.onClick);
    }
    notification.show();
  }
  return true;
}

/**
 * MW-112 [review windows__casualgamer 7]: the answer owed to an explicit
 * "Check for updates". M-WINDOWS-40 correctly moved every updater toast
 * behind the notificationsEnabled preference — but the manual-check replies
 * ride that same gate, so the menu item became a silent no-op for opted-out
 * users, defeating this file's own M-WINDOWS-12 law (a user-initiated check
 * must ANSWER). The preference governs UNSOLICITED toasts; it must never
 * swallow an explicit request's reply. Order: try the toast (click actions
 * preserved, e.g. download-on-click for the available arm); if it refuses —
 * opt-out or platform-unsupported — fall back to a modal dialog carrying the
 * same validated copy. Payload law still governs the dialog: the exact
 * validateNotificationText gate the toast passes is re-run here, and a
 * rejected payload stays log-only rather than reaching either surface. The
 * dialog is intentionally OK-only (default button): with notifications off
 * there is no toast click to carry the download action, and inventing
 * dialog-only button copy would churn the ×7 catalog for an arm that already
 * reports the version. TRUTH (w13L10 review fold, MW-112): nothing
 * "re-arms the normal flow" for a notifications-off user — the periodic
 * cycle's toasts ride the same preference gate this dialog exists BECAUSE
 * of. The dialog is a one-shot honest answer, and the copy it carries
 * ("Click to download") is written for the toast arm; a dialog-specific
 * body key is the queued follow-up, tracked in the w14/L4 register, not a
 * silently-wrong comment.
 */
function answerManualCheck(
  title: unknown,
  body: unknown,
  onClick?: () => void,
  dialogCopy?: { body: string; downloadLabel: string; laterLabel: string }
): void {
  if (notifyUser(title, body, { budget: 'updater', onClick })) return;
  const text = validateNotificationText(title, dialogCopy ? dialogCopy.body : body);
  if (!text.ok) {
    log.warn(`[updater] Manual-check reply dropped invalid payload: ${text.reason}`);
    return;
  }
  // WIN-8: with dialog copy + an action, offer Download/Later buttons; else OK-only.
  const withAction = Boolean(dialogCopy && onClick);
  const options = {
    type: 'info' as const,
    title: text.title,
    message: text.body,
    noLink: true,
    ...(withAction ? { buttons: [dialogCopy!.downloadLabel, dialogCopy!.laterLabel], defaultId: 0, cancelId: 1 } : {})
  };
  // S-windows-25 (phlix-windows-020) annotation: the Promise.resolve() belt
  // around dialog.showMessageBox existed because several hand-rolled unit
  // mocks made showMessageBox SYNC (returning undefined) where real Electron
  // returns Promise<MessageBoxReturnValue>. Those mocks are now cured at the
  // source: tests/support/electronMock.ts is built against electron.d.ts and
  // tests/unit/electronMockFidelity.test.ts pins the async shape. The belt is
  // KEPT — harmless and defensive (the d.ts type already promises, so it only
  // ever engages for foreign sync stubs) — and REMOVING it is future cleanup,
  // coordinated with any consumer still mocking dialog synchronously.
  const shown = mainWindow ? dialog.showMessageBox(mainWindow, options) : dialog.showMessageBox(options);
  Promise.resolve(shown).then((r) => {
    if (withAction && r && (r as { response?: number }).response === 0) onClick!();
  }).catch((err) => log.warn(`[updater] Manual-check reply dialog failed: ${String(err)}`));
}
ipcMain.handle('notification:show', (event, raw: { title?: unknown; body?: unknown; clickAction?: unknown } | null | undefined) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] notification:show refused — sender is not the current main window (m4)');
    return false;
  }
  // M-WINDOWS-33/40: support, preference, payload caps and the toast rate
  // limit all live in notifyUser — the handler is the renderer-facing
  // delegation plus the click-routing extras.
  const { clickAction } = raw ?? {};
  // m6 (review windows__exploiter 3): M-WINDOWS-15's producer law says
  // clickAction is an /app-rooted router path, but the value crossed the
  // boundary unchecked — an object interpolated to phlix://internal[object
  // Object] and surfaced a rejection DIALOG after the toast. Route only real
  // strings; junk clickActions now simply mean "click restores the window".
  const routeTo = typeof clickAction === 'string' && clickAction.length > 0 ? clickAction : null;
  return notifyUser(raw?.title, raw?.body, {
    budget: 'renderer',
    onClick: () => {
      // M-WINDOWS-03: a notification click is a re-entry surface too — the
      // window may be hidden-to-tray or minimized, not merely unfocused.
      restoreWindow(mainWindow, restoreProbe(mainWindow));
      if (routeTo) {
        handleDeepLinkUrl(`phlix://internal${routeTo}`);
      }
    }
  });
});

// WIN-52: renderer reports the active theme's --bg; validated hex only.
ipcMain.handle('theme:set-launch-background', (event, color: unknown) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] theme:set-launch-background refused (WIN-52)');
    return false;
  }
  const clean = sanitizeLaunchBackground(color);
  if (!clean) return false;
  store.set('launchBackground', clean);
  return true;
});

// W4.12: GPU escape hatch — get/set disableHardwareAcceleration preference
ipcMain.handle('gpu:get-disable-hardware-acceleration', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] gpu:get-disable-hardware-acceleration refused (m4)');
    return false;
  }
  return store.get('disableHardwareAcceleration', false);
});

ipcMain.handle('gpu:set-disable-hardware-acceleration', (event, value: unknown) => {
  // m5: read at module scope next launch to decide GPU policy — same
  // typed-store-shape law as minimizeToTray.
  if (!senderTrusted(event) || typeof value !== 'boolean') {
    log.warn('[ipc] gpu:set-disable-hardware-acceleration refused (m4 sender + m5 boolean-payload law)');
    return;
  }
  store.set('disableHardwareAcceleration', value);
});

// W4.12: GPU feature status for diagnostics
ipcMain.handle('gpu:get-feature-status', (event) => {
  // w10/L1: pure-read sweep — refuse answers the empty object; the
  // getGPUFeatureStatus() call itself is pinned by gpuEscapeHatch tests,
  // so the trusted arm below stays verbatim.
  if (!senderTrusted(event)) {
    log.warn('[ipc] gpu:get-feature-status refused (m4)');
    return {};
  }
  return app.getGPUFeatureStatus();
});

// M-WINDOWS-35: the W4.5 'media:*' invoke handlers that used to sit here
// (media:play / media:pause / media:previous / media:next / media:seek-backward
// / media:seek-forward / media:seek-to) were re-dispatch relays feeding ONLY
// the shell's second mediaSession installer, which clobbered the vendored
// @phlix/ui store's capability-gated SMTC handlers. Gone with the installer;
// the store drives player actions in-realm. The live push channels below
// (media-play-pause / media-stop / media-rewind / media-forward from tray,
// menu and thumbar) are unaffected — their renderer consumers are live.

// W4.9: Manual update check — triggered by "Check for updates" menu or renderer
ipcMain.handle('update:check-for-updates', async (event) => {
  // w10/L1: the guard runs BEFORE any state mutation — a refused probe
  // neither flips manualUpdateCheckPending nor reports 'checking', so the
  // real user-initiated toast flow cannot be provoked (or poisoned) from a
  // foreign document. The menu's own trigger calls runManualUpdateCheck()
  // directly and is unaffected.
  if (!senderTrusted(event)) {
    log.warn('[ipc] update:check-for-updates refused (m4 sender law)');
    return { status: 'idle' as const };
  }
  // windows-001 (S-win-001): same identity gate as the menu row, and same
  // position as the w10/L1 sender guard law — BEFORE any state mutation: a
  // Store-managed install reports honestly and flips nothing.
  if (hasMsixPackageIdentity()) {
    reportStoreManagedUpdates();
    return { status: 'idle' as const };
  }
  if (updateState.status === 'downloading' || updateState.status === 'checking') {
    return { status: updateState.status, version: updateState.version };
  }
  try {
    // M-WINDOWS-12: renderer-initiated checks are user-initiated too — the
    // not-available arm answers with the visible "latest version" toast.
    manualUpdateCheckPending = true;
    updateState.status = 'checking';
    await autoUpdater.checkForUpdates();
    return { status: updateState.status, version: updateState.version };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log.warn(`[updater] Manual check error: ${message}`);
    manualUpdateCheckPending = false;
    updateState.status = 'idle';
    return { status: 'idle', error: undefined };
  }
});

// W4.9: Renderer queries current update state
ipcMain.handle('update:get-status', (event) => {
  if (!senderTrusted(event)) {
    log.warn('[ipc] update:get-status refused (m4)');
    return { status: 'idle' as const };
  }
  return { ...updateState };
});

// App lifecycle

// Register custom privileged scheme BEFORE app.whenReady()
// This must be called synchronously before any ready event
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      // phlix-windows-046 (S-win-009): without `stream` Chromium buffers the
      // handler's full body before handing it to the page, so media/subtitle
      // fetches could never do HTTP Range partial loads. Necessary, not
      // sufficient — the handler's 206 arm is what answers a Range, and it
      // fetches only the requested window once a file's digest is known. The
      // first range touch of a cold asset still reads it whole (that read is
      // how the byte-derived ETag gets computed once per path+mtime), so what
      // stops re-buffering is the seek, not the first fetch of a file.
      stream: true
    }
  }
]);

// Renderer dist base directory (absolute path)
export const RENDERER_DIST_DIR = path.join(__dirname, '../renderer');

/**
 * Production boot URL. Must always be a path setupAppProtocolHandler() serves
 * with 200 — it is pinned against the live handler in
 * tests/unit/protocolHandler.test.ts. Keep the trailing slash explicit: the
 * bare '/app' form happens to be accepted as well, but the canonical form the
 * handler's prefix gate was written for is '/app/'.
 */
export const PROD_BOOT_URL = 'app://-/app/';

/**
 * Handles app:// protocol requests in production.
 *
 * Maps URLs like app://-/app/servers -> dist/renderer/servers.
 * The bare '/app' (no trailing slash) is served index.html, exactly like a
 * real web server redirects/routes '/app' to the SPA root.
 * Provides path traversal protection by resolving the requested path against
 * RENDERER_DIST_DIR and verifying the result is within that directory.
 * Falls back to index.html for EXTENSIONLESS paths only (HTML5 history
 * fallback). phlix-windows-008 (S-win-009): a missing file request WITH an
 * extension 404s honestly — serving index.html 200 for a dead chunk renamed
 * the SPA into a null module import (Vue mounted an empty shell with no
 * diagnostic), and the fallback's only honest customer is the router.
 * Range requests over served files answer 206 (phlix-windows-046).
 */
// M11 (review crossfe #2): frame-ancestors cannot ride the <meta> CSP in
// index.html (Electron ignores it for framing directives), so every app://
// response carries it as a HEADER — an attacker page cannot frame the
// authenticated SPA, and the webContents 'will-frame-navigate' belt in
// createWindow refuses the navigation outright. Exported for the law test.
export const APP_FRAME_CSP = "frame-ancestors 'none'";

/**
 * m7(c) (review casualgamer #4): a corrupt/unreadable packaged renderer
 * answered with bare Chromium text ("Not Found"). Branded replacement —
 * static, zero reflection of the requested path (the M-WINDOWS-44 echo law
 * holds: refusal bodies are constants), same #1a1a2e boot background the
 * splash uses, no script (a link back to the boot URL is the recovery).
 * S-windows-22 (phlix-windows-025): the copy arrives through the main-process
 * catalog and `<html lang>` follows the resolved locale — an error document is
 * user-facing chrome like the tray menu, not an English-only fixture. The
 * lang tag is pattern-gated (BCP-47-ish) before it lands in the attribute.
 */
export function appErrorDocument(title: string, detail: string): string {
  const resolved = getMainLocale();
  const lang = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/i.test(resolved) ? resolved : 'en';
  return (
    '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8">' +
    `<title>Phlix — ${title}</title>` +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '</head><body style="margin:0;min-height:100vh;display:flex;align-items:center;' +
    'justify-content:center;background:#1a1a2e;color:#e8e8f0;font-family:Segoe UI,system-ui,sans-serif">' +
    '<main style="max-width:34rem;padding:2rem;text-align:center">' +
    '<div style="font-size:1.6rem;font-weight:600;letter-spacing:.02em">Phlix</div>' +
    `<p style="font-size:1.05rem;margin:1.2rem 0 .3rem">${title}</p>` +
    `<p style="color:#9a9ab0;font-size:.9rem">${detail}</p>` +
    '<p><a href="app://-/app/" style="color:#e8e8f0">' + t('appError.reloadLink') + '</a></p>' +
    '</main></body></html>'
  );
}

// phlix-windows-008 (S-win-009): the ETag used to be a fresh sha1 over the
// full file body on EVERY request — hot assets are served per lazy route per
// boot, so the browser process paid an O(size) hash each time for a value
// that only changes when the bytes do. The cache keys the digest on
// (absolute path, mtimeMs): a rehash happens exactly once per edit, and a
// content-hashed Vite filename never changes its bytes in place anyway. The
// map is capped (oldest-inserted eviction) so a long-lived session touching
// many distinct files cannot grow main's memory without bound.
// Exported for the cap pin in tests/unit/appProtocol.test.ts (windows-008
// review r1: a cap no test drives is a cap a later edit can drop or mis-size
// without the suite noticing).
export const APP_ETAG_CACHE_MAX = 64;

// WIN-40 law, named once: the only Cache-Control this handler ever pairs with
// an ETag on a file response (the document arm uses 'no-cache'), and the value
// the bodyless 304s repeat on their way back.
const APP_ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const appEtagCache = new Map<string, { mtimeMs: number; etag: string }>();

/**
 * The cached digest for (filePath, mtimeMs), or null when it has to be
 * recomputed. Split out of appEtagFor so the handler can ask BEFORE it reads:
 * a known digest is what licenses a windowed range read, because the 206 can
 * then carry its representation's validator without re-fetching the body.
 * A null mtime (stat raced away, or a mocked fs in tests) is never a hit.
 */
function appEtagCached(filePath: string, mtimeMs: number | null): string | null {
  if (mtimeMs === null) return null;
  const cached = appEtagCache.get(filePath);
  return cached && cached.mtimeMs === mtimeMs ? cached.etag : null;
}

/**
 * sha1 ETag for `bytes` at `filePath`, computed once per (path, mtime).
 * A null mtime is honest but uncached: the digest is still byte-derived,
 * just recomputed next time.
 */
function appEtagFor(filePath: string, bytes: Buffer, mtimeMs: number | null): string {
  const known = appEtagCached(filePath, mtimeMs);
  if (known !== null) return known;
  const etag = `"${createHash('sha1').update(bytes).digest('hex')}"`;
  if (mtimeMs !== null) {
    if (appEtagCache.size >= APP_ETAG_CACHE_MAX) {
      const oldest = appEtagCache.keys().next().value;
      if (oldest !== undefined) appEtagCache.delete(oldest);
    }
    appEtagCache.set(filePath, { mtimeMs, etag });
  }
  return etag;
}

/**
 * windows-008 (S-win-009 review r1): If-None-Match is a weak-comparison
 * list — `*`, or comma-separated entity tags where a `W/`-prefixed tag
 * matches its strong form. A null header (or a junk one matching nothing)
 * is simply "no validator offered".
 */
function appValidatorsMatch(ifNoneMatch: string | null, etag: string): boolean {
  if (ifNoneMatch === null) return false;
  const offered = ifNoneMatch.trim();
  if (offered === '*') return true;
  return offered.split(',').some((tag) => {
    const value = tag.trim();
    return value === etag || value.replace(/^W\//, '') === etag;
  });
}

/**
 * windows-008 (S-win-009 review r1): the bodyless 304 a matching
 * If-None-Match earns. Without this arm the validators the handler ships
 * made every revalidation round-trip the full representation — the saving
 * the comments promised did not exist. CSP rides it (M11: every app://
 * answer carries the framing law, and a 304 is an app:// answer);
 * Cache-Control repeats because the client re-uses its stored body under
 * the freshness rules it must not lose.
 */
function appNotModified(etag: string, cacheControl: string): Response {
  return new Response(null, {
    status: 304,
    headers: {
      ETag: etag,
      'Cache-Control': cacheControl,
      'Content-Security-Policy': APP_FRAME_CSP
    }
  });
}

/**
 * phlix-windows-046 (S-win-009): single-range parser for the handler's 206
 * arm. Accepts `bytes=start-end`, `bytes=start-` and the suffix form
 * `bytes=-N`; anything else (malformed, multi-range — clients that need
 * multipart/byteranges fall back to full-body reads) returns null and the
 * handler answers a plain 200, which is the RFC-7233 "MAY ignore Range"
 * posture. An unsatisfiable start likewise serves 200 rather than 416 —
 * over app:// a 416 teaches nothing a retry could fix.
 */
export function parseByteRange(header: string | null, size: number): { start: number; end: number } | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const rawStart = match[1];
  const rawEnd = match[2];
  if (rawStart === '' && rawEnd === '') return null;
  let start: number;
  let end: number;
  if (rawStart === '') {
    const suffix = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    end = rawEnd === '' ? size - 1 : Math.min(Number.parseInt(rawEnd, 10), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null;
  return { start, end };
}

/**
 * m7(c)+M11: error responses as app:// documents — text/html so the branded
 * body renders, and the framing CSP on refusals too (an error document is
 * still an app:// document; nothing under app:// may ever be framed).
 */
export function appError(status: 403 | 404 | 500): Response {
  const copy =
    status === 403
      ? { title: t('appError.forbiddenTitle'), detail: t('appError.forbiddenDetail') }
      : status === 404
        ? { title: t('appError.unavailableTitle'), detail: t('appError.unavailableDetail') }
        : { title: t('appError.unreadableTitle'), detail: t('appError.unreadableDetail') };
  return new Response(appErrorDocument(copy.title, copy.detail), {
    status,
    headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': APP_FRAME_CSP }
  });
}

export function setupAppProtocolHandler(): void {
  // MW-113 [review windows__crossfe 5]: every fs touch here is async now
  // (fs.promises.readFile). protocol.handle callbacks may return a Promise —
  // Electron awaits it — and the previous readFileSync/existsSync calls ran
  // synchronous disk I/O ON THE BROWSER-PROCESS MAIN LOOP: every cold boot,
  // lazy chunk and SPA route navigation paid main-loop time, and a slow or
  // network-mapped disk could stutter menus, drag and the tray outright.
  // Semantics were byte-identical at the split (a missing file request served
  // the SPA-fallback index.html, a missing index 404ed, any other read error
  // 500ed — the ENOENT-vs-other classification replaces the existsSync probe
  // that carried the same split); phlix-windows-008 (S-win-009) later moved
  // the ENOENT arm to an honest 404 for extension-bearing misses, keeping the
  // fallback extensionless-only where the router actually needs it.
  // fs.promises (not net.fetch) deliberately: no new native fetch seam in the
  // test-mock surface (M8-batch-10 law) and exact errno control.
  protocol.handle('app', async (request) => {
    const urlStr = request.url;
    // urlStr is like app://-/app/servers or app://-/app/assets/main.js
    const parsedUrl = new URL(urlStr);
    const urlPath = parsedUrl.pathname;

    // Validate hostname is '-' (security requirement for app:// protocol)
    if (parsedUrl.hostname !== '-') {
      return appError(403);
    }

    // Validate pathname is the SPA prefix ('/app', which routes to index.html
    // like any real web server would) or lives under it ('/app/...').
    const isSpaPrefixOrChild = urlPath === '/app' || urlPath.startsWith('/app/');
    if (!isSpaPrefixOrChild) {
      // M-WINDOWS-44: length-only refusal — an invalid asset path is exactly
      // the input that must not echo into logs (deep-link tokens travel in
      // path fragments; probing paths are user data).
      log.warn(`[app protocol] Invalid path format: rejected path of length ${urlPath.length}`);
      return appError(403);
    }

    const routingPath = urlPath;

    // If path doesn't look like a file request (no extension), treat as SPA route
    // Serve index.html for any path that doesn't have a file extension
    const isFileRequest = /\.\w+$/.test(routingPath);

    if (!isFileRequest) {
      // SPA route - serve index.html.
      // phlix-windows-008 (S-win-009): the boot document now carries honest
      // cache validators — 'no-cache' (revalidate every use, never a stale
      // shell after a deploy) with a byte-derived ETag so the revalidation
      // has something to compare against. Before this the document shipped
      // no validators at all while the WIN-40 comment claimed the ETag path
      // made revalidation work — for the document that claim was false.
      const indexPath = path.join(RENDERER_DIST_DIR, 'index.html');
      try {
        // stat BEFORE the read: the cache key wants the mtime the bytes were
        // fetched under, not one measured after them (see the file arm's
        // ordering law below the same way).
        let indexMtime: number | null = null;
        try {
          indexMtime = (await fs.promises.stat(indexPath)).mtimeMs;
        } catch {
          indexMtime = null;
        }
        const inm = request.headers?.get('if-none-match') ?? null;
        const warmEtag = appEtagCached(indexPath, indexMtime);
        if (warmEtag !== null && appValidatorsMatch(inm, warmEtag)) {
          // Warm validator + matching conditional: the revalidation costs a
          // stat and no body read at all — that is the saving no-cache
          // revalidation is supposed to buy (review r1).
          return appNotModified(warmEtag, 'no-cache');
        }
        const indexContent = await fs.promises.readFile(indexPath);
        const indexEtag = appEtagFor(indexPath, indexContent, indexMtime);
        if (appValidatorsMatch(inm, indexEtag)) {
          return appNotModified(indexEtag, 'no-cache');
        }
        return new Response(indexContent, {
          headers: {
            'Content-Type': 'text/html',
            'Content-Security-Policy': APP_FRAME_CSP,
            'Cache-Control': 'no-cache',
            ETag: indexEtag
          }
        });
      } catch (err) {
        log.error(`[app protocol] Failed to serve index.html: ${err}`);
        return appError(404);
      }
    }

    // File request - map to dist/renderer/assets/...
    // routingPath is like /app/assets/main.js
    // We want assets/main.js
    const relativePath = routingPath.replace(/^\/app\//, '');

    // Path traversal protection: ensure resolved path is within RENDERER_DIST_DIR
    if (!isPathSafe(RENDERER_DIST_DIR, relativePath)) {
      // M-WINDOWS-44 same law: traversal probes are exactly the input that
      // must not echo — record the attempt shape, not the payload.
      log.warn(`[app protocol] Path traversal attempt blocked (relative path length ${relativePath.length}, leading segment ${relativePath.split('/')[0] ? relativePath.split('/')[0].slice(0, 8) : ''})`);
      return appError(403);
    }

    const absoluteFilePath = path.resolve(RENDERER_DIST_DIR, relativePath);

    // MW-113 [review windows__crossfe 5], ordered stat-then-read since
    // review r1: every fs touch here is async, and the ENOENT classification
    // below answers an extension-bearing miss with an honest 404
    // (phlix-windows-008 / S-win-009 — the old silent SPA fallback turned a
    // renamed chunk into a poisoned module script); a directory or a
    // permission error falls to the 500 arm. The leading stat is NOT the
    // retired existsSync probe: its failure never refuses the read, it only
    // means the digest is uncached and no windowed read is possible. The
    // ORDER is the point — bytes fetched between two mtimes can cache their
    // digest under the OLDER mtime (self-healing at the next stat), where
    // read-then-stat could cache an OLD digest under the NEW mtime and serve
    // it as fresh. One stat, before the bytes: no poisoned-window claim left
    // in this comment.
    try {
      const ext = path.extname(absoluteFilePath).toLowerCase();
      const mimeTypes: Record<string, string> = {
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.css': 'text/css',
        '.html': 'text/html',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
        '.ico': 'image/x-icon'
      };
      const contentType = mimeTypes[ext] || 'application/octet-stream';
      // WIN-40: Vite emits content-hashed filenames under assets/ — safe to
      // cache forever. Only those files carry validators, so only they take
      // the cache probe, the 304 arm and the windowed read below.
      const isAsset = relativePath.startsWith('assets/');

      let mtimeMs: number | null = null;
      let sizeBytes: number | null = null;
      try {
        const st = await fs.promises.stat(absoluteFilePath);
        mtimeMs = st.mtimeMs;
        sizeBytes = Number.isFinite(st.size) ? st.size : null;
      } catch {
        mtimeMs = null;
        sizeBytes = null;
      }

      const inm = request.headers?.get('if-none-match') ?? null;
      const ifRange = request.headers?.get('if-range') ?? null;
      const cachedEtag = isAsset ? appEtagCached(absoluteFilePath, mtimeMs) : null;

      if (cachedEtag !== null && appValidatorsMatch(inm, cachedEtag)) {
        return appNotModified(cachedEtag, APP_ASSET_CACHE_CONTROL);
      }

      // phlix-windows-046 (S-win-009 review r1): the windowed read — a range
      // over a WARM asset moves exactly the requested bytes (fs.promises.open
      // + positioned filehandle.read) instead of allocating the whole file in
      // the browser process, which is what windows-046's "large local/seek
      // flows" harm actually needs. Warm-only because the 206 must carry the
      // representation's validator (and If-Range must be checkable against
      // it), and a cold file needs the full read anyway to derive the digest
      // once per (path, mtime). RFC 7233 §3.2: a Range whose If-Range does
      // not match the current representation MUST be ignored — fall through
      // to the full 200 below, never a 206 of bytes from another copy. A
      // date-form If-Range can never match (this handler emits no
      // Last-Modified), so it lands on the ignore side too — the safe one.
      if (
        cachedEtag !== null &&
        sizeBytes !== null &&
        (ifRange === null || ifRange === cachedEtag)
      ) {
        const range = parseByteRange(request.headers?.get('range') ?? null, sizeBytes);
        if (range) {
          const length = range.end - range.start + 1;
          const window = Buffer.allocUnsafe(length);
          let handle: Awaited<ReturnType<typeof fs.promises.open>> | undefined;
          try {
            handle = await fs.promises.open(absoluteFilePath, 'r');
            const { bytesRead } = await handle.read(window, 0, length, range.start);
            if (bytesRead === length) {
              return new Response(window.subarray(0, length), {
                status: 206,
                headers: {
                  'Content-Type': contentType,
                  'Content-Security-Policy': APP_FRAME_CSP,
                  'Accept-Ranges': 'bytes',
                  'Cache-Control': APP_ASSET_CACHE_CONTROL,
                  ETag: cachedEtag,
                  'Content-Range': `bytes ${range.start}-${range.end}/${sizeBytes}`
                }
              });
            }
            // Short read = the file shrank under us; the full read below
            // re-measures and answers honestly from the bytes it holds.
          } catch {
            // raced away or unreadable — the full read below classifies the
            // errno exactly as the non-range path has always done.
          } finally {
            try {
              await handle?.close();
            } catch {
              // fd already gone — nothing to refuse over.
            }
          }
        }
      }

      const fileContent = await fs.promises.readFile(absoluteFilePath);
      const etag = isAsset ? appEtagFor(absoluteFilePath, fileContent, mtimeMs) : null;
      if (etag !== null && appValidatorsMatch(inm, etag)) {
        return appNotModified(etag, APP_ASSET_CACHE_CONTROL);
      }
      const cacheHeaders: Record<string, string> =
        etag !== null ? { 'Cache-Control': APP_ASSET_CACHE_CONTROL, ETag: etag } : {};
      const headers: Record<string, string> = {
        'Content-Type': contentType,
        'Content-Security-Policy': APP_FRAME_CSP,
        // phlix-windows-046 (S-win-009): the handler honors Range with a 206
        // below; advertising it is what lets media/subtitle fetches over
        // app:// do partial loads instead of pulling the whole body.
        'Accept-Ranges': 'bytes',
        ...cacheHeaders
      };
      const range = parseByteRange(request.headers?.get('range') ?? null, fileContent.length);
      // Cold-digest range arm: the full read is already in hand, so the 206
      // slices it. Same If-Range law as the windowed arm above.
      if (range && (ifRange === null || (etag !== null && ifRange === etag))) {
        return new Response(fileContent.subarray(range.start, range.end + 1), {
          status: 206,
          headers: {
            ...headers,
            'Content-Range': `bytes ${range.start}-${range.end}/${fileContent.length}`
          }
        });
      }
      return new Response(fileContent, { headers });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        // phlix-windows-012 (M-WINDOWS-44 redaction law): the sibling
        // refusals above log shape only (segment[:8] + length); this arm
        // leaked the full absolute path on every SPA fallback.
        // phlix-windows-008 (S-win-009): an extension-bearing miss answers an
        // honest 404. The old silent index.html 200 turned a renamed or
        // deploy-mismatched chunk into a poisoned module script — Vue mounted
        // a null import and the user got a dead shell with no diagnostic.
        // The SPA fallback lives on exactly where the router needs it: the
        // extensionless arm above.
        log.warn(`[app protocol] File not found: ${path.basename(absoluteFilePath).slice(0, 8)} (length ${absoluteFilePath.length}), answering 404`);
        return appError(404);
      }
      log.error(`[app protocol] Failed to read file ${absoluteFilePath}: ${err}`);
      return appError(500);
    }
  });
  log.info('[app protocol] Handler registered');
}

app.whenReady().then(() => {
  log.info('App ready');

  // phlix-windows-054: Windows attributes toasts AND taskbar grouping to the
  // process AppUserModelID; without claiming one, the updater/notification
  // toasts group under the host executable's identity and never merge with
  // the shortcut's. The literal must equal the AUMID electron-builder stamps
  // on the Start-menu shortcut — build.nsis.appUserModelId, which defaults
  // to build.appId; tests/unit/windowHardening.test.mjs pins that equality
  // against package.json executably. Windows-only concept, and the claim is
  // packaged-gated in the M-WINDOWS-19 posture: an unpackaged boot (dev, and
  // every unit suite — including the windows-2025 test-matrix leg) never
  // mutates OS identity; only the installed app claims the shortcut's AUMID.
  // Real-Box toast attribution: Could not verify (Windows OS-only).
  // windows-048 (S-win-002): under MSIX package identity the AUMID comes from
  // the AppxManifest; forcing the NSIS GUID here mis-attributes
  // notifications/Action Center in Store installs, so the claim is skipped.
  if (process.platform === 'win32' && app.isPackaged && !hasMsixPackageIdentity()) {
    app.setAppUserModelId('app.phlix.windows');
  }

  // i18n: pin the main-process UI locale now that the app is ready —
  // app.getLocale() is only guaranteed to work after the ready event. Every
  // user-facing string below (window chrome, menu, tray, updater notifications)
  // resolves through src/main/i18n against this locale. The typeof guard keeps
  // the module importable under trimmed-down electron test mocks that predate
  // the API; real Electron always has it.
  const mainLocale = typeof app.getLocale === 'function' ? app.getLocale() : 'en';
  setMainLocale(mainLocale);
  log.info(`[i18n] Main-process UI locale: ${mainLocale} (active: ${getMainLocale()})`);

  setupAppProtocolHandler();
  setAsDefaultProtocolClient();

  // M-WINDOWS-29: default-deny OS permissions before any window exists — the
  // renderer's only legitimate ask is clipboard-sanitized-write (the vendored
  // ui's copy buttons); camera/mic/geolocation/notifications-via-webapi/MIDI
  // and every unknown privilege are refused. See src/main/permissionGuard.ts.
  installPermissionGuard(session.defaultSession);

  // M10: see the createWindow listeners for the full law. certificate-error
  // fires on the session (every frame, every subsystem — REST probes, wss
  // dials, updater fetches), so it is wired beside the permission guard it
  // shares a philosophy with: default-deny, now WITH a diagnosis. Denying is
  // left as Electron's own behavior past this point (explicit callback(false)
  // documents the decision at the site that could change it).
  //
  // Type note: this electron.d.ts generation surfaces the typed
  // certificate-error overload on the App interface only — Session's class
  // event map omits it (same gap class as the m14 will-download cast, which
  // is inverted here: Session has the real runtime emitter, App's entry is
  // the deprecated global). Structural cast at the boundary, exact signature.
  const certErrorSession = session.defaultSession as unknown as {
    on(
      event: 'certificate-error',
      listener: (
        event: { preventDefault: () => void },
        webContents: unknown,
        url: string,
        error: string,
        certificate: unknown,
        callback: (isTrusted: boolean) => void
      ) => void
    ): void;
  };
  certErrorSession.on('certificate-error', (event, _webContents, url, error, _certificate, callback) => {
    event.preventDefault();
    callback(false);
    const summary = summarizeUrlForLog(url);
    log.warn(`[net] TLS certificate rejected for ${summary}: ${error}`);
    notifyUser(t('net.tlsTitle'), t('net.tlsBody', { url: summary }), { budget: 'cert-error' });
  });

  // M8 (review batch 10) / S-windows-04 (phlix-windows-006): powerMonitor is
  // ready-only, so this registers inside whenReady. The RESUME push stays a
  // literal channel string: the R-WINDOWS-03 source-scanner enumerates
  // webContents.send sites, and variable-channel sends would slip the
  // inventory. Main deliberately does NOT re-assert the display-sleep blocker
  // here — the thumbar-derived isPlaying flag can be a ghost (playback died
  // without a stop, e.g. across the suspend itself), and a ghost used to arm
  // `prevent-display-sleep` forever on phantom media. The blocker truth is
  // re-derived renderer-side instead: electronBridge.ts subscribes to
  // power:resume, re-checks player.playing AND hasPlayableMedia(player), and
  // re-asserts through the validated power:update channel, which carries the
  // real answer both ways (true → re-arm for genuinely playing media, false →
  // stop any phantom blocker). The 'suspend' leg retired with S-windows-04:
  // it pushed into a receiver that was never built (no renderer subscriber,
  // no upstream seam landed); its only surviving duty — re-arm after wake —
  // now lives in the resume subscriber above.
  powerMonitor.on('resume', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('power:resume');
    }
  });

  createWindow();
  createMenu();
  createTray();
  setupAutoUpdater();

  // W-low(a): cold start deep links are dispatched exactly once, through the
  // pendingDeepLinks queue (M-WINDOWS-06) — do not add a second dispatch here.
});

// WIN-41: this is a Windows-only shell (no macOS target ships); the darwin
// open-url arm was removed (docs/deep-links.md). Quit when every window closes.
app.on('window-all-closed', () => {
  app.quit();
});

// WIN-41 roadmap gate: 'activate' never fires on Windows; it is retained ONLY
// as the window re-creation seam the deepLinkDrain 'window replaced' test
// drives. Inert here — delete together with that test if it is ever re-seamed.
// phlix-windows-014: the event is darwin lifecycle chrome; registration stays
// unconditional (the test seam above), but the handler now names its own
// platform status instead of silently no-opping on a dev host.
app.on('activate', () => {
  if (process.platform !== 'win32') {
    log.info('[chrome] activate ran on a non-Windows host — expected only via the deepLinkDrain test seam (phlix-windows-014)');
  }
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  // W4.6: release power blocker on before-quit
  ensurePowerBlocker(false);
  // W-low(e): cancel a pending debounced bounds save so it cannot fire while
  // the window is tearing down (S-windows-24: the cancel law lives in the
  // pure saver and is fake-timer executed in tests/unit/windowBounds.test.ts).
  boundsSaver.cancelSaveBounds();
  // W4.9: stop the periodic update check so the process can exit cleanly
  if (_updateCheckTimer) {
    clearInterval(_updateCheckTimer);
    _updateCheckTimer = null;
  }
  // phlix-windows-041: the boot one-shot joins the same cancellation law.
  if (_initialUpdateCheckTimer) {
    clearTimeout(_initialUpdateCheckTimer);
    _initialUpdateCheckTimer = null;
  }
  // windows-053 (S-win-029): the download no-progress watchdog joins the same
  // cancellation law — a quitting app must not have a stall timer fire into a
  // tearing-down process.
  clearDownloadStallWatchdog();
  // windows-013 (S-win-016): the armed unresponsive reload prompt joins the
  // same cancellation law — a quitting app must not nag.
  if (_unresponsivePromptTimer) {
    clearTimeout(_unresponsivePromptTimer);
    _unresponsivePromptTimer = null;
  }
  // windows-042 (S-win-030, review ELECTRON-005): the tray icon is native
  // shell chrome. Without an explicit destroy it could outlive the process
  // until explorer refreshes (leaked native image), and its click/
  // double-click listeners stayed live through teardown. Idempotent by
  // construction: the null-out makes a second before-quit (re-entrant
  // teardown, quit race) inert, and isDestroyed() covers a tray the shell
  // already took down — a double destroy() throws "Object has been
  // destroyed" on the real native.
  if (tray) {
    if (!tray.isDestroyed()) {
      tray.destroy();
    }
    tray = null;
  }
});

// Global exception handler — M-WINDOWS-09 posture note: main-process faults
// are logged and the process CONTINUES. Killing the app here would take the
// tray, the authed session and any live playback down with a stranger's
// stack trace, and Electron keeps the window layer alive past such faults.
// Renderer death — the user-visible failure mode — has its own recovery
// affordance above (render-process-gone → crashRecoveryDialog).
process.on('uncaughtException', (error) => {
  // m20: raw error objects carry undici cause-chains with full request URLs
  // (self-hosted addresses are quasi-sensitive); scrub to scheme+host.
  log.error('Uncaught exception:', scrubErrorForLog(error));
});

process.on('unhandledRejection', (reason) => {
  log.error('Unhandled rejection:', scrubErrorForLog(reason));
});
