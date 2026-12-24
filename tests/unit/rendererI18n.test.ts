/**
 * Renderer locale-resolution tests for the @phlix/ui message seam.
 *
 * Covers the priority chain (explicit config → system language → 'en'), the
 * override registry, and — against the REAL @phlix/ui package — the merge
 * semantics the seam promises: per-group override onto English defaults.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { DEFAULT_MESSAGES, createTranslator, mergeMessages } from '@phlix/ui';
import {
  messagesForLocale,
  pickLocale,
  registerLocaleOverrides,
  resolveLocale
} from '@/i18n';
import { UI_LOCALE_MESSAGES } from '@/i18n/ui-locale-static';
// S-windows-21: brand-posture + register census over the windows-own catalogs
// (direct module imports per the overlayI18n.test.ts precedent — index.ts
// does not re-export the individual catalogs).
import { WIN_EN } from '../../src/renderer/i18n/windows-own/en';
import { WIN_ES } from '../../src/renderer/i18n/windows-own/es';
import { WIN_FR } from '../../src/renderer/i18n/windows-own/fr';
import { WIN_DE } from '../../src/renderer/i18n/windows-own/de';
import { WIN_IT } from '../../src/renderer/i18n/windows-own/it';
import { WIN_PT_BR } from '../../src/renderer/i18n/windows-own/pt_BR';
import { WIN_JA } from '../../src/renderer/i18n/windows-own/ja';
// S-windows-22: the translation seam gained a params argument (boot version
// rows now compose '{label}: {version}' templates); pinned directly.
import { setWindowLocale, tWin } from '../../src/renderer/i18n/windows-own';

describe('pickLocale priority', () => {
  it('explicit config/env override wins over the system language', () => {
    expect(pickLocale('es', 'en-US')).toBe('es');
  });

  it('system language is used when no override is set', () => {
    expect(pickLocale(null, 'fr-FR')).toBe('fr-FR');
    expect(pickLocale(undefined, 'de')).toBe('de');
  });

  it('falls back to English when neither is available', () => {
    expect(pickLocale(null, null)).toBe('en');
    expect(pickLocale()).toBe('en');
  });

  it('ignores blank/whitespace values and trims real ones', () => {
    expect(pickLocale('   ', '   ')).toBe('en');
    expect(pickLocale('  ', 'ja-JP')).toBe('ja-JP');
    expect(pickLocale(' es ', 'ja-JP')).toBe('es');
  });
});

describe('resolveLocale (environment-driven)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefers VITE_PHLIX_LOCALE over navigator.language', () => {
    vi.stubEnv('VITE_PHLIX_LOCALE', 'es-MX');
    expect(resolveLocale()).toBe('es-MX');
  });

  it('falls through to navigator.language when the env var is unset', () => {
    expect(resolveLocale()).toBe(navigator.language);
  });

  it('falls through to "en" when both are blank', () => {
    vi.stubEnv('VITE_PHLIX_LOCALE', '  ');
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('');
    expect(resolveLocale()).toBe('en');
    vi.restoreAllMocks();
  });
});

describe('messagesForLocale registry', () => {
  it('returns undefined for "en" — its override map is empty, so nothing is sent to ui', () => {
    expect(messagesForLocale('en')).toBeUndefined();
  });

  it('returns undefined for unregistered locales (English defaults render untouched)', () => {
    expect(messagesForLocale('zz')).toBeUndefined();
    expect(messagesForLocale('zz-ZZ')).toBeUndefined();
    expect(messagesForLocale('')).toBeUndefined();
  });

  it('returns the registered override map, matching exact and base language', () => {
    const overrides = { common: { close: 'ZZZ-TEST' } };
    registerLocaleOverrides('zz', overrides);

    expect(messagesForLocale('zz')).toEqual(overrides);
    expect(messagesForLocale('ZZ')).toEqual(overrides);      // case-insensitive
    expect(messagesForLocale('zz-AU')).toEqual(overrides);   // region → base
  });

  it('rejects an empty locale tag', () => {
    expect(() => registerLocaleOverrides('  ', {})).toThrow(/non-empty locale/);
  });
});

describe('vendored locale bundles are registered (feat/i18n-locales)', () => {
  const BUNDLE_TABLE = UI_LOCALE_MESSAGES as unknown as Record<string, Record<string, Record<string, string>>>;

  it('es/fr/de/it/ja resolve to their registered bundle object (identity, not a copy)', () => {
    for (const code of ['es', 'fr', 'de', 'it', 'ja'] as const) {
      expect(messagesForLocale(code) as unknown).toBe(BUNDLE_TABLE[code]);
    }
  });

  it('every pt spelling lands on the pt_BR bundle', () => {
    for (const tag of ['pt', 'pt-BR', 'pt_BR', 'pt-PT', 'PT_br']) {
      expect(messagesForLocale(tag) as unknown, tag).toBe(BUNDLE_TABLE.pt_BR);
    }
  });

  it('en still returns undefined — the byte-identical-English path is untouched', () => {
    expect(messagesForLocale('en')).toBeUndefined();
    expect(messagesForLocale('en-US')).toBeUndefined();
  });

  it('a registered bundle renders through the real seam translator', () => {
    const tr = createTranslator(messagesForLocale('ja'));
    expect(tr('common.retry')).toBe(BUNDLE_TABLE.ja.common.retry);
    expect(tr('common.retry')).not.toBe(DEFAULT_MESSAGES.common.retry);
  });
});

describe('@phlix/ui seam merge semantics (real package)', () => {
  it('createTranslator overlays the client map and keeps English defaults for the rest', () => {
    const tr = createTranslator({ common: { close: 'ZZZ-TEST' } });
    expect(tr('common.close')).toBe('ZZZ-TEST');
    expect(tr('common.retry')).toBe(DEFAULT_MESSAGES.common.retry);
    expect(tr('shell.browse')).toBe(DEFAULT_MESSAGES.shell.browse);
  });

  it('mergeMessages never returns or mutates DEFAULT_MESSAGES', () => {
    const before = DEFAULT_MESSAGES.common.close;
    const merged = mergeMessages({ common: { close: 'ZZZ-TEST' } });
    expect(merged).not.toBe(DEFAULT_MESSAGES);
    expect(merged.common.close).toBe('ZZZ-TEST');
    expect(DEFAULT_MESSAGES.common.close).toBe(before);
    expect(mergeMessages().common.close).toBe(before);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// S-windows-21 (findings phlix-windows-022 / phlix-windows-023): brand posture
// and register census over the windows-own catalogs. The ELECTED BRAND POSTURE
// is the verbatim English 'Phlix for Windows' in EVERY leaf — boot and consent
// strings included — with no localized 'for' connector ever shadowing it. The
// register law pins each locale's address form over the boot + deeplink groups
// (the nav group is SSOT-mirrored renderer card copy and stays out of scope):
//   de: Sie · es: tú · fr: vous · it: informal tu (no Lei drift) · pt_BR: você.
// The consent bodies are the exact strings shipped by the posture change, so a
// well-meaning "re-flavoring" of any of them reddens this census.
// ─────────────────────────────────────────────────────────────────────────────

type MainLocaleCatalog = Record<string, Record<string, string>>;

function flattenedWinLeaves(catalog: MainLocaleCatalog): Array<[string, string]> {
  return Object.entries(catalog).flatMap(([group, messages]) =>
    Object.entries(messages).map(([id, value]) => [`${group}.${id}`, value] as [string, string])
  );
}

/** S-windows-21: the boot + deeplink leaves only (the register-law scope). */
function consentLeaves(catalog: MainLocaleCatalog): Array<[string, string]> {
  return flattenedWinLeaves(catalog).filter(([key]) => /^(boot|deeplink)\./.test(key));
}

describe('windows-own brand posture census [S-windows-21]', () => {
  const WIN_CATALOGS: Record<string, MainLocaleCatalog> = {
    en: WIN_EN,
    es: WIN_ES,
    fr: WIN_FR,
    de: WIN_DE,
    it: WIN_IT,
    pt_BR: WIN_PT_BR,
    ja: WIN_JA
  };

  it('no leaf carries a localized brand-connector phrase', () => {
    const shadow = /Phlix (?:für|para|pour|per) Windows/;
    const offenders: string[] = [];
    for (const [locale, catalog] of Object.entries(WIN_CATALOGS)) {
      for (const [key, value] of flattenedWinLeaves(catalog)) {
        if (shadow.test(value)) offenders.push(`${locale}:${key}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every leaf mentioning Windows carries the verbatim brand', () => {
    const offenders: string[] = [];
    for (const [locale, catalog] of Object.entries(WIN_CATALOGS)) {
      for (const [key, value] of flattenedWinLeaves(catalog)) {
        if (value.includes('Windows') && !value.includes('Phlix for Windows')) offenders.push(`${locale}:${key}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('pins every boot posture string byte-for-byte', () => {
    expect(WIN_EN.boot.incompatibleIntro).toBe('This Phlix server is too old to use with this version of Phlix for Windows.');
    expect(WIN_DE.boot.incompatibleIntro).toBe('Dieser Phlix-Server ist für diese Version von Phlix for Windows zu alt.');
    expect(WIN_ES.boot.incompatibleIntro).toBe('Este servidor Phlix es demasiado antiguo para esta versión de Phlix for Windows.');
    expect(WIN_FR.boot.incompatibleIntro).toBe('Ce serveur Phlix est trop ancien pour cette version de Phlix for Windows.');
    expect(WIN_IT.boot.incompatibleIntro).toBe('Questo server Phlix è troppo vecchio per questa versione di Phlix for Windows.');
    expect(WIN_PT_BR.boot.incompatibleIntro).toBe('Este servidor Phlix é antigo demais para esta versão do Phlix for Windows.');
    expect(WIN_JA.boot.incompatibleIntro).toBe('この Phlix サーバーは、このバージョンの Phlix for Windows には古すぎます。');

    // S-windows-22 rotation (phlix-windows-024): the two version-row labels
    // became named-param templates — the renderer composes label + value from
    // ONE localized string, and the English 'unknown' sentinel got a catalog
    // key of its own. The old byte values (pre-rotation) were: 'Server reports
    // version', 'Phlix for Windows requires at least' + no unknown row.
    expect(WIN_EN.boot.reportedVersion).toBe('Server reports version: {version}');
    expect(WIN_DE.boot.reportedVersion).toBe('Der Server meldet die Version: {version}');
    expect(WIN_ES.boot.reportedVersion).toBe('El servidor informa de la versión: {version}');
    expect(WIN_FR.boot.reportedVersion).toBe('Le serveur indique la version : {version}');
    expect(WIN_IT.boot.reportedVersion).toBe('Il server riporta la versione: {version}');
    expect(WIN_PT_BR.boot.reportedVersion).toBe('O servidor informa a versão: {version}');
    expect(WIN_JA.boot.reportedVersion).toBe('サーバーが報告したバージョン: {version}');

    expect(WIN_EN.boot.requiredVersion).toBe('Phlix for Windows requires at least: {version}');
    expect(WIN_DE.boot.requiredVersion).toBe('Phlix for Windows benötigt mindestens: {version}');
    expect(WIN_ES.boot.requiredVersion).toBe('Phlix for Windows requiere como mínimo: {version}');
    expect(WIN_FR.boot.requiredVersion).toBe('Phlix for Windows nécessite au minimum : {version}');
    expect(WIN_IT.boot.requiredVersion).toBe('Phlix for Windows richiede almeno: {version}');
    expect(WIN_PT_BR.boot.requiredVersion).toBe('Phlix for Windows exige no mínimo: {version}');
    expect(WIN_JA.boot.requiredVersion).toBe('Phlix for Windows の必要最低バージョン: {version}');

    expect(WIN_EN.boot.unknownVersion).toBe('unknown');
    expect(WIN_DE.boot.unknownVersion).toBe('unbekannt');
    expect(WIN_ES.boot.unknownVersion).toBe('desconocida');
    expect(WIN_FR.boot.unknownVersion).toBe('inconnue');
    expect(WIN_IT.boot.unknownVersion).toBe('sconosciuta');
    expect(WIN_PT_BR.boot.unknownVersion).toBe('desconhecida');
    expect(WIN_JA.boot.unknownVersion).toBe('不明');

    // S-win-021 (windows-029): the modal scope restored — "may be damaged",
    // not an assertion that the installation IS damaged.
    expect(WIN_EN.boot.failMessage).toBe('The application failed to load what it needs to open. Secure storage may be unavailable, or the installation may be damaged. Trying again often helps; otherwise reinstall Phlix for Windows.');
    expect(WIN_DE.boot.failMessage).toBe('Die Anwendung konnte die zum Start benötigten Daten nicht laden. Möglicherweise ist der sichere Speicher nicht verfügbar oder die Installation beschädigt. Ein erneuter Versuch hilft oft; sonst Phlix for Windows neu installieren.');
    expect(WIN_ES.boot.failMessage).toBe('La aplicación no pudo cargar lo necesario para abrirse. Puede que el almacenamiento seguro no esté disponible o que la instalación esté dañada. Reintentar suele ayudar; si no, reinstala Phlix for Windows.');
    // S-win-021 (windows-029): the EN modal scope restored in fr too —
    // "est peut-être endommagée" (the bare "est endommagée" asserted damage).
    expect(WIN_FR.boot.failMessage).toBe('L’application n’a pas pu charger les données nécessaires à son ouverture. Le stockage sécurisé est peut-être indisponible ou l’installation est peut-être endommagée. Réessayer aide souvent ; sinon, réinstallez Phlix for Windows.');
    expect(WIN_IT.boot.failMessage).toBe('L’applicazione non è riuscita a caricare i dati necessari all’avvio. L’archivio sicuro potrebbe non essere disponibile o l’installazione danneggiata. Riprovare spesso risolve; in caso contrario reinstalla Phlix for Windows.');
    expect(WIN_PT_BR.boot.failMessage).toBe('O aplicativo não conseguiu carregar o que é necessário para abrir. O armazenamento seguro pode estar indisponível ou a instalação danificada. Tentar novamente geralmente resolve; caso contrário, reinstale o Phlix for Windows.');
    expect(WIN_JA.boot.failMessage).toBe('アプリは起動に必要なデータを読み込めませんでした。安全なストレージが利用できないか、インストールが破損している可能性があります。再度試すと解決することがあります。解決しない場合は Phlix for Windows を再インストールしてください。');
  });
});

describe('windows-own register census [S-windows-21]', () => {
  const INFORMAL_DE = /\b(?:du|dich|dir|dein|deine|deinem|deinen|deiner)\b/;
  const FORMAL_ES = /\b(?:Pida|Pidan|usted|ustedes)\b/i;
  const INFORMAL_FR = /\b(?:tu|ton|tes)\b/i;
  const FORMAL_IT = /\b(?:Ella|Clicchi|Ponga|Pregi|La Sua|la Sua|Suoi)\b/;
  const INFORMAL_PT = /\b(?:teu|tua|teus|tuas)\b/i;

  it('German boot + deeplink address the user with Sie (du-slips reddened)', () => {
    const offenders = consentLeaves(WIN_DE)
      .filter(([, value]) => INFORMAL_DE.test(value))
      .map(([key]) => key);
    expect(offenders).toEqual([]);
  });

  it('pins the German Sie consent bodies byte-for-byte', () => {
    expect(WIN_DE.deeplink.inviteBody).toBe('Einladungslinks stammen von einem Phlix-Hub. Dieses Fenster ist direkt mit Ihrem Server verbunden — öffnen Sie den Link im Browser, in dem Sie ihn erhalten haben.');
    expect(WIN_DE.deeplink.serverBody).toBe('Server-Links gehören zu einem Phlix-Hub. Dieses Fenster ist direkt mit Ihrem Server verbunden, daher gibt es hier nichts zu öffnen.');
    expect(WIN_DE.boot.incompatibleAction).toBe('Bitten Sie den Betreiber des Servers, Phlix Media Server zu aktualisieren, und klicken Sie auf "Erneut versuchen" — die Prüfung läuft sofort weiter; ein Neustart ist nicht nötig.');
  });

  it('Spanish boot + deeplink address the user with tú (usted forms reddened)', () => {
    const offenders = consentLeaves(WIN_ES)
      .filter(([, value]) => FORMAL_ES.test(value))
      .map(([key]) => key);
    expect(offenders).toEqual([]);
  });

  it('pins the Spanish tú consent bodies byte-for-byte', () => {
    expect(WIN_ES.deeplink.inviteBody).toBe('Los enlaces de invitación proceden de un Phlix Hub. Esta ventana está conectada directamente a tu servidor: abre el enlace en el navegador donde lo recibiste.');
    expect(WIN_ES.deeplink.serverBody).toBe('Los enlaces de servidor pertenecen a un Phlix Hub. Esta ventana está conectada directamente a tu servidor, así que aquí no hay nada que abrir.');
    expect(WIN_ES.boot.incompatibleAction).toBe('Pide al propietario del servidor que actualice Phlix Media Server y pulsa "Volver a intentarlo": la comprobación se repite en el sitio, sin reiniciar.');
  });

  it('French boot + deeplink address the user with vous (tu forms reddened)', () => {
    const offenders = consentLeaves(WIN_FR)
      .filter(([, value]) => INFORMAL_FR.test(value))
      .map(([key]) => key);
    expect(offenders).toEqual([]);
  });

  it('pins the French vous consent bodies byte-for-byte', () => {
    expect(WIN_FR.deeplink.inviteBody).toBe('Les liens d’invitation proviennent d’un Phlix Hub. Cette fenêtre est connectée directement à votre serveur — ouvrez le lien dans le navigateur où vous l’avez reçu.');
    expect(WIN_FR.deeplink.serverBody).toBe('Les liens de serveur appartiennent à un Phlix Hub. Cette fenêtre est connectée directement à votre serveur ; rien à ouvrir ici.');
    expect(WIN_FR.boot.incompatibleAction).toBe('Demandez au propriétaire du serveur de mettre à jour Phlix Media Server, puis cliquez sur « Réessayer » — le contrôle est relancé sur place, sans redémarrage.');
  });

  it('Italian boot + deeplink keep the informal tu register (Lei drift reddened)', () => {
    const offenders = consentLeaves(WIN_IT)
      .filter(([, value]) => FORMAL_IT.test(value))
      .map(([key]) => key);
    expect(offenders).toEqual([]);
  });

  it('pins the Italian consent bodies byte-for-byte', () => {
    expect(WIN_IT.deeplink.inviteBody).toBe('I link di invito provengono da un Phlix Hub. Questa finestra è connessa direttamente al tuo server: apri il link nel browser in cui l’hai ricevuto.');
    expect(WIN_IT.deeplink.serverBody).toBe('I link delle schede server appartengono a un Phlix Hub. Questa finestra è connessa direttamente al tuo server, quindi qui non c’è nulla da aprire.');
    expect(WIN_IT.boot.incompatibleAction).toBe('Chiedi al proprietario del server di aggiornare Phlix Media Server e premi "Riprova": il controllo viene ripetuto subito, senza riavvio.');
  });

  it('Portuguese (Brazil) boot + deeplink keep the você register (tu forms reddened)', () => {
    const offenders = consentLeaves(WIN_PT_BR)
      .filter(([, value]) => INFORMAL_PT.test(value))
      .map(([key]) => key);
    expect(offenders).toEqual([]);
  });

  it('pins the Portuguese consent bodies byte-for-byte', () => {
    expect(WIN_PT_BR.deeplink.inviteBody).toBe('Links de convite vêm de um Phlix Hub. Esta janela está conectada diretamente ao seu servidor — abra o link no navegador onde você o recebeu.');
    expect(WIN_PT_BR.deeplink.serverBody).toBe('Links de servidor pertencem a um Phlix Hub. Esta janela está conectada diretamente ao seu servidor, então não há nada para abrir aqui.');
    expect(WIN_PT_BR.boot.incompatibleAction).toBe('Peça ao proprietário do servidor para atualizar o Phlix Media Server e clique em "Tentar novamente" — a verificação é refeita na hora, sem reiniciar.');
  });
});

// ---------------------------------------------------------------------------
// S-windows-22 (phlix-windows-024): the windows-own seam grew a named-param
// interpolation (the old no-seam YAGNI law is retired) so the incompatible-
// server boot panel composes its version rows from ONE localized template and
// the 'unknown' sentinel renders in the reader's language.
// ---------------------------------------------------------------------------

describe('windows-own interpolation seam [S-windows-22]', () => {
  afterEach(() => {
    setWindowLocale('en');
  });

  it('tWin renders {version} from named params in every locale it rotates through', () => {
    expect(tWin('boot.reportedVersion', { version: '1.2.3' })).toBe('Server reports version: 1.2.3');
    expect(tWin('boot.requiredVersion', { version: '2.0.0' })).toBe('Phlix for Windows requires at least: 2.0.0');
    setWindowLocale('de');
    expect(tWin('boot.reportedVersion', { version: '1.2.3' })).toBe('Der Server meldet die Version: 1.2.3');
    expect(tWin('boot.unknownVersion')).toBe('unbekannt');
    setWindowLocale('ja');
    expect(tWin('boot.requiredVersion', { version: '2.0.0' })).toBe('Phlix for Windows の必要最低バージョン: 2.0.0');
    expect(tWin('boot.unknownVersion')).toBe('不明');
  });

  it('a missing param leaves the placeholder intact — never a silent English sentinel', () => {
    expect(tWin('boot.reportedVersion')).toBe('Server reports version: {version}');
    expect(tWin('boot.reportedVersion', { other: 'x' })).toBe('Server reports version: {version}');
  });
});
