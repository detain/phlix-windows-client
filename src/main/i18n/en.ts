/**
 * English catalog for every user-facing string the Electron MAIN process renders.
 *
 * These strings (tray menu, app menu, taskbar thumbar tooltips, updater
 * notifications, About dialog) live in the main process and can therefore never
 * flow through `@phlix/ui`'s renderer-side `PhlixAppConfig.messages` seam — they
 * are extracted here instead. Every value is byte-identical to the literal that
 * was previously hardcoded in `src/main/index.ts`; `tests/unit/mainI18n.test.ts`
 * pins that contract.
 *
 * Shape mirrors `@phlix/ui`'s two-level `group.key` catalog so both halves of the
 * client read the same way. `{name}` placeholders are interpolated by `t()`:
 * `t('updater.availableBody', { version: '1.2.3' })`.
 *
 * ELECTED BRAND POSTURE (phlix-windows-022, S-windows-21): the product name
 * 'Phlix for Windows' is kept verbatim in EVERY string of EVERY catalog —
 * localized boot/consent chrome included — never with a translated 'for'
 * connector. Register law (phlix-windows-023): de addresses the user as
 * "Sie", es as "tú". Both laws are pinned by the brand/register census in
 * `tests/unit/mainI18n.test.ts`.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */
export const en = {
  tray: {
    show: 'Show Phlix',
    playPause: 'Play/Pause',
    stop: 'Stop',
    minimizeToTray: 'Minimize to tray',
    quit: 'Quit',
    tooltip: 'Phlix',
    tooltipPlaying: 'Phlix — playing'
  },
  menu: {
    file: 'File',
    settings: 'Settings',
    playback: 'Playback',
    playPause: 'Play/Pause',
    stop: 'Stop',
    rewind: 'Rewind 5s',
    fastForward: 'Forward 5s',
    fullscreen: 'Fullscreen',
    view: 'View',
    help: 'Help',
    about: 'About Phlix',
    checkForUpdates: 'Check for updates',
    installUpdate: 'Restart to install Phlix {version}',
    notifications: 'Notifications',
    keyboardShortcutsHint: 'Shortcuts: Space, ←, → (outside the player)'
  },
  thumbar: {
    previous: 'Rewind 5s',
    play: 'Play',
    pause: 'Pause',
    next: 'Forward 5s'
  },
  updater: {
    availableTitle: 'Update Available',
    availableBody: 'Phlix {version} is available. Click to download.',
    availableDialogBody: 'Phlix {version} is available.',
    downloadButton: 'Download',
    laterButton: 'Later',
    notAvailableTitle: "You're on the latest version",
    notAvailableBody: 'Phlix {version} is already the latest version.',
    // R-WINDOWS-09 additions (born in the catalog, M-WINDOWS-12 precedent):
    // the visible answer a manual check earns from a non-offline failure.
    checkFailedTitle: 'Update Check Failed',
    checkFailedBody: 'Phlix could not check for updates right now. Try again later.',
    // windows-001 (S-win-001) additions (born in the catalog, M-WINDOWS-12
    // precedent): the honest answer under MSIX package identity — the Store
    // owns updates there and the GitHub-feed updater never runs.
    storeManagedTitle: 'Updates are managed by the Microsoft Store',
    storeManagedBody: 'Phlix was installed from the Microsoft Store, so the Store delivers updates automatically. Open the Store app to check for updates.',
    readyTitle: 'Update Ready',
    readyBody: 'Phlix {version} has been downloaded. Restart to apply.'
  },
  about: {
    title: 'About Phlix',
    message: 'Phlix for Windows',
    detail: 'Version {version}\n\nA free media client for your Phlix server.'
  },
  boot: {
    tooOldTitle: 'Server Version Too Old',
    tooOldMessage: 'The Phlix server this app connected to is too old for this version of Phlix for Windows.',
    tooOldDetail: 'Server version: {serverVersion}\nMinimum required: {minimumVersion}\n\nAsk the server owner to update Phlix Media Server. After the update, this app detects it on its next check — no restart needed.',
    // S-windows-22 (phlix-windows-024): the version sentinel shown when the
    // server reports nothing — was a hardcoded English 'unknown'.
    unknownVersion: 'unknown'
  },
  deeplink: {
    failedTitle: 'Could Not Open Link',
    failedMessage: 'Phlix received a link it could not open. Check where you got it and try again.',
    // windows__gameux 1[m] (MW-086): the confirm-before-consume question must
    // not wear the failure title — a parsed-but-not-yet-approved link is a
    // consent question, not a "Could Not Open Link" error. failedTitle stays
    // exclusive to showDeepLinkRejectedDialog.
    // S-windows-23 (phlix-windows-071): ONE VERB PER INTENT — the consent
    // trio asks to OPEN, so every seat (title/message/accept) carries the
    // open verb in every locale; the "Follow" drift made the accept button
    // contradict its own question. Pinned by i18nConsistency.test.mjs.
    confirmTitle: 'Open this link?',
    confirmMessage: 'Open this Phlix link?',
    confirmAccept: 'Open link',
    confirmReject: 'Cancel'
  },
  crash: {
    title: 'Something went wrong',
    message: 'The Phlix window stopped responding. Reload to recover your session.',
    reload: 'Reload window',
    dismiss: 'Dismiss',
    // windows-013 (S-win-016) additions (born in the catalog, M-WINDOWS-12
    // precedent): the immediate notice for a hung renderer. The timed reload
    // prompt itself rides the crash.* dialog keys above.
    stalledTitle: 'Window not responding',
    stalledBody: 'The Phlix window has stopped responding. If it does not recover, Phlix will ask you whether to reload it.'
  },
  net: {
    tlsTitle: 'Connection not trusted',
    tlsBody: 'A secure connection to {url} was rejected because its certificate could not be verified.',
    loadTitle: 'Page failed to load',
    loadBody: 'Phlix could not load {url}.',
    hubTitle: 'This address is a Phlix Hub',
    hubBody: 'Desktop hub mode is not available yet — enter the address of your Phlix server instead.',
    // windows-070 (S-win-023) addition (born in the catalog, M-WINDOWS-12
    // precedent): the m14 default-deny law keeps cancelling untrusted-origin
    // downloads, but the cancel was log-only — the click looked dead. {url}
    // carries only the scheme+host summary; the redaction law binds the CALLER.
    downloadTitle: 'Download blocked',
    downloadBody: 'Phlix cancelled a download from {url} because that address is not one of your servers.'
  },
  // S-windows-22 (phlix-windows-025): the app:// error documents — EN values
  // byte-identical to the literals they replace (the extraction law the
  // mainI18n table pins). Titles/detail/CTA render through the catalog.
  appError: {
    forbiddenTitle: 'Not allowed',
    forbiddenDetail: 'This address is outside the Phlix application.',
    unavailableTitle: 'Page unavailable',
    unavailableDetail: 'The packaged renderer could not supply this address.',
    unreadableTitle: 'Renderer unreadable',
    unreadableDetail: 'Phlix could not read its installed interface files. Reloading may help; otherwise reinstall.',
    reloadLink: 'Reload Phlix'
  },
  // S-win-022 (windows-027): the foreign-document chrome label — a deliberate
  // trust-boundary signal that was hardcoded English while every sibling
  // security surface was catalog-localized. EN value is byte-identical to the
  // template literal it replaces in src/main/index.ts (foreignChromeTitle);
  // {origin} is the parsed origin and stays UNLOCALIZED by law — it is network
  // evidence shown verbatim, never a string to translate.
  chrome: {
    externalPage: 'Phlix — external page: {origin}'
  }
} as const;
