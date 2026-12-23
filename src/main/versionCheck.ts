/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import log from 'electron-log';
// S-win-017 (windows-015): the gate probes ride Electron's net.fetch so they
// share the session/proxy stack the renderer path uses — Node's global fetch
// ignored the Chromium session entirely, so a gate verdict could come from a
// different network stack than the one the user's app actually talks on.
// The namespace import (not a named `net` import) is deliberate: the ~15
// hand-rolled partial `vi.mock('electron')` harnesses that boot src/main
// would throw on a named import the mock does not provide (the M8-batch-10
// powerMonitor exit-7 class). A harness without `net` leaves the probes
// failing into the existing catch arms — the documented fail-open posture.
import * as electronRuntime from 'electron';
// M-WINDOWS-44: version-endpoint logs carry a scheme+host summary, never the
// raw (possibly renderer-influenced) base with its path.
import { isFetchableApiBase, summarizeUrlForLog } from './urlValidator';
export { isFetchableApiBase };

const MIN_SERVER_VERSION = '1.1.0';

/**
 * Structured outcome of the boot-time server-version gate (M-WINDOWS-02).
 *
 * A bare boolean could only say "no" — the user-facing surface then had
 * nothing to explain. Every emitter of a blocking verdict carries the two
 * versions that made the decision, so dialog and screen can name them.
 * This is the SSOT shape; the renderer-side mirror lives in
 * src/renderer/types/electron.d.ts (same pattern as `HubConfig`).
 *
 * The parity guard (tests/unit/serverVersionCheckParity.test.ts) pins this
 * body to EXACTLY three members on both sides of the wire. Anything extra a
 * main-process consumer needs rides a SEPARATE interface (see
 * ServerVersionProbeResult) — never an added field here.
 */
export interface ServerVersionCheck {
  /** False ONLY when the server explicitly reported a version below `minimumVersion`. */
  compatible: boolean;
  /** The version string the server reported, or null when no version could be read (fail-open paths). */
  serverVersion: string | null;
  /** The minimum supported server version this gate enforces (semver X.Y.Z). */
  minimumVersion: string;
}

/**
 * S-windows-07 (phlix-windows-008): what ONE GET of /system/info taught us.
 *
 * `answered` distinguishes the two fail-open families the old code blurred:
 * - answered:false — the endpoint never spoke (connection refused, timeout).
 *   The host is unknown; NOTHING further may be asked of it this boot.
 * - answered:true, ok:false — the host spoke HTTP and 404'd (old server or a
 *   hub). Route-shape follow-ups (the /health confirmation) are legitimate.
 * `server`/`version` carry the parsed identity only on an ok answer; they are
 * the single cached response every later consumer reuses (see
 * lastBootSystemInfo). Values are raw server strings — never log or render
 * them without the shape laws elsewhere in this file.
 */
export interface SystemInfoOutcome {
  answered: boolean;
  ok: boolean;
  server: string | null;
  version: string | null;
}

/**
 * The boot gate's full internal verdict: the pinned three-member wire shape
 * PLUS the endpoint outcome. Deliberately a separate interface —
 * ServerVersionCheck's body is parity-pinned at three members; IPC returns
 * the stripped shape, in-process callers (index.ts) may read `systemInfo`.
 */
export interface ServerVersionProbeResult extends ServerVersionCheck {
  /** The /system/info exchange, or null when the guards refused to fetch at all. */
  systemInfo: SystemInfoOutcome | null;
}

/**
 * S-windows-07 — ONE-RESPONSE REUSE LAW.
 *
 * Boot performs EXACTLY one GET of /system/info (probeServerVersion below).
 * Every consumer of what that endpoint says reuses this single exchange:
 * the hub-shape confirmation takes it as an explicit `prior` argument and
 * must not re-issue the request, and any display surface — the About panel
 * included — reads lastBootSystemInfo(), which never fetches. A consumer
 * that wants fresher data self-refreshes ONLY on an explicit user action,
 * never as a silent extra GET on the boot path. The About dialog is today
 * deliberately network-free (app version only); if it ever shows server
 * identity, the reuse seam below is the sanctioned data source.
 *
 * TIMEOUT BUDGET (why the splash claim is now true): an unreachable or hung
 * host costs ONE 5000ms AbortSignal timer — the gate probes /system/info
 * once, answers answered:false, and the hub-shape confirmation is skipped
 * entirely on that verdict (pre-S-windows-07 the fail-open path ran the
 * detector's OWN /system/info + /health GETs behind the same hung host: up
 * to three 5s timers, ~10-15s of splash). The /health confirmation adds at
 * most one further 5000ms timer, and only for a host that ALREADY answered
 * /system/info in milliseconds — a live host that is not reachable-slow.
 * This matches the boot-splash note in src/renderer/index.html ("a 5s
 * version gate") and the MW-088 "announced NOTHING for up to ~5s" remark.
 */
let lastSystemInfoOutcome: SystemInfoOutcome | null = null;

/**
 * The single cached /system/info response of the last probe (S-windows-07).
 * Returns the parsed identity when the endpoint answered OK, else null — and
 * NEVER touches the network. Reuse seam for display surfaces (About).
 */
export function lastBootSystemInfo(): { server: string | null; version: string | null } | null {
  if (!lastSystemInfoOutcome || !lastSystemInfoOutcome.answered || !lastSystemInfoOutcome.ok) {
    return null;
  }
  return { server: lastSystemInfoOutcome.server, version: lastSystemInfoOutcome.version };
}

/**
 * Parses a semantic version string into its numeric components.
 * Returns null if the string is malformed (not "X.Y.Z" format).
 */
export function parseServerVersion(version: string): { major: number; minor: number; patch: number } | null {
  if (typeof version !== 'string') return null;
  const trimmed = version.trim();
  // W7.6: Support only semver format (major.minor.patch), no prefixes like "v"
  const match = trimmed.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return {
    major: parseInt(match[1], 10),
    minor: parseInt(match[2], 10),
    patch: parseInt(match[3], 10)
  };
}

/**
 * windows__secnet 2[m] (MW-090): the server `version` field is network input
 * that reaches the electron-log file BEFORE any comparison happens. Logged
 * raw, a hostile or compromised server could forge electron-log lines with
 * embedded newlines or push unbounded payloads into the Windows app-data log
 * directory. The repo's discipline for network-sourced strings is
 * scheme+host summaries (urlValidator.ts) and reject-not-truncate caps
 * (notificationGuard.ts) — this applies the same law to the version shape:
 * raw text is logged ONLY when parseServerVersion has validated the strict
 * X.Y.Z form AND it fits a length cap (digit runs are unbounded in the
 * regex); anything else logs its length and nothing else (the M-WINDOWS-44
 * refusal-shape law). The verdict itself is untouched — this is a LOG
 * sanitizer, not a gate.
 */
const MAX_LOGGED_VERSION_LENGTH = 32;

function summarizeVersionForLog(version: string): string {
  // REVIEW-w09L2windows MINOR (lane-introduced with MW-090): the gate trimmed
  // (parseServerVersion does) but the ACCEPT arm returned the UNTRIMMED raw,
  // so a short padded '\n2.0.0\n' parsed green and was logged verbatim —
  // whitespace padding smuggled forgeable newlines past the single-line law.
  // Return the TRIMMED canonical: the only form guaranteed newline- and
  // control-free at the log seam. The reject arm still reports the RAW
  // length — that is the payload-size signal the cap exists to carry.
  const canonical = version.trim();
  if (canonical.length <= MAX_LOGGED_VERSION_LENGTH && parseServerVersion(canonical)) {
    return canonical; // regex-validated: digits and dots only, capped length
  }
  return `<unverifiable version, length=${version.length}>`;
}

/**
 * Compares two version strings semantically.
 * Returns true if current >= required.
 */
function versionSatisfiesMin(current: string, required: string): boolean {
  const currentParts = parseServerVersion(current);
  const requiredParts = parseServerVersion(required);

  // Fail-open: if we can't parse either version, assume it satisfies the requirement
  if (!currentParts || !requiredParts) {
    // MW-090: `current` is server-controlled and reached this arm precisely
    // BECAUSE it is not a valid version — never echo it raw. `required` is the
    // local MIN_SERVER_VERSION constant (this function's only caller passes
    // the constant), so it stays readable.
    log.warn(`[versionCheck] Could not parse version strings: current=${summarizeVersionForLog(current)}, required="${required}" — allowing boot to continue`);
    return true;
  }

  if (currentParts.major !== requiredParts.major) {
    return currentParts.major > requiredParts.major;
  }
  if (currentParts.minor !== requiredParts.minor) {
    return currentParts.minor > requiredParts.minor;
  }
  return currentParts.patch >= requiredParts.patch;
}

/**
 * M-WINDOWS-30: the apiBase fetch guard. The LAW lives in urlValidator.ts
 * (M-WINDOWS-34 relocated it there so the config-write guards share it);
 * this re-export preserves the versionCheck test/consumer surface.
 */
/**
 * M-WINDOWS-30: the apiBase fetch guard. The LAW lives in urlValidator.ts
 * (M-WINDOWS-34 relocated it there so the config-write guards share it);
 * the import at the head of this file both binds it locally and re-exports
 * it for the existing versionCheck test/consumer surface.
 */

/**
 * S-win-017 (windows-015): THE gate-probe fetch seam. Every boot-path probe
 * in this file issues its GET through `electron.net.fetch`, so it rides the
 * same Chromium session/proxy stack as the renderer path — Node's global
 * fetch uses Node's HTTP stack and ignores the session entirely, letting a
 * gate verdict disagree with what the app itself can reach. Law-pin: zero
 * global-fetch call sites remain in src/main gate paths.
 *
 * Resolution is lazy and defensive by design: `electronRuntime.net` is read
 * per call, and a harness whose `vi.mock('electron')` factory omits `net`
 * gets a thrown Error that lands in each probe's existing catch arm — the
 * documented fail-open posture, never an import-time TypeError (the
 * M8-batch-10 powerMonitor exit-7 class on partial electron mocks).
 */
function gateNetFetch(input: string, init: RequestInit): Promise<Response> {
  const { net } = electronRuntime;
  if (!net || typeof net.fetch !== 'function') {
    throw new Error('electron.net.fetch unavailable — gate probe refused (fail-open)');
  }
  return net.fetch(input, init);
}

/**
 * THE boot gate — one GET of /system/info, full outcome (S-windows-07).
 *
 * Design decision: fail-open for unknown servers. Pre-1.1.0 servers that don't
 * implement the version endpoint may still work for basic features. Logging a
 * warning and allowing boot to continue is the pragmatic choice here — the
 * alternative (blocking boot on an unknown server) would break existing
 * deployments unnecessarily.
 *
 * S-windows-07 split that the old shape blurred: "could not read a version"
 * is now TWO verdicts. `systemInfo.answered === false` means the endpoint
 * never spoke (timeout/refused) — an unknown host that must not be asked
 * anything else; `answered && !ok` means it spoke HTTP without the route —
 * old server or hub, where the /health confirmation is legitimate. The
 * response is cached for reuse (one-response law at the top of this file).
 *
 * @param apiBase - The server's base URL (e.g., "https://media.example.com")
 * @returns A ServerVersionProbeResult: the three pinned verdict members plus
 *          the endpoint outcome. `compatible` is true when the server version
 *          satisfies the minimum OR the check could not be completed (network
 *          error, version endpoint missing — the fail-open policy above).
 *          It is false only when the server explicitly reports a version < 1.1.0;
 *          in every outcome the caller sees the reported `serverVersion`
 *          (null when none could be read) and the enforced `minimumVersion`,
 *          so a blocking decision always carries its own explanation.
 */
export async function probeServerVersion(apiBase: string): Promise<ServerVersionProbeResult> {
  if (!apiBase) {
    // No server configured — skip the check, allow boot to continue
    log.info('[versionCheck] No apiBase configured, skipping server version check');
    lastSystemInfoOutcome = null;
    return { compatible: true, serverVersion: null, minimumVersion: MIN_SERVER_VERSION, systemInfo: null };
  }

  if (!isFetchableApiBase(apiBase)) {
    // M-WINDOWS-30: a non-http(s) scheme, credentialed or host-less base is
    // refused WITHOUT touching the network (the old code fetched whatever the
    // caller supplied). Refusal follows the documented fail-open policy.
    log.warn('[versionCheck] Refused non-fetchable apiBase (http(s)/no-userinfo/host law), skipping check');
    lastSystemInfoOutcome = null;
    return { compatible: true, serverVersion: null, minimumVersion: MIN_SERVER_VERSION, systemInfo: null };
  }

  // Strip trailing slash for consistent URL construction
  const base = apiBase.endsWith('/') ? apiBase.slice(0, -1) : apiBase;
  // W2: the real server metadata endpoint is GET /system/info at the ROOT —
  // NOT /api/v1/... and there is no /api/v1/server/version anywhere on server
  // or hub (the previous target made this gate inert). Coordinates verified
  // live and re-anchored 2026-10-30 (R-WINDOWS-20) at phlix-server master
  // 20d37f53: src/Server/Core/Application.php:256 registers
  // `$this->router->get('/system/info', ...)` and its JSON carries a TOP-LEVEL
  // `version` string (Application.php:264, Version::STRING); the /api/v1
  // discovery route confirms the root paths
  // ('endpoints' => '/health, /system/info', Application.php:386-390).
  // The hub (phlix-hub master fad2d5f2) exposes only root /health
  // (src/Application.php:438), so hub-mode bases fail open through the warn
  // paths below.
  const versionUrl = `${base}/system/info`;

  try {
    log.info(`[versionCheck] Checking server version at ${summarizeUrlForLog(versionUrl)}`);
    const response = await gateNetFetch(versionUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      },
      // Aggressive timeout — this check is on the critical boot path
      signal: AbortSignal.timeout(5000)
    });

    if (!response.ok) {
      // Old servers (and hubs, which have no /system/info) answer 404 here —
      // fail-open, but warn loudly that enforcement did not run.
      log.warn(`[versionCheck] Server returned HTTP ${response.status} for /system/info — min-server-version enforcement INACTIVE for this boot; allowing boot to continue`);
      lastSystemInfoOutcome = { answered: true, ok: false, server: null, version: null };
      return { compatible: true, serverVersion: null, minimumVersion: MIN_SERVER_VERSION, systemInfo: lastSystemInfoOutcome };
    }

    let version: string | undefined;
    let server: string | null = null;
    try {
      // /system/info carries a top-level `version` (server name is under
      // `server` as a string); the `data.version` shape is kept as a
      // defensive alias for proxy-wrapped responses.
      const data = await response.json() as { server?: string; version?: string; data?: { version?: string } };
      version = data.version ?? data.data?.version;
      server = typeof data.server === 'string' ? data.server : null;
    } catch {
      // Malformed JSON response
      log.warn('[versionCheck] Server returned non-JSON response for version endpoint — allowing boot to continue');
      lastSystemInfoOutcome = { answered: true, ok: true, server: null, version: null };
      return { compatible: true, serverVersion: null, minimumVersion: MIN_SERVER_VERSION, systemInfo: lastSystemInfoOutcome };
    }

    if (!version || typeof version !== 'string') {
      // No version field in response — fail-open
      log.warn('[versionCheck] Server response missing version field — allowing boot to continue');
      lastSystemInfoOutcome = { answered: true, ok: true, server, version: null };
      return { compatible: true, serverVersion: null, minimumVersion: MIN_SERVER_VERSION, systemInfo: lastSystemInfoOutcome };
    }

    log.info(`[versionCheck] Server reports version: ${summarizeVersionForLog(version)}`);

    if (!versionSatisfiesMin(version, MIN_SERVER_VERSION)) {
      log.error(`[versionCheck] Server version ${summarizeVersionForLog(version)} is below minimum supported ${MIN_SERVER_VERSION} — blocking boot`);
      lastSystemInfoOutcome = { answered: true, ok: true, server, version };
      return { compatible: false, serverVersion: version, minimumVersion: MIN_SERVER_VERSION, systemInfo: lastSystemInfoOutcome };
    }

    log.info(`[versionCheck] Server version ${summarizeVersionForLog(version)} satisfies minimum ${MIN_SERVER_VERSION}`);
    lastSystemInfoOutcome = { answered: true, ok: true, server, version };
    return { compatible: true, serverVersion: version, minimumVersion: MIN_SERVER_VERSION, systemInfo: lastSystemInfoOutcome };
  } catch (err) {
    // Network error, timeout, etc. — fail-open for pre-1.1.0 servers, but the
    // warn tells operators the gate did not actually run this boot.
    const message = err instanceof Error ? err.message : String(err);
    log.warn(`[versionCheck] Could not reach version endpoint (${message}) — min-server-version enforcement INACTIVE for this boot; allowing boot to continue`);
    // S-windows-07: the endpoint NEVER SPOKE — this is the network-error arm,
    // distinct from "spoke HTTP without the route". The hub-shape probe is
    // skipped on this verdict; a timed-out host is not interrogated twice.
    lastSystemInfoOutcome = { answered: false, ok: false, server: null, version: null };
    return { compatible: true, serverVersion: null, minimumVersion: MIN_SERVER_VERSION, systemInfo: lastSystemInfoOutcome };
  }
}

/**
 * The pinned wire shape of the boot gate (M-WINDOWS-02 / parity guard).
 * Thin projection of probeServerVersion: exactly the three ServerVersionCheck
 * members, no endpoint-outcome leakage across IPC. Boot callers inside the
 * main process should use probeServerVersion directly (S-windows-07).
 */
export async function checkMinServerVersion(apiBase: string): Promise<ServerVersionCheck> {
  const { compatible, serverVersion, minimumVersion } = await probeServerVersion(apiBase);
  return { compatible, serverVersion, minimumVersion };
}

export { MIN_SERVER_VERSION };

/**
 * M7 (review batch 10): is this base a Phlix HUB rather than a Phlix server?
 *
 * Discriminator measured from both repos' route tables (read-only, 2026-11-03):
 * - phlix-server root /system/info returns {server, version} (Application.php
 *   :256-266) and root /health returns {status, timestamp, version} — NO
 *   `service` key (:236-250).
 * - phlix-hub serves root /health ONLY, and its payload carries
 *   `service: 'phlix-hub'` (src/Application.php:438 + HealthController:112);
 *   /system/info 404s there.
 * So: /system/info answering an HTTP status (not a network failure) that is
 * NOT ok, plus /health answering 200 with service==='phlix-hub', identifies a
 * hub base. Anything else — reachable /system/info, non-hub health, dead
 * network, timeout — answers false; this probe must never guess.
 *
 * The Connect screen persists any URL as serverUrl (resolveConfig contract),
 * so a hub owner typing their hub address gets a server-mode app 404ing
 * against hub routes. The boot gate fail-opens through the 404 path; this
 * detector is what lets the shell NAME the mistake instead of silently
 * degrading.
 *
 * S-windows-07 (phlix-windows-008): pass `prior` — the SystemInfoOutcome the
 * boot gate already earned from its ONE /system/info GET — and the detector
 * consumes it instead of re-issuing the request:
 * - prior.answered false  → false WITHOUT touching the network (a host that
 *   timed out on the gate is not interrogated a second time: the old boot
 *   cost up to three serial 5s timers on a hung address).
 * - prior.answered && ok  → false without the network (reachable
 *   /system/info is server-shaped — same short-circuit as before, free now).
 * - prior.answered && !ok → the /health confirmation ONLY (no second info).
 * With `prior` omitted the detector runs its own legacy probe — the
 * standalone surface stays exactly as M7 shipped it.
 */
export async function detectHubShapedBase(apiBase: string, prior?: SystemInfoOutcome | null): Promise<boolean> {
  if (!apiBase || !isFetchableApiBase(apiBase)) {
    return false;
  }
  const base = apiBase.endsWith('/') ? apiBase.slice(0, -1) : apiBase;
  let needsInfoProbe = true;
  if (prior) {
    if (!prior.answered) {
      return false;
    }
    if (prior.ok) {
      return false;
    }
    needsInfoProbe = false;
  }
  try {
    if (needsInfoProbe) {
      const info = await gateNetFetch(`${base}/system/info`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(5000)
      });
      if (info.ok) {
        // A reachable /system/info means this is (or masquerades as) a server.
        return false;
      }
    }
    const health = await gateNetFetch(`${base}/health`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(5000)
    });
    if (!health.ok) {
      return false;
    }
    const payload: unknown = await health.json();
    return typeof payload === 'object' && payload !== null && (payload as { service?: unknown }).service === 'phlix-hub';
  } catch (err) {
    // Dead/unreachable/timeout — never answer "hub" on a network failure;
    // the message goes to the log only (M-WINDOWS-44 value-free law).
    log.info(`[versionCheck] hub-shape probe inconclusive (${err instanceof Error ? err.name : 'error'})`);
    return false;
  }
}
