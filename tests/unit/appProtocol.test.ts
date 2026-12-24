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
 *    byte-derived ETag) AND answers a matching If-None-Match with a bodyless
 *    304 — the arm review r1 demanded for the documented revalidation to be
 *    real rather than a full round-trip;
 *  - Range requests get 206 partial bodies with Content-Range, an If-Range
 *    that no longer matches the current digest is IGNORED (RFC 7233 §3.2 →
 *    full 200, never foreign bytes), and a range over a digest-warm asset
 *    moves only the requested window (fs.promises.open + positioned read —
 *    windows-046's named harm was the whole-file allocation per seek);
 *  - the 64-entry cache cap is pinned executably: the 65th distinct path
 *    evicts the first, so its reuse probe reddens (review r1: an undriven
 *    eviction branch is a cap that silently rots);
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

const { setupAppProtocolHandler, PROD_BOOT_URL, parseByteRange, APP_ETAG_CACHE_MAX } = await import('../../src/main/index');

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
 * Serve a fake content-hashed asset: readFile hands back `bytes`, stat
 * reports the live value of `mtime` (mutable so a test can "edit" the file)
 * and open hands back a positioned-read handle over the same bytes — the
 * windowed 206 arm's surface. `stats` counts which surface each request
 * moved bytes through, which is how the windowed-read pin proves the full
 * readFile did NOT run. Everything else falls through to the real fs (the
 * SPA fallback and the document pins need the real src/renderer/index.html).
 */
function fakeAsset(bytes: Buffer, mtime: { value: number | null }): {
  url: string;
  name: string;
  stats: { readFile: number; open: number };
  restore: () => void;
} {
  const name = `hashed-${Math.random().toString(36).slice(2)}.js`;
  const isMine = (p: unknown) => String(p).replace(/\\/g, '/').endsWith(`/assets/${name}`);
  const realRead = fsPromises.readFile.bind(fsPromises);
  const realStat = fsPromises.stat.bind(fsPromises);
  const realOpen = fsPromises.open.bind(fsPromises);
  const stats = { readFile: 0, open: 0 };
  const readSpy = vi.spyOn(fsPromises, 'readFile').mockImplementation(((p: unknown, ...rest: unknown[]) => {
    if (!isMine(p)) {
      return (realRead as (...a: unknown[]) => Promise<unknown>)(p, ...rest);
    }
    stats.readFile++;
    return Promise.resolve(bytes);
  }) as typeof fsPromises.readFile);
  const statSpy = vi.spyOn(fsPromises, 'stat').mockImplementation(((p: unknown, ...rest: unknown[]) => {
    if (!isMine(p)) {
      return (realStat as (...a: unknown[]) => Promise<unknown>)(p, ...rest);
    }
    if (mtime.value === null) {
      return Promise.reject(Object.assign(new Error('ENOENT: no such file, stat'), { code: 'ENOENT' }));
    }
    return Promise.resolve({ mtimeMs: mtime.value, size: bytes.length });
  }) as unknown as typeof fsPromises.stat);
  const openSpy = vi.spyOn(fsPromises, 'open').mockImplementation(((p: unknown, ...rest: unknown[]) => {
    if (!isMine(p)) {
      return (realOpen as (...a: unknown[]) => Promise<unknown>)(p, ...rest);
    }
    stats.open++;
    return Promise.resolve(fakeHandle(bytes));
  }) as unknown as typeof fsPromises.open);
  return {
    url: `app://-/app/assets/${name}`,
    name,
    stats,
    restore: () => {
      readSpy.mockRestore();
      statSpy.mockRestore();
      openSpy.mockRestore();
    }
  };
}

/** FileHandle stand-in: a positioned read over `bytes`, nothing else. */
function fakeHandle(bytes: Buffer) {
  return {
    read: (buffer: Buffer, offset: number, length: number, position: number) => {
      const slice = bytes.subarray(position, position + length);
      slice.copy(buffer, offset, 0, slice.length);
      return Promise.resolve({ bytesRead: slice.length, buffer });
    },
    close: () => Promise.resolve()
  };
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

  it('the 64-entry cap evicts oldest-inserted: the 65th path reddens the first path\'s reuse probe (review r1)', async () => {
    // The cap is law the commit message sells ("capped (64-entry,
    // oldest-evicted) map") — an undriven eviction branch is a cap a later
    // edit can drop or mis-size without the suite noticing. Every cold path
    // hashes once; after the 65th insert, the FIRST is evicted (its rehash
    // probe reddens) while the newest entries stay warm.
    const names = Array.from(
      { length: APP_ETAG_CACHE_MAX + 1 },
      (_, i) => `hashed-cap${i}-${Math.random().toString(36).slice(2)}.js`
    );
    const bytes = Buffer.from('cap-probe-body');
    const mtimeMs = 1_700_000_000_020;
    const isMine = (p: unknown) => names.some((n) => String(p).replace(/\\/g, '/').endsWith(`/assets/${n}`));
    const realRead = fsPromises.readFile.bind(fsPromises);
    const realStat = fsPromises.stat.bind(fsPromises);
    const readSpy = vi.spyOn(fsPromises, 'readFile').mockImplementation(((p: unknown, ...rest: unknown[]) =>
      isMine(p)
        ? Promise.resolve(bytes)
        : (realRead as (...a: unknown[]) => Promise<unknown>)(p, ...rest)) as typeof fsPromises.readFile);
    const statSpy = vi.spyOn(fsPromises, 'stat').mockImplementation(((p: unknown, ...rest: unknown[]) =>
      isMine(p)
        ? Promise.resolve({ mtimeMs, size: bytes.length })
        : (realStat as (...a: unknown[]) => Promise<unknown>)(p, ...rest)) as unknown as typeof fsPromises.stat);
    try {
      cryptoProbe.calls = 0;
      for (const name of names) {
        const response = await handler()({ url: `app://-/app/assets/${name}` });
        expect(response.status).toBe(200);
      }
      expect(cryptoProbe.calls, 'every cold path hashes exactly once').toBe(names.length);

      cryptoProbe.calls = 0;
      const evicted = await handler()({ url: `app://-/app/assets/${names[0]}` });
      expect(evicted.status).toBe(200);
      expect(cryptoProbe.calls, `APP_ETAG_CACHE_MAX (${APP_ETAG_CACHE_MAX}) eviction dropped — the map grew unbounded`).toBe(1);

      cryptoProbe.calls = 0;
      await handler()({ url: `app://-/app/assets/${names[names.length - 1]}` });
      expect(cryptoProbe.calls, 'the newest entries must survive the eviction').toBe(0);
    } finally {
      readSpy.mockRestore();
      statSpy.mockRestore();
    }
  });

  it('a matching If-None-Match on a warm asset earns a bodyless 304 with no read at all (review r1)', async () => {
    const bytes = Buffer.from('revalidate-me');
    const mtime = { value: 1_700_000_000_011 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const warm = await handler()({ url: asset.url });
      expect(warm.status).toBe(200);
      const etag = warm.headers.get('ETag');
      expect(etag).toBe(sha1Tag(bytes));
      const readsAfterWarm = asset.stats.readFile;

      const revalidated = await handler()({
        url: asset.url,
        headers: { get: (name) => (name.toLowerCase() === 'if-none-match' ? etag : null) }
      });
      expect(revalidated.status).toBe(304);
      expect(revalidated.headers.get('ETag')).toBe(etag);
      expect(revalidated.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
      // M11: a 304 is still an app:// answer — the framing law rides it.
      expect(revalidated.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
      expect(await revalidated.text()).toBe('');
      // The saving itself: the warm validator answered without moving body
      // bytes through ANY surface.
      expect(asset.stats.readFile, 'a 304 must not re-read the body').toBe(readsAfterWarm);
      expect(asset.stats.open, 'a 304 must not open a read window').toBe(0);

      // A stale validator matches nothing: full 200, full body, as before.
      const stale = await handler()({
        url: asset.url,
        headers: { get: (name) => (name.toLowerCase() === 'if-none-match' ? '"not-the-current-digest"' : null) }
      });
      expect(stale.status).toBe(200);
      expect(Buffer.from(await stale.arrayBuffer()).toString()).toBe('revalidate-me');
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

  it('the boot document answers a matching If-None-Match with a bodyless 304 (review r1)', async () => {
    // First use warms the validator; the revalidation arm must then answer
    // 304 — the whole point of shipping no-cache + ETag, and the promise
    // review r1 found missing from the code.
    const warm = await handler()({ url: PROD_BOOT_URL });
    expect(warm.status).toBe(200);
    const etag = warm.headers.get('ETag');
    expect(etag).not.toBeNull();

    const revalidated = await handler()({
      url: PROD_BOOT_URL,
      headers: { get: (name) => (name.toLowerCase() === 'if-none-match' ? etag : null) }
    });
    expect(revalidated.status).toBe(304);
    expect(revalidated.headers.get('ETag')).toBe(etag);
    expect(revalidated.headers.get('Cache-Control')).toBe('no-cache');
    expect(revalidated.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
    expect(await revalidated.text()).toBe('');

    // Weak-form and '*' revalidation match the strong digest per RFC 7232 §3.
    const weak = await handler()({
      url: PROD_BOOT_URL,
      headers: { get: (name) => (name.toLowerCase() === 'if-none-match' ? `W/${etag}` : null) }
    });
    expect(weak.status).toBe(304);
    const star = await handler()({
      url: PROD_BOOT_URL,
      headers: { get: (name) => (name.toLowerCase() === 'if-none-match' ? '*' : null) }
    });
    expect(star.status).toBe(304);

    // A stale validator gets the full document back, as before.
    const stale = await handler()({
      url: PROD_BOOT_URL,
      headers: { get: (name) => (name.toLowerCase() === 'if-none-match' ? '"old-digest"' : null) }
    });
    expect(stale.status).toBe(200);
    expect(await stale.text()).toContain('<!DOCTYPE html>');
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
// windows-046: stream privilege + Range → 206 (+ review r1: If-Range law,
// windowed read over a digest-warm asset)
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

  it('a range over a digest-warm asset moves ONLY the window — no full-file read (review r1: windows-046 named harm)', async () => {
    // windows-046's finding indicts the handler reading the full body for
    // every seek. Once the file's digest is cached (the second and later
    // requests for a path), the 206 arm reads its bytes through
    // fs.promises.open + a positioned filehandle.read — the whole-file
    // readFile must not run at all on that leg.
    const bytes = Buffer.from('0123456789'.repeat(100)); // 1000 bytes
    const mtime = { value: 1_700_000_000_010 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const warm = await handler()({ url: asset.url });
      expect(warm.status).toBe(200);
      expect(asset.stats.readFile).toBe(1);
      expect(asset.stats.open).toBe(0);

      const partial = await handler()({
        url: asset.url,
        headers: { get: (name) => (name.toLowerCase() === 'range' ? 'bytes=200-299' : null) }
      });
      expect(partial.status).toBe(206);
      expect(partial.headers.get('Content-Range')).toBe('bytes 200-299/1000');
      expect(partial.headers.get('ETag')).toBe(warm.headers.get('ETag'));
      expect(Buffer.from(await partial.arrayBuffer()).toString()).toBe('0123456789'.repeat(10));
      // The proof the full body was never allocated for this request:
      expect(asset.stats.open, 'the warm 206 must read through open+positioned read').toBe(1);
      expect(asset.stats.readFile, 'a warm range hit must NOT re-read the whole file').toBe(1);
    } finally {
      asset.restore();
    }
  });

  it('a stale If-Range is ignored: full 200 body, never a 206 of foreign bytes (RFC 7233 §3.2, review r1)', async () => {
    const bytes = Buffer.from('if-range-current-representation');
    const mtime = { value: 1_700_000_000_012 };
    const asset = fakeAsset(bytes, mtime);
    try {
      const warm = await handler()({ url: asset.url });
      const etag = warm.headers.get('ETag');

      // The client holds a DIFFERENT copy (its validator no longer matches):
      // Range must be ignored outright — a 206 here would splice bytes that
      // do not belong to the client's baseline.
      const stale = await handler()({
        url: asset.url,
        headers: {
          get: (name) =>
            name.toLowerCase() === 'range' ? 'bytes=0-4' : name.toLowerCase() === 'if-range' ? '"digest-the-client-lost"' : null
        }
      });
      expect(stale.status).toBe(200);
      expect(stale.headers.get('Content-Range')).toBeNull();
      expect(Buffer.from(await stale.arrayBuffer()).toString()).toBe('if-range-current-representation');

      // A date-form If-Range can never match (the handler emits no
      // Last-Modified): same ignore posture.
      const dated = await handler()({
        url: asset.url,
        headers: {
          get: (name) =>
            name.toLowerCase() === 'range' ? 'bytes=0-4' : name.toLowerCase() === 'if-range' ? 'Wed, 21 Oct 2015 07:28:00 GMT' : null
        }
      });
      expect(dated.status).toBe(200);
      expect(dated.headers.get('Content-Range')).toBeNull();

      // A matching If-Range keeps the 206.
      const fresh = await handler()({
        url: asset.url,
        headers: {
          get: (name) =>
            name.toLowerCase() === 'range' ? 'bytes=0-4' : name.toLowerCase() === 'if-range' ? etag : null
        }
      });
      expect(fresh.status).toBe(206);
      expect(fresh.headers.get('Content-Range')).toBe('bytes 0-4/31');
      expect(Buffer.from(await fresh.arrayBuffer()).toString()).toBe('if-ra');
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
