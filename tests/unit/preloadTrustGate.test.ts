/**
 * @vitest-environment node
 *
 * M-WINDOWS-10 — the privileged preload bridge must reach ONLY the app's own
 * boot documents (trusted origin + main frame).
 *
 * Root cause guarded (review windows__exploiter MAJOR-1):
 *   src/preload/index.ts used to call contextBridge.exposeInMainWorld at
 *   module top level with ZERO checks on window.location or
 *   process.isMainFrame. The bridge is tied to the window, not the URL, so
 *   any renderer-initiated top-level navigation allowed by the deliberate
 *   external-navigation posture (will-navigate accepts every https:/http:
 *   URL via validateExternalUrl, src/main/urlValidator.ts) woke the target
 *   page with the full electronAPI: hubSetConfig()/setServerUrl() could flip
 *   the persisted auth endpoint (credential-channel hijack on the next
 *   launch), getDeviceId()/getAppPath() leaked identity, and
 *   checkServerVersion() became a main-process SSRF probe.
 *
 * Cure: isTrustedPreloadContext() — a pure predicate pinned by the table
 * below — gates the single exposeInMainWorld call site. These tests pin
 * (a) the predicate itself, (b) the module-level WIRING (fresh-import
 * behavior with a mocked electron: untrusted contexts never expose, the
 * trusted prod/dev boot still gets the complete surface), and (c) the
 * MAIN-SIDE posture the gate complements (sandboxed contextIsolation shell;
 * every boot URL the main process actually navigates to is covered by the
 * predicate, and every trusted entry is actually used; window-open stays
 * deny→openExternal and will-navigate stays the scheme allowlist — the
 * navigation posture is deliberately NOT duplicated here, the preload-side
 * trust gate is the minimal complement).
 *
 * R-WINDOWS-08 adds the isPackaged-aware deny: a packaged shell (main stamps
 * '--phlix-packaged' into additionalArguments iff app.isPackaged) must NOT
 * trust the dev vite entry http://localhost:5173; pinned at the predicate
 * table, through the argv channel in the wiring legs, and at the main-side
 * conditional in the posture section.
 *
 * S-win-025 (windows-037 + windows-044) rotates two laws: the dev arm of the
 * trust table becomes the shared loopback × strict-port law
 * (src/shared/loopback.ts) fed to this sandboxed script through the window's
 * additionalArguments — a sandboxed preload's require() resolves nothing
 * local (probed on Electron 45: `require('./lib/helper')` fails "module not
 * found" while `require('electron')` works), so main stamps
 * `--phlix-dev-origins=<origins>` iff the shell is NOT packaged, and the
 * predicate trusts an http: document only on that list. All three loopback
 * spellings on the strict port now receive the bridge exactly like the
 * permission guard already treated them — one law, two sites. An absent
 * stamp trusts NO http: document (fail closed). And the WIN-S30 launch-bg
 * injector moves BEHIND the predicate: a foreign in-window page gets an
 * inert, observer-free preload (the red-first legs in the applyLaunchBg
 * section).
 *
 * Mutation law: deleting the gate (always expose), flipping the predicate,
 * or editing the boot-URL posture each reddens named tests below.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { devServerOrigins, PHLIX_DEV_ORIGINS_ARGV_PREFIX } from '../../src/shared/loopback';

const PROJECT_ROOT = resolve(__dirname, '../..');

/** The canonical dev trust set — exactly what main stamps in a dev shell. */
const DEV_ORIGINS = devServerOrigins();

// ---------------------------------------------------------------------------
// electron module mock — capture every exposeInMainWorld call the preload
// entry makes while (re)evaluating. jsdom cannot host contextBridge, so the
// file runs in the node environment with the electron import fully faked.
// ---------------------------------------------------------------------------

const exposeInMainWorld = vi.fn();
const invoke = vi.fn();
const send = vi.fn();
const on = vi.fn();
const removeListener = vi.fn();

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld },
  ipcRenderer: { invoke, send, on, removeListener }
}));

type PreloadModule = typeof import('../../src/preload/index');
type PreloadContext = { href: string; isMainFrame: boolean; isPackagedShell?: boolean; devOrigins?: readonly string[] };

let isTrustedPreloadContext: (context: PreloadContext) => boolean;
let TRUSTED_BOOT_TARGETS: ReadonlyArray<{ protocol: string; host: string }>;
let PHLIX_PACKAGED_ARGV_FLAG: string;
let PHLIX_DEV_ORIGINS_ARGV_PREFIX_PRELOAD: string;
let devOriginsFromArgv: (argv: readonly string[]) => string[];

beforeAll(async () => {
  // Load once in a NEUTRAL context (no window stub, no isMainFrame) — the
  // fail-closed path. Exposes nothing; yields the pure exports.
  const mod: PreloadModule = await import('../../src/preload/index');
  isTrustedPreloadContext = mod.isTrustedPreloadContext;
  TRUSTED_BOOT_TARGETS = mod.TRUSTED_BOOT_TARGETS;
  PHLIX_PACKAGED_ARGV_FLAG = mod.PHLIX_PACKAGED_ARGV_FLAG;
  PHLIX_DEV_ORIGINS_ARGV_PREFIX_PRELOAD = mod.PHLIX_DEV_ORIGINS_ARGV_PREFIX;
  devOriginsFromArgv = mod.devOriginsFromArgv;
});

/** Stub the document/process facts a sandboxed preload can observe. */
function setPreloadEnv(
  href: string | undefined,
  isMainFrame: boolean | undefined,
  packagedShell = false,
  devOrigins: readonly string[] | undefined = undefined
): void {
  const g = globalThis as unknown as { window?: { location?: { href?: string } } };
  if (href === undefined) {
    delete g.window;
  } else {
    g.window = { location: { href } };
  }
  const proc = process as unknown as { isMainFrame?: boolean };
  if (isMainFrame === undefined) {
    delete proc.isMainFrame;
  } else {
    proc.isMainFrame = isMainFrame;
  }
  // R-WINDOWS-08 argv channel: strip any inherited flag, then plant it when
  // the leg models a packaged shell.
  const argIdx = process.argv.indexOf('--phlix-packaged');
  if (argIdx !== -1) {
    process.argv.splice(argIdx, 1);
  }
  if (packagedShell) {
    process.argv.push('--phlix-packaged');
  }
  // S-win-025 argv channel: same strip-then-plant discipline for the dev
  // origins stamp (prefix-matched, since the value varies per leg).
  for (let i = process.argv.length - 1; i >= 0; i--) {
    if (process.argv[i].startsWith('--phlix-dev-origins=')) {
      process.argv.splice(i, 1);
    }
  }
  if (devOrigins !== undefined) {
    process.argv.push(`${PHLIX_DEV_ORIGINS_ARGV_PREFIX}${devOrigins.join(',')}`);
  }
}

/** Fresh module evaluation = a fresh "preload run" against current stubs. */
async function loadPreload(): Promise<void> {
  vi.resetModules();
  await import('../../src/preload/index');
}

beforeEach(() => {
  exposeInMainWorld.mockReset();
  invoke.mockReset();
});

afterEach(() => {
  setPreloadEnv(undefined, undefined);
});

// ---------------------------------------------------------------------------
// (a) The pure predicate — the trust decision itself.
// ---------------------------------------------------------------------------

describe('isTrustedPreloadContext (pure trust predicate)', () => {
  it('trusts the production boot document app://-', () => {
    expect(isTrustedPreloadContext({ href: 'app://-/app/', isMainFrame: true })).toBe(true);
    expect(isTrustedPreloadContext({ href: 'app://-/app/settings', isMainFrame: true })).toBe(true);
  });

  it('trusts the dev-server document on EVERY loopback spelling (S-win-025)', () => {
    // windows-037 cure: the permission guard already admitted these spellings
    // on the strict port; the preload now consumes the SAME law (main stamps
    // devServerOrigins() from src/shared/loopback.ts into argv), so a dev
    // document is privileged at both trust sites or at neither.
    expect(
      isTrustedPreloadContext({ href: 'http://localhost:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })
    ).toBe(true);
    expect(
      isTrustedPreloadContext({ href: 'http://localhost:5173/src/renderer/main.ts', isMainFrame: true, devOrigins: DEV_ORIGINS })
    ).toBe(true);
    expect(
      isTrustedPreloadContext({ href: 'http://127.0.0.1:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })
    ).toBe(true);
    expect(
      isTrustedPreloadContext({ href: 'http://127.0.0.1:5173/app/', isMainFrame: true, devOrigins: DEV_ORIGINS })
    ).toBe(true);
    expect(
      isTrustedPreloadContext({ href: 'http://[::1]:5173/app/', isMainFrame: true, devOrigins: DEV_ORIGINS })
    ).toBe(true);
    // WHATWG normalization folds every IPv6-loopback writing onto [::1].
    expect(
      isTrustedPreloadContext({ href: 'http://[0:0:0:0:0:0:0:1]:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })
    ).toBe(true);
  });

  it('S-win-025: an http: document is trusted ONLY against a stamped dev origin list (fail closed)', () => {
    // No stamp = no dev trust, even for the canonical localhost spelling —
    // the argv channel is the sole feed, so a shell main never stamped (or a
    // malformed/absent value) cannot receive the bridge on a loopback page.
    expect(isTrustedPreloadContext({ href: 'http://localhost:5173/', isMainFrame: true })).toBe(false);
    expect(
      isTrustedPreloadContext({ href: 'http://localhost:5173/', isMainFrame: true, devOrigins: [] })
    ).toBe(false);
    // A stamp that does not name the document's origin does not trust it.
    expect(
      isTrustedPreloadContext({ href: 'http://127.0.0.1:5173/', isMainFrame: true, devOrigins: ['http://localhost:5173'] })
    ).toBe(false);
  });

  it('S-win-025: devOriginsFromArgv parses the stamp, and ignores a missing one', () => {
    expect(devOriginsFromArgv(['node', 'electron'])).toEqual([]);
    expect(devOriginsFromArgv([`${PHLIX_DEV_ORIGINS_ARGV_PREFIX}`])).toEqual([]);
    expect(
      devOriginsFromArgv([`${PHLIX_DEV_ORIGINS_ARGV_PREFIX}http://a:1, http://b:2 ,,http://c:3`])
    ).toEqual(['http://a:1', 'http://b:2', 'http://c:3']);
    expect(devOriginsFromArgv([`${PHLIX_DEV_ORIGINS_ARGV_PREFIX}${DEV_ORIGINS.join(',')}`])).toEqual(DEV_ORIGINS);
  });

  it('does NOT trust an attacker-controlled https page (the M10 vector)', () => {
    expect(isTrustedPreloadContext({ href: 'https://evil.test/phlix', isMainFrame: true })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'http://evil.test/', isMainFrame: true })).toBe(false);
  });

  it('does NOT trust near-miss origins (scheme/port/host-set all matter)', () => {
    // Every leg carries the FULL dev stamp — rejection is the scheme/port/
    // host-set law doing the work, not a missing feed.
    expect(isTrustedPreloadContext({ href: 'https://localhost:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'http://localhost:5174/', isMainFrame: true, devOrigins: DEV_ORIGINS })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'http://localhost.evil.test:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })).toBe(false);
    // S-win-025: the loopback SET is closed, not prefix-matched — a host that
    // merely starts with a loopback spelling is out, and the IPv4-mapped ::1
    // alias normalizes onto [::ffff:7f00:1], which is untrusted at BOTH
    // trust sites (the guard's own table pins the same exclusion).
    expect(isTrustedPreloadContext({ href: 'http://127.0.0.1.evil.test:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'http://[::ffff:127.0.0.1]:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'http://[::2]:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })).toBe(false);
  });

  it('does NOT trust a foreign host on the app: scheme', () => {
    expect(isTrustedPreloadContext({ href: 'app://evil/', isMainFrame: true })).toBe(false);
  });

  it('does NOT trust the trusted origin inside a child frame (main-frame law)', () => {
    expect(isTrustedPreloadContext({ href: 'app://-/app/', isMainFrame: false })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'http://localhost:5173/', isMainFrame: false, devOrigins: DEV_ORIGINS })).toBe(false);
  });

  it('does NOT trust file:, javascript:, data: or opaque documents', () => {
    expect(isTrustedPreloadContext({ href: 'file:///C:/app/index.html', isMainFrame: true })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'javascript:alert(1)', isMainFrame: true })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'data:text/html,<script>bad()</script>', isMainFrame: true })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'about:blank', isMainFrame: true })).toBe(false);
  });

  it('fails CLOSED on empty or unparseable href', () => {
    expect(isTrustedPreloadContext({ href: '', isMainFrame: true })).toBe(false);
    expect(isTrustedPreloadContext({ href: 'not a url', isMainFrame: true })).toBe(false);
  });

  it('R-WINDOWS-08: a packaged shell denies the dev-server entry but keeps the prod boot', () => {
    expect(
      isTrustedPreloadContext({ href: 'http://localhost:5173/', isMainFrame: true, isPackagedShell: true, devOrigins: DEV_ORIGINS })
    ).toBe(false);
    expect(
      isTrustedPreloadContext({
        href: 'http://localhost:5173/src/renderer/main.ts', isMainFrame: true, isPackagedShell: true, devOrigins: DEV_ORIGINS,
      })
    ).toBe(false);
    // S-win-025: the deny covers EVERY loopback spelling the widened dev arm
    // now admits — packaged shells reject the whole http: class, not just
    // the localhost form. The stamp is present in these legs on purpose: the
    // packaged deny must outrank it (and main never stamps it in that mode).
    expect(
      isTrustedPreloadContext({ href: 'http://127.0.0.1:5173/', isMainFrame: true, isPackagedShell: true, devOrigins: DEV_ORIGINS })
    ).toBe(false);
    expect(
      isTrustedPreloadContext({ href: 'http://[::1]:5173/', isMainFrame: true, isPackagedShell: true, devOrigins: DEV_ORIGINS })
    ).toBe(false);
    expect(
      isTrustedPreloadContext({ href: 'app://-/app/', isMainFrame: true, isPackagedShell: true })
    ).toBe(true);
    // The flag is the ONLY difference — same href stays trusted without it.
    expect(
      isTrustedPreloadContext({ href: 'http://localhost:5173/', isMainFrame: true, devOrigins: DEV_ORIGINS })
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// (b) Module wiring — the gate is actually around the real expose call.
// ---------------------------------------------------------------------------

describe('preload module wiring (fresh evaluation per committed document)', () => {
  it('exposes the full electronAPI surface for the prod boot document', async () => {
    setPreloadEnv('app://-/app/', true);
    await loadPreload();

    expect(exposeInMainWorld).toHaveBeenCalledTimes(1);
    const [name, api] = exposeInMainWorld.mock.calls[0] as [string, Record<string, unknown>];
    expect(name).toBe('electronAPI');

    // The named members the exploit relied on stay INTACT for the trusted
    // boot (preservation law: this fix must not shrink the surface).
    for (const key of [
      'hubSetConfig', 'setServerUrl', 'getDeviceId', 'getAppPath', 'checkServerVersion',
      'notifyDeeplinkReady', 'onDeeplink', 'showNotification', 'setAlwaysOnTop', 'updateThumbar'
    ]) {
      expect(typeof api[key], key).toBe('function');
    }

    // And they are live: invoking one reaches ipcRenderer with its channel.
    (api['getVersion'] as () => unknown)();
    expect(invoke).toHaveBeenCalledWith('get-version');
  });

  it('exposes NOTHING to an in-window http(s) navigation (M10 vector)', async () => {
    setPreloadEnv('https://evil.test/phlix', true);
    await loadPreload();
    expect(exposeInMainWorld).not.toHaveBeenCalled();
  });

  it('exposes NOTHING to a plain http navigation either', async () => {
    setPreloadEnv('http://evil.test/', true);
    await loadPreload();
    expect(exposeInMainWorld).not.toHaveBeenCalled();
  });

  it('exposes NOTHING to a child frame of the app itself', async () => {
    setPreloadEnv('app://-/app/settings', false);
    await loadPreload();
    expect(exposeInMainWorld).not.toHaveBeenCalled();
  });

  it('exposes NOTHING when frame identity is unreadable (fail closed)', async () => {
    setPreloadEnv('app://-/app/', undefined);
    await loadPreload();
    expect(exposeInMainWorld).not.toHaveBeenCalled();
  });

  it('exposes the bridge for the dev boot document', async () => {
    setPreloadEnv('http://localhost:5173/', true, false, DEV_ORIGINS);
    await loadPreload();
    expect(exposeInMainWorld).toHaveBeenCalledTimes(1);
  });

  it('S-win-025: the argv stamp is the feed — no stamp, dev boot exposes NOTHING', async () => {
    // The wiring leg for the fail-closed law: readPreloadContext() finds no
    // --phlix-dev-origins entry, so the canonical dev URL is inert.
    setPreloadEnv('http://localhost:5173/', true);
    await loadPreload();
    expect(exposeInMainWorld).not.toHaveBeenCalled();
  });

  it('S-win-025: exposes the bridge for the 127.0.0.1 dev spelling too', async () => {
    setPreloadEnv('http://127.0.0.1:5173/app/', true, false, DEV_ORIGINS);
    await loadPreload();
    expect(exposeInMainWorld).toHaveBeenCalledTimes(1);
  });

  it('R-WINDOWS-08: packaged argv flag reaches the gate — dev boot exposes NOTHING', async () => {
    setPreloadEnv('http://localhost:5173/', true, true, DEV_ORIGINS);
    await loadPreload();
    expect(exposeInMainWorld).not.toHaveBeenCalled();
  });

  it('R-WINDOWS-08: packaged argv flag keeps the prod boot fully wired', async () => {
    setPreloadEnv('app://-/app/', true, true);
    await loadPreload();
    expect(exposeInMainWorld).toHaveBeenCalledTimes(1);
    const [name, api] = exposeInMainWorld.mock.calls[0] as [string, Record<string, unknown>];
    expect(name).toBe('electronAPI');
    expect(typeof api['getVersion']).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// S-win-025 (windows-044): the WIN-S30 launch-bg injector rides the trust
// gate. RED-FIRST law: on a foreign in-window document the module must not
// touch the document's style AND must not construct a MutationObserver at
// all — before this step applyLaunchBg() ran unconditionally at module
// scope, leaking the theme color and observing the DOM of any page the
// navigation posture admits.
// ---------------------------------------------------------------------------

describe('applyLaunchBg is gated on the same trust predicate (S-win-025)', () => {
  const setProperty = vi.fn();
  const observe = vi.fn();
  // Must be a FUNCTION expression, not an arrow: the preload does
  // `new g.MutationObserver(cb)`, and `new` on an arrow throws (which
  // applyLaunchBg's try/catch would swallow, hiding the arm).
  const MutationObserverSpy = vi.fn(function () {
    return { observe, disconnect: vi.fn() };
  });

  function setFakeDom(withDocumentElement: boolean): void {
    const g = globalThis as unknown as Record<string, unknown>;
    g.MutationObserver = MutationObserverSpy;
    if (withDocumentElement) {
      g.document = { documentElement: { style: { setProperty } } };
    } else {
      g.document = { documentElement: null };
    }
  }

  function clearFakeDom(): void {
    const g = globalThis as unknown as Record<string, unknown>;
    delete g.document;
    delete g.MutationObserver;
  }

  beforeEach(() => {
    setProperty.mockClear();
    observe.mockClear();
    MutationObserverSpy.mockClear();
    // Plant the launch-bg stamp the way main does (additionalArguments).
    const idx = process.argv.findIndex((x) => x.startsWith('--phlix-launch-bg='));
    if (idx !== -1) process.argv.splice(idx, 1);
    process.argv.push('--phlix-launch-bg=#102030');
  });

  afterEach(() => {
    clearFakeDom();
    const idx = process.argv.findIndex((x) => x.startsWith('--phlix-launch-bg='));
    if (idx !== -1) process.argv.splice(idx, 1);
  });

  it('trusted boot document: the --launch-bg property is set from argv', async () => {
    setFakeDom(true);
    setPreloadEnv('app://-/app/', true);
    await loadPreload();
    expect(setProperty).toHaveBeenCalledWith('--launch-bg', '#102030');
    // documentElement was present, so no observer was ever constructed.
    expect(MutationObserverSpy).not.toHaveBeenCalled();
  });

  it('RED-FIRST: foreign in-window page — style untouched and NO observer constructed', async () => {
    setFakeDom(true);
    setPreloadEnv('https://evil.test/phlix', true);
    await loadPreload();
    expect(exposeInMainWorld).not.toHaveBeenCalled(); // the bridge law, same gate
    expect(setProperty).not.toHaveBeenCalled();
    expect(MutationObserverSpy).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
  });

  it('RED-FIRST: a foreign page on a loopback port that is NOT the strict port stays inert', async () => {
    setFakeDom(true);
    // Full stamp planted: the rejection is the strict-port law, not a
    // missing feed.
    setPreloadEnv('http://127.0.0.1:8096/', true, false, DEV_ORIGINS);
    await loadPreload();
    expect(setProperty).not.toHaveBeenCalled();
    expect(MutationObserverSpy).not.toHaveBeenCalled();
  });

  it('S-win-025: the dev boot document (stamped) gets the launch bg too', async () => {
    setFakeDom(true);
    setPreloadEnv('http://127.0.0.1:5173/app/', true, false, DEV_ORIGINS);
    await loadPreload();
    expect(setProperty).toHaveBeenCalledWith('--launch-bg', '#102030');
  });

  it('trusted document with no <html> yet: the observer arms exactly once', async () => {
    setFakeDom(false);
    setPreloadEnv('app://-/app/', true);
    await loadPreload();
    expect(MutationObserverSpy).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledTimes(1);
  });

  it('law pin: the module-scope injector call is gated — no bare applyLaunchBg() survives', () => {
    const preloadSource = readFileSync(resolve(PROJECT_ROOT, 'src/preload/index.ts'), 'utf8');
    expect(preloadSource).toMatch(
      /if\s*\(isTrustedPreloadContext\(readPreloadContext\(\)\)\)\s*\{\s*applyLaunchBg\(\);\s*\}/
    );
    const bareCall = preloadSource.match(/^applyLaunchBg\(\);$/m);
    expect(bareCall, 'the ungated module-scope call must be extinct').toBeNull();
  });
});

// ---------------------------------------------------------------------------
// (c) Main-side posture the gate complements (structural wiring).
// ---------------------------------------------------------------------------

describe('main-process posture the preload gate relies on', () => {
  const mainSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf8');

  it('keeps the window sandboxed with context isolation and no node integration', () => {
    expect(mainSource).toMatch(/contextIsolation:\s*true/);
    expect(mainSource).toMatch(/sandbox:\s*true/);
    expect(mainSource).toMatch(/nodeIntegration:\s*false/);
  });

  it('R-WINDOWS-08: main stamps the packaged argv flag gated on app.isPackaged', () => {
    // The exact conditional shape (flag array iff packaged, empty otherwise).
    expect(mainSource).toMatch(
      /additionalArguments:\s*\[\s*\.\.\.\(app\.isPackaged\s*\?\s*\['--phlix-packaged'\]\s*:\s*\[\]\)/
    );
    // Cross-file string identity: the exported preload constant is the SAME
    // token main plants — a rename on one side without the other reddens.
    expect(PHLIX_PACKAGED_ARGV_FLAG).toBe('--phlix-packaged');
  });

  it('S-win-025: main stamps the shared dev-origin list into argv, dev-only', () => {
    // The argv feed is the ONLY way the shared loopback × strict-port law
    // reaches the sandboxed preload (a sandboxed preload cannot require a
    // local module — see the file header), so the wiring is load-bearing:
    // main must plant the stamp, and must NOT plant it in a packaged shell.
    expect(mainSource).toMatch(
      /\.\.\.\(app\.isPackaged \? \[\] : \[`\$\{PHLIX_DEV_ORIGINS_ARGV_PREFIX\}\$\{devServerOrigins\(\)\.join\(','\)\}`\]\)/
    );
    expect(mainSource).toMatch(/import \{ devServerOrigins, PHLIX_DEV_ORIGINS_ARGV_PREFIX \} from '\.\.\/shared\/loopback';/);
    // Cross-file string identity (the R-WINDOWS-08 idiom): the preload's
    // parse prefix and the shared law's stamp prefix are the SAME token — a
    // rename on either side reddens this pin, because a mismatched prefix
    // silently degrades the dev boot to no-bridge (fail closed, but broken).
    expect(PHLIX_DEV_ORIGINS_ARGV_PREFIX_PRELOAD).toBe(PHLIX_DEV_ORIGINS_ARGV_PREFIX);
    // And the stamped set is exactly the three loopback spellings on the
    // strict port, in URL.origin form.
    expect(DEV_ORIGINS).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173']);
  });

  it('covers EVERY boot URL the main process navigates to with the trust predicate', () => {
    // Enumerate every literal navigation target in main: direct loadURL
    // strings + the PROD_BOOT_URL constant (dev branch + prod branch).
    const literals: string[] = [];
    for (const match of mainSource.matchAll(/loadURL\(\s*'([^']+)'/g)) {
      literals.push(match[1]);
    }
    const prodBoot = mainSource.match(/export const PROD_BOOT_URL = '([^']+)'/);
    expect(prodBoot, 'PROD_BOOT_URL literal must exist').not.toBeNull();
    literals.push(prodBoot![1]);

    // Every navigable boot document must be trusted by the predicate…
    // (S-win-025: with the dev stamp planted, exactly as main's argv wiring
    // does it in a dev shell — otherwise the dev boot URL fails closed here.)
    for (const href of literals) {
      expect(isTrustedPreloadContext({ href, isMainFrame: true, devOrigins: DEV_ORIGINS }), href).toBe(true);
    }
    // …and no trusted entry may be dead weight (stale-list guard, both
    // directions): each TRUSTED_BOOT_TARGETS entry must match some boot URL.
    // S-win-025: the table holds the app: arm only — the dev arm is the
    // stamped origin set, pinned against the boot URLs just below.
    for (const target of TRUSTED_BOOT_TARGETS) {
      const covered = literals.some((href) => {
        const parsed = new URL(href);
        return parsed.protocol === target.protocol && parsed.host === target.host;
      });
      expect(covered, `${target.protocol}//${target.host} has no boot URL`).toBe(true);
    }
    // The stamped feed must cover every http: boot URL the shell actually
    // navigates to (no boot document left bridge-less). The reverse
    // direction deliberately does NOT hold for this feed: the three spellings
    // are ONE dev server origin written three ways, and a developer may load
    // the same bundle via 127.0.0.1/[::1] even though main's own loadURL uses
    // the localhost form — so "stamped but never navigated to" is the design,
    // not dead weight. (The table arm above keeps its no-dead-entry law: a
    // scheme+host TABLE row really is pointless when nothing loads it.)
    for (const href of literals.filter((h) => h.startsWith('http:'))) {
      expect(DEV_ORIGINS, href).toContain(new URL(href).origin);
    }
  });

  it('keeps window.open deny→openExternal (external posture, untouched by design)', () => {
    expect(mainSource).toMatch(/setWindowOpenHandler\(\s*\(\s*\{\s*url\s*\}\s*\)\s*=>\s*\{/);
    expect(mainSource).toMatch(/return\s*\{\s*action:\s*'deny'\s*\}/);
    expect(mainSource).toMatch(/if\s*\(validateExternalUrl\(url\)\)\s*\{\s*shell\.openExternal\(url\)/);
  });

  it('keeps will-navigate as the scheme allowlist the preload gate complements', () => {
    // The navigation posture intentionally still allows http(s) in-window
    // (OAuth-style flows); what changed is that such a page no longer gets
    // the bridge. This pin documents the complement — do not duplicate the
    // trust decision into will-navigate without retiring this reasoning.
    // DELIBERATE ROTATION (M-WINDOWS-18, W-min206): the allowlist gained the
    // shell's OWN app: origin (SPA routing was self-blocked by the old
    // http(s)-only law); validateNavigationUrl = app: carve + the very same
    // external law beneath it — complementarity with the preload gate is
    // untouched, only self-navigation stopped being collateral damage.
    expect(mainSource).toMatch(/on\(\s*'will-navigate'.*?=>\s*\{.*?if\s*\(!validateNavigationUrl\(url\)\)/s);
    expect(mainSource).toMatch(/event\.preventDefault\(\)/);
  });

  it('has exactly ONE exposeInMainWorld call site in the preload, behind the gate', () => {
    const preloadSource = readFileSync(resolve(PROJECT_ROOT, 'src/preload/index.ts'), 'utf8');
    const calls = preloadSource.match(/contextBridge\.exposeInMainWorld\(/g) ?? [];
    expect(calls).toHaveLength(1);
    // …and it sits inside the trust-gate conditional, not at bare top level.
    expect(preloadSource).toMatch(
      /if\s*\(isTrustedPreloadContext\(readPreloadContext\(\)\)\)\s*\{\s*contextBridge\.exposeInMainWorld\(/
    );
  });

  it('S-win-025: the dev trust law is single-sourced — the composite literal exists exactly once', () => {
    // Acceptance law (windows-037): across src/, `localhost:5173` may survive
    // ONLY as main's own dev navigation target (the boot URL it loads). A
    // trust site spelling the dev entry by hand is exactly the drift this
    // step retired: the preload consumes the argv stamp, the guard calls the
    // shared predicate, and the shared module DERIVES the origins from
    // LOOPBACK_HOSTS × DEV_SERVER_PORT rather than writing a literal.
    const preloadSource = readFileSync(resolve(PROJECT_ROOT, 'src/preload/index.ts'), 'utf8');
    const guardSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/permissionGuard.ts'), 'utf8');
    const sharedSource = readFileSync(resolve(PROJECT_ROOT, 'src/shared/loopback.ts'), 'utf8');
    const allSrc = [mainSource, preloadSource, guardSource, sharedSource].join('\n');
    expect(allSrc.match(/localhost:5173/g) ?? []).toHaveLength(1);
    expect(mainSource.match(/localhost:5173/g) ?? []).toHaveLength(1); // the loadURL site
    expect(preloadSource).not.toContain('localhost:5173');
    expect(guardSource).not.toContain('localhost:5173');
    expect(sharedSource).not.toContain('localhost:5173');
    // Both trust sites route through the shared law: the guard calls the
    // predicate directly, the preload receives its effect via the stamp.
    expect(guardSource).toMatch(/return isDevServerUrl\(url\);/);
    expect(sharedSource).toMatch(/export function isDevServerUrl\(url: URL\): boolean/);
    expect(preloadSource).toMatch(/return \(context\.devOrigins \?\? \[\]\)\.includes\(parsed\.origin\);/);
    // And the sandboxed preload must NOT try to import the shared module —
    // that import fails closed at runtime (module not found) and would kill
    // the dev AND prod bridge. The argv feed is the sanctioned path.
    expect(preloadSource).not.toMatch(/from '\.\.\/shared\//);
  });
});
