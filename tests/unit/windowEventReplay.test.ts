/**
 * @vitest-environment node
 *
 * S-win-039 (phlix-windows-021): record-and-replay of the event arms
 * src/main/index.ts registers on the main window and its webContents.
 *
 * The finding: the shared electronMock's BrowserWindow fake recorded
 * nothing — `on: vi.fn()` swallowed every listener — so the guard bodies
 * behind `will-navigate`, `page-title-updated`, `did-navigate` and `close`
 * could only ever be pinned as REGISTRATION (a source-text regex proving the
 * `.on(...)` call exists) or as a DIRECT CALL of the extracted pure helper
 * (enforceTitleProvenance, validateNavigationUrl). Neither proves the arm
 * Electron actually wired reads the live document URL, preventDefault's the
 * right events, or hides instead of closing on the tray veto.
 *
 * The cure: the fake's window-level and webContents-level emitters are now
 * per-event registries (createMockEventRegistry in
 * tests/support/electronMock.ts) with a `dispatch` helper, and this file
 * boots the REAL src/main/index.ts against them (sync-thenable whenReady —
 * the autoUpdater.test.ts pattern) and REPLAYS each registered arm with
 * fabricated events, asserting the guard outcomes end-to-end:
 *   - foreign navigate refused / self + external admitted (will-navigate),
 *   - title provenance kept + foreign indicator asserted
 *     (page-title-updated),
 *   - committed navigations arm the chrome label (did-navigate),
 *   - close veto to tray, real close when minimizeToTray is off, and the
 *     isQuitting release via the before-quit arm (close).
 *
 * The registration-only pins these supersede were retired from
 * tests/unit/windowHardening.test.mjs (M-WINDOWS-18 leg) and
 * tests/unit/titleGuard.test.ts (MW-120 / S-windows-20 wiring legs) —
 * each retirement site points here.
 *
 * Boot posture: app.isPackaged false (the menuTraySurfaces/windowHardening
 * behavioral posture) — no updater timers schedule on Linux and the dev
 * arms stay inert; the app://- own-document law is packaged-independent.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createMockEventRegistry } from '../support/electronMock';

const { whenReady, storeData } = vi.hoisted(() => ({
  // Sync thenable so whenReady().then() — and with it createWindow() —
  // completes DURING the module import below (autoUpdater.test.ts pattern).
  whenReady: vi.fn(() => ({
    then: (cb: () => void) => {
      cb();
    }
  })),
  // Map-backed store so the close arm's minimizeToTray read and windowBounds
  // write round-trip for real (menuTraySurfaces.test.ts pattern).
  storeData: new Map<string, unknown>()
}));

vi.mock('electron-log', () => ({
  default: { initialize: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

vi.mock('electron-store', () => ({
  default: vi.fn(function () {
    return {
      get: vi.fn((key: string, fallback?: unknown) =>
        storeData.has(key) ? storeData.get(key) : fallback),
      set: vi.fn((key: string, value: unknown) => void storeData.set(key, value))
    };
  })
}));

vi.mock('electron-updater', () => ({
  autoUpdater: {
    logger: null,
    autoDownload: false,
    allowPrerelease: false,
    checkForUpdates: vi.fn(() => Promise.resolve()),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
    on: vi.fn(),
    once: vi.fn()
  }
}));

// The shared mock — with S-win-039's record-and-replay BrowserWindow fake.
// Only the boot-critical app override stays file-local (sync whenReady).
vi.mock('electron', async () => {
  const { createElectronMock } = await import('../support/electronMock');
  return createElectronMock({ app: { whenReady } });
});

import { app, BrowserWindow } from 'electron';

/** The replay surface the shared fake exposes (see createMockEventRegistry). */
interface ReplayScope {
  dispatch(event: string, ...args: unknown[]): unknown;
  listenerCount(event: string): number;
  on: ReturnType<typeof vi.fn>;
  once: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
}
interface ReplayWindow {
  dispatch: ReplayScope['dispatch'];
  listenerCount: ReplayScope['listenerCount'];
  show: ReturnType<typeof vi.fn>;
  hide: ReturnType<typeof vi.fn>;
  setTitle: ReturnType<typeof vi.fn>;
  webContents: ReplayScope & {
    getURL: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };
}

let win: ReplayWindow;

/** A fresh fabricated event per dispatch — the arm's preventDefault is
 *  asserted per-event, never accumulated across legs. */
function evt() {
  return { preventDefault: vi.fn() };
}

beforeAll(async () => {
  // Boot the real main module: the sync-thenable whenReady runs
  // createWindow() during this import, so the registry holds the live arms.
  await import('../../src/main/index');
  const results = (BrowserWindow as unknown as {
    mock: { results: Array<{ value: unknown }> };
  }).mock.results;
  expect(results.length, 'boot constructed the main window').toBe(1);
  win = results[0].value as ReplayWindow;
});

describe('createMockEventRegistry (S-win-039 mock semantics)', () => {
  // Direct unit legs on the helper itself: the replay surface the specs
  // ride must keep real-EventEmitter semantics.

  it('on appends and dispatch fires in registration order', () => {
    const reg = createMockEventRegistry();
    const order: number[] = [];
    reg.on('x', () => void order.push(1));
    reg.on('x', () => void order.push(2));
    reg.dispatch('x');
    expect(order).toEqual([1, 2]);
    expect(reg.listenerCount('x')).toBe(2);
  });

  it('once fires at most one time and self-removes', () => {
    const reg = createMockEventRegistry();
    const heard = vi.fn();
    reg.once('y', heard);
    reg.dispatch('y', 7);
    reg.dispatch('y', 8);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledWith(7);
    expect(reg.listenerCount('y')).toBe(0);
  });

  it('off removes the exact listener; once-wrappers are removable by their original', () => {
    const reg = createMockEventRegistry();
    const a = vi.fn();
    const b = vi.fn();
    reg.on('z', a);
    reg.on('z', b);
    reg.off('z', a);
    reg.dispatch('z');
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
    const onceFn = vi.fn();
    reg.once('w', onceFn);
    reg.off('w', onceFn);
    reg.dispatch('w');
    expect(onceFn).not.toHaveBeenCalled();
  });

  it('off without a listener clears the whole event; dispatch of an unlistened event is inert', () => {
    const reg = createMockEventRegistry();
    reg.on('q', vi.fn());
    reg.on('q', vi.fn());
    reg.off('q');
    expect(reg.listenerCount('q')).toBe(0);
    expect(reg.dispatch('nothing-registered')).toBeUndefined();
  });

  it('dispatch passes every argument through and returns the last listener result', () => {
    const reg = createMockEventRegistry();
    const seen: unknown[][] = [];
    reg.on('e', (...args: unknown[]) => {
      seen.push(args);
      return 'first';
    });
    reg.on('e', () => 'second');
    expect(reg.dispatch('e', { p: 1 }, 'url')).toBe('second');
    expect(seen).toEqual([[{ p: 1 }, 'url']]);
  });
});

describe('will-navigate replay (M-WINDOWS-18, supersedes the windowHardening registration pin)', () => {
  it('the arm is registered on webContents exactly once', () => {
    expect(win.webContents.listenerCount('will-navigate')).toBe(1);
  });

  it('a renderer-initiated escape scheme is refused end-to-end', () => {
    const event = evt();
    win.webContents.dispatch('will-navigate', event, 'javascript:alert(1)');
    expect(event.preventDefault, 'javascript: must be preventDefault-ed').toHaveBeenCalledTimes(1);
    const file = evt();
    win.webContents.dispatch('will-navigate', file, 'file:///C:/Windows/System32/config/sam');
    expect(file.preventDefault).toHaveBeenCalledTimes(1);
  });

  it("the shell's own app:// origin self-navigates freely", () => {
    const event = evt();
    win.webContents.dispatch('will-navigate', event, 'app://-/app/settings');
    expect(event.preventDefault, 'app:// is self-navigation (M-WINDOWS-18)').not.toHaveBeenCalled();
  });

  it('external http(s) stays admitted (OAuth-style in-window flows)', () => {
    const event = evt();
    win.webContents.dispatch('will-navigate', event, 'https://media.example.com');
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('malformed input fails closed', () => {
    const event = evt();
    win.webContents.dispatch('will-navigate', event, 'not a url');
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
  });
});

describe('page-title-updated replay (MW-120 + S-windows-20, supersedes the titleGuard wiring pins)', () => {
  it('the arm is registered on webContents exactly once', () => {
    expect(win.webContents.listenerCount('page-title-updated')).toBe(1);
  });

  it('the own shell document keeps title control and earns no indicator', () => {
    vi.mocked(win.webContents.getURL).mockReturnValue('app://-/app/settings');
    win.setTitle.mockClear();
    const event = evt();
    win.webContents.dispatch('page-title-updated', event, 'Phlix Player', false);
    expect(event.preventDefault, 'own document is never denied').not.toHaveBeenCalled();
    expect(win.setTitle, 'own documents stay the gate\'s alone (no indicator)').not.toHaveBeenCalled();
  });

  it('a foreign document is denied AND the shell asserts the origin-only indicator', () => {
    vi.mocked(win.webContents.getURL).mockReturnValue('https://evil.example/title-spoof?code=SECRET');
    win.setTitle.mockClear();
    const event = evt();
    win.webContents.dispatch('page-title-updated', event, 'Evil', false);
    expect(event.preventDefault, 'foreign title write denied').toHaveBeenCalledTimes(1);
    expect(win.setTitle.mock.calls.map((c) => c[0])).toEqual([
      'Phlix — external page: https://evil.example'
    ]);
    expect(win.setTitle.mock.calls[0][0]).not.toMatch(/SECRET|title-spoof/);
  });

  it('the uncommitted empty URL fails closed: denied, chrome left alone', () => {
    vi.mocked(win.webContents.getURL).mockReturnValue('');
    win.setTitle.mockClear();
    const event = evt();
    win.webContents.dispatch('page-title-updated', event, 'Stray', false);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(win.setTitle, 'no evidence, no chrome change').not.toHaveBeenCalled();
  });
});

describe('did-navigate replay (S-windows-20, supersedes the static-title pin)', () => {
  it('the arm is registered on webContents exactly once', () => {
    expect(win.webContents.listenerCount('did-navigate')).toBe(1);
  });

  it('a committed foreign navigation labels the chrome with the REAL origin', () => {
    win.setTitle.mockClear();
    win.webContents.dispatch('did-navigate', evt(), 'https://user:hunter2@phishing.example/cb?code=x');
    const labels = win.setTitle.mock.calls.map((c) => c[0]);
    expect(labels).toEqual(['Phlix — external page: https://phishing.example']);
    expect(labels[0]).not.toMatch(/hunter2|code=x|\/cb/);
  });

  it('a committed navigation back into the own shell restores the static identity', () => {
    win.setTitle.mockClear();
    win.webContents.dispatch('did-navigate', evt(), 'app://-/app/player/3');
    expect(win.setTitle.mock.calls.map((c) => c[0])).toEqual(['Phlix']);
  });
});

describe('close replay (M-WINDOWS-16 tray veto + windows-007 ordering)', () => {
  it('the arm is registered on the window exactly once', () => {
    expect(win.listenerCount('close')).toBe(1);
  });

  it('bounds persist on EVERY close path, before the veto decision', () => {
    storeData.delete('windowBounds');
    win.hide.mockClear();
    win.dispatch('close', evt());
    expect(storeData.get('windowBounds')).toEqual({
      x: 0, y: 0, width: 1280, height: 870, isMaximized: false
    });
  });

  it('default posture: the close is vetoed and the window hides to tray', () => {
    // minimizeToTray unset → the store fallback (true) is the shipped law.
    storeData.delete('minimizeToTray');
    const event = evt();
    win.hide.mockClear();
    win.dispatch('close', event);
    expect(event.preventDefault, 'close becomes minimize-to-tray').toHaveBeenCalledTimes(1);
    expect(win.hide).toHaveBeenCalledTimes(1);
  });

  it('minimizeToTray off: the close genuinely proceeds (no veto, no hide)', () => {
    storeData.set('minimizeToTray', false);
    const event = evt();
    win.hide.mockClear();
    win.dispatch('close', event);
    expect(event.preventDefault, 'nothing holds this close').not.toHaveBeenCalled();
    expect(win.hide, 'the window goes down for real').not.toHaveBeenCalled();
  });

  it('after before-quit the tray veto releases — isQuitting outranks minimizeToTray', () => {
    // Drive the REAL app.on('before-quit') arm out of the mock call log —
    // the same handler Electron runs on app.quit(). The cast sidesteps
    // app.on's typed overload narrowing (vi would otherwise pin one
    // event-literal tuple shape).
    const calls = (app.on as unknown as {
      mock: { calls: Array<[string, (...args: unknown[]) => void]> };
    }).mock.calls;
    const quitArm = calls.find(([event]) => event === 'before-quit')?.[1];
    if (typeof quitArm !== 'function') {
      throw new Error('before-quit arm not registered at module scope');
    }
    quitArm();
    // Tray veto would otherwise hide: restore the default posture first.
    storeData.set('minimizeToTray', true);
    const event = evt();
    win.hide.mockClear();
    win.dispatch('close', event);
    expect(event.preventDefault, 'a quitting shell never hides to tray').not.toHaveBeenCalled();
    expect(win.hide).not.toHaveBeenCalled();
  });
});

describe('ready-to-show once replay (the once half of the registry, live)', () => {
  it('the once arm fires show() exactly once across repeated dispatches', () => {
    expect(win.listenerCount('ready-to-show')).toBe(1);
    win.show.mockClear();
    win.dispatch('ready-to-show');
    expect(win.show, 'ready-to-show reveals the window').toHaveBeenCalledTimes(1);
    expect(win.listenerCount('ready-to-show'), 'once self-removes').toBe(0);
    win.dispatch('ready-to-show');
    expect(win.show, 'a re-fired event does not re-show').toHaveBeenCalledTimes(1);
  });
});
