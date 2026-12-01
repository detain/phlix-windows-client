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
    // alongside `playing` (pin #v0.99.22: dist/usePlayerStore-BpohCwDP.js
    // setup-store return; dist/stores/usePlayerStore.d.ts — Pick list :417).
    // The former `as any` cast claimed `currentItem` existed at runtime but
    // untyped — false on both halves (zero `currentItem` occurrences in any
    // shipped .js/.cjs/.d.ts; the cast was cargo-cult). Typed access from
    // this cure forward: a phantom field here was what made MW-060 inert.
    const player = usePlayerStore();
    const isInPiP = ref(false);
    const pipSupported = ref(false);
    const savedPref = ref(false);

    const updatePiPSupported = () => {
      pipSupported.value = isPiPSupported();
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

    onMounted(() => {
      // Load saved preference
      try {
        savedPref.value = localStorage.getItem(STORAGE_KEY) === 'true';
      } catch {
        savedPref.value = false;
      }

      updatePiPSupported();
      setupVideoListeners();
    });

    onUnmounted(() => {
      cleanupVideoListeners();
      releaseVideoCache();
    });

    // Re-sync when player item changes
    watch(
      () => player.current,
      () => {
        cleanupVideoListeners();
        setupVideoListeners();
      }
    );

    // Auto-enter PiP on play if user has the preference saved
    watch(
      () => player.playing,
      (playing) => {
        if (!savedPref.value || !pipSupported.value || !playing) return;
        const video = getActiveVideo();
        if (video && !document.pictureInPictureElement) {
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
            log.warn('[PiPButton] Auto-PiP rejected — keeping preference for next play:', err);
          });
        }
      }
    );

    const togglePiP = async () => {
      if (!pipSupported.value) return;

      const video = getActiveVideo();
      if (!video) return;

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
      } catch (err) {
        // PiP may fail if called from non-user-gesture or if video has no src
        log.warn('[PiPButton] Toggle failed:', err);
      }
    };

    const isActive = computed((): boolean => {
      // The affordance belongs to the media session, not the play state:
      // a paused viewer must still be able to pop the frozen frame out
      // (review gameux#3). `current` is watched above, so this recomputes.
      return pipSupported.value && (!!player.current || !!player.playing);
    });

    return () => {
      if (!isActive.value) return null;

      return (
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
    };
  }
});

export default PiPButton;