/**
 * Boot smoke test — spawns Electron as a detached child process, then attaches
 * via Playwright's CDP (Chrome DevTools Protocol) connection.
 *
 * This bypasses Playwright's built-in Electron launcher entirely, which avoids
 * the per-run Electron binary download that was eating into the firstWindow()
 * timeout budget.
 *
 * On Linux, wraps Electron with xvfb-run to provide a virtual display for
 * headless CI environments.
 *
 * Guards against:
 * - W0.1: window.electronAPI not defined (preload script failed to load)
 * - W0.3: device ID hardcoded as 'windows-dev' instead of a real UUID
 * - W0.4: renderer not navigating to /app/* route
 * - W0.4b/c: renderer committing an app:// error document (the branded
 *   'Not allowed' / 'Page unavailable' / 'Renderer unreadable' bodies emitted
 *   by appError() in src/main/index.ts) or an unmounted shell instead of the
 *   booted SPA — content assertions, because the URL regex alone passed for
 *   ~8 weeks while the window rendered the protocol handler's 403 page (boot
 *   defect fixed in f659ab0; preload guards W0.1/W0.3 also pass on error
 *   pages, so only rendered content can tell).
 * - windows-022: the CSP sample used to be taken from a listener attached
 *   AFTER the boot navigation had already committed, so 'zero violations'
 *   could only ever see post-mount events — a policy the shipped bundle cannot
 *   satisfy at parse time or during the first bundle evaluation was
 *   structurally invisible (the same vacuous-belt shape as W0.4 above). The
 *   policed listeners are now installed at handle time, a document-start
 *   collector is wired through CDP for every later navigation, and the sample
 *   is taken ACROSS a fresh app:// navigation whose coverage the spec proves
 *   from inside. The same leg drives real bridge IPC through the live window
 *   instead of only declaring it: the vault sendSync family and a media-key
 *   round-trip in both directions.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { test, expect, chromium } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'child_process';
import path from 'path';

const ELECTRON_PORT = 9222;
// Electron binds the CDP endpoint to 127.0.0.1 (IPv4) only. Using "localhost"
// makes Playwright resolve to ::1 first on CI and fail with ECONNREFUSED, so pin
// both sides to IPv4 explicitly.
const ELECTRON_HOST = '127.0.0.1';

// windows-022 (S-win-040): Node inspector port for the Electron MAIN process.
// The four media-* push channels have no renderer-side trigger (their senders
// are the tray/menu/thumbar native surfaces), so the spec fires a real
// main→renderer push through the live webContents over the debugger protocol
// and reads main-side state back the same way. 9222 is this leg's CDP port
// and 9223 the packaged-asar leg's (asarBoot.spec.ts) — 9233 stays clear of
// both.
const INSPECT_PORT = 9233;

/**
 * Kill the Electron process AND its process tree.
 *
 * The child is spawned with `detached: true`, so it leads its own process group
 * (xvfb-run → Xvfb → Electron → renderer/gpu children). Killing just the direct
 * child leaves Electron running orphaned — it keeps the single-instance lock and
 * holds port 9222, which makes subsequent smoke runs fail to bind. On POSIX,
 * signal the negative PID (the group).
 *
 * On Windows the direct child is only the cmd.exe wrapper that `shell: true`
 * creates around electron.cmd; proc.kill() signals the wrapper and the detached
 * Electron tree survives (phlix-windows-060). taskkill /T /F walks the wrapper's
 * whole tree instead. A non-zero exit is tolerated (the tree may already be
 * gone) and falls through to the plain kill, which is likewise idempotent.
 */
function killElectronProcess(proc: ChildProcess): void {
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

// An assertion failure mid-test must never leak the detached Electron group:
// the survivor keeps the CDP port (9222) and the app single-instance lock, so
// the NEXT smoke run would silently attach to the stale instance instead of
// its own build — observed while hardening W0.4b (a falsification failure left
// an error-page instance running and poisoned the following green check).
// afterEach runs on every exit path; killElectronProcess is idempotent.
let activeElectron: ChildProcess | null = null;

test.afterEach(() => {
  if (activeElectron) {
    killElectronProcess(activeElectron);
    activeElectron = null;
  }
});

type ElectronLaunch =
  | { ok: true; proc: ChildProcess; output: () => string }
  | { ok: false; reason: string; output: () => string };

/**
 * Spawn Electron (detached, leading its own process group) and wait for its
 * CDP endpoint to answer.
 *
 * `sandbox` controls the --no-sandbox flag (phlix-windows-061): the Windows
 * leg boots SANDBOXED first so CI validates the packaged sandbox posture, and
 * the test body only retries sandbox-off when that boot fails. Linux/macOS
 * boot with --no-sandbox exactly as before — the pre-existing runner shape the
 * POSIX branch of this harness is pinned to.
 *
 * On a failed boot the attempt's own process tree is killed before returning,
 * so a sandboxed first failure cannot hold port 9222 or the single-instance
 * lock against the fallback attempt.
 */
async function launchElectron(distMainPath: string, sandbox: boolean): Promise<ElectronLaunch> {
  const isWindows = process.platform === 'win32';
  const isLinux = process.platform === 'linux';

  const electronArgs = [
    distMainPath,
    `--disable-gpu`,
    ...(sandbox ? [] : [`--no-sandbox`]),
    `--remote-debugging-address=${ELECTRON_HOST}`,
    `--remote-debugging-port=${ELECTRON_PORT}`,
    `--inspect=${ELECTRON_HOST}:${INSPECT_PORT}`,
  ];

  let spawnCmd: string;
  let spawnArgs: string[];

  if (isLinux) {
    // On Linux, use xvfb-run to provide a virtual X server display
    spawnCmd = 'xvfb-run';
    spawnArgs = [
      '--auto-servernum',
      '--server-args=-screen 0 1280x720x24',
      'electron',
      ...electronArgs,
    ];
  } else {
    // Windows npm creates electron.cmd, not electron
    spawnCmd = isWindows ? 'electron.cmd' : 'electron';
    spawnArgs = electronArgs;
  }

  const electronProcess = spawn(
    spawnCmd,
    spawnArgs,
    {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: isWindows,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        // Force production mode so the renderer is served from dist/ via the
        // app:// protocol instead of dev mode (which opens DevTools and tries to
        // load the Vite dev server). ELECTRON_DISABLE_GPU avoids GPU-process
        // crashes under xvfb. DISPLAY is intentionally omitted: xvfb-run sets it
        // for the Electron child.
        PHLIX_FORCE_PRODUCTION: '1',
        ELECTRON_DISABLE_GPU: '1',
      },
    }
  );

  // Registered immediately so the afterEach sweeper covers every later exit
  // path, including assertion failures (see comment on activeElectron).
  activeElectron = electronProcess;

  // Capture the child's output so a CI failure shows WHY Electron did not come
  // up (spawn errors, missing libraries, crashes) instead of a bare ECONNREFUSED.
  let childOutput = '';
  electronProcess.stdout?.on('data', (chunk) => { childOutput += chunk.toString(); });
  electronProcess.stderr?.on('data', (chunk) => { childOutput += chunk.toString(); });
  const output = () => childOutput;

  // Prevent the child process from keeping the parent alive
  electronProcess.unref();

  // Poll for the CDP endpoint instead of a fixed sleep — slow CI runners can
  // take longer than 5s to bring the browser process up, and a fixed sleep
  // fails both when the app is slow AND when it crashed (with no diagnostics).
  const cdpUrl = `http://${ELECTRON_HOST}:${ELECTRON_PORT}`;
  let cdpReady = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (electronProcess.exitCode !== null) break;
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

  if (electronProcess.exitCode !== null) {
    killElectronProcess(electronProcess);
    return {
      ok: false,
      reason: `Electron process exited early with code ${electronProcess.exitCode}`,
      output,
    };
  }

  if (!cdpReady) {
    killElectronProcess(electronProcess);
    return { ok: false, reason: `Electron never exposed the CDP endpoint at ${cdpUrl}`, output };
  }

  return { ok: true, proc: electronProcess, output };
}

/**
 * Document-start CSP collector injected through
 * Page.addScriptToEvaluateOnNewDocument (windows-022 / S-win-040). It runs in
 * the page's main world BEFORE the parser reaches any <script>, so both the
 * boot-HTML parse and the first bundle evaluation fall inside its sample.
 * A plain JS string on purpose: it is serialized into the page, never
 * compiled by this project. It also RECORDS ITS OWN COVERAGE (readyState and
 * script count at install time) — the assertion in the test body fails loud
 * if the collector ever runs too late, which is the exact vacuous-belt shape
 * phlix-windows-022 names.
 */
const CSP_PROBE_SOURCE = `(() => {
  const g = globalThis;
  g.__phlixCspProbe = {
    installedAtReadyState: document.readyState,
    scriptsAtInstall: document.scripts.length,
    violations: [],
  };
  g.addEventListener('securitypolicyviolation', (event) => {
    g.__phlixCspProbe.violations.push(
      String(event.violatedDirective) + ': ' + String(event.blockedURI || event.sourceURI || '')
    );
  });
})();`;

/**
 * windows-022 (S-win-040): evaluate a synchronous expression inside the
 * Electron MAIN process through the Node inspector (--inspect above).
 * One WebSocket per call (the protocol has no multiplexing need here), and
 * an exception in the child becomes a thrown Error in the test so a drifted
 * main process fails honestly instead of answering undefined.
 */
async function mainProcessEval(expression: string): Promise<unknown> {
  const listUrl = `http://${ELECTRON_HOST}:${INSPECT_PORT}/json/list`;
  let wsUrl = '';
  for (let attempt = 0; attempt < 40 && wsUrl === ''; attempt++) {
    try {
      const res = await fetch(listUrl);
      if (res.ok) {
        const targets = (await res.json()) as Array<{ webSocketDebuggerUrl?: string }>;
        wsUrl = targets.find((t) => t.webSocketDebuggerUrl)?.webSocketDebuggerUrl ?? '';
      }
    } catch {
      // Inspector not listening yet — keep polling (same shape as the CDP wait).
    }
    if (wsUrl === '') await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (wsUrl === '') {
    throw new Error(`no main-process inspector target at ${listUrl} — is --inspect bound?`);
  }

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`main-process eval timed out: ${expression.slice(0, 80)}`));
    }, 15_000);
    ws.onopen = () => {
      ws.send(
        JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })
      );
    };
    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data)) as {
        id?: number;
        error?: unknown;
        result?: {
          exceptionDetails?: { text?: string; exception?: { description?: string } };
          result?: { value?: unknown };
        };
      };
      if (msg.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (msg.error) {
        reject(new Error(`inspector RPC error: ${JSON.stringify(msg.error)}`));
        return;
      }
      const details = msg.result?.exceptionDetails;
      if (details) {
        reject(new Error(`main-process eval threw: ${details.exception?.description ?? details.text}`));
        return;
      }
      resolve(msg.result?.result?.value);
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error('inspector WebSocket connection failed'));
    };
  });
}

/**
 * Snapshot of the display-sleep blocker ids main's `power:update` arm can
 * occupy. The renderer→main reply channels (thumbar/progress/power) are
 * fire-and-forget, so the OBSERVABLE reply is main-side state: this reads it
 * back through the same live process. Never echoes values, only booleans.
 */
const PSB_SNAPSHOT =
  "(() => { const m = process.mainModule.require('electron'); return [0, 1, 2, 3, 4].map((i) => m.powerSaveBlocker.isStarted(i)); })()";

function startedBlockers(snapshot: unknown): number {
  return Array.isArray(snapshot) ? snapshot.filter(Boolean).length : -1;
}

/** Poll an async predicate every 250 ms until it answers true. */
async function pollUntil(label: string, predicate: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`timed out waiting for ${label}`);
}

test('boot smoke test', async () => {
  // Path to the compiled main process entry
  const distMainPath = path.resolve(__dirname, '../../dist/main/index.js');
  const isWindows = process.platform === 'win32';
  const cdpUrl = `http://${ELECTRON_HOST}:${ELECTRON_PORT}`;

  // phlix-windows-061: try a SANDBOXED boot first on Windows — the shipped
  // posture — so a sandbox regression surfaces in CI instead of shipping
  // silently under a permanent --no-sandbox. Only when that boot fails does
  // the leg retry with --no-sandbox, and the retry is DISCLOSED as a test
  // annotation (visible in the Playwright report) rather than passing quietly.
  // Linux/macOS keep the single --no-sandbox attempt: behavior unchanged.
  let launch = await launchElectron(distMainPath, isWindows);
  if (!launch.ok && isWindows) {
    test.info().annotations.push({
      type: 'sandbox-fallback',
      description:
        `phlix-windows-061: sandboxed Electron boot failed (${launch.reason}); ` +
        'retried with --no-sandbox. This leg did NOT validate the packaged sandbox posture.',
    });
    launch = await launchElectron(distMainPath, false);
  }
  if (!launch.ok) {
    throw new Error(`${launch.reason}\n--- child output ---\n${launch.output()}`);
  }

  const electronProcess = launch.proc;

  // Attach Playwright to the running Electron instance via CDP
  let browser;
  try {
    browser = await chromium.connectOverCDP(cdpUrl, { timeout: 30_000 });
  } catch (connectError) {
    killElectronProcess(electronProcess);
    // tsconfig lib is ES2020 (no ErrorOptions): attach the cause by hand.
    const wrapped = new Error(
      `Failed to connect to Electron via CDP: ${connectError}\n--- child output ---\n${launch.output()}`
    );
    (wrapped as Error & { cause?: unknown }).cause = connectError;
    throw wrapped;
  }

  // Get or create the first browser context and its pages
  let context = browser.contexts()[0];
  if (!context) {
    context = await browser.newContext();
  }

  const pages = context.pages();
  const window = pages[0];

  if (!window) {
    await browser.close();
    killElectronProcess(electronProcess);
    throw new Error('No window found in Electron CDP session');
  }

  // --- windows-022: the policed listeners exist BEFORE any navigation this
  // spec drives. The initial boot document committed before the CDP attach
  // (its parse-time sample is the packaged-asar leg's reload-under-CSP
  // territory); what this leg owns is the fresh app:// navigation below, whose
  // parse + first bundle eval the console listener installed here and the
  // document-start collector wired next both cover.
  const consoleViolations: string[] = [];
  window.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (
        text.includes('Content Security Policy') ||
        text.includes('Unable to load preload script')
      ) {
        consoleViolations.push(text);
      }
    }
  });

  // In-document belt for the same window: a securitypolicyviolation listener
  // wired at document-start via CDP, so a violation the console relay phrases
  // differently still lands in the sample — and the collector's own coverage
  // record turns "the listener was installed in time" from a hope into an
  // assertion.
  const cdpSession = await context.newCDPSession(window);
  await cdpSession.send('Page.enable');
  await cdpSession.send('Page.addScriptToEvaluateOnNewDocument', { source: CSP_PROBE_SOURCE });

  // --- W0.1 guard: preload script must have loaded, exposing window.electronAPI ---
  const electronAPI = await window.evaluate(() => (globalThis as unknown as Window).electronAPI);
  expect(electronAPI).toBeDefined();

  // --- W0.3 guard: device ID must NOT be the dev fallback 'windows-dev' ---
  const deviceId = await window.evaluate(
    () => (globalThis as unknown as Window).electronAPI!.getDeviceId()
  );
  expect(deviceId).not.toBe('windows-dev');

  // --- W0.4 guard: renderer must have navigated to a /app/* route ---
  // Warning: the URL alone proves nothing about WHAT was served. During the
  // boot-403 defect the window sat at a URL matching this very regex while the
  // committed document was the protocol handler's 'Forbidden' error page.
  // The content guards below (W0.4b/c) are what actually pin the boot.
  const pageUrl = window.url();
  const url = new URL(pageUrl);
  expect(url.pathname).toMatch(/^\/app/);

  // --- W0.4b guard: the committed document must not carry an app:// error-page
  // signature. setupAppProtocolHandler() answers refusals through appError()
  // (src/main/index.ts), which renders branded error documents with the titles
  // 'Not allowed' (403), 'Page unavailable' (404) and 'Renderer unreadable'
  // (500); as text/html bodies Chromium commits them as the page document, so
  // the marker text lands in <body>. (The previous matcher asserted absence of
  // 'Forbidden' — a string the handler stopped emitting when appError()
  // replaced the bare `new Response('Forbidden', ...)` bodies, making the belt
  // vacuous; phlix-windows-066.) These three titles exist only in the error
  // documents — zero occurrences in the renderer bundle — and none appear in
  // successful-boot copy, so the match cannot false-positive. Checked before
  // the mount guards because it fails fast with the rendered text in the message.
  const documentText = await window.evaluate(() => {
    const element = document.body ?? document.documentElement;
    return element ? (element.textContent ?? '') : '<no document body>';
  });
  expect(
    documentText,
    `boot document carries an app:// error-page signature; rendered document was: ${JSON.stringify(documentText.slice(0, 200))}`
  ).not.toMatch(/Not allowed|Page unavailable|Renderer unreadable/);

  // --- W0.4c guard: the SPA shell must be present AND mounted ---
  // index.html declares <div id="phlix-app"></div> and boot() calls
  // app.mount('#phlix-app'); Vue renders into the container, so any child node
  // (element or placeholder comment) exists only after mount. Presence alone
  // proves index.html was served; children prove the renderer booted.
  await window.waitForSelector('#phlix-app', { state: 'attached', timeout: 15_000 });
  // Throws on timeout if nothing ever renders into the container — that IS the
  // assertion (JSHandle resolution carries no extra signal).
  await window.waitForFunction(
    () => (document.querySelector('#phlix-app')?.childNodes.length ?? 0) > 0,
    undefined,
    { timeout: 15_000 }
  );
  // --- M-WINDOWS-01 guard: the pre-JS boot splash must be gone once the
  // renderer owns the window (boot() removes it at mount, and the
  // incompatible-server screen removes it too). A splash still attached after
  // mount means a removal site regressed.
  await window.waitForSelector('#boot-splash', { state: 'detached', timeout: 15_000 });

  // --- W0.4d guard (title): the deterministic part is hard — the shell's
  // <title> is 'Phlix' and the post-mount router title keeps the 'Phlix' suffix
  // (probe at f659ab0: 'Connect to your server · Phlix'); an error document's
  // title contains neither. The exact router string is version-dependent, so it
  // is recorded as an annotation rather than pinned.
  const title = await window.title();
  expect(
    title,
    `document title must be ours ('Phlix' shell or router-suffixed) — got '${title}'`
  ).toContain('Phlix');
  test.info().annotations.push({
    type: 'boot-title',
    description: `document.title = '${title}'`,
  });

  // --- windows-022 leg 1: CSP sample ACROSS A FRESH app:// NAVIGATION -------
  // The listeners above were installed before this navigation, so the reload
  // window covers boot-HTML parse + first bundle eval — the span the old
  // post-mount listener could never see. Falsified locally by planting an
  // inline <script> into the built dist/renderer/index.html: the reload
  // reddens both belts below (the plant was then removed; the durable
  // anti-vacuity pin is the coverage assertion, which needs no plant).
  await window.reload({ waitUntil: 'load', timeout: 30_000 });
  await window.waitForFunction(
    () => (document.querySelector('#phlix-app')?.childNodes.length ?? 0) > 0,
    undefined,
    { timeout: 20_000 }
  );
  await window.waitForSelector('#boot-splash', { state: 'detached', timeout: 20_000 });
  // Give deferred boot work (the overlay entry's dynamic import, the
  // first-run connect screen's own chunks) a window to trip the policy.
  await window.waitForTimeout(2000);

  const cspProbe = await window.evaluate(() => (globalThis as unknown as {
    __phlixCspProbe?: { installedAtReadyState: string; scriptsAtInstall: number; violations: string[] };
  }).__phlixCspProbe);
  expect(cspProbe, 'document-start CSP collector missing after reload').toBeDefined();
  // Coverage proof from INSIDE the page: the collector ran while the parser
  // was still loading the document and before any script element existed.
  // Without this pin the zero-violation assertions could silently decay back
  // into the windows-022 vacuous shape.
  expect(
    cspProbe!.installedAtReadyState,
    'CSP collector must run at document-start (parser still loading)'
  ).toBe('loading');
  expect(
    cspProbe!.scriptsAtInstall,
    'CSP collector must run before the first bundle script evaluates'
  ).toBe(0);
  expect(
    cspProbe!.violations,
    `CSP violations during the reload's parse + first bundle eval: ${JSON.stringify(cspProbe!.violations)}`
  ).toEqual([]);
  expect(
    consoleViolations,
    `Console violations found across the reload navigation: ${JSON.stringify(consoleViolations)}`
  ).toEqual([]);

  // --- windows-022 leg 2: vault IPC round-trips through the live window -----
  // The four vault:* channels are sendSync — round-trip by protocol — yet
  // until now the smoke leg never drove one. Write → read-back → delete, plus
  // the M-WINDOWS-11 fail-closed arms (off-allowlist key, non-string value),
  // across the REAL contextBridge against the REAL main-process handlers.
  // The pre-existing row (a dev machine's signed-in session) is restored.
  const vault = await window.evaluate(() => {
    const api = (globalThis as unknown as Window).electronAPI!;
    const sentinel = 'smoke-win-040-' + Date.now();
    const original = api.vaultGet('ui.user');
    const wrote = api.vaultSet('ui.user', sentinel);
    const readBack = api.vaultGet('ui.user');
    const deleted = api.vaultDelete('ui.user');
    const afterDelete = api.vaultGet('ui.user');
    if (original !== null) api.vaultSet('ui.user', original);
    const foreignSet = api.vaultSet('smoke.foreign', 'x');
    const foreignGet = api.vaultGet('smoke.foreign');
    const foreignDelete = api.vaultDelete('smoke.foreign');
    // Deliberate shape violation: the handler must refuse, never coerce.
    const badShape = (api as unknown as { vaultSet: (k: string, v: unknown) => boolean }).vaultSet('ui.user', 42);
    const afterBadShape = api.vaultGet('ui.user');
    return {
      isAvailableBoolean: typeof api.vaultIsAvailable() === 'boolean',
      sentinel,
      wrote,
      readBack,
      deleted,
      afterDelete,
      foreignSet,
      foreignGet,
      foreignDelete,
      badShape,
      // The refused write must leave the row exactly as the restore left it.
      untouched: original === null ? afterBadShape === null : afterBadShape === original,
    };
  });
  expect(vault.isAvailableBoolean, 'vault:is-available must answer boolean').toBe(true);
  expect(vault.wrote, 'vault:set refused the round-trip write').toBe(true);
  expect(vault.readBack, 'vault:get did not read back the sentinel').toBe(vault.sentinel);
  expect(vault.deleted, 'vault:delete refused the sentinel row').toBe(true);
  expect(vault.afterDelete, 'vault row survived delete').toBeNull();
  expect(vault.foreignSet, 'off-allowlist key must never be written').toBe(false);
  expect(vault.foreignGet, 'off-allowlist key must never be read').toBeNull();
  expect(vault.foreignDelete, 'off-allowlist delete must answer false').toBe(false);
  expect(vault.badShape, 'non-string value must be refused').toBe(false);
  expect(vault.untouched, 'refused write must not touch the row').toBe(true);

  // --- windows-022 leg 3: one media-key round-trip through the live window --
  // media-play-pause has no renderer-side trigger (its senders are the tray/
  // menu/thumbar surfaces), so the push is fired from MAIN through the Node
  // inspector over the real webContents.send boundary. The renderer's answer
  // comes back over the real fire-and-forget reply channels and is observed
  // main-side: power:update(true) must start the display-sleep blocker, and
  // the false arm must release it (which also leaves no blocker behind).
  await window.evaluate(() => {
    const api = (globalThis as unknown as Window).electronAPI!;
    const fires = globalThis as unknown as { __mediaFires: string[] };
    fires.__mediaFires = [];
    api.onMediaPlayPause(() => {
      fires.__mediaFires.push('media-play-pause');
      // The reply legs a real transport command answers with, mirroring the
      // bridge's shape (thumbar + power mirrors through the send channels).
      api.updateThumbar({ playing: true });
      api.updatePowerBlocker(true);
    });
  });

  expect(
    startedBlockers(await mainProcessEval(PSB_SNAPSHOT)),
    'a fresh boot must hold no display-sleep blocker'
  ).toBe(0);

  const pushed = await mainProcessEval(
    "(() => { const m = process.mainModule.require('electron'); " +
      "m.BrowserWindow.getAllWindows()[0].webContents.send('media-play-pause'); return 'pushed'; })()"
  );
  expect(pushed, 'main-side media-play-pause push').toBe('pushed');

  await window.waitForFunction(
    () => (globalThis as unknown as { __mediaFires: string[] }).__mediaFires.length > 0,
    undefined,
    { timeout: 10_000 }
  );
  const fires = await window.evaluate(() => (globalThis as unknown as { __mediaFires: string[] }).__mediaFires);
  expect(fires, 'the live preload listener must fire exactly once per push').toEqual(['media-play-pause']);

  await pollUntil(
    'the renderer reply to start the display-sleep blocker',
    async () => startedBlockers(await mainProcessEval(PSB_SNAPSHOT)) > 0
  );
  await window.evaluate(() => (globalThis as unknown as Window).electronAPI!.updatePowerBlocker(false));
  await pollUntil(
    'the false reply to release the display-sleep blocker',
    async () => startedBlockers(await mainProcessEval(PSB_SNAPSHOT)) === 0
  );

  await cdpSession.detach().catch(() => undefined);
  await browser.close();

  // Clean up the Electron process (and its whole process group)
  killElectronProcess(electronProcess);
  activeElectron = null;
});
