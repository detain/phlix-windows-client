/**
 * @vitest-environment node
 *
 * phlix-windows-client::S-win-030 — boot/teardown ordering cluster
 * (windows-041, windows-042, windows-043, windows-072).
 *
 * Three of the four laws are ORDERING laws about module evaluation, and an
 * ordering law deserves both shapes of proof:
 *  - BEHAVIORAL (windows-043): boot src/main/index.ts over a recording
 *    electron-log mock and assert the very first logger call the module makes
 *    IS initialize() — the earliest-failure probe. Before the fix, the GPU
 *    env-arm log.info ran at module scope above log.initialize(), so the
 *    recorded sequence started with 'info' and a throw on that path lost its
 *    line to a file transport that was never wired.
 *  - STRUCTURAL (windows-041/042/072): source-text pins, same idiom as
 *    gpuPreferenceTiming.test.mjs — the lock/cold-start order and the
 *    before-quit tray release are about WHERE a call sits relative to
 *    another, and the behavioral half of the cold-start law lives in
 *    tests/unit/singleInstance.test.ts (loser/winner probes), the tray
 *    destroy half in tests/unit/trayRestoreWiring.test.ts (before-quit
 *    teardown pin).
 *
 * The electron mock is the singleInstance.test.ts graph (proven bootable
 * under these stubs); the only extension is the recording logger.
 */

import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(__dirname, '../../src/main/index.ts'), 'utf-8');

// ---------------------------------------------------------------------------
// Recording electron-log: one flat sequence of call names, in order.
// ---------------------------------------------------------------------------
const tracks = vi.hoisted(() => ({ logSeq: [] as string[] }));

vi.mock('electron-log', () => {
  const rec = (name: string) => (..._a: unknown[]) => void tracks.logSeq.push(name);
  return {
    default: {
      initialize: vi.fn(rec('initialize')),
      info: vi.fn(rec('info')),
      warn: vi.fn(rec('warn')),
      error: vi.fn(rec('error')),
      debug: vi.fn(rec('debug')),
      transports: {
        file: {},
        console: {}
      },
      scope: vi.fn(() => ({
        initialize: vi.fn(rec('initialize')),
        info: vi.fn(rec('info')),
        warn: vi.fn(rec('warn')),
        error: vi.fn(rec('error')),
        debug: vi.fn(rec('debug'))
      }))
    }
  };
});

vi.mock('electron-store', () => ({
  default: vi.fn(function () {
    return {
      get: vi.fn((_key: string, fallback?: unknown) => fallback ?? null),
      set: vi.fn()
    };
  })
}));

vi.mock('../../src/main/pathUtils', () => ({ isPathSafe: vi.fn(() => true) }));
vi.mock('../../src/main/urlValidator', () => ({
  validateExternalUrl: vi.fn(() => true),
  validateNavigationUrl: vi.fn(() => true),
  isFetchableApiBase: vi.fn(() => true),
  summarizeUrlForLog: vi.fn((u: unknown) => String(u)),
  scrubErrorForLog: vi.fn((e: unknown) => String(e))
}));

vi.mock('electron', () => ({
  powerMonitor: { on: vi.fn() },
  app: {
    getPath: vi.fn(() => '/tmp'),
    getVersion: vi.fn(() => '1.0.0'),
    getLocale: vi.fn(() => 'en'),
    isPackaged: false,
    whenReady: vi.fn(() => Promise.resolve()),
    quit: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
    setAsDefaultProtocolClient: vi.fn(),
    disableHardwareAcceleration: vi.fn(),
    // Lock WON: the winner graph is the one whose full boot runs (the loser
    // probes live in singleInstance.test.ts).
    requestSingleInstanceLock: vi.fn(() => true)
  },
  BrowserWindow: vi.fn(function () {
    return {
      loadURL: vi.fn(),
      show: vi.fn(),
      hide: vi.fn(),
      close: vi.fn(),
      setAlwaysOnTop: vi.fn(),
      isFullScreen: vi.fn(() => false),
      setFullScreen: vi.fn(),
      on: vi.fn(),
      once: vi.fn(),
      isMinimized: vi.fn(() => false),
      isMaximized: vi.fn(() => false),
      isDestroyed: vi.fn(() => false),
      isVisible: vi.fn(() => false),
      restore: vi.fn(),
      getBounds: vi.fn(() => ({ x: 0, y: 0, width: 1280, height: 870 })),
      setBounds: vi.fn(),
      focus: vi.fn(),
      setThumbarButtons: vi.fn(),
      setProgressBar: vi.fn(),
      webContents: {
        send: vi.fn(),
        setWindowOpenHandler: vi.fn(() => ({ action: 'deny' })),
        openDevTools: vi.fn(),
        on: vi.fn()
      }
    };
  }),
  screen: {
    getAllDisplays: vi.fn(() => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }]),
    getPrimaryDisplay: vi.fn(() => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }))
  },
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
  ipcMain: { handle: vi.fn(), on: vi.fn() },
  protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() },
  shell: { openExternal: vi.fn() },
  nativeImage: {
    createFromPath: vi.fn(() => ({ isEmpty: vi.fn(() => false), resize: vi.fn(() => ({})) }))
  },
  Menu: { buildFromTemplate: vi.fn(() => ({})), setApplicationMenu: vi.fn() },
  Tray: vi.fn(function () {
    return {
      setToolTip: vi.fn(),
      setContextMenu: vi.fn(),
      isDestroyed: vi.fn(() => false),
      destroy: vi.fn(),
      on: vi.fn()
    };
  }),
  dialog: {
    showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
    showMessageBox: vi.fn(() => Promise.resolve({ response: 0 }))
  },
  powerSaveBlocker: { isStarted: vi.fn(() => false), start: vi.fn(() => 1), stop: vi.fn() },
  Notification: Object.assign(vi.fn(function () {
    return { on: vi.fn(), show: vi.fn() };
  }), { isSupported: vi.fn(() => true) })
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

vi.mock('@phlix/ui/style.css', () => ({}));
vi.mock('@phlix/ui/fonts.css', () => ({}));

// Import after mocks — this evaluation is the probe: every module-scope log
// call the boot makes lands in tracks.logSeq, in order.
import '../../src/main/index';

describe('windows-043: log.initialize() precedes every module-scope log call', () => {
  it('the first logger call the module ever makes is initialize() (earliest-failure probe)', () => {
    expect(tracks.logSeq.length, 'the boot made log calls at module scope').toBeGreaterThan(0);
    expect(tracks.logSeq[0], 'no line may be logged before the transport is initialised').toBe('initialize');
  });

  it('structurally: initialize() sits above the GPU env arm (the first module-scope log)', () => {
    const init = src.indexOf('log.initialize();');
    const gpuArm = src.indexOf("log.info('[gpu] Hardware acceleration disabled by PHLIX_DISABLE_GPU=1')");
    expect(init).toBeGreaterThan(-1);
    expect(gpuArm).toBeGreaterThan(-1);
    expect(init, 'initialize must come before the first module-scope log call').toBeLessThan(gpuArm);
    // And exactly one initialize call survives.
    expect((src.match(/log\.initialize\(\);/g) ?? []).length).toBe(1);
  });
});

describe('windows-041: the single-instance lock is asked before the cold-start URL is touched', () => {
  it('requestSingleInstanceLock() sits above the coldStartUrl extraction', () => {
    const lock = src.indexOf('app.requestSingleInstanceLock()');
    const cold = src.indexOf('extractDeepLinkUrl(process.argv)');
    expect(lock).toBeGreaterThan(-1);
    expect(cold).toBeGreaterThan(-1);
    expect(lock, 'the lock check must run first — a loser quits without processing links').toBeLessThan(cold);
  });

  it('coldStartUrl is gated on gotLock (the loser never extracts)', () => {
    expect(src).toMatch(/const coldStartUrl = gotLock \? extractDeepLinkUrl\(process\.argv\) : null;/);
  });
});

describe('windows-042/072: teardown + platform note pins', () => {
  it('before-quit releases the tray behind an isDestroyed guard, with the null-out idempotence arm', () => {
    const quit = src.slice(src.indexOf("app.on('before-quit'"));
    expect(quit, 'before-quit handler missing').not.toBe('');
    expect(quit).toMatch(/if \(tray\) \{\s*\n\s*if \(!tray\.isDestroyed\(\)\) \{\s*\n\s*tray\.destroy\(\);/);
    expect(quit).toMatch(/tray = null;/);
  });

  it('the tray click/double-click arm carries the Windows-semantics platform note (windows-072)', () => {
    const clickArm = src.slice(src.indexOf('export function createTray'));
    const note = clickArm.indexOf("tray.on('click'");
    expect(note).toBeGreaterThan(-1);
    // Fold the comment line-continuation ("… tray\n  // semantics …") into one
    // space so the phrase is matched as prose, not as a line-anchored literal.
    const folded = clickArm.slice(0, note).replace(/\n\s*\/\/\s*/g, ' ');
    expect(folded).toMatch(/windows-072/);
    expect(folded).toMatch(/WINDOWS tray semantics by design/);
    expect(folded).toMatch(/Linux dev leg/);
  });
});
