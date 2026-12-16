/**
 * @vitest-environment node
 *
 * Lane S450 lockwalk guard — the committed package-lock.json must be
 * self-consistent with every @phlix/* github-tag request it (or the root
 * package.json) declares. See scripts/lockwalk.mjs for the rule set; in short:
 * the lock once shipped with the hoisted @phlix/syncplay resolution at 0.1.2
 * while @phlix/ui v0.99.1's manifest requested `#v0.1.4`, and npm 11 never
 * self-heals that divergence. The S442 ratified contracts hoist exception
 * retired at the W82 re-pin (ui v0.99.2 requests `#v0.4.6` outright), then the
 * exact same divergence class returned on the contracts v0.5.0 re-pin (2026-09-23):
 * ui v0.99.5's manifest still requests `#v0.4.7` while the direct pin advanced —
 * re-ratified exact-match per the written rule, CARRIED at the v0.5.1 re-pin
 * (retirement condition checked, did not fire), RETIRED at the ui v0.99.6 re-pin
 * (2026-09-24: ui requests the direct pin `#v0.5.1` outright, byte-equality restored,
 * map present-but-empty), RE-ADDED at the contracts v0.5.2 re-pin (2026-09-25: the
 * direct pin advanced past ui's still-#v0.5.1 request, so the divergence class — and
 * its single exact-match waiver — were back), and RETIRED AGAIN at the ui v0.99.7
 * re-pin (2026-09-25: ui v0.99.7 requests the direct pin `#v0.5.2` outright, measured
 * via git show at bc1d29bf — the waiver's written law had then fired three times;
 * byte-equality restored, map present-but-empty), CARRIED at the ui v0.99.8 re-pin
 * (2026-09-30: v0.99.8 requests `#v0.5.2` outright too, measured via git show at
 * a580410f), ENDED at the contracts v0.5.3 re-pin (2026-10-01: the direct pin
 * advanced to `#v0.5.3` while installed ui v0.99.8 still speaks `#v0.5.2` — the
 * divergence class returned for the fourth time under the same law, re-ratified as a
 * fresh exact-match waiver keyed @v0.5.2, version AND sha of the hoisted 0.5.3@430981e
 * copy), and RETIRED AGAIN at the ui v0.99.9 re-pin (2026-10-03: ui v0.99.9 requests
 * the direct pin `#v0.5.3` outright, measured via git show at cc931723 — the waiver's
 * written law had then fired four times; byte-equality restored, map
 * present-but-empty), CARRIED at the ui v0.99.10 re-pin (2026-10-14: ui v0.99.10
 * still requests `#v0.5.3` outright, measured via git show at 18c76eb0), and CARRIED
 * AGAIN at the contracts v0.5.4 + ui v0.99.12 re-pin (2026-11-02: root advanced to
 * `#v0.5.4` while ui v0.99.12 requests that same tag outright, measured via git show at
 * 1f0046c5 — byte-equality holds, no waiver existed to retire, the map rides present-but-
 * empty; the hoisted syncplay node advanced 0.1.5→0.1.6 through the S450-class targeted
 * `npm update @phlix/syncplay --package-lock-only` because npm never self-heals
 * unsatisfied git-tag edges), and CARRIED again at the ui v0.99.13 re-pin (2026-11-02:
 * the direct pins do not move — ui v0.99.13 requests `#v0.5.4` and `#v0.1.6` outright,
 * measured via git show at e30bae9f AND independently off the installed
 * node_modules/@phlix/ui/package.json — byte-equality holds, the map rides present-but-empty),
 * and CARRIED once more at the contracts v0.5.5 + ui v0.99.14 phase-3 cascade (2026-11-04: root
 * advances to `#v0.5.5` while ui v0.99.14 requests that same tag outright, measured via git show
 * at a437b995 AND independently off the installed node_modules/@phlix/ui/package.json — the
 * SEVENTH straight equality-era move, the map rides present-but-empty; the hoisted syncplay node
 * then carried 0.1.6@08168774), and CARRIED ONCE MORE at the ui v0.99.15 gate-3 wave (2026-11-04:
 * contracts equality holds EIGHTH straight — root stays `#v0.5.5`, ui v0.99.15 requests it outright,
 * measured via git show at 36c04fbe — map present-but-empty; the syncplay edge ADVANCES: ui v0.99.15's
 * manifest words are `#v0.1.7`, so the hoisted node followed ui to 0.1.7@1a80b1d1 through the S450-class
 * targeted advance — still plain rule 1, requested == resolved, zero waivers on all four edges),
 * and CARRIED ONCE MORE at the contracts v0.5.6 + ui v0.99.16 wave-5 cascade (2026-11-04: BOTH contracts
 * edges move TOGETHER — root advances to `#v0.5.6` and ui v0.99.16 requests that same tag outright,
 * measured via git show at 4d89b3a7 AND independently off the installed node_modules/@phlix/ui/package.json
 * — the NINTH straight equality-era move, map present-but-empty; the syncplay edge rides ui's unchanged
 * `#v0.1.7` request; 0.1.7@1a80b1d1 untouched. Zero ratified hoists on all four edges; the walker
 * measures green), and CARRIED ONCE MORE at the ui v0.99.17 re-pin (2026-11-06: contracts HELD at
 * `#v0.5.6` and ui v0.99.17 requests that same tag outright — measured via git show at b958fb57 AND
 * independently off the installed node_modules/@phlix/ui/package.json — the TENTH straight equality-era
 * move, map present-but-empty; the syncplay edge still rides the unchanged `#v0.1.7` request;
 * 0.1.7@1a80b1d1 untouched. Zero ratified hoists on all four edges; the walker measures green),
 * and CARRIED ONCE MORE at the ui v0.99.19 re-pin (2026-11-06, the playback-cure program's final
 * consumer wave: contracts HELD at `#v0.5.6` and ui v0.99.19 requests that same tag outright —
 * measured via git show at a6c9d466 AND independently off the installed node_modules/@phlix/ui/package.json
 * — the ELEVENTH straight equality-era move, map present-but-empty; the syncplay edge still rides the
 * unchanged `#v0.1.7` request; 0.1.7@1a80b1d1 untouched. Zero ratified hoists on all four edges; the
 * walker measures green),
 * and CARRIED ONCE MORE at the ui v0.99.20 re-pin (2026-11-06, the playback program's URL-contract
 * consumer wave: contracts HELD at `#v0.5.6` and ui v0.99.20 requests that same tag outright —
 * measured via git show at e48d8d02 AND independently off the installed node_modules/@phlix/ui/package.json
 * — the TWELFTH straight equality-era move, map present-but-empty; the syncplay edge still rides the
 * unchanged `#v0.1.7` request; 0.1.7@1a80b1d1 untouched. Zero ratified hoists on all four edges; the
 * walker measures green),
 * and CARRIED ONCE MORE at the ui v0.99.21 re-pin (2026-11-06, the theme-persist consumer
 * wave: contracts HELD at `#v0.5.6` and ui v0.99.21 requests that same tag outright —
 * measured via git show at 01acaa12 AND independently off the installed node_modules/@phlix/ui/package.json
 * — the THIRTEENTH straight equality-era move, map present-but-empty; the syncplay edge still rides the
 * unchanged `#v0.1.7` request; 0.1.7@1a80b1d1 untouched. Zero ratified hoists on all four edges; the
 * walker measures green),
 * and CARRIED ONCE MORE at the ui v0.99.22 re-pin (2026-11-06, the owner's player-fps wave: contracts
 * HELD at `#v0.5.6` and ui v0.99.22 requests that same tag outright — measured off the installed
 * node_modules/@phlix/ui/package.json — the FOURTEENTH straight equality-era move, map present-but-empty;
 * the walker measured green),
 * and CARRIED ONCE MORE at the contracts v0.5.7 + ui v0.99.25 wave (2026-11-09: BOTH contracts edges move
 * TOGETHER — root advances to `#v0.5.7` and ui v0.99.25 requests that same tag outright, measured via
 * git show at 6e1ce2d8, off the codeload tag payload package.json AND independently off the installed
 * node_modules/@phlix/ui/package.json — the FIFTEENTH straight equality-era move, map present-but-empty;
 * the syncplay edge still rides the unchanged `#v0.1.7` request; 0.1.7@1a80b1d1 untouched. Zero ratified
 * hoists on all four edges; the walker measures green),
 * and CARRIED ONCE MORE at the ui v0.99.26 re-pin (2026-11-10: ui v0.99.26's manifest STILL requests
 * `#v0.5.7` outright — root's contracts pin UNMOVED at the same tag — measured via git show at
 * dc2e70fe AND off the installed node; the SIXTEENTH straight equality-era move; the syncplay edge
 * still rides the unchanged `#v0.1.7` request; zero ratified hoists; the walker measures green),
 * and CARRIED ONCE MORE at the ui v0.99.27 re-pin (2026-11-11: ui v0.99.27's manifest STILL requests
 * `#v0.5.7` outright — root's contracts pin UNMOVED at the same tag — measured via git show at
 * 1f906979 AND off the installed node; the SEVENTEENTH straight equality-era move; the syncplay
 * edge still rides the unchanged `#v0.1.7` request; zero ratified hoists; the walker measures green).
 * The denominators below pin that zero-waiver reality.
 *
 * Like tests/unit/contractsPin.test.mjs (its S442 sibling) this is plain Node
 * ESM outside the TypeScript project, so `npm run typecheck` never sees it
 * while vitest's `.test.mjs` glob does. No network: `--live` peel verification
 * is a lane/operator command, not CI's job.
 */

import { describe, it, expect } from 'vitest';
import { walk, readRepoJson, EXPECTED, RATIFIED_HOISTS } from '../../scripts/lockwalk.mjs';

// Self-identifying lane marker (survives tokenisation as a plain string const).
const LANE_TOKEN = 'S450LOCKWALKX3V7';

const lock = readRepoJson('package-lock.json');
const pkg = readRepoJson('package.json');

// The hoisted contracts node's honest version at the v0.5.9 pin (field re-normalized
// at v0.5.2 by ac669ca and carried through v0.5.3 through v0.5.9 — read 0.5.9 at a7ec45cc,
// measured off the official codeload tarball and the installed node — the manifestVersion override era
// is over; see contractsPin.test.mjs).
const CONTRACTS_HONEST_VERSION = '0.5.9';

describe('S450 — lockwalk: resolutions match requested github-tag pins', () => {
  it('is the S450 lane guard', () => {
    expect(LANE_TOKEN).toMatch(/^S450/);
  });

  it('walks the real lock with zero findings', () => {
    const { findings, edges } = walk(lock);
    expect(findings).toEqual([]);
    // root -> contracts/ui, root -> (no direct syncplay), ui -> contracts/syncplay
    expect(edges.length).toBeGreaterThanOrEqual(4);
  });

  it('resolves @phlix/syncplay at the requested #v0.1.10 (the ui v1.1.0 edge, advanced from #v0.1.7 via the S450-class targeted advance)', () => {
    const entry = lock.packages['node_modules/@phlix/syncplay'];
    expect(entry.version).toBe('0.1.10');
    expect(entry.resolved).toBe(
      'git+ssh://git@github.com/detain/phlix-syncplay.git#c2fbc3e8aef504be9371e6ae77a28e7ac4579f0b',
    );
  });

  it('keeps the direct pins (root package.json vs lock root) identical', () => {
    for (const dep of Object.keys(EXPECTED)) {
      if (pkg.devDependencies[dep]) {
        expect(lock.packages[''].devDependencies[dep]).toBe(pkg.devDependencies[dep]);
      }
    }
  });

  it('carries no nested @phlix copies (single-resolution invariant)', () => {
    const nested = Object.keys(lock.packages).filter(
      (k) => /\/node_modules\/@phlix\/[\w-]+$/.test(k),
    );
    expect(nested).toEqual([]);
  });
});

describe('S450 — the walker discriminates (mutation proofs)', () => {
  it('REGRESSION: flags the original S450 defect (syncplay back at 0.1.2)', () => {
    const broken = structuredClone(lock);
    broken.packages['node_modules/@phlix/syncplay'] = {
      version: '0.1.2',
      resolved: 'git+ssh://git@github.com/detain/phlix-syncplay.git#2fdf70bfc90b4b736e7781b6685921d190a2f467',
    };
    const { findings } = walk(broken);
    expect(findings.some((f) => f.startsWith('request-vs-resolved:') && f.includes('@phlix/syncplay#v0.1.10'))).toBe(true);
  });

  it('REGRESSION: flags contracts resolution drift on BOTH edges via plain rule 1, in every direction', () => {
    // Since the ui v0.99.9 re-pin (carried at v0.99.10, advanced through the
    // contracts v0.5.4 + ui v0.99.12 re-pin, carried again at the ui v0.99.13
    // re-pin, carried once more at the contracts v0.5.5 + ui v0.99.14 cascade, carried at
    // the ui v0.99.15 gate-3 wave, carried at the wave-5 contracts v0.5.6 + ui v0.99.16
    // cascade, and carried once more at the ui v0.99.17 re-pin, again at the ui v0.99.19
    // re-pin and again at the ui v0.99.20 re-pin, and carried once more at the ui v0.99.21
    // re-pin and at the ui v0.99.22 re-pin (owner's player-fps wave, measured off the
    // installed node), and the edge ADVANCED with root at the contracts v0.5.7 + ui
    // v0.99.25 wave (2026-11-09), carried UNCHANGED at the ui v0.99.26 re-pin (2026-11-10),
    // carried once more at the ui v0.99.27 re-pin (2026-11-11)
    // BOTH contracts edges walk PLAIN rule 1:
    // root and ui
    // declare the identical `#v0.5.7` spec (byte-equality carried — the @v0.5.2 waiver
    // retired per its own written law when ui v0.99.9 requested the direct pin outright,
    // measured via git show at cc931723, equality re-confirmed at v0.99.12 requesting
    // `#v0.5.4` outright, measured via git show at 1f0046c5, carried at v0.99.13,
    // measured via git show at e30bae9f, carried at v0.99.14 requesting `#v0.5.5`
    // outright, measured via git show at a437b995, carried at v0.99.15 requesting it
    // outright (measured via git show at 36c04fbe), carried at the wave-5 v0.99.16
    // requesting `#v0.5.6` outright again (measured via git show at 4d89b3a7), carried
    // at v0.99.17 whose manifest still requests `#v0.5.6` outright (measured via
    // git show at b958fb57), carried once more at v0.99.19 whose manifest still requests
    // `#v0.5.6` outright (measured via git show at a6c9d466), and carried once more at
    // v0.99.20 whose manifest still requests `#v0.5.6` outright (measured via
    // git show at e48d8d02), and carried once more at v0.99.21 whose manifest still
    // requests `#v0.5.6` outright (measured via git show at 01acaa12; carried through the
    // owner's v0.99.22 re-pin at the same words, off the installed node), and the
    // v0.99.25 tag requested `#v0.5.7` outright — the edge advanced WITH root at that
    // together-move (measured via git show at 6e1ce2d8, off the codeload tag payload and
    // off the installed node), carried UNCHANGED at the v0.99.26 tag (same words, measured
    // via git show at dc2e70fe), and carried once more at this v0.99.27 tag (same words
    // again, measured via git show at 1f906979 AND off the installed node; no manifestVersion
    // override anywhere in the set, both fields honest at their tags). Three hand-edits of the
    // hoisted contracts node, each must go RED on BOTH edges:
    //  a) rolled back to the real v0.5.8 peel with that release's honest 0.5.8 field
    //     (the behind direction — the immediately-preceding pin, freshest rollback material);
    //  b) falsely claiming 0.4.7 at the current peel — a dead skew word from the
    //     v0.5.0/v0.5.1 era;
    //  c) sha-only drift under the honest version (a same-field foreign commit: the
    //     peel-naming branch fires on both edges).
    const mutated = [
      { version: '0.5.8', resolved: 'git+ssh://git@github.com/detain/phlix-contracts.git#e5a33809e9659ab40325aae4e92411b464ddbcd7' },
      { ...lock.packages['node_modules/@phlix/contracts'], version: '0.4.7' },
      { ...lock.packages['node_modules/@phlix/contracts'], resolved: 'git+ssh://git@github.com/detain/phlix-contracts.git#0000000000000000000000000000000000000000' },
    ];
    for (const edit of mutated) {
      const broken = structuredClone(lock);
      broken.packages['node_modules/@phlix/contracts'] = edit;
      const { findings } = walk(broken);
      const rv = findings.filter((f) => f.startsWith('request-vs-resolved:'));
      // Root requests #v0.5.9: plain rule 1 (no override — the wanted version reads
      // 0.5.9 straight off the tag).
      const rootEdge = rv.find((f) => f.includes('(root) requests @phlix/contracts#v0.5.9'));
      expect(rootEdge).toBeDefined();
      if (edit.version === CONTRACTS_HONEST_VERSION) {
        // Case (c): sha-only drift under the honest version — the peel naming fires.
        expect(rootEdge).toContain('not the pinned v0.5.9 peel a7ec45cc0f1db6f72b39eb8480d3f8051cd8c27a');
      } else {
        // Cases (a)/(b): wrong version line — rule 1 names the tag-derived truth.
        expect(rootEdge).toContain('pinned version line reads 0.5.9');
      }
      // ui requests the SAME #v0.5.7 words since the contracts v0.5.7 + ui v0.99.25
      // together-move — the edge rode `#v0.5.6` through the ui v0.99.16 re-pin (its own tag
      // manifest, measured via git show at 4d89b3a7), carried
      // at the ui v0.99.17 re-pin (its tag manifest requests `#v0.5.6` outright, measured
      // via git show at b958fb57), carried once more at the ui v0.99.19 re-pin (measured via
      // git show at a6c9d466) and carried once more at the ui v0.99.20 re-pin (measured via
      // git show at e48d8d02) and carried once more at the ui v0.99.21 re-pin (measured via
      // git show at 01acaa12), held at the owner's v0.99.22 re-pin (same words, off the
      // installed node), and ADVANCED to `#v0.5.7` with this v0.99.25 tag (measured via git
      // show at 6e1ce2d8, off the codeload tag payload AND off the installed
      // node_modules/@phlix/ui/package.json) — the identical
      // rule-1 edge must light on the ui edge too (mutating the single hoisted node
      // provably reds both requesters).
      // Since the ui v1.1.0 re-pin (2026-12-12, PLATE2-WINDOWS) BOTH contracts edges speak the
      // SAME `#v0.5.9` words: root pins it directly and ui v1.1.0's manifest requests that tag
      // OUTRIGHT (measured via git show at ad76a8b5 AND off the installed
      // node_modules/@phlix/ui/package.json; the lock's ui node records the same words); the
      // equality era CARRIES at the ui v1.1.1 re-pin (2026-12-16, uiwin wave — v1.1.1's words
      // byte-ident, measured via git show at 6f96158cf AND off the installed node). The
      // RATIFIED_HOISTS waiver FIRED per its own written retirement condition (fifth retirement),
      // plain rule 1 is restored on the ui edge, and mutating the single hoisted node provably
      // reds BOTH requesters through rule 1 — the ratified-hoist-drift branch must stay dark.
      const uiRule1 = rv.find((f) => f.includes('node_modules/@phlix/ui requests @phlix/contracts#v0.5.9'));
      expect(uiRule1).toBeDefined();
      const uiWaiverEdge = findings.find(
        (f) =>
          f.startsWith('ratified-hoist-drift:') &&
          f.includes('node_modules/@phlix/ui requests @phlix/contracts#v0.5.9'),
      );
      expect(uiWaiverEdge).toBeUndefined();
    }
  });

  it('REGRESSION: flags the ui lock version line moving off the honest tag-derived truth', () => {
    // v1.1.1 re-pin truth (equality era carried from the ui v1.1.0 re-pin; honest-field era
    // carried from v0.99.7): the tag manifest's
    // `version` field is HONEST — it reads
    // 1.1.1 at 6f96158cf (measured via git show), carrying the honest-field era that
    // OPENED at v0.99.7, when the exact-match `manifestVersion: '0.99.4'` override's
    // written retirement condition fired at bc1d29bf and has held through
    // v0.99.8 through v1.1.0 and this v1.1.1.
    // Rule 1 checks the lock against the plain TAG-derived version, mirroring the
    // contracts-row retirement at v0.5.2. Three hand-edits must go RED:
    // a) the stale-manifest word 0.99.4 reviving the dead skew;
    // b) the now-behind word 1.1.0 (this repo's immediately-preceding pin — freshest rollback
    // material); c) sha-only drift under the
    // honest version. Mutation-proof, exact-match — a hand-revived override cannot
    // make any of these pass, because EXPECTED['@phlix/ui'].manifestVersion is gone
    // (asserted in the zero-override test below).
    const behind = structuredClone(lock);
    behind.packages['node_modules/@phlix/ui'] = {
      ...behind.packages['node_modules/@phlix/ui'],
      version: '0.99.4',
    };
    const staleWord = walk(behind).findings;
    expect(
      staleWord.some(
        (f) =>
          f.startsWith('request-vs-resolved:') &&
          f.includes('@phlix/ui#v1.1.1') &&
          f.includes('version 0.99.4') &&
          f.includes('pinned version line reads 1.1.1'),
      ),
    ).toBe(true);

    const furtherBehind = structuredClone(lock);
    furtherBehind.packages['node_modules/@phlix/ui'] = {
      ...furtherBehind.packages['node_modules/@phlix/ui'],
      version: '1.1.0',
    };
    const ahead = walk(furtherBehind).findings;
    expect(
      ahead.some(
        (f) =>
          f.startsWith('request-vs-resolved:') &&
          f.includes('@phlix/ui#v1.1.1') &&
          f.includes('version 1.1.0') &&
          f.includes('pinned version line reads 1.1.1'),
      ),
    ).toBe(true);

    const shaDrift = structuredClone(lock);
    shaDrift.packages['node_modules/@phlix/ui'] = {
      ...shaDrift.packages['node_modules/@phlix/ui'],
      resolved: 'git+ssh://git@github.com/detain/phlix-ui.git#0000000000000000000000000000000000000000',
    };
    const shaFindings = walk(shaDrift).findings;
    expect(
      shaFindings.some(
        (f) =>
          f.startsWith('request-vs-resolved:') &&
          f.includes('@phlix/ui#v1.1.1') &&
          f.includes('not the pinned v1.1.1 peel 6f96158cf28d2079d617dda2c2f321f551648204'),
      ),
    ).toBe(true);
  });

  it('REGRESSION: flags a hand-forced nested @phlix copy', () => {
    const broken = structuredClone(lock);
    broken.packages['node_modules/@phlix/ui/node_modules/@phlix/contracts'] = {
      version: '0.4.5',
      resolved: 'git+ssh://git@github.com/detain/phlix-contracts.git#1111111111111111111111111111111111111111',
    };
    const { findings } = walk(broken);
    expect(findings.some((f) => f.startsWith('nested-copy-forbidden:'))).toBe(true);
  });

  it('REGRESSION: flags an unreferenced @phlix node (orphan)', () => {
    const broken = structuredClone(lock);
    delete broken.packages[''].devDependencies['@phlix/contracts'];
    delete broken.packages['node_modules/@phlix/ui'].dependencies['@phlix/contracts'];
    const { findings } = walk(broken);
    expect(findings.some((f) => f.startsWith('orphan-node:'))).toBe(true);
  });
});

describe('ui v0.99.9 re-pin carried through v0.99.10, the contracts v0.5.4 + ui v0.99.12 re-pin, the ui v0.99.13 re-pin, the contracts v0.5.5 + ui v0.99.14 cascade, the ui v0.99.15 gate-3 wave, the contracts v0.5.6 + ui v0.99.16 wave-5 cascade, the ui v0.99.17 re-pin, the ui v0.99.19 re-pin, the ui v0.99.20 re-pin, the ui v0.99.21 re-pin, the ui v0.99.22 re-pin, the contracts v0.5.7 + ui v0.99.25 wave, the ui v0.99.26 re-pin, and the ui v0.99.27 re-pin, and the ui v0.99.28 re-pin (WIN-S31, 2026-11-12; contracts HELD at #v0.5.7) — the waiver era stays over: zero ratified hoists, byte-equality holds; the contracts v0.5.9 re-pin (2026-12-08, CI-sweep-1208 L-pins-windows, ui HELD at v1.0.3) — the divergence era returns: one exact-match waiver, ui line byte-pinned to its own words; and the ui v1.1.0 re-pin (2026-12-12, PLATE2-WINDOWS) — the divergence era CLOSES: the v0.5.8-edge waiver fires per its own written law, zero ratified hoists, byte-equality holds on both contracts edges', () => {
  it('RATIFIED_HOISTS is present-but-empty: the fifth retirement fired at the ui v1.1.0 re-pin (2026-12-12, PLATE2-WINDOWS — the divergence era closes; the earlier eras are history)', () => {
    // The divergence era that opened at the contracts v0.5.3 re-pin (2026-10-01) ENDED
    // at the ui v0.99.9 re-pin (2026-10-03): ui v0.99.9 requests the direct pin
    // `#v0.5.3` outright (measured via git show at cc931723), satisfying the waiver's
    // written retirement condition — `#v0.5.3`-or-newer; the v0.99.10 re-pin CARRIED
    // that state (same request measured via git show at 18c76eb0) and the contracts
    // v0.5.4 + ui v0.99.12 re-pin (2026-11-02) CARRIES IT ON: ui v0.99.12 requests the
    // new direct pin `#v0.5.4` outright (measured via git show at 1f0046c5), so root and
    // ui declare identical words again and no waiver is in play — carried through the
    // ui v0.99.13 re-pin (2026-11-02: same request measured via git show at e30bae9f AND
    // off the installed node) and the contracts v0.5.5 + ui v0.99.14 cascade (2026-11-04:
    // root advanced to `#v0.5.5` and ui v0.99.14 requests that same tag outright, measured
    // via git show at a437b995 AND off the installed node — the seventh straight equality-era
    // move), and the ui v0.99.15 gate-3 wave (2026-11-04: contracts HELD at `#v0.5.5` and ui
    // v0.99.15 requests that same tag outright, measured via git show at 36c04fbe — the EIGHTH
    // straight equality-era move; the syncplay edge advanced with ui's new words, still plain
    // rule 1 — requested == resolved, no waiver in play on any of the four edges), and carried at
    // the wave-5 contracts v0.5.6 + ui v0.99.16 cascade (2026-11-04: root and ui BOTH advance
    // together to `#v0.5.6` — ui's own tag manifest requests it outright, measured via git show at
    // 4d89b3a7 AND off the installed node — the NINTH straight equality-era move; the syncplay edge
    // sits untouched at #v0.1.7, still plain rule 1 — no waiver in play on any of the four edges),
    // and carried once more at the ui v0.99.17 re-pin (2026-11-06: contracts HELD — root and ui BOTH
    // still speak `#v0.5.6`; ui v0.99.17's own tag manifest requests it outright, measured via git show
    // at b958fb57 AND off the installed node — the TENTH straight equality-era move; the syncplay edge
    // sits untouched at #v0.1.7 — no waiver in play on any of the four edges), and carried once more
    // at the ui v0.99.19 re-pin (2026-11-06, the playback-cure program's final consumer wave:
    // contracts HELD — root and ui BOTH still speak `#v0.5.6`; ui v0.99.19's own tag manifest requests
    // it outright, measured via git show at a6c9d466 AND off the installed node — the ELEVENTH straight
    // equality-era move; the syncplay edge sits untouched at #v0.1.7 — no waiver in play on any of the
    // four edges), and carried once more at the ui v0.99.20 re-pin (2026-11-06, the playback program's
    // URL-contract consumer wave: contracts HELD — root and ui BOTH still speak `#v0.5.6`; ui v0.99.20's
    // own tag manifest requests it outright, measured via git show at e48d8d02 AND off the installed
    // node — the TWELFTH straight equality-era move; the syncplay edge sits untouched at #v0.1.7 — no
    // waiver in play on any of the four edges), and carried once more at the ui v0.99.21 re-pin
    // (2026-11-06, the theme-persist consumer wave: contracts HELD — root and ui BOTH still
    // speak `#v0.5.6`; ui v0.99.21's own tag manifest requests it outright, measured via git
    // show at 01acaa12 AND off the installed node — the THIRTEENTH straight equality-era move;
    // carried once more at the ui v0.99.22 re-pin (2026-11-06, the player-fps wave: contracts
    // HELD — ui v0.99.22's tag manifest still requests `#v0.5.6` outright, measured off the
    // installed node — the FOURTEENTH straight equality-era move; and carried once more at
    // the contracts v0.5.7 + ui v0.99.25 wave (2026-11-09: BOTH contracts edges advance
    // TOGETHER — root moves to `#v0.5.7` and ui v0.99.25's tag manifest requests that same
    // tag outright, measured via git show at 6e1ce2d8, off the codeload tag payload AND off
    // the installed node — the FIFTEENTH straight equality-era move; and carried once more at
    // the ui v0.99.26 re-pin (2026-11-10: ui v0.99.26's tag manifest STILL requests `#v0.5.7`
    // outright with root's pin UNMOVED, measured via git show at dc2e70fe AND off the installed
    // node — the SIXTEENTH straight equality-era move; and carried once more at the ui
    // v0.99.27 re-pin (2026-11-11: ui v0.99.27's tag manifest STILL requests `#v0.5.7`
    // outright with root's pin UNMOVED, measured via git show at 1f906979 AND off the
    // installed node — the SEVENTEENTH straight equality-era move;
    // the syncplay edge sits untouched at #v0.1.7 — no waiver in play on any of the four edges). The map stayed
    // present-but-empty —
    // the steady-state monument of the equality eras (this retirement has now fired FIVE
    // times: v0.4.5-era → v0.99.2, v0.4.7-era → v0.99.6…v0.99.7, v0.5.2-edge era → the
    // @v0.5.2 waiver's retirement here at v0.99.9, the v0.5.7-edge era → the @v0.5.7 waiver's
    // retirement at the ui v1.0.0 re-pin, and the v0.5.8-edge era → the @v0.5.8 waiver's
    // retirement at the ui v1.1.0 re-pin) — the contracts v0.5.9 re-pin
    // (2026-12-08, CI-sweep-1208 L-pins-windows) re-opened the divergence era: the direct pin
    // advanced to `#v0.5.9` while INSTALLED ui v1.0.3 still requests `#v0.5.8` outright (measured
    // via git show 1381cab3:package.json AND off the installed node_modules/@phlix/ui/package.json),
    // so one exact-match waiver over the hoisted 0.5.9@a7ec45cc copy returned — and the ui v1.1.0
    // re-pin (2026-12-12, PLATE2-WINDOWS) closed it per the printed condition: ui v1.1.0 requests
    // `#v0.5.9` outright (measured via git show ad76a8b5:package.json AND off the installed node),
    // the key misses every edge, and the map is empty again.
    expect(RATIFIED_HOISTS).toEqual({});
    expect(Object.keys(RATIFIED_HOISTS)).toHaveLength(0);
  });

  it('dead exception keys stay dead (including the just-retired @v0.5.8 waiver key), the ui contracts line is byte-pinned to the root pin words (#v0.5.9 — the equality era returns at the ui v1.1.0 re-pin), the ui override stays retired, and the walk is clean', () => {
    // Mutation-proof in BOTH directions on the ui→contracts edge: the older divergence
    // words (#v0.4.5, #v0.4.7, #v0.5.1), the equality-era ghost (@v0.5.2) and BOTH retired
    // waiver keys (@v0.5.7 retired at the ui v1.0.0 re-pin, @v0.5.8 retired at the ui v1.1.0
    // re-pin) must never silently return as live map keys. The ui v1.1.0 re-pin (2026-12-12,
    // PLATE2-WINDOWS) restored the together-era and the ui v1.1.1 re-pin (2026-12-16, uiwin
    // wave) CARRIES it: ui's request is byte-pinned to `#v0.5.9`,
    // EQUAL to root's words (measured via git show at 6f96158cf AND off the installed node), and
    // the single hoisted 0.5.9@a7ec45cc copy satisfies BOTH edges under plain rule 1 with zero
    // walk findings (npm 11 dedupes — zero nested nodes in the lock, zero nested dirs on disk).
    // The divergence era (v0.5.3/v0.5.8-era waivers, the v0.99.28–v1.0.3 #v0.5.8 words) is
    // history, not the current law. On the ui row itself: the `manifestVersion: '0.99.4'`
    // override stays retired — its written condition fired when the v0.99.7 tag
    // normalized the field (measured via git show), carried through v0.99.8 through
    // v1.1.1 — so a hand-revived override goes red here and the lock's honest 1.1.1 version
    // line is checked against the tag-derived truth.
    expect(RATIFIED_HOISTS['node_modules/@phlix/ui>@phlix/contracts@v0.4.5']).toBeUndefined();
    expect(RATIFIED_HOISTS['node_modules/@phlix/ui>@phlix/contracts@v0.4.7']).toBeUndefined();
    expect(RATIFIED_HOISTS['node_modules/@phlix/ui>@phlix/contracts@v0.5.1']).toBeUndefined();
    expect(RATIFIED_HOISTS['node_modules/@phlix/ui>@phlix/contracts@v0.5.2']).toBeUndefined();
    expect(RATIFIED_HOISTS['node_modules/@phlix/ui>@phlix/contracts@v0.5.7']).toBeUndefined();
    expect(RATIFIED_HOISTS['node_modules/@phlix/ui>@phlix/contracts@v0.5.8']).toBeUndefined();
    const ui = lock.packages['node_modules/@phlix/ui'];
    expect(ui.dependencies['@phlix/contracts']).toBe('github:detain/phlix-contracts#v0.5.9');
    expect(ui.dependencies['@phlix/contracts']).toBe(pkg.devDependencies['@phlix/contracts']);
    const uiRow = EXPECTED['@phlix/ui'];
    expect(uiRow.tag).toBe('v1.1.1');
    expect(uiRow.sha).toBe('6f96158cf28d2079d617dda2c2f321f551648204');
    expect(uiRow.manifestVersion).toBeUndefined();
    expect(ui.version).toBe('1.1.1');
    const { findings } = walk(lock);
    expect(findings).toEqual([]);
  });
});
