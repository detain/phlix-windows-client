/**
 * Shared Electron main-process mock for the vitest suites (S-windows-25 /
 * phlix-windows-020).
 *
 * WHY: the unit suites previously carried ~16 hand-rolled `vi.mock('electron',
 * ...)` factories that drifted from each other. The most dangerous drift was
 * `dialog.showMessageBox` mocked as a SYNC `vi.fn()` (returns undefined) in
 * autoUpdater.test.ts and trayIcon.test.ts, while real Electron — per
 * node_modules/electron/electron.d.ts, `Dialog.showMessageBox` — returns
 * `Promise<MessageBoxReturnValue>`. Tests written against the sync shape
 * cannot see async-dialog defects in production.
 *
 * SCOPE (honest): this factory covers the main-process surface that
 * src/main/index.ts imports from 'electron' — it is NOT a guard of the whole
 * Electron.CrossProcessExports namespace. tests/unit/electronMockFidelity.test.ts
 * is the guard. It pins exactly:
 *   1. every value imported from 'electron' by src/main/index.ts exists here;
 *   2. every member this factory provides is a real `const`/`class`
 *      declaration in the CrossProcessExports namespace of electron.d.ts
 *      (no invented members);
 *   3. shape truth for dialog (async MessageBox pair, exact return keys) and
 *      Notification (class with the d.ts statics and instance methods),
 *      verified against the d.ts text itself.
 *
 * USAGE in a test file — `vi.mock` calls are hoisted above imports, so the
 * factory may only reference `vi.hoisted()` bindings or lazily-evaluated
 * closures, and must resolve this module with an async import:
 *
 *   vi.mock('electron', async () => {
 *     const { createElectronMock } = await import('../support/electronMock');
 *     return createElectronMock({ app: { whenReady: mockAppWhenReady } });
 *   });
 *
 * OVERRIDE RULE: members whose default is a plain object (app, dialog, Menu,
 * ipcMain, session, screen, shell, nativeImage, protocol, powerSaveBlocker,
 * powerMonitor) merge one level deep — pass only the keys you change.
 * Members whose default is a constructor/class (BrowserWindow, Tray,
 * Notification) are replaced wholesale — a test that needs a recording fake
 * must supply the whole `new`-able itself (vitest@5: `new X()` cannot come
 * from mockReturnValue).
 *
 * RECORD-AND-REPLAY (S-win-039 / phlix-windows-021): the default
 * BrowserWindow fake backs its window-level and webContents-level
 * on/once/off with a per-event listener registry (createMockEventRegistry)
 * and exposes `dispatch(event, ...args)` + `listenerCount(event)` on both
 * scopes — a spec can boot src/main/index.ts against the shared mock and
 * REPLAY the registered arms with fabricated events instead of only
 * asserting registration. on/once/off stay vi.fn-backed, so call-shape
 * assertions written against the old registration-only mocks keep working.
 *
 * Every call to createElectronMock() builds FRESH mocks — after
 * `vi.resetModules()` a re-run of the factory gives the next graph its own
 * instances; the hoisted recorder arrays a test file passes in are its own
 * persistence.
 */
import { vi } from 'vitest';

/** Real Electron: dialog.showMessageBox resolves to MessageBoxReturnValue
 *  ({ response, checkboxChecked }); response 0 = first button. */
const messageBoxResult = () => ({ response: 0, checkboxChecked: false });

/** A listener as a spec hands it to on/once/off. */
type MockEventListener = (...args: unknown[]) => unknown;

/**
 * S-win-039 (phlix-windows-021): per-event listener registry backing the
 * default BrowserWindow fake's window-level and webContents-level
 * on/once/off. Registration alone could never convict a guard BODY — a spec
 * registers handlers and the old mocks dropped them on the floor; replay
 * fires what production actually wired. Real-Electron semantics kept:
 *  - on appends (multiple listeners per event fire in registration order),
 *  - once listeners run at most one time and self-remove,
 *  - off removes the exact listener (or every listener of the event when
 *    called with no listener, per Node's EventEmitter.removeListener/off
 *    surface as Electron documents it),
 *  - dispatch returns the LAST listener's return value — Electron's own
 *    event emitters do not consume return values; the boolean matters only
 *    for the veto-shaped arms a spec asserts on.
 * on/once/off stay vi.fn-backed so call-shape assertions
 * (toHaveBeenCalledWith('close', expect.any(Function))) keep working; the
 * registry is what makes the recorded function DRIVABLE.
 */
export function createMockEventRegistry() {
  const listeners = new Map<string, MockEventListener[]>();
  // once() stores a self-removing wrapper; off(event, original) must find it,
  // so keep the original → wrapper link (real EventEmitter removes by the
  // listener the spec handed in, not by an internal shell).
  const onceWrappers = new WeakMap<MockEventListener, MockEventListener>();
  const add = (event: string, listener: MockEventListener): void => {
    const list = listeners.get(event) ?? [];
    list.push(listener);
    listeners.set(event, list);
  };
  const remove = (event: string, listener?: MockEventListener): void => {
    if (!listener) {
      listeners.delete(event);
      return;
    }
    const target = onceWrappers.get(listener) ?? listener;
    const list = listeners.get(event);
    if (!list) return;
    const at = list.indexOf(target);
    if (at >= 0) list.splice(at, 1);
    if (list.length === 0) listeners.delete(event);
  };
  const once = vi.fn((event: string, listener: MockEventListener) => {
    // Wrapper self-removes before running, so a listener that re-registers
    // during dispatch is not fired twice by the same dispatch.
    const wrapper: MockEventListener = (...args: unknown[]) => {
      remove(event, wrapper);
      return listener(...args);
    };
    onceWrappers.set(listener, wrapper);
    add(event, wrapper);
  });
  const dispatch = (event: string, ...args: unknown[]): unknown => {
    // Snapshot: a listener that off()s during dispatch must not shift the
    // array under the walk (Node's EventEmitter copies the handler list).
    const list = [...(listeners.get(event) ?? [])];
    let last: unknown;
    for (const listener of list) last = listener(...args);
    return last;
  };
  return {
    on: vi.fn((event: string, listener: MockEventListener) => add(event, listener)),
    once,
    off: vi.fn((event: string, listener?: MockEventListener) => remove(event, listener)),
    dispatch,
    listenerCount: (event: string): number => listeners.get(event)?.length ?? 0
  };
}

/** Real Electron app.getPath target for tests — a plain temp dir. */
export const MOCK_APP_PATH = '/tmp';

const defaultMockMembers = (): Record<string, unknown> => ({
  // M8 batch 10: index.ts imports powerMonitor — partial electron mocks make
  // the named import throw at boot (exit-7 class, see batch 6).
  powerMonitor: { on: vi.fn(), once: vi.fn(), off: vi.fn() },
  app: {
    isPackaged: false,
    getVersion: vi.fn(() => '1.0.0'),
    getPath: vi.fn(() => MOCK_APP_PATH),
    getAppPath: vi.fn(() => MOCK_APP_PATH),
    disableHardwareAcceleration: vi.fn(),
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    setAsDefaultProtocolClient: vi.fn().mockReturnValue(true),
    // phlix-windows-054: the win32+packaged boot legs now reach the AUMID claim.
    setAppUserModelId: vi.fn(),
    whenReady: vi.fn(() => Promise.resolve()),
    quit: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
    off: vi.fn(),
    getGPUFeatureStatus: vi.fn(() => ({})),
    getLocale: vi.fn(() => 'en')
  },
  // vitest@5: `mockReturnValue` is rejected when the mock is called with `new`
  // ("Use mockImplementation with a function/class instead"). Same stub shape.
  // S-win-039 (phlix-windows-021): the window-level and webContents-level
  // emitters are per-event registries (see createMockEventRegistry) — specs
  // replay registered arms with fabricated events instead of only pinning
  // registration. dispatch/listenerCount ride both scopes.
  BrowserWindow: vi.fn().mockImplementation(function () {
    const winEvents = createMockEventRegistry();
    const wcEvents = createMockEventRegistry();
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
      setTitle: vi.fn(),
      getBounds: vi.fn().mockReturnValue({ x: 0, y: 0, width: 1280, height: 870 }),
      webContents: {
        send: vi.fn(),
        setWindowOpenHandler: vi.fn(),
        openDevTools: vi.fn(),
        getURL: vi.fn().mockReturnValue(''),
        on: wcEvents.on,
        once: wcEvents.once,
        off: wcEvents.off,
        dispatch: wcEvents.dispatch,
        listenerCount: wcEvents.listenerCount
      },
      on: winEvents.on,
      once: winEvents.once,
      off: winEvents.off,
      dispatch: winEvents.dispatch,
      listenerCount: winEvents.listenerCount
    };
  }),
  Menu: {
    buildFromTemplate: vi.fn().mockReturnValue({}),
    setApplicationMenu: vi.fn()
  },
  // vitest@5: `new Tray()` cannot come from mockReturnValue — function impl.
  // windows-042 (S-win-030): before-quit now destroys the tray, so the fake
  // carries the real native's destroy()/isDestroyed() pair — isDestroyed
  // flips with destroy, matching Electron's post-destroy throw shape.
  Tray: vi.fn().mockImplementation(function () {
    let destroyed = false;
    return {
      setToolTip: vi.fn(),
      setContextMenu: vi.fn(),
      on: vi.fn(),
      isDestroyed: vi.fn(() => destroyed),
      destroy: vi.fn(() => {
        destroyed = true;
      })
    };
  }),
  // M-WINDOWS-11: src/main/index.ts destructures electron.safeStorage at
  // module-eval time (custody wiring). Stub = encryption unavailable → the
  // disclosed plaintext fallback path. M-WINDOWS-29: the permission guard is
  // installed on defaultSession inside app.whenReady — expose it.
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => false),
    encryptString: vi.fn(() => {
      throw new Error('mock safeStorage');
    }),
    decryptString: vi.fn(() => {
      throw new Error('mock safeStorage');
    })
  },
  session: {
    defaultSession: {
      on: vi.fn(),
      once: vi.fn(),
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn()
    }
  },
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    send: vi.fn()
  },
  shell: { openExternal: vi.fn() },
  nativeImage: {
    createFromPath: vi.fn().mockReturnValue({ isEmpty: () => false, resize: vi.fn() }),
    createEmpty: vi.fn().mockReturnValue({ isEmpty: () => true, resize: vi.fn() })
  },
  // S-windows-25 / phlix-windows-020: the cure. Real Electron's
  // Dialog.showMessageBox returns Promise<MessageBoxReturnValue>
  // (electron.d.ts: showMessageBox(window?, options): Promise<...>); the
  // pre-shared mocks in autoUpdater/trayIcon made it SYNC.
  dialog: {
    showMessageBox: vi.fn(() => Promise.resolve(messageBoxResult())),
    showMessageBoxSync: vi.fn(() => 0),
    showErrorBox: vi.fn(),
    showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
    showOpenDialogSync: vi.fn(() => undefined),
    showSaveDialog: vi.fn(() => Promise.resolve({ canceled: true, filePath: undefined })),
    showSaveDialogSync: vi.fn(() => undefined),
    showCertificateTrustDialog: vi.fn(() => Promise.resolve())
  },
  protocol: {
    registerSchemesAsPrivileged: vi.fn(),
    handle: vi.fn(() => Promise.resolve(true))
  },
  screen: {
    getPrimaryDisplay: vi.fn(() => ({
      id: 1,
      scaleFactor: 1,
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1080 },
      size: { width: 1920, height: 1080 }
    })),
    getAllDisplays: vi.fn(() => [
      {
        id: 1,
        scaleFactor: 1,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workArea: { x: 0, y: 0, width: 1920, height: 1080 },
        size: { width: 1920, height: 1080 }
      }
    ])
  },
  powerSaveBlocker: {
    start: vi.fn(() => 7),
    stop: vi.fn(),
    isStarted: vi.fn().mockReturnValue(false)
  },
  // Shape per electron.d.ts `class Notification extends NodeEventEmitter`:
  // statics getHistory/handleActivation/isSupported/remove/removeAll/
  // removeGroup, instance on/once/off/show/close.
  Notification: class {
    static isSupported = vi.fn(() => true);
    static getHistory = vi.fn(() => Promise.resolve([]));
    static handleActivation = vi.fn();
    static remove = vi.fn();
    static removeAll = vi.fn();
    static removeGroup = vi.fn();
    constructor(public options: Record<string, unknown> = {}) {}
    on = vi.fn();
    once = vi.fn();
    off = vi.fn();
    show = vi.fn();
    close = vi.fn();
  }
});

/** True for the plain-object members that merge one level deep; false for
 *  functions/classes (constructors) which must be replaced wholesale. */
const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Build an electron namespace mock shaped against
 * node_modules/electron/electron.d.ts. `overrides` merges by member:
 * plain-object members ({ app: { whenReady } }) merge one level deep;
 * function/class members ({ BrowserWindow, Tray, Notification }) replace.
 */
export function createElectronMock(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const mock: Record<string, unknown> = defaultMockMembers();
  for (const [name, value] of Object.entries(overrides)) {
    const base = mock[name];
    mock[name] = isPlainRecord(base) && isPlainRecord(value) ? { ...base, ...value } : value;
  }
  return mock;
}
