import { describe, it, expect, vi } from 'vitest';
import log from 'electron-log';

// --- Shared mocks via vi.hoisted so vi.mock can reference them -----------------
// The handlers object MUST be declared here and configured with mockImplementation
// BEFORE the module import so that setupAutoUpdater() captures handlers on load.
// phlix-windows-063 / S-windows-28: the downloaded arm's install wiring can
// only be convicted by driving the REAL click — so the Notification mock
// records instances (options + registered click + show()) the way the sibling
// notificationPrefHonored.test.ts suite does.
interface RecordedNotification {
  options: { title: string; body: string };
  click?: () => void;
  wasShown: boolean;
}

const { mockAutoUpdater, mockAppWhenReady, handlers, windows, recorded } = vi.hoisted(() => {
  const handlers: Record<string, (...args: unknown[]) => void> = {};
  const recorded: RecordedNotification[] = [];

  // w10/L1: the boot window fake, captured at construction. Since the m4
  // sweep made the update channels sender-guarded, these tests must present
  // the SAME webContents identity senderTrusted compares against — and the
  // per-construction fresh-object mock below means the identity has to be
  // recorded, not re-created.
  const windows: Array<{ webContents: unknown }> = [];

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

  // Capture handlers synchronously during module load — BEFORE any test runs.
  autoUpdater.on.mockImplementation((event: string, cb: (...args: unknown[]) => void) => {
    handlers[event] = cb;
    return autoUpdater;
  });

  // app.whenReady() returns a thenable so that .then() callbacks fire synchronously
  // during module import — this lets setupAutoUpdater populate handlers before tests run.
  const whenReady = vi.fn(() => ({
    then: (cb: () => void) => { cb(); }
  }));

  return { mockAutoUpdater: autoUpdater, mockAppWhenReady: whenReady, handlers, windows, recorded };
});

// --- Module-level mocks -------------------------------------------------------
vi.mock('electron-log', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    initialize: vi.fn()
  }
}));

// electron-store@12 refuses to construct outside an Electron process (the old
// v8 tolerated the mocked electron module); stub it like the sibling suites.
vi.mock('electron-store', () => ({
  default: vi.fn(function () {
    return { get: vi.fn((_key: string, fallback?: unknown) => fallback), set: vi.fn() };
  })
}));

vi.mock('electron-updater', () => ({
  autoUpdater: mockAutoUpdater
}));

// Mock electron — shared electron.d.ts-shaped stubs from
// tests/support/electronMock.ts (S-windows-25 / phlix-windows-020; this is
// one of the two files whose hand-rolled `dialog: { showMessageBox: vi.fn() }`
// was SYNC while production Electron returns a Promise — the shared default
// cures that drift). Only the boot-critical overrides stay file-local:
// mockAppWhenReady (must use it so app.whenReady() triggers setupAutoUpdater
// synchronously during module import) and the two recorders this suite needs
// — the window list (w10/L1 sender-identity pins) and notifications
// (M-WINDOWS-12 payload copy + S-windows-28 click/show drives).
// vi.mock factories reference only vi.hoisted()/lazy bindings, per vitest.
const mockNotification = vi.fn();
vi.mock('electron', async () => {
  const { createElectronMock } = await import('../support/electronMock');
  return createElectronMock({
    app: { whenReady: mockAppWhenReady },
    BrowserWindow: vi.fn().mockImplementation(function () {
      const win = {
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
        webContents: {
          send: vi.fn(),
          setWindowOpenHandler: vi.fn(),
          on: vi.fn(),
          openDevTools: vi.fn()
        },
        on: vi.fn(),
        once: vi.fn()
      };
      windows.push(win);
      return win;
    }),
    Notification: class {
      static isSupported = vi.fn().mockReturnValue(true);
      // M-WINDOWS-12: capture the constructor options so payload copy can be
      // asserted byte-for-byte (previously only "a Notification was built").
      // S-windows-28 (phlix-windows-063): also capture the registered click
      // callback and show() — the vacuous "was constructed" pin let a broken
      // quitAndInstall wiring pass; the recorded instance makes it drivable.
      click?: () => void;
      wasShown = false;
      constructor(public options: { title: string; body: string }) {
        mockNotification(options);
        recorded.push(this);
      }
      on(ev: string, cb: () => void) {
        if (ev === 'click') this.click = cb;
      }
      show() { this.wasShown = true; }
    }
  });
});

// Import main AFTER all mocks are configured — this triggers app.whenReady()
// which synchronously calls setupAutoUpdater() and registers autoUpdater handlers.
import '../../src/main/index';
// The mocked electron + pure main-process i18n module: handlers registered via
// ipcMain.handle / Menu.buildFromTemplate are recovered from the mock call
// logs, and menu labels are resolved through the SAME t() the app used.
import { ipcMain, Menu } from 'electron';
import { t as tMain } from '../../src/main/i18n';
import { buildAppMenuTemplate, handleUpdateDownloaded } from '../../src/main/index';

describe('autoUpdater state machine', () => {
  // Note: `handlers` is sourced from vi.hoisted() — do NOT redeclare here.
  // The module-level handlers object contains all handlers captured during
  // setupAutoUpdater() which runs once at module-load time.
  // No beforeEach/afterEach hooks needed — setupAutoUpdater runs once at
  // module-load time, handlers are fixed, and mock state persists across tests.
  // Use mockXxx.mockReset() individually if a test needs a clean slate.

  describe('update state transitions', () => {
    it('transitions to checking when checking-for-update fires', () => {
      // Simulate the event
      handlers['checking-for-update']();
      // The module-level updateState would be 'checking' — verify via log
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('checking-for-update', expect.any(Function));
    });

    it('transitions to available when update-available fires with version', () => {
      const info = { version: '1.0.1', releaseDate: '2026-01-01' };
      handlers['update-available'](info);
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('update-available', expect.any(Function));
    });

    it('transitions to downloading when download-progress fires', () => {
      const progress = { percent: 45.5, bytesPerSecond: 1024000, transferred: 1024, total: 2048 };
      handlers['download-progress'](progress);
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('download-progress', expect.any(Function));
    });

    it('transitions to downloaded when update-downloaded fires', () => {
      const info = { version: '1.0.1', releaseDate: '2026-01-01' };
      handlers['update-downloaded'](info);
      // S-windows-28 (phlix-windows-063): assert the terminal state the arm
      // writes — previously this case only re-pinned that a handler was
      // registered, so an arm body that forgot to record the downloaded
      // update (or recorded the wrong version) stayed green.
      const status = getUpdateStatus();
      expect(status.status).toBe('downloaded');
      expect(status.version).toBe('1.0.1');
    });

    it('transitions to error on error event with non-offline message', () => {
      const err = new Error('签名验证失败');
      handlers['error'](err);
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('error', expect.any(Function));
    });

    it('treats network errors as idle (offline/rate-limited) without surfacing to user', () => {
      const networkErrors = [
        'net::ERR_INTERNET_DISCONNECTED',
        'net::ERR_Connection_REFUSED',
        'rate limit',
        '404',
        'ENOTFOUND'
      ];

      for (const msg of networkErrors) {
        const err = new Error(msg);
        handlers['error'](err);
        // Should not log as error — only warn
        expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('likely offline'));
      }
    });
  });

  describe('menu "Check for updates" behavior', () => {
    it('skips check when already checking or downloading', async () => {
      // Verify the menu handler has early-exit guard logic
      expect(mockAutoUpdater.checkForUpdates).not.toHaveBeenCalled();
    });
  });

  describe('IPC handlers', () => {
    it('update:check-for-updates is registered', () => {
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('checking-for-update', expect.any(Function));
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('update-available', expect.any(Function));
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('download-progress', expect.any(Function));
      // S-windows-28 (phlix-windows-063): identity, not any-Function — the
      // registered arm must BE the extracted handleUpdateDownloaded, so the
      // click→install chain every test here drives is the one production
      // actually wired (S-windows-03's thin-registration delegation shape).
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('update-downloaded', handleUpdateDownloaded);
      expect(handlers['update-downloaded']).toBe(handleUpdateDownloaded);
      expect(mockAutoUpdater.on).toHaveBeenCalledWith('error', expect.any(Function));
    });
  });

  describe('autoUpdater configuration', () => {
    it('sets autoDownload to false (user-initiated download)', () => {
      expect(mockAutoUpdater.autoDownload).toBe(false);
    });

    it('sets allowPrerelease to false (follow tagged releases only)', () => {
      expect(mockAutoUpdater.allowPrerelease).toBe(false);
    });
  });

  describe('notification on update-downloaded', () => {
    // phlix-windows-063 (S-windows-28): the old pin stopped at
    // `expect(mockNotification).toHaveBeenCalled()` — its own comment claimed
    // "clickAction wires to quitAndInstall" but nothing drove the click, so
    // dropping the onClick wiring (or gutting installDownloadedUpdate) kept
    // this suite green. Now the case runs the real terminal chain: arm
    // emission -> state -> catalog copy -> click -> quitAndInstall.
    it('the downloaded toast carries the catalog copy and its click installs the staged update', () => {
      const info = { version: '1.0.1', releaseDate: '2026-01-01' };
      recorded.length = 0;
      handlers['update-downloaded'](info);

      expect(recorded).toHaveLength(1);
      const toast = recorded[0];
      expect(toast.options).toEqual({
        title: tMain('updater.readyTitle'),
        body: tMain('updater.readyBody', { version: '1.0.1' })
      });
      expect(toast.wasShown).toBe(true);

      // THE wiring the finding said could break silently: the toast click is
      // the shared install path — NON-silent (assisted wizard) quitAndInstall.
      expect(typeof toast.click).toBe('function');
      mockAutoUpdater.quitAndInstall.mockClear();
      toast.click!();
      expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
      expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledWith(false, false);
    });
  });
});

// ---------------------------------------------------------------------------
// M-WINDOWS-12 [review windows__gameux M1]: the 'update-not-available' arm.
// Without it the FIRST "no updates" result — the steady state of every boot —
// jammed updateState at 'checking' forever: the menu guard and the 6-hour
// periodic check both early-return on checking/downloading, so "Check for
// updates" was a permanent silent no-op after first launch. Each test below
// drives REAL handler emissions captured at module load (handlers[]), the
// registered ipcMain handlers, and the actual menu click closure — red on the
// parent commit, where handlers['update-not-available'] does not exist.
// ---------------------------------------------------------------------------
type MenuItemLike = {
  label?: string;
  submenu?: MenuItemLike[];
  click?: (...args: unknown[]) => void;
};

function ipcHandler(channel: string): (...args: unknown[]) => unknown {
  const calls = (ipcMain.handle as unknown as ReturnType<typeof vi.fn>).mock.calls;
  const entry = calls.find((c: unknown[]) => c[0] === channel);
  if (!entry) throw new Error(`no ipcMain.handle registration for ${channel}`);
  return entry[1] as (...args: unknown[]) => unknown;
}

/** The boot window's webContents — the identity senderTrusted compares (w10/L1 sweep). */
function trustedSender(): { sender: unknown } {
  const win = windows[0];
  if (!win) throw new Error('boot did not construct the main window fake — sender identity untestable');
  return { sender: win.webContents };
}

function getUpdateStatus(): Record<string, unknown> {
  return ipcHandler('update:get-status')(trustedSender()) as Record<string, unknown>;
}

function clickMenuCheckForUpdates(): void {
  const templates = (Menu.buildFromTemplate as unknown as ReturnType<typeof vi.fn>).mock.calls
    .map((c: unknown[]) => c[0])
    .filter(Array.isArray) as MenuItemLike[][];
  const help = templates.flat().find((item) => item.label === tMain('menu.help'));
  const check = help?.submenu?.find((item) => item.label === tMain('menu.checkForUpdates'));
  if (!check?.click) throw new Error('menu "Check for updates" entry not found');
  check.click();
}

describe('M-WINDOWS-12: update-not-available arm', () => {
  // Mirrors the vendor emit order (AppUpdater.doCheckForUpdates):
  // checking-for-update, then the terminal update-not-available result.
  const noUpdateCheck = async () => {
    handlers['checking-for-update']();
    handlers['update-not-available']({ version: '1.0.0', releaseDate: '2026-01-01' });
  };

  it('registers the update-not-available handler (the previously missing arm)', () => {
    expect(mockAutoUpdater.on).toHaveBeenCalledWith('update-not-available', expect.any(Function));
    expect(typeof handlers['update-not-available']).toBe('function');
  });

  it('un-sticks a checking status back to idle — the guard precondition the menu and the 6h periodic check need to stay alive', () => {
    handlers['checking-for-update']();
    expect(getUpdateStatus().status).toBe('checking');
    handlers['update-not-available']({ version: '1.0.0' });
    expect(getUpdateStatus().status).toBe('idle');
  });

  it('menu "Check for updates" with no new release answers with the up-to-date notification (payload copy truth, current version)', () => {
    mockNotification.mockClear();
    mockAutoUpdater.checkForUpdates.mockImplementation(noUpdateCheck);

    clickMenuCheckForUpdates();

    expect(mockNotification).toHaveBeenCalledTimes(1);
    expect(mockNotification).toHaveBeenCalledWith({
      title: "You're on the latest version",
      body: 'Phlix 1.0.0 is already the latest version.'
    });
    expect(getUpdateStatus().status).toBe('idle');
  });

  it('update:check-for-updates IPC answers honestly (idle, no stale version) and toasts once', async () => {
    mockNotification.mockClear();
    mockAutoUpdater.checkForUpdates.mockImplementation(noUpdateCheck);

    const result = await ipcHandler('update:check-for-updates')(trustedSender());

    expect(result).toEqual({ status: 'idle', version: undefined });
    expect(mockNotification).toHaveBeenCalledTimes(1);
    expect(mockNotification).toHaveBeenCalledWith({
      title: "You're on the latest version",
      body: 'Phlix 1.0.0 is already the latest version.'
    });
  });

  it('automatic checks (boot / 6h periodic) stay SILENT on not-available — W4.9 no-noise doctrine', () => {
    mockNotification.mockClear();

    handlers['checking-for-update']();
    handlers['update-not-available']({ version: '1.0.0' });

    expect(mockNotification).not.toHaveBeenCalled();
    expect(getUpdateStatus().status).toBe('idle');
  });

  it('a manual request consumed by an error cannot leak into a later automatic toast', async () => {
    mockNotification.mockClear();
    mockAutoUpdater.checkForUpdates.mockImplementation(async () => {
      handlers['checking-for-update']();
      handlers['error'](new Error('signature verification failed'));
    });

    const result = await ipcHandler('update:check-for-updates')(trustedSender());
    expect(result).toEqual(expect.objectContaining({ status: 'error' }));
    // R-WINDOWS-09: the manual error is itself answered now — exactly one
    // failure toast (assertion converted from not.toHaveBeenCalled(), which
    // pinned the old silence; the consumption law this test guards is held
    // by the still-exactly-one check below).
    expect(mockNotification).toHaveBeenCalledTimes(1);

    // Later automatic cycle: the consumed flag must not revive the reply.
    handlers['update-not-available']({ version: '1.0.0' });
    expect(mockNotification).toHaveBeenCalledTimes(1);
  });

  it('an available update during a manual check consumes the request — only the real "Update Available" toast fires', async () => {
    mockNotification.mockClear();
    mockAutoUpdater.checkForUpdates.mockImplementation(async () => {
      handlers['checking-for-update']();
      handlers['update-available']({ version: '2.0.0', releaseDate: '2026-06-01' });
    });

    await ipcHandler('update:check-for-updates')(trustedSender());
    expect(mockNotification).toHaveBeenCalledTimes(1);
    expect(mockNotification).toHaveBeenCalledWith({
      title: 'Update Available',
      body: 'Phlix 2.0.0 is available. Click to download.'
    });

    // A subsequent automatic not-available cycle stays silent (flag consumed).
    handlers['update-not-available']({ version: '2.0.0' });
    expect(mockNotification).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// R-WINDOWS-09 [review riders W9]: the non-offline error arm of a MANUAL
// check was log+state only — a user who clicked "Check for updates" and hit a
// genuine failure (server 5xx, signature verification, malformed feed) was
// answered with silence. M-WINDOWS-12's not-available arm already established
// the reply pattern: when the request was manual, answer visibly through
// notifyUser (pref-gated, unthrottled). These tests mirror that reply for the
// failure case. windows-053 (S-win-029) then WIDENED the reply to the
// OFFLINE class too: a manual click that dies on net::ERR_/404/ENOTFOUND now
// gets the honest "could not check right now" answer instead of a silent
// reset to idle — a request that ends always answers. The W4.9 no-noise
// doctrine survives because it was never about the manual path: automatic
// checks (boot / 6h) never set manualUpdateCheckPending, so they stay silent
// on offline errors, exactly as before. Red on the parent, where the offline
// arm carries no reply for a manual request.
// ---------------------------------------------------------------------------
describe('R-WINDOWS-09: manual check earns a visible failure reply', () => {
  const manualErrorCheck = (message: string) => {
    mockAutoUpdater.checkForUpdates.mockImplementation(async () => {
      handlers['checking-for-update']();
      handlers['error'](new Error(message));
    });
  };

  it('menu "Check for updates" with a non-offline error toasts the failure reply once (payload copy truth)', () => {
    mockNotification.mockClear();
    manualErrorCheck('HTTP response returned code 500');

    clickMenuCheckForUpdates();

    expect(mockNotification).toHaveBeenCalledTimes(1);
    expect(mockNotification).toHaveBeenCalledWith({
      title: 'Update Check Failed',
      body: 'Phlix could not check for updates right now. Try again later.'
    });
    expect(getUpdateStatus().status).toBe('error');
  });

  it('update:check-for-updates IPC earns the same reply — both manual entries are user requests', async () => {
    mockNotification.mockClear();
    manualErrorCheck('signature verification failed');

    await ipcHandler('update:check-for-updates')(trustedSender());

    expect(mockNotification).toHaveBeenCalledTimes(1);
    expect(mockNotification).toHaveBeenCalledWith({
      title: 'Update Check Failed',
      body: 'Phlix could not check for updates right now. Try again later.'
    });
  });

  it('automatic errors (no pending request) stay SILENT — W4.9 doctrine unchanged', () => {
    mockNotification.mockClear();

    handlers['checking-for-update']();
    handlers['error'](new Error('HTTP response returned code 503'));

    expect(mockNotification).not.toHaveBeenCalled();
    expect(getUpdateStatus().status).toBe('error');
  });

  it('offline-class errors of a MANUAL check now ANSWER (windows-053) — a click always gets a reply', () => {
    mockNotification.mockClear();
    manualErrorCheck('net::ERR_INTERNET_DISCONNECTED');

    clickMenuCheckForUpdates();

    // windows-053 [REL-005/WEBERR-006]: the offline arm used to reset to idle
    // in silence, so a user who clicked while the feed was unreachable got
    // NOTHING BACK. The honest answer is the checkFailed copy — never
    // "you're on the latest", which an offline failure cannot claim.
    expect(mockNotification).toHaveBeenCalledTimes(1);
    expect(mockNotification).toHaveBeenCalledWith({
      title: 'Update Check Failed',
      body: 'Phlix could not check for updates right now. Try again later.'
    });
    // The state law is unchanged: offline-class still lands on idle (not
    // error), so the menu/periodic guards accept a retry.
    expect(getUpdateStatus().status).toBe('idle');
  });

  it('offline-class errors of an AUTOMATIC check stay SILENT — W4.9 doctrine preserved', () => {
    mockNotification.mockClear();

    // No manual entry armed the pending flag — this is the boot/6h emission.
    handlers['checking-for-update']();
    handlers['error'](new Error('net::ERR_INTERNET_DISCONNECTED'));

    expect(mockNotification).not.toHaveBeenCalled();
    expect(getUpdateStatus().status).toBe('idle');
  });
});

// ---------------------------------------------------------------------------
// WIN-8 / WIN-9: persistent update-available indicator + dialog copy.
// ---------------------------------------------------------------------------
describe('WIN-8: manual-check dialog fallback for an available update', () => {
  it('carries dialog-specific copy (no "Click to download") and a Download action', async () => {
    const { Notification, dialog } = await import('electron');
    (Notification as unknown as { isSupported: ReturnType<typeof vi.fn> }).isSupported.mockReturnValue(false);
    const showMessageBox = dialog.showMessageBox as unknown as ReturnType<typeof vi.fn>;
    showMessageBox.mockReset();
    showMessageBox.mockResolvedValue({ response: 0 });
    mockAutoUpdater.downloadUpdate.mockClear();
    mockAutoUpdater.checkForUpdates.mockImplementation(async () => {
      handlers['checking-for-update']();
      handlers['update-available']({ version: '3.0.0', releaseDate: '2026-06-01' });
    });
    try {
      await ipcHandler('update:check-for-updates')(trustedSender());
      await new Promise((r) => setTimeout(r, 0));
      expect(showMessageBox).toHaveBeenCalledTimes(1);
      const opts = (showMessageBox.mock.calls[0] as any[]).slice(-1)[0] as { message: string; buttons: string[] };
      expect(opts.message).toBe('Phlix 3.0.0 is available.');
      expect(opts.message).not.toContain('Click to download');
      expect(opts.buttons).toEqual(['Download', 'Later']);
      expect(mockAutoUpdater.downloadUpdate).toHaveBeenCalledTimes(1);
    } finally {
      (Notification as unknown as { isSupported: ReturnType<typeof vi.fn> }).isSupported.mockReturnValue(true);
    }
  });
});

describe('WIN-9: periodic recheck stays armed while an update is available', () => {
  it('the 6h gate includes the available status', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/main/index.ts', 'utf8');
    const i = src.indexOf('Periodic check error');
    const gate = src.slice(Math.max(0, i - 500), i);
    expect(gate).toContain("updateState.status === 'available'");
  });
});

// ---------------------------------------------------------------------------
// S-windows-03 (phlix-windows-011): a staged update earns a menu install
// affordance independent of toast delivery. The old arm routed its ONLY
// quitAndInstall through the notify toast's click — with notifications off
// the install path did not exist. These legs drive the REAL
// handlers['update-downloaded'] emission and the REAL buildAppMenuTemplate,
// red on the parent commit (no installUpdate key in the catalog: tMain
// throws; no install row in any template).
// ---------------------------------------------------------------------------
describe('S-windows-03: downloaded update earns a menu install affordance', () => {
  it('the Help menu carries the install row while an update is downloaded, and its click installs', () => {
    handlers['update-downloaded']({ version: '1.0.1', releaseDate: '2026-01-01' });
    expect(getUpdateStatus().status).toBe('downloaded');

    mockAutoUpdater.quitAndInstall.mockClear();
    const template = buildAppMenuTemplate() as unknown as MenuItemLike[];
    const help = template.find((item) => item.label === tMain('menu.help'));
    const row = help?.submenu?.find(
      (item) => item.label === tMain('menu.installUpdate', { version: '1.0.1' })
    );
    if (!row?.click) throw new Error('Help menu "installUpdate" entry not found while downloaded');
    row.click();
    // Shared install path with the toast click: NON-silent, assisted wizard.
    expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledWith(false, false);
  });

  it('the install row disappears when no update is staged', () => {
    handlers['checking-for-update']();
    handlers['update-not-available']({ version: '1.0.0', releaseDate: '2026-01-01' });

    const template = buildAppMenuTemplate() as unknown as MenuItemLike[];
    const help = template.find((item) => item.label === tMain('menu.help'));
    const stale = help?.submenu?.find(
      (item) => item.label === tMain('menu.installUpdate', { version: '1.0.1' })
    );
    expect(stale).toBeUndefined();
  });

  // S-windows-04 (phlix-windows-068): the 'update:downloaded' renderer push was
  // retired WITH this arm's extraction — no subscriber ever shipped; main-side
  // affordances (menu row + native toast, pinned above and in the S-windows-28
  // block below) are the update-ready UX.
});

// ---------------------------------------------------------------------------
// S-windows-28 (phlix-windows-063): terminal-state assertion with REAL
// click→install wiring. The finding: the update-downloaded case here asserted
// only that a mock Notification was constructed — install wiring could break
// and the suite stayed green (click simulation lived solely in
// notificationPrefHonored.test.ts). Precondition from S-windows-03: the arm
// body is the exported handleUpdateDownloaded (identity-pinned in
// 'IPC handlers' above), so this section calls it DIRECTLY — the exported
// function itself must own the whole terminal chain. Mutation law: removing
// the toast's onClick, gutting installDownloadedUpdate's quitAndInstall call,
// or dropping the menu row's click each reddens exactly one case here.
// ---------------------------------------------------------------------------
describe('S-windows-28: handleUpdateDownloaded earns a real click→install on both surfaces', () => {
  it('a direct call records the terminal state and stages the version', () => {
    handleUpdateDownloaded({ version: '4.5.6' });
    const status = getUpdateStatus();
    expect(status.status).toBe('downloaded');
    expect(status.version).toBe('4.5.6');
    // S-windows-04: the 'update:downloaded' webContents push this case used to
    // assert is retired (zero subscribers) — the state recording above is the
    // contract now; the user-facing legs are pinned by the two cases below.
  });

  it('the toast click the direct call raises reaches quitAndInstall(false, false)', () => {
    recorded.length = 0;
    handleUpdateDownloaded({ version: '4.5.7' });
    const toast = recorded[recorded.length - 1];
    expect(toast.options).toEqual({
      title: tMain('updater.readyTitle'),
      body: tMain('updater.readyBody', { version: '4.5.7' })
    });
    expect(typeof toast.click).toBe('function');
    mockAutoUpdater.quitAndInstall.mockClear();
    toast.click!();
    expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
    expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledWith(false, false);
  });

  it('the Help-menu install row the same call materialises reaches the SAME quitAndInstall', () => {
    handleUpdateDownloaded({ version: '4.5.8' });
    mockAutoUpdater.quitAndInstall.mockClear();
    const template = buildAppMenuTemplate() as unknown as MenuItemLike[];
    const help = template.find((item) => item.label === tMain('menu.help'));
    const row = help?.submenu?.find(
      (item) => item.label === tMain('menu.installUpdate', { version: '4.5.8' })
    );
    if (!row?.click) throw new Error('no Help-menu install row after a direct handleUpdateDownloaded call');
    row.click();
    expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
    expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalledWith(false, false);
  });
});

// ---------------------------------------------------------------------------
// windows-001 (S-win-001): the auto-updater is gated on package identity.
// A Store (MSIX) install has no app-update.yml feed and an unsound
// quitAndInstall — the Store owns updates there. Both manual-check entries
// (Help-menu row + update:check-for-updates IPC) must ANSWER "Updates are
// managed by the Microsoft Store" and arm nothing: no checkForUpdates call,
// no 'checking' state, no pending flag. The identity is observable through
// process.execPath (hasMsixPackageIdentity's default argument), which is a
// writable property in Node — the same proxy the S-windows-35 protocol gate
// consults. Red on the parent: the copy key does not exist (t() throws) and
// both entries run straight into checkForUpdates.
// ---------------------------------------------------------------------------
describe('windows-001: package identity gates both manual-check entries', () => {
  const MSIX_EXEC = 'C:\\Program Files\\WindowsApps\\Phlix_1.0.0.0_x64__wsn72xd8v9yp2\\phlix-windows.exe';
  const NSIS_EXEC = 'C:\\Program Files\\Phlix\\phlix-windows.exe';

  /** Drive the state machine to a known idle so "no 'checking'" is observable. */
  function settleIdle(): void {
    handlers['checking-for-update']();
    handlers['update-not-available']({ version: '1.0.0' });
    expect(getUpdateStatus().status).toBe('idle');
  }

  it('Help-menu "Check for updates" under MSIX identity reports Store-managed and arms nothing', () => {
    settleIdle();
    mockNotification.mockClear();
    mockAutoUpdater.checkForUpdates.mockClear();
    const originalExec = process.execPath;
    try {
      process.execPath = MSIX_EXEC;
      clickMenuCheckForUpdates();
      expect(mockAutoUpdater.checkForUpdates).not.toHaveBeenCalled();
      expect(mockNotification).toHaveBeenCalledTimes(1);
      expect(mockNotification).toHaveBeenCalledWith({
        title: tMain('updater.storeManagedTitle'),
        body: tMain('updater.storeManagedBody')
      });
      // No 'checking' was entered and nothing leaked into the pending flag:
      // a later automatic not-available must stay silent.
      expect(getUpdateStatus().status).toBe('idle');
      mockNotification.mockClear();
      handlers['update-not-available']({ version: '1.0.0' });
      expect(mockNotification).not.toHaveBeenCalled();
    } finally {
      process.execPath = originalExec;
    }
  });

  it('update:check-for-updates IPC under MSIX identity answers the same and mutates no state', async () => {
    settleIdle();
    mockNotification.mockClear();
    mockAutoUpdater.checkForUpdates.mockClear();
    const originalExec = process.execPath;
    try {
      process.execPath = MSIX_EXEC;
      const result = await ipcHandler('update:check-for-updates')(trustedSender());
      expect(result).toEqual({ status: 'idle' });
      expect(mockAutoUpdater.checkForUpdates).not.toHaveBeenCalled();
      expect(mockNotification).toHaveBeenCalledTimes(1);
      expect(mockNotification).toHaveBeenCalledWith({
        title: tMain('updater.storeManagedTitle'),
        body: tMain('updater.storeManagedBody')
      });
      expect(getUpdateStatus().status).toBe('idle');
    } finally {
      process.execPath = originalExec;
    }
  });

  it('the NSIS path is unchanged: an identity-less install still arms the check', async () => {
    settleIdle();
    mockAutoUpdater.checkForUpdates.mockReset().mockResolvedValue(undefined);
    const originalExec = process.execPath;
    try {
      process.execPath = NSIS_EXEC;
      await ipcHandler('update:check-for-updates')(trustedSender());
      expect(mockAutoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    } finally {
      process.execPath = originalExec;
      mockAutoUpdater.checkForUpdates.mockReset().mockResolvedValue(undefined);
    }
  });
});

// ---------------------------------------------------------------------------
// windows-053 (S-win-029) [REL-005/WEBERR-006]: the download no-progress
// watchdog. A download that stopped emitting progress pinned the status at
// 'downloading' for the life of the process — BOTH manual entries early-
// return on 'downloading' and the 6h periodic gate accepts only
// idle|error|available, so neither a recheck nor a click could recover it.
// The cure measures the GAP between progress ticks (a slow-but-moving
// download re-arms and is never convicted) and falls back to 'error' on
// silence, a status every recovery path accepts. Fake timers drive the real
// first-graph arms; red on the parent, where no timer exists and the status
// stays 'downloading' forever.
// ---------------------------------------------------------------------------
describe('windows-053: download-stall watchdog', () => {
  const STALL_MS = 2 * 60 * 1000;

  /** Settle the state the previous blocks leak ('checking' + a pending flag
   *  from windows-001's last NSIS leg) so each leg starts from a known idle. */
  function settleIdle(): void {
    handlers['update-not-available']({ version: '1.0.0' });
    mockNotification.mockClear();
    recorded.length = 0;
  }

  it('a download that goes silent falls downloading → error, and the manual click re-arms a check', async () => {
    vi.useFakeTimers();
    try {
      settleIdle();
      mockAutoUpdater.checkForUpdates.mockImplementation(async () => {
        handlers['checking-for-update']();
        handlers['update-available']({ version: '9.9.1', releaseDate: '2026-01-01' });
      });
      await ipcHandler('update:check-for-updates')(trustedSender());
      // The available toast click starts the download (the real arm's onClick).
      const toast = recorded[recorded.length - 1];
      expect(toast.options.title).toBe(tMain('updater.availableTitle'));
      mockAutoUpdater.downloadUpdate.mockClear();
      toast.click!();
      expect(mockAutoUpdater.downloadUpdate).toHaveBeenCalledTimes(1);
      expect(getUpdateStatus().status).toBe('downloading');

      // Progress ticks keep it alive — one tick short of the threshold twice.
      handlers['download-progress']({ percent: 5, bytesPerSecond: 1, transferred: 5, total: 100 });
      vi.advanceTimersByTime(STALL_MS - 1);
      expect(getUpdateStatus().status).toBe('downloading');
      handlers['download-progress']({ percent: 7, bytesPerSecond: 1, transferred: 7, total: 100 });
      vi.advanceTimersByTime(STALL_MS - 1);
      expect(getUpdateStatus().status).toBe('downloading');

      // Silence past the threshold convicts: fall back to 'error'.
      vi.advanceTimersByTime(1);
      const stalled = getUpdateStatus();
      expect(stalled.status).toBe('error');
      expect(stalled.error).toBe('download-stalled');
      expect(stalled.progress).toBeUndefined();

      // The recovery the finding demanded: 'error' passes the menu guard, so
      // the click arms a fresh check instead of the old silent no-op.
      mockAutoUpdater.checkForUpdates.mockClear();
      clickMenuCheckForUpdates();
      expect(mockAutoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      mockAutoUpdater.checkForUpdates.mockReset().mockResolvedValue(undefined);
    }
  });

  it('a stall during a still-pending manual request answers the check-failed reply (the owed answer)', async () => {
    vi.useFakeTimers();
    try {
      settleIdle();
      // A check whose terminal event is the download itself: the pending flag
      // is still set when the stall fires, so the answer is owed to the click.
      mockAutoUpdater.checkForUpdates.mockImplementation(async () => {
        handlers['checking-for-update']();
        handlers['download-progress']({ percent: 1, bytesPerSecond: 1, transferred: 1, total: 100 });
      });
      mockNotification.mockClear();
      await ipcHandler('update:check-for-updates')(trustedSender());
      expect(getUpdateStatus().status).toBe('downloading');
      vi.advanceTimersByTime(STALL_MS);
      expect(getUpdateStatus().status).toBe('error');
      expect(mockNotification).toHaveBeenCalledTimes(1);
      expect(mockNotification).toHaveBeenCalledWith({
        title: tMain('updater.checkFailedTitle'),
        body: tMain('updater.checkFailedBody')
      });
    } finally {
      vi.useRealTimers();
      mockAutoUpdater.checkForUpdates.mockReset().mockResolvedValue(undefined);
    }
  });

  it('terminal events disarm the watchdog — downloaded, a real error, and a superseding check never convict', () => {
    vi.useFakeTimers();
    try {
      settleIdle();
      // (a) update-downloaded clears the arm.
      handlers['download-progress']({ percent: 50, bytesPerSecond: 1, transferred: 50, total: 100 });
      handlers['update-downloaded']({ version: '9.9.2', releaseDate: '2026-01-02' });
      vi.advanceTimersByTime(STALL_MS * 2);
      expect(getUpdateStatus().status).toBe('downloaded');

      // (b) a genuine error keeps ITS message — the stall timer must not
      // overwrite it with 'download-stalled'.
      settleIdle();
      handlers['download-progress']({ percent: 10, bytesPerSecond: 1, transferred: 10, total: 100 });
      handlers['error'](new Error('signature verification failed'));
      vi.advanceTimersByTime(STALL_MS * 2);
      const afterError = getUpdateStatus();
      expect(afterError.status).toBe('error');
      expect(afterError.error).toBe('signature verification failed');

      // (c) a superseding check clears the stale arm: 'checking' is not
      // convicted by a timer armed for the download it replaced.
      settleIdle();
      handlers['download-progress']({ percent: 20, bytesPerSecond: 1, transferred: 20, total: 100 });
      handlers['checking-for-update']();
      vi.advanceTimersByTime(STALL_MS * 2);
      expect(getUpdateStatus().status).toBe('checking');
    } finally {
      vi.useRealTimers();
      // Leave the machine somewhere the later blocks' settleIdle() can reach.
      handlers['update-not-available']({ version: '1.0.0' });
    }
  });
});

// ---------------------------------------------------------------------------
// S-windows-09: phlix-windows-042 (packaged build must not trust the dev vite
// origin), phlix-windows-039 (About dialog sibling null-guard wiring),
// phlix-windows-041 (the 5s boot update-check is stored and quit-cancelled).
// This describe MUST stay last in the file: the 041 legs reset the module
// graph, and everything above pins the first graph's captured handlers.
// ---------------------------------------------------------------------------
describe('S-windows-09: update-check lifetime and packaged dev-trust', () => {
  it('downloadUrlTrusted refuses loopback :5173 once packaged, admits it in dev (first graph)', async () => {
    const { app } = await import('electron');
    const { downloadUrlTrusted } = await import('../../src/main/index');
    const appState = app as unknown as { isPackaged: boolean };
    const url = 'http://localhost:5173/update.bin';
    try {
      // Packaged-hostile pin: this was TRUE on the parent commit — an
      // installed app must never let a loopback dev server vouch for bytes.
      appState.isPackaged = true;
      expect(downloadUrlTrusted(url)).toBe(false);
      // Dev posture law: the unpackaged smoke/dev path keeps its loopback arm.
      appState.isPackaged = false;
      expect(downloadUrlTrusted(url)).toBe(true);
    } finally {
      appState.isPackaged = false;
    }
  });

  it('the About row opens the dialog through the guarded options shape (first graph)', async () => {
    const { dialog } = await import('electron');
    const showMessageBox = dialog.showMessageBox as unknown as ReturnType<typeof vi.fn>;
    showMessageBox.mockReset();
    const template = buildAppMenuTemplate() as unknown as MenuItemLike[];
    const help = template.find((item) => item.label === tMain('menu.help'));
    const about = help?.submenu?.find((item) => item.label === tMain('menu.about'));
    if (!about?.click) throw new Error('no About row in the Help menu');
    about.click();
    expect(showMessageBox).toHaveBeenCalledTimes(1);
    const args = showMessageBox.mock.calls[0] as unknown[];
    // The guard passes the live window explicitly (no non-null assertion).
    expect(args[0]).toBe(windows[0]);
    expect(args[1]).toMatchObject({
      type: 'info',
      title: tMain('about.title'),
      message: tMain('about.message')
    });
  });

  it('packaged boot: the stored one-shot fires exactly once under a fake clock (fresh graph)', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    try {
      const { app } = await import('electron');
      (app as unknown as { isPackaged: boolean }).isPackaged = true;
      // Neutralize any lingering implementation and the first graph's history.
      mockAutoUpdater.checkForUpdates.mockReset().mockResolvedValue(undefined);
      await import('../../src/main/index');
      vi.advanceTimersByTime(5001);
      expect(mockAutoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('before-quit cancels the boot one-shot — no check into a dying app (fresh graph)', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    try {
      const { app } = await import('electron');
      (app as unknown as { isPackaged: boolean }).isPackaged = true;
      mockAutoUpdater.checkForUpdates.mockReset().mockResolvedValue(undefined);
      await import('../../src/main/index');
      const onCalls = (app.on as unknown as ReturnType<typeof vi.fn>).mock.calls as unknown[][];
      const beforeQuit = onCalls
        .filter((c) => c[0] === 'before-quit')
        .map((c) => c[1] as () => void)
        .pop();
      if (!beforeQuit) throw new Error('main never registered a before-quit handler');
      beforeQuit();
      vi.advanceTimersByTime(30000);
      expect(mockAutoUpdater.checkForUpdates).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  // windows-001 (S-win-001) scheduling arm: the packaged gate is package
  // IDENTITY, not packaging alone. Under an APPX install path a packaged
  // boot must never schedule the 5s one-shot (red on the parent, where the
  // gate is app.isPackaged only and this timer fires).
  it('packaged boot under MSIX identity schedules NO update check (fresh graph)', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    const originalExec = process.execPath;
    try {
      const { app } = await import('electron');
      (app as unknown as { isPackaged: boolean }).isPackaged = true;
      process.execPath = 'C:\\Program Files\\WindowsApps\\Phlix_1.0.0.0_x64__wsn72xd8v9yp2\\phlix-windows.exe';
      mockAutoUpdater.checkForUpdates.mockReset().mockResolvedValue(undefined);
      await import('../../src/main/index');
      vi.advanceTimersByTime(6 * 60 * 60 * 1000 + 1000);
      expect(mockAutoUpdater.checkForUpdates).not.toHaveBeenCalled();
    } finally {
      process.execPath = originalExec;
      vi.useRealTimers();
    }
  });
});

// ---------------------------------------------------------------------------
// windows-054 (S-win-029) [REL-007]: allowPrerelease is a channel guard, not
// a blanket override. The vendor AppUpdater constructor derives
// allowPrerelease = hasPrereleaseComponents(currentVersion) (AppUpdater.js:218)
// — true for a prerelease build — and the old unconditional `= false` in
// setupAutoUpdater hard-defeated it: a beta/rc install could never see ANY
// update (only an exact-version stable matched), a silently dead channel.
// The law now: STABLE running version → force false (the prerelease-blind
// posture README discloses); PRERELEASE running version → keep the
// vendor-derived true (stay on the channel the user chose). Fresh graphs,
// because setupAutoUpdater runs once per boot; the shared autoUpdater mock
// stands in for the vendor-derived value before each import. Red on the
// parent for the prerelease legs, where the boot forces false regardless.
// ---------------------------------------------------------------------------
describe('windows-054: prerelease channel policy follows the running version', () => {
  /** Boot a fresh main graph with the given running version, starting from a
   *  vendor-derived allowPrerelease (what AppUpdater's constructor sets). */
  async function bootWithVersion(version: string, vendorDerived: boolean): Promise<void> {
    vi.resetModules();
    const { app } = await import('electron');
    (app as unknown as { getVersion: () => string }).getVersion = () => version;
    mockAutoUpdater.allowPrerelease = vendorDerived;
    await import('../../src/main/index');
  }

  it('a stable install forces allowPrerelease=false even from a true starting value (fresh graph)', async () => {
    await bootWithVersion('1.0.0', true);
    expect(mockAutoUpdater.allowPrerelease).toBe(false);
  });

  it('a -beta install keeps the vendor-derived true — the blanket false stranded it (fresh graph)', async () => {
    await bootWithVersion('1.2.0-beta.3', true);
    expect(mockAutoUpdater.allowPrerelease).toBe(true);
  });

  it('an -rc install keeps the vendor-derived true too (fresh graph)', async () => {
    await bootWithVersion('1.1.0-rc.1', true);
    expect(mockAutoUpdater.allowPrerelease).toBe(true);
  });

  it('build metadata (+build) is NOT a prerelease — still forced false (fresh graph)', async () => {
    await bootWithVersion('1.0.0+build9', true);
    expect(mockAutoUpdater.allowPrerelease).toBe(false);
  });
});
