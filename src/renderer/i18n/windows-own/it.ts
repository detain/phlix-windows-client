/**
 * Italian windows-own nav catalog — labels the ui message seam cannot reach
 * (client-supplied `MenuItem.label`s handed to createPhlixApp).
 *
 * Terminology mirrors the vendored it ui bundle where an equivalent exists:
 * shell.browse 'Sfoglia', shell.explore 'Esplora', shell.watchHistory
 * 'Cronologia', shell.settings 'Impostazioni', music.nav 'Musica';
 * search root follows common.searchPlaceholder 'Cerca…' → 'Cerca'.
 * No value here equals its English counterpart — the estate brand term
 * 'SyncPlay' (nav.syncPlay) and the SI unit form '{value} min'
 * (overlay.presetMinutes) are the two allow-listed exceptions; the
 * EN-equality scan in tests/unit/i18nLocales.test.ts enforces the law
 * (S-win-021 / windows-028: the sleep-timer group unified on the native
 * 'Timer per dormire' — the loanword 'Sleep timer' was the leak).
 *
 * Register census (S-windows-21 / phlix-windows-023): every body that
 * addresses the user keeps the declared informal "tu" register — no formal
 * Lei forms. Brand posture (phlix-windows-022): 'Phlix for Windows' travels
 * verbatim through every boot/consent string — no localized 'for' connector.
 * Pinned by the windows-own census in tests/unit/rendererI18n.test.ts.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { WindowOwnCatalog } from './index';

export const WIN_IT = {
  nav: {
    myServers: 'I miei server',
    federation: 'Federazione',
    shares: 'Condivisioni',
    sharedWithMe: 'Condivisi con me',
    inviteLinks: 'Link di invito',
    history: 'Cronologia',
    explore: 'Esplora',
    recommendations: 'Per te',
    syncPlay: 'SyncPlay',
    admin: 'Amministrazione',
    browse: 'Sfoglia',
    music: 'Musica',
    books: 'Libri',
    audiobooks: 'Audiolibri',
    photos: 'Foto',
    search: 'Cerca',
    settings: 'Impostazioni'
  },
  boot: {
    incompatibleTitle: 'Server Phlix troppo vecchio',
    incompatibleIntro: 'Questo server Phlix è troppo vecchio per questa versione di Phlix for Windows.',
    reportedVersion: 'Il server riporta la versione: {version}',
    requiredVersion: 'Phlix for Windows richiede almeno: {version}',
    unknownVersion: 'sconosciuta',
    incompatibleAction: 'Chiedi al proprietario del server di aggiornare Phlix Media Server e premi "Riprova": il controllo viene ripetuto subito, senza riavvio.',
    incompatibleRetry: 'Riprova'
,
    incompatibleChange: 'Usa un altro server',
    failTitle: 'Impossibile avviare Phlix',
    failMessage: "L’applicazione non è riuscita a caricare i dati necessari all’avvio. L’archivio sicuro potrebbe non essere disponibile o l’installazione danneggiata. Riprovare spesso risolve; in caso contrario reinstalla Phlix for Windows.",
    failRetry: 'Riprova',
    checking: 'Controllo in corso…',
    checkingServer: 'Controllo del server in corso…',
    // S-win-022 (windows-026): the plaintext-custody disclosure bar + its
    // Dismiss control, handed to mountPlaintextCustodyNotice by boot().
    custodyNotice: 'L’archivio delle credenziali di sistema non è disponibile — gli accessi salvati sono memorizzati senza crittografia su questo computer.',
    // S-win-028 (windows-069): seal-REFUSAL disclosure — see en.ts law note.
    sealRefusalNotice: 'L’accesso non è stato salvato in modo sicuro su questo computer — questa sessione non sopravvivrà a un riavvio.',
    // S-win-027 (windows-036): divulgazione del testo in chiaro in transito — vedi la nota in en.ts.
    cleartextNotice: 'Questo server è raggiungibile tramite una connessione non crittografata — i token di accesso e i media vengono trasmessi in chiaro',
    custodyDismiss: 'Chiudi',
    // S-win-043 (windows-075): GPU escape-hatch dialog labels (see en.ts).
    gpuHatchTitle: 'Accelerazione hardware',
    gpuHatchToggle: 'Disattiva l’accelerazione hardware — avrà effetto al prossimo avvio di Phlix',
    gpuHatchClose: 'Chiudi'
  },
  // M-WINDOWS-11: player-overlay labels (see en.ts law note; values are
  // this locale's translations of the shipped literals).
  deeplink: {
    hubOnlyTitle: 'Questo link appartiene a un Phlix Hub',
    inviteBody: 'I link di invito provengono da un Phlix Hub. Questa finestra è connessa direttamente al tuo server: apri il link nel browser in cui l’hai ricevuto.',
    serverBody: 'I link delle schede server appartengono a un Phlix Hub. Questa finestra è connessa direttamente al tuo server, quindi qui non c’è nulla da aprire.'
  },
  overlay: {
    sleepTimer: 'Timer per dormire',
    cancelSleepTimer: 'Annulla timer per dormire',
    expiredNotice: 'Timer per dormire scaduto — riproduzione interrotta',
    menuHeading: 'Timer per dormire',
    cancelMenuItem: 'Annulla timer',
    presetMinutes: '{value} min',
    presetHour: '{value} h',
    presetHours: '{value} h',
    enterPip: 'Attiva picture-in-picture',
    exitPip: 'Esci dal picture-in-picture',
    titlePip: 'Picture-in-picture',
    titlePipExit: 'Esci dal PiP',
    pipFailed: 'Impossibile avviare la picture-in-picture'
  }
} satisfies WindowOwnCatalog;
