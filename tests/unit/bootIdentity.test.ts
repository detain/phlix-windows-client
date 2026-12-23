/**
 * Boot device-identity spec (S-win-051 / finding windows-073).
 *
 * Guards the defect: the renderer used to hardcode the Windows identity
 * (deviceName 'Phlix for Windows', deviceType 'windows') into
 * buildPhlixHeaders, so a Linux dev/CI boot registered a MISLABELED device
 * row on the server. The identity is now derived from process.platform at
 * boot — read in the preload (a sandboxed renderer has no `process`) and
 * consumed through window.electronAPI.platform.
 *
 * Pins, both directions:
 *  - the pure deviceIdentity() mapping (win32 keeps the historical pair
 *    byte-for-byte; the Linux leg reports its real platform), and
 *  - the server-registry payload: what boot() hands buildPhlixHeaders on a
 *    win32 bridge and on a linux bridge.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// --- Module mocks (same harness shape as tests/unit/main.test.ts) ----------
vi.mock('@phlix/ui/style.css', () => ({}));
vi.mock('@phlix/ui/fonts.css', () => ({}));

const fakeApp = { mount: vi.fn(), unmount: vi.fn() };
const createPhlixApp = vi.fn(() => fakeApp);
const PageStub = { template: '<div />' };
vi.mock('@phlix/ui', () => ({
  createPhlixApp: createPhlixApp as any,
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

const FAKE_HEADERS = { 'X-Phlix-Device-ID': 'dev' };
const buildPhlixHeaders = vi.fn(() => FAKE_HEADERS);
vi.mock('@phlix/contracts', () => ({
  buildPhlixHeaders: buildPhlixHeaders as any
}));

vi.mock('@/electronBridge', () => ({ installElectronBridge: vi.fn(() => () => {}) }));
vi.mock('@/overlay', () => ({ remount: vi.fn() }));

type WindowLike = { electronAPI?: unknown };
const getWindow = () => globalThis as unknown as { window: WindowLike };

function setElectronApi(api: unknown): void {
  getWindow().window = { electronAPI: api } as WindowLike;
}

/** A minimal direct-mode bridge; `platform` models the preload stamp. */
function bridgeFor(platform: string | undefined) {
  return {
    ...(platform === undefined ? {} : { platform }),
    hubGetConfig: vi.fn(async () => ({ hubUrl: null, activeServerId: null, connectionMode: 'direct' })),
    getDeviceId: vi.fn(async () => 'device-identity-test'),
    getServerUrl: vi.fn(async () => 'http://my-server:8096'),
    checkServerVersion: vi.fn(async () => ({
      compatible: true,
      serverVersion: '2.0.0',
      minimumVersion: '1.1.0'
    }))
  };
}

describe('deviceIdentity (pure mapping, windows-073)', () => {
  // Imported lazily so the module-level mock surface above is installed first.
  const load = async () => import('@/main');

  it('win32 keeps the historical packaged pair byte-for-byte', async () => {
    const { deviceIdentity } = await load();
    expect(deviceIdentity('win32')).toEqual({
      deviceName: 'Phlix for Windows',
      deviceType: 'windows'
    });
  });

  it('linux reports its real platform (the dev-leg mislabel is the finding)', async () => {
    const { deviceIdentity } = await load();
    expect(deviceIdentity('linux')).toEqual({
      deviceName: 'Phlix for Linux',
      deviceType: 'linux'
    });
  });

  it('an absent platform (bridge-less boot) keeps the packaged Windows posture', async () => {
    const { deviceIdentity } = await load();
    expect(deviceIdentity(undefined)).toEqual({
      deviceName: 'Phlix for Windows',
      deviceType: 'windows'
    });
  });
});

describe('boot() server-registry payload pins both shapes', () => {
  beforeEach(() => {
    vi.resetModules();
    createPhlixApp.mockClear().mockReturnValue(fakeApp);
    buildPhlixHeaders.mockClear().mockReturnValue(FAKE_HEADERS);
  });

  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  it('packaged Windows bridge -> "Phlix for Windows"/"windows"', async () => {
    setElectronApi(bridgeFor('win32'));
    const mod = await import('@/main');
    await mod.boot();
    expect(buildPhlixHeaders).toHaveBeenCalledWith({
      deviceId: 'device-identity-test',
      deviceName: 'Phlix for Windows',
      deviceType: 'windows'
    });
  });

  it('Linux dev-leg bridge -> "Phlix for Linux"/"linux" (no mislabeled registry row)', async () => {
    setElectronApi(bridgeFor('linux'));
    const mod = await import('@/main');
    await mod.boot();
    expect(buildPhlixHeaders).toHaveBeenCalledWith({
      deviceId: 'device-identity-test',
      deviceName: 'Phlix for Linux',
      deviceType: 'linux'
    });
  });
});
