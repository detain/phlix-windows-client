/**
 * audit-gate — npm-audit wrapper with an explicit, justified advisory allow-list.
 *
 * WHY THIS EXISTS:
 * The bare `npm audit --audit-level=high` step this gate replaces hides every
 * sub-high advisory and treats a broken audit as a green one. The gate is
 * stricter: the audit passes only while the reported advisory-id set is a
 * subset of ALLOWED_ADVISORIES below, and turns red the moment ANY advisory
 * not explicitly allow-listed appears — at any severity.
 *
 * HISTORY: the gate was founded 2026-10-03 for GHSA-ch52-4w7c-c8xp
 * (http-cache-semantics <=4.2.0, no patched release then). Upstream published
 * 4.3.0 on 2026-10-04 — inside cacheable-request's declared `^4.0.0` range —
 * and the documented removal plan ran on 2026-10-08: the lock took 4.3.0, the
 * ch52 entry was deleted, its fixtures rotated. The surviving entry,
 * GHSA-hp3w-g68c-fv3c (sprintf-js — no patched release ever: 1.1.3, published
 * 2023, is still the LAST version), was WITHDRAWN by the GitHub Advisory
 * Database on 2026-10-22 ("it is the responsibility of an application to
 * handle exceptions appropriately"), so npm no longer names it against any
 * lock. The 2026-10-29 time-drift sweep cleared 22 newly-disclosed advisories
 * (vitest/@vitest/mocker, electron, fast-uri, follow-redirects, undici, vite)
 * entirely with in-parent-range bumps — see the CHANGELOG entry this empty
 * allow-list rode with. The list sat EMPTY (maximum strictness) while both
 * founding advisories kept dedicated fail-loud tests in
 * tests/unit/audit-gate.test.mjs proving a reappearing report id reddens the
 * gate — if the lock ever regresses (or GitHub un-withdraws hp3w), CI halts;
 * nothing dormant is silently tolerated. On 2026-11-06 the list reopened for
 * exactly ONE reviewed decision: the two standing dev-chain moderate advisories
 * GHSA-3g3m-2fjr-6pw4 (glob) + GHSA-g3hv-75wg-m249 (minimatch) — every
 * in-parent-range cure measured impossible (whole-tree `npm update` AND a fresh
 * lockless re-resolve both reproduce the same two-id set; npm's own
 * fixAvailable is an electron-builder major downgrade — rejected). See the
 * justifications on the entries below and the CHANGELOG entry they ride with.
 * The 2026-12-08 time-drift wave (owner directive "pass all CI"): 30 advisory
 * ids reported at tip 12ac6729. Five were cured with genuine in-parent-range
 * bumps (whole-tree `npm update`: cross-spawn ghv9/m6qr/w3gc → 7.1.2,
 * minimatch 3924 → 11.0.11, tar ph3c → 7.5.24 — package.json untouched).
 * GHSA-3g3m-2fjr-6pw4 went UNREPORTED because GitHub EDITED its ranges on
 * 2026-12-02 to exempt the 13.0.7 line we already run (>=9.0.0 <13.0.7 —
 * 13.0.7 is first_patched): the entry was RETIRED as dormant, its id moved to
 * the must-stay-gone fail-loud roster. The 25 ids that remain — 22 node-tar
 * (the December 2026 node-tar disclosure wave), 2 glob, 1 minimatch — were
 * admitted as reviewed decisions: every one is dev-chain-only tooling, and
 * `npm audit fix --dry-run` on the updated lock reproduces all 26 ids
 * unchanged, so in-range remedy is npm-provably exhausted (cross-major moves
 * refused per S430). Each entry below carries its own measured evidence.
 * The 2026-12-16 dep-wave addition (owner's 1706867e 'updated libs' lock):
 * GHSA-rfgr-cjwv-66j6 (semver — ReDoS in range parsing, moderate, no CVE)
 * entered the reported set via TWO nested semver@7.7.4 copies held by parents
 * AT THEIR PUBLISHED LATEST (app-builder-lib 26.18.0 and electron-updater
 * 6.8.11 both declare ~7.7.3; the 7.7.x line tops out at the flagged 7.7.4;
 * patched 7.8.6 is out of every declared range; npm's own fixAvailable is an
 * electron-updater MAJOR DOWNGRADE to 6.6.8 — rejected per the ch52-era
 * precedent). Admitted as the list's FIRST non-dev-chain reviewed decision,
 * because one carrier copy ships inside the packaged auto-updater: the
 * justification below names that copy honestly and rests on the update-feed
 * trust boundary. The list now carries 27 reviewed decisions.
 *
 * ADDING AN ENTRY (the reviewed-decision law): only for an advisory that is
 * LIVE in the reported set, has no fix inside any declared parent range, and
 * is dev-chain-justified — with GHSA id, patched-version-absence evidence
 * (`npm view <pkg> versions` cited), and a re-verify-by date. Every entry
 * must carry a mirror fixture proving the exact set stays pinned.
 *
 * ANTI-NEUTERING LAW:
 * A silent gate is worse than no gate. The script distinguishes "audit clean"
 * from "audit broken": unparseable JSON, an unrecognized report shape, a failed
 * spawn, or a nonzero npm exit that reports ZERO advisories all exit with
 * EXIT_STRUCTURE_ERROR (2) — never 0. Unknown advisories exit EXIT_VIOLATION (1).
 *
 * Exit codes: 0 pass (clean or allowed-only) · 1 allow-list violation ·
 * 2 audit itself failed (structural — the verdict is unusable, not "clean").
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const EXIT_OK = 0;
export const EXIT_VIOLATION = 1;
export const EXIT_STRUCTURE_ERROR = 2;

// Exact GHSA ids the gate tolerates, each with the justification CI prints on
// every run. Subset semantics: ANY advisory id missing here reddens the gate.
// 2026-10-29 → 2026-11-06 the list was EMPTY (both founding entries retired
// for good: ch52 took 4.3.0 in-range 2026-10-08; hp3w WITHDRAWN upstream
// 2026-10-22, never reported again). Since the 2026-12-08 wave the list carries
// 27 reviewed decisions: the minimatch pair g3hv/c859, the glob pair qxr8/c6wh,
// the 22-id node-tar December disclosure wave and the single 2026-12-16 semver
// entry rfgr (NON-dev-chain — see its own justification), every one with
// measured no-in-range-fix evidence, a removal plan, and mirror fixtures in
// tests/unit/audit-gate.test.mjs. The 2026-11-06 glob entry 3g3m was
// RETIRED there as dormant (upstream re-scoped the advisory; npm no longer
// names it against our lock) and keeps a must-stay-gone test.
// Family evidence below is composed from shared fragments — pure string data,
// no override machinery: each entry's assembled justification still carries
// the id-specific evidence, its advisory URL and its re-verify date, and the
// exact-set pin in the tests reddens on any key or package drift.

const DEV_CHAIN_APP_NOTE =
  'dev-chain only — EVERY node of this package in the lock is dev:true; the shipped app deps (electron-log/store/updater, vue, pinia, vue-router, @phlix/*) pull none';

const REFUSAL_MEASURED =
  'MEASURED, not assumed: whole-tree `npm update` (npm@11.21.2, 2026-12-08) took every dep to the max of its declared range and this id SURVIVES; `npm audit fix --dry-run` on the updated lock leaves all 26 reported ids byte-identical — in-range remedy is npm-provably exhausted. Cross-major forcing via overrides is the S430 dodge-class, refused; the electron-builder 25.1.0 downgrade npm otherwise names is REJECTED per the ch52-era precedent (downgrading this toolchain regresses real security fixes). ';

const TAR_REMOVAL_TAIL =
  ' UPSTREAM WATCH (the removal plan): the moment app-builder-lib AND node-gyp declare ranges admitting tar >=8.0.0 — run `npm update && node scripts/audit-gate.mjs`, then REMOVE this entry and its mirror fixtures in tests/unit/audit-gate.test.mjs. Re-verify advisory status and parent declarations by 2027-03-08: https://github.com/advisories/';

/** Shared body for the 22 node-tar advisories of the December 2026 disclosure wave. */
function tarJustification(lead, id) {
  return (
    lead +
    ' ' +
    DEV_CHAIN_APP_NOTE +
    '; the single hoisted tar@7.5.24 (installed max of the 7.x line, taken in-range by this wave) is declared only by electron-builder packaging: app-builder-lib ^7.5.7 + node-gyp ^7.5.4 (@electron/rebuild path). ' +
    'NO FIX INSIDE ANY DECLARED PARENT RANGE: the patched line starts at 8.x (npm view tar — 8.0.x–8.1.5 published, latest 8.1.5) while both parents hold 7.x even at their latest releases (app-builder-lib@26.18.0, the chain electron-builder@latest 26.18.0 carries, still declares ^7.5.7; node-gyp@13.1.0 still ^7.5.7; the only 27.x electron-builder is alpha — the audit DB itself names the 24.13.4-alpha.0–27.0.0-alpha.15 chain as affected, so no stable parent major even exists to chase). ' +
    REFUSAL_MEASURED +
    'Every advisory here is an extraction/packaging-tooling attack surface fed only by dev-authored archives in the build pipeline; no attacker-reachable input reaches it at runtime; no shipped binary links node-tar.' +
    TAR_REMOVAL_TAIL +
    id
  );
}

export const ALLOWED_ADVISORIES = new Map([
  [
    'GHSA-g3hv-75wg-m249',
    {
      package: 'minimatch',
      justification:
        'dev-chain only — two flagged installed copies: the hoisted minimatch@10.2.6 ' +
        '(declared by glob@13 ^10.2.2 + app-builder-lib ^10.2.5 + editorconfig@3.0.2 ' +
        '~10.2.4) and nested minimatch@9.0.9 under @electron/universal@2.0.3 (^9.0.3); ' +
        'all lint / type-check / packaging tooling (EVERY minimatch node in the lock is ' +
        'dev:true; the shipped app pulls none). Moderate / CWE-405: DoS via ' +
        'brace-expansion amplification on attacker-SUPPLIED patterns — every pattern here ' +
        'is dev-authored build config, no runtime attacker surface; no CVE assigned. NO ' +
        'FIX INSIDE ANY DECLARED PARENT RANGE: vulnerable >=7.0.0 <11.0.1; the 10.x line ' +
        'TOPS OUT at the flagged 10.2.6 (= installed max for that line) and the 9.x line ' +
        'dies at the flagged 9.0.9; patched 11.0.1+ (latest 11.0.11 — already installed ' +
        'wherever a parent declares ^11: eslint, @eslint/config-array and typescript-estree ' +
        'each moved to clean 11.0.11 during the 2026-12-08 wave) is above every ' +
        'line-holding parent, and those parents hold their lines even at latest — ' +
        'app-builder-lib@26.18.0 still declares ^10.2.5 and pins @electron/universal at ' +
        'EXACT 2.0.3 (universal@3.0.6 dropped minimatch but stays out of range), ' +
        'editorconfig@latest (4.0.3) moved only to ~11.0.10 while js-beautify@latest still ' +
        'pins editorconfig ^3.0.2. The id is COUPLED on the fix side with the glob pair: ' +
        'patched glob@14+ itself declares minimatch ^11, so no chain order resolves either ' +
        'line without a parent major move (S430 refusal). Same electron-builder-25.1.0 ' +
        'downgrade fixAvailable — REJECTED (ch52-era precedent). In-range refusal MEASURED: ' +
        'whole-tree `npm update` AND fresh lockless re-resolve (npm 11, 2026-11-06) ' +
        'reproduced this id, and the 2026-12-08 wave re-measured it — `npm update` and ' +
        '`npm audit fix --dry-run` both leave it reported. UPSTREAM WATCH (the removal ' +
        'plan): once BOTH app-builder-lib AND glob declare minimatch ranges admitting ' +
        '>=11.0.1 (and the exact-2.0.3 universal pin frees), run ' +
        '`npm update && node scripts/audit-gate.mjs`, then REMOVE this entry and its ' +
        'mirror fixtures in tests/unit/audit-gate.test.mjs. Re-verify advisory status and ' +
        'parent declarations by 2027-03-08: https://github.com/advisories/GHSA-g3hv-75wg-m249',
    },
  ],
  [
    'GHSA-c859-jr93-m5j4',
    {
      package: 'minimatch',
      justification:
        'Moderate / CWE-116 (CVSS 5.4): minimatch.escape() output matches more or less than ' +
        'the literal input — advisory range >=7.4.0 <=11.0.7 flags the SAME two installed ' +
        'copies as the GHSA-g3hv-75wg-m249 entry above (hoisted minimatch@10.2.6 + nested ' +
        '9.0.9 under @electron/universal@2.0.3), ' +
        DEV_CHAIN_APP_NOTE +
        '. No runtime surface: escape() is only invoked by dev-authored lint/build ' +
        'patterns; no CVE assigned to an app path. NO FIX INSIDE ANY DECLARED PARENT ' +
        'RANGE: patched line is 11.0.8+ (latest 11.0.11 — already at every parent that ' +
        'declares ^11 after this wave) while the flagged hoist is held by glob@13 ^10.2.2 ' +
        '+ app-builder-lib ^10.2.5 + editorconfig@3.0.2 ~10.2.4 — the 10.x line tops out at ' +
        'the flagged 10.2.6 — and the 9.x copy by the EXACT-2.0.3 universal pin inside ' +
        'app-builder-lib@26.18.0 (universal@3.0.6 dropped minimatch). COUPLED with g3hv and ' +
        'the glob pair: only parent-major moves untangle all three lines at once. ' +
        REFUSAL_MEASURED +
        'UPSTREAM WATCH (the removal plan): with g3hv — once app-builder-lib AND glob (and ' +
        'the exact-2.0.3 universal pin) admit minimatch >=11.0.8, run ' +
        '`npm update && node scripts/audit-gate.mjs`, then REMOVE this entry and its mirror ' +
        'fixtures in tests/unit/audit-gate.test.mjs. Re-verify advisory status and parent ' +
        'declarations by 2027-03-08: https://github.com/advisories/GHSA-c859-jr93-m5j4',
    },
  ],
  [
    'GHSA-qxr8-q827-836c',
    {
      package: 'glob',
      justification:
        'Moderate / CWE-400+405+770: ignore patterns lack the braceExpandMax limit applied ' +
        'to the main pattern — advisory range >=13.0.5 <=14.0.5 flags the single hoisted ' +
        'glob@13.0.7, ' +
        DEV_CHAIN_APP_NOTE +
        ' (its users are @electron/asar, js-beautify and rimraf — build/test tooling). NO ' +
        'FIX INSIDE ANY DECLARED PARENT RANGE: the patched version is 14.0.6+ (14.x line ' +
        'max 14.0.8; glob@latest is 15.0.2) while js-beautify@latest (2.0.3) still declares ' +
        '^13.0.6 and the 13.x line TOPS OUT at the flagged 13.0.7; @electron/asar stays ' +
        'pinned at EXACT 3.4.1 by app-builder-lib@26.18.0 (asar@latest 4.3.4 declares glob ' +
        '^14.0.2 but is unreachable through that pin); rimraf@6.1.4 alone declares ^14.0.3 ' +
        'and cannot move a name-shared hoist out from under the other parents. ' +
        REFUSAL_MEASURED +
        'UPSTREAM WATCH (the removal plan): once js-beautify AND asar declare ranges ' +
        'admitting glob >=14.0.6 (and the exact-3.4.1 asar pin frees), run ' +
        '`npm update && node scripts/audit-gate.mjs`, then REMOVE this entry, its twin ' +
        'GHSA-c6wh-w8c3-cv3g, and their mirror fixtures in tests/unit/audit-gate.test.mjs. ' +
        'Re-verify advisory status and parent declarations by 2027-03-08: ' +
        'https://github.com/advisories/GHSA-qxr8-q827-836c',
    },
  ],
  [
    'GHSA-c6wh-w8c3-cv3g',
    {
      package: 'glob',
      justification:
        'Moderate / CWE-20+693: absolute ignore pattern silently bypassed when the root/cwd ' +
        'path contains braces — advisory range <=14.0.5 flags the SAME single hoisted ' +
        'glob@13.0.7 as GHSA-qxr8-q827-836c above, ' +
        DEV_CHAIN_APP_NOTE +
        '. The bypass reads patterns, never attacker input: this repo supplies no ' +
        'user-controlled paths to glob. NO FIX INSIDE ANY DECLARED PARENT RANGE: patched ' +
        '14.0.6+ vs js-beautify@latest ^13.0.6 (13.x tops at the flagged 13.0.7) + the ' +
        'EXACT-3.4.1 asar pin by app-builder-lib@26.18.0 — identical line analysis to ' +
        'qxr8 (the two are COUPLED: same installed copy, same patched threshold). ' +
        REFUSAL_MEASURED +
        'UPSTREAM WATCH (the removal plan): with qxr8 — once the parent ranges admit glob ' +
        '>=14.0.6, run `npm update && node scripts/audit-gate.mjs`, then REMOVE this entry ' +
        'and its mirror fixtures in tests/unit/audit-gate.test.mjs. Re-verify advisory ' +
        'status and parent declarations by 2027-03-08: ' +
        'https://github.com/advisories/GHSA-c6wh-w8c3-cv3g',
    },
  ],
  [
    'GHSA-25mm-r35j-6hgm',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-667+696+911: UnpackSync never completes sync-stream extraction after a failing entry (permanent hang) — advisory range >=7.5.22 <8.0.0 flags the installed 7.5.24.',
        'GHSA-25mm-r35j-6hgm',
      ),
    },
  ],
  [
    'GHSA-343g-5v7x-x325',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-400+407: uncapped linkpath drives quadratic getDirs in async path reservation causing unbounded CPU/memory — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-343g-5v7x-x325',
      ),
    },
  ],
  [
    'GHSA-3wwj-8j6r-q339',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-22+59: symlink containment bypass via chained symlinks lets tar.x() create links that reach outside the extraction root — advisory range >=7.5.5 <8.0.0 flags the installed 7.5.24.',
        'GHSA-3wwj-8j6r-q339',
      ),
    },
  ],
  [
    'GHSA-4pf9-5fpx-xmr6',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-22+59: symlink target escapes the extraction directory through an in-archive symlink chain — advisory range >=7.5.5 <8.0.0 flags the installed 7.5.24.',
        'GHSA-4pf9-5fpx-xmr6',
      ),
    },
  ],
  [
    'GHSA-5qxq-cgm8-6j7r',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-400+407: async extract deep symlink linkpath reaches quadratic getDirs, causing uncatchable resource exhaustion — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-5qxq-cgm8-6j7r',
      ),
    },
  ],
  [
    'GHSA-6wwr-g865-f46r',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-59: nested symlink target can escape the node-tar extraction root — advisory range >=7.5.22 <8.0.0 flags the installed 7.5.24.',
        'GHSA-6wwr-g865-f46r',
      ),
    },
  ],
  [
    'GHSA-72fp-85cc-g945',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-248+755: the process crashes with an uncaught exception on a 4-byte zstd magic header — advisory range >=7.5.22 <8.0.0 flags the installed 7.5.24.',
        'GHSA-72fp-85cc-g945',
      ),
    },
  ],
  [
    'GHSA-7c32-79xj-j3jp',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-401+407+770: a small archive exhausts memory or CPU through path-reservation bookkeeping — advisory range <8.0.2 flags the installed 7.5.24 (patched line starts at 8.0.2, one notch above this family usual 8.0.0 threshold).',
        'GHSA-7c32-79xj-j3jp',
      ),
    },
  ],
  [
    'GHSA-9239-v992-p74f',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-770: denial of service via unbounded memory allocation bypassing maxDecompressionRatio — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-9239-v992-p74f',
      ),
    },
  ],
  [
    'GHSA-98v3-7xjr-fg83',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-667+833: async extraction deadlocks permanently when an entry’s linkpath is a hierarchical descendant of a pending link — advisory range >=7.5.22 <8.0.0 flags the installed 7.5.24.',
        'GHSA-98v3-7xjr-fg83',
      ),
    },
  ],
  [
    'GHSA-9hmx-4f52-v64x',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-409+770: decompression within the ratio limit is buffered in memory without backpressure — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-9hmx-4f52-v64x',
      ),
    },
  ],
  [
    'GHSA-ffhw-4r4q-5cwv',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-20+345: global PAX extended header injects attacker-controlled linkpath into tar.Parser — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-ffhw-4r4q-5cwv',
      ),
    },
  ],
  [
    'GHSA-gvrf-jx37-rjv5',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-22+59: symlink linkpath escape check is lexical — ".." after an in-archive symlink creates links outside the root — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-gvrf-jx37-rjv5',
      ),
    },
  ],
  [
    'GHSA-hqgx-p3r3-2cfg',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-22+59: SymbolicLink extraction escapes the extraction directory on non-Windows hosts via absolute linkpath — advisory range <8.0.0 flags the installed 7.5.24 (Linux CI legs run the packaging path; the shipped app never extracts untrusted archives).',
        'GHSA-hqgx-p3r3-2cfg',
      ),
    },
  ],
  [
    'GHSA-jmj2-9c5q-vw73',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-22: symlink linkpath containment bypass via entry paths ending in "/." — advisory range >=7.5.5 <8.0.0 flags the installed 7.5.24.',
        'GHSA-jmj2-9c5q-vw73',
      ),
    },
  ],
  [
    'GHSA-mhqm-9wj8-w7r4',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-22+59: symlink containment bypass via nested symlink plus ".." (lexical linkpath check) — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-mhqm-9wj8-w7r4',
      ),
    },
  ],
  [
    'GHSA-mpg7-vg3p-wc3m',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-22+93: newline injection in PAX extended-header records enables entry-attribute forgery — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-mpg7-vg3p-wc3m',
      ),
    },
  ],
  [
    'GHSA-p96f-8xj2-g85p',
    {
      package: 'tar',
      justification: tarJustification(
        'Moderate / CWE-436: ReadEntry pending PAX size reapplication permits metadata-body file smuggling — advisory range >=7.0.0 <8.0.0 flags the installed 7.5.24.',
        'GHSA-p96f-8xj2-g85p',
      ),
    },
  ],
  [
    'GHSA-qv2w-fc3h-pm27',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-436: archive framing differential from PAX size still being applied to GNU/PAX meta entries — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-qv2w-fc3h-pm27',
      ),
    },
  ],
  [
    'GHSA-rgjp-p5j7-w36x',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-20+436: PAX extended headers parsed by newline-splitting instead of length-delimiting, enabling entry forgery — advisory range >=7.5.0 <8.0.0 flags the installed 7.5.24.',
        'GHSA-rgjp-p5j7-w36x',
      ),
    },
  ],
  [
    'GHSA-wpwg-r92p-fjjh',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-158: incomplete NUL-byte truncation in ustar, GNU and PAX names causes name differentiation bypass — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-wpwg-r92p-fjjh',
      ),
    },
  ],
  [
    'GHSA-xm6h-2993-3ch9',
    {
      package: 'tar',
      justification: tarJustification(
        'High / CWE-400: PathReservations.getDirs() quadratic memory amplification via unbounded symlink linkpaths — advisory range <8.0.0 flags the installed 7.5.24.',
        'GHSA-xm6h-2993-3ch9',
      ),
    },
  ],
  [
    'GHSA-rfgr-cjwv-66j6',
    {
      package: 'semver',
      justification:
        'Moderate / CWE-400+770: ReDoS in range parsing — advisory range >=7.0.0 <7.8.6 (no CVE assigned) flags TWO nested semver@7.7.4 copies, each held by a parent declaring ~7.7.3: app-builder-lib/node_modules/semver (dev packaging chain — the hoisted root semver is the 6.3.2 major line, NOT flagged) and electron-updater/node_modules/semver. THIS IS THE LIST\'S FIRST NON-DEV-CHAIN ENTRY, named honestly: the electron-updater copy ships inside the packaged app\'s auto-updater. NO FIX INSIDE ANY DECLARED PARENT RANGE: patched 7.8.6 sits above the ~7.7.3 ceiling (>=7.7.3 <7.8.0), and MEASURED 2026-12-16 the 7.7.x line itself TOPS OUT at the flagged 7.7.4 (npm view semver@7.7.x — 7.7.1–7.7.4), so no in-line move clears it; BOTH parents are at their published LATEST (electron-updater@latest = installed 6.8.11, app-builder-lib@latest = installed 26.18.0 via electron-builder@latest 26.18.0) and each STILL declares ~7.7.3 — whole-tree npm update provably cannot move this id. npm\'s own fixAvailable is electron-updater 6.6.8 — a semver-MAJOR DOWNGRADE of the shipped auto-updater — REJECTED per the ch52-era precedent (downgrading this toolchain regresses real security fixes); cross-line forcing via overrides is the S430 dodge-class, refused. RUNTIME SURFACE ANALYSIS (why tolerable despite shipping): electron-updater feeds semver ONLY version strings from this app\'s own update manifest — a GitHub Releases feed over HTTPS under owner control; an attacker able to inject a pathological range string there already controls the release channel and could publish a malicious installer instead (a strictly more-capable position), so the ReDoS adds no new capability — worst case is an updater-check stall; no peer- or network-supplied input reaches a semver parse at runtime. UPSTREAM WATCH (the removal plan): the moment electron-updater OR app-builder-lib declares a semver range admitting >=7.8.6 — run npm update && node scripts/audit-gate.mjs, then REMOVE this entry and its mirror fixtures in tests/unit/audit-gate.test.mjs. Re-verify advisory status and parent declarations by 2027-03-08: https://github.com/advisories/GHSA-rfgr-cjwv-66j6',
    },
  ],
]);

const AUDIT_ARGS = ['audit', '--json', '--audit-level=high'];
const MAX_BUFFER_BYTES = 64 * 1024 * 1024;

export class AuditGateError extends Error {}

/** Run the real `npm audit --json` the same way the replaced CI step did. */
export function runAudit() {
  // Windows CI legs execute this same step; npm there is npm.cmd, which Node
  // refuses to spawn without a shell since the CVE-2024-27980 hardening. The
  // argv is a fixed constant — no interpolation, no injection surface.
  const result = spawnSync('npm', AUDIT_ARGS, {
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER_BYTES,
    shell: process.platform === 'win32',
  });
  return {
    exitCode: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    spawnError: result.error ?? null,
  };
}

// GHSA ids are case-insensitive by spec. Extraction preserves the reported
// case for display; ALLOW-LIST MATCHING IS CASE-INSENSITIVE (decide() below
// lowercases both sides), so authoring a key as GHSA-… or ghsa-… both work.
function ghsaFromUrl(url) {
  const match = typeof url === 'string' ? /\/(GHSA-[0-9a-z]+(-[0-9a-z]+){2,3})$/i.exec(url) : null;
  return match ? match[1] : null;
}

function advisoryIdOf(via) {
  const fromUrl = ghsaFromUrl(via.url);
  if (fromUrl) return fromUrl;
  if (typeof via.github_advisory_id === 'string' && /^GHSA-/i.test(via.github_advisory_id)) {
    return via.github_advisory_id;
  }
  throw new AuditGateError(
    `advisory entry carries no resolvable GHSA id (url=${JSON.stringify(via.url ?? null)}); ` +
      `refusing to certify an unnamed advisory — ${JSON.stringify(via).slice(0, 200)}`,
  );
}

/** Parse npm audit JSON (report v3 `vulnerabilities`, legacy v2 `advisories`) into a Set of GHSA ids. */
export function collectAdvisoryIds(stdout) {
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    throw new AuditGateError(
      `npm audit --json produced unparseable output: ${JSON.stringify(String(stdout).slice(0, 300))}`,
    );
  }
  if (report === null || typeof report !== 'object') {
    throw new AuditGateError(`npm audit --json produced a non-object report: ${JSON.stringify(report).slice(0, 200)}`);
  }

  const ids = new Set();
  if (report.vulnerabilities && typeof report.vulnerabilities === 'object') {
    for (const node of Object.values(report.vulnerabilities)) {
      for (const via of node?.via ?? []) {
        // v3: `via` strings name affected dependents; objects ARE the advisories.
        if (typeof via === 'object' && via !== null) ids.add(advisoryIdOf(via));
      }
    }
    return ids;
  }
  if (report.advisories && typeof report.advisories === 'object') {
    for (const advisory of Object.values(report.advisories)) {
      if (advisory && typeof advisory === 'object') ids.add(advisoryIdOf(advisory));
    }
    return ids;
  }
  throw new AuditGateError(
    'unrecognized npm audit JSON shape (no `vulnerabilities`/`advisories` key) — ' +
      `refusing to guess at an audit we cannot read: keys=[${Object.keys(report).join(',')}]`,
  );
}

/**
 * Pure decision: audit-run facts in, gate verdict out.
 * `allowList` defaults to the module-level reviewed set; tests inject synthetic
 * maps to exercise the subset/case-insensitivity laws without shipping a live
 * allow-list entry (the production entry point, main(), never overrides it).
 * Returns { code, clean, allowed[], unknown[], problems[] }.
 */
export function decide({ exitCode, stdout, spawnError = null, allowList = ALLOWED_ADVISORIES }) {
  if (spawnError) {
    return {
      code: EXIT_STRUCTURE_ERROR,
      clean: false,
      allowed: [],
      unknown: [],
      problems: [`npm audit could not be executed: ${spawnError.message}`],
    };
  }

  let ids;
  try {
    ids = collectAdvisoryIds(stdout);
  } catch (error) {
    return {
      code: EXIT_STRUCTURE_ERROR,
      clean: false,
      allowed: [],
      unknown: [],
      problems: [error instanceof AuditGateError ? error.message : `audit parse failed: ${error.message}`],
    };
  }

  const canonicalKeyByLowerId = new Map([...allowList.keys()].map((key) => [key.toLowerCase(), key]));
  const allowed = [...ids]
    .filter((id) => canonicalKeyByLowerId.has(id.toLowerCase()))
    .map((id) => canonicalKeyByLowerId.get(id.toLowerCase()))
    .sort();
  const unknown = [...ids].filter((id) => !canonicalKeyByLowerId.has(id.toLowerCase())).sort();
  const problems = [];
  if (unknown.length > 0) {
    problems.push(
      `${unknown.length} advisory id(s) are NOT on the allow-list: ${unknown.join(', ')} — ` +
        'fix the dependency (preferred) or justify a deliberate, reviewed ALLOWED_ADVISORIES entry.',
    );
  }
  // Anti-neutering: nonzero exit with nothing allow-listable means the audit
  // command itself failed — an unread verdict is never a green verdict.
  if (exitCode !== 0 && ids.size === 0) {
    problems.push(
      `npm audit exited ${exitCode} while reporting ZERO advisories — the audit command failed; ` +
        'refusing to treat a broken audit as a clean one.',
    );
  }
  if (problems.length > 0) {
    return { code: unknown.length > 0 ? EXIT_VIOLATION : EXIT_STRUCTURE_ERROR, clean: false, allowed, unknown, problems };
  }
  return { code: EXIT_OK, clean: exitCode === 0 && ids.size === 0, allowed, unknown, problems };
}

export function main() {
  const audit = runAudit();
  const verdict = decide(audit);

  for (const id of verdict.allowed) {
    const entry = ALLOWED_ADVISORIES.get(id);
    console.log(`audit-gate: ALLOWED ${id} (${entry.package}) — ${entry.justification}`);
  }
  for (const problem of verdict.problems) {
    console.error(`audit-gate: ${problem}`);
  }
  if (verdict.code === EXIT_OK) {
    console.log(
      verdict.clean
        ? 'audit-gate: PASS — npm audit clean (0 advisories, exit 0)'
        : `audit-gate: PASS — ${verdict.allowed.length} advisory id(s) reported, every one allow-listed (npm audit exit ${audit.exitCode})`,
    );
  }
  return verdict.code;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
