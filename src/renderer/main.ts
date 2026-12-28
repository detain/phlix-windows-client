/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import type { MenuItem, PhlixAppConfig } from '@phlix/ui';
import type { RouteRecordRaw } from 'vue-router';
import {
  createPhlixApp,
  buildAdminRoutes,
  buildHubAdminRoutes,
  LibraryScanPage,
  MyServersPage,
  FederationPage,
  ManageSharesPage,
  SharedWithMePage,
  InviteLinksPage,
  AcceptInvitePage,
  FederationSharesPage,
  ServerDetailPage
} from '@phlix/ui';
import { buildPhlixHeaders } from '@phlix/contracts';
import type { DeviceType } from '@phlix/contracts';
import '@phlix/ui/style.css';
import '@phlix/ui/fonts.css';
import { resolveAppConfig } from './resolveConfig';
// m20: same module the main process uses for its redaction law — it depends
// only on electron-log, so importing it into the renderer bundle is safe.
import { summarizeUrlForLog } from '../main/urlValidator';
import { messagesForLocale, resolveLocale } from './i18n';
import { setWindowLocale, tWin } from './i18n/windows-own';
import type { WindowOwnMessageKey } from './i18n/windows-own';
import log from 'electron-log';
import { installElectronBridge } from './electronBridge';
import { setOverlayShared } from './overlayShared';
import { applyFailureScreenContainer, CLEARTEXT_NOTICE_ID, mountBootShell, mountCleartextNotice, mountPlaintextCustodyNotice, removeBootShell, setRecoveryBusy, styleRecoveryButton } from './bootScreenStyle';
import { mountGpuEscapeHatch, removeGpuEscapeHatch } from './gpuEscapeHatch';
import { startLaunchThemeReporter } from './launchThemeReporter';
import {
  SafeStorageTokenStore,
  VAULT_KEY_ACCESS_TOKEN,
  VAULT_KEY_REFRESH_TOKEN,
  VAULT_KEY_USER
} from './safeStorageTokenStore';
// M-WINDOWS-35: the shell's second SMTC installer import was removed here —
// transport ownership belongs to the vendored @phlix/ui player store;
// see the ./mediaSession header.

/** Module-level cleanup references — cleared after each run to support re-boot. */
let _cleanupBridge: (() => void) | null = null;
let _cleanupDeeplink: (() => void) | null = null;
// phlix-windows-040: the WIN-52 launch-theme reporter installs a MutationObserver;
// its unsubscribe lives in this registry like its siblings, so re-boot flows
// (gate-failure teardown -> Retry) dispose the prior observer instead of stacking.
let _cleanupThemeReporter: (() => void) | null = null;

/**
 * S-win-027 (windows-036): the cleartext base the user has ALREADY been
 * warned about this session. boot() resets it (every boot re-discloses the
 * base it is about to pair with); onConnectionChange consults it so the SAME
 * base the boot disclosure already named never stacks a second bar, while a
 * DIFFERENT cleartext base — a fresh pairing decision — is re-disclosed even
 * after a Dismiss. One tracker per renderer session is the whole state.
 */
let _cleartextDisclosedBase: string | null = null;

/**
 * S-windows-11 (phlix-windows-065): announce the receiver's removal to main
 * BEFORE any local unsubscribe, so links arriving after this point park in
 * main's pending queue instead of being delivered to a dead listener — the
 * inverse of boot()'s subscribe→notifyDeeplinkReady pair. Optional-chained:
 * browser dev contexts and existing test electronAPI mocks do not carry the
 * wrapper, and main-side handling is idempotent (a double announce — HMR
 * dispose plus beforeunload — just flips an already-false flag). The narrow
 * structural cast is required because src/renderer/types/electron.d.ts is a
 * closed inline interface (outside this lane's lockset) and has no index
 * signature.
 */
function announceDeeplinkTeardown(): void {
  const api = window.electronAPI as
    | (NonNullable<typeof window.electronAPI> & { notifyDeeplinkTeardown?: () => void })
    | undefined;
  api?.notifyDeeplinkTeardown?.();
}

/**
 * Runs all registered renderer teardown functions (bridge, deeplink listeners,
 * launch-theme reporter). Safe to call multiple times; each cleanup is nullified
 * after running.
 */
function cleanupRenderer(): void {
  announceDeeplinkTeardown();
  _cleanupBridge?.();
  _cleanupBridge = null;
  _cleanupDeeplink?.();
  _cleanupDeeplink = null;
  _cleanupThemeReporter?.();
  _cleanupThemeReporter = null;
}

/** True once ./overlay has been imported (its module-load mount ran for that boot). */
let overlayLoaded = false;

// WIN-38: teardown hooks live at MODULE scope, registered once. Registering
// them inside boot() stacked a fresh beforeunload listener / HMR dispose per
// (re-)boot, so cleanupRenderer ran N times on unload.
// HMR dispose: clean up all renderer resources before Vite replaces the module.
import.meta.hot?.dispose(() => {
  cleanupRenderer();
});
// beforeunload mirrors it for non-HMR refreshes/navigation. Guard with typeof
// to support test environments that don't provide addEventListener.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('beforeunload', () => {
    cleanupRenderer();
  });
}

// S-windows-08 (phlix-windows-010): uncaught renderer faults forwarded to
// main's electron-log file transport, so a production crash leaves an on-disk
// trace instead of dying in devtools-only memory. Same module-scope-once law
// as the WIN-38 block above — one registration per module load, never per
// boot. Fail-soft twice over: a plain-browser dev session has no bridge (the
// optional chain drops the report), and a throw from the bridge itself is
// swallowed after a local warn, because erroring inside the window's own
// error handler would feed the forwarding loop.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  const forwardRendererFault = (report: { kind: 'error' | 'rejection'; message: string; source: string; lineno: number; colno: number }) => {
    try {
      window.electronAPI?.reportRendererError?.(report);
    } catch (sendFailure) {
      log.warn('[renderer-error] IPC forwarding failed; fault not persisted:', sendFailure);
    }
  };
  window.addEventListener('error', (event: ErrorEvent) => {
    forwardRendererFault({
      kind: 'error',
      message: event.message,
      source: event.filename,
      lineno: event.lineno,
      colno: event.colno
    });
  });
  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    let detail: string;
    try {
      const reason: unknown = event.reason;
      detail =
        typeof reason === 'string'
          ? reason
          : reason instanceof Error
            ? reason.stack ?? reason.message
            : String(reason);
    } catch {
      // String coercion of exotic reasons (null-prototype objects) can
      // throw; a throw here would die inside the rejection handler.
      detail = 'unhandledrejection (reason not printable)';
    }
    forwardRendererFault({
      kind: 'rejection',
      message: detail,
      source: window.location.href,
      lineno: 0,
      colno: 0
    });
  });
}

/** The boot-time config this renderer hands to createPhlixApp (typed alias for the mirror below). */
type BootConfig = PhlixAppConfig;

/**
 * M4 (review remediation — windows exploiter #1 / crossfe #1 / secnet M1):
 * the plaintext token custody rows the vendored `@phlix/ui`
 * LocalStorageTokenStore writes. Key spellings measured at the pinned
 * v0.99.13 peel: `src/api/tokenStore.ts` uses these BARE localStorage keys.
 */
const PLAIN_TOKEN_KEYS = ['access_token', 'refresh_token', 'user'] as const;

/**
 * Builds the DPAPI-backed token store when the M-WINDOWS-11 vault bridge is
 * live. A missing/failed bridge never aborts boot: custody simply stays on the
 * vendored default (browser-dev posture), logged loudly.
 */
function createVaultTokenStore(api: Window['electronAPI'] | undefined): SafeStorageTokenStore | null {
  if (!api) {
    return null;
  }
  try {
    return new SafeStorageTokenStore(api);
  } catch {
    log.warn('[Phlix] Vault bridge unavailable — auth tokens stay in the vendored default store');
    return null;
  }
}

/**
 * Moves one pre-vault plaintext row into sealed custody and clears the
 * plaintext — but ONLY after the sealed value is confirmed by a read-back
 * (or the vault already held a value, which wins over the stale plaintext).
 * An unconfirmable seal preserves the row rather than orphaning the session;
 * the next boot retries.
 */
function foldOneTokenKey(
  plainKey: (typeof PLAIN_TOKEN_KEYS)[number],
  readVault: () => unknown,
  writeVault: (raw: string) => void
): void {
  let plain: string | null;
  try {
    plain = localStorage.getItem(plainKey);
  } catch {
    return;
  }
  if (plain === null) {
    return;
  }
  try {
    if (readVault() == null) {
      writeVault(plain);
      if (readVault() == null) {
        log.warn(`[Phlix] Vault seal for "${plainKey}" could not be confirmed; plaintext row preserved`);
        return;
      }
    }
    localStorage.removeItem(plainKey);
  } catch {
    // Corrupt row / failing bridge — folding must never crash boot.
    log.warn(`[Phlix] Token fold skipped for "${plainKey}"`);
  }
}

/** Folds all three plaintext token rows into the vault (upgrade path for pre-M4 installs). */
function foldPlaintextTokensToVault(store: SafeStorageTokenStore): void {
  // Indexed (not literal) so PLAIN_TOKEN_KEYS stays the single source: if a
  // key spelling ever moves, the union type and the fold update together.
  // S-windows-05 (phlix-windows-047 interaction): the read-backs are
  // sealedCustodyRead, NOT the memoized getAccessToken/getUser — the memo is
  // session truth by design and would confirm an unsealed write, orphaning
  // the very plaintext row this fold exists to protect. Proof of sealing
  // comes from custody only.
  foldOneTokenKey(PLAIN_TOKEN_KEYS[0], () => store.sealedCustodyRead(VAULT_KEY_ACCESS_TOKEN), (v) => store.setAccessToken(v));
  foldOneTokenKey(PLAIN_TOKEN_KEYS[1], () => store.sealedCustodyRead(VAULT_KEY_REFRESH_TOKEN), (v) => store.setRefreshToken(v));
  foldOneTokenKey(PLAIN_TOKEN_KEYS[2], () => store.sealedCustodyRead(VAULT_KEY_USER), (v) => store.setUser(JSON.parse(v)));
}

declare global {
  interface Window {
    /**
     * Written by boot() in SERVER mode before createPhlixApp runs: a verbatim
     * mirror of the boot config (so the upstream readConfig() spread stays
     * byte-identical) carrying the live SyncPlay socket hint. Upstream reads
     * this global at EVERY dial (src/api/socketHint.ts at the pinned peel),
     * which is why connection changes rewrite it instead of needing a remount.
     */
    __PHLIX__?: PhlixAppConfig;
  }
}

/**
 * M-WINDOWS-04 rider, second leg (tag-wave C4, @phlix/ui v0.99.12): derive
 * the `ws(s)://<serverHost>:8097` socket hint from the effective server base.
 *
 * Upstream contract: the vendored SyncPlay client prefers a valid
 * `window.__PHLIX__.wsUrl` (grammar /^wss?:\/\/[^/?#@]+$/i — no path, query
 * or userinfo) over ALL same-origin derivations. A browser tab gets that host
 * for free from its own origin; the app:// desktop renderer sees origin
 * hostname '-' with no :8097 to read — precisely why M-WINDOWS-04 withheld
 * the surface. The connected server URL is the desktop's only authoritative
 * source for the media server's host, so flip its scheme (https→wss, http→ws)
 * and pin :8097 — the same estate port law the web fallback applies
 * regardless of page or server port. No wsPath: the direct :8097 socket
 * carries no path prefix (that seam is for the hub relay only).
 *
 * Fail-soft by design: null or unparseable input yields null, which
 * socketHint treats as NO_HINT — the vendored dial stays byte-identical to
 * every pre-seam build.
 */
export function deriveSyncPlayWsUrl(serverBase: string | null): string | null {
  if (!serverBase) return null;
  try {
    const url = new URL(serverBase);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.hostname}:8097`;
  } catch {
    return null;
  }
}

/**
 * S-win-027 (windows-036): true when this base pairs over cleartext http —
 * sign-in tokens and media would cross the wire unencrypted. Shape law only,
 * mirroring `isFetchableApiBase` in src/main/urlValidator.ts (which admits
 * http: deliberately — self-hosted Phlix on localhost IS the product): the
 * cure for a cleartext base is a DISCLOSURE, never a block, so loopback and
 * LAN addresses disclose exactly like any other http: host. An empty or
 * unparseable base is false: nothing is being paired with, so nothing to
 * disclose (the empty base routes to the Connect screen by M-WINDOWS-07 law).
 */
export function isCleartextApiBase(base: string): boolean {
  try {
    return new URL(base).protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * S-win-027 (windows-036): show the one-time cleartext disclosure for `base`
 * unless this session already disclosed THAT base. A base change is a fresh
 * pairing decision — the prior bar (dismissed or still up) is retired and a
 * new one mounts, so switching from one http: server to another never rides
 * the old notice. An https/wss base retires any stale cleartext bar: the
 * disclosure describes the connection, not the past. Copy is catalog copy in
 * every locale (S-win-022 law), Dismiss label shared with the custody bars.
 */
function discloseCleartextBase(base: string): void {
  if (_cleartextDisclosedBase === base) {
    return; // this session's bar for THIS base was already made
  }
  _cleartextDisclosedBase = base;
  document.getElementById(CLEARTEXT_NOTICE_ID)?.remove(); // a base change re-discloses
  if (!isCleartextApiBase(base)) {
    return; // encrypted (or no base at all): nothing to disclose, stale bar retired
  }
  log.warn('[Boot] API base is cleartext http — sign-in tokens and media cross the wire unencrypted; showing the one-time notice');
  mountCleartextNotice(tWin('boot.cleartextNotice'), tWin('boot.custodyDismiss'));
}

/**
 * Top-bar nav for the current app mode. Mirrors the server and hub web-uis so the
 * desktop client gets the same surfaces — crucially the gated "Admin" entry,
 * which the shell shows only for an authenticated admin (`useAuthStore().isAdmin`).
 * Without a supplied `menu` the shell renders NO nav at all (no Browse/Admin), so
 * this is what makes the admin section reachable in the Windows client.
 *
 * Labels come from the windows-own catalog (`tWin`) — raw `MenuItem.label`
 * strings the ui message seam cannot reach — in the locale `setWindowLocale()`
 * activated at boot (default English, byte-identical to the pre-i18n labels;
 * tests/unit/i18nLocales.test.ts pins that).
 */
export function buildMenu(appMode: 'server' | 'hub'): MenuItem[] {
  if (appMode === 'hub') {
    return [
      { id: 'my-servers', label: tWin('nav.myServers'), to: '/app/servers' },
      { id: 'federation', label: tWin('nav.federation'), to: '/app/federation' },
      { id: 'manage-shares', label: tWin('nav.shares'), to: '/app/shares' },
      { id: 'shared-with-me', label: tWin('nav.sharedWithMe'), to: '/app/shared' },
      { id: 'invite-links', label: tWin('nav.inviteLinks'), to: '/app/invites' },
      { id: 'history', label: tWin('nav.history'), to: '/app/history' },
      { id: 'explore', label: tWin('nav.explore'), to: '/app/explore' },
      { id: 'recommendations', label: tWin('nav.recommendations'), to: '/app/recommendations' },
      { id: 'admin', label: tWin('nav.admin'), to: '/app/admin/dashboard', requiresAdmin: true }
    ];
  }
  // Server mode: mirrors web-ui/src/main.ts:30-77 entry for entry, plus the
  // desktop SyncPlay entry below it (measured: that web-ui nav carries no
  // syncplay item — the web player reaches rooms through its own chrome).
  // `libraryLinks` expands Browse into one nav link per library (fetched from
  // /api/v1/libraries), matching the per-library Browse sections.
  // `requiresLibraryType` hides each media-type entry unless a library of that
  // type exists — fail-closed while the library list is still loading.
  //
  // phlix-windows-027 [review XPARITY R-001]: the `books`, `audiobooks`,
  // `photos` and `search` entries are GONE. The vendored v1.1.0 router
  // (re-verified at the 2026-12-12 re-vendor; class first convicted at v1.0.3)
  // registers no `/app/books`, `/app/audiobooks`, `/app/photo/albums` or
  // `/app/search` route (shell route table dump + the live
  // `router.getRoutes()` census in tests/unit/routeReachability.test.ts —
  // the finding's "photos IS present" note was false at this pin: only
  // component-side router.push literals reference it, no record exists), so
  // every click on them landed on the catch-all NotFoundPage. Books and
  // audiobooks have no upstream pages at all anymore; photos content and any
  // library remain reachable through Browse's per-library links (live
  // `/app/library/:id`). The nav↔router liveness cross-check at the foot of
  // tests/unit/routeReachability.test.ts fails any future re-vendor that
  // leaves a nav entry pointing at a route the bundle does not register.
  return [
    { id: 'browse', label: tWin('nav.browse'), to: '/app', libraryLinks: true },
    { id: 'music', label: tWin('nav.music'), to: '/app/music', requiresLibraryType: 'music' },
    { id: 'history', label: tWin('nav.history'), to: '/app/history' },
    { id: 'explore', label: tWin('nav.explore'), to: '/app/explore' },
    { id: 'recommendations', label: tWin('nav.recommendations'), to: '/app/recommendations' },
    // M-WINDOWS-04 rider, second leg (v0.99.12 wave): the vendored shell
    // registers /app/syncplay and boot() now feeds the wsUrl socket hint the
    // app:// origin could never derive — the surface is LIVE in server mode.
    // Hub mode still has NO entry, but windows-033 (S-win-020) RE-DERIVED
    // why against the installed v1.1.1 pin — the old "needs relay-aware
    // evidence" premise was stale: the hub web client DOES ship watch-party
    // over the :8804 relay (phlix-hub web-ui nav 'watch-party' →
    // /app/watch-party + deep link /app/party/:serverId/:code, the hub-local
    // HubWatchPartyPage dials buildHubRelayUrl + bearer subprotocol). The
    // real blocker is VENDORED-SURFACE ABSENCE: that page is hub-local, not
    // @phlix/ui. The bundle census (tests/unit/routeReachability.test.ts,
    // watch-party census arm) measures zero watch-party routes in either
    // vendored router and zero watch-party strings in the installed ESM
    // chunks; the hub router carries only the server-direct /app/syncplay
    // (name 'syncplay'), whose room socket dials the wsUrl hint or the
    // same-origin :8097 fallback — neither reaches a hub room from this
    // shell: boot() must never feed the hint in hub mode because upstream
    // buildHubRelayUrl consults the same hint FIRST (verified in the
    // installed chunk), so any hint live enough for the room page would
    // override every relay dial wholesale, while the app:// origin's
    // fallback dials the dead host '-'. Thin-consumer law forbids forking
    // the hub page locally: the cure is upstream — vend a relay-aware
    // watch-party page into @phlix/ui. The census arm's absence-assertion
    // reddens on the re-pin that lands it, forcing the hub nav entry +
    // route registration then.
    { id: 'syncplay', label: tWin('nav.syncPlay'), to: '/app/syncplay' },
    { id: 'settings', label: tWin('nav.settings'), to: '/app/settings' },
    { id: 'admin', label: tWin('nav.admin'), to: '/app/admin/dashboard', requiresAdmin: true }
  ];
}

/**
 * Extra routes for the current app mode: the shared admin section (`/app/admin/*`,
 * reachable via the gated "Admin" nav entry) plus mode-specific pages. In hub mode
 * this includes MyServersPage (`/app/servers`), ServerDetailPage (`/app/server/:id`),
 * FederationPage (`/app/federation`), FederationSharesPage (`/app/federation/shares`),
 * ManageSharesPage (`/app/shares`), SharedWithMePage (`/app/shared`), InviteLinksPage
 * (`/app/invites`), AcceptInvitePage (`/app/accept-invite/:token` — deep-link
 * only, no nav entry; the token arrives as a route prop because the vendored
 * component declares a `token` prop), and the hub-admin section. Server mode
 * adds LibraryScanPage.
 * Mirrors the server/hub web-uis. Routes carry the full `/app` prefix (history base is '/').
 */
export function buildExtraRoutes(appMode: 'server' | 'hub'): RouteRecordRaw[] {
  if (appMode === 'hub') {
    return [
      { path: '/app/servers', name: 'my-servers', component: MyServersPage },
      { path: '/app/server/:id', name: 'server-detail', component: ServerDetailPage },
      { path: '/app/federation', name: 'federation', component: FederationPage },
      { path: '/app/federation/shares', name: 'federation-shares', component: FederationSharesPage },
      { path: '/app/shares', name: 'manage-shares', component: ManageSharesPage },
      { path: '/app/shared', name: 'shared-with-me', component: SharedWithMePage },
      { path: '/app/invites', name: 'invite-links', component: InviteLinksPage },
      { path: '/app/accept-invite/:token', name: 'accept-invite', props: true, component: AcceptInvitePage },
      ...buildHubAdminRoutes()
    ];
  }
  return [
    ...buildAdminRoutes(),
    {
      // ADMIN-ONLY (estate L-4 follow-up, mirrors server web-ui 114c9aaf).
      // /api/v1/libraries strips absolute-fs `paths` for non-admins, and the
      // scan surface is operator-facing — the vendored @phlix/ui authGuard
      // (wa() in createPhlixApp.ts) checks `to.meta?.requiresAdmin === true`:
      // a logged-in non-admin bounces to browse pre-render, an anonymous
      // visitor gets login. The marker must equal the admin section routes'
      // own meta — pinned in tests/unit/library-scan-route.test.ts.
      path: '/app/library/scan',
      name: 'library-scan',
      meta: { requiresAdmin: true },
      component: LibraryScanPage
    }
  ];
}

/**
 * The boot-time version gate's verdict, derived from the bridge type itself —
 * a second hand-written declaration could drift; this cannot (electron.d.ts is
 * the renderer-side source of truth, mirroring src/main/versionCheck.ts).
 */
type ServerVersionCheckResult = Awaited<ReturnType<NonNullable<typeof window.electronAPI>['checkServerVersion']>>;

/**
 * M-WINDOWS-02: persistent user-facing screen for the version gate's ONE
 * blocking verdict (server explicitly reports a version below the minimum).
 * Before this cure the too-old outcome was a log-only boot abort — the window
 * was already shown, nothing mounted into it, and the user stared at a dark
 * empty frame forever with zero explanation.
 *
 * M-WINDOWS-16 (review windows__gameux): completes that cure's missing arm —
 * the screen was dialog + copy + versions but the only remediation was the
 * copy's "restart this app" ceremony. The Retry button re-runs the SAME check
 * (the gate verdict/policy is untouched — this is rendering, not enforcement)
 * and either resumes the boot in place when the server was updated meanwhile,
 * or re-renders with the freshest verdict. r1 noted that claim as unsupported
 * for a fourth outcome (a resumed boot() rejecting left the clicked button
 * disabled forever); r2 caught it — so the law now holds by construction:
 * every outcome that leaves this screen visible leaves its Retry live, and
 * every outcome that replaces the screen replaces it with a working surface.
 *
 * Every string goes through textContent (NEVER innerHTML): the server-reported
 * version is network input and must never be parsed as HTML. S-windows-22
 * (phlix-windows-024): the dynamic values compose through the catalog's
 * `{version}` named parameter — label wording (and the English 'unknown'
 * sentinel) are locale-driven, never spliced from code.
 */
function renderIncompatibleServerScreen(
  result: ServerVersionCheckResult,
  retryCheck: () => Promise<ServerVersionCheckResult>
): void {
  const container = document.getElementById('phlix-app') ?? document.body;
  // M-WINDOWS-01: this screen renders in place of mounting, so nothing else
  // will retire the pre-JS boot splash — remove it here or it covers the
  // incompatibility message forever.
  document.getElementById('boot-splash')?.remove();
  // S-win-014: same law, same synchronous task, for the boot shell this
  // screen replaces (it mounted before the version gate awaited here).
  removeBootShell();
  document.title = tWin('boot.incompatibleTitle');
  applyFailureScreenContainer(container);

  const box = document.createElement('div');
  box.setAttribute('role', 'alert');

  const heading = document.createElement('h1');
  heading.textContent = tWin('boot.incompatibleTitle');
  heading.setAttribute('style', 'font-size:22px;margin:0 0 12px;');

  const intro = document.createElement('p');
  intro.textContent = tWin('boot.incompatibleIntro');
  intro.setAttribute('style', 'font-size:15px;margin:0 0 20px;');

  const action = document.createElement('p');
  action.textContent = tWin('boot.incompatibleAction');
  action.setAttribute('style', 'font-size:14px;margin:20px 0 0;opacity:0.85;');

  // S-windows-22 (phlix-windows-024): label composition is catalog-driven —
  // the template splits at its {version} seam, so every locale owns the whole
  // row (label word order, spacing, sentinel). The strong/span element shapes
  // (and their textContent bytes for the ': ' templates) are unchanged from
  // the pre-seam rendering. textContent-only law holds: no value is parsed.
  const versionRow = (key: WindowOwnMessageKey, value: string): HTMLParagraphElement => {
    const [prefix = '', suffix = ''] = tWin(key).split('{version}');
    const row = document.createElement('p');
    row.setAttribute('style', 'font-size:14px;margin:0 0 6px;');
    const strong = document.createElement('strong');
    strong.textContent = prefix.trimEnd();
    const span = document.createElement('span');
    span.textContent = ` ${value}${suffix}`;
    row.appendChild(strong);
    row.appendChild(span);
    return row;
  };

  box.appendChild(heading);
  box.appendChild(intro);
  box.appendChild(versionRow('boot.reportedVersion', result.serverVersion ?? tWin('boot.unknownVersion')));
  box.appendChild(versionRow('boot.requiredVersion', result.minimumVersion));
  box.appendChild(action);

  const retryButton = document.createElement('button');
  retryButton.type = 'button';
  retryButton.textContent = tWin('boot.incompatibleRetry');
  retryButton.style.margin = '24px auto 0';
  styleRecoveryButton(retryButton, 'primary');
  retryButton.addEventListener('click', () => {
    // One attempt in flight at a time; the re-render path re-arms a fresh button.
    setRecoveryBusy(retryButton, true, tWin('boot.checking'));
    // MW-119 fold (w13L10 review minor #3): the Change arm already silences
    // the WHOLE row in flight (shared boot pipeline — a Change click during
    // a Retry-driven boot() could race a second mount); Retry must honor the
    // same law in the other direction. TDZ is safe: this closure only runs
    // after changeButton is declared below.
    setRecoveryBusy(changeButton, true);
    void retryCheck().then(
      (next) => {
        if (next.compatible) {
          // The gate opened while the screen was up (server updated, URL
          // corrected). The aborted boot installed NOTHING — no Vue app, no
          // bridge, no deeplink listener — so re-running boot() from scratch
          // is safe: it re-reads config, re-checks (passes now) and mounts
          // into the same #phlix-app container, replacing this screen.
          //
          // M-WINDOWS-16 r2 (review windows__gameux MINOR-1): that resumed
          // boot() can itself reject BEFORE it owns the window — its fail-fast
          // config IPC (a DPAPI custody failure, say) throws out of the
          // awaiting boot(). Discarded with `void`, the rejection stranded
          // this clicked button permanently disabled on a stale screen.
          // Catching and re-arming makes the surface law true by construction.
          boot().catch((err: unknown) => {
            log.error('[Boot] Resumed boot failed:', err);
            // S-win-014 r1 [major]: the resumed boot() above painted the
            // pre-verdict shell before it awaited the gate, so any rejection
            // from that point on — the gate IPC itself throwing (the
            // transport-break class noted below), or anything between the
            // verdict and the mount — strands a `position:fixed` full-window
            // "Checking server…" over this screen. The pair re-arms underneath
            // it, but invisible and pointer-blocked: the window dead-ends,
            // which is the outcome M-WINDOWS-16 forbids. Retire the shell in
            // the same task that hands the window back. No-op when the boot
            // died BEFORE the shell existed, or AFTER a successor retired it.
            removeBootShell();
            // Only a surface still in the document can be re-armed: once
            // boot() reached mounting, the app owns the window even if the
            // mount then threw, and this off-document button is no longer the
            // user's reality (a stale "too old" re-render would be a lie —
            // the verdict in hand is compatible).
            if (retryButton.isConnected) {
              setRecoveryBusy(retryButton, false);
              // MW-119 fold: the pair was muzzled together — it returns
              // together (each button only ever touches a still-live one).
              if (changeButton.isConnected) {
                setRecoveryBusy(changeButton, false);
              }
            }
          });
        } else {
          // Still too old: re-render with the freshest verdict. The new
          // screen carries its own Retry — no quit-and-relaunch ceremony.
          renderIncompatibleServerScreen(next, retryCheck);
        }
      },
      (err: unknown) => {
        // The main-process check catches every failure mode itself (all
        // network paths return fail-open verdicts), so this arm fires only
        // if the IPC transport itself breaks. Re-arm the button rather than
        // strand the surface disabled — the window must never dead-end.
        log.error('[Boot] Retry could not run:', err);
        setRecoveryBusy(retryButton, false);
        // MW-119 fold: the pair was muzzled together; re-arm it together.
        if (changeButton.isConnected) {
          setRecoveryBusy(changeButton, false);
        }
      }
    );
  });
  box.appendChild(retryButton);

  // MW-119 (review windows__casualgamer 1): the too-old screen used to be a
  // dead end for the WRONG-URL case — the copy admitted "there is no in-app
  // way to point it at a different server", but a mistyped/retired address
  // produces the exact same verdict as a genuinely old one, and the user had
  // to quit and edit storage by hand. The escape hatch: clear the persisted
  // URL (the legal ''-clear on app:set-server-url), then re-run boot(). With
  // nothing persisted and no env seed, resolveAppConfig yields an empty base,
  // the version gate fail-opens on an empty probe (versionCheck.ts inactive
  // arms), and requireConnection:true routes the fresh mount to the Connect
  // screen. Retry keeps autofocus (windows__gameux 5: one Enter from the
  // primary recovery); this is the secondary surface.
  const changeButton = document.createElement('button');
  changeButton.type = 'button';
  changeButton.textContent = tWin('boot.incompatibleChange');
  changeButton.style.margin = '24px 0 0 12px';
  styleRecoveryButton(changeButton, 'secondary');
  changeButton.addEventListener('click', () => {
    // Same surface law as Retry, extended across BOTH buttons: an attempt in
    // flight silences the whole recovery row (they share one boot pipeline —
    // a Retry mid-change-server flight could race a second mount), and every
    // rejection path re-arms the still-connected screen instead of stranding
    // dead buttons.
    setRecoveryBusy(changeButton, true, tWin('boot.checking'));
    setRecoveryBusy(retryButton, true);
    const reseat = async (): Promise<void> => {
      // Hub mode is NOT enterable in this build (M-WINDOWS-17: the hub-config
      // writer has zero production callers), so clearing the server URL is
      // the complete state reset — no dead hub-clear code is added here.
      await window.electronAPI?.setServerUrl('');
      await boot();
    };
    void reseat().catch((err: unknown) => {
      // Either the storage clear or the resumed boot() threw BEFORE the app
      // owned the window (fail-fast config IPC class, same as Retry's r2
      // arm). If boot() instead reached a still-incompatible verdict, it
      // re-rendered this whole screen with fresh enabled buttons and this
      // off-document pair must not touch anyone's state.
      log.error('[Boot] Change-server attempt failed:', err);
      // S-win-014 r1 [major]: same stranding law as the Retry arm above —
      // a reseat whose resumed boot() painted the shell and then rejected
      // (gate IPC transport break, or a throw between verdict and mount)
      // would otherwise leave the fixed overlay covering this still-visible
      // screen. Retire it in the same task that re-arms the pair; no-op
      // when the boot died before the shell existed or after a successor
      // retired it.
      removeBootShell();
      if (changeButton.isConnected) {
        setRecoveryBusy(changeButton, false);
        setRecoveryBusy(retryButton, false);
      }
    });
  });
  box.appendChild(changeButton);

  container.replaceChildren(box);

  // windows__gameux 5[m] (MW-089): one-Enter-away from recovery BY
  // CONSTRUCTION. Pre-fix the screen painted with focus on <body> — Enter did
  // nothing, no ring was visible, and the copy telling the user to press
  // "Try again" gave no cue that a Tab came first. The button is in the
  // document the moment replaceChildren returns, so focus() lands.
  retryButton.focus();
}

/**
 * windows-073 (S-win-051): device identity derived from the platform stamp the
 * preload carries, replacing the hardcoded Windows pair that made every Linux
 * dev/CI boot register a mislabeled device row on the server. The packaged
 * Windows shape is kept byte-for-byte ('Phlix for Windows' / 'windows'); a
 * non-win32 Electron boot reports its real platform. An absent stamp — the
 * bridge-less browser-dev boot, and every pre-S-win-051 test mock — keeps the
 * packaged posture: that leg is a dev context, never a packaged registry row.
 * The returned deviceType deliberately outruns the contracts DeviceType union
 * (the five shipped device classes): the server's custody law keys on the
 * header's PRESENCE, not on a closed member list (contracts headers.d.ts), so
 * a truthful 'linux' dev row is custody-safe; the union widens upstream.
 */
export function deviceIdentity(platform: string | undefined): {
  deviceName: string;
  deviceType: string;
} {
  if (platform === undefined || platform === 'win32') {
    return { deviceName: 'Phlix for Windows', deviceType: 'windows' };
  }
  const label = platform.charAt(0).toUpperCase() + platform.slice(1);
  return { deviceName: `Phlix for ${label}`, deviceType: platform };
}

export async function boot(): Promise<void> {
  const api = window.electronAPI;

  // S-win-027 (windows-036): every boot re-discloses the base it is about to
  // pair with, so the session tracker starts empty. (Retry/Change-server
  // re-boots share this entry — the bar's own id keeps a same-base re-boot
  // from stacking a second copy; see discloseCleartextBase.)
  _cleartextDisclosedBase = null;

  // Deep link queue: stores URLs that arrived before router was ready
  const deeplinkQueue: string[] = [];

  // Read Electron-persisted config defensively so the renderer still boots in a
  // plain browser dev context where window.electronAPI is undefined.
  // Parallelize three independent IPC calls to minimize first-paint latency.
  // Running them concurrently vs sequentially shaves ~2/3 of the IPC round-trip time.
  // Why Promise.all instead of Promise.allSettled: these three IPC calls are all
  // required for a meaningful boot. hubGetConfig, deviceId, and serverUrl must all
  // succeed — if any one of them fails there is no point painting the UI (no server to
  // talk to, no device identity, etc.). This is a deliberate fail-fast design: one
  // broken dependency aborts the entire boot rather than silently painting a broken
  // state. The three calls are independent, so Promise.all parallelizes them optimally.
  const bootStart = performance.now();
  const [hubResult, deviceIdResult, serverUrlResult] = api
    ? await Promise.all([
        api.hubGetConfig(),
        api.getDeviceId(),
        api.getServerUrl()
      ])
    : [null, null, null];
  const bootEnd = performance.now();
  log.info(`[Boot] IPC parallelization: first paint data loaded in ${(bootEnd - bootStart).toFixed(1)}ms`);

  const hub = hubResult;
  const deviceId =
    deviceIdResult ??
    (() => {
      const fallbackId = `browser-${crypto.randomUUID()}`;
      log.warn('[Phlix] Electron bridge unavailable — using per-session device ID:', fallbackId);
      return fallbackId;
    })();
  const serverUrl = serverUrlResult;
  const envUrl = import.meta.env.VITE_PHLIX_SERVER_URL ?? null;

  const { app: appMode, apiBase } = resolveAppConfig({ hub, serverUrl, envUrl });

  // i18n: resolve the locale (VITE_PHLIX_LOCALE → navigator.language → 'en') and
  // hand @phlix/ui only the client's override map for it. Undefined means
  // "nothing to override" — the key is omitted so ui renders its English
  // defaults untouched (byte-identical to every pre-seam build).
  // S-win-014 (windows-012): this block MOVED — it now runs BEFORE the version
  // gate because the pre-verdict boot shell carries a localized status label,
  // and tWin() reads the catalog pinned here. Same seam, same values, earlier.
  // S-win-022 (windows-026): the plaintext-custody disclosure below now rides
  // on top of this pass — it is catalog copy too, so the pin moved ahead of
  // it rather than the notice losing its locale.
  const locale = resolveLocale();
  const messages = messagesForLocale(locale);
  // Same tag drives the windows-own nav catalog (buildMenu labels the ui seam
  // cannot reach) BEFORE the menu is assembled below.
  const windowLocale = setWindowLocale(locale);
  log.info(`[Boot] UI locale: ${locale}${messages ? ' (client message overrides applied)' : ''}`);
  if (windowLocale !== 'en') {
    log.info(`[Boot] Windows-own nav catalog: ${windowLocale}`);
  }

  // S-windows-06 (APPSEC R-002 / WEB-AUTH R-003 / XPLAT R-004): one-time
  // VISIBLE disclosure of plaintext secret custody. Main's custody warns in
  // the log; a log line is not a user-facing reply — on Linux without a
  // keyring safeStorage can report available while the backing store is the
  // unprotected 'basic text' backend, so the boolean answer is treated as
  // the whole truth here and ANY non-true vault answer discloses. The
  // banner is idempotent by element id (re-boots via Retry/Change-server
  // never stack copies). Fail-toward-disclosure: a probe that THROWS reads
  // as "no vault", never as "sealed". The channel's ABSENCE is a different
  // class: the same typeof gate safeStorageTokenStore.ts applies — a
  // bridge-less/browser-dev boot already runs on the vendored plaintext
  // store by documented design, and is never a packaged posture, so it is
  // not the finding's target and stays silent here.
  if (api && typeof api.vaultIsAvailable === 'function') {
    let vaultAvailable = false;
    try {
      vaultAvailable = api.vaultIsAvailable() === true;
    } catch (err) {
      log.warn('[Boot] vault availability probe failed — treating OS credential storage as unavailable:', err);
    }
    if (!vaultAvailable) {
      log.warn('[Boot] OS credential storage unavailable — values persist not protected at rest; showing the one-time boot notice');
      // S-win-022 (windows-026): the disclosure and its Dismiss label are
      // catalog copy — a security notice a user cannot read is no consent.
      mountPlaintextCustodyNotice(tWin('boot.custodyNotice'), tWin('boot.custodyDismiss'));
    }
  }

  // S-win-027 (windows-036): one-time VISIBLE disclosure of a cleartext-http
  // pairing. The asymmetry the finding names: the app shows the custody bar
  // when secrets persist UNENCRYPTED AT REST, yet silently pairs with an
  // http:// server where those same secrets cross the wire UNENCRYPTED IN
  // TRANSIT. Same disclosure pattern (catalog copy, dismissible bar,
  // idempotent by its own element id) on its own surface — a top-anchored bar,
  // so the two security disclosures never hide one another. Shape law only,
  // never a block: http: stays fetchable (localhost self-hosting IS the
  // product, src/main/urlValidator.ts law); the cure for a cleartext base is
  // a disclosure. https/wss bases boot silently. The hub-mode base is the hub
  // URL, which carries its own scheme — an http: hub discloses too.
  discloseCleartextBase(apiBase);

  // W7.6: Enforce minimum server version (1.1.0) before mounting the renderer.
  // Design decision, UNCHANGED by M-WINDOWS-02: fail-open for unknown servers.
  // Pre-1.1.0 servers that don't implement the root /system/info endpoint may
  // still work for basic features; blocking boot on an unknown server would
  // break existing deployments. The gate blocks ONLY when the server explicitly
  // reports a version below the minimum (src/main/versionCheck.ts is the SSOT
  // for that policy and for the endpoint path — this comment formerly cited a
  // nonexistent /api/v1/server/version).
  //
  // S-windows-07 (phlix-windows-008): the wait below is ONE GET of
  // /system/info with a single 5s timer — the worst case this await costs on
  // an unreachable host — matching the boot-splash note in index.html ("a 5s
  // version gate"). A hung address no longer pays for the detector's serial
  // re-probe storm (was up to ~10-15s); the /health hub confirmation runs
  // only for hosts that already ANSWERED /system/info without a usable route.
  //
  // S-win-014 (review windows-012): the shell paints FIRST, then the verdict
  // applies. The await above is law (M-WINDOWS-16: enforcement IS the serial
  // check) — what used to be self-inflicted was the rendering: on a slow or
  // unreachable saved server the window held nothing but the static pre-JS
  // splash (brand + spinner, zero prose) for up to the full 5s timeout. The
  // localized boot shell now mounts synchronously before the await, and every
  // surface that takes ownership of the window (the Vue mount, the
  // incompatible-server screen, the boot-failure panel) retires it in the
  // SAME synchronous task — so there is no visible-regression window between
  // shell and verdict surface.
  if (api) {
    mountBootShell(tWin('boot.checkingServer'));
    // M-WINDOWS-16: the SAME closure serves the initial gate and every Retry
    // click — one check, one policy (src/main/versionCheck.ts stays the SSOT;
    // retry changes rendering, never verdicts).
    const checkVersion = (): Promise<ServerVersionCheckResult> => api.checkServerVersion(apiBase);
    const versionCheck = await checkVersion();
    if (!versionCheck.compatible) {
      // Too-old server. The main process has already shown the explanatory
      // error dialog (M-WINDOWS-02); mount the persistent counterpart instead
      // of aborting into a dark window, then stop the boot — no Vue app over
      // a server we refuse to talk to. The screen carries a Retry button so
      // the user is never quit-only (M-WINDOWS-16).
      //
      // M-WINDOWS-39: the rejection ALSO rides the native notification
      // surface. The incompatible screen renders into a window that at cold
      // start may be hidden-to-tray — a banner nobody sees is not a reply.
      // showNotification is pref-gated, payload-capped and rate-limited
      // main-side (M-WINDOWS-33/40); this boot path is its consumer, which
      // is exactly the orphan-class answer this batch's inventory pins.
      // (S-win-014: the locale pin this arm used to carry lived here because
      // the regular pass ran BELOW the gate; the pass moved above it, so the
      // catalog is already pinned when tWin reads below.)
      try {
        void api.showNotification?.(tWin('boot.incompatibleTitle'), tWin('boot.incompatibleIntro'));
      } catch (err) {
        log.warn('[Boot] Native notification unavailable:', err);
      }
      log.error('[Boot] Server version check failed — showing the incompatible-server screen');
      renderIncompatibleServerScreen(versionCheck, checkVersion);
      return;
    }
  }

  // windows-073 (S-win-051): computed from the preload's process.platform
  // stamp at boot — see deviceIdentity's docblock for the packaged/dev posture.
  const identity = deviceIdentity(api?.platform);
  const deviceHeaders = buildPhlixHeaders({
    deviceId,
    deviceName: identity.deviceName,
    deviceType: identity.deviceType as DeviceType
  });

  const isHub = appMode === 'hub';

  // M-WINDOWS-04 rider, second leg (tag-wave C4, @phlix/ui v0.99.12): the
  // SyncPlay socket hint. Server mode ONLY — in hub mode the same wsUrl seam
  // overrides the :8804 relay dial wholesale (upstream hubRelay.ts), so the
  // global stays untouched there. Derived from the EFFECTIVE base (persisted
  // URL or env seed); '' (Connect screen) derives null = NO_HINT.
  const syncPlayWsUrl = isHub ? null : deriveSyncPlayWsUrl(apiBase);

  // Verbatim window mirror. Its starting shape is the ui-side readConfig()
  // defaults (measured at the pinned peel) so the merged fullConfig stays
  // byte-identical to a default-path boot; bootConfig is folded in right
  // below it is built. Rewritten WHOLE on every connection change — no partial
  // merge, no stale residue across re-boots (the M-WINDOWS-16 Retry path
  // re-runs boot(), reassigning fresh). In hub mode it is never written.
  const syncPlayHintBase: BootConfig = {
    app: 'server',
    apiBase: '',
    routerBase: '/app',
    menu: [],
    extraRoutes: [],
    features: {},
    deviceHeaders: {}
  };
  const applySyncPlaySocketHint = (wsUrl: string | null): void => {
    if (isHub || typeof window === 'undefined') return;
    window.__PHLIX__ = { ...syncPlayHintBase, wsUrl };
  };

  // M4: DPAPI token custody. When the vault bridge is live, hand the vendored
  // app a TokenStore whose rows seal into main-process safeStorage instead of
  // plaintext localStorage — and first fold any pre-M4 plaintext rows across
  // (vault-wins, plaintext cleared only after a confirmed seal). Browser-dev /
  // bridge-less boots omit the key entirely: the vendored default store stays,
  // which is a dev-context posture, never a packaged one.
  const tokenStore = createVaultTokenStore(api);
  if (tokenStore) {
    foldPlaintextTokensToVault(tokenStore);
    // S-windows-05 (phlix-windows-007): sealed custody is fixed-key, so a
    // server switch used to leave the PREVIOUS base's tokens live. Fold
    // first (legacy plaintext rows migrate under the persisted base), then
    // reseat: if the vault's stamped base differs from the base this boot
    // will actually use, the token rows are flushed before any session read
    // sees custody. The failure-screen "change server" reseat needs no
    // extra leg here: it persists setServerUrl('') and re-runs boot(), and
    // this call against the empty base is exactly that flush.
    tokenStore.reseatToBase(apiBase);
    // S-win-028 (windows-069): unsealed custody must reach the USER, not just
    // the log. A seal the fold/reseat above refused (or one main refuses later
    // in the session — a rotated token, an oversized row) leaves the value in
    // renderer memory only: the session works but will not survive a restart.
    // That is exactly what inMemoryFallbackKeys() made observable and nothing
    // read. The disclosure reuses the S-windows-06 custody bar — idempotent by
    // element id, so this can never stack a second copy over the
    // vault-unavailable notice above, and one custody disclosure is one bar.
    // Copy is catalog copy in every locale (S-win-022 law), Dismiss label
    // shared with the availability disclosure. Fail-toward-disclosure: the
    // check reads the marker, never a guess.
    const discloseUnsealedCustody = (): void => {
      if (tokenStore.inMemoryFallbackKeys().length === 0) {
        return;
      }
      log.warn('[Boot] vault seal refused — session custody is in-memory only and will not survive restart; showing the one-time notice');
      mountPlaintextCustodyNotice(tWin('boot.sealRefusalNotice'), tWin('boot.custodyDismiss'));
    };
    discloseUnsealedCustody();
    // Live-session refusals land through the observer seam; the bar's id
    // dedup keeps this one-time no matter how often the set grows.
    tokenStore.onSealRefusal(discloseUnsealedCustody);
  }

  // MW-110 [review windows__casualgamer 1 — card w14/L4]: the gate above can
  // only vet the PERSISTED serverUrl — the Connect screen decides its base
  // AFTER mount, through onConnectionChange below. Pre-cure, a first-time
  // connect to a too-old server mounted the full app against a base the boot
  // gate would have refused, and the check only fired next launch: a gate
  // that cannot see the decision it exists to police is theater. Every
  // persisted connection change now re-runs THE SAME gate (same api, same
  // verdict SSOT in src/main/versionCheck.ts — zero new policy here). A
  // too-old verdict is honest teardown: unmount the silently-mounted app,
  // release the bridge + deeplink subscriptions (cleanupRenderer), and hand
  // the window to the same persistent screen whose Retry/Change row re-boots
  // legally. connectionGateSeq lets ONLY the latest attempt act on its
  // verdict — a slow stale TOO_OLD must never tear down a newer, good one.
  //
  // S-windows-11 (phlix-windows-065) CLOSED the old disclosed boundary:
  // cleanupRenderer now announces 'deeplink:teardown' BEFORE unsubscribing,
  // so main stops believing this receiver is live the moment the gate
  // teardown runs. Deep links fired between here and the next boot()'s
  // handshake park in main's pending queue and replay when the re-boot's
  // notifyDeeplinkReady re-announces. Honest residual: a renderer that dies
  // WITHOUT running any JS (crash mid-dialog) cannot announce — links then
  // dispatch to a dead listener exactly as they always did, until the
  // successor window's did-start-loading/teardown flips flip readiness.
  let mountedApp: { unmount(): void } | null = null;
  let connectionGateSeq = 0;
  const recheckConnectionGate = (base: string): void => {
    if (!api) {
      return; // bridge-less browser boot: there is no gate to re-run
    }
    const seq = ++connectionGateSeq;
    void api.checkServerVersion(base).then(
      (verdict) => {
        if (seq !== connectionGateSeq) {
          return; // a newer connection attempt owns the answer now
        }
        if (verdict.compatible) {
          return; // the mounted app may keep running against this base
        }
        log.error('[Boot] Connection change failed the server-version gate — replacing the mounted app with the incompatible-server screen');
        mountedApp?.unmount();
        cleanupRenderer();
        setWindowLocale(resolveLocale());
        try {
          void api.showNotification?.(tWin('boot.incompatibleTitle'), tWin('boot.incompatibleIntro'));
        } catch (err) {
          log.warn('[Boot] Native notification unavailable:', err);
        }
        renderIncompatibleServerScreen(verdict, () => api.checkServerVersion(base));
      },
      (err: unknown) => {
        // Same fail-open transport posture as the boot gate's check: the
        // check catches its own failure modes main-side; a broken IPC here
        // leaves the running app alone rather than punishing it for a
        // verdict it never received.
        log.error('[Boot] Connection-change version check could not run:', err);
      }
    );
  };

  // S-win-015 (review windows-014): main's app:set-server-url answers the
  // ACCEPT VERDICT (M-WINDOWS-34 boundary law + m4 sender trust), and the
  // pre-cure `void` arm discarded it — a refused write left the sealed reseat
  // stamp ADVANCED to a base the store never got, so the NEXT boot's
  // reseatToBase(persisted base) mismatched and FLUSHED the tokens belonging
  // to the base still on disk: a mystery logout caused by a silently refused
  // write. The boolean is consumed now: the stamp advance rides the accepted
  // write (one retry on refusal, then the prior base is KEPT — never a stamp
  // the store cannot match). Anything that is not an explicit `true` reads as
  // refused, fail-toward-keeping-custody. The session legs (SyncPlay hint,
  // MW-110 gate) keep running synchronously against the base the vendored app
  // already chose — persistence can fail, but the connection cannot be
  // un-made from this callback (thin-consumer law); only the PERSISTED state
  // and its stamp stay in lock-step. Honest residual: the prior base's sealed
  // tokens now survive one confirm round-trip before the flush, traded
  // against the divergence logout disappearing entirely.
  const persistChosenBase = async (
    bridge: NonNullable<Window['electronAPI']>,
    base: string
  ): Promise<void> => {
    const attempt = async (): Promise<boolean> => {
      try {
        return (await bridge.setServerUrl(base)) === true;
      } catch (err) {
        log.warn('[Phlix] setServerUrl write attempt failed:', err);
        return false;
      }
    };
    for (let tries = 0; tries < 2; tries++) {
      if (await attempt()) {
        // S-windows-05 (phlix-windows-007): flush-before-reseat — sealed
        // token rows belong to the base that wrote them, so a change to a
        // DIFFERENT base sheds them the moment main confirms the new base is
        // the one on disk. Same-base and first-adoption re-seats are no-ops
        // (the marker decides).
        if (tokenStore) {
          tokenStore.reseatToBase(base);
        }
        return;
      }
    }
    log.error(
      `[Phlix] server URL write refused by main (retried once) — keeping the prior base: no reseat stamp advance, sealed tokens untouched (URL was: ${summarizeUrlForLog(base)})`
    );
  };

  const bootConfig: BootConfig = {
    app: appMode,
    apiBase,
    // This desktop app ships with no server baked in. When `apiBase` is empty
    // (nothing persisted/seeded yet) @phlix/ui routes to its first-run Connect
    // screen instead of showing a login form aimed at nothing. Mirror the chosen
    // URL back into Electron-store so resolveAppConfig re-seeds it next launch.
    requireConnection: true,
    onConnectionChange: (url) => {
      const base = url ?? '';
      if (api) {
        // S-win-015: the write's boolean verdict gates the sealed reseat stamp
        // advance (see persistChosenBase) — the stamp never moves past a base
        // main refused to persist, so store and custody cannot diverge.
        void persistChosenBase(api, base);
      } else {
        // m20 (review secnet m3): the raw base is user-entered server data —
        // electron-log's file transport persists renderer warns too, so this
        // goes through the same scheme+host summary law as the main process.
        // Bridge-less boot has no tokenStore either (createVaultTokenStore
        // returns null without the bridge), so there is no stamp to advance.
        log.warn(`[Phlix] Cannot persist server URL: Electron bridge unavailable, URL was: ${summarizeUrlForLog(base)}`);
      }
      // Keep the hint in lock-step with the user's choice: socketHint.ts reads
      // window.__PHLIX__ live at EVERY dial, so this rewrite takes effect on
      // the next SyncPlay connection without a restart. Hub mode never
      // touched the global and must keep not touching it (relay hijack).
      if (!isHub) {
        applySyncPlaySocketHint(deriveSyncPlayWsUrl(url ?? null));
      }
      // MW-110: persisting a choice is a CONNECTION event — vet it with the
      // same gate boot ran, or the first connect to a too-old server boots
      // silently. An empty base (a clear) re-runs the gate's own inactive
      // fail-open probe: no-op by construction, identical to boot.
      recheckConnectionGate(base);
      // S-win-027 (windows-036): the Connect screen decides its base AFTER
      // mount, so a cleartext pairing chosen there is exactly as unencrypted
      // as one persisted before boot — and must disclose the same way. The
      // tracker makes this one-time per base (the boot-time call already
      // disclosed the persisted base, so a same-base echo never stacks), while
      // a switch to a DIFFERENT http: server re-shows the bar over the prior
      // one and a switch to https/wss retires a stale bar.
      discloseCleartextBase(base);
    },
    // In hub mode, land on the servers directory (not the media-server Browse page,
    // whose server-only endpoints 404 on the hub) and skip continue-watching.
    ...(isHub ? { home: '/app/servers', features: { resumeSync: false } } : {}),
    // Top-bar nav (incl. the admin-gated "Admin" entry) + the admin section / mode
    // pages, mirroring the server & hub web-uis.
    menu: buildMenu(appMode),
    extraRoutes: buildExtraRoutes(appMode),
    deviceHeaders,
    ...(tokenStore ? { tokenStore } : {}),
    // M-WINDOWS-04 (explicit non-feature): boot always pins Nocturne — the
    // client deliberately does NOT mirror the OS dark/light scheme. One
    // consistent look across every launch is the estate-wide brand posture
    // (server/hub web-uis fixed-default the same); a personal choice still
    // exists in in-app Settings and flows from the server, never from the OS.
    // WIN-S30: the launch window/splash ground mirrors the last applied theme
    // --bg (launchThemeReporter -> main store -> preload --launch-bg); this pin
    // only governs the ui store until the server theme loads.
    defaultTheme: 'nocturne',
    branding: { wordmark: 'Phlix' },
    ...(messages ? { messages } : {}),
    // Mirror the hint into the config too (one source; socketHint still reads
    // the global live, which is what makes connection changes work). Hub
    // config carries NO wsUrl key at all — the seam-free state stays seam-free.
    ...(isHub ? {} : { wsUrl: syncPlayWsUrl })
  };

  if (!isHub) {
    Object.assign(syncPlayHintBase, bootConfig);
    applySyncPlaySocketHint(syncPlayWsUrl);
  }

  const app = createPhlixApp(bootConfig);
  // MW-110: register the live instance BEFORE mount — a connection verdict
  // racing in on the mount tick must find its subject.
  mountedApp = app;

  app.mount('#phlix-app');

  // M-WINDOWS-01: Vue owns the window now — retire the pre-JS boot splash.
  // S-windows-07: first act after the mount (bootSplash.test.ts pins this
  // window at 400 chars; unrelated wiring had crept the removal past it).
  // S-win-014: the boot shell retires in the same task.
  document.getElementById('boot-splash')?.remove();
  removeBootShell();

  // WIN-52: mirror the active theme's --bg to main for next launch's window chrome.
  // phlix-windows-040: the returned unsubscribe is registered in the renderer
  // lifecycle cleanup (dropping it stacked one MutationObserver per re-boot).
  _cleanupThemeReporter = startLaunchThemeReporter(window.electronAPI);

  // Wire Electron media events to @phlix/ui player store
  _cleanupBridge = installElectronBridge(app);

  // M-WINDOWS-35: the former second-installer call site lived here, running
  // AFTER the vendored store's capability-gated mediaSession handlers and
  // clobbering them. Removed; the store owns the SMTC transport alone.

  // Hand the phlix-ui router to the overlay so it can subscribe to navigation
  // events (module-local hand-off, WIN-48 — no window globals); published
  // together with the pinia below, before the overlay is (re)mounted.
  const phlixRouter = app.config?.globalProperties?.$router;

  // Flush deep link queue once router is ready
  const router = app.config?.globalProperties?.$router as { isReady?: () => Promise<void>; push: (to: string) => unknown } | undefined;
  // S-win-046 (windows-067): a discarded push verdict made a rejected
  // navigation a dead click — no log line, no visible state, the window just
  // stays where it was. Every shell-side push now runs through this helper:
  // the rejection is logged and the window falls back to the mode's home
  // route, so a link the router refuses (unregistered record, aborted guard)
  // lands the user somewhere real instead of nowhere. `Promise.resolve`
  // normalises a push that returns a non-promise (the contract here is
  // `unknown`), and the fallback push is caught in turn — a rejecting
  // fallback must not become the new swallowed promise.
  const homeRoute = isHub ? '/app/servers' : '/app';
  const navigateWithFallback = (to: string): void => {
    if (!router) return;
    Promise.resolve(router.push(to)).catch((err: unknown) => {
      log.error(`[deeplink] navigation to ${to} rejected:`, err);
      Promise.resolve(router.push(homeRoute)).catch((fallbackErr: unknown) => {
        log.error(`[deeplink] fallback navigation to ${homeRoute} rejected:`, fallbackErr);
      });
    });
  };
  if (router) {
    if (router.isReady) {
      router.isReady().then(() => {
        for (const path of deeplinkQueue) {
          navigateWithFallback(path);
        }
        deeplinkQueue.length = 0;
      }).catch((err: unknown) => {
        // S-win-046: readiness itself can reject — without this the parked
        // links were lost with no trace at all.
        log.error('[deeplink] router.isReady() rejected before the queue flush:', err);
      });
    }
  }

  // Listen for deep links from main process (W4.4). m3 (casualgamer #5):
  // hub-only routes must not dead-end a direct-server window on the shared
  // shell's 404 page after consent — `/app/accept-invite/:token` and
  // `/app/server/:id` exist ONLY in hub mode's extraRoutes, so any other
  // mode refuses with an explicit native notification: never a silent 404.
  // The compare below folds case (vue-router resolves records case-free;
  // REVIEW-w09L2windows mirror of the main gate — the token keeps its case).
  const HUB_ONLY_ROUTES: ReadonlyArray<{ prefix: string; bodyKey: 'deeplink.inviteBody' | 'deeplink.serverBody' }> = [
    { prefix: '/app/accept-invite/', bodyKey: 'deeplink.inviteBody' },
    { prefix: '/app/server/', bodyKey: 'deeplink.serverBody' }
  ];
  const routeDeepLink = (path: string): void => {
    if (appMode !== 'hub') {
      const hubOnly = HUB_ONLY_ROUTES.find((r) => path.toLowerCase().startsWith(r.prefix));
      if (hubOnly) {
        log.warn(`[deeplink] hub-only route refused in ${appMode} mode: ${hubOnly.prefix}`);
        if (api?.showNotification) {
          void api.showNotification(tWin('deeplink.hubOnlyTitle'), tWin(hubOnly.bodyKey));
        }
        return;
      }
    }
    // The `typeof` form keeps the runtime guard honest without tripping
    // TS2774 (a bare `router.push` truthiness test on a REQUIRED member only
    // stayed silent while the same statement called it directly).
    if (router && router.isReady && typeof router.push === 'function') {
      // S-win-046: navigateWithFallback owns the push verdict; the isReady
      // chain needs its own catch so a rejected readiness cannot vanish
      // either — the link then falls back to the home route.
      router.isReady().then(() => navigateWithFallback(path)).catch((err: unknown) => {
        log.error(`[deeplink] router.isReady() rejected before routing ${path}:`, err);
        navigateWithFallback(homeRoute);
      });
    } else {
      deeplinkQueue.push(path);
    }
  };
  if (api && api.onDeeplink) {
    _cleanupDeeplink = api.onDeeplink((path: string) => {
      routeDeepLink(path);
    });
    // M-WINDOWS-06: the listener is live only NOW — announce readiness so the
    // main process drains its pending-deeplink queue (cold-start links wait
    // there until this point, instead of racing a fixed timer). Links
    // arriving after the announce but before router.isReady() resolve are
    // caught by this file's own deeplinkQueue above. The browser dev-context
    // path (no electronAPI) has nothing to drain and never announces.
    api.notifyDeeplinkReady();
  }

  // M1 (2026-11 review): the overlay second app must read the SAME pinia
  // instance the vendored engine mutates (a fresh createPinia() there meant the
  // PiP/sleep overlays watched a private, never-updating store copy). Handed
  // over through ./overlayShared BEFORE the overlay builds its app.
  const phlixPinia = app.config?.globalProperties?.$pinia;
  setOverlayShared({ router: phlixRouter, pinia: phlixPinia });

  // Mount Vue overlay for P3-S4 player UX features (skip/sleep/PiP)
  // Imported dynamically after Vue app mounts so the shared Pinia is exposed.
  // The first import mounts at module load; the module is then cached, so every
  // later boot must remount() it against the fresh pinia/router (WIN-7).
  const overlayAlreadyLoaded = overlayLoaded;
  overlayLoaded = true;
  void import('./overlay').then((overlay) => {
    if (overlayAlreadyLoaded) overlay.remount();
  }).catch((err: unknown) => {
    // S-win-046 (windows-067): a failed overlay chunk-load left the player
    // surfaces unmounted with no trace at all. The import verdict now has a
    // visible boot-error path: the same boot-failure panel the auto-boot
    // catch renders — explanation + Retry, never a silent featureless shell.
    log.error('[Boot] overlay import failed:', err);
    renderBootFailure();
  });
}

// Auto-boot only when the mount target exists. Unit tests import this module for
// buildMenu/buildExtraRoutes; running boot() there would mount into a nonexistent
// element and leave async work (e.g. the dynamic overlay import) that resolves
// after the test environment is torn down.
if (typeof document !== 'undefined' && document.getElementById('phlix-app')) {
  // m7(a) (review casualgamer #4): boot() fail-fasts on config IPC by design
  // (a half-applied custody state must not mount), but the discarded promise
  // meant a main-side throw — DPAPI fault, corrupt vault — left the pre-JS
  // splash spinning forever: no explanation, no Retry, quit-only. Visible
  // affordance now; the detail lands in the log, not on screen.
  void boot().catch((err: unknown) => {
    log.error('[Boot] boot() failed:', err);
    renderBootFailure();
  });
}

/**
 * m7(a): the boot-failure counterpart of renderIncompatibleServerScreen —
 * same sibling-of-#phlix-app discipline (the mount point stays intact for a
 * resumed boot), same splash retirement, same "Retry re-arms, never strands"
 * rule from M-WINDOWS-16 r2. No error detail is rendered: messages reaching
 * here can carry paths/custody wording, and the screen is a dead-end user
 * surface, not a debugger.
 */
export function renderBootFailure(): void {
  if (typeof document === 'undefined') return;
  // The catch may fire before boot()'s own locale pass ran — pin it first,
  // exactly as the incompatible-server early-return does.
  setWindowLocale(resolveLocale());
  // windows-058 (S-win-022): like the incompatible screen, set the localized
  // document.title — read after the pin above.
  document.title = tWin('boot.failTitle');
  document.getElementById('boot-splash')?.remove();
  // S-win-014: a boot that died AT the gate await leaves the shell mounted —
  // this panel owns the window now and retires it in the same task.
  removeBootShell();
  if (document.getElementById('boot-failure')) return; // already surfaced
  const panel = document.createElement('div');
  panel.id = 'boot-failure';
  panel.setAttribute('role', 'alert');
  applyFailureScreenContainer(panel, { overlay: true });
  const card = document.createElement('div');
  card.style.maxWidth = '520px';
  const title = document.createElement('h1');
  title.textContent = tWin('boot.failTitle');
  title.setAttribute('style', 'font-size:22px;margin:0 0 12px;');
  const message = document.createElement('p');
  message.textContent = tWin('boot.failMessage');
  message.setAttribute('style', 'font-size:15px;margin:0 0 20px;');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = tWin('boot.failRetry');
  styleRecoveryButton(retry, 'primary');
  retry.addEventListener('click', () => {
    // Deliberate re-run: config IPC + version gate are all re-readable, and
    // a panel is only still mounted while nothing else owns the window —
    // the same resumed-boot reasoning as the incompatible screen's Retry.
    // S-win-043: the GPU dialog is a fixed overlay above this panel — a
    // re-boot that lands on the Vue mount must never inherit it.
    removeGpuEscapeHatch();
    setRecoveryBusy(retry, true, tWin('boot.checking'));
    setRecoveryBusy(change, true);
    void boot().catch((err: unknown) => {
      log.error('[Boot] retried boot() failed:', err);
      setRecoveryBusy(retry, false);
      setRecoveryBusy(change, false);
      renderBootFailure();
    });
  });
  // WIN-S2 (WIN-1): the boot-failure panel used to offer Retry only — a
  // wrong/retired persisted server URL that makes boot() throw was a dead end
  // short of hand-editing storage. Same escape hatch as the too-old screen's
  // "Use a different server": clear the persisted URL (the legal ''-clear on
  // app:set-server-url), then re-run boot(), which routes the empty base to
  // the Connect screen. The vendored ui already ships its own connection
  // clear() for in-app surfaces, so no ui-side change rides here.
  const change = document.createElement('button');
  change.type = 'button';
  change.textContent = tWin('boot.incompatibleChange');
  change.style.margin = '24px 0 0 12px';
  styleRecoveryButton(change, 'secondary');
  change.addEventListener('click', () => {
    // S-win-043: same overlay-retirement rule as the Retry arm.
    removeGpuEscapeHatch();
    setRecoveryBusy(change, true, tWin('boot.checking'));
    setRecoveryBusy(retry, true);
    const reseat = async (): Promise<void> => {
      await window.electronAPI?.setServerUrl('');
      await boot();
    };
    void reseat().catch((err: unknown) => {
      log.error('[Boot] Change-server attempt from boot-failure failed:', err);
      setRecoveryBusy(change, false);
      setRecoveryBusy(retry, false);
      renderBootFailure();
    });
  });
  // S-win-043 (review windows-075): the GPU escape hatch. A boot that died
  // on a poisoned GPU path used to offer only Retry / Change-server — both
  // re-run the SAME crash — while the actual fix (the
  // disableHardwareAcceleration preference, armed at module scope before
  // app.whenReady per M-WINDOWS-15) had no user-facing producer at all: the
  // IPC existed, the env var existed, the log line existed, the control did
  // not. This button opens the dialog over the EXISTING IPC (no new channel,
  // no new preload surface); the dialog reads the stored preference back
  // before it lets the user touch it and confirms the write with a second
  // read. It is inert when the bridge is incomplete (a browser-dev boot or
  // the panel's own { setServerUrl }-only stubs show no control they cannot
  // honour — mountGpuEscapeHatch returns null, exactly like the custody
  // notice's no-vault posture).
  const gpu = document.createElement('button');
  gpu.type = 'button';
  gpu.textContent = tWin('boot.gpuHatchTitle');
  gpu.style.margin = '24px 0 0 12px';
  styleRecoveryButton(gpu, 'secondary');
  gpu.addEventListener('click', () => {
    // The dialog focuses its own Close button on mount — the same
    // focus-by-construction law the panel pins for Retry.
    mountGpuEscapeHatch(
      {
        title: tWin('boot.gpuHatchTitle'),
        toggle: tWin('boot.gpuHatchToggle'),
        close: tWin('boot.gpuHatchClose')
      },
      window.electronAPI
    );
  });
  card.appendChild(title);
  card.appendChild(message);
  card.appendChild(retry);
  card.appendChild(change);
  card.appendChild(gpu);
  panel.appendChild(card);
  document.body.appendChild(panel);
  // windows__gameux 5[m] (MW-089): the boot-failure counterpart of the
  // incompatible screen's focus-by-construction law — Retry owns keyboard
  // focus the moment the panel lands in the document.
  retry.focus();
}
