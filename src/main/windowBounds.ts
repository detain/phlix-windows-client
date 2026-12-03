/**
 * Window-bounds persistence law (S-windows-24 / phlix-windows-019).
 *
 * Pure module: no `electron` import, so the behavior the windowBounds
 * test header always PROMISED and never RAN is now executable —
 *
 * - `createBoundsSaver` — the 250ms debounce law for live resize/move
 *   persistence, exercised under `vi.useFakeTimers()`: N rapid events
 *   produce exactly ONE store write, a cancel before the deadline
 *   produces none, and a timer firing against a destroyed window
 *   writes nothing.
 * - `isBoundsOnScreen` / `resolveBootBounds` — the boot-time off-screen
 *   fallback, exercised with STUBBED display frames: the WIN-53
 *   title-bar reachability law is executed, not pattern-matched.
 *
 * The reachability math itself lives in exactly ONE source —
 * `windowRestore.boundsOnScreen` (w10/L1) — this module delegates to it,
 * so the boot validation and the restore clamp can never disagree.
 *
 * src/main/index.ts keeps the Electron wiring (live store, main window,
 * screen) and re-exports everything here for import-surface stability.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { boundsOnScreen, type DisplayFrame } from './windowRestore';

/** Window bounds persistence schema — the record saved between sessions. */
export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  isMaximized: boolean;
}

export const DEFAULT_WIDTH = 1280;
export const DEFAULT_HEIGHT = 870;

/** Debounce window for live resize/move saves. */
export const BOUNDS_SAVE_DEBOUNCE_MS = 250;

/** The live-window surface the debounced saver reads. Structurally
 *  satisfied by Electron's `BrowserWindow`. */
export interface BoundsSaveSource {
  isDestroyed(): boolean;
  getBounds(): { x: number; y: number; width: number; height: number };
  isMaximized(): boolean;
}

/** The debounced `windowBounds` writer. */
export interface BoundsSaver {
  scheduleSaveBounds(): void;
  cancelSaveBounds(): void;
}

/**
 * Builds the debounced bounds writer. `getWindow` is consulted when the
 * debounce FIRES (not when it is scheduled), mirroring the original
 * module-scoped `mainWindow` reference being read inside the timer
 * callback; `save` receives the complete persisted record. The methods
 * are closure-bound (no `this`), so `saver.scheduleSaveBounds` is safe
 * to hand straight to an event emitter.
 */
export function createBoundsSaver(
  getWindow: () => BoundsSaveSource | null,
  save: (bounds: WindowBounds) => void
): BoundsSaver {
  let saveBoundsTimer: NodeJS.Timeout | null = null;
  return {
    scheduleSaveBounds(): void {
      if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
      saveBoundsTimer = setTimeout(() => {
        saveBoundsTimer = null;
        const window = getWindow();
        if (window && !window.isDestroyed()) {
          save({
            x: window.getBounds().x,
            y: window.getBounds().y,
            width: window.getBounds().width,
            height: window.getBounds().height,
            isMaximized: window.isMaximized()
          });
        }
      }, BOUNDS_SAVE_DEBOUNCE_MS);
    },
    cancelSaveBounds(): void {
      if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
      saveBoundsTimer = null;
    }
  };
}

/**
 * Validates that the given bounds have a GRABBABLE title bar inside at
 * least one display's work area (WIN-53: "overlaps" is not enough — the
 * drag handle every recovery gesture starts on must be reachable).
 * Displays are injected so the law executes in tests with stubbed
 * screen metrics.
 */
export function isBoundsOnScreen(bounds: WindowBounds, displays: ReadonlyArray<DisplayFrame>): boolean {
  return boundsOnScreen(bounds, displays);
}

/** Boot-time decision: which saved bounds the window is created from. */
export interface BootBoundsDecision {
  /** Bounds to apply to windowOptions — undefined when none are usable. */
  useBounds: WindowBounds | undefined;
  /** True ONLY when saved bounds existed but were rejected as off-screen. */
  fellBack: boolean;
}

/**
 * The createWindow validation law: saved bounds whose title bar is
 * unreachable are dropped (defaults + centered placement take over);
 * reachable saved bounds are used verbatim; a first boot (no saved
 * bounds) is NOT a fallback — nothing was rejected.
 */
export function resolveBootBounds(
  savedBounds: WindowBounds | undefined,
  displays: ReadonlyArray<DisplayFrame>
): BootBoundsDecision {
  if (savedBounds && !isBoundsOnScreen(savedBounds, displays)) {
    return { useBounds: undefined, fellBack: true };
  }
  return { useBounds: savedBounds, fellBack: false };
}
