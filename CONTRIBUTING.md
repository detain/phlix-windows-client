# Contributing to Phlix for Windows

Thanks for your interest. This is the Electron + Vue 3 desktop client of the Phlix
estate. Small, focused PRs that keep the repo's gates green land fastest.

## Before you open a PR

1. Install [Node.js](https://nodejs.org/) **24+** (see README Prerequisites; behind a
   restrictive network, set `ELECTRON_MIRROR` — the README install-from-source note
   explains how).
2. `npm ci` (lockfile-pinned; use `npm ci`, not `npm install`, so you don't churn
   `package-lock.json` — lock and dependency-pin changes are maintained by the
   project owner, not PRs). On npm 12+: this repo's `@phlix/ui` / `@phlix/contracts`
   deps resolve from GitHub tags and newer npm majors gate non-registry deps behind
   an allowlist — an `EALLOWGIT`/`EALLOWREMOTE` refusal means set `allow-git=all` in
   your npm userconfig first (Node 24's bundled npm 11 needs nothing extra). The reconciled
   install posture — `npm install` for local development, `npm ci` for automation — is
   the README *Install dependencies* posture note; this step is its contributor-facing
   twin, not a second source.
3. Run the gates your change touches — CI enforces all of them:
   ```bash
   npm run typecheck    # build:electron first, then vue-tsc (renderer) + tsc (main/preload)
   npm run lint         # eslint
   npx vitest run       # add --no-file-parallelism for a faithful serial count
   npm run build        # renderer + main compile; run for anything src/** touches
   ```
   `npm run typecheck` compiles main/preload before the renderer pass on purpose:
   the renderer check resolves the composite `tsconfig.main.json` project reference
   through its emitted outputs, and on a fresh clone (no `dist/`) the bare renderer
   pass dies with TS6305 ("Output file has not been built") — windows-017. CI
   carries the same order in its typecheck job, as a dedicated "Build main process
   (project-reference output)" step before "Type check renderer", so the block
   above pastes green on a clean tree.

   The test suite carries *law pins* — tests that encode deliberate decisions
   (security posture, doc/code agreement, i18n catalog shapes). If one reddens,
   read its header comment before changing behavior; some pins also require
   coordinated updates (×7 locale catalogs, `docs/ipc-channels.md` coordinate
   tables) which are listed in those comments.

   Which of these gates you can reproduce before pushing depends on your dev OS —
   see the dev-OS capability matrix in [`DEVELOPER.md`](DEVELOPER.md): packaging,
   DPAPI token custody, and tray/thumbar/SMTC verification are Windows-only legs.

## Fork pull requests and CI secrets

CI runs on fork PRs, with these honest caveats:

- **Coverage uploads will fail.** `CODECOV_TOKEN` and `CODACY_API_TOKEN` are repo
  secrets unavailable to forks; both steps are configured best-effort
  (`fail_ci_if_error: false` / `continue-on-error: true`) and cannot redden your
  run. The authoritative coverage gate is the vitest `lines: 85` threshold, which
  runs for everyone.
- **Release paths never run.** `release-latest`, `release` and `version-check`
  are gated to upstream pushes (`master` and `v*` tags); a PR from a fork cannot
  execute any of them, and a fork's read-only token could not act on them even if
  it tried. That is by design — do not try to exercise release automation from a
  fork.
- **The full validation surface DOES run.** A fork PR executes every gate in
  `build.yml`: lint, the three-pass typecheck, the ubuntu-26.04 + windows-2025
  test matrix, both smoke legs (Linux + Windows), the audit gate, and the
  windows-2025 packaging legs (NSIS + APPX) with artifact upload. The workflow
  deliberately carries no `pull_request` `paths:` filter (phlix-windows-056,
  closed by S-windows-31's dedup): every changed path — including
  `package-lock.json`, the `tsconfig.*.json` files, the vite/playwright configs,
  `scripts/**` and `build/**` — is validated before merge, not after. The
  security-surface consequence is stated plainly: fork code runs on Windows
  runners and its packaged installers are built and uploaded as PR artifacts.

## Scope notes

- This client targets **Windows 10/11** — the NSIS installer is x64, the APPX
  channel publishes native x64 and ARM64 packages (S-win-033 / windows-049).
- Shared-ui behavior (pages, stores, syncplay protocol handling) lives upstream in
  **`@phlix/ui`**; this repo is the desktop shell (windowing, tray, IPC, security
  posture, packaging). Fixes that belong upstream should be filed against that
  package instead of patching `node_modules` or any vendored copy — vendored
  bundles are never hand-edited here.
- Auth token custody: renderer tokens are sealed via DPAPI/safeStorage
  (`src/renderer/safeStorageTokenStore.ts` ↔ main-process vault handlers); keep it
  that way in any auth-adjacent change.

## Ledger ids

Docs, code comments and test headers cite fix-campaign ledger ids such as
`M-WINDOWS-NN` (a numbered review finding) and review-lane tags such as
`windows__secnet`. They are provenance pointers, not requirements: the CHANGELOG records what
shipped at fold time, and not every numbered id carries a CHANGELOG hit — do not
expect one, and do not invent one. Cite an id at most once per section and never
inside a heading.

Questions? Open an issue first for anything bigger than a typo or an obvious bug.
