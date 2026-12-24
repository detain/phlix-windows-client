/**
 * @vitest-environment node
 *
 * S-win-009 (phlix-windows-008 + phlix-windows-046): app:// handler overhaul
 * law pins —
 *
 *  - the sha1 ETag is computed ONCE per (path, mtime), not once per request
 *    (crypto-spy cache probe: second hit reuses, changed mtime rehashes);
 *  - a missing file WITH an extension answers an honest 404, while the
 *    extensionless SPA fallback keeps serving index.html (pin flip lives in
 *    protocolHandler.test.ts; the rider pins here);
 *  - the boot document ships no-cache validators (Cache-Control: no-cache +
 *    byte-derived ETag) so the documented revalidation story is true;
 *  - Range requests get 206 partial bodies with Content-Range;
 *  - the app scheme is registered with stream:true (windows-046: without it
 *    Chromium buffers whole bodies and Range is meaningless over app://).
 *
 * The electron mocks mirror tests/unit/protocolHandler.test.ts (same SUT,
 * same module-eval surface). The SUT is imported dynamically AFTER the
 * createHash spy is installed, so the module binding IS the spy regardless
 * of how the SSR transform wires named imports — and the first-request
 * delta >= 1 assertion makes a non-intercepting spy fail loudly instead of
 * letting the reuse probe pass vacuously.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as path from 'path';
import { promises as fsPromises, readFileSync } from 'fs';
import type { createHash as CreateHashFn } from 'crypto';

const PROJECT_ROOT = path.resolve(__dirname, '../..');

// ---------------------------------------------------------------------------
// Mock electron-log + electron-store (mirror of protocolHandler.test.ts)
// ---------------------------------------------------------------------------
vi.mock('electron-log', () => ({
  default: {
    initialize: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

vi.mock('electron-store', () => ({
  default: vi.fn(function () {
    return {
      get: vi.fn(() => null),
      set: vi.fn()
    };
  })
}));

// ---------------------------------------------------------------------------
// Mock electron: capture BOTH protocol.handle and the scheme registration
// ---------------------------------------------------------------------------
type LooseRequest = { url: string; headers?: { get(name: string): string | null } };
type LooseHandler = (request: LooseRequest) => Response | Promise<Response>;

const { protocolHandlers, privilegedSchemes } = vi.hoisted(() => ({
  protocolHandlers: new Map<string, (request: LooseRequest) => Response | Promise<Response>>(),
  privilegedSchemes: [] as Array<{ scheme: string; privileges: Record<string, boolean> }>
}));

vi.mock('electron', () => ({
  powerMonitor: { on: vi.fn() },
  app: {
    getPath: vi.fn(() => path.join(PROJECT_ROOT, 'dist')),
    getVersion: vi.fn(() => '1.0.0'),
    isPackaged: true,
    whenReady: vi.fn(() => Promise.resolve()),
    quit: vi.fn(),
    on: vi.fn(),
    requestSingleInstanceLock: vi.fn(() => true)
  },
  BrowserWindow: vi.fn(function () {
    return {
      loadURL: vi.fn(),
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
      }
    };
  }),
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
    handle: vi.fn(),
    on: vi.fn()
  },
  protocol: {
    handle: vi.fn((scheme: string, handler: LooseHandler) => {
      protocolHandlers.set(scheme, handler);
    }),
    registerSchemesAsPrivileged: vi.fn((defs: Array<{ scheme: string; privileges: Record<string, boolean> }>) => {
      privilegedSchemes.push(...defs);
    })
  },
  shell: {
    openExternal: vi.fn()
  },
  nativeImage: {
    createFromPath: vi.fn(() => ({
      resize: vi.fn(() => ({ width: 16, height: 16 }))
    }))
  },
  Menu: {
    buildFromTemplate: vi.fn(() => ({})),
    setApplicationMenu: vi.fn()
  },
  Tray: vi.fn(function () {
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
  }
}));

// ---------------------------------------------------------------------------
// createHash counter: vi.mock('crypto') wraps the real export (an ESM
// namespace is frozen, so spyOn cannot reach it). The SUT binds to the mock
// through the module graph; the wrapper delegates to the implementation so
// digests stay byte-true and only the CALL COUNT is under test. The test
// file computes its own expected digests through `real` — the untouched
// original — so the counter measures only the SUT's hashing.
// ---------------------------------------------------------------------------
const cryptoProbe = vi.hoisted(() => ({
  calls: 0,
  real: null as null | ((...args: Parameters<CreateHashFn>) => ReturnType<CreateHashFn>)
}));

vi.mock('crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('crypto')>();
  const real = actual.createHash.bind(actual) as NonNullable<typeof cryptoProbe.real>;
  cryptoProbe.real = real;
  return {
    ...actual,
    createHash: ((...args: Parameters<CreateHashFn>) => {
      cryptoProbe.calls++;
      return real(...args);
    }) as typeof actual.createHash
  };
});

const { setupAppProtocolHandler, PROD_BOOT_URL, parseByteRange } = await import('../../src/main/index');

/** Real sha1 hex digest (quoted form) computed OUTSIDE the probe counter. */
function sha1Tag(bytes: Buffer): string {
  const real = cryptoProbe.real;
  if (!real) throw new Error('crypto mock never installed');
  return `"${real('sha1').update(bytes).digest('hex')}"`;
}

const handler = (): LooseHandler => {
  const h = protocolHandlers.get('app');
  if (!h) throw new Error('app:// handler not registered');
  return h;
};

beforeEach(() => {
  protocolHandlers.clear();
  setupAppProtocolHandler();
});

/**
 * Serve a fake content-hashed asset: readFile hands back `bytes` and stat
 * reports the live value of `mtime` (mutable so a test can "edit" the file).
 * Everything else falls through to the real fs (the SPA fallback and the
 * document pins need the real src/renderer/index.html).
 */
function fakeAsset(bytes: Buffer, mtime: { value: number | null }): { url: string; name: string; restore: () => void } {
  const name = `hashed-${Math.random().toString(36).slice(2)}.js`;
  const realRead = fsPromises.readFile.bind(fsPromises);
  const realStat = fsPromises.stat.bind(fsPromises);
  const readSpy = vi.spyOn(fsPromises, 'readFile').mockImplementation(((p: unknown, ...rest: unknown[]) =>
    String(p).replace(/\\/g, '/').endsWith(`/assets/${name}`)
      ? Promise.resolve(bytes)
      : (realRead as (...a: unknown[]) => Promise<unknown>)(p, ...rest)) as typeof fsPromises.readFile);
  const statSpy = vi.spyOn(fsPromises, 'stat').mockImplementation(((p: unknown, ...rest: unknown[]) => {
    if (!String(p).replace(/\\/g, '/').endsWith(`/assets/${name}`)) {
      return (realStat as (...a: unknown[]) => Promise<unknown>)(p, ...rest);
    }
    if (mtime.value === null) {
      return Promise.reject(Object.assign(new Error('ENOENT: no such file, stat'), { code: 'ENOENT' }));
    }
    return Promise.resolve({ mtimeMs: mtime.value });
  }) as unknown as typeof fsPromises.stat);
  return { url: `app://-/app/assets/${name}`, name, restore: () => { readSpy.mockRestore(); statSpy.mockRestore(); } };
}

// ---------------------------------------------------------------------------
// windows-008: ETag computed once per (path, mtime) — crypto-spy probe
// ---------------------------------------------------------------------------
describe('S-win-009 windows-008 — ETag cache probe (sha1 once per path+mtime)', () => {
  it('second request for the same (path,mtime) reuses the digest — zero new createHash calls', async () => {
    const bytes = Buffer.from('console.log("hashed-asset-body");'.repeat(40));
    const mtime = { value: 1_700_000_000_000 };
    const asset = fakeAsset(bytes, mtime);
    try {
      cryptoProbe.calls = 0;
      const first = await handler()({ url: asset.url });
      expect(first.status).toBe(200);
      // Loud guard against a vacuous probe: if the spy never intercepted the
      // SUT's binding, this fails instead of silently passing the reuse leg.
      expect(cryptoProbe.calls, 'createHash spy did not intercept the handler').toBe(1);
      expect(first.headers.get('ETag')).toBe(sha1Tag(bytes));

      cryptoProbe.calls = 0;
      const second = await handler()({ url: asset.url });
      expect(second.status).toBe(200);
      expect(second.headers.get('ETag')).toBe(first.headers.get('ETag'));
      expect(cryptoProbe.calls, 'windows-008: same (path,mtime) must NOT rehash').toBe(0);
    } finally {
      asset.restore();
    }
  });

  it('a changed mtime rehashes exactly once', async () => {
    const bytes = Buffer.from('body-before-edit');
    const mtime = { value: 1_700_000_000_001 };
    const asset = fakeAsset(bytes, mtime);
    try {
      cryptoProbe.calls = 0;
      await handler()({ url: asset.url });
      expect(cryptoProbe.calls).toBe(1);

      mtime.value = 1_700_000_000_002; // simulate an edit under the same path
      cryptoProbe.calls = 0;
      await handler()({ url: asset.url });
      expect(cryptoProbe.calls, 'a new mtime must recompute the digest once').toBe(1);

      cryptoProbe.calls = 0;
      await handler()({ url: asset.url });
      expect(cryptoProbe.calls, 'the rehashed value is cached under the new mtime').toBe(0);
    } finally {
      asset.restore();
    }
  });

  it('a stat failure still answers honestly with a byte-derived ETag (uncached)', async () => {
    const bytes = Buffer.from('stat-races-away');
    const mtime = { value: null };
    const asset = fakeAsset(bytes, mtime);
    try {
      const response = await handler()({ url: asset.url });
      expect(response.status).toBe(200);
      expect(response.headers.get('ETag')).toBe(sha1Tag(bytes));
    } finally {
      asset.restore();
    }
  });

  it('non-assets/ files carry no cache validators, assets/ keep immutable (WIN-40 law intact)', async () => {
    const bytes = Buffer.from('plain-body');
    const mtime = { value: 1_700_000_000_003 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const hashed = await handler()({ url: asset.url });
      expect(hashed.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
      expect(hashed.headers.get('ETag')).not.toBeNull();
    } finally {
      asset.restore();
    }
    const plain = await handler()({ url: 'app://-/app/favicon.ico' });
    // exists-or-not, a non-assets/ path must never get the immutable pair:
    if (plain.status === 200) {
      expect(plain.headers.get('Cache-Control')).toBeNull();
      expect(plain.headers.get('ETag')).toBeNull();
    } else {
      expect(plain.status).toBe(404);
    }
  });
});

// ---------------------------------------------------------------------------
// windows-008: boot document validators + honest 404 / kept SPA fallback
// ---------------------------------------------------------------------------
describe('S-win-009 windows-008 — document validators, honest 404, kept fallback', () => {
  it('the boot document ships no-cache + a byte-derived ETag', async () => {
    const response = await handler()({ url: PROD_BOOT_URL });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    // Venue note (MW-124): under vitest RENDERER_DIST_DIR is src/renderer, so
    // the served document is the source index.html — hash the same bytes.
    const diskBytes = readFileSync(path.join(PROJECT_ROOT, 'src', 'renderer', 'index.html'));
    expect(response.headers.get('ETag')).toBe(sha1Tag(diskBytes));
    // The framing CSP law survives the overhaul:
    expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
  });

  it('extensionless deep routes still get the index.html SPA fallback', async () => {
    const response = await handler()({ url: 'app://-/app/player/3/episode/7' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/html');
    expect(await response.text()).toContain('<!DOCTYPE html>');
  });

  it('a missing extension-bearing asset 404s honestly — no poisoned HTML body', async () => {
    const response = await handler()({ url: 'app://-/app/assets/renamed-away-9f3c.js' });
    expect(response.status).toBe(404);
    const text = await response.text();
    // The branded refusal document, never the SPA bundle's index.html:
    expect(text).toContain('Phlix');
    expect(text).not.toContain('id="phlix-app"');
  });

  it('the 404 refusal stays redacted (M-WINDOWS-44 echo law)', async () => {
    const response = await handler()({ url: 'app://-/app/assets/SEKRIT-TOKEN-xyz.js' });
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('SEKRIT');
  });
});

// ---------------------------------------------------------------------------
// windows-046: stream privilege + Range → 206
// ---------------------------------------------------------------------------
describe('S-win-009 windows-046 — stream privilege + Range/206', () => {
  it('the app scheme is registered with stream:true alongside the founding privileges', () => {
    const appScheme = privilegedSchemes.find((entry) => entry.scheme === 'app');
    expect(appScheme, 'registerSchemesAsPrivileged never saw the app scheme').toBeDefined();
    expect(appScheme!.privileges.stream).toBe(true);
    // The founding four survive the overhaul (origin/CSP law depends on them):
    expect(appScheme!.privileges.standard).toBe(true);
    expect(appScheme!.privileges.secure).toBe(true);
    expect(appScheme!.privileges.supportFetchAPI).toBe(true);
    expect(appScheme!.privileges.corsEnabled).toBe(true);
  });

  it('served files advertise Accept-Ranges: bytes', async () => {
    const bytes = Buffer.from('accept-ranges-body');
    const mtime = { value: 1_700_000_000_004 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const response = await handler()({ url: asset.url });
      expect(response.status).toBe(200);
      expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    } finally {
      asset.restore();
    }
  });

  it('a start-end Range returns 206 with the exact partial body', async () => {
    const bytes = Buffer.from('0123456789'.repeat(10)); // 100 bytes
    const mtime = { value: 1_700_000_000_005 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const response = await handler()({ url: asset.url, headers: { get: (name) => (name.toLowerCase() === 'range' ? 'bytes=10-19' : null) } });
      expect(response.status).toBe(206);
      expect(response.headers.get('Content-Range')).toBe('bytes 10-19/100');
      const body = Buffer.from(await response.arrayBuffer());
      expect(body.length).toBe(10);
      expect(body.toString()).toBe('0123456789');
    } finally {
      asset.restore();
    }
  });

  it('open-ended and suffix Range forms resolve per RFC 7233', async () => {
    const bytes = Buffer.from('abcdefghij'.repeat(5)); // 50 bytes
    const mtime = { value: 1_700_000_000_006 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const open = await handler()({ url: asset.url, headers: { get: (name) => (name.toLowerCase() === 'range' ? 'bytes=40-' : null) } });
      expect(open.status).toBe(206);
      expect(open.headers.get('Content-Range')).toBe('bytes 40-49/50');
      expect(Buffer.from(await open.arrayBuffer()).toString()).toBe('abcdefghij');

      const suffix = await handler()({ url: asset.url, headers: { get: (name) => (name.toLowerCase() === 'range' ? 'bytes=-5' : null) } });
      expect(suffix.status).toBe(206);
      expect(suffix.headers.get('Content-Range')).toBe('bytes 45-49/50');
      expect(Buffer.from(await suffix.arrayBuffer()).toString()).toBe('fghij');
    } finally {
      asset.restore();
    }
  });

  it('a Range the file cannot satisfy serves the full 200 body (no 416 dead-end)', async () => {
    const bytes = Buffer.from('small'); // 5 bytes
    const mtime = { value: 1_700_000_000_007 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const response = await handler()({ url: asset.url, headers: { get: (name) => (name.toLowerCase() === 'range' ? 'bytes=600-700' : null) } });
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Range')).toBeNull();
      expect(Buffer.from(await response.arrayBuffer()).toString()).toBe('small');
    } finally {
      asset.restore();
    }
  });

  it('multi-range and junk Range headers fall back to a plain 200', async () => {
    const bytes = Buffer.from('fallback-whole-body');
    const mtime = { value: 1_700_000_000_008 };
    const asset = fakeAsset(bytes, mtime);
    try {
      for (const header of ['bytes=0-1,5-6', 'items=0-1', 'bytes=', 'bytes=abc-def']) {
        const response = await handler()({ url: asset.url, headers: { get: (name) => (name.toLowerCase() === 'range' ? header : null) } });
        expect(response.status, header).toBe(200);
        expect(response.headers.get('Content-Range'), header).toBeNull();
      }
    } finally {
      asset.restore();
    }
  });

  it('a Range request without a headers surface (the legacy mock shape) serves 200 whole', async () => {
    const bytes = Buffer.from('no-headers-object');
    const mtime = { value: 1_700_000_000_009 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const response = await handler()({ url: asset.url });
      expect(response.status).toBe(200);
      expect(Buffer.from(await response.arrayBuffer()).toString()).toBe('no-headers-object');
    } finally {
      asset.restore();
    }
  });
});

// ---------------------------------------------------------------------------
// parseByteRange — the pure parser behind the 206 arm
// ---------------------------------------------------------------------------
describe('S-win-009 — parseByteRange unit law', () => {
  it('parses the three legal single-range forms', () => {
    expect(parseByteRange('bytes=0-49', 100)).toEqual({ start: 0, end: 49 });
    expect(parseByteRange('bytes=50-', 100)).toEqual({ start: 50, end: 99 });
    expect(parseByteRange('bytes=-20', 100)).toEqual({ start: 80, end: 99 });
    expect(parseByteRange(' bytes=0-0 ', 100)).toEqual({ start: 0, end: 0 });
  });

  it('clamps an oversized end and rejects unsatisfiable or malformed input', () => {
    expect(parseByteRange('bytes=0-99999', 100)).toEqual({ start: 0, end: 99 });
    expect(parseByteRange('bytes=100-200', 100)).toBeNull(); // start >= size
    expect(parseByteRange('bytes=-0', 100)).toBeNull(); // suffix 0 is invalid
    expect(parseByteRange('bytes=90-10', 100)).toBeNull(); // start > end
    expect(parseByteRange('bytes=0-1,4-5', 100)).toBeNull(); // multi-range
    expect(parseByteRange('bytes=', 100)).toBeNull();
    expect(parseByteRange(null, 100)).toBeNull();
    expect(parseByteRange('items=0-1', 100)).toBeNull();
  });

  it('handles a zero-length file (nothing is ever satisfiable)', () => {
    expect(parseByteRange('bytes=0-', 0)).toBeNull();
    expect(parseByteRange('bytes=-5', 0)).toBeNull();
  });
});
