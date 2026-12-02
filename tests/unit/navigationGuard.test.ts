/**
 * Navigation guard (M-WINDOWS-18): the will-navigate handler guards where the
 * MAIN WINDOW may navigate. The pre-cure law accepted only https:/http:, which
 * blocked the app's OWN app:// origin — `location.href='app://-/app/settings'`
 * and reload-style navigations inside the shell were preventDefault'd while
 * arbitrary external http(s) pages were ALLOWED: the guard protected the wrong
 * direction. validateNavigationUrl restores the sane order:
 *  - app: is self-navigation and stays allowed (the app:// handler itself only
 *    serves the packaged renderer — see setupAppProtocolHandler's prefix law);
 *  - everything else falls through to the external-protocol law unchanged;
 *  - malformed URLs deny (fail closed).
 */
import { describe, it, expect } from 'vitest';
import { validateNavigationUrl, validateExternalUrl, isOwnDocument } from '../../src/main/urlValidator';

describe('validateNavigationUrl (M-WINDOWS-18)', () => {
  it("allows the shell's own app:// origin (SPA routing + reload)", () => {
    expect(validateNavigationUrl('app://-/app/settings')).toBe(true);
    expect(validateNavigationUrl('app://-/app')).toBe(true);
  });

  it('still allows external http(s) exactly as before', () => {
    expect(validateNavigationUrl('https://media.example.com')).toBe(true);
    expect(validateNavigationUrl('http://192.168.1.10:8096')).toBe(true);
  });

  it('keeps blocking escape protocols', () => {
    expect(validateNavigationUrl('file:///C:/Windows/System32/config/sam')).toBe(false);
    expect(validateNavigationUrl('javascript:alert(1)')).toBe(false);
    expect(validateNavigationUrl('data:text/html,<script>1</script>')).toBe(false);
  });

  it('fails closed on malformed input', () => {
    expect(validateNavigationUrl('')).toBe(false);
    expect(validateNavigationUrl('not a url')).toBe(false);
  });

  it('validateExternalUrl itself stays http(s)-only (window-open law)', () => {
    // The carve belongs to NAVIGATION, not the external-open law: a popup to
    // app:// must stay denied (setWindowOpenHandler only opens http(s) via shell).
    expect(validateExternalUrl('app://-/app/settings')).toBe(false);
  });
});

/**
 * S-windows-20 (phlix-windows-045/046): the ONE own-document law shared by
 * the context-menu trim and the foreign-doc chrome indicator. It must classify
 * EXACTLY like MW-120's title gate — packaged app://- shell always own, dev
 * vite entry own ONLY while dev is live and ONLY by parsed protocol+hostname+
 * port equality, everything else (foreign http(s), loopback strangers, file:,
 * data:, empty, unparseable) foreign/fail-closed.
 */
describe('isOwnDocument (S-windows-20)', () => {
  it('the packaged app://- shell is own in every mode, at any path', () => {
    for (const url of ['app://-/', 'app://-/app/', 'app://-/app/settings', 'app://-/app/player/x']) {
      expect(isOwnDocument(url, false), url).toBe(true);
      expect(isOwnDocument(url, true), url).toBe(true);
    }
  });

  it('the dev vite entry is own ONLY while dev is live', () => {
    expect(isOwnDocument('http://localhost:5173/app/', true)).toBe(true);
    expect(isOwnDocument('http://localhost:5173/app/settings', true)).toBe(true);
    // packaged (dev=false): the vite entry is just another foreign document
    expect(isOwnDocument('http://localhost:5173/app/', false)).toBe(false);
  });

  it('the parsed dev arm rejects look-alikes a raw prefix match would admit', () => {
    for (const lookalike of [
      'http://localhost:5173@evil.example/',
      'http://localhost:51730/',
      'http://localhost:5173.evil.example/',
      'http://127.0.0.1:5173/',
      'http://evil.example/?next=http://localhost:5173/',
      'https://localhost:5173/'
    ]) {
      expect(isOwnDocument(lookalike, true), lookalike).toBe(false);
    }
  });

  it('foreign docs, empty and unparseable URLs classify non-own (fail closed)', () => {
    for (const url of [
      'https://media.example.com',
      'http://192.168.1.10:8096',
      'file:///C:/x.html',
      'data:text/html,<title>X</title>',
      'javascript:alert(1)',
      '',
      'not a url'
    ]) {
      expect(isOwnDocument(url, false), url).toBe(false);
      expect(isOwnDocument(url, true), url).toBe(false);
    }
  });

  it('unparseable dev-mode URLs fall through to non-own (no crash)', () => {
    expect(isOwnDocument('app:/malformed', true)).toBe(false);
    expect(isOwnDocument('://x', true)).toBe(false);
  });
});
