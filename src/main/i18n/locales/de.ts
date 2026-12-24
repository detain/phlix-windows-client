/**
 * German catalog for the Electron MAIN process chrome (tray, menu, thumbar,
 * updater notifications, About dialog). Typed against `MainCatalog` — a missing
 * or extra key versus `en.ts` does not compile.
 *
 * Language decisions (flagged for review):
 * - "Sie" register, matching Windows de desktop conventions; Einstellungen /
 *   Nach Updates suchen mirror the de ui bundle + Windows shell wording.
 * - Brand kept verbatim: 'Phlix' (tray.tooltip — brand-only since
 *   M-WINDOWS-02 retired the client-as-server misname) and 'Phlix for
 *   Windows' (about.message, boot.tooOldMessage — S-windows-21 elected
 *   posture: verbatim in EVERY string, no localized 'for' connector).
 *   The server product name survives only where it actually names the
 *   server (boot.tooOldDetail).
 * - 'Pause' is the standard German media label (thumbar.pause equals the English
 *   word legitimately — pinned in the no-English-leak allow-list).
 * - Tray uses the Windows de term 'Infobereich' (system tray).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { MainCatalog } from '../index';

export const de = {
  tray: {
    show: 'Phlix anzeigen',
    playPause: 'Wiedergabe/Pause',
    stop: 'Stopp',
    minimizeToTray: 'In den Infobereich minimieren',
    quit: 'Beenden',
    tooltip: 'Phlix',
    tooltipPlaying: 'Phlix — Wiedergabe läuft'
  },
  menu: {
    file: 'Datei',
    settings: 'Einstellungen',
    playback: 'Wiedergabe',
    playPause: 'Wiedergabe/Pause',
    stop: 'Stopp',
    rewind: '5 s zurückspulen',
    fastForward: '5 s vorspulen',
    fullscreen: 'Vollbild',
    view: 'Ansicht',
    help: 'Hilfe',
    about: 'Über Phlix',
    checkForUpdates: 'Nach Updates suchen',
    installUpdate: 'Neu starten, um Phlix {version} zu installieren',
    notifications: 'Benachrichtigungen',
    keyboardShortcutsHint: 'Tastenkürzel: Leertaste, ←, → (außerhalb des Players)'
  },
  thumbar: {
    previous: '5 s zurückspulen',
    play: 'Wiedergabe',
    pause: 'Pause',
    next: '5 s vorspulen'
  },
  updater: {
    availableTitle: 'Update verfügbar',
    availableBody: 'Phlix {version} ist verfügbar. Klicken Sie zum Herunterladen.',
    availableDialogBody: 'Phlix {version} ist verfügbar.',
    downloadButton: 'Herunterladen',
    laterButton: 'Später',
    notAvailableTitle: 'Sie nutzen die neueste Version',
    notAvailableBody: 'Phlix {version} ist bereits die neueste Version.',
    checkFailedTitle: 'Update-Prüfung fehlgeschlagen',
    checkFailedBody: 'Phlix konnte derzeit nicht nach Updates suchen. Versuchen Sie es später erneut.',
    storeManagedTitle: 'Aktualisierungen werden vom Microsoft Store verwaltet',
    storeManagedBody: 'Phlix wurde über den Microsoft Store installiert, daher stellt der Store Aktualisierungen automatisch bereit. Öffnen Sie die Store-App, um nach Aktualisierungen zu suchen.',
    readyTitle: 'Update bereit',
    readyBody: 'Phlix {version} wurde heruntergeladen. Starten Sie neu, um es anzuwenden.'
  },
  about: {
    title: 'Über Phlix',
    message: 'Phlix for Windows',
    detail: 'Version {version}\n\nEin kostenloser Media-Client für Ihren Phlix-Server.'
  },
  boot: {
    tooOldTitle: 'Server-Version zu alt',
    tooOldMessage: 'Der Phlix-Server, mit dem sich diese App verbunden hat, ist für diese Version von Phlix for Windows zu alt.',
    tooOldDetail: 'Server-Version: {serverVersion}\nMindestens erforderlich: {minimumVersion}\n\nBitten Sie den Betreiber des Servers, Phlix Media Server zu aktualisieren. Nach dem Update erkennt die App es beim nächsten Check von selbst — ein Neustart ist nicht nötig.',
    unknownVersion: 'unbekannt'
  },
  deeplink: {
    failedTitle: 'Link konnte nicht geöffnet werden',
    failedMessage: 'Phlix hat einen Link erhalten, der nicht geöffnet werden konnte. Prüfen Sie die Quelle und versuchen Sie es erneut.',
    confirmTitle: 'Diesen Link öffnen?',
    confirmMessage: 'Diesen Phlix-Link öffnen?',
    confirmAccept: 'Link öffnen',
    confirmReject: 'Abbrechen'
  },
  crash: {
    title: 'Etwas ist schiefgelaufen',
    message: 'Das Phlix-Fenster reagiert nicht mehr. Laden Sie neu, um die Sitzung wiederherzustellen.',
    reload: 'Fenster neu laden',
    dismiss: 'Verwerfen',
    stalledTitle: 'Fenster antwortet nicht',
    stalledBody: 'Das Phlix-Fenster reagiert nicht mehr. Wenn es sich nicht erholt, fragt Phlix nach, ob Sie es neu laden möchten.'
  },
  net: {
    tlsTitle: 'Verbindung nicht vertrauenswürdig',
    tlsBody: 'Eine sichere Verbindung zu {url} wurde abgelehnt, weil ihr Zertifikat nicht überprüft werden konnte.',
    loadTitle: 'Seite konnte nicht geladen werden',
    loadBody: 'Phlix konnte {url} nicht laden.',
    hubTitle: 'Diese Adresse ist ein Phlix-Hub',
    hubBody: 'Der Hub-Modus ist auf dem Desktop noch nicht verfügbar. Geben Sie stattdessen die Adresse Ihres Phlix-Servers ein.',
    downloadTitle: 'Download blockiert',
    downloadBody: 'Phlix hat einen Download von {url} abgebrochen, weil diese Adresse nicht zu Ihren Servern gehört.'
  },
  appError: {
    forbiddenTitle: 'Zugriff nicht erlaubt',
    forbiddenDetail: 'Diese Adresse liegt außerhalb der Phlix-Anwendung.',
    unavailableTitle: 'Seite nicht verfügbar',
    unavailableDetail: 'Der gebündelte Renderer konnte diese Adresse nicht bereitstellen.',
    unreadableTitle: 'Renderer nicht lesbar',
    unreadableDetail: 'Phlix konnte die installierten Oberflächendateien nicht lesen. Ein Neuladen kann helfen; andernfalls installieren Sie Phlix for Windows neu.',
    reloadLink: 'Phlix neu laden'
  },
  // S-win-022 (windows-027): foreign-document chrome label; {origin} stays
  // unlocalized (network evidence, never translated).
  chrome: {
    externalPage: 'Phlix — externe Seite: {origin}'
  }
} satisfies MainCatalog;
