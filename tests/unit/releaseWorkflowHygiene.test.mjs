/**
 * @vitest-environment node
 *
 * Review batch 7 (M13+D2 / m28 / m29 / m30 / m35): the tag→release path is
 * still unexercised (no v* tag has ever been pushed — that rehearsal is an
 * OWNER action), but its latent defects are cured and the family laws now
 * carry teeth:
 *  1. M13/D2 — the Create Release step used to attach TWO assets named
 *     SHA256SUMS.txt (the build leg's artifacts/nsis copy and the release
 *     job's regenerated copy). GitHub release assets are name-unique: the
 *     first tag push would have silently overwritten one (losing blockmap
 *     coverage or the installers, depending on order) or 422'd. Exactly one
 *     SHA256SUMS asset may be listed, and the surviving release-job file
 *     must hash the .blockmap the deleted twin used to cover.
 *  2. m28 — electron-builder output goes to release/ (package.json
 *     build.directories.output); AGENTS.md and DEVELOPER.md always CLAIMED it
 *     was gitignored while .gitignore listed no such entry. The ignore is
 *     real now; this test keeps the docs' claim true.
 *  3. m29 — version-check ran with `needs: build`, burning ~45 packaging
 *     minutes before a 10-second tag-vs-package.json drift check could
 *     reject the push. It is needs: [] now; safety is preserved because the
 *     release job still needs BOTH build and version-check.
 *  4. m30 — prerelease detection flagged only beta/alpha; a -rc tag would
 *     have published as STABLE and allowPrerelease=false clients would
 *     auto-install it. '-rc' counts now.
 *  5. m35 — codeql.yml was the only workflow whose jobs lacked
 *     timeout-minutes (the M-WINDOWS-25 deliberate-bounds family law).
 *  6. S-win-031 / windows-031 — the tag `release` job had NO job-level
 *     concurrency while its `release-latest` sibling carried the
 *     non-cancelling publisher guard (WIN-15/WIN-S13): a force-pushed or
 *     recreated tag cancelled an in-flight publish mid-`gh release` — the
 *     half-published state the version-check job exists to detect from the
 *     other side. Pinned structurally (parsed YAML, not raw text).
 *  7. S-win-031 / windows-055 — the release-day CHANGELOG fold (README
 *     "Release process" step 0: the unreleased block moves under a versioned
 *     heading in the bump commit) was pinned by nothing, so a tag could ship
 *     without its fold. version-check gained an arm for it, and this file
 *     EXECUTES the extracted step body against planted-missing (red) and
 *     planted-present (green) fixtures — a text-match-only guard would let a
 *     neutered arm walk free.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { spawnSync } from 'child_process';
import * as zlib from 'node:zlib';
import { load } from 'js-yaml';

const root = resolve(__dirname, '../..');
const wf = readFileSync(resolve(root, '.github/workflows/build.yml'), 'utf-8');
const codeql = readFileSync(resolve(root, '.github/workflows/codeql.yml'), 'utf-8');
const gitignore = readFileSync(resolve(root, '.gitignore'), 'utf-8');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf-8'));
// Parsed once: the S-win-031 pins below assert on STRUCTURE — comments cannot
// satisfy them and prose cannot mask their absence (updateFeedWorkflow idiom).
const doc = load(wf);

describe('release asset integrity (M13/D2)', () => {
  const createRelease = wf.slice(wf.indexOf('- name: Create Release'));
  const filesBlock = createRelease.slice(
    createRelease.indexOf('files: |'),
    createRelease.indexOf('env:', createRelease.indexOf('files: |'))
  );

  it('the release lists EXACTLY one SHA256SUMS.txt asset', () => {
    // count ASSET LINES only (12-space indented paths) — the prose comments
    // inside the block name the file too and must not poison the count.
    const assetLines = filesBlock.match(/^ {12}artifacts\/\S+$/gm) ?? [];
    const sums = assetLines.filter((l) => l.endsWith('SHA256SUMS.txt'));
    expect(sums).toHaveLength(1);
    expect(sums[0]).toBe('            artifacts/SHA256SUMS.txt');
    expect(filesBlock).not.toMatch(/^ {12}artifacts\/nsis\/SHA256SUMS\.txt$/m);
  });

  it('the release job keeps the nsis triplet + both appx installers', () => {
    // S-win-033 (windows-049): the tag release gained the native arm64 package.
    for (const asset of ['artifacts/nsis/*.exe', 'artifacts/nsis/*.exe.blockmap', 'artifacts/nsis/latest.yml', 'artifacts/appx/*.appx', 'artifacts/appx-arm64/*.appx']) {
      expect(filesBlock).toContain(asset);
    }
  });

  it('the surviving checksum command hashes installers AND blockmaps, fail-loud', () => {
    const step = wf.slice(wf.indexOf('- name: Generate SHA256 checksums', wf.indexOf('- name: Get version')));
    const body = step.slice(0, step.indexOf('\n      - name:', 10));
    expect(body).toContain('nsis/*.exe nsis/*.exe.blockmap appx/*.appx appx-arm64/*.appx');
    expect(body).toMatch(/shopt -s nullglob/);
    expect(body).toMatch(/::error::/);
  });
});

describe('release/ is really gitignored (m28)', () => {
  it('package.json sends builder output to release/', () => {
    expect(pkg.build.directories.output).toBe('release');
  });

  it('.gitignore carries a release/ entry', () => {
    expect(gitignore).toMatch(/^release\/$/m);
  });
});

describe('job-graph bounds (m29, m35)', () => {
  it('version-check depends on nothing and rejects drift before packaging', () => {
    const start = wf.indexOf('  version-check:');
    expect(start).toBeGreaterThan(-1);
    const body = wf.slice(start, start + 1200);
    expect(body).toMatch(/needs: \[\]/);
    expect(body).not.toMatch(/needs: build/);
  });

  it('the release job still waits for build AND version-check', () => {
    expect(wf).toMatch(/needs:\s*\[build,\s*version-check\]/);
  });

  it('every codeql job carries timeout-minutes (M-WINDOWS-25 family law)', () => {
    // codeql.yml defines exactly one job today; count top-level job keys under
    // `jobs:` and require one timeout-minutes per job, so adding a job without
    // a bound reddens this pin.
    const jobsSection = codeql.slice(codeql.indexOf('\njobs:\n'));
    const jobCount = (jobsSection.match(/^ {2}[\w-]+:$/gm) ?? []).length;
    const timeoutCount = (jobsSection.match(/^ {4}timeout-minutes:/gm) ?? []).length;
    expect(jobCount).toBeGreaterThan(0);
    expect(timeoutCount).toBe(jobCount);
  });
});

describe('prerelease detection (m30)', () => {
  it('beta, alpha AND -rc flip the prerelease flag', () => {
    expect(wf).toMatch(/contains\(steps\.version\.outputs\.VERSION, 'beta'\)/);
    expect(wf).toMatch(/contains\(steps\.version\.outputs\.VERSION, 'alpha'\)/);
    expect(wf).toMatch(/contains\(steps\.version\.outputs\.VERSION, '-rc'\)/);
  });
});

/* ─── S-win-031 / windows-031: the tag publisher stays uncancellable ──────────
 * The workflow-level `concurrency: cancel-in-progress: true` reaches into
 * every job that does not override it. `release-latest` learned a
 * non-cancelling publisher group the hard way (WIN-15/WIN-S13: a cancel
 * between "delete latest" and "publish latest" left NO rolling release);
 * the tag `release` job had no such guard, so a force-pushed/recreated tag
 * could cancel a publish mid-`gh release` — assets uploaded, tag body or
 * CHANGELOG fold unposted: the half-published state version-check exists to
 * detect from the other side. Pinned on the PARSED job (a comment naming
 * `concurrency` cannot satisfy it).
 */
describe('tag release publisher guard (S-win-031 / windows-031)', () => {
  it('the release job carries a non-cancelling concurrency group', () => {
    const release = doc.jobs.release;
    expect(release, 'build.yml must define the tag release job').toBeTruthy();
    const conc = release.concurrency;
    expect(conc, 'release job must carry a job-level concurrency block (windows-031)').toBeTruthy();
    expect(conc.group, 'group must key on the tag ref, per the acceptance law').toBe('release-${{ github.ref }}');
    expect(conc['cancel-in-progress'], 'a tag publish must never be cancelled mid-flight').toBe(false);
  });

  it('the release-latest sibling guard stays intact', () => {
    const conc = doc.jobs['release-latest'].concurrency;
    expect(conc['cancel-in-progress'], 'WIN-15/WIN-S13: rolling publisher stays uncancellable').toBe(false);
    expect(String(conc.group)).toContain('release-latest-');
  });
});

/* ─── S-win-031 / windows-052: rolling and tag artifacts cannot collide ──────
 * One package.json version feeds both channels, and both used to publish
 * `Phlix-Setup-<version>.exe` / `Phlix <version>.appx` with different bytes
 * under identical names — the README hash-check guidance and a manual
 * install could silently pull the wrong artifact. The cure is a channel
 * stamp derived from the ref in the build job and carried into the
 * electron-builder artifactName override: rolling gains `-latest`, the tag
 * lane keeps the PLAIN name byte-ident to the package.json template — the
 * M-WINDOWS-05 law that feed path == stored asset == updater request path
 * (the rolling release never carries the feed).
 */
describe('channel-distinct artifact names (S-win-031 / windows-052)', () => {
  const channelStep = doc.jobs.build.steps.find((s) => s.id === 'channel');
  const nsisPkg = doc.jobs.build.steps.find((s) => s.name === 'Package NSIS installer');
  const appxPkg = doc.jobs.build.steps.find((s) => s.name === 'Package APPX');

  it('the build job derives a release-channel stamp from the ref', () => {
    expect(channelStep, 'build job must derive the channel stamp (id: channel)').toBeTruthy();
    expect(channelStep.run).toMatch(/refs\/tags\/v/);
    // tag lane: empty stamp (plain versioned name — the feed law); rolling: -latest
    expect(channelStep.run).toMatch(/echo "STAMP=" >> /);
    expect(channelStep.run).toMatch(/echo "STAMP=-latest" >> /);
  });

  /** Builder override in a step's run line → the concrete filename per channel. */
  function overrideName(run, key, ext) {
    const m = new RegExp(`-c\\.${key}\\.artifactName="([^"]+)"`).exec(run);
    expect(m, `packaging step must override ${key}.artifactName`).toBeTruthy();
    const render = (stamp) =>
      m[1]
        .replace('${STAMP}', stamp)
        .replace(/\\\$/g, '$') // bash hands electron-builder its macros unescaped
        .replace('${productName}', pkg.build.productName)
        .replace('${version}', pkg.version)
        .replace('${ext}', ext);
    return { rolling: render('-latest'), tag: render('') };
  }

  it('nsis: rolling and tag names differ; the tag name keeps the feed law', () => {
    const names = overrideName(nsisPkg.run, 'nsis', 'exe');
    expect(names.rolling).not.toBe(names.tag);
    expect(names.rolling).toContain('-latest');
    // tag lane renders byte-ident to the package.json template (updateFeedWorkflow NAME LAW)
    const template = pkg.build.nsis.artifactName
      .replace('${productName}', pkg.build.productName)
      .replace('${version}', pkg.version)
      .replace('${ext}', 'exe');
    expect(names.tag).toBe(template);
    expect(names.tag).not.toMatch(/ /);
  });

  it('appx: rolling and tag names differ; the tag name stays the beauty default', () => {
    const names = overrideName(appxPkg.run, 'appx', 'appx');
    expect(names.rolling).not.toBe(names.tag);
    expect(names.rolling).toContain('-latest');
    // GitHub dot-normalizes spaces in stored asset names (README asset table).
    expect(names.tag.replace(/ /g, '.')).toBe(`${pkg.build.productName}.${pkg.version}.appx`);
  });

  // S-win-033 (windows-049): the arm64 leg packages its own APPX and its name
  // must carry the ${arch} slot — the clobber law from buildWorkflowTruth: two
  // arch builds of one target sharing a name last-writer-wins-clobber.
  const appxArmPkg = doc.jobs.build.steps.find((s) => s.name === 'Package APPX (arm64)');

  /** Render an appx override to the concrete stored asset name per channel. */
  function arm64Names(run) {
    const m = /-c\.appx\.artifactName="([^"]+)"/.exec(run);
    expect(m, 'arm64 packaging must override appx.artifactName').toBeTruthy();
    const render = (stamp) =>
      m[1]
        .replace('${STAMP}', stamp)
        .replace(/\\\$/g, '$') // bash hands electron-builder its macros unescaped
        .replace('${productName}', pkg.build.productName)
        .replace('${version}', pkg.version)
        .replace('${arch}', 'arm64')
        .replace('${ext}', 'appx');
    return { rolling: render('-latest'), tag: render(''), raw: m[1] };
  }

  it('the arm64 leg is an explicit --arch arm64 run with a ${arch} name slot', () => {
    expect(appxArmPkg, 'build job must carry the arm64 appx leg (windows-049)').toBeTruthy();
    expect(appxArmPkg.run).toContain('--win appx --arch arm64 --publish never');
    const names = arm64Names(appxArmPkg.run);
    // the template carries the arch slot (clobber law) and the channel stamp
    expect(names.raw).toContain('\\${arch}');
    expect(names.raw).toContain('${STAMP}');
    // concrete names cannot collide with the x64 package on either channel
    const x64 = overrideName(appxPkg.run, 'appx', 'appx');
    expect(names.rolling).toBe(`${pkg.build.productName} ${pkg.version}-latest arm64.appx`);
    expect(names.tag).toBe(`${pkg.build.productName} ${pkg.version} arm64.appx`);
    expect(names.rolling).not.toBe(x64.rolling);
    expect(names.tag).not.toBe(x64.tag);
    expect(names.rolling).not.toBe(names.tag);
  });
});

/* ─── S-win-031 / windows-055: the release-day CHANGELOG fold has teeth ───────
 * README "Release process" step 0 moves the unreleased block under a
 * versioned heading in the bump commit — pure convention, pinned by nothing:
 * a tag could ship with no CHANGELOG fold while version-check policed only
 * the package.json half. The cure adds a CHANGELOG arm to version-check.
 * The guard EXECUTES the extracted step body (a text-match-only pin would
 * let a neutered arm walk free): planted-missing reddens, both real heading
 * idioms green, and a sibling version's heading cannot answer the tag.
 */
describe('CHANGELOG fold arm in version-check (S-win-031 / windows-055)', () => {
  const steps = doc.jobs['version-check'].steps;
  const fold = steps.find((s) => /CHANGELOG/i.test(String(s.name)));

  it('version-check carries the CHANGELOG fold step, fail-loud and unneutered', () => {
    expect(fold, 'version-check must gain a CHANGELOG fold arm (windows-055)').toBeTruthy();
    expect(fold.env.VERSION, 'arm keys off the tag version output').toBe('${{ steps.tag_version.outputs.VERSION }}');
    expect(fold.run).toContain('CHANGELOG.md');
    expect(fold.run).toContain('::error::');
    expect(fold.run).not.toContain('|| true');
    expect(fold).not.toHaveProperty('continue-on-error');
  });

  function runFold(changelog, version) {
    const dir = mkdtempSync(join(tmpdir(), 'px-changelog-'));
    try {
      writeFileSync(join(dir, 'CHANGELOG.md'), changelog);
      return spawnSync('bash', ['-c', fold.run], {
        cwd: dir,
        env: { ...process.env, VERSION: version },
        encoding: 'utf-8',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('planted-missing: a tag with no fold reddens the arm', () => {
    const res = runFold('# Changelog\n\n## [Unreleased]\n\n- chore only\n\n## [0.9.0] — 2026-01-01\n', '1.0.0');
    expect(res.status, `arm must fail: ${res.stdout}${res.stderr}`).not.toBe(0);
    expect(res.stderr).toContain('::error::');
  });

  it('real tag: both heading idioms this repo uses satisfy the arm', () => {
    const bracketed = runFold('# Changelog\n\n## [Unreleased]\n\n## [1.0.0] — 2026-12-23\n\n- shipped\n', '1.0.0');
    expect(bracketed.status, `bracketed heading must pass: ${bracketed.stderr}`).toBe(0);
    const freeForm = runFold('# Changelog\n\n## 1.0.0\n\n- shipped\n', '1.0.0');
    expect(freeForm.status, `free-form wave heading must pass: ${freeForm.stderr}`).toBe(0);
  });

  it('a sibling version heading cannot answer the tag', () => {
    const res = runFold('# Changelog\n\n## [10.0.0] — 2026-01-01\n\n## [1.0.05] — 2026-01-01\n', '1.0.0');
    expect(res.status, `10.0.0/1.0.05 must not satisfy 1.0.0: ${res.stdout}${res.stderr}`).not.toBe(0);
  });
});

/* ─── windows-001 / S-win-001: the appx feed belt has teeth ───────────────────
 * A Store package must never ship app-update.yml — that manifest is
 * electron-updater's GitHub-feed self-update, which under MSIX identity is
 * certification-requirement 10.2.5 territory (and quitAndInstall against the
 * container is unsound). The property is invocation-dependent, so the belt
 * reads the archive. Like the CHANGELOG fold above, this EXECUTES the
 * extracted step body against planted fixtures — a text-match-only pin would
 * let a neutered belt (`|| true`, or an assertion that never opens the zip)
 * walk free.
 */
describe('appx feed belt in the build job (windows-001 / S-win-001)', () => {
  const steps = doc.jobs.build.steps;
  const belt = steps.find((s) => /appx-no-feed|no updater feed/i.test(String(s.name)));

  it('the build job carries the belt step, fail-loud, unneutered, off the nsis leg', () => {
    expect(belt, 'build job must gain the appx feed belt (windows-001)').toBeTruthy();
    expect(belt.if, 'the nsis leg ships the feed BY DESIGN — the belt is appx-only').toBe("matrix.target != 'nsis'");
    expect(belt.shell).toBe('bash');
    expect(belt.run).toContain('scripts/assert-appx-no-feed.mjs');
    expect(belt.run).toContain('::error::');
    expect(belt.run).not.toContain('|| true');
    expect(belt).not.toHaveProperty('continue-on-error');
  });

  /** Minimal STORED-entry zip: the belt only reads the central directory. */
  function buildZip(entries) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [name, text] of entries) {
      const nameBuf = Buffer.from(name, 'utf8');
      const body = Buffer.from(text, 'utf8');
      const crc = Number(zlib.crc32(body)) >>> 0;
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0, 8); // method: stored
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(body.length, 18);
      local.writeUInt32LE(body.length, 22);
      local.writeUInt16LE(nameBuf.length, 26);
      locals.push(Buffer.concat([local, nameBuf, body]));
      const cen = Buffer.alloc(46);
      cen.writeUInt32LE(0x02014b50, 0);
      cen.writeUInt16LE(20, 4);
      cen.writeUInt16LE(20, 6);
      cen.writeUInt32LE(crc, 16);
      cen.writeUInt32LE(body.length, 20);
      cen.writeUInt32LE(body.length, 24);
      cen.writeUInt16LE(nameBuf.length, 28);
      cen.writeUInt32LE(offset, 42);
      centrals.push(Buffer.concat([cen, nameBuf]));
      offset += 30 + nameBuf.length + body.length;
    }
    const central = Buffer.concat(centrals);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(central.length, 12);
    eocd.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, central, eocd]);
  }

  function runBelt(zips) {
    const dir = mkdtempSync(join(tmpdir(), 'px-appx-belt-'));
    try {
      mkdirSync(join(dir, 'release'));
      // The step body invokes the script by its repo-relative path — the
      // fixture mirrors that layout so the EXECUTED belt is the shipped one.
      mkdirSync(join(dir, 'scripts'));
      copyFileSync(resolve(root, 'scripts/assert-appx-no-feed.mjs'), join(dir, 'scripts', 'assert-appx-no-feed.mjs'));
      for (const [file, entries] of Object.entries(zips)) {
        writeFileSync(join(dir, 'release', file), buildZip(entries));
      }
      return spawnSync('bash', ['-c', belt.run], { cwd: dir, encoding: 'utf-8' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('planted-dirty: an appx carrying app-update.yml reddens the belt', () => {
    const res = runBelt({ 'Phlix 1.0.0.appx': [['Phlix/app-update.yml', 'provider: github\n'], ['AppxManifest.xml', '<x/>']] });
    expect(res.status, `manifest-bearing package must fail: ${res.stdout}${res.stderr}`).not.toBe(0);
    expect(res.stderr).toContain('app-update.yml');
  });

  it('planted-clean: a feedless appx passes, and a look-alike name cannot hide a manifest', () => {
    const pass = runBelt({ 'Phlix 1.0.0.appx': [['Phlix/resources.pri', 'bytes'], ['AppxManifest.xml', '<x/>']] });
    expect(pass.status, `feedless package must pass: ${pass.stdout}${pass.stderr}`).toBe(0);
    // The belt matches the BASENAME, not a substring: app-update.yml.bak is
    // not the manifest, and a nested app-update.yml IS.
    const bak = runBelt({ 'Phlix 1.0.0.appx': [['Phlix/app-update.yml.bak', 'provider: github\n']] });
    expect(bak.status, 'app-update.yml.bak is not the manifest').toBe(0);
    const nested = runBelt({ 'Phlix 1.0.0.appx': [['deep/inside/app-update.yml', 'provider: github\n']] });
    expect(nested.status, 'a nested manifest is still a manifest').not.toBe(0);
  });

  it('fail-loud posture: no .appx to inspect is a belt failure, not a silent pass', () => {
    const res = runBelt({});
    expect(res.status, 'an empty appx leg must redden the belt').not.toBe(0);
    expect(res.stderr).toContain('::error::');
  });

  it('the belt script itself refuses an empty argument list', () => {
    const res = spawnSync('node', [resolve(root, 'scripts/assert-appx-no-feed.mjs')], { encoding: 'utf-8' });
    expect(res.status, 'no arguments is not a pass').not.toBe(0);
    expect(res.stderr).toContain('ERROR:');
  });
});
