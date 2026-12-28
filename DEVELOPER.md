# Phlix for Windows - Developer Guide

This document provides detailed information for developers working on the Phlix for Windows desktop application.

## Architecture Overview

The Phlix for Windows app follows the standard Electron architecture with three distinct processes. The
renderer is a **thin consumer** of the shared `@phlix/ui` Vue app: every route renders a vendored page
view and all application state lives in the vendored stores. It boots `createPhlixApp(config)`, bridges
Electron events into it, and — beyond that core — ships its own local surfaces: player overlay
components, a boot-failure screen, i18n catalogs, and a DPAPI token-store adapter (see *Renderer
Process* below).

```
┌─────────────────────────────────────────────────────────┐
│                    MAIN PROCESS                         │
│  - Window management                                    │
│  - System tray                                          │
│  - Native menus                                         │
│  - IPC handlers (incl. app:get/set-server-url,          │
│    app:get-device-id, hub:get/set-config)               │
│  - App lifecycle                                        │
└─────────────────────────────────────────────────────────┘
                           │
                    contextBridge
                    (preload/index.ts)
                           │
┌─────────────────────────────────────────────────────────┐
│                   RENDERER PROCESS                      │
│  boot() (main.ts)                                       │
│    ├─ resolveAppConfig()  → app-mode + apiBase          │
│    ├─ buildPhlixHeaders()  (@phlix/contracts)           │
│    ├─ createPhlixApp(config)  (@phlix/ui: Vue 3 +       │
│    │     Pinia + vue-router — the entire UI)            │
│    ├─ app.mount('#phlix-app')                           │
│    └─ installElectronBridge(app)                        │
│         └─ Electron media/window IPC → usePlayerStore   │
│            + router                                     │
└─────────────────────────────────────────────────────────┘
```

The renderer pins `@phlix/ui` (`github:detain/phlix-ui#v1.1.1`) and `@phlix/contracts`
(`github:detain/phlix-contracts#v0.5.9`). Vue 3, Pinia, and vue-router are peer deps of `@phlix/ui`.
Vendored page views, theming, application state, and the navigation chrome come from
`@phlix/ui`; the nav entries it renders are local (the `buildMenu()` catalog in
`src/renderer/main.ts`). Alongside that consumer core the repo ships its own local
surfaces — player overlay components, a boot-failure screen, i18n catalogs,
media-session handlers, a DPAPI token-store adapter, and the local `/app/*` route
wiring (see *Renderer Process* below).

Both are pinned by GitHub tag — upstream master changes are inert until both the tag and the pin move.

### Main Process (`src/main/index.ts`)

The main process is responsible for:

1. **Window Creation and Management**
   - Creates `BrowserWindow` with security settings
   - Handles window events (ready-to-show, close, closed)
   - Manages window state (fullscreen, always-on-top)

2. **System Tray**
   - Creates tray icon with context menu
   - Provides media control shortcuts
   - Click to show/hide main window

3. **Application Menu** (`buildAppMenuTemplate()`, `src/main/index.ts` — cited by symbol: coordinates rot)
   - File menu (`t('menu.file')`): Settings row `t('menu.settings')` with accelerator `CmdOrCtrl+,` → `openSettings()`, separator, `quit` role
   - Edit menu — the native `editMenu` role (Undo/Redo, Cut/Copy/Paste/Select All; Electron renders native localized labels), added by review M5
   - Playback menu (Play/Pause, Stop, Rewind 5s, Forward 5s, Fullscreen `F11`) — `buildPlaybackMenuTemplate()`; the F11 row is the **only** fullscreen entry — M-WINDOWS-41 removed the duplicate View-submenu role row so one accelerator lives on one labeled, catalog-translated row
   - View menu: the `resetZoom`/`zoomIn`/`zoomOut` role trio + the two preference checkboxes **Minimize-to-Tray** and **Notifications**, kept in lockstep with the tray menu by `refreshShellMenus()`; the `reload`/`forceReload`/`toggleDevTools` trio is a development affordance — compiled out of the production menu (M-WINDOWS-32)
   - Help menu: About row (`t('menu.about')` → `showAbout()`) and Check-for-updates row (`t('menu.checkForUpdates')` → `autoUpdater.checkForUpdates()`)

4. **IPC Communication**
   - `get-app-path` - Returns user data directory
   - `get-version` - Returns app version
   - `set-always-on-top` - Toggle window always-on-top
   - `minimize-to-tray` - Hide window to tray
   - `hub:get-config` / `hub:set-config` - Read/write persisted Hub configuration
   - `app:get-server-url` (`store.get('serverUrl', null)`) / `app:set-server-url` (`store.set('serverUrl', url)`) - Persisted direct media server URL
   - `app:get-device-id` - Returns the persisted `deviceId`, or generates+persists `windows-<randomUUID()>` on first call

5. **Logging**
   - Uses `electron-log` for comprehensive logging
   - Logs to `%APPDATA%\phlix-windows\logs\` from a source run (the PACKAGED app logs to
     `%APPDATA%\Phlix\logs\` — app data folders key off the running app's name; see README
     *Configuration*)
   - Global exception handlers for uncaught errors

**Persisted state (electron-store, one JSON file under the app-data dir).** Every key the
main process reads or writes, measured from the code (M-WINDOWS-55):

| Store key | Written by | Meaning |
|---|---|---|
| `'serverUrl'` | `app:set-server-url` (Connect screen mirror) | direct-mode media server base URL |
| `'hubUrl'` | `hub:set-config` | hub-mode base URL |
| `'connectionMode'` | `hub:set-config` (default `'direct'`) | `'direct'` pins server mode; anything else lets a set `hubUrl` win in `resolveAppConfig` |
| `'activeServerId'` | `hub:set-config` (default `null`) | selected server inside the hub |
| `'deviceId'` | first `app:get-device-id` call | local `windows-<randomUUID()>` identity sent to your server — never hardware-derived |
| `'windowBounds'` | main-window move/resize (debounced) | geometry restored on next launch |
| `'minimizeToTray'` | tray context-menu checkbox + `tray:set-minimize-to-tray` | close-button-to-tray behavior |
| `'notificationsEnabled'` | View-menu + tray-menu checkboxes (shared builder `makeToggleMenuItem`, both surfaces rebuilt by `refreshShellMenus()` so the two checkboxes never disagree) | gates every toast this process raises — `notifyUser()` reads the store live per notification (default `true`; gate order: platform support → preference → payload caps → rate limit → show), so a flip takes effect immediately |
| `'disableHardwareAcceleration'` | GPU escape-hatch dialog on the boot-failure screen (`src/renderer/gpuEscapeHatch.ts`, S-win-043 / windows-075) writing through the `gpu:set-disable-hardware-acceleration` IPC | persisted counterpart of the `PHLIX_DISABLE_GPU=1` boot switch — read at MODULE scope before `app.whenReady()` (M-WINDOWS-15: a disable call after ready is a silent no-op on Windows), so the toggle takes effect the next launch; the dialog reads the stored value back before it enables the checkbox and confirms the write with a second read |
| `'launchBackground'` | `theme:set-launch-background` IPC (WIN-52; validated hex only) | persisted mirror of the active theme's `--bg` — seeds the next window's `backgroundColor` and the `--phlix-launch-bg` preload arg (default Nocturne when absent/invalid) |

### Preload Script (`src/preload/index.ts`)

The preload script uses `contextBridge` to expose safe APIs to the renderer. The excerpt
below is **representative, not complete** — the authoritative enumeration of every
channel and member is `docs/ipc-channels.md`; omitted from this snippet are the vault
(`vaultGet`/`vaultSet`/`vaultDelete`/`vaultIsAvailable`), deeplink, thumbar,
playback-progress, power, GPU, and update members.

```typescript
contextBridge.exposeInMainWorld('electronAPI', {
  // App info
  getAppPath: () => ipcRenderer.invoke('get-app-path'),
  getVersion: () => ipcRenderer.invoke('get-version'),

  // Window controls
  setAlwaysOnTop: (value: boolean) => ipcRenderer.send('set-always-on-top', value),
  minimizeToTray: () => ipcRenderer.send('minimize-to-tray'),

  // Media controls (from main to renderer)
  onMediaPlayPause: (callback: () => void) => { ... },
  onMediaStop: (callback: () => void) => { ... },
  onMediaRewind: (callback: () => void) => { ... },
  onMediaForward: (callback: () => void) => { ... },

  // Settings
  onOpenSettings: (callback: () => void) => { ... },

  // Hub configuration
  hubGetConfig: () => ipcRenderer.invoke('hub:get-config'),
  hubSetConfig: (config) => ipcRenderer.invoke('hub:set-config', config),

  // Direct server URL + stable device id
  getServerUrl: () => ipcRenderer.invoke('app:get-server-url'),
  setServerUrl: (url) => ipcRenderer.invoke('app:set-server-url', url),
  getDeviceId: () => ipcRenderer.invoke('app:get-device-id')
});
```

### Renderer Process (`src/renderer/`)

The renderer is a thin consumer of `@phlix/ui` — no local page views (every route renders a vendored component) and no local application stores (state stays in the vendored Pinia stores) — but it is no longer zero-ownship: it ships the local surfaces listed in the tree below (player overlay components, a boot-failure screen, i18n catalogs, a DPAPI token-store adapter, media-session handlers). Vault custody is a **device-class decision by design** (estate cookie-auth ruling D6c, 2026-11-05): the client carries `X-Phlix-Device-Type: windows` on every request and keeps bearer tokens sealed in the DPAPI vault — the browser-less equivalent of an httpOnly cookie (renderer JS cannot read it at rest). Cookie-mode auth is scoped to browser clients; Electron's private `app://` scheme neither persists cookies reliably across restarts nor suits the server-side Origin-CSRF model, so never add cookie/partition plumbing here — the vendored ui `tokenStore` bearer path is the contract.

```
src/renderer/
├── main.ts            # Entry: boot() builds config and mounts @phlix/ui, then installs the bridge; also renders the too-old-server boot-failure screen (renderIncompatibleServerScreen) with Retry
├── overlay.tsx        # Second Vue app entry (dynamically imported by boot): mounts the player overlays on #player-supplement-root
├── components/        # Local player overlay components: PlayerSupplement.tsx (panel) · SleepTimer.tsx · PiPButton.tsx
├── mediaSession.ts    # navigator.mediaSession / SMTC action handlers
├── safeStorageTokenStore.ts # DPAPI-backed TokenStore adapter over the vault IPC (seam shipped in the upstream v0.99.12 wave; boot() threads it since 6e0f739f, v0.99.13-pin era)
├── i18n/              # windows-own catalogs (7 locales) + vendored ui-locale-bundles + overrides
├── resolveConfig.ts   # Pure app-mode + apiBase resolution (hub vs direct server)
├── electronBridge.ts  # Maps Electron media/window IPC → @phlix/ui player store + router
├── index.html         # Mounts #phlix-app + #player-supplement-root, loads /main.ts
├── test-setup.ts      # jsdom localStorage mock
├── vite-env.d.ts      # Vite client types (VITE_PHLIX_SERVER_URL optional)
└── types/electron.d.ts  # window.electronAPI typings (HubConfig + new IPC methods)
```

## Renderer Internals

### Boot sequence (`main.ts`)

`boot()` runs at module load (`void boot()`) and is exported for testing:

1. Read Electron config defensively — `hubGetConfig()`, `getDeviceId()`, `getServerUrl()`. When
   `window.electronAPI` is undefined (plain browser dev), it falls back to a per-session
   `browser-<uuid>` with a console warning, no hub, and `VITE_PHLIX_SERVER_URL` for the server URL.
2. `resolveAppConfig({ hub, serverUrl, envUrl })` → `{ app, apiBase }`.
3. `buildPhlixHeaders({ deviceId, ...deviceIdentity(api?.platform) })` (`@phlix/contracts`) —
   the name/type pair is derived from the preload's `platform` stamp (windows-073): `win32` or a
   bridge-less boot keeps `'Phlix for Windows'`/`'windows'`, any other platform reports its own.
   No token/sessionId; `@phlix/ui`'s ApiClient owns auth.
4. `createPhlixApp(bootConfig)`. The shipped config carries `app`, `apiBase`,
   `requireConnection: true`, an `onConnectionChange` mirror (persists the URL into the
   Electron store and keeps the SyncPlay socket hint in lock-step), `menu` +
   `extraRoutes`, `deviceHeaders`, `defaultTheme: 'nocturne'`, and `branding` — plus
   conditional members: `messages` (the windows-own i18n override bundle), `tokenStore`
   (the DPAPI vault adapter, when the bridge is live), `wsUrl` (server mode only), and
   in hub mode `home: '/app/servers'` + `features: { resumeSync: false }` in place of
   `wsUrl` (`src/renderer/main.ts`, the `bootConfig` construction; each seam is
   documented in `docs/i18n.md` and the README SyncPlay section).
5. `app.mount('#phlix-app')`.
6. `installElectronBridge(app)`.

### App-mode + apiBase resolution (`resolveConfig.ts`)

`resolveAppConfig(input)` is pure and unit-tested:

- **Hub mode** (`{ app: 'hub', apiBase: hub.hubUrl }`) when `hub.hubUrl` is set AND
  `hub.connectionMode !== 'direct'`.
- Otherwise **server mode** (`{ app: 'server', apiBase }`) with the base resolved as
  `input.serverUrl ?? input.envUrl ?? ''` — and an EMPTY `apiBase` is a legitimate outcome,
  not a gap the code papers over with a localhost guess: `main.ts` passes
  `requireConnection: true`, so an empty base lands the user on the shared `@phlix/ui`
  first-run Connect screen (M-WINDOWS-07 retired the stale description of this law).

### Electron → player bridge (`electronBridge.ts`)

`installElectronBridge(app)` reads `$pinia` and `$router` off `app.config.globalProperties` (both set
by pinia's and vue-router's `.use()` inside `createPhlixApp`, so they exist after `mount()`), resolves
`usePlayerStore(pinia)`, and delegates to the pure, structurally-typed `wireElectronBridge(player, router)`:

| Electron event | Action |
|----------------|--------|
| `media-play-pause` | toggle `player.play()` / `player.pause()` off `player.playing` |
| `media-stop` | `player.closePlayer()` |
| `open-settings` | `router.push('/app/settings')` |
| `media-rewind` / `media-forward` | `player.seekBy(-SEEK_STEP_SECONDS)` / `player.seekBy(SEEK_STEP_SECONDS)` (±5 s) — relative seek via the `@phlix/ui` v0.52.0 player command bus |
The bridge is a no-op when `window.electronAPI` is absent, and returns a single cleanup function that
unregisters every listener.

## UI & state

All screens, theming, and application state live in the shared `@phlix/ui` app (Pinia stores +
vue-router, router base `/app`), and every route renders a vendored page view — the no-forking
rule: to change a screen or a store, fix it upstream in `@phlix/ui` and bump the pinned
`github:detain/phlix-ui#vX.Y.Z` version in `package.json`. Along that consumer core this repo
ships its own enumerated local surfaces, by ADR-004 as amended 2026-10-29 (docs/decisions/004):
the player overlay components (`src/renderer/components/`, mounted by the second app entry
`src/renderer/overlay.tsx`), the DOM-rendered boot-failure screen
(`renderIncompatibleServerScreen` in `src/renderer/main.ts`), the DPAPI `TokenStore` adapter
(`src/renderer/safeStorageTokenStore.ts`), the `navigator.mediaSession`/SMTC handlers
(`src/renderer/mediaSession.ts`), the windows-own i18n catalogs (`src/renderer/i18n/`), and the
route table, nav entries and admin gating that place the vendored views under `/app/*`
(`buildExtraRoutes` / `buildMenu`, both in `main.ts`). No Pinia stores are defined here — all
application state stays in the vendored ones. README *UI & state* carries the same enumeration;
the two rotate together.

## Building and Testing

### Development Workflow

1. **Start development mode:**
   ```bash
   npm run dev
   ```

   | Script | What it runs | Prerequisite |
   |--------|--------------|--------------|
   | `npm run dev` | `build:electron` first, then `dev:vite` + `dev:electron` under `concurrently` | none — it compiles `dist/main/` itself, so a fresh clone works; a main/preload compile error stops it at the `build:electron` step, before Vite or Electron start |
   | `npm run dev:vite` | Vite dev server only (port 5173, `strictPort`) | none |
   | `npm run dev:electron` | `wait-on http://localhost:5173 && electron .` | **`dist/main/` must already exist** (`npm run build:electron`, or a prior `npm run dev`) — `electron .` loads `main: dist/main/index.js`, and on a fresh clone that file is missing (Electron reports it cannot load the app) |

2. **Code changes:**
   - Main process: Electron auto-launches via `wait-on`; main/preload edits need a restart of
     `npm run dev` (which recompiles `dist/main/` on start)
   - Renderer: Vite hot reloads automatically

3. **Debug:**
   - Open DevTools (View > Toggle Developer Tools)
   - Main process logs in terminal
   - Renderer logs in DevTools console

### Running Tests

```bash
# Run all tests once
npm test

# Run tests in watch mode
npm test -- --watch

# Run with coverage report
npm test -- --coverage
```

### Test structure

Tests use Vitest (default `node` env, `@vitejs/plugin-vue`) with TypeScript — DOM-dependent
files opt in per-file with a `// @vitest-environment jsdom` pragma. The suite has grown
far past its three-file origin: 90 test files in `tests/unit/` (file census as of 2026-12-04 —
`npx vitest run --reporter=verbose` is the source of truth, do not trust any count
written here long-term) plus two Playwright smoke specs (`tests/smoke/boot.spec.ts`,
CI-gated on real Electron booted from `dist/`; `tests/smoke/asarBoot.spec.ts`,
CI-gated on the PACKAGED `resources/app.asar` artifact — see below). The original trio:

- `tests/unit/resolveConfig.test.ts` — app-mode/apiBase resolution
- `tests/unit/electronBridge.test.ts` — `wireElectronBridge` + `installElectronBridge`
- `tests/unit/main.test.ts` — `boot()` entry (hub / direct-server / browser-fallback / env-fallback)

Coverage uses `@vitest/coverage-v8`; all source including `src/main/**` and `src/preload/**` is covered (enforced threshold: `lines: 85` in `vitest.config.mts` — the authoritative gate; Codecov/Codacy uploads are best-effort only, see `docs/ci-baseline.md`).
The two Playwright smoke specs are the only suite that needs a real Electron
runtime rather than a vitest environment at all. `boot.spec.ts` is the fast dev-entry leg
(`electron dist/main/index.js` with `PHLIX_FORCE_PRODUCTION=1` — an UNPACKAGED process).
Since windows-022 (S-win-040) that leg takes its CSP sample across a fresh `app://`
reload with the policed listeners installed BEFORE the navigation (console relay at
CDP-handle time + a document-start `securitypolicyviolation` collector wired through
`Page.addScriptToEvaluateOnNewDocument`, whose own coverage record is asserted from
inside the page), and it drives live IPC through the window: the four `vault:*` sendSync
channels round-trip through the real bridge, and one `media-play-pause` push — fired
main-side over the Node inspector, since its senders are the native tray/menu/thumbar
surfaces — answers back through the real reply channels and is read as
`powerSaveBlocker` posture. `asarBoot.spec.ts` (S-win-036 / phlix-windows-018) boots the
artifact's own executable from
an unpacked directory named by `PHLIX_PACKAGED_DIR`, so it proves the shipped layout the
dev-entry leg cannot: the entry resolving inside `resources/app.asar`, the preload reached by
`__dirname/../preload` from inside the archive, the `app://` handler streaming the renderer
out of the archive, and electron-store v12 (ESM-only, `require()`'d) reading and writing
under asar. It reports SKIPPED when the variable is unset, which is what keeps
`npm run smoke` the fast leg; `npm run smoke:asar` (or the build job's NSIS-target step in
`build.yml`) runs it. Locally: `npx electron-builder --linux --dir` then
`PHLIX_PACKAGED_DIR=release/linux-unpacked xvfb-run npm run smoke:asar`. `tests/unit/` files run under the default
`node` env unless they carry a `// @vitest-environment jsdom` pragma — the DOM-mounting ones
do, and lean on the `src/renderer/test-setup.ts` localStorage mock. Example
(`main.test.ts` mocks `@phlix/ui`, `@phlix/contracts`,
and `./electronBridge`, plus the CSS side-effect imports):

```typescript
import { describe, it, expect, vi } from 'vitest';

vi.mock('@phlix/ui', () => ({ createPhlixApp: vi.fn(() => ({ mount: vi.fn() })) }));

describe('boot (renderer entry)', () => {
  it('resolves Electron config, mounts the app, and installs the bridge', async () => {
    // set window.electronAPI fakes, then:
    const mod = await import('@/main');
    await mod.boot();
    // assert createPhlixApp arg object, mount('#phlix-app'), installElectronBridge(app)
  });
});
```

### Dev-OS capability matrix

This is a **Windows** client; the CI workflow (`build.yml`) mirrors that
split, and so does what you can reproduce locally. Everything above the bottom two rows
runs on any dev OS — those two rows need Windows:

| Work | Linux / macOS dev box | CI runner that checks it |
|---|---|---|
| `npm run lint`, `npm run typecheck` | yes | ubuntu-26.04 |
| `npm test` (unit suite; node default, per-file jsdom pragmas) | yes | ubuntu-26.04 **and** windows-2025 |
| coverage + Codecov/Codacy upload legs | Linux yes; macOS not in the CI matrix | ubuntu-26.04 only |
| `npm run smoke` (Playwright on real Electron) | Linux yes via `xvfb-run npm run smoke`; macOS not in the CI matrix | ubuntu-26.04 and windows-2025 |
| `npm run smoke:asar` (Playwright on the PACKAGED asar artifact, `PHLIX_PACKAGED_DIR`) | Linux yes — `npx electron-builder --linux --dir` then `PHLIX_PACKAGED_DIR=release/linux-unpacked xvfb-run npm run smoke:asar`; macOS not in the CI matrix | windows-2025 (the build job's NSIS leg, on `release/win-unpacked`) |
| `npm run package` (electron-builder NSIS x64 + APPX x64/ARM64) | **no — Windows only** | windows-2025 |
| DPAPI/safeStorage token custody (`src/main/secretStore.ts`), tray + taskbar thumbar (`src/main/index.ts`), SMTC (`src/renderer/mediaSession.ts`), `%APPDATA%` log paths | **no — verify on a Windows machine** | windows-2025 legs + release QA |

A Linux/macOS contributor is not exempt from the bottom rows — they are simply checked
later, by CI on windows-2025 or by a Windows maintainer. Any change touching those
surfaces needs a Windows verification pass before release.

### TypeScript Configuration

The project uses separate TypeScript configs:

- **tsconfig.json** - Renderer; `extends @vue/tsconfig/tsconfig.dom.json`, targets ES2020 with DOM
  libs, `moduleResolution: bundler`, `noEmit`, `jsx: "preserve"` + `jsxImportSource: "vue"` (the pair the local `.tsx` overlay components compile with — never strip it). Typecheck with `vue-tsc --noEmit`.
- **tsconfig.main.json** - Main + preload; CommonJS for Electron compatibility. Typecheck with
  `tsc -p tsconfig.main.json --noEmit`.

### Build Pipeline

1. **Vite build** (`npm run build:vite`)
   - Bundles the `@phlix/ui` Vue renderer with TypeScript (`@vitejs/plugin-vue`)
   - Outputs to `dist/renderer/`

2. **Electron build** (`npm run build:electron`)
   - Compiles main process TypeScript
   - Compiles preload script
   - Outputs to `dist/main/`

3. **Package** (`npm run package`)
   - Uses electron-builder
   - Creates NSIS installer (x64) and APPX packages (x64 + ARM64)
   - Output in `release/`

`dist/`, `coverage/`, `release/`, and `*.tsbuildinfo` are gitignored — CI (`build.yml`) builds `dist/`.

## Security Considerations

### Context Isolation

The app enables context isolation, disables node integration, and enables the sandbox:

```typescript
webPreferences: {
  preload: path.join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
}
```

### IPC Security

- All IPC uses `invoke`/`send` pattern
- Preload exposes only necessary APIs via `contextBridge`
- No direct `ipcRenderer` access in renderer
- Every main-process handler gates on sender trust: `senderTrusted(event)`
  (`src/main/index.ts`) admits only messages from the live main window's
  `webContents` and answers a refusal with neutral defaults — deny-by-default.
  The sweep is inventory-complete: a new channel registered without that check
  is a law violation, not an omission.

### Content Security

- External links are validated via `validateExternalUrl()` (allows only `http:` and `https:`)
  before calling `shell.openExternal()`; the handler always returns `deny`
- The `will-navigate` handler blocks renderer-initiated navigation to non-http(s) schemes
- Renderer loads local content in production via the `app://` privileged protocol

## Adding New Features

### Adding a New IPC Handler

1. **Main process** (`src/main/index.ts`):
   ```typescript
   ipcMain.handle('my-handler', async (event, ...args) => {
     if (!senderTrusted(event)) return DEFAULT_REFUSAL; // sender trust is law (see IPC Security)
     // Handle the request
     return result;
   });
   ```

2. **Preload** (`src/preload/index.ts`):
   ```typescript
   myHandler: (...args) => ipcRenderer.invoke('my-handler', ...args),
   ```

3. **Type it** in `src/renderer/types/electron.d.ts`, then use via `window.electronAPI.myHandler()`.

4. **Register the channel** by adding its row to the coordinate table in
   `docs/ipc-channels.md` — direction, payload/return shapes, main-process registration
   site, preload method, renderer call site. `tests/unit/ipcChannels.test.ts` fails CI
   unless that table enumerates every live channel with exact coordinates and its prose
   counts match measurement; the recipe is incomplete without this leg.

### Adding UI / screens / stores / routes

Page VIEWS, application Pinia stores, and theming are vendored from `@phlix/ui` — never fork them
into this repo. The windows-owned local surfaces — player overlays (`src/renderer/components/`,
`overlay.tsx`), the boot-failure screen, i18n catalogs, media-session handlers, the token-store
adapter, and the `/app/*` route wiring (`buildExtraRoutes`) — live and evolve here. To add or
change a screen, store, or theme:

1. Implement it upstream in `@phlix/ui`, cut a release, and bump the pinned
   `"@phlix/ui": "github:detain/phlix-ui#vX.Y.Z"` in `package.json`.
2. `npm install` to regenerate `package-lock.json` for the new pin — law pins
   (`tests/unit/lockwalk.test.mjs`) require `package.json` and the lock to agree.
3. Re-vendor the locale bundles: `node scripts/sync-ui-locale-bundles.mjs --ref <40-hex
   commit the new tag peels to>` — the `@phlix/ui` message catalogs are vendored here,
   never hand-edited.
4. Advance the pin at its two homes: `SOURCE_BRANCH`/`SOURCE_REF` in
   `scripts/sync-ui-locale-bundles.mjs` (same 40-hex peel in `SOURCE_REF`) and the
   pin-history table in `docs/i18n.md` — that doc owns the full cascade procedure.
5. `npm test` — the locale law pins and doc-truth pins stay red until all five legs agree.

To place a vendored screen under a new route, or add admin gating for one, extend
`buildExtraRoutes` in `src/renderer/main.ts`; to add or change top-bar nav entries, extend
`buildMenu` (same file) — that wiring is authored locally.

If a new screen needs to be driven by an Electron tray/menu event, wire that event into the relevant
`@phlix/ui` store inside `src/renderer/electronBridge.ts` (and add the IPC per the section above).

### Bridging a new Electron media command

1. Emit the event from the main process and expose an `onX(callback)` helper in the preload.
2. In `wireElectronBridge` (`electronBridge.ts`), register the listener and call the appropriate
   `@phlix/ui` store action (e.g. `usePlayerStore`). Push its cleanup onto the `cleanups` array.
   Rewind/Forward use `player.seekBy(±SEEK_STEP_SECONDS)` (±5 s; v0.52.0 command bus).

## Troubleshooting

### Main process not reloading

Main process requires full app restart. Run:
```bash
npm run dev
```
`npm run dev` recompiles `dist/main/` (`build:electron`) before launching; if you start
`dev:electron` on its own, run `npm run build:electron` first or Electron loads the stale build.

### Preload script errors

Ensure `tsconfig.main.json` includes preload files and outputs to correct location.

### Renderer not loading

Check:
- Vite server is running on port 5173
- Main process `isDev` detection is correct
- Preload path is correct in production

### Tests failing with localStorage

Wrap tests with jsdom environment or mock localStorage in tests.

## Resources

- [Architecture Decision Records](./docs/decisions/) — rationale behind key technical choices
- [Electron Documentation](https://www.electronjs.org/docs)
- [Vue 3 Documentation](https://vuejs.org)
- [Pinia Documentation](https://pinia.vuejs.org)
- [Vue Router Documentation](https://router.vuejs.org)
- [Vite Documentation](https://vitejs.dev)
- [Vitest Documentation](https://vitest.dev)
- `@phlix/ui` and `@phlix/contracts` (private — `github:detain/phlix-ui`, `github:detain/phlix-contracts`)
