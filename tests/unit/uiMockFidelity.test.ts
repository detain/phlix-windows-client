/**
 * S-win-038 (phlix-windows-020): mock-fidelity guard for the @phlix/ui /
 * @phlix/contracts test mocks.
 *
 * The finding: the three founding suites (main.test.ts, PiPButton.test.tsx,
 * electronBridge.test.ts) hand-roll `vi.mock('@phlix/ui')` /
 * `vi.mock('@phlix/contracts')` factories and store fakes. Nothing tied those
 * hand-rolled shapes to the INSTALLED package typings, so a mock could drift
 * into invented surface (the historical `currentItem` fake-field — a key the
 * real setup store never returned) or drop a key the source under test really
 * imports, and the suite would still pass while testing a module shape that
 * does not exist.
 *
 * WHAT THIS GUARD PINS (nothing more is claimed):
 *   1. No invention — every key a mocked ui/contracts factory provides is a
 *      real export of the installed dist/index.d.ts, and every key of a
 *      usePlayerStore fake is a member of the installed setup-store return
 *      type.
 *   2. Coverage — every VALUE import src/renderer/main.ts,
 *      src/renderer/components/PiPButton.tsx and src/renderer/electronBridge.ts
 *      take from the mocked packages exists in the mock factory that stands in
 *      for it. Drop a mocked key the source imports and this arm reddens — the
 *      mutation proof from the acceptance.
 *   3. Arity honesty — where the mock declares a parameter list, it never
 *      claims more input surface than the installed typing declares.
 *   4. Currency pins — the exact installed shapes this guard encodes at pin
 *      @phlix/ui v1.1.1 / @phlix/contracts v0.5.9 (arities + the store members
 *      the fakes model). Upstream signature moves must redden THIS arm.
 *
 * PIN DUTY (mirror of electronMockFidelity.test.ts's duty): the fidelity pins
 * below encode the installed v1.1.1 / v0.5.9 shapes. The RE-PIN commit owns
 * their rotation — when the pins move, update this file in the same change.
 *
 * This test does NOT import the mocked packages at runtime — it scans the
 * installed .d.ts text and the mock-site source text (the surface the CI
 * typecheck and vitest resolution actually consume).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  parseRealExports,
  storeMembers,
  valueImports,
  mockFactoryBody,
  objectEntries,
  declaredArity,
  functionReturnedObjectBody
} from '../support/mockShapeProbe';

const UI_PIN = '1.1.1';
const CONTRACTS_PIN = '0.5.9';

const uiExports = parseRealExports('node_modules/@phlix/ui/dist/index.d.ts');
const contractsExports = parseRealExports('node_modules/@phlix/contracts/dist/index.d.ts');
const playerStoreMembers = storeMembers(
  'node_modules/@phlix/ui/dist/stores/usePlayerStore.d.ts',
  'usePlayerStore'
);

/** Each @phlix/ui mock site and the source file it stands in for. */
const uiMockSites = [
  { testFile: 'tests/unit/main.test.ts', srcFile: 'src/renderer/main.ts' },
  { testFile: 'tests/unit/PiPButton.test.tsx', srcFile: 'src/renderer/components/PiPButton.tsx' },
  { testFile: 'tests/unit/electronBridge.test.ts', srcFile: 'src/renderer/electronBridge.ts' }
] as const;

const siteData = uiMockSites.map((site) => {
  const testSource = readFileSync(site.testFile, 'utf8');
  const body = mockFactoryBody(testSource, '@phlix/ui');
  return {
    ...site,
    testSource,
    entries: objectEntries(body)
  };
});

const contractsTestSource = readFileSync('tests/unit/main.test.ts', 'utf8');
const contractsEntries = objectEntries(mockFactoryBody(contractsTestSource, '@phlix/contracts'));

describe('S-win-038: ui/contracts mock fidelity vs installed typings', () => {
  it('the installed packages are at the pin this guard encodes', () => {
    const uiPkg = JSON.parse(readFileSync('node_modules/@phlix/ui/package.json', 'utf8')) as { version: string };
    const contractsPkg = JSON.parse(readFileSync('node_modules/@phlix/contracts/package.json', 'utf8')) as { version: string };
    expect(uiPkg.version, `@phlix/ui moved off ${UI_PIN} — rotate this guard's pins in the re-pin commit`).toBe(UI_PIN);
    expect(contractsPkg.version, `@phlix/contracts moved off ${CONTRACTS_PIN} — rotate this guard's pins in the re-pin commit`).toBe(CONTRACTS_PIN);
  });

  it('no invention: every mocked @phlix/ui key is a real v1.1.1 export', () => {
    for (const site of siteData) {
      expect(site.entries.length, `${site.testFile}: ui mock factory parsed empty — probe broken, not passing`).toBeGreaterThan(0);
      for (const entry of site.entries) {
        expect(
          uiExports.has(entry.key),
          `${site.testFile} mocks '@phlix/ui' key '${entry.key}' but node_modules/@phlix/ui/dist/index.d.ts does not export it`
        ).toBe(true);
      }
    }
  });

  it('no invention: every mocked @phlix/contracts key is a real v0.5.9 export', () => {
    expect(contractsEntries.length).toBeGreaterThan(0);
    for (const entry of contractsEntries) {
      expect(
        contractsExports.has(entry.key),
        `main.test.ts mocks '@phlix/contracts' key '${entry.key}' but node_modules/@phlix/contracts/dist/index.d.ts does not export it`
      ).toBe(true);
    }
  });

  it('coverage: each ui mock provides every @phlix/ui VALUE import its source under test makes', () => {
    // Mutation proof hook: delete a mocked key the source imports (e.g.
    // buildAdminRoutes from main.test.ts's factory) and this arm reddens.
    for (const site of siteData) {
      const srcText = readFileSync(site.srcFile, 'utf8');
      const imported = valueImports(srcText, '@phlix/ui');
      expect(imported.length, `${site.srcFile}: no @phlix/ui value imports found — probe broken`).toBeGreaterThan(0);
      const mocked = new Set(site.entries.map((e) => e.key));
      for (const name of imported) {
        expect(
          mocked.has(name),
          `${site.srcFile} value-imports '${name}' from @phlix/ui but ${site.testFile}'s vi.mock factory no longer provides it`
        ).toBe(true);
      }
    }
  });

  it('coverage: the contracts mock provides every @phlix/contracts VALUE import main.ts makes', () => {
    const srcText = readFileSync('src/renderer/main.ts', 'utf8');
    const imported = valueImports(srcText, '@phlix/contracts');
    expect(imported).toEqual(['buildPhlixHeaders']);
    const mocked = new Set(contractsEntries.map((e) => e.key));
    for (const name of imported) {
      expect(mocked.has(name), `main.ts imports '${name}' from @phlix/contracts but the mock dropped it`).toBe(true);
    }
  });

  it('arity: no mocked function declares more parameters than the installed typing', () => {
    for (const site of siteData) {
      for (const entry of site.entries) {
        const real = uiExports.get(entry.key);
        if (!real || real.kind !== 'function' || real.arity === null) continue;
        const mockArity = declaredArity(entry.value, site.testSource);
        if (mockArity === null) continue; // object/primitive stub — no params to over-claim
        expect(
          mockArity,
          `${site.testFile} mocks '${entry.key}' with ${mockArity} declared params but @phlix/ui ${UI_PIN} declares ${real.arity}`
        ).toBeLessThanOrEqual(real.arity);
      }
    }
    for (const entry of contractsEntries) {
      const real = contractsExports.get(entry.key);
      if (!real || real.kind !== 'function' || real.arity === null) continue;
      const mockArity = declaredArity(entry.value, contractsTestSource);
      if (mockArity === null) continue;
      expect(mockArity, `main.test.ts mocks '${entry.key}' over-claiming params vs @phlix/contracts ${CONTRACTS_PIN}`).toBeLessThanOrEqual(real.arity);
    }
  });

  it('store fakes: every usePlayerStore fake key is a member of the installed setup-store return type', () => {
    for (const site of siteData) {
      const entry = site.entries.find((e) => e.key === 'usePlayerStore');
      expect(entry, `${site.testFile}: ui mock no longer provides usePlayerStore — re-derive this guard`).toBeDefined();
      const fakeBody = functionReturnedObjectBody(entry!.value, site.testSource);
      for (const fakeEntry of objectEntries(fakeBody)) {
        expect(
          playerStoreMembers.has(fakeEntry.key),
          `${site.testFile}'s usePlayerStore fake carries '${fakeEntry.key}' but usePlayerStore.d.ts (v${UI_PIN}) declares no such member — the historical currentItem drift`
        ).toBe(true);
        const fakeArity = declaredArity(fakeEntry.value, site.testSource);
        const realArity = playerStoreMembers.get(fakeEntry.key);
        if (fakeArity !== null && realArity !== null) {
          expect(
            fakeArity,
            `${site.testFile}'s fake '${fakeEntry.key}' declares ${fakeArity} params but the store types ${realArity}`
          ).toBeLessThanOrEqual(realArity);
        }
      }
    }
  });

  it('currency pins: the exact v1.1.1 / v0.5.9 shapes this guard encodes', () => {
    // If upstream moves any of these, THIS arm reddens and the re-pin commit
    // rotates the guard — same duty electronMockFidelity.test.ts carries.
    expect(uiExports.get('createPhlixApp')).toMatchObject({ kind: 'function', arity: 1 });
    expect(uiExports.get('buildAdminRoutes')).toMatchObject({ kind: 'function', arity: 3 });
    expect(uiExports.get('buildHubAdminRoutes')).toMatchObject({ kind: 'function', arity: 2 });
    for (const page of ['LibraryScanPage', 'MyServersPage', 'FederationPage', 'ManageSharesPage', 'SharedWithMePage', 'InviteLinksPage', 'AcceptInvitePage', 'FederationSharesPage', 'ServerDetailPage']) {
      expect(uiExports.get(page), `@phlix/ui ${UI_PIN} must still export const ${page}`).toMatchObject({ kind: 'value' });
    }
    expect(contractsExports.get('buildPhlixHeaders')).toMatchObject({ kind: 'function', arity: 1 });

    // The store members the fakes model, with the arities they rely on.
    for (const member of ['current', 'playing', 'position', 'duration']) {
      expect(playerStoreMembers.has(member), `usePlayerStore ${UI_PIN} lost member '${member}'`).toBe(true);
    }
    expect(playerStoreMembers.get('play')).toBe(0);
    expect(playerStoreMembers.get('pause')).toBe(0);
    expect(playerStoreMembers.get('closePlayer')).toBe(0);
    expect(playerStoreMembers.get('seekBy')).toBe(1);
  });
});
