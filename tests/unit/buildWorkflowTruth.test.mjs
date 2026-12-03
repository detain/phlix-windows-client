/**
 * @vitest-environment node
 *
 * M-WINDOWS-27 (review windows__devops MIN-4): the build pipeline carried
 * three dead or misleading surfaces —
 *  1. `workflow_dispatch.inputs.version` read ONLY inside the tag-gated
 *     release job: a maintainer dispatching "to build 1.1.0" got 1.0.0 stamped
 *     artifacts and no release. The input can never do its advertised job, so
 *     it is deleted (wiring it would be a feature, not a minors fix).
 *  2. checksum steps globbing `*.appx *.nupkg` patterns this repo never
 *     produces, with `2>/dev/null || echo "No artifacts found"` printing a
 *     lie next to a file that DOES contain checksums (partial glob failure),
 *     while the release body text promises an integrity asset.
 *  3. an "updater note" claiming the auto-updater consumer lives in @phlix/ui
 *     — false: the Electron MAIN PROCESS of this repo is the consumer
 *     (src/main/index.ts autoUpdater; @phlix/ui is the renderer).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const wf = readFileSync(resolve(__dirname, '../../.github/workflows/build.yml'), 'utf-8');
const mainTs = readFileSync(resolve(__dirname, '../../src/main/index.ts'), 'utf-8');

describe('build.yml pipeline truth (M-WINDOWS-27)', () => {
  it('the dead workflow_dispatch version input is gone', () => {
    expect(wf).not.toMatch(/workflow_dispatch:\s*\n\s*inputs:/);
    expect(wf).not.toMatch(/github\.event\.inputs\.version/);
    // dispatch itself stays (CI validation runs), just without a lying input
    expect(wf).toMatch(/workflow_dispatch:/);
  });

  it('the release job derives its version from the tag alone', () => {
    // the tag-extraction line survives; the inputs-first branch does not
    expect(wf).toMatch(/\$\{GITHUB_REF#refs\/tags\/v\}/);
    const getVersionJob = wf.slice(wf.indexOf('- name: Get version'));
    expect(getVersionJob.slice(0, 900)).not.toMatch(/inputs/);
  });

  it('checksum steps are nullglob fail-loud and never print "No artifacts found"', () => {
    expect(wf).not.toMatch(/No artifacts found/);
    const nullglobCount = (wf.match(/shopt -s nullglob/g) || []).length;
    expect(nullglobCount).toBe(4); // build-leg per-target + release-latest checksum + release-latest replace (WIN-S13) + release-job SHA256SUMS (M13/D2)
    // the never-produced .nupkg pattern must not survive in a checksum step
    expect(wf).not.toMatch(/sha256sum[^|\n]*\.nupkg/);
    // both steps refuse to write an empty/misleading integrity file
    expect(wf).toMatch(/::error::[^\n]*checksum|::error::[^\n]*artifact/i);
  });

  it("the updater note names THIS repo's main process as the consumer", () => {
    const note = wf.slice(wf.indexOf('# ─── updater note'), wf.indexOf('# ─── version-check'));
    expect(note.length, 'updater note block located').toBeGreaterThan(80);
    // honest: the consumer lives here...
    expect(note).toMatch(/main process/);
    // ...and no longer outsources consumption to @phlix/ui
    expect(note).not.toMatch(/if @phlix\/ui \(the consuming package\)/i);
    // and that claim is real — the main process is an electron-updater consumer
    expect(mainTs).toMatch(/autoUpdater/);
  });
});

describe('workflows run least-privilege (M-WINDOWS-24)', () => {
  // S-windows-31: test.yml retired into build.yml, so there is exactly one
  // push workflow left to check (codeql.yml never gets a token beyond its own
  // analyser scopes and is covered by its own guards).
  it('the build workflow declares a read-only default token scope', () => {
    expect(wf).toMatch(/^permissions:\n {2}contents: read$/m);
  });

  it('the two release-scope job blocks stay (they override the default deliberately)', () => {
    // Job-level keys only — line-anchored, so the explanatory comment naming
    // the override cannot count as one.
    expect((wf.match(/^ {6}contents: write$/gm) ?? []).length).toBe(2);
  });

  it('GH_TOKEN appears exactly once in build.yml — the latest-release reset', () => {
    expect((wf.match(/GH_TOKEN/g) ?? []).length).toBe(1);
    expect(wf).toMatch(/gh release delete latest/);
    // the electron-builder package steps keep their zero-token posture
    expect(wf).not.toMatch(/GH_TOKEN[^\n]*\n[^\n]*electron-builder/);
  });
});

/* ─── S-windows-34 / phlix-windows-003: NSIS arch config truth ────────────────
 * package.json build.win used to declare the nsis target arch:[x64,arm64]
 * (d5bc747, "add arm64 to nsis target"). Adjudicated mechanism (vendored
 * app-builder-lib): the CI legs package with EXPLICIT CLI targets
 * (`npx electron-builder --win nsis`), which processTargets registers under the
 * HOST arch only, and computeArchToTargetNamesMap early-returns raw CLI target
 * names without ever consulting the config `arch` list. The legs run on
 * windows-2025 (x64), so arm64 was NEVER built — the entry was inert config,
 * the published assets measure one exe + one appx, and d5bc747's premise
 * ("one combined x64+arm64 installer") is false twice: the config arch is
 * ignored under an explicit target, and NSIS has no combined x64+arm64
 * installer. The latent hazard that survives: build.nsis.artifactName carries
 * no ${arch} slot (M-WINDOWS-05 pins it EXACTLY, space-free — see
 * updateFeedWorkflow.test.mjs), so a future bare-config or --all enablement of
 * a second arch would last-writer-wins-clobber Phlix-Setup-<version>.exe AND
 * hard-fail the release-latest count guards (`-ne 2` files / `-ne 3` assets).
 * The cure deletes the inert entry; the discipline below pins the truth so a
 * silent second-arch promise cannot return without the name-slot and count-math
 * rotation landing in the same change. README/CONTRIBUTING were TRUE throughout
 * ("No native ARM64 build is published" / "x64 only") — the contradiction lived
 * in the config alone, and the d5bc747 narrative is forward-corrected in the
 * CHANGELOG per the verbatim-history law.
 */
describe('nsis arch config truth (S-windows-34 / phlix-windows-003)', () => {
  const root = resolve(__dirname, '../../');
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf-8'));
  const readme = readFileSync(resolve(root, 'README.md'), 'utf-8');
  const targets = pkg.build.win.target;
  const nsis = targets.find((t) => t.target === 'nsis');
  const appx = targets.find((t) => t.target === 'appx');

  it('the shipped config promises no second architecture', () => {
    // The deletion makes the config state the shipped reality. If a REAL
    // per-arch pipeline is ever funded, this pin rotates together with the
    // name-slot and count-math requirements asserted below — never alone.
    expect(nsis.arch, 'build.win nsis arch list').toEqual(['x64']);
    expect(appx.arch, 'build.win appx arch list').toEqual(['x64']);
  });

  it('the packaging legs stay explicit CLI-target runs on the x64 windows-2025 host', () => {
    // Under these commands electron-builder ignores any config arch list (see
    // the block comment) — precisely why the deleted arm64 entry never shipped.
    expect(wf).toMatch(/npx electron-builder --win nsis --publish never/);
    expect(wf).toMatch(/npx electron-builder --win appx --publish never/);
    expect(wf).toMatch(/runs-on: windows-2025/);
  });

  it('clobber guard: a multi-arch target must carry the ${arch} name slot', () => {
    // Two arch builds of one target render the SAME artifact name unless the
    // template has ${arch}; the later write silently clobbers the earlier one
    // and every glob downstream uploads whichever installer landed last. An
    // inert config arch is exactly what this law exists to forbid resurrecting
    // without its name slot. (Absent per-target artifactName today for appx:
    // the default template already embeds the arch — declaring one without
    // ${arch} coverage would be an explicit config act, pinned below.)
    const names = { nsis: pkg.build.nsis.artifactName, appx: pkg.build.appx.artifactName };
    for (const t of targets) {
      if ((t.arch ?? []).length > 1) {
        const name = names[t.target];
        expect(name, `multi-arch target "${t.target}" needs an explicit artifactName`).toBeTypeOf('string');
        expect(name, `multi-arch target "${t.target}" needs a \${arch} name slot`).toContain('${arch}');
      }
    }
  });

  it('release-latest count math derives from the config (x64-only, unchanged)', () => {
    // One installer artifact per declared arch: nsis .exe + appx .appx = the
    // 2-file checksum guard; + the regenerated SHA256SUMS.txt = the 3-asset
    // publish guard. If the config ever grows an arch, the derived count
    // reddens HERE before the workflow literals could hard-fail mid-release.
    const installers = targets.reduce((n, t) => n + (t.arch ?? [null]).length, 0);
    expect(installers, 'configured installer artifacts must equal the `-ne 2` guard').toBe(2);
    expect(wf).toMatch(/\$\{#files\[@\]\} -ne 2/);
    expect(wf).toMatch(/\$\{#assets\[@\]\} -ne 3/);
  });

  it('README and the config tell the same architecture story', () => {
    // Docs were true while the config lied; after the deletion they must STAY
    // a superset-free match: every arch the config declares has to be one the
    // README does not publicly deny.
    expect(readme).toMatch(/No native ARM64 build is published/);
    expect(readme).toMatch(/are x64-only/);
    for (const t of targets) {
      for (const arch of t.arch ?? []) {
        if (arch === 'x64') continue;
        expect(
          readme,
          `build.win declares "${arch}" but README denies a native ${arch} build`
        ).not.toMatch(new RegExp(`No native ${arch.toUpperCase()} build is published`));
      }
    }
  });
});

/* ─── S-windows-32 / phlix-windows-056 + phlix-windows-031: fork-PR surface ───
 * The retired test.yml paths filter (src/**, package.json, build.yml) missed
 * package-lock.json, the tsconfigs, the vite/playwright configs, scripts/** and
 * build/** — a packaging or tsconfig break reached master unvalidated (056).
 * S-windows-31 retired the filter entirely, and this step ADJUDICATES that
 * state as the deliberate law: no filter = no omission. And CONTRIBUTING used
 * to claim a fork PR "executes only the lint/unit/audit legs" while typecheck,
 * the Windows smoke legs and full NSIS+APPX packaging in fact run (031). Of
 * the step's two offered fixes (gate build/smoke on event_name==push, or truth
 * the claim) the DOCS side was taken — gating the Windows legs off PRs would
 * resurrect exactly the post-merge regression surface 056 closed. The pins
 * below fail if either side drifts: the filter may not return, and the
 * fork-scope section must keep naming the real job set.
 */
describe('fork-PR surface truth (S-windows-32 / phlix-windows-056 + 031)', () => {
  const contributing = readFileSync(resolve(__dirname, '../../CONTRIBUTING.md'), 'utf-8');

  it('build.yml pull_request carries NO paths filter — every path gates pre-merge', () => {
    const onBlock = wf.slice(wf.indexOf('\non:\n'), wf.indexOf('\nconcurrency:'));
    expect(onBlock).toMatch(/pull_request:/);
    // a re-added filter (either direction) reopens the 056 omission hole
    expect(onBlock).not.toMatch(/^\s+paths:/m);
    expect(onBlock).not.toMatch(/^\s+paths-ignore:/m);
    // and the no-omission decision stays documented at the trigger itself,
    // naming the formerly-missed surfaces
    expect(onBlock).toMatch(/package-lock\.json/);
    expect(onBlock).toMatch(/tsconfig/);
    expect(onBlock).toMatch(/scripts\/\*\*/);
    expect(onBlock).toMatch(/build\/\*\*/);
    // the electron-builder.* "omission" is vacuous: no such file exists, the
    // packaging config rides package.json's "build" block (AGENTS.md Build §)
    expect(onBlock).toMatch(/electron-builder/);
    expect(onBlock).toMatch(/package\.json/);
  });

  it('CONTRIBUTING fork-scope matches the real PR job matrix (docs side of 031)', () => {
    const section = contributing.slice(
      contributing.indexOf('## Fork pull requests and CI secrets'),
      contributing.indexOf('## Scope notes')
    );
    expect(section.length, 'fork-scope section located').toBeGreaterThan(80);
    // the false claim is gone permanently
    expect(section).not.toMatch(/executes only\s*\n?\s*the lint\/unit\/audit legs/i);
    // the honest claim names what actually runs on a fork PR:
    expect(section).toMatch(/typecheck/);
    expect(section).toMatch(/smoke/);
    expect(section).toMatch(/windows-2025/i);
    expect(section).toMatch(/packaging/);
    expect(section).toMatch(/NSIS \+ APPX/);
    // both docs agree the no-filter law is what makes "every path" true
    expect(section).toMatch(/paths:/);
    // release paths stay excluded in BOTH sources: the claim names the
    // tag/push-gated jobs, and the workflow really gates them
    expect(section).toMatch(/release-latest/);
    expect(section).toMatch(/version-check/);
    expect(wf).toMatch(/github\.event_name == 'push'/);
    expect((wf.match(/startsWith\(github\.ref, 'refs\/tags\/v'\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
