/**
 * @vitest-environment node
 *
 * Tests for the single-instance lock in src/main/index.ts.
 *
 * Verifies:
 * - `app.requestSingleInstanceLock()` is called when the module loads
 * - `app.quit()` is called when the lock cannot be acquired
 * - `app.on('second-instance', ...)` is registered
 *
 * Because the lock check runs at MODULE EVALUATION time, we must mock
 * electron before the import.  We use vi.hoisted() to create the spy
 * tracking state in the correct hoisted scope so the vi.mock factory
 * can reference it.
 */

import { describe, it, expect, vi, afterAll } from 'vitest';

// ---------------------------------------------------------------------------
// Mock electron-log (has module-level side-effects)
// ---------------------------------------------------------------------------
vi.mock('electron-log', () => ({
  default: {
    initialize: vi.fn(),
    info: vi.fn((...a: unknown[]) => { tracks.logLines.push(a.map(String).join(' ')); }),
    warn: vi.fn((...a: unknown[]) => { tracks.logLines.push(a.map(String).join(' ')); }),
    error: vi.fn((...a: unknown[]) => { tracks.logLines.push(a.map(String).join(' ')); })
  }
}));

// ---------------------------------------------------------------------------
// Mock electron-store
// ---------------------------------------------------------------------------
vi.mock('electron-store', () => ({
  // vitest@5: constructor mocks must be function/class (arrow impls are no longer
  // newable). Same behavior: fresh {get,set} stub per `new Store()`.
  default: vi.fn(function () {
    return {
      get: vi.fn(() => null),
      set: vi.fn()
    };
  })
}));

// ---------------------------------------------------------------------------
// Mock pathUtils and urlValidator (imported by src/main/index.ts)
// ---------------------------------------------------------------------------
vi.mock('../../src/main/pathUtils', () => ({
  isPathSafe: vi.fn(() => true)
}));

// M-WINDOWS-34: extended stub set — index.ts now imports these too.
// batch 6: index.ts imports the log-scrub law too — the stub must carry it
// (a partial factory makes the fault handler itself throw on the missing
// export, which is how this file used to die: exit-7 worker).
vi.mock('../../src/main/urlValidator', () => ({
  validateExternalUrl: vi.fn(() => true),
  validateNavigationUrl: vi.fn(() => true),
  isFetchableApiBase: vi.fn(() => true),
  summarizeUrlForLog: vi.fn((u: unknown) => String(u)),
  scrubErrorForLog: vi.fn((e: unknown) => String(e))
}));

// ---------------------------------------------------------------------------
// Mock @phlix/ui CSS imports
// ---------------------------------------------------------------------------
vi.mock('@phlix/ui/style.css', () => ({}));
vi.mock('@phlix/ui/fonts.css', () => ({}));

// ---------------------------------------------------------------------------
// Mock electron — vi.hoisted ensures tracking vars exist before the factory
// ---------------------------------------------------------------------------
const tracks = vi.hoisted(() => {
  const quitCalls: number[] = [];
  const lockCalls: number[] = [];
  const secondInstanceHandlers: Array<(event: unknown, argv: unknown, wd: unknown) => void> = [];
  // windows-041 (S-win-030): the cold-start probes need to SEE what the
  // module logged at evaluation, and to re-run evaluation with the lock
  // WON (the winner leg) after vi.resetModules(). `state.lockResult` is read
  // by the mock at call time; the static import below stays the LOCK-LOSER
  // shape the existing pins assert.
  const logLines: string[] = [];
  const state = { lockResult: false };
  // A phlix:// URL in argv at module evaluation — the true cold-start shape
  // (extractDeepLinkUrl reads argv once, at eval; deepLinkDrain.test.ts
  // sets it the same way). Restored in afterAll.
  const savedArgv = process.argv;
  process.argv = [savedArgv[0] ?? 'electron', 'phlix://media/cs-1'];
  return { quitCalls, lockCalls, secondInstanceHandlers, logLines, state, savedArgv };
});

vi.mock('electron', () => ({
  // M8 batch 10: index.ts imports powerMonitor — partial electron mocks
  // make the named import throw at boot (exit-7 class, see batch 6).
  powerMonitor: { on: vi.fn() },
  app: {
    getPath: vi.fn(() => '/tmp'),
    getVersion: vi.fn(() => '1.0.0'),
    isPackaged: false,
    whenReady: vi.fn(() => Promise.resolve()),
    quit: vi.fn(() => { tracks.quitCalls.push(1); }),
    on: vi.fn((event: string, handler: (event: unknown, argv: unknown, wd: unknown) => void) => {
      if (event === 'second-instance') {
        tracks.secondInstanceHandlers.push(handler);
      }
    }),
    requestSingleInstanceLock: vi.fn(() => {
      tracks.lockCalls.push(1);
      // Default false → the static import below evaluates the LOCK-LOSER
      // shape the original pins assert. The windows-041 winner leg flips
      // tracks.state.lockResult = true before a resetModules() re-import.
      return tracks.state.lockResult;
    })
  },
  // vitest@5: `new BrowserWindow()` requires a function impl (arrow impls are not newable).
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
      webContents: {
        send: vi.fn(),
        setWindowOpenHandler: vi.fn(() => ({ action: 'deny' })),
        on: vi.fn()
      },
      isMinimized: vi.fn(() => false),
      isDestroyed: vi.fn(() => false),
      isVisible: vi.fn(() => false),
      restore: vi.fn(),
      // w10/L1: the stranded-restore clamp reads bounds through the probe;
      // the fake answers with an on-screen rect so the pin stays about the
      // restore path, not geometry.
      getBounds: vi.fn(() => ({ x: 0, y: 0, width: 1280, height: 870 })),
      setBounds: vi.fn(),
      focus: vi.fn()
    };
  }),
  // w10/L1: screen was absent from this mock (nothing reached it before the
  // restore-bounds clamp); real Electron always exposes both accessors.
  screen: {
    getAllDisplays: vi.fn(() => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }]),
    getPrimaryDisplay: vi.fn(() => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }))
  },
  // M-WINDOWS-11: safeStorage stub — SUT destructures at module-eval; unavailable
  // ⇒ disclosed plaintext fallback, so the {get,set} store stub below still sees plain values.
  // M-WINDOWS-29: src/main/index.ts installs the permission guard on
  // defaultSession inside app.whenReady — the mock must expose it.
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
    createFromPath: vi.fn(() => ({
      isEmpty: vi.fn(() => false),
      resize: vi.fn(() => ({}))
    }))
  },
  Menu: { buildFromTemplate: vi.fn(() => ({})), setApplicationMenu: vi.fn() },
  // vitest@5: `new Tray()` requires a function impl (arrow impls are not newable).
  // windows-042 (S-win-030): the before-quit teardown now calls destroy().
  Tray: vi.fn(function () {
    let destroyed = false;
    return {
      setToolTip: vi.fn(),
      setContextMenu: vi.fn(),
      on: vi.fn(),
      click: vi.fn(),
      isDestroyed: () => destroyed,
      destroy: () => { destroyed = true; }
    };
  }),
  dialog: {
    showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
    showMessageBox: vi.fn(() => Promise.resolve({ response: 0 }))
  }
}));

// ---------------------------------------------------------------------------
// Import after mocks — triggers src/main/index.ts top-level code
// ---------------------------------------------------------------------------
import '../../src/main/index';

describe('single-instance lock', () => {
  it('calls app.requestSingleInstanceLock() at module load time', () => {
    expect(tracks.lockCalls.length).toBeGreaterThan(0);
  });

  it('calls app.quit() when the lock cannot be acquired', () => {
    // Mock returns false → code calls app.quit()
    expect(tracks.quitCalls.length).toBeGreaterThan(0);
  });

  it('registers the second-instance event handler', () => {
    expect(tracks.secondInstanceHandlers.length).toBeGreaterThan(0);
  });

  it('second-instance handler drives the restore path without throwing', () => {
    const handler = tracks.secondInstanceHandlers[0];
    expect(handler).toBeDefined();

    // mainWindow may be null or the boot-created fake depending on microtask
    // timing here; either way restoreWindow's guards must keep the handler
    // crash-free. Behavioral pins: tests/unit/trayRestoreWiring.test.ts.
    expect(() => handler!({} as unknown, [] as unknown, '/tmp')).not.toThrow();
  });

  // windows-041 (S-win-030): the cold-start arm is gated on the lock. The
  // static import above evaluated with requestSingleInstanceLock() → false,
  // i.e. the LOSER shape, while argv carried 'phlix://media/cs-1'. A losing
  // second instance must quit WITHOUT processing that URL — the primary
  // receives it via second-instance — because app.quit() is async and the
  // loser's own dialog would race the primary's (the double-dialog /
  // dropped-link finding). This is the red-first probe: the pre-fix body
  // ran handleDeepLinkUrl(coldStartUrl) before the lock check, so the loser
  // logged "Cold start URL detected" here.
  it('a LOSING instance quits without processing its cold-start URL (windows-041)', () => {
    expect(tracks.quitCalls.length, 'loser still quits').toBeGreaterThan(0);
    const detected = tracks.logLines.filter((l) => l.includes('Cold start URL detected'));
    expect(detected, 'the lock loser must never process coldStartUrl').toEqual([]);
    // It says so honestly instead of silently doing nothing: the loser
    // records the handoff (redacted) and quits.
    const handoff = tracks.logLines.filter((l) => l.includes('losing instance hands off'));
    expect(handoff, 'the loser must log the handoff of its URL').toHaveLength(1);
    expect(handoff[0]).toContain('phlix://media/cs-1');
    expect(handoff[0], 'the W3 redaction law covers the handoff line too').not.toMatch(/Cold start URL detected/);
  });

  // The winner leg: a fresh module evaluation with the lock ACQUIRED must
  // process the same cold-start URL exactly once. resetModules re-runs the
  // module body against the same mock graph; flipping state.lockResult makes
  // requestSingleInstanceLock() return true for that evaluation.
  it('a WINNING instance processes its cold-start URL exactly once (windows-041)', async () => {
    tracks.state.lockResult = true;
    const linesBefore = tracks.logLines.length;
    vi.resetModules();
    try {
      await import('../../src/main/index');
      const winnerLines = tracks.logLines.slice(linesBefore);
      const detected = winnerLines.filter((l) => l.includes('Cold start URL detected'));
      expect(detected, 'the lock winner processes coldStartUrl once').toHaveLength(1);
      // A media link is not an invite route, so redactDeepLinkUrl leaves it
      // intact (the W3 law only redacts the invite-token tail).
      expect(detected[0]).toContain('phlix://media/cs-1');
      expect(winnerLines.some((l) => l.includes('losing instance hands off'))).toBe(false);
    } finally {
      tracks.state.lockResult = false; // restore the loser default for hygiene
    }
  });
});

afterAll(() => {
  process.argv = tracks.savedArgv;
});
