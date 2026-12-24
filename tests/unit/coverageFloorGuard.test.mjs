/**
 * @vitest-environment node
 *
 * Coverage floor ratchet guard (phlix-windows-064 / S-windows-29).
 *
 * WHY: the lines threshold in vitest.config.mts sat at 54 since the W0.7 era
 * while real coverage grew to 87.27% — a STATIC floor tolerates silent decay
 * (coverage can slide toward the floor and nobody notices) and invites floor
 * rot (the next "flake fix" lowers the number instead of the curve). The
 * finding's cure is a RATCHET: the floor may only move upward, and only when
 * a fresh coverage measurement justifies it.
 *
 * THE LAW (enforced below, all in this one file):
 *  1. vitest.config.mts `thresholds.lines` EXISTS and parses as an integer.
 *  2. It equals RECORDED_FLOOR exactly. Equality (not just >=) means a quiet
 *     drop fails, AND a raise without rotating this record in the same commit
 *     also fails — the two numbers cannot drift apart in either direction.
 *  3. docs/ci-baseline.md carries the same floor in its present-tense
 *     statements and its History table, and no `lines: NN` quote in that doc
 *     records a floor HIGHER than this guard knows — the document cannot
 *     claim a ratchet that the guard has not recorded. (ci-baseline keeps
 *     historical floor values on purpose, so it gets the <= rule; the
 *     CONTRIBUTING.md fork-caveats quote is present-tense only, so it gets
 *     strict equality below — a stale copy there is exactly the escape the
 *     r1 review caught.)
 *  4. RECORDED_FLOOR stays honest to its provenance: it is below the
 *     measured value it was derived from (a floor at or above the measurement
 *     would be red on day one, which is the definition of not-measured).
 *  5. S-win-041 (windows-023): the GLOBAL floor above is a mean over every
 *     source file — it can hide a security-boundary file far below itself
 *     (src/preload/index.ts sat at ~34% lines while 'All files' read 87). So
 *     vitest.config.mts carries a PER-FILE `thresholds` row for that exact
 *     path, and PRELOAD_FILE/PRELOAD_RECORDED_FLOOR record it here under the
 *     same equality + measured-from-below law as the global ratchet. The
 *     execution cure that earned the number is tests/unit/preloadSurface.
 *     test.ts — its presence and table shape are pinned too, so deleting the
 *     spec while keeping the floor (or vice versa) fails.
 *
 * ROTATION RITUAL (the only lawful way to bump the floor):
 *  a. `npm run build && npx vitest run --coverage --no-file-parallelism`
 *  b. read the measured `% Lines` for All files from the saved log;
 *  c. set the new floor below that measurement, and update — in the SAME
 *     commit — RECORDED_FLOOR, MEASURED_LINES, the PROVENANCE line here, the
 *     `thresholds.lines` value in vitest.config.mts, the floor
 *     statements + History row in docs/ci-baseline.md, and the floor quote
 *     in CONTRIBUTING.md. The sibling copy-truth
 *     pins (docsCopyTruth / reviewDocsTruth) redden until all sites agree.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const read = (p) => readFileSync(resolve(__dirname, '../../', p), 'utf-8');

// ---- the record (rotate together with config + ci-baseline.md + CONTRIBUTING.md)
const RECORDED_FLOOR = 85;
const MEASURED_LINES = 87.27;
const PROVENANCE =
  '87.27% lines measured 2026-12-04 on a clean clone of origin/master ' +
  'c93b149d (node 24.22.3) via `npm run build && ' +
  'npx vitest run --coverage --no-file-parallelism`';

// ---- the per-file record (S-win-041 / windows-023) — rotate together with
// the `'src/preload/index.ts'` block in vitest.config.mts. The global floor is
// a mean and hid this boundary file at ~34%; the surface spec pulled it to
// 98.86% and this floor (95) locks the gain in below the measurement.
const PRELOAD_FILE = 'src/preload/index.ts';
const PRELOAD_RECORDED_FLOOR = 95;
const PRELOAD_MEASURED_LINES = 98.86;

const vitestConfig = read('vitest.config.mts');
const ciBaseline = read('docs/ci-baseline.md');

describe('coverage floor ratchet (phlix-windows-064)', () => {
  it('vitest.config.mts declares an integer thresholds.lines floor', () => {
    const m = vitestConfig.match(/thresholds:\s*\{[^}]*?\n\s*lines:\s*(\d+)/s);
    expect(m, 'thresholds.lines must exist in vitest.config.mts').not.toBeNull();
    expect(Number.isInteger(Number(m[1]))).toBe(true);
  });

  it('the config floor equals the recorded floor — drops AND unrotated raises fail', () => {
    const configFloor = Number(vitestConfig.match(/thresholds:\s*\{[^}]*?\n\s*lines:\s*(\d+)/s)[1]);
    expect(
      configFloor,
      `vitest.config.mts floor moved to ${configFloor} but ${RECORDED_FLOOR} is the ` +
        `recorded ratchet value — lowering the floor is forbidden, and raising it ` +
        `requires rotating RECORDED_FLOOR (and docs/ci-baseline.md) in the same commit ` +
        `(see ROTATION RITUAL in this file's header)`,
    ).toBe(RECORDED_FLOOR);
  });

  it('docs/ci-baseline.md states the recorded floor in the present tense', () => {
    expect(ciBaseline).toContain(`drops below ${RECORDED_FLOOR}%`);
    expect(ciBaseline).toContain(`Coverage enforced at \`lines: ${RECORDED_FLOOR}\``);
  });

  it('docs/ci-baseline.md History records the recorded floor with its measurement', () => {
    expect(ciBaseline, 'History table must carry a row for the current floor').toMatch(
      new RegExp(`\\|\\s*\\*\\*After S-windows-29\\*\\*[^\\n]*lines: ${RECORDED_FLOOR}[^\\n]*\\|`),
    );
    expect(ciBaseline, 'the raised floor row must carry its measured provenance').toMatch(
      new RegExp(`lines: ${RECORDED_FLOOR}[^\\n]*${String(MEASURED_LINES).replace('.', '\\.')}%`),
    );
  });

  it('no `lines: NN` quote in ci-baseline.md claims a floor above the record', () => {
    const quoted = [...ciBaseline.matchAll(/lines:\s*(\d+)/g)].map((m) => Number(m[1]));
    expect(quoted.length, 'doc must quote at least one floor').toBeGreaterThan(0);
    for (const n of quoted) {
      expect(n, `docs quote lines: ${n}, above the recorded ratchet ${RECORDED_FLOOR}`).toBeLessThanOrEqual(
        RECORDED_FLOOR,
      );
    }
  });

  it('CONTRIBUTING.md quotes the recorded floor exactly (present-tense copy — r1 escape)', () => {
    const contributing = read('CONTRIBUTING.md');
    const quoted = [...contributing.matchAll(/lines:\s*(\d+)/g)].map((m) => Number(m[1]));
    expect(quoted.length, 'CONTRIBUTING.md must carry the authoritative-gate floor quote').toBeGreaterThan(0);
    for (const n of quoted) {
      expect(n, `CONTRIBUTING.md quotes lines: ${n} but the recorded floor is ${RECORDED_FLOOR} — rotate it with the ratchet`).toBe(RECORDED_FLOOR);
    }
  });

  it('the recorded floor is derived from (below) its measurement, not fabricated', () => {
    expect(RECORDED_FLOOR, 'floor must leave headroom under the measurement').toBeLessThan(MEASURED_LINES);
    expect(RECORDED_FLOOR, 'a ratchet floor must be a sane percentage').toBeGreaterThan(0);
    expect(MEASURED_LINES, 'provenance is this guard\'s source of truth').toBeLessThanOrEqual(100);
    expect(vitestConfig, 'config must keep the provenance comment naming the measurement').toContain(
      `${MEASURED_LINES}%`,
    );
    expect(PROVENANCE).toContain('87.27%');
  });
});

// ---------------------------------------------------------------------------
// S-win-041 (windows-023): the per-file ratchet for the preload bridge.
//
// WHY the global floor is not enough: `thresholds.lines: 85` is a MEAN over
// every covered source, so a file at ~34% (src/preload/index.ts before this
// step) passes green while its siblings are over-covered. That file is the
// contextIsolation boundary — the exact surface the M-WINDOWS-10 trust gate
// exists to police — so its decay is invisible to the global number and must
// be caught by a floor on the file itself. Vitest 5 supports a glob-keyed
// `thresholds` entry that applies per matching file; the config row and this
// record are rotated together, exactly like the global pair.
// ---------------------------------------------------------------------------

describe('per-file coverage floor for the preload bridge (windows-023)', () => {
  it(`vitest.config.mts declares a '${PRELOAD_FILE}' per-file lines floor`, () => {
    const m = vitestConfig.match(
      /['"]src\/preload\/index\.ts['"]:\s*\{[^}]*?\n\s*lines:\s*(\d+)/s,
    );
    expect(m, 'a per-file thresholds row for the preload bridge must exist').not.toBeNull();
    expect(Number.isInteger(Number(m[1]))).toBe(true);
  });

  it('the config per-file floor equals the recorded value — drops AND unrotated raises fail', () => {
    const configFloor = Number(
      vitestConfig.match(/['"]src\/preload\/index\.ts['"]:\s*\{[^}]*?\n\s*lines:\s*(\d+)/s)[1],
    );
    expect(
      configFloor,
      `vitest.config.mts '${PRELOAD_FILE}' floor moved to ${configFloor} but ` +
        `${PRELOAD_RECORDED_FLOOR} is the recorded value — lowering it is forbidden, and ` +
        `raising it requires rotating PRELOAD_RECORDED_FLOOR in the same commit`,
    ).toBe(PRELOAD_RECORDED_FLOOR);
  });

  it('the recorded per-file floor is below its measurement, not fabricated', () => {
    expect(
      PRELOAD_RECORDED_FLOOR,
      'the per-file floor must leave headroom under the measurement',
    ).toBeLessThan(PRELOAD_MEASURED_LINES);
    expect(PRELOAD_RECORDED_FLOOR).toBeGreaterThan(0);
    expect(PRELOAD_MEASURED_LINES).toBeLessThanOrEqual(100);
    // The config comment must name the measurement it was derived from, the
    // same honesty law as the global floor.
    expect(vitestConfig, 'config comment must record the per-file measurement').toContain(
      `${PRELOAD_MEASURED_LINES}%`,
    );
  });

  it('the execution cure (preloadSurface.test.ts) exists and is table-driven', () => {
    // The floor is only meaningful while the surface spec runs every member;
    // deleting or gutting the spec must redden here, not silently strand the
    // ratchet above a vacuous suite.
    const spec = read('tests/unit/preloadSurface.test.ts');
    expect(spec, 'spec must pin the relay table (channel/payload per member)').toMatch(/RELAY_ROWS/);
    expect(spec, 'spec must pin the listener table (register/fan-out/cleanup)').toMatch(/LISTENER_ROWS/);
    expect(spec, 'spec must assert table↔surface exhaustiveness both directions').toMatch(
      /Object\.keys\(api\)\.sort\(\)/,
    );
    // It exercises against a RECORDING ipcRenderer, not a regex over source.
    expect(spec, 'spec must mock electron with a recording ipcRenderer').toMatch(
      /vi\.mock\('electron'/,
    );
    expect(spec, 'spec must capture the surface off exposeInMainWorld').toMatch(/exposeInMainWorld/);
  });
});
