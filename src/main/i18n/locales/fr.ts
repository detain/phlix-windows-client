/**
 * French catalog for the Electron MAIN process chrome (tray, menu, thumbar,
 * updater notifications, About dialog). Typed against `MainCatalog` — a missing
 * or extra key versus `en.ts` does not compile.
 *
 * Language decisions (flagged for review):
 * - "vous" register, matching the fr ui bundle's voice; Paramètres = settings
 *   term from the SSOT bundle.
 * - Brand kept verbatim: 'Phlix' (tray.tooltip — brand-only since
 *   M-WINDOWS-02 retired the client-as-server misname) and 'Phlix for
 *   Windows' (about.message, boot.tooOldMessage — S-windows-21 elected
 *   posture: verbatim in EVERY string, no localized 'for' connector).
 *   The server product name survives only where it actually names the
 *   server (boot.tooOldDetail).
 * - 'Pause' is the standard French media label (thumbar.pause equals the English
 *   word legitimately — pinned in the no-English-leak allow-list).
 * - Thumbar seconds use fr typography '5 s' (space before unit).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { MainCatalog } from '../index';

export const fr = {
  tray: {
    show: 'Afficher Phlix',
    playPause: 'Lecture/Pause',
    stop: 'Arrêter',
    minimizeToTray: 'Réduire dans la zone de notification',
    quit: 'Quitter',
    tooltip: 'Phlix',
    tooltipPlaying: 'Phlix — lecture en cours'
  },
  menu: {
    file: 'Fichier',
    settings: 'Paramètres',
    playback: 'Lecture',
    playPause: 'Lecture/Pause',
    stop: 'Arrêter',
    rewind: 'Retour 5 s',
    fastForward: 'Avance 5 s',
    fullscreen: 'Plein écran',
    view: 'Affichage',
    help: 'Aide',
    about: 'À propos de Phlix',
    checkForUpdates: 'Rechercher des mises à jour',
    installUpdate: 'Redémarrer pour installer Phlix {version}',
    notifications: 'Notifications',
    keyboardShortcutsHint: 'Raccourcis : Espace, ←, → (hors du lecteur)'
  },
  thumbar: {
    previous: 'Retour 5 s',
    play: 'Lecture',
    pause: 'Pause',
    next: 'Avance 5 s'
  },
  updater: {
    availableTitle: 'Mise à jour disponible',
    availableBody: 'Phlix {version} est disponible. Cliquez pour télécharger.',
    availableDialogBody: 'Phlix {version} est disponible.',
    downloadButton: 'Télécharger',
    laterButton: 'Plus tard',
    notAvailableTitle: 'Vous utilisez la dernière version',
    notAvailableBody: 'Phlix {version} est déjà la dernière version.',
    checkFailedTitle: 'Échec de la vérification des mises à jour',
    checkFailedBody: 'La vérification des mises à jour a échoué. Réessayez plus tard.',
    storeManagedTitle: 'Les mises à jour sont gérées par le Microsoft Store',
    storeManagedBody: 'Phlix a été installé depuis le Microsoft Store, donc la boutique livre les mises à jour automatiquement. Ouvrez l’application de la boutique pour vérifier les mises à jour.',
    readyTitle: 'Mise à jour prête',
    readyBody: 'Phlix {version} a été téléchargée. Redémarrez pour appliquer.'
  },
  about: {
    title: 'À propos de Phlix',
    message: 'Phlix for Windows',
    detail: 'Version {version}\n\nUn client multimédia gratuit pour votre serveur Phlix.'
  },
  boot: {
    tooOldTitle: 'Version du serveur trop ancienne',
    tooOldMessage: 'Le serveur Phlix auquel cette application s’est connectée est trop ancien pour cette version de Phlix for Windows.',
    tooOldDetail: 'Version du serveur : {serverVersion}\nMinimum requis : {minimumVersion}\n\nDemandez au propriétaire du serveur de mettre à jour Phlix Media Server. Une fois la mise à jour faite, l’application la détecte au prochain contrôle, sans redémarrage.',
    unknownVersion: 'inconnue'
  },
  deeplink: {
    failedTitle: 'Impossible d’ouvrir le lien',
    failedMessage: 'Phlix a reçu un lien qu’il n’a pas pu ouvrir. Vérifiez son origine et réessayez.',
    confirmTitle: 'Ouvrir ce lien ?',
    confirmMessage: 'Ouvrir ce lien Phlix ?',
    confirmAccept: 'Ouvrir le lien',
    confirmReject: 'Annuler'
  },
  crash: {
    title: 'Un problème est survenu',
    message: 'La fenêtre Phlix a cessé de répondre. Rechargez pour reprendre votre session.',
    reload: 'Recharger la fenêtre',
    dismiss: 'Ignorer',
    stalledTitle: 'La fenêtre ne répond pas',
    stalledBody: 'La fenêtre Phlix a cessé de répondre. Si elle ne se rétablit pas, Phlix vous demandera s’il faut la recharger.'
  },
  net: {
    tlsTitle: 'Connexion non fiable',
    tlsBody: "Une connexion sécurisée vers {url} a été rejetée, car son certificat n’a pas pu être vérifié.",
    loadTitle: 'Échec du chargement de la page',
    loadBody: "Phlix n’a pas pu charger {url}.",
    hubTitle: "Cette adresse est un Phlix Hub",
    hubBody: "Le mode hub n’est pas encore disponible sur ordinateur. Saisissez plutôt l’adresse de votre serveur Phlix.",
    downloadTitle: 'Téléchargement bloqué',
    downloadBody: 'Phlix a annulé un téléchargement depuis {url}, car cette adresse n’appartient pas à vos serveurs.'
  },
  appError: {
    forbiddenTitle: 'Accès non autorisé',
    forbiddenDetail: "Cette adresse est en dehors du périmètre de l’application Phlix.",
    unavailableTitle: 'Page indisponible',
    unavailableDetail: "Le moteur de rendu intégré n’a pas pu fournir cette adresse.",
    unreadableTitle: 'Moteur de rendu illisible',
    unreadableDetail: "Phlix n’a pas pu lire les fichiers d’interface installés. Un rechargement peut aider ; sinon, réinstallez l’application.",
    reloadLink: 'Recharger Phlix'
  },
  // S-win-022 (windows-027): foreign-document chrome label; {origin} stays
  // unlocalized (network evidence, never translated). French colon rule:
  // space before AND after the colon (' : ').
  chrome: {
    externalPage: 'Phlix — page externe : {origin}'
  }
} satisfies MainCatalog;
