/**
 * English catalog for user-facing chrome the `@phlix/ui` message seam cannot
 * reach from this client: the top-bar nav labels Windows supplies to
 * `createPhlixApp({ menu })` (`buildMenu()` in src/renderer/main.ts).
 *
 * Every value is BYTE-IDENTICAL to the literal hardcoded in buildMenu() before
 * this catalog existed (R-review fix F2, feat/i18n-locales);
 * tests/unit/i18nLocales.test.ts pins that contract via buildMenu() itself.
 *
 * Shape mirrors the estate two-level `group.key` catalog (ui seam + main
 * process read the same way). The nav labels are static, but the boot panel
 * composes its version rows through the `{version}` named parameter
 * (S-windows-22, phlix-windows-024 — retired the old "no interpolation seam
 * (YAGNI)" posture; the accessor now mirrors main-process `t()`).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */
export const WIN_EN = {
  nav: {
    myServers: 'My Servers',
    federation: 'Federation',
    shares: 'Shares',
    sharedWithMe: 'Shared with Me',
    inviteLinks: 'Invite Links',
    history: 'Watch History',
    explore: 'Explore',
    recommendations: 'Recommendations',
    syncPlay: 'SyncPlay',
    admin: 'Admin',
    browse: 'Browse',
    music: 'Music',
    books: 'Books',
    audiobooks: 'Audiobooks',
    photos: 'Photos',
    search: 'Search',
    settings: 'Settings'
  },
  // M-WINDOWS-02: the too-old-server failure screen (renderIncompatibleServerScreen
  // in src/renderer/main.ts). S-windows-22 (phlix-windows-024) retired the
  // "no interpolation seam (YAGNI)" posture: the version values now compose
  // through the {version} named parameter (same seam shape as the main-process
  // catalog), so a locale can reorder label/value freely. Rendering stays
  // textContent-only — the server-reported version is network input and is
  // never parsed as HTML.
  boot: {
    incompatibleTitle: 'Phlix server too old',
    incompatibleIntro: 'This Phlix server is too old to use with this version of Phlix for Windows.',
    reportedVersion: 'Server reports version: {version}',
    requiredVersion: 'Phlix for Windows requires at least: {version}',
    // S-windows-22 (phlix-windows-024): the sentinel rendered when the server
    // reports no version at all — was a hardcoded English 'unknown' spliced
    // into a localized row.
    unknownVersion: 'unknown',
    incompatibleAction: 'Ask the server owner to update Phlix Media Server, then press "Try again" — the check re-runs in place, no restart needed.',
    incompatibleRetry: 'Try again',
    // MW-119: escape hatch on the too-old screen — clears the stored server URL
    // so the next boot lands on the Connect screen instead of the locked server.
    incompatibleChange: 'Use a different server',
    failTitle: 'Phlix could not start',
    failMessage: 'The application failed to load what it needs to open. Secure storage may be unavailable, or the installation may be damaged. Trying again often helps; otherwise reinstall Phlix for Windows.',
    failRetry: 'Try again',
    checking: 'Checking…',
    // S-win-014 (windows-012): the boot shell's pre-verdict status line —
    // visible prose (unlike the pre-JS splash), rendered before the version
    // gate resolves.
    checkingServer: 'Checking server…',
    // S-win-022 (windows-026) additions (EN byte-identical to the literals
    // they replace in bootScreenStyle.ts — the same extraction law binds
    // every catalog here): the plaintext-custody disclosure bar and its
    // Dismiss control. bootScreenStyle's module contract admits only fixed
    // literals and CALLER-HANDED catalog labels, so boot() reads these two
    // through tWin() and hands them to mountPlaintextCustodyNotice.
    custodyNotice: 'OS credential storage unavailable — saved sign-ins are stored unencrypted on this machine',
    // S-win-028 (windows-069): the seal-REFUSAL disclosure — custody is live
    // but main refused to seal this session's rows, so it survives in renderer
    // memory only. Same bar as custodyNotice (one id, never stacked); the
    // wording differs because the cause differs: nothing is stored unencrypted
    // on disk here — the session simply is not persisted at all.
    sealRefusalNotice: 'Sign-in could not be saved securely on this device — this session will not survive a restart',
    // S-win-027 (windows-036): the cleartext-in-transit disclosure — the API
    // base this boot pairs with is http:, so tokens and media cross the wire
    // unencrypted. Same bar family as the custody disclosures (idempotent by
    // its OWN id, Dismiss label shared), but it names the risk in transit
    // rather than at rest — the asymmetry the finding caught.
    cleartextNotice: 'This server is reached over an unencrypted connection — sign-in tokens and media travel in clear text',
    custodyDismiss: 'Dismiss',
    // S-win-043 (windows-075): the GPU escape-hatch dialog mounted from the
    // boot-failure panel — the first user-facing producer of the
    // disableHardwareAcceleration preference. Labels are handed to
    // mountGpuEscapeHatch (the bootScreenStyle contract: the module owns no
    // prose of its own, chrome is fixed).
    gpuHatchTitle: 'Hardware acceleration',
    gpuHatchToggle: 'Disable hardware acceleration — takes effect the next time Phlix starts',
    gpuHatchClose: 'Close'
  },
  // M-WINDOWS-11 (review windows__casualgamer m11): the player-overlay surface
  // (SleepTimer + PiPButton) shipped hardcoded English while everything else
  // localized. EN values are byte-identical to the pre-extraction literals —
  // same law as every other catalog here. The overlay is a DYNAMIC import of
  // main.ts (same module instance), so the shell’s boot-time locale pin
  // governs its tWin() reads. S-windows-23 (phlix-windows-071): unit
  // composition is CATALOG-OWNED — the preset labels interpolate {value}
  // (locale decides spacing: en '{value} min', ja '{value}分' no space) and
  // the component passes an Intl.NumberFormat-LOCALIZED decimal string, so de
  // reads '1,5 Std.'. Code never concatenates value+unit. Pinned by
  // tests/unit/i18nConsistency.test.mjs.
  deeplink: {
    hubOnlyTitle: 'This link belongs to a Phlix Hub',
    inviteBody: 'Invite links come from a Phlix Hub. This window is connected directly to your server — open the link in the browser where you received it.',
    serverBody: 'Server-card links belong to a Phlix Hub. This window is connected directly to your server, so there is nothing to open here.'
  },
  overlay: {
    sleepTimer: 'Sleep timer',
    cancelSleepTimer: 'Cancel sleep timer',
    expiredNotice: 'Sleep timer expired — playback stopped',
    // S-win-021 (windows-057): heading casing unified on the sentence-case
    // 'Sleep timer' used by sleepTimer/expiredNotice (Windows HIG sentence
    // case); the pre-i18n literal was title-case 'Sleep Timer'.
    menuHeading: 'Sleep timer',
    cancelMenuItem: 'Cancel timer',
    presetMinutes: '{value} min',
    presetHour: '{value} hr',
    presetHours: '{value} hrs',
    enterPip: 'Enter picture-in-picture',
    exitPip: 'Exit picture-in-picture',
    titlePip: 'Picture-in-Picture',
    titlePipExit: 'Exit PiP',
    // S-win-011 (windows-068): a PiP request the browser rejected used to print
    // only a log line the user never sees. New copy — no pre-i18n literal.
    pipFailed: 'Picture-in-picture could not start'
  }
} as const;
