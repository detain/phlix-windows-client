/**
 * @vitest-environment node
 * WIN-S30: reporter + preload argv parsing.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import * as path from 'path';
import { startLaunchThemeReporter } from '../../src/renderer/launchThemeReporter';

describe('startLaunchThemeReporter', () => {
  it('is a no-op without a bridge', () => {
    expect(() => startLaunchThemeReporter(undefined, {} as HTMLElement)()).not.toThrow();
  });
  it('reports a valid --bg once and ignores non-hex', () => {
    const calls: string[] = [];
    const g = globalThis as unknown as Record<string, unknown>;
    let bg = ' #0b0a08 ';
    g.getComputedStyle = () => ({ getPropertyValue: () => bg });
    let cb: () => void = () => undefined;
    g.MutationObserver = class {
      constructor(f: () => void) { cb = f; }
      observe(): void {}
      disconnect(): void {}
    };
    const bridge = { setLaunchBackground: vi.fn(async (c: string) => { calls.push(c); }) };
    startLaunchThemeReporter(bridge, {} as HTMLElement);
    cb();
    expect(calls).toEqual(['#0b0a08']);
    bg = 'url(x)';
    cb();
    expect(calls).toHaveLength(1);
    bg = '#fff';
    cb();
    expect(calls).toEqual(['#0b0a08', '#fff']);
  });

  // phlix-windows-040: the handle returned by startLaunchThemeReporter is the
  // only way to release its MutationObserver. Pre-cure the boot call site
  // dropped it, so re-boot flows (gate-failure teardown -> Retry -> boot())
  // stacked one live observer per boot until the page reloaded.
  it('each boot installs one observer and its handle disposes exactly that one', () => {
    const g = globalThis as unknown as Record<string, unknown>;
    g.getComputedStyle = () => ({ getPropertyValue: () => '#101010' });
    let live = 0;
    g.MutationObserver = class {
      private disposed = false;
      constructor() { live += 1; }
      observe(): void {}
      disconnect(): void {
        if (!this.disposed) {
          this.disposed = true;
          live -= 1;
        }
      }
    };
    const bridge = { setLaunchBackground: vi.fn(async () => undefined) };
    const cleanupBootOne = startLaunchThemeReporter(bridge, {} as HTMLElement);
    const cleanupBootTwo = startLaunchThemeReporter(bridge, {} as HTMLElement);
    expect(live, 'every start installs its own observer').toBe(2);
    cleanupBootOne();
    expect(live, 'the prior boot handle releases its own observer only').toBe(1);
    cleanupBootOne();
    expect(live, 'cleanup handles are idempotent').toBe(1);
    cleanupBootTwo();
    expect(live, 'the current boot releases down to zero').toBe(0);
  });

  // Observer-count pin via the cleanupRenderer registry: main.ts must capture
  // the handle into the module-level registry AND run it there, so every flow
  // that already calls cleanupRenderer (gate-failure teardown, HMR dispose,
  // beforeunload) disposes the reporter observer. Same source-law idiom as
  // main.test.ts uses for boot-shape tripwires.
  it('phlix-windows-040: main.ts registers the handle in the cleanupRenderer lifecycle registry', () => {
    const source = readFileSync(path.resolve(__dirname, '../../src/renderer/main.ts'), 'utf8');
    // The boot call site must capture the unsubscribe — a dropped return value
    // (the pre-cure shape `startLaunchThemeReporter(window.electronAPI);` as a
    // bare statement) is the permanent regression tripwire.
    expect(source).toMatch(/_cleanupThemeReporter\s*=\s*startLaunchThemeReporter\(/);
    const bareCall = source.match(/^\s*startLaunchThemeReporter\(/m);
    expect(bareCall, 'no boot path may discard the reporter handle').toBeNull();
    // cleanupRenderer — the registry re-boot flows already run — must fire the
    // slot and null it, mirroring the bridge/deeplink siblings.
    const cleanup = source.match(/function cleanupRenderer\(\): void \{([\s\S]*?)\n\}/);
    expect(cleanup, 'cleanupRenderer changed shape — re-anchor the observer-dispose pin').not.toBeNull();
    expect(cleanup![1]).toContain('_cleanupThemeReporter?.();');
    expect(cleanup![1]).toContain('_cleanupThemeReporter = null;');
  });
});
