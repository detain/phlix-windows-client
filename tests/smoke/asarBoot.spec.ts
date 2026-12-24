/**
 * Packaged-artifact boot smoke test — the app.asar leg (windows-018 / S-win-036).
 *
 * WHY A SECOND SMOKE SPEC EXISTS
 * ------------------------------
 * `tests/smoke/boot.spec.ts` boots the DEV ENTRYPOINT: `electron
 * dist/main/index.js` with `PHLIX_FORCE_PRODUCTION=1`. That process is
 * UNPACKAGED — `app.isPackaged` is false, `__dirname` points into the working
 * tree, and every dependency resolves through the repo's hoisted node_modules.
 * The artifact users install is a different layout: the entry is
 * `resources/app.asar/dist/main/index.js`, the preload is reached by
 * `path.join(__dirname, '../preload/index.js')` INSIDE the archive, the `app://`
 * handler streams `RENDERER_DIST_DIR` (`path.join(__dirname, '../renderer')`)
 * from inside the archive, and electron-store v12 — an ESM-only package loaded
 * through `require()` — is read from inside the archive. None of those four
 * reads is exercised by the dev-entry leg, so a packaging-only regression (a
 * `build.files` edit that drops `dist/preload`, an asar layout change) boots
 * green in CI and ships silently to auto-updating installs. That gap is
 * phlix-windows-018.
 *
 * WHAT THIS LEG ASSERTS
 * ---------------------
 * It launches the PACKAGED binary from an unpacked artifact directory and
 * attaches over CDP exactly as the dev-entry spec does, then covers the four
 * surfaces the finding names:
 *   1. LAYOUT — the archive is what runs: `resources/app.asar` exists, no loose
 *      `resources/app` directory exists beside it, and the three legs of the
 *      packaged path map (main entry, preload, renderer document) are inside
 *      the archive the manifest points at.
 *   2. BRIDGE WIRING — `window.electronAPI` is exposed, which can only happen
 *      if the preload resolved from its asar-relative path, and the static
 *      `platform` stamp on that bridge came from the packaged process.
 *   3. CSP META + BOOT SCREENS — the live document's Content-Security-Policy
 *      meta is byte-equal to the one in the ARCHIVED `index.html` (an
 *      archive→DOM equality, so it doubles as proof the served bytes came out
 *      of the archive), the pre-JS splash detached, the SPA shell mounted, no
 *      `app://` error document was committed, and a reload sampled under a
 *      listener attached BEFORE the navigation reports zero CSP violations.
 *   4. ELECTRON-STORE v12 UNDER ASAR — a live `setServerUrl` → `getServerUrl`
 *      round-trip through the bridge plus the persisted `deviceId` read, with
 *      the store file proven to land in `userData` OUTSIDE the read-only
 *      archive.
 *
 * HOW IT IS SELECTED
 * ------------------
 * The leg is opt-in: it runs only when `PHLIX_PACKAGED_DIR` names an unpacked
 * artifact directory (playwright project `packaged-asar`, npm script
 * `smoke:asar`). Without that variable the test reports SKIPPED, which is what
 * keeps `npm run smoke` the fast dev-entry leg it has always been. The CI leg
 * that sets it is the NSIS packaging step in build.yml — the same job that
 * produces the installer, so `win-unpacked` is already on disk and the boot
 * costs one Electron launch rather than a second packaging pass.
 *
 * The seat's "`--no-ob` or equivalent" is read here as the sandbox posture: the
 * packaged binary boots SANDBOXED first on Windows (the shipped posture,
 * phlix-windows-061's law, mirrored from the dev-entry spec) and falls back to
 * `--no-sandbox` only with a disclosed annotation; Linux boots `--no-sandbox`
 * under xvfb, exactly as the dev-entry leg does.
 *
 * ISOLATION
 * ---------
 * `userData` is redirected into a throwaway directory via XDG_CONFIG_HOME /
 * APPDATA. Two reasons: the leg must never write into a real install's config,
 * and Electron's single-instance lock is keyed on the userData path — sharing
 * it with the dev-entry leg would let a survivor of that spec make this boot
 * exit as a second instance instead of failing loudly (the poisoning
 * boot.spec.ts documents behind its own afterEach).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { test, expect, chromium } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
// @electron/asar is electron-builder's own archive reader (hoisted under the
// declared devDependency `electron-builder`; typed, CJS). The layout leg needs
// to read the shipped archive the way Electron reads it — plain fs cannot, and
// reimplementing the header format here would be a second source of truth
// about the artifact's shape.
import { extractFile, listPackage } from '@electron/asar';

const ASAR_HOST = '127.0.0.1';
// Distinct from boot.spec.ts's 9222. The two legs never run at once (workers:
// 1, fullyParallel: false), but a distinct port turns any overlap into a loud
// bind failure on the second leg instead of a silent attach to the wrong build.
const ASAR_PORT = 9223;

/** Selection knob — an unpacked artifact dir (`release/win-unpacked` in CI). */
const PACKAGED_DIR_ENV = (process.env.PHLIX_PACKAGED_DIR ?? '').trim();

/**
 * The packaged path map: the three asar-relative legs the main process
 * resolves at boot (`main` from the archived manifest, the preload from
 * `__dirname/../preload`, the renderer document from `RENDERER_DIST_DIR`).
 * Mangling any one of them is a packaging-only regression this leg owns.
 */
const ASAR_PATH_MAP = ['dist/main/index.js', 'dist/preload/index.js', 'dist/renderer/index.html'];

/** Root executables an Electron artifact ships that are not the app itself. */
const NOT_THE_APP = new Set(['chrome-sandbox', 'chrome_crashpad_handler', 'crashpad_handler']);

/**
 * electron-builder names the Windows executable after `build.productName`
 * (`Phlix.exe`) and the Linux one after package.json `name` (`phlix-windows`).
 * Both spellings are preferred, but an unrecognised SINGLE executable is
 * booted anyway: the leg's job is to launch whatever the artifact's own root
 * offers, never a tree we rebuilt ourselves.
 */
const PREFERRED_BINARIES = ['Phlix.exe', 'Phlix', 'phlix-windows.exe', 'phlix-windows'];

/**
 * Kill the packaged process AND its process group.
 *
 * Same law as `killElectronProcess` in boot.spec.ts: the child is detached so
 * it leads its own group (xvfb-run → Xvfb → Electron → renderer/gpu children),
 * and on Windows the tree needs `taskkill /T /F`. A survivor holds the CDP
 * port and the userData-keyed single-instance lock and poisons the next run.
 */
function killPackagedProcess(proc: ChildProcess): void {
  if (!proc.pid) return;
  if (process.platform === 'win32') {
    const treeKill = spawnSync('taskkill', ['/T', '/F', '/PID', String(proc.pid)], {
      stdio: 'ignore',
    });
    if (treeKill.status === 0) return;
    proc.kill();
    return;
  }
  try {
    process.kill(-proc.pid, 'SIGTERM');
    return;
  } catch {
    // Group kill failed — fall through to a direct kill.
  }
  proc.kill();
}

// An assertion failure mid-test must never leak the detached group (see the
// identical guard in boot.spec.ts). afterEach runs on every exit path and the
// killer is idempotent.
let activePackaged: ChildProcess | null = null;
let isolatedUserData: string | null = null;

test.afterEach(() => {
  if (activePackaged) {
    killPackagedProcess(activePackaged);
    activePackaged = null;
  }
  if (isolatedUserData) {
    rmSync(isolatedUserData, { recursive: true, force: true });
    isolatedUserData = null;
  }
});

/**
 * Locate the artifact's own executable. Fails LOUD with the census it saw
 * rather than guessing — a renamed or missing binary is exactly the
 * packaging-only regression class this leg exists to catch.
 */
function resolvePackagedBinary(dir: string): string {
  if (!existsSync(dir)) {
    throw new Error(`PHLIX_PACKAGED_DIR names no directory: ${dir}`);
  }
  const names = readdirSync(dir).filter((name) => {
    if (NOT_THE_APP.has(name)) return false;
    let st;
    try {
      st = statSync(path.join(dir, name));
    } catch {
      return false;
    }
    if (!st.isFile()) return false;
    if (process.platform === 'win32') return name.toLowerCase().endsWith('.exe');
    return (st.mode & 0o111) !== 0;
  });
  const chosen =
    PREFERRED_BINARIES.find((n) => names.includes(n)) ?? (names.length === 1 ? names[0] : undefined);
  if (!chosen) {
    throw new Error(
      `cannot identify the packaged executable in ${dir} — candidates seen: ${JSON.stringify(names)}`,
    );
  }
  return path.join(dir, chosen);
}

/** Archive entry names normalised to forward slashes across both OS legs. */
function archiveEntries(asarPath: string): string[] {
  // `isPack: false` — the listing mode, not the pack dry-run (ListOptions makes
  // the flag required rather than optional).
  return listPackage(asarPath, { isPack: false }).map((entry) => entry.split(path.sep).join('/'));
}

type PackagedLaunch =
  | { ok: true; proc: ChildProcess; output: () => string }
  | { ok: false; reason: string; output: () => string };

/**
 * Spawn the packaged binary (detached, leading its own process group) and wait
 * for its CDP endpoint. No app-path argument: a packaged executable finds its
 * app inside its own `resources/` — that is the whole subject of this leg.
 */
async function launchPackaged(
  binary: string,
  sandbox: boolean,
  userDataRoot: string,
): Promise<PackagedLaunch> {
  const flags = [
    '--disable-gpu',
    ...(sandbox ? [] : ['--no-sandbox']),
    `--remote-debugging-address=${ASAR_HOST}`,
    `--remote-debugging-port=${ASAR_PORT}`,
  ];
  const useXvfb = process.platform === 'linux';
  const spawnCmd = useXvfb ? 'xvfb-run' : binary;
  const spawnArgs = useXvfb
    ? ['--auto-servernum', '--server-args=-screen 0 1280x720x24', binary, ...flags]
    : flags;

  const proc = spawn(spawnCmd, spawnArgs, {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    // The absolute executable path is passed directly — no cmd.exe wrapper, so
    // taskkill /T above walks the real Electron tree.
    shell: false,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      // Belt for the unpackaged case: an artifact that somehow reports
      // isPackaged=false must still not open the Vite dev URL.
      PHLIX_FORCE_PRODUCTION: '1',
      ELECTRON_DISABLE_GPU: '1',
      // userData isolation (see ISOLATION in the file header).
      XDG_CONFIG_HOME: userDataRoot,
      XDG_CACHE_HOME: userDataRoot,
      APPDATA: userDataRoot,
      LOCALAPPDATA: userDataRoot,
    },
  });

  // Registered immediately so the afterEach sweeper covers every later exit path.
  activePackaged = proc;

  let childOutput = '';
  proc.stdout?.on('data', (chunk) => { childOutput += chunk.toString(); });
  proc.stderr?.on('data', (chunk) => { childOutput += chunk.toString(); });
  const output = () => childOutput;

  proc.unref();

  const cdpUrl = `http://${ASAR_HOST}:${ASAR_PORT}`;
  let cdpReady = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (proc.exitCode !== null) break;
    try {
      const res = await fetch(`${cdpUrl}/json/version`);
      if (res.ok) {
        cdpReady = true;
        break;
      }
    } catch {
      // Endpoint not up yet — keep polling.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  if (proc.exitCode !== null) {
    killPackagedProcess(proc);
    activePackaged = null;
    return {
      ok: false,
      reason: `packaged process exited early with code ${proc.exitCode}`,
      output,
    };
  }
  if (!cdpReady) {
    killPackagedProcess(proc);
    activePackaged = null;
    return { ok: false, reason: `packaged process never exposed the CDP endpoint at ${cdpUrl}`, output };
  }
  return { ok: true, proc, output };
}

test('packaged asar boot smoke test', async () => {
  test.skip(
    PACKAGED_DIR_ENV === '',
    'packaged-asar leg runs only when PHLIX_PACKAGED_DIR points at an unpacked artifact directory',
  );

  const packagedDir = path.resolve(PACKAGED_DIR_ENV);
  const asarPath = path.join(packagedDir, 'resources', 'app.asar');
  const looseAppDir = path.join(packagedDir, 'resources', 'app');

  // ── 1. LAYOUT: what we are about to boot is the archive, not a directory ──
  let archivedCsp: string;
  let archivedMain: string;
  await test.step('artifact layout (asar path map)', async () => {
    expect(existsSync(packagedDir), `unpacked artifact dir missing: ${packagedDir}`).toBe(true);
    expect(
      existsSync(asarPath),
      'the artifact must ship resources/app.asar — this leg exists to boot the archive layout',
    ).toBe(true);
    // electron-builder writes a loose resources/app when asar is off; if that
    // ever happens the boot below would silently test the WRONG layout, so the
    // absence is asserted rather than assumed.
    expect(
      existsSync(looseAppDir),
      'resources/app (loose, un-asared app directory) exists beside the archive — the boot would not prove asar resolution',
    ).toBe(false);

    const entries = archiveEntries(asarPath);
    for (const leg of ASAR_PATH_MAP) {
      expect(entries, `asar path map is missing /${leg}`).toContain(`/${leg}`);
    }
    // The manifest is what Electron itself reads to find the entry; a mismatch
    // here means the archive layout and the code paths have drifted apart.
    const archivedPkg = JSON.parse(extractFile(asarPath, 'package.json').toString('utf8')) as {
      main?: string;
    };
    archivedMain = archivedPkg.main ?? '';
    expect(archivedMain, 'archived manifest main').toBe('dist/main/index.js');

    // CSP is read out of the ARCHIVE here and compared against the live DOM
    // below — the archive→document equality is what pins the served bytes.
    const archivedHtml = extractFile(asarPath, 'dist/renderer/index.html').toString('utf8');
    const cspMatch = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i.exec(
      archivedHtml,
    );
    // Thrown rather than expect()-ed because the value feeds a later
    // archive→DOM equality: a null here must stop the leg, not narrow by
    // assertion (toBeTruthy leaves the type as `RegExpExecArray | null`).
    if (!cspMatch) {
      throw new Error('archived dist/renderer/index.html declares no CSP meta');
    }
    archivedCsp = cspMatch[1];
  });

  // ── 2. BOOT the packaged binary ───────────────────────────────────────────
  isolatedUserData = mkdtempSync(path.join(tmpdir(), 'phlix-asar-smoke-'));
  const binary = resolvePackagedBinary(packagedDir);
  const isWindows = process.platform === 'win32';
  const cdpUrl = `http://${ASAR_HOST}:${ASAR_PORT}`;

  let launch = await launchPackaged(binary, isWindows, isolatedUserData);
  if (!launch.ok && isWindows) {
    test.info().annotations.push({
      type: 'sandbox-fallback',
      description:
        `phlix-windows-061 posture: sandboxed packaged boot failed (${launch.reason}); ` +
        'retried with --no-sandbox. This leg did NOT validate the packaged sandbox posture.',
    });
    launch = await launchPackaged(binary, false, isolatedUserData);
  }
  if (!launch.ok) {
    throw new Error(
      `packaged boot failed for ${binary}: ${launch.reason}\n--- child output ---\n${launch.output()}`,
    );
  }
  const proc = launch.proc;

  let browser;
  try {
    browser = await chromium.connectOverCDP(cdpUrl, { timeout: 30_000 });
  } catch (connectError) {
    killPackagedProcess(proc);
    activePackaged = null;
    const wrapped = new Error(
      `Failed to connect to the packaged app via CDP: ${connectError}\n--- child output ---\n${launch.output()}`,
    );
    (wrapped as Error & { cause?: unknown }).cause = connectError;
    throw wrapped;
  }

  try {
    let context = browser.contexts()[0];
    if (!context) context = await browser.newContext();
    const page = context.pages()[0];
    if (!page) throw new Error('No window found in the packaged app CDP session');

    // ── 3. BRIDGE WIRING through the asar-resolved preload ──────────────────
    await test.step('bridge wiring', async () => {
      const electronAPI = await page.evaluate(() => (globalThis as unknown as Window).electronAPI);
      expect(
        electronAPI,
        'window.electronAPI is undefined — the preload did not load from its asar-relative path',
      ).toBeDefined();

      // The static stamp is the preload's OWN process.platform, so a value
      // here proves the archived preload evaluated, not a stub.
      expect(
        await page.evaluate(() => (globalThis as unknown as Window).electronAPI?.platform),
        'preload platform stamp',
      ).toBe(process.platform);

      // W0.3 re-proven under asar: the id is generated and persisted by
      // electron-store in the packaged main process (see the store leg).
      const deviceId = await page.evaluate(
        () => (globalThis as unknown as Window).electronAPI?.getDeviceId(),
      );
      expect(deviceId, 'deviceId must not be the dev fallback').not.toBe('windows-dev');
      expect(deviceId, 'deviceId shape').toMatch(/^windows-[0-9a-f-]{36}$/);
    });

    // ── 4. CSP META + BOOT SCREENS served out of the archive ────────────────
    await test.step('boot document (CSP meta, splash, mount)', async () => {
      const url = new URL(page.url());
      expect(url.protocol, 'packaged boot must be on the app:// scheme').toBe('app:');
      expect(url.pathname).toMatch(/^\/app/);

      // W0.4b: the app:// handler's branded error documents ('Not allowed',
      // 'Page unavailable', 'Renderer unreadable') exist ONLY as refusal
      // bodies — zero occurrences in the renderer bundle.
      const documentText = await page.evaluate(() => {
        const element = document.body ?? document.documentElement;
        return element ? (element.textContent ?? '') : '<no document body>';
      });
      expect(
        documentText,
        `packaged document carries an app:// error-page signature; rendered: ${JSON.stringify(documentText.slice(0, 200))}`,
      ).not.toMatch(/Not allowed|Page unavailable|Renderer unreadable/);

      // The live CSP must BE the archived CSP — this is the equality that
      // makes "the archive was served" a measured fact, and it re-pins the
      // M11/M-WINDOWS-44 policy against a packaging step that rewrote HTML.
      const liveCsp = await page.evaluate(
        () =>
          document
            .querySelector('meta[http-equiv="Content-Security-Policy"]')
            ?.getAttribute('content') ?? null,
      );
      expect(liveCsp, 'live document CSP meta').toBe(archivedCsp);
      expect(liveCsp, 'CSP meta lost its app: grant under asar').toContain("default-src 'self' app:");

      // W0.4c + M-WINDOWS-01: shell mounted, and the pre-JS splash removed by
      // the renderer that mounted it.
      await page.waitForSelector('#phlix-app', { state: 'attached', timeout: 20_000 });
      await page.waitForFunction(
        () => (document.querySelector('#phlix-app')?.childNodes.length ?? 0) > 0,
        undefined,
        { timeout: 20_000 },
      );
      await page.waitForSelector('#boot-splash', { state: 'detached', timeout: 20_000 });

      const title = await page.title();
      expect(title, `document title must be ours ('Phlix' shell or router-suffixed) — got '${title}'`).toContain('Phlix');
      test.info().annotations.push({ type: 'packaged-boot-title', description: `document.title = '${title}'` });
    });

    // ── 5. electron-store v12 read/write under asar ─────────────────────────
    await test.step('electron-store round-trip under asar', async () => {
      const userData = await page.evaluate(
        () => (globalThis as unknown as Window).electronAPI?.getAppPath(),
      );
      expect(userData, 'getAppPath() returned nothing').toBeTruthy();
      const normalizedUserData = (userData ?? '').replace(/\\/g, '/');
      expect(
        normalizedUserData,
        'userData must resolve outside the read-only archive, not inside it',
      ).not.toContain('app.asar');
      expect(
        normalizedUserData,
        `userData escaped the isolated root ${isolatedUserData?.replace(/\\/g, '/')}`,
      ).toContain((isolatedUserData ?? '').replace(/\\/g, '/'));

      // The write path: main's electron-store instance (loaded from inside the
      // archive) persisting a custody-sealed value.
      const sentinel = 'http://127.0.0.1:32400';
      const wrote = await page.evaluate(
        (value) => (globalThis as unknown as Window).electronAPI?.setServerUrl(value),
        sentinel,
      );
      expect(wrote, 'app:set-server-url refused the write under asar').toBe(true);

      const readBack = await page.evaluate(
        () => (globalThis as unknown as Window).electronAPI?.getServerUrl(),
      );
      expect(readBack, 'electron-store read-back under asar').toBe(sentinel);

      // And it really reached the disk: conf writes `<name>.json` into userData
      // (the exact file name is the store's own choice, so the census is by
      // extension and the failure message shows what was actually there).
      const storeDir = userData as string;
      const jsonFiles = existsSync(storeDir)
        ? readdirSync(storeDir).filter((n) => n.endsWith('.json'))
        : [];
      expect(jsonFiles, `no store file written under ${storeDir}`).not.toHaveLength(0);
      const sizes = jsonFiles.map((n) => statSync(path.join(storeDir, n)).size);
      expect(
        sizes.some((s) => s > 0),
        `store files in ${storeDir} are all empty: ${JSON.stringify(jsonFiles)}`,
      ).toBe(true);
    });

    // ── 6. CSP violations sampled ACROSS A RELOAD ───────────────────────────
    // windows-022 (S-win-040) gave the dev-entry leg the same shape: its
    // console listener is installed at CDP-handle time and a document-start
    // securitypolicyviolation collector is wired before the navigation, so
    // both legs now cover parse + first bundle eval — this one under the
    // PACKAGED layout, where a policy the archived bundle cannot satisfy
    // reddens here instead of shipping.
    const consoleViolations: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (text.includes('Content Security Policy') || text.includes('Unable to load preload script')) {
        consoleViolations.push(text);
      }
    });

    await test.step('reload under CSP', async () => {
      await page.reload({ waitUntil: 'load', timeout: 30_000 });
      await page.waitForFunction(
        () => (document.querySelector('#phlix-app')?.childNodes.length ?? 0) > 0,
        undefined,
        { timeout: 20_000 },
      );
      await page.waitForSelector('#boot-splash', { state: 'detached', timeout: 20_000 });
      // Give deferred boot work (the overlay entry's dynamic import, the
      // first-run connect screen's own chunks) a window to trip the policy.
      await page.waitForTimeout(2000);
      expect(
        consoleViolations,
        `packaged boot produced console violations: ${JSON.stringify(consoleViolations)}`,
      ).toHaveLength(0);
    });

    await browser.close();
  } catch (error) {
    // The afterEach killer already covers this path; closing the CDP socket
    // here just keeps a crashed boot from leaving the connection dangling.
    await browser.close().catch(() => undefined);
    throw error;
  } finally {
    killPackagedProcess(proc);
    activePackaged = null;
  }
});
