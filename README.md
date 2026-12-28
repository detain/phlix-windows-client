# Phlix for Windows

[![Build](https://github.com/detain/phlix-windows-client/actions/workflows/build.yml/badge.svg)](https://github.com/detain/phlix-windows-client/actions/workflows/build.yml)
[![codecov](https://codecov.io/gh/detain/phlix-windows-client/branch/master/graph/badge.svg)](https://codecov.io/gh/detain/phlix-windows-client)
![Node](https://img.shields.io/badge/node-%3E%3D24.0.0-339933?logo=node.js&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Windows%20x64%20%2B%20ARM64-0078D6?logo=windows&logoColor=white)

A native Windows desktop application for the Phlix Media Server, built with Electron, Vue 3, and TypeScript. The user interface is provided by the shared **`@phlix/ui`** Vue app; this repo is a thin Electron shell + consumer.

## Project overview

Phlix for Windows is the native desktop client for your Phlix Media Server, enabling users to browse, stream, and manage their media library with native Windows integration: system tray, media keys, and native menus. The entire renderer UI is the shared `@phlix/ui` app booted via `createPhlixApp(config)`, so screens and theming stay in sync with the other Phlix clients.

## Naming

One product, four identifiers — each with a fixed role (M-WINDOWS-48 retired the loose forms):

| Form | Where it lives | Role |
|---|---|---|
| **Phlix** | `build.productName` | the Start-menu / installed app name |
| **Phlix for Windows** | docs, About dialog | the human name for this client |
| `phlix-windows` / `phlix-windows-client` | npm package name / GitHub repo | machine identity |
| **Phlix Media Server** | server product | what this client *connects to* — never this app |

Developer-facing file headers and log lines keep the descriptive phrase "Phlix Media
Server Client for Windows" (machine-pinned by `tests/unit/copyright.test.mjs`); it reads
as "[[Phlix Media Server] Client] for Windows", and only humans should parse prose.

Informal usage: in user-facing copy, "your Phlix server" (lowercase `server`) is the sanctioned plain-language form of **Phlix Media Server**; both denote the same server product and neither ever names this app.

## Features

- **Media Library Browser** - Browse and search your media collection (provided by `@phlix/ui`)
- **Video Player** - Full-featured video playback with controls
- **System Tray Integration** - Minimize to tray with media controls
- **Native Menus** - Full application menu with keyboard shortcuts
- **Media Keys** - Thumbar buttons (Rewind / Play-Pause / Forward) and tray/menu transport entries (Play/Pause, Stop, Rewind/Forward 5s) routed into the player
- **Authentication** - Secure login with session persistence (handled by `@phlix/ui`)
- **Shared UI** - Modern Vue 3 interface from `@phlix/ui` with the Nocturne theme (deliberate default — the client does not follow the OS dark/light preference; one consistent look across every launch is the estate-wide brand posture. Change it any time in Settings, which persists to your server profile)
- **Settings Management** - Configurable preferences including minimize-to-tray behavior and a desktop-notifications toggle (View menu or tray menu)
- **Player Overlays** - The player's gear surface carries a **sleep timer** (presets 15/30/45/60/90/120 minutes; on expiry the audio fades out and playback pauses, and the countdown survives page reloads) and a **Picture-in-Picture** toggle (the playing video moves into a floating PiP window so it stays visible while you work elsewhere; the choice persists across sessions)

## Minimum server version

Phlix for Windows requires Phlix Media Server **1.1.0** or later — the first server release
where the capabilities this client drives are stable: skip-intro markers, media facets,
and schema-driven settings. (Servers ≥ 1.1.0 also expose SyncPlay group endpoints —
desktop watch parties ride them in server mode; see
[Watching with friends (SyncPlay)](#watching-with-friends-syncplay).)

## Install (end users)

Phlix for Windows is a standalone app — you do **not** need Node.js, a terminal, or any of
the build steps below. It requires **Windows 10 or 11, 64-bit** — the NSIS desktop
installer is x64-only (on Windows 11 ARM it may run under Prism emulation, but that
configuration is untested here), while the APPX sideload channel publishes both a native
x64 and a native ARM64 package. The Electron runtime underneath does not
start on Windows 7/8; check your edition in Settings → System → About before downloading. Download an installer from the releases page and run it:

**Releases:** <https://github.com/detain/phlix-windows-client/releases>

### What is published today

As of 2026-11-07 the releases page carries one rolling build: **"Latest (master)"**, rebuilt
and replaced on every **green** push to `master`. It wears a *Pre-release* label because no stable
`v*` release has been cut yet — the label does not mean "broken"; it is the current official
download. (Publishing the first stable, versioned release is a maintainer release-process
decision — see *Release process* below.)

The word "green" carries a disclosure: the republish chain is gated end-to-end — install, tests,
smoke, packaging, and the dependency audit gate (`scripts/audit-gate.mjs`) must all pass on the
push before the new build replaces the download. While any of those is red, the rolling release
**freezes at the last green build even as `master` keeps moving**. That is not hypothetical:
the last green master build for a while was `4e55fc02` (2026-10-30); from 2026-11-04 until the
audit-gate decision of 2026-11-06 two standing dev-chain advisories failed every push's audit
leg, leaving the page up to 27 commits behind `master` while these words promised per-push
rebuilds. The cure went through the gate's reviewed allow-list law rather than around it
(step 3 of *Release process* below names the two admitted advisory ids and their re-verify
date); the gate itself stays strict — an advisory outside that list still freezes the chain.

Pick the asset that fits:

| Asset | What it is | Use it if |
|-------|-----------|-----------|
| **`Phlix-Setup-1.0.0-latest.exe`** ([releases page](https://github.com/detain/phlix-windows-client/releases)) | NSIS desktop installer — per-user, no admin rights needed, lets you choose the install folder | you are almost everyone else |
| **`Phlix.1.0.0-latest.appx`** | x64 APPX package for Store/sideload distribution — built every run, with the repo's real Store tiles and a `phlix://` declaration in the package manifest. The **sideload** path is what the missing signing certificate blocks (unsigned — WIN-08; see [`docs/security-posture.md`](docs/security-posture.md)); the **Store** path is prepared but unsubmitted, and Microsoft re-signs there, so its remaining gate is the Partner Center submission itself — under the reserved package identity `PhlixDesktop` ([`docs/signing.md`](docs/signing.md)) | you know why you want this — installing an unsigned `.appx` requires a trusted certificate or Developer Mode; prefer the `.exe` otherwise |
| **`Phlix.1.0.0-latest.arm64.appx`** | native **ARM64** APPX package for Windows-on-ARM devices (S-win-033) — same tile set, same `phlix://` manifest declaration, same **unsigned** posture (WIN-08) | you are on a Windows 11 ARM machine and want the native package; the same Developer Mode / trusted-certificate caveat applies |
| **`SHA256SUMS.txt`** | SHA-256 hashes of the three installers you download | you want to verify the download (optional) |

Filenames carry the `package.json` version (currently `1.0.0`) plus a channel stamp —
rolling builds from `master` end in `-latest`, while a `v*.*.*` tag release carries the
plain versioned name — and are re-uploaded on each green master push (the gate mechanism
is disclosed above), so always take them from the release page rather than bookmarking an
old link.

**Running the installer:** double-click the downloaded `.exe` and follow the wizard — it
installs inside your Windows profile (no admin prompt; you choose the folder) and adds a
**Phlix** entry to the Start menu. The first time you run it, SmartScreen wants a word:

### First run: "Windows protected your PC"

The installers are **not code-signed** — no Authenticode certificate is provisioned for this
project yet — so SmartScreen shows a blue **"Windows protected your PC"** dialog and reports
the publisher as **Unknown**. That is the expected behavior of unsigned software, not a sign
the file is malicious, and there is no "verified publisher" here. To proceed safely:

1. Optional but recommended — verify the download. Also save `SHA256SUMS.txt` from the
   release page into the same folder, then run both lines in PowerShell from that folder:

   ```powershell
   $expected = (Select-String -Path .\SHA256SUMS.txt -Pattern 'Phlix-Setup\S*\.exe$').Line.Split(' ')[0]
   (Get-FileHash .\Phlix-Setup-1.0.0-latest.exe -Algorithm SHA256).Hash.ToLower() -eq $expected
   ```

   `True` means the bytes match. The pattern is end-anchored on `.exe` because the checksum
   file carries one line per published artifact — today the rolling build lists exactly the three
   installers, the `.exe`, the x64 `.appx` and the arm64 `.appx`; a future *versioned* release additionally hashes the
   installer's `.blockmap` (differential-update map, hashed for completeness — you never
   download it by hand). Comparing by eye instead, mind the two format quirks the
   snippet above absorbs: `Get-FileHash` prints UPPERCASE hex while `SHA256SUMS.txt` is
   lowercase — the digits must agree, not the case (that is what `.ToLower()` normalizes);
   and the installer's line in `SHA256SUMS.txt` is keyed by its staging path,
   `nsis/Phlix-Setup-1.0.0-latest.exe` — the file name itself is identical to the asset you
   downloaded (the `nsis/` prefix is the only addition).
2. In the SmartScreen dialog, click the small **"More info"** link.
3. Click **"Run anyway"**.

Once a signing certificate is provisioned this dialog will no longer appear
(see [`docs/signing.md`](docs/signing.md) for the developer-side story).

### First launch: connecting to a server

On first launch the app shows a **Connect** screen asking for your Phlix server URL —
there is no default server baked in, so type (or paste) the address of the Phlix Media
Server you use, then sign in with an account on that server.

What you type here always addresses a **direct** server. The app runs in hub mode only
when a hub config (a `hubUrl` plus a non-`direct` connection mode) already exists in the
on-disk config store — today no in-app surface writes one, so first launch is server mode
by construction (see *Hub Mode (not yet enterable)* below).

The server must be **Phlix Media Server 1.1.0 or later** (see *Minimum Server Version*
above). The app checks the server's version at every launch, and the gate is precise
about what it blocks: it stops only a server that *explicitly reports* a version below
the minimum — an older server that does not implement the version endpoint at all fails
open, booting you into a possibly-degraded app instead of showing the screen described
here. When a server is stopped, you will not be left staring at a blank window: an error
dialog names both versions, and the window shows a persistent **"Phlix server too old"**
screen with the reported and required versions and a **Try again** button. Recover by
fixing the server, then press Try again — the check re-runs in place and, once the server
passes, the app boots straight through with no quit-and-relaunch ceremony. If the verdict
is really a wrong address rather than an old server, press **Use a different server**
alongside it: the stored URL is cleared and the Connect screen reopens, so you can point
the app at another Phlix Media Server without restarting.

The same **Use a different server** button also appears on the "Phlix could not start"
screen (shown when startup itself fails), next to **Try again**, so a stale or
mistyped stored address never leaves you without a way forward.

After a successful connect, your server URL and login persist, so later launches go
directly to your library.

### Keyboard shortcuts

Two shortcuts are registered app-wide by the native menu. Everything the
Electron shell relays or the web player's own engine handles is bare-key and
document-scoped — no menu row displays a key it does not register:

| Keys | What they do | Scope |
|------|--------------|-------|
| `F11` | Toggle fullscreen | Anywhere in the app (registered menu accelerator) |
| `Ctrl` + `,` | Open Settings | Anywhere in the app (registered menu accelerator) |
| `Space`, `←`, `→` | Play/pause, seek -5 s / +5 s | Everywhere **outside** the player: the Electron shell relays these bare keys document-wide to the running playback at the same ±5 s step the player itself uses — text fields and button activation are exempt, so typing is never hijacked. Inside the player route the shared web player's own keyboard engine owns the same keys (also ±5 s), and the relay deliberately stands down there so nothing double-fires; one number, both paths. They are deliberately *not* registered as menu accelerators, and the Playback menu rows carry no hint for them. Tray/thumbar/menu **clicks** route the same ±5 s actions to the player regardless of focus. |
| `Ctrl` + `Z`/`X`/`C`/`V`, `Ctrl` + `A` | Undo, cut, copy, paste, select all | Editable text and selections (standard Windows Edit-menu roles) |

The Playback menu's transport rows display no shortcut text: a menu row that
shows a key it does not register is a promise the Electron shell breaks whenever focus
sits elsewhere. The disabled info row at the bottom of that menu names the
keys and their scope instead. `tests/unit/menuTraySurfaces.test.ts` pins both
halves of that law — the transport rows register (and display) no accelerators,
and the info row carries none either (F11's row is the one row that shows a
key and truly owns it).

### HTTPS & certificates

When your server URL is `https://`, its certificate must chain to a root the Windows
certificate store already trusts — a public CA (Let's Encrypt works fine for home
servers with LAN DNS), or your own private CA installed into the machine's trust store.
**Ad-hoc self-signed certificates are refused outright**: the app intentionally has no
accept-once prompt or certificate-pinning flow, so the connection simply fails (electron-log
records a `net::ERR_CERT_*` line) instead of training users to click past transport
security. Fix the certificate, not the client. An in-app trust/pinning ceremony is a
security-review-gated future feature, not available today.

### Getting updates

The app includes an update check (Help → *Check for updates*, plus a background check about
every 6 hours). **On a stable build it deliberately ignores pre-releases** (`allowPrerelease`
is forced `false` only when the running version is itself stable), and today only the rolling
"Latest (master)" pre-release exists. With no stable release on the feed to compare against,
the check's endpoint answers 404, which the client files as an offline-class failure — logged,
and now *answered*: a manual check that finds nothing reachable replies "could not check for
updates right now" rather than staying silent (windows-053), while the background checks stay
quiet per the no-noise doctrine. Once the first versioned stable release is published, a manual
check that finds nothing answers with a "You're on the latest version" notification, while the
background checks stay quiet. A **prerelease/beta build keeps the vendor-derived channel**
(`allowPrerelease` stays `true`), so it continues to receive prerelease updates instead of being
stranded on a dead feed (windows-054). Until stable versioned releases are published, getting a
new stable build means re-downloading the current installer from the
[releases page](https://github.com/detain/phlix-windows-client/releases)
and installing over the old one. Release notes for versioned releases appear on that same
page; the rolling build's notes name the `master` commit it was built from.

**What the flow looks like once a stable feed exists** (measured against `src/main/index.ts`):
nothing is downloaded until the user accepts the *Update Available* prompt — a toast when
notifications are on, a dialog with *Download*/*Later* when they are off (`autoDownload` is
`false`). After a download completes, the install is offered on **two independent surfaces**:
the *Update Ready* toast click, and a Help → *Restart to install Phlix {version}* menu row
that materialises for as long as a downloaded update is staged — the menu row exists
regardless of the `notificationsEnabled` pref, so opting out of notifications never strands
a staged update. An explicit install runs electron-updater's `quitAndInstall(false, false)`,
which under this app's assisted NSIS installer (`oneClick: false`) opens the installer
wizard — it is **not** a silent swap. Quitting the app first also applies a staged update:
`autoInstallOnAppQuit` is deliberately never set, and the library default (true) means the
update installs on quit.

**If an update ever breaks things.** Versioned releases are permanent and the update
feed points at exactly one version at a time; if a published build turns out to be
bad, the maintainers withdraw it (see *Bad release? Withdrawing and rolling back*
under Deployment), but clients that already installed it will **not** downgrade
themselves — the updater only ever moves forward. Recover by installing the previous
version: download its installer from the
[releases page](https://github.com/detain/phlix-windows-client/releases), install it
over the current one, and decline any "Update Available" prompt until the feed points
at a fixed version. Settings, sign-in and playback state live under `%APPDATA%\Phlix`
and survive an install-over — nothing user-visible is lost.

## Security posture

Accepted and deferred security postures (UX-only version gate, CSP breadth, updater trust, LAN http/ws, DPAPI fallback, unsigned releases / unsubmitted Store channel — WIN-08) are recorded in [`docs/security-posture.md`](docs/security-posture.md).

## Privacy & update checks

Phlix for Windows is self-hosted software: your library, accounts, and playback data
live on **your** server. The app makes exactly two kinds of network calls:

1. **Your server (or hub)** — everything you browse, stream, and manage.
2. **GitHub Releases** — the built-in updater's feed: roughly 5 seconds after every
   launch and about every 6 hours while running, electron-updater fetches the
   `latest.yml` release metadata for `detain/phlix-windows-client` from
   GitHub's release API (`api.github.com`, then the asset download host for the
   installer bytes themselves if you accept an update).

There is **no usage data, no analytics, no crash reporting** — nothing that describes
what you watch ever leaves your machine. The device id the app sends *to your server*
is a locally generated random value (`windows-<uuid>`, stored under
`%APPDATA%\Phlix`, never derived from hardware). The GitHub update check discloses
your IP address and the standard Windows User-Agent to GitHub, like any browser
request would — that is the entire phone-home. Blocking `github.com`/`api.github.com`
at the firewall is safe: update checks fail quietly in the log and everything else
keeps working. Unauthenticated GitHub API calls allow 60 requests/hour per IP; the
updater's cadence (~5 s after each launch + one request per 6 h) stays orders of
magnitude below that for any normal LAN. Hosting math for the release feed: each
versioned release permanently accumulates roughly 460 MiB of assets (the measured
`latest` build shipped a 121 MiB NSIS installer and a 171 MiB x64 APPX package; the
S-win-033 arm64 APPX adds a comparable ~170 MiB) — well
inside GitHub's per-asset limits, with no retention policy needed at this scale.

## Prerequisites

These steps are for **developers building from source**. If you just want to use Phlix, see
*Install (end users)* above. Before setting up the project, ensure you have the following installed:

- **Node.js** >=24.0.0
- **npm** 11 or later — the version Node.js 24 bundles is fine. See the install-posture
  note under *Install dependencies* below for newer npm majors (this repo resolves
  `@phlix/ui` / `@phlix/contracts` from GitHub tags, and recent npm gates those behind an allowlist).
- **Git** for version control
- **Windows 10/11** as the target platform

For development:
- **Visual Studio Code** (recommended) with extensions:
  - ESLint
  - Prettier
  - TypeScript and related tools

## Installation (from source — development)

> End users: use the *Install (end users)* section above; you do not need these steps.

1. **Clone the repository**
   ```bash
    git clone https://github.com/detain/phlix-windows-client.git
   cd phlix-windows-client
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

   > Install posture: this repo depends on `@phlix/ui` and `@phlix/contracts` resolved
   > from GitHub tags (`github:detain/...#v...`). The npm that ships with Node.js 24
   > (v11) installs them from the lockfile unchanged. **npm 12 and later gate
   > non-registry remote dependencies behind an allowlist** — if a bare install fails
   > there with an `EALLOWGIT` / `EALLOWREMOTE` refusal, grant the GitHub deps by
   > setting `allow-git=all` (and, if npm asks, `allow-remote=all`) in your npm
   > userconfig before rerunning. CI installs on the Node 24 bundled npm.

   > Behind a restrictive firewall/proxy? `npm install` downloads the prebuilt
   > Electron binary (~110 MiB) from GitHub release objects — the single longest
   > step of a source install (CI budgets ~10 min for it). Point it at a mirror
   > with `$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'`
   > (PowerShell) before installing, and give npm its proxy the usual way
   > (`npm config set proxy …` / `https-proxy`). No other build step phones home.

3. **Configure environment** (optional)

   Create a `.env` file in the root directory if you need a custom default server URL (used as the
   build-time fallback when no server URL is persisted):
   ```ini
   VITE_PHLIX_SERVER_URL=http://localhost:8096
   ```

## Configuration

The application stores configuration in the user's app data directory. The
directory is named after the running app's name — the packaged installer ships
as the product name **Phlix**, while a from-source run uses the package name
`phlix-windows`:
- **Windows (installed app)**: `%APPDATA%\Phlix`
- **Windows (running from source)**: `%APPDATA%\phlix-windows`

### Configuration options

| Setting (electron-store key) | Default | Description |
|---------|---------|-------------|
| `minimizeToTray` | `true` | Closing the window hides it to the tray instead of quitting. To bring it back: click or double-click the tray icon, use the tray menu's **Show Phlix** entry, or launch the app again — the single-instance lock routes the launch to the running window and restores it |
| `notificationsEnabled` | `true` | Gates the *spontaneous* desktop notifications the app raises (update toasts included). A **manual** check always answers: with notifications on, the reply is a toast; with them off, the reply is a modal dialog — user-initiated commands never go silent. An update that finished downloading ALSO always surfaces its install affordance in the Help menu (*Restart to install Phlix {version}*), so opting out of notifications never strands a staged update. Toggle from the **View** menu or the tray menu (the two checkboxes stay in sync); a flip takes effect immediately |
| `serverUrl` | (none) | Persisted direct media server URL (`app:get/set-server-url`) |
| `deviceId` | Auto-generated | Stable per-install device id `windows-<uuid>` (`app:get-device-id`) |

While hidden there is no taskbar button, and Windows (unlike macOS) emits no
restore event for a hidden app — the tray icon and the relaunch handoff are the
restore surfaces, and both fully restore hidden, minimized, and combined states.

### Closing the Window

Clicking **×** does not quit Phlix by default: with `minimizeToTray` on (the
default, toggleable from the **View** menu), the window hides to the tray and
the app keeps playing. Understand what that means while it is hidden: the
signed-in session stays live — the renderer, any open WebSocket connections
(syncplay rooms, hub relay) and your stored tokens keep working, and anyone
with access to your Windows session can bring the window back from the tray
and act as you. Phlix has no app-level lock screen of its own, so treat the
tray-minimized state like an unlocked laptop: **lock Windows** when you step
away, or quit properly via the tray menu's **Quit** entry (media playback and
the session both end). Turning `minimizeToTray` off in the View menu makes
**×** quit outright instead; media-key/SMTC workflows are unaffected either way.

### Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_PHLIX_SERVER_URL` | (none) | Build-time fallback is empty (user must configure a server URL at first boot) |
| `VITE_PHLIX_LOCALE` | (none) | Build-time renderer locale override — the resolved tag picks BOTH the windows-own renderer catalogs (nav/boot/deeplink/overlay — all four groups of `windows-own/en.ts`, whole-file selection) and the vendored `@phlix/ui` bundle (`resolveLocale()` in `src/renderer/i18n/index.ts`); the main-process chrome (menu/tray/thumbar) follows the OS locale via `app.getLocale()` instead — see docs/i18n.md |
| `NODE_ENV` | `development` | Runtime environment |
| `PHLIX_DISABLE_GPU` | (unset) | Set to `1` to switch off hardware acceleration at startup (`app.disableHardwareAcceleration()`) — the escape hatch for GPU-compositor crashes before the first window exists |
| `PHLIX_FORCE_PRODUCTION` | (unset) | Truthy value makes an unpackaged tree boot the production `app://` path instead of the Vite dev server — what the smoke test uses to exercise the real boot URL without a packaged installer |
| `PHLIX_PACKAGED_DIR` | (unset) | Read by the packaged-asar smoke leg only (`tests/smoke/asarBoot.spec.ts`): names an unpacked artifact directory (CI: `release/win-unpacked`) whose `resources/app.asar` the leg boots. Unset ⇒ that leg reports SKIPPED, so `npm run smoke` stays the fast dev-entry leg; use `npm run smoke:asar` to run it |

There is no environment variable for hub mode; its runtime channel (`hub:set-config`) exists in
the Electron shell but ships no caller today — see *Hub Mode (not yet enterable)* below.

## Building the app

### Development mode

Run the application in development mode with hot reload:

```bash
npm run dev
```

This starts:
- Vite dev server on `http://localhost:5173`
- Electron app pointed at the dev server. Renderer changes hot-reload via Vite;
  **main-process and preload changes do not** — `dev:electron` launches Electron
  once (`electron .`), so restart the dev command after editing `src/main/**` or
  `src/preload/**` (DEVELOPER.md's troubleshooting entry walks this through).

### Production build

**Build both renderer and main process:**
```bash
npm run build
```

**Build only the renderer (Vue app):**
```bash
npm run build:vite
```

**Build only the main process (Electron):**
```bash
npm run build:electron
```

### Packaging

Package the app for Windows distribution:

**All configured Windows targets (NSIS installer AND APPX package):**
```bash
npm run package
```

`npm run package` runs `electron-builder --win`, which builds every target configured
under `build.win.target` — the NSIS `.exe` installer (x64) and both APPX packages
(x64 + ARM64) land in `release/`. To build only the APPX package:

```bash
npm run package:store
```

For the NSIS installer alone, run the CI nsis leg's exact invocation:
`npm run build && npx electron-builder --win nsis --publish never`.

The packaged output will be in the `release/` directory.

**Store-channel posture:** the APPX package is built, and its packaging halves are real —
the repo ships the Store tile set under `build/appx/` (exact-set gated by
`scripts/check-assets.mjs`) and `build.protocols` makes the package manifest declare
`phlix://`, so the APPX has manifest-based protocol activation (NSIS installs keep the
runtime registry self-registration in `src/main/index.ts`; both arrival paths are
documented in [`docs/deep-links.md`](docs/deep-links.md)). Since S-win-033 the channel
publishes a native ARM64 package beside the x64 one (a dedicated `--arch arm64` CI leg),
and `build.appx.maxVersionTested` tracks the current shipping SDK line. The package identity is
the reserved finalPFN-safe name `PhlixDesktop` (owner decision recorded 2026-12-28; fixed at
first submission — see [`docs/signing.md`](docs/signing.md)). The Windows Store channel is
still **prepared, not submitted** — its remaining step is the Partner Center submission itself
(Microsoft re-signs there, so the missing certificate is not its blocker); the certificate is
the sole remaining blocker of the **self-signed sideload** path (WIN-08). See
[`docs/security-posture.md`](docs/security-posture.md) (WIN-08).

## Testing

### Running tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm test -- --watch

# Run tests with coverage
npm test -- --coverage
```

### Test structure

Tests live in `tests/` — run `npm test` to execute the full suite.

### Linting & Typecheck

```bash
# Run ESLint (flat config: eslint.config.mjs)
npm run lint

# Fix auto-fixable issues
npm run lint:fix

# Typecheck the renderer (Vue) and the Electron main/preload
npx vue-tsc --noEmit
npx tsc -p tsconfig.main.json --noEmit
```

## Project Structure

```
phlix-windows-client/
├── src/
│   ├── main/           # Electron main process
│   │   └── index.ts    # Main entry point, window management, IPC, tray
│   ├── preload/        # Preload script (context bridge)
│   │   └── index.ts    # Secure IPC exposure to renderer
│   └── renderer/       # Thin @phlix/ui consumer PLUS local surfaces (see UI & state)
│       ├── main.ts            # Entry: boot() → createPhlixApp() → mount → installElectronBridge; renders the too-old-server boot-failure screen (renderIncompatibleServerScreen) with Retry
│       ├── overlay.tsx        # Second Vue app entry (dynamic import from boot): mounts player overlays on #player-supplement-root
│       ├── components/        # Local player overlay components: PlayerSupplement · SleepTimer · PiPButton
│       ├── mediaSession.ts    # navigator.mediaSession / SMTC action handlers
│       ├── safeStorageTokenStore.ts # DPAPI-backed TokenStore adapter (seam shipped in the upstream v0.99.12 wave; boot() threads it since 6e0f739f, v0.99.13-pin era)
│       ├── i18n/              # windows-own catalogs (7 locales) + vendored ui locale bundles + overrides
│       ├── resolveConfig.ts   # Pure app-mode + apiBase resolution (hub vs direct server)
│       ├── electronBridge.ts  # Maps Electron media/window IPC → @phlix/ui player store + router
│       ├── index.html         # Mounts #phlix-app + #player-supplement-root
│       ├── test-setup.ts      # jsdom localStorage mock
│       ├── vite-env.d.ts
│       └── types/electron.d.ts
├── tests/
│   └── unit/           # 92 test files as of 2026-12-23 (re-measure; see DEVELOPER.md "Test structure") — founding trio: resolveConfig · electronBridge · main
├── build/              # Build resources (icons)
├── release/            # Packaged application output (gitignored)
├── package.json
├── vite.config.mts
├── vitest.config.mts
├── eslint.config.mjs
└── tsconfig.json
```

## Architecture

### Electron process model

1. **Main Process** (`src/main/index.ts`)
   - Creates BrowserWindow
   - Manages system tray and menus
   - Handles IPC from renderer (incl. `app:get-server-url`/`app:set-server-url`/`app:get-device-id`)
   - Manages app lifecycle

2. **Preload Script** (`src/preload/index.ts`)
   - Exposes safe APIs via contextBridge (incl. `getServerUrl`/`setServerUrl`/`getDeviceId`)
   - Provides IPC invoke/send methods
   - Relays media control events to the renderer

3. **Renderer Process** (`src/renderer/`)
   - A thin consumer of the shared `@phlix/ui` Vue app, booted via `createPhlixApp(config)` — plus enumerated local surfaces: player overlay components, a boot-failure screen, i18n catalogs, a DPAPI token-store adapter (see *UI & state* below)
   - Vue 3 + Pinia + vue-router (peer deps of `@phlix/ui`)
     - Pinned to `@phlix/ui` `github:detain/phlix-ui#v1.1.1` and `@phlix/contracts` `github:detain/phlix-contracts#v0.5.9`
   - Vite (`@vitejs/plugin-vue`) for development and bundling

### UI & state

All screens, theming, and application state live in the shared **`@phlix/ui`** app (Pinia stores + vue-router), and every route renders a vendored page view. Along that consumer, this repo ships its own local surfaces: player overlay components (`src/renderer/components/PlayerSupplement.tsx`, `SleepTimer.tsx`, `PiPButton.tsx`, mounted by the separate app entry `src/renderer/overlay.tsx`), a DOM-rendered boot-failure screen for too-old servers with a working Retry (`renderIncompatibleServerScreen` in `src/renderer/main.ts`), a DPAPI-backed `TokenStore` adapter wired into the ui `tokenStore` seam — auth tokens seal into `%APPDATA%` via safeStorage instead of localStorage (`src/renderer/safeStorageTokenStore.ts`), `navigator.mediaSession`/SMTC handlers (`src/renderer/mediaSession.ts`), and its own i18n catalogs (`src/renderer/i18n/` — seven windows-own locales over the vendored ui bundles). The route table, nav entries and admin gating that place the vendored pages under `/app/*` are likewise authored locally (the routes and admin gating in `buildExtraRoutes`, the nav entries in `buildMenu` — both in `main.ts`). Configuration passed to `createPhlixApp` (app-mode, `apiBase`, `deviceHeaders`, theme, branding) is resolved at boot from Electron config; device headers are built with `@phlix/contracts` `buildPhlixHeaders`. Electron tray/menu events are bridged into `@phlix/ui`'s player store and router by `src/renderer/electronBridge.ts`. Token custody here is **device-class by design, not a deferral**: the `X-Phlix-Device-Type: windows` header rides every request, and auth stays a bearer token that `boot()` seals into the DPAPI vault — sealed at rest (DPAPI); plaintext crosses only via the trusted boot-gated vault bridge, the browser-less counterpart of an httpOnly cookie. Cookie-mode auth on this estate is scoped to browser clients: Chromium does not reliably persist cookies for the private `app://` scheme across restarts, and that origin interacts badly with the server-side Origin-CSRF posture (the hub's CORS policy already names `app://-` as its own origin class). So this client does not adopt cookie custody — the vendored ui bundle's `tokenStore` bearer path is the contract (estate cookie-auth design, owner ruling D6c, 2026-11-05).

## Deployment

### GitHub Actions CI/CD

The project uses GitHub Actions for continuous integration:

- **build.yml** — the SINGLE CI gate source since S-windows-31 retired test.yml: runs every gate (lint, three-pass typecheck, matrix tests on `ubuntu-26.04`×`windows-2025` with coverage uploads on the ubuntu leg, Linux + Windows smoke, and the `scripts/audit-gate.mjs` allow-list hard gate) on every push to `master` and every PR targeting `master`; then builds NSIS + APPX (x64 + ARM64) installers on every master push (the NSIS leg boots the packaged `resources/app.asar` artifact before uploading it — S-win-036, so a packaging-only regression cannot ride the green dev-entry smoke), publishing them to the rolling `latest` prerelease, and on `v*.*.*` tags creates the versioned GitHub Release with checksum and updater-feed files attached
- **codeql.yml** - GitHub Code Scanning (`security-extended` queries) on pushes to `master` and PRs targeting `master` that touch `src/**` or `.github/workflows/codeql.yml` itself; findings land in the repo's Security tab and it gates nothing by itself

> **Note:** For local development use `npm install`; for automated CI pipelines (including the GitHub Actions workflows above) use `npm ci` — a clean, reproducible install from the lockfile. This is the same posture reconciled under *Install dependencies* above — one reconciliation, both reading paths.

### Release process

0. **Update `CHANGELOG.md` first.** It is hand-maintained (newest entries prepend
   under `## [Unreleased]`-style headers at the top; history below is verbatim and
   never rewritten — corrections ride as new entries). Move the unreleased block
   under a versioned heading as part of the version bump commit. The GitHub
   release *body* is generated automatically from merged PRs
   (`generate_release_notes: true`) and is separate from the CHANGELOG — nobody
   hand-writes it, and it is not a copy of the CHANGELOG.
1. Update version in `package.json`
2. Create git tag:
   ```bash
   git tag -a v1.0.0 -m "Release v1.0.0"
   git push origin v1.0.0
   ```
3. GitHub Actions will automatically:
   - Run ESLint, vue-tsc, tsc -p tsconfig.main.json, vitest, smoke tests (Linux + Windows), and the dependency audit allow-list gate (`scripts/audit-gate.mjs`) before packaging. The audit gate is the chain's hard stop: red, it freezes both the rolling build and any tag release (see *What is published today*). Its allow-list currently carries 27 reviewed entries, admitted in three waves — the 2026-11-06 minimatch entry GHSA-g3hv-75wg-m249, the 2026-12-08 time-drift wave (minimatch GHSA-c859-jr93-m5j4, the glob pair GHSA-qxr8-q827-836c/GHSA-c6wh-w8c3-cv3g, and the 22-id node-tar December disclosure wave GHSA-25mm…GHSA-xm6h), and the 2026-12-16 dep-wave semver entry GHSA-rfgr-cjwv-66j6 — the list's FIRST non-dev-chain admission: one of its two flagged semver@7.7.4 copies ships inside the packaged auto-updater (electron-updater and app-builder-lib both hold ~7.7.3 at their published latest, the 7.7.x line tops out at the flagged version, and npm's own fixAvailable is an electron-updater major downgrade — rejected), and the admission rests on the update-feed trust boundary: electron-updater feeds semver only version strings from this app's own HTTPS release feed, so no peer- or network-supplied input reaches a runtime semver parse and the worst case is an updater-check stall. The other 26 entries are dev-chain-only; every one carries measured no-in-range-fix evidence (surviving both `npm update` and `npm audit fix --dry-run`), an upstream-watch removal plan, and a re-verify-by date of 2027-03-08. The 2026-11-06 glob entry GHSA-3g3m-2fjr-6pw4 was retired on 2026-12-08 as dormant (GitHub re-scoped the advisory to exempt the installed 13.0.7 line), and the two founding entries were retired before it — ch52 (`http-cache-semantics`) cleared by taking 4.3.0 in-range on 2026-10-08, and hp3w (`sprintf-js`) by upstream withdrawal on 2026-10-22; all three keep must-stay-gone fail-loud tests. The semantics stay a strict subset check, not a threshold: any advisory outside the list reddens the gate
   - Build the NSIS and APPX (x64 + ARM64) packages
   - Verify the tag version matches `package.json` (drift fails the release)
   - Create the GitHub Release with the NSIS + APPX (x64 + ARM64) installers, `SHA256SUMS.txt`, and — attached verbatim, never hand-written — electron-builder's own `latest.yml` updater feed plus the installer's `.blockmap` (differential downloads)
   - Publish them **UNSIGNED**: no Authenticode certificate is provisioned for this repo yet (signing in `build.yml` is an annotated inactive sketch; `docs/signing.md` carries the status and the future path). SmartScreen reporting "Unknown Publisher" on downloaded installers is therefore the expected reality — see *First run: "Windows protected your PC"* above
4. **The repo-side procedure stops here — CI is not the release sign-off.** A
   plain `v*.*.*` tag publishes **stable** (only `-alpha`/`-beta`/`-rc` tags
   come out pre-release-flagged) and the updater feed is exactly the newest
   non-prerelease release, so the tag chain above is the moment unproven
   behavior reaches every installed client. Windows-only surfaces — the
   assisted-NSIS updater end-to-end, `phlix://` click-through, tray lifecycle,
   DPI geometry, SMTC, `powercfg` sleep-blocker leaks, real DPAPI loss/roaming,
   the SmartScreen report, renderer-death recovery, Action Center identity,
   single-instance pairs — cannot be proven by any leg above: the suite boots
   the app on headless Linux and on a CI runner where it is never installed.
   **The owner completes [`docs/release-qa.md`](docs/release-qa.md) against the
   packaged artifact on real hardware and signs it off before stable
   promotion**; until that sign-off exists the release stays
   pre-release-flagged (withdrawing a tag that published stable early is
   *Bad release?* step 1).

> **The versioned-release lane is unproven (tag census measured 2026-12-01).** The
> tag-triggered chain was repaired on 2026-10-29 (see CHANGELOG — the release job had
> two deterministically-failing steps and had never executed). It has still never
> executed: `origin` carries exactly one tag — the rolling `latest` — and no `v*.*.*`
> tag has ever been pushed. Every leg of the versioned path above is therefore
> proven-on-paper only: the tag-gated `release` job run itself, the `version-check`
> drift gate, the `latest.yml` feed attachment, and the app's update checks behaving
> against a live stable release (today they 404 quietly, exactly as *Getting updates*
> describes). The first real versioned publish will be that lane's debut end-to-end
> run.
>
> **Rehearsal is an owner release-process decision, deliberately not taken from the
> repo side.** The lane can be exercised without shipping anything anyone should
> install: point a scratch `v*.*.*` tag at a throwaway commit whose `package.json`
> carries the matching number (`version-check` fails a mismatched tag — itself one of
> the legs rehearsal proves). Number that tag **at or below the version clients
> actually run** — today `1.0.0` — and let the tag chain run end to end, then
> immediately withdraw the resulting release per *Bad release?* step 1 (pre-release
> flag). Real clients stay inert throughout: `allowPrerelease`/`autoDownload` are
> both `false` and `allowDowngrade` stays `false` (never set in this repo), so a
> scratch feed entry at or below the installed version is never accepted. An
> above-installed number voids that guarantee: between publish and withdrawal the
> boot/6 h checks raise a clickable "Update Available" prompt, and a client that
> accepts it installs the scratch build and the withdrawal strands it there
> (*Bad release?* step 4). Whether to rehearse on a scratch tag first, or to let the
> first real versioned release be the proving run, is reserved to the owner; no
> scratch tag has been pushed and none is planned here.

### Bad release? Withdrawing and rolling back

If a versioned release turns out to be broken, the goal is to stop the updater feed
from pointing at it **before** more clients download it, and to plan manual recovery
for clients that already installed it. The feed is the `latest.yml` asset attached to
the most recent **non-prerelease** GitHub release: `autoUpdater.allowPrerelease` and
`autoDownload` are both `false` (`src/main/index.ts`), so the feed never even downloads
without the user accepting the *Update Available* prompt. But an accepted update does
install: `autoInstallOnAppQuit` is deliberately never set — the library default (true)
means quitting the app installs a staged update — and the explicit install (toast click
or Help → *Restart to install Phlix {version}*) calls `quitAndInstall(false, false)`, which under
the `oneClick: false` assisted NSIS build runs the visible installer wizard, not a silent
swap. (S-windows-03 truth pass: an unaccepted download never installs behind the user's
back; once accepted, quit-time application is the shipped behaviour.)

1. **Withdraw the release from the feed.** Edit the bad release on GitHub and check
   *pre-release*. The updater skips pre-releases, so the feed rolls back to the
   previous stable release without deleting anything — reversible, and the bad
   artifacts stay downloadable for forensics. If the bad one was the **first**
   versioned release (no older stable release exists), the feed 404s instead and
   update checks fail quietly, which is the same no-op-as-today behavior the
   *Getting updates* section already describes.
2. **Prefer a hotfix over a rollback.** If a corrected build is quick, cut the next
   patch tag normally (see *Release process*): clients that never accepted the bad
   update move straight to the fix on their next check (≤ 6 h, or Help →
   *Check for updates*).
3. **Never delete an older release.** It **is** the rollback target — its asset trio
   (installer + `latest.yml` + `.blockmap`) is what the feed falls back to. Editing a
   newer release to carry an older `latest.yml` is a no-op: clients compare versions
   and `autoUpdater.allowDowngrade` defaults to `false` (deliberately never set in
   this repo), so an older feed entry is ignored.
4. **Clients already on the bad build do not self-recover.** The feed moving backward
   is invisible to them — they are on a higher version. Say so in the release notes
   or a pinned issue and point at the *Getting updates* recovery note (install the
   previous installer over it; `%APPDATA%\Phlix` survives).
5. **Re-tagging after a deleted tag recreates the same bytes** from the same commit —
   the release job builds what the tag points at. If the release must go, withdraw it
   (step 1) first, then decide about the tag; publishing a fixed version number is
   almost always the better story.

The note above applies here too: none of this has executed end-to-end yet, and the
first real bad release is the rehearsal for this section.

### Could not verify (owner Windows box)

S-windows-03 was executed on Linux. Unit pins cover the logic: the install row's
materialisation in the rebuilt Help menu (with notifications on **and** off), its click
wiring to `quitAndInstall(false, false)`, the state gating (row absent when nothing is
staged), and the opt-out silence law. What
could **not** be exercised here is the interactive UX on real Windows: the visible NSIS
assisted installer wizard the explicit install opens, and native toast rendering and
click-through. Both need an owner interactive Windows box to verify end-to-end.

### Windows installer

The build workflow produces:
- **NSIS Installer** - Traditional `.exe` installer (the recommended user-facing install; x64)
- **APPX Packages** - Sideload/Store-format packages in native x64 and ARM64; built every
  run with the repo's real
  Store tiles and a `phlix://` declaration in the package manifest, but the **self-signed
  sideload** path is unsigned — the signing certificate is its sole
  remaining blocker (unsigned — WIN-08) — while the Store path awaits the Partner Center
  submission itself (Microsoft re-signs; package identity reserved as `PhlixDesktop` — see
  [`docs/signing.md`](docs/signing.md)). See
  [`docs/security-posture.md`](docs/security-posture.md)

## Hub Mode (not yet enterable)

**Status, measured at this build:** the Electron shell ships the full hub-mode *machinery* — persisted
config IPC, the boot-time mode resolver branch, hub navigation, and hub page routes — but there
is **no in-app way to enter hub mode**: the configuration writer `hub:set-config` has zero
callers, and every desktop screen (Settings included) is the pinned `@phlix/ui` bundle, which
ships no hub-connection form and never touches `window.electronAPI`. `tests/unit/hubModeStatus.test.ts`
pins all of this. Until an upstream connection seam lands, **every launch boots server mode**.

Typing a Hub URL into the first-run Connect screen does **not** enter hub mode — the value is
persisted as a direct `serverUrl` and the app then drives server-mode endpoints against a hub
API (404s on server-only routes). The hub pages (MyServers, Server Detail, Federation,
Federation-Shares, Manage-Shares, Shared-With-Me, Invite-Links, Accept-Invite, hub-admin) are
registered by `buildMenu('hub')` / `buildExtraRoutes('hub')` and stay unreachable with the mode —
as do the `phlix://accept-invite` and `phlix://server` deep-link arms documented in
`docs/deep-links.md`, which today parse but are refused before navigation with a native
"This link belongs to a Phlix Hub" notice when notifications are on (open the invite in the
browser where it arrived; with notifications off the refusal is only logged), and
re-live with the rider.

What the machinery does once a hub config exists (unit-tested via `tests/unit/resolveConfig.test.ts`
and the status pins above):

- `hub:get-config` / `hub:set-config` (`src/main/index.ts`) read/write the persisted config:
  `hubUrl` under the M-WINDOWS-11 DPAPI custody, `activeServerId` and `connectionMode` as plain
  electron-store rows (defaults: no hub URL, mode `direct`).
- `resolveAppConfig` (`src/renderer/resolveConfig.ts`) picks the mode at boot: configured
  `hubUrl` + `connectionMode` not `direct` → hub mode against the hub URL; otherwise server
  mode (persisted server URL → build-time env fallback → empty → Connect screen).
- Hub mode swaps in the hub nav and page routes listed above, mirroring the hub's own web-ui.

**Rider:** entering hub mode needs an `@phlix/ui` connection seam (a hub/server entry form in
the shared Settings or Connect surface — this repo's thin-consumer law forbids a windows-owned
settings page). The other half of that same upstream v0.99.12 wave — the `tokenStore` seam behind
`src/renderer/safeStorageTokenStore.ts` — has since shipped and is wired (see *UI & state*); the
connection seam never landed, so hub mode stays withheld. When the tripwire pins redden because that seam shipped
or a caller landed, wire `boot()` to the existing `hubSetConfig` channel, restore the enterable
copy (Features + What works bullets, how-to steps), and retire the pins together.

## Troubleshooting

### Common issues

**App doesn't start:**
- Relaunch **Phlix** from the Start menu; if it only minimized, use the tray
  icon's **Show Phlix** entry (hover the icon — the tooltip reads "Phlix", and
  "Phlix — playing" while media is running).
- **Blank or black window on older GPU drivers:** some integrated/legacy drivers
  fail Chromium's GPU path. The recovery dialog ("Something went wrong") that
  appears on a hard failure offers **Reload window**; if the window stays blank instead,
  set the escape-hatch environment variable and relaunch:
  `setx PHLIX_DISABLE_GPU 1` in PowerShell (takes effect for apps started from
  the next sign-in onward), or launch once from a terminal with
  `$env:PHLIX_DISABLE_GPU='1'` prepended. Hardware acceleration then stays off
  for that install. The `disableHardwareAcceleration` preference in the app
  store is what that recovery path persists, and since the GPU escape-hatch
  work the **Phlix could not start** screen carries a **Hardware acceleration**
  button that writes it for you: the dialog reads back the stored value before
  it lets you touch the checkbox and confirms the write with a second read, so
  what stays on screen is what the store holds. It takes effect the next time
  Phlix starts (the acceleration is switched before the first window exists —
  that ordering is deliberate). The environment variable remains the entry
  path for the harder case: a driver bad enough to die before the renderer
  paints never shows that screen, so no in-app control can reach it.
- Read the newest file in `%APPDATA%\Phlix\logs\` — main-process failures are
  recorded there by electron-log. Since the network-diagnostics work the file
  also records TLS rejections and failed page loads as URL summaries.
- If the installation looks damaged, verify the installer against
  `SHA256SUMS.txt` (see *First run* above) and reinstall.

**App doesn't start when running from source:**
- Ensure Node.js 24+ is installed (the repo's `engines.node` requires `>=24.0.0` — see Prerequisites)
- Run `npm install` to install dependencies
- Check console for error messages

**Vite server port conflict (also from source):**
- Kill processes using port 5173
- Modify `vite.config.mts` to use a different port

**Build fails with native modules:**
- Run `npm rebuild` to rebuild native dependencies
- Ensure electron-builder is up to date

### No audio in the player

Video moving but nothing to hear? Work the list top to bottom — the first two
steps cover nearly every case, and they separate the three different mutes that
can be at play: the **player's** own mute, **Windows'** system volume, and an
autoplay rule that muted a title without asking you.

**1. Check the player's own volume and mute (app-side).**
- The control bar near the bottom-right carries the mute button and volume
  slider, next to the speed, quality and CC controls.
- While muted the slider reads `0`, but the app keeps your previous level in
  memory: unmuting restores the slider to where you left it. Dragging the
  slider down to `0` mutes the same way. The level is persisted, so the player
  opens with the volume you last chose.
- A title started without its own click on play (an advanced episode, a
  resume) can start muted when the platform's autoplay policy refuses an
  unmuted start — the mute icon then shows even though you never pressed it.
  One click on mute/unmute brings the sound back, and every new title is
  attempted with sound first before any muted fallback.

**2. Check Windows' side of the sound (system-side).**
- System volume and per-app volume live in Windows, not in Phlix. Right-click
  the taskbar speaker and open the volume mixer: Windows remembers a volume
  per application, so an old adjustment can silence Phlix alone while the rest
  of the desktop plays.
- There is deliberately **no audio-device picker inside the app** — this is a
  thin shell, and Phlix plays through whatever Windows sets as the **Default
  Output Device**. Switch the default from the taskbar speaker flyout or
  Settings → System → Sound; if a title already playing keeps talking to the
  old device, **Stop** it (Playback menu or tray) and start it again. To send
  Phlix to one device while everything else uses another, use Windows'
  per-app sound settings (Settings → System → Sound → volume mixer / app
  preferences).

**3. Multi-audio titles: pick the track.**
- Titles that carry several audio tracks (dubs, commentary) do not switch
  language by themselves. The player's control bar has a **CC** button that
  opens one popover holding both lists: pick your subtitle under *Subtitles*
  and your language under **Audio**.
- The **Audio** list only appears when tracks exist to pick. A single-track
  title shows nothing to choose, and a source whose master is genuinely
  silent shows no Audio list at all — the player cannot offer audio the file
  does not carry.

**4. Silent only on a pinned quality? That is an old-server class.**
- If **Auto** has sound but a fixed quality (especially **Original**) plays
  silent, usually on multi-audio content, the fault is the Phlix *server* you
  are connected to, not the app: older server builds cut fixed-quality streams
  without attaching the title's audio tracks. Updating the **server** to a
  current release is the real fix (this app never needs reinstalling for it).
- Until then, set quality back to **Auto** — those streams always carry audio.

**5. Retry steps, in order.**
- Pause and resume from the control bar, the **Playback** menu, the tray
  icon's transport entries, or Windows' own media keys.
- **Stop** the item (Playback menu or tray) and play it again from the start.
- If the app has failed hard, the "Something went wrong" recovery dialog's
  **Reload window** button restores the window without quitting Phlix (production
  builds have no menu reload command — that one is developer-only).
- Fully quit from the tray icon (**Quit** — closing the window usually only
  hides Phlix to the tray while media keeps playing, which is not a quit) and
  relaunch.
- Still silent? Skim the newest file in `%APPDATA%\Phlix\logs\` and try a
  different title — if other videos have sound, suspect the asset (a silent
  master or missing audio stream), not the app.

### Logs

Application logs are stored in (same packaged-vs-source naming as *Configuration*):
- **Windows (installed app)**: `%APPDATA%\Phlix\logs\`
- **Windows (running from source)**: `%APPDATA%\phlix-windows\logs\`

Use `electron-log` for runtime logging:
```typescript
import log from 'electron-log';
log.info('Application started');
```

## Uninstall & stored data

Remove it like any other app — Settings → Apps → **Phlix** → Uninstall (or the Start-menu
uninstall entry). The per-user install lives in `%LOCALAPPDATA%\Programs\Phlix` unless a
different folder was chosen at install time; no admin rights were used to install, none
are needed to remove it.

**Your settings, device id and logs deliberately survive uninstallation** — the installer
ships with electron-builder's `deleteAppDataOnUninstall` unset, so reinstalling restores
the server connection instead of wiping it. Everything the app persisted lives under
`%APPDATA%\Phlix` (see *Configuration* and *Logs*); delete that folder after uninstalling
to leave a clean machine, e.g. before handing it to someone else.

## License

MIT License - see project repository for details.

## Status

### What works

- **Electron shell** — Main/preload/renderer architecture with secure `contextBridge` IPC
- **Thin renderer + local surfaces** — Boots `@phlix/ui` via `createPhlixApp()`; ships local player overlays (SleepTimer/PiP via `overlay.tsx`), a boot-failure screen with Retry, own i18n catalogs, and a DPAPI token-store adapter WIRED into the vendored ui's `tokenStore` seam (auth tokens seal into `%APPDATA%` via safeStorage; plaintext rows fold on first launch)
- **System tray** — Minimize-to-tray, tray menu with media controls
- **Native menus** — Full File/Edit/Playback/View/Help menu bar; the registered accelerators (`F11`, `Ctrl+,`) plus native Edit roles — see *Keyboard shortcuts*
- **Media keys** — Thumbar buttons (Rewind / Play-Pause / Forward) and tray/menu transport entries (Play/Pause, Stop, Rewind/Forward 5s) routed into the player; the player's own `Space`/`←`/`→` stay focus-scoped on purpose
- **Packaging** — NSIS installer (x64) and APPX packages (x64 + ARM64) via `electron-builder`; both ship unsigned — the certificate is the sole blocker of the self-signed sideload path, while the Store channel is prepared but unsubmitted (Microsoft re-signs there; identity reserved `PhlixDesktop` — WIN-08, see `docs/security-posture.md`)
- **CI pipeline** — ESLint, vue-tsc, tsc -p tsconfig.main.json, vitest, npm audit, smoke test gate on every PR/push
- **Coverage** — The authoritative coverage gate is vitest's `lines: 85` threshold, enforced on every CI test leg — the matrix `test` job in `.github/workflows/build.yml` runs the suite exactly once per OS with `npm test -- --coverage` (windows-066: the old bare `npm test` pass plus an ubuntu-only coverage re-run doubled the suite cost and left the threshold unable to fire on Windows); Codecov/Codacy uploads run best-effort on the ubuntu leg only (their tokens are not provisioned for this repo — uploads are known to 404; see `docs/ci-baseline.md`)

### Known limitations

- App boots to Connect screen on first launch (no default server URL; user must configure a server URL)
- **Hub mode** — the shipped machinery (config IPC, resolver branch, hub nav + routes) cannot be entered today: `hub:set-config` has zero callers and the pinned `@phlix/ui` bundle ships no hub-connection form — see [Hub Mode (not yet enterable)](#hub-mode-not-yet-enterable)
- Offline Downloads have no surface in this client — the shared `@phlix/ui` bundle carries no offline/download page
- Watching with friends (SyncPlay): LIVE in server mode (nav entry + boot-derived socket hint); hub mode still has no SyncPlay entry — see [Watching with friends (SyncPlay)](#watching-with-friends-syncplay)

## Watching with friends (SyncPlay)

**Watch with friends from the desktop app, in server mode.** The `SyncPlay` page
(`/app/syncplay`) is registered by the shared @phlix/ui app, the video player carries the
SyncPlay controls (create/join room), and the top-bar nav now shows the entry. Room
listing, create and join ride ordinary REST calls to your server; playback sync runs
over the WebSocket your server exposes on port 8097.

How the desktop reaches that socket, measured against the exact shared UI bundle it
ships (`@phlix/ui` v1.1.1, see `package.json`):

- **The host-configurable seam.** The shared room socket prefers a `wsUrl` socket
  hint (upstream `phlix-ui` `94579936`, R12-02) over its legacy same-origin
  derivation. This app's boot derives the hint — `ws(s)://<your-server-host>:8097` —
  from the connected server's URL and hands it to the vendored ui before mount; changing
  the connection updates it live (the vendored ui reads it at every dial). The legacy
  same-origin path survives only as the fail-soft fallback when nothing is
  connected yet.
- **Hub mode stays withheld.** No SyncPlay nav entry there on purpose: hub rooms
  run over the :8804 relay, and the same seam would override those relay dials —
  surfacing watch parties in hub mode needs relay-aware evidence first. This is
  rider leg 4 of `M-WINDOWS-04`; until it lands, hub users can still SyncPlay from
  the web player their server serves.
- **TLS and proxies are visible now.** The Electron shell inherits the Windows system
  proxy for everything it dials itself (REST probes, the updater, and `wss://`
  :8097 sync sockets). Self-signed or corporate-intercepted certificates still
  fail closed — that is the security posture — but they no longer fail silent:
  every rejected certificate and main-frame load failure lands in
  `%APPDATA%\Phlix\logs\` as a scheme+host summary (never a path or token), a
  redacted toast names the failure class, and a boot that never loaded offers
  Reload instead of spinning forever. Fixing the certificate (or serving valid
  TLS) makes them stop; the page CSP already carries the `ws:`/`wss:` pair the
  sockets need.

The withheld-nav era this section used to document ended with the @phlix/ui
v0.99.12 re-pin (2026-11-02), which executed the **M-WINDOWS-04 rider**: seam
wired at boot, nav entry added in server mode, docs flipped in the same change.
The tripwire stands: `tests/unit/syncplayDesktopStatus.test.ts` (and the nav/reachability
pins in `main.test.ts` / `routeReachability.test.ts`) redden the moment the installed
bundle or this repo's wiring drifts from the story above, so these docs cannot silently
go stale.

## Support

For issues and feature requests, please use the GitHub issue tracker.
Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for gates,
fork-CI secret behavior, and scope boundaries.

> **Ledger ids.** Ids such as `M-WINDOWS-NN` in this README and docs point at entries in `CHANGELOG.md`; see *Ledger ids* in `CONTRIBUTING.md`.
