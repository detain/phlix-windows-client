/**
 * @vitest-environment node
 *
 * Main-process hardening pins (W-min206): structural guarantees on
 * src/main/index.ts for the cures whose behavior lives inside the Electron
 * boot path and cannot be exercised per-process in unit scope. Each pin is
 * anchored on INVOCATION shapes, not prose (law: comments naming these
 * literals must not poison the regexes — keep pin forms line-anchored).
 *
 * The file's behavioral exceptions are the windows-006 (S-win-007) block and
 * the windows-013 (S-win-016) block at the bottom: the throttle posture and
 * the unresponsive-renderer recovery are observable through a mocked
 * webContents, so they get BEHAVIORAL legs on top of their shape pins
 * (harness pattern: tests/unit/powerSaveBlocker.test.ts).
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
  // S-win-039 (phlix-windows-021): the registration pin ("the handler calls
  // validateNavigationUrl") is RETIRED here — tests/unit/windowEventReplay
  // .test.ts boots the real main module and replays the live will-navigate
  // arm with fabricated events (escape schemes refused, app:// + http(s)
  // admitted, malformed denied), which convicts the body, not just the
  // registration call.
  it('setWindowOpenHandler keeps the external-only law (popups never self-navigate)', () => {
    const idx = main.indexOf('setWindowOpenHandler');
    expect(main.slice(idx, idx + 300)).toMatch('validateExternalUrl(url)');
  });
});

describe('M-WINDOWS-19: protocol registration is one honest call', () => {
  it('the dead if/else is gone — single setAsDefaultProtocolClient call', () => {
    const idx = main.indexOf('function setAsDefaultProtocolClient');
    // 1400 -> 1800: windows-071 (S-win-002) grew the function's preamble
    // comment (plain-argv law); the window must still reach the call site.
    const slice = main.slice(idx, idx + 1800);
    expect(slice).toMatch('app.setAsDefaultProtocolClient(');
    expect((slice.match(/app\.setAsDefaultProtocolClient\(/g) ?? []).length).toBe(1);
    expect(slice).not.toMatch(/if\s*\(app\.isPackaged\)/);
  });
});

describe('M-WINDOWS-23: dev posture of the updater', () => {
  it('automatic checks only arm when packaged — and never under Store identity (windows-001)', () => {
    // windows-001 (S-win-001) rotation: the gate grew its second clause. An
    // MSIX install has no feed to check (the appx carries no app-update.yml,
    // CI-belted) and the Store owns updates, so BOTH the boot one-shot and
    // the 6h periodic must stay unscheduled there — packaging alone no longer
    // arms anything.
    expect(main).toMatch(/if\s*\(app\.isPackaged && !hasMsixPackageIdentity\(\)\)\s*\{[^}]*setTimeout\([\s\S]{0,80}?autoUpdater\.checkForUpdates/s);
    expect(main).toMatch(/if\s*\(app\.isPackaged && !hasMsixPackageIdentity\(\)\)\s*\{[\s\S]{0,600}?_updateCheckTimer = setInterval/);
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
    // Fix r1 (review d23dw MAJ): the stall-latch release the gone arm now
    // carries grew it again — 1600 -> 2000, same law.
    // S-win-010 (windows-063): the per-window step-mirror zero joins the
    // m13/MW-114 fold — 2000 -> 2200, same law, same bounded region.
    const slice = main.slice(idx, idx + 2200);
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
  it('the claim is win32-guarded, packaged-gated, identity-skipped, and lives in the whenReady boot path', () => {
    const callAt = main.indexOf("app.setAppUserModelId('");
    expect(callAt).toBeGreaterThan(-1);
    const readyAt = main.indexOf('app.whenReady().then');
    expect(readyAt).toBeGreaterThan(-1);
    expect(callAt).toBeGreaterThan(readyAt);
    // windows-048 (S-win-002): under MSIX package identity the AUMID comes
    // from the AppxManifest; forcing the NSIS GUID here mis-attributes
    // notifications/Action Center in Store installs — the claim must be
    // skipped when hasMsixPackageIdentity() is true.
    expect(main.slice(callAt - 200, callAt)).toMatch(
      /if \(process\.platform === 'win32' && app\.isPackaged && !hasMsixPackageIdentity\(\)\) \{/
    );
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

describe('windows-013 (S-win-016): the hung renderer gets a notice, a timed prompt, a stale gate', () => {
  it('webContents.on unresponsive arms notice + timed prompt beside the gone-handling region', () => {
    const idx = main.indexOf("webContents.on('unresponsive'");
    expect(idx, 'the arm registers on webContents').toBeGreaterThan(-1);
    // "new arms beside gone-handling": the gone arm registers first, the
    // stall arm follows it in the same window-event region.
    expect(idx).toBeGreaterThan(main.indexOf("on('render-process-gone'"));
    const slice = main.slice(idx, idx + 1400);
    expect(slice).toMatch("notifyUser(t('crash.stalledTitle'), t('crash.stalledBody')");
    expect(slice).toMatch("budget: 'renderer-stall'");
    expect(slice).toMatch('_unresponsivePromptTimer = setTimeout(');
    expect(slice).toMatch('UNRESPONSIVE_PROMPT_GRACE_MS');
    expect(slice).toMatch('crashRecoveryDialog()');
  });
  it('the notice is per-stall deduped: re-entry returns before the toast', () => {
    const idx = main.indexOf("webContents.on('unresponsive'");
    const slice = main.slice(idx, idx + 400);
    expect(slice).toMatch(/if \(rendererUnresponsive\) return;/);
  });
  it('responsive clears the state and cancels the armed prompt', () => {
    const idx = main.indexOf("webContents.on('responsive'");
    expect(idx).toBeGreaterThan(-1);
    const slice = main.slice(idx, idx + 700);
    expect(slice).toMatch('rendererUnresponsive = false;');
    expect(slice).toMatch('clearTimeout(_unresponsivePromptTimer)');
  });
  it('all three renderer mirror writers are stale-gated during a stall', () => {
    const thumbar = main.slice(
      main.indexOf("ipcMain.on('thumbar:update'"),
      main.indexOf("ipcMain.on('playback:progress'")
    );
    expect(thumbar).toMatch(/if \(rendererUnresponsive\) return;/);
    const progress = main.slice(
      main.indexOf("ipcMain.on('playback:progress'"),
      main.indexOf("ipcMain.on('power:update'")
    );
    expect(progress).toMatch(/if \(rendererUnresponsive\) return;/);
    // fix r1 (review d23dw minor): power:update carries the same
    // renderer-derived playing flag into the display-sleep blocker and the
    // tray tooltip — the stale-gate coverage claim must match the handlers.
    const power = main.slice(
      main.indexOf("ipcMain.on('power:update'"),
      main.indexOf("ipcMain.on('shell:renderer-error'")
    );
    expect(power).toMatch(/if \(rendererUnresponsive\) return;/);
  });
  it('the latch has exits beyond responsive: gone, closed and document-swap arms all clear it', () => {
    // fix r1 (review d23dw major): 'responsive' is not the only way a hang
    // ends — one that dies in the crash path or is recovered by a document
    // swap must not strand the mirror gate shut for the life of the app, and
    // must not let the armed grace timer nag behind the crash dialog.
    const gone = main.slice(
      main.indexOf("on('render-process-gone'"),
      main.indexOf("webContents.on('unresponsive'")
    );
    expect(gone, 'process death releases the latch').toMatch(/rendererUnresponsive = false;/);
    expect(gone).toMatch(/clearTimeout\(_unresponsivePromptTimer\)/);
    const closed = main.slice(
      main.indexOf("mainWindow.on('closed'"),
      main.indexOf("mainWindow.on('resize'")
    );
    expect(closed, 'window close releases the latch').toMatch(/rendererUnresponsive = false;/);
    expect(closed).toMatch(/clearTimeout\(_unresponsivePromptTimer\)/);
    const swap = main.slice(
      main.indexOf("webContents.on('did-start-loading'"),
      main.indexOf("webContents.on('page-title-updated'")
    );
    expect(swap, 'a document swap releases the latch').toMatch(/rendererUnresponsive = false;/);
    expect(swap).toMatch(/clearTimeout\(_unresponsivePromptTimer\)/);
  });
  it('the stall flag is module state and before-quit cancels the armed prompt', () => {
    expect(main).toMatch(/^let rendererUnresponsive = false;$/m);
    const quit = main.slice(main.indexOf("app.on('before-quit'"));
    expect(quit).toMatch('clearTimeout(_unresponsivePromptTimer)');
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
    /** webContents-scoped handlers (windows-013: unresponsive/responsive). */
    wcOn: new Map(),
    /** Notification instances constructed through notifyUser. */
    notifications: [],
    /** Every setThumbarButtons argument, in order (windows-013 SMTC observable). */
    thumbarCalls: [],
    /** Every webContents.reload() call (windows-013 prompt acceptance). */
    reloads: [],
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
    setThumbarButtons: (buttons) => {
      t.thumbarCalls.push(buttons);
    },
    webContents: {
      send: () => undefined,
      setWindowOpenHandler: () => undefined,
      // windows-013: the unresponsive/responsive arms register here — the
      // harness must RECORD, not no-op, or the behavioral legs cannot fire
      // what they pin. (Registration-only webContents handlers stay
      // unexercised elsewhere, exactly as before.)
      on: (channel, fn) => {
        t.wcOn.set(channel, fn);
      },
      openDevTools: () => undefined,
      setBackgroundThrottling: (value) => {
        t.throttleCalls.push(value);
      },
      // the crashRecoveryDialog reload path: app:// shell + reload().
      getURL: () => 'app://-/index.html',
      reload: () => {
        t.reloads.push(true);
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
    constructor(options) {
      this.options = options;
      tracks.notifications.push(this);
    }
    on = vi.fn();
    show = vi.fn();
    close = vi.fn();
  }
}));

// Boot runs synchronously through the whenReady().then trick when this import
// evaluates, registering the real hide/show arms and the progress handler.
import '../../src/main/index';
// windows-013: the mocked dialog module namespace — the same vi.mock factory
// the real module resolves 'electron' to, so call counts are shared.
import { dialog as electronDialog, powerSaveBlocker } from 'electron';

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

/** Fire a webContents event the real renderer process would emit. */
function fireWC(channel, ...args) {
  const fn = tracks.wcOn.get(channel);
  if (!fn) throw new Error(`no webContents handler registered for '${channel}'`);
  fn({ preventDefault: () => undefined }, ...args);
}

/** A validated progress tick: the explicit live field is the MW-114 liveness
 *  witness (windows-009 / S-win-010 — total > 0 was the old inference and a
 *  durationless live stream legitimately reports total 0). */
function tick(total) {
  fire('playback:progress', TRUSTED, { current: total > 0 ? 10 : 0, total, live: total > 0 });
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
    // tick playback:progress with live: true, which flips transportSessionLive.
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

// ---------------------------------------------------------------------------
// windows-013 (S-win-016): BEHAVIORAL legs for the unresponsive-renderer arm.
// The acceptance demands the handler BODIES run, not just their registration:
// these legs fire the recorded webContents events against the same harness
// and watch the notice, the timed prompt and the stale-gated SMTC mirrors.
// Red-first against the pre-change shell: with no 'unresponsive'/'responsive'
// registration, fireWC throws and every leg below fails.
// ---------------------------------------------------------------------------

describe('windows-013 (S-win-016): stall notice, timed prompt, stale-gated mirrors', () => {
  const GRACE_MS = 10_000;
  const platformWas = process.platform;

  beforeEach(() => {
    // The grace literal the legs advance past must stay the arm's literal.
    expect(main).toMatch(/^const UNRESPONSIVE_PROMPT_GRACE_MS = 10_000;$/m);
    // win32 so the SMTC mirror (the thumbar trio) is a real observable —
    // the phlix-windows-014 guard returns early on every other platform.
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
    tracks.notifications.length = 0;
    tracks.reloads.length = 0;
    electronDialog.showMessageBox.mockClear();
    // Deterministic baseline: stall flag cleared (a no-op when honest),
    // window visible, session dead, isPlaying false.
    fireWC('responsive');
    if (!tracks.visible) {
      tracks.visible = true;
      fireWin('show');
    }
    tick(0);
    fire('thumbar:update', TRUSTED, { playing: false });
  });

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: platformWas, configurable: true });
    vi.useRealTimers();
  });

  it('a stall toasts once, gates the mirrors, and the prompt lands only after the grace window', async () => {
    vi.useFakeTimers();
    electronDialog.showMessageBox.mockResolvedValue({ response: 0 });
    const thumbarBase = tracks.thumbarCalls.length;

    fireWC('unresponsive');

    // the notice: one toast carrying the stall copy
    expect(tracks.notifications.length).toBe(1);
    expect(tracks.notifications[0].options.title).toBe('Window not responding');
    expect(tracks.notifications[0].options.body).toContain('stopped responding');

    // Electron re-emits the event — the dedupe keeps it ONE notice per stall
    fireWC('unresponsive');
    expect(tracks.notifications.length).toBe(1);

    // stale-gate: mirror reports from the hung renderer move NOTHING
    fire('thumbar:update', TRUSTED, { playing: true });
    tick(100);
    expect(tracks.thumbarCalls.length, 'no SMTC rebuild off a hung renderer').toBe(thumbarBase);

    // the reload prompt is TIMED, never immediate
    expect(electronDialog.showMessageBox).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(GRACE_MS - 1);
    expect(electronDialog.showMessageBox, 'nothing before the grace window').not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(electronDialog.showMessageBox, 'still stalled after the grace window → the crash affordance').toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(tracks.reloads, 'the affirmative reloads the app:// shell').toEqual([true]);

    // 'responsive' re-opens the gate: the next report and the next tick land
    fireWC('responsive');
    fire('thumbar:update', TRUSTED, { playing: true });
    expect(tracks.thumbarCalls.length).toBe(thumbarBase + 1);
    tick(100);
    expect(tracks.thumbarCalls.length, 'the liveness transition refreshes the surfaces again').toBe(thumbarBase + 2);

    // a NEW stall earns a NEW notice — per-stall dedupe, not a once-ever latch
    fireWC('unresponsive');
    expect(tracks.notifications.length).toBe(2);
    fireWC('responsive');
  });

  it('a stall that self-heals inside the grace window never earns the modal', async () => {
    vi.useFakeTimers();

    fireWC('unresponsive');
    await vi.advanceTimersByTimeAsync(GRACE_MS / 2);
    fireWC('responsive');
    await vi.advanceTimersByTimeAsync(GRACE_MS * 3);

    expect(electronDialog.showMessageBox, 'the armed prompt was cancelled by recovery').not.toHaveBeenCalled();
    expect(tracks.reloads).toEqual([]);
    // the gate is open again: a mirror report rebuilds the trio
    const base = tracks.thumbarCalls.length;
    fire('thumbar:update', TRUSTED, { playing: true });
    expect(tracks.thumbarCalls.length).toBe(base + 1);
  });

  // fix r1 (review d23dw): the three legs below pin the exits the verdict
  // found missing. Each advances the fake clock past the 60s renderer-stall
  // toast window before firing, so a leg's notice is never silently dropped
  // by the two-token budget a sibling leg already spent (the info finding's
  // flake trap) — the sliding window ages out instead of leaking across legs.
  it('a stall that dies in the crash path shows ONE dialog and re-opens the gate', async () => {
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(60_001); // fresh toast window
    const thumbarBase = tracks.thumbarCalls.length;

    fireWC('unresponsive');
    expect(tracks.notifications.length, 'the stall toasts').toBe(1);

    // The hang ends in death inside the grace window: the gone arm shows the
    // crash dialog immediately AND must cancel the still-armed grace prompt.
    fireWC('render-process-gone', { reason: 'crashed' });
    expect(electronDialog.showMessageBox, 'the crash dialog lands').toHaveBeenCalledTimes(1);

    // Advance past the grace window: the cancelled timer must NOT nag a second
    // dialog over the already-recovering window.
    await vi.advanceTimersByTimeAsync(GRACE_MS + 1);
    expect(electronDialog.showMessageBox, 'no duplicate reload nag').toHaveBeenCalledTimes(1);

    // The latch released with the death: a mirror report from the recovered
    // renderer moves the surface again (the mirrors were zeroed, so this is a
    // real transition).
    fire('thumbar:update', TRUSTED, { playing: true });
    expect(tracks.thumbarCalls.length, 'the gate is open after death').toBe(thumbarBase + 1);
  });

  it('a stall recovered by a document swap re-opens the gate without a responsive event', async () => {
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(60_001); // fresh toast window
    const thumbarBase = tracks.thumbarCalls.length;

    fireWC('unresponsive');
    // gate shut: a mirror report moves nothing
    fire('thumbar:update', TRUSTED, { playing: true });
    expect(tracks.thumbarCalls.length, 'still gated before the swap').toBe(thumbarBase);

    // The recovery the prompt itself recommends is a reload — did-start-loading
    // is the one event every reload passes through, and Electron never
    // promises a 'responsive' for the fresh document.
    fireWC('did-start-loading');

    // gate open: the same report lands now, and the armed prompt is cancelled.
    fire('thumbar:update', TRUSTED, { playing: true });
    expect(tracks.thumbarCalls.length, 'the swap re-opened the gate').toBe(thumbarBase + 1);
    await vi.advanceTimersByTimeAsync(GRACE_MS + 1);
    expect(electronDialog.showMessageBox, 'the swap cancelled the armed prompt').not.toHaveBeenCalled();
  });

  it('power:update is stale-gated too — a fossil playing report cannot move the blocker during a hang', async () => {
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(60_001); // fresh toast window
    powerSaveBlocker.start.mockClear();

    fireWC('unresponsive');
    // gate shut: the pre-stall fossil cannot re-arm the display-sleep blocker
    fire('power:update', TRUSTED, { playing: true });
    expect(powerSaveBlocker.start, 'no blocker move while hung').not.toHaveBeenCalled();

    // gate open: recovery re-arms the surface off a live report
    fireWC('responsive');
    fire('power:update', TRUSTED, { playing: true });
    expect(powerSaveBlocker.start, 'the report lands once the gate re-opens').toHaveBeenCalledTimes(1);
  });
});
