// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import * as path from 'path';
import log from 'electron-log';
import { BOOT_SHELL_ID, CLEARTEXT_NOTICE_ID, CUSTODY_NOTICE_ID, removeBootShell } from '@/bootScreenStyle';
import { WIN_EN } from '@/i18n/windows-own/en';

// --- Module mocks -----------------------------------------------------------
// CSS side-effect imports are meaningless under jsdom — stub them out.
vi.mock('@phlix/ui/style.css', () => ({}));
vi.mock('@phlix/ui/fonts.css', () => ({}));

const mountSpy = vi.fn();
// MW-110: the incompatible-after-mount cure unmounts the live app; the fake
// carries the Vue App half the cure actually calls.
const unmountSpy = vi.fn();
const fakeApp = { mount: mountSpy, unmount: unmountSpy };
const createPhlixApp = vi.fn(() => fakeApp);
// Stub the admin/hub route builders + page components main.ts pulls from @phlix/ui
// to assemble its menu + extraRoutes. The builders return marker route arrays so
// tests can assert the right set was wired per app mode.
const SERVER_ADMIN_ROUTE = { path: '/app/admin/dashboard', name: 'admin-dashboard' };
const HUB_ADMIN_ROUTE = { path: '/app/admin/dashboard', name: 'hub-admin-dashboard' };
const PageStub = { template: '<div />' };
vi.mock('@phlix/ui', () => ({
  createPhlixApp: createPhlixApp as any,
  buildAdminRoutes: () => [SERVER_ADMIN_ROUTE],
  buildHubAdminRoutes: () => [HUB_ADMIN_ROUTE],
  LibraryScanPage: PageStub,
  MyServersPage: PageStub,
  FederationPage: PageStub,
  ManageSharesPage: PageStub,
  SharedWithMePage: PageStub,
  InviteLinksPage: PageStub,
  AcceptInvitePage: PageStub,
  FederationSharesPage: PageStub,
  ServerDetailPage: PageStub,
  // main.ts does not import usePlayerStore, but export a no-op so the mock is
  // safe even if the import surface grows.
  usePlayerStore: vi.fn(() => ({}))
}));

const FAKE_HEADERS = { 'X-Phlix-Device-ID': 'dev', 'X-Phlix-Device-Type': 'windows' };
const buildPhlixHeaders = vi.fn(() => FAKE_HEADERS);
vi.mock('@phlix/contracts', () => ({
  buildPhlixHeaders: buildPhlixHeaders as any
}));

// Exportable mocks for electronBridge
const installElectronBridge = vi.fn(function() { return; });

vi.mock('@/electronBridge', () => ({
  installElectronBridge: installElectronBridge as any
}));

// Prevent overlay.tsx from loading during main entry tests.
// overlay.tsx has module-level router creation (createWebHashHistory)
// that requires a DOM environment (window/location), which is not available
// during main.test.ts module import before jsdom is fully initialized.
// The overlay is tested in overlay.test.ts. The chunk-load REJECTION case
// (S-win-046) lives in its own file — overlayImportRejection.test.ts — because
// vitest caches a resolved mock per file, so a factory-state toggle could not
// make a later import in THIS file reject.
vi.mock('@/overlay', () => ({ remount: vi.fn() }));

type WindowLike = { electronAPI?: unknown };
const getWindow = () => globalThis as unknown as { window: WindowLike };

function setElectronApi(api: unknown): void {
  getWindow().window = { electronAPI: api } as WindowLike;
}

function clearElectronApi(): void {
  getWindow().window = {} as WindowLike;
}

describe('boot (renderer entry)', () => {
  beforeEach(() => {
    vi.resetModules();
    createPhlixApp.mockClear().mockReturnValue(fakeApp);
    mountSpy.mockClear();
    unmountSpy.mockClear();
    buildPhlixHeaders.mockClear().mockReturnValue(FAKE_HEADERS);
    installElectronBridge.mockClear().mockReturnValue((() => {}) as any);
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  it('resolves Electron config, mounts the app, and installs the bridge', async () => {
    const api = {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: 'https://hub.example.com',
        activeServerId: null,
        connectionMode: 'hub'
      })),
      getDeviceId: vi.fn(async () => 'device-abc'),
      getServerUrl: vi.fn(async () => null),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' }))
    };
    setElectronApi(api);

    const mod = await import('@/main');
    // The module's top-level `void boot()` already ran on import; await it
    // settling, then call the exported boot directly to assert behaviour.
    await mod.boot();

    expect(api.hubGetConfig).toHaveBeenCalled();
    expect(api.getDeviceId).toHaveBeenCalled();
    expect(api.getServerUrl).toHaveBeenCalled();
    expect(api.checkServerVersion).toHaveBeenCalled();

    expect(buildPhlixHeaders).toHaveBeenCalledWith({
      deviceId: 'device-abc',
      deviceName: 'Phlix for Windows',
      deviceType: 'windows'
    });

    expect(createPhlixApp).toHaveBeenCalledWith(
      expect.objectContaining({
        app: 'hub',
        apiBase: 'https://hub.example.com',
        requireConnection: true,
        onConnectionChange: expect.any(Function),
        home: '/app/servers',
        features: { resumeSync: false },
        deviceHeaders: FAKE_HEADERS,
        defaultTheme: 'nocturne',
        branding: { wordmark: 'Phlix' }
      })
    );
    // M-WINDOWS-04 rider, leg 4 (seam-free posture): hub mode writes NOTHING to
    // window.__PHLIX__ — an wsUrl hint there would override the :8804 relay
    // dials wholesale (upstream hubRelay.ts) — and its config carries no
    // wsUrl key at all.
    const hubCfg = (createPhlixApp.mock.calls as any).at(-1)?.[0] as Record<string, unknown>;
    expect(hubCfg).not.toHaveProperty('wsUrl');
    expect((getWindow().window as unknown as { __PHLIX__?: unknown }).__PHLIX__).toBeUndefined();

    expect(mountSpy).toHaveBeenCalledWith('#phlix-app');
    expect(installElectronBridge).toHaveBeenCalledWith(fakeApp);
  });

  // M-WINDOWS-02 (review windows__casualgamer): the pre-fix behavior on a
  // too-old server was `log.error(...); return;` — the Vue app never mounted
  // and the user saw the permanently dark window (#1a1a2e) with zero
  // explanation. The cure must keep blocking the mount (policy unchanged) but
  // render an explicit, informative screen in its place. Mutation teeth:
  // revert boot() to the log-only abort and the container stays empty — red.
  it('renders the incompatible-server screen when the version gate blocks the mount', async () => {
    const api = {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: 'https://hub.example.com',
        activeServerId: null,
        connectionMode: 'hub'
      })),
      getDeviceId: vi.fn(async () => 'device-abc'),
      getServerUrl: vi.fn(async () => null),
      checkServerVersion: vi.fn(async () => ({ compatible: false, serverVersion: '1.0.7', minimumVersion: '1.1.0' }))
    };
    setElectronApi(api);

    // Import FIRST: the module's top-level auto-boot is guarded by the
    // presence of #phlix-app (it isn't in the document yet) — then create the
    // mount point and drive boot() explicitly.
    const mod = await import('@/main');
    const container = document.createElement('div');
    container.id = 'phlix-app';
    document.body.appendChild(container);
    try {
      await mod.boot();

      expect(api.checkServerVersion).toHaveBeenCalled();
      // Blocked means blocked: the app itself must NOT mount…
      expect(createPhlixApp).not.toHaveBeenCalled();
      expect(mountSpy).not.toHaveBeenCalled();
      // …but the window must NOT be dark: the explanation is on screen.
      expect(container.textContent).toContain('1.0.7');
      expect(container.textContent).toContain('1.1.0');
      expect(container.textContent).toMatch(/too old/i);
      expect(container.querySelector('[role="alert"]')).not.toBeNull();
      // M-WINDOWS-16: the surface carries the in-place Retry affordance —
      // no quit-and-relaunch-only path.
      const retry = container.querySelector('button');
      expect(retry, 'boot-failure surface must offer a Retry button').not.toBeNull();
      expect(retry?.textContent).toBe('Try again');
      // windows__gameux 5[m] (MW-089): the screen is built one-Enter-away from
      // recovery — focus lands on Retry at render, not on <body>.
      expect(document.activeElement, 'Retry must own keyboard focus at render').toBe(retry);
    } finally {
      container.remove();
    }
  });

  // ---------------------------------------------------------------------------
  // M-WINDOWS-16 (review windows__gameux MAJOR-5): 2aac4ec cured the dark
  // window itself (dialog + persistent screen), but left the review's third
  // complaint standing — "no retry": the only remediation path was the copy's
  // restart-the-app ceremony. These pins cover the completion: an in-place
  // Retry that re-runs the SAME gate (policy untouched — same check, same
  // verdicts) and either resumes the boot or re-renders, plus the silent-
  // abort census and the failure surface's data-hygiene laws.
  // ---------------------------------------------------------------------------

  const TOO_OLD = { compatible: false, serverVersion: '1.0.7', minimumVersion: '1.1.0' };
  const OK_VERDICT = { compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' };

  /** api mock whose checkServerVersion walks a scripted verdict queue. */
  function makeGateApi(verdicts: Array<typeof TOO_OLD | typeof OK_VERDICT | { compatible: boolean; serverVersion: string | null; minimumVersion: string }>) {
    const queue = [...verdicts];
    return {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: 'https://hub.example.com',
        activeServerId: null,
        connectionMode: 'hub'
      })),
      getDeviceId: vi.fn(async () => 'device-abc'),
      getServerUrl: vi.fn(async () => null),
      checkServerVersion: vi.fn(async (_base?: string) => {
        const next = queue.shift();
        if (!next) throw new Error('unexpected extra checkServerVersion call');
        return next;
      })
    };
  }

  /** Import first (top-level auto-boot is guarded out), mount point after, drive boot(). */
  async function bootIntoFailureScreen() {
    const mod = await import('@/main');
    const container = document.createElement('div');
    container.id = 'phlix-app';
    document.body.appendChild(container);
    await mod.boot();
    return container;
  }

  it('retry re-runs the gate in place and, once the server passes, completes the boot without a restart', async () => {
    const api = makeGateApi([TOO_OLD, OK_VERDICT, OK_VERDICT]);
    setElectronApi(api);
    const container = await bootIntoFailureScreen();
    try {
      expect(api.checkServerVersion).toHaveBeenCalledTimes(1);
      expect(mountSpy).not.toHaveBeenCalled();

      container.querySelector('button')!.click();

      // Same closure, same SSOT endpoint verdict path: gate + retry click +
      // the resumed boot()'s own check must all run through the gate.
      await vi.waitFor(() => expect(mountSpy).toHaveBeenCalledWith('#phlix-app'));
      expect(api.checkServerVersion).toHaveBeenCalledTimes(3);
      expect(createPhlixApp).toHaveBeenCalled();
    } finally {
      container.remove();
    }
  });

  it('retry against a still-too-old server re-renders a fresh interactive screen — never blank, never quit-only', async () => {
    const api = makeGateApi([TOO_OLD, TOO_OLD, TOO_OLD]);
    setElectronApi(api);
    const container = await bootIntoFailureScreen();
    try {
      container.querySelector('button')!.click();
      await vi.waitFor(() => expect(api.checkServerVersion).toHaveBeenCalledTimes(2));

      expect(mountSpy).not.toHaveBeenCalled();
      expect(createPhlixApp).not.toHaveBeenCalled();
      const alert = container.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
      // Fresh button, enabled, on the replacement screen (the clicked one is
      // gone with the old render) — the surface cannot dead-end.
      const second = alert!.querySelector('button');
      expect(second).not.toBeNull();
      expect(second!.disabled).toBe(false);
      expect(second!.textContent).toBe('Try again');

      second!.click();
      await vi.waitFor(() => expect(api.checkServerVersion).toHaveBeenCalledTimes(3));
      expect(mountSpy).not.toHaveBeenCalled();
    } finally {
      container.remove();
    }
  });

  // ---------------------------------------------------------------------------
  // M-WINDOWS-16 r2 (review windows__gameux MINOR-1): r1 upheld the retry
  // design but caught the docblock claim "every outcome leaves it interactive"
  // as unsupported for a fourth outcome — a resumed boot() that REJECTS before
  // it owns the window (its fail-fast config IPC throws: DPAPI custody
  // failure class) was discarded via `void boot()`, leaving the clicked button
  // disabled forever on a stale screen. Cure: catch, log, re-arm a still
  // connected surface. Red on parent for each pin below (parent strands the
  // button AND swallows the rejection unlogged/unhandled).
  // ---------------------------------------------------------------------------

  it('a resumed boot that rejects before it owns the window re-arms the live screen instead of stranding a dead button', async () => {
    // Four gate verdicts: initial boot, retry #1 (resumed boot() dies at its
    // own config IPC), retry #2 (resumed boot() runs whole).
    const api = makeGateApi([TOO_OLD, OK_VERDICT, OK_VERDICT, OK_VERDICT]);
    // One-shot config outage on the SECOND boot() — the resumed one. The
    // initial boot's config (call 1) and the third boot's (call 3) succeed.
    let configCalls = 0;
    api.hubGetConfig = vi.fn(async () => {
      configCalls += 1;
      if (configCalls === 2) throw new Error('DPAPI custody unavailable');
      return {
        hubUrl: 'https://hub.example.com',
        activeServerId: null,
        connectionMode: 'hub'
      };
    });
    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    setElectronApi(api);
    const container = await bootIntoFailureScreen();
    try {
      expect(container.querySelector('button')).not.toBeNull();
      container.querySelector('button')!.click();
      // Retry check passed, resumed boot() re-checked the gate and then died
      // at its own config IPC before ever mounting.
      await vi.waitFor(() => expect(configCalls).toBe(2));
      expect(api.checkServerVersion).toHaveBeenCalledTimes(2);
      expect(mountSpy).not.toHaveBeenCalled();
      // The failure is loud, not swallowed…
      await vi.waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith(
          '[Boot] Resumed boot failed:',
          expect.objectContaining({ message: 'DPAPI custody unavailable' })
        )
      );
      // …and the surface stays live: same button, back in the document,
      // re-armed. On parent this assertion is the strand: disabled forever.
      const button = container.querySelector('button')!;
      await vi.waitFor(() => expect(button.disabled).toBe(false));
      expect(button.isConnected).toBe(true);
      expect(container.querySelector('[role="alert"]')).not.toBeNull();
      // Genuinely interactive: a second click drives the boot to the mount.
      button.click();
      await vi.waitFor(() => expect(mountSpy).toHaveBeenCalledWith('#phlix-app'));
      expect(api.checkServerVersion).toHaveBeenCalledTimes(4);
    } finally {
      errorSpy.mockRestore();
      container.remove();
    }
  });

  // ---------------------------------------------------------------------------
  // MW-119 (review windows__casualgamer #1): the too-old screen answered the
  // stale-server case but dead-ended the WRONG-URL case — its own copy said
  // "there is no in-app way to point it at a different server". The screen now
  // carries a secondary button that clears the persisted URL and re-runs the
  // boot; with nothing persisted, the gate fail-opens on the empty probe and
  // requireConnection:true routes the fresh mount to the Connect screen.
  // Hub mode is not enterable in this build (M-WINDOWS-17), so clearing the
  // server URL is the complete reset the boot path consumes.
  // ---------------------------------------------------------------------------

  /** Direct-mode api whose persisted URL clears when setServerUrl('') lands. */
  function makeChangeApi(verdicts: Array<typeof TOO_OLD | typeof OK_VERDICT>) {
    const queue = [...verdicts];
    let persisted: string | null = 'http://stale.example.com';
    return {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: null,
        activeServerId: null,
        connectionMode: 'direct'
      })),
      getDeviceId: vi.fn(async () => 'device-mw119'),
      getServerUrl: vi.fn(async () => persisted),
      setServerUrl: vi.fn(async (url: string) => {
        if (url === '') persisted = null;
        return url;
      }),
      checkServerVersion: vi.fn(async (_base?: string) => {
        const next = queue.shift();
        if (!next) throw new Error('unexpected extra checkServerVersion call');
        return next;
      })
    };
  }

  it('MW-119: the screen offers the change-server escape as a secondary button while Retry keeps first position and focus', async () => {
    const api = makeChangeApi([TOO_OLD, OK_VERDICT, OK_VERDICT]);
    setElectronApi(api);
    const container = await bootIntoFailureScreen();
    try {
      const buttons = [...container.querySelectorAll('button')];
      expect(buttons).toHaveLength(2);
      expect(buttons[0].textContent).toBe('Try again');
      expect(buttons[1].textContent).toBe('Use a different server');
      // windows__gameux 5 law survives the addition: primary recovery stays
      // one Enter away — focus lands on Retry, never on body or the new row.
      expect(document.activeElement).toBe(buttons[0]);
    } finally {
      container.remove();
    }
  });

  it('MW-119: clicking change clears the stored URL, re-runs the gate on the empty base, and mounts the Connect-routed config', async () => {
    const api = makeChangeApi([TOO_OLD, OK_VERDICT]);
    setElectronApi(api);
    const container = await bootIntoFailureScreen();
    try {
      const [retry, change] = [...container.querySelectorAll('button')];
      change!.click();
      // In flight the WHOLE recovery row silences — the two buttons share one
      // boot pipeline, so a Retry racing a change could double-mount.
      expect(change!.disabled).toBe(true);
      expect(retry!.disabled).toBe(true);
      await vi.waitFor(() => expect(mountSpy).toHaveBeenCalledWith('#phlix-app'));
      expect(api.setServerUrl).toHaveBeenCalledWith('');
      // Same gate, second verdict, now probed on the cleared base.
      expect(api.checkServerVersion.mock.calls.map((call) => call[0])).toEqual([
        'http://stale.example.com',
        ''
      ]);
      const cfg = (createPhlixApp.mock.calls as unknown as any[][])[createPhlixApp.mock.calls.length - 1][0] as Record<string, unknown>;
      expect(cfg.apiBase).toBe('');
      expect(cfg.requireConnection).toBe(true);
    } finally {
      container.remove();
    }
  });

  it('MW-119: a change attempt whose resumed boot rejects re-arms BOTH buttons instead of stranding the surface', async () => {
    // TOO_OLD for the initial boot; the change attempt dies at its config IPC
    // BEFORE re-checking (queue untouched), and the later Retry completion
    // consumes the remaining two OK verdicts (retry check + resumed boot check).
    const api = makeChangeApi([TOO_OLD, OK_VERDICT, OK_VERDICT]);
    let configCalls = 0;
    api.hubGetConfig = vi.fn(async () => {
      configCalls += 1;
      if (configCalls === 2) throw new Error('DPAPI custody unavailable');
      return { hubUrl: null, activeServerId: null, connectionMode: 'direct' };
    });
    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    setElectronApi(api);
    const container = await bootIntoFailureScreen();
    try {
      const [retry, change] = [...container.querySelectorAll('button')];
      change!.click();
      await vi.waitFor(() => expect(configCalls).toBe(2));
      expect(mountSpy).not.toHaveBeenCalled();
      await vi.waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith(
          '[Boot] Change-server attempt failed:',
          expect.objectContaining({ message: 'DPAPI custody unavailable' })
        )
      );
      // The r2 surface law, extended across the row: same pair, back in the
      // document, interactive again. On parent (no button at all) the click
      // target itself does not exist — the whole leg is the red.
      await vi.waitFor(() => expect(change!.disabled).toBe(false));
      expect(retry!.disabled).toBe(false);
      expect(change!.isConnected).toBe(true);
      // A retry on the same screen still drives the boot home.
      retry!.click();
      await vi.waitFor(() => expect(mountSpy).toHaveBeenCalledWith('#phlix-app'));
    } finally {
      errorSpy.mockRestore();
      container.remove();
    }
  });

  it('a resumed boot that fails only after the mount leaves the app-owned DOM untouched and never resurrects the stale screen', async () => {
    const api = makeGateApi([TOO_OLD, OK_VERDICT, OK_VERDICT]);
    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    setElectronApi(api);
    const container = await bootIntoFailureScreen();
    try {
      const button = container.querySelector('button')!;
      // The pre-existing "mount threw" residual class: the mount takes the
      // container and THEN fails. The app owns the window from that moment —
      // the catch must log without repainting a stale screen over it, and the
      // isConnected guard must never re-arm an off-document button.
      mountSpy.mockImplementationOnce(() => {
        container.replaceChildren();
        const owned = document.createElement('div');
        owned.id = 'app-owned-after-throw';
        container.appendChild(owned);
        throw new Error('overlay init failed after mount');
      });
      button.click();
      await vi.waitFor(() => expect(mountSpy).toHaveBeenCalledWith('#phlix-app'));
      await vi.waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith(
          '[Boot] Resumed boot failed:',
          expect.objectContaining({ message: 'overlay init failed after mount' })
        )
      );
      // App DOM survives; no boot-failure screen resurrected over it.
      expect(container.querySelector('#app-owned-after-throw')).not.toBeNull();
      expect(container.querySelector('[role="alert"]')).toBeNull();
      // Guard teeth (mutation M-r2b, stripping isConnected): an off-document
      // button is left exactly as it was, not silently re-armed.
      expect(button.isConnected).toBe(false);
      expect(button.disabled).toBe(true);
    } finally {
      errorSpy.mockRestore();
      container.remove();
      mountSpy.mockReset();
    }
  });

  it('failure surface renders a hostile reported version as text only and echoes no credentials', async () => {
    const hostile = { ...TOO_OLD, serverVersion: '<img src=x onerror="steal(document.tokens)">' };
    const api = makeGateApi([hostile]);
    setElectronApi(api);
    const tokenStub = 'tok-SUPERSECRET-8f2c1d';
    localStorage.setItem('phlix.token', tokenStub);
    const container = await bootIntoFailureScreen();
    try {
      // Network input is never parsed as HTML…
      expect(container.querySelector('img')).toBeNull();
      // …but is shown verbatim, so the operator can see exactly what the
      // server reported.
      expect(container.textContent).toContain('onerror');
      // No credential reaches the surface, and the gate call carries ONLY
      // the base URL — no token, no header.
      expect(container.textContent).not.toContain(tokenStub);
      expect(container.innerHTML).not.toContain(tokenStub);
      expect(api.checkServerVersion.mock.calls[0]).toEqual(['https://hub.example.com']);
    } finally {
      container.remove();
      localStorage.removeItem('phlix.token');
    }
  });

  it('census: the version gate leaves no silent pre-mount abort path (static shape pin)', () => {
    const source = readFileSync(path.resolve(__dirname, '../../src/renderer/main.ts'), 'utf8');
    // The pre-fix arm logged 'aborting boot' and returned into the dark
    // window — that wording is the permanent regression tripwire.
    expect(source).not.toContain('aborting boot');
    const gate = source.match(/if \(!versionCheck\.compatible\) \{([\s\S]*?)\n {4}\}/);
    expect(gate, 'version-gate block not found — boot() changed shape; re-run the silent-abort census').not.toBeNull();
    // The only pre-mount return on this path must be preceded by rendering.
    expect(gate![1]).toContain('renderIncompatibleServerScreen(versionCheck');
    expect(gate![1]).toMatch(/return;/);
    // boot()'s other pre-mount early exit is the browser-dev-context guard
    // (`if (api)` skips the gate entirely and mounts); every remaining path
    // to mount is straight-line. Restated: NO silent-return arm exists
    // outside the rendered one — the retry-failure branch above cannot
    // return early either (it re-renders or re-runs boot()).
  });

  // ---------------------------------------------------------------------------
  // S-win-014 (review windows-012): the shell mounts BEFORE the gate resolves.
  // The finding: boot() awaited the version check serially before any UI
  // existed — worst case 5s of nothing but the static pre-JS splash on a
  // slow/unreachable server. The gate stays law (the enforcement pins above
  // are untouched); the cure is rendering order. Both pins drive the gate
  // with a DEFERRED promise the test controls (phlix-windows-021 causality
  // law — zero wall-clock sleeps): while the verdict is pending the shell +
  // its 'checking server…' status must already be in the DOM and the app
  // must NOT have mounted; when it settles, the verdict applies exactly as
  // it always did — compatible completes the mount, incompatible still
  // blocks the app UI and hands the window to the persistent screen.
  // ---------------------------------------------------------------------------

  /** api whose gate answer is a promise only the test can release. */
  function makeDeferredGateApi() {
    let releaseGate!: (verdict: unknown) => void;
    const gate = new Promise<unknown>((resolve) => {
      releaseGate = resolve;
    });
    return {
      releaseGate,
      api: {
        hubGetConfig: vi.fn(async () => ({
          hubUrl: 'https://hub.example.com',
          activeServerId: null,
          connectionMode: 'hub'
        })),
        getDeviceId: vi.fn(async () => 'device-shell'),
        getServerUrl: vi.fn(async () => null),
        checkServerVersion: vi.fn(() => gate)
      }
    };
  }

  it('S-win-014: with the gate pending, the shell + checking-server status render first; a compatible verdict then completes the mount', async () => {
    const { releaseGate, api } = makeDeferredGateApi();
    setElectronApi(api);
    removeBootShell(); // determinism: no leaked shell from an earlier boot()
    const mod = await import('@/main');
    const container = document.createElement('div');
    container.id = 'phlix-app';
    document.body.appendChild(container);
    try {
      const bootPromise = mod.boot();
      // The shell mounts in the same synchronous task that starts the gate
      // await; waitFor only lets the config-IPC microtasks land.
      await vi.waitFor(() =>
        expect(document.getElementById(BOOT_SHELL_ID), 'the shell must paint while the verdict is pending').not.toBeNull()
      );
      expect(document.getElementById(BOOT_SHELL_ID)!.textContent).toContain('Checking server…');
      expect(api.checkServerVersion).toHaveBeenCalled();
      expect(mountSpy, 'the app must NOT mount before the verdict').not.toHaveBeenCalled();

      releaseGate(OK_VERDICT);
      await bootPromise;
      expect(mountSpy).toHaveBeenCalledWith('#phlix-app');
      expect(document.getElementById(BOOT_SHELL_ID), 'the mount retires the shell in the same task').toBeNull();
    } finally {
      container.remove();
      removeBootShell();
    }
  });

  it('S-win-014: an incompatible verdict still blocks the app UI — the shell hands the window to the screen with zero gap', async () => {
    const { releaseGate, api } = makeDeferredGateApi();
    setElectronApi(api);
    removeBootShell();
    const mod = await import('@/main');
    const container = document.createElement('div');
    container.id = 'phlix-app';
    document.body.appendChild(container);
    try {
      const bootPromise = mod.boot();
      await vi.waitFor(() => expect(document.getElementById(BOOT_SHELL_ID)).not.toBeNull());
      // Still pending: nothing app-shaped exists yet.
      expect(createPhlixApp).not.toHaveBeenCalled();

      releaseGate(TOO_OLD);
      await bootPromise;
      // Enforcement law holds across the reorder: blocked means blocked.
      expect(createPhlixApp, 'no Vue app over a server we refuse to talk to').not.toHaveBeenCalled();
      expect(mountSpy).not.toHaveBeenCalled();
      expect(container.querySelector('[role="alert"]'), 'the screen owns the window').not.toBeNull();
      expect(container.textContent).toContain('1.0.7');
      expect(document.getElementById(BOOT_SHELL_ID), 'the screen retires the shell in the same task').toBeNull();
    } finally {
      container.remove();
      removeBootShell();
    }
  });

  // S-win-014 r1 [major]: the resumed boot() painted by Retry/Change mounts
  // the shell before its own gate await, so a rejection from that point on
  // (the gate IPC transport-break class, or a throw between verdict and
  // mount) must retire the fixed overlay in the same task that re-arms the
  // screen — otherwise the user sits under a full-window "Checking server…"
  // that is now a lie, with live buttons pointer-blocked beneath it. These
  // legs drive the gate to REJECT after the shell exists: pre-fix the shell
  // strands (red); post-fix it is gone and the pair is re-armed.
  it('S-win-014 r1: a Retry whose resumed boot rejects after the shell mounted retires the overlay and re-arms the screen', async () => {
    // Verdicts: initial boot TOO_OLD, retry check OK, resumed boot's own
    // gate call REJECTS (IPC transport break) — after mountBootShell ran.
    const queue: Array<{ ok: true; value: unknown } | { ok: false; error: Error }> = [
      { ok: true, value: TOO_OLD },
      { ok: true, value: OK_VERDICT },
      { ok: false, error: new Error('IPC transport broke') }
    ];
    const api = {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: 'https://hub.example.com',
        activeServerId: null,
        connectionMode: 'hub'
      })),
      getDeviceId: vi.fn(async () => 'device-shell-strand'),
      getServerUrl: vi.fn(async () => null),
      checkServerVersion: vi.fn(async (_base?: string) => {
        const next = queue.shift();
        if (!next) throw new Error('unexpected extra checkServerVersion call');
        if (!next.ok) throw next.error;
        return next.value;
      })
    };
    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    setElectronApi(api);
    removeBootShell();
    const container = await bootIntoFailureScreen();
    try {
      const button = container.querySelector('button')!;
      button.click();
      await vi.waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith(
          '[Boot] Resumed boot failed:',
          expect.objectContaining({ message: 'IPC transport broke' })
        )
      );
      // The shell the resumed boot painted is gone — the screen owns the
      // window again, unobstructed. Pre-fix this is the stranded overlay.
      expect(document.getElementById(BOOT_SHELL_ID), 'the rejection arm must retire the shell it left behind').toBeNull();
      // Surface law intact: same button, live and re-armed.
      await vi.waitFor(() => expect(button.disabled).toBe(false));
      expect(button.isConnected).toBe(true);
      expect(container.querySelector('[role="alert"]')).not.toBeNull();
    } finally {
      errorSpy.mockRestore();
      container.remove();
      removeBootShell();
    }
  });

  it('S-win-014 r1: a Change-server attempt whose resumed boot rejects after the shell mounted retires the overlay and re-arms the row', async () => {
    // Verdicts: initial boot TOO_OLD, then the reseat's resumed boot mounts
    // the shell and its gate call REJECTS. setServerUrl('') succeeds first.
    const queue: Array<{ ok: true; value: unknown } | { ok: false; error: Error }> = [
      { ok: true, value: TOO_OLD },
      { ok: false, error: new Error('IPC transport broke') }
    ];
    let persisted: string | null = 'http://stale.example.com';
    const api = {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: null,
        activeServerId: null,
        connectionMode: 'direct'
      })),
      getDeviceId: vi.fn(async () => 'device-shell-strand-2'),
      getServerUrl: vi.fn(async () => persisted),
      setServerUrl: vi.fn(async (url: string) => {
        if (url === '') persisted = null;
        return url;
      }),
      checkServerVersion: vi.fn(async (_base?: string) => {
        const next = queue.shift();
        if (!next) throw new Error('unexpected extra checkServerVersion call');
        if (!next.ok) throw next.error;
        return next.value;
      })
    };
    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    setElectronApi(api);
    removeBootShell();
    const container = await bootIntoFailureScreen();
    try {
      const [retry, change] = [...container.querySelectorAll('button')];
      change!.click();
      await vi.waitFor(() =>
        expect(errorSpy).toHaveBeenCalledWith(
          '[Boot] Change-server attempt failed:',
          expect.objectContaining({ message: 'IPC transport broke' })
        )
      );
      expect(document.getElementById(BOOT_SHELL_ID), 'the reseat rejection must retire the shell it left behind').toBeNull();
      await vi.waitFor(() => expect(change!.disabled).toBe(false));
      expect(retry!.disabled).toBe(false);
      expect(change!.isConnected).toBe(true);
      expect(container.querySelector('[role="alert"]')).not.toBeNull();
    } finally {
      errorSpy.mockRestore();
      container.remove();
      removeBootShell();
    }
  });

  it('uses the persisted direct server URL when hub is not configured', async () => {
    const api = {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: null,
        activeServerId: null,
        connectionMode: 'direct'
      })),
      getDeviceId: vi.fn(async () => 'device-xyz'),
      getServerUrl: vi.fn(async () => 'http://my-server:8096'),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' }))
    };
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();

    expect(createPhlixApp).toHaveBeenLastCalledWith(
      expect.objectContaining({ app: 'server', apiBase: 'http://my-server:8096' })
    );
    // M-WINDOWS-04 rider, second leg: the wsUrl socket hint rides BOTH the
    // config and the live window mirror — socketHint.ts reads the global at
    // every dial, so this is what makes the vendored /app/syncplay page
    // connect to the real server host instead of the app:// dead origin.
    const cfg = (createPhlixApp.mock.calls as any).at(-1)?.[0] as Record<string, unknown>;
    expect(cfg).toHaveProperty('wsUrl', 'ws://my-server:8097');
    expect((getWindow().window as unknown as { __PHLIX__?: { wsUrl?: string | null } }).__PHLIX__)
      .toMatchObject({ wsUrl: 'ws://my-server:8097' });
    expect(installElectronBridge).toHaveBeenLastCalledWith(fakeApp);
  });

  it('falls back to browser defaults when window.electronAPI is undefined', async () => {
    clearElectronApi();
    vi.stubEnv('VITE_PHLIX_SERVER_URL', '');
    const warnSpy = vi.spyOn(log, 'warn').mockImplementation(() => {});

    const mod = await import('@/main');
    await mod.boot();

    // Browser fallback: no api → app:'server', per-session UUID device ID (not a
    // shared constant), and an EMPTY base → @phlix/ui shows the first-run Connect screen.
    expect(warnSpy).toHaveBeenCalledWith(
      '[Phlix] Electron bridge unavailable — using per-session device ID:',
      expect.stringMatching(/^browser-[0-9a-f-]{36}$/)
    );
    const deviceIdArg = (buildPhlixHeaders.mock.calls as any).at(-1)?.[0]?.deviceId as string;
    expect(deviceIdArg).toMatch(/^browser-[0-9a-f-]{36}$/);
    expect(buildPhlixHeaders).toHaveBeenLastCalledWith({
      deviceId: deviceIdArg,
      deviceName: 'Phlix for Windows',
      deviceType: 'windows'
    });
    expect(createPhlixApp).toHaveBeenLastCalledWith(
      expect.objectContaining({ app: 'server', apiBase: '', requireConnection: true })
    );
    expect(mountSpy).toHaveBeenCalledWith('#phlix-app');
    expect(installElectronBridge).toHaveBeenLastCalledWith(fakeApp);

    warnSpy.mockRestore();
  });

  it('reports a warning when onConnectionChange is called without a bridge', async () => {
    clearElectronApi();
    vi.stubEnv('VITE_PHLIX_SERVER_URL', 'http://env-server:8096');

    const warnSpy = vi.spyOn(log, 'warn').mockImplementation(() => {});

    const mod = await import('@/main');
    await mod.boot();

    // Pull the onConnectionChange callback and exercise the missing-bridge path.
    const cfg = (createPhlixApp.mock.calls as any).at(-1)?.[0] as {
      onConnectionChange: (url: string | null) => void;
    };
    cfg.onConnectionChange('http://chosen:8096');

    // m20: one template string, the URL already reduced to scheme+host.
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Cannot persist server URL: Electron bridge unavailable, URL was: http://chosen:8096')
    );

    warnSpy.mockRestore();
  });

  it('uses the build-time env URL as the browser fallback base', async () => {
    clearElectronApi();
    vi.stubEnv('VITE_PHLIX_SERVER_URL', 'http://env-server:8096');

    const mod = await import('@/main');
    await mod.boot();

    expect(createPhlixApp).toHaveBeenLastCalledWith(
      expect.objectContaining({ app: 'server', apiBase: 'http://env-server:8096' })
    );
  });

  it('mirrors a Connect-screen choice back into Electron-store via setServerUrl', async () => {
    const api = {
      hubGetConfig: vi.fn(async () => ({ hubUrl: null, activeServerId: null, connectionMode: 'direct' })),
      getDeviceId: vi.fn(async () => 'device-1'),
      getServerUrl: vi.fn(async () => null),
      setServerUrl: vi.fn(async () => {}),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' }))
    };
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();

    // Pull the onConnectionChange callback handed to @phlix/ui and exercise it.
    const cfg = (createPhlixApp.mock.calls as any).at(-1)?.[0] as {
      onConnectionChange: (url: string | null) => void;
    };
    cfg.onConnectionChange('http://chosen:8096');
    expect(api.setServerUrl).toHaveBeenCalledWith('http://chosen:8096');
    // M-WINDOWS-04 rider, second leg: the live hint follows the choice —
    // boot started seam-free (serverUrl null → wsUrl null), the callback
    // rewrites it, and socketHint picks the new value up on the NEXT dial.
    const hintWindow = () => (getWindow().window as unknown as { __PHLIX__?: { wsUrl?: string | null } }).__PHLIX__;
    expect(hintWindow()).toMatchObject({ wsUrl: 'ws://chosen:8097' });
    // A clear (null) writes an empty string so resolveAppConfig re-seeds cleanly.
    cfg.onConnectionChange(null);
    expect(api.setServerUrl).toHaveBeenLastCalledWith('');
    expect(hintWindow()).toMatchObject({ wsUrl: null });
  });

  // ---------------------------------------------------------------------------
  // MW-110 [review windows__casualgamer 1 — card w14/L4]: the boot gate can
  // only vet the PERSISTED serverUrl — but the Connect screen chooses its
  // base AFTER mount, via onConnectionChange. Before the cure a first-time
  // connect to a too-old server booted the full app against it silently (the
  // gate only fired NEXT launch — exactly the "silent theater" the review
  // names: a check that cannot see the decision it is meant to police).
  // Cure: every persisted connection change re-runs the same gate; a
  // too-old verdict unmounts the silently-mounted app (and its bridge +
  // deeplink subscriptions via cleanupRenderer) and hands the window to the
  // existing persistent screen. Sequence guard: a stale verdict must never
  // tear down a newer connection's app.
  // ---------------------------------------------------------------------------

  /** direct-mode api (empty persisted url ⇒ boot gate passes on the inactive probe). */
  function makeDirectApi(check: (base?: string) => Promise<unknown>) {
    return {
      hubGetConfig: vi.fn(async () => ({ hubUrl: null, activeServerId: null, connectionMode: 'direct' })),
      getDeviceId: vi.fn(async () => 'device-m110'),
      getServerUrl: vi.fn(async () => null),
      setServerUrl: vi.fn(async () => {}),
      checkServerVersion: vi.fn(check)
    };
  }

  async function bootMounted(container: HTMLDivElement): Promise<{ onConnectionChange: (url: string | null) => void }> {
    const mod = await import('@/main');
    document.body.appendChild(container);
    await mod.boot();
    expect(mountSpy).toHaveBeenCalledWith('#phlix-app');
    return (createPhlixApp.mock.calls as any).at(-1)?.[0] as { onConnectionChange: (url: string | null) => void };
  }

  it('MW-110: a first connection to a too-old server replaces the mounted app with the incompatible screen', async () => {
    const api = makeDirectApi(async (base) => (base ? TOO_OLD : OK_VERDICT));
    setElectronApi(api);
    const container = document.createElement('div');
    container.id = 'phlix-app';

    const cfg = await bootMounted(container);
    try {
      cfg.onConnectionChange('http://old-server:8096');

      await vi.waitFor(() => expect(unmountSpy).toHaveBeenCalled());
      expect(container.querySelector('[role="alert"]'), 'the persistent screen must own the window').not.toBeNull();
      expect(container.textContent).toContain('1.0.7');
      expect(createPhlixApp).toHaveBeenCalledTimes(1); // recovery is the screen's Retry/Change row, not a second app
      expect(api.setServerUrl).toHaveBeenCalledWith('http://old-server:8096'); // persistence still happens
    } finally {
      container.remove();
    }
  });

  // phlix-windows-021 [race tests → causality]: these two gates are ordered
  // by DEFERRED PROMISES the test controls, never by wall clock. The law
  // underneath: recheckConnectionGate (src/renderer/main.ts) calls
  // api.checkServerVersion(base) SYNCHRONOUSLY inside onConnectionChange and
  // chains its verdict handler onto the returned promise immediately. A test
  // that awaits the very same promise object therefore resumes strictly AFTER
  // the gate has processed that verdict — reaction callbacks run in
  // registration order. If the sequence guard is ever removed (stale verdict
  // wins), the stale handler unmounts before our assertion executes: the test
  // reddens deterministically, on any CI load, with zero sleeps.
  it('MW-110: a compatible connection change tears nothing down', async () => {
    let gateSettled: Promise<unknown> | null = null;
    const api = makeDirectApi((base) => {
      const verdict = Promise.resolve(OK_VERDICT);
      if (base === 'http://good:8096') {
        gateSettled = verdict; // the promise the gate itself chains onto
      }
      return verdict;
    });
    setElectronApi(api);
    const container = document.createElement('div');
    container.id = 'phlix-app';

    const cfg = await bootMounted(container);
    try {
      cfg.onConnectionChange('http://good:8096');
      if (!gateSettled) {
        throw new Error('the gate never checked the chosen base — the causal await would be vacuous');
      }
      await gateSettled; // resumes after the gate acted on the compatible verdict
      expect(unmountSpy).not.toHaveBeenCalled();
      expect(container.querySelector('[role="alert"]')).toBeNull();
    } finally {
      container.remove();
    }
  });

  it('MW-110: a stale too-old verdict cannot tear down a newer compatible connection', async () => {
    // The stale probe's verdict is a deferred only THIS test releases — the
    // race is injected causally: newer base lands and is processed first,
    // then the held TOO_OLD lands and must be discarded by the seq guard.
    let releaseStaleVerdict!: (verdict: unknown) => void;
    const staleVerdict = new Promise<unknown>((resolve) => {
      releaseStaleVerdict = resolve;
    });
    let fastLanded: Promise<unknown> | null = null;
    let staleLanded: Promise<unknown> | null = null;
    const api = makeDirectApi((base) => {
      if (base === 'http://slow-old:8096') {
        staleLanded = staleVerdict;
        return staleVerdict; // in flight until the test lets it answer
      }
      const verdict = Promise.resolve(OK_VERDICT);
      if (base === 'http://fast-ok:8096') {
        fastLanded = verdict;
      }
      return verdict;
    });
    setElectronApi(api);
    const container = document.createElement('div');
    container.id = 'phlix-app';

    const cfg = await bootMounted(container);
    try {
      cfg.onConnectionChange('http://slow-old:8096'); // probe in flight (held)
      cfg.onConnectionChange('http://fast-ok:8096'); // newer base answers first
      if (!fastLanded || !staleLanded) {
        throw new Error('both probes must reach the gate — the causal race would be vacuous');
      }
      await fastLanded; // newer verdict processed by the gate
      releaseStaleVerdict(TOO_OLD); // the stale TOO_OLD lands here — causally late
      await staleLanded; // and its discard runs before we resume

      expect(unmountSpy, 'the newer connection owns the gate').not.toHaveBeenCalled();
      expect(container.querySelector('[role="alert"]')).toBeNull();
    } finally {
      container.remove();
    }
  });

  it('phlix-windows-021 pin: these race suites carry no wall-clock sleeps', () => {
    // Static tripwire for the cure: a positive-delay setTimeout in either
    // race-test file re-buys the CI flake profile + suite tax the finding
    // names. (Zero-delay ticks are event-loop yields, not sleeps; comments
    // are stripped so the docblock retelling of the OLD deadline code stays
    // legal prose.)
    const codeOnly = (source: string): string =>
      source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const file of ['main.test.ts', 'deepLinkDrain.test.ts']) {
      const source = codeOnly(readFileSync(path.resolve(__dirname, '../../tests/unit', file), 'utf8'));
      const sleeps = source.match(/setTimeout\s*\([^,]*,\s*(?:[1-9]|ms\b)/g) ?? [];
      expect(sleeps, `${file}: positive-delay timers reintroduced: ${sleeps.join(', ') || 'none'}`).toEqual([]);
      expect(source, `${file}: a real-timer sleep helper is back`).not.toMatch(/\bsleep\s*\(/);
    }
  });

  // MW-119 fold (w13L10 review minor #3): the recovery-row silencing is
  // symmetric by law — Change already muzzles BOTH buttons in flight (the
  // :396 pin). Retry drives the SAME boot pipeline (a compatible retry
  // re-boots behind the live screen) but left Change clickable — a
  // mid-flight change could race a second mount, and the fresh screen's
  // stale pair... the cure mirrors the Change arm exactly: disable both on
  // click, re-arm the still-connected pair on every rejection path.
  it('MW-119 fold: clicking Retry silences the whole recovery row and re-arms it on boot rejection', async () => {
    // [initial boot TOO_OLD, retry #1 verdict OK] — the resumed boot then
    // dies at its own one-shot config outage (existing r2 pattern).
    const api = makeGateApi([TOO_OLD, OK_VERDICT]);
    let configCalls = 0;
    const originalHubGetConfig = api.hubGetConfig;
    api.hubGetConfig = vi.fn(async () => {
      configCalls += 1;
      if (configCalls === 2) throw new Error('DPAPI custody unavailable');
      return originalHubGetConfig();
    });
    setElectronApi(api);
    const container = await bootIntoFailureScreen();
    try {
      const [retry, change] = Array.from(container.querySelectorAll('button')) as HTMLButtonElement[];
      expect(retry.textContent).toBe('Try again');
      expect(change.textContent).toBe('Use a different server');
      expect(change.disabled).toBe(false);

      retry.click();
      expect(retry.disabled, 'precondition: the clicked button muzzles itself').toBe(true);
      expect(change.disabled, 'a Retry in flight drives boot() — Change shares that pipeline').toBe(true);

      await vi.waitFor(() => {
        expect(retry.disabled, 'the boot rejection must re-arm the still-connected pair').toBe(false);
        expect(change.disabled).toBe(false);
      });
      expect(retry.isConnected && change.isConnected).toBe(true);
    } finally {
      container.remove();
    }
  });
});

describe('buildMenu', () => {
  it('server mode: Browse, Music, Watch History, Explore, Recommendations, SyncPlay, Settings, Admin', async () => {
    const { buildMenu, buildExtraRoutes } = await import('@/main');
    const menu = buildMenu('server');
    const menuIds = menu.map((m) => m.id);

    // EXACT ARRAY FORM WAS HARMFUL: locking the nav list as a frozen 3-item array
    // made every new nav entry a breaking-change test-failure.  The assertions below
    // express intent — every required entry is present and its route is registered —
    // so legitimate new entries do not demand a test update.

    // Membership: all entries required for a usable server-mode nav are present.
    for (const id of ['browse', 'music',
                       'history', 'explore', 'recommendations', 'syncplay', 'settings', 'admin']) {
      expect(menuIds).toContain(id);
    }

    // phlix-windows-027 [review XPARITY R-001]: books/audiobooks/photos/search were
    // DEAD NAV — the vendored v1.1.0 router registers none of their targets
    // (re-verified at the 2026-12-12 re-vendor; convicted at v1.0.3)
    // (/app/books, /app/audiobooks, /app/photo/albums, /app/search), so each click
    // landed on the catch-all NotFoundPage. They must not return without the route
    // returning upstream; routeReachability.test.ts' nav-liveness guard enforces
    // that on every re-vendor, these pins keep the removal itself honest.
    for (const deadId of ['books', 'audiobooks', 'photos', 'search']) {
      expect(menuIds, `dead nav entry '${deadId}' is back (no registered route behind it)`).not.toContain(deadId);
    }

    // Reachability: every registered route in the menu has a corresponding route
    // in buildExtraRoutes (browse's "/" is handled by the shell; admin is added by
    // buildAdminRoutes; media-type/library entries come from @phlix/ui).
    const extraRoutePaths = buildExtraRoutes('server').map((r) => r.path);
    for (const item of menu) {
      if (!item.to) continue;
      if (item.to === '/app') continue; // browse root: shell handles this
      // buildMenu registers paths under /app/* that must appear in buildExtraRoutes
      if (item.to.startsWith('/app/') && !item.to.startsWith('/app/music') &&
          !item.to.startsWith('/app/history') && !item.to.startsWith('/app/explore') &&
          !item.to.startsWith('/app/recommendations') &&
          // M-WINDOWS-04 second leg: the SyncPlay route is registered by the
          // vendored shell (ui router), not by buildExtraRoutes — same skip-list
          // family as the ui-provided history/explore/recommendations above.
          !item.to.startsWith('/app/syncplay') &&
          !item.to.startsWith('/app/settings')) {
        expect(extraRoutePaths).toContain(item.to);
      }
    }

    expect(menu.find((m) => m.id === 'browse')?.libraryLinks).toBe(true);
    expect(menu.find((m) => m.id === 'music')).toMatchObject({ to: '/app/music', requiresLibraryType: 'music' });
    expect(menu.find((m) => m.id === 'history')).toMatchObject({ to: '/app/history' });
    expect(menu.find((m) => m.id === 'explore')).toMatchObject({ to: '/app/explore' });
    expect(menu.find((m) => m.id === 'recommendations')).toMatchObject({ to: '/app/recommendations' });
    // M-WINDOWS-04 rider, second leg (v0.99.12 wave): the desktop nav entry —
    // present ONLY in server mode, its hub counterpart pinned below.
    expect(menu.find((m) => m.id === 'syncplay')).toMatchObject({ to: '/app/syncplay' });
    expect(menu.find((m) => m.id === 'settings')).toMatchObject({ to: '/app/settings' });
    const admin = menu.find((m) => m.id === 'admin');
    expect(admin).toMatchObject({ to: '/app/admin/dashboard', requiresAdmin: true });
  });

  it('hub mode: My Servers, Federation, Shares, Watch History, Explore, Recommendations, admin-gated Admin', async () => {
    const { buildMenu, buildExtraRoutes } = await import('@/main');
    const menu = buildMenu('hub');
    const menuIds = menu.map((m) => m.id);

    // EXACT ARRAY FORM WAS HARMFUL: locking the hub nav list as a frozen 10-item
    // array made every new hub nav entry a breaking-change test-failure.

    // Membership: all entries required for a usable hub-mode nav are present.
    for (const id of ['my-servers', 'federation', 'manage-shares', 'shared-with-me',
                       'invite-links', 'history', 'explore', 'recommendations', 'admin']) {
      expect(menuIds).toContain(id);
    }

    // Reachability: hub-only menu entries that have /app/* routes must appear in
    // buildExtraRoutes (history/explore/recommendations come from @phlix/ui).
    const extraRoutePaths = buildExtraRoutes('hub').map((r) => r.path);
    for (const item of menu) {
      if (!item.to) continue;
      if (item.to.startsWith('/app/') && !item.to.startsWith('/app/history') &&
          !item.to.startsWith('/app/explore') && !item.to.startsWith('/app/recommendations')) {
        expect(extraRoutePaths).toContain(item.to);
      }
    }

    expect(menu.find((m) => m.id === 'history')).toMatchObject({ to: '/app/history' });
    expect(menu.find((m) => m.id === 'explore')).toMatchObject({ to: '/app/explore' });
    expect(menu.find((m) => m.id === 'recommendations')).toMatchObject({ to: '/app/recommendations' });
    expect(menu.find((m) => m.id === 'admin')?.requiresAdmin).toBe(true);
    // M-WINDOWS-04 rider, leg 4: watch-party nav is SERVER-mode only. The hub
    // transport runs the :8804 relay and the same wsUrl seam would override
    // relay dials wholesale (upstream hubRelay.ts) — no hub entry until
    // relay-aware evidence lands. This pin FAILS if someone adds one casually.
    expect(menuIds).not.toContain('syncplay');
  });

  it('hub entries appear only in hub mode — server mode must not include them', async () => {
    const { buildMenu } = await import('@/main');
    const serverMenuIds = buildMenu('server').map((m) => m.id);
    // These entries are hub-only and must not leak into server mode
    const hubOnlyIds = ['my-servers', 'federation', 'manage-shares', 'shared-with-me', 'invite-links'];
    for (const id of hubOnlyIds) {
      expect(serverMenuIds).not.toContain(id);
    }
  });
});

// ---------------------------------------------------------------------------
// M-WINDOWS-04 rider, second leg (tag-wave C4, @phlix/ui v0.99.12): the
// SyncPlay socket-hint derivation. Upstream socketHint.ts accepts a valid
// window.__PHLIX__.wsUrl over EVERY same-origin derivation, grammar
// /^wss?:\/\/[^/?#@]+$/i — anything else (malformed, absent, null) is NO_HINT
// and the vendored dial stays byte-identical to pre-seam builds. These pins
// hold deriveSyncPlayWsUrl inside that contract.
// ---------------------------------------------------------------------------
describe('deriveSyncPlayWsUrl (SyncPlay socket hint)', () => {
  const SEAM_GRAMMAR = /^wss?:\/\/[^/?#@]+$/i;

  it('maps http→ws and https→wss, pinning :8097 regardless of the server port', async () => {
    const { deriveSyncPlayWsUrl } = await import('@/main');
    expect(deriveSyncPlayWsUrl('http://my-server:8096')).toBe('ws://my-server:8097');
    expect(deriveSyncPlayWsUrl('https://media.example.com')).toBe('wss://media.example.com:8097');
    expect(deriveSyncPlayWsUrl('https://media.example.com:9443/base')).toBe('wss://media.example.com:8097');
  });

  it('output satisfies the upstream seam grammar (no path/query/userinfo survives)', async () => {
    const { deriveSyncPlayWsUrl } = await import('@/main');
    const hint = deriveSyncPlayWsUrl('http://user:pw@evil.example:1/top?q=1');
    expect(hint).toBe('ws://evil.example:8097');
    expect(hint).toMatch(SEAM_GRAMMAR);
  });

  it('fail-soft to null on anything unusable — the legacy dial stays byte-identical', async () => {
    const { deriveSyncPlayWsUrl } = await import('@/main');
    expect(deriveSyncPlayWsUrl(null)).toBeNull();
    expect(deriveSyncPlayWsUrl('')).toBeNull();
    expect(deriveSyncPlayWsUrl('not a url')).toBeNull();
    expect(deriveSyncPlayWsUrl('ftp://host:8096')).toBeNull();
    expect(deriveSyncPlayWsUrl('app://-/')).toBeNull();
  });
});

describe('buildExtraRoutes', () => {
  it('server mode: admin section + the library-scan route', async () => {
    const { buildExtraRoutes } = await import('@/main');
    const names = buildExtraRoutes('server').map((r) => r.name);
    expect(names).toContain('admin-dashboard');
    expect(names).toContain('library-scan');
    // L-4 follow-up: the scan route is admin-gated (see library-scan-route.test.ts).
    expect(buildExtraRoutes('server').find((r) => r.name === 'library-scan')?.meta).toEqual({
      requiresAdmin: true
    });
  });

  it('hub mode: hub pages + the hub admin section', async () => {
    const { buildExtraRoutes } = await import('@/main');
    const names = buildExtraRoutes('hub').map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining(['my-servers', 'server-detail', 'federation', 'federation-shares', 'manage-shares', 'shared-with-me', 'invite-links', 'accept-invite', 'hub-admin-dashboard'])
    );
  });
});

// M4 (review windows exploiter #1 / crossfe #1 / secnet M1): boot() must wire
// the DPAPI vault TokenStore into createPhlixApp when the bridge is live,
// fold pre-wiring plaintext rows across (vault-wins, plaintext cleared only on
// a CONFIRMED seal), and omit the key entirely for bridge-less boots.
describe('M4 vault token custody wiring (boot)', () => {
  function makeVaultApi(opts: { failSeal?: boolean; refuseUrlWrite?: boolean } = {}) {
    const sealed = new Map<string, string>();
    const api = {
      hubGetConfig: vi.fn(async () => ({ hubUrl: null, activeServerId: null, connectionMode: 'server' })),
      getDeviceId: vi.fn(async () => 'device-vault'),
      getServerUrl: vi.fn(async () => 'http://srv.example:8096'),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' })),
      // S-win-015 (windows-014): the live handler answers the ACCEPT VERDICT
      // (electron.d.ts `setServerUrl: (url) => Promise<boolean>`), so the
      // harness models a landed write by default; `refuseUrlWrite: true` is
      // main's refusal arm — the one the renderer used to throw away.
      setServerUrl: vi.fn(async () => !opts.refuseUrlWrite),
      vaultGet: (k: string) => sealed.get(k) ?? null,
      vaultSet: (k: string, v: string) => {
        if (opts.failSeal) return false; // seal silently never lands
        sealed.set(k, v);
        return true;
      },
      vaultDelete: (k: string) => {
        sealed.delete(k);
        return true;
      },
      vaultIsAvailable: () => true
    };
    return { api, sealed };
  }

  it('passes SafeStorageTokenStore through the config and folds plaintext rows', async () => {
    const { SafeStorageTokenStore } = await import('@/safeStorageTokenStore');
    const { api, sealed } = makeVaultApi();
    setElectronApi(api);
    localStorage.setItem('access_token', 'PLAIN-ACCESS');
    localStorage.setItem('refresh_token', 'PLAIN-REFRESH');
    localStorage.setItem('user', JSON.stringify({ id: 'u1' }));

    const mod = await import('@/main');
    await mod.boot();

    const cfg = (createPhlixApp.mock.calls as any).at(-1)?.[0] as Record<string, unknown>;
    expect(cfg.tokenStore).toBeInstanceOf(SafeStorageTokenStore);
    expect(sealed.get('ui.access_token')).toBe('PLAIN-ACCESS');
    expect(sealed.get('ui.refresh_token')).toBe('PLAIN-REFRESH');
    expect(sealed.get('ui.user')).toBe(JSON.stringify({ id: 'u1' }));
    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('vault value wins over a stale plaintext row; plaintext is still cleared', async () => {
    const { api, sealed } = makeVaultApi();
    sealed.set('ui.access_token', 'VAULT-KEEP');
    setElectronApi(api);
    localStorage.setItem('access_token', 'PLAIN-STALE');

    const mod = await import('@/main');
    await mod.boot();

    expect(sealed.get('ui.access_token')).toBe('VAULT-KEEP');
    expect(localStorage.getItem('access_token')).toBeNull();
  });

  it('an unconfirmable seal PRESERVES the plaintext row (no orphaned session) and boot proceeds', async () => {
    const { api } = makeVaultApi({ failSeal: true });
    setElectronApi(api);
    localStorage.setItem('access_token', 'PLAIN-KEEP');

    const mod = await import('@/main');
    await mod.boot();

    expect(createPhlixApp).toHaveBeenCalled();
    expect(localStorage.getItem('access_token')).toBe('PLAIN-KEEP');
  });

  // -------------------------------------------------------------------------
  // S-win-015 (review windows-014): main's app:set-server-url can REFUSE the
  // renderer's write (M-WINDOWS-34 boundary law: non-http(s)/userinfo/junk →
  // false, stored nothing), and `void api.setServerUrl(...)` threw that verdict
  // away. The store and the sealed reseat stamp then diverged, and the NEXT
  // boot's reseatToBase(persisted base) mismatch flushed the sealed tokens —
  // a mystery logout from a write the user was never told failed. Cure: the
  // boolean is consumed — on refusal the stamp advance is skipped (never one
  // without the persisted base it describes), the app keeps the prior base,
  // and the write is retried once.
  // -------------------------------------------------------------------------

  /** The three session rows a reseat flushes, read straight out of custody. */
  function sealedTokens(sealed: Map<string, string>): Array<string | undefined> {
    return ['ui.access_token', 'ui.refresh_token', 'ui.user'].map((k) => sealed.get(k));
  }

  function seedSession(sealed: Map<string, string>): void {
    sealed.set('ui.access_token', 'SEALED-ACCESS');
    sealed.set('ui.refresh_token', 'SEALED-REFRESH');
    sealed.set('ui.user', JSON.stringify({ id: 'u1' }));
  }

  /** The boot config handed to @phlix/ui by the most recent createPhlixApp. */
  function lastConnectionCallback(): { onConnectionChange: (url: string | null) => void } {
    return (createPhlixApp.mock.calls as any).at(-1)?.[0] as {
      onConnectionChange: (url: string | null) => void;
    };
  }

  it('S-win-015: an ACCEPTED url write lets the reseat flush proceed', async () => {
    const { api, sealed } = makeVaultApi();
    seedSession(sealed);
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();

    lastConnectionCallback().onConnectionChange('https://new-base.example');
    // The stamp advance rides the ACCEPTED write, so it lands asynchronously.
    await vi.waitFor(() => expect(sealed.get('ui.server_base')).toBe('https://new-base.example'));

    // Stamp advanced + token rows shed: the accepted-base path is unchanged.
    expect(sealedTokens(sealed)).toEqual([undefined, undefined, undefined]);
  });

  it('S-win-015: a refused write skips the stamp advance, keeps the prior base, and retries once', async () => {
    const { api, sealed } = makeVaultApi({ refuseUrlWrite: true });
    seedSession(sealed);
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();
    // Boot itself never writes the URL — the callback owns every call here.
    expect(api.setServerUrl).not.toHaveBeenCalled();

    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    try {
      lastConnectionCallback().onConnectionChange('https://new-base.example');
      // One retry, no loop: the refused write plus exactly one second attempt.
      await vi.waitFor(() => expect(api.setServerUrl).toHaveBeenCalledTimes(2));
      expect(api.setServerUrl).toHaveBeenNthCalledWith(1, 'https://new-base.example');
      expect(api.setServerUrl).toHaveBeenNthCalledWith(2, 'https://new-base.example');
      // Red-first core of the finding: the refused reseat leaves NO
      // store/stamp divergence — the stamp stays on the base still on disk
      // (the prior base), so the next boot's reseatToBase matches and the
      // sealed tokens survive. This is the whole mystery-logout cure.
      expect(sealed.get('ui.server_base')).toBe('http://srv.example:8096');
      expect(sealedTokens(sealed)).toEqual(['SEALED-ACCESS', 'SEALED-REFRESH', JSON.stringify({ id: 'u1' })]);
      // The in-session connection legs (MW-110 gate + SyncPlay hint) still
      // run against the user's chosen base — the connection cannot be
      // un-made from this callback (thin-consumer law); only the PERSISTED
      // base and its stamp stay in lock-step.
      expect(api.checkServerVersion).toHaveBeenCalledWith('https://new-base.example');
      const hint = (getWindow().window as unknown as { __PHLIX__?: { wsUrl?: string | null } }).__PHLIX__;
      expect(hint?.wsUrl).toBe('wss://new-base.example:8097');
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('refused'));
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('S-win-015: the refused write is retried once, and a retry that lands completes the reseat', async () => {
    const { api, sealed } = makeVaultApi();
    seedSession(sealed);
    setElectronApi(api);
    // First write refused, every attempt after it accepted (main-side refusals
    // are per-call, so the same law can answer true on the next one).
    let attempts = 0;
    api.setServerUrl.mockImplementation(async () => {
      attempts += 1;
      return attempts > 1;
    });

    const mod = await import('@/main');
    await mod.boot();

    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    try {
      lastConnectionCallback().onConnectionChange('https://new-base.example');
      await vi.waitFor(() => expect(sealed.get('ui.server_base')).toBe('https://new-base.example'));
      expect(attempts).toBe(2);
      // Store + stamp agree again, so the flush is exactly the one the
      // accepted-base law prescribes — and the legs the refusal held back run.
      expect(sealedTokens(sealed)).toEqual([undefined, undefined, undefined]);
      expect(api.checkServerVersion).toHaveBeenCalledWith('https://new-base.example');
      const hint = (getWindow().window as unknown as { __PHLIX__?: { wsUrl?: string | null } }).__PHLIX__;
      expect(hint?.wsUrl, 'the hint follows the choice once the write lands').toBe('wss://new-base.example:8097');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('S-win-015: a refusal the retry cannot cure sheds nothing — sealed tokens survive the boot', async () => {
    const { api, sealed } = makeVaultApi({ refuseUrlWrite: true });
    seedSession(sealed);
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();

    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    try {
      lastConnectionCallback().onConnectionChange('https://new-base.example');
      await vi.waitFor(() => expect(errorSpy).toHaveBeenCalled());
      // Both attempts refused: the stamp stays on the base the store still
      // holds, so the NEXT boot's reseatToBase matches and survives.
      expect(sealed.get('ui.server_base')).toBe('http://srv.example:8096');
      expect(sealedTokens(sealed)).toEqual(['SEALED-ACCESS', 'SEALED-REFRESH', JSON.stringify({ id: 'u1' })]);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('S-win-015 law pin: no setServerUrl call site in the renderer discards the verdict', () => {
    // The finding class: `void promise` is how the boolean got swallowed.
    // Every arm consumes it now — the callback leg through one awaited helper,
    // the two recovery buttons through a checked verdict.
    const source = readFileSync(path.resolve(__dirname, '../../src/renderer/main.ts'), 'utf8');
    expect(source).not.toMatch(/void\s+(api|window\.electronAPI\??\.|[\w.]+\.)setServerUrl\s*\(/);
    expect(source).toMatch(/await\s+[\w.]*setServerUrl\s*\(/);
  });

  it('bridge-less boot (no vault* on the API) omits the tokenStore key', async () => {
    const api = {
      hubGetConfig: vi.fn(async () => ({ hubUrl: null, activeServerId: null, connectionMode: 'server' })),
      getDeviceId: vi.fn(async () => 'device-novault'),
      getServerUrl: vi.fn(async () => 'http://srv.example:8096'),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' })),
      setServerUrl: vi.fn(async () => {})
    };
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();

    const cfg = (createPhlixApp.mock.calls as any).at(-1)?.[0] as Record<string, unknown>;
    expect(cfg).not.toHaveProperty('tokenStore');
  });
});

// ---------------------------------------------------------------------------
// S-win-028 (windows-069): the vault seal-refusal (in-memory fallback) used
// to be observable (inMemoryFallbackKeys) but had NO UI consumer — the user
// kept a working session that silently would not survive restart. boot() now
// mounts the one-time custody bar when the marker is non-empty, both for
// refusals the fold/reseat already saw and for live-session refusals through
// the store's onSealRefusal seam. Red on the parent: no notice mounts.
// ---------------------------------------------------------------------------
describe('seal-refusal boot notice (windows-069 / S-win-028)', () => {
  function makeNoticeApi(failSeal: boolean) {
    const sealed = new Map<string, string>();
    const api = {
      hubGetConfig: vi.fn(async () => ({ hubUrl: null, activeServerId: null, connectionMode: 'server' })),
      getDeviceId: vi.fn(async () => 'device-notice'),
      getServerUrl: vi.fn(async () => 'http://srv.example:8096'),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' })),
      setServerUrl: vi.fn(async () => true),
      vaultGet: (k: string) => sealed.get(k) ?? null,
      vaultSet: (k: string, v: string) => {
        if ((api as unknown as { failSeal: boolean }).failSeal) return false; // toggleable refusal arm
        sealed.set(k, v);
        return true;
      },
      vaultDelete: (k: string) => {
        sealed.delete(k);
        return true;
      },
      vaultIsAvailable: () => true, // the AVAILABILITY bar stays silent — any bar here is the SEAL one
      failSeal
    };
    return { api, sealed };
  }

  function noticeBar(): HTMLElement | null {
    return document.getElementById(CUSTODY_NOTICE_ID);
  }

  beforeEach(() => {
    noticeBar()?.remove(); // one test's disclosure never leaks into the next
  });

  afterEach(() => {
    noticeBar()?.remove();
  });

  it('stubbed seal refusal → the one-time notice names the session loss, never a value', async () => {
    const { api } = makeNoticeApi(true);
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();

    const bar = noticeBar();
    expect(bar, 'refused custody must surface the one-time notice').not.toBeNull();
    // The copy is the ACTIVE-locale catalog label (boot pins 'en' here), and
    // it says what the finding says: this session will not survive restart.
    expect(bar!.textContent).toContain(WIN_EN.boot.sealRefusalNotice);
    expect(bar!.textContent).not.toContain(WIN_EN.boot.custodyNotice); // refusal copy, not availability copy
    expect(bar!.getAttribute('role')).toBe('status');
    // Redaction law: the bar never carries token material.
    expect(bar!.textContent).not.toContain('PLAIN-ACCESS');
  });

  it('sealed custody → no notice (the healthy path stays quiet)', async () => {
    const { api, sealed } = makeNoticeApi(false);
    sealed.set('ui.access_token', 'SEALED-ACCESS');
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();

    expect(noticeBar()).toBeNull();
  });

  it('the bar is one-time: a re-boot over a still-refusing vault never stacks copies', async () => {
    const { api } = makeNoticeApi(true);
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();
    await mod.boot(); // Retry/Change-server re-boots share the element id

    expect([...document.querySelectorAll(`#${CUSTODY_NOTICE_ID}`)]).toHaveLength(1);
  });

  it('a LIVE-session refusal (after boot) surfaces through the observer seam', async () => {
    const { api } = makeNoticeApi(false);
    setElectronApi(api);

    const mod = await import('@/main');
    await mod.boot();
    expect(noticeBar()).toBeNull(); // clean boot: quiet

    // Mid-session main starts refusing (rotated token write, oversized row):
    (api as unknown as { failSeal: boolean }).failSeal = true;
    const cfg = (createPhlixApp.mock.calls as any).at(-1)?.[0] as {
      tokenStore: { setAccessToken: (t: string) => void };
    };
    cfg.tokenStore.setAccessToken('LEAKCANARY.rotated.tok');

    const bar = noticeBar();
    expect(bar, 'a refusal the store survives must reach the user, not just the log').not.toBeNull();
    expect(bar!.textContent).toContain(WIN_EN.boot.sealRefusalNotice);
    expect(bar!.textContent).not.toContain('LEAKCANARY.rotated.tok'); // key names only, never values
  });
});

// ---------------------------------------------------------------------------
// S-win-027 (windows-036): the app disclosed plaintext custody AT REST yet
// silently paired with an http:// server (secrets in transit unencrypted) —
// the asymmetry the finding names. boot() now shows a one-time dismissible
// cleartext notice when the resolved base is http:, re-shows it on a base
// CHANGE, and boots https/wss bases silently. Red-first on both arms: at the
// parent NO cleartext bar ever mounts. The chrome contract (idempotent,
// top-anchored, caller-handed copy) lives in bootScreenStyle.test.ts.
// ---------------------------------------------------------------------------
describe('cleartext-http pairing notice (windows-036 / S-win-027)', () => {
  // A compatible server-mode boot on `serverUrl`, vault sealed (so the
  // AVAILABILITY and SEAL bars both stay quiet — any bar here is the cleartext
  // one). The bridge carries no vault* failure, so the only disclosure left is
  // the http: pairing this step adds.
  function makeCleartextApi(serverUrl: string | null) {
    return {
      hubGetConfig: vi.fn(async () => ({ hubUrl: null, activeServerId: null, connectionMode: 'server' })),
      getDeviceId: vi.fn(async () => 'device-cleartext'),
      getServerUrl: vi.fn(async () => serverUrl),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' })),
      setServerUrl: vi.fn(async () => true),
      vaultGet: () => null,
      vaultSet: () => true,
      vaultDelete: () => true,
      vaultIsAvailable: () => true // sealed vault — the cleartext bar is the only one in play
    };
  }

  function cleartextBar(): HTMLElement | null {
    return document.getElementById(CLEARTEXT_NOTICE_ID);
  }

  function lastBootConfig(): { onConnectionChange: (url: string | null) => void } {
    return (createPhlixApp.mock.calls as any).at(-1)?.[0] as {
      onConnectionChange: (url: string | null) => void;
    };
  }

  beforeEach(() => {
    cleartextBar()?.remove();
  });

  afterEach(() => {
    cleartextBar()?.remove();
  });

  it('isCleartextApiBase: http: true, https/wss/empty/garbage false', async () => {
    const mod = await import('@/main');
    expect(mod.isCleartextApiBase('http://my-server:8096')).toBe(true);
    expect(mod.isCleartextApiBase('https://media.example.com')).toBe(false);
    expect(mod.isCleartextApiBase('')).toBe(false);
    expect(mod.isCleartextApiBase('not a url')).toBe(false);
    expect(mod.isCleartextApiBase('ws://my-server:8097')).toBe(false);
    expect(mod.isCleartextApiBase('file:///etc/passwd')).toBe(false);
  });

  it('persisted http: base → the one-time notice names the cleartext risk', async () => {
    setElectronApi(makeCleartextApi('http://my-server:8096'));
    const mod = await import('@/main');
    await mod.boot();

    const bar = cleartextBar();
    expect(bar, 'a cleartext pairing must surface the one-time notice').not.toBeNull();
    expect(bar!.getAttribute('role')).toBe('status');
    // Active-locale catalog copy (boot pins 'en' here) that says what the
    // finding says: tokens + media cross the wire unencrypted.
    expect(bar!.textContent).toContain(WIN_EN.boot.cleartextNotice);
    expect(bar!.textContent).toContain('unencrypted');
  });

  it('https: base boots silently (the healthy path stays quiet)', async () => {
    setElectronApi(makeCleartextApi('https://media.example.com'));
    const mod = await import('@/main');
    await mod.boot();

    expect(cleartextBar()).toBeNull();
  });

  it('wss-only is never a base; a same-base connection echo never stacks a second bar', async () => {
    setElectronApi(makeCleartextApi('http://my-server:8096'));
    const mod = await import('@/main');
    await mod.boot();
    expect(cleartextBar()).not.toBeNull();

    // The Connect screen can hand back the SAME base; boot already disclosed it
    // — the tracker must not stack a second copy.
    lastBootConfig().onConnectionChange('http://my-server:8096');
    expect([...document.querySelectorAll(`#${CLEARTEXT_NOTICE_ID}`)]).toHaveLength(1);
  });

  it('a base change to a DIFFERENT http: server re-shows the bar even after Dismiss', async () => {
    setElectronApi(makeCleartextApi('http://first.example:8096'));
    const mod = await import('@/main');
    await mod.boot();

    const first = cleartextBar();
    expect(first).not.toBeNull();
    // The user dismissed the first disclosure.
    first!.querySelector('button')!.dispatchEvent(new Event('click'));
    expect(cleartextBar()).toBeNull();

    // A fresh pairing decision — a DIFFERENT cleartext server — re-discloses.
    lastBootConfig().onConnectionChange('http://second.example:8096');
    const second = cleartextBar();
    expect(second, 'a new cleartext base must re-show the notice').not.toBeNull();
    expect(second!.textContent).toContain(WIN_EN.boot.cleartextNotice);
    expect([...document.querySelectorAll(`#${CLEARTEXT_NOTICE_ID}`)]).toHaveLength(1);
  });

  it('switching to an https: base retires a stale cleartext bar', async () => {
    setElectronApi(makeCleartextApi('http://insecure.example:8096'));
    const mod = await import('@/main');
    await mod.boot();
    expect(cleartextBar()).not.toBeNull();

    lastBootConfig().onConnectionChange('https://secure.example');
    expect(cleartextBar(), 'an encrypted base leaves no cleartext bar standing').toBeNull();
  });

  it('the cleartext bar and the bottom custody bar coexist without hiding one another', async () => {
    // A vault-UNAVAILABLE boot on an http: base fires both disclosures at once
    // — cleartext owns top:0, custody owns bottom:0, so the user reads both.
    const api = makeCleartextApi('http://my-server:8096');
    (api as Record<string, unknown>).vaultIsAvailable = () => false;
    setElectronApi(api);
    const mod = await import('@/main');
    await mod.boot();

    expect(cleartextBar()).not.toBeNull();
    const custody = document.getElementById(CUSTODY_NOTICE_ID);
    expect(custody, 'the at-rest disclosure still fires').not.toBeNull();
    expect(cleartextBar()!.getAttribute('style')).toContain('top:0');
    expect(custody!.getAttribute('style')).toContain('bottom:0');
    document.getElementById(CUSTODY_NOTICE_ID)?.remove();
  });
});

// m7(a) (review casualgamer #4): boot() fail-fasts by design, but until this
// batch the auto-boot arm discarded the rejection — a main-side throw left the
// pre-JS splash spinning forever. Surface = renderBootFailure + its call site.
describe('m7 boot-failure surface (renderBootFailure)', () => {
  it('replaces the splash with the catalog panel, carries Retry, and is idempotent', async () => {
    const mod = await import('@/main');
    const splash = document.createElement('div');
    splash.id = 'boot-splash';
    document.body.appendChild(splash);
    try {
      mod.renderBootFailure();
      const panel = document.getElementById('boot-failure');
      expect(panel, 'panel did not mount').toBeTruthy();
      expect(document.getElementById('boot-splash'), 'splash must retire').toBeNull();
      expect(panel!.textContent).toContain('Phlix could not start');
      const button = panel!.querySelector('button');
      expect(button, 'panel must carry a Retry affordance').toBeTruthy();
      expect(button!.textContent).toBe('Try again');
      expect(panel!.getAttribute('role')).toBe('alert');
      // windows-058 (S-win-022): the two mutually-exclusive boot screens treat
      // the window title alike — the incompatible screen has always set a
      // localized document.title; the boot-failure panel now sets its own
      // (the catalog failTitle), never leaving the default.
      expect(document.title).toBe('Phlix could not start');
      // windows__gameux 5[m] (MW-089): same focus-by-construction law as the
      // incompatible screen — the panel's Retry owns the keyboard.
      expect(document.activeElement, 'Retry must own keyboard focus at render').toBe(button);
      mod.renderBootFailure();
      expect(document.querySelectorAll('#boot-failure').length).toBe(1);
    } finally {
      splash.remove();
      document.getElementById('boot-failure')?.remove();
    }
  });

  it('WIN-S2: carries a "Use a different server" button that clears the persisted URL before re-booting', async () => {
    const mod = await import('@/main');
    const setServerUrl = vi.fn().mockResolvedValue(undefined);
    (window as unknown as { electronAPI?: unknown }).electronAPI = { setServerUrl };
    try {
      mod.renderBootFailure();
      const buttons = document.querySelectorAll<HTMLButtonElement>('#boot-failure button');
      expect(buttons.length).toBe(3);
      expect(buttons[0].textContent).toBe('Try again');
      expect(buttons[1].textContent).toBe('Use a different server');
      expect(buttons[1].dataset.variant).toBe('secondary');
      // S-win-043 (windows-075): the GPU escape hatch is the panel's third
      // arm — Retry/Change-server re-run the same boot; only this writes the
      // disableHardwareAcceleration preference the module-scope arm reads.
      expect(buttons[2].textContent).toBe('Hardware acceleration');
      expect(buttons[2].dataset.variant).toBe('secondary');
      buttons[1].click();
      await Promise.resolve();
      expect(setServerUrl).toHaveBeenCalledWith('');
    } finally {
      delete (window as unknown as { electronAPI?: unknown }).electronAPI;
      document.getElementById('boot-failure')?.remove();
    }
  });

  // WIN-S2 (carry): the click must also RE-RUN boot() after the clear (observed
  // through boot's own config IPC + the mount), go busy while it runs, and
  // re-arm both buttons when the clear or the re-boot dies.
  function bootableApi(overrides: Record<string, unknown> = {}) {
    return {
      hubGetConfig: vi.fn(async () => ({ hubUrl: '', activeServerId: null, connectionMode: 'direct' })),
      getDeviceId: vi.fn(async () => 'device-abc'),
      getServerUrl: vi.fn(async () => null),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' })),
      setServerUrl: vi.fn(async () => {}),
      ...overrides
    };
  }

  it('WIN-S2: "Use a different server" goes busy, clears the URL, then re-runs boot() through to the mount', async () => {
    const mod = await import('@/main');
    mountSpy.mockClear();
    const api = bootableApi();
    (window as unknown as { electronAPI?: unknown }).electronAPI = api;
    const mount = document.createElement('div');
    mount.id = 'phlix-app';
    document.body.appendChild(mount);
    try {
      mod.renderBootFailure();
      const buttons = document.querySelectorAll<HTMLButtonElement>('#boot-failure button');
      buttons[1].click();
      // Busy immediately (both buttons), before any await resolves.
      expect(buttons[1].disabled).toBe(true);
      expect(buttons[0].disabled).toBe(true);
      await vi.waitFor(() => expect(mountSpy).toHaveBeenCalledWith('#phlix-app'));
      expect(api.setServerUrl).toHaveBeenCalledWith('');
      // boot() ran AFTER the clear: its config IPC fired, and ordering holds.
      expect(api.hubGetConfig).toHaveBeenCalled();
      expect(api.setServerUrl.mock.invocationCallOrder[0]).toBeLessThan(api.hubGetConfig.mock.invocationCallOrder[0]);
    } finally {
      delete (window as unknown as { electronAPI?: unknown }).electronAPI;
      mount.remove();
      document.getElementById('boot-failure')?.remove();
    }
  });

  it('WIN-S2: when the clear (or the re-boot) rejects, both buttons re-arm and the failure is logged', async () => {
    const mod = await import('@/main');
    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    const api = bootableApi({ setServerUrl: vi.fn().mockRejectedValue(new Error('store write failed')) });
    (window as unknown as { electronAPI?: unknown }).electronAPI = api;
    try {
      mod.renderBootFailure();
      const buttons = document.querySelectorAll<HTMLButtonElement>('#boot-failure button');
      buttons[1].click();
      expect(buttons[1].disabled).toBe(true);
      await vi.waitFor(() => expect(buttons[1].disabled).toBe(false));
      expect(buttons[0].disabled).toBe(false);
      expect(api.hubGetConfig).not.toHaveBeenCalled(); // boot() never ran past a failed clear
      expect(errorSpy).toHaveBeenCalledWith(
        '[Boot] Change-server attempt from boot-failure failed:',
        expect.objectContaining({ message: 'store write failed' })
      );
      expect(document.querySelectorAll('#boot-failure').length).toBe(1);
    } finally {
      errorSpy.mockRestore();
      delete (window as unknown as { electronAPI?: unknown }).electronAPI;
      document.getElementById('boot-failure')?.remove();
    }
  });

  it('the auto-boot arm catches, and the Retry re-arms instead of stranding (M-WINDOWS-16 r2 discipline)', () => {
    const source = readFileSync(path.resolve(__dirname, '../../src/renderer/main.ts'), 'utf8');
    expect(source).toMatch(/void boot\(\)\.catch/);
    expect(source).toMatch(/setRecoveryBusy\(retry, true,/);
    expect(source).toMatch(/setRecoveryBusy\(retry, false\);/);
    // No detail from the rejection reaches the screen — only the log keeps it.
    expect(source).toMatch(/renderBootFailure\(\)/);
    expect(source).not.toMatch(/renderBootFailure\([^)]*err/);
  });
});

describe('m3 hub-only deep-link refusal (server mode never 404s a link)', () => {
  // casualgamer #5: a friend's invite clicked while the window runs direct-
  // server mode routed to /app/accept-invite/{token} — a route registered
  // ONLY by hub mode's extraRoutes — landing on the shared shell's 404 page
  // *after* the app had already asked "Follow this Phlix link?". The cure
  // refuses hub-only paths with an explicit native notification naming the
  // mode mismatch. /app/server/:id is the same route family (same header
  // comment in src/renderer/main.ts).
  let pushSpy: ReturnType<typeof vi.fn>;
  let routerApp: unknown;
  beforeEach(() => {
    vi.resetModules();
    pushSpy = vi.fn();
    routerApp = {
      mount: mountSpy,
      config: { globalProperties: { $router: { isReady: () => Promise.resolve(), push: pushSpy } } }
    };
    createPhlixApp.mockClear().mockReturnValue(routerApp as never);
    buildPhlixHeaders.mockClear().mockReturnValue(FAKE_HEADERS);
    installElectronBridge.mockClear().mockReturnValue((() => {}) as any);
  });
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  function makeLinkApi(mode: 'server' | 'hub') {
    const listeners: Array<(path: string) => void> = [];
    const api = {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: mode === 'hub' ? 'https://hub.example.com' : null,
        activeServerId: null,
        connectionMode: mode
      })),
      getDeviceId: vi.fn(async () => 'device-m3'),
      getServerUrl: vi.fn(async () => 'http://srv.example:8096'),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' })),
      setServerUrl: vi.fn(async () => {}),
      showNotification: vi.fn(async () => true),
      onDeeplink: vi.fn((cb: (path: string) => void) => {
        listeners.push(cb);
        return () => {};
      }),
      notifyDeeplinkReady: vi.fn()
    };
    setElectronApi(api);
    return { api, listeners };
  }

  it('server mode: an invite link notifies with the hub-mode explanation and never routes', async () => {
    const { api, listeners } = makeLinkApi('server');
    const mod = await import('@/main');
    await mod.boot();
    expect(listeners.length).toBeGreaterThan(0);
    listeners[0]('/app/accept-invite/abc123');
    await Promise.resolve(); await Promise.resolve();
    expect(api.showNotification).toHaveBeenCalledWith(
      'This link belongs to a Phlix Hub',
      expect.stringMatching(/^Invite links come from a Phlix Hub\./)
    );
    expect(pushSpy).not.toHaveBeenCalledWith('/app/accept-invite/abc123');
  });

  it('server mode: the /app/server/:id family is refused the same way', async () => {
    const { api, listeners } = makeLinkApi('server');
    const mod = await import('@/main');
    await mod.boot();
    listeners[0]('/app/server/7');
    await Promise.resolve(); await Promise.resolve();
    expect(api.showNotification).toHaveBeenCalledWith(
      'This link belongs to a Phlix Hub',
      expect.stringMatching(/^Server-card links belong to a Phlix Hub\./)
    );
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('hub mode: the same invite link routes normally (no refusal)', async () => {
    const { api, listeners } = makeLinkApi('hub');
    const mod = await import('@/main');
    await mod.boot();
    listeners[0]('/app/accept-invite/abc123');
    await Promise.resolve(); await Promise.resolve();
    expect(pushSpy).toHaveBeenCalledWith('/app/accept-invite/abc123');
    expect(api.showNotification).not.toHaveBeenCalled();
  });

  it('server mode: ordinary media links still route (the gate is hub-only paths)', async () => {
    const { api, listeners } = makeLinkApi('server');
    const mod = await import('@/main');
    await mod.boot();
    listeners[0]('/app/media/tt0111161');
    await Promise.resolve(); await Promise.resolve();
    expect(pushSpy).toHaveBeenCalledWith('/app/media/tt0111161');
    expect(api.showNotification).not.toHaveBeenCalled();
  });

  it('server mode: a case-variant invite link is refused too (mirror of the main gate)', async () => {
    // REVIEW-w09L2windows INFO (sub-surface of the Major): vue-router matches
    // records case-insensitively, so an exact-case hub-only lookup let
    // '/app/Accept-Invite/x' slip past the refusal in server mode and dead-
    // end on the 404 page — the silent-404 class m3 exists to kill. RED on
    // landing: the refusal never fires and the push goes out ungated.
    const { api, listeners } = makeLinkApi('server');
    const mod = await import('@/main');
    await mod.boot();
    listeners[0]('/app/Accept-Invite/abc123');
    await Promise.resolve(); await Promise.resolve();
    expect(api.showNotification).toHaveBeenCalledWith(
      'This link belongs to a Phlix Hub',
      expect.stringMatching(/^Invite links come from a Phlix Hub\./)
    );
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('hub mode: a case-variant invite link routes with its ORIGINAL token case', async () => {
    // Guard for the fold's boundary: only the COMPARISON is case-folded —
    // the forwarded path must keep the base64url secret's case intact.
    const { api, listeners } = makeLinkApi('hub');
    const mod = await import('@/main');
    await mod.boot();
    listeners[0]('/app/Accept-Invite/MixedCase-Secret-9');
    await Promise.resolve(); await Promise.resolve();
    expect(pushSpy).toHaveBeenCalledWith('/app/Accept-Invite/MixedCase-Secret-9');
    expect(api.showNotification).not.toHaveBeenCalled();
  });
});

describe('S-win-046 (windows-067): navigation/import rejections surface, never swallow', () => {
  // A discarded promise is a dead click: a deep link whose navigation the
  // router rejects (unregistered record, aborted guard) used to vanish — no
  // log line, no visible state — and so did a failed overlay chunk-load. The
  // cure: every router.isReady()/push chain and the overlay import carry a
  // .catch that logs and, for navigation, falls back to the mode's home
  // route. RED on landing: the planted rejection goes unhandled and the
  // asserted log/fallback calls never fire.
  let pushSpy: ReturnType<typeof vi.fn>;
  let routerApp: unknown;

  beforeEach(() => {
    vi.resetModules();
    pushSpy = vi.fn();
    routerApp = {
      mount: mountSpy,
      config: { globalProperties: { $router: { isReady: () => Promise.resolve(), push: pushSpy } } }
    };
    createPhlixApp.mockClear().mockReturnValue(routerApp as never);
    buildPhlixHeaders.mockClear().mockReturnValue(FAKE_HEADERS);
    installElectronBridge.mockClear().mockReturnValue((() => {}) as any);
    document.getElementById('boot-failure')?.remove();
  });
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    document.getElementById('boot-failure')?.remove();
  });

  function linkApi(mode: 'server' | 'hub') {
    const listeners: Array<(path: string) => void> = [];
    const api = {
      hubGetConfig: vi.fn(async () => ({
        hubUrl: mode === 'hub' ? 'https://hub.example.com' : null,
        activeServerId: null,
        connectionMode: mode
      })),
      getDeviceId: vi.fn(async () => 'device-swin046'),
      getServerUrl: vi.fn(async () => 'http://srv.example:8096'),
      checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' })),
      setServerUrl: vi.fn(async () => {}),
      onDeeplink: vi.fn((cb: (path: string) => void) => {
        listeners.push(cb);
        return () => {};
      }),
      notifyDeeplinkReady: vi.fn()
    };
    setElectronApi(api);
    return { api, listeners };
  }

  it('a rejected deep-link push is logged and falls back to the home route', async () => {
    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    pushSpy.mockImplementation((to: string) =>
      to === '/app/media/dead' ? Promise.reject(new Error('unregistered record')) : Promise.resolve());
    const { listeners } = linkApi('server');
    try {
      const mod = await import('@/main');
      await mod.boot();
      listeners[0]('/app/media/dead');
      await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledWith(
        '[deeplink] navigation to /app/media/dead rejected:',
        expect.objectContaining({ message: 'unregistered record' })
      ));
      // The window lands somewhere real instead of nowhere.
      expect(pushSpy).toHaveBeenCalledWith('/app');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('source pin: every isReady chain, the queue flush and the overlay import carry a .catch', () => {
    // The deeplinkQueue flush site is only reachable when the router object
    // gains isReady between boot arms (no live path), so it is pinned on the
    // source shape like the m7 auto-boot pin above does the same job.
    const source = readFileSync(path.resolve(__dirname, '../../src/renderer/main.ts'), 'utf8');
    // Queue flush: block-form then terminated by its own .catch.
    expect(source).toMatch(/router\.isReady\(\)\.then\(\(\) => \{[\s\S]*?\}\)\.catch\(/);
    // routeDeepLink: expression-form then terminated by .catch.
    expect(source).toMatch(/\.isReady\(\)\.then\(\(\) => navigateWithFallback\(path\)\)\.catch\(/);
    // Overlay import.
    expect(source).toMatch(/import\('\.\/overlay'\)\.then\([\s\S]*?\}\)\.catch\(/);
    // Fallback pushes are wrapped too — a rejecting fallback must not become
    // the new swallowed promise.
    expect((source.match(/Promise\.resolve\(router\.push\(/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
