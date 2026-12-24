/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

/**
 * S-win-025 (windows-037): the single source of the loopback-host + dev-port
 * law.
 *
 * Two trust sites consume it:
 *
 *   - the main-process permission guard (src/main/permissionGuard.ts), which
 *     calls `isDevServerUrl` on the requester URL directly, and
 *   - the preload bridge gate (src/preload/index.ts), which cannot import this
 *     module: the shell window is sandboxed (`sandbox: true`,
 *     tests/unit/preloadTrustGate.test.ts) and a sandboxed preload's polyfilled
 *     `require` resolves ONLY the Electron whitelist — a relative module load
 *     fails with "module not found" (probed against Electron 45: `require('fs')`
 *     and `require('./lib/helper')` are both refused while `require('electron')`
 *     succeeds). So main stamps the dev trust set into the window's
 *     additionalArguments via `devServerOrigins()` — the same sanctioned sync
 *     channel R-WINDOWS-08 uses for packaged-ness — and the preload matches a
 *     document's origin against the list it was handed.
 *
 * Before this step the sites drifted: the preload matched the dev entry as one
 * composite host:port literal, while the guard admitted every loopback spelling
 * on the strict port — the same dev boot document was privileged at one gate and
 * inert at the other. Both arms now derive from the host set + port below, so no
 * dev spelling gets the bridge without the carve-out (or the carve-out without
 * the bridge), and the composite literal survives in src/ only at main's own dev
 * navigation site.
 *
 * PORT-OWNERSHIP CAVEAT (documented, not cured — windows-037): this law is a
 * host:port literal, not a process identity. During dev, ANY local service that
 * owns the strict port before vite does receives the dev trust; vite's strictPort
 * makes the mis-bind loud (vite exits rather than sliding to the next port) but
 * nothing here proves the listener IS vite. A signed dev marker was considered
 * and deferred: the containment that ships is the packaged posture — the bridge
 * gate denies EVERY http: document when main stamps `--phlix-packaged`
 * (R-WINDOWS-08, src/preload/index.ts), and main stamps no dev-origin list at all
 * in that mode, so a shipped build carries zero loopback-dev trust.
 */

/** The vite dev server's strictPort (`vite.config.mts`), in `URL.port` form. */
export const DEV_SERVER_PORT = '5173';

/**
 * I-w1 (review windows__iw1): WHATWG URL puts IPv6 hostnames in brackets —
 * `new URL('http://[::1]/').hostname === '[::1]'` — and the bare form does not
 * even parse, so an arm comparing the unbracketed string is unmatchable dead
 * code (fail-CLOSED: the IPv6-loopback dev origin simply lost its carve-out).
 * The bracketed literal IS the canonical spelling: WHATWG normalization folds
 * every IPv6-loopback writing (e.g. `http://[0:0:0:0:0:0:0:1]/`) onto it, so
 * one arm catches them all. Deliberately NOT matched: any other address,
 * including the IPv4-mapped spelling `[::ffff:127.0.0.1]` (normalizes to
 * `[::ffff:7f00:1]`) — the trust carve-outs stay ::1-loopback-only.
 *
 * This array is THE loopback host set for every dev-trust site; the preload
 * receives its effect through the argv stamp, never through a second copy.
 */
export const LOOPBACK_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The argv prefix main stamps the dev trust set behind, and the sandboxed
 * preload reads. Declared here because the SHARED law owns the payload shape;
 * the preload hardcodes the same token (it cannot import this file) and
 * tests/unit/preloadTrustGate.test.ts pins the two spellings equal — the
 * cross-file identity idiom R-WINDOWS-08's packaged flag already uses.
 */
export const PHLIX_DEV_ORIGINS_ARGV_PREFIX = '--phlix-dev-origins=';

/** True for the three loopback spellings a dev boot can arrive as. */
export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTS.includes(hostname);
}

/**
 * The dev boot URL law shared by both trust sites: `http:` on a loopback host
 * at the pinned strict port. localhost, 127.0.0.1 and [::1] are one origin
 * spelled three ways — matching all three here (and nowhere else) is what keeps
 * the preload gate and the permission guard from disagreeing on which dev
 * spelling is privileged.
 */
export function isDevServerUrl(url: URL): boolean {
  return url.protocol === 'http:' && url.port === DEV_SERVER_PORT && isLoopbackHostname(url.hostname);
}

/**
 * The dev trust set in `URL.origin` form — the payload main writes into the
 * window's additionalArguments for the sandboxed preload gate. Origin rather
 * than host because the preload compares it against `new URL(href).origin`,
 * which for the http: scheme is exactly scheme + host + port, and WHATWG
 * normalization has already folded every IPv6 spelling onto the bracketed form.
 */
export function devServerOrigins(): string[] {
  return LOOPBACK_HOSTS.map((host) => new URL(`http://${host}:${DEV_SERVER_PORT}`).origin);
}
