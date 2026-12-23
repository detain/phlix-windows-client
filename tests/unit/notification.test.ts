/**
 * @vitest-environment node
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const PROJECT_ROOT = resolve(__dirname, '../..');

describe('notification IPC', () => {
  // Normalize line endings: on Windows checkouts the source files carry CRLF,
  // which breaks the multi-line regexes below (\n vs \r\n).
  const mainSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8').replace(/\r\n/g, '\n');
  const preloadSource = readFileSync(resolve(PROJECT_ROOT, 'src/preload/index.ts'), 'utf-8').replace(/\r\n/g, '\n');
  // W3: the deep-link grammar was promoted out of index.ts into the single
  // canonical parser module — the parser-shape assertions read that file now.
  const deepLinkParserSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/deepLinkValidator.ts'), 'utf-8').replace(/\r\n/g, '\n');

  it('notification:show handler checks Notification.isSupported()', () => {
    expect(mainSource).toMatch(/Notification\.isSupported\(\)/);
  });

  it('notification:show handler checks notificationsEnabled store preference', () => {
    expect(mainSource).toMatch(/notificationsEnabled/);
  });

  it('notification:show handler creates new Notification with title and body', () => {
    expect(mainSource).toMatch(/new Notification\(\{ title, body \}\)/);
  });

  it('notification onClick restores mainWindow (M-WINDOWS-03: canonical restoreWindow, not raw show/focus)', () => {
    // The pre-M-WINDOWS-03 body was raw `mainWindow?.show();
    // mainWindow?.focus();` — no minimized arm, no destroyed guard. All five
    // re-entry surfaces now delegate to restoreWindow(); behavioral coverage
    // lives in tests/unit/trayRestoreWiring.test.ts (live fake window) and
    // tests/unit/windowRestore.test.ts (state sequences). w10/L1: the call
    // gained the stranded-restore bounds probe as its second argument.
    expect(mainSource).toMatch(/restoreWindow\(mainWindow,/);
  });

  it('notification click routes via handleDeepLinkUrl with phlix://internal prefix', () => {
    expect(mainSource).toMatch(/handleDeepLinkUrl\(`phlix:\/\/internal\$\{routeTo\}`\)/);
  });

  it('parseDeepLinkUrl accepts phlix://internal paths and returns the path', () => {
    expect(deepLinkParserSource).toMatch(/host\s*===\s*'internal'/);
    expect(deepLinkParserSource).toMatch(/return\s+path\s*;/);
  });

  it('preload exposes showNotification via ipcRenderer.invoke', () => {
    expect(preloadSource).toMatch(/showNotification.*\n.*ipcRenderer\.invoke/);
  });

  it('showNotification accepts title, body, and optional clickAction', () => {
    expect(preloadSource).toMatch(/title: string,\s*body: string,\s*clickAction\?: string/);
  });
});

// ---------------------------------------------------------------------------
// S-win-023 (windows-040 + windows-070): the LIVE behavior half of the law.
// The pins above read the source; the harness below boots src/main/index.ts
// against the mocked electron (same shape as ipcSenderAndPayloadHardening —
// that file's boot-critical mock set, extended with the recorders this law
// needs: session.on for certificate-error, autoUpdater.on for the arms).
// Red-first: under the old shared 8/min window, the "flood one surface, then
// raise a security notice" cases dropped the notice, and a blocked download
// raised no toast at all.
// ---------------------------------------------------------------------------

// The shell chrome behind win32 guards (phlix-windows-014) — this suite
// asserts the WINDOWS path, same pin the sibling hardening suite uses.
Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });

const { prefs, tracks, WIN } = vi.hoisted(() => {
  const prefs = {} as Record<string, unknown>;
  const tracks = {
    ipcHandle: new Map<string, (event: unknown, payload?: unknown) => unknown>(),
    ipcOn: new Map<string, (event: unknown, payload?: unknown) => unknown>(),
    wcOn: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
    sessionOn: new Map<string, (...args: unknown[]) => unknown>(),
    updaterOn: new Map<string, (...args: unknown[]) => unknown>(),
    notifications: [] as Array<{ title?: string; body?: string; onClick?: () => void }>
  };
  const WIN = {
    loadURL: () => undefined, loadFile: () => undefined, show: () => undefined,
    hide: () => undefined, close: () => undefined, isDestroyed: () => false,
    setAlwaysOnTop: () => undefined, setFullScreen: () => undefined,
    isFullScreen: () => false, isMinimized: () => false, isVisible: () => true,
    focus: () => undefined, restore: () => undefined, isFocused: () => true,
    maximize: () => undefined, isMaximized: () => false,
    getBounds: () => ({ x: 0, y: 0, width: 1280, height: 870 }),
    setBounds: () => undefined, setProgressBar: () => undefined,
    setThumbarButtons: () => undefined, setToolTip: () => undefined,
    setContextMenu: () => undefined,
    webContents: {
      send: () => undefined,
      setWindowOpenHandler: () => undefined,
      on: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => { tracks.wcOn.set(channel, fn); },
      openDevTools: () => undefined
    },
    on: () => undefined, once: () => undefined
  };
  return { prefs, tracks, WIN };
});

vi.mock('electron-log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), initialize: vi.fn() }
}));
vi.mock('electron-updater', () => {
  // Registration records each arm so the tests can drive the REAL handlers
  // (same capture law as autoUpdater.test.ts); the self-referential `on`
  // keeps the chained-call shape safe.
  const autoUpdater: Record<string, unknown> = {
    logger: null, autoDownload: false, allowPrerelease: false,
    checkForUpdates: vi.fn().mockResolvedValue(undefined),
    downloadUpdate: vi.fn(), quitAndInstall: vi.fn(),
    once: vi.fn()
  };
  autoUpdater.on = vi.fn((event: string, cb: (...args: unknown[]) => unknown) => {
    tracks.updaterOn.set(event, cb);
    return autoUpdater;
  });
  return { autoUpdater };
});
vi.mock('electron-store', () => ({
  default: class {
    get(key: string, fallback?: unknown) { return key in prefs ? prefs[key] : fallback; }
    set(key: string, value: unknown) { prefs[key] = value; }
  }
}));
vi.mock('electron', () => ({
  powerMonitor: { on: () => undefined },
  app: {
    isPackaged: false,
    getVersion: () => '1.0.0',
    getPath: () => '/tmp/px-swin023-harness',
    getAppPath: () => '/tmp/px-swin023-harness',
    disableHardwareAcceleration: vi.fn(),
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    setAsDefaultProtocolClient: vi.fn(),
    whenReady: vi.fn(() => ({ then: (cb: () => void) => { cb(); } })),
    on: vi.fn(), quit: vi.fn(), getGPUFeatureStatus: vi.fn().mockReturnValue({})
  },
  BrowserWindow: vi.fn(function () { return WIN; }),
  Menu: { buildFromTemplate: vi.fn().mockReturnValue({ popup: vi.fn() }), setApplicationMenu: vi.fn() },
  Tray: vi.fn(function () { return { setToolTip: () => undefined, setContextMenu: () => undefined, isDestroyed: () => false, on: () => undefined }; }),
  session: {
    defaultSession: {
      on: (name: string, fn: (...args: unknown[]) => unknown) => { tracks.sessionOn.set(name, fn); },
      setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn()
    }
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: () => { throw new Error('mock safeStorage'); },
    decryptString: () => { throw new Error('mock safeStorage'); }
  },
  ipcMain: {
    handle: (channel: string, fn: (event: unknown, payload?: unknown) => unknown) => { tracks.ipcHandle.set(channel, fn); },
    on: (channel: string, fn: (event: unknown, payload?: unknown) => unknown) => { tracks.ipcOn.set(channel, fn); },
    send: vi.fn()
  },
  shell: { openExternal: () => undefined },
  nativeImage: {
    createFromPath: vi.fn().mockReturnValue({ isEmpty: () => false, resize: vi.fn() }),
    createEmpty: vi.fn().mockReturnValue({ isEmpty: () => true, resize: vi.fn() })
  },
  dialog: { showMessageBox: vi.fn().mockResolvedValue({ response: 1 }), showMessageBoxSync: vi.fn().mockReturnValue(1) },
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  screen: {
    getPrimaryDisplay: vi.fn().mockReturnValue({ scaleFactor: 1 }),
    getAllDisplays: vi.fn().mockReturnValue([{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }])
  },
  powerSaveBlocker: { start: vi.fn().mockReturnValue(7), stop: vi.fn(), isStarted: vi.fn().mockReturnValue(false) },
  Notification: class {
    static isSupported = vi.fn().mockReturnValue(true);
    on!: (ev: string, fn: () => void) => void;
    show = vi.fn();
    close = vi.fn();
    constructor(options: { title?: string; body?: string }) {
      const self = { ...options } as { title?: string; body?: string; onClick?: () => void };
      Object.defineProperty(self, 'bind', { value: () => undefined });
      tracks.notifications.push(self);
      this.on = (ev: string, fn: () => void) => { if (ev === 'click') { self.onClick = fn; } };
    }
  }
}));

import '../../src/main/index';

const TRUSTED = { sender: WIN.webContents };

function fireCertError(url: string): void {
  const listener = tracks.sessionOn.get('certificate-error');
  expect(listener).toBeDefined();
  (listener as (...args: unknown[]) => unknown)(
    { preventDefault: () => undefined }, {}, url, 'ERR_CERT_AUTHORITY_INVALID', {}, () => undefined
  );
}

describe('windows-040: per-surface toast budgets (live)', () => {
  it('a burst of 8 renderer toasts no longer silences a security notice', () => {
    const show = tracks.ipcHandle.get('notification:show')!;
    for (let i = 0; i < 8; i += 1) {
      expect(show(TRUSTED, { title: `spam ${i}`, body: 'b' })).toBe(true);
    }
    // The renderer window is now full — the 9th renderer toast legitimately
    // drops (M-WINDOWS-33 law intact)...
    expect(show(TRUSTED, { title: 'spam overflow', body: 'b' })).toBe(false);
    // ...but the TLS class has its OWN budget: the security notice lands.
    // Under the old shared window this was the red the finding filed.
    const before = tracks.notifications.length;
    fireCertError('https://bad-cert.example');
    expect(tracks.notifications.length).toBe(before + 1);
    const n = tracks.notifications[tracks.notifications.length - 1]!;
    expect(n.title).toBe('Connection not trusted');
    expect(n.body).toContain('https://bad-cert.example');
  });

  it('a burst of 8 updater toasts no longer silences a security notice — and the updater class is now bounded too', () => {
    const available = tracks.updaterOn.get('update-available');
    expect(available).toBeDefined();
    const fire = (version: string) => (available as (info: { version: string }) => unknown)({ version });
    for (let i = 0; i < 8; i += 1) fire(`9.9.${i}`);
    // The acceptance pair: the updater window is full-ish, the security
    // class still answers on its own grants.
    const before = tracks.notifications.length;
    fireCertError('https://bad-cert2.example');
    expect(tracks.notifications.length).toBe(before + 1);
    // The other half of windows-040: the updater arms used to ESCAPE every
    // budget (throttle:false). They now draw on their own 30/min window —
    // fill it and the overflow drops (red under the old unbounded shape).
    for (let i = 8; i < 30; i += 1) fire(`9.9.${i}`);
    const settled = tracks.notifications.length;
    fire('9.9.99');
    expect(tracks.notifications.length).toBe(settled);
  });
});

describe('windows-070: the blocked-download hint (live)', () => {
  it('an m14-blocked download shows a hint naming the blocked origin, denial kept', () => {
    const listener = tracks.wcOn.get('will-download');
    expect(listener).toBeDefined();
    let cancelled = 0;
    const event = { preventDefault: () => { cancelled += 1; } };
    const before = tracks.notifications.length;
    (listener as (e: unknown, item: { getURL(): string }) => unknown)(event, { getURL: () => 'https://evil.example/payload.exe' });
    // preventDefault KEPT (m14 default-deny law) and the user now sees why.
    expect(cancelled).toBe(1);
    expect(tracks.notifications.length).toBe(before + 1);
    const n = tracks.notifications[tracks.notifications.length - 1]!;
    expect(n.title).toBe('Download blocked');
    // Names the blocked origin — as the scheme+host summary only
    // (M-WINDOWS-44 redaction law governs the toast too: no raw path).
    expect(n.body).toContain('https://evil.example');
    expect(n.body).not.toContain('payload.exe');
    // Its OWN quiet budget: the 2nd block still answers, the 3rd goes
    // silent-but-still-denied (a held retry cannot toast-spam).
    (listener as (e: unknown, item: { getURL(): string }) => unknown)(event, { getURL: () => 'https://evil2.example/a' });
    expect(cancelled).toBe(2);
    expect(tracks.notifications.length).toBe(before + 2);
    (listener as (e: unknown, item: { getURL(): string }) => unknown)(event, { getURL: () => 'https://evil3.example/b' });
    expect(cancelled).toBe(3);
    expect(tracks.notifications.length).toBe(before + 2);
    // A TRUSTED download is untouched: no cancel, no toast.
    (listener as (e: unknown, item: { getURL(): string }) => unknown)(event, { getURL: () => 'app://-/app/export.csv' });
    expect(cancelled).toBe(3);
    expect(tracks.notifications.length).toBe(before + 2);
  });
});
