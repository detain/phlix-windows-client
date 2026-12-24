/**
 * S-windows-23 (phlix-windows-071): the i18n CONSISTENCY family guard.
 *
 * The finding's substance was that per-string drift kept re-entering the two
 * client catalogs because no executable law watched the CROSS-STRING shapes:
 * unit composition (SleepTimer concatenated `${value} ${unit}` in code, so ja
 * rendered '2 時間' with an ASCII space and de '1.5 Std.' with a dot decimal),
 * verb drift inside one dialog (the consent trio asked to OPEN but the accept
 * button said FOLLOW, in every locale), punctuation living outside the catalog
 * (French needs its space BEFORE the colon — 'version : {version}' — and the
 * windows-own fr lines shipped the English rule), dash style mixing (en-dash
 * vs em-dash clause separators within one catalog), brand drift (fr 'hub
 * Phlix' where the estate says 'Phlix Hub'; ja dropping the spaces around
 * Latin brands), and docs/i18n.md key counts that never moved when catalogs
 * grew (42/55 while disk said 44/66).
 *
 * This test is the LINT the step asked for ("consistency lint rather than
 * per-string chases"): every clause is derived from the catalogs on disk, so
 * a future string that breaks a shape reddens here, not in a screenshot.
 * docs/i18n.md counts are RE-DERIVED from the English SSOT census here and the
 * doc line must match the derivation exactly.
 *
 * The VITE_PHLIX_LOCALE main/renderer selection asymmetry is documented in
 * docs/i18n.md and deliberately NOT guarded (finding-071 acceptance: leave).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

import { WIN_EN } from '../../src/renderer/i18n/windows-own/en';
import { WIN_ES } from '../../src/renderer/i18n/windows-own/es';
import { WIN_FR } from '../../src/renderer/i18n/windows-own/fr';
import { WIN_DE } from '../../src/renderer/i18n/windows-own/de';
import { WIN_IT } from '../../src/renderer/i18n/windows-own/it';
import { WIN_PT_BR } from '../../src/renderer/i18n/windows-own/pt_BR';
import { WIN_JA } from '../../src/renderer/i18n/windows-own/ja';
import { windowLocaleToBcp47 } from '../../src/renderer/i18n/windows-own';

import { en as MAIN_EN } from '../../src/main/i18n/en';
import { es as MAIN_ES } from '../../src/main/i18n/locales/es';
import { fr as MAIN_FR } from '../../src/main/i18n/locales/fr';
import { de as MAIN_DE } from '../../src/main/i18n/locales/de';
import { it as MAIN_IT } from '../../src/main/i18n/locales/it';
import { pt_BR as MAIN_PT_BR } from '../../src/main/i18n/locales/pt_BR';
import { ja as MAIN_JA } from '../../src/main/i18n/locales/ja';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf-8');

const OWN = { en: WIN_EN, es: WIN_ES, fr: WIN_FR, de: WIN_DE, it: WIN_IT, pt_BR: WIN_PT_BR, ja: WIN_JA };
const MAIN = { en: MAIN_EN, es: MAIN_ES, fr: MAIN_FR, de: MAIN_DE, it: MAIN_IT, pt_BR: MAIN_PT_BR, ja: MAIN_JA };

/** Flattened `group.key -> value` view of a two-level catalog. */
function flat(cat) {
  const out = {};
  for (const [group, keys] of Object.entries(cat)) {
    for (const [key, value] of Object.entries(keys)) {
      out[`${group}.${key}`] = String(value);
    }
  }
  return out;
}
const OWN_FLAT = Object.fromEntries(Object.entries(OWN).map(([tag, c]) => [tag, flat(c)]));
const MAIN_FLAT = Object.fromEntries(Object.entries(MAIN).map(([tag, c]) => [tag, flat(c)]));

describe('S-windows-23: unit composition is catalog-owned', () => {
  it('every windows-own overlay ships {value}-interpolating preset keys, no unit pieces', () => {
    for (const [tag, f] of Object.entries(OWN_FLAT)) {
      const keys = Object.keys(f).filter((k) => k.startsWith('overlay.'));
      for (const old of ['overlay.unitMin', 'overlay.unitHr', 'overlay.unitHrs']) {
        expect(keys, `${tag} still carries ${old}`).not.toContain(old);
      }
      for (const k of ['overlay.presetMinutes', 'overlay.presetHour', 'overlay.presetHours']) {
        expect(keys, `${tag} lacks ${k}`).toContain(k);
        expect(f[k], `${tag}.${k}`).toContain('{value}');
      }
    }
  });

  it('spacing is locale law: ja composes without a space, Latin locales with one', () => {
    // ja '2時間' shape (no ASCII space between value and 分/時間):
    expect(OWN_FLAT.ja['overlay.presetMinutes']).toMatch(/^\{value\}分$/);
    expect(OWN_FLAT.ja['overlay.presetHour']).toMatch(/^\{value\}時間$/);
    expect(OWN_FLAT.ja['overlay.presetHours']).toMatch(/^\{value\}時間$/);
    // Latin locales keep the space the old code concatenation owned:
    for (const tag of ['en', 'es', 'fr', 'de', 'it', 'pt_BR']) {
      expect(OWN_FLAT[tag]['overlay.presetMinutes'], tag).toMatch(/^\{value\} \S+$/);
      expect(OWN_FLAT[tag]['overlay.presetHour'], tag).toMatch(/^\{value\} \S+$/);
      expect(OWN_FLAT[tag]['overlay.presetHours'], tag).toMatch(/^\{value\} \S+$/);
    }
  });

  it('SleepTimer.tsx reads presets through tWin with a formatted {value}; never concatenates', () => {
    const code = read('src/renderer/components/SleepTimer.tsx');
    expect(code).toContain("tWin('overlay.presetMinutes', { value: String(min) })");
    expect(code).toContain("tWin(min > 60 ? 'overlay.presetHours' : 'overlay.presetHour', { value: formatHours(min / 60) })");
    expect(code).not.toMatch(/overlay\.(unitMin|unitHr|unitHrs)/);
    expect(code).not.toMatch(/\$\{min(\s*\/\s*60)?\}\s*\$\{/);
    // The decimal rides through Intl.NumberFormat on the ACTIVE windows-own
    // tag — the same seam i18nLocales.test.ts pins for plural rules:
    expect(code).toContain('Intl.NumberFormat(windowLocaleToBcp47(getWindowLocale())');
  });

  it('the composition seam yields de 1,5 Std. / en 1.5 hrs / ja 2時間 at the catalog shapes', () => {
    // Mirror what SleepTimer does for PRESETS_MINUTES members: Intl formats
    // the fraction, tWin interpolates {value} (catalogs already carry the
    // interpolation seam; the component passes the string).
    const compose = (tag, key, hours) => {
      const fmt = new Intl.NumberFormat(windowLocaleToBcp47(tag), { maximumFractionDigits: 2 }).format(hours);
      return OWN_FLAT[tag][key].replace('{value}', fmt);
    };
    expect(compose('de', 'overlay.presetHours', 1.5)).toBe('1,5 Std.');
    expect(compose('en', 'overlay.presetHours', 1.5)).toBe('1.5 hrs');
    expect(compose('ja', 'overlay.presetHours', 2)).toBe('2時間');
    expect(compose('fr', 'overlay.presetHour', 1)).toBe('1 h');
    expect(compose('en', 'overlay.presetMinutes', 15)).toBe('15 min');
    expect(compose('ja', 'overlay.presetMinutes', 15)).toBe('15分');
  });
});

describe('S-windows-23: one verb per intent (deeplink consent trio)', () => {
  // Each locale asks ONE question — to OPEN a link. The title, the body, and
  // the accept button must carry the same verb root; the table names the
  // root plus the drifted sibling verb the finding caught ("Follow link"
  // under a question that says "Open this link?").
  const CONSENT_VERBS = {
    en: { want: /Open/, banned: /Follow/i },
    de: { want: /öffnen/i, banned: /folgen/i },
    es: { want: /Abrir|abrir/, banned: /Seguir|seguir/ },
    fr: { want: /Ouvrir|ouvrir/, banned: /Suivre|suivre/ },
    it: { want: /Aprire|Apri\b/, banned: /Seguire|Segui\b/ },
    pt_BR: { want: /Abrir/, banned: /Seguir/ },
    ja: { want: /開/, banned: /フォロー|追う/ },
  };
  it('title, message and accept share the locale open-verb; no sibling-verb drift', () => {
    for (const [tag, { want, banned }] of Object.entries(CONSENT_VERBS)) {
      for (const key of ['deeplink.confirmTitle', 'deeplink.confirmMessage', 'deeplink.confirmAccept']) {
        const v = MAIN_FLAT[tag][key];
        expect(v, `${tag}.${key} missing its verb`).toMatch(want);
        expect(v, `${tag}.${key} drifted verb`).not.toMatch(banned);
      }
    }
  });
});

describe('S-windows-23: punctuation lives in the catalogs', () => {
  it('fr values obey the French colon rule (space BEFORE the colon)', () => {
    // A sentence colon in fr is preceded AND followed by a space. URL forms
    // ('://') are the only exemption; no catalog value carries one today,
    // but the strip keeps the law durable if one ever does.
    for (const [tree, flatByTag] of [['windows-own', OWN_FLAT], ['main', MAIN_FLAT]]) {
      for (const [key, v] of Object.entries(flatByTag.fr)) {
        const stripped = v.replace(/:\/\/[^ ]*/g, '');
        expect(stripped, `${tree} fr ${key} violates ' : '`).not.toMatch(/[^ ]:( |$)/);
      }
    }
    // The version lines specifically — the named offenders — carry the rule:
    expect(OWN_FLAT.fr['boot.reportedVersion']).toContain('version : {version}');
    expect(OWN_FLAT.fr['boot.requiredVersion']).toContain('minimum : {version}');
  });

  it('non-fr catalogs keep the no-space-before-colon convention for version lines', () => {
    for (const tag of ['en', 'de', 'es', 'it', 'pt_BR', 'ja']) {
      expect(OWN_FLAT[tag]['boot.reportedVersion'], tag).toMatch(/: \{version\}$/);
      expect(OWN_FLAT[tag]['boot.reportedVersion'], tag).not.toMatch(/ : \{version\}$/);
    }
  });
});

describe('S-windows-23: one dash style across both catalogs', () => {
  it('no catalog value uses an en-dash — clause separators are em-dashes', () => {
    for (const [tree, byTag] of [['windows-own', OWN_FLAT], ['main', MAIN_FLAT]]) {
      for (const [tag, f] of Object.entries(byTag)) {
        for (const [key, v] of Object.entries(f)) {
          expect(v, `${tree} ${tag}.${key} mixes an en-dash`).not.toContain('–');
        }
      }
    }
  });
});

describe('S-windows-23: brand shape law', () => {
  it('no value inverts the brand: the hub is a Phlix Hub, never a hub Phlix', () => {
    for (const [tree, byTag] of [['windows-own', OWN_FLAT], ['main', MAIN_FLAT]]) {
      for (const [tag, f] of Object.entries(byTag)) {
        for (const [key, v] of Object.entries(f)) {
          expect(v, `${tree} ${tag}.${key} says 'hub Phlix'`).not.toMatch(/hub Phlix/i);
        }
      }
    }
  });

  it('ja values never glue a Latin brand to CJK without spaces', () => {
    // The finding's 'このアドレスはPhlix Hubです' class: a Latin run touching
    // kana/kanji on either side reads broken in ja; DIGIT+counter forms
    // (10秒, 2時間) are ordinary ja and outside this law. Values are normalized
    // first ({param} -> X token, escaped \n -> space). ONE documented
    // exception: the windows-own nav.syncPlay compound 'SyncPlay同期視聴' is
    // the ESTATE brand treatment (docs/i18n.md M-WINDOWS-04 rider note —
    // mirrors the ui ja bundle), not drift. The katakana middle dot U+30FB
    // ('・', an enumeration separator) and long vowel mark U+30FC are not
    // word-glue evidence; the class stops at U+30FA.
    const ALLOW = new Set(['nav.syncPlay']);
    const re = /[A-Za-z][\u3040-\u30fa\u4e00-\u9fff]|[\u3040-\u30fa\u4e00-\u9fff][A-Za-z]/;
    for (const [tree, byTag] of [['windows-own', OWN_FLAT], ['main', MAIN_FLAT]]) {
      for (const [key, v] of Object.entries(byTag.ja)) {
        if (tree === 'windows-own' && ALLOW.has(key)) continue;
        // Placeholders are seams, not prose: replace {param} tokens with a
        // SPACE so spacing around real brands is what the law checks; the
        // ja preset composition ('{value}分' — no space by locale law) and
        // escaped \n line breaks are normalized the same way.
        const norm = v.replace(/\{[A-Za-z]+\}/g, ' ').replace(/\\n/g, ' ');
        expect(norm, `${tree} ja ${key} glues Latin to CJK`).not.toMatch(re);
      }
    }
  });

  it('the elected ' + "'Phlix for Windows'" + ' brand posture survives in en SSOTs', () => {
    // S-windows-21 / phlix-windows-022 elected this string; the consistency
    // family must not have smuggled a localized connector in. (The full
    // per-locale census is mainI18n.test.ts + rendererI18n.test.ts — this is
    // the smoke arm so this file stays the one-lint-for-all of 071.)
    expect(OWN_FLAT.en['boot.requiredVersion']).toContain('Phlix for Windows');
    expect(MAIN_FLAT.en['about.message']).toBe('Phlix for Windows');
  });
});

describe('S-windows-23: docs/i18n.md counts are re-derived from the disk census', () => {
  it('the windows-own count line matches the flattened WIN_EN leaf census', () => {
    const groups = Object.fromEntries(Object.entries(WIN_EN).map(([g, keys]) => [g, Object.keys(keys).length]));
    const total = Object.values(groups).reduce((a, b) => a + b, 0);
    const expected = `(${total} keys by the counting rule below: nav ${groups.nav} + boot ${groups.boot} + deeplink ${groups.deeplink} + player overlay ${groups.overlay};`;
    expect(read('docs/i18n.md').replace(/\s+/g, ' '), 'docs windows-own count stale vs disk census').toContain(expected);
  });

  it('the main-process count line matches the flattened en.ts leaf census', () => {
    const groups = Object.fromEntries(Object.entries(MAIN_EN).map(([g, keys]) => [g, Object.keys(keys).length]));
    const total = Object.values(groups).reduce((a, b) => a + b, 0);
    const order = ['tray', 'menu', 'thumbar', 'updater', 'about', 'boot', 'deeplink', 'crash', 'net', 'appError', 'chrome'];
    expect(Object.keys(MAIN_EN), 'main groups drifted from the doc order').toEqual(order);
    const expected = `(${total} keys by the counting rule above — ${order.length === 11 ? 'eleven' : '?'} groups: ` + order.map((g) => `${g} ${groups[g]}`).join(' · ') + ')';
    expect(read('docs/i18n.md').replace(/\s+/g, ' ')).toContain(expected);
  });
});
