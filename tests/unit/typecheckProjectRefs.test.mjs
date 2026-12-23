/**
 * @vitest-environment node
 *
 * CI cure (deferred-9 lane, 2026-11-03): the renderer's m20 import of
 * `../main/urlValidator` rides tsconfig.json's composite project reference
 * (tsconfig.main.json) — a referenced project resolves through its BUILD
 * OUTPUT (.d.ts), which a bare `npm ci` never creates. The Type Check jobs
 * ran `npx vue-tsc --noEmit` straight after install, so on the clean CI
 * tree the very first renderer check failed TS6305 (Test 41714206181 /
 * Build 41714206577, and again at 549ec98) while local runs rested green on
 * a stale dist/ from earlier builds — the estate's 'local gates must mirror
 * CI steps' lesson in its inverse form (stale local artifacts mask reds).
 *
 * Law pinned here:
 *  1. the Type Check job (build.yml `typecheck` — S-windows-31 retired
 *     test.yml's `types` twin into it) builds
 *     the main composite project (exactly `npx tsc -p tsconfig.main.json`)
 *     BEFORE the renderer pass, so the referenced outputs exist;
 *  2. that build step precedes 'Type check renderer' and 'Type check tests'
 *     in step order (the tests project resolves the same outputs);
 *  3. the pre-existing trio of type steps keeps its exact names — the cure
 *     inserts a step, it never renames the checks.
 *
 * S-windows-38 addendum (finding phlix-windows-058): the SAME emitted .d.ts
 * that the laws above depend on were being copied into the packaged asar by
 * the `dist/**` entry of build.files — type-build artifacts are not runtime
 * code and have no business shipping to users. The asar gate therefore lives
 * in package.json (a negated, dist-scoped exclusion of the emitted type
 * declarations), NEVER in tsconfig.main.json: silencing or
 * redirecting declaration emit (declaration:false or a declarationDir
 * outside dist/) would starve the project-reference resolution this file's
 * header documents and re-open the deferred-9 TS6305 red. Pin law: .d.ts stay
 * emitted into dist (build side) and stay out of the asar (package side).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const pkg = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf-8'));
const mainTsconfig = JSON.parse(readFileSync(resolve(__dirname, '../../tsconfig.main.json'), 'utf-8'));

const wf = (name) =>
  readFileSync(resolve(__dirname, '../../.github/workflows', name), 'utf-8');

const stepNames = (doc) =>
  [...doc.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1]);

describe('Type Check jobs build the composite main project before the renderer pass', () => {
  for (const file of ['build.yml']) {
    it(`${file} has the main-project build step with the exact command`, () => {
      const doc = wf(file);
      const names = stepNames(doc);
      expect(names.filter((n) => n === 'Build main process (project-reference output)')).toHaveLength(1);
      expect((doc.match(/run: npx tsc -p tsconfig\.main\.json\n/g) ?? []).length).toBe(1);
    });

    it(`${file}: the build precedes BOTH dependent checks in step order`, () => {
      const names = stepNames(wf(file));
      const build = names.indexOf('Build main process (project-reference output)');
      const renderer = names.indexOf('Type check renderer');
      const tests = names.indexOf('Type check tests');
      expect(build, 'missing build step').toBeGreaterThan(-1);
      expect(renderer).toBeGreaterThan(build);
      expect(tests).toBeGreaterThan(build);
      expect(renderer, 'missing renderer step').toBeGreaterThan(-1);
    });

    it(`${file}: the three type-check step names stay verbatim`, () => {
      const names = stepNames(wf(file));
      for (const n of [
        'Type check renderer',
        'Type check main process',
        'Type check tests',
      ]) {
        expect(names, n).toContain(n);
      }
    });
  }
});

describe('windows-017 — the local typecheck script mirrors the CI build-before-check order', () => {
  it('npm run typecheck compiles the main composite project before the renderer pass', () => {
    // Rotated red-first: at the pre-cure package.json the script opened with
    // `vue-tsc --noEmit`, so on a fresh clone (no dist/) the very first pass
    // died TS6305 while CI stayed green behind build.yml's project-reference
    // step. The cure moves that step into the script itself.
    const script = pkg.scripts.typecheck;
    expect(
      script.startsWith('npm run build:electron && '),
      'typecheck must emit the project-reference outputs first — a bare renderer ' +
        'pass TS6305s on a clean tree (windows-017)',
    ).toBe(true);
    expect(script.indexOf('vue-tsc --noEmit'), 'renderer pass must follow the build').toBeGreaterThan(
      script.indexOf('npm run build:electron'),
    );
    expect(
      script.indexOf('tsc -p tsconfig.main.json --noEmit'),
      'the --noEmit main pass must stay after the renderer pass (check, not rebuild)',
    ).toBeGreaterThan(script.indexOf('vue-tsc --noEmit'));
  });

  it('build:electron is the emitting compile the refs resolve (no --noEmit)', () => {
    // The script half of law 1 only works if the prefixed build actually
    // writes dist/ — an --noEmit variant would starve the resolution the
    // header documents, exactly the trap the S-windows-38 addendum names.
    expect(pkg.scripts['build:electron']).toMatch(/tsc -p tsconfig\.main\.json(?! --noEmit)/);
  });
});

describe('S-windows-38 — emitted .d.ts ship to disk for the refs but stay out of the asar', () => {
  it('main project still emits declarations into dist/ (ref-resolution face unchanged)', () => {
    // composite forces declaration:true; with no declarationDir the .d.ts land
    // beside the .js under outDir — exactly what the project-reference passes
    // above resolve. This half of the law must NEVER be "fixed" via tsconfig.
    expect(mainTsconfig.compilerOptions.composite).toBe(true);
    expect(mainTsconfig.compilerOptions.declarationDir, 'declarationDir would relocate the .d.ts the refs resolve').toBeUndefined();
    expect(mainTsconfig.compilerOptions.outDir).toBe('dist');
  });

  it('build.files packs dist/ yet carries the dist-scoped .d.ts exclusion', () => {
    expect(pkg.build.files).toContain('dist/**');
    expect(pkg.build.files, 'asar must not ship type-build artifacts (phlix-windows-058)').toContain('!dist/**/*.d.ts');
  });

  it('every negated files entry is the scoped dist exclusion — no unscoped !**/*.d.ts collateral', () => {
    const negated = pkg.build.files.filter((p) => p.startsWith('!'));
    expect(negated).toEqual(['!dist/**/*.d.ts']);
  });
});
