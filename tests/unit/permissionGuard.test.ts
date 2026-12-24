/**
 * @vitest-environment node
 *
 * M-WINDOWS-29 (review windows__exploiter MINOR-1): the client never touched
 * `session.defaultSession` permission hooks, so every OS permission Electron
 * recognizes (media/camera/microphone, geolocation, notifications, MIDI, …)
 * was granted by default to anything the renderer asked for — a malicious
 * server driving the UI could prompt (or silently obtain) camera/mic from a
 * media-player shell that has no legitimate use for them.
 *
 * Cure: default-deny guard (`src/main/permissionGuard.ts`, pure-module
 * extraction law). Single carve-out, measured rather than assumed: the pinned
 * `@phlix/ui` bundle calls `navigator.clipboard.writeText` at 9 sites (copy
 * buttons in admin/token/share surfaces), which Electron resolves through the
 * `clipboard-sanitized-write` permission — a blanket deny would have broken
 * shipped functionality. The review's 'deny-all is cost-free' claim is
 * therefore slightly wrong and was corrected from the bundle, not the prose.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import log from 'electron-log';
import { allowPermission, installPermissionGuard, isTrustedRequesterUrl } from '../../src/main/permissionGuard';
import { devServerOrigins } from '../../src/shared/loopback';

vi.mock('electron-log', () => ({
  default: {
    initialize: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

type Mock = ReturnType<typeof vi.fn>;
const logMock = log as unknown as { warn: Mock };

const PROJECT_ROOT = resolve(__dirname, '../..');
const mainSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8').replace(/\r\n/g, '\n');
const guardSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/permissionGuard.ts'), 'utf-8').replace(/\r\n/g, '\n');

describe('allowPermission decision table (M-WINDOWS-29)', () => {
  it('denies every surveillance-class and device permission Electron lists', () => {
    for (const permission of [
      'media', 'audioCapture', 'videoCapture', 'geolocation', 'notifications',
      'midi', 'midiSysex', 'openExternal', 'pointerLock', 'fullscreen',
      'keyboardLock', 'storage'
    ]) {
      expect(allowPermission(permission), permission).toBe(false);
    }
  });

  it('allows clipboard-sanitized-write — the vendored ui copy buttons run through it', () => {
    expect(allowPermission('clipboard-sanitized-write')).toBe(true);
  });

  it('denies unknown and malformed requests (default-deny, not allow-list-by-omission)', () => {
    expect(allowPermission('brand-new-privilege')).toBe(false);
    expect(allowPermission(undefined)).toBe(false);
    expect(allowPermission(42)).toBe(false);
  });
});

describe('installPermissionGuard wiring (M-WINDOWS-29)', () => {
  it('installs BOTH the request handler and the sync check handler on the session given', () => {
    const calls: Array<{ kind: string; permission: string; result: unknown }> = [];
    const fakeSession = {
      setPermissionRequestHandler: (h: (c: unknown, p: string, cb: (g: boolean) => void) => void) => {
        calls.push({ kind: 'request', permission: 'media', result: undefined });
        h({}, 'media', (granted) => calls.push({ kind: 'request-verdict', permission: 'media', result: granted }));
      },
      setPermissionCheckHandler: (h: (c: unknown, p: string) => boolean) => {
        calls.push({ kind: 'check', permission: 'geolocation', result: undefined });
        calls.push({ kind: 'check-verdict', permission: 'geolocation', result: h({}, 'geolocation') });
      }
    };
    installPermissionGuard(fakeSession);
    const installed = calls.filter((c) => !c.kind.endsWith('-verdict')).map((c) => c.kind).sort();
    expect(installed).toEqual(['check', 'request']);
    expect(calls.find((c) => c.kind === 'request-verdict')!.result).toBe(false);
    expect(calls.find((c) => c.kind === 'check-verdict')!.result).toBe(false);
  });

  it('the guard is installed on defaultSession at window build time', () => {
    expect(mainSource).toMatch(/installPermissionGuard\(session\.defaultSession\)/);
    // and 'session' is imported from electron
    expect(mainSource).toMatch(/import\s*\{[^}]*\bsession\b[^}]*\}\s*from\s*'electron'/);
  });
});

describe('m15/w10: the clipboard carve-out is origin- AND port-bound (review windows__crossfe 3, windows__secnet 6)', () => {
  it('isTrustedRequesterUrl table — local app doc and the dev-server port only', () => {
    expect(isTrustedRequesterUrl('app://-/app/settings')).toBe(true);
    expect(isTrustedRequesterUrl('app://evil-host/app/x')).toBe(false);
    expect(isTrustedRequesterUrl('http://localhost:5173/')).toBe(true);
    expect(isTrustedRequesterUrl('http://127.0.0.1:5173/')).toBe(true); // the pinned dev port on IPv4 loopback stays trusted
    // w10/L1 (windows__crossfe 3 / windows__secnet 6): the loopback arm is
    // PORT-BOUND, mirroring the preload's TRUSTED_BOOT_TARGETS. Any OTHER port
    // on loopback is a different service (the media server itself listens on
    // 8096/8097 here) and must NOT inherit the silent clipboard grant — a page
    // navigated to such a service goes through the normal permission prompt.
    expect(isTrustedRequesterUrl('http://127.0.0.1:8096/')).toBe(false); // same-host media server
    expect(isTrustedRequesterUrl('http://localhost:9999/')).toBe(false); // any other loopback port
    expect(isTrustedRequesterUrl('https://localhost:5173/')).toBe(false); // scheme law: the dev boot target is http://
    // I-w1: WHATWG brackets IPv6 hostnames — the loopback arm matches the
    // bracket form dev-over-IPv6 actually produces, on the pinned port only.
    expect(isTrustedRequesterUrl('http://[::1]:5173/')).toBe(true);
    expect(isTrustedRequesterUrl('http://[::1]/')).toBe(false); // portless = default :80 — not the dev server
    expect(isTrustedRequesterUrl('http://[0:0:0:0:0:0:0:1]/')).toBe(false); // normalizes onto [::1] — portless too
    expect(isTrustedRequesterUrl('http://[::2]/')).toBe(false); // next address up stays untrusted
    expect(isTrustedRequesterUrl('http://[::ffff:127.0.0.1]/')).toBe(false); // v4-mapped spelling normalizes to [::ffff:7f00:1] — NOT the ::1 arm
    expect(isTrustedRequesterUrl('https://media.example/app')).toBe(false);
    expect(isTrustedRequesterUrl('')).toBe(false);
    expect(isTrustedRequesterUrl(undefined)).toBe(false);
    expect(isTrustedRequesterUrl(42)).toBe(false);
  });

  it('I-w1: the bracket form is the parse law — bare "::1" is unmatchable dead code', () => {
    // WHY the old arm never fired: URL() never yields a bare IPv6 hostname.
    expect(new URL('http://[::1]/').hostname).toBe('[::1]');
    expect(new URL('http://[::1]:5173/').hostname).toBe('[::1]');
    expect(() => new URL('http://::1/')).toThrow(); // the bare shape does not even parse
    // The app:// branch is host-identity law ('-'), untouched by this cure:
    expect(isTrustedRequesterUrl('app://[::1]/x')).toBe(false);
  });

  it('S-win-025 law pins: one shared loopback/dev-port helper feeds BOTH trust sites', () => {
    // windows-037 cure: the host/loopback law moved to src/shared/loopback.ts
    // so the preload gate and this guard cannot drift again. permissionGuard
    // stays the import site main/index.ts reads (re-export), and its trust
    // arm now routes through the shared isDevServerUrl predicate. The preload
    // consumes the SAME law as main's argv stamp (devServerOrigins()), pinned
    // in tests/unit/preloadTrustGate.test.ts — a sandboxed preload cannot
    // import this module, so the feed is the list, not an import.
    const sharedSource = readFileSync(resolve(PROJECT_ROOT, 'src/shared/loopback.ts'), 'utf-8').replace(/\r\n/g, '\n');
    expect(sharedSource).toMatch(/export function isLoopbackHostname\(hostname: string\): boolean/);
    expect(sharedSource).toMatch(/export function isDevServerUrl\(url: URL\): boolean/);
    expect(sharedSource).toMatch(/export const LOOPBACK_HOSTS: readonly string\[\] = \['localhost', '127\.0\.0\.1', '\[::1\]'\]/);
    expect(guardSource).toMatch(/export \{ isLoopbackHostname \}/);
    expect(guardSource).toMatch(/return isDevServerUrl\(url\);/);
    expect(guardSource).toMatch(/import \{ isDevServerUrl, isLoopbackHostname \} from '\.\.\/shared\/loopback';/);
    // The guard's dev arm and the preload's stamped set must agree exactly:
    // every loopback spelling on the strict port is trusted at both sites.
    for (const origin of devServerOrigins()) {
      expect(isTrustedRequesterUrl(`${origin}/`), origin).toBe(true);
    }
    expect(isTrustedRequesterUrl('http://127.0.0.1:5173/')).toBe(true);
    expect(isTrustedRequesterUrl('http://[::1]:5173/')).toBe(true);
  });

  it('I-w1 law pins: the bare-"::1" arm is extinct at every trust site', () => {
    // Single-source law (S-win-025 rotation): the helper lives in
    // src/shared/loopback.ts; permissionGuard re-exports it and index.ts
    // imports through the re-export — no second copy of the loopback law.
    expect(mainSource).toMatch(/import \{ installPermissionGuard, isLoopbackHostname \} from '\.\/permissionGuard';/);
    // downloadUrlTrusted's loopback arm routes through the same helper...
    // S-windows-09 (38bfc8f) strengthened the carve-out to dev-only: the arm
    // now opens with !app.isPackaged, so the law pin includes the guard. The
    // host-helper routing, port binding and bare-"::1" extinction below are
    // unchanged by that hardening — re-blessed at the shape, not relaxed.
    expect(mainSource).toMatch(/if \(!app\.isPackaged && isLoopbackHostname\(url\.hostname\) && url\.port === '5173'\) return true;/);
    // ...and the unmatchable bare comparison is gone from ALL THREE files
    // (extinction), including the new shared module.
    const sharedSource = readFileSync(resolve(PROJECT_ROOT, 'src/shared/loopback.ts'), 'utf-8').replace(/\r\n/g, '\n');
    const preloadSource = readFileSync(resolve(PROJECT_ROOT, 'src/preload/index.ts'), 'utf-8').replace(/\r\n/g, '\n');
    expect(guardSource).not.toMatch(/hostname === '::1'/);
    expect(mainSource).not.toMatch(/hostname === '::1'/);
    expect(sharedSource).not.toMatch(/hostname === '::1'/);
    expect(preloadSource).not.toMatch(/hostname === '::1'/);
  });

  it('clipboard-sanitized-write is granted to the app document and denied to a hostile page', () => {
    const verdicts: Array<[string, boolean]> = [];
    const fakeSession = {
      setPermissionRequestHandler: (h: (c: unknown, p: string, cb: (g: boolean) => void) => void) => {
        h({ getURL: () => 'app://-/app' }, 'clipboard-sanitized-write', (g) => verdicts.push(['request-local', g]));
        h({ getURL: () => 'https://evil.example/pwned' }, 'clipboard-sanitized-write', (g) => verdicts.push(['request-hostile', g]));
        h({}, 'clipboard-sanitized-write', (g) => verdicts.push(['request-urlless', g]));
      },
      setPermissionCheckHandler: (h: (c: unknown, p: string) => boolean) => {
        verdicts.push(['check-local', h({ getURL: () => 'app://-/' }, 'clipboard-sanitized-write')]);
        verdicts.push(['check-hostile', h({ getURL: () => 'https://evil.example/' }, 'clipboard-sanitized-write')]);
      }
    };
    installPermissionGuard(fakeSession);
    const map = new Map(verdicts);
    expect(map.get('request-local')).toBe(true);
    expect(map.get('request-hostile')).toBe(false);
    expect(map.get('request-urlless')).toBe(false); // structural fallback fails closed
    expect(map.get('check-local')).toBe(true);
    expect(map.get('check-hostile')).toBe(false);
  });
});

describe('windows-038: denials reach the log file with a per-origin repeat count', () => {
  beforeEach(() => {
    logMock.warn.mockClear();
  });

  const hostileSession = (url: () => string, permission = 'media') => ({
    setPermissionRequestHandler: (h: (c: unknown, p: string, cb: (g: boolean) => void) => void) => {
      h({ getURL: url }, permission, () => undefined);
    },
    setPermissionCheckHandler: (h: (c: unknown, p: string) => boolean) => {
      h({ getURL: url }, permission);
    }
  });

  it('console.warn is extinct in the guard: denials emit via log.warn (electron-log spy)', () => {
    expect(guardSource).not.toMatch(/console\.warn/);
    installPermissionGuard(hostileSession(() => 'https://evil.example/pwned'));
    const lines = logMock.warn.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.startsWith('[permissions] denied request: media ('))).toBe(true);
    expect(lines.some((l) => l.startsWith('[permissions] denied check: media ('))).toBe(true);
  });

  it('the line folds a per-origin repeat counter that escalates on a burst', () => {
    installPermissionGuard(hostileSession(() => 'https://burst.example/'));
    installPermissionGuard(hostileSession(() => 'https://burst.example/'));
    installPermissionGuard(hostileSession(() => 'https://burst.example/'));
    const requestLines = logMock.warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('denied request'));
    expect(requestLines.map((l) => l.match(/×\d+\)$/)[0])).toEqual(['×1)', '×2)', '×3)']);
  });

  it('the counter is per origin AND per permission: a different attacker does not inherit the count', () => {
    installPermissionGuard(hostileSession(() => 'https://aaa.example/'));
    installPermissionGuard(hostileSession(() => 'https://bbb.example/', 'geolocation'));
    const lines = logMock.warn.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.includes('media (https://aaa.example ×1'))).toBe(true);
    expect(lines.some((l) => l.includes('geolocation (https://bbb.example ×1'))).toBe(true);
  });

  it('W3 redaction law: the origin in the line is AT MOST scheme + host, never the path', () => {
    installPermissionGuard(hostileSession(() => 'https://redact.example/steal?token=s3cr3t'));
    const line = String(logMock.warn.mock.calls[0][0]);
    expect(line).toContain('https://redact.example ×1');
    expect(line).not.toContain('steal');
    expect(line).not.toContain('s3cr3t');
  });

  it('a url-less requester still lands in the log with the unparseable-URL origin', () => {
    installPermissionGuard({
      setPermissionRequestHandler: (h: (c: unknown, p: string, cb: (g: boolean) => void) => void) => {
        h({}, 'media', () => undefined);
      },
      setPermissionCheckHandler: () => undefined
    });
    const line = String(logMock.warn.mock.calls[0][0]);
    expect(line.startsWith('[permissions] denied request: media (unparseable URL ×')).toBe(true);
  });

  it('a granted request (the clipboard carve-out) logs nothing', () => {
    installPermissionGuard(hostileSession(() => 'app://-/app', 'clipboard-sanitized-write'));
    expect(logMock.warn).not.toHaveBeenCalled();
  });
});
