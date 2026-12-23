/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import log from 'electron-log';

/**
 * M-WINDOWS-44 (review windows__secnet 3): the W3 redaction law said
 * rejected URLs are logged only in redacted form — the ORIGINAL
 * redactDeepLinkUrl export exists for the phlix:// deep-link leg — but the
 * generic rejection warns below logged the raw string, which for a
 * `file:///path` or credentialed URL leaks user data (paths, userinfo) into
 * electron-log files. Law: a rejection warn carries AT MOST scheme + host of
 * a parseable URL, and the literal 'unparseable URL' for the rest. (Host,
 * not path: a refused http(s) base's path may itself carry a token.)
 */
export function summarizeUrlForLog(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host || '(no host)'}`;
  } catch {
    return 'unparseable URL';
  }
}

/**
 * m20 (review windows__secnet m3): the redaction law governs every
 * INTENTIONAL URL site, but two residual paths leaked raw URLs: the
 * global fault handlers logged whole error objects, and undici error
 * `cause` chains embed full request URLs (self-hosted server addresses
 * are quasi-sensitive user data persisted to electron-log files).
 * Law: anything URL-shaped inside a logged error string lands in
 * scheme://host form. Applied ONLY on the fault-handler path — normal
 * error.message strings are unaffected in shape, just scanned.
 */
const URL_IN_TEXT = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>)[\]]+/gi;

/**
 * windows-005 (review phlix-windows-client windows-005 / S-win-006): the
 * URL-shaped scan of `URL_IN_TEXT` (the one m20 applies inside
 * `scrubErrorForLog`) exposed as a combinator, so a caller can choose the
 * redaction FORM. The SCAN is the law (what counts as URL-shaped text
 * reaching a log); the form is policy — scheme+host for the global fault
 * handlers (m20), the structure-preserving deep-link redaction for the
 * renderer-error arm, which must keep naming the script that broke while
 * never naming the sig or the invite token riding in its URL. Only
 * URL-shaped spans are rewritten; prose around them survives.
 */
export function redactUrlsInText(text: string, redact: (url: string) => string): string {
  return text.replace(URL_IN_TEXT, (match) => redact(match));
}

export function scrubErrorForLog(error: unknown): string {
  const describe = (value: unknown): string => {
    if (value instanceof Error) {
      const cause = (value as { cause?: unknown }).cause;
      const causeText = cause === undefined || cause === null ? '' : `\nCaused by: ${describe(cause)}`;
      return `${value.name}: ${value.message}${value.stack ? `\n${value.stack}` : ''}${causeText}`;
    }
    return String(value);
  };
  return describe(error).replace(URL_IN_TEXT, (match) => summarizeUrlForLog(match));
}

/**
 * M-WINDOWS-30 (W-min206) + M-34 (this batch): definition relocated from
 * versionCheck.ts to the URL-law module so BOTH the version-check fetch
 * guard and the config WRITE guards share one law. versionCheck keeps a
 * re-export for its existing test surface (no import cycle: this module
 * depends only on electron-log).
 *
 * A base is fetchable when it parses as http(s) with a non-empty host and
 * carries no userinfo — credentials embedded in a server URL would be sent
 * as Authorization headers by the health probe (and today nobody types
 * them). Loopback stays legal: self-hosted Phlix on localhost IS the
 * product; the guard is about SHAPE (no file:, no javascript:, no creds),
 * not about network position.
 */
export function isFetchableApiBase(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username !== '' || parsed.password !== '') return false;
    return parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Validates that a URL uses an allowed external protocol (https: or http:).
 *
 * @param url - The URL string to validate.
 * @returns true if the URL has an allowed protocol, false otherwise.
 */
export function validateExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return true;
    }
    // M-WINDOWS-44: scheme + host only — the raw string may carry paths or
    // credentials the user never agreed to log.
    log.warn(`[security] Blocked external URL with disallowed protocol: ${parsed.protocol}//${parsed.host || '(no host)'}`);
    return false;
  } catch {
    log.warn('[security] Blocked malformed URL: unparseable URL');
    return false;
  }
}

/**
 * Navigation law for the MAIN WINDOW (will-navigate guard).
 *
 * M-WINDOWS-18: app:// is this shell's own origin — the SPA router and
 * reload-style hops live there and must not be blocked. The app:// protocol
 * handler behind it only ever serves the packaged renderer
 * (setupAppProtocolHandler hostname+prefix law), so allowing the scheme
 * grants no new surface. Every other protocol falls through to the external
 * law; malformed URLs deny.
 *
 * @param url - The navigation target.
 * @returns true when the window may navigate there.
 */
export function validateNavigationUrl(url: string): boolean {
  try {
    if (new URL(url).protocol === 'app:') {
      return true;
    }
  } catch {
    log.warn('[security] Blocked malformed navigation URL: unparseable URL');
    return false;
  }
  return validateExternalUrl(url);
}

/**
 * S-windows-20 (phlix-windows-045/046): the ONE own-document law, lifted out
 * of the MW-120 title gate so the context-menu trim and the foreign-doc
 * chrome indicator classify with EXACTLY the title-provenance law — one
 * source, no drift between the three containment surfaces.
 *
 * Own documents are the packaged app://- shell (the app:// protocol handler's
 * prefix law serves it exclusively — tests/unit/protocolHandler.test.ts) and,
 * while dev mode is live, the vite entry admitted ONLY by protocol + hostname
 * + port EQUALITY (the MW-120 fold: userinfo look-alikes and port
 * superstrings must not inherit the entry's rights). Everything else —
 * foreign http(s) pages, file:, data:, the uncommitted empty URL,
 * unparseable input — is a foreign document (fail-closed classification).
 *
 * @param url - The document URL to classify (frame URL / live window URL).
 * @param dev - Whether dev mode is live (callers pass isDev).
 * @returns true only for this shell's own documents.
 */
export function isOwnDocument(url: string, dev: boolean): boolean {
  if (url.startsWith('app://-')) {
    return true;
  }
  if (dev) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' && parsed.hostname === 'localhost' && parsed.port === '5173') {
        return true;
      }
    } catch {
      // unparseable — the foreign arm below owns it (fail closed)
    }
  }
  return false;
}
