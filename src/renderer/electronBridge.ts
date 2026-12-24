/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { usePlayerStore } from '@phlix/ui';
import type { App as VueApp } from 'vue';
import { watch } from 'vue';
import log from 'electron-log';
import { clearMediaSessionTransport } from './mediaSession';

// Minimal structural types for the pieces of the phlix-ui player store and the
// vue-router instance that the bridge actually touches. Keeping them local makes
// the wiring helper trivially unit-testable with fakes.
//
// M-WINDOWS-14 note: the optional `title`/`artist`/`album`/`artwork` fields
// this interface once declared do NOT exist on the real store
// (the @phlix/ui `usePlayerStore` setup store's returned object — cited by
// symbol: the dist chunk file name carries a build hash that rotates per
// release, so it is never a citable coordinate) —
// they were the type-level fiction that let the old updateMeta helper
// fabricate a `{ title: 'Phlix' }` SMTC stub. The store itself feeds rich
// metadata via `setCurrent`; removed, and no code path may re-read
// metadata off the store.
export interface BridgePlayer {
  playing: boolean;
  position: number;
  duration: number;
  /**
   * Loaded media (`current` in the vendored store — a media object or null).
   * The OS mirror and the phlix-windows-004 media-truth gate
   * (`hasPlayableMedia`) only read its null/non-null identity:
   * `closePlayer()` clears it while leaving position/duration stale, so
   * "no media" is the one fact that must come from `current` and never from
   * the numbers.
   */
  current?: { id?: string; name?: string } | null;
  play: () => void;
  pause: () => void;
  closePlayer: () => void;
  /** Relative seek in seconds (phlix-ui v0.52.0 player command bus). */
  seekBy: (delta: number) => void;
  /** Absolute seek to position in seconds. */
  seekTo: (position: number) => void;
}

export interface BridgeRouter {
  push: (to: string) => unknown;
}

/**
 * Seconds every shell-path seek jumps — the tray/menu Rewind & Fast-Forward
 * commands and the document-wide ArrowLeft/ArrowRight relay. Deliberately
 * equal to the vendored `@phlix/ui` keyboard engine's own ±5 arrow step
 * (phlix-windows-026: one number, both paths, so the step a user feels never
 * changes when the player mounts). The menu/thumbar LABELS read 'Rewind
 * 5s'/'Forward 5s' — labels follow the shipped constant (windows-002/-030,
 * S-win-003), pinned by the seek-label law in tests/unit/mainI18n.test.ts.
 */
const SEEK_STEP_SECONDS = 5;

/**
 * phlix-windows-004: the ONE media-truth predicate. "Media is loaded" comes
 * from `current` — never from the numbers. The vendored store's
 * `closePlayer()` clears `current` but leaves position/duration stale, so
 * the old duration-only gate kept answering transport commands on a closed
 * player: an OS play/pause re-flipped `playing` on phantom media (which the
 * reactive mirror then arm-quoted onto the display-sleep blocker and the
 * thumbar), and the global keyboard relay sought a ghost track. Both the
 * IPC command gate and the keyboard relay consult exactly this predicate.
 * Silent by design — callers decide whether a refusal is worth logging.
 *
 * phlix-windows-009 (S-win-010) removes the duration term the predicate used
 * to AND in. A live / durationless item legitimately reports duration 0 or
 * Infinity, and that AND turned every shell surface off for it: play-pause
 * dead on the keyboard, media keys, thumbar, tray and SMTC, with the vendored
 * controls hidden on that path — silence with no visible affordance. Loaded
 * media IS playable media; whether a position can be moved along it is a
 * different question, and it has its own predicate below.
 */
function hasPlayableMedia(player: BridgePlayer): boolean {
  return !!player?.current;
}

/**
 * phlix-windows-009 (S-win-010): the SEEK half of the truth. Rewind/forward
 * and the arrow-key relay move a position along a timeline; a live item has
 * no timeline to move along (duration 0, NaN or Infinity), so the command
 * would be a silent no-op the user reads as a broken key. This is the ONE
 * place the numbers decide, and it demands a FINITE positive duration —
 * media truth (#004) stays duration-independent above.
 */
function hasSeekableTimeline(player: BridgePlayer): boolean {
  return hasPlayableMedia(player) && Number.isFinite(player?.duration) && (player.duration ?? 0) > 0;
}

/**
 * Returns true when the player has media loaded and is ready to accept
 * play/pause/seek commands. Guards against sending commands to a closed
 * player. The warn is the IPC-path audit trail (a shell button press was
 * dropped); the keyboard relay consults `hasPlayableMedia` directly — a
 * bare keypress with no media loaded is not an attempted command.
 */
function playerCanControl(player: BridgePlayer): boolean {
  if (!hasPlayableMedia(player)) {
    log.warn('[electronBridge] Player not ready — ignoring media command');
    return false;
  }
  return true;
}

/**
 * phlix-windows-009: the seek arm of the same IPC audit trail. A shell seek
 * button press against a durationless stream is a dropped command and earns
 * its warn line, exactly like a command against a closed player.
 */
function playerCanSeek(player: BridgePlayer): boolean {
  if (!hasSeekableTimeline(player)) {
    log.warn('[electronBridge] No seekable timeline — ignoring media seek command');
    return false;
  }
  return true;
}

/**
 * phlix-windows-009: the progress wire into main is finite non-negative
 * numbers only (its m5 payload gate refuses anything else, and a refused
 * tick is a surface update that never lands), so the shell clamps before it
 * sends. A durationless live item travels as `total 0` — main's "no
 * timeline" witness, which arms the session without promising a fraction —
 * and a broken position travels as 0 rather than NaN.
 */
function progressTick(player: BridgePlayer): [number, number] {
  const position = Number.isFinite(player?.position) && player.position > 0 ? player.position : 0;
  const duration = Number.isFinite(player?.duration) && player.duration > 0 ? player.duration : 0;
  return [position, duration];
}

/**
 * The renderer→main send channels for the OS feedback surfaces this shell
 * owns, plus the one push subscription (power:resume, S-windows-04) that
 * re-asserts them after a suspend/wake cycle (a subset of
 * `window.electronAPI`). Every method is optional by the bridge's
 * long-standing `?.`-call law: the same wiring runs against plain fakes in
 * unit tests and against a missing bridge in a browser dev context, and must
 * stay inert (never throw) in both.
 */
interface OsSurfaceSenders {
  updateThumbar?: (state: { playing: boolean }) => void;
  setPlaybackProgress?: (current: number, total: number, live: boolean) => void;
  updatePowerBlocker?: (playing: boolean) => void;
  /**
   * phlix-windows-006 (S-windows-04): subscribe to the main-side wake
   * signal; returns the unsubscribe. The handler re-derives media truth and
   * re-asserts it through `updatePowerBlocker` below.
   */
  onPowerResume?: (callback: () => void) => () => void;
}

/**
 * M-WINDOWS-14 (review windows__gameux MAJOR-3): mirrors the REACTIVE player
 * store onto every OS feedback surface this shell owns, so they arm on the
 * normal in-app playback path instead of only when the shell itself drove
 * the transport.
 *
 * The seam: all three playback drivers — the vendored `@phlix/ui` player
 * engine (in-app clicks; its play/pause ARE the store's own actions,
 * `usePlayerStore`'s `play()`/`pause()`), the tray/menu/SMTC IPC handlers
 * below, and the global keydown relay — mutate the SAME pinia store. Its
 * `playing` / `position` / `duration` / `current` fields are refs, so a
 * `watch` sees every transition from every path. The store is the single
 * source of truth; this mirror never reads intent, only post-mutation state.
 *
 * Surface law:
 * - transitions → `thumbar:update` (tooltip) + `power:update`
 *   (display-sleep blocker; main's `ensurePowerBlocker` is start-once/idempotent).
 * - ticks → `playback:progress` deduped to whole seconds — the ui feeds the
 *   store from `timeupdate` (~4 Hz) while the taskbar overlay is far coarser.
 *   The explicit `live` bit (phlix-windows-009) carries media truth;
 *   `{0, 0, false}` is main's documented clear (setProgressBar(-1)) — the
 *   clear used to be inferred from `total === 0`, which a live/durationless
 *   item also reports, so the witness became a wire field. It is sent
 *   whenever `current` is null, which is what makes `closePlayer()` — it
 *   resets playing/current but NOT position/duration — release the blocker,
 *   repaint the thumbar and wipe the stale bar without any stop-specific
 *   calls in the handlers. A loaded durationless item floors to
 *   `{position, 0, true}`: main reads that as live-without-timeline and shows
 *   indeterminate progress instead of refusing the tick.
 *
 * Shell-driven toggles therefore land a second (identical-value) send from
 * the mirror after the handler's own synchronous send; main's handlers are
 * idempotent by law (button rebuild / isStarted guard / absolute set), and
 * the synchronous sends stay because they arm the surfaces in the same tick
 * as the user action (W4.5 pins in tests/unit/thumbar.test.ts +
 * tests/unit/powerSaveBlocker.test.ts keep that source law).
 *
 * SMTC metadata / playbackState / positionState are deliberately NOT mirrored:
 * the vendored store already feeds them itself on every transition (the very
 * `play()`/`pause()`/`setCurrent` actions), for both paths. ONE exception holds the
 * other side (M-WINDOWS-22): the store's feed has no STOP arm — it never
 * clears the transport back to 'none' — so the no-media mirror below calls
 * `clearMediaSessionTransport()` for exactly that gap.
 *
 * Returns a cleanup stopping both watchers; `wireElectronBridge` folds it into
 * its single teardown, so navigation/unmount-style re-install can never leak
 * a duplicate mirror.
 */
function installOsPlaybackMirror(player: BridgePlayer, api: OsSurfaceSenders): () => void {
  const stopTransitions = watch(
    () => player.playing,
    (playing) => {
      api.updateThumbar?.({ playing });
      api.updatePowerBlocker?.(playing);
    }
  );

  let lastWholePosition = -1;
  let lastWholeDuration = -1;
  const stopProgress = watch(
    // `playing` participates so the very start of playback lands the
    // `{0, total}` indeterminate arm without waiting for the first tick.
    () => [player.current, player.playing, player.position, player.duration] as const,
    ([current, , position, duration]) => {
      if (!current) {
        lastWholePosition = -1;
        lastWholeDuration = -1;
        api.setPlaybackProgress?.(0, 0, false);
        // M-WINDOWS-22: the store's SMTC feed has no STOP arm — it writes
        // playing/paused/position but never clears to 'none'. The shell owns
        // that clear, exactly here, alongside the progress-bar zeroing.
        clearMediaSessionTransport();
        return;
      }
      // phlix-windows-009 (S-win-010): floor against the m5 wire law — main
      // refuses non-finite payloads, so an Infinity/NaN duration must travel
      // as `total 0` (live-without-timeline) rather than as a refused tick,
      // and a broken position travels as 0, never as NaN.
      const wholePosition = Number.isFinite(position) && position > 0 ? Math.floor(position) : 0;
      const wholeDuration = Number.isFinite(duration) && duration > 0 ? Math.floor(duration) : 0;
      if (wholePosition === lastWholePosition && wholeDuration === lastWholeDuration) return;
      lastWholePosition = wholePosition;
      lastWholeDuration = wholeDuration;
      api.setPlaybackProgress?.(wholePosition, wholeDuration, true);
    }
  );

  return () => {
    stopTransitions();
    stopProgress();
  };
}

/** Module-level cleanup references for idempotency. */
let _cleanupBridge: (() => void) | null = null;
let _cleanupFocusGuard: (() => void) | null = null;

/**
 * Path prefix of the vendored ui player route. The @phlix/ui router table
 * builds it as `${routerBase || "/app"}/player/:id` (v0.99.10
 * dist/phlix-ui.js route "player"); this app never overrides routerBase and
 * its history base is '/', so the live pathname mirrors the route path.
 */
const PLAYER_ROUTE_PREFIX = '/app/player/';

/**
 * Returns true when the given element is a text-entry control that should
 * consume keydown events without relaying them to the media-bridge. Mirrors
 * the vendored engine's text guard (the @phlix/ui shortcuts module's
 * text-target check): INPUT/TEXTAREA/SELECT, contentEditable,
 * and ARIA textbox/searchbox roles all keep their own arrow/space typing.
 */
function isTextInput(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  const role = el.getAttribute('role');
  if (role === 'textbox' || role === 'searchbox') return true;
  // contentEditable is 'true' when explicitly set; 'inherit' means the
  // element inherits from its parent (and is not in edit mode by default).
  const ce = (el as HTMLElement).contentEditable;
  return ce === 'true' || ce === 'plaintext-only';
}

/**
 * Returns true when Space on the focused element must keep its NATIVE
 * activation behavior instead of becoming a transport toggle. Mirrors the
 * vendored engine's button guard (the @phlix/ui shortcuts module's
 * button-target check:
 * `button`, `a`, or `role="button"` skip the Space arm) — without it, a
 * focused "Login"/"Connect" button would be preventDefault()-ed into playing
 * media instead of activating. Applied to Space only, exactly like the engine.
 */
function isButtonActivation(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'button' || tag === 'a' || el.getAttribute('role') === 'button';
}

/**
 * Installs a document-wide keydown listener that bridges Space / Left / Right
 * to the player for GLOBAL shortcuts — the Playback menu ships those keys with
 * `registerAccelerator: false` by design, so this relay is the only keyboard
 * path outside the player page. Only BARE (unmodified) presses are relayed:
 * any ctrl/meta/alt chord defers to the OS/browser, mirroring the engine's
 * own modifier gate (R-WINDOWS-11).
 *
 * Trust boundary (M-WINDOWS-13): the vendored @phlix/ui bundle owns these keys
 * on its own player page. Its engine installs a second document-level keydown
 * listener while PlayerPage is mounted — the @phlix/ui shortcuts module's
 * installer attaches it there (armed from the PlayerPage mount path;
 * dispatch: Space → playPause, ArrowLeft/Right → seekBy(∓5) — cited by
 * symbol; re-measured at the installed v1.1.0 chunks 2026-12-12). Both
 * listeners fire on the same event (document-level bubble
 * listeners cannot see each other), so inside the player route one physical
 * keypress would actuate both: Space toggles play→pause→play (stuttered
 * no-op) and Arrows seek a net ∓10s (relay ∓5 + engine ∓5; at the pre-026
 * 10s relay the net was ∓15s) against a help table that advertises ±5. Inside
 * `/app/player/*` the vendored engine is therefore the SOLE keyboard
 * authority and this relay defers entirely —
 * including while the engine deliberately disarms its own keys (shortcut-help
 * overlay / modals gate its `enabled()`); outside that route the engine is
 * unmounted and the relay acts.
 *
 * Idempotent: calling again before cleaning up removes the previous registration first.
 * Returns a cleanup function that removes the listener.
 */
export function installFocusGuard(player: BridgePlayer): () => void {
  // Remove any previous registration before installing a new one
  if (_cleanupFocusGuard) {
    _cleanupFocusGuard();
    _cleanupFocusGuard = null;
  }

  function handleKeyDown(e: KeyboardEvent): void {
    // Inside the ui player route its vendored keyboard engine acts on these
    // exact keys; relaying too is the M2 double-dispatch defect. Defer first.
    // (Bare `location`, not `window.location`: the route is a global-level
    // fact and must not depend on the `window` binding, which unit tests and
    // dev/browser contexts reshape freely.)
    if (location.pathname.startsWith(PLAYER_ROUTE_PREFIX)) return;

    // Engine parity (R-WINDOWS-11): the vendored installer refuses chords
    // carrying a ctrl/meta/alt modifier — cited by symbol: its keydown gate
    // checks `e.ctrlKey || e.metaKey || e.altKey || <text-target guard>`;
    // re-measured at the installed v1.1.0 chunk 2026-12-12 — so inside the
    // player those chords are already free.
    // Off-route the relay was the sole interceptor and hijacked them:
    // Ctrl/Cmd+Arrow (word navigation), Alt+Arrow (history back/forward) and
    // Ctrl/Cmd+Space all became transport actions. The relay now refuses the
    // same modifier set — bare keys only, exactly like the engine. Shift is
    // NOT gated, mirroring the engine's set precisely (an over-gate would
    // diverge the two jurisdictions back apart).
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (isTextInput(document.activeElement)) return;

    // phlix-windows-004: no media loaded — the relay is inert and the keys
    // keep their native behavior (no preventDefault, no store mutation on a
    // ghost player). Same predicate as the IPC command gate; this arm is the
    // new one — previously the relay had no media gate at all, and off the
    // player route a bare Space after closePlayer re-flipped `playing` on
    // phantom media and re-armed every reactive OS surface.
    if (!hasPlayableMedia(player)) return;

    switch (e.code) {
      case 'Space':
        // Focused button/link keeps native Space activation (engine parity).
        if (isButtonActivation(document.activeElement)) return;
        e.preventDefault();
        if (player.playing) {
          player.pause();
        } else {
          player.play();
        }
        break;
      case 'ArrowLeft':
        // phlix-windows-009: Space above is gated on media truth only;
        // the arrows move a position along a timeline, so a durationless
        // live item must leave them native — a seek it cannot answer is
        // indistinguishable from a broken key.
        if (!hasSeekableTimeline(player)) return;
        e.preventDefault();
        player.seekBy(-SEEK_STEP_SECONDS);
        break;
      case 'ArrowRight':
        if (!hasSeekableTimeline(player)) return;
        e.preventDefault();
        player.seekBy(SEEK_STEP_SECONDS);
        break;
    }
  }

  document.addEventListener('keydown', handleKeyDown);
  _cleanupFocusGuard = () => document.removeEventListener('keydown', handleKeyDown);
  return _cleanupFocusGuard;
}

/**
 * Pure wiring helper: registers the Electron main-process media/window events
 * and the reactive OS-surface mirror (M-WINDOWS-14,
 * `installOsPlaybackMirror`) against a player store + router and returns a
 * single cleanup function that unregisters every listener and watcher.
 * Accepts the dependencies as params so it can be exercised in tests without
 * a real Vue app or Electron preload bridge.
 */
export function wireElectronBridge(player: BridgePlayer, router: BridgeRouter): () => void {
  const api = window.electronAPI;
  if (!api) return () => {};

  const cleanups: Array<() => void> = [];

  cleanups.push(
    api.onMediaPlayPause(() => {
      // W4.5: capture the target state BEFORE async play/pause to avoid stale read
      const willBePlaying = !player.playing;
      if (!playerCanControl(player)) return;
      if (willBePlaying) {
        player.play();
      } else {
        player.pause();
      }
      // Update thumbar with the known target state (not the potentially-stale player.playing)
      api.updateThumbar?.({ playing: willBePlaying });
      // phlix-windows-009: media is loaded here by definition (the gate just
      // passed), so the tick carries the live witness; progressTick clamps a
      // durationless item to main's live-without-timeline arm.
      const [tickPosition, tickDuration] = progressTick(player);
      api.setPlaybackProgress?.(tickPosition, tickDuration, true);
      // W4.6: block display sleep when playing
      api.updatePowerBlocker?.(willBePlaying);
      // M-WINDOWS-14: the old SMTC `updateMeta` call here was removed —
      // the fields it read do not exist on the real store, so every shell
      // toggle overwrote the vendored store's rich SMTC metadata with a
      // fabricated `{ title: 'Phlix' }` stub. SMTC is the store's own feed.
    })
  );

  cleanups.push(
    // M-WINDOWS-14: no explicit surface teardown needed on stop — closePlayer()
    // flips playing→false and current→null, and the mirror below turns exactly
    // those into updateThumbar(pause) + updatePowerBlocker(false) + a
    // {0,0,false} progress clear (windows-009 fix r1, review d23gw minor: the
    // bare {0,0} prose predates the wire — total 0 now means live-without-
    // timeline unless `live` says false). (Parent code armed nothing here: the
    // blocker ran until window close.)
    api.onMediaStop(() => {
      player.closePlayer();
    })
  );

  cleanups.push(
    api.onMediaRewind(() => {
      // phlix-windows-009: the shell's seek arms gate on the SEEKABLE half
      // of media truth — a durationless live stream answers play/pause but
      // has no timeline to rewind along.
      if (!playerCanSeek(player)) return;
      player.seekBy(-SEEK_STEP_SECONDS);
      // W4.5: position changed — update progress bar
      const [tickPosition, tickDuration] = progressTick(player);
      api.setPlaybackProgress?.(tickPosition, tickDuration, true);
    })
  );

  cleanups.push(
    api.onMediaForward(() => {
      // phlix-windows-009: see the rewind arm — seek needs a seekable timeline.
      if (!playerCanSeek(player)) return;
      player.seekBy(SEEK_STEP_SECONDS);
      // W4.5: position changed — update progress bar
      const [tickPosition, tickDuration] = progressTick(player);
      api.setPlaybackProgress?.(tickPosition, tickDuration, true);
    })
  );

  cleanups.push(
    api.onOpenSettings(() => {
      // S-win-046 (windows-067): the push verdict used to be discarded — a
      // navigation the router rejects (guard abort, missing record) was a
      // dead click off the tray/menu with no trace. Log it and fall back to
      // the app root; the fallback's own verdict is caught in turn so it
      // cannot become the new swallowed promise. `Promise.resolve`
      // normalises a push that returns a non-promise (BridgeRouter's
      // contract is `unknown`).
      Promise.resolve(router.push('/app/settings')).catch((err: unknown) => {
        log.error('[electronBridge] open-settings navigation rejected:', err);
        Promise.resolve(router.push('/app')).catch((fallbackErr: unknown) => {
          log.error('[electronBridge] open-settings fallback navigation rejected:', fallbackErr);
        });
      });
    })
  );

  // M-WINDOWS-35: the seek-to / previous / next subscription arms were
  // deleted with their channels — those pushes were produced only by the
  // shell's second SMTC installer (now removed) relaying its own invoke
  // calls, and the prev/next pair were documented no-op log sinks for
  // phantom SMTC buttons the vendored store's gating already prevents.

  // phlix-windows-006 (S-windows-04): on wake, the display-sleep blocker
  // used to be re-armed by main off its possibly-ghost `isPlaying` snapshot.
  // That blind re-arm is gone; the truth now re-derives HERE, through the
  // SAME predicate as the transport gate (#004): a stale `playing=true` with
  // no media loaded (current cleared by closePlayer) re-asserts "not
  // playing", so a suspended phantom can never block display sleep after a
  // resume; loaded, playable media keeps the blocker. The re-assertion rides
  // the existing power:update send — same validated channel, same
  // main-side handler, no new wire.
  const powerResumeCleanup = api.onPowerResume?.(() => {
    api.updatePowerBlocker?.(player.playing && hasPlayableMedia(player));
  });
  if (powerResumeCleanup) cleanups.push(powerResumeCleanup);

  // M-WINDOWS-14: the in-app transport never enters any handler above — the
  // vendored player drives the store directly. Mirror the store's reactive
  // state onto the thumbar / display-sleep blocker / taskbar progress so all
  // three arm on the normal playback path too. Teardown rides this function's
  // single cleanup, like every other registration here.
  cleanups.push(installOsPlaybackMirror(player, api));

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}

/**
 * Installs the Electron bridge against a mounted phlix-ui Vue app. Pulls the
 * active pinia + router off the app's global properties and resolves the player
 * store, then delegates to the pure wiring helper. No-op outside Electron.
 *
 * Idempotent: calling again before cleaning up removes the previous registrations first.
 */
export function installElectronBridge(app: VueApp): () => void {
  // Remove existing listeners before adding new ones (idempotency)
  if (_cleanupBridge) {
    _cleanupBridge();
    _cleanupBridge = null;
  }

  if (!window.electronAPI) return () => {};

  const pinia = app.config.globalProperties.$pinia;
  const router = app.config.globalProperties.$router as BridgeRouter;
  const player = usePlayerStore(pinia) as unknown as BridgePlayer;

  const cleanupBridge = wireElectronBridge(player, router);
  const cleanupFocusGuard = installFocusGuard(player);

  _cleanupBridge = () => {
    cleanupBridge();
    cleanupFocusGuard();
  };
  return () => {
    _cleanupBridge?.();
    _cleanupBridge = null;
  };
}
