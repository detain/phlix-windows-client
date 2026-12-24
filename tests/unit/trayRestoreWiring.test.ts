/**
 * @vitest-environment node
 *
 * Wiring tests for M-WINDOWS-03: every user re-entry surface (second-
 * instance handoff, tray click, tray double-click, tray menu "Show",
 * notification click) must drive the canonical restoreWindow() sequence on
 * the module-scoped main window.
 *
 * The electron mock lets the real boot run (whenReady resolves), so
 * `mainWindow` is a live fake by the time handlers fire — the assertions
 * observe the exact BrowserWindow method calls a real restore would make.
 * windowRestore is deliberately NOT mocked: these tests compose the real
 * helper with the real handler wiring, which is what regressed before
 * (tray click called show() without focus; second-instance called focus()
 * without ever un-hiding).
 */

import { describe, it, expect, vi, beforeAll } from 'vitest';

// ---------------------------------------------------------------------------
// Hoisted recording state
// ---------------------------------------------------------------------------
const tracks = vi.hoisted(() => {
  interface RecordedWindow {
    calls: string[];
    state: { destroyed: boolean; minimized: boolean; visible: boolean };
    [key: string]: unknown;
  }
  return {
    windows: [] as RecordedWindow[],
    appHandlers: new Map<string, Array<(event: unknown, ...args: unknown[]) => void>>(),
    trayRegistrations: [] as Array<{ instance: number; event: string; handler: () => void }>,
    // windows-042 (S-win-030): the before-quit teardown now destroys the
    // tray; each Tray fake instance is recorded so the teardown pin can read
    // its destroy() call count.
    trayInstances: [] as Array<Record<string, unknown>>,
    menuTemplates: [] as Array<Array<Record<string, unknown>>>,
    ipcHandlers: new Map<string, (...args: unknown[]) => unknown>(),
    // M-WINDOWS-06: the deeplink:ready handshake listener is recorded so
    // delivery-path tests can announce the renderer receiver, exactly as a
    // booted renderer does.
    ipcOnHandlers: new Map<string, (...args: unknown[]) => unknown>(),
    notificationClickHandlers: [] as Array<() => void>,
    deepLinkSends: [] as unknown[][]
  };
});

// Fresh hidden-window fake per BrowserWindow construction.
function makeFakeWindow(index: number): (typeof tracks.windows)[number] {
  const state = { destroyed: false, minimized: false, visible: false };
  const calls: string[] = [];
  return {
    calls,
    state,
    isDestroyed: () => state.destroyed,
    isMinimized: () => state.minimized,
    isVisible: () => state.visible,
    restore: () => void calls.push('restore'),
    show: () => void calls.push('show'),
    focus: () => void calls.push('focus'),
    getBounds: () => ({ x: 0, y: 0, width: 1280, height: 870 }),
    setBounds: vi.fn(),
    isMaximized: () => false,
    maximize: vi.fn(),
    hide: vi.fn(),
    close: vi.fn(),
    setAlwaysOnTop: vi.fn(),
    isFullScreen: () => false,
    setFullScreen: vi.fn(),
    loadURL: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
    webContents: {
      send: vi.fn((...args: unknown[]) => {
        tracks.deepLinkSends.push(args);
      }),
      setWindowOpenHandler: vi.fn(() => ({ action: 'deny' })),
      openDevTools: vi.fn(),
      on: vi.fn()
    },
    _index: index
  };
}

// ---------------------------------------------------------------------------
// Mocks required before importing src/main/index
// ---------------------------------------------------------------------------
vi.mock('electron-log', () => ({
  default: { initialize: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));

vi.mock('electron-store', () => ({
  default: vi.fn(function () {
    return {
      get: vi.fn((key: string, fallback: unknown) => {
        // notificationsEnabled must be true for the notification wiring test;
        // every other key follows the caller's fallback (boot defaults).
        if (key === 'notificationsEnabled') return true;
        return fallback ?? null;
      }),
      set: vi.fn()
    };
  })
}));

vi.mock('../../src/main/pathUtils', () => ({ isPathSafe: vi.fn(() => true) }));
// M-WINDOWS-34: extended stub set — index.ts now imports these too.
vi.mock('../../src/main/urlValidator', () => ({ validateExternalUrl: vi.fn(() => true), validateNavigationUrl: vi.fn(() => true), isFetchableApiBase: vi.fn(() => true), summarizeUrlForLog: vi.fn((u: unknown) => String(u)), scrubErrorForLog: vi.fn((e: unknown) => String(e)) }));

// electron-updater: setupAutoUpdater only registers listeners; the mock keeps
// the real module's platform-specific singleton out of the test venue.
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
  let trayInstanceCount = 0;
  return {
    // M8 batch 10: index.ts imports powerMonitor — partial electron mocks
    // make the named import throw at boot (exit-7 class, see batch 6).
    powerMonitor: { on: vi.fn() },
    app: {
      getPath: vi.fn(() => '/tmp'),
      getVersion: vi.fn(() => '1.0.0'),
      getLocale: vi.fn(() => 'en'),
      isPackaged: false,
      whenReady: vi.fn(() => Promise.resolve()),
      quit: vi.fn(),
      setAsDefaultProtocolClient: vi.fn(),
      disableHardwareAcceleration: vi.fn(),
      on: vi.fn((event: string, handler: (event: unknown, ...args: unknown[]) => void) => {
        const list = tracks.appHandlers.get(event) ?? [];
        list.push(handler);
        tracks.appHandlers.set(event, list);
      }),
      once: vi.fn(),
      requestSingleInstanceLock: vi.fn(() => true)
    },
    // vitest@5: constructor mocks must be function/class (arrow impls are not newable).
    BrowserWindow: vi.fn(function () {
      const index = tracks.windows.length;
      const win = makeFakeWindow(index);
      tracks.windows.push(win);
      return win;
    }),
    // M-WINDOWS-11: safeStorage stub (see autoUpdater.test.ts note) — the SUT
    // destructures it at module-eval; unavailable ⇒ disclosed plaintext fallback.
    // M-WINDOWS-29: the permission guard installs on defaultSession at
    // whenReady — the mock must expose it.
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
      handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
        tracks.ipcHandlers.set(channel, handler);
      }),
      on: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
        tracks.ipcOnHandlers.set(channel, handler);
      })
    },
    protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() },
    shell: { openExternal: vi.fn() },
    nativeImage: {
      createFromPath: vi.fn(() => ({ isEmpty: vi.fn(() => false), resize: vi.fn(() => ({})) }))
    },
    Menu: {
      buildFromTemplate: vi.fn((template: Array<Record<string, unknown>>) => {
        tracks.menuTemplates.push(template);
        return {};
      }),
      setApplicationMenu: vi.fn()
    },
    Tray: vi.fn(function () {
      const instance = trayInstanceCount++;
      const fake: Record<string, unknown> = {
        setToolTip: vi.fn(),
        setContextMenu: vi.fn(),
        isDestroyed: vi.fn(() => fake['_destroyed'] === true),
        _destroyed: false,
        on: vi.fn((event: string, handler: () => void) => {
          tracks.trayRegistrations.push({ instance, event, handler });
        })
      };
      fake['destroy'] = vi.fn(() => {
        fake['_destroyed'] = true;
      });
      tracks.trayInstances.push(fake);
      return fake;
    }),
    dialog: {
      showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
      showMessageBox: vi.fn(() => Promise.resolve({ response: 0 }))
    },
    screen: {
      // w10/L1: displays carry workArea + a primary (an Electron Display
      // always does); the on-screen default rect keeps every exact
      // call-sequence pin above about the SEQUENCE, not the geometry.
      getPrimaryDisplay: vi.fn(() => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } })),
      getAllDisplays: vi.fn(() => [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 } }])
    },
    powerSaveBlocker: { isStarted: vi.fn(() => false), start: vi.fn(() => 1), stop: vi.fn() },
    // vitest@5: `new Notification()` requires a function impl; isSupported
    // is a static on the real class, so it rides the constructor mock itself.
    Notification: Object.assign(vi.fn(function () {
      return {
        on: vi.fn((event: string, handler: () => void) => {
          if (event === 'click') tracks.notificationClickHandlers.push(handler);
        }),
        show: vi.fn()
      };
    }), { isSupported: vi.fn(() => true) })
  };
});

vi.mock('@phlix/ui/style.css', () => ({}));
vi.mock('@phlix/ui/fonts.css', () => ({}));

// ---------------------------------------------------------------------------
// Import after mocks — registers handlers; whenReady boot creates mainWindow.
// ---------------------------------------------------------------------------
import '../../src/main/index';
import { createTray } from '../../src/main/index';
import { t } from '../../src/main/i18n';

function mainWin(): (typeof tracks.windows)[number] {
  const win = tracks.windows[0];
  if (!win) {
    throw new Error('boot did not construct the main window fake — wiring is untestable');
  }
  return win;
}

function resetWindow(
  win: (typeof tracks.windows)[number],
  state?: Partial<{ destroyed: boolean; minimized: boolean; visible: boolean }>
): void {
  win.calls.length = 0;
  Object.assign(win.state, { destroyed: false, minimized: false, visible: false }, state);
}

function trayHandler(event: 'click' | 'double-click'): () => void {
  const record = [...tracks.trayRegistrations].reverse().find((r) => r.event === event);
  const found = record?.handler;
  if (!found) {
    throw new Error(`no tray '${event}' handler was registered`);
  }
  return found;
}

beforeAll(async () => {
  // Drain the whenReady().then(...) boot microtasks, then guarantee the tray
  // handlers exist even if an unrelated boot step after createWindow throws:
  // createTray() is exported and idempotent-per-instance by construction.
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (!tracks.trayRegistrations.some((r) => r.event === 'click')) {
    createTray();
  }
});

describe('tray/second-instance restore wiring (M-WINDOWS-03)', () => {
  it('second-instance raises the hidden window with show()+focus() (the bug was focus-only)', () => {
    const win = mainWin();
    resetWindow(win);
    const handler = tracks.appHandlers.get('second-instance')?.[0];
    expect(handler).toBeDefined();

    handler!({} as unknown, [] as unknown, '/tmp');

    // Old body called focus() alone on a hidden window → nothing visible.
    expect(win.calls).toEqual(['show', 'focus']);
  });

  it('second-instance raises a minimized window restore-before-show, then focus', () => {
    const win = mainWin();
    resetWindow(win, { minimized: true });
    const handler = tracks.appHandlers.get('second-instance')?.[0];

    handler!({} as unknown, [] as unknown, '/tmp');

    expect(win.calls).toEqual(['restore', 'show', 'focus']);
  });

  it('tray single-click on the hidden window calls show() then focus()', () => {
    const win = mainWin();
    resetWindow(win);

    trayHandler('click')();

    // Old body was show() alone (no focus → foreground trap) and had no
    // destroyed guard; exact-sequence pin keeps both honest.
    expect(win.calls).toEqual(['show', 'focus']);
  });

  it('tray double-click is registered and raises the hidden window', () => {
    const win = mainWin();
    resetWindow(win);

    trayHandler('double-click')();

    expect(win.calls).toEqual(['show', 'focus']);
  });

  it('tray context-menu "Show" entry drives the full restore sequence', () => {
    const win = mainWin();
    resetWindow(win);
    const showLabel = t('tray.show');
    const item = tracks.menuTemplates
      .flat()
      .find((candidate) => candidate.label === showLabel);
    expect(item).toBeDefined();
    const click = item!['click'] as () => void;

    click();

    expect(win.calls).toEqual(['show', 'focus']);
  });

  it('destroyed window: tray click is a no-op, not a crash', () => {
    const win = mainWin();
    resetWindow(win);
    win.state.destroyed = true;

    expect(() => trayHandler('click')()).not.toThrow();
    expect(win.calls).toEqual([]);
  });

  it('notification click restores the window and still delivers the clickAction route', async () => {
    const win = mainWin();
    resetWindow(win);
    tracks.deepLinkSends.length = 0;
    const handler = tracks.ipcHandlers.get('notification:show');
    expect(handler).toBeDefined();

    // M-WINDOWS-06: delivery requires the renderer-receiver handshake. This
    // is the WARM path — announced before the click, so the queue drains
    // synchronously inside handleDeepLinkUrl (same helper every surface
    // shares; no second timer).
    const ready = tracks.ipcOnHandlers.get('deeplink:ready');
    expect(ready).toBeDefined();
    ready!({ sender: win.webContents });

    const shown = await handler!(
      { sender: win.webContents } as unknown,
      // M-WINDOWS-15 law: clickActions must be /app-rooted router paths — the
      // former '/library' fixture pinned a path the renderer router can never
      // match (the silent no-op this cure forbids). '/app/settings' is real.
      { title: 't', body: 'b', clickAction: '/app/settings' } as unknown
    );
    expect(shown).toBe(true);
    const clickHandler = tracks.notificationClickHandlers[tracks.notificationClickHandlers.length - 1];
    expect(clickHandler).toBeDefined();

    clickHandler!();

    expect(win.calls).toEqual(['show', 'focus']);
    expect(tracks.deepLinkSends).toEqual([['deeplink:open', '/app/settings']]);
  });

  it('notification click on a MINIMIZED window restores before show (old show+focus body has no restore arm)', async () => {
    const win = mainWin();
    resetWindow(win, { minimized: true });
    tracks.deepLinkSends.length = 0;
    const handler = tracks.ipcHandlers.get('notification:show');

    await handler!({ sender: win.webContents } as unknown, { title: 't', body: 'b' } as unknown);
    tracks.notificationClickHandlers[tracks.notificationClickHandlers.length - 1]!();

    expect(win.calls).toEqual(['restore', 'show', 'focus']);
  });

  it('notification click on a DESTROYED window is a no-op, not an "Object has been destroyed" throw', async () => {
    const win = mainWin();
    resetWindow(win);
    tracks.deepLinkSends.length = 0;
    const handler = tracks.ipcHandlers.get('notification:show');

    // M-WINDOWS-15: /app-rooted survivor (the old '/tray-survivor' fixture
    // carried a dead non-/app path — held-and-drained is the law under test,
    // and the link must be one the parser would actually deliver).
    await handler!({ sender: win.webContents } as unknown, { title: 't', body: 'b', clickAction: '/app/tray-survivor' } as unknown);
    const clickHandler = tracks.notificationClickHandlers[tracks.notificationClickHandlers.length - 1];
    // m4 reordered this fixture: the SENDER guard makes delivery-while-
    // destroyed impossible as an IPC (a dead document cannot send, and the
    // guard refuses mainWindow-is-destroyed anyway), so the window now dies
    // AFTER the toast was legitimately delivered and BEFORE the user clicks
    // — the same production race, honestly staged.
    win.state.destroyed = true;

    // The old body ran mainWindow?.show() straight — on a destroyed window
    // that throws (BrowserWindow docs: touching a destroyed window throws
    // "Object has been destroyed"); handleDeepLinkUrl's own guard kept the
    // send path safe, the restore part did not.
    expect(() => clickHandler!()).not.toThrow();
    expect(win.calls).toEqual([]);

    // M-WINDOWS-06: the queued link was HELD (drain saw the destroyed window
    // and reset readiness), never sent, never lost. When a receiver returns,
    // its handshake drains the survivor exactly once. In production this is
    // 'closed' → activate → createWindow → boot() → deeplink:ready.
    expect(tracks.deepLinkSends).toEqual([]);
    win.state.destroyed = false;
    tracks.ipcOnHandlers.get('deeplink:ready')!({ sender: win.webContents });
    expect(tracks.deepLinkSends).toEqual([['deeplink:open', '/app/tray-survivor']]);
    tracks.deepLinkSends.length = 0;
  });

  it('second-instance still delivers its deep link after raising the window', () => {
    const win = mainWin();
    resetWindow(win);
    tracks.deepLinkSends.length = 0;
    const handler = tracks.appHandlers.get('second-instance')?.[0];

    // M-WINDOWS-06: warm path — the handshake is live (test above re-armed
    // it), so the shared queue+drain delivers on the same tick.
    tracks.ipcOnHandlers.get('deeplink:ready')!({ sender: win.webContents });
    // M-WINDOWS-15: '/app/history' — a real route (registered by the vendored
    // shell at v1.0.3, re-confirmed at the v1.1.0 2026-12-12 re-vendor), and DISTINCT from the notification test's
    // '/app/settings' (identical URLs inside the 2s dedupe window would be
    // suppressed, not delivered). The former bare '/settings' arm is the dead
    // grammar (zero router records outside the /app base). The former
    // '/app/search' sample was itself dead-route theater — phlix-windows-027
    // proved the shell registers no /app/search — and this delivery plumbing
    // test has no business citing routes that do not exist.
    handler!({} as unknown, ['phlix://internal/app/history'], '/tmp');

    expect(win.calls).toEqual(['show', 'focus']);
    expect(tracks.deepLinkSends).toEqual([['deeplink:open', '/app/history']]);
  });
});

// ---------------------------------------------------------------------------
// w10/L1 (windows__casualgamer #4): the stranded-window cure, wired end to
// end. The geometry probe rides the SAME restoreWindow call every surface
// above already pins — here the fake window lives off every display, so a
// raise must ALSO re-center it on the primary work area (setBounds after the
// untouched show/focus sequence). On-screen cases above pin setBounds NEVER
// fires (their arrays prove the raise path stayed quiet); this is the one
// positive integration leg.
// ---------------------------------------------------------------------------
describe('stranded-window clamp on the real wiring (w10/L1)', () => {
  it('tray click on an off-screen window: sequence intact, then one re-centering setBounds', () => {
    const win = mainWin();
    resetWindow(win);
    win.getBounds = () => ({ x: 5000, y: 5000, width: 1280, height: 870 });
    (win.setBounds as ReturnType<typeof vi.fn>).mockClear();

    trayHandler('click')();

    expect(win.calls).toEqual(['show', 'focus']);
    expect(win.setBounds as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
    expect((win.setBounds as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toEqual({
      x: 320, y: 105, width: 1280, height: 870
    });
  });

  it('WIN-S10: a fullscreen window (display bounds under a top-docked taskbar) is raised but never setBounds-clamped', () => {
    const win = mainWin();
    resetWindow(win);
    // Bounds that FAIL the band-depth law (stand-in for display bounds sitting
    // above a top-docked taskbar's work area; the mocked work area is
    // unshifted) — they would be re-centered if the probe ran.
    win.getBounds = () => ({ x: 0, y: -5000, width: 1920, height: 1080 });
    const original = win.isFullScreen;
    win.isFullScreen = () => true;
    (win.setBounds as ReturnType<typeof vi.fn>).mockClear();
    try {
      trayHandler('click')();
      expect(win.calls).toEqual(['show', 'focus']);
      expect(win.setBounds as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    } finally {
      win.isFullScreen = original;
    }
  });

  it('on-screen raise writes no geometry at all', () => {
    const win = mainWin();
    resetWindow(win);
    win.getBounds = () => ({ x: 0, y: 0, width: 1280, height: 870 });
    // w13/L1 folded row (windows__casualgamer completion DD): the clear must
    // run BEFORE the raise. Posted after the click it erased any setBounds the
    // click had actually performed — the leg asserted on a deliberately blank
    // tape and could never redden (vacuous by construction).
    (win.setBounds as ReturnType<typeof vi.fn>).mockClear();

    trayHandler('click')();

    expect(win.setBounds as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// windows-042 (S-win-030, review ELECTRON-005): the tray is native shell
// chrome and before-quit must release it — destroy once, then never again
// (a re-entrant teardown must not double-destroy; on the real native that
// throws "Object has been destroyed").
// ---------------------------------------------------------------------------
describe('before-quit tray teardown (windows-042)', () => {
  it('fires destroy() on the live tray exactly once, and is idempotent on re-fire', () => {
    const tray = tracks.trayInstances[tracks.trayInstances.length - 1];
    if (!tray) throw new Error('no Tray instance was constructed — teardown untestable');
    const beforeQuit = tracks.appHandlers.get('before-quit')?.[0];
    if (!beforeQuit) throw new Error("main never registered a 'before-quit' handler");

    beforeQuit({} as unknown);

    expect(tray['destroy'], 'the tray must be destroyed on quit').toHaveBeenCalledOnce();
    expect(tray['_destroyed'], 'the fake tracks the native destroyed state').toBe(true);

    // Re-entrant teardown: the module nulled its tray reference, so a second
    // before-quit must not touch the destroyed instance again.
    (tray['destroy'] as ReturnType<typeof vi.fn>).mockClear();
    beforeQuit({} as unknown);
    expect(tray['destroy'], 'destroy is guarded against double-destroy').not.toHaveBeenCalled();
  });
});
