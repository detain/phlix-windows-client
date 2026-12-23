/**
 * M-WINDOWS-44 (review windows__secnet 3): rejection paths must not echo the
 * rejected value. A URL that got REFUSED is precisely the one that may carry
 * a secret (malformed invite, probing path, credential bait) — logging it raw
 * defeats the W3 redaction law one layer down, in the log files.
 * Law now: scheme//host summaries for parseable URLs, 'unparseable URL' for
 * junk, length-only for rejected app:// asset paths.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('electron-log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), initialize: vi.fn() }
}));

import log from 'electron-log';
import { validateExternalUrl, validateNavigationUrl, summarizeUrlForLog, scrubErrorForLog, redactUrlsInText } from '../../src/main/urlValidator';
import { redactDeepLinkUrl } from '../../src/main/deepLinkValidator';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const warnArgs = () =>
  (log.warn as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));

describe('M-WINDOWS-44: log summaries carry no raw rejected input', () => {
  it('summarizeUrlForLog keeps scheme+host (port is part of host identity)', () => {
    expect(summarizeUrlForLog('https://media.example.com/private/invite/SECRET123?token=abc'))
      .toBe('https://media.example.com');
    expect(summarizeUrlForLog('http://127.0.0.1:8096/x')).toBe('http://127.0.0.1:8096');
    expect(summarizeUrlForLog('not a url at all')).toBe('unparseable URL');
    expect(summarizeUrlForLog('')).toBe('unparseable URL');
  });

  it('external-protocol refusals never quote the payload', () => {
    (log.warn as ReturnType<typeof vi.fn>).mockClear();
    expect(validateExternalUrl('file:///C:/secrets/tok=DO-NOT-LOG')).toBe(false);
    const logged = warnArgs().join('\n');
    expect(logged).toContain('file://');
    expect(logged).not.toContain('DO-NOT-LOG');
    expect(logged).not.toContain('/C:/secrets');
  });

  it('malformed refusals do not round-trip the junk either', () => {
    (log.warn as ReturnType<typeof vi.fn>).mockClear();
    expect(validateExternalUrl('ht!//user:SEKRIT@x')).toBe(false);
    expect(validateNavigationUrl('ht!//user:SEKRIT@x')).toBe(false);
    expect(warnArgs().join('\n')).not.toContain('SEKRIT');
  });

  it('the app:// invalid-path refusal logs a length-only shape', () => {
    const main = readFileSync(resolve(__dirname, '../../src/main/index.ts'), 'utf-8');
    const idx = main.indexOf('[app protocol]');
    expect(idx).toBeGreaterThan(-1);
    const slice = main.slice(idx - 120, idx + 260);
    expect(slice).toMatch(/Invalid path format/);
    expect(slice).toMatch(/urlPath\.length/);
    expect(slice).not.toMatch(/Invalid path format: \$\{urlPath\}/);
  });

  it('the deep-link parser already logs scheme/host only (proof pin, not regression bait)', () => {
    const dv = readFileSync(resolve(__dirname, '../../src/main/deepLinkValidator.ts'), 'utf-8');
    const warns = dv.match(/log\.warn\(`[^\n]+`\)/g) ?? [];
    for (const line of warns) {
      expect(line).not.toMatch(/\$\{url\}/);
      expect(line).not.toMatch(/\$\{candidate\}/);
    }
  });

  it('versionCheck logs no raw apiBase on its refusal path', () => {
    const vc = readFileSync(resolve(__dirname, '../../src/main/versionCheck.ts'), 'utf-8');
    const refuse = vc.slice(vc.indexOf('isFetchableApiBase(apiBase)'));
    expect(refuse.slice(0, 600)).toMatch(/Refused non-fetchable apiBase/);
    expect(refuse.slice(0, 600)).not.toMatch(/\$\{apiBase\}/);
  });

  it('phlix-windows-012: the app:// ENOENT arm is redacted to basename[:8]+length', () => {
    const main = readFileSync(resolve(__dirname, '../../src/main/index.ts'), 'utf-8');
    const idx = main.indexOf('[app protocol] File not found:');
    expect(idx).toBeGreaterThan(-1);
    const line = main.slice(idx, main.indexOf('\n', idx));
    // The redaction law: a stable identity prefix plus the length — never the
    // absolute path, whose tail segments are user-controlled on SPA routes.
    expect(line).toMatch(/\$\{path\.basename\(absoluteFilePath\)\.slice\(0, 8\)\}/);
    expect(line).toMatch(/\(length \$\{absoluteFilePath\.length\}\)/);
    // Forbidden shape: a BARE interpolation of the variable (property
    // accesses like ${absoluteFilePath.length} stay allowed).
    expect(line).not.toMatch(/\$\{absoluteFilePath\}/);
  });

  it('windows-005: redactUrlsInText is scrubErrorForLog\'s scan, with the redaction FORM as policy', () => {
    // The combinator the renderer-error arm composes; the scan law is shared
    // (same URL_IN_TEXT), the form is the caller's. Prose survives, only
    // URL-shaped spans are rewritten.
    expect(redactUrlsInText('fetch failed https://media.example.com/stream/1.mp4?sig=RAW-SIG-DO-NOT-LOG after retry', (u) => summarizeUrlForLog(u)))
      .toBe('fetch failed https://media.example.com after retry');
    expect(redactUrlsInText('no urls in this prose', (u) => summarizeUrlForLog(u))).toBe('no urls in this prose');
    // The invite form, composed the way index.ts composes it.
    expect(redactUrlsInText('at https://hub.example.com/app/accept-invite/ONETIME-TOKEN-XYZ', redactDeepLinkUrl))
      .toBe('at https://hub.example.com/app/accept-invite/[redacted]');
    // scrubErrorForLog (m20) keeps its scheme+host form unchanged — the
    // combinator is a refactor of the scan, not a policy change there.
    expect(scrubErrorForLog(new Error('boom https://media.example.com/x?sig=S')))
      .toContain('https://media.example.com');
  });

  it('windows-005: the renderer-error arm runs both fields through the SSOT before log.error', () => {
    const main = readFileSync(resolve(__dirname, '../../src/main/index.ts'), 'utf-8');
    const idx = main.indexOf("ipcMain.on('shell:renderer-error'");
    expect(idx).toBeGreaterThan(-1);
    const arm = main.slice(idx, main.indexOf('log.error(`[renderer-error]', idx));
    // The bounded fields are BUILT through the redaction SSOT — source in
    // redactDeepLinkUrl form (whole-string), message in the scan combinator.
    expect(arm).toMatch(/const boundedMessage = redactUrlsInText\(/);
    expect(arm).toMatch(/const boundedSource = redactDeepLinkUrl\(/);
    expect(arm).toMatch(/,\s*\n\s*redactDeepLinkUrl\s*\n\s*\);/);
    // And the raw fields never reach log.error: only the bounded (redacted)
    // pair rides the line and the fingerprint.
    const logLine = main.slice(main.indexOf('log.error(`[renderer-error]', idx));
    expect(logLine.slice(0, 200)).toMatch(/\$\{boundedSource\}:\$\{lineno\}:\$\{colno\} \$\{boundedMessage\}/);
    expect(logLine.slice(0, 200)).not.toMatch(/\$\{source\}|\$\{message\}/);
  });
});
