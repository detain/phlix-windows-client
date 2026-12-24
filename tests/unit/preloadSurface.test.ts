/**
 * @vitest-environment node
 *
 * windows-023 (S-win-041) — the WHOLE preload bridge surface, executed.
 *
 * WHY: src/preload/index.ts is the exact boundary contextIsolation exists to
 * police, yet before this spec only its vault four (preloadVault.test.ts)
 * and its trust gate (preloadTrustGate.test.ts) were ever RUN. The rest of
 * the relay surface was pinned as channel NAMES only (ipcChannels.test.ts
 * pairs regexes against main's registrations) — never as behavior. A swapped
 * payload key, a swallowed return value, or a cleanup that unsubscribes the
 * wrong function all passed green, and the global 85% coverage floor hid the
 * file's real ~34% line share behind over-covered siblings.
 *
 * LAW PINNED PER ROW (fresh trusted-boot evaluation per test, surface
 * captured off the contextBridge.exposeInMainWorld call like the vault
 * suite):
 *  - every relay member calls ipcRenderer.<leg> with EXACTLY
 *    (channel[, payload]) — channel string, call arity, and payload shape;
 *  - every relay member passes its ipcRenderer leg's return through
 *    UNTOUCHED (identity, not a re-wrapped copy — in production `send`
 *    returns undefined and the renderer ignores it);
 *  - every listener member registers on its channel and RETURNS a cleanup
 *    that removes THE SAME function object that was registered (the
 *    unsubscribe-return law); the wrapped arms — onDeeplink strips the
 *    IpcRendererEvent, onPowerResume fans out zero arguments — are pinned at
 *    the callback boundary, not just at registration;
 *  - `platform` is the static process.platform stamp (S-win-051), not a
 *    wrapper;
 *  - the table is EXHAUSTIVE: surface keys and table members must match in
 *    both directions, so a member added or removed without rotating this
 *    table reddens the last test.
 *
 * Mutation law: renaming a channel string, reshaping a payload, returning a
 * copy instead of main's answer, dropping the cleanup return, or removing a
 * member each redden named tests below.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const exposeInMainWorld = vi.fn();
const invoke = vi.fn();
const send = vi.fn();
const sendSync = vi.fn();
const on = vi.fn();
const removeListener = vi.fn();

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld },
  ipcRenderer: { invoke, send, sendSync, on, removeListener },
}));

type Surface = Record<string, unknown>;

/**
 * Strip every main→preload argv stamp so leftovers from a sibling file in
 * the same worker can never ride into a fresh evaluation: the packaged flag
 * and the dev-origin stamp are irrelevant to the trusted app://- leg by
 * design, and a planted launch-bg stamp would arm the DOM injector.
 */
function clearPhlixArgvStamps(): void {
  for (let i = process.argv.length - 1; i >= 0; i--) {
    if (
      process.argv[i] === '--phlix-packaged' ||
      process.argv[i].startsWith('--phlix-dev-origins=') ||
      process.argv[i].startsWith('--phlix-launch-bg=')
    ) {
      process.argv.splice(i, 1);
    }
  }
}

/** Fresh evaluation in the trusted prod boot document → the captured electronAPI surface. */
async function loadTrustedSurface(): Promise<Surface> {
  (globalThis as unknown as { window: { location: { href: string } } }).window = {
    location: { href: 'app://-/app/' },
  };
  (process as unknown as { isMainFrame?: boolean }).isMainFrame = true;
  vi.resetModules();
  await import('../../src/preload/index');
  expect(exposeInMainWorld).toHaveBeenCalledTimes(1);
  const [name, api] = exposeInMainWorld.mock.calls[0] as [string, Surface];
  expect(name).toBe('electronAPI');
  return api;
}

beforeEach(() => {
  exposeInMainWorld.mockReset();
  invoke.mockReset();
  send.mockReset();
  sendSync.mockReset();
  on.mockReset();
  removeListener.mockReset();
  clearPhlixArgvStamps();
});

afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
  delete (process as unknown as { isMainFrame?: boolean }).isMainFrame;
});

// ---------------------------------------------------------------------------
// The relay table. One row per exposed member: the args the renderer passes,
// the ipcRenderer leg the wrapper must take, the channel it must name, and
// the payload main must receive (an ABSENT payload key pins a channel-only
// call — arity is part of the law).
// ---------------------------------------------------------------------------

const HUB_CONFIG = { hubUrl: 'https://hub.test', activeServerId: 'srv-7', connectionMode: 'hub' };
const RENDERER_REPORT = {
  kind: 'error' as const,
  message: 'boom',
  source: 'http://app://-/chunk.js',
  lineno: 12,
  colno: 3,
};

type RelayRow = {
  member: string;
  via: 'invoke' | 'send' | 'sendSync';
  args: unknown[];
  channel: string;
  payload?: unknown;
};

const RELAY_ROWS: RelayRow[] = [
  // App info
  { member: 'getAppPath', via: 'invoke', args: [], channel: 'get-app-path' },
  { member: 'getVersion', via: 'invoke', args: [], channel: 'get-version' },
  // Window controls
  { member: 'setAlwaysOnTop', via: 'send', args: [true], channel: 'set-always-on-top', payload: true },
  { member: 'minimizeToTray', via: 'send', args: [], channel: 'minimize-to-tray' },
  { member: 'getMinimizeToTray', via: 'invoke', args: [], channel: 'tray:get-minimize-to-tray' },
  { member: 'setMinimizeToTray', via: 'send', args: [true], channel: 'tray:set-minimize-to-tray', payload: true },
  // Hub configuration
  { member: 'hubGetConfig', via: 'invoke', args: [], channel: 'hub:get-config' },
  { member: 'hubSetConfig', via: 'invoke', args: [HUB_CONFIG], channel: 'hub:set-config', payload: HUB_CONFIG },
  // Direct server URL + version gate + stable id
  { member: 'getServerUrl', via: 'invoke', args: [], channel: 'app:get-server-url' },
  { member: 'setServerUrl', via: 'invoke', args: ['http://192.168.1.5:8090'], channel: 'app:set-server-url', payload: 'http://192.168.1.5:8090' },
  { member: 'checkServerVersion', via: 'invoke', args: ['http://192.168.1.5:8090'], channel: 'app:check-server-version', payload: { apiBase: 'http://192.168.1.5:8090' } },
  { member: 'getDeviceId', via: 'invoke', args: [], channel: 'app:get-device-id' },
  // M-WINDOWS-11 vault (sync by contract — re-pinned here so the exhaustive
  // table sees them; the custody law itself lives in preloadVault.test.ts)
  { member: 'vaultGet', via: 'sendSync', args: ['ui.access_token'], channel: 'vault:get', payload: { key: 'ui.access_token' } },
  { member: 'vaultSet', via: 'sendSync', args: ['ui.refresh_token', 'tok'], channel: 'vault:set', payload: { key: 'ui.refresh_token', value: 'tok' } },
  { member: 'vaultDelete', via: 'sendSync', args: ['ui.user'], channel: 'vault:delete', payload: { key: 'ui.user' } },
  { member: 'vaultIsAvailable', via: 'sendSync', args: [], channel: 'vault:is-available' },
  // Deep links (W4.4 / M-WINDOWS-06 / S-windows-11)
  { member: 'notifyDeeplinkReady', via: 'send', args: [], channel: 'deeplink:ready' },
  { member: 'notifyDeeplinkTeardown', via: 'send', args: [], channel: 'deeplink:teardown' },
  // Taskbar thumbar + progress + power blocker (W4.5 / W4.6)
  { member: 'updateThumbar', via: 'send', args: [{ playing: true }], channel: 'thumbar:update', payload: { playing: true } },
  // phlix-windows-009 fix r1: `live` is a REQUIRED tick field — the shape
  // below pins it rides the payload, and the arity of the wrapper (3 args)
  // is pinned by the call itself.
  { member: 'setPlaybackProgress', via: 'send', args: [42000, 96000, false], channel: 'playback:progress', payload: { current: 42000, total: 96000, live: false } },
  { member: 'updatePowerBlocker', via: 'send', args: [true], channel: 'power:update', payload: { playing: true } },
  // S-windows-08: uncaught renderer fault forwarding (pure dispatch)
  { member: 'reportRendererError', via: 'send', args: [RENDERER_REPORT], channel: 'shell:renderer-error', payload: RENDERER_REPORT },
  // Native notifications (W4.7)
  { member: 'showNotification', via: 'invoke', args: ['Now playing', 'Dune', 'phlix://play/7'], channel: 'notification:show', payload: { title: 'Now playing', body: 'Dune', clickAction: 'phlix://play/7' } },
  // GPU escape hatch + diagnostics (W4.12)
  { member: 'getDisableHardwareAcceleration', via: 'invoke', args: [], channel: 'gpu:get-disable-hardware-acceleration' },
  { member: 'setDisableHardwareAcceleration', via: 'invoke', args: [true], channel: 'gpu:set-disable-hardware-acceleration', payload: true },
  { member: 'getGpuFeatureStatus', via: 'invoke', args: [], channel: 'gpu:get-feature-status' },
  // WIN-52 launch-chrome theme mirror
  { member: 'setLaunchBackground', via: 'invoke', args: ['#101820'], channel: 'theme:set-launch-background', payload: '#101820' },
  // Auto-updater request pair (W4.9)
  { member: 'checkForUpdates', via: 'invoke', args: [], channel: 'update:check-for-updates' },
  { member: 'getUpdateStatus', via: 'invoke', args: [], channel: 'update:get-status' },
];

// ---------------------------------------------------------------------------
// The listener table. `direct` arms register the callback itself; wrapped
// arms register a derived function whose fan-out shape is the law:
//  - onDeeplink strips the IpcRendererEvent and forwards the path;
//  - onPowerResume fans out ZERO arguments regardless of what main sent.
// ---------------------------------------------------------------------------

const FAKE_EVENT = { type: 'ipc-fixture' };

type ListenerRow = {
  member: string;
  channel: string;
  kind: 'direct' | 'path' | 'noargs';
  /** What the ipc layer hands the registered function. */
  fireArgs: unknown[];
  /** What the renderer callback must receive. */
  cbArgs: unknown[];
};

const LISTENER_ROWS: ListenerRow[] = [
  { member: 'onMediaPlayPause', channel: 'media-play-pause', kind: 'direct', fireArgs: [FAKE_EVENT], cbArgs: [FAKE_EVENT] },
  { member: 'onMediaStop', channel: 'media-stop', kind: 'direct', fireArgs: [FAKE_EVENT], cbArgs: [FAKE_EVENT] },
  { member: 'onMediaRewind', channel: 'media-rewind', kind: 'direct', fireArgs: [FAKE_EVENT], cbArgs: [FAKE_EVENT] },
  { member: 'onMediaForward', channel: 'media-forward', kind: 'direct', fireArgs: [FAKE_EVENT], cbArgs: [FAKE_EVENT] },
  { member: 'onOpenSettings', channel: 'open-settings', kind: 'direct', fireArgs: [FAKE_EVENT], cbArgs: [FAKE_EVENT] },
  { member: 'onDeeplink', channel: 'deeplink:open', kind: 'path', fireArgs: [FAKE_EVENT, '/phlix/play/7'], cbArgs: ['/phlix/play/7'] },
  { member: 'onPowerResume', channel: 'power:resume', kind: 'noargs', fireArgs: [FAKE_EVENT], cbArgs: [] },
];

/** Non-function members of the surface (static stamps). */
const VALUE_ROWS: { member: string }[] = [{ member: 'platform' }];

const ALL_MEMBERS: string[] = [
  ...RELAY_ROWS.map((r) => r.member),
  ...LISTENER_ROWS.map((r) => r.member),
  ...VALUE_ROWS.map((r) => r.member),
];

const SPY = { invoke, send, sendSync } as const;

describe('preload relay surface — every member executes its ipcRenderer leg exactly (windows-023)', () => {
  for (const row of RELAY_ROWS) {
    it(`${row.member} → ${row.via}('${row.channel}')`, async () => {
      const api = await loadTrustedSurface();
      const spy = SPY[row.via];
      // A unique sentinel object models the ipcRenderer leg's return. Every
      // relay member is a concise arrow over one call, so the law is pure
      // pass-through: the wrapper hands back EXACTLY what ipcRenderer.<leg>
      // returned, untouched (in production `send` returns undefined and the
      // renderer ignores it — the pin here is the identity, not the value).
      const MAIN_ANSWER = { answeredVia: row.channel };
      spy.mockReturnValue(MAIN_ANSWER);

      const result = (api[row.member] as (...args: unknown[]) => unknown)(...row.args);

      if ('payload' in row) {
        expect(spy).toHaveBeenCalledWith(row.channel, row.payload);
      } else {
        expect(spy).toHaveBeenCalledWith(row.channel);
      }
      expect(spy).toHaveBeenCalledTimes(1);
      expect(result, `${row.member} must pass the ipcRenderer.${row.via} return through untouched`).toBe(MAIN_ANSWER);
    });
  }
});

describe('preload listener surface — register, fan out, and the unsubscribe-return law (windows-023)', () => {
  for (const row of LISTENER_ROWS) {
    it(`${row.member} → on('${row.channel}') + cleanup(removeListener)`, async () => {
      const api = await loadTrustedSurface();
      const callback = vi.fn();

      const cleanup = (api[row.member] as (cb: unknown) => () => void)(callback);

      // Registration: exactly one listener, on the pinned channel.
      expect(on).toHaveBeenCalledTimes(1);
      expect(on.mock.calls[0][0]).toBe(row.channel);
      const registered = on.mock.calls[0][1] as (...args: unknown[]) => void;
      if (row.kind === 'direct') {
        expect(registered, `${row.member} registers the callback itself — no anonymous wrapper`).toBe(callback);
      } else {
        expect(typeof registered).toBe('function');
      }

      // Fan-out shape at the callback boundary.
      registered(...row.fireArgs);
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(...row.cbArgs);

      // The unsubscribe-return law: the member hands back a cleanup that
      // removes THE SAME function object registration used — nothing fires
      // until it is called.
      expect(typeof cleanup).toBe('function');
      expect(removeListener).not.toHaveBeenCalled();
      cleanup();
      expect(removeListener).toHaveBeenCalledTimes(1);
      expect(removeListener).toHaveBeenCalledWith(row.channel, registered);
    });
  }
});

describe('preload static members (windows-023)', () => {
  it('platform is the process.platform stamp, not an IPC wrapper (S-win-051)', async () => {
    const api = await loadTrustedSurface();
    expect(typeof api.platform).toBe('string');
    expect(api.platform).toBe(process.platform);
    expect(invoke).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(sendSync).not.toHaveBeenCalled();
  });
});

describe('table exhaustiveness (windows-023 mutation law)', () => {
  it('every exposed member has a table row and every row is a live member', async () => {
    const api = await loadTrustedSurface();
    expect([...ALL_MEMBERS].sort()).toEqual(Object.keys(api).sort());
  });

  it('every other member is a function — platform is the only value member', async () => {
    const api = await loadTrustedSurface();
    for (const key of Object.keys(api)) {
      if (VALUE_ROWS.some((r) => r.member === key)) continue;
      expect(typeof api[key], key).toBe('function');
    }
  });
});
