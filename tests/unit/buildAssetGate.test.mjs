/**
 * @vitest-environment node
 *
 * The build asset gate is demand-driven (windows__crossfe 6[i], w08/L2).
 *
 * scripts/check-assets.mjs used to require build/tray-icon.png — a file with
 * zero runtime consumers: createTray() renders the tray from the multi-size
 * build/icon.ico under the M-WINDOWS-14 DPI law (pinned in
 * windowHardening.test.mjs), and a single-size 32px PNG is exactly the
 * wrong-resize shape that law retired. The generator still writes the
 * placeholder (its byte structure is pinned in iconGenerator.test.mjs); the
 * gate no longer demands what nothing renders.
 *
 * Pair law: the two assertions below lock each other. If a future consumer
 * starts rendering tray-icon.png, the second pin reddens and forces the
 * requirement back INTO THE SAME COMMIT as the consumer — never one without
 * the other.
 *
 * S-windows-36 (windows-017) extends the gate to the APPX tileset: the
 * Store build previously shipped electron-builder's SampleAppx placeholder
 * tiles silently. The tests below EXECUTE the gate (RC + fail-loud naming)
 * against the committed tree and against a regenerated scratch tree, re-run
 * app-builder-lib's fallback-inclusion census on the real directory listing,
 * pin the pixel table, and lockstep the committed build/appx against the
 * generator.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { join, resolve } from 'node:path';

const read = (p) => readFileSync(resolve(__dirname, '../../', p), 'utf-8');
const checker = read('scripts/check-assets.mjs');
const requiredBlock = checker.slice(
  checker.indexOf('const REQUIRED_ASSETS'),
  checker.indexOf('];', checker.indexOf('const REQUIRED_ASSETS'))
);

const ROOT = resolve(__dirname, '..', '..');
const REPO_BUILD = join(ROOT, 'build');
const REPO_APPX = join(REPO_BUILD, 'appx');
const SCRATCH = '/tmp/opencode/phlix-exec-1124/scratch/S-windows-36/assets-test';
const SCRATCH_BUILD = join(SCRATCH, 'build');
const SCRATCH_GEN = join(SCRATCH, 'gen');

/**
 * The tileset contract, restated independently of the scripts: exact
 * filenames + Math.round(base * scale / 100) pixel table. If either script
 * drifts from this table, the gate reddens here.
 */
const APPX_TILES = [
  { name: 'StoreLogo', base: [50, 50], scales: [100, 125, 150, 200, 400] },
  { name: 'Square44x44Logo', base: [44, 44], scales: [100, 125, 150, 200, 400] },
  { name: 'Square150x150Logo', base: [150, 150], scales: [100, 125, 150, 200, 400] },
  { name: 'Wide310x150Logo', base: [310, 150], scales: [100, 125, 150, 200, 400] },
  { name: 'SplashScreen', base: [620, 300], scales: [100, 200, 400] }
];
const REQUIRED_APPX = APPX_TILES.flatMap((tile) =>
  tile.scales.map((scale) => ({
    file: `${tile.name}.scale-${scale}.png`,
    width: Math.round((tile.base[0] * scale) / 100),
    height: Math.round((tile.base[1] * scale) / 100)
  }))
);

/** app-builder-lib AppxTarget vendorAssetsForDefaultAssets default slots. */
const APPX_FALLBACK_NAMES = ['StoreLogo', 'Square150x150Logo', 'Square44x44Logo', 'Wide310x150Logo'];

function runNode(script, outDir) {
  const env = { ...process.env };
  if (outDir === null) delete env.PHLIX_ICON_OUT_DIR;
  else env.PHLIX_ICON_OUT_DIR = outDir;
  try {
    execFileSync('node', [`scripts/${script}`], { cwd: ROOT, env, stdio: 'pipe' });
    return { status: 0, out: '' };
  } catch (error) {
    const out = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    return { status: error.status ?? 1, out };
  }
}

function pngSize(buffer) {
  expect(buffer.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

beforeAll(() => {
  rmSync(SCRATCH, { recursive: true, force: true });
  mkdirSync(SCRATCH, { recursive: true });
  cpSync(REPO_BUILD, SCRATCH_BUILD, { recursive: true });
  execFileSync('node', ['scripts/generate-icons.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PHLIX_ICON_OUT_DIR: SCRATCH_GEN },
    stdio: 'pipe'
  });
});

afterAll(() => {
  rmSync(SCRATCH, { recursive: true, force: true });
});

describe('check-assets requires what the build renders', () => {
  it('the two consumed master assets stay required', () => {
    expect(requiredBlock).toMatch(/icon\.png/);
    expect(requiredBlock).toMatch(/icon\.ico/);
  });

  it('tray-icon.png is NOT required — and still has no consumer (pair law)', () => {
    expect(requiredBlock).not.toMatch(/tray-icon\.png/);
    const main = read('src/main/index.ts');
    expect(main).not.toMatch(/tray-icon/);
  });
});

describe('check-assets gates the APPX tileset (S-windows-36)', () => {
  it('passes on the committed tree', () => {
    expect(existsSync(REPO_APPX)).toBe(true);
    const { status } = runNode('check-assets.mjs', null);
    expect(status).toBe(0);
  });

  it('passes on a freshly regenerated tree', () => {
    const { status } = runNode('check-assets.mjs', SCRATCH_GEN);
    expect(status).toBe(0);
  });

  it('fails loud, naming each missing tile', () => {
    for (const { file } of REQUIRED_APPX) {
      const path = join(SCRATCH_BUILD, 'appx', file);
      const saved = readFileSync(path);
      rmSync(path);
      const { status, out } = runNode('check-assets.mjs', SCRATCH_BUILD);
      expect(status, file).toBe(1);
      expect(out, file).toContain(file);
      writeFileSync(path, saved);
    }
  });

  it('blocks the SampleAppx fallback for every vendor default', () => {
    // Re-runs app-builder-lib's isDefaultAssetIncluded census (substring
    // containment, per AppxTarget) on the committed directory listing.
    const listing = readdirSync(REPO_APPX);
    for (const baseName of APPX_FALLBACK_NAMES) {
      expect(
        listing.some((name) => name.includes(baseName)),
        `no committed asset covers ${baseName} — SampleAppx placeholder would ship`
      ).toBe(true);
    }
  });

  it('covers every manifest bare-name slot via a scale-100 tile', () => {
    // AppxTarget writes literal assets\<name>.png refs; makepri resolves
    // them through the resource index built from the .scale-N files.
    for (const name of [...APPX_FALLBACK_NAMES, 'SplashScreen']) {
      expect(existsSync(join(REPO_APPX, `${name}.scale-100.png`)), name).toBe(true);
    }
  });

  it('carries the pinned pixel table', () => {
    for (const { file, width, height } of REQUIRED_APPX) {
      const size = pngSize(readFileSync(join(REPO_APPX, file)));
      expect(`${file} ${size.width}x${size.height}`).toBe(`${file} ${width}x${height}`);
    }
  });

  it('committed build/appx is byte-identical to regeneration', () => {
    expect(readdirSync(REPO_APPX).sort()).toEqual(REQUIRED_APPX.map((t) => t.file).sort());
    for (const { file } of REQUIRED_APPX) {
      const repo = readFileSync(join(REPO_APPX, file));
      const fresh = readFileSync(join(SCRATCH_GEN, 'appx', file));
      expect(repo.equals(fresh), file).toBe(true);
    }
  });

  it('package.json declares the appx user-asset dir and identity', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.build.directories.buildResources).toBe('build');
    // windows-016 / S-win-032: the reserved finalPFN-safe identity name. The
    // Store package identity is permanently fixed at FIRST submission (the PFN
    // derives from it — no rename afterwards), so the value owner decided
    // before any submission is law here, not a free knob: docs/signing.md
    // "Microsoft Store Submission Identity". A drift back to the generic
    // 'Phlix' — or to any other name — after submission would brick the
    // listing; reddening here is the point.
    expect(pkg.build.appx.identityName).toBe('PhlixDesktop');
    expect(pkg.build.appx.applicationId).toBe('Phlix');
  });
});
