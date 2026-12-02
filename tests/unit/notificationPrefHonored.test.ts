/**
 * M-WINDOWS-40 (review windows__gameux m6): the notificationsEnabled
 * preference must gate EVERY toast this process raises — including the three
 * autoUpdater arms, which historically fired raw `new Notification` guarded
 * only by isSupported(), silently overriding an explicit user opt-out.
 *
 * Harness shape mirrors autoUpdater.test.ts (vi.hoisted handler capture +
 * sync-thenable app.whenReady), with two additions: electron-store is mocked
 * so `notificationsEnabled` is a mutable pref, and the Notification mock
 * records instances (constructor options + registered click callback +
 * show()) so each gate and wiring leg is drivable.
 */
import { describe, it, expect, vi } from 'vitest';

interface RecordedNotification {
  options: { title: string; body: string };
  click?: () => void;
  wasShown: boolean;
}

const { mockAutoUpdater, mockAppWhenReady, handlers, prefs, recorded } = vi.hoisted(() => {
  const handlers: Record<string, (...args: unknown[]) => void> = {};
  const recorded: unknown[] = [];

  const autoUpdater = {
    logger: null,
    autoDownload: false,
    allowPrerelease: false,
    checkForUpdates: vi.fn().mockResolvedValue(undefined),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
    on: vi.fn(),
    once: vi.fn()
  };
  autoUpdater.on.mockImplementation((event: string, cb: (...args: unknown[]) => void) => {
    handlers[event] = cb;
    return autoUpdater;
  });

  const whenReady = vi.fn(() => ({
    then: (cb: () => void) => { cb(); }
  }));

  const prefs: Record<string, unknown> = {};

  return { mockAutoUpdater: autoUpdater, mockAppWhenReady: whenReady, handlers, prefs, recorded };
});

vi.mock('electron-log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), initialize: vi.fn() }
}));

vi.mock('electron-updater', () => ({ autoUpdater: mockAutoUpdater }));

// Deterministic prefs: get(key, fallback) consults the mutable hoisted bag.
vi.mock('electron-store', () => ({
  default: class {
    get(key: string, fallback?: unknown) {
      return key in prefs ? prefs[key] : fallback;
    }
    set(key: string, value: unknown) { prefs[key] = value; }
  }
}));

vi.mock('electron', () => ({
  // M8 batch 10: index.ts imports powerMonitor — partial electron mocks
  // make the named import throw at boot (exit-7 class, see batch 6).
  powerMonitor: { on: vi.fn() },
  app: {
    isPackaged: false,
    getVersion: () => '1.0.0',
    disableHardwareAcceleration: vi.fn(),
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    setAsDefaultProtocolClient: vi.fn(),
    whenReady: mockAppWhenReady,
    on: vi.fn(),
    quit: vi.fn()
  },
  BrowserWindow: vi.fn().mockImplementation(function () {
    return {
      loadURL: vi.fn(),
      loadFile: vi.fn(),
      show: vi.fn(),
      hide: vi.fn(),
      close: vi.fn(),
      isDestroyed: vi.fn().mockReturnValue(false),
      setAlwaysOnTop: vi.fn(),
      setFullScreen: vi.fn(),
      isFullScreen: vi.fn().mockReturnValue(false),
      maximize: vi.fn(),
      isMaximized: vi.fn().mockReturnValue(false),
      setProgressBar: vi.fn(),
      setThumbarButtons: vi.fn(),
      webContents: { send: vi.fn(), setWindowOpenHandler: vi.fn(), on: vi.fn(), openDevTools: vi.fn() },
      on: vi.fn(),
      once: vi.fn()
    };
  }),
  Menu: { buildFromTemplate: vi.fn().mockReturnValue({}), setApplicationMenu: vi.fn() },
  Tray: vi.fn().mockImplementation(function () {
    return { setToolTip: vi.fn(), setContextMenu: vi.fn(), on: vi.fn() };
  }),
  session: { defaultSession: { on: vi.fn(), setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() } },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: () => { throw new Error('mock safeStorage'); },
    decryptString: () => { throw new Error('mock safeStorage'); }
  },
  ipcMain: { handle: vi.fn(), on: vi.fn(), send: vi.fn() },
  shell: { openExternal: vi.fn() },
  nativeImage: { createFromPath: vi.fn().mockReturnValue({ isEmpty: () => false, resize: vi.fn() }) },
  dialog: { showMessageBox: vi.fn().mockResolvedValue({ response: 0 }), showMessageBoxSync: vi.fn() },
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  screen: { getAllDisplays: vi.fn().mockReturnValue([{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }]) },
  powerSaveBlocker: { start: vi.fn(), stop: vi.fn(), isStarted: vi.fn().mockReturnValue(false) },
  Notification: class implements RecordedNotification {
    static isSupported = vi.fn().mockReturnValue(true);
    click?: () => void;
    wasShown = false;
    constructor(public options: { title: string; body: string }) {
      recorded.push(this);
    }
    on(ev: string, cb: () => void) {
      if (ev === 'click') this.click = cb;
    }
    show() { this.wasShown = true; }
  }
}));

import '../../src/main/index';
import { ipcMain, BrowserWindow, Menu, dialog } from 'electron';

// MW-112: the electron mock replaces this with vi.fn(); vi.mocked gives the test
// sites their mock-handle types (tsconfig.test lib predates the overload types).
const showMessageBoxMock = vi.mocked(dialog.showMessageBox);

// m4 sender law: the boot path created one window; its webContents is the trusted sender.
function mainWebContents(): unknown {
  return (BrowserWindow as unknown as ReturnType<typeof vi.fn>).mock.results[0]!.value.webContents;
}

function invokeHandler(channel: string): (...args: unknown[]) => unknown {
  const call = (ipcMain.handle as ReturnType<typeof vi.fn>).mock.calls.find((c) => c[0] === channel);
  if (!call) throw new Error(`no ipcMain.handle registered for ${channel}`);
  return call[1] as (...args: unknown[]) => unknown;
}

const toasts = () => recorded as RecordedNotification[];

describe('M-WINDOWS-40: notificationsEnabled gates every toast origin', () => {
  it('the update-available arm stays silent when the user opted out', () => {
    prefs.notificationsEnabled = false;
    recorded.length = 0;
    handlers['update-available']({ version: '9.9.9', releaseDate: '2026-01-01' });
    // THE bug this batch cures: the arm fired a raw Notification past the pref.
    expect(toasts()).toHaveLength(0);
  });

  it('the update-downloaded arm stays silent when the user opted out', () => {
    prefs.notificationsEnabled = false;
    recorded.length = 0;
    handlers['update-downloaded']({ version: '9.9.9', releaseDate: '2026-01-01' });
    expect(toasts()).toHaveLength(0);
  });

  it('the manual not-available reply answers through a modal when the user opted out', () => {
    // MW-112 [review windows__casualgamer 7]: THIS leg used to pin the
    // silence (expect(toasts()).toHaveLength(0) was the whole test) — the pin
    // ENCODED the defect. The M-WINDOWS-12 law says a user-initiated check
    // must ANSWER; the notifications opt-out governs unsolicited toasts, never
    // the reply to an explicit request. The reply therefore falls back to a
    // modal dialog when the toast path refuses. (Silence of the TOAST is still
    // honored below — the dialog is the answer, not a toast override.)
    prefs.notificationsEnabled = false;
    recorded.length = 0;
    showMessageBoxMock.mockClear();
    // Arm the manual-check flag through the real IPC entry point first…
    // (the check-for-updates handler sets manualUpdateCheckPending)
    const check = invokeHandler('update:check-for-updates');
    mockAutoUpdater.checkForUpdates.mockClear();
    // w10/L1: the channel is sender-guarded now (deny-by-default sweep) —
    // arm through the trusted sender the file already defines.
    check({ sender: mainWebContents() });
    handlers['update-not-available']({ version: '1.0.0' } as unknown as Record<string, unknown>);
    expect(toasts()).toHaveLength(0);
    expect(mockAutoUpdater.checkForUpdates).toHaveBeenCalled();
    const calls = showMessageBoxMock.mock.calls as unknown[][];
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatchObject({
      type: 'info',
      title: "You're on the latest version",
      message: 'Phlix 1.0.0 is already the latest version.'
    });
  });

  it('with the pref on (default), the available arm toasts with the catalog copy', () => {
    delete prefs.notificationsEnabled;
    recorded.length = 0;
    handlers['update-available']({ version: '9.9.9', releaseDate: '2026-01-01' });
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0].options.title).toBe('Update Available');
    expect(toasts()[0].options.body).toBe('Phlix 9.9.9 is available. Click to download.');
    expect(toasts()[0].wasShown).toBe(true);
  });

  it('a pref-enabled downloaded toast click installs the update (wiring survives the gate)', () => {
    delete prefs.notificationsEnabled;
    recorded.length = 0;
    handlers['update-downloaded']({ version: '9.9.9', releaseDate: '2026-01-01' });
    expect(toasts()).toHaveLength(1);
    // S-windows-28 (phlix-windows-063): the terminal state the affordances key
    // off — read back through the REAL status IPC, not just "a toast existed".
    const status = invokeHandler('update:get-status')({
      sender: mainWebContents()
    }) as Record<string, unknown>;
    expect(status.status).toBe('downloaded');
    expect(status.version).toBe('9.9.9');
    mockAutoUpdater.quitAndInstall.mockClear();
    expect(typeof toasts()[0].click).toBe('function');
    toasts()[0].click!();
    expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledWith(false, false);
  });

  it('the renderer IPC path honours the same pref', () => {
    prefs.notificationsEnabled = false;
    const show = invokeHandler('notification:show');
    expect(show({ sender: mainWebContents() }, { title: 'x', body: 'y' })).toBe(false);
    delete prefs.notificationsEnabled;
    expect(show({ sender: mainWebContents() }, { title: 'x', body: 'y' })).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// MW-112 [review windows__casualgamer 7]: a user-initiated "Check for
// updates" must answer, notifications preference or not. The opt-out gates
// UNSOLICITED toasts (every leg above stands); the manual-check replies fall
// back to a modal dialog when the toast path refuses. Automatic checks gain
// no dialog — silence on a check nobody asked for is the W4.9 doctrine.
// ---------------------------------------------------------------------------
describe('MW-112: manual-check replies answer even when the toast refuses', () => {
  const armManualCheck = () => {
    const check = invokeHandler('update:check-for-updates');
    check({ sender: mainWebContents() });
  };

  it('a genuine (non-offline) error of a manual check dialogs the failure copy when opted out', () => {
    prefs.notificationsEnabled = false;
    recorded.length = 0;
    showMessageBoxMock.mockClear();
    armManualCheck();
    handlers['error']({ message: 'unable to parse the update feed' });
    expect(toasts()).toHaveLength(0);
    const calls = showMessageBoxMock.mock.calls as unknown[][];
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatchObject({
      type: 'info',
      title: 'Update Check Failed',
      message: 'Phlix could not check for updates right now. Try again later.'
    });
  });

  it('the manual available reply dialogs the available copy when opted out', () => {
    prefs.notificationsEnabled = false;
    recorded.length = 0;
    showMessageBoxMock.mockClear();
    armManualCheck();
    handlers['update-available']({ version: '9.9.9', releaseDate: '2026-01-01' });
    expect(toasts()).toHaveLength(0);
    const calls = showMessageBoxMock.mock.calls as unknown[][];
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatchObject({
      type: 'info',
      title: 'Update Available',
      message: 'Phlix 9.9.9 is available.',
      buttons: ['Download', 'Later']
    });
  });

  it('an AUTOMATIC available (no pending request) stays fully silent when opted out', () => {
    // The pin that guards the doctrine: no arming → no dialog. The pref-off
    // silence legs at the top of this file stay true for automatic checks.
    prefs.notificationsEnabled = false;
    recorded.length = 0;
    showMessageBoxMock.mockClear();
    handlers['update-available']({ version: '9.9.9', releaseDate: '2026-01-01' });
    expect(toasts()).toHaveLength(0);
    expect(showMessageBoxMock).not.toHaveBeenCalled();
  });

  it('an automatic not-available never dialogs either (the flag is one-shot)', () => {
    // Consumed-or-never-armed: after a manual check completes, the NEXT
    // (periodic) not-available must not fire a second reply of any kind.
    prefs.notificationsEnabled = false;
    recorded.length = 0;
    showMessageBoxMock.mockClear();
    handlers['update-not-available']({ version: '1.0.0' } as unknown as Record<string, unknown>);
    expect(toasts()).toHaveLength(0);
    expect(showMessageBoxMock).not.toHaveBeenCalled();
  });

  it('with the pref on, the manual reply toasts and NO dialog is raised', () => {
    delete prefs.notificationsEnabled;
    recorded.length = 0;
    showMessageBoxMock.mockClear();
    armManualCheck();
    handlers['update-not-available']({ version: '1.0.0' } as unknown as Record<string, unknown>);
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0].options.title).toBe("You're on the latest version");
    expect(showMessageBoxMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// S-windows-03 (phlix-windows-011): the headline cure. The M-WINDOWS-40 opt-
// out silence above is correct for UNSOLICITED toasts — but the old arm made
// the toast click the ONLY quitAndInstall path, so opting out of
// notifications stranded a fully-downloaded update with no way to install it
// from a prompt. The fix keeps the silence AND rebuilds the application menu
// before the (refused) toast attempt, so the Help menu carries a
// 'Restart to install Phlix <version>' row regardless of the pref.
// Red on the parent: the arm never rebuilds menus after clear, so the last
// recorded template holds no install row.
// ---------------------------------------------------------------------------
type MenuItemLikeS03 = {
  label?: string;
  submenu?: MenuItemLikeS03[];
  click?: (...args: unknown[]) => void;
};

describe('S-windows-03: install affordance survives notification opt-out', () => {
  it('with notifications off, the downloaded arm stays silent but surfaces an install row in the rebuilt menu', () => {
    prefs.notificationsEnabled = false;
    recorded.length = 0;
    (Menu.buildFromTemplate as unknown as ReturnType<typeof vi.fn>).mockClear();
    mockAutoUpdater.quitAndInstall.mockClear();

    handlers['update-downloaded']({ version: '9.9.9', releaseDate: '2026-01-01' });

    // Opt-out silence law (M-WINDOWS-40) — menu rebuild is NOT a toast.
    expect(toasts()).toHaveLength(0);

    // The rebuild happened: a template recorded AFTER the arm carries the
    // install row in the Help submenu.
    const templates = (Menu.buildFromTemplate as unknown as ReturnType<typeof vi.fn>).mock.calls
      .map((c: unknown[]) => c[0])
      .filter(Array.isArray) as MenuItemLikeS03[][];
    const withRow = templates
      .reverse()
      .find((t) => t.some((item) => item.label === 'Help' && item.submenu?.some((s) => s.label === 'Restart to install Phlix 9.9.9')));
    const help = withRow?.find((item) => item.label === 'Help');
    const row = help?.submenu?.find((item) => item.label === 'Restart to install Phlix 9.9.9');
    if (!row?.click) throw new Error('no Help-menu install row after downloaded arm with notifications off');
    row.click();
    // Shared install path with the toast click: NON-silent, assisted wizard.
    expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledWith(false, false);
  });
});
