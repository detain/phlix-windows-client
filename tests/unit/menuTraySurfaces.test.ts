/**
 * @vitest-environment node
 *
 * Batch-4 law pins (review gameux #1/#3/#4 + casualgamer M6):
 *  - M5: the Edit menu role exists; a context-menu handler is registered on
 *    the main window and pops an edit/selection-aware template (roles only).
 *  - m10: the playback rows no longer DISPLAY accelerators the menu never
 *    registered (Space/Left/Right live in the renderer-side relay, not in the
 *    menu); F11 — a genuinely registered accelerator — stays displayed.
 *  - M6/m11: the preference checkboxes (minimize-to-tray, notifications) exist
 *    on BOTH surfaces (View submenu + tray menu), WRITER on click, and both
 *    menus rebuild in lockstep so they can never disagree.
 *
 * Harness: the real src/main/index.ts boots under a recording electron mock
 * (pattern proven by trayRestoreWiring.test.ts), with a Map-backed store so
 * toggles round-trip for real.
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

// The thumbar trio is Windows shell chrome behind an explicit win32 guard in
// src/main/index.ts (phlix-windows-014). This suite asserts the WINDOWS path,
// so pin the platform for the file; the guard reads process.platform at call
// time and this module-scope statement runs before the boot in beforeAll.
Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });

const tracks = vi.hoisted(() => {
  return {
    storeData: new Map<string, unknown>(),
    windows: [] as Array<ReturnType<typeof makeFakeWindow>>,
    menuTemplates: [] as Array<Array<Record<string, unknown>>>,
    applicationMenus: [] as Array<Record<string, unknown>>,
    poppedMenus: [] as Array<{ template: Array<Record<string, unknown>>; options: unknown }>,
    webContentsHandlers: new Map<string, Array<(event: unknown, params: unknown) => void>>(),
    ipcOnHandlers: new Map<string, Array<(event: unknown, payload: unknown) => void>>(),
    appMenusRebuilt: { count: 0 }
  };
});

const POPUP = Symbol('popupMenu');

function makeFakeWindow() {
  const state = { destroyed: false, minimized: false, visible: false };
  return {
    state,
    isDestroyed: () => state.destroyed,
    isMinimized: () => state.minimized,
    isVisible: () => state.visible,
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    getBounds: () => ({ x: 0, y: 0, width: 1280, height: 870 }),
    isMaximized: () => false,
    maximize: vi.fn(),
    hide: vi.fn(),
    close: vi.fn(),
    setAlwaysOnTop: vi.fn(),
    isFullScreen: () => false,
    setFullScreen: vi.fn(),
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    setProgressBar: vi.fn(),
    setThumbarButtons: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
    setMenuBarVisibility: vi.fn(),
    removeMenu: vi.fn(),
    webContents: {
      send: vi.fn(),
      setWindowOpenHandler: vi.fn(() => ({ action: 'deny' })),
      openDevTools: vi.fn(),
      on: vi.fn((event: string, handler: (event: unknown, params: unknown) => void) => {
        const list = tracks.webContentsHandlers.get(event) ?? [];
        list.push(handler);
        tracks.webContentsHandlers.set(event, list);
      }),
      setBackgroundThrottling: vi.fn()
    },
    [POPUP]: true
  };
}

vi.mock('electron-log', () => ({
  default: { initialize: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), transports: undefined }
}));

vi.mock('electron-store', () => ({
  default: vi.fn(function () {
    return {
      get: vi.fn((key: string, fallback?: unknown) =>
        tracks.storeData.has(key) ? tracks.storeData.get(key) : fallback),
      set: vi.fn((key: string, value: unknown) => void tracks.storeData.set(key, value))
    };
  })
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
      setLoginItemSettings: vi.fn(),
      disableHardwareAcceleration: vi.fn(),
      on: vi.fn(),
      once: vi.fn(),
      requestSingleInstanceLock: vi.fn(() => true)
    },
    BrowserWindow: vi.fn(function () {
      const win = makeFakeWindow();
      tracks.windows.push(win);
      return win;
    }),
    session: {
      defaultSession: {
        setPermissionRequestHandler: vi.fn(),
        setPermissionCheckHandler: vi.fn(),
        on: vi.fn(),
        webRequest: { onBeforeRequest: vi.fn() },
        protocol: { registerSchemesAsPrivileged: vi.fn() }
      }
    },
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
      on: vi.fn((channel: string, handler: (event: unknown, payload: unknown) => void) => {
        // MW-114: the progress-driven transport-liveness legs need to drive
        // the ipcMain.on channels for real; record them (the handle mock
        // stays a plain recorder — this file never invoked handlers before).
        const list = tracks.ipcOnHandlers.get(channel) ?? [];
        list.push(handler);
        tracks.ipcOnHandlers.set(channel, list);
      }),
      removeHandler: vi.fn()
    },
    protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() },
    shell: { openExternal: vi.fn() },
    nativeImage: {
      // MW-114 legs drive the tray rebuild, so boot must actually CREATE the
      // tray: a decodable icon (isEmpty false) takes the live path; the
      // resize leg stays mocked because the .ico branch never resizes.
      createFromPath: vi.fn(() => ({ isEmpty: vi.fn(() => false), resize: vi.fn(() => ({ isEmpty: vi.fn(() => false) })) })),
      createEmpty: vi.fn(() => ({ isEmpty: vi.fn(() => true), resize: vi.fn(() => ({ isEmpty: vi.fn(() => true) })) }))
    },
    Menu: {
      buildFromTemplate: vi.fn((template: Array<Record<string, unknown>>) => {
        tracks.menuTemplates.push(template);
        return {
          template,
          popup: vi.fn((options: unknown) => {
            tracks.poppedMenus.push({ template, options });
          })
        };
      }),
      setApplicationMenu: vi.fn((menu: Record<string, unknown>) => {
        tracks.applicationMenus.push(menu);
        tracks.appMenusRebuilt.count += 1;
      })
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
      getAllDisplays: vi.fn(() => [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }]),
      getPrimaryDisplay: vi.fn(() => ({ workAreaSize: { width: 1920, height: 1080 }, bounds: { x: 0, y: 0, width: 1920, height: 1080 } }))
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

let menu: typeof import('../../src/main/index');

beforeAll(async () => {
  menu = await import('../../src/main/index');
});

function rolesOf(template: ReadonlyArray<object>): string[] {
  return template.map((raw) => {
    const item = raw as { role?: unknown; label?: unknown; type?: unknown };
    return String(item.role ?? item.label ?? item.type);
  });
}

describe('M5 — Edit menu role + registered context-menu handler', () => {
  it('the application menu carries a top-level editMenu role (Undo/Redo/Clipboard rows)', () => {
    const template = menu.buildAppMenuTemplate();
    const editItem = template.find((item) => (item as { role?: string }).role === 'editMenu');
    expect(editItem, 'no { role: "editMenu" } top-level entry').toBeTruthy();
    const positions = template.map((item) => (item as { role?: string }).role ?? (item as { label?: string }).label);
    // Windows convention: File, Edit, then the app's own groups.
    expect(positions.slice(0, 2)).toEqual(['File', 'editMenu']);
  });

  it('editable target gets clipboard set + select all', () => {
    const template = menu.buildContextMenuTemplate({
      isEditable: true, selectionText: '', mediaType: 'none', editFlags: {}
    } as never);
    const roles = rolesOf(template);
    expect(roles).toEqual(expect.arrayContaining(['undo', 'redo', 'paste', 'selectAll']));
    expect(roles).not.toContain('cut');
    expect(roles).not.toContain('copy');
  });

  it('editable target WITH selection gains cut + copy', () => {
    const roles = rolesOf(menu.buildContextMenuTemplate({
      isEditable: true, selectionText: 'hello', mediaType: 'none', editFlags: {}
    } as never));
    expect(roles).toEqual(expect.arrayContaining(['cut', 'copy', 'paste', 'selectAll']));
  });

  it('non-editable selection gets Copy only; plain click gets nothing (no empty popups)', () => {
    expect(rolesOf(menu.buildContextMenuTemplate({
      isEditable: false, selectionText: 'text', mediaType: 'none', editFlags: {}
    } as never))).toEqual(['copy']);
    expect(menu.buildContextMenuTemplate({
      isEditable: false, selectionText: '', mediaType: 'none', editFlags: {}
    } as never)).toEqual([]);
  });

  it('a context-menu listener is actually registered on the main window webContents, and it pops edit-aware menus', async () => {
    // The real boot ran at import time (whenReady resolves under this mock).
    const handlers = tracks.webContentsHandlers.get('context-menu') ?? [];
    expect(handlers.length, 'no webContents.on("context-menu") registered').toBe(1);
    tracks.poppedMenus.length = 0;
    handlers[0]({}, { isEditable: true, selectionText: 'sel', mediaType: 'none', editFlags: {} });
    expect(tracks.poppedMenus).toHaveLength(1);
    expect(rolesOf(tracks.poppedMenus[0].template)).toEqual(
      expect.arrayContaining(['cut', 'copy', 'paste', 'selectAll'])
    );
    tracks.poppedMenus.length = 0;
    handlers[0]({}, { isEditable: false, selectionText: '', mediaType: 'none', editFlags: {} });
    expect(tracks.poppedMenus, 'empty template must not pop a menu').toHaveLength(0);
  });
});

describe('m10 — playback rows stop advertising unregistered accelerators', () => {
  it('Space/Left/Right are gone from the transport rows; F11 (truly registered) stays; clicks intact', () => {
    const template = menu.buildPlaybackMenuTemplate();
    const byLabel = new Map(template.filter((i) => i.label).map((i) => [i.label as string, i]));
    for (const label of ['Play/Pause', 'Rewind 5s', 'Forward 5s']) {
      const item = byLabel.get(label) as Record<string, unknown> | undefined;
      expect(item, `row ${label} disappeared`).toBeTruthy();
      expect(item?.accelerator, `row ${label} still displays an accelerator`).toBeUndefined();
      expect(item?.registerAccelerator, `row ${label} carries dead registerAccelerator`).toBeUndefined();
      expect(typeof item?.click).toBe('function');
    }
    expect((byLabel.get('Fullscreen') as Record<string, unknown>).accelerator).toBe('F11');
  });
});

describe('M6/m11 — preference checkboxes exist on View AND tray, write on click, stay in lockstep', () => {
  function checkboxIn(template: ReadonlyArray<object>, label: string) {
    return template.find((raw) => {
      const i = raw as { label?: unknown; type?: unknown };
      return i.label === label && i.type === 'checkbox';
    }) as
      | { checked?: boolean; click?: (mi: { checked: boolean }) => void }
      | undefined;
  }
  function viewSubmenu() {
    const view = menu.buildAppMenuTemplate().find((i) => (i as { label?: string }).label === 'View') as {
      submenu: Array<Record<string, unknown>>;
    };
    return view.submenu;
  }

  it('View submenu carries both toggles, checked follows the store default', () => {
    const submenu = viewSubmenu();
    const minimize = checkboxIn(submenu, 'Minimize to tray');
    const notifications = checkboxIn(submenu, 'Notifications');
    expect(minimize, 'no Minimize-to-tray checkbox in View').toBeTruthy();
    expect(notifications, 'no Notifications checkbox in View').toBeTruthy();
    expect(minimize!.checked).toBe(true);
    expect(notifications!.checked).toBe(true);
  });

  it('the tray menu carries the SAME two toggles (README:39-style surfaces agree)', () => {
    const trayTemplate = menu.buildTrayMenuTemplate();
    expect(checkboxIn(trayTemplate, 'Minimize to tray')).toBeTruthy();
    expect(checkboxIn(trayTemplate, 'Notifications')).toBeTruthy();
  });

  it('clicking a toggle persists, rebuilds the app menu, and the new state is reflected on BOTH surfaces', () => {
    const before = tracks.appMenusRebuilt.count;
    const item = checkboxIn(viewSubmenu(), 'Notifications')!;
    item.click!({ checked: false });
    expect(tracks.storeData.get('notificationsEnabled')).toBe(false);
    expect(tracks.appMenusRebuilt.count).toBeGreaterThan(before);
    expect(checkboxIn(viewSubmenu(), 'Notifications')!.checked).toBe(false);
    expect(checkboxIn(menu.buildTrayMenuTemplate(), 'Notifications')!.checked).toBe(false);
  });

  it('minimizeToTray round-trips identically from the tray surface', () => {
    const trayItem = checkboxIn(menu.buildTrayMenuTemplate(), 'Minimize to tray')!;
    trayItem.click!({ checked: false });
    expect(tracks.storeData.get('minimizeToTray')).toBe(false);
    expect(checkboxIn(viewSubmenu(), 'Minimize to tray')!.checked).toBe(false);
  });
});

describe('w10/L1 (review windows__gameux 7) — discoverability without fake accelerators', () => {
  it('the Playback menu carries a DISABLED shortcut-info row, registering nothing', () => {
    const template = menu.buildPlaybackMenuTemplate();
    const hint = template.find(
      (i) => i.label === 'Shortcuts: Space, ←, → (outside the player)'
    ) as Record<string, unknown> | undefined;
    expect(hint, 'Playback menu lost its keyboard-shortcut info row').toBeTruthy();
    // The m10 law that makes this row the sanctioned discoverability surface:
    // info only — disabled, clickless, and it displays no accelerator, so it
    // can never promise a global hotkey the shell does not register.
    expect(hint!.enabled, 'the info row must be disabled').toBe(false);
    expect(hint!.accelerator, 'an info row must not display an accelerator').toBeUndefined();
    expect(hint!.registerAccelerator).toBeUndefined();
    expect(hint!.click, 'an info row must not act on click').toBeUndefined();
    expect(hint!.type, 'a plain label row (not checkbox/separator)').toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// MW-114 [review windows__casualgamer 10]: the tray transport rows and the
// thumbar trio always send control IPC that the renderer's playerCanControl
// silently drops when no media is loaded (src/renderer/electronBridge.ts) —
// dead-but-clickable controls, the same "row that lies" class m10 fixed for
// accelerators. Main already learns the truth from every validated
// playback:progress tick (total > 0 means a live session); the surfaces must
// reflect it — transport disabled while nothing is loaded.
// ---------------------------------------------------------------------------
describe('MW-114 — transport surfaces reflect session liveness', () => {
  type Row = { label?: unknown; enabled?: unknown; type?: unknown };

  function fireProgress(payload: unknown): void {
    const handler = tracks.ipcOnHandlers.get('playback:progress')?.[0];
    if (!handler) throw new Error('playback:progress handler was not registered');
    const win = tracks.windows[0];
    if (!win) throw new Error('boot window missing');
    handler({ sender: win.webContents }, payload);
  }

  function transportRows(): Row[] {
    return (menu.buildTrayMenuTemplate() as unknown as Row[]).filter(
      (r) => r.type !== 'separator' && (r.label === 'Play/Pause' || r.label === 'Stop')
    );
  }

  it('with no session ever reported, both tray transport rows are DISABLED', () => {
    const rows = transportRows();
    expect(rows.map((r) => r.label)).toEqual(['Play/Pause', 'Stop']);
    for (const row of rows) {
      expect(row.enabled, `row ${String(row.label)} must state the dead session`).toBe(false);
    }
  });

  it('a live progress tick enables tray transport AND thumbar; session end disables both again', () => {
    const win = tracks.windows[0]!;
    const setThumbarButtons = win.setThumbarButtons as ReturnType<typeof vi.fn>;

    // …a media session starts (position 0 of a known duration):
    setThumbarButtons.mockClear();
    fireProgress({ current: 0, total: 1000, live: true });
    for (const row of transportRows()) {
      expect(row.enabled, `row ${String(row.label)} ignored the live session`).toBe(true);
    }
    expect(setThumbarButtons, 'thumbar not rebuilt on the liveness transition').toHaveBeenCalled();
    const liveButtons = setThumbarButtons.mock.calls[setThumbarButtons.mock.calls.length - 1][0] as Array<{ flags?: unknown; tooltip?: unknown }>;
    expect(liveButtons).toHaveLength(3);
    for (const button of liveButtons) {
      expect(button.flags, `thumbar ${String(button.tooltip)} ignored the live session`).toEqual(['enabled']);
    }

    // …session ends (cleared arm: total 0):
    setThumbarButtons.mockClear();
    fireProgress({ current: 500, total: 0, live: false });
    for (const row of transportRows()) {
      expect(row.enabled, `row ${String(row.label)} never retired with the session`).toBe(false);
    }
    const deadButtons = setThumbarButtons.mock.calls[setThumbarButtons.mock.calls.length - 1][0] as Array<{ flags?: unknown }>;
    expect(deadButtons).toHaveLength(3);
    for (const button of deadButtons) {
      expect(button.flags).toEqual(['disabled']);
    }
  });

  it('a refused (untrusted-sender) tick never flips liveness', () => {
    const handler = tracks.ipcOnHandlers.get('playback:progress')?.[0];
    expect(handler).toBeDefined();
    const win = tracks.windows[0]!;
    const setThumbarButtons = win.setThumbarButtons as ReturnType<typeof vi.fn>;
    setThumbarButtons.mockClear();
    handler!({ sender: { fake: true } }, { current: 0, total: 1000, live: true });
    expect(setThumbarButtons, 'an untrusted tick must not move the surfaces').not.toHaveBeenCalled();
    for (const row of transportRows()) {
      expect(row.enabled).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// windows-009 (S-win-010): a live / durationless item (Live-TV shapes report
// duration 0 or Infinity) must be a first-class transport session. Main's
// mirror used to gate on total > 0, so a {position, 0} tick read as "no
// session" and the item's play-pause/stop stayed locked out of the tray,
// menu and thumbar — silence with no visible affordance. The witness is now
// the tick's explicit `live` field (the renderer's hasPlayableMedia), and a
// live tick WITHOUT a timeline paints indeterminate progress (mode 2), not a
// refused or cleared bar. Every assertion below is RED on the parent, where
// `sessionLive = total > 0` read the 0-duration payload as dead.
// ---------------------------------------------------------------------------
describe('windows-009 — the main mirror no longer gates liveness on total > 0', () => {
  type Row = { label?: unknown; enabled?: unknown; type?: unknown };
  const SEEK_LABELS = ['Rewind 5s', 'Forward 5s'];

  function fireProgress(payload: unknown): void {
    const handler = tracks.ipcOnHandlers.get('playback:progress')?.[0];
    if (!handler) throw new Error('playback:progress handler was not registered');
    const win = tracks.windows[0];
    if (!win) throw new Error('boot window missing');
    handler({ sender: win.webContents }, payload);
  }

  function transportRows(): Row[] {
    return (menu.buildTrayMenuTemplate() as unknown as Row[]).filter(
      (r) => r.type !== 'separator' && (r.label === 'Play/Pause' || r.label === 'Stop')
    );
  }

  function menuRows(labels: string[]): Row[] {
    return (menu.buildPlaybackMenuTemplate() as unknown as Row[]).filter(
      (r) => r.type !== 'separator' && labels.includes(String(r.label))
    );
  }

  it('a 0-duration LIVE payload arms tray transport + thumbar and paints indeterminate (red on parent)', () => {
    fireProgress({ current: 500, total: 0, live: false }); // deterministic dead baseline
    const win = tracks.windows[0]!;
    win.setThumbarButtons.mockClear();
    win.setProgressBar.mockClear();

    // The renderer's live-stream tick: media loaded, no timeline (main's m5
    // law still refuses a raw Infinity — the bridge floors it to 0).
    fireProgress({ current: 37, total: 0, live: true });

    for (const row of transportRows()) {
      expect(row.enabled, `row ${String(row.label)} stayed locked out of the live session`).toBe(true);
    }
    const buttons = win.setThumbarButtons.mock.calls[win.setThumbarButtons.mock.calls.length - 1][0] as Array<{ flags?: unknown }>;
    expect(buttons).toHaveLength(3);
    // fix r1 (review d23gw major): the CENTER play/pause button arms with the
    // session; the two SEEK legs stay disabled — the renderer's
    // playerCanSeek silently drops their presses over a durationless stream,
    // and an enabled-but-dead button is the "row that lies" class.
    expect(buttons[1]!.flags, 'play/pause leg ignored the live session').toEqual(['enabled']);
    expect(buttons[0]!.flags, 'seek leg must not lie on a durationless stream').toEqual(['disabled']);
    expect(buttons[2]!.flags, 'seek leg must not lie on a durationless stream').toEqual(['disabled']);
    // No timeline to draw a percentage on — indeterminate, not a clear.
    expect(win.setProgressBar.mock.calls.map(([mode]) => mode)).toEqual([2]);
  });

  it('fix r1: the same durationless-live tick DISABLES the menu rewind/FF rows while play/pause + stop stay live', () => {
    fireProgress({ current: 500, total: 0, live: false }); // dead baseline
    fireProgress({ current: 37, total: 0, live: true }); // live, no timeline
    for (const row of menuRows(['Play/Pause', 'Stop'])) {
      expect(row.enabled, `row ${String(row.label)} ignored the live session`).toBe(true);
    }
    for (const row of menuRows(SEEK_LABELS)) {
      expect(row.enabled, `seek row ${String(row.label)} is enabled-but-dead over a durationless stream`).toBe(false);
    }
  });

  it('fix r1: a timeline appearing on a live session re-arms the seek legs (change-gated second mirror)', () => {
    fireProgress({ current: 37, total: 0, live: true }); // live, no timeline
    const win = tracks.windows[0]!;
    win.setThumbarButtons.mockClear();
    // DVR catch-up shape: the same live session gains a finite duration.
    fireProgress({ current: 37, total: 1000, live: true });
    const buttons = win.setThumbarButtons.mock.calls[win.setThumbarButtons.mock.calls.length - 1][0] as Array<{ flags?: unknown }>;
    for (const button of buttons) {
      expect(button.flags, 'every leg arms once the session is seekable').toEqual(['enabled']);
    }
    for (const row of menuRows(SEEK_LABELS)) {
      expect(row.enabled, `seek row ${String(row.label)} stayed dead with a finite timeline`).toBe(true);
    }
    // The seek-only transition still rebuilds exactly once (change-gated).
    expect(win.setThumbarButtons).toHaveBeenCalledTimes(1);
  });

  it('repeat live 0-duration ticks never churn the bar or the surfaces (change-gated law)', () => {
    const win = tracks.windows[0]!;
    // Baseline: live WITHOUT a timeline (the previous test left the session
    // seekable; this tick retires the seek mirror before the counters reset).
    fireProgress({ current: 36, total: 0, live: true });
    win.setThumbarButtons.mockClear();
    win.setProgressBar.mockClear();

    fireProgress({ current: 38, total: 0, live: true });
    fireProgress({ current: 39, total: 0, live: true });

    expect(win.setThumbarButtons, 'per-tick trio rebuild is forbidden').not.toHaveBeenCalled();
    expect(win.setProgressBar, 'per-tick indeterminate call is forbidden').not.toHaveBeenCalled();
  });

  it('the live stream ending (live=false) retires the bar and the rows again', () => {
    const win = tracks.windows[0]!;
    fireProgress({ current: 0, total: 0, live: false });
    for (const row of transportRows()) {
      expect(row.enabled, `row ${String(row.label)} never retired with the session`).toBe(false);
    }
    // The clear lands once: the previous tests already reported indeterminate,
    // this one moves the step to -1.
    expect(win.setProgressBar).toHaveBeenLastCalledWith(-1);
  });
});

// ---------------------------------------------------------------------------
// windows-005 [review phlix-windows-client]: the app-menu Playback transport
// rows sent media-* IPC unconditionally while the tray rows and thumbar trio
// already mirror session liveness (MW-114) — dead-but-clickable menu rows are
// the same "row that lies" class. The menu now follows the same mirror, and
// refreshTransportSurfaces() rebuilds the application menu on the liveness
// transition (still change-gated, never per tick).
// ---------------------------------------------------------------------------
describe('windows-005 — Playback-menu transport rows mirror session liveness', () => {
  type Row = { label?: unknown; enabled?: unknown; type?: unknown; accelerator?: unknown; click?: unknown };
  const TRANSPORT_LABELS = ['Play/Pause', 'Stop', 'Rewind 5s', 'Forward 5s'];

  function fireProgress(payload: unknown): void {
    const handler = tracks.ipcOnHandlers.get('playback:progress')?.[0];
    if (!handler) throw new Error('playback:progress handler was not registered');
    const win = tracks.windows[0];
    if (!win) throw new Error('boot window missing');
    handler({ sender: win.webContents }, payload);
  }

  function playbackRows(): Row[] {
    return (menu.buildPlaybackMenuTemplate() as unknown as Row[]).filter(
      (r) => r.type !== 'separator' && TRANSPORT_LABELS.includes(String(r.label))
    );
  }

  function lastAppMenuPlaybackRows(): Row[] {
    const built = tracks.applicationMenus[tracks.applicationMenus.length - 1] as
      | { template?: Array<{ label?: unknown; submenu?: Row[] }> }
      | undefined;
    const playback = built?.template?.find((item) => item.label === 'Playback');
    if (!playback?.submenu) throw new Error('application menu has no Playback submenu');
    return playback.submenu.filter(
      (r) => r.type !== 'separator' && TRANSPORT_LABELS.includes(String(r.label))
    );
  }

  function deadAgain(): void {
    // Deterministic dead baseline regardless of test order: a total-0 tick
    // ends any live session (and is a change-gated no-op when already dead).
    fireProgress({ current: 500, total: 0, live: false });
  }

  it('transport rows are DISABLED while no session is live (template + set menu)', () => {
    deadAgain();
    const rows = playbackRows();
    expect(rows.map((r) => r.label)).toEqual(TRANSPORT_LABELS);
    for (const row of rows) {
      expect(row.enabled, `row ${String(row.label)} must state the dead session`).toBe(false);
    }
    for (const row of lastAppMenuPlaybackRows()) {
      expect(row.enabled, 'the set application menu still renders live rows').toBe(false);
    }
  });

  it('a live tick enables the menu rows AND rebuilds the set application menu', () => {
    deadAgain();
    const before = tracks.appMenusRebuilt.count;
    fireProgress({ current: 0, total: 1000, live: true });
    expect(tracks.appMenusRebuilt.count, 'app menu not rebuilt on the liveness transition').toBeGreaterThan(before);
    for (const row of playbackRows()) {
      expect(row.enabled, `row ${String(row.label)} ignored the live session`).toBe(true);
    }
    for (const row of lastAppMenuPlaybackRows()) {
      expect(row.enabled, 'the set application menu does not carry the live rows').toBe(true);
    }
  });

  it('session end disables again, and redundant dead ticks never rebuild', () => {
    fireProgress({ current: 0, total: 1000, live: true }); // precondition: live
    const beforeEnd = tracks.appMenusRebuilt.count;
    fireProgress({ current: 500, total: 0, live: false });
    expect(tracks.appMenusRebuilt.count, 'death transition must rebuild the menu').toBeGreaterThan(beforeEnd);
    for (const row of playbackRows()) {
      expect(row.enabled, `row ${String(row.label)} never retired with the session`).toBe(false);
    }
    const steady = tracks.appMenusRebuilt.count;
    fireProgress({ current: 700, total: 0, live: false });
    expect(tracks.appMenusRebuilt.count, 'per-tick rebuild is forbidden (change-gated law)').toBe(steady);
  });

  it('a refused (untrusted-sender) tick never enables the menu rows', () => {
    deadAgain();
    const handler = tracks.ipcOnHandlers.get('playback:progress')?.[0];
    expect(handler).toBeDefined();
    const before = tracks.appMenusRebuilt.count;
    handler!({ sender: { fake: true } }, { current: 0, total: 1000, live: true });
    expect(tracks.appMenusRebuilt.count, 'an untrusted tick must not move the surfaces').toBe(before);
    for (const row of playbackRows()) {
      expect(row.enabled).toBe(false);
    }
  });

  it('non-transport rows are exempt: F11 stays ungated, the hint row stays info-only', () => {
    deadAgain();
    const dead = menu.buildPlaybackMenuTemplate() as unknown as Row[];
    const fsDead = dead.find((r) => r.label === 'Fullscreen');
    expect(fsDead?.accelerator).toBe('F11');
    expect(fsDead?.enabled, 'Fullscreen is a real command even with no media').not.toBe(false);

    fireProgress({ current: 0, total: 1000, live: true });
    const live = menu.buildPlaybackMenuTemplate() as unknown as Row[];
    const fsLive = live.find((r) => r.label === 'Fullscreen');
    expect(fsLive?.accelerator).toBe('F11');
    expect(fsLive?.enabled, 'Fullscreen must not inherit the transport gate').not.toBe(false);
    const hintLive = live.find((r) => String(r.label).startsWith('Shortcuts:'));
    expect(hintLive?.enabled, 'the hint row stays disabled whatever the session').toBe(false);
    expect(hintLive?.click, 'the hint row stays clickless').toBeUndefined();
    deadAgain();
  });
});

// ---------------------------------------------------------------------------
// windows-024 (phlix-windows-client::S-win-042) — EXECUTE the tray/menu click
// bodies. Every leg above could only assert a row's SHAPE (label, enabled,
// accelerator); that the click sends the right channel was a regex over
// index.ts, and a body wired to the wrong channel passed review. The bodies
// now live in the invokable builder in src/main/transportSurfaces.ts and fire
// the transportSenders closures this file boots for real, so they can be
// INVOKED and the window's webContents.send recorder sees the exact wire.
// The behavioral describes above double as the differential spec: they drive
// the same buildTrayMenuTemplate()/buildPlaybackMenuTemplate() wrappers
// post-extraction and their observable contract is unchanged.
// ---------------------------------------------------------------------------
describe('S-win-042 — tray/menu click bodies execute', () => {
  type Row = {
    label?: unknown;
    enabled?: unknown;
    type?: unknown;
    accelerator?: unknown;
    click?: (menuItem?: unknown) => void;
  };

  function bootWindow() {
    // The boot may construct more than one window fake (the activate/recreate
    // arms); mainWindow is the LAST one constructed, and that is the window
    // transportSenders closes over — the same index the MW-114-fold describe
    // above uses.
    const win = tracks.windows[tracks.windows.length - 1];
    if (!win) throw new Error('boot window missing');
    return win;
  }

  function sendCalls(): unknown[][] {
    const send = bootWindow().webContents.send as ReturnType<typeof vi.fn>;
    return send.mock.calls;
  }

  function clearSends(): void {
    (bootWindow().webContents.send as ReturnType<typeof vi.fn>).mockClear();
  }

  function row(template: unknown[], label: string): Row {
    const found = (template as Row[]).find((r) => r.label === label);
    if (!found) throw new Error(`no row labelled ${label}`);
    return found;
  }

  beforeEach(() => {
    // Deterministic live session: transport rows are enabled, so a click is
    // a legal user action rather than a greyed row.
    const handler = tracks.ipcOnHandlers.get('playback:progress')?.[0];
    if (!handler) throw new Error('playback:progress handler was not registered');
    handler({ sender: bootWindow().webContents }, { current: 10, total: 1000, live: true });
    clearSends();
  });

  it('the tray Stop row fires media-stop — channel only, no payload', () => {
    row(menu.buildTrayMenuTemplate(), 'Stop').click!();
    expect(sendCalls()).toEqual([['media-stop']]);
  });

  it('the tray Play/Pause row fires media-play-pause', () => {
    row(menu.buildTrayMenuTemplate(), 'Play/Pause').click!();
    expect(sendCalls()).toEqual([['media-play-pause']]);
  });

  it('the four Playback transport rows fire their OWN channels, in order, one send each', () => {
    const template = menu.buildPlaybackMenuTemplate();
    row(template, 'Play/Pause').click!();
    row(template, 'Stop').click!();
    row(template, 'Rewind 5s').click!();
    row(template, 'Forward 5s').click!();
    expect(sendCalls()).toEqual([
      ['media-play-pause'],
      ['media-stop'],
      ['media-rewind'],
      ['media-forward']
    ]);
  });

  it('the Fullscreen row is not a transport leg: it toggles the window and sends NO IPC', () => {
    clearSends();
    const win = bootWindow();
    (win.setFullScreen as ReturnType<typeof vi.fn>).mockClear();
    row(menu.buildPlaybackMenuTemplate(), 'Fullscreen').click!();
    expect(sendCalls(), 'a fullscreen command must not ride the transport channels').toEqual([]);
    // The fake reports isFullScreen() false, so the toggle enters fullscreen.
    expect(win.setFullScreen).toHaveBeenCalledWith(true);
  });

  it('the disabled info row carries no body to fire (m10/w10L1 law survives extraction)', () => {
    const hint = (menu.buildPlaybackMenuTemplate() as Row[]).find((r) =>
      String(r.label).startsWith('Shortcuts:')
    );
    expect(hint, 'hint row missing').toBeTruthy();
    expect(hint!.click, 'an info row must stay clickless').toBeUndefined();
    expect(hint!.accelerator).toBeUndefined();
  });

  it('differential: every body reaches a channel the preload listens on — extraction drifted none', () => {
    // The census (tests/unit/ipcChannels.test.ts) pins main's push inventory;
    // a body rewired to a retired or invented channel would send into the
    // void while its regex pin still matched. Fire EVERY transport body and
    // compare against the four channels the renderer actually subscribes to.
    const SUBSCRIBED = new Set(['media-play-pause', 'media-stop', 'media-rewind', 'media-forward']);
    clearSends();
    for (const template of [menu.buildTrayMenuTemplate(), menu.buildPlaybackMenuTemplate()]) {
      for (const label of ['Play/Pause', 'Stop', 'Rewind 5s', 'Forward 5s']) {
        const r = (template as Row[]).find((x) => x.label === label);
        if (r?.click) r.click();
      }
    }
    const fired = sendCalls().map(([channel]) => channel as string);
    expect(new Set(fired)).toEqual(SUBSCRIBED);
    // Payload law (docs/ipc-channels.md): the media-* pushes carry none.
    for (const call of sendCalls()) {
      expect(call.length, `channel ${String(call[0])} must send payload-less`).toBe(1);
    }
  });
});
// ---------------------------------------------------------------------------
// MW-114 fold (w13L10 review minor #4): the session-liveness mirror was
// zeroed by neither death path. render-process-gone and 'closed' already
// zero the PLAYBACK mirrors (m13 law: isPlaying/trayTooltipPlaying) but left
// transportSessionLive stale-true — until the next progress tick that a dead
// renderer never sends, the tray transport rows stay ENABLED and the thumbar
// enabled-trio keeps claiming a live session over a corpse. The cure is the
// same change-gated zero + refreshTransportSurfaces the progress arm uses.
// ---------------------------------------------------------------------------
describe('MW-114 fold — renderer death zeroes the transport liveness mirror', () => {
  type Row = { label?: unknown; enabled?: unknown; type?: unknown };

  function win(): { setThumbarButtons: ReturnType<typeof vi.fn>; on: ReturnType<typeof vi.fn>; webContents: { send: unknown } } {
    const w = tracks.windows[tracks.windows.length - 1];
    if (!w) throw new Error('boot window missing');
    return w as unknown as { setThumbarButtons: ReturnType<typeof vi.fn>; on: ReturnType<typeof vi.fn>; webContents: { send: unknown } };
  }

  function fireProgress(payload: unknown): void {
    const handler = tracks.ipcOnHandlers.get('playback:progress')?.[0];
    if (!handler) throw new Error('playback:progress handler was not registered');
    handler({ sender: win().webContents }, payload);
  }

  function transportRows(): Row[] {
    return (menu.buildTrayMenuTemplate() as unknown as Row[]).filter(
      (r) => r.type !== 'separator' && (r.label === 'Play/Pause' || r.label === 'Stop')
    );
  }

  function fireGone(): void {
    const handler = tracks.webContentsHandlers.get('render-process-gone')?.[0];
    if (!handler) throw new Error('render-process-gone handler was not registered');
    handler({}, { reason: 'crashed' });
  }

  function fireClosed(): void {
    const call = win().on.mock.calls.find(([name]) => name === 'closed');
    if (!call) throw new Error("'closed' handler was not registered");
    (call[1] as () => void)();
  }

  it('render-process-gone disables the tray transport rows and rebuilds the thumbar disabled', () => {
    fireProgress({ current: 0, total: 1000, live: true }); // a live session is reported first
    for (const row of transportRows()) {
      expect(row.enabled, 'precondition: the live tick must enable the rows').toBe(true);
    }
    const w = win();
    w.setThumbarButtons.mockClear();

    fireGone();

    for (const row of transportRows()) {
      expect(row.enabled, `row ${String(row.label)} still claims a session over a dead renderer`).toBe(false);
    }
    expect(w.setThumbarButtons, 'thumbar not rebuilt on renderer death').toHaveBeenCalled();
    const buttons = w.setThumbarButtons.mock.calls[w.setThumbarButtons.mock.calls.length - 1][0] as Array<{ flags?: unknown }>;
    for (const button of buttons) {
      expect(button.flags).toEqual(['disabled']);
    }
  });

  it("'closed' zeroes the mirror too (m13 sibling contract)", () => {
    fireProgress({ current: 0, total: 1000, live: true });
    for (const row of transportRows()) {
      expect(row.enabled, 'precondition').toBe(true);
    }

    fireClosed();

    for (const row of transportRows()) {
      expect(row.enabled, `row ${String(row.label)} survived the window's death as enabled`).toBe(false);
    }
  });
});

