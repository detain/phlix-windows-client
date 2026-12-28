/**
 * French windows-own nav catalog — labels the ui message seam cannot reach
 * (client-supplied `MenuItem.label`s handed to createPhlixApp).
 *
 * Terminology mirrors the vendored fr ui bundle where an equivalent exists:
 * shell.browse 'Parcourir', shell.explore 'Explorer', shell.watchHistory
 * 'Historique de lecture', shell.settings 'Paramètres', music.nav 'Musique';
 * search root follows common.searchPlaceholder 'Rechercher…' → 'Rechercher'.
 * 'Photos' is the standard French word too — its equality with English is
 * pinned in the no-English-leak allow-list.
 * Typography: elisions use the typographic apostrophe ’ (U+2019), matching
 * the vendored fr SSOT policy — pinned by the fr typography law in
 * tests/unit/i18nLocales.test.ts.
 *
 * Register census (S-windows-21 / phlix-windows-023): every body that
 * addresses the user keeps the declared "vous" register — no informal tu
 * forms. Brand posture (phlix-windows-022): 'Phlix for Windows' travels
 * verbatim through every boot/consent string — no localized 'for' connector.
 * Pinned by the windows-own census in tests/unit/rendererI18n.test.ts.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { WindowOwnCatalog } from './index';

export const WIN_FR = {
  nav: {
    myServers: 'Mes serveurs',
    federation: 'Fédération',
    shares: 'Partages',
    sharedWithMe: 'Partagé avec moi',
    inviteLinks: 'Liens d’invitation',
    history: 'Historique de lecture',
    explore: 'Explorer',
    recommendations: 'Pour vous',
    syncPlay: 'SyncPlay',
    admin: 'Administration',
    browse: 'Parcourir',
    music: 'Musique',
    books: 'Livres',
    audiobooks: 'Livres audio',
    photos: 'Photos',
    search: 'Rechercher',
    settings: 'Paramètres'
  },
  boot: {
    incompatibleTitle: 'Serveur Phlix trop ancien',
    incompatibleIntro: 'Ce serveur Phlix est trop ancien pour cette version de Phlix for Windows.',
    reportedVersion: 'Le serveur indique la version : {version}',
    requiredVersion: 'Phlix for Windows nécessite au minimum : {version}',
    unknownVersion: 'inconnue',
    incompatibleAction: 'Demandez au propriétaire du serveur de mettre à jour Phlix Media Server, puis cliquez sur « Réessayer » — le contrôle est relancé sur place, sans redémarrage.',
    incompatibleRetry: 'Réessayer'
,
    incompatibleChange: 'Utiliser un autre serveur',
    failTitle: "Phlix n’a pas pu démarrer",
    failMessage: "L’application n’a pas pu charger les données nécessaires à son ouverture. Le stockage sécurisé est peut-être indisponible ou l’installation est peut-être endommagée. Réessayer aide souvent ; sinon, réinstallez Phlix for Windows.",
    failRetry: 'Réessayer',
    checking: 'Vérification…',
    checkingServer: 'Vérification du serveur…',
    // S-win-022 (windows-026): the plaintext-custody disclosure bar + its
    // Dismiss control, handed to mountPlaintextCustodyNotice by boot().
    custodyNotice: 'Le stockage des identifiants par le système est indisponible — les sessions enregistrées sont conservées non chiffrées sur cet ordinateur.',
    // S-win-028 (windows-069): seal-REFUSAL disclosure — see en.ts law note.
    sealRefusalNotice: 'La session n’a pas pu être enregistrée en toute sécurité sur cet appareil — elle ne survivra pas à un redémarrage.',
    // S-win-027 (windows-036): divulgation du cleartext en transit — voir la note de loi dans en.ts.
    cleartextNotice: 'Ce serveur est atteint via une connexion non chiffrée — les jetons de connexion et les médias transitent en clair',
    custodyDismiss: 'Ignorer',
    // S-win-043 (windows-075): GPU escape-hatch dialog labels (see en.ts).
    gpuHatchTitle: 'Accélération matérielle',
    gpuHatchToggle: 'Désactivez l’accélération matérielle — prendra effet au prochain démarrage de Phlix',
    gpuHatchClose: 'Fermer'
  },
  // M-WINDOWS-11: player-overlay labels (see en.ts law note; values are
  // this locale's translations of the shipped literals).
  deeplink: {
    hubOnlyTitle: 'Ce lien appartient à un Phlix Hub',
    inviteBody: 'Les liens d’invitation proviennent d’un Phlix Hub. Cette fenêtre est connectée directement à votre serveur — ouvrez le lien dans le navigateur où vous l’avez reçu.',
    serverBody: 'Les liens de serveur appartiennent à un Phlix Hub. Cette fenêtre est connectée directement à votre serveur ; rien à ouvrir ici.'
  },
  overlay: {
    sleepTimer: 'Minuteur de sommeil',
    cancelSleepTimer: 'Annuler le minuteur de sommeil',
    expiredNotice: 'Minuteur de sommeil expiré — lecture arrêtée',
    menuHeading: 'Minuteur de sommeil',
    cancelMenuItem: 'Annuler le minuteur',
    presetMinutes: '{value} min',
    presetHour: '{value} h',
    presetHours: '{value} h',
    enterPip: 'Activer le picture-in-picture',
    exitPip: 'Quitter le picture-in-picture',
    titlePip: 'Picture-in-picture',
    titlePipExit: 'Quitter le PiP',
    pipFailed: 'Impossible de lancer l’image dans l’image'
  }
} satisfies WindowOwnCatalog;
