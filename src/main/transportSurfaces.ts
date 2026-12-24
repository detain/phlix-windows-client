/**
 * windows-024 (phlix-windows-client::S-win-042) — the shell's transport
 * surfaces, extracted to invokable builders.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

/**
 * The thumbar trio, the tray context menu and the Playback submenu used to be
 * built inline in src/main/index.ts, where their click bodies were reachable
 * only through regex pins on that file's text — a body that sent the wrong
 * channel (or none at all) still passed review. This module keeps the exact
 * shapes (the MW-114 / windows-005 / windows-009 liveness law travels with
 * the rows, unchanged) and makes every body EXECUTABLE under test: the state
 * mirrors, the i18n resolver, the glyph loader and the transport senders are
 * injected as deps, and the click bodies call those deps.
 *
 * The channel literals themselves stay in index.ts (transportSenders):
 * docs/ipc-channels.md's census (tests/unit/ipc-channels.test.ts) pins the
 * push sites by scanning `webContents.send('<channel>')` grammar there, and
 * the extraction must not scatter the IPC contract across files. The
 * differential legs in tests/unit/menuTraySurfaces.test.ts prove the wrappers
 * and these builders produce the same templates and the same effects.
 */
import type { ThumbarButton } from 'electron';
import type { MainMessageKey } from './i18n';

/** The four transport commands the shell chrome fires (M-WINDOWS-35: the
 *  outer thumbar legs are ±SEEK_STEP_SECONDS seeks, not track changes). */
export interface TransportSenders {
  playPause(): void;
  stop(): void;
  rewind(): void;
  forward(): void;
}

/** Snapshot of the module mirrors the surfaces render from. The values are
 *  read at build time; every transition rebuilds the surfaces through
 *  refreshTransportSurfaces() — never per-tick churn (windows-063 law). */
export interface TransportSurfaceState {
  /** A media session is live (the renderer's explicit `live` witness). */
  readonly live: boolean;
  /** The live session has a seekable timeline (live && total > 0). */
  readonly seekable: boolean;
  /** The renderer reported playing — switches the center glyph/tooltip. */
  readonly playing: boolean;
}

/** MW-115 per-action 16x16 transport glyph names. The asset map and the
 *  memoizing loader (with its missing-asset fallback) stay in index.ts —
 *  decoding nativeImage paths is an Electron concern, not this law's. */
export type ThumbarGlyphName =
  | 'thumbar-previous'
  | 'thumbar-play'
  | 'thumbar-pause'
  | 'thumbar-next';

/** Preference checkbox keys (m11: the store-backed writer is the caller's). */
export type TogglePrefsKey = 'minimizeToTray' | 'notificationsEnabled';

export interface ThumbarSurfaceDeps {
  readonly state: TransportSurfaceState;
  readonly t: (key: MainMessageKey) => string;
  readonly glyph: (name: ThumbarGlyphName) => Electron.NativeImage;
  readonly senders: TransportSenders;
}

/**
 * Creates the taskbar thumbnail toolbar buttons (rewind | play-pause |
 * forward — M-WINDOWS-50 truth pass: the outer buttons are ±SEEK_STEP_SECONDS
 * seeks. Clicks send media-rewind/media-forward and the renderer resolves
 * them to player.seekBy(±SEEK_STEP_SECONDS) (src/renderer/electronBridge.ts);
 * they do NOT change tracks. SMTC previous/next are no longer registered by
 * this shell at all (M-WINDOWS-35). MW-115: each button loads its own 16x16
 * media glyph, the center one switching with the play state. MW-114: all
 * three grey out (flags:['disabled']) while no media session is live;
 * windows-009 fix r1 (review d23gw major): the two SEEK legs additionally
 * grey out over a durationless live stream — the renderer drops their presses
 * (playerCanSeek), so the shell must not offer them.
 */
export function buildThumbarButtons(deps: ThumbarSurfaceDeps): ThumbarButton[] {
  const { state, t, glyph, senders } = deps;
  const buttons: ThumbarButton[] = [
    {
      tooltip: t('thumbar.previous'),
      icon: glyph('thumbar-previous'),
      // MW-114: greyed with no live session — mirrors the tray transport rows.
      // windows-009 fix r1 (review d23gw major): the SEEK legs mirror the
      // SEEKABLE half (live && total > 0) — over a durationless live stream
      // the renderer drops every media-rewind press (playerCanSeek), so an
      // enabled button here would be a row that lies.
      // ThumbarButton carries no `enabled` field; Electron's Windows backend
      // reads the flags list ('disabled' greys the button natively).
      flags: state.seekable ? ['enabled'] : ['disabled'],
      click: () => senders.rewind()
    },
    {
      tooltip: state.playing ? t('thumbar.pause') : t('thumbar.play'),
      icon: glyph(state.playing ? 'thumbar-pause' : 'thumbar-play'),
      // MW-114: the center leg arms with any live session.
      flags: state.live ? ['enabled'] : ['disabled'],
      click: () => senders.playPause()
    },
    {
      tooltip: t('thumbar.next'),
      icon: glyph('thumbar-next'),
      // windows-009 fix r1: seek leg — see the previous button's comment.
      flags: state.seekable ? ['enabled'] : ['disabled'],
      click: () => senders.forward()
    }
  ];
  return buttons;
}

export interface TrayMenuSurfaceDeps {
  readonly t: (key: MainMessageKey) => string;
  readonly state: Pick<TransportSurfaceState, 'live'>;
  readonly senders: TransportSenders;
  /** Raise the window (the M-WINDOWS-03 restore sequence, probe included). */
  readonly restore: () => void;
  /** The shared preference-checkbox builder (m11: one builder, both surfaces). */
  readonly toggleItem: (key: TogglePrefsKey, label: string) => Electron.MenuItemConstructorOptions;
  /** Begin a real quit (the isQuitting latch + app.quit live in the caller). */
  readonly quit: () => void;
}

/**
 * The tray context menu template. MW-114: the transport rows state the
 * session truth — disabled (greyed, not clickable) while the renderer has
 * nothing loaded to receive them. The Show row's restore probe and the Quit
 * row's isQuitting latch are the caller's closures, passed as deps.
 */
export function buildTrayMenuTemplate(deps: TrayMenuSurfaceDeps): Electron.MenuItemConstructorOptions[] {
  const { t, state, senders, restore, toggleItem, quit } = deps;
  return [
    { label: t('tray.show'), click: restore },
    { type: 'separator' },
    // MW-114: transport rows state the session truth — disabled (greyed, not
    // clickable) while the renderer has nothing loaded to receive them.
    { label: t('tray.playPause'), enabled: state.live, click: () => senders.playPause() },
    { label: t('tray.stop'), enabled: state.live, click: () => senders.stop() },
    { type: 'separator' },
    toggleItem('minimizeToTray', t('tray.minimizeToTray')),
    toggleItem('notificationsEnabled', t('menu.notifications')),
    { type: 'separator' },
    { label: t('tray.quit'), click: quit }
  ];
}

export interface PlaybackMenuSurfaceDeps {
  readonly t: (key: MainMessageKey) => string;
  readonly state: Pick<TransportSurfaceState, 'live' | 'seekable'>;
  readonly senders: TransportSenders;
  readonly toggleFullscreen: () => void;
}

/**
 * The app-menu Playback submenu template (built lazily, at createMenu time,
 * after app-ready, so the labels resolve through the i18n locale captured on
 * ready).
 * m10 (review gameux #3): the transport rows used to DISPLAY `Space`/`Left`/
 * `Right` while carrying `registerAccelerator: false` — a promise the menu
 * bound nothing; the keys work via the renderer-side document relay
 * (`src/renderer/electronBridge.ts`, window-scoped and text-input-aware) and
 * the player's own engine. A row that advertises a hotkey the shell does not
 * register breaks whenever focus sits elsewhere, so the transport rows carry
 * no accelerator at all. F11 stays: it IS a real registered menu accelerator.
 * w10/L1 (review windows__gameux 7): the discoverability the stripped hints
 * took away returns as a DISABLED info row naming the bare keys and their
 * scope — it registers nothing and responds to no click, so the m10 law stays
 * whole: no menu row promises a key the shell does not globally own.
 * windows-005: transport rows mirror the tray/thumbar MW-114 gate — enabled
 * only while a session is live; refreshTransportSurfaces() rebuilds this menu
 * on the transition. Fullscreen and the hint row are not transport commands.
 * windows-009 fix r1 (review d23gw major): rewind/fastForward ride the
 * SEEKABLE mirror (live && total > 0) — over a durationless stream the
 * renderer drops their IPC (playerCanSeek), so the rows must say so.
 */
export function buildPlaybackMenuTemplate(deps: PlaybackMenuSurfaceDeps): Electron.MenuItemConstructorOptions[] {
  const { t, state, senders, toggleFullscreen } = deps;
  return [
    { label: t('menu.playPause'), enabled: state.live, click: () => senders.playPause() },
    { label: t('menu.stop'), enabled: state.live, click: () => senders.stop() },
    { type: 'separator' },
    { label: t('menu.rewind'), enabled: state.seekable, click: () => senders.rewind() },
    { label: t('menu.fastForward'), enabled: state.seekable, click: () => senders.forward() },
    { type: 'separator' },
    { label: t('menu.fullscreen'), accelerator: 'F11', click: () => toggleFullscreen() },
    { type: 'separator' },
    { label: t('menu.keyboardShortcutsHint'), enabled: false }
  ];
}
