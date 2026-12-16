/**
 * @vitest-environment node
 *
 * Guard tests for scripts/audit-gate.mjs — the npm-audit allow-list gate wired
 * as the standalone audit job of .github/workflows/build.yml. The gate is STRICTER than the
 * bare `npm audit --audit-level=high` step it replaces: it may pass ONLY while
 * every reported advisory id is explicitly allow-listed (at any severity), and
 * it must fail LOUD on every neutering vector: unparseable JSON, unknown
 * report shape, a failed spawn, or a nonzero audit exit reporting zero
 * advisories.
 *
 * HISTORY: the founding entry was GHSA-ch52-4w7c-c8xp (http-cache-semantics);
 * upstream 4.3.0 landed 2026-10-04 inside the declared ^4.0.0 range and the
 * documented removal plan executed 2026-10-08. The surviving entry,
 * GHSA-hp3w-g68c-fv3c (sprintf-js, no patched release ever published), was
 * WITHDRAWN by the GitHub Advisory Database on 2026-10-22 — npm no longer
 * names it — and the 2026-10-29 time-drift sweep cleared the remaining 22
 * live advisories entirely with in-parent-range bumps, EMPTYING the list to
 * maximum strictness. On 2026-11-06 the list reopened for exactly ONE reviewed
 * decision: the standing dev-chain moderate pair GHSA-3g3m-2fjr-6pw4 (glob) +
 * GHSA-g3hv-75wg-m249 (minimatch), admitted after their in-range cures were
 * MEASURED impossible (whole-tree `npm update` AND a fresh lockless
 * re-resolve both reproduce the same two-id set; the only npm fixAvailable is
 * an electron-builder major downgrade — rejected; see the entry justifications
 * in scripts/audit-gate.mjs). Both retired founding ids keep their
 * must-stay-gone fail-loud tests below; the live pair is pinned by dedicated
 * mirror fixtures exercising the PRODUCTION list, and the
 * subset/case-insensitivity laws stay exercised through decide()'s injected
 * allowList parameter so strictness never rots back into silent tolerance.
 * The 2026-12-08 time-drift wave (owner directive "pass all CI"): 30 ids
 * reported at tip 12ac6729 — five cured with in-parent-range bumps (cross-spawn
 * ghv9/m6qr/w3gc, minimatch 3924, tar ph3c), the 2026-11-06 glob entry 3g3m
 * retired as DORMANT (upstream re-scoped the advisory ranges to exempt our
 * 13.0.7 line; npm stopped naming it), and 25 ids admitted as reviewed
 * decisions (22 node-tar + glob qxr8/c6wh + minimatch c859 — all dev-chain,
 * all surviving `npm update` AND `npm audit fix --dry-run` unchanged). The
 * mirror fixtures below now mirror that production set (26 ids from 2026-12-08,
 * plus the single 2026-12-16 semver entry rfgr admitted by the dep-wave as the
 * list's FIRST non-dev-chain reviewed decision — see its justification); 3g3m
 * joined the founding ids on the must-stay-gone roster.
 */

import { describe, it, expect } from 'vitest';
import {
  ALLOWED_ADVISORIES,
  AuditGateError,
  EXIT_OK,
  EXIT_STRUCTURE_ERROR,
  EXIT_VIOLATION,
  collectAdvisoryIds,
  decide,
} from '../../scripts/audit-gate.mjs';

const HP3W = 'GHSA-hp3w-g68c-fv3c';
const SYNTH = 'GHSA-synth-etst-0001';
const G3GM = 'GHSA-3g3m-2fjr-6pw4'; // glob — RETIRED dormant 2026-12-08 (advisory re-scoped upstream); must stay unallowed
const G3HV = 'GHSA-g3hv-75wg-m249'; // minimatch — live reviewed entry since 2026-11-06

// The reviewed set, hand-mirrored from the live `npm audit` at the pinned lock
// (27 ids: 2 minimatch + 2 glob + 22 node-tar from 2026-12-08 + 1 semver from
// 2026-12-16). Written out here, not derived from the production map — a
// rotation in either direction reddens the exact-set pin below.
const GLOB_LIVE = ['GHSA-qxr8-q827-836c', 'GHSA-c6wh-w8c3-cv3g'];
const MINIMATCH_LIVE = [G3HV, 'GHSA-c859-jr93-m5j4'];
const TAR_LIVE = [
  'GHSA-25mm-r35j-6hgm',
  'GHSA-343g-5v7x-x325',
  'GHSA-3wwj-8j6r-q339',
  'GHSA-4pf9-5fpx-xmr6',
  'GHSA-5qxq-cgm8-6j7r',
  'GHSA-6wwr-g865-f46r',
  'GHSA-72fp-85cc-g945',
  'GHSA-7c32-79xj-j3jp',
  'GHSA-9239-v992-p74f',
  'GHSA-98v3-7xjr-fg83',
  'GHSA-9hmx-4f52-v64x',
  'GHSA-ffhw-4r4q-5cwv',
  'GHSA-gvrf-jx37-rjv5',
  'GHSA-hqgx-p3r3-2cfg',
  'GHSA-jmj2-9c5q-vw73',
  'GHSA-mhqm-9wj8-w7r4',
  'GHSA-mpg7-vg3p-wc3m',
  'GHSA-p96f-8xj2-g85p',
  'GHSA-qv2w-fc3h-pm27',
  'GHSA-rgjp-p5j7-w36x',
  'GHSA-wpwg-r92p-fjjh',
  'GHSA-xm6h-2993-3ch9',
];
const SEMVER_LIVE = ['GHSA-rfgr-cjwv-66j6']; // semver — live reviewed entry since 2026-12-16 (non-dev-chain: electron-updater ships a copy)
const LIVE_27 = [...GLOB_LIVE, ...MINIMATCH_LIVE, ...TAR_LIVE, ...SEMVER_LIVE].sort();

/** v3 npm-audit advisory object for an arbitrary GHSA (url carries the id). */
function advisory(ghsa, name = 'some-package', severity = 'high') {
  return {
    source: 1,
    name,
    dependency: name,
    title: `synthetic ${ghsa}`,
    url: `https://github.com/advisories/${ghsa}`,
    severity,
    range: '*',
  };
}

/** Minimal v3 report (auditReportVersion 3, `vulnerabilities` keyed by package). */
function v3Report(entries) {
  const vulnerabilities = {};
  for (const [pkg, vias] of Object.entries(entries)) {
    vulnerabilities[pkg] = { name: pkg, severity: 'high', isDirect: false, via: vias, effects: [] };
  }
  return { auditReportVersion: 3, vulnerabilities, metadata: { vulnerabilities: { total: 1, high: 1 } } };
}

const json = (report) => JSON.stringify(report);

describe('collectAdvisoryIds', () => {
  it('dedupes the eight affected electron-builder-chain packages down to the single real advisory', () => {
    // HISTORICAL reading (hp3w era, pre-2026-10-22 withdrawal): npm counted 8
    // vulnerable PACKAGES but the advisory set was exactly one GHSA, reached
    // through the optional global-agent → roarr arm. The dedupe-by-id law this
    // fixture guards is load-bearing for the empty-list strictness of today.
    const report = v3Report({
      '@electron/get': ['global-agent'],
      'app-builder-lib': ['@electron/get', 'dmg-builder', 'electron-builder-squirrel-windows'],
      'dmg-builder': ['app-builder-lib'],
      'electron-builder': ['app-builder-lib', 'dmg-builder'],
      'electron-builder-squirrel-windows': ['app-builder-lib'],
      'global-agent': ['roarr'],
      roarr: ['sprintf-js'],
      'sprintf-js': [advisory(HP3W, 'sprintf-js', 'moderate')],
    });
    expect([...collectAdvisoryIds(json(report))]).toEqual([HP3W]);
  });

  it('collects every distinct advisory id across packages', () => {
    const report = v3Report({
      a: [advisory(HP3W, 'a')],
      b: [advisory('GHSA-aaaa-bbbb-cccc', 'b'), 'a'],
    });
    expect([...collectAdvisoryIds(json(report))].sort()).toEqual(['GHSA-aaaa-bbbb-cccc', HP3W]);
  });

  it('falls back to a github_advisory_id field when the url lacks a GHSA path', () => {
    const report = v3Report({ a: [{ name: 'a', severity: 'high', github_advisory_id: 'GHSA-zzzz-zzzz-zzzz' }] });
    expect([...collectAdvisoryIds(json(report))]).toEqual(['GHSA-zzzz-zzzz-zzzz']);
  });

  it('reads the legacy v2 `advisories`-keyed shape', () => {
    const report = { auditReportVersion: 2, advisories: { 100: { github_advisory_id: HP3W, module_name: 'sprintf-js' } }, metadata: {} };
    expect([...collectAdvisoryIds(json(report))]).toEqual([HP3W]);
  });

  it('throws on unparseable output instead of guessing', () => {
    expect(() => collectAdvisoryIds('not json {{{')).toThrow(AuditGateError);
  });

  it('throws on a recognized-object report missing both known shapes', () => {
    expect(() => collectAdvisoryIds(json({ auditReportVersion: 9, message: 'future npm' }))).toThrow(/unrecognized npm audit JSON shape/);
  });

  it('throws on an advisory entry that carries no resolvable GHSA id', () => {
    expect(() => collectAdvisoryIds(json(v3Report({ a: [{ name: 'a', severity: 'high' }] })))).toThrow(/no resolvable GHSA id/);
  });
});

describe('decide — pass verdicts', () => {
  it('passes a clean audit (exit 0, no advisories)', () => {
    const verdict = decide({ exitCode: 0, stdout: json(v3Report({})) });
    expect(verdict.code).toBe(EXIT_OK);
    expect(verdict.clean).toBe(true);
    expect(verdict.allowed).toEqual([]);
  });

  it('passes an allowed-only report through the subset law (injected synthetic map; the live production pair has its own mirror fixtures below)', () => {
    // The pre-2026-10-29 live reading: npm exited 0 while the JSON still named a
    // moderate sub-threshold advisory — the subset law allowed it, `clean` stayed
    // false. The injected map keeps guarding the LAW ITSELF so production
    // strictness never rots back into silent tolerance; the shipped 2026-11-06
    // pair is pinned separately against the real report shape.
    const allowList = new Map([[SYNTH, { package: 'some-package', justification: 'synthetic' }]]);
    const verdict = decide({
      exitCode: 0,
      allowList,
      stdout: json(v3Report({ 'some-package': [advisory(SYNTH, 'some-package', 'moderate')] })),
    });
    expect(verdict.code).toBe(EXIT_OK);
    expect(verdict.clean).toBe(false);
    expect(verdict.allowed).toEqual([SYNTH]);
  });

  it('matches allow-list entries case-insensitively (GHSA ids are case-insensitive by spec)', () => {
    const allowList = new Map([[SYNTH, { package: 'a', justification: 'synthetic' }]]);
    const verdict = decide({
      exitCode: 1,
      allowList,
      stdout: json(v3Report({ a: [advisory(SYNTH.toUpperCase(), 'a')] })),
    });
    expect(verdict.code).toBe(EXIT_OK);
    expect(verdict.allowed).toEqual([SYNTH]); // canonical key form surfaces downstream
  });
});

describe('decide — fail-loud verdicts', () => {
  it('reddens when an allowed advisory is joined by ANY new id — a non-allow-listed id exits 1 (injected map)', () => {
    const allowList = new Map([[HP3W, { package: 'sprintf-js', justification: 'synthetic' }]]);
    const verdict = decide({
      exitCode: 1,
      allowList,
      stdout: json(v3Report({
        'sprintf-js': [advisory(HP3W, 'sprintf-js', 'moderate')],
        evil: [advisory('GHSA-dead-beef-cafe', 'evil')],
      })),
    });
    expect(verdict.code).toBe(EXIT_VIOLATION);
    expect(verdict.unknown).toEqual(['GHSA-dead-beef-cafe']);
    expect(verdict.problems.join(' ')).toMatch(/NOT on the allow-list: GHSA-dead-beef-cafe/);
    expect(verdict.allowed).toEqual([HP3W]); // still reported for context
  });

  it('rejects BOTH retired founding advisories — ch52 (cleared by 4.3.0) and hp3w (withdrawn upstream) must never ride the empty production list', () => {
    // ch52: http-cache-semantics <=4.2.0 was fixed by taking 4.3.0 in-lockstep
    // with the 2026-10-08 allow-list rotation. hp3w: GitHub WITHDREW the
    // sprintf-js advisory on 2026-10-22 (never any patched release — 1.1.3 is
    // still the last version ever published). If the lock ever regresses, or
    // GitHub ever un-withdraws, and npm names either id again, the production
    // allow-list (which since 2026-11-06 names ONLY the two reviewed glob/
    // minimatch ids) must NOT cover it.
    for (const [ghsa, pkg] of [
      ['GHSA-ch52-4w7c-c8xp', 'http-cache-semantics'],
      [HP3W, 'sprintf-js'],
    ]) {
      const verdict = decide({
        exitCode: 1,
        stdout: json(v3Report({ [pkg]: [advisory(ghsa, pkg)] })),
      });
      expect(verdict.code, ghsa).toBe(EXIT_VIOLATION);
      expect(verdict.unknown, ghsa).toEqual([ghsa]);
    }
  });

  it('reddens even when npm itself exits 0 below its --audit-level threshold (stricter than the bare step)', () => {
    const verdict = decide({ exitCode: 0, stdout: json(v3Report({ a: [advisory('GHSA-aaaa-bbbb-cccc', 'a', 'moderate')] })) });
    expect(verdict.code).toBe(EXIT_VIOLATION);
    expect(verdict.unknown).toEqual(['GHSA-aaaa-bbbb-cccc']);
  });

  it('refuses to treat a failed spawn as clean', () => {
    const verdict = decide({ exitCode: -1, stdout: '', spawnError: Object.assign(new Error('ENOENT npm'), {}) });
    expect(verdict.code).toBe(EXIT_STRUCTURE_ERROR);
    expect(verdict.problems.join(' ')).toMatch(/could not be executed/);
  });

  it('refuses a nonzero audit exit that reports zero advisories (anti-neutering)', () => {
    const verdict = decide({ exitCode: 1, stdout: json(v3Report({})) });
    expect(verdict.code).toBe(EXIT_STRUCTURE_ERROR);
    expect(verdict.problems.join(' ')).toMatch(/ZERO advisories/);
    expect(verdict.problems.join(' ')).toMatch(/broken audit/);
  });

  it('refuses unparseable output on a nonzero exit', () => {
    const verdict = decide({ exitCode: 1, stdout: '<html>registry error</html>' });
    expect(verdict.code).toBe(EXIT_STRUCTURE_ERROR);
    expect(verdict.problems.join(' ')).toMatch(/unparseable/);
  });

  it('refuses an npm error envelope that parses but names no advisory shape', () => {
    const verdict = decide({ exitCode: 1, stdout: json({ message: '404 Not Found - registry', 'npm-id': 'x' }) });
    expect(verdict.code).toBe(EXIT_STRUCTURE_ERROR);
    expect(verdict.problems.join(' ')).toMatch(/unrecognized npm audit JSON shape/);
  });

  it('refuses an advisory it cannot name', () => {
    const verdict = decide({ exitCode: 1, stdout: json(v3Report({ a: [{ name: 'a', severity: 'high' }] })) });
    expect(verdict.code).toBe(EXIT_STRUCTURE_ERROR);
    expect(verdict.problems.join(' ')).toMatch(/no resolvable GHSA id/);
  });
});

describe('allow-list integrity', () => {
  it('pins the EXACT reviewed set — the 2026-12-08 26-id production set plus the 2026-12-16 semver entry (minimatch pair + glob pair + 22-id node-tar wave + semver rfgr); any addition, removal or rename is a reviewed-decision violation', () => {
    expect([...ALLOWED_ADVISORIES.keys()].sort()).toEqual(LIVE_27);
  });

  it('keys every entry in the canonical npm-reported GHSA form', () => {
    for (const key of ALLOWED_ADVISORIES.keys()) {
      expect(key).toMatch(/^GHSA-[0-9a-z]+-[0-9a-z]+-[0-9a-z]+$/);
    }
  });

  it('requires a non-empty justification on every entry', () => {
    for (const [key, entry] of ALLOWED_ADVISORIES) {
      expect(entry.justification, key).toBeTruthy();
      expect(entry.package, key).toBeTruthy();
    }
  });

  it('carries removal-plan evidence on every entry (advisory URL + removal ritual + Re-verify-by date, per the header law)', () => {
    const reviewedPackages = {
      ...Object.fromEntries(GLOB_LIVE.map((id) => [id, 'glob'])),
      ...Object.fromEntries(MINIMATCH_LIVE.map((id) => [id, 'minimatch'])),
      ...Object.fromEntries(TAR_LIVE.map((id) => [id, 'tar'])),
      ...Object.fromEntries(SEMVER_LIVE.map((id) => [id, 'semver'])),
    };
    for (const [key, entry] of ALLOWED_ADVISORIES) {
      expect(reviewedPackages, key).toHaveProperty(key); // a new key must be declared here too — fails loud
      expect(entry.package, key).toBe(reviewedPackages[key]);
      expect(entry.justification, key).toContain(`https://github.com/advisories/${key}`);
      expect(entry.justification, key).toMatch(/removal plan/i);
      expect(entry.justification, key).toMatch(/Re-verify .* by \d{4}-\d{2}-\d{2}/);
    }
  });
});

describe('2026-12-08 reviewed set — mirror fixtures against the PRODUCTION list (no injection)', () => {
  // Report shapes mirror the live `npm audit` at the pinned lock: npm exits 1
  // (high-severity tar wave at/above --audit-level=high). decide() called
  // WITHOUT an allowList argument — the exact production path main() takes.
  const liveReport = () =>
    json(v3Report({
      glob: GLOB_LIVE.map((id) => advisory(id, 'glob', 'moderate')),
      minimatch: MINIMATCH_LIVE.map((id) => advisory(id, 'minimatch', 'moderate')),
      tar: TAR_LIVE.map((id) => advisory(id, 'tar', 'high')),
      semver: SEMVER_LIVE.map((id) => advisory(id, 'semver', 'moderate')),
    }));

  it('passes the live glob pair report (GHSA-qxr8-q827-836c + GHSA-c6wh-w8c3-cv3g)', () => {
    const verdict = decide({
      exitCode: 0,
      stdout: json(v3Report({ glob: GLOB_LIVE.map((id) => advisory(id, 'glob', 'moderate')) })),
    });
    expect(verdict.code).toBe(EXIT_OK);
    expect(verdict.allowed).toEqual([...GLOB_LIVE].sort());
    expect(verdict.unknown).toEqual([]);
    expect(verdict.clean).toBe(false);
  });

  it('passes the live minimatch pair report (GHSA-g3hv-75wg-m249 + GHSA-c859-jr93-m5j4)', () => {
    const verdict = decide({
      exitCode: 0,
      stdout: json(v3Report({ minimatch: MINIMATCH_LIVE.map((id) => advisory(id, 'minimatch', 'moderate')) })),
    });
    expect(verdict.code).toBe(EXIT_OK);
    expect(verdict.allowed).toEqual([...MINIMATCH_LIVE].sort());
    expect(verdict.unknown).toEqual([]);
    expect(verdict.clean).toBe(false);
  });

  it('passes a single live node-tar id (GHSA-xm6h-2993-3ch9, the quadratic getDirs amplification)', () => {
    const verdict = decide({
      exitCode: 1,
      stdout: json(v3Report({ tar: [advisory('GHSA-xm6h-2993-3ch9', 'tar', 'high')] })),
    });
    expect(verdict.code).toBe(EXIT_OK);
    expect(verdict.allowed).toEqual(['GHSA-xm6h-2993-3ch9']);
  });

  it('passes the live semver id (GHSA-rfgr-cjwv-66j6, the non-dev-chain entry admitted 2026-12-16)', () => {
    const verdict = decide({
      exitCode: 1,
      stdout: json(v3Report({ semver: [advisory('GHSA-rfgr-cjwv-66j6', 'semver', 'moderate')] })),
    });
    expect(verdict.code).toBe(EXIT_OK);
    expect(verdict.allowed).toEqual(['GHSA-rfgr-cjwv-66j6']);
    expect(verdict.unknown).toEqual([]);
  });

  it('passes the EXACT current-lock report — all 27 ids together (the standing CI shape)', () => {
    const verdict = decide({ exitCode: 1, stdout: liveReport() });
    expect(verdict.code).toBe(EXIT_OK);
    expect(verdict.allowed).toEqual(LIVE_27);
    expect(verdict.unknown).toEqual([]);
    expect(verdict.clean).toBe(false);
  });

  it('reddens the moment ANY third id joins the reviewed set (subset law survives entry admission)', () => {
    const verdict = decide({
      exitCode: 1,
      stdout: json(v3Report({
        glob: GLOB_LIVE.map((id) => advisory(id, 'glob', 'moderate')),
        minimatch: MINIMATCH_LIVE.map((id) => advisory(id, 'minimatch', 'moderate')),
        tar: TAR_LIVE.map((id) => advisory(id, 'tar', 'high')),
        semver: SEMVER_LIVE.map((id) => advisory(id, 'semver', 'moderate')),
        evil: [advisory('GHSA-eeee-eeee-eeee', 'evil', 'high')],
      })),
    });
    expect(verdict.code).toBe(EXIT_VIOLATION);
    expect(verdict.allowed).toEqual(LIVE_27);
    expect(verdict.unknown).toEqual(['GHSA-eeee-eeee-eeee']);
    expect(verdict.problems.join(' ')).toMatch(/NOT on the allow-list: GHSA-eeee-eeee-eeee/);
  });

  it('refuses the retired ids — founding ch52/hp3w AND the dormant-retired 3g3m — even riding the full live report', () => {
    // Admitting 25 more entries 2026-12-08 must NEVER read as blanket
    // tolerance: ch52/hp3w are cleared/withdrawn, and 3g3m left the list as
    // DORMANT (GitHub re-scoped its ranges to exempt our glob@13.0.7) — if npm
    // ever names any of them again (lock regression, advisory re-extension),
    // the production list does not cover it and the gate reddens.
    for (const [ghsa, pkg] of [
      ['GHSA-ch52-4w7c-c8xp', 'http-cache-semantics'],
      [HP3W, 'sprintf-js'],
      [G3GM, 'glob'],
    ]) {
      const vulnerabilities = v3Report({
        glob: GLOB_LIVE.map((id) => advisory(id, 'glob', 'moderate')),
        minimatch: MINIMATCH_LIVE.map((id) => advisory(id, 'minimatch', 'moderate')),
        tar: TAR_LIVE.map((id) => advisory(id, 'tar', 'high')),
        semver: SEMVER_LIVE.map((id) => advisory(id, 'semver', 'moderate')),
      }).vulnerabilities;
      vulnerabilities[pkg] = {
        name: pkg,
        severity: 'high',
        isDirect: false,
        via: [...(vulnerabilities[pkg]?.via ?? []), advisory(ghsa, pkg)],
        effects: [],
      };
      const verdict = decide({
        exitCode: 1,
        stdout: json({ auditReportVersion: 3, vulnerabilities, metadata: {} }),
      });
      expect(verdict.code, ghsa).toBe(EXIT_VIOLATION);
      expect(verdict.unknown, ghsa).toEqual([ghsa]);
      expect(verdict.allowed, ghsa).toEqual(LIVE_27);
    }
  });
});
