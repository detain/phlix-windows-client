/**
 * PlayerSupplement — unified overlay panel for player UX features.
 *
 * S-win-013 reconciliation (r1 cure): the vendored @phlix/ui player (v1.1.1
 * PlayerPage chunk) ships its OWN sleep + PiP controls, so this panel renders
 * NO visible local control set — the vendored set is the only one on screen.
 * The local SleepTimer is retired entirely (the vendored one always renders);
 * the local PiPButton stays mounted HEADLESS on the player route because its
 * setup owns the auto-PiP behaviour the vendored toggle does not (S-win-010/
 * 011: the persisted opt-in is read, re-armed on media availability, and
 * either fulfilled or cleared — never orphaned). Gating the whole panel off
 * instead (the r0 shape) retired that behaviour on every PiP-capable runtime
 * and orphaned the saved opt-in — the r1 critical. The r1 major: there is no
 * "PiP-less-runtime fallback" either — PiPButton gates its own render on
 * pipSupported, so a local button could only ever duplicate the vendored
 * toggle (PiP-capable) or render nothing (PiP-less); the wrapper therefore
 * stays display:none unconditionally (LOCAL_CONTROLS_VISIBLE). Detects active
 * playback via the player route. Skip-intro is handled by @phlix/ui's own
 * PlayerPage SkipButton which sources markers from /media/{id}/markers.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { defineComponent, ref, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { getOverlayRouter } from '../overlayShared';
import PiPButton from './PiPButton';

/**
 * WIN-36: the player route is identified by its route NAME ('player', the
 * @phlix/ui route for /app/player/:id), never by the presence of params.id —
 * any other route carrying an :id param (media detail, etc.) used to flip the
 * overlay on.
 *
 * windows-047 tripwire (S-win-018): exported so tests/unit/routeReachability
 * .test.ts can pin this constant against the INSTALLED @phlix/ui router — a
 * re-pin that renames or drops the 'player' route reddens that guard instead
 * of letting the whole supplement layer go silently dark.
 */
export const PLAYER_ROUTE_NAME = 'player';

/** WIN-51: pointer-idle delay before the overlay column fades out. */
export const OVERLAY_IDLE_MS = 3000;

/**
 * S-win-013 (r1 cure): the vendored player owns BOTH controls on every
 * runtime this product ships, so the local column never paints. Evidence,
 * re-derived against the pinned bundle @phlix/ui v1.1.1
 * dist/PlayerPage-CruPMnW3.js: the vendored SleepTimer renders
 * unconditionally among the .player__controls children (:3325, bar at :3210)
 * and the vendored PiP toggle is gated on `ue.value`, seeded
 * `document.pictureInPictureEnabled === !0` (:3360, :3049) — the same support
 * predicate PiPButton.tsx uses to gate its own button, so the local button
 * could only duplicate the vendored toggle where PiP works and render nothing
 * where it does not (r1 major: the r0 "PiP-less fallback" was provably
 * vacuous). No seam exists to hide the vendored set (0 `expose(`/`renderSlot`
 * calls; 14 sleep-token + 13 pip/pictureInPicture hits in the chunk).
 * RE-ANCHOR ON RE-PIN: a vendored chunk that drops either control means
 * raising this back to true in the SAME commit, and the PiPButton mount below
 * stays regardless — the auto-PiP watcher is behaviour, not chrome (r1
 * critical).
 */
const LOCAL_CONTROLS_VISIBLE = false;

/**
 * PlayerSupplement is a Vue component that renders all P3-S4 player overlays.
 * It only renders when the player page is active.
 */
const PlayerSupplement = defineComponent({
  name: 'PlayerSupplement',
  setup() {
    const route = useRoute();
    // The main app's router is resolved lazily here (per mount), so a re-boot's
    // fresh router is always the one seen. Seed `active` SYNCHRONOUSLY from its
    // currentRoute (WIN-6: boot parked on /player/:id fires no afterEach), then
    // follow navigation. Falls back to the local route outside the shell.
    const router = getOverlayRouter();
    const seedName = router?.currentRoute?.value?.name ?? route?.name;
    const active = ref(seedName === PLAYER_ROUTE_NAME);

    const unregisterRouter = router?.afterEach((to) => {
      active.value = to.name === PLAYER_ROUTE_NAME;
    }) ?? (() => {});

    // WIN-51: the column fades after OVERLAY_IDLE_MS of pointer idle, reveals
    // on pointer/touch movement, and keyboard focus summons it. Timer is a
    // one-shot setTimeout (never setInterval). S-win-013 r1 info: since the
    // cure the column is display:none on every runtime (the vendored set is
    // the only visible one), so this fade governs only the headless mount's
    // opacity — the machinery stays because the WIN-51/WIN-S7 law tests pin
    // it and re-arms if a re-pin ever raises LOCAL_CONTROLS_VISIBLE.
    const visible = ref(true);
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let hasFocus = false;
    const clearIdle = () => {
      if (idleTimer !== null) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
    };
    const armIdle = () => {
      clearIdle();
      if (hasFocus) return;
      idleTimer = setTimeout(() => {
        idleTimer = null;
        visible.value = false;
      }, OVERLAY_IDLE_MS);
    };
    const summon = () => {
      visible.value = true;
      armIdle();
    };
    const onFocusIn = (e: Event) => {
      // WIN-S7: a clicked button keeps focus after the pointer leaves, which
      // pinned the column visible until blur. Only KEYBOARD focus (the
      // :focus-visible heuristic) holds the column up; pointer-originated
      // focus leaves the idle fade running. `matches` throwing (very old
      // engines) falls back to the old always-hold behaviour.
      let keyboardFocus = true;
      try {
        const target = e.target as Element | null;
        if (target && typeof target.matches === 'function') keyboardFocus = target.matches(':focus-visible');
      } catch {
        keyboardFocus = true;
      }
      if (!keyboardFocus) {
        summon();
        return;
      }
      hasFocus = true;
      visible.value = true;
      clearIdle();
    };
    const onFocusOut = () => {
      hasFocus = false;
      armIdle();
    };
    const onKeyDown = () => summon();
    const events: Array<[string, EventListener]> = [
      ['pointermove', summon],
      ['pointerdown', summon],
      ['keydown', onKeyDown],
    ];
    if (typeof window !== 'undefined') {
      for (const [n, h] of events) window.addEventListener(n, h, { passive: true });
      armIdle();
    }

    onUnmounted(() => {
      unregisterRouter();
      clearIdle();
      if (typeof window !== 'undefined') {
        for (const [n, h] of events) window.removeEventListener(n, h);
      }
    });

    return () => {
      if (!active.value) return null;

      // S-win-013 (r1 cure): exactly one control set renders — the VENDORED
      // one. The v1.1.1 PlayerPage chunk renders its own SleepTimer
      // unconditionally inside .player__controls (:3325) and its own PiP
      // toggle whenever `document.pictureInPictureEnabled` (:3360, :3049) —
      // the same predicate PiPButton.tsx gates its own button on, so a local
      // button could only duplicate the vendored toggle (PiP-capable) or
      // render nothing (PiP-less): there is no visible local set on any
      // runtime, and the column is display:none (LOCAL_CONTROLS_VISIBLE).
      // The mount is NOT retired though: PiPButton's setup is the auto-PiP
      // behaviour (persisted opt-in read/fulfil/clear, S-win-010/011) and the
      // vendored toggle persists nothing (r1 critical), so it stays mounted
      // here headless — behaviour, not chrome.
      return (
        <>
          {/* Headless behaviour mount: the auto-PiP watcher. Never paints —
              the vendored controls are the only visible set (see above). */}
          <div
            style={{
              position: 'fixed',
              bottom: '120px',
              right: '24px',
              display: LOCAL_CONTROLS_VISIBLE ? 'flex' : 'none',
              alignItems: 'center',
              gap: '8px',
              zIndex: 100,
              opacity: visible.value ? 1 : 0,
              pointerEvents: LOCAL_CONTROLS_VISIBLE && visible.value ? 'auto' : 'none',
              transition: 'opacity 250ms ease',
            }}
            onFocusin={onFocusIn}
            onFocusout={onFocusOut}
          >
            <PiPButton />
          </div>
        </>
      );
    };
  }
});

export default PlayerSupplement;
