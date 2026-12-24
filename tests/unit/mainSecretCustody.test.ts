/**
 * @vitest-environment node
 *
 * M-WINDOWS-11 — real-bytes wiring pins for the safeStorage custody fix.
 *
 * Review windows__exploiter MAJOR-11: persisted secrets (deviceId — the
 * stable install identifier sent as X-Phlix-Device-ID; serverUrl/hubUrl —
 * the auth endpoints the ApiClient auto-attaches tokens to) sat PLAINTEXT
 * in electron-store's config.json, and safeStorage was never imported
 * anywhere. The pure protocol is unit-pinned in tests/unit/secretStore.test.ts;
 * THIS file proves the WIRING in src/main/index.ts over a REAL electron-store
 * writing to a temp dir, so the assertions read the actual persisted BYTES:
 *
 *   - after any custody write, config.json contains the dpapi:v1: envelope
 *     and NOT the plaintext value (the red-on-parent evidence: at the parent
 *     commit these same tests fail because the parent wrote plaintext);
 *   - the pre-fix legacy plaintext row migrates on first read — the
 *     installation identifier SURVIVES the upgrade (never-orphan law);
 *   - the non-secret preference scope stays plaintext (deliberate boundary,
 *     pinned so a future over-encryption of windowBounds-style rows is a
 *     conscious change, not an accident);
 *   - the renderer vault round-trips through secrets.json with the same
 *     envelope law, refuses foreign senders, and fails closed on guards;
 *   - S-win-026 (windows-035): the vault KEY NAME is law in main — get/set/
 *     delete answer only for the custody allowlist, any other name fails
 *     closed, and the four audited custody keys plus the live renderer rows
 *     (token pair, user, reseat stamp) still round-trip;
 *   - with OS encryption unavailable the app KEEPS WORKING on a disclosed
 *     plaintext fallback (and the disclosure is logged, once);
 *   - S-windows-06 (APPSEC R-002 / WEB-AUTH R-003 / XPLAT R-004): the
 *     fallback disclosure carries the honest "not protected at rest"
 *     wording, and the user-visible half — boot()'s one-time notice chrome
 *     (mountPlaintextCustodyNotice) — is pinned idempotent, status-role,
 *     and dismissible over a fake document.
 *
 * The electron mock mirrors tests/unit/singleInstance.test.ts; safeStorage is
 * a deterministic reversible fake (XOR + marker prefix) delegated to mutable
 * harness state so availability can flip per scenario.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import nodePath from 'node:path';
import { mountPlaintextCustodyNotice, CUSTODY_NOTICE_ID } from '../../src/renderer/bootScreenStyle';
// S-win-022 (windows-026): the notice copy is no longer a fixed literal in
// bootScreenStyle — it is CALLER-HANDED catalog text. The fake-document pins
// below hand the EN windows-own values exactly as boot() does.
import { WIN_EN } from '../../src/renderer/i18n/windows-own/en';
import { WIN_DE } from '../../src/renderer/i18n/windows-own/de';

const LEGACY_DEVICE_ID = 'windows-legacy-fixed-id-0000000000';

interface Harness {
  dir: string;
  handles: Map<string, (event: unknown, payload?: unknown) => unknown>;
  ons: Map<string, (event: { sender?: unknown; returnValue?: unknown }, payload?: unknown) => void>;
  windows: Array<{ webContents: unknown }>;
  ss: { available: boolean; failEncrypt: boolean; failDecrypt: boolean };
  logs: Array<['info' | 'warn' | 'error', string]>;
}

// Sync hoisted holder — the electron-store/electron mock factories below may
// run the moment the SUT is (dynamically) imported; everything they need is
// filled in synchronously in this module body BEFORE that import fires.
const harness = vi.hoisted((): Harness => ({
  dir: '',
  handles: new Map(),
  ons: new Map(),
  windows: [],
  ss: { available: true, failEncrypt: false, failDecrypt: false },
  logs: []
}));

harness.dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'win11-custody-'));
// Pre-fix state: config.json as the parent commit left it — plaintext deviceId.
fs.writeFileSync(
  nodePath.join(harness.dir, 'config.json'),
  JSON.stringify({ deviceId: LEGACY_DEVICE_ID, connectionMode: 'direct' })
);

// ---------------------------------------------------------------------------
// electron-log mock — every persisted-state disclosure is captured for the
// fallback-warning pins below.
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
// electron-store mock → REAL Store instances anchored at the temp dir, one
// per store name ('config', 'secrets'). This is what lets the tests read the
// bytes the production code actually persisted.
// ---------------------------------------------------------------------------
vi.mock('electron-store', async () => {
  const actual = (await vi.importActual('electron-store')) as {
    default: new (options?: Record<string, unknown>) => {
      get(key: string): unknown;
      set(key: string, value: unknown): void;
      delete(key: string): void;
    };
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

// M-WINDOWS-34: partial mock — index.ts's config handlers now consult
// isFetchableApiBase from this module; the real laws must run so the
// custody round-trip exercises the true accept path (its fixtures are
// genuine https origins; a bare stub missing the export threw on access).
vi.mock('../../src/main/urlValidator', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/main/urlValidator')>();
  return { ...actual, validateExternalUrl: vi.fn(() => true) };
});

// ---------------------------------------------------------------------------
// electron mock — singleInstance-shaped, extended with safeStorage custody
// fakes + capturing ipcMain registries.
// ---------------------------------------------------------------------------
const XOR_KEY = 0x5a;
const FAKE_PREFIX = 'W11FAKE:';

vi.mock('electron', () => ({
  // M8 batch 10: index.ts imports powerMonitor — partial electron mocks
  // make the named import throw at boot (exit-7 class, see batch 6).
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
  // M-WINDOWS-29: src/main/index.ts installs the permission guard on
  // defaultSession inside app.whenReady — the mock must expose it.
  session: { defaultSession: { on: vi.fn(), setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() } },
  safeStorage: {
    isEncryptionAvailable: () => harness.ss.available,
    encryptString: (plain: string) => {
      if (!harness.ss.available || harness.ss.failEncrypt) {
        throw new Error('fake safeStorage: encrypt unavailable');
      }
      const raw = Buffer.from(FAKE_PREFIX + plain, 'utf8');
      return Buffer.from(raw.map((b) => b ^ XOR_KEY));
    },
    decryptString: (buf: Buffer) => {
      if (harness.ss.failDecrypt) {
        throw new Error('fake safeStorage: decrypt failed');
      }
      const opened = Buffer.from(buf.map((b) => b ^ XOR_KEY)).toString('utf8');
      if (!opened.startsWith(FAKE_PREFIX)) {
        throw new Error('fake safeStorage: foreign ciphertext');
      }
      return opened.slice(FAKE_PREFIX.length);
    }
  }
}));

// ---------------------------------------------------------------------------
// Import the system under test — registers every handler into the harness and
// starts the boot sequence (whenReady resolves immediately under the mock).
// Dynamic (awaited) so the harness tmp dir + legacy config.json exist before
// the mock factories construct the real stores.
// ---------------------------------------------------------------------------
await import('../../src/main/index');
import { ENVELOPE_PREFIX } from '../../src/main/secretStore';

const configPath = nodePath.join(harness.dir, 'config.json');
const secretsPath = nodePath.join(harness.dir, 'secrets.json');
const readBytes = (file: string): string =>
  fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';

/** Await the microtask chain the mocked whenReady kicks off (boot creates the window). */
async function flushBoot(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

beforeAll(flushBoot);

function callHandle(channel: string, payload?: unknown): unknown {
  const fn = harness.handles.get(channel);
  expect(fn, `ipcMain.handle('${channel}') must be registered`).toBeDefined();
  // m4: config channels gained the sender-identity guard — call as the live window.
  return fn!({ sender: mainSender(), reply: () => undefined }, payload);
}

function callVault(channel: string, payload?: unknown, sender?: unknown): unknown {
  const fn = harness.ons.get(channel);
  expect(fn, `ipcMain.on('${channel}') must be registered`).toBeDefined();
  // The handler writes event.returnValue on the object passed IN — same
  // identity, no copy, mirroring how ipcMain.on answers a sendSync.
  const event: { sender?: unknown; returnValue?: unknown } = { sender };
  fn!(event, payload);
  return event.returnValue;
}

function mainSender(): unknown {
  expect(harness.windows.length, 'boot must have created the main window').toBeGreaterThan(0);
  return harness.windows[harness.windows.length - 1]!.webContents;
}

describe('config.json custody (deviceId/serverUrl/hubUrl)', () => {
  it('MIGRATES the pre-fix plaintext deviceId on first read and persists the envelope', async () => {
    const id = await callHandle('app:get-device-id');
    expect(id).toBe(LEGACY_DEVICE_ID); // never orphaned: the install identity SURVIVES the upgrade
    const bytes = readBytes(configPath);
    expect(bytes).toContain(ENVELOPE_PREFIX);
    expect(bytes).not.toContain(LEGACY_DEVICE_ID); // red-on-parent: the parent stored it raw
  });

  it('serves the sealed deviceId on subsequent reads, byte-stable across calls', async () => {
    const first = await callHandle('app:get-device-id');
    const second = await callHandle('app:get-device-id');
    expect(second).toBe(first);
    expect(first).toBe(LEGACY_DEVICE_ID);
    expect(readBytes(configPath)).not.toContain(String(first));
  });

  it('round-trips serverUrl through custody with zero plaintext on disk', async () => {
    const url = 'https://media.example-internal.test:8443/phlix';
    await callHandle('app:set-server-url', url);
    expect(await callHandle('app:get-server-url')).toBe(url);
    const bytes = readBytes(configPath);
    expect(bytes).toContain(ENVELOPE_PREFIX);
    expect(bytes).not.toContain('media.example-internal.test'); // red-on-parent
  });

  it('seals hubUrl but keeps the non-scope preference rows plaintext (deliberate boundary)', async () => {
    await callHandle('hub:set-config', {
      hubUrl: 'https://hub.secret-stage.test',
      activeServerId: 'srv-alpha',
      connectionMode: 'hub'
    });
    const config = (await callHandle('hub:get-config')) as {
      hubUrl: string | null;
      activeServerId: string | null;
      connectionMode: string;
    };
    expect(config.hubUrl).toBe('https://hub.secret-stage.test');
    expect(config.activeServerId).toBe('srv-alpha');
    expect(config.connectionMode).toBe('hub');
    const bytes = readBytes(configPath);
    expect(bytes).not.toContain('hub.secret-stage.test'); // red-on-parent
    // Honest scope: connectionMode is an enum, activeServerId an opaque
    // selection pointer — both deliberately OUTSIDE the custody boundary.
    expect(bytes).toContain('"hub"');
    expect(bytes).toContain('srv-alpha');
  });

  it('answers null for an absent custody row (no phantom envelope)', async () => {
    await callHandle('app:set-server-url', null as unknown as string); // write(null) removes
    expect(await callHandle('app:get-server-url')).toBeNull();
  });
});

describe('renderer vault (secrets.json)', () => {
  it('set/get/delete round-trips a token with envelope-only bytes on disk', () => {
    const sender = mainSender();
    const token = 'eyJhbGciOi.seed-tok-9f8e7d6c5b4a3f2e1d0c';
    expect(callVault('vault:set', { key: 'ui.access_token', value: token }, sender)).toBe(true);
    expect(callVault('vault:get', { key: 'ui.access_token' }, sender)).toBe(token);
    const bytes = readBytes(secretsPath);
    expect(bytes).toContain(ENVELOPE_PREFIX);
    expect(bytes).not.toContain('seed-tok-9f8e7d6c5b4a3f2e1d0c'); // the on-disk-plaintext mutation target
    expect(callVault('vault:delete', { key: 'ui.access_token' }, sender)).toBe(true);
    expect(callVault('vault:get', { key: 'ui.access_token' }, sender)).toBeNull();
  });

  it('is-available reports the live OS encryption state', () => {
    expect(callVault('vault:is-available', undefined, mainSender())).toBe(true);
  });

  it('refuses every vault channel whose sender is not the current main window', () => {
    const impostor = { send: vi.fn() };
    expect(callVault('vault:get', { key: 'ui.access_token' }, impostor)).toBeNull();
    expect(callVault('vault:set', { key: 'ui.access_token', value: 'x' }, impostor)).toBe(false);
    expect(callVault('vault:delete', { key: 'ui.access_token' }, impostor)).toBe(false);
    expect(callVault('vault:is-available', undefined, impostor)).toBe(false);
  });

  it('fails closed on guard-rejecting shapes without persisting them', () => {
    const sender = mainSender();
    expect(callVault('vault:set', { key: 'bad key!@$', value: 'v' }, sender)).toBe(false);
    expect(callVault('vault:set', { key: 'ui.ok_key', value: 42 }, sender)).toBe(false);
    expect(callVault('vault:set', { key: 'ui.ok_key', value: undefined }, sender)).toBe(false);
    expect(callVault('vault:get', { key: 42 }, sender)).toBeNull();
    expect(readBytes(secretsPath)).not.toContain('42');
  });
});

// ---------------------------------------------------------------------------
// S-win-026 / windows-035 (APPSEC-003 + WEBAUTH-004): the vault KEY NAME is
// law in MAIN, not an honor-system convention in the renderer. Before this
// fix the handlers gated only on senderTrusted + string SHAPE, so any
// inert-shaped name reached the DPAPI store — a compromised ui chunk could
// exfiltrate or overwrite arbitrary vault rows and the reseat stamp. These
// pins are red on the parent: at the parent every foreign name below is
// accepted (set true / get returns the value / delete true).
// ---------------------------------------------------------------------------
describe('vault key allowlist (windows-035)', () => {
  /** The four custody names the finding enumerates, plus the reseat stamp. */
  const CUSTODY_KEYS = ['ui.access_token', 'ui.refresh_token', 'hub.access_token', 'deviceId'] as const;

  it.each(CUSTODY_KEYS)('the custody key %s round-trips through the vault', (key) => {
    const sender = mainSender();
    const value = `sealed-${key}-9f8e7d6c5b4a3f2e1d0c`;
    expect(callVault('vault:set', { key, value }, sender)).toBe(true);
    expect(callVault('vault:get', { key }, sender)).toBe(value);
    expect(callVault('vault:delete', { key }, sender)).toBe(true);
    expect(callVault('vault:get', { key }, sender)).toBeNull();
  });

  it('the reseat-stamp key is allowed (the sealed base marker must survive the sweep)', () => {
    const sender = mainSender();
    expect(callVault('vault:set', { key: 'ui.server_base', value: 'https://media.example-internal.test' }, sender)).toBe(true);
    expect(callVault('vault:get', { key: 'ui.server_base' }, sender)).toBe('https://media.example-internal.test');
  });

  it('ui.user is allowed — the live session row the token store seals', () => {
    const sender = mainSender();
    expect(callVault('vault:set', { key: 'ui.user', value: '{"id":7}' }, sender)).toBe(true);
    expect(callVault('vault:get', { key: 'ui.user' }, sender)).toBe('{"id":7}');
  });

  it.each([
    'ui.evil_key',
    'anything',
    'ui',
    'config',
    'serverUrl',
    'hubUrl',
    'connectionMode',
    'ui.access_tokenX',
    'UI.ACCESS_TOKEN'
  ])('rejects the foreign key %p on get, set AND delete (red on parent)', (key) => {
    const sender = mainSender();
    expect(callVault('vault:set', { key, value: 'exfiltration-canary' }, sender)).toBe(false);
    expect(callVault('vault:get', { key }, sender)).toBeNull();
    expect(callVault('vault:delete', { key }, sender)).toBe(false);
  });

  it('a rejected name never reaches the store and never echoes into the log', () => {
    const sender = mainSender();
    const probe = 'ui.probe-canary-key';
    expect(callVault('vault:set', { key: probe, value: 'never-stored' }, sender)).toBe(false);
    expect(readBytes(secretsPath)).not.toContain('never-stored');
    expect(readBytes(secretsPath)).not.toContain(probe);
    // The refusal is disclosed, but the offending NAME is caller-controlled
    // and stays out of the log line — same hygiene as the shape guard.
    const vaultWarns = harness.logs.filter(([level, msg]) => level === 'warn' && msg.includes('[vault]'));
    expect(vaultWarns.length).toBeGreaterThan(0);
    expect(vaultWarns.map(([, msg]) => msg).join('\n')).not.toContain(probe);
  });

  it('the allowlist gate runs BEFORE the store, so a foreign name cannot unseat a sealed row', () => {
    const sender = mainSender();
    const keeper = 'ui.access_token';
    const token = 'eyJhbGciOi.keep-me';
    expect(callVault('vault:set', { key: keeper, value: token }, sender)).toBe(true);
    // A shape-valid but unlisted name (the bare localStorage key it is
    // derived from) must be refused outright — red on the parent, where the
    // shape guard alone let it through to the store.
    expect(callVault('vault:delete', { key: 'access_token' }, sender)).toBe(false);
    expect(callVault('vault:get', { key: keeper }, sender)).toBe(token);
    expect(callVault('vault:delete', { key: keeper }, sender)).toBe(true);
  });

  it('is-available is unaffected — it names no key', () => {
    expect(callVault('vault:is-available', undefined, mainSender())).toBe(true);
  });

  it('the trust gate still outranks the allowlist — an impostor sender is refused even for an allowed key', () => {
    const impostor = { send: vi.fn() };
    expect(callVault('vault:get', { key: 'ui.access_token' }, impostor)).toBeNull();
    expect(callVault('vault:set', { key: 'ui.access_token', value: 'x' }, impostor)).toBe(false);
    expect(callVault('vault:delete', { key: 'ui.access_token' }, impostor)).toBe(false);
  });
});

describe('disclosed plaintext fallback (encryption unavailable)', () => {
  it('keeps the app functional, persists plaintext ONCE-disclosed, and says so in the log', async () => {
    harness.ss.available = false;
    const url = 'https://fallback.visible-stage.test:8096';
    await callHandle('app:set-server-url', url);
    expect(await callHandle('app:get-server-url')).toBe(url); // function despite no OS crypto
    expect(readBytes(configPath)).toContain(url); // disclosed degradation (documented in the fixlog)
    expect(callVault('vault:is-available', undefined, mainSender())).toBe(false);

    const warnCount = harness.logs.filter(([level, msg]) => level === 'warn' && msg.includes('[custody]')).length;
    expect(warnCount).toBe(1); // disclosed exactly once per custody instance, not per write

    // S-windows-06 (APPSEC R-002): the single disclosure carries the honest
    // protection wording and still never names the stored VALUE.
    const custodyWarn = harness.logs.filter(([level, msg]) => level === 'warn' && msg.includes('[custody]'))[0][1];
    expect(custodyWarn).toMatch(/not protected at rest/i);
    expect(custodyWarn).toContain('OS credential storage unavailable');
    expect(custodyWarn).not.toContain(url);

    // Re-arming encryption re-seals on the next read (opportunistic migration).
    harness.ss.available = true;
    expect(await callHandle('app:get-server-url')).toBe(url);
    expect(readBytes(configPath)).not.toContain(url);
  });
});

// ---------------------------------------------------------------------------
// S-windows-06 visible half: the one-time boot notice chrome. The custody
// story lives in THIS file from both ends — main-side disclosure bytes above,
// renderer-side banner here. mountPlaintextCustodyNotice takes an injected
// document precisely so this node-env suite can pin the chrome with no DOM
// library.
// ---------------------------------------------------------------------------

interface FakeElement {
  tagName: string;
  id: string;
  type: string;
  textContent: string;
  attrs: Record<string, string>;
  classes: string[];
  children: FakeElement[];
  parent: FakeElement | null;
  listeners: Record<string, Array<() => void>>;
  setAttribute(name: string, value: string): void;
  classList: { add(name: string): void };
  addEventListener(type: string, fn: () => void): void;
  appendChild(child: FakeElement): FakeElement;
  remove(): void;
}

function mkEl(tagName: string): FakeElement {
  const el: FakeElement = {
    tagName,
    id: '',
    type: '',
    textContent: '',
    attrs: {},
    classes: [],
    children: [],
    parent: null,
    listeners: {},
    setAttribute: (name: string, value: string) => {
      el.attrs[name] = value;
    },
    classList: {
      add: (name: string) => {
        el.classes.push(name);
      }
    },
    addEventListener: (type: string, fn: () => void) => {
      const at = (el.listeners[type] ??= []);
      at.push(fn);
    },
    appendChild: (child: FakeElement) => {
      child.parent = el;
      el.children.push(child);
      return child;
    },
    remove: () => {
      const holder = el.parent;
      if (holder) {
        const at = holder.children.indexOf(el);
        if (at >= 0) {
          holder.children.splice(at, 1);
        }
        el.parent = null;
      }
    }
  };
  return el;
}

function makeFakeDocument() {
  const body = mkEl('body');
  const findDeep = (node: FakeElement, id: string): FakeElement | null => {
    if (node.id === id) {
      return node;
    }
    for (const child of node.children) {
      const hit = findDeep(child, id);
      if (hit) {
        return hit;
      }
    }
    return null;
  };
  return {
    head: null,
    body,
    createElement: (tag: string) => mkEl(tag),
    getElementById: (id: string) => findDeep(body, id)
  };
}

const asDocument = (fake: ReturnType<typeof makeFakeDocument>): Document =>
  fake as unknown as Document;

describe('one-time plaintext-custody boot notice (S-windows-06 visible disclosure)', () => {
  it('mounts a status-role banner whose fixed copy admits the unencrypted state', () => {
    const doc = makeFakeDocument();
    const notice = mountPlaintextCustodyNotice(WIN_EN.boot.custodyNotice, WIN_EN.boot.custodyDismiss, asDocument(doc)) as unknown as FakeElement | null;

    expect(notice).not.toBeNull();
    expect(notice?.attrs.role).toBe('status');
    expect(notice?.attrs['aria-live']).toBe('polite');
    const copy = (notice?.children ?? [])
      .filter((c) => c.tagName === 'span')
      .map((c) => c.textContent)
      .join(' ');
    expect(copy).toContain('OS credential storage unavailable');
    expect(copy).toContain('unencrypted');
    expect(doc.body.children.some((c) => c.id === CUSTODY_NOTICE_ID)).toBe(true);
  });

  // S-win-022 (windows-026): the copy is catalog-handed, so a localized boot
  // shows a localized disclosure. boot() resolves both labels through tWin()
  // against the pinned windows-own locale — this pins the seam end to end.
  it('the notice renders the catalog copy of the ACTIVE windows-own locale (S-win-022)', async () => {
    const { setWindowLocale, tWin } = await import('../../src/renderer/i18n/windows-own');
    try {
      setWindowLocale('de');
      const doc = makeFakeDocument();
      const notice = mountPlaintextCustodyNotice(
        tWin('boot.custodyNotice'),
        tWin('boot.custodyDismiss'),
        asDocument(doc)
      ) as unknown as FakeElement | null;
      const copy = (notice?.children ?? [])
        .filter((c) => c.tagName === 'span')
        .map((c) => c.textContent)
        .join(' ');
      const dismiss = (notice?.children ?? []).find((c) => c.tagName === 'button');
      expect(copy).toBe(WIN_DE.boot.custodyNotice);
      expect(copy).not.toContain('OS credential storage unavailable');
      expect(dismiss?.textContent).toBe('Verwerfen');
    } finally {
      setWindowLocale('en');
    }
  });

  it('is idempotent by element id — a re-boot never stacks copies', () => {
    const doc = makeFakeDocument();
    expect(mountPlaintextCustodyNotice(WIN_EN.boot.custodyNotice, WIN_EN.boot.custodyDismiss, asDocument(doc))).not.toBeNull();
    expect(mountPlaintextCustodyNotice(WIN_EN.boot.custodyNotice, WIN_EN.boot.custodyDismiss, asDocument(doc))).toBeNull();
    expect(doc.body.children.filter((c) => c.id === CUSTODY_NOTICE_ID)).toHaveLength(1);
  });

  it('Dismiss removes the bar — the disclosure was made, nagging is not the goal', () => {
    const doc = makeFakeDocument();
    const notice = mountPlaintextCustodyNotice(WIN_EN.boot.custodyNotice, WIN_EN.boot.custodyDismiss, asDocument(doc)) as unknown as FakeElement | null;
    const dismiss = (notice?.children ?? []).find((c) => c.tagName === 'button');
    expect(dismiss).toBeDefined();
    expect(dismiss?.classes).toContain('phlix-recovery-btn');
    for (const fn of dismiss?.listeners.click ?? []) {
      fn();
    }
    expect(doc.body.children.some((c) => c.id === CUSTODY_NOTICE_ID)).toBe(false);
  });

  it('injects the shared <style> sheet into the host document exactly once', () => {
    const doc = makeFakeDocument();
    mountPlaintextCustodyNotice(WIN_EN.boot.custodyNotice, WIN_EN.boot.custodyDismiss, asDocument(doc));
    mountPlaintextCustodyNotice(WIN_EN.boot.custodyNotice, WIN_EN.boot.custodyDismiss, asDocument(doc)); // no-op arm; sheet must still be single
    const sheets = doc.body.children.filter((c) => c.id === 'phlix-boot-screen-style');
    expect(sheets).toHaveLength(1);
  });
});
