// @vitest-environment jsdom
/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { reactive, nextTick } from 'vue';
import log from 'electron-log';
import { tWin } from '@/i18n/windows-own';
import PiPButton, { peekPiPVideoCache } from '@/components/PiPButton';

// electron-log is module-mocked repo-style so the auto-PiP rejection paths can
// pin their log trail (phlix-windows-051) without touching the real transport.
vi.mock('electron-log', () => ({
  default: {
    initialize: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock usePlayerStore — reactive so the component's watchers (auto-PiP on play,
// per-item listener re-sync) observe state transitions the same way they do
// against the real Pinia store. Field names come from the REAL vendored surface
// at pin #v0.99.27 (chunk usePlayerStore-BpohCwDP.js byte-ident across the .26→.27 bump —
// name and coords re-verified 2026-11-11): the setup-store return in
// node_modules/@phlix/ui/dist/usePlayerStore-BpohCwDP.js (:213+, typed in
// dist/stores/usePlayerStore.d.ts — Pick list at :417) exposes `current`,
// `playing`, `position`, `duration`, … and `currentItem` appears ZERO times in
// any shipped .js/.cjs/.d.ts. `current` carries the .d.ts required keys
// (id: string, name: string, type: MediaType, poster_url: string | null);
// the mock models that honest shape for the fields these tests exercise.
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

describe('PiPButton', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders null when player is not playing', () => {
    mockPlayer.playing = false;
    const wrapper = mount(PiPButton, {
      global: { stubs: { teleport: true } }
    });
    expect(wrapper.html()).toBe('');
  });

  it('handles missing document.pictureInPictureEnabled gracefully', () => {
    mockPlayer.playing = true;

    // Remove the property temporarily
    const originalPiP = (document as any).pictureInPictureEnabled;
    delete (document as any).pictureInPictureEnabled;

    const wrapper = mount(PiPButton, {
      global: { stubs: { teleport: true } }
    });
    expect(wrapper.html()).toBe('');

    // Restore
    (document as any).pictureInPictureEnabled = originalPiP;
  });

  it('does not render when pictureInPictureEnabled is false', () => {
    mockPlayer.playing = true;

    // Mock document.pictureInPictureEnabled as false
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: false,
      configurable: true
    });

    const wrapper = mount(PiPButton, {
      global: { stubs: { teleport: true } }
    });
    expect(wrapper.html()).toBe('');
  });

  it('resolves video element once across multiple state changes without querySelectorAll', () => {
    mockPlayer.playing = true;

    // Create a mock video element
    const mockVideo = document.createElement('video');
    Object.defineProperty(mockVideo, 'readyState', {
      value: 4, // HAVE_ENOUGH_DATA
      writable: false,
      configurable: true
    });
    Object.defineProperty(mockVideo, 'style', {
      value: { display: '' },
      writable: true,
      configurable: true
    });

    // Spy on querySelectorAll to verify it's NOT called
    const querySelectorAllSpy = vi.spyOn(document, 'querySelectorAll');
    // Spy on querySelector to verify it's called
    const querySelectorSpy = vi.spyOn(document, 'querySelector');

    // Mock querySelector to return our video
    querySelectorSpy.mockReturnValue(mockVideo);

    // Mount and trigger multiple state changes
    const wrapper = mount(PiPButton, {
      global: { stubs: { teleport: true } }
    });

    // Trigger state changes that would previously cause re-queries
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'item-2', name: 'item-2', type: 'movie', poster_url: null };

    // Force update
    wrapper.vm.$forceUpdate?.();

    // Verify querySelectorAll was never called
    expect(querySelectorAllSpy).not.toHaveBeenCalled();

    querySelectorSpy.mockRestore();
    querySelectorAllSpy.mockRestore();
  });

  it('does not access offsetParent on the play/pause path', () => {
    mockPlayer.playing = true;

    // Create a mock video element
    const mockVideo = document.createElement('video');
    Object.defineProperty(mockVideo, 'readyState', {
      value: 4,
      writable: false,
      configurable: true
    });
    Object.defineProperty(mockVideo, 'style', {
      value: { display: '' },
      writable: true,
      configurable: true
    });

    // Spy on querySelector
    const querySelectorSpy = vi.spyOn(document, 'querySelector');
    querySelectorSpy.mockReturnValue(mockVideo);

    // Track any access to offsetParent by adding it to the mock
    let offsetParentAccessed = false;
    Object.defineProperty(mockVideo, 'offsetParent', {
      get: () => {
        offsetParentAccessed = true;
        return null;
      },
      configurable: true
    });

    const wrapper = mount(PiPButton, {
      global: { stubs: { teleport: true } }
    });

    // Trigger state changes
    mockPlayer.playing = false;
    mockPlayer.playing = true;
    wrapper.vm.$forceUpdate?.();

    // Verify offsetParent was never accessed
    expect(offsetParentAccessed).toBe(false);

    querySelectorSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// w04/L5 (reviews 2026-11-04 casualgamer#3 / gameux#3): the leave law and the
// paused-affordance law. Red-first at 6c4d425c — closing the PiP window with
// its own X left the auto-PiP preference saved, so every later play re-popped
// the window (the auto-reentry trap); and pausing unmounted the button,
// leaving the paused viewer with no PiP affordance to pop the frozen frame out.
// ---------------------------------------------------------------------------
describe('PiPButton leave + pause law (MW-059/MW-060)', () => {
  const STORAGE_KEY = 'phlix-pip-enabled';
  let video: HTMLVideoElement;
  let querySpy: ReturnType<typeof vi.spyOn>;

  function supportPiP(): void {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: true,
      configurable: true
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      writable: true,
      configurable: true
    });
  }

  beforeEach(() => {
    localStorage.clear();
    mockPlayer.playing = false;
    mockPlayer.current = null;
    video = document.createElement('video');
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
    // jsdom ships no PiP surface; stand in for the browser entry point.
    (video as HTMLVideoElement & { requestPictureInPicture: () => Promise<void> }).requestPictureInPicture = vi
      .fn()
      .mockResolvedValue(undefined);
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
  });

  afterEach(() => {
    querySpy.mockRestore();
  });

  it('closing the PiP window clears the auto-PiP preference (MW-059)', async () => {
    supportPiP();
    localStorage.setItem(STORAGE_KEY, 'true');
    (document as unknown as { pictureInPictureElement: HTMLVideoElement | null }).pictureInPictureElement = video;
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'mw-059', name: 'mw-059', type: 'movie', poster_url: null };
    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });

    // The user presses the PiP window's OWN close button: the browser fires
    // leavepictureinpicture on the video element with no overlay click.
    (document as unknown as { pictureInPictureElement: HTMLVideoElement | null }).pictureInPictureElement = null;
    video.dispatchEvent(new Event('leavepictureinpicture'));
    await nextTick();

    expect(localStorage.getItem(STORAGE_KEY), 'closing the PiP window is an opt-out — the saved preference must not survive it').toBeNull();

    // And the later play must not re-pop the window (the auto-reentry trap).
    mockPlayer.playing = false;
    await nextTick();
    mockPlayer.playing = true;
    await nextTick();

    expect(
      (video as HTMLVideoElement & { requestPictureInPicture: ReturnType<typeof vi.fn> }).requestPictureInPicture,
      'auto-reentry trap: a play after the window was closed must not re-open PiP'
    ).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it('keeps the PiP affordance while the video is paused (MW-060)', async () => {
    supportPiP();
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'mw-060', name: 'mw-060', type: 'movie', poster_url: null };
    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });
    await nextTick();

    expect(wrapper.find('button.pip-button').exists(), 'playing: affordance present').toBe(true);

    // Pause — native browser PiP semantics keep the button live for the frozen frame.
    mockPlayer.playing = false;
    await nextTick();
    expect(wrapper.find('button.pip-button').exists(), 'a paused viewer must keep the PiP affordance').toBe(true);

    // Session gone entirely — the affordance must not haunt the overlay.
    mockPlayer.current = null;
    await nextTick();
    expect(wrapper.find('button.pip-button').exists(), 'no media item: affordance hidden').toBe(false);

    wrapper.unmount();
  });
});

// ---------------------------------------------------------------------------
// WIN-11: listener capture + cache release. Cleanup used to re-resolve the
// video via getActiveVideo(), so when the DOM's <video> changed (item swap) or
// the old one went readyState 0 before teardown, the listeners were removed
// from the wrong element (or none) and stayed live on the old one; and the
// module-level cache pinned the detached <video> after unmount.
// ---------------------------------------------------------------------------
describe('PiPButton listener capture + cache release (WIN-11)', () => {
  let querySpy: ReturnType<typeof vi.spyOn>;

  function makeVideo(): HTMLVideoElement {
    const v = document.createElement('video');
    Object.defineProperty(v, 'readyState', { value: 4, configurable: true });
    return v;
  }

  beforeEach(() => {
    localStorage.clear();
    mockPlayer.playing = false;
    mockPlayer.current = null;
    Object.defineProperty(document, 'pictureInPictureEnabled', { value: true, configurable: true });
    Object.defineProperty(document, 'pictureInPictureElement', { value: null, writable: true, configurable: true });
  });

  afterEach(() => {
    querySpy?.mockRestore();
  });

  it('detaches from the element it attached to when the DOM video changes on item swap', async () => {
    const first = makeVideo();
    const second = makeVideo();
    const removeFirst = vi.spyOn(first, 'removeEventListener');
    const removeSecond = vi.spyOn(second, 'removeEventListener');
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(first);
    mockPlayer.current = { id: 'a', name: 'a', type: 'movie', poster_url: null };
    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });

    // The player swaps in a NEW <video> for the next item.
    querySpy.mockReturnValue(second);
    mockPlayer.current = { id: 'b', name: 'b', type: 'movie', poster_url: null };
    await nextTick();

    expect(removeFirst).toHaveBeenCalledWith('enterpictureinpicture', expect.any(Function));
    expect(removeFirst).toHaveBeenCalledWith('leavepictureinpicture', expect.any(Function));
    expect(removeSecond, 'nothing was attached to the new element yet — no stray remove').not.toHaveBeenCalled();

    // The OLD element's events must no longer drive state.
    localStorage.setItem('phlix-pip-enabled', 'true');
    first.dispatchEvent(new Event('leavepictureinpicture'));
    await nextTick();
    expect(localStorage.getItem('phlix-pip-enabled'), 'stale listener on the old video fired').toBe('true');

    // The NEW element's events do.
    second.dispatchEvent(new Event('leavepictureinpicture'));
    await nextTick();
    expect(localStorage.getItem('phlix-pip-enabled')).toBeNull();

    wrapper.unmount();
  });

  it('removes listeners on unmount even when the video is no longer resolvable', async () => {
    const video = makeVideo();
    const removeSpy = vi.spyOn(video, 'removeEventListener');
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
    mockPlayer.current = { id: 'c', name: 'c', type: 'movie', poster_url: null };
    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });
    await nextTick();
    // Only the unmount below may count (earlier specs' still-mounted
    // instances re-sync on `current` changes and touch the same spy).
    removeSpy.mockClear();

    // Teardown order: the player emptied the <video> before the overlay unmounts.
    querySpy.mockReturnValue(null);
    wrapper.unmount();

    expect(removeSpy).toHaveBeenCalledWith('enterpictureinpicture', expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith('leavepictureinpicture', expect.any(Function));
  });

  it('releases the module-level video cache on unmount', async () => {
    const video = makeVideo();
    video.dataset.phlixVideoId = '7';
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
    mockPlayer.current = { id: 'd', name: 'd', type: 'movie', poster_url: null };
    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });

    expect(peekPiPVideoCache()).toEqual({ element: video, id: 7 });

    wrapper.unmount();

    expect(peekPiPVideoCache(), 'a detached <video> must not stay pinned after unmount').toEqual({
      element: null,
      id: null
    });
  });
});

// ---------------------------------------------------------------------------
// phlix-windows-051 (S-windows-18): the auto-PiP rejection used to treat
// EVERY requestPictureInPicture throw as "unsupported" and clear the saved
// opt-in. A transient NotAllowedError (window unfocused, no activation at
// this moment) silently deleted a preference the user had re-enabled through
// multiple dialogs. Law now: NotAllowedError keeps the persisted opt-in and
// logs (the next play retries); only the NotSupportedError class retires it.
// Both directions pinned below.
// ---------------------------------------------------------------------------
describe('PiPButton auto-PiP rejection classes (phlix-windows-051)', () => {
  const STORAGE_KEY = 'phlix-pip-enabled';
  let video: HTMLVideoElement;
  let requestMock: Mock<() => Promise<never>>;
  let querySpy: ReturnType<typeof vi.spyOn>;

  function supportPiP(): void {
    Object.defineProperty(document, 'pictureInPictureEnabled', {
      value: true,
      configurable: true
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      writable: true,
      configurable: true
    });
  }

  function makeRejectingVideo(error: Error): void {
    video = document.createElement('video');
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
    requestMock = vi.fn<() => Promise<never>>().mockRejectedValue(error);
    (video as HTMLVideoElement & { requestPictureInPicture: () => Promise<never> }).requestPictureInPicture =
      requestMock;
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
  }

  beforeEach(() => {
    localStorage.clear();
    mockPlayer.playing = false;
    mockPlayer.current = null;
    vi.mocked(log.warn).mockClear();
  });

  afterEach(() => {
    querySpy?.mockRestore();
  });

  it('NotAllowedError keeps the persisted opt-in, logs, and the next play retries', async () => {
    supportPiP();
    localStorage.setItem(STORAGE_KEY, 'true');
    makeRejectingVideo(new DOMException('window not focused', 'NotAllowedError'));

    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });
    mockPlayer.playing = true;
    await flushPromises();

    expect(requestMock, 'opt-in saved + playing: the auto-PiP attempt fires').toHaveBeenCalledTimes(1);
    expect(
      log.warn,
      'the transient rejection must leave a log trail'
    ).toHaveBeenCalledWith(expect.stringContaining('[PiPButton] Auto-PiP rejected'), expect.anything());
    expect(
      localStorage.getItem(STORAGE_KEY),
      'a transient NotAllowedError must NOT wipe the user-persisted opt-in'
    ).toBe('true');

    // The opt-in survived, so the next play must try again (the retry law).
    mockPlayer.playing = false;
    await nextTick();
    mockPlayer.playing = true;
    await flushPromises();

    expect(requestMock, 'kept preference: the following play retries auto-PiP').toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('true');

    wrapper.unmount();
  });

  it('NotSupportedError clears the persisted opt-in and the preference stops retrying', async () => {
    supportPiP();
    localStorage.setItem(STORAGE_KEY, 'true');
    makeRejectingVideo(new DOMException('protected media', 'NotSupportedError'));

    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });
    mockPlayer.playing = true;
    await flushPromises();

    expect(requestMock, 'opt-in saved + playing: the auto-PiP attempt fires').toHaveBeenCalledTimes(1);
    expect(
      localStorage.getItem(STORAGE_KEY),
      'the not-supported class is permanent — the opt-in is retired with it'
    ).toBeNull();

    // Retired, so a later play must NOT keep hammering an impossible attempt.
    mockPlayer.playing = false;
    await nextTick();
    mockPlayer.playing = true;
    await flushPromises();

    expect(requestMock, 'cleared preference: no further auto-PiP attempts').toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });
});

// ---------------------------------------------------------------------------
// S-win-011 (findings windows-010 + windows-068).
//
// windows-010: the auto-arm check ran ONLY on the `playing` edge, and
// getActiveVideo() answers null for an element that has not attached (or is
// still readyState 0). The vendored player mounts its <video> a beat AFTER the
// store flips to playing, so the one edge that mattered arrived, found nothing
// to pop, and nothing ever re-ran the check — the saved opt-in sat there
// unfulfilled with no retry, on exactly the sessions the user set it up for.
// Law now: the attempt re-runs on every availability signal — the play edge,
// the item watch, mount, and the element's own play/loadeddata events (heard at
// the document in the CAPTURE phase, which is what lets a listener registered
// before the element existed still see them: neither event bubbles). And the
// preference never leaves the mount orphaned — it is either fulfilled (the PiP
// window is live) or gone.
//
// windows-068: a manual click the browser rejected printed nothing the user
// could see (log.warn only). Law now: a transient visible notice.
// ---------------------------------------------------------------------------
describe('PiPButton auto-arm reliability + click feedback (windows-010/068)', () => {
  const STORAGE_KEY = 'phlix-pip-enabled';
  const NOTICE_MS = 5000;
  let querySpy: ReturnType<typeof vi.spyOn> | undefined;

  function supportPiP(): void {
    Object.defineProperty(document, 'pictureInPictureEnabled', { value: true, configurable: true });
    Object.defineProperty(document, 'pictureInPictureElement', { value: null, writable: true, configurable: true });
  }

  /** The real signature the component calls (vue-tsc -p tsconfig.test.json). */
  type PipRequest = () => Promise<PictureInPictureWindow>;

  /** A jsdom <video> with the browser entry point the component calls. */
  function makeVideo(
    request: PipRequest = () => Promise.resolve({} as PictureInPictureWindow)
  ): HTMLVideoElement & { requestPictureInPicture: Mock<PipRequest> } {
    const v = document.createElement('video') as HTMLVideoElement & {
      requestPictureInPicture: Mock<PipRequest>;
    };
    Object.defineProperty(v, 'readyState', { value: 4, configurable: true });
    v.requestPictureInPicture = vi.fn(request);
    return v;
  }

  /**
   * setImmediate is faked under vi.useFakeTimers(), so vitest's flushPromises
   * would never settle — drain the microtask queue by hand instead (Vue's
   * nextTick is promise-based and is unaffected by the timer mock).
   */
  async function drainMicrotasks(): Promise<void> {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }

  /**
   * Every mount this spec makes is tracked so afterEach can tear it down: a
   * test that fails BEFORE its own unmount would otherwise leave the instance
   * live, still watching the shared reactive store, firing auto-PiP attempts
   * into the NEXT test's video (measured: a red run counted 2 requests where
   * the law says 1). The store mock is module-level, so a leaked instance is a
   * leak into every later spec in the file.
   */
  const live = new Set<ReturnType<typeof mount>>();

  function mountPip(): ReturnType<typeof mount> {
    const w = mount(PiPButton, { global: { stubs: { teleport: true } } });
    live.add(w);
    return w;
  }

  function release(w: ReturnType<typeof mount>): void {
    live.delete(w);
    try {
      w.unmount();
    } catch {
      // Already torn down by a failing path — nothing to assert against.
    }
  }

  beforeEach(() => {
    localStorage.clear();
    mockPlayer.playing = false;
    mockPlayer.current = null;
    document.body.innerHTML = '';
    vi.mocked(log.warn).mockClear();
  });

  afterEach(() => {
    for (const w of [...live]) release(w);
    querySpy?.mockRestore();
    querySpy = undefined;
    document.body.innerHTML = '';
    Object.defineProperty(document, 'pictureInPictureElement', { value: null, writable: true, configurable: true });
    vi.useRealTimers();
  });

  it('re-runs the auto-arm when the <video> attaches late — loadeddata (windows-010)', async () => {
    supportPiP();
    localStorage.setItem(STORAGE_KEY, 'true');
    const video = makeVideo();

    // Mount with NO video in the document: the play edge and the mount check
    // can only find nothing, and pre-cure that was the end of the story.
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(null);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'late-1', name: 'late-1', type: 'movie', poster_url: null };
    const wrapper = mountPip();
    await flushPromises();

    expect(video.requestPictureInPicture, 'nothing to pop at mount: no attempt yet').not.toHaveBeenCalled();

    // The player attaches the element a beat later and it starts loading.
    document.body.appendChild(video);
    querySpy.mockReturnValue(video);
    video.dispatchEvent(new Event('loadeddata'));
    await flushPromises();

    expect(
      video.requestPictureInPicture,
      'the late-attaching element must re-trigger the saved auto-PiP attempt'
    ).toHaveBeenCalledTimes(1);

    release(wrapper);
  });

  it('re-runs the auto-arm when the <video> attaches late — play (windows-010)', async () => {
    supportPiP();
    localStorage.setItem(STORAGE_KEY, 'true');
    const video = makeVideo();

    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(null);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'late-2', name: 'late-2', type: 'movie', poster_url: null };
    const wrapper = mountPip();
    await flushPromises();

    document.body.appendChild(video);
    querySpy.mockReturnValue(video);
    video.dispatchEvent(new Event('play'));
    await flushPromises();

    expect(
      video.requestPictureInPicture,
      'a late element that starts playing must be popped without another store edge'
    ).toHaveBeenCalledTimes(1);

    release(wrapper);
  });

  it('attaches the enter/leave listeners to a late element too (windows-010)', async () => {
    supportPiP();
    const video = makeVideo();
    const addSpy = vi.spyOn(video, 'addEventListener');

    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(null);
    mockPlayer.current = { id: 'late-3', name: 'late-3', type: 'movie', poster_url: null };
    const wrapper = mountPip();
    expect(addSpy, 'no element existed at mount').not.toHaveBeenCalled();

    // Quiesce the still-mounted instances of earlier specs before measuring:
    // they watch the same module-level store mock, so an item change while the
    // lookup still answers null makes them re-resolve (to nothing) and the
    // clear below leaves the spy counting ONLY this mount's late attach.
    mockPlayer.current = { id: 'late-3-idle', name: 'late-3-idle', type: 'movie', poster_url: null };
    await nextTick();
    addSpy.mockClear();

    document.body.appendChild(video);
    querySpy.mockReturnValue(video);
    video.dispatchEvent(new Event('loadeddata'));
    await nextTick();

    expect(addSpy).toHaveBeenCalledWith('enterpictureinpicture', expect.any(Function));
    expect(addSpy).toHaveBeenCalledWith('leavepictureinpicture', expect.any(Function));

    release(wrapper);
  });

  it('drops an unfulfilled opt-in on unmount instead of orphaning it (windows-010)', async () => {
    supportPiP();
    localStorage.setItem(STORAGE_KEY, 'true');
    // The attempt fires and is rejected TRANSIENTLY: the 051 retry law keeps the
    // preference alive across plays — but the mount itself is going away.
    const video = makeVideo(() => Promise.reject(new DOMException('window not focused', 'NotAllowedError')));
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'orphan', name: 'orphan', type: 'movie', poster_url: null };
    const wrapper = mountPip();
    await flushPromises();

    expect(video.requestPictureInPicture).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(STORAGE_KEY), 'a rejected play keeps the opt-in (051 law)').toBe('true');
    expect(
      wrapper.find('.pip-notice').exists(),
      'an AUTO rejection stays log-only — the notice belongs to the user’s own click'
    ).toBe(false);

    release(wrapper);

    expect(
      localStorage.getItem(STORAGE_KEY),
      'windows-010: an opt-in this mount never fulfilled must not survive it'
    ).toBeNull();
  });

  it('keeps the opt-in it FULFILLED: unmounting while the PiP window is open is not an opt-out (windows-010)', async () => {
    supportPiP();
    localStorage.setItem(STORAGE_KEY, 'true');
    const video = makeVideo();
    // Already in PiP when the overlay (re)mounts: the promise was kept.
    Object.defineProperty(document, 'pictureInPictureElement', { value: video, writable: true, configurable: true });
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'fulfilled', name: 'fulfilled', type: 'movie', poster_url: null };
    const wrapper = mountPip();
    await nextTick();

    expect(video.requestPictureInPicture, 'already in PiP: nothing to re-request').not.toHaveBeenCalled();

    release(wrapper);

    expect(
      localStorage.getItem(STORAGE_KEY),
      'README law: the PiP choice persists across sessions — a fulfilled opt-in survives teardown'
    ).toBe('true');
  });

  it('a rejected manual click surfaces a transient user-visible notice (windows-068)', async () => {
    vi.useFakeTimers();
    supportPiP();
    const video = makeVideo(() => Promise.reject(new DOMException('no user activation', 'NotAllowedError')));
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'click-1', name: 'click-1', type: 'movie', poster_url: null };
    const wrapper = mountPip();
    await nextTick();

    await wrapper.find('button.pip-button').trigger('click');
    await drainMicrotasks();

    const notice = wrapper.find('.pip-notice');
    expect(notice.exists(), 'windows-068: the click failed — the user must be told on screen').toBe(true);
    expect(notice.attributes('role'), 'a notice is announced, not painted').toBe('status');
    expect(notice.text(), 'the copy is catalog-owned (M-WINDOWS-11), never a hardcoded literal').toBe(
      tWin('overlay.pipFailed')
    );
    expect(notice.text()).not.toBe('');

    // Transient: it retires itself rather than haunting the overlay.
    vi.advanceTimersByTime(NOTICE_MS + 100);
    await nextTick();
    expect(wrapper.find('.pip-notice').exists(), 'the notice fades on its own').toBe(false);

    release(wrapper);
  });

  it('a click that finds no ready video is reported, not swallowed (windows-068)', async () => {
    supportPiP();
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(null);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'click-2', name: 'click-2', type: 'movie', poster_url: null };
    const wrapper = mountPip();
    await nextTick();

    await wrapper.find('button.pip-button').trigger('click');
    await flushPromises();

    expect(
      wrapper.find('.pip-notice').exists(),
      'the click appeared to do nothing — that IS the finding'
    ).toBe(true);

    release(wrapper);
  });

  it('a click that works prints no notice (windows-068)', async () => {
    supportPiP();
    const video = makeVideo();
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'click-3', name: 'click-3', type: 'movie', poster_url: null };
    const wrapper = mountPip();
    await nextTick();

    await wrapper.find('button.pip-button').trigger('click');
    await flushPromises();
    expect(wrapper.find('.pip-notice').exists(), 'a click that worked prints no notice').toBe(false);
    expect(
      localStorage.getItem('phlix-pip-enabled'),
      'a successful manual entry still saves the opt-in'
    ).toBe('true');

    release(wrapper);
  });
});

// ---------------------------------------------------------------------------
// S-win-013 r1 cure (critical): after the panel-level gate retired the local
// button, the ONLY PiP toggle left on screen is the vendored one
// (@phlix/ui v1.1.1 dist/PlayerPage-CruPMnW3.js :2994, handler `ol`) — and
// that toggle is a bare enter/exit: zero `phlix-pip`/localStorage hits in
// the whole installed dist. README:41 ("the choice persists across
// sessions") is pinned as law above, so the persistence now rides on the
// element's own enterpictureinpicture event, which fires for an entry
// through ANY control: the opt-in is recorded on enter and retired on
// leave (the MW-059 arm below the enter). Red-first at 2b524d2: handleEnter
// only flipped isInPiP, so a vendored click persisted nothing.
// ---------------------------------------------------------------------------
describe('PiPButton enter-arm persists the choice through the vendored toggle (S-win-013 r1)', () => {
  const STORAGE_KEY = 'phlix-pip-enabled';
  let querySpy: ReturnType<typeof vi.spyOn>;

  function supportPiP(): void {
    Object.defineProperty(document, 'pictureInPictureEnabled', { value: true, configurable: true });
    Object.defineProperty(document, 'pictureInPictureElement', { value: null, writable: true, configurable: true });
  }

  beforeEach(() => {
    localStorage.clear();
    mockPlayer.playing = false;
    mockPlayer.current = null;
  });

  afterEach(() => {
    querySpy?.mockRestore();
    Object.defineProperty(document, 'pictureInPictureElement', { value: null, writable: true, configurable: true });
  });

  it('an entry that was not this button\'s click still saves the opt-in (README law)', async () => {
    supportPiP();
    const video = document.createElement('video');
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'enter-persist', name: 'enter-persist', type: 'movie', poster_url: null };
    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });
    await nextTick();

    // The user pops the window with the VENDORED toggle: this component's
    // button is headless (PlayerSupplement owns the mount), but the element
    // event still arrives — and it IS the user's choice.
    video.dispatchEvent(new Event('enterpictureinpicture'));
    await nextTick();

    expect(
      localStorage.getItem(STORAGE_KEY),
      'README law: the choice persists across sessions — an entry through the vendored toggle is an opt-in'
    ).toBe('true');
    expect(wrapper.vm).toBeTruthy();

    wrapper.unmount();
  });

  it('the enter-saved opt-in is retired by the leave arm, exactly like a clicked one (MW-059 symmetry)', async () => {
    supportPiP();
    const video = document.createElement('video');
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
    querySpy = vi.spyOn(document, 'querySelector').mockReturnValue(video);
    mockPlayer.playing = true;
    mockPlayer.current = { id: 'enter-leave', name: 'enter-leave', type: 'movie', poster_url: null };
    const wrapper = mount(PiPButton, { global: { stubs: { teleport: true } } });
    await nextTick();

    video.dispatchEvent(new Event('enterpictureinpicture'));
    await nextTick();
    expect(localStorage.getItem(STORAGE_KEY)).toBe('true');

    // Closing the PiP window is an opt-out whatever opened it.
    video.dispatchEvent(new Event('leavepictureinpicture'));
    await nextTick();
    expect(
      localStorage.getItem(STORAGE_KEY),
      'the leave law (MW-059) must cover the vendored-toggle entry too'
    ).toBeNull();

    wrapper.unmount();
  });
});
