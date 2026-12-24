/**
 * @vitest-environment node
 *
 * Tests for the `app://` protocol handler's path resolution and traversal
 * rejection logic in src/main/index.ts.
 *
 * The handler maps URLs like `app://-/app/assets/main.js` to files inside
 * RENDERER_DIST_DIR, with path-traversal protection via isPathSafe().
 *
 * Note: The URL parser normalizes paths like `/app/../../../etc/passwd` to
 * `/etc/passwd` BEFORE the handler logic runs. The path traversal check
 * (isPathSafe) correctly blocks dangerous paths at the source file level.
 * We test isPathSafe directly since it is the security-critical primitive.
 */

import { describe, it, expect, vi } from 'vitest';
import * as path from 'path';
import { readFileSync, readdirSync, statSync, promises as fsPromises } from 'fs';
import { createHash } from 'crypto';

const PROJECT_ROOT = path.resolve(__dirname, '../..');

// ---------------------------------------------------------------------------
// Mock electron-log before importing main
// ---------------------------------------------------------------------------
vi.mock('electron-log', () => ({
  default: {
    initialize: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// ---------------------------------------------------------------------------
// Mock electron-store
// ---------------------------------------------------------------------------
vi.mock('electron-store', () => ({
  // vitest@5: constructor mocks must be function/class (arrow impls are no longer
  // newable). Same behavior: fresh {get,set} stub per `new Store()`.
  default: vi.fn(function () {
    return {
      get: vi.fn(() => null),
      set: vi.fn()
    };
  })
}));

// ---------------------------------------------------------------------------
// Mock Electron modules (needed for pathUtils import chain)
// ---------------------------------------------------------------------------
const { protocolHandlers } = vi.hoisted(() => {
  const handlers = new Map<string, (request: { url: string }) => Response | Promise<Response>>();
  return { protocolHandlers: handlers };
});

vi.mock('electron', () => ({
  // M8 batch 10: index.ts imports powerMonitor — partial electron mocks
  // make the named import throw at boot (exit-7 class, see batch 6).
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
  // vitest@5: `new BrowserWindow()` requires a function impl (arrow impls are not newable).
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
  // M-WINDOWS-11: safeStorage stub (see autoUpdater.test.ts note) — the SUT
  // destructures it at module-eval; unavailable ⇒ disclosed plaintext fallback.
  // M-WINDOWS-29: src/main/index.ts installs the permission guard on
  // defaultSession inside app.whenReady — the mock must expose it.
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
    handle: vi.fn((scheme: string, handler: (request: { url: string }) => Response | Promise<Response>) => {
      protocolHandlers.set(scheme, handler);
    }),
    registerSchemesAsPrivileged: vi.fn()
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
  // vitest@5: `new Tray()` requires a function impl (arrow impls are not newable).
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
// Import the security-critical path safety function and protocol handler
// ---------------------------------------------------------------------------
import { isPathSafe } from '../../src/main/pathUtils';
import { setupAppProtocolHandler, PROD_BOOT_URL, appError, hasMsixPackageIdentity, extractDeepLinkUrl } from '../../src/main/index';

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------
const RENDERER_DIST_DIR = path.join(PROJECT_ROOT, 'dist', 'renderer');

describe('app:// protocol handler path resolution', () => {
  describe('isPathSafe (core traversal rejection)', () => {
    it('allows assets/images/logo.png inside renderer dist', () => {
      expect(isPathSafe(RENDERER_DIST_DIR, 'assets/images/logo.png')).toBe(true);
    });

    it('allows nested assets/main.js', () => {
      expect(isPathSafe(RENDERER_DIST_DIR, 'assets/main.js')).toBe(true);
    });

    it('blocks ../../../etc/passwd (escapes renderer dist upward)', () => {
      expect(isPathSafe(RENDERER_DIST_DIR, '../../../etc/passwd')).toBe(false);
    });

    it('blocks assets/../../../etc/passwd (embedded traversal)', () => {
      expect(isPathSafe(RENDERER_DIST_DIR, 'assets/../../../etc/passwd')).toBe(false);
    });

    it('blocks /etc/passwd (absolute path outside renderer dist)', () => {
      expect(isPathSafe(RENDERER_DIST_DIR, '/etc/passwd')).toBe(false);
    });

    it('blocks traversal via URL-decoded ../ (%2e%2e)', () => {
      // The URL parser decodes %2e%2e to .. before isPathSafe is called.
      // isPathSafe is called with the already-decoded path.
      expect(isPathSafe(RENDERER_DIST_DIR, '../assets/main.js')).toBe(false);
    });

    it('allows . and ./ segments that stay within base', () => {
      expect(isPathSafe(RENDERER_DIST_DIR, './assets/main.js')).toBe(true);
      expect(isPathSafe(RENDERER_DIST_DIR, 'assets/../index.html')).toBe(true);
    });

    it('blocks null-byte injection', () => {
      expect(isPathSafe(RENDERER_DIST_DIR, 'assets/../../../etc/passwd\x00')).toBe(false);
    });
  });

  describe('setupAppProtocolHandler end-to-end (hostname + path safety)', () => {
    beforeEach(() => {
      // Clear any previously registered handlers
      protocolHandlers.clear();
      // Register the protocol handler
      setupAppProtocolHandler();
    });

    function getAppHandler(): ((request: { url: string }) => Response | Promise<Response>) | undefined {
      return protocolHandlers.get('app');
    }

    // MW-113 [review windows__crossfe 5]: red-first law pin. The handler used
    // to run fs.readFileSync/existsSync directly inside a protocol.handle
    // callback — synchronous disk I/O on the browser-process main loop, once
    // per asset/chunk/route on every cold boot. Electron awaits a Promise
    // return, so every answer must now arrive asynchronously.
    it('answers asynchronously — the handler never returns a settled Response (MW-113)', async () => {
      const handler = getAppHandler()!;
      expect(handler).toBeDefined();
      const pending = handler({ url: PROD_BOOT_URL });
      expect(typeof (pending as unknown as Promise<Response>).then).toBe('function');
      expect((await pending).status).toBe(200);
      // The refusal paths answer asynchronously too (no sync early-returns).
      const refused = handler({ url: 'app://-/etc/passwd' });
      expect(typeof (refused as unknown as Promise<Response>).then).toBe('function');
      expect((await refused).status).toBe(403);
    });

    it('returns 403 when hostname is not "-" (invalid app:// URL)', async () => {
      const handler = getAppHandler();
      expect(handler).toBeDefined();
      const response = await handler!({ url: 'app://example.com/app/servers' });
      expect(response.status).toBe(403);
    });

    it('serves index.html for SPA route (no file extension)', async () => {
      const handler = getAppHandler();
      expect(handler).toBeDefined();
      // dist/renderer/index.html should exist in the project
      const response = await handler!({ url: 'app://-/app/servers' });
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(text).toContain('<!DOCTYPE html>'); // index.html should be valid HTML
    });

    // S-win-009 (phlix-windows-008) pin flip: this pin used to DEMAND the
    // silent index.html 200 for a missing extension-bearing file — the exact
    // poisoned-module-script the finding indicts (a renamed chunk came back
    // as HTML, Vue mounted a null import, dead shell, no diagnostic). The
    // law is flipped: honest 404 for extension-bearing misses; the SPA
    // fallback survives exactly where the router needs it — extensionless.
    it('404s a missing file WITH an extension (windows-008 flip: no silent HTML)', async () => {
      const handler = getAppHandler();
      expect(handler).toBeDefined();
      const response = await handler!({ url: 'app://-/app/assets/nonexistent-file.js' });
      expect(response.status).toBe(404);
      expect(response.headers.get('Content-Type')).toContain('text/html');
    });

    it('keeps the index.html fallback for extensionless SPA routes (windows-008 rider)', async () => {
      const handler = getAppHandler();
      expect(handler).toBeDefined();
      const response = await handler!({ url: 'app://-/app/servers/deep/route' });
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(text).toContain('<!DOCTYPE html>');
    });

    it('serves actual file when it exists in renderer dist', async () => {
      // First ensure dist/renderer exists with expected structure
      const handler = getAppHandler();
      expect(handler).toBeDefined();

      // The test project should have dist/renderer/index.html
      // Request it via the app:// protocol
      const response = await handler!({ url: 'app://-/app/index.html' });
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(text).toContain('<!DOCTYPE html>');
    });

    // --- Production boot contract -------------------------------------------------
    // Defect (found by reviewer on 729a619's gate, empirically reproduced 2026-09-29
    // via headless xvfb boot on Electron 42): createWindow() booted
    // 'app://-/app' while the prefix gate demanded startsWith('/app/'), so the
    // pathname '/app' fell through to 403 'Forbidden' and EVERY production cold
    // boot rendered the error page. The smoke test missed it because it only
    // regex-matches window.url() against /^\/app/ — which an error page at the
    // same URL happily satisfies. These pins keep boot URL and handler in sync.

    it('PROD_BOOT_URL is the canonical trailing-slash form', () => {
      expect(PROD_BOOT_URL).toBe('app://-/app/');
    });

    it('serves 200 + index.html for the exact PROD_BOOT_URL the window loads (cold-boot pin)', async () => {
      const handler = getAppHandler();
      expect(handler).toBeDefined();
      const response = await handler!({ url: PROD_BOOT_URL });
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(text).toContain('<!DOCTYPE html>');
    });

    it('serves 200 + index.html for bare /app (no trailing slash) — SPA root like a real web server', async () => {
      const handler = getAppHandler();
      expect(handler).toBeDefined();
      // Also covers renderer reloads at router base: vue-router '/app' nav items
      // make window.location '/app', and a reload re-requests it through here.
      const response = await handler!({ url: 'app://-/app' });
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(text).toContain('<!DOCTYPE html>');
    });

    it('still 403s paths that merely share the /app letter prefix (no gate bleed)', async () => {
      const handler = getAppHandler();
      expect(handler).toBeDefined();
      expect((await handler!({ url: 'app://-/apple' })).status).toBe(403);
      expect((await handler!({ url: 'app://-/appsecret/main.js' })).status).toBe(403);
    });

    it('still 403s paths outside the /app SPA prefix (root, absolute escapes)', async () => {
      const handler = getAppHandler();
      expect(handler).toBeDefined();
      expect((await handler!({ url: 'app://-/' })).status).toBe(403);
      expect((await handler!({ url: 'app://-/etc/passwd' })).status).toBe(403);
    });
  });
});

// M11 (review crossfe #2) + m7(c) (review casualgamer #4): every app://
// response carries the framing CSP as a HEADER (frame-ancestors cannot ride
// the index.html <meta>), and refusal bodies are branded documents that
// reflect nothing of the requested path (M-WINDOWS-44 echo law).
describe('M11 frame-ancestors header + m7c branded refusal bodies', () => {
  beforeEach(() => {
    protocolHandlers.clear();
    setupAppProtocolHandler();
  });
  const handler = () => protocolHandlers.get('app') as (request: { url: string }) => Promise<Response>;

  it('the SPA document (boot URL) ships frame-ancestors none', async () => {
    const response = await handler()({ url: PROD_BOOT_URL });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
  });

  it('real asset responses carry it too (framing refusal is document-agnostic)', async () => {
    const response = await handler()({ url: 'app://-/app/index.html' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
  });

  // WIN-S9 (carry of WIN-40): content-hashed assets/ files are cache-forever
  // with an ETag from their bytes; the SPA document and non-assets/ files are
  // NOT (the document must always revalidate).
  it('WIN-40: assets/ files carry immutable Cache-Control and a byte-derived ETag', async () => {
    // The handler serves from src/renderer under vitest (no built assets/ dir
    // there), so feed the one assets/ read through a spy — the header logic
    // under test is the handler's, not the disk's.
    const bytes = Buffer.from('console.log("hashed-asset");');
    const realRead = fsPromises.readFile.bind(fsPromises);
    const readSpy = vi.spyOn(fsPromises, 'readFile').mockImplementation(((p: unknown, ...rest: unknown[]) =>
      String(p).replace(/\\/g, '/').endsWith('/assets/index-abc123.js')
        ? Promise.resolve(bytes)
        : (realRead as (...a: unknown[]) => Promise<unknown>)(p, ...rest)) as typeof fsPromises.readFile);
    try {
      const response = await handler()({ url: 'app://-/app/assets/index-abc123.js' });
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('application/javascript');
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
      expect(response.headers.get('ETag')).toBe(`"${createHash('sha1').update(bytes).digest('hex')}"`);
    } finally {
      readSpy.mockRestore();
    }
  });

  it('WIN-40: the SPA document never gets the immutable cache headers', async () => {
    const response = await handler()({ url: 'app://-/app/index.html' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBeNull();
    expect(response.headers.get('ETag')).toBeNull();
  });

  it('a wrong-host refusal is a branded HTML document, not bare text, and echoes nothing', async () => {
    const response = await handler()({ url: 'app://evil.example.com/app/secret-page' });
    expect(response.status).toBe(403);
    expect(response.headers.get('Content-Type')).toContain('text/html');
    expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
    const text = await response.text();
    expect(text).toContain('Phlix');
    expect(text).not.toContain('evil.example.com');
    expect(text).not.toContain('secret-page');
    expect(text).not.toMatch(/<script/i);
  });

  it('a traversal probe 403s with the same non-echoing body', async () => {
    const response = await handler()({ url: 'app://-/etc/passwd' });
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain('passwd');
  });

  it('appError is text/html + CSP for all three statuses', async () => {
    for (const status of [403, 404, 500] as const) {
      const response = appError(status);
      expect(response.status).toBe(status);
      expect(response.headers.get('Content-Type')).toContain('text/html');
      expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
    }
  });
});

// ---------------------------------------------------------------------------
// MW-124 [review windows__crossfe 1 — card w14/L4]: deep-route reload boot.
//
// Defect: vite built with base './', so index.html referenced ./assets/… .
// The handler serves that SAME index.html as the SPA fallback for any
// extensionless route, and at a 2+-segment route (e.g. app://-/app/player/3
// — what a reload at a deep route re-requests) './assets/main.js' resolves
// against the ROUTE, not /app/: /app/player/assets/main.js → ENOENT → the
// fallback hands index.html back as the answer to a <script type="module">
// fetch → Electron refuses a text/html module → the window is stranded on
// the boot splash forever. A one-segment route (/app/servers) coincidentally
// resolves './assets' → /app/assets, which is why cold boot and shallow
// reloads always worked and hid the class.
//
// Cure: base '/app/' — every emitted URL is origin-rooted, so resolution is
// route-depth-independent. Venue note that shapes these tests: under vitest
// RENDERER_DIST_DIR resolves __dirname-relative to src/renderer (in the real
// app it is dist/renderer), so a handler-driven probe sees the SOURCE doc
// here, not the build artifact. The BUILT-document law is therefore asserted
// directly against dist/renderer/index.html — CI's test job runs
// `npm run build` before `npm test`, so those bytes are the same artifacts
// production boots from. The static pins keep the config honest, and one
// dynamic pin keeps the served document's refs route-independent by property.
// ---------------------------------------------------------------------------
describe('MW-124 — deep-route reload keeps asset URLs origin-rooted', () => {
  const DEEP_ROUTE = 'app://-/app/player/3'; // 2-segment: './' refs break HERE

  beforeEach(() => {
    protocolHandlers.clear();
    setupAppProtocolHandler();
  });
  const handler = () => protocolHandlers.get('app') as (request: { url: string }) => Promise<Response>;

  function assetRefs(html: string): string[] {
    return [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((ref) => !ref.startsWith('data:'));
  }

  it('vite.config.mts pins base "/app/" (static pin)', () => {
    const config = readFileSync(path.join(PROJECT_ROOT, 'vite.config.mts'), 'utf8');
    expect(config).toMatch(/base:\s*'\/app\/'/);
  });

  it('the dev boot arm loads the /app/ entry so dev and prod share one route space (static pin)', () => {
    const source = readFileSync(path.join(PROJECT_ROOT, 'src', 'main', 'index.ts'), 'utf8');
    expect(source).toContain("loadURL('http://localhost:5173/app/')");
  });

  it('the BUILT document carries no route-relative asset refs (real artifact)', () => {
    // readFileSync on the artifact, not a handler probe: under vitest the
    // handler answers from src/renderer (see the venue note above), so only
    // this direct read observes what a production deep-route reload fetches.
    const built = readFileSync(path.join(PROJECT_ROOT, 'dist', 'renderer', 'index.html'), 'utf8');
    const refs = assetRefs(built);
    // Vacuous-pass guard: an html with no refs would silently satisfy the law.
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(
        ref.startsWith('/app/'),
        `relative ref "${ref}" re-resolves against the route on a deep reload (MW-124 boot-splash death)`
      ).toBe(true);
      // The resolution property itself, spelled out: from the deep route the
      // ref must still land on its true asset path.
      expect(new URL(ref, DEEP_ROUTE).pathname).toBe(ref);
    }
  });

  it('every ref in the BUILT document maps to a real non-HTML artifact on disk', () => {
    // The static half of "never the HTML fallback": a ref that points at a
    // missing file is what turns the ENOENT fallback into a poisoned module
    // script. Existence + a non-HTML extension is exactly the handler's
    // success condition; the handler's file-serving path itself is pinned by
    // the 'serves actual file' suite above.
    const built = readFileSync(path.join(PROJECT_ROOT, 'dist', 'renderer', 'index.html'), 'utf8');
    const refs = assetRefs(built).filter((ref) => ref.startsWith('/app/'));
    expect(refs.length, 'nothing to check — the rooted-refs law above already reddened').toBeGreaterThan(0);
    for (const ref of refs) {
      const onDisk = path.join(PROJECT_ROOT, 'dist', 'renderer', ref.slice('/app/'.length));
      expect(statSync(onDisk).isFile(), `${ref} names no artifact under dist/renderer`).toBe(true);
      expect(path.extname(onDisk), `${ref} would answer as HTML — a module script fed text/html`).not.toBe('.html');
    }
  });

  it('whatever document the handler serves on a deep route resolves its refs route-independently', async () => {
    // Property pin over the LIVE handler answer (source doc under vitest,
    // built doc in the app): no ref may resolve differently from the deep
    // route than from /app/ — that divergence IS the MW-124 class.
    const response = await handler()({ url: DEEP_ROUTE });
    expect(response.status).toBe(200);
    const refs = assetRefs(await response.text());
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(
        new URL(ref, DEEP_ROUTE).pathname,
        `ref "${ref}" resolves against the route, not the SPA root`
      ).toBe(new URL(ref, 'app://-/app/').pathname);
    }
  });

  // Fold-bank minor (w13L10 review #2): the MW-113 async law was pinned only
  // behaviorally (a returned-Promise probe); a future edit re-introducing
  // readFileSync inside the handler kept the pin green because every answer
  // still awaited. Mirror the repo's regex-pin style (see the boot-gate census
  // in tests/unit/main.test.ts): the HANDLER REGION itself must be sync-I/O-free.
  it('the handler region is sync-I/O-free by source law (MW-113 regex pin)', () => {
    const source = readFileSync(path.join(PROJECT_ROOT, 'src', 'main', 'index.ts'), 'utf8');
    const regionText = source.match(/protocol\.handle\('app',\s*async[\s\S]*?\n {2}\}\);/)?.[0];
    expect(regionText, 'the app:// handler region vanished — retire this pin deliberately').toBeDefined();
    // The law is about CODE: the region's own history comments name the
    // retired readFileSync/existsSync pair.
    const codeOnly = (regionText ?? '').replace(/^[ \t]*\/\/.*$/gm, '');
    expect(codeOnly).not.toMatch(/readFileSync|existsSync/);
    expect(codeOnly).toContain('await fs.promises.readFile');
  });
});

// ---------------------------------------------------------------------------
// S-windows-35 (phlix-windows-001 High / phlix-windows-053 Low): the APPX
// package must DECLARE phlix:// — AppxTarget emits uap:Protocol entries only
// from build.protocols, and under package identity the runtime HKCU
// registration in src/main/index.ts is virtualised and would register
// nothing. Also: the manifest must ship current version bounds and all seven
// locales instead of the 2016-era default + en-US-only resources.
// ---------------------------------------------------------------------------
describe('S-windows-35 — APPX protocol declaration + manifest currency (phlix-windows-001/053)', () => {
  const pkg = JSON.parse(readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
  const scheme = JSON.parse(
    readFileSync(path.join(PROJECT_ROOT, 'node_modules', 'app-builder-lib', 'scheme.json'), 'utf8')
  );
  const appx: Record<string, unknown> = pkg.build.appx;

  it('build.protocols declares the Phlix display name and the phlix scheme', () => {
    // This is the ONLY input AppxTarget uses to emit <uap:Protocol> entries.
    expect(pkg.build.protocols).toEqual([{ name: 'Phlix', schemes: ['phlix'] }]);
  });

  it('replicating the AppxTarget emission loop yields the phlix uap:Protocol entry', () => {
    // Mirrors app-builder-lib AppxTarget.js: uriSchemes =
    // asArray(config.protocols).concat(asArray(platformSpecific.protocols)),
    // per protocol x per scheme → <uap:Extension Category="windows.protocol">
    // <uap:Protocol Name="${scheme}"><uap:DisplayName>${name}</...>
    const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v ? [v] : []);
    const configs = [pkg.build, pkg.build.appx ?? {}];
    const fragments: string[] = [];
    for (const config of configs) {
      for (const protocol of asArray(config.protocols) as Array<{ name: string; schemes: string[] }>) {
        for (const uriScheme of protocol.schemes) {
          fragments.push(
            `<uap:Extension Category="windows.protocol"><uap:Protocol Name="${uriScheme}">` +
              `<uap:DisplayName>${protocol.name}</uap:DisplayName></uap:Protocol></uap:Extension>`
          );
        }
      }
    }
    expect(fragments).toEqual([
      '<uap:Extension Category="windows.protocol"><uap:Protocol Name="phlix">' +
        '<uap:DisplayName>Phlix</uap:DisplayName></uap:Protocol></uap:Extension>'
    ]);
  });

  it('every key used is schema-clean against the installed app-builder-lib scheme.json', () => {
    // The build object is validated with additionalProperties:false — one
    // unknown key is a hard InvalidConfigurationError on the packaging leg.
    expect(scheme.additionalProperties).toBe(false);
    expect(scheme.properties.protocols).toBeDefined();
    expect(scheme.properties.appx).toBeDefined();

    const protocolDef = scheme.definitions.Protocol;
    expect(protocolDef.additionalProperties).toBe(false);
    const protocolAllowed = new Set(Object.keys(protocolDef.properties));
    for (const entry of pkg.build.protocols) {
      for (const key of Object.keys(entry)) {
        expect(protocolAllowed.has(key), `Protocol key "${key}" is not in the schema`).toBe(true);
      }
    }

    const appxDef = scheme.definitions.AppXOptions;
    expect(appxDef.additionalProperties).toBe(false);
    const appxAllowed = new Set(Object.keys(appxDef.properties));
    for (const key of Object.keys(appx)) {
      expect(appxAllowed.has(key), `AppXOptions key "${key}" is not in the schema`).toBe(true);
    }
    // The plan prose loosely said "min/maxVersionTested"; AppXOptions has no
    // minVersionTested — that spelling would hard-fail every electron-builder
    // run. The schema-correct pair is minVersion + maxVersionTested.
    expect(Object.keys(appx)).not.toContain('minVersionTested');
    expect(appxAllowed.has('minVersion')).toBe(true);
    expect(appxAllowed.has('maxVersionTested')).toBe(true);
    expect(appxAllowed.has('languages')).toBe(true);
  });

  it('version bounds are current four-part windows versions, not the 2016 default', () => {
    const quad = /^\d+\.\d+\.\d+\.\d+$/;
    expect(appx.minVersion).toMatch(quad);
    expect(appx.maxVersionTested).toMatch(quad);
    // electron-builder's arch-specific default this replaces (x64 leg):
    expect(appx.maxVersionTested).not.toBe('10.0.14316.0');
    const parts = (v: string) => v.split('.').map(Number);
    const min = parts(appx.minVersion as string);
    const max = parts(appx.maxVersionTested as string);
    for (let i = 0; i < 4; i++) {
      expect(max[i]).toBeGreaterThanOrEqual(min[i]);
      if (max[i] > min[i]) break;
    }
    // 19041 = Windows 10 2004 family (floor for Electron 45 support),
    // 26200 = Windows 11 25H2 — the current shipping SDK line (S-win-033 /
    // windows-049 bump from the 24H2-era 26100).
    expect(min[2]).toBe(19041);
    expect(max[2]).toBe(26200);
  });

  it('appx.languages covers the seven shipped locales with en-US first (default)', () => {
    const languages = appx.languages as string[];
    expect(languages).toHaveLength(7);
    // First entry is the package default language (AppxTarget convention).
    expect(languages[0]).toBe('en-US');
    // 1:1 against the shipped catalogs: src/main/i18n/locales/*.ts + built-in en.
    const localeDir = path.join(PROJECT_ROOT, 'src', 'main', 'i18n', 'locales');
    const shipped = ['en', ...readdirSync(localeDir).filter((f) => f.endsWith('.ts')).map((f) => f.replace(/\.ts$/, ''))];
    expect(shipped.sort()).toEqual(['de', 'en', 'es', 'fr', 'it', 'ja', 'pt_BR']);
    const toBcp47: Record<string, string> = {
      en: 'en-US', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', it: 'it-IT', ja: 'ja-JP', pt_BR: 'pt-BR'
    };
    expect([...languages].sort()).toEqual(shipped.map((l) => toBcp47[l]).sort());
    for (const tag of languages) {
      expect(tag).toMatch(/^[a-z]{2,3}(-[A-Z][a-z]{3})?-[A-Z]{2}$/);
    }
  });

  it('hasMsixPackageIdentity is the anchored package-root rule (windows-074)', () => {
    // TRUE arms — WindowsApps as a DIRECT child of the volume root (relocated
    // PackagesRoot) or of that volume's Program Files (the default root):
    expect(
      hasMsixPackageIdentity('C:\\Program Files\\WindowsApps\\Phlix_1.0.0.0_x64__wsn72xd8v9yp2\\phlix-windows.exe')
    ).toBe(true);
    expect(
      hasMsixPackageIdentity('D:\\WindowsApps\\Phlix_1.0.0.0_x64__wsn72xd8v9yp2\\phlix-windows.exe')
    ).toBe(true);
    expect(
      hasMsixPackageIdentity('c:\\program files\\windowsapps\\phlix_1.0.0.0_x64__dev\\phlix.exe')
    ).toBe(true);
    // FALSE arms — coincidental WindowsApps segments deeper in a path: the
    // windows-074 silent deep-link loss (an NSIS install under a user-chosen
    // directory that merely contains such a segment) — and ordinary installs:
    expect(
      hasMsixPackageIdentity('C:\\Users\\dev\\Downloads\\WindowsApps\\Phlix\\phlix-windows.exe')
    ).toBe(false);
    expect(hasMsixPackageIdentity('D:\\backup\\WindowsApps\\phlix.exe')).toBe(false);
    // NSIS per-user / custom-directory installs keep the runtime HKCU arm:
    expect(hasMsixPackageIdentity('C:\\Program Files\\Phlix\\phlix-windows.exe')).toBe(false);
    expect(hasMsixPackageIdentity('C:\\Users\\dev\\AppData\\Local\\Programs\\Phlix\\Phlix.exe')).toBe(false);
    // A sibling segment that only starts with the name is not the segment:
    expect(hasMsixPackageIdentity('C:\\Program Files\\WindowsAppsExtra\\phlix.exe')).toBe(false);
    expect(hasMsixPackageIdentity('/opt/Phlix/phlix')).toBe(false);
  });

  it('the hasMsixPackageIdentity docblock states the real anchored rule (windows-051)', () => {
    const source = readFileSync(path.join(PROJECT_ROOT, 'src', 'main', 'index.ts'), 'utf8');
    const fnAt = source.indexOf('export function hasMsixPackageIdentity');
    expect(fnAt).toBeGreaterThan(-1);
    const docblock = source.slice(source.lastIndexOf('/**', fnAt), fnAt);
    const body = source.slice(fnAt, fnAt + 300);
    // Code: anchored at the drive root — the old drive-agnostic substring
    // test is gone (windows-074).
    expect(body).toContain('return /^[A-Za-z]:');
    expect(body).not.toContain('[\\\\/]WindowsApps[\\\\/]/i');
    // Doc: names the anchor rule. Neither the old over-narrow claim
    // ("%ProgramFiles% ... always") nor the over-broad "any path containing
    // a WindowsApps segment" phrasing may survive (windows-051).
    expect(docblock).toContain('direct child of the volume root');
    expect(docblock).not.toMatch(/always live under/);
    expect(docblock).not.toContain('any path containing a WindowsApps segment');
  });

  it('NSIS preUninstall wires the phlix:// cleanup hook (windows-071)', () => {
    // electron-builder has no `preUninstall` option — the uninstall hook is
    // the custom include (default build/installer.nsh) defining customUnInstall.
    expect(pkg.build.nsis.include).toBe('build/installer.nsh');
    const nsh = readFileSync(path.join(PROJECT_ROOT, 'build', 'installer.nsh'), 'utf8');
    expect(nsh).toMatch(/!macro customUnInstall/);
    expect(nsh).toContain('--unregister-protocol');
    expect(nsh).toMatch(/ExecWait '"\$INSTDIR/);
    // Schema law: every build.nsis key must exist in NsisOptions — the
    // scheme's additionalProperties:false turns an invented key into a hard
    // InvalidConfigurationError on the packaging leg.
    const nsisDef = scheme.definitions.NsisOptions;
    expect(nsisDef.additionalProperties).toBe(false);
    for (const key of Object.keys(pkg.build.nsis)) {
      expect(
        Object.keys(nsisDef.properties).includes(key),
        `NSIS key "${key}" is not in the schema`
      ).toBe(true);
    }
  });

  it('the --unregister-protocol boot arm removes the client before lock and ready (windows-071)', () => {
    const source = readFileSync(path.join(PROJECT_ROOT, 'src', 'main', 'index.ts'), 'utf8');
    const armAt = source.indexOf("'--unregister-protocol'");
    expect(armAt).toBeGreaterThan(-1);
    const arm = source.slice(armAt, armAt + 500);
    expect(arm).toContain("app.removeAsDefaultProtocolClient('phlix')");
    expect(arm).toContain('app.exit(0)');
    // The arm must precede the single-instance lock: the uninstall-time run
    // must neither hand off to, nor be blocked by, a live instance…
    expect(source.indexOf('app.requestSingleInstanceLock()')).toBeGreaterThan(armAt);
    // …and precede the whenReady boot whose setAsDefaultProtocolClient would
    // re-register the very class being removed.
    expect(source.indexOf('app.whenReady().then')).toBeGreaterThan(armAt);
  });

  it('protocol-activation argv shapes all deliver the URI to extractDeepLinkUrl', () => {
    // Desktop-bridge activation on the APPX path launches the packaged exe
    // with the URI among the command-line arguments — the every-entry scan
    // (never a fixed slot) covers the varying index.
    expect(
      extractDeepLinkUrl([
        'C:\\Program Files\\WindowsApps\\Phlix_1.0.0.0_x64__wsn72xd8v9yp2\\phlix-windows.exe',
        '-ServerId=Phlix_100.0.0.0_x64__wsn72xd8v9yp2!App',
        'phlix://media/011ac181'
      ])
    ).toBe('phlix://media/011ac181');
    expect(extractDeepLinkUrl(['phlix-windows.exe', '-ExecutionMode=active', 'phlix://play/ep-7'])).toBe(
      'phlix://play/ep-7'
    );
    // Case-folded scheme from hand-typed links normalizes; tail stays verbatim.
    expect(extractDeepLinkUrl(['exe', 'PHLIX://media/x'])).toBe('phlix://media/x');
    expect(extractDeepLinkUrl(['C:\\Program Files\\WindowsApps\\Phlix\\phlix-windows.exe', '--flag'])).toBeNull();
  });

  it('the HKCU registration is gated behind the package-identity check (source law)', () => {
    // The runtime registration must skip under package identity but keep its
    // m16 packaged-only gate and the real call for the NSIS path.
    const source = readFileSync(path.join(PROJECT_ROOT, 'src', 'main', 'index.ts'), 'utf8');
    const region = source.slice(source.indexOf('function setAsDefaultProtocolClient'), source.indexOf('function setAsDefaultProtocolClient') + 1800);
    expect(region).toContain('if (!app.isPackaged)');
    expect(region).toContain('if (hasMsixPackageIdentity())');
    expect(region.indexOf('hasMsixPackageIdentity()')).toBeLessThan(
      region.indexOf("app.setAsDefaultProtocolClient('phlix'")
    );
    expect(region).toContain("log.info('[deep-link] phlix:// HKCU registration skipped — APPX package identity (S-windows-35)')");
    // windows-071: the argv pass-through is the PLAIN exec path — Electron
    // quotes it itself; the hand-quoted [`"${process.execPath}"`] form left
    // quoted residue in the HKCU command value.
    expect(region).toContain('app.setAsDefaultProtocolClient(\'phlix\', process.execPath, [process.execPath])');
    expect(region).not.toContain('[`"${process.execPath}"`]');
  });
});
