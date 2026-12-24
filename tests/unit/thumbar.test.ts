/**
 * @vitest-environment node
 *
 * Tests for W4.5: taskbar thumbnail toolbar buttons and taskbar progress bar.
 *
 * Verifies:
 * - setupThumbarButtons() is exported from main/index.ts
 * - thumbar:update IPC handler is registered
 * - playback:progress IPC handler is registered
 * - preload exposes updateThumbar (ipcRenderer.send)
 * - preload exposes setPlaybackProgress (ipcRenderer.send)
 */

import { describe, it, expect, vi, afterAll, type Mock } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { t } from '../../src/main/i18n';
import { buildThumbarButtons, type ThumbarGlyphName } from '../../src/main/transportSurfaces';

const PROJECT_ROOT = resolve(__dirname, '../..');

const mainSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8');
const preloadSource = readFileSync(resolve(PROJECT_ROOT, 'src/preload/index.ts'), 'utf-8');
// windows-024 (S-win-042): the trio's shape and click bodies moved to the
// invokable builder in src/main/transportSurfaces.ts so a spec can EXECUTE
// them (see the S-win-042 describe at the bottom). The structural pins below
// are demoted to era tripwires: they scan BOTH files and pin the law (a
// three-button trio with per-leg glyphs), not the address (inline index.ts).
const surfacesSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/transportSurfaces.ts'), 'utf-8');
const transportSource = mainSource + '\n' + surfacesSource;

describe('thumbar buttons (W4.5)', () => {
  it('setupThumbarButtons is exported from main/index.ts', () => {
    // The function is defined and exported so it can be called from createWindow
    expect(mainSource).toMatch(/export\s+function\s+setupThumbarButtons\s*\(\s*\)/);
  });

  it('setupThumbarButtons calls mainWindow.setThumbarButtons with an array of buttons', () => {
    // The function should call setThumbarButtons with buttons array
    expect(mainSource).toMatch(/mainWindow\.setThumbarButtons\s*\(\s*buttons\s*\)/);
  });

  it('setupThumbarButtons uses nativeImage.createFromPath with build/icon.png', () => {
    expect(mainSource).toMatch(/nativeImage\.createFromPath\s*\(\s*iconPath\s*\)/);
    expect(mainSource).toMatch(/build[/\\]icon\.png/);
  });

  it('thumbar buttons array has 3 entries: previous, play-pause, next', () => {
    // Should have three ThumbarButton entries in the buttons array
    const buttonsDef = transportSource.match(/const buttons: ThumbarButton\[\] = \[[\s\S]*?\];/);
    expect(buttonsDef).not.toBeNull();
    // Count the tooltip entries to confirm 3 buttons
    const tooltips = (buttonsDef![0].match(/tooltip:/g) || []).length;
    expect(tooltips).toBe(3);
  });

  // MW-115 [review windows__gameux 6]: the trio must render DISTINCT media
  // glyphs, not three copies of one resized square. The shared-icon path is
  // demoted to the missing-asset fallback inside loadThumbarGlyph (the
  // createFromPath(iconPath)/build/icon.png legs above still hold there).
  // windows-024 (S-win-042): the trio is built in transportSurfaces.ts and
  // the glyph arrives through the injected `glyph` dep — the loader (and its
  // fallback) stays in index.ts. The pin names the law: per-leg distinct
  // glyphs, center switching with play state — not the call-site file.
  it('each button loads its own 16x16 transport glyph; the center switches with play state (MW-115)', () => {
    for (const glyph of ['thumbar-previous', 'thumbar-play', 'thumbar-pause', 'thumbar-next']) {
      expect(mainSource, `missing glyph file reference: ${glyph}.png`).toContain(`${glyph}.png`);
    }
    expect(surfacesSource).toMatch(/icon:\s*glyph\('thumbar-previous'\)/);
    expect(surfacesSource).toMatch(/icon:\s*glyph\(state\.playing \? 'thumbar-pause' : 'thumbar-play'\)/);
    expect(surfacesSource).toMatch(/icon:\s*glyph\('thumbar-next'\)/);
    // Robustness law: the loader keeps the resized-icon fallback — never a
    // crash on a missing asset.
    expect(mainSource).toMatch(/function loadThumbarGlyph[\s\S]*?createFromPath\(iconPath\)[\s\S]*?resize\(\{\s*width:\s*16,\s*height:\s*16\s*\}\)/);
  });
});

describe('thumbar:update IPC channel (W4.5)', () => {
  it('main process registers ipcMain.on handler for thumbar:update', () => {
    expect(mainSource).toMatch(/ipcMain\.on\s*\(\s*['"]thumbar:update['"]\s*,/);
  });

  it('thumbar:update handler calls updateThumbarPlayState with the playing boolean', () => {
    expect(mainSource).toMatch(/updateThumbarPlayState\s*\(\s*state\.playing\s*\)/);
  });

  it('preload exposes updateThumbar that sends thumbar:update', () => {
    // Should be ipcRenderer.send('thumbar:update', state)
    expect(preloadSource).toMatch(/ipcRenderer\.send\s*\(\s*['"]thumbar:update['"]\s*,\s*state\s*\)/);
  });
});

describe('playback:progress IPC channel (W4.5)', () => {
  it('main process registers ipcMain.on handler for playback:progress', () => {
    expect(mainSource).toMatch(/ipcMain\.on\s*\(\s*['"]playback:progress['"]\s*,/);
  });

  it('playback:progress handler updates taskbar progress bar', () => {
    // windows-063 (S-win-010): the arms route through the quantized
    // reporter — indeterminate (2) for a live session without a timeline,
    // the fraction while one runs, and -1 to clear on end/no-media.
    expect(mainSource).toMatch(/reportProgressBar\(-1\);/);
    expect(mainSource).toMatch(/reportProgressBar\(2\);/);
    expect(mainSource).toMatch(/reportProgressBar\(current \/ total\);/);
    // The reporter is the ONLY window-facing setProgressBar call and it is
    // change-gated: a native call per unchanged percentage is the churn
    // windows-063 named. The dedup lives inside the reporter, so the pin
    // slices the reporter, then the handler.
    const reporter = mainSource.slice(
      mainSource.indexOf('function reportProgressBar'),
      mainSource.indexOf("ipcMain.on('playback:progress'")
    );
    expect(reporter).toMatch(/step === lastProgressBarStep[\s\S]{0,80}?return;/);
    const handler = mainSource.slice(
      mainSource.indexOf("ipcMain.on('playback:progress'"),
      mainSource.indexOf("ipcMain.on('power:update'")
    );
    expect(handler).not.toMatch(/\.setProgressBar\(/);
  });

  it('preload exposes setPlaybackProgress that sends playback:progress', () => {
    // Should be ipcRenderer.send('playback:progress', { current, total, live })
    // — windows-009 (S-win-010): the explicit live witness rides the tick.
    expect(preloadSource).toMatch(/ipcRenderer\.send\s*\(\s*['"]playback:progress['"]\s*,\s*\{\s*current,\s*total,\s*live\s*\}\s*\)/);
  });
});

describe('integration: bridge wires thumbar and progress calls (W4.5)', () => {
  it('electronBridge calls updateThumbar after play/pause toggle', () => {
    const bridgeSource = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/electronBridge.ts'), 'utf-8');
    // W4.5 fix: updateThumbar receives willBePlaying (known state before async play/pause)
    expect(bridgeSource).toMatch(/updateThumbar\s*\?\.\s*\(\s*\{\s*playing:\s*willBePlaying\s*\}\s*\)/);
  });

  it('electronBridge calls setPlaybackProgress after play/pause toggle', () => {
    const bridgeSource = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/electronBridge.ts'), 'utf-8');
    // windows-009 (S-win-010): the tick rides the progressTick clamp and the
    // explicit live witness, not the raw store numbers (Infinity/NaN would
    // be refused by main's m5 gate).
    expect(bridgeSource).toMatch(/const \[tickPosition, tickDuration\] = progressTick\(player\);\n {6}api\.setPlaybackProgress\s*\?\.\s*\(\s*tickPosition,\s*tickDuration,\s*true\s*\)/);
  });

  it('electronBridge calls setPlaybackProgress after rewind', () => {
    const bridgeSource = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/electronBridge.ts'), 'utf-8');
    // Inside onMediaRewind handler
    const rewindHandler = bridgeSource.match(/onMediaRewind[\s\S]*?seekBy[\s\S]*?\}/);
    expect(rewindHandler && rewindHandler[0]).toMatch(/setPlaybackProgress\s*\?\./);
  });

  it('electronBridge calls setPlaybackProgress after forward', () => {
    const bridgeSource = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/electronBridge.ts'), 'utf-8');
    // Inside onMediaForward handler
    const forwardHandler = bridgeSource.match(/onMediaForward[\s\S]*?seekBy[\s\S]*?\}/);
    expect(forwardHandler && forwardHandler[0]).toMatch(/setPlaybackProgress\s*\?\./);
  });
});

describe('type definitions (W4.5)', () => {
  it('electron.d.ts declares updateThumbar with correct signature', () => {
    const typesSource = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/types/electron.d.ts'), 'utf-8');
    expect(typesSource).toMatch(/updateThumbar:\s*\(\s*state:\s*\{\s*playing:\s*boolean\s*\}\s*\)\s*=>\s*void/);
  });

  it('electron.d.ts declares setPlaybackProgress with correct signature', () => {
    const typesSource = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/types/electron.d.ts'), 'utf-8');
    // windows-009 (S-win-010): the live witness joins the wire.
    // fix r1 (review d23gw minor): REQUIRED, not optional — main's m5 gate
    // refuses a tick whose live is not a boolean, so an optional `live?`
    // let a 2-arg call type-check into a silent runtime drop.
    expect(typesSource).toMatch(/setPlaybackProgress:\s*\(\s*current:\s*number\s*,\s*total:\s*number,\s*live:\s*boolean\s*\)\s*=>\s*void/);
  });
});

// WIN-S9 (carry of WIN-39): the thumbar rebuilds on every play-state flip, so
// each glyph is decoded ONCE and memoized. Pin the memo so a refactor back to
// a per-rebuild createFromPath redden.
describe('WIN-39 thumbar glyph memo', () => {
  it('loadThumbarGlyph reads a module-level Map cache before decoding, and stores the decode', () => {
    expect(mainSource).toMatch(/const thumbarGlyphCache = new Map<ThumbarGlyphName, Electron\.NativeImage>\(\)/);
    const loader = mainSource.match(/function loadThumbarGlyph\([\s\S]*?\n}\n/);
    expect(loader).not.toBeNull();
    const body = loader![0];
    const getAt = body.indexOf('thumbarGlyphCache.get(glyph)');
    const decodeAt = body.indexOf('decodeThumbarGlyph(glyph)');
    const setAt = body.indexOf('thumbarGlyphCache.set(glyph');
    expect(getAt).toBeGreaterThan(-1);
    expect(decodeAt).toBeGreaterThan(getAt); // cache hit returns before any decode
    expect(setAt).toBeGreaterThan(decodeAt);
    expect(body).toMatch(/if \(cached\) return cached;/);
  });

  it('only the memoizing loader decodes glyph files (no direct per-rebuild createFromPath of a glyph)', () => {
    const decoders = mainSource.match(/createFromPath\(path\.join\(__dirname, '..\/..\/build', THUMBAR_GLYPH_FILES/g) ?? [];
    expect(decoders).toHaveLength(1);
    expect(mainSource).not.toMatch(/setupThumbarButtons[\s\S]{0,200}createFromPath\(path\.join\(__dirname, '..\/..\/build', THUMBAR_GLYPH_FILES/);
  });
});

// ---------------------------------------------------------------------------
// phlix-windows-014 — win32 guards around OS-chrome APIs (thumbar/progress/activate)
// ---------------------------------------------------------------------------
// The thumbar trio and the taskbar progress bar are Windows shell chrome.
// Electron tolerated the calls on other platforms as SILENT no-ops — on a
// Linux dev host that told you nothing. src/main/index.ts now skips them
// explicitly. Pins below: (1) source-level ordering — each guarded call sits
// behind its platform check; (2) runtime — boot the real main process under a
// recording electron mock (harness pattern: deepLinkDrain.test.ts) and PROVE
// the non-Windows skip and the unchanged Windows path.

const chrome = vi.hoisted(() => {
  interface RecordedWindow {
    state: { destroyed: boolean; minimized: boolean; visible: boolean };
    handlers: Map<string, Array<(event?: unknown, ...args: unknown[]) => void>>;
    setThumbarButtons: Mock;
    setProgressBar: Mock;
    webContents: {
      handlers: Map<string, Array<(event?: unknown, ...args: unknown[]) => void>>;
      send: Mock;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  }
  return {
    windows: [] as RecordedWindow[],
    appHandlers: new Map<string, Array<(event: unknown, ...args: unknown[]) => void>>(),
    ipcOnHandlers: new Map<string, (...args: unknown[]) => unknown>(),
    logs: [] as unknown[][]
  };
});

function makeChromeWindow(): (typeof chrome.windows)[number] {
  const state = { destroyed: false, minimized: false, visible: false };
  const handlers = new Map<string, Array<(event?: unknown, ...args: unknown[]) => void>>();
  const wcHandlers = new Map<string, Array<(event?: unknown, ...args: unknown[]) => void>>();
  return {
    state,
    handlers,
    isDestroyed: () => state.destroyed,
    isMinimized: () => state.minimized,
    isVisible: () => state.visible,
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    getBounds: () => ({ x: 0, y: 0, width: 1280, height: 870 }),
    setBounds: vi.fn(),
    setMenuBarVisibility: vi.fn(),
    isMaximized: () => false,
    maximize: vi.fn(),
    hide: vi.fn(),
    close: vi.fn(),
    setAlwaysOnTop: vi.fn(),
    isFullScreen: () => false,
    setFullScreen: vi.fn(),
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    on: vi.fn((event: string, handler: (event?: unknown, ...args: unknown[]) => void) => {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
    }),
    once: vi.fn((event: string, handler: (event?: unknown, ...args: unknown[]) => void) => {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
    }),
    setThumbarButtons: vi.fn(),
    setProgressBar: vi.fn(),
    webContents: {
      handlers: wcHandlers,
      send: vi.fn(),
      setWindowOpenHandler: vi.fn(() => ({ action: 'deny' })),
      openDevTools: vi.fn(),
      on: vi.fn((event: string, handler: (event?: unknown, ...args: unknown[]) => void) => {
        const list = wcHandlers.get(event) ?? [];
        list.push(handler);
        wcHandlers.set(event, list);
      }),
      setBackgroundThrottling: vi.fn()
    }
  };
}

vi.mock('electron-log', () => ({
  default: {
    initialize: vi.fn(),
    info: vi.fn((...args: unknown[]) => void chrome.logs.push(args)),
    warn: vi.fn((...args: unknown[]) => void chrome.logs.push(args)),
    error: vi.fn((...args: unknown[]) => void chrome.logs.push(args)),
    debug: vi.fn()
  }
}));

vi.mock('electron-store', () => ({
  default: vi.fn(function () {
    return {
      get: vi.fn((_key: string, fallback?: unknown) => fallback ?? null),
      set: vi.fn()
    };
  })
}));

vi.mock('../../src/main/pathUtils', () => ({ isPathSafe: vi.fn(() => true) }));
// Extended stub set mirrors deepLinkDrain.test.ts (M-WINDOWS-34).
vi.mock('../../src/main/urlValidator', () => ({
  validateExternalUrl: vi.fn(() => true),
  validateNavigationUrl: vi.fn(() => true),
  isFetchableApiBase: vi.fn(() => true),
  summarizeUrlForLog: vi.fn((u: unknown) => String(u)),
  scrubErrorForLog: vi.fn((e: unknown) => String(e))
}));

vi.mock('electron-updater', () => ({
  autoUpdater: {
    on: vi.fn(),
    checkForUpdates: vi.fn(() => Promise.resolve()),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
    autoDownload: false,
    autoInstallOnAppQuit: false
  }
}));

vi.mock('electron', () => {
  return {
    powerMonitor: { on: vi.fn() },
    app: {
      getPath: vi.fn(() => '/tmp'),
      getVersion: vi.fn(() => '1.0.0'),
      getLocale: vi.fn(() => 'en'),
      isPackaged: false,
      whenReady: vi.fn(() => Promise.resolve()),
      quit: vi.fn(),
      setAsDefaultProtocolClient: vi.fn(),
      // phlix-windows-054: the win32 boot legs now reach the AUMID claim.
      setAppUserModelId: vi.fn(),
      disableHardwareAcceleration: vi.fn(),
      on: vi.fn((event: string, handler: (event: unknown, ...args: unknown[]) => void) => {
        const list = chrome.appHandlers.get(event) ?? [];
        list.push(handler);
        chrome.appHandlers.set(event, list);
      }),
      once: vi.fn(),
      requestSingleInstanceLock: vi.fn(() => true)
    },
    // vitest@5: constructor mocks must be function/class (arrow impls are not newable).
    BrowserWindow: Object.assign(
      vi.fn(function () {
        const win = makeChromeWindow();
        chrome.windows.push(win);
        return win;
      }),
      { getAllWindows: vi.fn(() => []) }
    ),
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
      on: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
        chrome.ipcOnHandlers.set(channel, handler);
      })
    },
    protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() },
    shell: { openExternal: vi.fn() },
    nativeImage: {
      createFromPath: vi.fn(() => ({ isEmpty: vi.fn(() => false), resize: vi.fn(() => ({})) }))
    },
    Menu: {
      buildFromTemplate: vi.fn(() => ({})),
      setApplicationMenu: vi.fn()
    },
    Tray: vi.fn(function () {
      return {
        setToolTip: vi.fn(),
        setContextMenu: vi.fn(),
        isDestroyed: vi.fn(() => false),
        on: vi.fn()
      };
    }),
    dialog: {
      showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
      showMessageBox: vi.fn(() => Promise.resolve({ response: 0 }))
    },
    screen: {
      getAllDisplays: vi.fn(() => [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }]),
      getPrimaryDisplay: vi.fn(() => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }))
    },
    powerSaveBlocker: { isStarted: vi.fn(() => false), start: vi.fn(() => 1), stop: vi.fn() },
    Notification: Object.assign(
      vi.fn(function () {
        return { on: vi.fn(), show: vi.fn() };
      }),
      { isSupported: vi.fn(() => true) }
    )
  };
});

function setPlatform(value: string): void {
  // Node exposes process.platform as a configurable own/prototype property;
  // a plain assignment is a silent no-op — defineProperty is the probe-safe form.
  Object.defineProperty(process, 'platform', { value, configurable: true });
}

const HOST_PLATFORM = process.platform;

afterAll(() => {
  setPlatform(HOST_PLATFORM);
});

async function bootMain(): Promise<(typeof chrome.windows)[number]> {
  vi.resetModules();
  chrome.windows.length = 0;
  chrome.appHandlers.clear();
  chrome.ipcOnHandlers.clear();
  chrome.logs.length = 0;
  await import('../../src/main/index');
  // Drain the whenReady().then microtasks so the boot window exists.
  await new Promise((resolveTick) => setTimeout(resolveTick, 0));
  const win = chrome.windows[chrome.windows.length - 1];
  if (!win) {
    throw new Error('boot did not construct the main window fake — wiring is untestable');
  }
  return win;
}

function ipcOn(channel: string): (...args: unknown[]) => unknown {
  const handler = chrome.ipcOnHandlers.get(channel);
  if (!handler) {
    throw new Error(`main never registered ipcMain.on('${channel}')`);
  }
  return handler;
}

describe('phlix-windows-014 — win32 chrome guard (source pins)', () => {
  it('setupThumbarButtons skips non-win32 BEFORE it builds or reaches the call', () => {
    const fnStart = mainSource.indexOf('export function setupThumbarButtons');
    expect(fnStart).toBeGreaterThan(-1);
    const callAt = mainSource.indexOf('mainWindow.setThumbarButtons(buttons)', fnStart);
    const guardAt = mainSource.indexOf("process.platform !== 'win32'", fnStart);
    expect(guardAt).toBeGreaterThan(-1);
    expect(guardAt).toBeLessThan(callAt);
    // The guard must live inside the function body, not merely above it:
    // nothing between the guard and the call may close the function first.
    const between = mainSource.slice(guardAt, callAt);
    expect(between).not.toMatch(/\n}\n/);
  });

  it('every setProgressBar arm in playback:progress sits behind its own win32 guard', () => {
    // windows-063 (S-win-010): the three chrome arms collapsed into the one
    // quantized reporter — the win32 guard now lives inside it, so the
    // explicit-skip law covers every mode in a single place. The reporter
    // must be the only window-facing setProgressBar call.
    expect(mainSource).toMatch(/function reportProgressBar\(mode: number\): void \{\n {2}if \(process\.platform !== 'win32'\) return;/);
    expect(mainSource).toMatch(/mainWindow\?\.setProgressBar\(step\);/);
    const handler = mainSource.slice(
      mainSource.indexOf("ipcMain.on('playback:progress'"),
      mainSource.indexOf("ipcMain.on('power:update'")
    );
    expect(handler).not.toMatch(/\.setProgressBar\(/);
    // And the handler reaches the bar only through the reporter.
    expect(handler).toMatch(/reportProgressBar\(-1\);/);
    expect(handler).toMatch(/reportProgressBar\(2\);/);
    expect(handler).toMatch(/reportProgressBar\(current \/ total\);/);
  });

  it('the cleared-session tray tooltip legs stay platform-neutral', () => {
    // M-WINDOWS-37 must NOT be smuggled behind the win32 guard: the tray is
    // cross-platform, so the tooltip retirement runs on every host.
    // windows-009: the no-media clear arm is keyed on the live witness.
    const chain = mainSource.match(/if \(!live\) \{[\s\S]*?syncTrayTooltip\(\);\s*\}/);
    expect(chain).not.toBeNull();
    const tooltipAt = chain![0].indexOf('trayTooltipPlaying = false');
    const guardAt = chain![0].indexOf('reportProgressBar(-1)');
    expect(tooltipAt).toBeGreaterThan(guardAt);
    expect(chain![0].slice(guardAt, tooltipAt)).toMatch(/\n\s{4}\/\/ M-WINDOWS-37/);
  });

  it('the activate handler states its platform status explicitly', () => {
    const activateAt = mainSource.indexOf("app.on('activate'");
    expect(activateAt).toBeGreaterThan(-1);
    const body = mainSource.slice(activateAt, activateAt + 600);
    expect(body).toContain("process.platform !== 'win32'");
    expect(body).toMatch(/log\.info\([^)]*phlix-windows-014/);
    // Registration itself stays unconditional — the deepLinkDrain test seam
    // (and any future re-seam) drives the re-creation path on every host.
    expect(body.startsWith("app.on('activate'")).toBe(true);
  });
});

describe('phlix-windows-014 — win32 chrome guard (runtime legs)', () => {
  it('non-win32 boot: ready-to-show + thumbar:update + playback:progress reach NO chrome call', async () => {
    setPlatform('linux');
    try {
      const win = await bootMain();
      for (const handler of win.handlers.get('ready-to-show') ?? []) {
        handler({} as unknown);
      }
      const sender = win.webContents;
      ipcOn('thumbar:update')({ sender }, { playing: true });
      ipcOn('playback:progress')({ sender }, { current: 500, total: 1000, live: true });
      // Acceptance law: the Linux no-op is now an EXPLICIT skip — the calls
      // must not even reach the window.
      expect(win.setThumbarButtons).not.toHaveBeenCalled();
      expect(win.setProgressBar).not.toHaveBeenCalled();
    } finally {
      setPlatform(HOST_PLATFORM);
    }
  });

  it('win32 boot: identical behavior — thumbar trio built, progress arms fire', async () => {
    setPlatform('win32');
    try {
      const win = await bootMain();
      for (const handler of win.handlers.get('ready-to-show') ?? []) {
        handler({} as unknown);
      }
      const sender = win.webContents;
      ipcOn('thumbar:update')({ sender }, { playing: true });
      // The three progress arms: indeterminate, fraction, clear.
      ipcOn('playback:progress')({ sender }, { current: 0, total: 1000, live: true });
      ipcOn('playback:progress')({ sender }, { current: 500, total: 1000, live: true });
      ipcOn('playback:progress')({ sender }, { current: 1500, total: 1000, live: true });
      expect(win.setThumbarButtons).toHaveBeenCalled();
      const buttons = win.setThumbarButtons.mock.calls[0][0] as unknown[];
      expect(buttons).toHaveLength(3);
      expect(win.setProgressBar.mock.calls.map(([mode]) => mode)).toEqual([2, 0.5, -1]);
      // MW-114 liveness leg untouched: the tick that opened the session flipped
      // the trio from disabled to enabled.
      const lastButtons = win.setThumbarButtons.mock.calls[win.setThumbarButtons.mock.calls.length - 1][0] as Array<{ flags: string[] }>;
      expect(lastButtons[0].flags).toEqual(['enabled']);
    } finally {
      setPlatform(HOST_PLATFORM);
    }
  });
});

describe('phlix-windows-048 — thumbar update honesty (source pin)', () => {
  it('the docstring no longer claims an in-place update and the change-gate is real', () => {
    // The old prose promised a refresh "without rebuilding the full button
    // array" — Electron has no such API. The lie itself is the regression bait.
    expect(mainSource).not.toMatch(/without rebuilding the/);
    const fnAt = mainSource.indexOf('function updateThumbarPlayState');
    expect(fnAt).toBeGreaterThan(-1);
    const block = mainSource.slice(fnAt, mainSource.indexOf('\n}', fnAt));
    expect(block).toMatch(
      /if \(playing === isPlaying\) return;\n {2}isPlaying = playing;\n {2}setupThumbarButtons\(\);/
    );
    // The thumbar:update IPC handler stays the ONE receiving site.
    expect((mainSource.match(/updateThumbarPlayState\(/g) ?? []).length).toBe(2); // definition + handler call
  });
});

describe('phlix-windows-048/054 — duplicate-report collapse + AUMID claim (runtime)', () => {
  it('packaged win32 boot: trio rebuilds once per REAL transition; AUMID claim matches the stamp', async () => {
    setPlatform('win32');
    // The claim is packaged-gated (M-WINDOWS-19 posture) — this boot must look
    // like an installed app. The electron mock instance persists across
    // bootMain's resetModules, so the flip pre-boot is what index reads.
    const { app } = (await import('electron')) as unknown as {
      app: { setAppUserModelId: Mock; isPackaged: boolean };
    };
    const wasPackaged = app.isPackaged;
    app.isPackaged = true;
    try {
      const win = await bootMain();
      for (const handler of win.handlers.get('ready-to-show') ?? []) {
        handler({} as unknown);
      }
      const sender = win.webContents;
      const rebuilds = () => win.setThumbarButtons.mock.calls.length;
      // phlix-windows-054 (same boot): the AUMID the main process claims must
      // equal what electron-builder stamps — derived from package.json, never
      // a second hand-written literal.
      const pkg = JSON.parse(readFileSync(resolve(PROJECT_ROOT, 'package.json'), 'utf-8'));
      const expectedAumid = pkg.build?.nsis?.appUserModelId ?? pkg.build?.appId;
      expect(typeof expectedAumid).toBe('string');
      expect(app.setAppUserModelId).toHaveBeenCalledWith(expectedAumid);
      const base = rebuilds();
      ipcOn('thumbar:update')({ sender }, { playing: true });
      expect(rebuilds()).toBe(base + 1);
      // The renderer legitimately reports the same state twice per transition
      // (reactive mirror + synchronous send); the gate eats the duplicate.
      ipcOn('thumbar:update')({ sender }, { playing: true });
      expect(rebuilds()).toBe(base + 1);
      ipcOn('thumbar:update')({ sender }, { playing: false });
      expect(rebuilds()).toBe(base + 2);
      ipcOn('thumbar:update')({ sender }, { playing: false });
      expect(rebuilds()).toBe(base + 2);
    } finally {
      app.isPackaged = wasPackaged;
      setPlatform(HOST_PLATFORM);
    }
  });

  it('linux boot: the AUMID claim never fires', async () => {
    setPlatform('linux');
    try {
      // The electron mock instance persists across bootMain's resetModules,
      // so win32 legs' earlier calls must not leak into this negative law.
      const { app } = (await import('electron')) as unknown as { app: { setAppUserModelId: Mock } };
      app.setAppUserModelId.mockClear();
      await bootMain();
      expect(app.setAppUserModelId).not.toHaveBeenCalled();
    } finally {
      setPlatform(HOST_PLATFORM);
    }
  });

  it('unpackaged win32 boot: the claim never fires (dev leaves OS identity alone)', async () => {
    setPlatform('win32');
    try {
      const { app } = (await import('electron')) as unknown as {
        app: { setAppUserModelId: Mock; isPackaged: boolean };
      };
      expect(app.isPackaged).toBe(false);
      app.setAppUserModelId.mockClear();
      await bootMain();
      expect(app.setAppUserModelId).not.toHaveBeenCalled();
    } finally {
      setPlatform(HOST_PLATFORM);
    }
  });
});

// ---------------------------------------------------------------------------
// windows-024 (phlix-windows-client::S-win-042) — EXECUTE the click bodies.
// Everything above this describe could only prove the trio's SHAPE: a regex
// over index.ts text said "there is a button whose click sends media-rewind",
// and a body that sent the wrong channel, or nothing, still passed. The
// builder now lives in src/main/transportSurfaces.ts with its state, glyph
// loader and transport senders injected as deps, so a spec can call it and
// FIRE the bodies. Same pattern tests/unit/autoUpdater.test.ts established
// for the updater arms: capture the handler, invoke it, assert the payload.
// ---------------------------------------------------------------------------
describe('S-win-042 — thumbar click bodies execute (invokable builder)', () => {
  // A per-leg glyph identity so the icon wiring is observable, not just
  // "something was passed".
  function fakeGlyph(name: ThumbarGlyphName): Electron.NativeImage {
    return { __glyph: name } as unknown as Electron.NativeImage;
  }

  function build(state: { live: boolean; seekable: boolean; playing: boolean }) {
    const sends: string[] = [];
    const senders = {
      playPause: () => void sends.push('media-play-pause'),
      stop: () => void sends.push('media-stop'),
      rewind: () => void sends.push('media-rewind'),
      forward: () => void sends.push('media-forward')
    };
    const buttons = buildThumbarButtons({ state, t, glyph: fakeGlyph, senders });
    return { buttons, sends, senders };
  }

  it('every button click sends its OWN transport channel — no shared body', () => {
    const { buttons, sends } = build({ live: true, seekable: true, playing: false });
    expect(buttons).toHaveLength(3);
    const [previous, center, next] = buttons;
    previous!.click!();
    expect(sends).toEqual(['media-rewind']);
    center!.click!();
    expect(sends).toEqual(['media-rewind', 'media-play-pause']);
    next!.click!();
    expect(sends).toEqual(['media-rewind', 'media-play-pause', 'media-forward']);
    // The Stop channel belongs to the tray/menu rows (thumbar has no stop
    // leg) — a body that reached for it would have shown up above.
    expect(sends).not.toContain('media-stop');
  });

  it('tooltips and glyphs resolve per leg, and the center switches with play state', () => {
    const idle = build({ live: true, seekable: true, playing: false }).buttons;
    expect(idle.map((b) => b.tooltip)).toEqual([t('thumbar.previous'), t('thumbar.play'), t('thumbar.next')]);
    expect((idle[1]!.icon as unknown as { __glyph: string }).__glyph).toBe('thumbar-play');
    const playing = build({ live: true, seekable: true, playing: true }).buttons;
    expect(playing[1]!.tooltip).toBe(t('thumbar.pause'));
    expect((playing[1]!.icon as unknown as { __glyph: string }).__glyph).toBe('thumbar-pause');
    // The seek legs keep their own glyphs whatever the center says (MW-115).
    expect((playing[0]!.icon as unknown as { __glyph: string }).__glyph).toBe('thumbar-previous');
    expect((playing[2]!.icon as unknown as { __glyph: string }).__glyph).toBe('thumbar-next');
  });

  it('MW-114 / windows-009 fix r1 flags: dead session greys all three, durationless live greys only the SEEK legs', () => {
    const flagsOf = (state: { live: boolean; seekable: boolean; playing: boolean }) =>
      build(state).buttons.map((b) => b.flags);
    expect(flagsOf({ live: false, seekable: false, playing: false })).toEqual([
      ['disabled'], ['disabled'], ['disabled']
    ]);
    // A live session with no timeline: the center arms, the seek legs must
    // not lie (the renderer drops their presses — playerCanSeek).
    expect(flagsOf({ live: true, seekable: false, playing: false })).toEqual([
      ['disabled'], ['enabled'], ['disabled']
    ]);
    // A timeline appears: every leg arms.
    expect(flagsOf({ live: true, seekable: true, playing: true })).toEqual([
      ['enabled'], ['enabled'], ['enabled']
    ]);
  });

  it('the flags follow the state snapshot, never a stale module mirror (fresh build per transition)', () => {
    // Same senders, different snapshots — the builder is pure over its deps.
    const first = build({ live: false, seekable: false, playing: false }).buttons[1]!.flags;
    const second = build({ live: true, seekable: false, playing: false }).buttons[1]!.flags;
    expect(first).toEqual(['disabled']);
    expect(second).toEqual(['enabled']);
  });
});

