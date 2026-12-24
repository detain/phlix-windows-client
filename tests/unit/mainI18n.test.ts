/**
 * Main-process i18n guard tests.
 *
 * THE byte-identical-English contract: EVERY value below is copied verbatim from
 * the literals that were hardcoded in src/main/index.ts before the i18n
 * extraction (feat/i18n-wiring), except the `boot.*` trio and the
 * `updater.notAvailable*` pair — those strings never existed as hardcoded
 * literals: they shipped with the too-old-server surface (M-WINDOWS-02) and the
 * update-not-available reply (M-WINDOWS-12) and are pinned here as
 * born-in-the-catalog additions. Either way, if someone edits a catalog value,
 * this test goes red — exactly the point.
 *
 * DELIBERATE ROTATIONS recorded in the table below (each a shipped copy fix,
 * not drift): the M-WINDOWS-49/50 single-label pass — the seek action is
 * named alike in menu + thumbar (the former 'Previous / …'/'Next / …'
 * tooltips mislabeled the SEEK as a track change, and 'Fast Forward' was a
 * third name for the same action); and the S-win-003 one-seek-number pass
 * (windows-002 / windows-030) — the labels rotated 10s → 5s to follow the
 * shipped SEEK_STEP_SECONDS = 5, and the law pin at the foot of this file
 * binds every catalog's label number to that constant;
 * tray.minimizeToTray went to sentence case per Windows HIG; and the
 * W-min201 misname pass (review windows__casualgamer m2) — the About dialog
 * and the tray tooltip called THIS client 'Phlix Media Server', which is the
 * server product's name, not ours: tooltip is now the bare brand (it is
 * playback-aware via tray.tooltipPlaying), message 'Phlix for Windows', detail
 * speaks of a media CLIENT for your Phlix server. boot.tooOldDetail still
 * names 'Phlix Media Server' — there the sentence is ABOUT the server, and
 * trayCopyAndState.test.ts pins that distinction against well-meaning
 * over-erasure.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { en } from '../../src/main/i18n/en';
import { getMainLocale, setMainLocale, t } from '../../src/main/i18n';
import type { MainMessageKey } from '../../src/main/i18n';
// S-windows-21: the brand-posture + register census walks the LOCALIZED
// catalogs too, so they come in directly (same idiom as i18nLocales.test.ts).
import { de as MAIN_DE } from '../../src/main/i18n/locales/de';
import { es as MAIN_ES } from '../../src/main/i18n/locales/es';
import { fr as MAIN_FR } from '../../src/main/i18n/locales/fr';
import { it as MAIN_IT } from '../../src/main/i18n/locales/it';
import { pt_BR as MAIN_PT_BR } from '../../src/main/i18n/locales/pt_BR';
import { ja as MAIN_JA } from '../../src/main/i18n/locales/ja';

/** The exact strings as they appeared in src/main/index.ts before extraction. */
const ORIGINAL_MAIN_PROCESS_STRINGS: Record<MainMessageKey, string> = {
  'tray.show': 'Show Phlix',
  'tray.playPause': 'Play/Pause',
  'tray.stop': 'Stop',
  'tray.minimizeToTray': 'Minimize to tray',
  'tray.quit': 'Quit',
  'tray.tooltip': 'Phlix',
  'tray.tooltipPlaying': 'Phlix — playing',

  'menu.file': 'File',
  'menu.settings': 'Settings',
  'menu.playback': 'Playback',
  'menu.playPause': 'Play/Pause',
  'menu.stop': 'Stop',
  // windows-002 / windows-030 (S-win-003) era rotation: the seek labels follow
  // the shipped SEEK_STEP_SECONDS = 5 — see the one-seek-number law pin below.
  'menu.rewind': 'Rewind 5s',
  'menu.fastForward': 'Forward 5s',
  'menu.fullscreen': 'Fullscreen',
  'menu.view': 'View',
  'menu.help': 'Help',
  'menu.about': 'About Phlix',
  'menu.checkForUpdates': 'Check for updates',
  // S-windows-03 (phlix-windows-011): install-row label — born in the catalog
  // (R-WINDOWS-09 precedent), not an extracted literal.
  'menu.installUpdate': 'Restart to install Phlix {version}',
  // Batch-4 (M6/m11 review) addition (born in the catalog, M-WINDOWS-12
  // precedent): the notifications preference checkbox (View menu + tray).
  'menu.notifications': 'Notifications',
  // w10/L1 (review windows__gameux 7) addition (born in the catalog, same
  // precedent): the disabled Playback info row that restores shortcut
  // discoverability without re-introducing a displayed-but-unregistered key.
  'menu.keyboardShortcutsHint': 'Shortcuts: Space, ←, → (outside the player)',

  'thumbar.previous': 'Rewind 5s',
  'thumbar.play': 'Play',
  'thumbar.pause': 'Pause',
  'thumbar.next': 'Forward 5s',

  'updater.availableTitle': 'Update Available',
  'updater.availableBody': 'Phlix {version} is available. Click to download.',
  'updater.availableDialogBody': 'Phlix {version} is available.',
  'updater.downloadButton': 'Download',
  'updater.laterButton': 'Later',
  // M-WINDOWS-12 additions (born in the catalog, not extracted — see header):
  // the "update-not-available" reply for a user-requested check.
  'updater.notAvailableTitle': "You're on the latest version",
  'updater.notAvailableBody': 'Phlix {version} is already the latest version.',
  // R-WINDOWS-09 addition (born in the catalog, same precedent): the visible
  // answer a manual check earns from a genuine (non-offline) failure.
  'updater.checkFailedTitle': 'Update Check Failed',
  'updater.checkFailedBody': 'Phlix could not check for updates right now. Try again later.',
  'updater.readyTitle': 'Update Ready',
  'updater.readyBody': 'Phlix {version} has been downloaded. Restart to apply.',
  // windows-001 (S-win-001) additions (born in the catalog, same precedent):
  // the honest reply under MSIX package identity — the Store owns updates.
  'updater.storeManagedTitle': 'Updates are managed by the Microsoft Store',
  'updater.storeManagedBody': 'Phlix was installed from the Microsoft Store, so the Store delivers updates automatically. Open the Store app to check for updates.',

  'about.title': 'About Phlix',
  'about.message': 'Phlix for Windows',
  'about.detail': 'Version {version}\n\nA free media client for your Phlix server.',

  // M-WINDOWS-02 additions (born in the catalog, not extracted — see header):
  // the too-old-server dialog text. The renderer-side screen strings live in
  // the separate windows-own catalog (src/renderer/i18n/windows-own).
  'boot.tooOldTitle': 'Server Version Too Old',
  'boot.tooOldMessage': 'The Phlix server this app connected to is too old for this version of Phlix for Windows.',
  // m24 (writer #3): the "then restart this app" tail contradicted the Try-again
  // in-place re-run law (README + the retry handler); the copy was corrected, so
  // the pre-extraction literal snapshot follows it — the pin guards FUTURE drift,
  // not this sanctioned cure (era-rotation precedent).
  'boot.tooOldDetail': 'Server version: {serverVersion}\nMinimum required: {minimumVersion}\n\nAsk the server owner to update Phlix Media Server. After the update, this app detects it on its next check — no restart needed.',
  // M-WINDOWS-15 additions (born in the catalog, same precedent): the honest
  // failure surface for a deep link the app could not route.
  'deeplink.failedTitle': 'Could Not Open Link',
  'deeplink.failedMessage': 'Phlix received a link it could not open. Check where you got it and try again.',
  // M-WINDOWS-31 additions (born in the catalog): the confirm-before-consume
  // question for token-bearing (invite) links and its two buttons.
  // windows__gameux 1[m] (MW-086): own title for the consent dialog — the
  // question no longer wears the failure title (era-rotation precedent).
  'deeplink.confirmTitle': 'Open this link?',
  // S-windows-23 (phlix-windows-071): the consent trio unified on the OPEN verb
  // — the old 'Follow' button contradicted its own question (era rotation).
  'deeplink.confirmMessage': 'Open this Phlix link?',
  'deeplink.confirmAccept': 'Open link',
  'deeplink.confirmReject': 'Cancel',
  // M-WINDOWS-09 additions (born in the catalog): the renderer-crash
  // recovery question (title, message, Reload / Dismiss buttons).
  'crash.title': 'Something went wrong',
  'crash.message': 'The Phlix window stopped responding. Reload to recover your session.',
  'crash.reload': 'Reload window',
  'crash.dismiss': 'Dismiss',
  // S-win-016 (windows-013) additions (born in the catalog, M-WINDOWS-12
  // precedent): the immediate hung-renderer notice that precedes the timed
  // reload prompt (the prompt itself rides the crash.* keys above).
  'crash.stalledTitle': 'Window not responding',
  'crash.stalledBody': 'The Phlix window has stopped responding. If it does not recover, Phlix will ask you whether to reload it.',
  // Batch-6 (review M10) addition (born in the catalog, M-WINDOWS-12
  // precedent): redacted TLS/load-failure diagnostics toasts. {url} carries
  // only the scheme+host summary — the redaction law binds the CALLER.
  'net.tlsTitle': 'Connection not trusted',
  'net.tlsBody': 'A secure connection to {url} was rejected because its certificate could not be verified.',
  'net.loadTitle': 'Page failed to load',
  'net.loadBody': 'Phlix could not load {url}.',
  // M7 (batch 10): hub-shaped base named at the version gate.
  'net.hubTitle': 'This address is a Phlix Hub',
  'net.hubBody': 'Desktop hub mode is not available yet — enter the address of your Phlix server instead.',
  // S-win-023 (windows-070) addition (born in the catalog, M-WINDOWS-12
  // precedent): the visible blocked-download hint. {url} carries only the
  // scheme+host summary — the redaction law binds the CALLER.
  'net.downloadTitle': 'Download blocked',
  'net.downloadBody': 'Phlix cancelled a download from {url} because that address is not one of your servers.',
  // S-windows-22 additions (findings phlix-windows-024 / phlix-windows-025):
  // the English 'unknown' sentinel the too-old dialog interpolated into a
  // localized detail line, and the app:// error-document copy. The eight
  // values below are byte-identical to the English literals they replace —
  // the same pin law binds every extracted string.
  'boot.unknownVersion': 'unknown',
  'appError.forbiddenTitle': 'Not allowed',
  'appError.forbiddenDetail': 'This address is outside the Phlix application.',
  'appError.unavailableTitle': 'Page unavailable',
  'appError.unavailableDetail': 'The packaged renderer could not supply this address.',
  'appError.unreadableTitle': 'Renderer unreadable',
  'appError.unreadableDetail': 'Phlix could not read its installed interface files. Reloading may help; otherwise reinstall.',
  'appError.reloadLink': 'Reload Phlix',
  // S-win-022 (windows-027) addition (born in the catalog from a template
  // literal, M-WINDOWS-12 precedent): the foreign-page chrome label. The EN
  // value is byte-identical to the template it replaced in
  // foreignChromeTitle (`Phlix — external page: ${parsed.origin}`), with the
  // {origin} seam carrying the parsed origin verbatim — network evidence is
  // never a translation target.
  'chrome.externalPage': 'Phlix — external page: {origin}'
};

function flattenedCatalogKeys(): MainMessageKey[] {
  return Object.entries(en).flatMap(([group, messages]) =>
    Object.keys(messages).map((id) => `${group}.${id}` as MainMessageKey)
  );
}

describe('main-process i18n catalog', () => {
  afterEach(() => {
    setMainLocale('en');
  });

  it('covers exactly the extracted keys — no drift in either direction', () => {
    const catalogKeys = flattenedCatalogKeys().sort();
    const pinnedKeys = Object.keys(ORIGINAL_MAIN_PROCESS_STRINGS).sort();
    expect(catalogKeys).toEqual(pinnedKeys);
  });

  it('t() resolves every catalog key byte-identically to the pre-extraction literal', () => {
    setMainLocale('en');
    for (const key of flattenedCatalogKeys()) {
      expect(t(key)).toBe(ORIGINAL_MAIN_PROCESS_STRINGS[key]);
    }
  });

  it('every catalog leaf is a non-empty string', () => {
    for (const group of Object.values(en)) {
      for (const value of Object.values(group)) {
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('main-process i18n interpolation', () => {
  it('updater available body renders the original template literal exactly', () => {
    expect(t('updater.availableBody', { version: '1.2.3' }))
      .toBe('Phlix 1.2.3 is available. Click to download.');
  });

  it('updater ready body renders the original template literal exactly', () => {
    expect(t('updater.readyBody', { version: '2.0.0' }))
      .toBe('Phlix 2.0.0 has been downloaded. Restart to apply.');
  });

  it('about detail renders the original template literal exactly', () => {
    expect(t('about.detail', { version: '9.9.9' }))
      .toBe('Version 9.9.9\n\nA free media client for your Phlix server.');
  });

  it('leaves placeholders intact when the param is missing', () => {
    expect(t('updater.availableBody')).toBe('Phlix {version} is available. Click to download.');
    expect(t('updater.availableBody', { other: 'x' })).toBe('Phlix {version} is available. Click to download.');
  });
});

describe('main-process locale resolution', () => {
  it('falls back to English for an unregistered locale', () => {
    expect(setMainLocale('zz-ZZ')).toBe('en');
    expect(getMainLocale()).toBe('en');
    expect(t('tray.quit')).toBe('Quit');
  });

  it('matches region tags to their base-language catalog', () => {
    expect(setMainLocale('en-GB')).toBe('en-gb');
    // Only the English catalog ships, so an English-region tag still renders
    // the pinned English values.
    expect(t('menu.file')).toBe('File');
  });

  it('treats a blank locale as unresolvable and falls back to English', () => {
    expect(setMainLocale('   ')).toBe('en');
  });

  it('throws loudly on an unknown key (typed-away at compile time; runtime net)', () => {
    expect(() => t('tray.nope' as MainMessageKey)).toThrow(/Unknown main-process message key "tray\.nope"/);
    expect(() => t('nope.x' as MainMessageKey)).toThrow(/Unknown main-process message key/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// S-windows-21 (findings phlix-windows-022 / phlix-windows-023): brand posture
// and register census over the LOCALIZED main-process catalogs. The English
// table above pins the born-in-English literals; these describes extend law-
// giving to every locale leaf:
//   • ELECTED BRAND POSTURE — the product name is the verbatim English
//     'Phlix for Windows' in EVERY string, boot and consent included. A
//     localized 'for' connector (de 'für', es/pt_BR 'para', fr 'pour',
//     it 'per') must never shadow it, and any leaf mentioning 'Windows'
//     carries the full brand.
//   • REGISTER LAW — the main catalog addresses the user German: Sie,
//     Spanish: tú (the too-old detail's imperative is 'Pide', not 'Pida').
//   • BYTE PINS for every localized boot string the posture change touched.
// ─────────────────────────────────────────────────────────────────────────────

/** S-windows-21: flatten a main-process locale catalog into [group.key, value] leaves. */
function flattenedMainLeaves(catalog: Record<string, Record<string, string>>): Array<[string, string]> {
  return Object.entries(catalog).flatMap(([group, messages]) =>
    Object.entries(messages).map(([id, value]) => [`${group}.${id}`, value] as [string, string])
  );
}

describe('main-process catalog brand posture census [S-windows-21]', () => {
  const MAIN_CATALOGS: Record<string, Record<string, Record<string, string>>> = {
    en,
    de: MAIN_DE,
    es: MAIN_ES,
    fr: MAIN_FR,
    it: MAIN_IT,
    pt_BR: MAIN_PT_BR,
    ja: MAIN_JA
  };

  it('no leaf carries a localized brand-connector phrase', () => {
    const shadow = /Phlix (?:für|para|pour|per) Windows/;
    const offenders: string[] = [];
    for (const [locale, catalog] of Object.entries(MAIN_CATALOGS)) {
      for (const [key, value] of flattenedMainLeaves(catalog)) {
        if (shadow.test(value)) offenders.push(`${locale}:${key}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every leaf mentioning Windows carries the verbatim brand', () => {
    const offenders: string[] = [];
    for (const [locale, catalog] of Object.entries(MAIN_CATALOGS)) {
      for (const [key, value] of flattenedMainLeaves(catalog)) {
        if (value.includes('Windows') && !value.includes('Phlix for Windows')) offenders.push(`${locale}:${key}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('about.message is the bare verbatim brand in every locale', () => {
    const offenders = Object.entries(MAIN_CATALOGS)
      .filter(([, catalog]) => catalog.about.message !== 'Phlix for Windows')
      .map(([locale]) => locale);
    expect(offenders).toEqual([]);
  });

  it('pins boot.tooOldMessage byte-for-byte in every localized catalog', () => {
    expect(MAIN_DE.boot.tooOldMessage).toBe('Der Phlix-Server, mit dem sich diese App verbunden hat, ist für diese Version von Phlix for Windows zu alt.');
    expect(MAIN_ES.boot.tooOldMessage).toBe('El servidor Phlix al que se conectó esta aplicación es demasiado antiguo para esta versión de Phlix for Windows.');
    expect(MAIN_FR.boot.tooOldMessage).toBe('Le serveur Phlix auquel cette application s’est connectée est trop ancien pour cette version de Phlix for Windows.');
    expect(MAIN_IT.boot.tooOldMessage).toBe('Il server Phlix a cui questa app si è connessa è troppo vecchio per questa versione di Phlix for Windows.');
    expect(MAIN_PT_BR.boot.tooOldMessage).toBe('O servidor Phlix ao qual este aplicativo se conectou é antigo demais para esta versão do Phlix for Windows.');
    expect(MAIN_JA.boot.tooOldMessage).toBe('このアプリが接続した Phlix サーバーは、このバージョンの Phlix for Windows には古すぎます。');
  });
});

describe('main-process catalog register census [S-windows-21]', () => {
  const INFORMAL_DE = /\b(?:du|dich|dir|dein|deine|deinem|deinen|deiner)\b/;
  const FORMAL_ES = /\b(?:Pida|Pidan|usted|ustedes)\b/i;

  it('German addresses the user with Sie across the whole main catalog', () => {
    const offenders = flattenedMainLeaves(MAIN_DE)
      .filter(([, value]) => INFORMAL_DE.test(value))
      .map(([key]) => key);
    expect(offenders).toEqual([]);
  });

  it('Spanish addresses the user with tú across the whole main catalog', () => {
    const offenders = flattenedMainLeaves(MAIN_ES)
      .filter(([, value]) => FORMAL_ES.test(value))
      .map(([key]) => key);
    expect(offenders).toEqual([]);
  });

  it('pins the Spanish boot.tooOldDetail tú imperative byte-for-byte', () => {
    expect(MAIN_ES.boot.tooOldDetail).toBe('Versión del servidor: {serverVersion}\nMínimo requerido: {minimumVersion}\n\nPide al propietario del servidor que actualice Phlix Media Server. Tras la actualización, la aplicación lo detectará en la siguiente comprobación, sin reiniciar.');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// S-windows-22 (findings phlix-windows-024 / phlix-windows-025): the English
// 'unknown' sentinel and the whole app:// error-document surface ignored the
// resolved locale. The cure routes every one of those strings through the main
// catalog (the table above pins the byte-identical English originals); the
// tests below pin the CALL SITE so the hardcoded literals can never creep back
// into src/main/index.ts, and prove the error document's lang follows the
// locale the way the tray menu's text already does.
// ─────────────────────────────────────────────────────────────────────────────

const MAIN_SOURCE = readFileSync(resolve(__dirname, '../..', 'src/main/index.ts'), 'utf-8').replace(/\r\n/g, '\n');

describe('app:// error documents + boot sentinel localization [S-windows-22]', () => {
  afterEach(() => {
    setMainLocale('en');
  });

  it('no replaced user-facing literal survives as a quoted string in the main source', () => {
    for (const banned of [
      "'unknown'",
      "'Not allowed'",
      "'This address is outside the Phlix application.'",
      "'Page unavailable'",
      "'The packaged renderer could not supply this address.'",
      "'Renderer unreadable'",
      "'Phlix could not read its installed interface files. Reloading may help; otherwise reinstall.'",
      "'Reload Phlix'"
    ]) {
      expect(MAIN_SOURCE).not.toContain(banned);
    }
  });

  it('the too-old dialog and the error documents source every string from the catalog', () => {
    expect(MAIN_SOURCE).toContain("result.serverVersion ?? t('boot.unknownVersion')");
    expect(MAIN_SOURCE).toContain("t('appError.forbiddenTitle')");
    expect(MAIN_SOURCE).toContain("t('appError.forbiddenDetail')");
    expect(MAIN_SOURCE).toContain("t('appError.unavailableTitle')");
    expect(MAIN_SOURCE).toContain("t('appError.unavailableDetail')");
    expect(MAIN_SOURCE).toContain("t('appError.unreadableTitle')");
    expect(MAIN_SOURCE).toContain("t('appError.unreadableDetail')");
    expect(MAIN_SOURCE).toContain("t('appError.reloadLink')");
  });

  it('the error document renders lang from the resolved locale, never a hardcoded English tag', () => {
    const start = MAIN_SOURCE.indexOf('export function appErrorDocument');
    expect(start).toBeGreaterThan(-1);
    const body = MAIN_SOURCE.slice(start, MAIN_SOURCE.indexOf('export function appError(', start));
    expect(body).toContain('getMainLocale()');
    expect(body).toContain("+ lang +");
    expect(body).toContain("? resolved : 'en'");
    expect(body).not.toContain('lang="en"');
  });

  it('the sentinel dispatches through resolveLocale — German and Japanese render localized', () => {
    expect(setMainLocale('de')).toBe('de');
    expect(MAIN_DE.boot.unknownVersion).toBe('unbekannt');
    expect(t('boot.unknownVersion')).toBe('unbekannt');
    expect(t('appError.forbiddenTitle')).toBe('Zugriff nicht erlaubt');
    expect(t('appError.reloadLink')).toBe('Phlix neu laden');
    setMainLocale('ja');
    expect(MAIN_JA.boot.unknownVersion).toBe('不明');
    expect(t('boot.unknownVersion')).toBe('不明');
    expect(t('appError.reloadLink')).toBe('Phlix を再読み込み');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// windows-027 (S-win-022): the foreign-page chrome label was a template
// literal inside foreignChromeTitle — a deliberate trust-boundary signal that
// ignored the resolved locale while every sibling security surface was
// catalog-localized. The cure routes the label through chrome.externalPage;
// these pins hold the call site and prove {origin} stays unlocalized.
// ─────────────────────────────────────────────────────────────────────────────

describe('foreign-page chrome label localization [S-win-022]', () => {
  afterEach(() => {
    setMainLocale('en');
  });

  it('the pre-catalog template literal no longer exists in the main source', () => {
    expect(MAIN_SOURCE).not.toContain('`Phlix — external page:');
    expect(MAIN_SOURCE).toContain("t('chrome.externalPage', { origin: parsed.origin })");
  });

  it('the label resolves per locale with the origin carried verbatim', () => {
    setMainLocale('de');
    expect(t('chrome.externalPage', { origin: 'https://evil.example' }))
      .toBe('Phlix — externe Seite: https://evil.example');
    setMainLocale('ja');
    expect(t('chrome.externalPage', { origin: 'https://evil.example' }))
      .toBe('Phlix — 外部ページ: https://evil.example');
    setMainLocale('en');
    expect(t('chrome.externalPage', { origin: 'https://evil.example' }))
      .toBe('Phlix — external page: https://evil.example');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// windows-002 / windows-030 (S-win-003): ONE SEEK NUMBER — labels follow code.
// The shipped step is SEEK_STEP_SECONDS = 5 in src/renderer/electronBridge.ts;
// every menu + thumbar seek label in EVERY main-process catalog carries that
// same number. The constant is read from the bridge source rather than copied
// into this file, so a future step change that rotates some labels but not all
// goes red here, not in the field.
// ─────────────────────────────────────────────────────────────────────────────

const BRIDGE_SOURCE = readFileSync(resolve(__dirname, '../..', 'src/renderer/electronBridge.ts'), 'utf-8').replace(/\r\n/g, '\n');

describe('one seek number: every seek label equals SEEK_STEP_SECONDS [S-win-003]', () => {
  const SEEK_KEYS: Array<['menu' | 'thumbar', 'rewind' | 'fastForward' | 'previous' | 'next']> = [
    ['menu', 'rewind'],
    ['menu', 'fastForward'],
    ['thumbar', 'previous'],
    ['thumbar', 'next']
  ];
  const CATALOGS: Record<string, Record<string, Record<string, string>>> = {
    en,
    de: MAIN_DE,
    es: MAIN_ES,
    fr: MAIN_FR,
    it: MAIN_IT,
    pt_BR: MAIN_PT_BR,
    ja: MAIN_JA
  };

  it('the shipped constant is 5 and the bridge seeks by it', () => {
    const declared = BRIDGE_SOURCE.match(/const SEEK_STEP_SECONDS = (\d+);/);
    expect(declared, 'SEEK_STEP_SECONDS declaration present in electronBridge.ts').toBeTruthy();
    expect(declared![1]).toBe('5');
    expect(BRIDGE_SOURCE).toContain('player.seekBy(-SEEK_STEP_SECONDS)');
    expect(BRIDGE_SOURCE).toContain('player.seekBy(SEEK_STEP_SECONDS)');
  });

  it('every seek label in every catalog carries the constant as its ONLY number', () => {
    const step = BRIDGE_SOURCE.match(/const SEEK_STEP_SECONDS = (\d+);/)![1];
    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      for (const [group, id] of SEEK_KEYS) {
        const value = catalog[group][id];
        const digits = value.match(/\d+/g) ?? [];
        expect(digits, `${locale}:${group}.${id} '${value}' must carry exactly the shipped step ${step}`).toEqual([step]);
      }
    }
  });
});
