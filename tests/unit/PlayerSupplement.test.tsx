// @vitest-environment jsdom
/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, VueWrapper } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import { createRouter, createMemoryHistory } from 'vue-router';
import type { RouteLocationNormalized } from 'vue-router';
import PlayerSupplement from '@/components/PlayerSupplement';
import { setOverlayShared } from '@/overlayShared';

// electron-log is module-mocked repo-style (same posture as
// tests/unit/PiPButton.test.tsx) so the real PiPButton's rejection-path logs
// never reach a transport here.
vi.mock('electron-log', () => ({
  default: {
    initialize: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// S-win-013 r1 cure: this suite no longer mocks PiPButton. The r1 major
// finding proved the bare mock certified a contract the production tree could
// not execute (the real component gates its own render on pipSupported). The
// REAL PiPButton mounts here, so the vendored @phlix/ui player store it
// consumes is mocked the same reactive way tests/unit/PiPButton.test.tsx
// mocks it — `current`/`playing` are the fields the auto-arm machinery reads
// (pin #v1.1.1, dist/stores/usePlayerStore.d.ts).
type MockMediaItem = { id: string; name: string; type: 'movie'; poster_url: string | null };
const mockPlayer = reactive({
  current: null as MockMediaItem | null,
  playing: false,
  position: 0,
  duration: 0
});

vi.mock('@phlix/ui', () => ({
  usePlayerStore: vi.fn(() => mockPlayer)
}));

vi.mock('@/components/SleepTimer', () => ({ default: { template: '<div class="sleep-timer-mock" />' } }));

// Callback storage for afterEach
const afterEachCallbacks: Array<(to: RouteLocationNormalized) => void> = [];
const unregisterMock = vi.fn(() => {});

const mockRouter = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/app/player/:id', name: 'player', component: { template: '<div>Player</div>' } },
    // Non-player routes - renders nothing (active will be false since no :id param)
    { path: '/app/servers', component: { template: '<div>Servers</div>' } },
    // Non-player route that ALSO carries an :id param (WIN-36 regression row)
    { path: '/app/media/:id', name: 'media', component: { template: '<div>Media</div>' } },
    { path: '/', component: { template: '<div>Root</div>' } }
  ]
});

// Wrap afterEach to capture callbacks and return unregisterMock for cleanup verification
mockRouter.afterEach = ((cb: (to: RouteLocationNormalized) => void) => {
  afterEachCallbacks.push(cb);
  return unregisterMock;
}) as any;

describe('PlayerSupplement', () => {
  let setIntervalSpy: any;

  beforeEach(async () => {
    afterEachCallbacks.length = 0;
    unregisterMock.mockClear().mockReturnValue(undefined);
    // The real PiPButton watches the module-level store mock — quiesce it so
    // one test's media session cannot leak auto-arm behaviour into the next.
    mockPlayer.current = null;
    mockPlayer.playing = false;
    localStorage.clear();
    // Reset router to root to ensure clean state
    await mockRouter.push('/');
    // Spy on setInterval to verify it's never called
    setIntervalSpy = vi.spyOn(global, 'setInterval').mockImplementation(() => 1 as any);
    // Hand the router to the component via overlayShared
    setOverlayShared({ router: mockRouter as any });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not call setInterval', () => {
    // The component must not poll — verify setInterval was never called
    expect(setIntervalSpy).not.toHaveBeenCalled();
  });

  it('renders null when player is not active (no route params)', async () => {
    // Navigate to a non-player route
    mockRouter.push('/app/servers');
    await mockRouter.isReady();

    const wrapper = mount(PlayerSupplement, {
      global: {
        stubs: { teleport: true },
        plugins: [mockRouter]
      }
    });

    // When not active, component returns null which renders as empty in Vue 3
    expect(wrapper.html()).toBe('');
  });

  it('renders player overlays when player is active (has route params)', async () => {
    // Navigate to player route and wait for navigation to complete
    await mockRouter.push('/app/player/123');
    await nextTick();

    const wrapper = mount(PlayerSupplement, {
      global: {
        stubs: { teleport: true },
        plugins: [mockRouter]
      }
    });
    await nextTick();

    // S-win-013 r1 cure: the panel is a HEADLESS behaviour mount — the
    // vendored player owns the visible controls on every runtime. jsdom
    // reports no PiP support and there is no media session, so the REAL
    // PiPButton (no longer mocked — r1 major) renders null inside the
    // hidden wrapper; the local SleepTimer never renders (the vendored one
    // always does).
    expect(wrapper.find('.sleep-timer-mock').exists()).toBe(false);
    expect(wrapper.find('button.pip-button').exists()).toBe(false);
    expect((wrapper.find('div').element as HTMLElement).style.display).toBe('none');
  });

  it('reacts to navigation synchronously with no timer', async () => {
    // Reset router to root to ensure clean state before starting
    await mockRouter.push('/');
    await mockRouter.isReady();

    // Now start on non-player route
    mockRouter.push('/app/servers');
    await mockRouter.isReady();

    const wrapper = mount(PlayerSupplement, {
      global: {
        stubs: { teleport: true },
        plugins: [mockRouter]
      }
    });
    expect(wrapper.html()).toBe('');

    // Simulate navigation to player route - afterEach fires synchronously during push
    await mockRouter.push('/app/player/456');
    await mockRouter.isReady();

    // Trigger the stored callback to simulate afterEach invocation
    const toRoute = { name: 'player', params: { id: '456' } } as any;
    afterEachCallbacks.forEach((cb) => cb(toRoute));
    await nextTick();

    // Overlay should appear immediately without any timer delay
    // (S-win-013 r1: the panel mounts headless — the hidden wrapper div is
    // the mount; the vendored controls are the only visible set).
    expect(wrapper.find('div').exists()).toBe(true);
    expect(setIntervalSpy).not.toHaveBeenCalled();
  });

  it('removes the router hook on unmount', async () => {
    mockRouter.push('/app/player/123');
    await mockRouter.isReady();

    const wrapper = mount(PlayerSupplement, {
      global: {
        stubs: { teleport: true },
        plugins: [mockRouter]
      }
    });

    // Manually trigger unmount since test-utils doesn't call onUnmounted automatically
    (wrapper as VueWrapper<ComponentPublicInstance>).unmount();

    // The unregister function from afterEach should have been called
    expect(unregisterMock).toHaveBeenCalledTimes(1);
  });

  it('does not crash and renders nothing when the overlayShared router is absent', async () => {
    // Simulates running outside the Electron shell — e.g. plain browser dev context
    // where boot() never runs and the overlayShared router is never set.
    // When getPhlixRouter() returns undefined, afterEach is skipped (router?.afterEach
    // short-circuits) and unregisterRouter falls back to a no-op, so unmount is safe.
    setOverlayShared({});

    const wrapper = mount(PlayerSupplement, {
      global: {
        stubs: { teleport: true },
        plugins: [mockRouter]
      }
    });

    // Should render nothing — active is false (route has no :id param on /app/servers)
    expect(wrapper.html()).toBe('');
    // Must not have fallen back to setInterval polling
    expect(setIntervalSpy).not.toHaveBeenCalled();
  });

  // WIN-36: gate on the route NAME, never params.id.
  it('stays hidden on a non-player route that carries an :id param', async () => {
    await mockRouter.push('/app/media/77');
    const wrapper = mount(PlayerSupplement, { global: { stubs: { teleport: true }, plugins: [mockRouter] } });
    expect(wrapper.html()).toBe('');
    // ...and an afterEach to such a route does not flip it on
    afterEachCallbacks.forEach((cb) => cb({ name: 'media', params: { id: '9' } } as any));
    await nextTick();
    expect(wrapper.html()).toBe('');
  });

  // WIN-6: boot parked on /player/:id fires no afterEach — active is seeded synchronously.
  it('is active on the FIRST render when the router is already parked on the player route', async () => {
    await mockRouter.push('/app/player/321');
    const wrapper = mount(PlayerSupplement, { global: { stubs: { teleport: true }, plugins: [mockRouter] } });
    // no nextTick, no afterEach callback fired
    // (S-win-013 r1: the headless wrapper mounts on the first render).
    expect(wrapper.find('div').exists()).toBe(true);
  });

  it('WIN-51: fades after 3s pointer idle, reveals on move, focus summons', async () => {
    vi.useFakeTimers();
    try {
      await mockRouter.push('/app/player/1');
      const wrapper = mount(PlayerSupplement, {
        global: { stubs: { teleport: true }, plugins: [mockRouter] },
        attachTo: document.body
      });
      const col = () => wrapper.find('div').element as HTMLElement;
      expect(col().style.opacity).toBe('1');
      vi.advanceTimersByTime(3100);
      await nextTick();
      expect(col().style.opacity).toBe('0');
      window.dispatchEvent(new Event('pointermove'));
      await nextTick();
      expect(col().style.opacity).toBe('1');
      vi.advanceTimersByTime(3100);
      await nextTick();
      expect(col().style.opacity).toBe('0');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
      await nextTick();
      expect(col().style.opacity).toBe('1');
      // Keyboard focus (:focus-visible) holds the column up indefinitely.
      const colEl = col(); // VTU find() itself calls element.matches — hold the node before spying
      const matchesSpy = vi.spyOn(colEl, 'matches').mockImplementation((sel: string) => sel === ':focus-visible');
      colEl.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      vi.advanceTimersByTime(10000);
      await nextTick();
      expect(colEl.style.opacity).toBe('1');
      matchesSpy.mockRestore();
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  // S-win-013 (r1 cure): reconcile the local SleepTimer/PiP overlays with
  // the vendored player's OWN controls. Evidence, @phlix/ui v1.1.1
  // dist/PlayerPage-CruPMnW3.js: the vendored SleepTimer renders
  // UNCONDITIONALLY inside .player__controls (:3325) and the vendored PiP
  // toggle renders iff document.pictureInPictureEnabled === true (:3360,
  // seeded :3049) — the same support predicate the local PiPButton uses to
  // gate its own button (PiPButton.tsx isActive/pipSupported), so the local
  // button could only ever duplicate the vendored toggle (PiP-capable) or
  // render nothing (PiP-less). The r1 critical found the r0 panel-level
  // early-return retiring the auto-PiP BEHAVIOUR on every PiP-capable
  // runtime; the r1 major found the "PiP-less fallback" provably vacuous
  // and the gate suite blind because PiPButton was mocked. Contract now:
  // the vendored set is the ONLY visible control set, and PiPButton stays
  // mounted HEADLESS on the player route so the S-win-010/011 law — read
  // the saved opt-in, re-arm on availability, fulfil-or-clear on teardown —
  // keeps running. These tests mount the REAL PiPButton and are red-first
  // against 2b524d2.
  describe('S-win-013 vendored sleep/PiP reconciliation gate (r1 cure)', () => {
    const STORAGE_KEY = 'phlix-pip-enabled';
    let querySpy: ReturnType<typeof vi.spyOn> | undefined;

    const setPiPSupported = (supported: boolean) => {
      Object.defineProperty(document, 'pictureInPictureEnabled', {
        value: supported,
        configurable: true
      });
    };
    const setPiPElement = (el: unknown) => {
      Object.defineProperty(document, 'pictureInPictureElement', {
        value: el,
        writable: true,
        configurable: true
      });
    };

    /** A jsdom <video> with the browser entry point the component calls. */
    function makeVideo(): HTMLVideoElement & { requestPictureInPicture: ReturnType<typeof vi.fn> } {
      const v = document.createElement('video') as HTMLVideoElement & {
        requestPictureInPicture: ReturnType<typeof vi.fn>;
      };
      Object.defineProperty(v, 'readyState', { value: 4, configurable: true });
      v.requestPictureInPicture = vi.fn().mockResolvedValue({} as PictureInPictureWindow);
      return v;
    }

    afterEach(() => {
      querySpy?.mockRestore();
      querySpy = undefined;
      delete (document as Document & { pictureInPictureEnabled?: unknown }).pictureInPictureEnabled;
      setPiPElement(null);
      mockPlayer.current = null;
      mockPlayer.playing = false;
      localStorage.clear();
    });

    it('gates the local SleepTimer off on the player route (the vendored one always renders)', async () => {
      await mockRouter.push('/app/player/123');
      const wrapper = mount(PlayerSupplement, {
        global: { stubs: { teleport: true }, plugins: [mockRouter] }
      });
      await nextTick();
      expect(wrapper.find('.sleep-timer-mock').exists()).toBe(false);
      wrapper.unmount();
    });

    it('r1 critical: keeps the auto-PiP watcher mounted where the vendored PiP renders', async () => {
      // Red-first at 2b524d2: there the panel early-returned null on any
      // PiP-capable runtime, so PiPButton's setup never ran and the saved
      // opt-in sat unfulfilled — auto-PiP was retired everywhere it works.
      setPiPSupported(true);
      setPiPElement(null);
      localStorage.setItem(STORAGE_KEY, 'true');
      const video = makeVideo();
      querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
      mockPlayer.playing = true;
      mockPlayer.current = { id: 'pip-arm', name: 'pip-arm', type: 'movie', poster_url: null };
      await mockRouter.push('/app/player/123');

      const wrapper = mount(PlayerSupplement, {
        global: { stubs: { teleport: true }, plugins: [mockRouter] }
      });
      await flushPromises();

      expect(
        video.requestPictureInPicture,
        'r1 critical: the vendored toggle owns the screen, but the persisted opt-in must still be fulfilled — the watcher stays mounted'
      ).toHaveBeenCalledTimes(1);

      wrapper.unmount();
    });

    it('r1 critical: a stale opt-in is read and cleared on teardown, never orphaned (windows-010 law)', async () => {
      // Red-first at 2b524d2: with the panel returning null on PiP-capable
      // runtimes, a `phlix-pip-enabled` row saved by a pre-change session
      // was never read, never fulfilled and never cleared.
      setPiPSupported(true);
      setPiPElement(null);
      localStorage.setItem(STORAGE_KEY, 'true');
      querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(null);
      await mockRouter.push('/app/player/123');

      const wrapper = mount(PlayerSupplement, {
        global: { stubs: { teleport: true }, plugins: [mockRouter] }
      });
      await flushPromises();
      wrapper.unmount();

      expect(
        localStorage.getItem(STORAGE_KEY),
        'r1 critical: the fulfil-or-clear arm must run — an unfulfilled opt-in dies with the mount, it does not haunt later sessions'
      ).toBeNull();
    });

    it('r1 major: the watcher is really mounted — hidden wrapper, no visible local control set (PiP-capable runtime)', async () => {
      // Red-first at 2b524d2: there the panel rendered NOTHING on a
      // PiP-capable runtime. The r1 major also found the old gate suite
      // blind because it mocked PiPButton to a bare div — this assertion
      // goes through the REAL component's own render, so the contract can
      // no longer be certified by a stub.
      setPiPSupported(true);
      setPiPElement(null);
      const video = makeVideo();
      querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
      mockPlayer.playing = true;
      mockPlayer.current = { id: 'vis', name: 'vis', type: 'movie', poster_url: null };
      await mockRouter.push('/app/player/123');

      const wrapper = mount(PlayerSupplement, {
        global: { stubs: { teleport: true }, plugins: [mockRouter] }
      });
      await nextTick();

      const col = wrapper.find('div').element as HTMLElement;
      expect(col.style.display, 'the vendored toggle is the only visible PiP control set').toBe('none');
      expect(wrapper.find('.sleep-timer-mock').exists()).toBe(false);
      // The real PiPButton's render ran (isActive true on this runtime +
      // media session) — inside the hidden wrapper, so it is mounted but
      // paints nothing.
      expect(wrapper.find('button.pip-button').exists()).toBe(true);

      wrapper.unmount();
    });

    it('r1 major: a PiP-less runtime shows no local PiP button either — the r0 "fallback" was provably vacuous', async () => {
      // Red-first at 2b524d2: the fallback branch mounted the real
      // PiPButton, whose own isActive gate (pipSupported requires
      // pictureInPictureEnabled) renders null — the branch produced an
      // empty fixed div while the comments claimed it kept a control alive.
      setPiPSupported(false);
      mockPlayer.playing = true;
      mockPlayer.current = { id: 'less', name: 'less', type: 'movie', poster_url: null };
      await mockRouter.push('/app/player/123');

      const wrapper = mount(PlayerSupplement, {
        global: { stubs: { teleport: true }, plugins: [mockRouter] }
      });
      await nextTick();

      expect(
        wrapper.find('button.pip-button').exists(),
        'r1 major: PiPButton gates its own render on pipSupported — there is no visible local fallback on any runtime'
      ).toBe(false);
      expect((wrapper.find('div').element as HTMLElement).style.display).toBe('none');

      wrapper.unmount();
    });
  });

  // WIN-S7: a clicked button retains focus after the pointer leaves; that
  // pointer-originated (non :focus-visible) focus must NOT pin the column.
  it('WIN-S7: pointer-originated focus does not pin the column — it still fades after idle', async () => {
    vi.useFakeTimers();
    try {
      await mockRouter.push('/app/player/321');
      const wrapper = mount(PlayerSupplement, {
        global: { stubs: { teleport: true }, plugins: [mockRouter] },
        attachTo: document.body
      });
      const col = () => wrapper.find('div').element as HTMLElement;
      const colEl = col(); // hold the node: VTU find() itself calls element.matches
      const matchesSpy = vi.spyOn(colEl, 'matches').mockImplementation(() => false);
      colEl.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      await nextTick();
      expect(colEl.style.opacity).toBe('1');
      vi.advanceTimersByTime(3100);
      await nextTick();
      expect(colEl.style.opacity).toBe('0');
      matchesSpy.mockRestore();
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
