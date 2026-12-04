import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElectronMock } from '../support/electronMock';

/**
 * S-windows-25 (phlix-windows-020): API-shape guard for tests/support/electronMock.ts.
 *
 * The finding: ~16 unit suites hand-rolled their own `vi.mock('electron')`
 * factories and they drifted — autoUpdater.test.ts and trayIcon.test.ts mocked
 * `dialog.showMessageBox` as a SYNC `vi.fn()` (returns undefined) while real
 * Electron returns `Promise<MessageBoxReturnValue>`; src/main/index.ts's
 * `Promise.resolve(shown)` belt existed FOR those sync mocks.
 *
 * WHAT THIS GUARD PINS (nothing more is claimed):
 *   1. Coverage — every value imported from 'electron' by src/main/index.ts
 *      exists in the shared mock (and is a real Electron member).
 *   2. No invention — every member the shared mock provides is declared as a
 *      `const` or `class` inside the CrossProcessExports namespace of
 *      node_modules/electron/electron.d.ts (the namespace `module 'electron'`
 *      exports), so the mock cannot drift into invented surface.
 *   3. Dialog shape truth — showMessageBox returns a Promise resolving to
 *      exactly { response: number, checkboxChecked: boolean } for BOTH real
 *      overloads; showMessageBoxSync returns a plain number, NOT a thenable.
 *      Cross-checked against the d.ts signatures themselves.
 *   4. Notification shape truth — a class carrying every d.ts static
 *      (getHistory/handleActivation/isSupported/remove/removeAll/removeGroup)
 *      with correct return kinds, plus instance on/show/close; the d.ts must
 *      really declare it `extends NodeEventEmitter`.
 *   5. Belt currency — the `Promise.resolve(shown)` belt in src/main/index.ts
 *      is still present AND still carries the S-windows-25 annotation. If the
 *      belt is ever removed, this test must be updated in the same change.
 *
 * This test does NOT mock 'electron' — it tests the factory module directly.
 */

const mainSrc = readFileSync('src/main/index.ts', 'utf8');
const dts = readFileSync('node_modules/electron/electron.d.ts', 'utf8');

/** The Electron.CrossProcessExports namespace body — the surface that
 *  `declare module 'electron' { export = Electron.CrossProcessExports }`
 *  publishes. */
const nsStart = dts.indexOf('namespace CrossProcessExports {');
const nsEnd = dts.indexOf("declare module 'electron'", nsStart);
const crossProcessExports = dts.slice(nsStart, nsEnd);

const isDeclaredMember = (name: string): boolean =>
  new RegExp(`^\\s+(const|class) ${name}[\\s:(]`, 'm').test(crossProcessExports);

/** src/main/index.ts's VALUE imports from 'electron' (type-only imports are
 *  erased at runtime and carry no shape obligation). */
const electronImportNames = (): string[] => {
  const m = mainSrc.match(/import\s*\{([^}]*)\}\s*from\s*'electron'/);
  if (!m) throw new Error('S-windows-25 guard: could not find the electron value-import statement in src/main/index.ts');
  return m[1]
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !part.startsWith('type '))
    .map((part) => part.split(/\s+as\s+/)[0].trim());
};

/** Body of the real d.ts `class Notification extends NodeEventEmitter`
 *  declaration (the CrossProcessExports namespace re-exports it via a
 *  same-name alias, so this searches the whole declaration file). */
const notificationBlock = (): string => {
  const start = dts.indexOf('class Notification extends NodeEventEmitter');
  if (start < 0) throw new Error('S-windows-25 guard: electron.d.ts no longer declares Notification as an EventEmitter subclass — re-derive this guard');
  const end = dts.indexOf('\n  }', start);
  return dts.slice(start, end);
};

interface LooseFn { (...args: unknown[]): unknown }
interface MockDialog {
  showMessageBox: LooseFn;
  showMessageBoxSync: LooseFn;
}
interface MockNotificationConstructor {
  isSupported: () => unknown;
  getHistory: () => unknown;
  handleActivation: () => unknown;
  remove: () => unknown;
  removeAll: () => unknown;
  removeGroup: () => unknown;
  new (options?: Record<string, unknown>): {
    show: () => unknown;
    close: () => unknown;
    on: () => unknown;
    once: () => unknown;
    off: () => unknown;
  };
}

describe('S-windows-25: shared electron mock fidelity vs electron.d.ts', () => {
  it('covers every electron VALUE import src/main/index.ts makes', () => {
    const names = electronImportNames();
    expect(names.length).toBeGreaterThanOrEqual(15);
    const mock = createElectronMock();
    for (const name of names) {
      expect(mock[name], `shared mock is missing electron member '${name}' imported by src/main/index.ts`).toBeDefined();
    }
  });

  it('invents no member: everything the shared mock provides is a real const/class in CrossProcessExports', () => {
    const mock = createElectronMock();
    const provided = Object.keys(mock);
    expect(provided.length).toBeGreaterThanOrEqual(15);
    for (const name of provided) {
      expect(
        isDeclaredMember(name),
        `shared mock provides '${name}' but electron.d.ts CrossProcessExports declares no const/class of that name`
      ).toBe(true);
    }
  });

  it('dialog.showMessageBox returns Promise<MessageBoxReturnValue> for both real overloads', async () => {
    // Currency pin first: the d.ts really returns a Promise in both forms.
    const promiseOverloads = dts.match(/showMessageBox\([^)]*\):\s*Promise<Electron\.MessageBoxReturnValue>/g) ?? [];
    expect(promiseOverloads.length).toBe(2);

    const dialog = createElectronMock().dialog as MockDialog;
    const first = dialog.showMessageBox({ type: 'info', message: 'm' });
    const second = dialog.showMessageBox({ webContents: 'fake-window' }, { message: 'm' });
    for (const p of [first, second]) {
      expect(typeof (p as PromiseLike<unknown>).then).toBe('function');
    }
    // Exact shape of Electron.MessageBoxReturnValue (d.ts: response:number,
    // checkboxChecked:boolean — toEqual fails on extra or missing keys).
    const resolved = await first;
    expect(resolved).toEqual({ response: expect.any(Number), checkboxChecked: expect.any(Boolean) });
    // Fresh result object per call — no shared-state aliasing between dialogs.
    const resolved2 = await second;
    expect(resolved2).not.toBe(resolved);
  });

  it('dialog.showMessageBoxSync stays synchronous — a number, never a thenable', () => {
    const syncSignatures = dts.match(/showMessageBoxSync\([^)]*\):\s*number/g) ?? [];
    expect(syncSignatures.length).toBeGreaterThanOrEqual(2);

    const dialog = createElectronMock().dialog as MockDialog;
    const value = dialog.showMessageBoxSync({ message: 'm' }) as unknown;
    expect(typeof value).toBe('number');
    expect((value as { then?: unknown })?.then).toBeUndefined();
  });

  it('Notification is a class with every d.ts static and the instance surface production uses', async () => {
    const block = notificationBlock();
    const Notification = createElectronMock().Notification as unknown as MockNotificationConstructor;
    expect(typeof Notification).toBe('function');

    for (const staticName of ['getHistory', 'handleActivation', 'isSupported', 'remove', 'removeAll', 'removeGroup']) {
      expect(
        new RegExp(`static ${staticName}\\(`).test(block),
        `electron.d.ts Notification must really declare static ${staticName}`
      ).toBe(true);
      expect(typeof (Notification as unknown as Record<string, unknown>)[staticName], `Notification.${staticName}`).toBe('function');
    }

    // Return kinds per the d.ts: isSupported(): boolean, getHistory(): Promise.
    expect(Notification.isSupported()).toBe(true);
    const history = Notification.getHistory() as PromiseLike<unknown>;
    expect(typeof history.then).toBe('function');
    expect(await Promise.resolve(history)).toEqual([]);

    const instance = new Notification({ title: 't', body: 'b' });
    for (const method of ['show', 'close', 'on', 'once', 'off'] as const) {
      expect(typeof instance[method], `notification instance '${method}' (NodeEventEmitter surface)`).toBe('function');
    }
  });

  it('the Promise.resolve(shown) belt in src/main/index.ts is still present and still annotated', () => {
    const beltIndex = mainSrc.indexOf('Promise.resolve(shown)');
    expect(beltIndex, 'belt gone from src/main/index.ts — remove this pin deliberately, not silently').toBeGreaterThan(-1);
    const around = mainSrc.slice(Math.max(0, beltIndex - 1500), beltIndex + 100);
    expect(around, 'S-windows-25 annotation missing next to the belt — the keep-or-remove decision must be revisited with the belt').toContain('S-windows-25');
  });

  it('shared mock app/path defaults match what the swapped suites relied on', () => {
    const mock = createElectronMock();
    const app = mock.app as unknown as { isPackaged: boolean; getVersion: () => string; getPath: (k: string) => string; whenReady: () => PromiseLike<unknown> };
    expect(app.isPackaged).toBe(false);
    expect(app.getVersion()).toBe('1.0.0');
    expect(app.getPath('userData')).toBe('/tmp');
    expect(typeof app.whenReady().then).toBe('function');
  });

  it('per-call construction is fresh (resetModules re-runs get independent mocks)', () => {
    const a = createElectronMock() as { dialog: MockDialog };
    const b = createElectronMock() as { dialog: MockDialog };
    expect(a.dialog.showMessageBox).not.toBe(b.dialog.showMessageBox);
  });
});
