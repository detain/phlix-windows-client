# Phlix Windows — Agent Guide

Electron + Vue 3 + TypeScript desktop client for Phlix Media Server. The renderer is a **thin consumer** of the shared `@phlix/ui` Vue app — every route renders a vendored page view and all application state lives in the vendored stores — plus enumerated local surfaces: player overlay components, a boot-failure screen, i18n catalogs, and a DPAPI token-store adapter (see Architecture below). Packaged as NSIS + APPX via `electron-builder`. Repo: `git@github.com:detain/phlix-windows-client.git`.

## Commands

```bash
npm run dev              # build:electron, then concurrent vite + electron (waits on :5173)
npm run dev:vite         # vite dev server only (port 5173, strictPort)
npm run dev:electron     # electron only (expects vite running + dist/main built)
npm run build            # build:vite + build:electron
npm run build:vite       # vite build → dist/renderer/
npm run build:electron   # tsc -p tsconfig.main.json → dist/main/
npm run package          # ALL configured win targets (NSIS x64 + APPX x64/ARM64) → release/
npm run package:store    # APPX for Windows Store
npm test                 # vitest run
npm run test:watch       # vitest watch
npm run lint             # eslint .
npm run lint:fix         # eslint . --fix
```

Typecheck: renderer `npx vue-tsc --noEmit`; main/preload `npx tsc -p tsconfig.main.json --noEmit`.

## Architecture

Three Electron processes wired by `contextBridge`. The renderer boots `@phlix/ui`'s `createPhlixApp(config)` (Vue 3 + Pinia + vue-router, all peer deps of `@phlix/ui`) and bridges Electron events into it — and, beyond that consumer core, ships its own local surfaces: player overlay components, a boot-failure screen, i18n catalogs, media-session handlers, and a DPAPI token-store adapter (see *Renderer layout* below).

- **Main** (`src/main/index.ts`): `BrowserWindow` creation, `Tray`, `Menu` (File/Edit/Playback/View/Help), `electron-log` init, `electron-store`. IPC handlers: the authoritative inventory — every channel with its direction, payload/return types, registration site, preload wrapper and renderer call sites — is `docs/ipc-channels.md`, pinned table-exhaustive against the live registrations by `tests/unit/ipcChannels.test.ts`; do not re-list channel names here (an enumerated copy rots the moment a handler lands, and ~29 live handlers never fit a prose sample anyway).
- **Preload** (`src/preload/index.ts`): exposes `window.electronAPI` via `contextBridge.exposeInMainWorld`. Adds `getServerUrl()` / `setServerUrl(url)` / `getDeviceId()` (all `ipcRenderer.invoke`) alongside the existing app-info / window-control / media-event / hub-config members. Listener helpers return cleanup functions.
- **Renderer** (`src/renderer/`): a thin `@phlix/ui` consumer PLUS enumerated local surfaces (player overlay components + their `overlay.tsx` app entry, boot-failure screen, i18n catalogs, media-session handlers, DPAPI token-store adapter). Pinned to `@phlix/ui` (`github:detain/phlix-ui#v1.1.1`) + `@phlix/contracts` (`github:detain/phlix-contracts#v0.5.9`); Vue 3 / Pinia / vue-router are peer deps. Built with Vite + `@vitejs/plugin-vue`.

### Renderer layout

| Path | Purpose |
|------|---------|
| `src/renderer/main.ts` | Entry. `boot()` reads Electron config (`hubGetConfig`/`getDeviceId`/`getServerUrl`, defensive when `electronAPI` is undefined in a plain browser dev context), resolves app-mode + apiBase via `resolveAppConfig`, builds `deviceHeaders` via `@phlix/contracts` `buildPhlixHeaders`, `createPhlixApp({app, apiBase, deviceHeaders, defaultTheme:'nocturne', branding})`, `mount('#phlix-app')`, then `installElectronBridge(app)`. Exports `boot` for testing; top-level `void boot()` runs at load. Also renders the too-old-server boot-failure screen (`renderIncompatibleServerScreen`) with Retry, dynamically imports the `./overlay` entry, and registers local routes via `buildExtraRoutes`. |
| `src/renderer/overlay.tsx` | Second Vue app entry (dynamically imported by `boot()`): mounts the player overlays on `#player-supplement-root`. |
| `src/renderer/components/` | Local player overlay components: `PlayerSupplement.tsx` (panel) · `SleepTimer.tsx` · `PiPButton.tsx` (Vue JSX/TSX, not React). |
| `src/renderer/mediaSession.ts` | `navigator.mediaSession` / SMTC action handlers. |
| `src/renderer/i18n/` | windows-own catalogs (7 locales) + vendored ui-locale-bundles + `overrides/`. |
| `src/renderer/resolveConfig.ts` | Pure exported `resolveAppConfig({hub, serverUrl, envUrl})`: returns `{app:'hub', apiBase:hub.hubUrl}` when `hub.hubUrl` set AND `connectionMode !== 'direct'`, else `{app:'server', apiBase}` with serverUrl → envUrl → an EMPTY base. The empty base is the law (M-WINDOWS-07 corrected this row): `main.ts` passes `requireConnection: true`, so an empty base routes the user to the shared `@phlix/ui` first-run Connect screen instead of guessing a localhost address — that fallback is retired; never revive it in docs. No Electron/DOM deps — unit-testable. |
| `src/renderer/electronBridge.ts` | `installElectronBridge(app)` pulls `$pinia`/`$router` off `app.config.globalProperties`, resolves `usePlayerStore(pinia)`, delegates to the pure `wireElectronBridge(player, router)`. Maps Electron media/window IPC → the phlix-ui player store + router: play-pause toggles `play()`/`pause()` off `player.playing`; stop → `closePlayer()`; open-settings → `router.push('/app/settings')`. `rewind`/`forward` relative-seek via `player.seekBy(∓SEEK_STEP_SECONDS)` — ±5 s, the same step the vendored engine's arrows use (phlix-ui v0.52.0 command bus). No-op outside Electron; returns a single cleanup that unregisters every listener. |
| `src/renderer/index.html` | Mounts `#phlix-app` + `#player-supplement-root`, loads `/main.ts`. CSP locked to self + `https: http: blob:` media + `ws:` connect. |
| `src/renderer/types/electron.d.ts` | `window.electronAPI` typings (incl. `HubConfig`, `getServerUrl`/`setServerUrl`/`getDeviceId`, and the M-WINDOWS-11 `vault*` bridge). |
| `src/renderer/safeStorageTokenStore.ts` | M-WINDOWS-11: `@phlix/ui` `TokenStore` implementation over the DPAPI vault (`window.electronAPI.vault*`); the seam shipped in the upstream v0.99.12 wave and `boot()` has threaded it through the upstream `createPhlixApp` tokenStore seam since `6e0f739f` (v0.99.13-pin era; see *Secret custody* below). Fail-fast constructor without the bridge. |
| `src/renderer/test-setup.ts` | `localStorage` mock for jsdom env. |
| `src/renderer/vite-env.d.ts` | Vite client types; `VITE_PHLIX_SERVER_URL` optional. |


### Routing

The page VIEWS and base routing come from `createPhlixApp` (`@phlix/ui`'s router); the windows-side route table itself is authored here — `buildExtraRoutes` (`src/renderer/main.ts`) registers the `/app/*` entries and admin gating around the vendored views, while `buildMenu` (same file) supplies the nav items. The router base is `/app`; the Electron bridge navigates with full paths such as `router.push('/app/settings')`.

## Conventions

- **Thin consumer, upstream first**: every route renders a vendored `@phlix/ui` page view and application state lives in the vendored stores — do not fork those screens/components/stores locally; extend `@phlix/ui` upstream and bump the pinned version instead. The enumerated local surfaces (player overlays via `overlay.tsx`, the boot-failure screen, i18n catalogs, media-session handlers, the DPAPI token-store adapter, the route wiring) ship here by design — they are NOT cleanup targets. See also `docs/decisions/004` (amended).
- **Device identity** via `@phlix/contracts` `buildPhlixHeaders({deviceId, deviceName, deviceType})`. The name/type pair is computed at boot by `deviceIdentity()` from the preload's `platform` stamp (windows-073): `win32` — and a bridge-less boot — keeps `'Phlix for Windows'`/`'windows'`, any other platform reports its own (`'Phlix for Linux'`/`'linux'`). No token/sessionId is passed here — `@phlix/ui`'s ApiClient owns `Authorization`/session.
- **Custody by device class** (estate cookie-auth design, owner ruling D6c, 2026-11-05): Windows is a device-class client, not a browser — `X-Phlix-Device-Type: windows` rides every request (the headers above), and tokens stay bearer credentials sealed at rest (DPAPI); plaintext crosses only via the trusted boot-gated vault bridge — the browser-less equivalent of an httpOnly cookie. Cookie-mode auth is scoped to browser clients — Chromium does not reliably persist cookies for the private `app://` scheme across restarts, and that origin interacts badly with the server-side Origin-CSRF posture (the hub's CORS policy names `app://-` as its own origin class). This client never migrates to cookie custody and gains no cookie/partition plumbing; the vendored ui bundle's `tokenStore` bearer path is the contract.
- **App-mode + apiBase** are resolved once in `resolveAppConfig` (hub vs direct server). Persisted serverUrl comes from `app:get-server-url`; the stable deviceId from `app:get-device-id`.
- **Electron → player bridge**: Electron IPC events are bridged to `@phlix/ui`'s `usePlayerStore` + router in `electronBridge.ts`, never directly to UI. Add new media commands there.
- **TypeScript strict** with `noUnusedLocals` + `noUnusedParameters` (`tsconfig.json`). Avoid `any` — `@typescript-eslint/no-explicit-any` is warn.
- **`console.*`**: `no-console` is **error** in the renderer with `allow: ['error', 'warn']` (`eslint.config.mjs`); **off** in `src/main`/`src/preload` (Electron legitimately logs).
- **Unused args**: prefix `_`; rule `argsIgnorePattern: '^_'`.
- **IPC**: never use `ipcRenderer` directly in the renderer — extend `window.electronAPI` via `src/preload/index.ts` and type it in `src/renderer/types/electron.d.ts`.
- **Secret custody (M-WINDOWS-11)**: persisted quasi-secrets — `deviceId`, `serverUrl`, `hubUrl` in `config.json`, plus the renderer token vault (`secrets.json`, reached via the four `vault:*` sendSync channels) — are sealed through `src/main/secretStore.ts`: safeStorage/DPAPI `dpapi:v1:` envelopes on disk, legacy plaintext rows migrated on read with verify-after-write (never orphaned), and a once-disclosed plaintext fallback only where OS encryption is unavailable. Non-secret preferences (bounds, tray/GPU/power/notification toggles, `connectionMode`, `activeServerId`) deliberately stay plaintext. `src/renderer/safeStorageTokenStore.ts` implements `@phlix/ui`'s `TokenStore` over the vault bridge; `boot()` passes it through the upstream `createPhlixApp` tokenStore seam (seam shipped in the v0.99.12 wave, wired since `6e0f739f`; review M4) and folds pre-wiring plaintext token rows into custody, so packaged boots never keep tokens in localStorage — never edit the vendored store itself.
- **CSP** in `src/renderer/index.html` allows `https: http: blob:` for media and `ws:` for connect — preserve when adding sources.

> Offline Downloads remain TEMPORARILY DROPPED from the migration, to be re-added later as a shared `@phlix/ui` seam. Realtime SyncPlay UIs RETURNED with the @phlix/ui v0.99.12 re-pin (2026-11-02, M-WINDOWS-04 rider): server-mode nav entry + boot-derived `wsUrl` socket seam wiring. Hub mode has no watch-party entry, and windows-033 (S-win-020) re-derived WHY at the v1.1.1 pin: the old "hub-web doesn't offer it / needs relay-aware evidence" premise is stale — the hub web client DOES ship watch-party over the :8804 relay (`/app/watch-party`, hub-local `HubWatchPartyPage`, phlix-hub web-ui). The live blocker is vendored-surface absence: @phlix/ui v1.1.1 registers no watch-party route in either router and its chunks carry no watch-party page (census pinned in tests/unit/routeReachability.test.ts), and thin-consumer law forbids forking the hub-local page here — the cure is upstream vend, at which point the census arm reddens and the hub nav entry + route registration land together (README "Watching with friends (SyncPlay)"). Tray Rewind/Forward are relative-seek via v0.52.0's player command bus.

## Testing

- Vitest defaults to the `node` env (`vitest.config.mts` — the majority of the suite is pure-Node law pins) with `@vitejs/plugin-vue` + `@vitejs/plugin-vue-jsx`. DOM-dependent files opt in per-file with a `// @vitest-environment jsdom` pragma; the setup file `src/renderer/test-setup.ts` mocks `localStorage`.
- Includes globs: `tests/**/*.test.ts`, `tests/**/*.test.tsx` and `tests/**/*.test.mjs` — the `.mjs` glob carries the plain-Node ESM law pins (copyright, docsCopyTruth, lockwalk, audit-gate, signingPosturePolicy, contractsPin) authored outside the TypeScript project (`tsconfig.json` only includes `src/renderer`).
- Coverage via `@vitest/coverage-v8` (`v8` provider), reporters `text`/`json`/`html`/`lcov` — `lcov` is load-bearing, not cosmetic: CI uploads `coverage/lcov.info` to Codecov and Codacy, and without the reporter both uploads silently no-op; all source including `src/main/**` and `src/preload/**` is covered (`lines: 85` threshold enforced in `vitest.config.mts` — the authoritative gate).
- Test files: hundreds of law pins across `tests/unit/` (92 files as of 2026-12-23). The founding trio: `resolveConfig.test.ts` (app-mode/apiBase resolution), `electronBridge.test.ts` (`wireElectronBridge` + `installElectronBridge`), `main.test.ts` (`boot()` entry — hub/direct/browser-fallback/env-fallback).
- Path alias: `@` → `src/renderer/` (both `vite.config.mts` and `vitest.config.mts`).

## TypeScript configs

- `tsconfig.json` — renderer; `extends @vue/tsconfig/tsconfig.dom.json`; `module: ESNext`, `moduleResolution: bundler`, `noEmit: true`, `lib: [ES2020, DOM, DOM.Iterable]`, `jsx: "preserve"` + `jsxImportSource: "vue"` (the pair the local `.tsx` overlay components compile with — never strip it). Renderer typecheck via `vue-tsc --noEmit`.
- `tsconfig.main.json` — main + preload; `module: CommonJS`, `target: ES2024` (the Electron 45 / Node 24 runtime), `outDir: dist`, `composite: true`. Referenced from `tsconfig.json`.

## Build & packaging

- `electron-builder` config lives in `package.json` under `"build"`: `appId: app.phlix.windows`, NSIS (`oneClick: false`, `perMachine: false`) + APPX (`publisher: CN=Phlix`), icon at `build/icon.ico`.
- Main entry shipped is `dist/main/index.js`; the preload is referenced from `src/main/index.ts` as `path.join(__dirname, '../preload/index.js')` — i.e. `dist/preload/index.js`, a sibling of `dist/main/`, NOT a `preload.js` next to the entry (both trees output by `tsc -p tsconfig.main.json`; `scripts/assert-preload.mjs` fails `build:electron` if the referenced path is missing).
- Logs go to `%APPDATA%\Phlix\logs\` (packaged app) and `%APPDATA%\phlix-windows\logs\` (source run) via `electron-log` — the app-data folder keys off the running app's name, same packaged-vs-source split as the config store (README *Configuration*/*Logs*, DEVELOPER.md §Logging).
- `dist/` is gitignored and NOT committed — CI (`build.yml`) builds it. `coverage/`, `release/`, and `*.tsbuildinfo` are gitignored too.
- ESLint is flat config (`eslint.config.mjs`, eslint 10 + `typescript-eslint` + `eslint-plugin-vue`). The old `.eslintrc.cjs`/`.eslintignore` were removed. Vite/Vitest configs use explicit-ESM extensions (`vite.config.mts`, `vitest.config.mts`).

## CI

- `.github/workflows/build.yml` — THE single CI gate source (S-windows-31 retired `test.yml`; GitHub `needs:` cannot cross workflows): on every push/PR to master (and `v*.*.*` tag push): `lint`, `typecheck` (three-pass), `test` (build + `npm test`, matrix `ubuntu-26.04`×`windows-2025`, coverage + Codecov/Codacy uploads on the ubuntu leg), `smoke` (Linux + Windows), `audit` (the `audit-gate.mjs` hard gate), then `build` (nsis + appx); a bare master push publishes the rolling `latest` pre-release via `release-latest`, a `v*.*.*` tag creates the versioned release.
- **Release law — CI is the END of the repo-side procedure, not the sign-off.** A plain `v*.*.*` tag publishes **stable** (only `-alpha`/`-beta`/`-rc` come out pre-release-flagged) and the updater feed is the newest non-prerelease release, so the tag chain above ships every Windows-shell behavior unproven: updater end-to-end against the assisted NSIS wizard, `phlix://` click-through, tray lifecycle, DPI geometry, SMTC, `powercfg` blocker leaks, real DPAPI loss/roaming, SmartScreen, renderer-death recovery, Action Center identity, single-instance pairs. None of it is reproducible here — the suite boots the app on headless Linux and on a CI runner where it is never installed. The owner-gated manual pass lives in **`docs/release-qa.md`** and must be executed against the packaged artifact on real hardware and signed off **before stable promotion**. Do not "automate" a row of it, and do not claim one as verified from a green suite; if a tag published stable before the pass ran, the release goes back to pre-flagged until the sign-off exists.

## Detailed developer guide

Full architecture diagrams, IPC handler walkthroughs, and packaging notes live in `DEVELOPER.md`. End-user setup is in `README.md`.

## Working preferences

- Workflow credentials go through `${{ secrets.X }}` — the repo's current hygiene (build.yml references `CODECOV_TOKEN`/`CODACY_API_TOKEN` that way, with unprovisioned tokens failing soft by design; signing-cert names in build.yml exist only inside the deliberately-inactive sketch). NEVER hardcode tokens or other credentials in `.github/workflows/*.yml`; provisioning a new secret is an owner action, and until it lands the step stays best-effort, not inline-credentialed.
- When invoking external CLIs, pass all flags every time (use empty strings instead of omitting flags).
- For multi-PR/multi-slice work, sequence steps one at a time — do not fan out parallel sub-agents.

<!-- caliber:managed:pre-commit -->
## Before Committing

**IMPORTANT:** Before every git commit, you MUST ensure Caliber syncs agent configs with the latest code changes.

First, check if the pre-commit hook is already installed:
```bash
grep -q "caliber" .git/hooks/pre-commit 2>/dev/null && echo "hook-active" || echo "no-hook"
```

- If **hook-active**: the hook handles sync automatically — just commit normally. Tell the user: "Caliber will sync your agent configs automatically via the pre-commit hook."
- If **no-hook**: run Caliber manually before committing:
  1. Tell the user: "Caliber: Syncing agent configs with your latest changes..."
  2. Run: `caliber refresh && git add CALIBER_LEARNINGS.md CLAUDE.md .claude/ AGENTS.md .agents/ 2>/dev/null`
  3. After it completes, briefly tell the user what Caliber updated. Then proceed with the commit.

**Valid `caliber refresh` options:** `--quiet` (suppress output) and `--dry-run` (preview without writing). Do not pass any other flags — options like `--auto-approve`, `--debug`, or `--force` do not exist and will cause errors.

**`caliber config`** takes no flags — it runs an interactive provider setup. Do not pass `--provider`, `--api-key`, or `--endpoint`.

If `caliber` is not found, read `.agents/skills/setup-caliber/SKILL.md` and follow its instructions to install Caliber.
<!-- /caliber:managed:pre-commit -->

<!-- caliber:managed:learnings -->
## Session Learnings

Read `CALIBER_LEARNINGS.md` for patterns and anti-patterns learned from previous sessions.
These are auto-extracted from real tool usage — treat them as project-specific rules.
<!-- /caliber:managed:learnings -->

<!-- caliber:managed:model-config -->
## Model Configuration

Recommended default: `claude-sonnet-4-6` with high effort (stronger reasoning; higher cost and latency than smaller models).
Smaller/faster models trade quality for speed and cost — pick what fits the task.
Pin your choice (`/model` in Claude Code, or `CALIBER_MODEL` when using Caliber with an API provider) so upstream default changes do not silently change behavior.

<!-- /caliber:managed:model-config -->

<!-- caliber:managed:sync -->
## Context Sync

This project uses [Caliber](https://github.com/caliber-ai-org/ai-setup) to keep AI agent configs in sync across Claude Code, Cursor, Copilot, and Codex.
Configs update automatically before each commit via `caliber refresh`.
If the pre-commit hook is not set up, read `.agents/skills/setup-caliber/SKILL.md` and follow the setup instructions.
<!-- /caliber:managed:sync -->
