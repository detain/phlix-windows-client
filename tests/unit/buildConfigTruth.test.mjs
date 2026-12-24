/**
 * @vitest-environment node
 *
 * windows-066 / S-win-047 — build-config cluster truth.
 *
 * The finding merged four drift surfaces that had each outlived their
 * rationale:
 *  1. tsconfig.main.json targeted ES2020 while the runtime is Electron 45
 *     (Node 24) — the emitted main/preload JS undersold every syntax feature
 *     the shipped runtime actually executes, and the pair drifted silently.
 *  2. vite.config.mts had sourcemap:false since W4.11 ("not leaking source
 *     paths"). The renderer-error forwarding (shell:renderer-error) ships
 *     lineno/colno of the PUBLISHED bundle; with no maps at all those
 *     coordinates are unreproducible. `hidden` is the middle path: .map files
 *     are emitted (they ride the asar via dist/**) but no sourceMappingURL
 *     comment points at them, so devtools never fetches them and the served
 *     JS leaks nothing.
 *  3. package.json build.files shipped `build/**` — the whole tree, including
 *     build/tray-icon.png, which no code loads (the tray renders from
 *     icon.ico per the M-WINDOWS-14 DPI law; the no-consumer pair law lives
 *     in tests/unit/buildAssetGate.test.mjs). The asar now carries exactly
 *     the runtime-consumed assets: icon.ico + icon.png (window/tray/fallback
 *     icon), the four thumbar glyphs (THUMBAR_GLYPH_FILES in
 *     src/main/index.ts) and build/appx/** (the Store tileset
 *     electron-builder packages).
 *  4. build.yml's test job ran the FULL suite twice per OS leg: bare
 *     `npm test` everywhere, then `npm test -- --coverage` again on ubuntu.
 *     One coverage run now executes on BOTH legs — half the matrix cost,
 *     and the lines:85 threshold finally fires on Windows instead of only
 *     on ubuntu.
 *
 * Each pin below reddens if the corresponding drift returns.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const root = resolve(__dirname, '../../');
const read = (p) => readFileSync(resolve(root, p), 'utf-8');

const mainTsconfig = JSON.parse(read('tsconfig.main.json'));
const pkg = JSON.parse(read('package.json'));
const vite = read('vite.config.mts');
const wf = read('.github/workflows/build.yml');

describe('main-process tsconfig targets the shipped runtime (windows-066)', () => {
  it('tsconfig.main.json targets ES2024 — the Electron45/Node24 era', () => {
    // Electron 45 embeds Node 24 (package.json engines >=24.0.0); ES2024 is
    // the language level that runtime executes natively. A downgrade back to
    // ES2020 re-opens the drift this pin closes.
    expect(mainTsconfig.compilerOptions.target, 'main/preload emit target').toBe('ES2024');
    expect(mainTsconfig.compilerOptions.lib, 'main/preload lib').toContain('ES2024');
  });

  it('the runtime pair the target names is still what package.json declares', () => {
    // The target bump is only honest while the runtime matches — if either
    // moves, this pin reddens and the tsconfig has to be re-adjudicated.
    expect(pkg.engines.node).toMatch(/24/);
    expect(pkg.devDependencies.electron).toMatch(/^\^45/);
  });
});

describe('renderer ships hidden sourcemaps (windows-066)', () => {
  it('vite.config.mts sets sourcemap to "hidden", not false', () => {
    // 'hidden' = maps emitted (reproducible lineno/colno for forwarded
    // renderer faults) without a sourceMappingURL comment in the served JS.
    expect(vite).toMatch(/sourcemap:\s*'hidden'/);
    expect(vite).not.toMatch(/sourcemap:\s*false/);
  });
});

describe('packaged files are the runtime-needed set (windows-066)', () => {
  const files = pkg.build.files;

  it('the build/** wildcard is gone — no oversized asar', () => {
    expect(files, 'build/** would re-ship unused assets (tray-icon.png)').not.toContain('build/**');
    expect(files.filter((p) => /tray-icon/.test(p)), 'nothing loads tray-icon.png').toHaveLength(0);
  });

  it('every runtime-consumed build asset is named explicitly', () => {
    // Consumers: src/main/index.ts icon.ico/icon.png (tray, window icon,
    // glyph fallback), THUMBAR_GLYPH_FILES (the four transport glyphs), and
    // electron-builder's AppxTarget user-asset dir build/appx/.
    for (const p of [
      'build/icon.ico',
      'build/icon.png',
      'build/thumbar-previous.png',
      'build/thumbar-play.png',
      'build/thumbar-pause.png',
      'build/thumbar-next.png',
      'build/appx/**',
    ]) {
      expect(files, `asar must ship ${p}`).toContain(p);
    }
  });

  it('the dist half of the list is untouched (S-windows-38 law stays)', () => {
    expect(files).toContain('dist/**');
    expect(files).toContain('!dist/**/*.d.ts');
    expect(files).toContain('package.json');
    // The negated set stays the single dist-scoped exclusion.
    expect(files.filter((p) => p.startsWith('!'))).toEqual(['!dist/**/*.d.ts']);
  });
});

describe('CI runs the suite once with coverage on both legs (windows-066)', () => {
  const testJob = wf.slice(wf.indexOf('\n  test:\n'), wf.indexOf('\n  smoke:\n'));

  it('the test job has exactly one suite run, and it carries --coverage', () => {
    const runs = [...testJob.matchAll(/^ {8}run:\s*(.+)$/gm)].map((m) => m[1]);
    const suiteRuns = runs.filter((r) => /^npm test/.test(r.trim()));
    expect(suiteRuns, 'one vitest invocation per leg').toHaveLength(1);
    expect(suiteRuns[0]).toMatch(/--coverage/);
  });

  it('the coverage run is ungated — both OS legs execute it', () => {
    const step = testJob.slice(testJob.indexOf('- name: Run tests with coverage'));
    const body = step.slice(0, step.indexOf('\n      - name:'));
    expect(body, 'coverage run must not grow an os condition').not.toMatch(/^\s+if:/m);
    expect(body).toMatch(/run: npm test -- --coverage/);
  });

  it('the bare double-run step is gone permanently', () => {
    expect(testJob).not.toMatch(/- name: Run tests\n/);
    expect(testJob).not.toMatch(/^ {8}run: npm test$/m);
  });

  it('the uploads stay ubuntu-only (one lcov.info is enough)', () => {
    const codecov = testJob.slice(testJob.indexOf('Upload coverage to Codecov'));
    expect(codecov).toMatch(/if: matrix\.os == 'ubuntu-26\.04'/);
  });
});
