/**
 * @vitest-environment node
 *
 * Tests for the minimize-to-tray preference persistence.
 *
 * Verifies:
 * - isQuitting is a separate in-memory flag (never persisted)
 * - minimizeToTray preference round-trips through electron-store
 * - isQuitting is never written to electron-store
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const PROJECT_ROOT = resolve(__dirname, '../..');

// ---------------------------------------------------------------------------
// Helper: extract electron-store get/set calls from main source
// ---------------------------------------------------------------------------

function extractStoreSetKeys(content: string): string[] {
  const keys: string[] = [];
  // Match store.set(...) calls — capture the first string argument (the key)
  const regex = /store\.set\s*\(\s*['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    keys.push(match[1]);
  }
  return keys;
}

const mainSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8');
// windows-024 (S-win-042): the tray context menu template (its Quit row and
// the two toggle rows) moved to the invokable builder in
// src/main/transportSurfaces.ts; index.ts supplies the quit closure and the
// View-menu twin. The laws below span both files — scan surfacesSource too.
const surfacesSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/transportSurfaces.ts'), 'utf-8');

describe('minimizeToTray persistence', () => {
  describe('isQuitting is a separate in-memory flag', () => {
    it('isQuitting is declared at module level and never passed to store.set', () => {
      // Verify isQuitting variable exists in main source
      expect(mainSource).toContain('isQuitting');

      // Verify isQuitting is never written to electron-store
      const storeSetKeys = extractStoreSetKeys(mainSource);
      expect(storeSetKeys).not.toContain('isQuitting');
    });

    it('isQuitting is set to true only in tray Quit click and before-quit handler', () => {
      // isQuitting = true in tray Quit click (label now resolves via src/main/i18n —
      // exact English value pinned by tests/unit/mainI18n.test.ts).
      // windows-024 (S-win-042): the row is built in transportSurfaces.ts and
      // hands over to this file's `quit` closure, so the law is two links:
      // the row's click is the injected quit, and quit sets the latch.
      expect(surfacesSource).toMatch(/\{\s*label:\s*t\(\s*['"]tray\.quit['"]\s*\)\s*,\s*click:\s*quit\s*\}/);
      expect(mainSource).toMatch(/quit:\s*\(\)\s*=>\s*\{[^}]*isQuitting\s*=\s*true/s);

      // isQuitting = true in before-quit
      expect(mainSource).toMatch(/app\.on\s*\(\s*['"]before-quit['"]\s*,\s*\(\)\s*=>\s*\{[^}]*isQuitting\s*=\s*true/s);
    });

    it('close handler checks !isQuitting before preventing default', () => {
      // The close handler must check !isQuitting to allow actual quit
      expect(mainSource).toMatch(/if\s*\(\s*!\s*isQuitting\s*&&\s*store\.get\s*\(\s*['"]minimizeToTray['"]/);
    });

    it('close handler releases the power blocker only in the non-tray arm (windows-007)', () => {
      // windows-007 (S-win-008): minimizing to tray hides the window while
      // the transport may keep playing — the blocker release must sit in the
      // ELSE arm of the tray decision, never before it. The behavioral
      // retention legs live in tests/unit/powerSaveBlocker.test.ts; this pin
      // guards the close-body shape from the tray side.
      const closeHandler = mainSource.match(/mainWindow\.on\s*\(\s*['"]close['"][\s\S]*?\n\s\s\}\);/);
      expect(closeHandler, 'close handler body').not.toBeNull();
      const body = closeHandler![0];
      const trayArm = body.indexOf('event.preventDefault()');
      const release = body.indexOf('ensurePowerBlocker(false)');
      expect(trayArm).toBeGreaterThan(-1);
      expect(release).toBeGreaterThan(-1);
      expect(trayArm).toBeLessThan(release);
      // The release must be gated behind the tray decision, not unconditional:
      // it lives after the `} else {` that closes the minimize-to-tray arm.
      const elseArm = body.indexOf('} else {');
      expect(elseArm).toBeGreaterThan(trayArm);
      expect(elseArm).toBeLessThan(release);
    });
  });

  describe('minimizeToTray preference round-trips through electron-store', () => {
    it('minimizeToTray is read from store with correct default (true)', () => {
      // minimizeToTray should be read with default true
      const minimizeToTrayGets = mainSource.match(/store\.get\s*\(\s*['"]minimizeToTray['"]\s*,\s*true\s*\)/g);
      expect(minimizeToTrayGets).not.toBeNull();
      expect(minimizeToTrayGets!.length).toBeGreaterThan(0);
    });

    it('minimizeToTray default is true in all store.get calls', () => {
      const regex = /store\.get\s*\(\s*['"]minimizeToTray['"]\s*,\s*(\w+)\s*\)/g;
      const defaults: string[] = [];
      let match: RegExpExecArray | null;
      while ((match = regex.exec(mainSource)) !== null) {
        defaults.push(match[1]);
      }
      expect(defaults.every(d => d === 'true')).toBe(true);
    });
  });

  describe('isQuitting is never persisted', () => {
    it('store.set is never called with isQuitting', () => {
      const storeSetKeys = extractStoreSetKeys(mainSource);
      expect(storeSetKeys).not.toContain('isQuitting');
    });

    it('the old buggy pattern (store.set("minimizeToTray", false) on quit) is removed', () => {
      // The two buggy patterns: tray Quit click and before-quit
      // Both should no longer set minimizeToTray to false
      // The only store.set(minimizeToTray, ...) calls should be the tray checkbox click
      // which sets it to menuItem.checked (a boolean, not hardcoded false)
      const buggyPattern = /store\.set\s*\(\s*['"]minimizeToTray['"]\s*,\s*false\s*\)/g;
      const matches = mainSource.match(buggyPattern);
      expect(matches).toBeNull();
    });
  });

  describe('tray context menu checkbox', () => {
    it('tray menu includes a Minimize to Tray checkbox bound to store', () => {
      // The tray context menu should have a checkbox item for minimizeToTray
      // (label now resolves via src/main/i18n — exact English value pinned by tests/unit/mainI18n.test.ts)
      // Review batch-4 (M6): the tray item and its View-menu twin are now cut
      // from the SAME single-source builder — a literal-shape pin on the old
      // inline checkbox object re-anchors to the builder wiring. The
      // type: 'checkbox' shape and the store round-trip are pinned
      // behaviorally (checked follows the store; click persists) by
      // tests/unit/menuTraySurfaces.test.ts.
      expect(mainSource).toMatch(/makeToggleMenuItem\(\s*'minimizeToTray',\s*t\(\s*'tray\.minimizeToTray'\s*\)\s*\)/);
      expect(mainSource).toMatch(/function makeToggleMenuItem[\s\S]*?type:\s*'checkbox'/);
      // The builder must be used by BOTH surfaces (tray template + app menu).
      // windows-024 (S-win-042): the tray half now reaches it through the
      // builder's injected `toggleItem` dep — count the two call shapes over
      // the union, still exactly 2.
      const trayLegs = (surfacesSource.match(/toggleItem\(\s*'minimizeToTray'/g) ?? []).length;
      const appMenuLegs = (mainSource.match(/makeToggleMenuItem\(\s*'minimizeToTray'/g) ?? []).length;
      expect(trayLegs + appMenuLegs).toBe(2);
    });

    it('checkbox click handler writes the new value back to store', () => {
      // The checkbox click should persist the newly checked value — via the
      // shared builder now (behavior pin in menuTraySurfaces.test.ts).
      expect(mainSource).toMatch(/click:\s*\(menuItem\)\s*=>\s*\{[\s\S]*?store\.set\(key, menuItem\.checked\)/);
    });
  });
});
