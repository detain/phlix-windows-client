/**
 * @vitest-environment node
 *
 * S-windows-08 (phlix-windows-010) — real-bytes wiring pins for renderer
 * error forwarding over the new validated `shell:renderer-error` channel.
 *
 * Uncaught renderer faults (window 'error' / 'unhandledrejection') previously
 * died in devtools-only memory: a production crash left no on-disk trace.
 * They now ride the preload bridge to main, which persists them through
 * electron-log's file transport — with the repo's standing gate order:
 *
 *   - m4 (sender identity): frames not from the live main window are refused
 *     with exactly one warn line and no persisted fault;
 *   - m5 (strict shape): malformed/hostile report shapes are refused
 *     fail-closed, never logged as faults;
 *   - length caps: oversized message/source slices land truncated so one
 *     hostile payload cannot bloat the log line;
 *   - dedup: an identical fingerprint logs once per 60s suppression window
 *     (renderer retry loops cannot flood the log), and the fingerprint map
 *     is capped at 100 entries with oldest-insertion eviction so a stream of
 *     DISTINCT faults cannot grow main's memory unboundedly;
 *   - the renderer install lives at MODULE scope (the WIN-38 law: register
 *     once per module load, never per boot) and reaches the bridge through
 *     optional chaining so a plain-browser dev session is fail-soft.
 *
 * Boot harness mirrors tests/unit/mainSecretCustody.test.ts (the proven
 * node-env recipe for importing src/main/index.ts with capturing ipcMain
 * registries; log.error/warn calls are captured instead of written).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import nodePath from 'node:path';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface Report {
  kind: 'error' | 'rejection';
  message: string;
  source: string;
  lineno: number;
  colno: number;
}

interface Harness {
  dir: string;
  handles: Map<string, (event: unknown, payload?: unknown) => unknown>;
  ons: Map<string, (event: { sender?: unknown; returnValue?: unknown }, payload?: unknown) => void>;
  windows: Array<{ webContents: unknown }>;
  logs: Array<['info' | 'warn' | 'error', string]>;
}

const harness = vi.hoisted((): Harness => ({
  dir: '',
  handles: new Map(),
  ons: new Map(),
  windows: [],
  logs: []
}));

harness.dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'win08-renderer-error-'));

// ---------------------------------------------------------------------------
// electron-log mock — every persisted line is captured for the pins below.
// log.error is the level electron-log's file transport persists by default;
// the refusal warns ride the same transport, so "one warn line" is a claim
// about the file the operator reads.
// ---------------------------------------------------------------------------
vi.mock('electron-log', () => ({
  default: {
    initialize: () => undefined,
    info: (msg: string) => harness.logs.push(['info', msg]),
    warn: (msg: string) => harness.logs.push(['warn', msg]),
    error: (msg: string) => harness.logs.push(['error', msg])
  }
}));

// ---------------------------------------------------------------------------
// electron-store mock → REAL Store instances anchored at the temp dir (boot
// constructs config/secrets stores at module load; see mainSecretCustody).
// ---------------------------------------------------------------------------
vi.mock('electron-store', async () => {
  const actual = (await vi.importActual('electron-store')) as {
    default: new (options?: Record<string, unknown>) => unknown;
  };
  const RealStore = actual.default;
  return {
    default: vi.fn(function (this: void, options?: Record<string, unknown>) {
      const name = (options?.name as string) ?? 'config';
      return new RealStore({ ...options, cwd: harness.dir, name });
    })
  };
});

vi.mock('../../src/main/pathUtils', () => ({
  isPathSafe: vi.fn(() => true)
}));

vi.mock('../../src/main/urlValidator', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/main/urlValidator')>();
  return { ...actual, validateExternalUrl: vi.fn(() => true) };
});

// ---------------------------------------------------------------------------
// electron mock — the mainSecretCustody boot recipe.
// ---------------------------------------------------------------------------
const XOR_KEY = 0x5a;
const FAKE_PREFIX = 'W11FAKE:';

vi.mock('electron', () => ({
  powerMonitor: { on: vi.fn() },
  app: {
    getPath: () => harness.dir,
    getVersion: () => '1.0.0',
    isPackaged: false,
    whenReady: () => Promise.resolve(),
    quit: () => undefined,
    on: () => undefined,
    requestSingleInstanceLock: () => true,
    disableHardwareAcceleration: () => undefined,
    setAsDefaultProtocolClient: () => undefined,
    getGPUFeatureStatus: () => ({})
  },
  BrowserWindow: vi.fn(function (this: void) {
    const instance = {
      loadURL: vi.fn(() => Promise.resolve()),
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
      focus: vi.fn(),
      getBounds: vi.fn(() => ({ x: 0, y: 0, width: 100, height: 100 })),
      isMaximized: vi.fn(() => false),
      setProgressBar: vi.fn()
    };
    harness.windows.push(instance);
    return instance;
  }),
  ipcMain: {
    handle: (channel: string, fn: (eventOrUnused: unknown, payload?: unknown) => unknown) => {
      harness.handles.set(channel, fn);
    },
    on: (channel: string, fn: (event: { sender?: unknown; returnValue?: unknown }, payload?: unknown) => void) => {
      harness.ons.set(channel, fn);
    }
  },
  protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() },
  shell: { openExternal: vi.fn() },
  nativeImage: {
    createFromPath: vi.fn(() => ({
      isEmpty: vi.fn(() => false),
      resize: vi.fn(() => ({}))
    }))
  },
  Menu: { buildFromTemplate: vi.fn(() => ({})), setApplicationMenu: vi.fn() },
  Tray: vi.fn(function (this: void) {
    return {
      setToolTip: vi.fn(),
      setContextMenu: vi.fn(),
      on: vi.fn(),
      click: vi.fn()
    };
  }),
  dialog: {
    showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
    showMessageBox: vi.fn(() => Promise.resolve({ response: 0 }))
  },
  screen: { getAllDisplays: vi.fn(() => []) },
  powerSaveBlocker: {
    isStarted: vi.fn(() => false),
    start: vi.fn(() => 0),
    stop: vi.fn()
  },
  Notification: vi.fn(function (this: void) {
    return { on: vi.fn(), show: vi.fn() };
  }),
  session: { defaultSession: { on: vi.fn(), setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() } },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plain: string) => {
      const raw = Buffer.from(FAKE_PREFIX + plain, 'utf8');
      return Buffer.from(raw.map((b) => b ^ XOR_KEY));
    },
    decryptString: (buf: Buffer) => {
      const opened = Buffer.from(buf.map((b) => b ^ XOR_KEY)).toString('utf8');
      if (!opened.startsWith(FAKE_PREFIX)) {
        throw new Error('fake safeStorage: foreign ciphertext');
      }
      return opened.slice(FAKE_PREFIX.length);
    }
  }
}));

// ---------------------------------------------------------------------------
// Boot the SUT: registers every handler into the harness and creates the
// main window on the mocked whenReady tick.
// ---------------------------------------------------------------------------
await import('../../src/main/index');

async function flushBoot(): Promise<void> {
  await new Promise((resolveBoot) => setImmediate(resolveBoot));
}

beforeAll(flushBoot);

function mainSender(): unknown {
  expect(harness.windows.length, 'boot must have created the main window').toBeGreaterThan(0);
  return harness.windows[harness.windows.length - 1]!.webContents;
}

function forward(event: unknown, payload: unknown): void {
  const fn = harness.ons.get('shell:renderer-error');
  expect(fn, "ipcMain.on('shell:renderer-error') must be registered").toBeDefined();
  fn!(event as { sender?: unknown }, payload);
}

const faultLines = (): string[] => harness.logs.filter(([level, msg]) => level === 'error' && msg.includes('[renderer-error]')).map(([, msg]) => msg);
const refuseLines = (): string[] => harness.logs.filter(([level, msg]) => level === 'warn' && msg.includes('shell:renderer-error refused')).map(([, msg]) => msg);

const sampleFault: Report = {
  kind: 'error',
  message: 'TypeError: cannot read member of undefined',
  source: 'app:///assets/main.js',
  lineno: 42,
  colno: 7
};

describe('shell:renderer-error (S-windows-08 real main handler)', () => {
  it('registers the channel with ipcMain.on (send, fire-and-forget)', () => {
    expect(harness.ons.has('shell:renderer-error')).toBe(true);
  });

  it('a validated fault from the live window lands exactly one [renderer-error] line', () => {
    const sender = mainSender();
    forward({ sender }, sampleFault);
    const lines = faultLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[renderer-error]');
    expect(lines[0]).toContain('error');
    expect(lines[0]).toContain(sampleFault.message);
    expect(lines[0]).toContain(`${sampleFault.source}:${sampleFault.lineno}:${sampleFault.colno}`);
  });

  it('the identical fingerprint repeats dedup: second and third frames add nothing', () => {
    const sender = mainSender();
    // Fresh object, same values — the fingerprint is by content, not identity.
    forward({ sender }, { ...sampleFault, message: 'TypeError: cannot read member of undefined' });
    forward({ sender }, { ...sampleFault });
    expect(faultLines()).toHaveLength(1);
  });

  it('distinct faults are NOT collapsed (dedup keys the fingerprint, not the channel)', () => {
    const sender = mainSender();
    forward({ sender }, { ...sampleFault, message: 'ReferenceError: boot is not defined' });
    expect(faultLines()).toHaveLength(2);
  });

  it('kind participates in the fingerprint: same text as rejection logs a second line', () => {
    const sender = mainSender();
    forward({ sender }, { ...sampleFault, kind: 'rejection' });
    expect(faultLines()).toHaveLength(3);
    expect(faultLines()[2]).toContain('[renderer-error] rejection');
  });

  it('FORGED SENDER (m4): a frame whose sender is not the main window is refused with one warn and zero fault lines', () => {
    const before = faultLines().length;
    const warnsBefore = refuseLines().length;
    forward({ sender: { send: vi.fn() } }, sampleFault);
    expect(faultLines()).toHaveLength(before);
    const warns = refuseLines();
    expect(warns).toHaveLength(warnsBefore + 1);
    expect(warns[warns.length - 1]).toContain('refused (m4 sender law)');
  });

  it('MALFORMED SHAPES (m5) fail closed — refused with a warn, never persisted as a fault', () => {
    const sender = mainSender();
    const before = faultLines().length;
    const hostile: unknown[] = [
      null,
      'shell:renderer-error',
      { kind: 'eval', message: 'x', source: 's', lineno: 0, colno: 0 }, // kind outside the enum
      { kind: 'error', message: '', source: 's', lineno: 0, colno: 0 }, // empty message
      { kind: 'error', message: 42, source: 's', lineno: 0, colno: 0 }, // non-string message
      { kind: 'error', message: 'x', source: 's' }, // lineno/colno missing
      { kind: 'error', message: 'x', source: 's', lineno: -1, colno: 0 }, // negative lineno
      { kind: 'error', message: 'x', source: 's', lineno: Number.NaN, colno: 0 }, // non-finite
      { kind: 'error', message: 'x', source: 's', lineno: 0, colno: Number.POSITIVE_INFINITY },
      { kind: 'error', message: { toString: () => 'x' }, source: 's', lineno: 0, colno: 0 } // object message
    ];
    for (const payload of hostile) {
      forward({ sender }, payload);
    }
    expect(faultLines()).toHaveLength(before);
    expect(refuseLines().length).toBeGreaterThanOrEqual(hostile.length);
    expect(refuseLines()[refuseLines().length - 1]).toContain('refused (m5 report-shape law)');
  });

  it('oversized message and source land CAPPED, with the truncation marker', () => {
    const sender = mainSender();
    forward({ sender }, {
      kind: 'error',
      message: 'M'.repeat(5000),
      source: 'S'.repeat(3000),
      lineno: 1,
      colno: 1
    });
    const lines = faultLines();
    const capped = lines[lines.length - 1]!;
    expect(capped).toContain('…[truncated]');
    expect(capped).not.toContain('M'.repeat(4001));
    expect(capped).not.toContain('S'.repeat(1025));
    expect(capped.length).toBeLessThan(4000 + 1024 + 128); // bounded line, not a 8KB blob
  });

  it('fingerprint map is capped: flooding distinct faults evicts, the evicted fingerprint may log again', () => {
    const sender = mainSender();
    const errorsBefore = faultLines().length;
    // The cap is 100 and the map enters this test holding four earlier
    // fingerprints (sample error, ReferenceError, rejection, capped). 120
    // distinct floods therefore evict exactly 24, in insertion order: the
    // four pre-heat entries plus flood-0..flood-19.
    for (let i = 0; i < 120; i++) {
      forward({ sender }, { ...sampleFault, message: `flood-${i}` });
    }
    expect(faultLines().length - errorsBefore).toBe(120);
    const after = faultLines().length;
    forward({ sender }, { ...sampleFault, message: 'flood-0' }); // evicted -> logs again
    expect(faultLines().length).toBe(after + 1);
    forward({ sender }, { ...sampleFault, message: 'flood-119' }); // still cached -> suppressed
    expect(faultLines().length).toBe(after + 1);
  });
});

describe('renderer + preload install (S-windows-08 source pins)', () => {
  const PROJECT_ROOT = resolve(__dirname, '../..');

  it('preload exposes reportRendererError as an ipcRenderer.send over the new channel', () => {
    const preload = readFileSync(resolve(PROJECT_ROOT, 'src/preload/index.ts'), 'utf-8');
    expect(preload).toMatch(/reportRendererError:.*ipcRenderer\.send\('shell:renderer-error'/s);
  });

  it('renderer installs window error+unhandledrejection listeners at module scope calling the bridge', () => {
    const boot = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/main.ts'), 'utf-8');
    expect(boot).toContain("window.addEventListener('error'");
    expect(boot).toContain("window.addEventListener('unhandledrejection'");
    expect(boot).toContain('window.electronAPI?.reportRendererError?.(');
  });
});
