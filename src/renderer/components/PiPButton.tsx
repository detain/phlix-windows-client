/**
 * PiPButton — Picture-in-Picture toggle for the player.
 *
 * Uses the browser Picture-in-Picture API (document.pictureInPictureEnabled)
 * to enter/exit PiP on the active video element. State is saved to
 * localStorage so the preference persists across sessions.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { defineComponent, ref, watch, onMounted, onUnmounted, computed } from 'vue';
import { usePlayerStore } from '@phlix/ui';
import log from 'electron-log';
import { tWin } from '../i18n/windows-own';

const STORAGE_KEY = 'phlix-pip-enabled';

/**
 * windows-068: how long a failed manual PiP click stays on screen. Long enough
 * to read, short enough not to haunt the overlay; re-arming a failure restarts
 * the window rather than stacking notices.
 */
const NOTICE_MS = 5000;

function isPiPSupported(): boolean {
  return (
    typeof document !== 'undefined' &&
    'pictureInPictureEnabled' in document &&
    (document as Document & { pictureInPictureEnabled: boolean }).pictureInPictureEnabled
  );
}

/**
 * `requestPictureInPicture()` rejects with DOMException subclasses. Only the
 * not-supported class means "this content/runtime can never PiP" and justifies
 * retiring the persisted opt-in; transient rejections (NotAllowedError: no
 * user activation at this moment, window unfocused, autoplay-policy timing)
 * must leave the preference intact so the next play retries (phlix-windows-051).
 */
function isPipNotSupportedError(err: unknown): boolean {
  const name =
    typeof err === 'object' && err !== null && 'name' in err ? (err as { name: unknown }).name : undefined;
  return name === 'NotSupportedError';
}

/**
 * Cached video element reference — only re-resolved when the element itself changes.
 * Using a module-level cache avoids repeated querySelector calls on every state change.
 */
let cachedVideoElement: HTMLVideoElement | null = null;
let cachedVideoId: number | null = null;

/**
 * Drop the module-level video cache so an unmounted player's (detached)
 * <video> is not pinned in memory for the life of the renderer (WIN-11).
 */
function releaseVideoCache(): void {
  cachedVideoElement = null;
  cachedVideoId = null;
}

/**
 * Read-only view of the module-level cache — test seam only, so specs can
 * assert the unmount release without reaching into module state.
 * @internal
 */
export function peekPiPVideoCache(): { element: HTMLVideoElement | null; id: number | null } {
  return { element: cachedVideoElement, id: cachedVideoId };
}

function getActiveVideo(): HTMLVideoElement | null {
  // Try the PiP document first (if we're already in PiP)
  const pipDoc = document.pictureInPictureElement as HTMLVideoElement | null;
  if (pipDoc?.tagName === 'VIDEO') {
    cachedVideoElement = pipDoc;
    cachedVideoId = pipDoc.dataset.phlixVideoId ? Number(pipDoc.dataset.phlixVideoId) : null;
    return pipDoc;
  }

  // Use querySelector to get the first video — single DOM lookup, no traversal loop
  const video = document.querySelector('video') as HTMLVideoElement | null;

  // Validate video is ready and not hidden
  if (!video || video.readyState === 0 || video.style.display === 'none') {
    return null;
  }

  // Track by element identity to avoid re-querying the same video
  const videoId = video.dataset.phlixVideoId ? Number(video.dataset.phlixVideoId) : null;
  if (video !== cachedVideoElement || videoId !== cachedVideoId) {
    cachedVideoElement = video;
    cachedVideoId = videoId;
  }

  return video;
}

/**
 * PiPButton displays a Picture-in-Picture toggle button on the player.
 * Shows whenever PiP is supported and a media session is loaded — playing or
 * paused, matching native PiP semantics where a paused viewer keeps the
 * affordance (reviews 2026-11-04 gameux#3 / casualgamer#3).
 */
const PiPButton = defineComponent({
  name: 'PiPButton',
  setup() {
    // The pinned @phlix/ui player store exposes a TYPED `current` media item
    // alongside `playing` (pin #v1.1.1, symbol-form cite per the repo's
    // coordinates-rot law: dist/stores/usePlayerStore.d.ts declares
    // `usePlayerStore` as a SetupStoreDefinition whose state object carries
    // `current: Ref<…>` — :58; the content-hashed runtime chunk at this pin
    // is dist/usePlayerStore-Bo859OIS.js, and the hash rotates on every
    // rebuild, so the durable cite is the .d.ts symbol, not a chunk hash).
    // The former `as any` cast claimed `currentItem` existed at runtime but
    // untyped — false on both halves (zero `currentItem` occurrences in any
    // shipped .js/.cjs/.d.ts; the cast was cargo-cult). Typed access from
    // this cure forward: a phantom field here was what made MW-060 inert.
    const player = usePlayerStore();
    const isInPiP = ref(false);
    const pipSupported = ref(false);
    const savedPref = ref(false);
    // windows-068: a manual click the browser rejected must say so ON SCREEN.
    const showNotice = ref(false);
    let noticeTimer: ReturnType<typeof setTimeout> | null = null;

    const updatePiPSupported = () => {
      pipSupported.value = isPiPSupported();
    };

    const flashNotice = () => {
      showNotice.value = true;
      if (noticeTimer !== null) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        noticeTimer = null;
        showNotice.value = false;
      }, NOTICE_MS);
    };

    const clearNotice = () => {
      if (noticeTimer !== null) {
        clearTimeout(noticeTimer);
        noticeTimer = null;
      }
      showNotice.value = false;
    };

    // Auto-PiP is an opt-in that lives only while the user keeps the window.
    // Every exit path routes through here (review casualgamer#3): a closed
    // PiP window means "off", so the next play must not silently re-pop it.
    const clearAutoPiPPref = () => {
      savedPref.value = false;
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Storage unavailable (private-mode style failure) — in-memory off is
        // still honored for this session; next boot reads no saved row.
      }
    };

    // Synced with actual PiP state on visibility change / video events

    const handleEnter = () => {
      isInPiP.value = true;
      // S-win-013 r1 (critical): after the panel gate retired the local
      // button, the ONLY visible toggle is the vendored one (v1.1.1
      // PlayerPage chunk :2994) — a bare enter/exit that persists nothing.
      // README:41 ("the choice persists across sessions", pinned as law in
      // this file's spec) therefore rides on the element's own event: an
      // entry through ANY control — this button, the vendored toggle — is an
      // opt-in, so record it. The leave arm below already retires it (the
      // MW-059 law), keeping enter/leave symmetric.
      savedPref.value = true;
      try {
        localStorage.setItem(STORAGE_KEY, 'true');
      } catch {
        // Storage unavailable — in-memory on is still honoured this session.
      }
    };

    const handleLeave = () => {
      isInPiP.value = false;
      clearAutoPiPPref();
    };

    // The exact element the listeners were attached to (WIN-11). Cleanup must
    // detach from THIS element, never from a fresh getActiveVideo() lookup:
    // by teardown / item change the DOM may hold a different <video>, or the
    // old one may read readyState 0 / display:none (lookup returns null) — a
    // re-resolve would then leave both listeners stranded on the old element.
    let attachedVideo: HTMLVideoElement | null = null;

    const cleanupVideoListeners = () => {
      const video = attachedVideo;
      attachedVideo = null;
      if (!video) return;

      video.removeEventListener('enterpictureinpicture', handleEnter);
      video.removeEventListener('leavepictureinpicture', handleLeave);
    };

    const setupVideoListeners = () => {
      // Never stack a second attachment: release whatever we still hold first.
      cleanupVideoListeners();
      if (!pipSupported.value) return;
      const video = getActiveVideo();
      if (!video) return;

      video.addEventListener('enterpictureinpicture', handleEnter);
      video.addEventListener('leavepictureinpicture', handleLeave);
      attachedVideo = video;

      // Check current state
      isInPiP.value = document.pictureInPictureElement === video;
    };

    // One auto-arm check, re-runnable from every signal that the element may
    // now be there (windows-010). The `playing` edge alone was the defect: the
    // vendored player attaches its <video> a beat AFTER the store flips, so the
    // single check that mattered found nothing and nothing ever asked again.
    let autoPending: HTMLVideoElement | null = null;

    const tryAutoPip = () => {
      if (!savedPref.value || !pipSupported.value || !player.playing) return;
      const video = getActiveVideo();
      if (!video || document.pictureInPictureElement) return;
      // One outstanding request per element: a late attach can announce itself
      // through both play and loadeddata, and popping twice is theater.
      if (autoPending === video) return;
      autoPending = video;

      video.requestPictureInPicture().catch((err: unknown) => {
        if (isPipNotSupportedError(err)) {
          // Permanent class: this media/runtime can never enter PiP, so
          // the auto opt-in is theater — retire it (with a log trail).
          log.warn('[PiPButton] Auto-PiP not supported — clearing preference:', err);
          clearAutoPiPPref();
          return;
        }
        // Transient class (e.g. NotAllowedError — unfocused window, no
        // activation this moment): keep the user's persisted opt-in and
        // retry on the next play; silently deleting what the user
        // re-enabled through the dialogs was the defect (phlix-windows-051).
        // An AUTO rejection stays log-only — the visible notice belongs to a
        // click the user made (windows-068).
        log.warn('[PiPButton] Auto-PiP rejected — keeping preference for next play:', err);
      }).finally(() => {
        if (autoPending === video) autoPending = null;
      });
    };

    // windows-010: watch the element itself, not just the store. Registered on
    // the DOCUMENT in the CAPTURE phase because `play` and `loadeddata` do not
    // bubble — a listener bound to the element could only be installed once the
    // element already existed, which is the very case that used to be lost.
    const onMediaAvailable = () => {
      if (!pipSupported.value) return;
      setupVideoListeners();
      tryAutoPip();
    };

    onMounted(() => {
      // Load saved preference
      try {
        savedPref.value = localStorage.getItem(STORAGE_KEY) === 'true';
      } catch {
        savedPref.value = false;
      }

      updatePiPSupported();
      setupVideoListeners();
      document.addEventListener('play', onMediaAvailable, true);
      document.addEventListener('loadeddata', onMediaAvailable, true);
      // The element may already be attached and playing before this overlay
      // mounted (route re-entry, late overlay boot) — check now, not only on
      // the next edge.
      tryAutoPip();
    });

    onUnmounted(() => {
      document.removeEventListener('play', onMediaAvailable, true);
      document.removeEventListener('loadeddata', onMediaAvailable, true);
      cleanupVideoListeners();
      releaseVideoCache();
      clearNotice();
      // windows-010: the opt-in never leaves this mount orphaned — either it was
      // FULFILLED (the PiP window is live, and the README promise that the
      // choice persists across sessions holds it) or it dies here. A preference
      // that outlived the only mount that could honour it was the "preference
      // can orphan" half of the finding.
      if (!document.pictureInPictureElement) clearAutoPiPPref();
    });

    // Re-sync when player item changes
    watch(
      () => player.current,
      () => {
        cleanupVideoListeners();
        setupVideoListeners();
        // An item swap can land a fresh <video> that is already ready; the
        // auto-arm must be re-asked on that element too (windows-010).
        tryAutoPip();
      }
    );

    // Auto-enter PiP on play if user has the preference saved
    watch(
      () => player.playing,
      () => {
        tryAutoPip();
      }
    );

    const togglePiP = async () => {
      if (!pipSupported.value) return;

      const video = getActiveVideo();
      if (!video) {
        // windows-068: nothing to pop is a RESULT the user asked for, not a
        // silent no-op — say it on screen, not just in the log.
        log.warn('[PiPButton] Toggle ignored: no ready <video> element');
        flashNotice();
        return;
      }

      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
          isInPiP.value = false;
          clearAutoPiPPref();
        } else {
          await video.requestPictureInPicture();
          isInPiP.value = true;
          savedPref.value = true;
          localStorage.setItem(STORAGE_KEY, 'true');
        }
        clearNotice();
      } catch (err) {
        // PiP may fail if called from non-user-gesture or if video has no src
        log.warn('[PiPButton] Toggle failed:', err);
        // windows-068: an explicit click that the browser rejected printed
        // nothing the user could see — the log line is for the developer, the
        // notice is for them.
        flashNotice();
      }
    };

    const isActive = computed((): boolean => {
      // The affordance belongs to the media session, not the play state:
      // a paused viewer must still be able to pop the frozen frame out
      // (review gameux#3). `current` is watched above, so this recomputes.
      return pipSupported.value && (!!player.current || !!player.playing);
    });

    const renderButton = () => (
      <button
        class="pip-button"
        onClick={togglePiP}
        aria-label={isInPiP.value ? tWin('overlay.exitPip') : tWin('overlay.enterPip')}
        aria-pressed={isInPiP.value}
        title={isInPiP.value ? tWin('overlay.titlePipExit') : tWin('overlay.titlePip')}
        style={{
          background: isInPiP.value ? 'rgba(80,160,255,0.25)' : 'rgba(0,0,0,0.5)',
          border: `1px solid ${isInPiP.value ? 'rgba(80,160,255,0.4)' : 'rgba(255,255,255,0.15)'}`,
          borderRadius: '50%',
          width: '36px',
          height: '36px',
          cursor: 'pointer',
          color: isInPiP.value ? '#6cf' : '#fff',
          fontSize: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background 0.2s, border-color 0.2s',
        }}
      >
        {isInPiP.value ? (
          // Exit PiP icon — two overlapping rectangles
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <rect x="1" y="3" width="10" height="8" rx="1" opacity="0.4" />
            <rect x="5" y="5" width="10" height="8" rx="1" />
          </svg>
        ) : (
          // Enter PiP icon — single rectangle
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <rect x="2" y="4" width="12" height="9" rx="1.5" />
          </svg>
        )}
      </button>
    );

    return () => {
      if (!isActive.value) return null;

      // ONE root element: a fragment would make this component's $el the bare
      // button and strand the notice as an unreachable sibling (and the
      // overlay's flex row would count them as two items).
      return (
        <span class="pip-controls" style={{ display: 'inline-flex', alignItems: 'center' }}>
          {renderButton()}
          {/* windows-068: transient, announced (role=status), catalog-owned copy. */}
          {showNotice.value && (
            <span
              class="pip-notice"
              role="status"
              style={{
                marginLeft: '8px',
                padding: '4px 10px',
                background: 'rgba(180,60,60,0.85)',
                borderRadius: '16px',
                color: '#fff',
                fontSize: '13px',
                whiteSpace: 'nowrap',
              }}
            >
              {tWin('overlay.pipFailed')}
            </span>
          )}
        </span>
      );
    };
  }
});

export default PiPButton;