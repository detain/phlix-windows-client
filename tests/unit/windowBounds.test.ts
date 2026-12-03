/**
 * @vitest-environment node
 *
 * Tests for the window bounds persistence feature (S-windows-24 / phlix-windows-019).
 *
 * This header used to promise behavior it never ran: the whole suite was
 * regex on src/main/index.ts source text. The persistence law now lives in
 * the PURE src/main/windowBounds.ts (no electron import), so what the header
 * promises is EXECUTED here:
 *
 * - Debounce: `vi.useFakeTimers()` drives createBoundsSaver — N rapid
 *   resize/move events produce exactly ONE store write, carrying the bounds
 *   as they were when the timer FIRED (the cancellation discipline is proven
 *   by the fire happening at the LAST event + 250ms, not the first).
 * - Off-screen detection: isBoundsOnScreen runs the WIN-53 title-bar
 *   reachability law on stubbed DisplayFrames — a window whose BODY overlaps
 *   but whose title band is unreachable is rejected (a regex could never
 *   tell that apart from a plain-intersection implementation), and the
 *   100px-reach boundary is pinned on both sides.
 * - Off-screen fallback: resolveBootBounds returns useBounds=undefined +
 *   fellBack=true ONLY when saved bounds existed and were rejected; a first
 *   boot is not a fallback.
 *
 * The Electron glue (live store, main window, screen, event wiring, the
 * synchronous close-save ordering before the tray decision) cannot run
 * without a real app, so it stays pattern-pinned — honestly labeled as
 * wiring below, and each pin names the file+shape it guards.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  createBoundsSaver,
  isBoundsOnScreen,
  resolveBootBounds,
  BOUNDS_SAVE_DEBOUNCE_MS,
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  type BoundsSaveSource,
  type WindowBounds
} from '../../src/main/windowBounds';

const PROJECT_ROOT = resolve(__dirname, '../..');
const mainSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8');
const boundsSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/windowBounds.ts'), 'utf-8');

function rect(x: number, y: number, width: number, height: number, isMaximized = false): WindowBounds {
  return { x, y, width, height, isMaximized };
}

function frame(x: number, y: number, width: number, height: number) {
  return { workArea: { x, y, width, height } };
}

// One display: a 1920x1080 screen whose work area loses 40px to a
// bottom-docked taskbar (work area 0,0,1920,1040 — the common Windows case;
// the off-screen traps below sit ABOVE the top edge, not under the taskbar).
const PRIMARY = frame(0, 0, 1920, 1040);

function fakeWindow(
  initial: { x: number; y: number; width: number; height: number },
  state: { destroyed?: boolean; maximized?: boolean } = {}
): BoundsSaveSource & { current: typeof initial } {
  const source = {
    current: { ...initial },
    isDestroyed: () => state.destroyed === true,
    getBounds: () => ({ ...source.current }),
    isMaximized: () => state.maximized === true
  };
  return source;
}

describe('windowBounds persistence', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('schema constants', () => {
    it('DEFAULT_WIDTH/DEFAULT_HEIGHT keep their values (1280x870)', () => {
      expect(DEFAULT_WIDTH).toBe(1280);
      expect(DEFAULT_HEIGHT).toBe(870);
    });

    it('the debounce window is 250ms', () => {
      expect(BOUNDS_SAVE_DEBOUNCE_MS).toBe(250);
    });

    it('the pure module imports NO electron (that is what makes the law testable)', () => {
      expect(boundsSource).not.toMatch(/from ['"]electron['"]/);
      expect(boundsSource).not.toMatch(/require\(['"]electron['"]\)/);
    });
  });

  describe('debounced save (EXECUTED under fake timers)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('a burst of events writes EXACTLY ONE record, fired last-event + 250ms, carrying the bounds at fire time', () => {
      const writes: WindowBounds[] = [];
      const window = fakeWindow({ x: 10, y: 20, width: 800, height: 600 });
      const saver = createBoundsSaver(() => window, (b) => writes.push(b));

      // Five live-resize events, 10ms apart (scheduled at t=10..50), each moving the window.
      for (let i = 1; i <= 5; i++) {
        window.current = { x: 10 + i * 100, y: 20, width: 800, height: 600 };
        vi.advanceTimersByTime(10);
        saver.scheduleSaveBounds();
      }
      expect(writes).toHaveLength(0); // nothing before any deadline

      // t=260 is where the FIRST arm would fire if schedule ever stopped
      // cancelling its predecessor — silence here proves the clearTimeout
      // discipline, not just the single-write end state.
      vi.advanceTimersByTime(210);
      expect(writes).toHaveLength(0);

      vi.advanceTimersByTime(40); // t=300 = last event (t=50) + 250ms
      expect(writes).toHaveLength(1);
      expect(writes[0].x).toBe(510); // the window's bounds at FIRE time
      expect(writes[0].y).toBe(20);
      expect(writes[0].width).toBe(800);
      expect(writes[0].height).toBe(600);
      expect(writes[0].isMaximized).toBe(false);
    });

    it('a single event fires exactly at the 250ms boundary (249 silent, 250 writes)', () => {
      const writes: WindowBounds[] = [];
      const window = fakeWindow({ x: 1, y: 2, width: 3, height: 4 });
      const saver = createBoundsSaver(() => window, (b) => writes.push(b));

      saver.scheduleSaveBounds();
      vi.advanceTimersByTime(249);
      expect(writes).toHaveLength(0);
      vi.advanceTimersByTime(1);
      expect(writes).toHaveLength(1);
      expect(writes[0]).toEqual({ x: 1, y: 2, width: 3, height: 4, isMaximized: false });
    });

    it('the window is consulted when the timer FIRES, not when it is scheduled', () => {
      const writes: WindowBounds[] = [];
      let live: BoundsSaveSource | null = fakeWindow({ x: 5, y: 5, width: 10, height: 10 });
      const saver = createBoundsSaver(() => live, (b) => writes.push(b));

      saver.scheduleSaveBounds();
      live = null; // window torn down inside the debounce window
      vi.advanceTimersByTime(300);
      expect(writes).toHaveLength(0);
    });

    it('a destroyed window at fire time writes nothing', () => {
      const writes: WindowBounds[] = [];
      const window = fakeWindow({ x: 5, y: 5, width: 10, height: 10 }, { destroyed: true });
      const saver = createBoundsSaver(() => window, (b) => writes.push(b));

      saver.scheduleSaveBounds();
      vi.advanceTimersByTime(300);
      expect(writes).toHaveLength(0);
    });

    it('cancelSaveBounds disarms a pending write, and scheduling still works after a cancel', () => {
      const writes: WindowBounds[] = [];
      const window = fakeWindow({ x: 1, y: 1, width: 2, height: 2 });
      const saver = createBoundsSaver(() => window, (b) => writes.push(b));

      saver.scheduleSaveBounds();
      saver.cancelSaveBounds();
      vi.advanceTimersByTime(1000);
      expect(writes).toHaveLength(0);

      // before-quit pattern: cancel must not leave the saver dead.
      saver.scheduleSaveBounds();
      vi.advanceTimersByTime(250);
      expect(writes).toHaveLength(1);
    });

    it('isMaximized is captured in the persisted record', () => {
      const writes: WindowBounds[] = [];
      const window = fakeWindow({ x: 0, y: 0, width: 1920, height: 1080 }, { maximized: true });
      const saver = createBoundsSaver(() => window, (b) => writes.push(b));

      saver.scheduleSaveBounds();
      vi.advanceTimersByTime(250);
      expect(writes).toHaveLength(1);
      expect(writes[0].isMaximized).toBe(true);
    });

    it('round-trips through a store-shaped map: set then get returns the same record', () => {
      const map = new Map<string, WindowBounds>();
      const window = fakeWindow({ x: 100, y: 200, width: 1280, height: 870 });
      const saver = createBoundsSaver(() => window, (b) => map.set('windowBounds', b));

      saver.scheduleSaveBounds();
      vi.advanceTimersByTime(250);
      expect(map.get('windowBounds')).toEqual({
        x: 100, y: 200, width: 1280, height: 870, isMaximized: false
      });
    });
  });

  describe('off-screen detection (EXECUTED with stubbed display frames)', () => {
    it('ordinary on-display bounds are reachable', () => {
      expect(isBoundsOnScreen(rect(100, 100, 1280, 800), [PRIMARY])).toBe(true);
    });

    it('WIN-53: a window whose BODY overlaps but whose title band is above the work area is NOT on-screen', () => {
      // y=-900 height=1000: the window's bottom 100px sit inside the work
      // area — a plain any-pixel-intersection check would call this
      // on-screen. The title bar (top band) is 900px off the top:
      // unrecoverable by dragging.
      expect(isBoundsOnScreen(rect(100, -900, 1280, 1000), [PRIMARY])).toBe(false);
    });

    it('WIN-53: a window whose body overlaps BELOW the work area is NOT on-screen', () => {
      // title band sits under the bottom edge: nothing grabbable on screen.
      expect(isBoundsOnScreen(rect(100, 1200, 1280, 600), [PRIMARY])).toBe(false);
    });

    it('reach boundary: 100 grabbable pixels is in, 99 is out', () => {
      // work area spans x 0..1920; a 200px-wide window at x=1820 leaves
      // exactly min(2020,1920)-1820 = 100px of band on screen.
      expect(isBoundsOnScreen(rect(1820, 100, 200, 600), [PRIMARY])).toBe(true);
      expect(isBoundsOnScreen(rect(1821, 100, 200, 600), [PRIMARY])).toBe(false);
    });

    it('bounds fully outside every display are rejected', () => {
      expect(isBoundsOnScreen(rect(4000, 100, 800, 600), [PRIMARY])).toBe(false);
    });

    it('a maximized outset frame (negative origin, spills the right edge) stays reachable', () => {
      // Windows reports maximized bounds slightly outside the monitor;
      // rejecting that would drop persisted state on every maximized quit.
      expect(isBoundsOnScreen(rect(-8, -8, 1936, 1096, true), [PRIMARY])).toBe(true);
    });

    it('bounds off the primary but inside a second display are reachable', () => {
      const secondary = frame(1920, 0, 2560, 1400);
      expect(isBoundsOnScreen(rect(2500, 200, 1280, 800), [PRIMARY, secondary])).toBe(true);
    });

    it('no displays at all means nothing is reachable', () => {
      expect(isBoundsOnScreen(rect(100, 100, 800, 600), [])).toBe(false);
    });
  });

  describe('boot fallback decision (EXECUTED)', () => {
    it('first boot (no saved bounds) is NOT reported as a fallback', () => {
      expect(resolveBootBounds(undefined, [PRIMARY])).toEqual({ useBounds: undefined, fellBack: false });
    });

    it('reachable saved bounds pass through verbatim', () => {
      const saved = rect(300, 150, 1024, 768);
      const decision = resolveBootBounds(saved, [PRIMARY]);
      expect(decision.fellBack).toBe(false);
      expect(decision.useBounds).toBe(saved);
    });

    it('off-screen saved bounds are dropped with fellBack=true', () => {
      const saved = rect(4000, 100, 800, 600);
      expect(resolveBootBounds(saved, [PRIMARY])).toEqual({ useBounds: undefined, fellBack: true });
    });

    it('the WIN-53 body-only trap reaches the boot decision, not just the predicate', () => {
      expect(resolveBootBounds(rect(100, -900, 1280, 1000), [PRIMARY]).fellBack).toBe(true);
    });
  });

  describe('index.ts wiring (pattern-pinned glue — the Electron half that cannot run here)', () => {
    it('store is typed with the windowBounds record', () => {
      expect(mainSource).toMatch(/Store<\{\s*minimizeToTray:\s*boolean;\s*windowBounds\?:\s*WindowBounds/);
    });

    it('close handler saves bounds before the minimize-to-tray decision', () => {
      const boundsSaveIndex = mainSource.indexOf("store.set('windowBounds'");
      const minimizeToTrayIndex = mainSource.indexOf("store.get('minimizeToTray'");
      expect(boundsSaveIndex).toBeGreaterThan(-1);
      expect(minimizeToTrayIndex).toBeGreaterThan(-1);
      expect(boundsSaveIndex).toBeLessThan(minimizeToTrayIndex);
    });

    it('close handler saves all five fields from the live window', () => {
      expect(mainSource).toMatch(/store\.set\s*\(\s*['"]windowBounds['"]\s*,\s*\{[\s\S]*?x:\s*mainWindow\.getBounds\(\)\.x[\s\S]*?y:\s*mainWindow\.getBounds\(\)\.y[\s\S]*?width:\s*mainWindow\.getBounds\(\)\.width[\s\S]*?height:\s*mainWindow\.getBounds\(\)\.height[\s\S]*?isMaximized:\s*mainWindow\.isMaximized\(\)/);
    });

    it('savedBounds is read from the store at window creation', () => {
      expect(mainSource).toMatch(/const\s+savedBounds\s*=\s*store\.get\s*\(\s*['"]windowBounds['"]\s*\)/);
    });

    it('boot validation runs the pure resolveBootBounds on the LIVE display set', () => {
      expect(mainSource).toMatch(/resolveBootBounds\(\s*savedBounds,\s*screen\.getAllDisplays\(\)\s*\)/);
    });

    it('a rejected save is logged with the documented warning', () => {
      expect(mainSource).toMatch(/if\s*\(\s*fellBack\s*\)\s*\{[\s\S]*?Saved window bounds are off-screen, falling back to defaults/);
    });

    it('windowOptions fall back to the module defaults only through useBounds', () => {
      expect(mainSource).toMatch(/width:\s*useBounds\?\.\s*width\s*\?\?\s*DEFAULT_WIDTH/);
      expect(mainSource).toMatch(/height:\s*useBounds\?\.\s*height\s*\?\?\s*DEFAULT_HEIGHT/);
      expect(mainSource).toMatch(/x:\s*useBounds\?\.\s*x/);
      expect(mainSource).toMatch(/y:\s*useBounds\?\.\s*y/);
    });

    it('maximized state is restored after window creation', () => {
      expect(mainSource).toMatch(/if\s*\(\s*savedBounds\?\.\s*isMaximized\s*\)\s*\{[\s\S]*?mainWindow\.maximize\(\)/);
    });

    it('the saver is built over the module window reference and the real store', () => {
      expect(mainSource).toMatch(/const\s+boundsSaver\s*=\s*createBoundsSaver\(\s*\(\)\s*=>\s*mainWindow,\s*\(bounds\)\s*=>\s*store\.set\(\s*['"]windowBounds['"]\s*,\s*bounds\)\s*\)/);
    });

    it('resize and move are wired to the debounced saver', () => {
      expect(mainSource).toMatch(/mainWindow\.on\(\s*['"]resize['"]\s*,\s*\(\)\s*=>\s*boundsSaver\.scheduleSaveBounds\(\)\s*\)/);
      expect(mainSource).toMatch(/mainWindow\.on\(\s*['"]move['"]\s*,\s*\(\)\s*=>\s*boundsSaver\.scheduleSaveBounds\(\)\s*\)/);
    });

    it('before-quit cancels a pending save (no fire during teardown)', () => {
      expect(mainSource).toMatch(/app\.on\(\s*['"]before-quit['"][\s\S]*?boundsSaver\.cancelSaveBounds\(\);/);
    });

    it('index.ts re-exports the module surface (imports elsewhere keep working)', () => {
      expect(mainSource).toMatch(/export\s*\{\s*createBoundsSaver,\s*isBoundsOnScreen,\s*resolveBootBounds,\s*DEFAULT_WIDTH,\s*DEFAULT_HEIGHT\s*\};/);
      expect(mainSource).toMatch(/export\s+type\s*\{\s*WindowBounds\s*\};/);
    });

    it('screen is imported from electron (the live display feed)', () => {
      expect(mainSource).toMatch(/import\s*\{[^}]*screen[^}]*\}\s*from\s*['"]electron['"]/);
    });

    it('the DEFAULT consts live ONLY in the module, not back in index.ts', () => {
      expect(boundsSource).toMatch(/export const DEFAULT_WIDTH\s*=\s*1280;/);
      expect(boundsSource).toMatch(/export const DEFAULT_HEIGHT\s*=\s*870;/);
      expect(mainSource).not.toMatch(/const DEFAULT_WIDTH\s*=\s*1280/);
      expect(mainSource).not.toMatch(/const DEFAULT_HEIGHT\s*=\s*870/);
    });
  });

  describe('single-source geometry law (w10/L1 + S-windows-24)', () => {
    it('the reachability math is pinned once, at its home in windowRestore', () => {
      const restoreSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/windowRestore.ts'), 'utf-8');
      expect(restoreSource).toMatch(/export const TITLEBAR_BAND_PX\s*=\s*32;/);
      expect(restoreSource).toMatch(/export const TITLEBAR_MIN_REACH_PX\s*=\s*100;/);
      expect(restoreSource).toMatch(
        /const reach = Math\.min\(bounds\.x \+ bounds\.width, wa\.x \+ wa\.width\) - Math\.max\(bounds\.x, wa\.x\)/
      );
      expect(restoreSource).toMatch(
        /const depth = Math\.min\(bounds\.y \+ bandHeight, wa\.y \+ wa\.height\) - Math\.max\(bounds\.y, wa\.y\)/
      );
    });

    it('windowBounds.ts DELEGATES — it carries no second copy of the band math', () => {
      expect(boundsSource).toMatch(/return boundsOnScreen\(/);
      expect(boundsSource).not.toMatch(/TITLEBAR_BAND_PX|Math\.min\(bounds\.x|wa\.x \+ wa\.width\) - Math\.max/);
    });

    it('index.ts carries no second copy of the geometry — neither the old any-pixel comparisons nor the band intersection', () => {
      expect(mainSource).not.toMatch(/bounds\.x\s*<\s*wa\.x\s*\+\s*wa\.width/);
      expect(mainSource).not.toMatch(/TITLEBAR_BAND_PX|wa\.x \+ wa\.width\) - Math\.max/);
    });
  });
});
