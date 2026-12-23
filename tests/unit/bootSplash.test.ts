/**
 * @vitest-environment node
 *
 * M-WINDOWS-01 (review windows__casualgamer m1): on a slow/unreachable
 * server the user stared at a dark empty frame for up to the full
 * version-check timeout — boot() awaits config IPC + the version gate BEFORE
 * app.mount(), and index.html painted nothing until then.
 *
 * Cure: a static, PRE-JS boot surface in src/renderer/index.html — the brand
 * wordmark plus an animation-only spinner (no prose, so nothing to
 * localize). It lives as a SIBLING of #phlix-app (tests/smoke/boot.spec.ts
 * treats children of #phlix-app as the "renderer booted" proof; a placeholder
 * inside the mount point would make that assertion vacuous). boot() removes
 * it once Vue owns the window; the incompatible-server screen removes it too
 * (it renders in place of mounting).
 *
 * Pins here are doc-shape + removal-site guards; the visual boot itself is
 * covered by the Playwright smoke leg, which now additionally waits for the
 * splash to DETACH.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const PROJECT_ROOT = resolve(__dirname, '../..');
const indexHtml = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/index.html'), 'utf-8');
const mainTs = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/main.ts'), 'utf-8');
const smoke = readFileSync(resolve(PROJECT_ROOT, 'tests/smoke/boot.spec.ts'), 'utf-8');

describe('static boot splash (M-WINDOWS-01)', () => {
  it('index.html ships a #boot-splash sibling BEFORE #phlix-app', () => {
    expect(indexHtml).toMatch(/id="boot-splash"/);
    expect(indexHtml.indexOf('id="boot-splash"')).toBeLessThan(indexHtml.indexOf('id="phlix-app"'));
  });

  it('the splash is animation + brand only — zero prose to localize', () => {
    const splash = indexHtml.slice(indexHtml.indexOf('<div id="boot-splash"'), indexHtml.indexOf('<div id="phlix-app"'));
    // The only human-readable text is the wordmark itself.
    const textNodes = splash.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(textNodes).toBe('Phlix');
  });

  // windows__gameux 4[m] (MW-088): the pre-JS wait must be ANNOUNCED. The div
  // formerly carried aria-hidden="true" — total silence for up to ~5s on an
  // opened window. role=status + one fixed aria-label now announces it; the
  // zero-visible-prose law above still holds (label is an attribute, not a
  // text node).
  it('the splash announces the boot wait to assistive tech', () => {
    const start = indexHtml.indexOf('<div id="boot-splash"');
    const splashTag = indexHtml.slice(start, indexHtml.indexOf('>', start));
    expect(splashTag).toContain('role="status"');
    expect(splashTag).toContain('aria-label="Loading Phlix"');
    expect(splashTag, 'aria-hidden would contradict the status announcement').not.toContain('aria-hidden');
  });

  it('the spinner honors reduced-motion and paints on the boot background', () => {
    expect(indexHtml).toMatch(/prefers-reduced-motion:\s*reduce/);
    // Same dark the BrowserWindow backgroundColor uses (#1a1a2e, main/index.ts).
    expect(indexHtml).toMatch(/#1a1a2e/);
  });

  it('boot() removes the splash once the Vue app mounts', () => {
    const mountIdx = mainTs.indexOf("app.mount('#phlix-app')");
    expect(mountIdx).toBeGreaterThan(-1);
    expect(mainTs.slice(mountIdx, mountIdx + 400)).toMatch(/getElementById\('boot-splash'\)[\s\S]*\.remove\(\)/);
  });

  it('renderIncompatibleServerScreen removes the splash too (it replaces mounting)', () => {
    const fnIdx = mainTs.indexOf('function renderIncompatibleServerScreen');
    expect(fnIdx).toBeGreaterThan(-1);
    expect(mainTs.slice(fnIdx, fnIdx + 500)).toMatch(/getElementById\('boot-splash'\)[\s\S]*\.remove\(\)/);
  });

  it('the smoke leg waits for the splash to detach before claiming boot', () => {
    expect(smoke).toMatch(/#boot-splash.*detached/s);
  });
});

// S-win-014 (review windows-012): the pre-JS splash is only the FIRST paint.
// boot() used to await the version gate serially before anything else
// existed, so on a slow/unreachable saved server the window held nothing but
// this static splash for up to the full 5s timeout. The cure keeps the gate
// (enforcement unchanged — main.test.ts pins the verdict paths) and moves the
// RENDERING: boot() pins the locale, mounts the boot shell (which retires the
// splash and shows the localized 'checking server…' status), and only THEN
// awaits the verdict. Pins here are static order guards; the behavioral
// deferred-promise proof lives in main.test.ts.
describe('boot shell before the version gate (S-win-014)', () => {
  it('boot() mounts the shell BEFORE awaiting the gate verdict', () => {
    const mountAt = mainTs.indexOf('mountBootShell(');
    const gateAt = mainTs.indexOf('await checkVersion()');
    expect(mountAt, 'boot() must mount the shell').toBeGreaterThan(-1);
    expect(gateAt, 'the serial gate await is still there (enforcement law)').toBeGreaterThan(-1);
    expect(mountAt, 'shell paint must precede the gate await').toBeLessThan(gateAt);
  });

  it('the locale pass precedes the shell mount — the status label is localized, not English-by-accident', () => {
    const localeAt = mainTs.indexOf('setWindowLocale(locale)');
    const shellAt = mainTs.indexOf('mountBootShell(');
    expect(localeAt).toBeGreaterThan(-1);
    expect(localeAt, 'catalog pinned before tWin reads it').toBeLessThan(shellAt);
    // The shell's label is the catalog key, never a hardcoded string.
    expect(mainTs.slice(shellAt, shellAt + 60)).toContain("tWin('boot.checkingServer')");
  });

  it('every window owner retires the shell: Vue mount, incompatible screen, boot-failure panel, both resumed-boot rejection arms', () => {
    // S-win-014 r1 [minor]: this pin used to freeze the call-site count at
    // exactly 3 — a census, not the law. The law is per-owner ("EVERY
    // surface that takes ownership retires it", bootScreenStyle.ts), and an
    // exact count certifies whichever owners happen to exist: r1's major
    // (two resumed-boot rejection arms missing) sat under the "3" and green.
    // Floor the census, then pin each owner where it lives.
    expect(mainTs.match(/removeBootShell\(\)/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
    // Owner 1 — the Vue mount: retirement sits with the splash removal (same task).
    const mountIdx = mainTs.indexOf("app.mount('#phlix-app')");
    expect(mountIdx).toBeGreaterThan(-1);
    const between = mainTs.slice(mountIdx, mountIdx + 400);
    expect(between).toMatch(/getElementById\('boot-splash'\)[\s\S]*\.remove\(\);\s*\n\s*(\/\/[^\n]*\n\s*)*removeBootShell\(\)/);
    // Owner 2 — the incompatible screen at render time (it replaces mounting).
    const screenIdx = mainTs.indexOf('function renderIncompatibleServerScreen');
    expect(screenIdx).toBeGreaterThan(-1);
    expect(mainTs.slice(screenIdx, screenIdx + 700)).toContain('removeBootShell()');
    // Owner 3 — the boot-failure panel.
    const failIdx = mainTs.indexOf('export function renderBootFailure');
    expect(failIdx).toBeGreaterThan(-1);
    expect(mainTs.slice(failIdx, failIdx + 700)).toContain('removeBootShell()');
    // Owners 4 + 5 (r1 major): the resumed-boot rejection arms inside the
    // incompatible screen. The Retry/Change clicks re-run boot(), which
    // paints the shell before the gate; a rejection from there on strands
    // the fixed overlay over the still-visible screen unless the arm hands
    // the window back. Pin each arm's body, anchored on its log line.
    const retryArm = mainTs.indexOf("log.error('[Boot] Resumed boot failed:', err);");
    expect(retryArm, 'Retry rejection arm shape changed — re-check the shell-retirement pin').toBeGreaterThan(-1);
    expect(mainTs.slice(retryArm, retryArm + 1200)).toContain('removeBootShell()');
    const changeArm = mainTs.indexOf("log.error('[Boot] Change-server attempt failed:', err);");
    expect(changeArm, 'Change-server rejection arm shape changed — re-check the shell-retirement pin').toBeGreaterThan(-1);
    expect(mainTs.slice(changeArm, changeArm + 1200)).toContain('removeBootShell()');
  });

  it('the gate verdict still blocks the app UI (enforcement law pin survives the reorder)', () => {
    // The early-return arm must still render the incompatible screen — the
    // reorder moved WHEN the shell paints, never WHAT a refusal does.
    const gate = mainTs.match(/if \(!versionCheck\.compatible\) \{([\s\S]*?)\n {4}\}/);
    expect(gate, 'version-gate block shape changed — re-check the enforcement pin').not.toBeNull();
    expect(gate![1]).toContain('renderIncompatibleServerScreen(versionCheck');
  });
});
