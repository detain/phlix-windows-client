/**
 * German windows-own nav catalog — labels the ui message seam cannot reach
 * (client-supplied `MenuItem.label`s handed to createPhlixApp).
 *
 * Terminology mirrors the vendored de ui bundle where an equivalent exists:
 * shell.browse 'Stöbern', shell.explore 'Entdecken', shell.watchHistory
 * 'Wiedergabeverlauf', shell.settings 'Einstellungen', music.nav 'Musik';
 * search root follows common.searchPlaceholder 'Suchen…' → 'Suchen'.
 * 'Admin' is the accepted short de desktop form (Windows/de uses it too) — its
 * equality with English is pinned in the no-English-leak allow-list.
 *
 * Register census (S-windows-21 / phlix-windows-023): every body that
 * addresses the user keeps the formal "Sie" register — the deeplink consent
 * bodies included (S-windows-21 unified the du slips). Brand posture
 * (phlix-windows-022): 'Phlix for Windows' travels verbatim through every
 * boot/consent string — no localized 'for' connector. Pinned by the
 * windows-own census in tests/unit/rendererI18n.test.ts.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { WindowOwnCatalog } from './index';

export const WIN_DE = {
  nav: {
    myServers: 'Meine Server',
    federation: 'Föderation',
    shares: 'Freigaben',
    sharedWithMe: 'Mit mir geteilt',
    inviteLinks: 'Einladungslinks',
    history: 'Wiedergabeverlauf',
    explore: 'Entdecken',
    recommendations: 'Für dich',
    syncPlay: 'SyncPlay',
    admin: 'Admin',
    browse: 'Stöbern',
    music: 'Musik',
    books: 'Bücher',
    audiobooks: 'Hörbücher',
    photos: 'Fotos',
    search: 'Suchen',
    settings: 'Einstellungen'
  },
  boot: {
    incompatibleTitle: 'Phlix-Server zu alt',
    incompatibleIntro: 'Dieser Phlix-Server ist für diese Version von Phlix for Windows zu alt.',
    reportedVersion: 'Der Server meldet die Version: {version}',
    requiredVersion: 'Phlix for Windows benötigt mindestens: {version}',
    unknownVersion: 'unbekannt',
    incompatibleAction: 'Bitten Sie den Betreiber des Servers, Phlix Media Server zu aktualisieren, und klicken Sie auf "Erneut versuchen" — die Prüfung läuft sofort weiter; ein Neustart ist nicht nötig.',
    incompatibleRetry: 'Erneut versuchen'
,
    incompatibleChange: 'Anderen Server verwenden',
    failTitle: 'Phlix konnte nicht starten',
    failMessage: 'Die Anwendung konnte die zum Start benötigten Daten nicht laden. Möglicherweise ist der sichere Speicher nicht verfügbar oder die Installation beschädigt. Ein erneuter Versuch hilft oft; sonst Phlix for Windows neu installieren.',
    failRetry: 'Erneut versuchen',
    checking: 'Prüfe…',
    checkingServer: 'Server wird geprüft…',
    // S-win-022 (windows-026): the plaintext-custody disclosure bar + its
    // Dismiss control, handed to mountPlaintextCustodyNotice by boot().
    custodyNotice: 'Der Anmeldespeicher des Betriebssystems ist nicht verfügbar — gespeicherte Anmeldungen werden auf diesem Gerät unverschlüsselt gespeichert.',
    // S-win-028 (windows-069): seal-REFUSAL disclosure — see en.ts law note.
    sealRefusalNotice: 'Die Anmeldung konnte auf diesem Gerät nicht sicher gespeichert werden — diese Sitzung übersteht keinen Neustart.',
    // S-win-027 (windows-036): cleartext-in-transit disclosure — see en.ts law note.
    cleartextNotice: 'Dieser Server ist über eine unverschlüsselte Verbindung erreichbar — Anmeldetoken und Medien werden im Klartext übertragen',
    custodyDismiss: 'Verwerfen',
    // S-win-043 (windows-075): GPU escape-hatch dialog labels (see en.ts).
    gpuHatchTitle: 'Hardwarebeschleunigung',
    gpuHatchToggle: 'Hardwarebeschleunigung deaktivieren — wirksam beim nächsten Start von Phlix',
    gpuHatchClose: 'Schließen'
  },
  // M-WINDOWS-11: player-overlay labels (see en.ts law note; values are
  // this locale's translations of the shipped literals).
  deeplink: {
    hubOnlyTitle: 'Dieser Link gehört zu einem Phlix-Hub',
    inviteBody: 'Einladungslinks stammen von einem Phlix-Hub. Dieses Fenster ist direkt mit Ihrem Server verbunden — öffnen Sie den Link im Browser, in dem Sie ihn erhalten haben.',
    serverBody: 'Server-Links gehören zu einem Phlix-Hub. Dieses Fenster ist direkt mit Ihrem Server verbunden, daher gibt es hier nichts zu öffnen.'
  },
  overlay: {
    sleepTimer: 'Sleep-Timer',
    cancelSleepTimer: 'Sleep-Timer abbrechen',
    expiredNotice: 'Sleep-Timer abgelaufen — Wiedergabe gestoppt',
    menuHeading: 'Sleep-Timer',
    cancelMenuItem: 'Timer abbrechen',
    presetMinutes: '{value} min',
    presetHour: '{value} Std.',
    presetHours: '{value} Std.',
    enterPip: 'Bild-im-Bild aktivieren',
    exitPip: 'Bild-im-Bild beenden',
    titlePip: 'Bild-im-Bild',
    titlePipExit: 'PiP beenden',
    pipFailed: 'Bild-im-Bild konnte nicht gestartet werden'
  }
} satisfies WindowOwnCatalog;
