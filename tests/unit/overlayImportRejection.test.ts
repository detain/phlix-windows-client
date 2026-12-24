// @vitest-environment jsdom
// S-win-046 (finding windows-067): boot()'s dynamic `import('./overlay')`
// discarded its verdict, so a chunk-load failure (missing/renamed chunk,
// broken deploy) left the player surfaces unmounted with no log line and
// nothing on screen. The cure attaches a .catch that logs AND surfaces the
// visible boot-error path (renderBootFailure — explanation + Retry).
//
// This is its own file because vitest caches a resolved mock per file: the
// rejection has to be the ONLY shape the overlay mock can take here, which
// is exactly what a dead chunk looks like from boot()'s side.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import log from 'electron-log';

vi.mock('@phlix/ui/style.css', () => ({}));
vi.mock('@phlix/ui/fonts.css', () => ({}));

const CHUNK_LOAD_ERROR = new Error('chunk load failed');
vi.mock('@/overlay', () => Promise.reject(CHUNK_LOAD_ERROR));

const mountSpy = vi.fn();
const fakeApp = { mount: mountSpy };
const createPhlixApp = vi.fn(() => fakeApp);
const PageStub = { template: '<div />' };
vi.mock('@phlix/ui', () => ({
  createPhlixApp: createPhlixApp as never,
  buildAdminRoutes: () => [],
  buildHubAdminRoutes: () => [],
  LibraryScanPage: PageStub,
  MyServersPage: PageStub,
  FederationPage: PageStub,
  ManageSharesPage: PageStub,
  SharedWithMePage: PageStub,
  InviteLinksPage: PageStub,
  AcceptInvitePage: PageStub,
  FederationSharesPage: PageStub,
  ServerDetailPage: PageStub,
  usePlayerStore: vi.fn(() => ({}))
}));
vi.mock('@phlix/contracts', () => ({
  buildPhlixHeaders: vi.fn(() => ({ 'X-Phlix-Device-ID': 'dev', 'X-Phlix-Device-Type': 'windows' }))
}));
const installElectronBridge = vi.fn(() => () => {});
vi.mock('@/electronBridge', () => ({ installElectronBridge: installElectronBridge as never }));

function bootableApi() {
  return {
    hubGetConfig: vi.fn(async () => ({ hubUrl: '', activeServerId: null, connectionMode: 'direct' })),
    getDeviceId: vi.fn(async () => 'device-overlay-reject'),
    getServerUrl: vi.fn(async () => 'http://srv.example:8096'),
    checkServerVersion: vi.fn(async () => ({ compatible: true, serverVersion: '2.0.0', minimumVersion: '1.1.0' })),
    setServerUrl: vi.fn(async () => {})
  };
}

describe('S-win-046 (windows-067): a failed overlay chunk-load surfaces', () => {
  beforeEach(() => {
    vi.resetModules();
    createPhlixApp.mockClear().mockReturnValue(fakeApp as never);
    mountSpy.mockClear();
    installElectronBridge.mockClear().mockReturnValue((() => {}) as never);
    document.getElementById('boot-failure')?.remove();
  });
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    document.getElementById('boot-failure')?.remove();
  });

  it('logs the rejection and renders the boot-failure panel with a Retry', async () => {
    const errorSpy = vi.spyOn(log, 'error').mockImplementation(() => {});
    (globalThis as unknown as { window: { electronAPI: unknown } }).window = {
      electronAPI: bootableApi()
    };
    try {
      const mod = await import('@/main');
      await mod.boot();
      // The import rejection lands after boot() resolves — poll for the panel.
      await vi.waitFor(() => expect(document.getElementById('boot-failure')).not.toBeNull());
      expect(errorSpy).toHaveBeenCalledWith('[Boot] overlay import failed:', expect.any(Error));
      // vitest wraps a rejecting mock factory (planted error in `.cause`);
      // a production chunk error arrives bare. The planted rejection must be
      // in the logged chain either way.
      const logged = errorSpy.mock.calls.find((c) => c[0] === '[Boot] overlay import failed:')?.[1] as
        (Error & { cause?: Error }) | undefined;
      const chain = [logged?.message, logged?.cause?.message].filter(Boolean).join('\n');
      expect(chain).toContain('chunk load failed');
      // The visible path is an interactive panel, not a dead screen.
      expect(document.querySelector('#boot-failure button')).not.toBeNull();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
