/**
 * Italian catalog for the Electron MAIN process chrome (tray, menu, thumbar,
 * updater notifications, About dialog). Typed against `MainCatalog` — a missing
 * or extra key versus `en.ts` does not compile.
 *
 * Language decisions (flagged for review):
 * - Informal "tu" register matching the it ui bundle's voice; Impostazioni is
 *   the SSOT settings term.
 * - Brand kept verbatim: 'Phlix' (tray.tooltip — brand-only since
 *   M-WINDOWS-02 retired the client-as-server misname) and 'Phlix for
 *   Windows' (about.message, boot.tooOldMessage — S-windows-21 elected
 *   posture: verbatim in EVERY string, no localized 'for' connector).
 *   The server product name survives only where it actually names the
 *   server (boot.tooOldDetail).
 * - 'File' (menu) and 'Stop' (tray/menu) are standard Italian loanwords and
 *   legitimately equal their English spellings — pinned in the no-English-leak
 *   allow-list.
 * - Thumbar seconds use it typography '5 s' (space before unit).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { MainCatalog } from '../index';

export const it = {
  tray: {
    show: 'Mostra Phlix',
    playPause: 'Riproduci/Pausa',
    stop: 'Stop',
    minimizeToTray: 'Riduci a icona nell’area di notifica',
    quit: 'Esci',
    tooltip: 'Phlix',
    tooltipPlaying: 'Phlix — riproduzione in corso'
  },
  menu: {
    file: 'File',
    settings: 'Impostazioni',
    playback: 'Riproduzione',
    playPause: 'Riproduci/Pausa',
    stop: 'Stop',
    rewind: 'Riavvolgi 5 s',
    fastForward: 'Avanza 5 s',
    fullscreen: 'Schermo intero',
    view: 'Visualizza',
    help: 'Guida',
    about: 'Informazioni su Phlix',
    checkForUpdates: 'Controlla aggiornamenti',
    installUpdate: 'Riavvia per installare Phlix {version}',
    notifications: 'Notifiche',
    keyboardShortcutsHint: 'Scorciatoie: Spazio, ←, → (fuori dal player)'
  },
  thumbar: {
    previous: 'Riavvolgi 5 s',
    play: 'Riproduci',
    pause: 'Pausa',
    next: 'Avanza 5 s'
  },
  updater: {
    availableTitle: 'Aggiornamento disponibile',
    availableBody: 'Phlix {version} è disponibile. Fai clic per scaricare.',
    availableDialogBody: 'Phlix {version} è disponibile.',
    downloadButton: 'Scarica',
    laterButton: 'Più tardi',
    notAvailableTitle: 'Stai usando la versione più recente',
    notAvailableBody: 'Phlix {version} è già la versione più recente.',
    checkFailedTitle: 'Controllo aggiornamenti non riuscito',
    checkFailedBody: 'Phlix non ha potuto verificare gli aggiornamenti al momento. Riprova più tardi.',
    storeManagedTitle: 'Gli aggiornamenti sono gestiti dal Microsoft Store',
    storeManagedBody: 'Phlix è stato installato dal Microsoft Store, quindi il negozio distribuisce gli aggiornamenti automaticamente. Apri l’app del negozio per controllare gli aggiornamenti.',
    readyTitle: 'Aggiornamento pronto',
    readyBody: 'Phlix {version} è stato scaricato. Riavvia per applicare.'
  },
  about: {
    title: 'Informazioni su Phlix',
    message: 'Phlix for Windows',
    detail: 'Versione {version}\n\nUn client multimedia gratuito per il tuo server Phlix.'
  },
  boot: {
    tooOldTitle: 'Versione del server troppo vecchia',
    tooOldMessage: 'Il server Phlix a cui questa app si è connessa è troppo vecchio per questa versione di Phlix for Windows.',
    tooOldDetail: 'Versione del server: {serverVersion}\nMinimo richiesto: {minimumVersion}\n\nChiedi al proprietario del server di aggiornare Phlix Media Server. Dopo l’aggiornamento, l’app lo rileva al controllo successivo, senza riavvio.',
    unknownVersion: 'sconosciuta'
  },
  deeplink: {
    failedTitle: 'Impossibile aprire il collegamento',
    failedMessage: 'Phlix ha ricevuto un collegamento che non è stato possibile aprire. Verifica la provenienza e riprova.',
    confirmTitle: 'Aprire questo link?',
    confirmMessage: 'Aprire questo link Phlix?',
    confirmAccept: 'Apri link',
    confirmReject: 'Annulla'
  },
  crash: {
    title: 'Si è verificato un problema',
    message: 'La finestra di Phlix ha smesso di rispondere. Ricarica per riprendere la sessione.',
    reload: 'Ricarica finestra',
    dismiss: 'Chiudi',
    stalledTitle: 'La finestra non risponde',
    stalledBody: 'La finestra di Phlix ha smesso di rispondere. Se non si riprende, Phlix ti chiederà se vuoi ricaricarla.'
  },
  net: {
    tlsTitle: 'Connessione non attendibile',
    tlsBody: 'Una connessione sicura a {url} è stata rifiutata perché non è stato possibile verificare il certificato.',
    loadTitle: 'Impossibile caricare la pagina',
    loadBody: 'Phlix non ha potuto caricare {url}.',
    hubTitle: "Questo indirizzo è un Phlix Hub",
    hubBody: "La modalità hub non è ancora disponibile sul desktop. Inserisci invece l’indirizzo del tuo server Phlix.",
    downloadTitle: 'Download bloccato',
    downloadBody: 'Phlix ha annullato un download da {url} perché quell’indirizzo non appartiene a nessuno dei tuoi server.'
  },
  appError: {
    forbiddenTitle: 'Accesso non consentito',
    forbiddenDetail: "Questo indirizzo è al di fuori dell’applicazione Phlix.",
    unavailableTitle: 'Pagina non disponibile',
    unavailableDetail: 'Il renderer del pacchetto non ha potuto fornire questo indirizzo.',
    unreadableTitle: 'Renderer illeggibile',
    unreadableDetail: "Phlix non ha potuto leggere i file dell’interfaccia installati. Ricaricare può aiutare; in caso contrario, reinstalla l’applicazione.",
    reloadLink: 'Ricarica Phlix'
  },
  // S-win-022 (windows-027): foreign-document chrome label; {origin} stays
  // unlocalized (network evidence, never translated).
  chrome: {
    externalPage: 'Phlix — pagina esterna: {origin}'
  }
} satisfies MainCatalog;
