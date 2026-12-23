/**
 * @vitest-environment node
 *
 * Main-process hardening pins (W-min206): structural guarantees on
 * src/main/index.ts for the cures whose behavior lives inside the Electron
 * boot path and cannot be exercised per-process in unit scope. Each pin is
 * anchored on INVOCATION shapes, not prose (law: comments naming these
 * literals must not poison the regexes — keep pin forms line-anchored).
 *
 * The file's one exception is the windows-006 (S-win-007) block at the
 * bottom: the throttle posture is observable through a mocked webContents,
 * so it gets BEHAVIORAL legs on top of its shape pins (harness pattern:
 * tests/unit/powerSaveBlocker.test.ts).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const read = (p) => readFileSync(resolve(__dirname, '../../', p), 'utf-8');
const main = read('src/main/index.ts');

describe('M-WINDOWS-16: background throttling off for the session window', () => {
  // windows-006 (S-win-007) narrowed this law to its real intent: false is
  // the BOOT posture, and the throttle re-arms while the window is hidden
  // with no live session. The conditional half is pinned in the
  // windows-006 block at the bottom of this file.
  it('webPreferences carries backgroundThrottling false', () => {
    const wp = main.slice(main.indexOf('webPreferences: {'));
    expect(wp.slice(0, 1200)).toMatch(/^\s*backgroundThrottling:\s*false,/m);
  });
  it('phlix-windows-050: the permissive autoplay policy is pinned explicitly', () => {
    // The player resumes and joins watch parties without a fresh gesture;
    // a future Chromium default flip must not silently break those flows.
    const wp = main.slice(main.indexOf('webPreferences: {'));
    expect(wp.slice(0, 1200)).toMatch(/^\s*autoplayPolicy:\s*'no-user-gesture-required',/m);
  });
});

describe('M-WINDOWS-18: will-navigate uses the navigation law', () => {
  it('the handler calls validateNavigationUrl, not the external-only guard', () => {
    const idx = main.indexOf("on('will-navigate'");
    expect(idx).toBeGreaterThan(-1);
    const slice = main.slice(idx, idx + 400);
    expect(slice).toMatch('validateNavigationUrl(url)');
  });
  it('setWindowOpenHandler keeps the external-only law (popups never self-navigate)', () => {
    const idx = main.indexOf('setWindowOpenHandler');
    expect(main.slice(idx, idx + 300)).toMatch('validateExternalUrl(url)');
  });
});

describe('M-WINDOWS-19: protocol registration is one honest call', () => {
  it('the dead if/else is gone — single setAsDefaultProtocolClient call', () => {
    const idx = main.indexOf('function setAsDefaultProtocolClient');
    const slice = main.slice(idx, idx + 1400);
    expect(slice).toMatch('app.setAsDefaultProtocolClient(');
    expect((slice.match(/app\.setAsDefaultProtocolClient\(/g) ?? []).length).toBe(1);
    expect(slice).not.toMatch(/if\s*\(app\.isPackaged\)/);
  });
});

describe('M-WINDOWS-23: dev posture of the updater', () => {
  it('automatic checks only arm when packaged', () => {
    expect(main).toMatch(/if\s*\(app\.isPackaged\)\s*\{[^}]*setTimeout\([\s\S]{0,80}?autoUpdater\.checkForUpdates/s);
    expect(main).toMatch(/if\s*\(app\.isPackaged\)\s*\{[\s\S]{0,600}?_updateCheckTimer = setInterval/);
  });
  it('the quiet classifier covers the dev failure mode (missing app-update.yml / ENOENT)', () => {
    const idx = main.indexOf("message.includes('net::ERR_')");
    expect(idx).toBeGreaterThan(-1);
    const block = main.slice(idx - 60, idx + 500);
    expect(block).toMatch(/includes\('app-update\.yml'\)/);
    expect(block).toMatch(/includes\('ENOENT'\)/);
  });
});

describe('M-WINDOWS-32: dev tools and reload only in dev menus', () => {
  it('the inspector roles sit behind the isDev spread', () => {
    expect(main).toMatch(/\.\.\.\(isDev\s*\?/);
    const idx = main.indexOf("role: 'reload'");
    expect(idx).toBeGreaterThan(-1);
    const around = main.slice(idx - 260, idx + 400);
    for (const role of ["role: 'reload'", "role: 'forceReload'", "role: 'toggleDevTools'"]) {
      expect(around).toContain(role);
    }
  });
  it('the roles appear exactly once in the file (no unguarded twin)', () => {
    expect((main.match(/role: 'toggleDevTools'/g) ?? []).length).toBe(1);
    expect((main.match(/role: 'forceReload'/g) ?? []).length).toBe(1);
  });
});

describe('M-WINDOWS-09: renderer crash gets a user-facing recovery', () => {
  it('render-process-gone releases the blocker AND offers reload', () => {
    const idx = main.indexOf("on('render-process-gone'");
    expect(idx).toBeGreaterThan(-1);
    // Era rotation (w14/L4, MW-114 fold): the m13 + MW-114 zero-on-death arms
    // and their history comments grew this handler past the original 900-char
    // window; the pin still bounds recovery to the handler's own region.
    const slice = main.slice(idx, idx + 1600);
    expect(slice).toMatch('ensurePowerBlocker(false)');
    expect(slice).toMatch('crashRecoveryDialog()');
    expect(slice).toMatch('details.reason');
  });
  it('the recovery dialog reloads the window on the affirmative button', () => {
    const idx = main.indexOf('function crashRecoveryDialog');
    expect(idx).toBeGreaterThan(-1);
    const slice = main.slice(idx, idx + 1200);
    expect(slice).toMatch("t('crash.reload')");
    expect(slice).toMatch('response.response === 0');
    expect(slice).toMatch('.reload()');
  });
  it('uncaughtException keeps log-and-continue with an honest note', () => {
    const idx = main.indexOf("process.on('uncaughtException'");
    expect(idx).toBeGreaterThan(-1);
    expect(main.slice(idx - 560, idx)).toMatch(/M-WINDOWS-09/);
  });
});

describe('M-WINDOWS-14: tray takes the shell-picked multi-size icon', () => {
  it('createTray prefers icon.ico and falls back to the png path', () => {
    const idx = main.indexOf('export function createTray');
    const slice = main.slice(idx, idx + 1000);
    expect(slice).toMatch("build/icon.ico");
    expect(slice).toMatch("build/icon.png");
    // the forced single-size resize survives ONLY on the fallback branch
    const resizeCount = (slice.match(/\.resize\(\{ width: 16, height: 16 \}\)/g) ?? []).length;
    expect(resizeCount).toBeLessThanOrEqual(1);
  });
});

describe('windows__crossfe 4[i] (w08/L2): a packaged app is never the dev shell', () => {
  // The definition is EVALUATED, not string-matched: a truth table over the
  // three inputs it reads (app.isPackaged, NODE_ENV, PHLIX_FORCE_PRODUCTION)
  // proves the law — PACKAGED is false whatever the environment says — while
  // the unpackaged dev and smoke postures keep their recorded behavior.
  // (Line-anchored extraction; the definition's own comment must never carry
  // a line-initial copy of the declaration or this lookup poisons.)
  const expr = main.match(/^const isDev = ([^;]+);$/m)?.[1];
  const devFor = (opts) => {
    if (!expr) {
      throw new Error('the isDev definition line moved or changed shape — re-anchor this law');
    }
    const fakeApp = { isPackaged: opts.packaged };
    const fakeProcess = { env: { NODE_ENV: opts.nodeEnv, PHLIX_FORCE_PRODUCTION: opts.forceProd } };
    return new Function('app', 'process', `"use strict"; return (${expr});`)(fakeApp, fakeProcess);
  };

  it('PACKAGED is never dev — a stray NODE_ENV cannot unlock the :5173 boot or the dev menus', () => {
    expect(devFor({ packaged: true, nodeEnv: 'development' })).toBe(false);
    expect(devFor({ packaged: true, nodeEnv: 'production' })).toBe(false);
    expect(devFor({ packaged: true })).toBe(false);
  });
  it('the unpackaged dev posture keeps working (npm run dev / plain electron .)', () => {
    expect(devFor({ packaged: false, nodeEnv: 'development' })).toBe(true);
    expect(devFor({ packaged: false })).toBe(true);
  });
  it('the unpackaged + PHLIX_FORCE_PRODUCTION smoke posture boots the production path', () => {
    expect(devFor({ packaged: false, nodeEnv: 'production', forceProd: '1' })).toBe(false);
  });
});

describe('phlix-windows-039 (S-windows-09): showAbout uses the sibling null-guard law', () => {
  it('the About dialog arms on the live window instead of asserting it non-null', () => {
    const idx = main.indexOf('function showAbout');
    expect(idx).toBeGreaterThan(-1);
    // Ends at the function's own column-0 brace; the guard arms are indented.
    const block = main.slice(idx, main.indexOf('\n}', idx));
    expect(block).not.toMatch(/mainWindow!/);
    expect(block).toMatch(
      /if \(mainWindow\) \{\s*dialog\.showMessageBox\(mainWindow, options\);\s*\} else \{\s*dialog\.showMessageBox\(options\);\s*\}/
    );
  });
});

describe('phlix-windows-042 (S-windows-09): packaged builds never trust the vite dev origin', () => {
  it('the :5173 download-trust arm sits behind !app.isPackaged', () => {
    // Runtime conviction lives in tests/unit/autoUpdater.test.ts; this is the
    // shape pin so a refactor cannot silently re-open the packaged hole.
    expect(main).toMatch(
      /if \(!app\.isPackaged && isLoopbackHostname\(url\.hostname\) && url\.port === '5173'\) return true;/
    );
  });
});

describe('phlix-windows-048 (S-windows-09): the thumbar docstring tells the truth', () => {
  it('no source text promises an in-place thumbar update that cannot exist', () => {
    expect(main).not.toMatch(/without rebuilding the/);
  });
});

describe('phlix-windows-054 (S-windows-09): the AUMID claim equals what the installer stamps', () => {
  it('index.ts captures the exact AppUserModelId electron-builder will use', () => {
    const captured = main.match(/app\.setAppUserModelId\('([^']+)'\)/);
    if (!captured) {
      throw new Error('no setAppUserModelId call in index.ts');
    }
    const pkg = JSON.parse(read('package.json'));
    // electron-builder law: NSIS derives appUserModelId from build.appId when
    // the nsis block does not override it. The test re-derives THAT value —
    // a divergence between runtime claim and installer stamp reddens here.
    const stamped = pkg.build?.nsis?.appUserModelId ?? pkg.build?.appId;
    expect(typeof stamped).toBe('string');
    expect(captured[1]).toBe(stamped);
  });
  it('the claim is win32-guarded and lives in the whenReady boot path', () => {
    const callAt = main.indexOf("app.setAppUserModelId('");
    expect(callAt).toBeGreaterThan(-1);
    const readyAt = main.indexOf('app.whenReady().then');
    expect(readyAt).toBeGreaterThan(-1);
    expect(callAt).toBeGreaterThan(readyAt);
    expect(main.slice(callAt - 200, callAt)).toMatch(/if \(process\.platform === 'win32' && app\.isPackaged\) \{/);
  });
});

describe('windows-006 (S-win-007): the renderer throttles when hidden AND idle', () => {
  // Shape legs. The behavior legs at the bottom of this file boot the real
  // main module; these guard the two halves of the conjunction and the
  // transition points from being silently narrowed back to one.
  const fn = main.match(/^function applyRendererThrottling\(\): void \{[\s\S]*?\n\}/m)?.[0];

  it('the law is the conjunction: no live session AND not visible', () => {
    expect(fn, 'applyRendererThrottling definition').toBeDefined();
    expect(fn).toMatch(/!transportSessionLive && !mainWindow\.isVisible\(\)/);
  });
  it('the call carries the derived boolean (never a hardcoded arm)', () => {
    expect(fn).toMatch(/\.setBackgroundThrottling\(throttle\)/);
  });
  it('it is change-gated: the derived value is compared before the call', () => {
    expect(fn).toMatch(/if \(throttle === rendererThrottled\) \{\s*return;\s*\}/);
  });
  it('the mirror is per-window state, declared nullable', () => {
    expect(main).toMatch(/^let rendererThrottled: boolean \| null = null;$/m);
  });
  it('a fresh window re-arms the mirror (per-webContents posture)', () => {
    expect(main).toMatch(/^ {2}rendererThrottled = null;$/m);
    const createIdx = main.indexOf('mainWindow = new BrowserWindow(windowOptions)');
    const resetIdx = main.indexOf('rendererThrottled = null;');
    expect(createIdx).toBeGreaterThan(-1);
    expect(resetIdx).toBeGreaterThan(createIdx);
  });
  it('both visibility transitions re-derive the posture', () => {
    expect(main).toMatch(/mainWindow\.on\('hide', \(\) => applyRendererThrottling\(\)\)/);
    expect(main).toMatch(/mainWindow\.on\('show', \(\) => applyRendererThrottling\(\)\)/);
  });
  it('the transport-liveness transition re-derives it too (single hook)', () => {
    const refresh = main.match(/^function refreshTransportSurfaces\(\): void \{[\s\S]*?\n\}/m)?.[0];
    expect(refresh, 'refreshTransportSurfaces definition').toBeDefined();
    expect(refresh).toMatch(/applyRendererThrottling\(\);/);
  });
  it('the M-WINDOWS-16 comment tells the narrowed truth', () => {
    // Acceptance wording: the boot posture is now stated as what it means.
    expect(main).toMatch(/active sessions run full-rate/);
  });
});

// ---------------------------------------------------------------------------
// windows-006 (S-win-007): BEHAVIORAL legs. Everything above is source-text
// pinning; this block boots the real main module over recording mocks
// (harness shape: tests/unit/powerSaveBlocker.test.ts) so the hide/show arms
// and the transport-liveness hook actually RUN against a mocked webContents.
// Red-first against the pre-change shell: with no arms wired, the throttle
// call array stays empty and the hidden+idle leg below fails.
// ---------------------------------------------------------------------------

const { tracks, WIN } = vi.hoisted(() => {
  const t = {
    /** Every setBackgroundThrottling argument, in order. */
    throttleCalls: [],
    prefs: {},
    visible: true,
    /** Window-scoped handlers (Electron BrowserWindow events). */
    winOn: new Map(),
    /** App-scoped handlers (kept apart: no name is shared, but the shapes differ). */
    appOn: new Map(),
    ipcOn: new Map()
  };
  const WIN = {
    loadURL: () => undefined,
    loadFile: () => undefined,
    show: () => {
      t.visible = true;
    },
    hide: () => {
      t.visible = false;
    },
    close: () => undefined,
    isDestroyed: () => false,
    setAlwaysOnTop: () => undefined,
    setFullScreen: () => undefined,
    isFullScreen: () => false,
    isMinimized: () => false,
    isVisible: () => t.visible,
    focus: () => undefined,
    restore: () => undefined,
    isFocused: () => true,
    maximize: () => undefined,
    isMaximized: () => false,
    getBounds: () => ({ x: 0, y: 0, width: 1280, height: 870 }),
    setBounds: () => undefined,
    setProgressBar: () => undefined,
    setThumbarButtons: () => undefined,
    webContents: {
      send: () => undefined,
      setWindowOpenHandler: () => undefined,
      on: () => undefined,
      openDevTools: () => undefined,
      setBackgroundThrottling: (value) => {
        t.throttleCalls.push(value);
      }
    },
    on: (channel, fn) => {
      t.winOn.set(channel, fn);
    },
    once: () => undefined
  };
  return { tracks: t, WIN };
});

vi.mock('electron-log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), initialize: vi.fn() }
}));
vi.mock('electron-updater', () => ({
  autoUpdater: {
    logger: null, autoDownload: false, allowPrerelease: false,
    checkForUpdates: vi.fn().mockResolvedValue(undefined),
    downloadUpdate: vi.fn(), quitAndInstall: vi.fn(),
    on: vi.fn().mockReturnThis(), once: vi.fn()
  }
}));
vi.mock('electron-store', () => ({
  default: class {
    get(key, fallback) {
      return key in tracks.prefs ? tracks.prefs[key] : fallback;
    }
    set(key, value) {
      tracks.prefs[key] = value;
    }
  }
}));
vi.mock('electron', () => ({
  powerMonitor: { on: vi.fn(), once: vi.fn(), off: vi.fn() },
  app: {
    isPackaged: false,
    getVersion: () => '1.0.0',
    getPath: () => '/tmp',
    getAppPath: () => '/tmp',
    getLocale: () => 'en',
    disableHardwareAcceleration: vi.fn(),
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    setAsDefaultProtocolClient: vi.fn(),
    setAppUserModelId: vi.fn(),
    whenReady: vi.fn(() => ({ then: (cb) => { cb(); } })),
    quit: vi.fn(),
    getGPUFeatureStatus: vi.fn().mockReturnValue({}),
    on: vi.fn((event, fn) => {
      const list = tracks.appOn.get(event) ?? [];
      list.push(fn);
      tracks.appOn.set(event, list);
    })
  },
  // vitest@5: constructor mocks must be function impls to be newable.
  BrowserWindow: vi.fn(function () {
    return WIN;
  }),
  Menu: { buildFromTemplate: vi.fn().mockReturnValue({ popup: vi.fn() }), setApplicationMenu: vi.fn() },
  Tray: vi.fn(function () {
    return { setToolTip: vi.fn(), setContextMenu: vi.fn(), isDestroyed: () => false, on: vi.fn() };
  }),
  session: { defaultSession: { on: vi.fn(), setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() } },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: () => {
      throw new Error('mock safeStorage');
    },
    decryptString: () => {
      throw new Error('mock safeStorage');
    }
  },
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn((channel, fn) => {
      tracks.ipcOn.set(channel, fn);
    })
  },
  shell: { openExternal: vi.fn() },
  nativeImage: {
    createFromPath: vi.fn().mockReturnValue({ isEmpty: () => false, resize: vi.fn() }),
    createEmpty: vi.fn().mockReturnValue({ isEmpty: () => true, resize: vi.fn() })
  },
  dialog: {
    showMessageBox: vi.fn().mockResolvedValue({ response: 1 }),
    showMessageBoxSync: vi.fn().mockReturnValue(1)
  },
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  screen: {
    getPrimaryDisplay: vi.fn().mockReturnValue({ scaleFactor: 1 }),
    getAllDisplays: vi.fn().mockReturnValue([{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }])
  },
  powerSaveBlocker: { start: vi.fn().mockReturnValue(1), stop: vi.fn(), isStarted: vi.fn().mockReturnValue(false) },
  Notification: class {
    static isSupported = vi.fn().mockReturnValue(true);
    on = vi.fn();
    show = vi.fn();
    close = vi.fn();
  }
}));

// Boot runs synchronously through the whenReady().then trick when this import
// evaluates, registering the real hide/show arms and the progress handler.
import '../../src/main/index';

const TRUSTED = { sender: WIN.webContents };

function fire(channel, event, payload) {
  const fn = tracks.ipcOn.get(channel);
  if (!fn) throw new Error(`no ipcMain.on handler registered for ${channel}`);
  return fn(event, payload);
}

/** Fire a window event the real Electron would emit on a state change. */
function fireWin(channel) {
  const fn = tracks.winOn.get(channel);
  if (!fn) throw new Error(`no window handler registered for '${channel}'`);
  fn({ preventDefault: () => undefined });
}

/** A validated progress tick: total > 0 is the MW-114 liveness witness. */
function tick(total) {
  fire('playback:progress', TRUSTED, { current: total > 0 ? 10 : 0, total });
}

describe('windows-006 (S-win-007): throttle posture over the mocked webContents', () => {
  it('boot applies no throttling change (the static boot posture stands)', () => {
    expect(tracks.throttleCalls, 'no setBackgroundThrottling call before a transition').toEqual([]);
  });

  it('hidden with no live session throttles the renderer', () => {
    tracks.visible = true;
    tracks.throttleCalls.length = 0;

    tracks.visible = false;
    fireWin('hide');

    expect(tracks.throttleCalls).toEqual([true]);
  });

  it('a session going live while hidden drops the throttle (play / PiP / SMTC resume)', () => {
    // Same witness every resume path rides: media loaded makes the renderer
    // tick playback:progress with total > 0, which flips transportSessionLive.
    tick(100);

    expect(tracks.throttleCalls).toEqual([true, false]);
  });

  it('repeat ticks do not churn the renderer (change-gated)', () => {
    const before = tracks.throttleCalls.length;
    tick(120);
    tick(140);
    expect(tracks.throttleCalls.length, 'no per-tick setBackgroundThrottling').toBe(before);
  });

  it('the session ending while hidden re-arms the throttle', () => {
    tick(0);

    expect(tracks.throttleCalls.at(-1)).toBe(true);
  });

  it('shown with no live session runs full-rate again', () => {
    tracks.visible = false;
    fireWin('hide');
    const before = tracks.throttleCalls.length; // already throttled: no re-call

    expect(tracks.throttleCalls.length).toBe(before);

    tracks.visible = true;
    fireWin('show');

    expect(tracks.throttleCalls.at(-1)).toBe(false);
  });

  it('a live session keeps the throttle off across a hide/show round-trip', () => {
    tick(200); // live
    tracks.throttleCalls.length = 0;

    tracks.visible = false;
    fireWin('hide');
    tracks.visible = true;
    fireWin('show');

    expect(tracks.throttleCalls, 'hidden but live is exactly the M-WINDOWS-16 case').toEqual([]);
  });
});
