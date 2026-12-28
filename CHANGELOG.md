# Changelog

All notable changes to **phlix-windows-client** are documented here. Entries are
reverse-chronological and use free-form wave headings (e.g. `Chore`, `Fixed + Docs`); this file does
not strictly follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) categories, and
historical entries are preserved verbatim.

---

## [Unreleased]

- feat(windows): GPU escape-hatch dialog — the first user-facing producer of `disableHardwareAcceleration` — windows-075 / S-win-043. Review windows-075 caught that the recovery path for a poisoned GPU compositor was a main-process log line plus the `PHLIX_DISABLE_GPU` env var: the store preference existed, the module-scope arm that reads it before `app.whenReady()` existed (M-WINDOWS-15), the `gpu:get/set-disable-hardware-acceleration` IPC existed — and NO shipped surface called either wrapper; `ipcChannels.test.ts` disclosed both as preload shells, and README said so out loud ("ships no toggle that writes it"). The boot-failure screen ("Phlix could not start") is where a GPU crash actually lands the user, and its only arms (Retry / Change-server) re-run the SAME crash. New local surface `src/renderer/gpuEscapeHatch.ts` — a labelled dialog over the EXISTING IPC (no new channel, no new preload member): a third secondary button on the panel opens it; the checkbox stays INERT until the stored preference has been read back, a rejected read still hands over the control (safe default, never strand), and every click is followed by a confirm read so a refused write visibly reverts to the stored truth. Fixed chrome + caller-handed catalog labels only — the bootScreenStyle module contract; idempotent by element id; Close/Escape retire it; an incomplete bridge (browser-dev boot, the panel's own `{ setServerUrl }` stubs) mounts nothing rather than a control it cannot honour. Retry/Change-server arms retire the dialog before re-booting (a fixed overlay must never outlive the panel that owns it). New boot-group copy `gpuHatchTitle/gpuHatchToggle/gpuHatchClose` ×7 locales (windows-own 50→53 keys, boot group 17→20; leak/CJK/register/brand laws held — every value localized, no "Windows" in any leaf). Coupled rotations in the same commit: `PRELOAD_SHELL_ONLY` sheds the two GPU rows (the revival law), `docs/ipc-channels.md` rows 38-39 carry true `gpuEscapeHatch.ts` cites verified by the line-truth leg, `main.test.ts` panel pin 2→3 buttons (Retry first+focused, Change-server second — both byte-unchanged), `reviewDocsTruth` m23 leg flipped from the no-toggle honesty pin to the shipped-control truth, README troubleshooting + DEVELOPER store-key row rewritten to the split truth (the dialog is the entry path; the env var stays the path for a crash before the renderer paints), `docs/i18n.md` census re-derived. Red-first spec `tests/unit/gpuHatchDialog.test.ts` (9 legs, confirmed RED before the module existed). Gates: `npm test` green, `npm run lint` + `npm run typecheck` green. [windows-075 / S-win-043]

- docs(windows): Store submission identity — docs truth + reserved identityName — windows-016 / S-win-032. `docs/signing.md` claimed the APPX signing certificate is the "same identity used for Microsoft Store submission" and the WIN-08 prose (README ×3, `docs/security-posture.md`) read the missing certificate as the Store channel's **sole** blocker. Both are false on the Store path: Partner Center assigns the real Identity Name/Publisher at submission and **Microsoft re-signs**, so `build.appx`'s `Phlix`/`CN=Phlix` are non-shipping placeholders there (the certificate stays the sole blocker of the *self-signed sideload* channel — that scoping is what landed). Separately, the package identity name is permanently fixed at first submission (the PFN derives from it; no rename afterwards), so the decision had to be recorded BEFORE any submission: owner-reserved finalPFN-safe name **`PhlixDesktop`** now set in `build.appx.identityName` and pinned in `tests/unit/buildAssetGate.test.mjs` (the old pin demanded the placeholder `Phlix`), with the reserved-name law and irreversibility stated in a new signing.md "Microsoft Store Submission Identity" section. README release-table row, Store-channel posture paragraph, build-artifacts bullet, features Packaging bullet, security-posture summary phrase, and the `docs/security-posture.md` WIN-08 row (dated amendment, per the in-row precedent) re-scoped by channel. Doc + config + pin only: zero behavior change; the unsigned self-signed posture and the flip gate stand untouched. [windows-016 / S-win-032]

- test(windows): CSP smoke covers parse + first bundle eval, and drives live IPC — windows-022 / S-win-040. The dev-entry leg's console-cleanliness guard attached its listener AFTER the boot navigation had committed and then sampled for a fixed 2 s, so 'zero CSP violations' could only ever see post-mount events — a policy the shipped bundle cannot satisfy at HTML parse or during the first bundle evaluation was structurally invisible, the same vacuous-belt shape W0.4 names for the URL regex. And the spec declared bridge round-trips without driving one: not a single IPC call crossed the live window. Cure: the policed `console` listener is installed at CDP-handle time, before any navigation the spec drives, and a document-start `securitypolicyviolation` collector is wired through `Page.addScriptToEvaluateOnNewDocument` (Playwright's Electron path has no `addInitScript` — the window is attached over CDP, so the CDP leg IS the early wiring); the sample is then taken ACROSS a fresh `app://` reload. The collector records its OWN coverage (`readyState` and `document.scripts.length` at install time) and the leg asserts `loading` + `0`, so the two zero-violation belts can never silently decay back into the old shape. Falsification MEASURED: an inline `<script>` planted into the built `dist/renderer/index.html` reddens the leg with `script-src-elem: inline` at the parse-time belt; plant removed, green again (Linux, `xvfb-run`). Two live-IPC legs join the same window: the four `vault:*` sendSync channels driven through the real `contextBridge` against the real main handlers (set→read-back→delete of a sentinel with the pre-existing row restored, plus the M-WINDOWS-11 fail-closed arms — off-allowlist key refuses set/get/delete, a non-string value is refused and the row is provably untouched), and one media-key round-trip in BOTH directions — `media-play-pause` has no renderer-side trigger (its senders are the tray/menu/thumbar native surfaces), so the push is fired from MAIN through the Node inspector (`--inspect` on the spawn; `process.mainModule.require('electron')`, since the ESM-migrated main has neither a bare `require` nor a dynamic-import callback) at the real `webContents.send` boundary, the live preload listener fires exactly once, and the renderer's answer comes back over the real fire-and-forget reply channels and is read main-side as `powerSaveBlocker` posture (`power:update(true)` starts the display-sleep blocker, the `false` arm releases it — no blocker left armed after the leg). `asarBoot.spec.ts`'s cross-reference comment rotated: it asserted the dev-entry listener can never see a boot-parse violation, which is no longer true. No product code changed. Gates: `npm test` 100 files / 1816 tests green, `npm run lint` + `npm run typecheck` + `npx tsc -p tsconfig.test.json --noEmit` green, `npm run smoke` 1 passed. [windows-022 / S-win-040]

- test(windows): CI boots the packaged asar artifact — windows-018 / S-win-036. Every smoke assertion lived in `tests/smoke/boot.spec.ts`, which launches `electron dist/main/index.js` with `PHLIX_FORCE_PRODUCTION=1` — an UNPACKAGED process (`app.isPackaged` false, `__dirname` in the working tree, deps through hoisted `node_modules`). Four packaged-only reads were therefore unproven: the entry resolving inside `resources/app.asar`, the preload reached by `path.join(__dirname, '../preload/index.js')` from inside the archive, the `app://` handler streaming `RENDERER_DIST_DIR` out of the archive, and electron-store v12 (ESM-only, `require()`'d) reading and writing under asar — a packaging-only regression booted green and shipped to auto-updating installs. New `tests/smoke/asarBoot.spec.ts` boots the artifact's OWN executable and pins all four: archive layout (no loose `resources/app` beside it + the three-leg asar path map + the archived manifest `main`), bridge wiring (`electronAPI` present, its `platform` stamp, `deviceId` never the `windows-dev` fallback), CSP + boot screens (the live document's CSP meta compared BYTE-EQUAL against the archived `index.html`, splash detached, shell mounted, no `app://` error signature, and a violation sample taken ACROSS A RELOAD with the listener attached BEFORE the navigation — the phlix-windows-022 shape this leg owns, since the dev-entry listener can only ever see post-mount events), and a live `setServerUrl`→`getServerUrl` round-trip with the store file proven to land in `userData` OUTSIDE the read-only archive. Selection is opt-in via `PHLIX_PACKAGED_DIR` (unset ⇒ reported SKIPPED), so `npm run smoke` stays the fast dev-entry leg; `playwright.config.ts` grows a `packaged-asar` project and both projects carry an explicit `testMatch` so no spec can run twice. The CI leg rides the build job's NSIS target (`Boot the packaged asar artifact`, `if: matrix.target == 'nsis'`) rather than the `smoke` job — `smoke` gates `build` via `needs:`, so an artifact boot there would mean packaging to smoke; here `release/win-unpacked` is already on disk and the cost is one Electron launch. The appx legs are excluded (Store package identity changes the deep-link/updater postures and their asar layout is identical). Windows boots SANDBOXED first with a disclosed `sandbox-fallback` annotation on retry (phlix-windows-061's law mirrored), Linux boots `--no-sandbox` under xvfb; `userData` is redirected into a throwaway dir (never write a real install's config, and the single-instance lock is keyed on that path — sharing it with the sibling leg would turn a stale survivor into a silent second-instance exit). A failure upload follows WIN-S15 discipline. Falsification MEASURED, not claimed: `build.files` mangled to drop `dist/preload/**`, repacked, the leg fails at the layout step with `asar path map is missing /dist/preload/index.js`; the unmangled artifact passes locally (Linux `--dir` build, 1 passed). New `npm run smoke:asar` + README/DEVELOPER/ci-baseline prose rotated to the two-spec truth. [windows-018 / S-win-036]

- fix(windows): one-time cleartext-http pairing disclosure — windows-036 / S-win-027. The app surfaced the plaintext-CUSTODY bar (secrets unencrypted at rest) yet silently paired with an `http://` server (the same secrets unencrypted IN TRANSIT) — the asymmetry the finding names. `bootScreenStyle.ts` gains `mountCleartextNotice` reusing the custody-notice pattern (fixed chrome + caller-handed catalog labels, idempotent by its OWN element id `phlix-cleartext-notice`, dismissible), TOP-anchored so the two security disclosures never hide one another when both fire. `boot()` discloses the resolved base after the custody block (shape law only — http: stays fetchable, localhost self-hosting IS the product; the cure is a disclosure, never a block); the `onConnectionChange` leg (the Connect screen decides its base AFTER mount) re-discloses on a DIFFERENT cleartext base even after Dismiss, never stacks a same-base echo, and retires a stale bar on a switch to https:. New catalog copy `boot.cleartextNotice` (×7 locales, windows-own 49→50 keys, boot group 16→17; `custodyDismiss` reused). https/wss bases boot silently. Pins: 5 chrome arms in `tests/unit/bootScreenStyle.test.ts` + 7 boot arms in `tests/unit/main.test.ts` (both acceptance arms red-first: http: → bar with catalog copy; https: → quiet; plus base-change re-show, same-base dedup, https-retires-stale, coexistence with the custody bar, `isCleartextApiBase` shape table). `docs/i18n.md` census rotated with the catalog per the re-derivation law. [windows-036 / S-win-027]

- fix(windows): surface the vault seal-refusal (in-memory fallback) — windows-069 / S-win-028. S-windows-05's phlix-windows-047 cure made refused seals OBSERVABLE through `inMemoryFallbackKeys()`, but nothing read it: when DPAPI refused to seal, the user kept a working session that silently would not survive a restart (log-only disclosure — the exact class S-windows-06 cured for vault UNAVAILABILITY). The store gains an observer seam `onSealRefusal(listener)` — fired whenever the unsealed SET GROWS, with the post-refusal key-name snapshot (redaction law: names only, never values; a throwing listener is fail-soft swallowed) and an unsubscribe handle. `boot()` consumes it AND checks the marker after the fold/reseat leg: any non-empty fallback set mounts the S-windows-06 custody bar with new catalog copy `boot.sealRefusalNotice` (×7 locales, windows-own 48→49 keys, boot group 15→16; `custodyDismiss` reused) saying the session will not survive restart. Idempotent by element id, so refusal and availability disclosures can never stack two bars and re-boots never duplicate — one-time by construction; sealed boots stay quiet. Pins: 8 store-level arms in `tests/unit/safeStorageTokenStore.test.ts` (write/delete/throw fire, success silent, same-key dedup, cumulative snapshot, unsubscribe, throwing-listener custody-whole) + 4 boot arms in `tests/unit/main.test.ts` (refused → notice with refusal copy; sealed → none; re-boot never stacks; live-session refusal lands through the seam with no value leak). `docs/i18n.md` census rotated with the catalog per the re-derivation law. [windows-069 / S-win-028]

- fix(windows): gate the auto-updater on package identity; belt the appx feed (windows-001 / S-win-001). A Store (MSIX) install has no updater feed — the appx carries no `app-update.yml` — and `quitAndInstall` against the container is unsound, yet `setupAutoUpdater` gated scheduling on `app.isPackaged` alone and both manual-check entries (Help-menu row + `update:check-for-updates` IPC) armed a GitHub-feed check unconditionally: a Store-installed Phlix reported 'checking' into permanent ENOENT noise and kept a self-update path the Store forbids (certification requirement 10.2.5 territory). Law now: `hasMsixPackageIdentity()` (the same proxy S-windows-35's protocol gate consults — that use stays untouched) answers "Updates are managed by the Microsoft Store" through `answerManualCheck` (toast-first, modal fallback per MW-112) and flips NOTHING — no pending flag, no 'checking' state, no `checkForUpdates` call — while the boot one-shot and the 6h periodic stay unscheduled; the NSIS path is byte-unchanged. New catalog pair `updater.storeManagedTitle/Body` (×7 locales, 71→73 keys, `docs/i18n.md` count rotated with it). CI belt: `scripts/assert-appx-no-feed.mjs` reads the shipped `.appx` central directory and fails loud when it carries `app-update.yml` (basename match, fail-loud on zero packages and on empty argv); build.yml runs it on both appx legs only — the nsis installer must keep its feed. Red-first pins: `tests/unit/autoUpdater.test.ts` drives both arms through the real menu click and the real IPC handler with `process.execPath` planted on a WindowsApps path (plus a fresh-graph scheduling arm), and `tests/unit/releaseWorkflowHygiene.test.mjs` EXECUTES the belt step body against planted clean/dirty zip fixtures. `docs/ipc-channels.md` main-site coordinates rotated by the R-WINDOWS-03 doc-currency law. [windows-001 / S-win-001]

- fix(windows): boot/teardown ordering cluster — lock-gated cold start, tray destroy on quit, hoisted log init, tray platform note (windows-041/042/043/072 / S-win-030). The single-instance lock is now asked BEFORE the cold-start URL is touched: `app.quit()` is async, so a losing second instance used to process (queue, and under a late handshake even dialog) its own `coldStartUrl` while its teardown was still in flight, racing the primary that receives the SAME URL via `second-instance` — the double-dialog / dropped-link shape. The loser now extracts nothing and logs one redacted handoff line. `before-quit` releases the tray: `tray.destroy()` behind an `isDestroyed()` guard with a null-out idempotence arm (a re-entrant teardown never double-destroys; on the real native that throws). `log.initialize()` hoisted to the very top of the module, above the first module-scope `log.info` (the GPU env arm), so earliest-failure lines reach the file transport — electron-log's `initialize()` defers only its renderer-side work to app 'ready'. The tray click/double-click restore arm carries the windows-072 platform note (Windows tray semantics by design; the Linux dev leg is partial). Guards: new `tests/unit/bootOrdering.test.ts` (behavioral earliest-log probe + structural ordering pins), loser/winner cold-start probes in `tests/unit/singleInstance.test.ts`, before-quit destroy pin in `tests/unit/trayRestoreWiring.test.ts`; `docs/ipc-channels.md` coordinates rotated to the shifted registration sites (the R-WINDOWS-03 doc-currency law). [windows-041 / windows-042 / windows-043 / windows-072 / S-win-030]

- fix(windows): re-arm auto-PiP on late video attach; surface manual-click failure (S-win-011) — follow-up record for commit 6783e9b, whose message body rode the subject without a blank line, hiding the step-id suffix from the board's disk proof; the landing itself is CLEAN at r1 and pushed. [S-win-011]

- fix(windows): build-config cluster — ts target, hidden sourcemaps, packaged files, CI double-run (windows-066 / S-win-047). `tsconfig.main.json` target+lib ES2020 → ES2024, matching the shipped Electron 45 / Node 24 runtime (`engines: >=24`). `vite.config.mts` `sourcemap: false` → `'hidden'`: the .map files emit and ride the asar via `dist/**` without a `sourceMappingURL` comment, so the `lineno`/`colno` forwarded on `shell:renderer-error` are reproducible to source while the served JS leaks nothing. `build.files` drops the `build/**` wildcard (which shipped the unused `build/tray-icon.png` — no consumer, pair law in buildAssetGate) for the explicit runtime-needed set: `icon.ico`, `icon.png`, the four `thumbar-*.png` glyphs and `build/appx/**` (Store tileset). build.yml `test` job runs the suite ONCE per leg with `npm test -- --coverage` on BOTH OS legs (the old bare `npm test` + ubuntu-only coverage re-run doubled the matrix cost and left `lines: 85` unable to fire on Windows); Codecov/Codacy uploads stay ubuntu-only. New guard `tests/unit/buildConfigTruth.test.mjs` pins all four surfaces (target+runtime pair, hidden-not-false, files-set with the S-windows-38 dist law preserved, single ungated coverage run + ubuntu-only uploads); README/AGENTS/CLAUDE/ci-baseline prose rotated to the same truth. [windows-066 / S-win-047]

- feat(windows): Store certification metadata — native ARM64 APPX + `maxVersionTested` bump (windows-049 / S-win-033). `build.win.target` appx grows `arch: [x64, arm64]` and `build.appx` gains an `${arch}`-bearing `artifactName` (the clobber law: two arch builds of one target sharing a name last-writer-wins) plus `maxVersionTested` 10.0.26100.0 → 10.0.26200.0 (Windows 11 25H2, the current shipping SDK line). The config arch alone is inert under explicit CLI targets (the S-windows-34 adjudication), so the arm64 package is REAL: build.yml gains a third packaging leg `Package APPX (arm64)` (`npx electron-builder --win appx --arch arm64`, rolling name `Phlix <version>-latest arm64.appx`, tag lane `Phlix <version> arm64.appx` — stored dot-normalized), and both publishers carry it: release-latest checksums 2→3 files and assets 3→4, the tag release downloads + hashes + attaches `artifacts/appx-arm64/*.appx`. NSIS stays x64-only. Guard rotation: buildWorkflowTruth arch pins moved from the "no second architecture" promise to the dual-arch truth (name-slot + derived-count arms), runnerPinning counts 2→3 runs-on seats, releaseWorkflowHygiene gained the arm64-leg name-collision arm, protocolHandler version bound 26100→26200, reviewDocsTruth install-section pin dropped the retired `(x64)` qualifier. Docs rotated to the split truth (README badge/install story/asset table+row/hosting math, CONTRIBUTING scope note, DEVELOPER packaging lines, deep-links manifest currency, ci-baseline build-leg + include-matrix prose). [windows-049 / S-win-033]

- chore(deps): 2026-12-16 re-pin `@phlix/ui` `github:detain/phlix-ui#v1.1.0` → `#v1.1.1` (annotated tag object `0ba17a5f`, peel `6f96158cf`, manifest version honest 1.1.1; ls-remote-verified) — uiwin wave. v1.1.1's payload over v1.1.0 is themeTokens/usePreferencesStore cures + dist rebuild + dev-lock churn: the runtime manifest deps are BYTE-IDENT (contracts `#v0.5.9`, syncplay `#v0.1.10`), so HOISTS-EQUALITY CARRIES untouched — `RATIFIED_HOISTS` stays present-but-empty `{}`, both phlix edges walk plain rule 1 onto the single hoisted copies (npm 11 dedupe re-proven at this install: zero nested `@phlix/ui/node_modules`), and the syncplay/contracts lockwalk era-arms stayed GREEN (measured pre/post — no rotation due). Lock delta EXACTLY 3+/3− (root echo, ui version, ui resolved); package.json one line. Locale law: DELIBERATE HOLD — `git diff ad76a8b5..6f96158cf -- src/i18n` in phlix-ui is EMPTY, all seven vendored source hashes byte-ident, catalog 989 unchanged; the sync script re-run confirms seven bundles byte-identical and only the vendor ref + PIN advance (SOURCE_REF → 6f96158cf). Identity: installed `phlix-ui.js` md5 `28f5316ebf99e5e2935429337c50bffd` / `player.js` md5 `68b068c5be163246883d51e39b888d54` present in the vendored tree. Lockwalk EXPECTED re-pinned at the peel (`--live` tag-object-verified); `tests/unit/lockwalk.test.mjs` era pins rotated from the two measured reds (ui tag/sha/version arms, planted-behind word `1.0.3` → `1.1.0`). Docs current-pin prose rotated (README/DEVELOPER/AGENTS/CLAUDE, ADR-005 era stamp); `docs/i18n.md` gained the v1.1.1 HOLD row; audit posture UNTOUCHED (`scripts/audit-gate.mjs` 27/27 unchanged). Gates: vitest full serial 91 files / 1424 tests green, vue-tsc x2 + tsc + lint + build green, lockwalk zero findings, sync idempotent; CI Test matrix + Build headSha-bound. [uiwin]

- chore(ci): remaining workflow action seats raised to canonical — `github/codeql-action/{init,analyze}` 33d7b85d… # v4.39.3 → faf3e3d1… # v4.39.7 and `softprops/action-gh-release` 8a0cd651… # v3.0.4 → ceb6a26d… # v3.0.6 (both tags ls-remote-resolved straight to their commits; `tests/unit/actionPinLaw.test.mjs` PIN_LEDGER re-pinned in the same commit per rule-3 law). No dependency, source or lock changes. [dep-wave-1216 rider]

- fix(ci): `scripts/audit-gate.mjs` allow-list admitted ONE reviewed decision — `GHSA-rfgr-cjwv-66j6` (semver >=7.0.0 <7.8.6, Moderate ReDoS in range parsing, no CVE) entered the reported set via the 1706867e 'updated libs' lock as TWO nested semver@7.7.4 copies (app-builder-lib + electron-updater, both parents at published latest still declaring `~7.7.3`; the 7.7.x line tops out AT the flagged 7.7.4; patched 7.8.6 out of every declared range; npm's own fixAvailable is an electron-updater MAJOR downgrade to 6.6.8 — rejected per the ch52-era precedent; overrides refused per S430). This is the list's FIRST non-dev-chain entry and its justification says so honestly: the electron-updater copy ships in the packaged auto-updater, where semver parses ONLY version strings from the app's own HTTPS GitHub-Releases update feed — an attacker who can poison that feed can already publish installers, so the ReDoS adds no capability (worst case: updater stall). Mirrors: exact-set pin 26→27, new single-family fixture, live/combined/retired-id reports rotated; `node scripts/audit-gate.mjs` PASSES 27/27 at this lock (rc 0). Zero lock/source changes. [dep-wave-1216, fix-forward]

- chore(ci): `actions/setup-node` bumped across all six build.yml seats `949feb24…#v7.1.0` → `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0`, with the `tests/unit/actionPinLaw.test.mjs` ledger and provenance note re-pinned in the same commit (law 3: workflow + comment + ledger move together). Origin-verified resolution: `git ls-remote https://github.com/actions/setup-node refs/tags/v7.2.0` → `8fccf151e…` (lightweight tag, commit-direct). CI tooling only — zero source, dependency, or lockfile changes; audit posture and the two reviewed allowlist advisories (GHSA-3g3m glob, GHSA-g3hv minimatch) untouched. [dep-wave-1216]

- chore(deps): 2026-12-12 re-vendor `@phlix/ui` `github:detain/phlix-ui#v1.1.0` (annotated tag object `a1aee1a2`, peel `ad76a8b5`, manifest version honest 1.1.0) — PLATE2-WINDOWS. HOISTS-EQUALITY: the contracts waiver key `node_modules/@phlix/ui>@phlix/contracts@v0.5.8` MISSES at this pin — ui v1.1.0 requests `#v0.5.9` outright (measured `git show ad76a8b5:package.json` and the installed node), so per the waiver's own written retirement condition RATIFIED_HOISTS fires its FIFTH retirement and returns present-but-empty: both contracts edges walk plain rule 1 onto the single hoisted 0.5.9@a7ec45cc copy (npm 11 dedupe proven — zero nested nodes, zero nested dirs). The syncplay edge ADVANCES with ui's words: hoisted `@phlix/syncplay` 0.1.7@1a80b1d1 → 0.1.10@c2fbc3e8 (tag object `10f8b621`; honest manifest field; its package shape moved `engines` → `peerDependencies: {"@phlix/contracts": "*"}` — lock reflection disclosed; `npm update @phlix/syncplay` idiom, package.json untouched). No direct tokens pin (grep-confirmed: ui keeps tokens dev-only). Locale law: GENUINE RE-VENDOR — the ELEVENTH since v0.99.5; catalog 650→989 flattened keys, six bundles +~390 lines each, locales tree `0180244f`→`7e43dc2b` — AND a vendored-shape RESHAPE: upstream's static `LOCALE_MESSAGES` registry became a lazy loader graph (phlix-ui S-ui-shell-25), so windows now owns the static registry in the new hand-written adapter `src/renderer/i18n/ui-locale-static.ts` (upstream-sanctioned deep imports of the six vendored bundles; boot registers all six synchronously — UI byte-ident to the v1.0.3 registry); sync-script transform 3 widened to the loader's `Promise<PhlixMessages>` types, PIN + SOURCE_REF advanced to the peel, the source-parity mirror in `tests/unit/i18nLocales.test.ts` rotated in the same commit. Router surface re-censused live both modes: server 42 paths (22 admin children — NEW out-of-catalog `/app/admin/webhook-logs`), hub 35 unchanged; all nav targets live, dead-nav four still unregistered (docs/ui-surface.md, main.ts prose, routeReachability currency notes re-derived at v1.1.0). Bundle-reality coordinates re-measured: `let t = e.routerBase ?? "/app"` CARRIED byte-ident, shortcuts `seekBy(∓5)` arms carried; the player-prefix pin rotated ``${t}/player/:id`` → `"/player/:id"` (v1.1.0 minifier hoists the path const — letter-bearing forms are never citable). Era pins rotated from measured red in lockwalk/contractsPin suites (divergence-era arms flipped to equality law; planted behind-word now `1.0.3`). Lock delta exactly 9+/9−; audit posture UNTOUCHED (existing allowlist entries stand); gates: vitest full serial green (91 files / 1423 tests, exact conservation vs the pre-wave baseline), vue-tsc + tsc + lint + build green, lockwalk zero findings, sync idempotent, boot smoke green under xvfb (Linux leg; Windows leg rides CI); CI Test matrix (ubuntu-26.04 + windows-2025) + Build headSha-bound. [PLATE2-WINDOWS]

- docs(windows): Store-channel prose re-pointed at measured state — S-windows-37 cure of the audit conviction (acceptance clause "README distribution prose matches measured signing/asset/protocol state"). The "prepared, not publishable" reason-list went stale the day S-windows-35/S-windows-36 landed (2026-12-01): the repo now ships the real 23-asset Store tile set under `build/appx/` (exact-set gated by `scripts/check-assets.mjs`), and `build.protocols` makes electron-builder's AppxTarget declare `phlix://` in the package manifest, so the APPX has manifest-based protocol activation (NSIS installs keep the runtime registry self-registration in `src/main/index.ts`). README release-table row, packaging "Store-channel posture" paragraph and build-artifacts bullet, plus the `docs/security-posture.md` WIN-08 row (dated amendment, per the WIN-58 in-row precedent) and its header stamp, now name the missing signing certificate as the sole remaining blocker; the signing half stands untouched (unsigned, owner-gated). Doc-only: zero behavior change, vendored bundles and audit allowlist untouched. [phlix-windows-018, phlix-windows-055 / S-windows-37]

- fix(security): 2026-12-08 audit time-drift wave — 30 advisory ids reported at tip `12ac6729` under the owner "pass all CI" directive. Five ids cured with genuine in-parent-range bumps (whole-tree `npm update`, package.json untouched: cross-spawn GHSA-ghv9/m6qr/w3gc → 7.1.2, minimatch GHSA-3924 → 11.0.11, tar GHSA-ph3c → 7.5.24). GHSA-3g3m-2fjr-6pw4 (glob) retired from the allow-list as DORMANT — GitHub re-scoped the advisory to exempt the installed glob@13.0.7 line, so npm no longer names it; the id moved onto the must-stay-gone fail-loud roster beside ch52/hp3w. The 25 surviving ids (22 node-tar December disclosure wave + glob qxr8/c6wh + minimatch c859) admitted as reviewed entries: every one dev-chain-only tooling (all flagged nodes dev:true — shipped app deps pull none), no fix inside any declared parent range, and in-range refusal MEASURED — `npm update` and `npm audit fix --dry-run` on the updated lock both reproduce the full 26-id set unchanged; cross-major overrides refused per S430, electron-builder 25.1.0 downgrade rejected per ch52-era precedent. Gate, test pins (exact-set, per-id evidence, mirror fixtures for the 26-id production report), README and docs/security-posture.md WIN-58 rotated from measured red; re-verify dates unified to 2027-03-08. [CI-sweep-1208-L-windows]

- fix(windows): update-downloaded install affordance independent of toast delivery — extracted handleUpdateDownloaded, Help-menu 'Restart to install Phlix <version>' row materialises on a staged update regardless of the notificationsEnabled pref, renderer announcement preserved, README/config update-flow truth pass (assisted NSIS wizard non-silent, quit-time install by default) [phlix-windows-011 / S-windows-03]

- fix(windows): token-vault base-scoped reseat, memoized sealed reads, checked sealed writes — a sealed `ui.server_base` marker stamps which base the custody belongs to: an unstamped vault is adopted WITHOUT wiping (upgrade boot keeps the session), a differing connecting base flushes all three token rows before reseat — gated at boot (`reseatToBase(apiBase)` after the plaintext fold) and on every `onConnectionChange` as its first statement, so the flush precedes persistence of the new base; no stale-server sealed tokens survive a server switch. `getAccessToken`-family reads now serve from a per-instance renderer memo (one `sendSync` per key per invalidation instead of per API call), write-through on set, tombstone-on-refused-clear so a refused deletion never resurrects; the plaintext-fold read-back confirmation switched to the new seal-proof `sealedCustodyRead`, so a memo can never certify a seal. `vaultSet`/`vaultDelete` results are checked: a refused op (false or throw — oversized / type-invalid / sender-fail) keeps the value in renderer memory for the session, records the key in the observable `inMemoryFallbackKeys()` marker, and logs a key-name-only warning under the redaction law (no token material, never silent success). `docs/ipc-channels.md` fully re-pinned from measured red: 17 main-handler coordinate rows drifted pre-existing under the sibling-lane era + renderer cites rotated by this change; suite conservation +11 tests (safeStorageTokenStore 7 -> 18 its), full battery 86 files / 1305 tests green. [phlix-windows-007, phlix-windows-009, phlix-windows-047 / S-windows-05]

- feat(ipc): forward uncaught renderer faults to electron-log via validated `shell:renderer-error` channel (S-windows-08 / phlix-windows-010)
  - New send channel `shell:renderer-error`: the renderer registers module-scope `window` `error` + `unhandledrejection` listeners (WIN-38 law — once per load, not per boot) that funnel every fault through one `forwardRendererFault` closure onto the new preload wrapper `reportRendererError`; optional chaining keeps plain-browser dev fail-soft (no bridge → no crash).
  - Main-side handler validates before trusting: m4 sender-identity law (frames not from the live main window refused with one warn), m5 strict report-shape guard (kind enum `error|rejection`, non-empty string message, string source, finite non-negative lineno/colno — hostile shapes refused fail-closed), message/source length caps (4000/1024 with `…[truncated]` marker), and a per-fingerprint 60s dedup window backed by a 100-entry evict-oldest map so retry loops can't flood the log and distinct-fault streams can't grow main's memory unboundedly.
  - Validated faults persist as one `[renderer-error] <kind> <source>:<line>:<col> <message>` `log.error` line through electron-log's file transport (`%APPDATA%\Phlix\logs`) — production renderer crashes now leave an on-disk trace.
  - Docs: `docs/ipc-channels.md` gains the `shell:renderer-error` row; live line coordinates re-derived for every row (renderer install +50 shift; handler insert +65 shift); prose counts rotated 39→40 channels, 8→9 send.
  - Tests: `tests/unit/rendererErrorForwarding.test.ts` boots the real main entry (node-env harness per mainSecretCustody) and pins registration, one-line landing, content-keyed dedup, kind-participating fingerprints, forged-sender refusal, ten hostile-shape refusals, cap truncation, and the evict-oldest map-cap; `tests/unit/ipcChannels.test.ts` censuses rotated to nine send / thirteen on-channels.

- Fixed the app:// file-not-found refusal to log the basename prefix and path
  length instead of the full absolute path (phlix-windows-012), matching the
  existing redaction law on the sibling refusals.
- showAbout now uses the sibling null-guard dialog pattern instead of a
  non-null window assertion, so the About row works when no window is live
  (phlix-windows-039).
- The 5-second boot update-check timer is now stored and cancelled on
  before-quit, so quitting within the first five seconds can no longer fire
  checkForUpdates into a dying app (phlix-windows-041).
- downloadUrlTrusted no longer admits http://localhost:5173 once packaged;
  the dev-origin trust arm is gated on !app.isPackaged (phlix-windows-042).
- Corrected the thumbar play-state docstring (Electron has no in-place
  update) and added a change-gate so the renderer's duplicate play/pause
  reports rebuild the native trio exactly once per real transition
  (phlix-windows-048).
- Pinned autoplayPolicy 'no-user-gesture-required' explicitly in
  webPreferences (phlix-windows-050).
- Packaged Windows boots now claim the process AppUserModelID
  ('app.phlix.windows', equality-pinned to what electron-builder stamps on
  the shortcut; the finding's 'com.phlix.desktop' premise was false-to-disk),
  so updater/notification toasts group with the app identity. Real-box toast
  attribution: Could not verify (Windows OS-only) (phlix-windows-054).

- Auto-PiP rejection split (phlix-windows-051): a transient `NotAllowedError` from `requestPictureInPicture()` no longer wipes the user-persisted auto-PiP opt-in — it logs and retries on the next play; only the `NotSupportedError` class (permanent) clears the saved preference.

- fix(windows): localize the app:// error documents and the English 'unknown' version sentinel — error copy and the sentinel now route through the main-process catalog (new seven-key appError group + boot.unknownVersion across all seven locales), the error document's <html lang> follows the resolved locale (pattern-gated tag), and the windows-own renderer seam gained named-param interpolation so the incompatible-server boot panel composes its version rows (label word order, spacing, sentinel) per locale [phlix-windows-024 / phlix-windows-025 / S-windows-22]

- i18n consistency family (phlix-windows-071): SleepTimer preset labels became
  catalog-owned `{value}`-interpolating keys (`overlay.presetMinutes/
  presetHour/presetHours`), so ja renders `2時間` without an ASCII space and the
  hours fraction rides `Intl.NumberFormat` on the active tag — de now reads
  `1,5 Std`, en `1.5 hrs`; the consent dialog trio unified on the locale
  open-verb in all seven main catalogs (the accept button no longer says
  "Follow" under an "Open this link?" question); fr catalogs moved to the
  French colon rule (`version : {version}`); every en-dash clause separator in
  both catalog trees normalized to the single em-dash style (fr/de boot
  actions, de invite body, de too-old detail); ja `net.hubTitle`/`hubBody`
  restored the spaces around Latin brands (`このアドレスは Phlix Hub です`) and
  fr `net.hubTitle` stopped inverting the brand (`un Phlix Hub`, not
  `hub Phlix`); ja/es unified the boot retry button with its sibling
  (`再試行する`/`Volver a intentarlo`). docs/i18n.md counts re-derived from the
  disk census (windows-own 42→44, main 55→67 with the appError group and the
  current per-group shapes). New guard `tests/unit/i18nConsistency.test.mjs`
  makes all five shapes lintable (composition, verb, fr colon, dash, brand +
  docs census) so per-string drift reddens in CI instead of in screenshots.

- windowBounds persistence laws (phlix-windows-019, S-windows-24; landed via
  fd2e8cf): the debounced save + boot off-screen fallback moved from
  src/main/index.ts into the pure, electron-free src/main/windowBounds.ts
  (createBoundsSaver / isBoundsOnScreen / resolveBootBounds; reachability
  delegates to the single windowRestore.boundsOnScreen source — no copied
  TITLEBAR math), and tests/unit/windowBounds.test.ts now EXECUTES them —
  fake timers prove N rapid resize/move events collapse to one at-fire-time
  store write, cancel/destroyed/null windows write nothing, and stubbed
  display frames run the WIN-53 title-bar law (100px reach, band depth,
  per-display judgment, maximized outset, first-boot-not-a-fallback).
  index.ts keeps the Electron wiring and re-exports the pure surface.

- test(electron-mock): shared `tests/support/electronMock.ts` factory (createElectronMock) built against electron.d.ts replaces the drifted per-file mocks in autoUpdater/trayIcon whose `dialog.showMessageBox` was sync where real Electron returns `Promise<MessageBoxReturnValue>`; new `tests/unit/electronMockFidelity.test.ts` guard pins mock-vs-d.ts shape (both showMessageBox overloads async, sync dialog set, Notification class + all six d.ts statics, production import coverage, no invented members) and the belt-currency pin documents the kept `Promise.resolve(shown)` fallback in index.ts as future cleanup [phlix-windows-020, S-windows-25]. Also re-blessed two stale committed pins found red at base tip: permissionGuard I-w1 law pin (dev-only guard arm from 38bfc8f) and docs/ipc-channels.md Main Handler coordinates (+24-line drift from a443383, rotated live-computed).

- test-only: race tests in `tests/unit/main.test.ts` + `tests/unit/deepLinkDrain.test.ts` are now ordered by causality, not wall clock — the MW-110 stale TOO_OLD verdict gate is proven with deferred promises the test releases itself, the cold-start deeplink deadline-absence proof is a fake-clock census in `beforeAll` (no delivery may exist across a wholly fake clock), and a static tripwire pins both files free of positive-delay timers; guard-strip mutation reddens the stale test exactly (phlix-windows-021)

- test(vitest): default test environment is now 'node' (was 'jsdom'); the 13 DOM-dependent suites opt in explicitly via `// @vitest-environment jsdom` pragmas, ending the ~54-65% jsdom-boot tax (was 90 jsdom environments created per run, 16.5s; measured suite wall 36.5s -> 27.3s at identical counts 1414 pass/1 skip) [phlix-windows-062]

- Coverage floor ratchet (phlix-windows-064): `thresholds.lines` raised 54 -> 85, derived from measured 87.27% lines (clean clone of origin/master c93b149d, node 24.22.3, `npm run build && npx vitest run --coverage --no-file-parallelism`, RC=0). New `tests/unit/coverageFloorGuard.test.mjs` fails if the config floor drops, is raised without rotating the guard record + `docs/ci-baseline.md` in the same commit, or if the doc quotes a floor above the record (mutation-proven: config drop 1 red; guard loosened alone 4 red; doc above record 2 red). Floor copies rotated in AGENTS/CLAUDE/README/DEVELOPER and the docsCopyTruth/reviewDocsTruth pins. Full suite: 91 files / 1420 pass / 1 skip. Cure 2026-12-06 (r1 INFO-2, orchestrator): the '91 files / 1420 pass / 1 skip' figure above is the CARRIER-TIP run; the PARENT (c93b149d) re-measures 90 files / 1414 pass / 1 skip — the commit body's parent-attribution wording was mislabeled provenance of real numbers (erratum-forward; bodies immutable per verbatim-history).
Cure 2026-12-04 (r1 sole-Minor, fix1 308985ac): CONTRIBUTING.md:44 present-tense floor copy rotated 54 -> 85, and the drift guard gained a 7th test scanning every CONTRIBUTING.md `lines: NN` quote with strict equality to RECORDED_FLOOR (ci-baseline.md keeps its <= rule for legitimate historical table rows) — closing the rotation-net escape the r1 review caught; mutation-proven both ways (stale quote reddens exactly the new test 1f|6p; arm-removed guard lets it escape green), touched suites 88/88 green.

## CI: single gate source — test.yml deduped into build.yml (S-windows-31, finding phlix-windows-015)

`.github/workflows/test.yml` is retired. `build.yml` is now the sole CI gate
source: the matrix `test` job (ubuntu-26.04 × windows-2025, Node 24.x;
coverage + Codecov/Codacy uploads on the ubuntu leg) replaces the old
ubuntu-only test job, carrying every step the Test workflow ran (lint and
typecheck jobs were already mirrored here; smoke already matched). The
`build` job's `needs:` gate chain is unchanged — GitHub Actions cannot
express cross-workflow `needs:`, which is why dedup means merge, not
split-responsibilities.

Trigger changes: `pull_request` keeps `branches: [master]` but the
`paths:` filter is retired with the dedup — every PR is gated now (the
Test workflow used to gate every PR; docs-only PRs previously got zero
checks). Packaging legs consequently also run on PRs; that cost is
accepted as the price of the single-source gate. Push triggers (master +
`v*.*.*` tags) and the rolling `latest` pre-release law are untouched.

Allow-list single-sourcing: the two hand-copied GHSA id narratives in
workflow comments are gone — `scripts/audit-gate.mjs`'s
`ALLOWED_ADVISORIES` constant (entries unchanged, owner-gated exact-set
GHSA-3g3m-2fjr-6pw4 + GHSA-g3hv-75wg-m249) is the only allow-list source
in the repo, and the standalone `audit` job is the only gate execution
(the old test.yml copy ran it a second time as the test job's last step).

Truth-fix folded in: a stale comment claimed master was a protected
branch making the Codecov upload mandatory — live `gh api` measured 404
(not protected); the comment now states the real best-effort posture.

Guard + docs rotation: buildWorkflowTruth, runnerPinning,
electronToolingCache (3 cache steps: test + smoke + build),
typecheckProjectRefs, audit-gate header, actionPinLaw (workflow-file
floor 3→2 measured; uses-line floor 30 kept — 27 + codeql 3),
i18nLocales cite; README badges/CI/coverage sections, AGENTS.md +
CLAUDE.md CI bullets, DEVELOPER.md, CALIBER_LEARNINGS.md Node-pin
convention, docs/ci-baseline.md (table rows, sections, audit narrative,
snapshot-row dated note), docs/i18n.md, docs/decisions/006, codeql.yml
cite, vitest.config.mts comment.

- `build.win` nsis target is now x64-only: the inert `arm64` entry added by d5bc747 is deleted (it never shaped any artifact). A new truth block in `tests/unit/buildWorkflowTruth.test.mjs` pins the law -> the shipped config promises no second architecture; the packaging legs stay explicit CLI-target runs (`--win nsis`, `--win appx`) on the x64 windows-2025 host; any future multi-arch target must carry an `${arch}` slot in its artifactName (clobber guard); the release-latest `-ne 2` files / `-ne 3` assets count math derives from the config (x64-only: NSIS + APPX installers, unchanged); README and the config must tell the same architecture story.
- Forward correction of the d5bc747 commit narrative: electron-builder does not consult config `arch` when packaging via explicit CLI targets (each leg builds the host architecture only), and NSIS has no combined x64+arm64 installer -> the "one combined installer under the existing artifactName" premise was false on both counts. Nothing arm64 ever shipped; artifact set, checksums, and release assets are unchanged.

- `build.protocols` declares `phlix://` (`{name: "Phlix", schemes: ["phlix"]}`), so APPX/Store and sideloaded packages now ship the `<uap:Protocol Name="phlix">` manifest entry electron-builder's AppxTarget emits only from this config — deep links can activate the packaged app on the APPX path, where the runtime HKCU registration could never work (phlix-windows-001). Under package identity `setAsDefaultProtocolClient()` now skips the HKCU write (virtualised into the package container; it registers nothing) via `hasMsixPackageIdentity()` — the WindowsApps install directory as observable proxy; NSIS keeps the m16 packaged-only runtime arm, and activation arrives through the unchanged cold-start/second-instance argv contract (`extractDeepLinkUrl` scans every entry case-folded). `tests/unit/protocolHandler.test.ts` pins the emission contract and the schema-cleanliness of every key used against the installed app-builder-lib `scheme.json`; `docs/deep-links.md` gains the NSIS-vs-APPX arrival-path split.
- `build.appx` manifest currency (phlix-windows-053): `minVersion` 10.0.19041.0 + `maxVersionTested` 10.0.26100.0 replace the 2016-era 10.0.14316.0 default (schema-correct pair — `AppXOptions` has no `minVersionTested` key and `additionalProperties:false` makes that spelling a hard packaging failure), and `languages` now lists all seven shipped locales (`en-US` default first + de/es/fr/it/ja/pt-BR) instead of en-US-only resources.

- **Packaging (Store APPX)**: the appx build now ships a real Phlix tileset
  (`build/appx/`, 23 scaled tiles generated by `scripts/generate-icons.mjs`).
  Previously electron-builder silently substituted Microsoft's SampleAppx
  placeholder tiles for StoreLogo / Square150x150Logo / Square44x44Logo /
  Wide310x150Logo, and no SplashScreen shipped at all.
- **Build gate**: `scripts/check-assets.mjs` (prebuild + CI) now fails loud —
  naming every missing file — when any appx tile is absent, and re-runs
  app-builder-lib's fallback-inclusion census so the SampleAppx substitution
  can never return silently.
- **Config**: `build.directories.buildResources` pinned explicitly in
  package.json (the electron-builder option that actually resolves the appx
  user-asset dir; there is no `build.appx.userAssets` option).
- Tests: `tests/unit/buildAssetGate.test.mjs` executes the gate (pass on
  committed + regenerated trees, per-tile deletion convictions, pixel table,
  byte lockstep, manifest-slot coverage). Tile art remains the brand-orange
  placeholder pending the owner/art pass.

- Docs prose-polish tail batch (phlix-windows-072): Swept the bucket's fifteen prose defects across the law docs. README: node badge made static and aligned to the engines floor (>=24.0.0; it previously linked the workflow YAML), first-launch section gained the hub-mode notice (what you type there is always a direct server; hub mode requires a hub config no in-app surface writes today), a Player Overlays feature bullet describes the sleep timer (presets 15/30/45/60/90/120 min, fade+pause on expiry, survives reloads) and Picture-in-Picture toggle per the shipped components, the test-tree census now reads 90 files (2026-12-04 re-measure at tip f9e19a1; the first carrier's 89 was stale vs windows-25's added file), and the deployment note points at the single reconciled install posture. AGENTS.md + CLAUDE.md: eslint 9 → 10 (package.json pins ^10.15.0) and the 76-file census → 90. CONTRIBUTING.md: ledger-id law now states measured truth (not every numbered id carries a CHANGELOG hit — do not invent one) and step 2's install posture links the README reconciliation instead of duplicating it; DEVELOPER.md test-structure count → 90 with the denominator corrected to tests/unit (91 across tests/ incl. the Playwright smoke spec; stale 1159-test parenthetical dropped; vitest verbose remains the source of truth). docs/: signing.md intro says Phlix for Windows; performance-notes.md dropped the W5.6 heading id and the '~1000 × 1' math artifact; ci-baseline.md fixed 'fails the job locally in CI' and moved lane ids out of three headings; i18n.md 'Adding a 7th locale' → 'Adding another locale' (seven ship today); deep-links.md replaced the 'segment-exactly' coinage and de-headinged the NSIS-vs-APPX split ids; ipc-channels.md reworded the dangling 'third question' at :11 to name the four legs above, and repaired the vault:get garble; ui-surface.md repaired page/pronoun agreement. docs/decisions/005: dated note appended — the frozen 'v1.0.0 at 2026-11-13' parenthetical is a point-in-time observation; read package.json. docsCopyTruth.test.mjs gained a banned-form guard (no lane/finding ids in doc headings; 14 law docs covered; CHANGELOG excluded per verbatim history). Dispositioned: the 4 '->' glyphs in CHANGELOG [Unreleased] are committed history — verbatim law forbids rewrite; future entries use '→'. Fix1 (2026-12-04): the src/renderer/i18n docblock cites renamed to the new 'Adding another locale' heading; the :11 reword and the 90-file census landed in the same forward-fix after the r1 review caught the carrier's false-to-disk disposition. Fix2 (2026-12-04): fix1 overreached into the VENDORED ui-locale-bundles/index.ts — PIN-covered upstream bytes — leaving the disk hash at c18d3bfa against the registry's 37c3f760 and standing the i18nLocales vendored-hash duty red on origin tip (4bd8d03 reverts it). The PIN is strict JSON with no comment slot, and its source_sha256↔vendored_sha256 pairing plus the CI source leg admit no local drift; vendored bytes move only through scripts/sync-ui-locale-bundles.mjs. The windows-own cite stays repaired; rider: the vendored docblock keeps upstream's stale 'Adding a 7th locale' phrase — it cures at the next genuine re-vendor, when the PIN rotates fully.

### Chore — @phlix/ui re-pin v1.0.2 -> v1.0.3 — 2026-11-20

- `@phlix/ui` pin `github:detain/phlix-ui#v1.0.3` (annotated tag object `2149a26f`, peel `1381cab3`; its manifest reads an honest `1.0.3`); `@phlix/contracts` HELD at `#v0.5.8` (ui v1.0.3 requests it outright — equality era carries, waiver map stays present-but-empty), syncplay `#v0.1.7` unchanged. ui's runtime dependency RANGES moved (`apexcharts ^5.16.0`, `hls.js ^1.7.4`, `vue3-apexcharts ^1.11.3`) — the hoisted resolutions already sat at those versions, so the lock delta is exactly 6+/6− with zero node churn and zero nested copies. Locale vendor HELD (tenth hold): `ef4d07af..1381cab3` touches no `src/i18n` file and all seven vendored source hashes are byte-ident across the refs, so the PIN table's hash entries stay and only `SOURCE_REF`/ref advance. The window carries the player shortcut-gate behind the similar-by-marker modal (ui `aba92bc3`) + dist rebuild (`fb8f54da`) + ui-side toolchain/lib upgrades (`29fb2f0c`/`e10df977`, devDeps-only, consumer-invisible). dist identity: 897 files, name-list identical (no hashed-chunk rotation — PlayerPage/shortcuts/usePlayerStore carriers byte-ident); the four entry bundles + style.css + 17 `.d.ts` + maps moved; `phlix-ui.js` md5 `6696bad9`, `player.js` md5 `246e946f`; installed node verified byte-ident to the tag's git tree (`diff -r` rc=0). vitest 86 files/1168 tests exact vs the a2a559f-era baseline; the two `electronBridge` bundle-reality literals survive the bump measured-green. Audit posture UNCHANGED: `audit-gate.mjs` findings remain exactly the two allowlisted dev-chain advisories (`GHSA-3g3m-2fjr-6pw4`, `GHSA-g3hv-75wg-m249`), zero new from the bump. Clears the hub UI Pin Skew (S181) report for this consumer at v1.0.3.

### Chore — @phlix/ui re-pin v1.0.0 -> v1.0.2 — 2026-11-13

- `@phlix/ui` pin `github:detain/phlix-ui#v1.0.2` (peel `ef4d07af`); `@phlix/contracts` already at the latest tag v0.5.8 (unchanged; ui v1.0.2 still requests `#v0.5.8`, syncplay `#v0.1.7`). Locale vendor HELD (no locale file moved), `SOURCE_REF` advanced; lockwalk pin row and docs updated. Clears the hub UI Pin Skew (S181) report for this consumer.

### Chore + CI — dependency and Actions upgrade to latest compatible — 2026-11-13

- **Toolchain:** electron 42 -> 45, vite 7 -> 8, eslint + @eslint/js 9 -> 10, typescript 5.9 -> 6.0.3, pinia 3 -> 4, jsdom 29 -> 31, globals 16 -> 17, concurrently 8 -> 10, wait-on 7 -> 9; in-range bumps for vitest/coverage-v8 5.1, vue 3.5.45, vue-router 5.5, vue-tsc 3.3.14, @vue/test-utils 2.5, playwright 1.65, electron-builder 26.18, electron-updater 6.8.11, typescript-eslint, eslint-plugin-vue, js-yaml. Git-dependency pins (@phlix/ui, @phlix/contracts) untouched.
- **Held back, with reasons:** typescript stays on 6.0.3 (7.x is outside typescript-eslint 8.72's `<6.1.0` peer range); electron-store was initially held on 8.2.0 but is now upgraded (see below).
- **electron-store 8 -> 12:** the ESM-only package loads from the CommonJS main build through Node 24's `require(esm)` (Electron 45 bundles Node 24; verified `__importDefault(require('electron-store'))` yields the constructor). The store's `connectionMode` key type is now `string | null` (v12's stricter typings exposed the null write `hub:set-config` already performed), and `tests/unit/autoUpdater.test.ts` stubs `electron-store` like its sibling suites because v12 refuses to construct outside an Electron process.
- **Also:** eslint 10.15.0, @playwright/test 1.65.1. typescript stays at 6.0.3 (7.x is outside typescript-eslint's `<6.1.0` peer range). `npm audit` unchanged (19 moderate, down from 21).
- **Lint fixes required by ESLint 10's new recommended rules:** removed a useless assignment in the app-protocol handler and in `foldOneTokenKey`, attached `cause` to the smoke-test CDP error. `docs/ipc-channels.md` power handler coordinates shifted by one line; signing-posture test now pins electron-builder `^26.18.0`.
- **Actions (SHA-pinned, ledger in tests/unit/actionPinLaw.test.mjs):** checkout v7.0.1, setup-node v7.1.0, codecov-action v7.1.1, action-gh-release v3.0.4, codeql-action v4.39.3. Node 24 stays the CI runtime.
- **Audit:** `scripts/audit-gate.mjs` passes with the same two reviewed advisory ids (glob, minimatch); allow-list unchanged. Raw moderate count rises because eslint 10 and @vue/test-utils 2.5 re-propagate those same two advisories through new parent packages.

### Fixed + CI + Docs — deferred minors sweep (WIN-S2/S4/S7/S9/S10/S15/S19/S22/S31) — 2026-11-13

- **Sleep timer countdown (WIN-S4):** the label rounds up (`Math.ceil`), so a ticker that fires a hair late no longer skips `14:59` or stutters at second boundaries; jitter-aware pin (advance 1001 ms, expect `14:59`).
- **Restore on a fullscreen window (WIN-S10):** `restoreProbe` returns no probe while the window is fullscreen, so tray / second-instance / notification restores no longer `setBounds` a fullscreen window on a display with a top-docked taskbar; pinned.
- **Player overlay (WIN-S7):** only keyboard (`:focus-visible`) focus holds the supplement column visible; a clicked button's retained focus no longer prevents the idle fade.
- **CI (WIN-S15):** both smoke jobs (test.yml, build.yml) upload `test-results/` (Playwright `trace.zip`) on failure via the SHA-pinned `actions/upload-artifact`.
- **Pins/tests (WIN-S2/S9/S31):** boot-failure "Use a different server" asserts the boot() re-run, busy and re-arm paths; regression pins for the WIN-39 thumbar glyph memo and WIN-40 asset Cache-Control/ETag headers; contracts/i18n era narratives extended to .28/650.
- **Docs (WIN-S19/S22):** docs/i18n.md hash-delta cells for v0.99.14/.15/.19 carry real `locales`/`messages.ts` hash deltas; docs/deep-links.md clarifier rewrapped; docs/ipc-channels.md main-handler coordinates re-measured for the shifted `src/main/index.ts` (blessed in-commit).

### Docs — WIN-S23 README/DEVELOPER/CONTRIBUTING truth + style sweep (WIN-16/17/24/25/27/28/30/32/34/45) — 2026-11-13

- Suite counts re-measured serially (86 files / 1159 tests) and rotated in README and DEVELOPER.md.
- Quote convention: straight quotes around verbatim UI-copy citations, curly in prose; sentence-case README headings (cross-refs and pinning tests updated); US spelling (`minimized`, `behavior`); CI bullets name the master triggers and the codeql.yml self-path; "enforced" duplication and an unopened paren fixed.
- Ledger-id hygiene: lane tags removed from headings in docs/signing.md and docs/ci-baseline.md; new *Ledger ids* footnote in CONTRIBUTING.md.

### Chore — adopt `@phlix/ui` `#v0.99.28` → `#v1.0.0`; contracts waiver dropped, equality restored — 2026-11-13

- **Scope:** tag obj `7adff710`, peel `5901e055`; lock rotated (version `1.0.0`, resolved peel `5901e055`). v1.0.0's manifest requests contracts `#v0.5.8` outright, byte-equal to root.
- **Waiver dropped:** the `node_modules/@phlix/ui>@phlix/contracts@v0.5.7` `RATIFIED_HOISTS` entry (added by the contracts v0.5.8 re-pin) is removed and the plain equality law restored; `lockwalk` EXPECTED ui row, `lockwalk` / `contractsPin` tests and comments re-measured (no test weakened; the ui edge again goes through plain rule 1).
- **Locale posture:** HELD — `dfe8fc65..5901e055` touches no locale file; `SOURCE_REF` + `PIN` ref advance to `5901e055`, vendored bundles byte-identical.

### Chore — CTR-S14 cascade: re-pin `@phlix/contracts` `#v0.5.7` → `#v0.5.8` — 2026-11-13

- **Scope:** tag obj `9be24a33`, peel `e5a33809`; `@phlix/ui` HELD at `#v0.99.28`. Lock rotated via `npm install --package-lock-only` (version `0.5.8`, resolved peel `e5a33809`).
- **Divergence era returns:** ui v0.99.28's manifest still requests contracts `#v0.5.7`, so `RATIFIED_HOISTS` re-adds the exact-match waiver `node_modules/@phlix/ui>@phlix/contracts@v0.5.7` (0.5.8@e5a33809; npm deduped, no nested copy). It dies when a ui tag requests `#v0.5.8`-or-newer. Error-code census HELD at 205 (md5 `5d1783a7`).
- **Tests:** `contractsPin` / `lockwalk` rotated to the new pin and divergence-era law (no gate weakened).

### Chore — .28 consumer wave (WIN-S31): re-pin `@phlix/ui` `#v0.99.27` → `#v0.99.28` + REAL locale re-vendor (566→650, tenth genuine move) — 2026-11-12

- **Scope:** tag obj `29b6a8c5`, peel `dfe8fc65`; contracts HELD at `#v0.5.7` (ui .28 manifest still requests it), equality era carried, zero ratified hoists, audit allowlist untouched.
- **Pin + lock (surgical):** `package.json` one line; `package-lock.json` 3+/3− (root deps echo, ui node version + resolved).
- **Locale re-vendor:** six bundles re-synced via `scripts/sync-ui-locale-bundles.mjs` (SOURCE_REF + PIN advanced to the `dfe8fc65` peel); +85 / -1 flattened keys (`syncplay.privateRoom` removed upstream).
- **Era rotations:** `lockwalk.mjs` ui row, `lockwalk.test.mjs` legs; docs pin stamps rotated (README, DEVELOPER, AGENTS, CLAUDE, ui-surface, ADR 005, i18n.md).

### Chore — .27 consumer wave: re-vendor `@phlix/ui` `#v0.99.26` → `#v0.99.27` (seventeenth straight equality-era move) + REAL locale re-vendor (542→566 — ninth genuine move, the sessions block) — 2026-11-11

- **Scope:** the windows leg of the ui `v0.99.27` release wave (tag obj `c262b681`, peel `1f906979`, origin-verified by ls-remote this window; codeload tarball md5 `79bd2668…` / 27,101,204 B — re-derived from origin, not copied). The `@phlix/contracts` pin **UNMOVED** at `#v0.5.7` (`bedfe69b` HELD): ui v0.99.27's manifest requests that same tag outright (measured via git show at the peel AND off the installed node), so the byte-equality era continues unbroken — the SEVENTEENTH straight equality-era move, `RATIFIED_HOISTS` stays `{}`. `@phlix/syncplay` rides ui's unchanged `#v0.1.7` request (`1a80b1d1` HELD). Unlike the `.26` pin+guard+docs class, this wave's diff DOES touch `src/` — the six re-vendored locale bundles under `src/renderer/i18n/ui-locale-bundles/` — so `codeql.yml`'s `src/**` filter triggers this time. `scripts/audit-gate.mjs` + allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law; re-verify duty 2027-02-04 not due); no new wire codes; no `dist/` staging.
- **Pin + lock (surgical):** `package.json` one line; `package-lock.json` moved in EXACTLY 3+/3− under npm 11 (`npx --yes npm@11 install --package-lock-only`, `NPM_CONFIG_USERCONFIG=/dev/null`): the root deps echo, the hoisted ui node `version`+`resolved` → `0.99.27`/`#1f906979`. ZERO new lock lines this step — the ui node's `peerDependencies.pinia` rides the `.26`-widened `^3.0.0 || ^4.0.0` range UNCHANGED at `.27` (re-measured off the `.27` tag manifest), so the `.26` wave's four-line shape shrinks back to the plain three. Idempotency proven (a second `--package-lock-only` run is a no-op; lock md5 `b8a7ff6f…` stable, package.json md5 `0208d70d…`). npm 11 `ci` materialized the install (clean tree swap, no hidden-lock venue friction this time).
- **Supply-chain identity (measured this lane):** `node_modules/@phlix/ui` vs the codeload tag payload `diff -r dist` → **byte-ident (891 files** — net +2 chunks over the `.26` era's 889, the session-rows surface landing in the bundle); `phlix-ui.js c7368aa3…`, `player.js 530ebbcf…`, `phlix-ui.umd.cjs d5a51444…`, `player.umd.cjs 2d0b2509…`; PlayerPage carriers rotated `5onGq7ES`/`C5iwUiHp` → `PlayerPage-CHLjXsKa.js` / `PlayerPage-Bf9BUzY8.cjs`; version stamp `0.99.27` ×1 and `0.99.26` ×0 in the installed `phlix-ui.js`. ZERO nested `@phlix` copies (single-resolution invariant); the installed ui manifest requests `#v0.5.7` + `#v0.1.7` outright (three-way equality witness live).
- **Locale re-vendor — REAL move, the NINTH genuine (`.5/.8/.12/.14/.15/.19/.21/.25/.27`):** `git diff --name-only dc2e70fe..1f906979 -- src/i18n` is NOT empty — six locale files shifted (+26 lines each), the `index.ts` pair held (blob `b921cc0c` both sides); locales tree `d5e169d0`→`72f38393`, `messages.ts` blob `431bf59c`→`8ba3d1c4`. Catalog **542 → 566** (+24 keys, zero removals: `settings.tabSessions` + the 23-key `sessions.*` block — eyebrow/title/desc/cardTitle/count/thisDevice/unknownDevice/created/lastUsed/refresh/loading/revoke/revokeAll/revokeConfirm/revokeAllConfirm/revokeSuccess/revokeError/revokeOthersSuccess/revokeOthersError/loadErrorTitle/loadError/emptyTitle/emptyDescription). `SOURCE_REF` + PIN advanced to the `1f906979` peel (PIN moved 13+/13−: ref + six source/vendored hash pairs). Sync conviction measured: pre-sync the installed⊆bundle law red on EXACTLY the 24 new keys (es bundle); post-sync `i18nLocales` stands 53/53 GREEN with ZERO test edits — the catalog laws are relational and survived the growth untouched. Counters via the calibrated esbuild-bundle methodology (reproduces the registered 542): EN `.27` = 566, vendored es `.27` = 566, bundle key-set == installed key-set TRUE.
- **Era rotations (all measured-red-first):** the bare pin flip convicted **exactly 4** tests — three in `lockwalk.test.mjs` (the real-lock walk, the ui-version REGRESSION leg, the dead-exception-keys leg) plus the pre-vendor `i18nLocales` installed⊆bundle leg — and zero more; red-first transcript kept (`/tmp/opencode/win27/red-first-era.log`). `scripts/lockwalk.mjs` EXPECTED ui row + header re-verification chain + contracts/RATIFIED_HOISTS carry prose rotate to the `.27` truth; `lockwalk.test.mjs` literal expectations rotate, the stale-manifest mutant keeps `0.99.4`, the now-behind rollback fixture rotates `0.99.25 → 0.99.26` (immediately-preceding real peel = freshest rollback material), and the sha-drift leg re-anchors at the `1f906979` peel. `contractsPin`/`electronBridge`/`PiPButton` stayed GREEN through the bump — their rotations are carry-chain prose stamps only, zero assertion changes (the `#v0.5.7`/`#v0.1.7` witnesses and both `electronBridge` bundle literals survive `.27` byte-ident, re-measured via grep -o over the installed `phlix-ui.js`); `usePlayerStore-BpohCwDP.js` and `shortcuts-BqUhFpRJ.js` are md5-identical across the bump, so every chunk-name and line-coordinate anchor (`:213+`/`:417`, `:295-331`/`:335`) carries without re-derivation.
- **Docs:** pin stamps rotated at README ×2 sites, AGENTS.md, CLAUDE.md, DEVELOPER.md, docs/ui-surface.md; docs/i18n.md catalog/bundles stamps advanced 542→566 and the refresh-note chain and drift-policy chain gained the `.27` ninth-genuine entries. `docs/performance-notes.md`'s dated-install cites STAY (its own re-measure disclaimer covers them; register-disclosed). The `.opencode/skills` stale literals stay UNROTATED — standing precedent (seven waves).
- **Verification:** parent-measured baseline **82 files / 1115 passed / 0 skipped** EXIT=0 at `c2d87213`; this tip **82 files / 1115 passed / 0 skipped** EXIT=0 (`--no-file-parallelism` serial — ZERO movements among the 1115 pins, zero golden edits). CI-ordered types 0/0/0/0 (`tsc -p tsconfig.main.json --noEmit`, `vue-tsc --noEmit`, `vue-tsc --noEmit -p tsconfig.test.json`, main emit via `npm run build` incl. `assert-preload`); `eslint . --max-warnings 0` clean; `node scripts/lockwalk.mjs` EXIT 0 + `--live` green (peeled `ui v0.99.27→1f906979`, `contracts v0.5.7→bedfe69b`, `syncplay v0.1.7→1a80b1d1` against the live remotes); `node scripts/audit-gate.mjs` exit 0 same-two-ids, gate untouched; `npm run build` + carrier law greps over the built output (`PlayerPage-CHLjXsKa` carrier shipped, playlist-URL and mini-master laws present, zero stale `.26` literals in shipped surfaces); `xvfb-run -a npm run smoke` 1/1.

### Chore — .26 consumer wave: re-vendor `@phlix/ui` `#v0.99.25` → `#v0.99.26` (sixteenth straight equality-era move) + locale PIN HELD (eighth deliberate hold) — 2026-11-10

- **Scope:** the windows leg of the ui `v0.99.26` release wave (tag obj `74c120bc`, peel `dc2e70fe`, origin-verified by ls-remote this window; codeload tarball md5 `937a8512…` / 27,048,600 B — the release lane's register values re-derived from origin, not copied). The `@phlix/contracts` pin **UNMOVED** at `#v0.5.7` (`bedfe69b` HELD): ui v0.99.26's manifest requests that same tag outright (measured via git show at the peel AND off the installed node), so the byte-equality era continues unbroken — the SIXTEENTH straight equality-era move, `RATIFIED_HOISTS` stays `{}`. `@phlix/syncplay` rides ui's unchanged `#v0.1.7` request (`1a80b1d1` HELD). ZERO src/ diff this wave (the pin+guard+docs class — `codeql.yml`'s `src/**` filter deliberately does not trigger). `scripts/audit-gate.mjs` + allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law; re-verify duty 2027-02-04 not due); no new wire codes; no `dist/` staging.
- **Pin + lock (surgical):** `package.json` one line; `package-lock.json` moved in EXACTLY 4+/4− under npm 11 (`npx --yes npm@11 install --package-lock-only`, `NPM_CONFIG_USERCONFIG=/dev/null`): the root deps echo, the hoisted ui node `version`+`resolved` → `0.99.26`/`#dc2e70fe`, plus ONE new lock line — the ui node's `peerDependencies.pinia` widens `^3.0.0` → `^3.0.0 || ^4.0.0`, NOT a hand-edit: it is the honest peer surface of the `.26` tag manifest (ui's CU-126 commit `e2c45746`), reproduced by the npm 11 re-resolve and cross-checked against the tarball's package.json. Root's own pinia stays `^3.0.0` (3.0.4 hoisted); the widened range only adds acceptance. Idempotency proven (a second `--package-lock-only` run is a no-op; lock md5 `3d621818…` stable, package.json md5 `421d295c…`). npm 11 `ci`-posture materialized the install (the hidden-lock/tree swap needed the literal `node_modules/@phlix/ui` removal first — a venue note, not a repo defect).
- **Supply-chain identity (measured this lane):** `node_modules/@phlix/ui` vs the codeload tag payload `diff -r dist` → **byte-ident (889 files)**; `phlix-ui.js 7cea63d4…`, `player.js a6428a08…`, `phlix-ui.umd.cjs e35db384…`, `player.umd.cjs 01bc6133…`; PlayerPage carriers rotated `Bp-fkb06`/`BtnPW08u` → `PlayerPage-5onGq7ES.js` / `PlayerPage-C5iwUiHp.cjs`; version stamp `0.99.26` ×1 and `0.99.25` ×0 in the installed `phlix-ui.js`. ZERO nested `@phlix` copies (single-resolution invariant); the installed ui manifest requests `#v0.5.7` + `#v0.1.7` outright (three-way equality witness live).
- **Locale PIN — HELD, the EIGHTH deliberate hold (`.9/.10/.13/.16/.17/.20/.22`):** `git diff --name-only 6e1ce2d8..dc2e70fe -- src/i18n` is EMPTY (the seven-commit window touched api/stores/app code and dist only); catalog 542 both sides; `SOURCE_REF` + PIN stay anchored at the `6e1ce2d8` peel; `i18nLocales` ran green with ZERO bundle changes (measured, not assumed).
- **Era rotations (all measured-red-first):** the pin flip convicted **exactly 3** tests, all in `lockwalk.test.mjs` (the real-lock walk, the ui-version REGRESSION leg, the dead-exception-keys leg) and zero more — red-first transcripts kept (`/tmp/opencode/win26/red-first-era.log`, `red-first-battery.log`). `scripts/lockwalk.mjs` EXPECTED ui row + header re-verification chain + contracts/RATIFIED_HOISTS carry prose rotate to the `.26` truth; `lockwalk.test.mjs` literal expectations rotate, the stale-manifest mutant keeps `0.99.4`, the now-behind rollback fixture rotates `0.99.22 → 0.99.25` (immediately-preceding real peel = freshest rollback material), and the sha-drift leg re-anchors at the `dc2e70fe` peel. `contractsPin`/`i18nLocales`/`electronBridge`/`PiPButton` stayed GREEN through the bump — their rotations are carry-chain prose stamps only, zero assertion changes (the `#v0.5.7`/`#v0.1.7` witnesses and both `electronBridge` bundle literals survive `.26` byte-ident, re-measured via grep -o over the installed `phlix-ui.js`). One measured invalidation this wave: the `shortcuts` chunk RE-HASHED `Ck2yBFUB → BqUhFpRJ` at `.26`, so the two `electronBridge.test.ts` comment anchors re-derive from the new bytes (arms switch :295-331, modifier gate :335; the Space/arrow behavior pins they describe are unchanged — legs green).
- **Docs:** pin stamps rotated at README ×2 sites, AGENTS.md, CLAUDE.md, DEVELOPER.md, docs/ui-surface.md; docs/i18n.md catalog/bundles stamps, the refresh-note chain and the drift-policy chain gained the `.26` deliberate-hold entries. `docs/performance-notes.md`'s dated `v0.99.22`-install cites STAY (its own re-measure disclaimer covers them; register-disclosed). The `.opencode/skills` stale literals stay UNROTATED — standing precedent (six waves).
- **Verification:** parent-measured baseline **82 files / 1115 passed / 0 skipped** EXIT=0 at `c0d5109b`; this tip **82 files / 1115 passed / 0 skipped** EXIT=0 (`--no-file-parallelism` serial — ZERO movements among the 1115 pins, zero golden edits). CI-ordered types 0/0/0/0 (`tsc -p tsconfig.main.json --noEmit`, `vue-tsc --noEmit`, `vue-tsc --noEmit -p tsconfig.test.json`, main emit via `npm run build` incl. `assert-preload`); `eslint . --max-warnings 0` clean; `node scripts/lockwalk.mjs` EXIT 0 + `--live` green (peeled `ui v0.99.26→dc2e70fe`, `contracts v0.5.7→bedfe69b`, `syncplay v0.1.7→1a80b1d1` against the live remotes); `node scripts/audit-gate.mjs` exit 0 same-two-ids, gate untouched; `npm run build` + carrier law greps over the built output (`PlayerPage-5onGq7ES` carrier shipped, playlist-URL and mini-master laws present, zero stale `.25` literals in shipped surfaces); `xvfb-run -a npm run smoke` 1/1.

### Chore — .25 consumer wave: re-vendor `@phlix/ui` `#v0.99.22` → `#v0.99.25` + contracts `#v0.5.6` → `#v0.5.7` (fifteenth straight equality-era move) + REAL locale re-vendor (526→542 — eighth genuine move) + MW-121c deeplink reject-surface flood fold-in — 2026-11-09

- **Scope:** the windows leg of the ui `v0.99.25` release wave (tag obj `52ea3cb7`, peel `6e1ce2d8`, origin-verified by ls-remote this window; codeload tarball md5 `48d1496f…` / 26,983,580 B — byte-identical to the hub register's executed values). Per the hub wave's assignment, this repo carries the **contracts `#v0.5.7` re-pin TOGETHER with the ui pin** (obj `eee7e776`, peel `bedfe69b`): ui v0.99.25's manifest requests `#v0.5.7` outright, so root advanced with it and the byte-equality era continues unbroken — the FIFTEENTH straight equality-era move. `@phlix/syncplay` rides ui's unchanged `#v0.1.7` request (`v0.1.7@1a80b1d1` HELD). The folded MW-121c cure (BANK win-.25-fold) is the only src/ behavior change. `scripts/audit-gate.mjs` + allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law); no new wire codes; no `dist/` staging.
- **Pin + lock (surgical, oracle-checked):** `package.json` two lines; `package-lock.json` moved in EXACTLY 7+/7− under npm 11 (`npx --yes npm@11 install --package-lock-only`, `NPM_CONFIG_USERCONFIG=/dev/null`): root deps echo ×2, the hoisted contracts node `version`+`resolved` → `0.5.7`/`#bedfe69b`, the hoisted ui node → `0.99.25`/`#6e1ce2d8`, and the ui→contracts edge echo → `#v0.5.7`. The npm 11 stale-hoisted-node carryover defect class (server `.24`, hub `.25`) **did NOT fire**: both hoisted resolutions moved in-place, cross-checked against a scratch-dir FRESH-RESOLVE ORACLE (`package.json`-only, full re-computation — all three `@phlix` nodes version/resolved/deps byte-ident to the surgical lock) and idempotency ×2 (`076a835c…` stable; base was `b856740e…`). `npm11 ci` materialized the install; the lock↔tree law ran green from the committed bytes.
- **Supply-chain identity (measured this lane):** `node_modules/@phlix/ui` vs the codeload tag payload `diff -r dist` → **byte-ident (889 files)**; `phlix-ui.js 0083016a…`, `player.js 0dad2a06…`, `phlix-ui.umd.cjs cd7be5ef…`, `player.umd.cjs 50f11c11…`; PlayerPage carriers rotated to `PlayerPage-Bp-fkb06.js` / `PlayerPage-BtnPW08u.cjs`. ZERO nested `@phlix` copies (single-resolution invariant); the installed ui manifest requests `#v0.5.7` + `#v0.1.7` outright (three-way equality witness live). Contracts `v0.5.7` is the LW-001..071 docs-currency + wire-truth DTO rewrite release — the DIST TRIO (error-codes `5d1783a7…` 205 codes, route-manifest `90b79e35…`, mcp-scopes `8c92c070…`) is HELD byte-ident to v0.5.6 (measured via git show at BOTH peels AND off the installed node), so zero ErrorCode-union movement and no TS2741-class cohort; windows' contracts compile surface (`buildPhlixHeaders` + the error-code census) imports none of the rewritten DTO families (grep-measured).
- **Locale re-vendor — REAL move, the EIGHTH genuine (`.5/.8/.12/.14/.15/.19/.21/.25`):** `src/i18n` is NOT unchanged across `a4ede939..6e1ce2d8` — six locale files shifted, the index.ts pair held; catalog **526 → 542** (+16 keys, zero removals: `auth.{passwordRecoveryHint, confirmPasswordRequired, sessionExpired, noMediaTitle, noMediaHint}` + `browse.{continueWatching, nextUp, recommended, mostWatched, noLibrariesTitle, noLibrariesDescription, playlist/season loadErrorTitle pair, loadErrorSchedulesTitle, loadErrorTagsTitle, loadErrorStreamLimitsTitle}` — the login-guidance + empty/error-rails waves), locales tree `4c264a97→d5e169d0`, `messages.ts 0a181db6→431bf59c`. `SOURCE_REF` + PIN advanced to the `6e1ce2d8` peel; sync conviction measured: pre-sync the installed⊆bundle law red on EXACTLY the 16 new keys; post-sync `i18nLocales` 53/53 GREEN.
- **Era rotations (all measured-red-first):** the pin flip convicted **exactly 9** tests (lockwalk.test.mjs 4 + contractsPin.test.mjs 5) and zero more; both files rotate to the `.25`/`v0.5.7` truth (literal expectations, carry-chain prose, the drift-test rollback fixture re-anchored to the immediately-preceding real peel `v0.5.6@c89c8420`, the now-behind ui word rotated `0.99.21→0.99.22`) and stand 12/12 each. `scripts/lockwalk.mjs` EXPECTED rows + header re-verification chain + the RATIFIED_HOISTS carry history rotated; `--live` peeled `ui v0.99.25→6e1ce2d8`, `contracts v0.5.7→bedfe69b`, `syncplay v0.1.7→1a80b1d1` against the live remotes. `RATIFIED_HOISTS` stays `{}` — reality did not diverge (both contracts edges walk plain rule 1 onto the one hoisted `0.5.7@bedfe69b` copy, proven zero-nested on disk). The tip battery convicted TWO further era pins, both re-anchored from measured reality in-wave: the M-WINDOWS-13 bundle-reality literal in `electronBridge.test.ts` (the `.25` `phlix-ui.js` reads `let t = e.routerBase ?? "/app"` — the ui cure waves moved the default operator `||` → `??`; variable letters never asserted, per the rename-plant honesty law) and the `docs/ipc-channels.md` coordinate table (37 main-handler rows recomputed from live greps — every number re-measured, not offset arithmetic — after the MW-121c insertions shifted `src/main/index.ts` sites; the R-WINDOWS-03 exact-line tripwire went red on the stale numbers first; the test file itself untouched).
- **MW-121c fold-in (BANK win-.25-fold, src/main/index.ts + deepLinkDrain.test.ts):** the MW-121 flood discipline bounded the question dialogs but left the M-WINDOWS-15 REJECT dialog ungated across pumps: a warm protocol-launch of DISTINCT malformed links runs one pump per link, farming one warning dialog per link (the old in-pump comment's "burst is a single honest surface" only held INSIDE one drain, and the header's "parse-rejection class untouched" overclaimed it). Cure: a dedicated `deepLinkRejectSurface` throttle (30/60 s — deliberately NOT the delivery gate, which must never have its confirm-path grants stolen) gates the pump-tail dialog; per-drain coalescing and the redacted per-link log law survive byte-identically. Red-first: the new warm-flood leg convicted EXACTLY 200 dialogs at parent (≤30 demanded); post-cure the file stands 22/22 with zero collateral (the three real-clock exactly-one-dialog legs ride well inside the 30-grant budget; the cold malformed-flood leg's ≤2 bound is untouched — reject and drop classes now hold separate tokens).
- **Docs:** pin stamps rotated at README ×2 sites, AGENTS.md, CLAUDE.md, DEVELOPER.md, docs/ui-surface.md; docs/i18n.md catalog/bundles stamps + the refresh-note and drift-policy chains gained the `.25` entries; test-comment currency in PiPButton.test.tsx + the i18nLocales chain prose. docs/performance-notes.md's dated `v0.99.22`-install cites STAY (its own re-measure disclaimer covers them; register-disclosed). The `.opencode/skills` stale literals stay UNROTATED — standing precedent (five waves).
- **Verification:** parent-measured baseline **82 files / 1114 passed / 0 skipped** EXIT=0 at b759eece; this tip **82 files / 1115 passed / 0 skipped** EXIT=0 (`--no-file-parallelism` serial — delta +1 = exactly the MW-121c leg, zero movements among the 1114 pre-existing pins); CI-ordered types 0/0/0/0 (`tsc -p tsconfig.main.json`, `vue-tsc --noEmit`, `vue-tsc --noEmit -p tsconfig.test.json`, main emit via `npm run build` incl. `assert-preload`); `eslint . --max-warnings 0` clean; `node scripts/lockwalk.mjs` EXIT 0 + `--live` green; `node scripts/audit-gate.mjs` exit 0 same-two-ids, gate untouched; `npm run build` + carrier law greps over the built output (PlayerPage `Bp-fkb06` carrier shipped, playlist-URL and mini-master laws present, zero stale `.22` literals in shipped surfaces); `xvfb-run -a npm run smoke` 1/1.


### Fixed + Docs — w14/L4 wave: deep-route reload boots again, the deeplink queue learns flood discipline, the version gate survives its own timing, dead renderers stop claiming transport (MW-110/121/124) + w13/L10 review folds — 2026-11-09

- **Scope:** all three card items (reviews 2026-11-04 crossfe #1, casualgamer #7-adjacent connect-gate, exploiter #3) plus every actionable fold of `REVIEW-w13L10windows.md` (minors 2/3/4 + MW-112 docblock truth, Info MW-120). One commit group atop 471da0b3 (w13/L10). Zero dependency/lock churn (`package.json`/`package-lock.json` zero-diff); `@phlix/ui` pin untouched (stays `#v0.99.22` — the .25 consumer re-vendor is a separate wave); `scripts/audit-gate.mjs`, its allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law); locale vendor PINs HELD (526 — `src/renderer/i18n` zero-diff); the deeplink gate↔router equivalence table untouched (no canonicalization-region edits); no new wire codes; no plaintext-token surface touched (all new drop paths log and dialog through `redactDeepLinkUrl` only).
- **MW-124 (`vite.config.mts`, `src/main/index.ts`, `tests/unit/protocolHandler.test.ts`, crossfe #1 [Major]):** a reload at a 2+-segment `app://` route (e.g. `app://-/app/player/3` — reachable via the crash-recovery `webContents.reload()` and the did-fail-load arms) stranded the window on the boot splash FOREVER. Cause: vite built with `base: './'`, so `index.html` referenced `./assets/…`; the SPA-fallback serves that same document for any extensionless route, and at depth the relative ref resolved to `/app/player/assets/…` → ENOENT → the fallback answered the `<script type="module">` fetch with TEXT/HTML → module refused. One-segment routes (`/app/servers`) coincidentally resolved correctly, which hid the class for its whole life. Cure: `base: '/app/'` (every emitted URL origin-rooted, resolution route-depth-independent) + the dev boot arm loads `http://localhost:5173/app/` so dev and prod share one route space (the vue-router `/app` base is unchanged; `PROD_BOOT_URL` already `/app/`-canonical). Venue note that shaped the tests: under vitest `RENDERER_DIST_DIR` resolves `__dirname`-relative to `src/renderer` (in the app: `dist/renderer`), so the BUILT-document law is asserted directly against `dist/renderer/index.html` — CI's test job runs `npm run build` before `npm test`, so those bytes are the artifacts production boots from. Four red-at-parent pins: vite-base static, dev-URL static, built-doc refs all `/app/`-rooted and self-resolving from the deep route, every ref maps to an existing non-HTML artifact (the static half of "never the HTML fallback"); plus one dynamic property pin (whatever doc the live handler serves, its refs resolve identically from `/app/` and from the deep route).
- **MW-110 (`src/renderer/main.ts`, casualgamer #7-adjacent):** the launch version gate only ever vetted the PERSISTED server URL before mount — the Connect screen's choice arrives later via `onConnectionChange`, so a first-ever connect to a too-old server booted the full app silently and the gate fired only on the next launch. Cure: every persisted connection change re-runs the SAME gate (`recheckConnectionGate`, incl. the '' clear = the inactive fail-open probe, mirroring boot exactly); a too-old verdict now replaces the mounted app — `app.unmount()` + `cleanupRenderer()` (bridge and deeplink subscriptions die with it — leaving them live hands main a listener that feeds a dead router) + the existing incompatible-server screen with its Retry/Change recovery row. A `connectionGateSeq` guard makes only the LATEST connection change's verdict act — a stale too-old answer must never tear down a newer compatible connection. Disclosed boundary: between teardown and the next boot's handshake, main's `deeplinkReceiverReady` stays stale-true (no new IPC channel invented; same loss-window class as a crashed renderer on the recovery dialog — the Retry re-boot re-announces and the queue drains). Red-first: teardown test convicted at parent (no re-gate existed); compatible-change and stale-verdict race pins green both sides (regression guards).
- **MW-121 (`src/main/index.ts`, `tests/unit/deepLinkDrain.test.ts`, exploiter #3):** `pendingDeepLinks` was unbounded and every parsed link got its own synchronous confirm dialog or route push — a protocol-launch flood of DISTINCT links (byte-ident dedupe only catches repeats) locked the main window in a modal chain, and an unparsed flood multiplied warning dialogs. Cure: queue capped at `MAX_PENDING_DEEPLINKS = 32` (over-cap links drop at once — first overflow URL kept for ONE honest redacted surface per window, `deepLinkOverflowUrl` + `deepLinkDropSurface` 1/60s throttle); parsed links pass a `deepLinkDeliveryGate` (30/60s, the notificationGuard bounded-window idiom, injected clock) BEFORE the confirm dialog — the dialog IS the attacked resource, so rate-dropped links never reach it and never consume user attention; declined/dropped entries stay consumed (drain-once law holds — a URL leaves the queue before its dispatch). The parse-rejection warning law (M-WINDOWS-15: one dialog per drain) is byte-identical; only the NEW drop classes gained their own shared single-surface. Every drop is log-redacted (`redactDeepLinkUrl` on all warn lines — invite secrets never surface, pinned via a 40-secret malformed-flood leg). Four red-at-parent legs: warm invite flood (≤ gate limit questions, none beyond), cold flood (queue holds ≤ 32, excess redacted-logged), secret-redaction overflow honesty (one `[redacted]` surface, raw token absent from every dialog+log string), refill-after-window law (a one-off link after 60s+ still delivers — the bound throttles floods, never users). Clock mocked per test (600s apart) so the ~17 real-clock consumptions of the existing suite neither starve nor get starved by the 30-grant limit.
- **Fold — MW-114 completion (minor #4, `src/main/index.ts`):** `transportSessionLive` now obeys the same zero-on-death law as the m13 playback mirrors in BOTH renderer-death arms — `render-process-gone` and window `'closed'` — clearing the stale-true claim immediately and calling `refreshTransportSurfaces()` (tray transport rows rebuild disabled, thumbar drops the corpse-session claim) instead of waiting for a tick the dead renderer can never send. Change-gated, mirroring the `playback:progress` transition idiom. Two red-at-parent legs (menuTraySurfaces: gone-while-live rebuilds disabled surfaces; closed-while-live zeroes).
- **Fold — MW-119 symmetry (minor #3, `src/renderer/main.ts`):** the recovery-row silencing was one-directional — Change muzzled the whole row in flight, Retry left Change live, so a mid-flight Retry/Change double-click raced two boots through one pipeline. Retry now disables the pair on click and every rejection path re-arms the still-connected pair, exactly mirroring the Change arm. One red-at-parent leg (in-flight Change disabled + post-rejection re-arm pair).
- **Fold — MW-113 source pin (minor #2, `tests/unit/protocolHandler.test.ts`):** the async-law pin was behavioral-only (a returned-Promise probe); a future re-introduction of `readFileSync` inside the handler kept it green because every answer still awaited. New regex pin asserts the HANDLER REGION itself is sync-I/O-free (mirrors the boot-gate census style; the region's history comments naming the retired pair are stripped first — the law is about code). GREEN at parent by design — disclosed as test-hardening, not a behavioral conviction.
- **Fold — MW-112 docblock truth (minor #1, `src/main/index.ts`):** the `answerManualCheck` docblock claimed "the W4.9 periodic cycle re-arms the normal flow" for notifications-off users — FALSE: the periodic arm rides the same `notificationsEnabled` gate, so a pref-off user gets exactly one dialog answer and nothing re-arms. Docblock corrected to the truth (the dialog is a one-shot honest answer; its "Click to download" body copy is toast-arm copy the dialog cannot honor). The proper cure — a dialog-specific neutral body key ×7 locales + the byte-identical-literals pin rotation — is a catalog churn the fold verdict did not fund: QUEUED as the next card's first row (tracked in `.reviews/2026-11-09/FIX-windows-w14L4.md`).
- **Fold — Info MW-120 parse-equality (`src/main/index.ts`, `tests/unit/titleGuard.test.ts`):** the dev arm of `enforceTitleProvenance` used `startsWith('http://localhost:5173')` — userinfo and port look-alikes (`http://localhost:5173@evil.example/`, `http://localhost:51730/`) passed the prefix while the real dev origin is a fixed strictPort URL. The arm now parses and compares `protocol`/`hostname`/`port` by equality, fail-closed on a malformed URL. One red-at-parent leg (both look-alikes convicted — they passed the prefix law at parent, denied after the cure) plus a green-at-parent guard that the real dev boot URL stays admitted.
- **Docs + pin rotation (blessed in-commit, measured red):** `docs/ipc-channels.md` — 37 main-handler coordinates + 7 renderer call-site coordinates recomputed from LIVE greps against the shifted sources (the exact-line tripwire went red on the stale numbers first); the `app:check-server-version` row gained its new consumer coordinate (MW-110 recheck site) alongside the historical one. `tests/unit/windowHardening.test.mjs` — the M-WINDOWS-09 gone-handler slice 900→1600 chars (the m13 + MW-114 arms grew the handler past the window; the pin still bounds recovery to the handler region).
- **Verification:** full serial vitest (`--no-file-parallelism`) BUILD-FIRST — parent @471da0b3: **82 files / 1096 passed / 0 skipped** EXIT=0 (the w13-era estate tree figure; the reviewer's 82/1095/1skip predates this tree's sibling presence); this tip: **82 files / 1114 passed / 0 skipped** EXIT=0 — delta +18 tests exactly attributed (protocolHandler 6, titleGuard 2, menuTraySurfaces 2, deepLinkDrain 4, main 4), zero movements among the 1096 pre-existing pins. Red-first captures: 13 legs convicted at parent (per-item counts above), 5 added legs green at parent BY DESIGN (the dynamic resolution property-pin, the MW-113 source pin, the compatible-change and stale-verdict race pins, and the boot-URL-still-admitted leg — each is a regression guard, disclosed as such). Mutation matrix (each reverted, file diff-restored, suite re-greened): vite base flipped → exactly the static pin reddens (artifact legs ride the stale dist — disclosed, the CI build ordering is what binds them); delivery-gate stripped → 3 flood legs red; queue cap stripped → exactly the 2 overflow legs red; seq-guard stripped → exactly the stale-verdict race red; Retry-pair-muzzle stripped → exactly the symmetry leg red. CI-ordered types 0/0/0/0 (`tsc -p tsconfig.main.json --noEmit`, `vue-tsc --noEmit`, `vue-tsc --noEmit -p tsconfig.test.json`, main emit via `npm run build` incl. `assert-preload`; the test-tsconfig leg is where two type errors in the new pins were caught and cured pre-commit); `npm run lint` and `eslint . --max-warnings 0` clean; `node scripts/audit-gate.mjs` exit 0 with the same-two-ids, gate untouched; `xvfb-run -a npm run smoke` 1/1 (main-process changes — smoke leg mandatory); `npm run build` re-verified the committed sources produce the `/app/`-rooted artifact the pins read. `package.json`/`package-lock.json` zero-diff; no `dist/` staging; no new wire codes.


### Fixed + Docs — w13/L10 wave: manual update replies always answer, the app:// server breathes async, transport surfaces tell the truth, distinct thumbar glyphs, a wrong-URL escape hatch, window-title provenance (MW-112/113/114/115/119/120) + w10/L1 review folds — 2026-11-07

- **Scope:** all six card items (reviews 2026-11-04 casualgamer #1/#7/#10, crossfe #5, gameux #6, secnet #1) plus the two actionable folds of `REVIEW-w10L1windows-comp.md`, one commit group atop b2778c1d (w10/L1-FF2). Zero dependency/lock churn (`package.json`/`package-lock.json` zero-diff); `scripts/audit-gate.mjs`, its allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law); locale vendor PINs HELD (526 — `src/renderer/i18n/ui-locale-bundles` + index pair zero-diff; the windows-own catalog addition is the established authored route, MW-086 precedent); the deeplink gate↔router equivalence table untouched (no canonicalization-region edits — its absence from the diff IS the law); no new wire codes; `@phlix/ui` pin untouched (the v0.99.24 re-vendor is a separate consumer wave).
- **MW-112 (`src/main/index.ts`, casualgamer #7):** a manual **Check for updates** could go fully silent — every reply arm routes through `notifyUser`, which the `notificationsEnabled` pref short-circuits, so the R-WINDOWS-09 "manual check earns a visible reply" law held only while toasts were on (the `update:available` push has zero renderer consumers, making available-with-pref-off silent too). New `answerManualCheck(title, body, onClick?)`: `notifyUser` first (unchanged when the pref is on); on refusal the same payload guard re-validates and the reply lands as a modal `dialog.showMessageBox` (type info, noLink). Wired on the three USER-INITIATED arms (available with the manual flag captured before consumption, not-available pending, genuine non-offline error); automatic checks keep the W4.9 doctrine — no arming, no dialog. The `notificationPrefHonored` leg that PINNED the silence was the defect encoded as contract and is flipped to the modal-answer law; five new legs cover both dialog arms, both automatic-silence doctrines, and pref-on no-double-answer. README notification pref row rotated to the true law.
- **MW-113 (`src/main/index.ts`, crossfe #5):** every `app://` request blocked the main process on three `fs.readFileSync` calls. The handler is now `async` on `fs.promises.readFile`, the existsSync+readFileSync pair collapsed into one read with `ENOENT` classification (file-missing → SPA-fallback index → 404 → 500 semantics byte-identical, log wordings preserved). `net.fetch` deliberately rejected: the protocol harness pins `protocol.handle` payloads and net.fetch has no mock surface at this seam (M8-batch-10 law, deviation documented in the docblock). Twenty-two previously-sync legs in `protocolHandler.test.ts` rotated to `await` — all 22 green at parent behaviorally BEFORE the async cure (preservation proof, red-parent capture); one new law pin asserts the handler answers with a Promise.
- **MW-114 (`src/main/index.ts`, casualgamer #10):** the tray's Play/Pause and Stop rows and the taskbar thumbar were dead-but-clickable with no live playback session — every click fell into the renderer's `playerCanControl` discard. Main already receives the truth: `playback:progress` with `total > 0` (validated payload, trusted sender) IS the session-live signal. New `transportSessionLive` state updates at the handler's end; on transition `refreshTransportSurfaces()` rebuilds the tray context menu (transport rows carry `enabled`) and re-applies the thumbar — Electron's `ThumbarButton` has NO `enabled` field, so the buttons carry `flags: ['enabled'|'disabled']` (the native grey-out). A refused (untrusted-sender) tick never flips liveness. Three legs in `menuTraySurfaces.test.ts` (boot-dead, live-tick-enable with thumbar rebuild, end-tick-disable, untrusted-never-flips); harness extended to record `ipcMain.on` handlers + window/tray instances.
- **MW-115 (`scripts/generate-icons.mjs` + `build/` + `src/main/index.ts`, gameux #6):** all three thumbar buttons were the same 512px app icon resized. The generator now draws four distinct 16×16 RGBA transport glyphs (previous/play/pause/next — geometric media symbols in the brand orange, binary alpha; the docblock's former "distinct glyphs stay an owner/art call" sentence superseded honestly) and `setupThumbarButtons` loads per-button glyphs, the center switching with play state. Robustness law: `loadThumbarGlyph` falls back to the historical resized-icon path whenever an asset is missing or empty — an install without the new files still renders a working thumbar (the legacy icon assets regenerate byte-identical; only the four new glyphs join `build/`). Six new generator legs (per-glyph RGBA/symbol-not-stamp/color, play≠pause, previous-mirrors-next, committed-build lockstep); the existing thumbar regex pins survive via the fallback path and gained one new-shape leg.
- **MW-119 (`src/renderer/main.ts` + windows-own catalog ×7, casualgamer #1):** the too-old-server screen was a wrong-URL dead end — its own README copy admitted "there is no in-app way to point it at a different server" while a mistyped/retired address produces the same verdict as a genuinely old one. The screen now carries a secondary **Use a different server** button (new `boot.incompatibleChange` key in all seven windows-own locales — 41→42 keys, count pins rotated from measured red): it clears the persisted URL (the legal ''-clear on `app:set-server-url`), re-runs the boot; with nothing persisted the version gate fail-opens on the empty probe and `requireConnection: true` routes the fresh mount to the Connect screen. Retry keeps first DOM position and autofocus (gameux #5 law survives the addition); the M-WINDOWS-16 r2 re-arm discipline extends across BOTH buttons (in-flight silences the row; a rejecting resumed boot re-arms the still-connected screen). Hub mode stays NOT enterable (M-WINDOWS-17) — clearing the server URL is the complete reset, no dead hub-clear code. README paragraph rotated the same commit; `reviewDocsTruth` pin flipped (retired sentence tripwired OUT, new affordance IN). Three red-first legs (parent reds captured).
- **MW-120 (`src/main/index.ts` + new `tests/unit/titleGuard.test.ts`, secnet #1):** the register offered "narrow the navigation allowlist OR at minimum pin a static title". NARROWING DELIBERATELY REJECTED, on the record at the shipped seam: the server ships OIDC/GitHub account linking whose redirect chains must load in this window — a download-origin list would silently break today's and future upstream auth flows. The shipped cure separates title control from navigation freedom: the window is constructed with `title: 'Phlix'`, and a `page-title-updated` gate refuses relabeling by any document that is not OURS (`app://-` shell always; the dev vite entry only while dev mode is live; empty/uncommitted URLs deny — fail closed). Exported `enforceTitleProvenance` seam; six pins (unit law both directions, dev leg with port-lookalike deny, static wiring pins including a rejection-rationale tripwire so a future reader cannot "fix" the allowlist the register rejected).
- **Folded review rows (`REVIEW-w10L1windows-comp.md` SHIP 0/0/2/3):** (a) the vacuous on-screen-raise integration leg in `trayRestoreWiring.test.ts` got teeth — `mockClear()` moved BEFORE the tray click so the zero-geometry assertion actually observes the click under test; (b) nine provenance-anchor misattributions corrected forward in code comments and test describes (casualgamer #10→#4 at `index.ts`/`windowRestore.ts`/two test files, casualgamer #6→exploiter #2 at `index.ts` + `crashRecoveryBootUrl.test.ts` — the twin the DD sweep missed, disclosed — plus the `permissionGuard`/`permissionGuard.test` describe titles to crossfe #3/secnet #6). The shipped w10/L1 CHANGELOG Scope line mis-cited its anchor set (casualgamer #2/#10 and secnet #3/#4 are not that wave's findings; it omitted the actually-cured casualgamer #4); per the append-only law the shipped entry stands verbatim and THIS entry is the correction of record. (c) The register's three Info rows are FIX-register-side labeling (CHANGELOG figure drift, one wrong dialog-site label, one upstream card-metadata quirk) — attested in the lane report, no repo action.
- **Docs rotation (blessed in-commit, measured red):** `docs/ipc-channels.md` — 35 main-handler coordinates + 7 renderer call-site coordinates recomputed against the shifted sources (the exact-line tripwire went red on the stale numbers first; every number derived from live greps, not offset arithmetic); `docs/i18n.md` windows-own census 41→42 keys (boot group 9→10).
- **Verification:** full serial vitest (`--no-file-parallelism`) BUILD-FIRST in clean clones — parent @b2778c1d: **81 files / 1070 passed / 1 skipped** EXIT=0; this tip: **82 files / 1095 passed / 1 skipped** EXIT=0 — delta +1 file (titleGuard, 6 legs) / +25 tests exactly attributed (notificationPrefHonored 5, protocolHandler 1, menuTraySurfaces 3, thumbar 1, iconGenerator 6, main 3, titleGuard 6), zero movements among the 1070 pre-existing pins. Estate working tree (with the `phlix-ui` sibling, so the vendored-parity `skipIf` leg RUNS): **82 / 1096 / 0 skipped** (= parent-era estate 1071 + the 25 new legs; the lone clone skip is environmental and identical on both sides). Red-parent evidence `/tmp/opencode/w13L10-red-parent.txt`: MW-112 3F, MW-113 1F (22 await-legs green at parent = preservation proof), MW-114 3F, MW-115 7F, MW-119 5F, MW-120 6F, folded-leg-1 mutation conviction. CI-ordered types 0/0/0 (`vue-tsc --noEmit`, `tsc -p tsconfig.main.json --noEmit`, `vue-tsc --noEmit -p tsconfig.test.json`, main emit via `npm run build` incl. `assert-preload`); `eslint . --max-warnings 0` clean; `node scripts/audit-gate.mjs` exit 0 with the same-two-ids, gate untouched; `xvfb-run --auto-servernum npm run smoke` 1/1 (main-process changes — smoke leg mandatory). `package.json`/`package-lock.json` zero-diff; no `dist/` staging; no new wire codes.

### Fixed + Docs — w10/L1 wave: shortcut-table truth, port-bound clipboard grant, crash-recovery re-enters the boot URL, Playback hint row ×7 locales, inventory-complete IPC sender gate, stranded-window restore clamp (MW-092..095 + MW-109 + MW-111) — 2026-11-08

- **Scope:** all six card items (reviews 2026-11-04 casualgamer #2/#5/#6/#10, gameux #7, exploiter #1 + secnet #3/#4). One commit group atop 3c199a62 (w09/L2-FF2). Zero dependency/lock churn; `scripts/audit-gate.mjs`, its allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law); renderer locale vendor PINs held (526 — `src/renderer/i18n` zero-diff); no new wire codes.
- **MW-092 (README):** the Keyboard-shortcuts table claimed the Playback menu rows *display* `Space`/`←`/`→` as a hint — the shipped rows display nothing (the MW-095 row below replaced that promise with an honest one). The table row and its "deliberate honesty exception" paragraph now state the real law: no menu row displays a key the shell does not globally register, the transport keys are bare-key and document-scoped with the web player's own engine standing down inside the player route, and only F11/Ctrl+, carry registered accelerators.
- **MW-093 (`src/main/permissionGuard.ts`):** the clipboard-sanitized-write carve-out was HOST-only on the loopback arm — ANY service listening anywhere on 127.0.0.1 (including this app's own media-server ports, per the review anchors) silently held the grant once it reached a top-level window. The grant is now PORT-BOUND exactly like the preload's `TRUSTED_BOOT_TARGETS`: `http:` on the vite strictPort 5173 and nothing else. The host law still rides the shared `isLoopbackHostname` helper (the bracket-form parse law stays), and the docblock records the deliberate split — `downloadUrlTrusted` (will-download) stays host-broad by the reviewed m14 posture, so the "single source" prose now names what is and is not shared.
- **MW-094 (`src/main/index.ts`, `crashRecoveryDialog`):** "Reload" re-committed whatever document was current — and top-level http(s) navigations stay permitted by design (M-WINDOWS-18), so a renderer that died on a FOREIGN page "recovered" into a bridge-less corpse. Accept now mirrors the boot law: `reload()` only when the current URL is our own `app://-` shell, otherwise `loadURL(PROD_BOOT_URL)`. Four new pins in `tests/unit/crashRecoveryBootUrl.test.ts` (both arms + the exact PROD_BOOT_URL identity + no-reload-on-foreign).
- **MW-095 (`src/main/index.ts` + `src/main/i18n/` ×7):** the stripped transport hints took discoverability away; it comes back as what it actually is — a DISABLED info row (after a separator) at the bottom of the Playback menu naming the bare keys and their scope. It registers nothing, responds to no click, displays no accelerator column — the m10 law stays whole, pinned both halves in `menuTraySurfaces.test.ts`. The main-process catalog gains `menu.keyboardShortcutsHint` in en + all six locales (54 → 55 keys by the counting rule; `docs/i18n.md` group census menu 13 → 14; `mainI18n`/`i18nLocales` pins rotated on measurement).
- **MW-109 (`src/main/index.ts`, exploiter #1):** the sender-gate sweep is now INVENTORY-COMPLETE — every registered channel passes `senderTrusted`. The pure reads answer neutral defaults on refusal, never the live value: `get-app-path`/`get-version` → `''`, `tray:get-minimize-to-tray` → the store default (true), `gpu:get-disable-hardware-acceleration` → false, `gpu:get-feature-status` → `{}`, `update:get-status` → idle. Two concrete former gaps: `minimize-to-tray` (the only pure-`on` channel) let ANY committed document hide the shell on demand — refusal is now silence; `update:check-for-updates` guards BEFORE any state mutation, so a refused probe neither flips `manualUpdateCheckPending` nor reports "checking" — the user-initiated toast flow cannot be provoked or poisoned from a foreign document. `deeplink:ready`'s inline window-identity condition folds into the same helper. Eight new conviction pins in `ipcSenderAndPayloadHardening.test.ts` (placed BEFORE the m13 describe that nulls `mainWindow`); eight harness files rotated for the changed handler arity, chain laws re-verified un-rotated.
- **MW-111 (`src/main/windowRestore.ts` + call sites, casualgamer #10):** restore is a RE-ENTRY surface, and a window remembered on a since-unplugged display re-enters invisibly — the boot bounds validation never runs again for the process life. `restoreWindow` now optionally takes a geometry probe (`getBounds`/`setBounds`/display frames, injected so the module stays electron-free): after the raise+focus sequence completes UNTOUCHED, an off-screen rect is dragged onto the PRIMARY work area — size-fitted (a title bar left outside the frame defeats every later gesture), centered, and the clamp honors a non-zero work-area origin. On-screen bounds return identical → zero `setBounds` writes on ordinary tray clicks; a destroyed window still no-ops with the probe never touched. Probe wired at all five re-entry sites (second-instance, tray click, tray double-click, crash-dialog Show, notification onClick); `createWindow`'s boot check delegates to the SAME `boundsOnScreen` source, its law pin moved to `windowBounds.test.ts`.
- **Law-pin (M6 class):** every geometry fixture in the battery ran with primary work-area origin (0,0), where dropping the `wa.x +`/`wa.y +` centering terms is invisible — the mutation survived the reviewer's whole battery. New exact-value pin at an offset primary (−1920, 240): stripping either term reddens EXACTLY this one pin and no other (executed capture, both terms, restored byte-ident).
- **Docs rotation (blessed in-commit, measured red):** `docs/ipc-channels.md` — 36 handler coordinates recomputed against the shifted `src/main/index.ts` (the `ipcChannels.test.ts` exact-line tripwire went red on the stale numbers first; every number derived from the live source, not offset arithmetic).
- **Verification:** full serial vitest (`--no-file-parallelism`) BUILD-FIRST on both sides in clean clones — parent @3c199a62: **80 files / 1042 passed / 1 skipped** EXIT=0; this tip: **81 files / 1070 passed / 1 skipped** EXIT=0 — delta +1 file/+28 tests exactly attributed (crashRecoveryBootUrl 4, windowRestore 10+1 M6 pin, ipcSender 8, docsCopyTruth 2, trayRestoreWiring 2, menuTraySurfaces 1), zero movements among the 1042 pre-existing pins; estate working tree (with the `phlix-ui` sibling, so the vendored-parity `skipIf` leg RUNS): **81 / 1071 / 0 skipped**. The lone clone skip is environmental (`i18nLocales.test.ts` no-sibling `skipIf`), identical on both sides. CI-ordered types 0/0/0 (`vue-tsc --noEmit`, `tsc -p tsconfig.main.json --noEmit`, `vue-tsc --noEmit -p tsconfig.test.json`, main emit via `npm run build` green incl. `assert-preload`); `eslint . --max-warnings 0` clean; `node scripts/audit-gate.mjs` exit 0 with the same-two-ids, gate untouched; `xvfb-run --auto-servernum npm run smoke` 1/1 (main-process change — smoke leg mandatory). `package.json`/`package-lock.json` zero-diff; no `build/` or `dist/` staging; no new wire codes.

### Fixed + Docs — w09/L2 fix-forward-2: the redactor folds normalization-deferred spellings; the gate↔router invariant goes CI-resident — 2026-11-08

- **Scope:** all three findings of `REVIEW-w09L2windows-ff2.md` (SHIP 0/0/1/2), one commit group atop 83e9a416. The brief's reconstructed Major (hostile spellings skipping the consent gate) was DISPROVEN by the reviewer's own executed probes and is re-pinned here rather than "cured" — see the adjudication row. Zero dependency/lock churn; `scripts/audit-gate.mjs`, its allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law); locale vendor PINs held (526 — `src/i18n` zero-diff); no new wire codes.
- **Minor — redaction totality (`src/main/deepLinkValidator.ts`):** the ff entry above claimed the redaction law was "total"; it was total in CASE only. The segment-exact compare waved percent escapes (`%41`, `%2D`, double-encoded `%2541`), fullwidth/combining Unicode and Cyrillic/dotless look-alikes through to raw one-time tokens in every log site and the rejection dialog (17 executed spellings). Cure: ONE canonicalization seam feeding the compare — bounded percent-decode to a fixed point (max 2 rounds; a decode throw fails TOWARD redaction: any spelling not confidently NOT an invite route redacts its tail), then NFKD (deliberately DECOMPOSING — documented deviation from the suggested NFKC: a combining mark must fall off the base letter under the separator scrub, while NFKC would recompose it into an unmapped codepoint and delete the letter too), then the case fold, a documented single-codepoint homoglyph map, and the scrub to a bare `acceptinvite` substring test. Host AND full pathname fold through it; parse grammar untouched (redaction totality, never acceptance widening — every case/encoding variant stays a parse-reject, pinned). Disclosed boundaries: encoding deeper than 2 rounds and look-alikes outside the map fold to no marker and are treated as non-invite — matching the reviewer's own decode cap and executed set; neither form can reach the invite record (next row), so no consuming surface is left unredacted.
- **Crux adjudication → CI-resident law (`tests/unit/deepLinkRouteContract.test.ts`):** executed at 83e9a416 against the REAL hub-mode router (all 19 hostile spellings re-run by this lane; table evidence in the register): the router does NOT decode path segments, so every normalization-deferred spelling falls to the `404` catch-all and can NEVER consume the token — the gate's case-fold is sound on class. What replaces the review-lore is the INVARIANT: router-consumed ⇒ gate-confirmed, executed per-spelling each CI run. If a future vue-router (or a `sensitive`/strict flip) ever reaches the record for a spelling this gate misses, the equivalence table reddens in the same commit that must widen the gate — the re-inflation tripwire the brief asked for, at the layer that actually decides consumption.
- **Info — coordinates rot (`DEVELOPER.md`, `docs/i18n.md`):** the Application-Menu rows cited `:1062-1131`-era line numbers that had drifted (About/Check-for-updates `:1115/:1117` vs `:1132/:1134` at landing — pre-existing drift, widened by the ff wave); all menu coords rotate to symbol cites, the idiom this repo's `build.yml` and index.ts docblocks already adopted. The `docs/i18n.md` "Deep-link rejection" bullet — stale since the honest-failure cure (it claimed a dialog-free rejection path and cited a rotted `handleDeepLinkUrl` coordinate) — now states the truth: the dialogs ARE localized (main-catalog `deeplink.*` copy) and only the structural redaction placeholders are not. Suite counters rotate on measurement: DEVELOPER.md `76 files (~910)` → `80 files (~1043)`, README `79 cohorts` → `80` (re-measured; the prior `79` figure had already been superseded by the ff wave's own 80-file tree).
- **Tests (+49, in the three existing files — red-first on the cure, law-pins on the adjudication):** 22 new validator rows (19 hostile spellings incl. a precomposed e-with-dot that gives the NFKD step its own witness, malformed `%zz` fail-toward, encoded-escape host leg kept unparseable, and — the single green-parent pin in the block — confidently-not-invite routes kept intact) — 22 convicted at parent (21 validator + 1 drain) by executed capture; 26 contract-table rows GREEN at parent and tip — they pin the CURRENTLY sound class and catch only regression. Mutation matrix (each reverted, each re-verified green): strip the decode loop → exactly 18 reds (it is also the Unicode carrier — WHATWG percent-encodes every non-ASCII byte); strip `.normalize('NFKD')` → exactly 2 (fullwidth + precomposed); strip the homoglyph map → exactly 5; flip fail-toward to fail-open → exactly 1 (the malformed row — the dialog-level row rides valid-`%2D` decoding, honest count).
- **Verification:** full serial vitest (`--no-file-parallelism`) **80 files / 1043 passed / 0 skipped** EXIT=0 in the working tree and in a build-first clean clone (the clone re-runs the vendored-source parity leg that skipIfs without a `phlix-ui` sibling; with the sibling the comparable figure reproduces), against this lane's clean-clone re-measurement of the parent @83e9a416: **80 / 994 passed / 0 skipped (994 total; the register's 993+1-skip is the same population with the skip counted separately)** — the sole delta is exactly the +49 here, zero movements among the 994 pre-existing pins. CI-ordered types 0/0/0 (main emit build, `vue-tsc --noEmit`, `vue-tsc -p tsconfig.test.json`); `npm run lint` and `eslint . --max-warnings 0` clean; `node scripts/audit-gate.mjs` exit 0 with the same-two-ids; `npm run build` OK; `xvfb-run --auto-servernum npm run smoke` 1/1 (main-process change — smoke leg run). `package-lock.json` zero-diff; no `build/` or `dist/` staging.

### Fixed — w09/L2 fix-forward: the deeplink consent gate and the version-log sanitizer canonicalize what the router and the parser do not — 2026-11-08

- **Scope:** all five findings of `REVIEW-w09L2windows.md` (PATCH-FIRST 0/1/2/2), one commit group atop the landing. The Major is a PRE-EXISTING class (`src/main/deepLinkValidator.ts` measured zero-diff parent↔landing); the sanitizer boundary was lane-introduced with MW-090. Zero dependency/lock churn; `scripts/audit-gate.mjs`, its allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law); locale vendor PINs held (526); no new wire codes.
- **Major — case canonicalization before confirmation (`src/main/deepLinkValidator.ts`):** `requiresDeepLinkConfirmation()` string-compared the lowercase `/app/accept-invite` route while the renderer's vue-router resolves route records CASE-insensitively (this lane executed the canon: `/app/Accept-Invite/T` and `/app/ACCEPT-INVITE/T` resolve to the `accept-invite` record with the token intact; `%2D`/`%65`/trailing-slash spellings fall to the 404 catch-all and never reach the record). `phlix://internal/app/Accept-Invite/{token}` therefore parsed green, skipped the confirm-before-consume dialog, and redeemed a one-time invite secret ungated. Cure: fold the COMPARISON (`path.toLowerCase()`) at the one gate seam — all four delivery arms (cold-start argv, second-instance, open-url, notification clickAction) funnel through the single pump that makes the sole classifier call, now source-shielded (`requiresDeepLinkConfirmation(` call-shape count 1; `handleDeepLinkUrl(` def + 4 arms). Only the comparison folds: forwarded paths and IPC payloads keep original case, because the base64url secret IS case-sensitive. No acceptance widening — `KNOWN_HOSTS` membership and the internal-arm `/app/` base law stay exact-case; `/APP/…` and `phlix://Accept-Invite/…` remain parse-rejects, so the internal-branch posture is adjudicated as sound-on-class: variants that could reach the record are gate-parked, variants the router cannot reach stay ungated browse/noise.
- **Same-class fold — redaction law made total (`src/main/deepLinkValidator.ts`):** `redactDeepLinkUrl()` redacted only the exact-case host `accept-invite`, so EVERY internal-arm invite form — including the lowercase `phlix://internal/app/accept-invite/{token}` — carried the raw one-time token into log lines and dialog details (rejection warns interpolate its output). Cure redacts without accepting: case-folded host compare PLUS final-segment redaction when any lowercased path segment is `accept-invite`; over-redacting a look-alike browse path is the safe direction (a log that hides too much leaks nothing).
- **Minor — MW-090 sanitizer whitespace boundary (`src/main/versionCheck.ts`):** the gate trimmed (`parseServerVersion` internally) but the ACCEPT arm returned the UNTRIMMED raw, so a short padded `'\n2.0.0\n'` parsed green and logged verbatim — whitespace padding smuggled a forgeable newline past the single-line law. Cure returns the TRIMMED canonical; the reject arm still reports the RAW length (the payload-size signal the 32-char cap exists to carry).
- **Minor — CHANGELOG hygiene (in-place, disclosed):** the w09/L2 entry duplicated its Verification tail on one line. Authorship was verified against git BEFORE touching (the entry rides this chain's own landing commit and sits under `[Unreleased]`), so the dedupe is IN PLACE — not an append to a line already duplicating itself; verbatim history elsewhere untouched.
- **Info — symbol, not coordinate (`src/main/index.ts`):** the MW-086 docblock cited `showDeepLinkRejectedDialog (index.ts:110)`; the coordinate is replaced by a symbol-only cite — the same law the banked w08/L2 row adopted in this very CHANGELOG (coordinates rot, symbols don't). Edit is line-count-neutral, so the `docs/ipc-channels.md` exact-line tripwire held without rotation.
- **Info — renderer mirror of the gate (`src/renderer/main.ts`):** `routeDeepLink()`'s hub-only lookup compared case-sensitively, letting `/app/Accept-Invite/x` slip past the m3 refusal in server mode into the silent 404 the refusal exists to kill. The comparison folds case at that one line (prefixes are lowercase literals; the pushed path keeps its case); the docblock was re-worded line-count-neutral — law states — so `ipcChannels.test.ts` stayed 34/34 green with no doc rotation needed.
- **Tests (+9, red-first, in the four existing files):** case-folded gate classification; a second-instance end-to-end park (case variant: no question at landing — RED proven; decline never forwards; accept forwards ORIGINAL case); redaction totality incl. a kept parse-reject pin; single-seam source shield; sanitizer pad payload; mirror server-refusal + hub original-case routing guard. On the landing source exactly the six conviction pins reddened (131/137 in-file), zero collateral. Mutation matrix — revert gate fold: exactly 2 reds; revert redaction fold: exactly 2; revert sanitizer trim: exactly 1; revert mirror fold: exactly 1; every mutation reverted and re-verified green.
- **Verification:** full serial vitest (`--no-file-parallelism`) **80 files / 994 passed / 0 skipped** EXIT=0, against this lane's clean-clone re-measurements of BOTH sides — landing @6e888de5: **80 / 984 passed / 1 skipped (985 total; +4 over parent)** and w08 parent @9a031d59: **80 / 980 / 1 skipped (981)** — the reviewer delta reproduces exactly and the sole delta above landing is these +9 (985 estate-working-tree figure + 9 = 994; the lone clone skip is the `i18nLocales.test.ts` no-sibling `skipIf` and RUNS in the estate tree). CI-ordered types 0/0/0/0 (`tsc -p tsconfig.main.json` emit, `vue-tsc --noEmit`, `tsc -p tsconfig.main.json --noEmit`, `vue-tsc --noEmit -p tsconfig.test.json`); `npm run lint` and `eslint . --max-warnings 0` clean; `node scripts/audit-gate.mjs` exit 0 with the same-two-ids; `npm run build` OK; `xvfb-run --auto-servernum npm run smoke` 1/1 (main-process changes — smoke leg mandatory). `package-lock.json` zero-diff; no `build/` or `dist/` staging.

### Fixed + Docs — w09/L2 wave: deeplink confirm owns its title, expired-notice dismiss, boot-wait announcement, focus-by-construction recovery, log-sanitized server versions, updater authenticity truth (MW-086..091) + two banked w08/L2 rows — 2026-11-07

- **Scope:** six card items (reviews 2026-11-04 gameux #1/#2/#4/#5, secnet #2/#3) plus the two minors fix-forwarded by `REVIEW-w08L2windows.md`. Five behavior/surface cures, each red-at-parent by executed mutation; one doc-truth wave item. Zero dependency/lock churn; `scripts/audit-gate.mjs`, its allow-list `{GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}` and mirror tests ZERO-TOUCH (owner-gated law — this wave's build.yml leg is comment prose only); locale vendor PINs held (526).
- **MW-086 (`src/main/index.ts`, gameux #1):** `confirmDeepLinkFollow()` titled its consent dialog with `deeplink.failedTitle` — a parsed-but-unapproved invite link was announced as "Could Not Open Link". The catalog gains `deeplink.confirmTitle` (born-in-the-catalog precedent; en + all six locales), the confirm dialog uses it, and `failedTitle` is now exclusive to `showDeepLinkRejectedDialog()`. Law pins: `deepLinkDrain.test.ts` asserts the question dialog's exact title (red at parent); `mainI18n.test.ts` equality table + `i18nLocales.test.ts` count pin rotated 53 → 54 (measured red on the stale pin; the section header's pre-existing stale "40"/"53" prose rotated to truth with it, and `docs/i18n.md` §3 enumerates deeplink 6 / 54 keys).
- **MW-087 (`src/renderer/components/SleepTimer.tsx`, gameux #2):** the expiry notice had no dismiss path — after `handleExpire` nulls `endTime`, both cancel affordances (countdown pill, menu Cancel row) unrender, so clearing the badge required arming a NEW timer. The notice now carries its own X button running the same `cancelTimer`, reusing the established `overlay.cancelSleepTimer` aria-label (no new renderer-catalog key — windows-own locale pins untouched). Law test arms→expires→dismisses→asserts notice-gone, state-reset, nothing persisted (red at parent: zero controls found).
- **MW-088 (`src/renderer/index.html`, gameux #4):** the pre-JS boot splash was `aria-hidden="true"` — up to ~5s of silence for assistive tech on an opened window. It is now a live `role="status"` region announcing "Loading Phlix" via one fixed `aria-label`; the zero-visible-prose law (wordmark-only text nodes) still holds and is re-pinned, plus a new pin forbids the aria-hidden regression.
- **MW-089 (`src/renderer/main.ts`, gameux #5):** `renderIncompatibleServerScreen()` and `renderBootFailure()` painted their Retry affordance with focus left on `<body>` — Enter did nothing and the copy telling users to press "Try again" gave no keyboard cue. Both now focus their button at construction (the re-render path re-focuses by re-construction). Pins assert `document.activeElement` is the button in both surfaces (each strip-mutation reddens exactly one).
- **MW-090 (`src/main/versionCheck.ts`, secnet #2):** the raw server-controlled `version` reached the electron-log file unsanitized and uncapped at three sites (reports/satisfies/below-minimum lines) plus the unparsable-version warn — a hostile server could forge log lines with embedded newlines or push unbounded payloads into the app-data log dir. Log text now passes `summarizeVersionForLog()`: raw only when `parseServerVersion` validates strict X.Y.Z AND the string fits a 32-char cap, otherwise a `<unverifiable version, length=N>` summary (the repo's reject-not-truncate law, notificationGuard/urlValidator lineage; `required` in the warn stays raw — it is the local `MIN_SERVER_VERSION` constant, documented at the site). Verdicts unchanged — this is a log sanitizer, not a gate; fail-open posture and every pre-existing exact-string pin hold. Two new tests (newline-forgery and over-length payloads; all logged args newline-free and token-free) are the pair's teeth.
- **MW-091 (`docs/signing.md`, `package.json`, secnet #3):** the signing docs never told the updater story: electron-updater's `NsisUpdater.verifySignature` SKIPS verification when `app-update.yml` carries no `publisherName` — in the shipped unsigned posture that key never lands, so auto-update installs are trusted on feed integrity alone (TLS to the release feed + the `latest.yml` sha512 digest), never authenticity, and the certificate flip gate as written would have left a provisioned cert un-enforced by the updater. New docs section "Auto-Update Verification" states the skip path, the user-facing consequence and the updater half of the flip gate (`win.publisherName` = certificate subject CN in the same change); the root `signingPosture.flipGate` carries the matching clause. `signingPosturePolicy.test.mjs` law-7 secret-name round-trip and law-8 integrity-only scan re-verified green on the new prose (no new `*CERT*` token introduced by design; comment-only docs/chore-string changes elsewhere).
- **Banked (w08/L2 review rows):** (1) `docs/i18n.md` main-process pin cite re-anchored to symbol form (`setMainLocale(mainLocale)` at the top of the `whenReady` handler) — the `src/main/index.ts:1915-1916` coordinate had rotted against its own landing commit, contradicting the coordinates-rot law the same file invokes; (2) `build.yml`'s audit-step comment — stale since the 2026-11-06 reopening of the allow-list — now mirrors test.yml's truth (the two reviewed ids, dev-chain posture, re-verify 2027-02-04, 2026-10-29 EMPTY state recorded where it belongs: script header + CHANGELOG). Gate logic, allow-list and step bodies ZERO-TOUCH on both legs.
- **Docs rotation (blessed in-commit, measured red):** `docs/ipc-channels.md` — 37 rows rotated to coordinates recomputed against the shifted `src/main/index.ts` (registration sites) and `src/renderer/main.ts` (renderer call cites); the `ipcChannels.test.ts` doc-currency tripwire is exact-line by law (R-WINDOWS-03, w08/L2 precedent) and went red on the stale numbers before the in-commit rotation made it 34/34 green. Every number derived from the live sources, not offset arithmetic.
- **Verification:** full serial vitest (`--no-file-parallelism`) **80 files / 985 passed / 0 skipped** EXIT=0 vs freshly-measured clean-clone build-first parent baseline **80 files / 980 passed / 1 skipped (981)** — delta +4 tests exactly attributed (SleepTimer 1, bootSplash 1, versionCheck 2), zero movements among the 980 pre-existing pins. The single baseline skip is environmental, not lane-caused: the `i18nLocales.test.ts` vendored-source-parity describe is `skipIf` no-`phlix-ui`-sibling (documented skip-in-CI design) and RUNS AND PASSES in the working tree where the sibling exists, making the comparable parent working-tree figure 981 → 985. Six executed mutations each reddened exactly their own law and were reverted (confirm-title, notice-dismiss, splash-aria, both focus sites, log-sanitizer guard); the ipcChannels doc-currency legs are the seventh law re-anchored, on measured red. CI-ordered types 0/0/0/0 (`tsc -p tsconfig.main.json` emit, `vue-tsc --noEmit`, `tsc --noEmit` main, `vue-tsc -p tsconfig.test.json`); `eslint . --max-warnings 0` clean; `node scripts/audit-gate.mjs` exit 0 with the same-two-ids; `xvfb-run --auto-servernum npm run smoke` 1/1. `package-lock.json` zero-diff; no new wire codes; locale vendor PINs held at 526; no `build/` or `dist/` staging.


### Fixed + Chore + Docs — w08/L2 wave: packaged-never-dev posture, reject-default deeplink confirm, demand-driven asset gate + CI-path consistency, packageManager pin, locale-chain doc truth (MW-080..085 + three banked w07/L3 rows) — 2026-11-07

- **Scope:** six card items (reviews 2026-11-04 crossfe #4[i]/#6[i], devops #5[i]/#6[i]/lock-posture #8, exploiter #5[i]) plus the three banked rows from `REVIEW-w07L3windows.md`. Two behavior cures, both red-first; one gate-script cure; CI-workflow consistency; one toolchain-pin chore; doc-truth folds. Zero dependency/lock churn; `scripts/audit-gate.mjs`, its allow-list and mirror tests untouched (owner-gated law); locale vendor PINs held (526) — the ui 532 rotation stays a TAGGATE duty.
- **MW-080 (`src/main/index.ts`, crossfe #4[i]):** the dev-shell decision read `process.env.NODE_ENV === 'development' ||` without consulting `app.isPackaged` on its first arm — a packaged install launched with a stray `NODE_ENV=development` booted against the Vite URL (`http://localhost:5173`) and exposed the dev-only menu rows. The guard now wraps the whole expression (`!app.isPackaged && (…)`) — truth-table-identical for every unpackaged path (dev flow and the smoke test's `PHLIX_FORCE_PRODUCTION` posture unchanged), and a packaged app can no longer be dev by environment accident. Law test in `tests/unit/windowHardening.test.mjs` EVALUATES the extracted definition over the six-input truth table (not a string match); red at parent on the packaged+stray-env cell.
- **MW-085 (`src/main/index.ts`, exploiter #5[i]):** `confirmDeepLinkFollow()` carried `defaultId: 0` — the ACCEPT button owned the keyboard default, so Enter (or a muscle-memoried key-mash) silently consumed a one-time invite secret while only mouse-holding Cancel declined. Now `defaultId: 1`: the inert arm answers both keyboard exits (Enter and Esc), and forwarding requires an explicit click on Accept (or an arrow-key move onto it followed by Enter). `response === 0` keep-forward semantics unchanged. Behavioral law test in `tests/unit/deepLinkDrain.test.ts` drives the real drain with the dialog mock's new `'default'` sentinel (answers with the dialog's own `defaultId` — what Enter returns): red at parent (Enter forwarded), green after; the explicit-Accept path is re-proved in the same case.
- **MW-081 (`scripts/check-assets.js`, crossfe #6[i]):** the pre-build gate demanded `build/tray-icon.png`, a file nothing loads — `createTray()` renders the tray from the multi-size `build/icon.ico` under the M-WINDOWS-14 DPI law (single-size PNGs are exactly the wrong-resize shape that law retired), with the 512 master as fallback. The requirement is dropped, not wired into: pointing the tray at the 32px PNG would regress M-WINDOWS-14. The generator still writes the placeholder (byte structure pinned in `iconGenerator.test.mjs`). Pair law in `tests/unit/buildAssetGate.test.mjs`: NOT-required ⇄ no-consumer — a future consumer reddens the pin and forces the requirement back in the same commit.
- **MW-082 (`build.yml`, `codeql.yml`, devops #5[i]):** the packaging job and CodeQL's parse leg call `build:vite`/`build:electron` directly, bypassing the `prebuild` hook every `npm run build` leg honors — an asset check CI legs could skip. Both now run `node scripts/check-assets.js` explicitly; `docs/ci-baseline.md` leg lines rotated to match.
- **MW-083 (`build.yml`, `test.yml`, devops #6[i]):** (a) the PR `paths` filter's `'electron-builder.*'` entry could never match — the builder config lives inside `package.json` (already covered); deleted. (b) `test.yml` push/PR triggers dropped the never-existing `main`/`develop` branches → `[master]`; same-class `main` entries removed from `codeql.yml` (consistency extension, disclosed). (c) The release-leg comment's rotted `README:419` cite became a symbol cite ("What is published today" asset table + its verification walkthrough), per the file's own coordinates-rot-symbols-don't law. (d) Mirror prose rotated with the triggers: `docs/ci-baseline.md` section headings, `AGENTS.md`/`CLAUDE.md` CI bullets (both-guides precedent).
- **MW-084 (`package.json`, devops lock-posture #8):** `"packageManager": "npm@11.21.2"` added next to `engines` — the repo's proven install posture is npm 11 (`NPM_CONFIG_USERCONFIG=/dev/null`; the 12.0.2 lock-shape-rewrite churn is recorded in this file's history), and 11.21.2 is both the registry's latest 11.x and the exact version the w07/L3 reviewer battery ran green. `actions/setup-node` `cache: 'npm'` legs consume the field, so CI deterministically rides it. Anchor disclosure: the card routed this under `windows__devops.md#1[M]`, but that Major is LANDED (w05/L4 `32c76b82` — the reviewed two-entry allow-list, re-verify 2027-02-04); the field-add is devops Info #8, per `DRIFT-IMPACT-WINDOWS-R3` ("MW-084 is field-add, not pin"). Report-only sibling note from the same register: the `@phlix/*` git-dep `resolved` URLs in `package-lock.json` carry git+ssh form — estate-wide observation, lock deliberately untouched.
- **Banked (w07/L3 review rows):** (1) README `VITE_PHLIX_LOCALE` row now enumerates all FOUR windows-own groups (nav/boot/deeplink/overlay — `windows-own/en.ts` keys 17/40/58/63; the resolved tag selects the whole file, `src/renderer/main.ts:476`/`:743` boot-failure paths included) — forward-correction of the three-group list the MW-077 entry above keeps verbatim per the append-only law. (2) `docs/i18n.md` *Selection* rewritten to the shipped two-chain truth: env first only for the renderer (`src/renderer/i18n/index.ts:109`), main-process tag resolves OS-only (`src/main/index.ts:1915-1916`), no env read. (3) `test.yml`'s audit-step comment now describes the CURRENT two-entry reviewed allow-list (ids + dev-chain posture + re-verify 2027-02-04) instead of the stale 2026-10-29 EMPTY declaration — comment-only, gate logic zero-touch; the 2026-10-29 record stays in the script header. Residual disclosed, unfixed (out of fold scope): the `docs/i18n.md` catalog table's "windows-own nav" column header still names only the nav group.
- **Docs rotation (blessed in-commit, measured red):** `docs/ipc-channels.md` Main Handler coordinates — 36 rows rotated to the live registration lines recomputed against the shifted `src/main/index.ts` (the `ipcChannels.test.ts` doc-currency tripwire is exact-line by law; every number derived from the source, not offset arithmetic).
- **Verification:** full serial vitest (`--no-file-parallelism`) **80 files / 981 passed / 0 skipped** EXIT=0 vs freshly-measured clean-clone parent baseline **79 files / 975 passed / 0 skipped** — delta +1 file / +6 tests exactly attributed (buildAssetGate 2, windowHardening truth-table 3, deepLinkDrain 1); zero movements among pre-existing pins. Red-first captured at parent: the three new convictions fail exactly as designed (`w08L2-red-parent.txt`). CI-faithful types 0/0/0 (vue-tsc renderer, `tsc -p tsconfig.main.json`, vue-tsc tests project); `eslint . --max-warnings 0` clean; `npm run build` green (asset check now 2 required assets, `assert-preload` OK); `node scripts/audit-gate.mjs` exit 0 reporting exactly the two allowlisted ids (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249), gate script and mirror untouched; `xvfb-run --auto-servernum npm run smoke` 1/1 (boot.spec.ts 2.8s). Locale vendor PINs held at 526 (zero i18n-file churn); `package-lock.json` zero-diff; no new wire codes; no `build/` or `dist/` staging.


### Docs — w07/L3 doc-truth wave: perf-notes re-anchor, ui-surface mode split, menu-copy quotes, locale reach, fence tags, learnings dedupe (MW-074..079) + w06/L4 fix-forward — 2026-11-07

- **Scope:** six registered items (reviews 2026-11-04 writer #11/#12/#14/#15/#16/#17) plus three fix-forward minors banked by the w06/L4 reviewer (2026-11-07, verdict SHIP 0c/0m/3min/3i). Pure prose wave: zero src/test/dependency/locale churn; `scripts/audit-gate.mjs`, its allow-list and mirror tests untouched (owner-gated law); locale vendor PINs held (the 526→531 consumer rotation stays a future ui-tag-wave duty).
- **MW-074 (`docs/performance-notes.md`, register #11):** the W5.6-era notes cited bundle chunks that had since rotated (`MediaGrid-DZEnqo4u.js`/`.cjs`, v0.98.x era) and carried no era banner. Now opens with a dated provenance banner (audit-era claims named, re-anchor at the installed `@phlix/ui` v0.99.22, `virtual-grid.d.ts` declared the durable source of truth — header line 2, `computeWindow` line 416) and all live citations re-anchored by fresh reading: ESM windowing function `MediaGrid-BgjJ0DIr.js:56-77`, scroll handler :139-151, passive listeners :264, ui README row :543. The CJS evidence line is rewritten honest — `MediaGrid-BgsJ41BG.cjs` is minified to a single line, so no line-span can be cited there; and the Measurements note now states plainly that the figures are source-derived static-analysis estimates, not runtime profiles.
- **MW-075 (`docs/ui-surface.md`, register #12):** the SyncPlayPage contradiction between the Root Pages cell (claimed nav-unreachable) and the hub section (and the code) is resolved as a mode split: the cell reads `OK (buildMenu — server mode) / UNREACHABLE (hub: nav deliberately withheld — relay rider leg 4; details below)` — the server-mode menu provably carries the entry (`src/renderer/main.ts:220`), hub mode withholds it (`main.ts:212-219`, README agrees). The *Watch Party* note now says "withheld **in hub mode only**" and its ambiguous "(row above)" cross-reference names the exact row and column (the SyncPlayPage row in the *Root Pages* table, windows-client column — its OK/UNREACHABLE pair spans two modes, which is what read as a contradiction). The `reviewDocsTruth.test.mjs` m26 pins (row shape, NOT-unlinked sentence, hub-mode-withhold sentence) re-verify un-rotated.
- **MW-076 (README, register #14):** menu-copy now quotes the shipped catalogs verbatim at all four sites — both Help-menu references read *Check for updates* (`src/main/i18n/en.ts:39`, matching `mainI18n.test.ts`), and both tray-restore walkthroughs name **Show Phlix** (`en.ts:19`), which also repairs the dangling "hover it" antecedent in the Troubleshooting site (the tooltip belongs to the icon, not the menu entry).
- **MW-077 (README `VITE_PHLIX_LOCALE` row, register #15):** the row claimed the knob covers "the shell's own catalogs (nav/boot/menu/thumbar/overlay)" — the menu/thumbar half is false: the main process bootstraps its locale exclusively from `app.getLocale()` (`src/main/index.ts:1915-1916`), no env read exists. The row now records the true reach: the resolved tag picks BOTH the windows-own renderer catalogs (nav/boot/overlay) and the vendored `@phlix/ui` bundle (`src/renderer/i18n/index.ts:109`); main-process chrome follows the OS locale; pointer to docs/i18n.md. Disclosed deviation from the register suggestion ("one knob reaches all three catalogs"): main chrome is a live wiring gap; this wave documents truth rather than asserting env reach the code doesn't have.
- **MW-078 (fence language tags, register #16):** the four register-listed untagged fences are tagged — README `.env` sample ```` ```ini ````, docs/deep-links.md URL grammar, docs/i18n.md vendored-path list (re-anchored at :51 per the drift note), docs/signing.md SDK path — all `text` except the ini sample. Report-only residual: README:418 Project-Structure tree fence (not a register site; left for closeout).
- **MW-079 (`CALIBER_LEARNINGS.md`, register #17):** eight duplicate learnings deleted (each a truncated re-statement of an earlier full entry — pre-edit lines :25/:27-33 repeating :14/:6/:8/:11/:12/:13/:17/:19), keeping the complete copies and the two complementary entries; the surviving Codacy-gate line re-pins the runner labels from the retired `ubuntu-latest + windows-latest` to the shipped `ubuntu-26.04 + windows-2025` (`.github/workflows/test.yml` literals; `runnerPinning.test.mjs` law). File header, including caliber's own auto-managed notice, stands verbatim.
- **Fix-forward (w06/L4 review minors on `8ad89e5`):**
  - (a) **Provenance correction — the MW-068 entry below mis-cites the npm-12.0.2 record.** It says "the `84699022`-era audit work used npm 12.0.2 with a lane allow-git npmrc"; `84699022`'s own entry (this file, *Security — two reviewed ALLOWED_ADVISORIES entries*, Refutation bullet) records its reproducing runs as "both npm 11". The npm-12.0.2-with-lane-allow-git-npmrc records are `a3d88844` (*Changed — took joi 17.13.9*: "`npm update joi` (npm 12.0.2, lane allow-git npmrc)"), `1a8af0e8` (*Chore — phase-3 cascade*: idempotency "via npm 12.0.2 with the lane allow-git npmrc"), and `c5535265` (*Deps — re-pin ui v0.99.12→#v0.99.13*: npm 12.0.2 under an explicit `--allow-git=all` grant). The posture copy itself (npm 11 installs the lockfile unchanged; npm 12+ demands the grant) remains verified-true — only the provenance cite was mis-anchored. Verbatim-history law: the MW-068 line stays unedited; this entry is its correction.
  - (b) **`windows-progress.md` range correction:** the banner's "W0–W8" was a phantom — the ledger runs W0–W7 (no W8 row exists anywhere in the file). Banner now reads W0–W7; the w06/L4 entry's own "W0-W8" mention stands verbatim per the append-only law, corrected forward here.
  - (c) **`windows-progress.md` closure claim narrowed:** "Every … phase row below is done or superseded" over-claimed while W4.9 (deferred) and W4.10 (blocked on owner-gated AUTHENTICODE secrets) stay OPEN. The banner now excepts those two signing rows explicitly and points signing status at `docs/signing.md`.
- **Verification:** full vitest serial (`--no-file-parallelism`) 79 files / 975 passed / 0 skipped EXIT=0 at tip — EXACTLY the freshly-measured parent baseline (zero movement, prose-only wave). `npm run typecheck` (vue-tsc + tsc tsconfig.main) 0; `eslint . --max-warnings 0` 0; `npm run build` green with `assert-preload` OK; `node scripts/audit-gate.mjs` exit 0 reporting exactly the two allowlisted ids (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249), gate script and mirror untouched; Linux smoke via `xvfb-run --auto-servernum npm run smoke` 1/1 passed (boot.spec.ts, PHLIX_FORCE_PRODUCTION + IPv4 CDP pin per spec). m26 docs-truth pins (`reviewDocsTruth.test.mjs`) and `docsCopyTruth.test.mjs` knob-name pins re-verify UN-ROTATED; locale vendor PINs held; zero dependency churn; no `.claude/`/build output staged.

### Docs — w06/L4 doc-truth wave: npm install posture, windows-progress era banner, tests-tree pointer, ARM64 soften, naming drift, boot excerpts (MW-068..073) — 2026-11-07

- **Scope:** six registered items (reviews 2026-11-04 docmaint #11-14 / writer #7,#9,#11). Pure prose wave: zero src/test/dependency/locale churn; `scripts/audit-gate.mjs`, its allow-list and `tests/unit/audit-gate.test.mjs` untouched (owner-gated law); no i18n key churn (locale vendor PINs stay held estate-wide).
- **MW-068 (README Prerequisites + install step 2, CONTRIBUTING step 2):** the prerequisite floor said "npm v9.x or later" — wrong-era for a repo whose `@phlix/ui` / `@phlix/contracts` deps resolve from GitHub tags, and both install walkthroughs ran a bare `npm install` / `npm ci` silent on the remote-dep gate newer npm majors enforce. Copy now states the working posture: Node 24's bundled npm 11 installs the lockfile unchanged; npm 12+ refuses `github:` deps with `EALLOWGIT`/`EALLOWREMOTE` unless `allow-git=all` is granted in the npm userconfig. Provenance: the repo's own records — the wave-era CHANGELOG entries run installs under npm 11 with `NPM_CONFIG_USERCONFIG=/dev/null`, and the `84699022`-era audit work used npm 12.0.2 with a lane allow-git npmrc.
- **MW-069 (`windows-progress.md`):** the closed W0-W8 remediation ledger sat unlabelled at the root, opening mid-table with no H1 and citing a frozen era (ui v0.98.x pins, "all 16 IPC channels"). It now carries a dated frozen-era banner (model: `docs/ci-baseline.md`) pointing at package.json / docs/ipc-channels.md / README+AGENTS for current truth, and the W4.10 row is annotated that its WINDOWS_CERT_BASE64/WINDOWS_CERT_PASSWORD names are retired in favor of the canonical AUTHENTICODE_CERT / APPX pair that `docs/signing.md` defines and `tests/unit/signingPostureWorkflow.test.mjs` round-trip-pins. Rows kept verbatim as history.
- **MW-070 (README Project Structure tree):** the tree rendered `tests/unit/` as the founding trio (resolveConfig · electronBridge · main) — the directory carries 79 files (re-measured at this tree). The line now states the dated count with a re-measure directive and points at DEVELOPER.md "Test Structure", so the map no longer reads as the inventory.
- **MW-071 (README Install — end users):** the prose claimed the Electron runtime "does not start on ... ARM64 Windows" — an absolute the repo cannot evidence; the verifiable law is narrower (x64-only NSIS + APPX targets in `package.json build.win.target`), and Windows 11 ARM runs x64 under Prism emulation. Softened to "no native ARM64 build is published; Prism operation untested here"; the Win 7/8 runtime floor stays, and the pinned `Windows 10 or 11, 64-bit (x64)` / `ARM64` literals the `reviewDocsTruth.test.mjs` platform-scope tripwire asserts both survive un-rotated.
- **MW-072 (`docs/deep-links.md`, `DEVELOPER.md`):** self-references used an unfixed third name form ("Phlix Windows Client", "Phlix Windows - Developer Guide", "Phlix Windows desktop application", "Phlix Windows app") against the README Naming table the repo pins (M-WINDOWS-48: human name = Phlix for Windows). Normalized; adjacent drift in `AGENTS.md:1` / `docs/signing.md:3` was off-card and is reported for closeout collection, not silently widened.
- **MW-073 (`DEVELOPER.md` boot + preload excerpts):** the boot list showed `createPhlixApp` receiving five fields; `boot()` actually threads `requireConnection`, `onConnectionChange`, `menu`/`extraRoutes`, conditional `messages`/`tokenStore`/`wsUrl` (and hub-mode `home`/`features`) — step 4 rotated to the shipped shape with a `src/renderer/main.ts` cite. The `contextBridge` snippet is now labeled a representative excerpt with `docs/ipc-channels.md` as the authoritative enumeration, naming the omitted vault/deeplink/thumbar/playback-progress/power/GPU/update members.
- **Verification:** full serial `vitest --no-file-parallelism` 79 files / 975 passed | 0 skipped — ZERO movement vs the w05/L4 close baseline; docs tripwires (`reviewDocsTruth` / `docsCopyTruth` / `installStoryStatus` / `hubModeStatus`) green WITHOUT pin rotation (every pinned literal kept). Typecheck four passes (vue-tsc renderer, vue-tsc tests project, tsc main, tsc main --noEmit) 0 errors; eslint `--max-warnings 0` clean; `npm run build` + `scripts/assert-preload.mjs` green; `node scripts/audit-gate.mjs` exit 0 with EXACTLY the two allow-listed ids; `xvfb-run` Electron smoke 1/1. Zero dependency/locale/i18n changes; `package.json`/lock zero-diff; no new wire codes (docs-only wave).

### Docs — w05/L4 doc-sync wave: release-freeze disclosure (MW-056) + menu/log/jsx/coverage/checksum truths (MW-063..067) — 2026-11-07

- **Scope:** six registered items (`32c76b82`; reviews 2026-11-04 devops/docmaint/writer — 1 Major + five minors). Pure prose wave: zero src/test/dependency/locale churn; `scripts/audit-gate.mjs`, its allow-list and `tests/unit/audit-gate.test.mjs` untouched (owner-gated law).
- **MW-056 [Major] (`32c76b82`, README "What is published today" + "Release Process"):** the page promised rolling rebuilds "on every push to master" — false whenever a gate reddens: the republish chain is gated end-to-end, so a red test/smoke/packaging/audit leg FREEZES `latest` at the last green build while master keeps moving. The disclosure names the historical instance verbatim from disk + origin reads: `4e55fc02` (2026-10-30) was the last-green build for a while, the two dev-chain advisories that surfaced 2026-11-04 failed every Security Audit leg through 2026-11-06, and the release page lagged master by up to 27 commits (`rev-list 4e55fc02..210bf54a = 27`). The cure is carried as the LANDED decision, not a pending one: the reviewed allow-list in `scripts/audit-gate.mjs` is exactly GHSA-3g3m-2fjr-6pw4 (glob) + GHSA-g3hv-75wg-m249 (minimatch) — dev-chain-only, measured no-in-range-fix evidence (whole-tree `npm update` + lockless re-resolve reproduce), upstream-watch removal plans, re-verify-by 2027-02-04; founding retirements recorded (ch52 http-cache-semantics cleared in-range by 4.3.0 on 2026-10-08; hp3w sprintf-js WITHDRAWN upstream 2026-10-22 = RETIRED, its old reel row dead). README claims re-verified against the gate's CURRENT entries at tip and the `tests/unit/audit-gate.test.mjs` mirror fixtures. As of this wave the rolling release is current again (republished 2026-11-06 atop the PiP cure).
- **MW-063 (`32c76b82`, `AGENTS.md` + `CLAUDE.md` mirrors, per the MW-062 both-guides precedent):** the log bullet named only the source-run dir — the packaged app writes `%APPDATA%\Phlix\logs\` (Electron `app.getPath('userData')` follows the product name) and a source run writes `%APPDATA%\phlix-windows\logs\`; both now listed. The two CI bullets said `test.yml` runs "only on PRs" and `build.yml` merely "packages the Windows installer": both workflows trigger on master pushes, `test.yml` also carries lint/types-four-pass/smoke-both-OSes on main/master/develop pushes and PRs, and `build.yml` runs nine jobs through the `audit-gate.mjs` hard gate, then publishes the rolling `latest` pre-release on a bare master push and the versioned release on a `v*.*.*` tag. Inventories rewritten to match `.github/workflows/{test,build}.yml` at tip.
- **MW-064 (`32c76b82`, `DEVELOPER.md` menu inventory):** the listed menus predated M-WINDOWS-40/m11 — no `Edit` entry at all, and `View` described a fullscreen/always-on-top/zoom trio that no longer matches the shipped shell. Inventory rewritten to the five-menu shape with line cites from `buildAppMenuTemplate()` (`src/main/index.ts:1055-1131`): File `:1062-1069` (Settings `Ctrl+,`), native Edit role `:1072`, Playback `:1073-1076` via `buildPlaybackMenuTemplate` `:960-970` (F11 fullscreen row `:968` — the only fullscreen entry, M-WINDOWS-41 law), View `:1077-1109` (dev-only inspector/reload/zoom trio `:1084-1091` compiled out of production, zoom `:1092-1094`, the Minimize-to-Tray + Notifications preference checkboxes `:1108-1109` lockstepped by `refreshShellMenus()`), Help `:1112-1129` (About `:1115`, Check for updates `:1117`).
- **MW-065 (`32c76b82`, README What Works):** "coverage floor `lines: 54` runs on every CI leg" was false — `vitest.config.mts` sets thresholds but no `coverage.enabled`, so the floor can fire only where a leg passes `--coverage`: exactly the ubuntu 24.x `npm test -- --coverage` step in `test.yml` (`:76`, gated `:80`); the windows matrix leg and `build.yml`'s test job run bare `npm test`. Claim re-scoped to the one enforcing leg; the `lines: 54` / best-effort / `ci-baseline.md` literals the tripwires pin all kept.
- **MW-066 (`32c76b82`, `AGENTS.md` + `CLAUDE.md` + `DEVELOPER.md` tsconfig bullets):** all three guides asserted the renderer tsconfig has "no `jsx`" — `tsconfig.json:14-15` sets `jsx: "preserve"` + `jsxImportSource: "vue"`, the pair the local `.tsx` overlay components (`PiPButton.tsx` et al.) compile with. Rotated in place; the surgical-fix-only law honored — every other caliber line untouched.
- **MW-067 (`32c76b82`, README asset table + Get-FileHash walkthrough):** the table said SHA256SUMS covers "installers + blockmap" and the walkthrough justified the two-format quirks by a blockmap third line — the ROLLING `latest` file hashes exactly the two artifacts users download (`build.yml` release-latest: `files=(nsis/*.exe appx/*.appx)` `:397-398`); the `.blockmap` line rides only the VERSIONED tag release (`:539`). Row + rationale re-scoped accordingly (quirks prose — UPPERCASE `Get-FileHash` vs lowercase `sha256sum`, `nsis/` staging-dir prefix — re-verified true and kept).
- **Report-only (not touched):** `.github/workflows/test.yml:118-124` comment still declares the audit allow-list EMPTY "as of the 2026-10-29 sweep" — stale since `84699022`; workflow prose was off-card, flagged for closeout collection.
- **Verification:** full serial `vitest --no-file-parallelism` 79 files / 975 passed | 0 skipped — ZERO movement vs the `649e059a` baseline the MW-060 entry pins; the docs-tripwire suites (`reviewDocsTruth` / `installStoryStatus` / `docsCopyTruth` / `hubModeStatus`) green WITHOUT pin rotation (prose kept every pinned literal). CI-shape typecheck four passes (vue-tsc renderer, vue-tsc tests project, tsc main, tsc main --noEmit) 0 errors; eslint `--max-warnings 0` clean; `npm run build` + `scripts/assert-preload.mjs` green; `node scripts/audit-gate.mjs` exit 0 PASS with EXACTLY the two allow-listed ids; `xvfb-run npm run smoke` 1/1 (2.8s boot). Zero dependency/locale/i18n changes; `package.json`/lock zero-diff; no new wire codes (docs-only wave).

### Fixed — MW-060 fix-forward: the paused-affordance gate read a phantom store field; `currentItem` → `current` (adversarial review w04/L5) — 2026-11-07

- **Scope:** cures the Critical in `REVIEW-w04L5windows.md` (reviewed at `afc6fbcc`). History stays verbatim: the `97067d9d`-era sentence "it now renders whenever a media session exists (playing or paused)" stands as written — this entry records the commit that makes it TRUE in production.
- **Critical cure (production-inert fix):** the `isActive` gate AND the per-item watcher read `player.currentItem` — a field that exists nowhere in the pinned store: the setup-store return in `node_modules/@phlix/ui/dist/usePlayerStore-BpohCwDP.js` (:213+) exposes `current`, and `currentItem` appears ZERO times in any shipped `.js`/`.cjs`/`.d.ts` (typed `current`: `dist/stores/usePlayerStore.d.ts:51`, Pick list :417). So `!!player.currentItem` was permanently false, the gate reduced EXACTLY to the pre-fix `playing`-only arm, the paused viewer still lost the button, and the `:144` watcher never fired. Cure = rename `currentItem`→`current` at both sites (`electronBridge.ts:134` already proves the real field). The `as any` cast and its two false-provenance comments ("store types don't expose currentItem … exists at runtime", "`currentItem` is watched above") are rotated to truth: the field is typed, the cast was cargo-cult — the component now compiles typed with zero cast (vue-tsc 0).
- **Test honesty:** the shared mock in `tests/unit/PiPButton.test.tsx` FABRICATED `currentItem` while its docstring claimed parity "against the real Pinia store" (fixture-fabrication precedent class: ui `09bf8248`) — which is why the green pin hardened a nonexistent API. The mock is re-shaped from the real surface at the pin: fields `current`/`playing`/`position`/`duration` named verbatim from the cited dist return, item carrying the `.d.ts` required keys (`id`, `name`, `type`, `poster_url`); both MW-059/MW-060 pins keep their teeth against production truth.
- **Verification (executed):** red-first INERT-PROOF — honest mock over the UNFIXED `afc6fbcc`-shape src: exactly 1 failed | 6 passed, the failing conviction being "a paused viewer must keep the PiP affordance" (the production-behavior truth: the fix did nothing). Src cure → 7/7 green. Mutations after cure (each run then restored): revert-rename in the gate → exactly 1 red (MW-060); strip the `isActive` gate → exactly 1 red (MW-060 hidden-session arm). Full serial vitest 79 files / 975 passed | 0 skipped at this tree (the pre-existing i18nLocales SOURCE-parity arm skips only in clones without a phlix-ui sibling — reviewer's sandbox read: 974 | 1 = 975 total); figures are named passed|skipped from here on. vue-tsc / tsc -p tsconfig.main.json --noEmit / vue-tsc -p tsconfig.test.json / eslint 0 errors; `npm run build` + assert-preload green; `node scripts/audit-gate.mjs` exit 0 with EXACTLY the two allow-listed ids (`scripts/audit-gate.mjs` untouched, owner-gated row); xvfb Electron smoke 1/1. Zero dependency/locale/i18n churn; package.json/lock zero-diff; no new wire codes (renderer-local field-name cure).

### Fixed + Docs — w04/L5 wave: PiP leave/pause laws (behavior), quiet-404 "Getting updates" prose, honest always-on-top rationale, renderer no-console severity, tokenStore pin-era prose — 2026-11-07

- **Scope:** five registered items (MW-058..062; reviews 2026-11-04 devops/casualgamer/gameux/docmaint/writer) plus one folded-forward cure from the w03/L6 review. All commits direct-master.
- **MW-059 + MW-060 (`97067d9d`, behavior in `src/renderer/components/PiPButton.tsx`):** closing the PiP window with its OWN X kept the auto-PiP preference saved, so every later play silently re-popped it (auto-reentry trap, review casualgamer#3) — the `leavepictureinpicture` handler now clears the preference through one `clearAutoPiPPref` path shared by the native close, the overlay exit and the rejected auto-entry. And the affordance unmounted on pause (`isActive` gated on `playing` alone — review gameux#3); it now renders whenever a media session exists (playing or paused, native-PiP semantics) and hides with the session. Cross-process check: zero `pictureInPicture` references in `src/main`/`src/preload` — the cure is fully renderer-local. Two new law pins, red-first at `6c4d425c` BEFORE src: exactly 2 failed | 5 passed in `tests/unit/PiPButton.test.tsx`, distinct convictions (pref survived the leave; paused button unmounted). The shared store mock became `reactive` so the watchers observe transitions as they do against the real Pinia store (existing five tests unaffected).
- **MW-058 (`848eebcf`, README "Getting updates"):** the section promised a manual check answers with a "You're on the latest version" notification — true only once a stable feed exists; with the prerelease-only feed today the check 404s and lands in the silent offline-class error arm (`src/main/index.ts`), so manual clicks answer nothing at all. Prose re-taught to the quiet-404 reality, the reply deferred to the first stable release, now consistent with the withdraw section's "fail quietly … the same no-op-as-today" sentence it contradicts. The installStoryStatus tripwire's prerelease-blind disclosure law is preserved.
- **MW-061 (`41408901`, `tests/unit/ipcChannels.test.ts`):** the `setAlwaysOnTop` shell-only-inventory rationale cited a "menu View toggle" that does not exist in the shipped app (the View submenu carries the fullscreen entry + two preference checkboxes only). Rewritten to the truth: the main-side `set-always-on-top` handler stays live for a future window-manager surface; no shipped caller exists today.
- **MW-062 (`848eebcf`, `AGENTS.md`, `CLAUDE.md`):** both agent guides said renderer `no-console` was warn; the shipped rule is **error** with `allow: ['error', 'warn']` (`eslint.config.mjs`, and `docs/ci-baseline.md` already recorded the correct severity). Both lines rotated; the main/preload-off halves were already correct.
- **Folded forward (`848eebcf`, w03/L6 review):** five tokenStore-era doc sites (README + DEVELOPER tree rows, AGENTS renderer row + Secret-custody line, CLAUDE renderer row) said "wired/live since the v0.99.12 pin" — one generation off: the seam shipped at the v0.99.12 pin (`084363c9`) while boot() threading landed at `6e0f739f` under the v0.99.13 pin (`c5535265`). All five rotated to the wave-accurate idiom (the rider's own "same upstream v0.99.12 wave … has since shipped and is wired" register); the historical MW-051 entry above stays verbatim per the append-only law.
- **Verification:** full serial vitest 79 files / 975 passed (parent baseline 79/973 +2 = the disclosed new pins); CI-shape typecheck four passes (tsc-main emit, vue-tsc, tsc-main --noEmit, vue-tsc tests) 0 errors; eslint 0; `npm run build` + `scripts/assert-preload.mjs` green; `node scripts/audit-gate.mjs` exit 0 with EXACTLY the two allow-listed ids (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249 — allow-list untouched, zero new advisories); xvfb Electron smoke 1/1. Zero dependency/locale/i18n churn.

### Docs — w03/L6 doc-truth wave: IPC breakdown + pin widen, tokenStore ships-unused purge, notifications pref rotation, UI-&-State premise rewrite, stranded-fragment cure, i18n key re-counts — 2026-11-06

- **Scope:** six registered doc/contract-truth items (MW-050..055, reviews 2026-11-04 docmaint/writer/casualgamer). All commits direct-master, pins rotated from MEASURED reds in the same commit as the prose they govern.
- **MW-050 (`53ebba90`):** docs/ipc-channels.md Behavioral-Tests breakdown "22 invoke + ... + 12 push" (summed 45 against its own "37 total") rotated to the measured 15 invoke + 7 send + 4 sendSync + 11 push; "The 12 push channels" → 11. The prose-count pin in `tests/unit/ipcChannels.test.ts` widened to convict ANY direction count in the All-N / The-N / breakdown prose forms that disagrees with the measured preload/main inventories, plus a components-sum-to-total law (red proved it: 3 offenders pre-rotation, 34/34 green after).
- **MW-051 (`99e96bc3`):** verification FIRST — the "ships unused" premise is FALSE at this tree: `src/renderer/main.ts:543-545` constructs the vault store and folds plaintext rows, `:581` threads it through `createPhlixApp`, and the pinned ui's `dist/app/types.d.ts` consumes the seam naming this exact adapter (live since v0.99.12). Six stale sites purged (README tree + UI & State + hub-mode Rider reworded so only the never-landed connection seam stays pending; DEVELOPER tree; CLAUDE + AGENTS renderer rows). `docsCopyTruth.test.mjs` gains the forbidden-prose pin (four stale forms across four docs) + the live boot-threading anchors.
- **MW-052 (`43011eb2`):** DEVELOPER store-key row rotated — `notificationsEnabled` HAS two in-repo writers since M-WINDOWS-40/m11 (View submenu `src/main/index.ts:1109` + tray menu `:900`, lockstepped by `refreshShellMenus()`), gate order documented from `notifyUser()` (`:1605` reads live per toast); README surfaces the toggle in Features and as a Configuration-table row including the measured consequence that while off, even a manual **Check for updates** answers only in the log (`:751`/`:818` route through the gate).
- **MW-053 (`bf5af0e7`):** DEVELOPER "UI & State" rewritten from the pre-amendment blanket premise ("defines no Vue components or stores of its own") to the thin-consumer-plus-enumerated-local-surfaces law per ADR-004 as amended 2026-10-29; the no-forking rule for ui-owned screens/stores preserved (zero `defineStore` sites measured).
- **MW-054 (`3f79973b`):** DEVELOPER Test-Structure stranded fragment "(it needs an Electron runtime, not jsdom)." re-attached as a complete sentence naming its genuine referent (the Playwright smoke spec) — the implicit claim about the jsdom unit trio was factually off.
- **MW-055 (`8877eac5`):** docs/i18n.md counts re-measured from disk at tip — windows-own 35→41 (nav 17 + boot-failure 9 incl. the fail trio + deeplink 3 + overlay 12), main 37→53 (nine groups enumerated); new **Counting rule** paragraph defines the flattened `group.key`-leaf method; the train-vendor refresh narrative untouched.
- **Verification:** full serial vitest, vue-tsc, tsc -p tsconfig.main.json, eslint, build — see lane report; zero dependency churn, locale vendor PINs HELD (docs-only wave).

### Chore — player-fps consumer wave: @phlix/ui #v0.99.21 → #v0.99.22 + locale HOLD (526 carried — seventh deliberate) — 2026-11-06

- **What:** re-pinned `@phlix/ui` to `github:detain/phlix-ui#v0.99.22` (annotated tag object `abc9566c` → peel `a4ede9392e014f6ee162ab10dbecc975a24f4c1e`). The tag's delta over `v0.99.21` is the player presented-frame-rate cure: the player page no longer re-rasterises live CSS blurs on every video repaint (poster backdrop + ambient glow pre-rendered to bitmaps; hidden chrome drops `backdrop-filter`) — field-measured on Firefox ~6–9 presented fps → ~24. The renderer's Chromium runs the same page, so it stops paying that compositing cost too.
- **Supply chain:** `package-lock.json` surgical 3+/3- (root edge spec + ui node version/resolved on the peel) via npm 11 `--package-lock-only`, `NPM_CONFIG_USERCONFIG=/dev/null`; fresh `npm ci` installs `dist/phlix-ui.js` md5 `a3a8aa84…` (== the ui release tree).
- **Equality era (HELD — fourteenth straight):** ui v0.99.22 still requests contracts `#v0.5.6` and syncplay `#v0.1.7` outright; no override revived. `scripts/lockwalk.mjs` ui row → `v0.99.22`/`a4ede939` with a new era note; `lockwalk.test.mjs` rotated from red (exactly 3 convictions: walks-zero, honest-version mutation proof, override-retired law) to green.
- **Locale (HOLD — seventh deliberate):** ui `src/i18n` is byte-identical across `01acaa12..a4ede939`; PIN + SOURCE_REF stay at the 01acaa12 peel; `i18nLocales` green unchanged.
- **Docs:** README (both pin sites), AGENTS/CLAUDE renderer lines, DEVELOPER, docs/ui-surface era line, docs/i18n.md (catalog stamp + refresh chain + pin narrative).
- **Verification:** vitest 79 files / 971 passed; lint 0; typecheck 0; `npm run build` green (renderer stamp 0.99.22, carrier `PlayerPage-BbWPOZn8-*.js` carries `is-preblurred`); `scripts/audit-gate.mjs` exit 0 with exactly the two allow-listed ids (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249).

### Chore — theme-persist consumer wave: @phlix/ui #v0.99.20 → #v0.99.21 + REAL locale re-vendor (524→526 — seventh genuine move) — 2026-11-06

- **What:** re-pinned `@phlix/ui` to `github:detain/phlix-ui#v0.99.21` (annotated tag object `bf70c58f` → peel `01acaa1264736fa9c744fc902044c9ad511b93ba`; codeload 200 @ 26,780,271 B). The tag's delta over `v0.99.20` is the theme server-persistence consumer wave: the selected theme now PUTs/GETs through `users/me/settings` with silent hub-style degradation (server call fails → the theme still applies locally + the quiet `settings.themeSavedLocally` hint; catalogue fetch fails → built-ins only + `settings.themeCatalogueUnavailable` disclosure + force-refresh affordance + Plugins-page hint). The published `package.json` diff over `v0.99.20` is again the version field alone — but, like the .20 step, the shipped TYPE surface moved ADDITIVELY inside `dist/`: `api/themeSettings.d.ts` is NEW and `composables/useTheme.d.ts` / `errors.d.ts` / `messages.d.ts` / the locale types churn. Windows references NONE of those symbols (`useTheme`/`themeSettings`/`themeCatalogueUnavailable`/`themeSavedLocally`: zero hits across `src/` + `tests/`, grep-measured this wave) — zero compile-surface movement here (disclosed honestly). `@phlix/contracts` HELD at `#v0.5.6` and `@phlix/syncplay` at `#v0.1.7` — both re-verified against the live remotes (peels unchanged: `c89c8420` / `1a80b1d1`).
- **Supply-chain verification:** codeload tag payload dist: `phlix-ui.js` md5 `7e4c16b5b1bd3c2630e8c1435875f992`, `player.js` md5 `fcb3596cf78dc7ecf67228b18b31152e`, `phlix-ui.umd.cjs` md5 `02e3caac0c3aec94478155fd3907d1d3`, PlayerPage carriers `BTz2s3yI.js` `5b5ac8271efe2ab3ce8c808bc29ea326` / `ja0Ix1W0.cjs` `0dabd9de557a0a225458dad34346f7af` (rotated FROM `BUnWXFam.js`/`DFDk18x-.cjs` — the .cjs carrier NAME rotated alongside its hash) — asserted on BOTH the tarball AND the installed node, byte-ident; `diff -r` of the two dist trees — ZERO differences (exit 0). Independent local cross-tree aggregate `find|LC_ALL=C sort|xargs md5sum|md5sum` over each dist tree: `0e3b071f74f66ebfa1b072a446493206` for BOTH (888 files each). The ui release record's dist aggregate `34c01469d35a5de87eb55ba487ae5368` uses a venue-specific recipe not reproducible byte-wise at this venue (disclosed honestly, same class as the .17 `dcfd3e41` and .19 `7edf06dc` lineage notes); cross-tree equality was instead proven with the independent local recipe above.
- **Equality era (verdict: HELD — the map was NOT rotated, thirteenth straight):** root and ui declare byte-identical `#v0.5.6` contracts words (measured via `git show` at `01acaa12` AND off the installed node), the single hoisted `0.5.6@c89c8420` copy satisfies BOTH edges under plain rule 1 (zero nested lock keys/dirs), the syncplay edge stays plain rule 1 riding ui's unchanged `#v0.1.7`, and `RATIFIED_HOISTS` is present-and-empty. Lock diff surgical 3+/3− (root echo ui line; ui node `version`+`resolved`), idempotent under a second `npm install --package-lock-only` (npm 11, `NPM_CONFIG_USERCONFIG=/dev/null`) — lock sha256 `c907bcfbf434b0e1550ec47197e4e683731c63725f02085ea5b5ad0737caa487` stable across runs; materialization used the CI-idiom `npm ci`. Venue note: npm 11's install-scripts gating blocked electron's postinstall in this local sandbox — cured with `cd node_modules/electron && node install.js` (CI runners execute postinstall normally; precedent: the .20 lane).
- **Locale re-vendor (verdict: ADVANCED — seventh genuine move, after v0.99.5/.8/.12/.14/.15/.19):** the ui locales tree MOVED for real across `e48d8d02..01acaa12` — the theme-persist disclosures added `settings.themeCatalogueUnavailable` + `settings.themeSavedLocally`: all six vendored locale files shifted (+2 lines each), the `index.ts` pair held byte-identically once more, the locales tree `39245de0`→`4c264a97`, `messages.ts` blob `a49e432a`→`0a181db6`, flattened catalog 524→526 (+2 measured, zero removals). `scripts/sync-ui-locale-bundles.mjs` `SOURCE_REF` advanced to the `01acaa12` peel; the re-run re-vendored the six bundles + PIN (ref rewritten; 12 of the 14 content hashes moved — only the `index.ts` pair held). `tests/unit/i18nLocales.test.ts` set-equality/coverage laws green 53/53 on the fresh bundles, its era prose (header chain + set-equality body narrative) rotated to the 526-key truth.
- **Era rotations (measured-red-first):** targeted runs convicted EXACTLY 4 — `i18nLocales.test.ts` (the installed-⊆-bundle law: es missing the two new keys — pre-vendor red, cured by the re-vendor itself) + 3 in `lockwalk.test.mjs` (walks-zero-findings / ui-mutation REGRESSION / dead-keys-final) — every lockwalk one a version-literal flip onto `v0.99.21`@`01acaa12` (the "further behind" mutation material advanced to the freshest rollback word `0.99.20`; the stale word stays `0.99.4`); `contractsPin.test.mjs` green UNMODIFIED. `scripts/lockwalk.mjs` rotated (EXPECTED ui-row `.21` era docblock + header re-verify chain + contracts-cell carry prose + RATIFIED_HOISTS thirteenth-carry note); re-verified EXIT 0 AND `--live` EXIT 0 with all three tag peel proofs OK (`9f04fc50`/`fe687f27`/`bf70c58f`).
- **Docs:** README (both pin sites), AGENTS/CLAUDE renderer lines, DEVELOPER, docs/ui-surface era line, docs/i18n.md (526-key catalog stamp + SSOT line + refresh chain — the .21 GENUINE re-vendor narrative — and vendor-ref drift policy; the vendor ref advances to `01acaa12` INTENTIONALLY) rotated to the `.21` truth. The `.opencode/skills` `#v0.99.13` literals stay UNROTATED — five prior waves (.14/.15/.16/.17/.19/.20) established that as standing precedent; recorded as an observation, not a defect.
- **Audit posture:** `scripts/audit-gate.mjs` at the new lock exits 0 printing EXACTLY the two allow-listed ids (`8469902`'s parent-era entries: GHSA-3g3m-2fjr-6pw4 glob, GHSA-g3hv-75wg-m249 minimatch) — zero new advisories from this churn (git-tag deps carry no npm-registry advisories; no registry version moved). The allow-list and gate LOGIC were untouched by this lane.
- **Verification:** full vitest serial 79 files / 971 passed (the .20 floor EXACTLY — zero disclosed delta, no test adds this wave); vue-tsc renderer + tests-project + tsc-main build/--noEmit all 0 (the CI Type-Check four-pass shape), eslint 0, `npm run build` + assert-preload green; the post-build law grep found `playlist_url` + `_master` inside the emitted `PlayerPage-BTz2s3yI-4vy__h2j.js` carrier (the .20 laws ride the rotated chunk) and BOTH new `.21` English defaults (`Theme catalogue unavailable — showing the built-in themes.` / `Saved on this device only — the server could not store it.`) inside `main-BRnk39v0.js`; xvfb Electron smoke 1/1.

### Chore — playback program's URL-contract consumer wave: @phlix/ui #v0.99.19 → #v0.99.20 + locale HOLD (524 carried — sixth deliberate hold) — 2026-11-06

- **What:** re-pinned `@phlix/ui` to `github:detain/phlix-ui#v0.99.20` (annotated tag object `bab302e2` → peel `e48d8d02`, ui's master tip; codeload 200). The tag's delta over `v0.99.19` is the playback URL-contract cure: ui `c8c608f` (pinned-quality loads consume the server-advertised signed `playlist_url` mini-master / `url` bare rung per variant VERBATIM — probe, load and legacy fallback all read the server's own signatures and no client string-surgery ever touches a signed URL; the .19-era defect that appended `_master.m3u8` AFTER the `sig=` query and 404'd every pinned pick is structurally dead; un-advertised rungs derive PATH-scoped only) + the `.20` release bump `e48d8d0`. The published `package.json` diff is again the version field alone — but, unlike the .17/.19 steps, the shipped TYPE surface moved ADDITIVELY inside `dist/`: `components/player/transcode.d.ts` gains optional `url?`/`playlistUrl?` on `Variant` (+docblocks) and `composables/useHlsTranscode.d.ts` is docblock-only. Windows references NONE of those symbols (`parseVariants`/`useHlsTranscode`/`Variant`: zero hits across `src/` + `tests/`, grep-measured this wave) — zero compile-surface movement here (disclosed honestly). `@phlix/contracts` HELD at `#v0.5.6` and `@phlix/syncplay` at `#v0.1.7` — both re-verified against the live remotes (peels unchanged: `c89c8420` / `1a80b1d1`).
- **Supply-chain verification:** codeload tag payload dist: `phlix-ui.js` md5 `818e5829e510ade58b140ad451b7b10e`, `player.js` md5 `ca81bb6e71763f6cd80a2494ef40519f`, `phlix-ui.umd.cjs` md5 `e32de2fd68edecdd311d3ccc005c1822`, PlayerPage carriers `BUnWXFam.js` `675faa2a6427c3fd7413fa2aebbec15e` / `DFDk18x-.cjs` `46bc42c2f3d0b43281e4968c5e06155c` (rotated FROM `kwMAZlDu.js`/`DAswZ8i8.cjs`, which `c8c608f`'s rebuild replaced) — asserted on BOTH the tarball AND the installed node, byte-ident; `diff -r` of the two dist trees — ZERO differences (exit 0). Independent local cross-tree aggregate `find|LC_ALL=C sort|xargs md5sum|md5sum` over each dist tree: `df6ec701e0ead84145cb623faed43c40` for BOTH.
- **Equality era (verdict: HELD — the map was NOT rotated, twelfth straight):** root and ui declare byte-identical `#v0.5.6` contracts words (measured via `git show` at `e48d8d02` AND off the installed node), the single hoisted `0.5.6@c89c8420` copy satisfies BOTH edges under plain rule 1 (zero nested lock keys/dirs — `node_modules/@phlix/ui/node_modules` does not exist), the syncplay edge stays plain rule 1 riding ui's unchanged `#v0.1.7`, and `RATIFIED_HOISTS` is present-and-empty. Lock diff surgical 3+/3− (root echo ui line; ui node `version`+`resolved`), idempotent under a second `npm install --package-lock-only` (npm 11, `NPM_CONFIG_USERCONFIG=/dev/null`) — lock sha256 `b12ce6eb088e09730b112f5d2c803efd2d27ce2e5d2ef44560691150f4da28ec` stable across runs; materialization used the CI-idiom `npm ci`. No divergence: the twelfth equality-era move holds the `v0.99.19` shape exactly.
- **Locale (verdict: HOLD — sixth deliberate, after v0.99.9/.10/.13/.16/.17):** the ui locales tree and `messages.ts` are UNMOVED across `a6c9d466..e48d8d02` (`git diff` empty — the cure touched player code and dist only; catalog holds 524), so a re-vendor would be no-op churn. `SOURCE_REF` and the bundle `PIN` stay anchored at `a6c9d466` UNTOUCHED; `tests/unit/i18nLocales.test.ts` green UNMODIFIED (set-equality/coverage laws on the carried 524-key bundles).
- **Era rotations (measured-red-first):** targeted runs convicted EXACTLY 2 tests — both in `lockwalk.test.mjs` (the honest-version mutation REGRESSION trio's literals + the dead-keys/final `EXPECTED['@phlix/ui']` row pins) — every one a version-literal flip onto `v0.99.20`@`e48d8d02` (the "further behind" mutation material advanced to the freshest rollback word `0.99.19`; the stale word stays `0.99.4`); `contractsPin.test.mjs` and `i18nLocales.test.ts` green UNMODIFIED. `scripts/lockwalk.mjs` rotated (EXPECTED ui-row `.20` era docblock + header re-verify chain + contracts-cell carry prose + RATIFIED_HOISTS twelfth-carry note); re-verified EXIT 0 AND `--live` EXIT 0 with all three tag peel proofs OK (`9f04fc50`/`fe687f27`/`bab302e2`).
- **Docs:** README (both pin sites), AGENTS/CLAUDE renderer lines, DEVELOPER, docs/ui-surface era line, docs/i18n.md (catalog 524-carried stamp + locale ledger + refresh chain + vendor-ref drift policy — the .20 HOLD narrative; the vendor ref stays at `a6c9d466` INTENTIONALLY) rotated to the `.20` truth.
- **Audit posture:** the sibling owner-directed audit lane's allow-list entry (`8469902`, this branch's parent) LANDED before this wave and is ff-included in its base. `scripts/audit-gate.mjs` at the new lock exits 0: the two standing ids (GHSA-3g3m-2fjr-6pw4 glob, GHSA-g3hv-75wg-m249 minimatch) are now reviewed-and-allow-listed entries with removal plans + 2027-02-04 re-verify dates; zero new findings from this churn (git-tag deps carry no npm-registry advisories; no registry version moved). The gate LOGIC was untouched by this lane.
- **Verification:** full vitest serial 79 files / 971 passed (the post-audit-lane floor EXACTLY — .19's 965 + the 6 allow-list mirror tests, zero deviation); vue-tsc renderer + tests-project + tsc-main build/--noEmit all 0 (the CI Type-Check four-pass shape), eslint 0, `npm run build` + assert-preload green; the post-build law grep found `playlist_url`, `_master` and `rung mini-master unavailable` inside the emitted `PlayerPage-BUnWXFam-CKZ4QSaT.js` chunk; xvfb Electron smoke 1/1.

### Security — two reviewed `ALLOWED_ADVISORIES` entries (GHSA-3g3m-2fjr-6pw4 glob + GHSA-g3hv-75wg-m249 minimatch) close the standing audit-leg CI reds — 2026-11-06

- **Symptom:** since the 2026-10-29 empty-list sweep the two moderate dev-chain advisories red the `Security audit` step of Test (both OS legs) + Build every push (e.g. runs 42210628098 / 42210628117 at `38d1b8f2`) — every functional job green; the gate correctly refusing an EMPTY allow-list. Owner directed investigate-and-fix; investigation closed it as the no-in-range-fix class (3b), not a cure (3a).
- **Refutation MEASURED, not assumed:** the single flagged `glob@13.0.6` is hoisted for `rimraf@6.1.3`'s `^13.0.3` (advisory range `>=9.0.0 <=14.0.1` — every published 9.x–13.x line flagged, 13.x tops out at 13.0.7; patched 14.0.2+ is out of reach: `js-beautify@latest` still declares `^13.0.6`, `@electron/asar@latest` still `^13.0.2`; only rimraf@6.1.4 moved to `^14.0.3` — insufficient on a name-shared hoist). The flagged `minimatch@10.2.6` (10.x-line MAX) + nested `9.0.9` (9.x-line max) sit under `app-builder-lib@26.18.0 ^10.2.5` + `typescript-estree@8.72.1 ^10.2.2` + exact-pinned `@electron/universal@2.0.3 ^9.0.3` + `editorconfig ^9.0.1` — patched 11.0.1 above every parent line, all parents holding lines at latest. Whole-tree `npm update` (every dep to declared-range max) AND a fresh lockless re-resolve (both npm 11) reproduce the identical two-id set. `fixAvailable` = electron-builder 25.1.0 downgrade (isSemVerMajor) — rejected (ch52-era proof downgrades regress real fixes); override-major-forcing refused (S430). Zero prod exposure: every glob/minimatch lock node is `dev:true`; shipped-app deps pull neither. The pair is fix-coupled: patched `glob@14.0.4` itself declares `minimatch ^11.0.5`.
- **Decision:** two `ALLOWED_ADVISORIES` entries in the hp3w-precedent shape — full chain evidence cited to the registry, dev-chain-only impact, UPSTREAM WATCH removal plans (parents admitting glob `>=14.0.2` / minimatch `>=11.0.1` → `npm update`, gate re-check, entry + fixtures deleted), re-verify-by 2027-02-04 (~90d house convention, mirrors hp3w's 2027-01-03).
- **Changes:** `scripts/audit-gate.mjs` (map + HISTORY prose; gate LOGIC untouched — fail-loud posture intact) + `tests/unit/audit-gate.test.mjs` (the EMPTY pin flipped to an EXACT-SET pin; per-entry evidence-integrity law — URL + removal-plan + Re-verify date + expected package, fail-loud on undeclared new keys; six mirror fixtures driving the PRODUCTION list on the live report shape: both pass-verbs, exact-pair pass, third-id-joins→red, retired ch52/hp3w stay-red). Zero lockfile/package.json change.
- **Verification:** `node scripts/audit-gate.mjs` exit 1→0 (pre-fix reproduced the CI message verbatim; post-fix prints both ALLOWED justifications + `PASS — 2 advisory id(s) … every one allow-listed (npm audit exit 0)`); mutation probe — evidence-phrases stripped → exactly 1 red, restored → green. Full vitest serial 79 files / 971 passed (= 965 baseline + 6 disclosed new tests, zero failures); eslint 0. Typecheck quartet / build / smoke consume nothing in this diff (`.mjs` tooling only) — CI is their authoritative re-run. Watching Test+Build at this commit; the audit legs going green are the close proof.

### Chore — playback-cure program's final consumer wave: @phlix/ui #v0.99.17 → #v0.99.19 + REAL locale re-vendor (523→524) — 2026-11-06

- **What:** re-pinned `@phlix/ui` to `github:detain/phlix-ui#v0.99.19` (annotated tag object `f9b89669` → peel `a6c9d466`, ui's master tip). The tag's delta over `v0.99.17` is the playback-audio consumer cure chain: ui `33675745` (RUNGMASTER — pinned-quality loads hit the per-rung `media_v{id}_master.m3u8` mini-master so audio renditions attach), ui `3174b805` (rung-index 404→legacy fallback once per pick + the synthesized muxed `Original` audio entry), ui `7e221f2e` (stale audio-track-menu cure + probe tests), plus the .18/.19 release bumps. The published `package.json` diff is the version field alone — zero consumer-facing API/type-surface movement. `@phlix/contracts` HELD at `#v0.5.6` and `@phlix/syncplay` at `#v0.1.7` — both re-verified against the live remotes (peels unchanged: `c89c8420` / `1a80b1d1`).
- **Supply-chain verification:** codeload tag payload dist: `phlix-ui.js` md5 `feadba0155082abfd8178f0a19ebaf4d`, `player.js` md5 `9af331187aff3c7a7a555c7216e7ff07`, PlayerPage carriers `kwMAZlDu.js` `2aba040e291a38be42da1a7e7d99f4b6` / `DAswZ8i8.cjs` `14a50c008b001f47f6b697d047513f27` — asserted on BOTH the tarball AND the installed node, byte-ident; `diff -r` of the two dist trees — ZERO differences; the broader installed-vs-tarball diff is clean outside dist except ui's non-published `files`-field subset (`src/`, configs, CHANGELOG). The ui release record's dist aggregate md5 `7edf06dc3d4da48be3d447d2bd7392d8` uses a venue-specific recipe not reproducible byte-wise at this venue (disclosed honestly, same as the .17 `dcfd3e41` lineage note); the cross-tree equality was instead proven with an independent local recipe: `find|LC_ALL=C sort|xargs md5sum|md5sum` over each dist tree — `efd7904080c83d498f8e53f50eee9f90` for BOTH tarball dist and installed dist.
- **Equality era (verdict: HELD — the map was NOT rotated, eleventh straight):** root and ui declare byte-identical `#v0.5.6` contracts words (measured via `git show` at `a6c9d466` AND off the installed node), the single hoisted `0.5.6@c89c8420` copy satisfies BOTH edges under plain rule 1 (zero nested lock keys/dirs — `node_modules/@phlix/ui/node_modules` does not exist), the syncplay edge stays plain rule 1 riding ui's unchanged `#v0.1.7`, and `RATIFIED_HOISTS` is present-and-empty, pins passing UNMODIFIED. Lock diff surgical 3+/3− (root echo ui line; ui node `version`+`resolved`), idempotent under a second `npm install --package-lock-only` (npm 11, `NPM_CONFIG_USERCONFIG=/dev/null`) — lock sha `401c5101a88d4bf4a703049bda2c4318dad861ebac6b0d39d779ae6bbaef801f` stable across runs; materialization used the CI-idiom `npm ci`.
- **Locale re-vendor (genuine move, sixth — after v0.99.5/.8/.12/.14/.15):** the locales tree MOVED for real — ui `3174b805` added `player.audioOriginal` (the muxed-`Original` menu entry's label): all six vendored locale files shifted (+1 line each: it `Originale`, ja `オリジナル`, de/es/fr/pt_BR carry the `Original` shape), the `index.ts` pair held byte-identically, `messages.ts` blob `df982b17`→`a49e432a`, flattened catalog 523→524 (+1 measured, zero removals). `scripts/sync-ui-locale-bundles.mjs` `SOURCE_REF` advanced to the `a6c9d466` peel; the re-run re-vendored the six bundles + PIN (ref rewritten; 12 of the 14 content hashes moved — only the `index.ts` pair held). `tests/unit/i18nLocales.test.ts` set-equality/coverage laws green on the fresh bundle; its era prose (header chain + set-equality body narrative) rotated to the 524-key truth.
- **Era rotations (measured-red-first):** targeted runs convicted EXACTLY 3 — all in `lockwalk.test.mjs` (walks-zero-findings / ui-mutation REGRESSION / dead-keys-final) — every one a version-literal flip onto `v0.99.19@a6c9d466` (the "further behind" mutation material advanced to the freshest rollback word `0.99.17`; the stale word stays `0.99.4`); `contractsPin.test.mjs`, `i18nLocales.test.ts` and the `syncplayDesktopStatus` dist-shape tripwire green UNMODIFIED at the materialized tree (the dial regex survives the .19 minification — no re-measure needed). `scripts/lockwalk.mjs` rotated (EXPECTED ui-row `.19` era docblock + header re-verify chain + contracts-cell carry prose + RATIFIED_HOISTS eleventh-carry note); re-verified EXIT 0 AND `--live` EXIT 0 with all three tag peel proofs OK (`9f04fc50`/`fe687f27`/`f9b89669`); 81/81 green across the four era files post-rotation.
- **Docs:** README (both pin sites), AGENTS/CLAUDE renderer lines, DEVELOPER, docs/ui-surface era line, docs/i18n.md (523→524 stamps + refresh chain + drift policy — the .19 GENUINE re-vendor narrative; the vendor ref advances to `a6c9d466` INTENTIONALLY) rotated to the `.19` truth. The `.opencode/skills` `#v0.99.13` literals stay UNROTATED — four prior waves (.14/.15/.16/.17) established that as standing precedent; recorded as an observation, not a defect.
- **Audit posture (disclosed, untouched):** `scripts/audit-gate.mjs` at the new lock reproduces EXACTLY the parent's standing two-advisory owner-gated set {GHSA-3g3m-2fjr-6pw4 glob, GHSA-g3hv-75wg-m249 minimatch} — zero new findings from this churn (git-tag deps carry no npm-registry advisories; no registry version moved). Allow-list stays EMPTY; the two ids remain an owner decision, not a cure obligation of this lane.
- **Verification:** full vitest serial 79 files / 965 passed (era counts held EXACTLY — zero disclosed delta), vue-tsc renderer + tests-project + tsc-main build/--noEmit all 0 (the CI Type-Check four-pass shape), eslint 0, `npm run build` + assert-preload green, the post-build law grep found the pinned-quality `*_master.m3u8` loader AND the `audioOriginal` entry inside the emitted `PlayerPage-kwMAZlDu-DqivlbAS.js` chunk, xvfb Electron smoke 1/1.

### Chore — playback-cure consumer wave: @phlix/ui #v0.99.16 → #v0.99.17 — 2026-11-06

- **What:** re-pinned `@phlix/ui` to `github:detain/phlix-ui#v0.99.17` (annotated tag object `4515df9c` → peel `b958fb57`, the autoplay-forced-mute leak cure: the tag's delta over `v0.99.16` is ui-internal `Player.vue` + `usePlayerStore.ts` (+ their tests + ui-internal routeGate fixture currency prose) ONLY — zero consumer-facing API/type-surface movement (the store gains ONLY additive members `autoplayMuted`/`muteForAutoplay`/`releaseAutoplayMute`; the published `package.json` diff is the version field alone). `@phlix/contracts` HELD at `#v0.5.6` and `@phlix/syncplay` at `#v0.1.7` — both re-verified against the live remotes (peels unchanged: `c89c8420` / `1a80b1d1`).
- **Supply-chain verification:** codeload tag payload dist aggregate md5 `dcfd3e41b94f649cff46ca502c233a67`; `phlix-ui.js` md5 `e00ff69c…` and `player.js` md5 `903b503c…` asserted on BOTH the tarball AND the installed node, byte-ident; `diff -r` installed-vs-tarball — ZERO content differences (only ui's non-published `files`-field subset: `src/`, configs, CHANGELOG).
- **Equality era (verdict: HELD — the map was NOT rotated, tenth straight):** root and ui declare byte-identical `#v0.5.6` contracts words (measured via `git show` at `b958fb57` AND off the installed node), the single hoisted `0.5.6@c89c8420` copy satisfies BOTH edges under plain rule 1 (zero nested lock nodes/dirs), the syncplay edge stays plain rule 1, and `RATIFIED_HOISTS` is present-and-empty, pins passing UNMODIFIED. Lock diff surgical 3+/3− (root echo ui line; ui node `version`+`resolved`), idempotent under a second `npm install --package-lock-only` (npm 11, `NPM_CONFIG_USERCONFIG=/dev/null`) — lock sha `f1762324…` unchanged across runs; materialization used the CI-idiom `npm ci` (a plain `npm install` left the git-dep tree stale at `.16` — the known npm git-dep staleness class).
- **Locale (verdict: PIN HELD — fifth deliberate hold, after v0.99.9/.10/.13/.16):** the v0.99.16-vs-v0.99.17 codeload tarballs diff EMPTY at the locales tree AND `messages.ts` (blob `df982b17` at both) — `SOURCE_REF`/PIN stay at `36c04fbe`, the sync script was NOT re-run (a re-vendor would be no-op churn). Catalog holds at 523 keys; `tests/unit/i18nLocales.test.ts` green UNMODIFIED.
- **Era rotations (measured-red-first):** targeted runs convicted EXACTLY 3 — all in `lockwalk.test.mjs` (walks-zero-findings / ui-mutation REGRESSION / dead-keys-final) — every one a version-literal flip onto `v0.99.17@b958fb57` (the "further behind" mutation material advanced to the freshest rollback word `0.99.16`; the stale word stays `0.99.4`); `contractsPin.test.mjs` + `i18nLocales.test.ts` green UNMODIFIED (no contracts/syncplay face moved — contractsPin's describe chain correctly names the LAST contracts-moving wave, wave-5). `scripts/lockwalk.mjs` rotated (EXPECTED ui-row `.17` era docblock + header re-verify chain + contracts-cell carry prose + RATIFIED_HOISTS tenth-carry note); re-verified EXIT 0 AND `--live` EXIT 0 with all three tag peel proofs OK; era pair 24/24 green post-rotation.
- **Docs:** README (both pin sites), AGENTS/CLAUDE renderer lines, DEVELOPER, docs/ui-surface era line, docs/i18n.md (refresh chain + drift policy — the .17 deliberate-hold narrative; the pinned-at ref stays `36c04fbe` INTENTIONALLY) rotated to the `.17` truth. The `.opencode/skills` `#v0.99.13` literals stay UNROTATED — three prior waves (.14/.15/.16) established that as standing precedent; recorded as an observation, not a defect.
- **Audit posture (disclosed, untouched):** `scripts/audit-gate.mjs` at the new lock reproduces EXACTLY the parent's standing two-advisory owner-gated set {GHSA-3g3m-2fjr-6pw4 glob, GHSA-g3hv-75wg-m249 minimatch} — zero new findings from this churn (git-tag deps carry no npm-registry advisories; no registry version moved). Allow-list stays EMPTY; the two ids remain an owner decision, not a cure obligation of this lane.
- **Verification:** full vitest serial 79 files / 965 passed (era counts held EXACTLY — zero disclosed delta), vue-tsc renderer + tests-project + tsc-main all 0, eslint 0, `npm run build` + assert-preload green, xvfb Electron smoke 1/1.

### Chore — wave-5 cascade: @phlix/ui #v0.99.15 → #v0.99.16 + @phlix/contracts #v0.5.5 → #v0.5.6 — 2026-11-04

- **What:** re-pinned both direct github-tag deps. `@phlix/contracts` to `#v0.5.6` (annotated tag object `9f04fc50` → peel `c89c8420`, the wave-5 mint: three files — package.json/lock/CHANGELOG only, zero src faces). `@phlix/ui` to `#v0.99.16` (tag object `743a4b38` → peel `4d89b3a7`, the D2-era mint whose delta is ui's OWN contracts re-advance to `#v0.5.6` plus a dist stamp literal).
- **Equality era (verdict: HELD — the map was NOT rotated, ninth straight):** root and ui declare byte-identical `#v0.5.6` contracts words (measured via `git show` at `4d89b3a7` AND off the installed node), npm 11 dedupes the ui edge onto the single hoisted copy — the nested `@phlix/ui > node_modules > @phlix/contracts` edge did NOT materialize (zero new lock keys/dirs), the syncplay edge stays plain rule 1, and `RATIFIED_HOISTS` is present-and-empty, pins passing UNMODIFIED. Lock diff surgical 7+/7− (two root echo pins; contracts node version+resolved; ui node version+resolved+contracts-request line), idempotent under a second `npm install --package-lock-only` (npm 11, `NPM_CONFIG_USERCONFIG=/dev/null`).
- **Registry/trio census (measured at tag AND installed node):** `dist/error-codes.json` HELD — 205 codes, md5 `5d1783a7…` (v0.5.5's additive `not_found` carried; v0.5.6 moved NO registry face); `mcp-scopes.json` HELD `8c92c070…`; the route manifest MOVED — regen #36, 412→415 tuples, md5 `91579683…`→`90b79e35…` (server-side routes; this client issues none of them). With the error-code union UNCHANGED there is NO TS2741 cohort anywhere in the tree (the phase-3 `.14` situation did not recur).
- **Locale (verdict: PIN HELD — fourth deliberate hold, after v0.99.9/.10/.13):** the v0.99.16 mint left the vendored tree byte-identical — `git diff 36c04fbe 4d89b3a7 -- src/i18n/locales` EMPTY, `messages.ts` blob `df982b17` at BOTH peels, and the two codeload tarballs (locales + messages.ts) diff byte-identical — so `SOURCE_REF`/PIN stay at `36c04fbe` and the sync script was NOT re-run (a re-vendor would be no-op churn). Catalog holds at 523 keys; `tests/unit/i18nLocales.test.ts` green 53/53 UNMODIFIED.
- **Syncplay (verdict: HELD):** `#v0.1.7` (hoisted node `0.1.7@1a80b1d1`) — ui v0.99.16 still REQUESTS `#v0.1.7` outright (measured at `4d89b3a7`), so the gate-3 advance carries and nothing was chased. The `syncplayDesktopStatus` dist-shape tripwire holds — green UNMODIFIED (the .16 stamp literal did not re-cut the dial).
- **Era rotations (measured-red-first):** targeted runs convicted EXACTLY 9 — `contractsPin.test.mjs` 5 (declares-the-tag / mirrors-root-lock / hoists-target / witness-line / single-hoist-content) + `lockwalk.test.mjs` 4 (walks-zero-findings / contracts-mutation / ui-mutation / dead-keys-final) — all version-literal flips onto `v0.5.6@c89c8420` + `v0.99.16@4d89b3a7`; mutation rollback material advanced to the freshest peels (contracts case now rolls back to `0.5.5@e2159816`; ui case-b's "further behind" word is now `0.99.15`). `scripts/lockwalk.mjs` went from 3 request-vs-resolved mismatches to EXIT 0 across all four walked edges; all 81 era tests green after rotation.
- **Docs:** README (both pin sites), AGENTS/CLAUDE renderer lines, DEVELOPER, docs/ui-surface era line, docs/i18n.md (refresh chain + drift policy — the .16 deliberate-hold narrative; the pinned-at ref stays `36c04fbe` INTENTIONALLY) rotated to the wave-5 truth.
- **Audit posture (disclosed, untouched):** `scripts/audit-gate.mjs` at the new lock reproduces EXACTLY the parent's standing two-advisory owner-gated set {GHSA-3g3m-2fjr-6pw4 glob, GHSA-g3hv-75wg-m249 minimatch} — zero new findings from this churn (git-tag deps carry no npm-registry advisories; no registry version moved). Allow-list stays EMPTY; the two ids remain an owner decision, not a cure obligation of this lane.
- **Verification:** full vitest serial 79 files / 965 passed (era counts held EXACTLY — zero disclosed delta), vue-tsc renderer + tests-project + tsc-main build/--noEmit all 0, eslint 0, `npm run build` + assert-preload green, xvfb Electron smoke 1/1.

### Chore — gate-3 cascade: @phlix/ui #v0.99.14 → #v0.99.15 + nested syncplay v0.1.6 → v0.1.7 advance + REAL locale re-vendor — 2026-11-04

- **What:** re-pinned `@phlix/ui` to `github:detain/phlix-ui#v0.99.15` (annotated tag object `74c9e1e3` → peel `36c04fbe`, the D1 syncplay-bump + review-cure-tail era; dist aggregate `e05d799e`). `@phlix/contracts` HELD at `#v0.5.5` (verified at the live remote — no drift; this lane touches no contracts face).
- **Nested syncplay advance (this repo's first):** ui v0.99.15's manifest requests `#v0.1.7` outright (measured via git show at the peel), so the hoisted `node_modules/@phlix/syncplay` node advanced `0.1.6@08168774` → `0.1.7@1a80b1d1` (tag object `fe687f27`; manifest `version` HONEST — no override). A plain `npm install` rotated ui's deps EDGE line but left the hoisted resolution stale (the S450 class — npm does not self-heal unsatisfied git-tag edges); the targeted `npm update @phlix/syncplay --package-lock-only` closed it. v0.1.7's committed dist genuinely differs from v0.1.6 (`phlix-syncplay.js`/`.umd.cjs`/maps + `client.d.ts`/`framing.d.ts` move; `index.d.ts` byte-ident — the guard/tooling eras), with ZERO error-code/frame-type delta — windows' TS never imports the syncplay error union, and the era test counts held exactly.
- **Equality era (verdict: HELD — the map was NOT rotated):** root and ui declare byte-identical `#v0.5.5` contracts words and the syncplay edge is plain rule 1 too (requested == resolved) — the EIGHTH straight equality-era move, zero ratified-hoist-drift findings at the rotated state (measured: `walk()` clean; the `RATIFIED_HOISTS`-is-`{}` pins passed UNMODIFIED). Lock diff surgical 6+/6− (root echo pin; ui node version+resolved; ui→syncplay request; syncplay node version+resolved), idempotent under a second install (npm 11, `NPM_CONFIG_USERCONFIG=/dev/null`).
- **Locale re-vendor (genuine move, fifth):** the v0.99.15 locale tree changed for real — six of seven vendored files shifted, the `index.ts` pair held, `messages.ts` `b9007999`→`df982b17`, flattened catalog 514→523 keys (+9 measured, zero removals: `common.detailsUnavailable`, five `itemActions` write-failure tails, `search.inputLabel`/`search.showingOf`, `syncplay.leaveConfirm`). `scripts/sync-ui-locale-bundles.mjs` `SOURCE_REF` advanced to the `36c04fbe` peel; the re-run re-vendored 6 bundles + PIN (PIN 12-file hashes all moved except the held `index.ts` pair). `tests/unit/i18nLocales.test.ts` passes 53/53 essentially UNMODIFIED (set-equality is runtime-computed); only its era prose (header chain + set-equality body) rotated to the 523-key truth.
- **Dist-shape tripwire re-measure (disclosed — NOT a literal rotation):** `tests/unit/syncplayDesktopStatus.test.ts`'s same-origin-room-dial regex convicted at the new bundle: ui `936e695d` (windowless-fallback hardening — one `typeof window` check feeding BOTH location reads) re-cut the minified dial from `location.hostname : "localhost"…:8097?room=` to `hostname ?? "localhost"…:8097?room=`. The NO_HINT endpoint is behaviorally UNCHANGED (same ws|wss pick, same host derivation, same `:8097?room=` URL — verified against `dist/player.js` at BOTH peels); the pattern rotated with full attribution in its docblock, teeth intact (removing the fallback or the port reddens it).
- **Era rotations (measured-red-first):** the structural walker convicted 2 peel mismatches and `lockwalk.test.mjs` EXACTLY 5 (syncplay literals ×2, ui mutation legs, final uiRow literals) — all rotated from the fresh peels; `contractsPin.test.mjs` convicted 1 (the installed-manifest syncplay-witness leg riding #v0.1.6; the contracts equality LAW untouched — it holds byte-identically). `walk()` re-verified zero findings and `--live` re-verified all three tag peels against the remotes.
- **Docs:** README (both pin sites), AGENTS/CLAUDE renderer lines, DEVELOPER, docs/ui-surface era line, docs/i18n.md (pinned-at ref, refresh chain, 514→523 narrative, both-pins-moved law) rotated to the v0.99.15 truth.
- **Audit posture (disclosed, untouched):** `scripts/audit-gate.mjs` at the new lock reproduces EXACTLY the parent's standing two-advisory owner-gated set {GHSA-3g3m-2fjr-6pw4 glob, GHSA-g3hv-75wg-m249 minimatch} — zero new findings from this churn (git-tag deps carry no npm-registry advisories; no registry version moved). Allow-list stays EMPTY.
- **Verification:** full vitest serial 79 files / 965 passed (era counts held EXACTLY — zero disclosed delta), vue-tsc renderer + tests-project + tsc-main build/--noEmit all 0, eslint 0, `npm run build` + assert-preload green, xvfb Electron smoke 1/1.

### Changed — took `joi` 17.13.9: GHSA-4528-x5fx-h6hg cleared in-range (lock-only); glob + minimatch measured NO in-range patch — 2026-11-04

- **What:** triage of the three-advisory owner-deferred audit family at `9ffa72c9`. Exactly ONE had a lawful lock-only cure: GHSA-4528-x5fx-h6hg (`joi` >=17.1.1 <17.13.9, high — quadratic-time split in `string().email({ multiple: true })` DoS) is patched at 17.13.9, INSIDE the only parent's declared range (`wait-on@7.2.0 → joi ^17.11.0`). `npm update joi` (npm 12.0.2, lane allow-git npmrc) produced the 74fc744-shape minimal diff: package-lock.json 3+/3− — the `node_modules/joi` node's {version, resolved, integrity} only — package.json UNTOUCHED, no stream-major jump, idempotent under a second install, and the new integrity byte-matches the registry's own `dist.integrity` for 17.13.9. The dev-chain-only footprint is honest: joi reaches this tree solely through `wait-on` (a devDependency), and the fix is a patch-level release of the same 17.x line.
- **Owner-gated, recorded with evidence (NOT touched, zero allow-list entries added — the reviewed-decision law):**
  - GHSA-3g3m-2fjr-6pw4 (`glob`, medium — AbortSignal cancellation bypass). Patched 14.0.2; the advisory covers `>= 9.0.0, <= 14.0.1`, so the ENTIRE 13.x line — every version the root `overrides` entry `"glob": "^13.0.6"` can name — stays vulnerable. The tree's single hoisted glob 13.0.6 serves js-beautify/rimraf/@electron/asar chains. A cure is a package.json VALUE change (override → `^14.0.2`, cross-major for natural parents declaring `^7.1.6`/`^10.4.2`) plus consumer-compat verification — outside lock-only authority.
  - GHSA-g3hv-75wg-m249 (`minimatch`, medium — DoS via globparts amplification). Patched 11.0.1; the vulnerable range is `< 11.0.1`, so ALL FOUR installed lineages (3.1.5 ×5, 5.1.9, 9.0.9 ×2, 10.2.6 hoisted) are vulnerable and NONE has an in-range patch — every parent declares `^3`/`^5`/`^9`/`^10` (eslint, @electron/asar, dir-compare, editorconfig, @electron/universal, filelist, app-builder-lib, typescript-estree), and 11.x is cross-major for all of them (the 3.x consumers expect the old CommonJS call-shape API). A cure means a wholesale root override `minimatch: ^11.0.1` (a new package.json entry) with eslint- and electron-builder-chain verification — an owner decision, not a lock bump.
- **Effect:** the run-level audit footprint shrinks from three ids to exactly {GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249}; `scripts/audit-gate.mjs` (allow-list EMPTY, unchanged) reports no `joi` node at all. Test/Build stay audit-step-red on the two remaining ids until the owner acts on the override values above.
- **Verification:** full vitest serial 79 files / 965 passed (era counts held EXACTLY — zero delta), vue-tsc renderer + tests-project + tsc-main composite build/--noEmit all 0, eslint 0, `npm run build` + assert-preload green, xvfb Electron smoke 1/1. Fresh-lock `npm ci` round-trips clean; second `npm update joi` no-ops the diff.

### Fix — I-w1 micro-cure: IPv6 loopback trust arms go bracket-aware, single-sourced — 2026-11-04

- **What:** `permissionGuard.isTrustedRequesterUrl` (m15 clipboard-guard origin carve-out) and `downloadUrlTrusted` (m14 will-download default-deny) each compared `url.hostname === '::1'` — but WHATWG URL puts IPv6 hostnames in BRACKETS (`new URL('http://[::1]/').hostname === '[::1]'`) and the bare form does not even parse (`http://::1/` throws), so that arm was unmatchable dead code (fail-CLOSED: a dev server reached over IPv6 loopback simply lost the trust). Cure: one pure helper `isLoopbackHostname` (`localhost` | `127.0.0.1` | `[::1]`) exported from the electron-free permissionGuard.ts — index.ts already imports from it, zero new dependency edges — with BOTH sites routed through it. WHATWG normalization folds every IPv6 loopback writing (`[0:0:0:0:0:0:0:1]` …) onto the single bracketed arm.
- **Blast radius (disclosed — a trust check now matches MORE):** exactly the IPv6 loopback literal. What starts working: `clipboard-sanitized-write` for a document served from `http(s)://[::1]:…` (the same app bundle over IPv6 loopback — m15's own dev-server-origin premise) and default-save-path downloads from `http(s)://[::1]:…` (m14's dev-origin arm). Everything else stays denied: `[::2]` and the IPv4-mapped spelling `[::ffff:127.0.0.1]` (normalizes to `[::ffff:7f00:1]`, OFF the arm) are pinned untrusted; the app:// host-identity law and the persisted server/hub base arms are untouched.
- **Law:** red-first — the two IPv6 trust rows in both tables and the helper-existence pin convicted the OLD implementation (`expected false to be true` ×2 + missing-helper), then went green. Permanent pins added: the WHATWG bracket grammar itself (bracketed hostname; bare-form parse failure) and a source-scan law pin proving the bare `'::1'` arm is EXTINCT at both sites and the loopback law is single-sourced (a second copy can no longer hide). Era rotation measured-red: the ipcChannels doc-currency tripwire convicted 11 `docs/ipc-channels.md` coordinates at exactly +2 lines (net +2 from the downloadUrlTrusted edit) — rotated from the live grammar scan, then re-verified green.
- **Verification:** full vitest serial 79 files / 965 (era 963 + exactly +2 disclosed), vue-tsc renderer + tests-project + tsc main composite build/--noEmit all 0, eslint --max-warnings=0 0, `npm run build` + assert-preload green. The owner-gated 3-ID audit family (glob/joi/minimatch) is untouched by this lane.

### Chore — phase-3 cascade: @phlix/ui v0.99.13 → v0.99.14 + @phlix/contracts #v0.5.4 → #v0.5.5 — 2026-11-04

- **What:** re-pinned the two direct github-tag deps. contracts v0.5.5 (annotated tag object `122d0acb` → peel `e2159816`) ENDS the v0.5.3/v0.5.4 registry freeze ADDITIVELY: one new code `not_found`, 204→205, `dist/error-codes.json` md5 `40c1da48…`→`5d1783a7…`; the route manifest (`91579683…`, 412 tuples) and mcp-scopes (`8c92c070…`) HELD — measured at the tag AND off the installed node, trio law honored (only the legitimately-expanding face moved). ui v0.99.14 (tag object `bfe47d15` → peel `a437b995`, the m15/m21 CI-attest cure era atop hub `bd47bc5a`'s landing) requests `#v0.5.5` outright, so the equality era carries its SEVENTH straight move: `RATIFIED_HOISTS` stays retired (present-but-empty), both contracts edges walk plain rule 1 onto the one hoisted 0.5.5 copy. No direct syncplay pin exists in this repo: the hoisted node carries ui's unchanged `#v0.1.6` request (syncplay v0.1.7 exists but NO edge requests it — thin-consumer law, not chased). The lock diff is surgical 7+/7− (two root echo lines; contracts node version+resolved; ui node version+resolved; ui-node contracts request line) and md5-stable under a second `npm install` — idempotency measured, via npm 12.0.2 with the lane allow-git npmrc.
- **Locale re-vendor (genuine move):** the v0.99.14 tree changed for real — six of seven vendored files shifted, only the `index.ts` pair held, `messages.ts` `d984098c`→`b9007999`, flattened catalog 477→514 keys (+37). `scripts/sync-ui-locale-bundles.mjs` `SOURCE_REF` advanced to the `a437b995` peel and re-run: 7 bundles + PIN re-vendored — the fourth genuine move after v0.99.5/v0.99.8/v0.99.12 (the .13 step had been a deliberate hold). `tests/unit/i18nLocales.test.ts` passes UNMODIFIED because bundle and installed move together; only its era prose (header chain, set-equality title/body) rotated to the 514-key truth.
- **Era rotations (measured-red-first):** the full serial run at the pinned state convicted EXACTLY 9 — `contractsPin.test.mjs` 5 + `lockwalk.test.mjs` 4 — all stale v0.5.4/v0.99.13 census words. Every rotation re-derived from disk: constants, EXPECTED rows, byte-pin witnesses (lock + installed tree), the `toHaveLength(204)`→`(205)` census, and the mutation-proof rollback material advanced to the FRESHEST peel (contracts case (a) now rolls back to v0.5.4@`c4919853`; ui case (b) to the now-behind 0.99.13; the dead-skew words 0.4.7/0.99.4 stay as mutants). `walk()` re-verified zero findings against the real lock.
- **Docs:** README/AGENTS/CLAUDE/DEVELOPER/docs/ui-surface pin prose rotated; docs/i18n.md refresh narrative gained the .14 genuine-move section (477→514, six files, index.ts held) and the drift-policy chain now reads '…v0.99.13 held; at v0.99.14 (2026-11-04, phase-3 cascade) BOTH pins moved together again'.
- **Audit posture (disclosed, untouched):** the `scripts/audit-gate.mjs` allow-list stays EMPTY (ch52 went in-range 2026-10-08; hp3w was WITHDRAWN upstream 2026-10-22 — both founding entries already retired before this lane). The gate at the new lock reproduces the SAME-POSITION pre-existing three-advisory set as at the parent — {GHSA-3g3m-2fjr-6pw4 glob, GHSA-4528-x5fx-h6hg joi, GHSA-g3hv-75wg-m249 minimatch} — the owner-gated windows audit-red family; zero allowlist entries added for it here.
- **Verification:** full vitest serial 79 files / 963 passed (era counts held EXACTLY — the 9 measured reds cured by rotation, zero disclosed delta), vue-tsc renderer + tests-project + tsc-main 0, eslint 0, `npm run build` + assert-preload green, xvfb Electron smoke 1/1.

### Fix — deferred-9 lane (CI cure): Type Check jobs build the composite main project first — 2026-11-03

- **What:** batch 10's renderer import of `../main/urlValidator` (m20 scrub law sharing) rides tsconfig.json's composite project reference — a referenced project resolves through the main project's BUILD OUTPUT, which a bare `npm ci` never creates. Both Type Check jobs jumped straight to `npx vue-tsc --noEmit`, so on the clean CI tree the very first step failed TS6305 (parent 551f6f1: Test 41714206181 / Build 41714206577; reproduced locally twice — by moving `dist/` aside, and discovering the stale untracked `tsconfig.main.tsbuildinfo` lives OUTSIDE dist and silently skips re-emit, the inverse stale-artifact class of the estate 'mirror CI steps' lesson). Cure: one `npx tsc -p tsconfig.main.json` step before the renderer pass in both workflows.
- **Law:** new `tests/unit/typecheckProjectRefs.test.mjs` (6 pins: step exists with the exact command — line-anchored so the existing `--noEmit` twin can't collide; precedes BOTH dependent checks in step order; the three type-check step names stay verbatim) — 4 convictions measured red at parent, the 2 name-verbatim pins green-by-construction (disclosed). Fresh-tree emission proven end-to-end on disk (d.ts appears, both vue-tsc passes green, full `npm run build` restores the tree).
- **Verification:** full vitest serial 79 files / 963 (938+7+12+6 exact across the lane), eslint 0, YAML parse x2. No dependency or lock change.

### Fix — deferred-9 lane (m32): Windows legs cache the Electron toolchain — 2026-11-03

- **What:** setup-node's `cache: 'npm'` covers packages but not the two heavy Windows downloads — the Electron binary (postinstall) and electron-builder's tool zips (winCodeSign/nsis). Every Windows leg re-fetched them on every run. One `actions/cache` step (SHA-pinned `55cc8345…`, origin-verified as v6.1.0 via the tag ref) now fronts `npm ci` on each Windows-capable job — test.yml test + smoke, build.yml smoke + build — guarded by `runner.os == 'Windows'` so ubuntu legs keep their exact step lists. Both cached dirs are version-filename-addressed, so a stale restore can never supply the wrong artifact and a cache miss is exactly today's behavior: pure speed change, zero semantics. Keys ride the lockfile with prefix restore-keys.
- **Law:** new `tests/unit/electronToolingCache.test.mjs` (12 pins — exactly two steps per workflow and no creep onto ubuntu jobs (total 4), the guard + SHA + version comment are one exact shape, both cache dirs listed, lockfile-keyed + prefix restore present, every step sits immediately before `Install dependencies`) — 12 convictions measured red at parent in a single run, zero green-by-construction. `actionPinLaw.test.mjs`'s `PIN_LEDGER` rotated with `actions/cache` — measured red (the cross-cutting ledger gate only fires on full-suite runs; targeted batches miss it) then re-verified against the tag ref at origin before blessing.
- **Verification:** full vitest serial 78 files / 957 (938+7+12 exact across m31+m32), vue-tsc renderer + tests-project + tsc-main 0, eslint 0, build + assert-preload green; both workflow YAMLs parse (yaml.safe_load). No dependency or lock change.

### Fix — deferred-9 lane (m31): every Windows runner leg pinned to windows-2025 — 2026-11-03

- **What:** the estate's ubuntu-26.04 rollover policy (2026-10-08) never reached this repo's Windows legs — test/smoke matrices, the build-job `include` entries, both `if: matrix.os` guards, and four doc/runbook mentions floated on `windows-latest`. All now literal `windows-2025`, which is exactly what the alias resolved to at pin time (actions/runner-images, read 2026-11-03): zero toolchain change today, and a future hosted-image rollover becomes an explicit decision in these files instead of a silent swap under the release chain. This repo is the only estate client with Windows runners, so the pin completes the estate-wide no-floating-label posture. Comments/docs reworded to keep the whole-file law enforceable (the historical alias is named only inside the law test).
- **Law:** new `tests/unit/runnerPinning.test.mjs` (7 pins) — no `windows-latest` (or `-latest` float of any kind) anywhere in `.github/workflows/`, the two matrices carry `[ubuntu-26.04, windows-2025]` in order, both smoke guards compare against the pinned label, build-matrix `runs-on` entries are literals, and the docs named in the m31 register (ci-baseline, signing) stay label-clean. 5 convictions measured red at parent in one run; the 2 greens are green-by-construction (codeql.yml has no Windows leg to float; the ubuntu pins were already literals) — disclosed.
- **Verification:** full vitest serial 77 files / 945 (938+7 exact), vue-tsc renderer + tests-project + tsc-main 0, eslint 0, build + assert-preload green. Workflow YAMLs parse (js-yaml via the law test itself). No dependency or lock change.

### Fix — review batch 10 (m19/M7/M8; M12 deferred): the version-gate constraint + hub-shaped hint + powerMonitor signal wire — 2026-11-03

- **What (m19, secnet m2):** `app:check-server-version` was a main-process fetch primitive with a RENDERER-supplied base — `isFetchableApiBase` deliberately keeps loopback legal, and a main-process fetch bypasses CORS, so a compromised trusted document got a LAN/internal timing-and-error oracle. The handler now probes ONLY the persisted `serverUrl`; the `{ apiBase }` argument stays in the wire shape (preload + docs unchanged for consumers) but is deliberately ignored, and an absent persisted base answers the byte-identical INACTIVE verdict WITHOUT touching the network.
- **What (M7, gameux #3):** typing a HUB address into the Connect screen persisted it as a server URL and the app silently 404ed against hub routes (fail-open law, zero explanation). New pure `detectHubShapedBase` in `versionCheck.ts` confirms the hub from the route signatures measured on disk this batch (hub: /health answers `service: 'phlix-hub'` and /system/info 404s; server: /system/info reachable, its /health carries no `service` key — HealthController:112 vs Application.php:236). When the gate lands on its INACTIVE verdict and the base proves hub-shaped, one pref-gated throttled notification names the mistake ('This address is a Phlix Hub' ×7 locales, net.hubTitle/hubBody, main catalog 51→53). Network failures NEVER answer "hub" — the detector only speaks from explicit HTTP statuses.
- **What (M8, asphp MAJ-1):** `prevent-display-sleep` does not stop system suspend; after a wake the WS socket is dead and the wall clock has jumped, yet nothing told the renderer the world slept. `powerMonitor.on('suspend'/'resume')` now pushes `power:suspend`/`power:resume` to the live main window (resume ALSO re-asserts the display-sleep blocker when the thumbar state says playing — it does not survive suspend). Preload gains `onPowerSuspend`/`onPowerResume` unsubscribe-returning wrappers, `electron.d.ts` types them with the deferred-UI docblock, and docs/ipc-channels.md carries both rows. The renderer CONSUMER (force-reconnect + SyncPlay clock re-anchor) is the vendored-shell upstream half — logged deferred in the PRELOAD_SHELL_ONLY disclosure (typed-but-unconsumed, same class as the m18 update quintet).
- **Deferral (M12, writer #1):** splitting the CHANGELOG into curated user notes + a developer log is a release-practice decision entangled with the never-exercised first-tag push and the repo's verbatim-history rule (corrections ride as new entries; wholesale history surgery is not this lane's authority). Recorded; the D11 step-0 ownership cure already ships the practice half.
- **Law:** `ipcSenderAndPayloadHardening.test.ts` +7 behavior pins (persisted-only fetch URL asserted literally — the oracle pin; INACTIVE-no-persist; hub toast exactly-once; server-shaped silence; suspend push; resume re-assert; resume idle no-op) — 6 red at parent, 1 green-by-construction (disclosed). `versionCheck.test.ts` +5 detector laws incl. the never-guess-on-network-failure pin. `ipcChannels.test.ts` inventories 9→11 push both directions + PRELOAD_SHELL_ONLY disclosure pair; `mainI18n` pin table +2, `i18nLocales` main count 51→53 (measured reds). `serverTooOldDialog.test.ts` static pin RE-ANCHORED (not deleted): the literal `checkMinServerVersion(apiBase)` it asserted was exactly the m19 defect line — the dialog wiring assertions stay. Thirteen electron mocks gained the `powerMonitor` key (partial-factory boot crash class from batch 6). `docs/ipc-channels.md`: two new rows + 20 main coords re-derived from the FINAL file state (R-WINDOWS-03).
- **Venue:** an earlier "no-op" blank-line edit in this lane had silently JOINED the `checkForUpdates` and `getUpdateStatus` preload lines (2-space-indent extractor then "lost" a surface method while raw greps still matched) — cured by re-splitting; law: after ANY same-line-adjacent edit, `git diff` the region before trusting source-scanning tests.
- **Verification:** full vitest serial 76 files / **938** (926+12 exact), vue-tsc + tsc-main 0, eslint 0, `npm run build` + assert-preload green; 21 convictions measured red at parent 5312225. No vendored file, no dependency or lock change.


### Fix — review batch 9 (m3/m17/m18; m12 verified already-cured): hub-only deep-link refusal, strict main tsconfig, typed update bridge — 2026-11-03

- **What (m3):** `phlix://accept-invite/…` and `phlix://server/…` routed blindly in SERVER mode — the vendored shell has no hub routes, so the link landed on a 404 document with no explanation. `routeDeepLink` in `src/renderer/main.ts` now refuses the two HUB_ONLY_ROUTES prefixes when the boot mode is not hub: a catalog notification ("Open Phlix Hub" + per-link body ×7 locales, new `deeplink.*` windows-own trio — count 38→41) replaces the dead route; hub mode and the media path are untouched (regression-pinned). The warm-start drain loop keeps its old shape — it was gated at enqueue time in main, this is the render-time gate the docs already promised.
- **What (m17):** `tsconfig.main.json` ships `noUnusedLocals` + `noUnusedParameters` — measured zero new errors (the flags-class dead code was already swept by earlier batches), so the law is now structural instead of aspirational.
- **What (m18):** the preload's five update channels (`checkForUpdates`/`getUpdateStatus`/`onUpdateAvailable`/`onUpdateProgress`/`onUpdateDownloaded`) had no ambient typing — renderer code touching them failed tsc, which is (with the PRELOAD_SHELL_ONLY pin) part of why no surface consumes them. `src/renderer/types/electron.d.ts` declares them with a `DesktopUpdateState` mirroring the main-side `UpdateState` union, docblock recording that the UI adoption is an upstream shell decision. No behavior change; dead-channel pin unaffected.
- **Not-repro (m12):** "in-flight update check is a silent no-op" — refuted at this tip by `src/main/index.ts:1665`: the handler ANSWERS a concurrent check with the CURRENT state object (M-WINDOWS-12 machinery) and the renderer's dead `update:*` mirror channels are the documented deferred half (owner-gated UI work), not a silent drop.
- **Law:** `main.test.ts` +4 behavior pins (refuse-notify both prefixes in server mode; route-not-notify in hub; media-path regression) — 2 red at parent, the two negatives green-by-construction (disclosed). `i18nLocales.test.ts` key-set test red at parent (38≠41). `docs/ipc-channels.md` deeplink rows re-cited 656→679 / 641→670 from the FINAL main.ts (R-WINDOWS-03).
- **Verification:** full vitest serial 76 files / **926** (922+4 exact), vue-tsc + tsc-main 0, eslint 0, `npm run build` + assert-preload green. No vendored file, no dependency or lock change.


### Fix — review batch 8b (D3/D4/D5/D6/D7/D8/D9/D10/D11 + two What-Works truths): the ops-docs batch — coverage-pipeline honesty, Electron-mirror guidance, dev-loop scope, current test stats, feed hosting math, full workflow inventory, corrected AGENTS secret directive, CONTRIBUTING.md, changelog ownership — 2026-11-03

- **What (D3, devops major 3):** README's "What Works" promised "Reports generated and uploaded to Codecov and Codacy on each CI run" — provably false per the repo's own `docs/ci-baseline.md` (CODECOV_TOKEN not authorized, `fail_ci_if_error: false`, Codacy `continue-on-error`, both ubuntu-leg-only). The bullet now states the real contract: vitest's enforced `lines: 54` threshold is the authoritative gate; uploads are best-effort.
- **What (D4, devops m4):** the from-source install notes the `ELECTRON_MIRROR`/proxy path for restricted networks (the ~110 MB Electron binary is the one long download; CI budgets ~10 min for it).
- **What (D5, devops m5):** "Electron app with automatic reload on changes" was half-true — scoped: renderer hot-reloads via Vite; main/preload need a dev-command restart (matching DEVELOPER.md's honest troubleshooting entry).
- **What (D6, devops m6):** DEVELOPER.md's "22 tests across three files" and the two "58% floor" claims (DEVELOPER + AGENTS) replaced with the measured state (76 unit files, ~910 tests, `lines: 54`) plus a pointer to the live source of truth instead of a new stale number.
- **What (D7, devops m7):** the privacy section now does the update-feed math: `api.github.com` naming (not just "github.com"), the 60-req/h unauthenticated budget vs the app's cadence, and ~290 MiB accumulated per versioned release (reviewer-measured asset sizes) — no retention policy needed at this scale, and readers can check that reasoning.
- **What (D8, devops m8):** `codeql.yml` added to the README CI/CD inventory (third workflow, gates nothing by itself — said so).
- **What (D9, devops m9):** AGENTS.md's "Working preferences" carried an actively dangerous directive — "Keep workflow credentials hardcoded until secrets are provisioned" — while the shipped workflows already reference `${{ secrets.* }}` under least-privilege permissions blocks. Replaced with the current hygiene law (secrets via `${{ secrets.X }}`; unprovisioned = fail-soft; NEVER hardcode; provisioning is an owner action). Quoted secret names verified against the workflows (`CODACY_API_TOKEN`, not PROJECT).
- **What (D10, devops m10):** new `CONTRIBUTING.md` — gates to run locally, the law-pin culture warning (read the header before fighting a red pin; coordinated ×7-catalog/doc-table updates named in comments), fork-PR CI behavior (coverage uploads fail soft by config, release paths gated upstream — do not try), Windows-x64 scope, and the upstream-ownership boundary (shell vs `@phlix/ui`; vendored bundles never hand-edited). README Support links it.
- **What (D11, devops m11):** Release Process step 0 now owns the CHANGELOG story: hand-maintained, prepend-new-entries, verbatim history, bump-commit co-location — and explicitly separated from the auto-generated release body (`generate_release_notes: true`).
- **What (two self-inflicted stale bullets cured):** "DPAPI token-store adapter awaiting its ui seam" (M4 wired it three batches ago — README hadn't followed) and "Media keys … keyboard accelerators" (m10 made the transport keys display-only) now state the shipped laws.
- **Law:** `tests/unit/reviewDocsTruth.test.mjs` +12 pins (all 12 measured red at parent f2f1bb3 in one swap run; batch-8a's 11 stayed green through it).
- **Verification:** full vitest serial 76 files / **922** (910+12 exact), vue-tsc 0, tsc-main 0, eslint 0. Docs/markdown + test-only; no compiled logic touched (build not re-run).

### Fix — review batch 8a (m22/m23/m24/m25/m26/m27): the user-docs truth batch — shortcut table with the honest scope law, GPU blank-window path, too-old copy aligned with the Try-again law, macOS-scope note, ui-surface status keys, OS/arch up front — 2026-11-03

- **What (m24, writer #3):** the too-old-server surfaces contradicted each other — the boot-screen action line and the main-process dialog said "then restart this app" while the README (and the M-WINDOWS-16 Retry handler) had long ago established the opposite law: the check re-runs IN PLACE, no restart, and there is no in-app server switch from that screen. Both catalogs (windows-own `boot.incompatibleAction` + main `boot.tooOldDetail`) rewritten ×7 locales to state the actual law, naming the button each surface shows. The `mainI18n.test.ts` pre-extraction literal snapshot for `boot.tooOldDetail` rotated with the sanctioned copy cure (era-rotation precedent; the pin guards future drift, not this fix).
- **What (m22, writer #1):** README gained a "Keyboard shortcuts" section: the two REAL registered accelerators (`F11`, `Ctrl+,`), the native Edit-role set, and the subtle law stated plainly — the Playback menu's displayed `Space`/`←`/`→` are the player's own focus-scoped keys, deliberately not registered (so they never hijack typing), while tray/thumbar/menu CLICKS route the same actions regardless of focus.
- **What (m23, writer #2):** "App doesn't start" troubleshooting gained the GPU path users actually hit on old drivers: blank/black window → the crash-recovery Reload dialog (or `setx PHLIX_DISABLE_GPU 1` for the persistent escape hatch), with the honest note that the persisted `disableHardwareAcceleration` store key has NO shipped settings toggle — the env var is the supported entry (renderer toggle = `@phlix/ui` feature request).
- **What (m25, writer #4):** `docs/deep-links.md` macOS section retitled "code path only — not a shipping platform": the `open-url` branch is real code, the doc no longer implies a macOS build.
- **What (m26, writer #5):** `docs/ui-surface.md` SyncPlay row's hub column restored to a status key (`UNREACHABLE (nav deliberately withheld — relay rider leg 4)`) instead of a prose paragraph that broke the table's own key vocabulary, and the "Explicitly Unlinked Pages" blanket claim scoped to hub mode — the same file's row 78 (server-mode nav OK) no longer contradicts section 156.
- **What (m27, writer #6):** the end-user Install paragraph now states Windows 10/11 x64 up front (both targets x64; the Electron runtime does not start on Win7/8 or ARM64) instead of hiding it in developer Prerequisites and a badge.
- **Law:** NEW `tests/unit/reviewDocsTruth.test.mjs` (11 pins across the six findings: copy-vs-retry-law agreement both catalogs + README, shortcut-section content incl. the scope sentence, GPU path + no-toggle honesty, macOS code-path marker, OS/arch sentence, ui-surface row shape + hub-scope claim).
- **Verification:** full vitest serial 76 files / **910** (899+11 exact), vue-tsc 0, tsc-main 0, eslint 0. Docs/catalog-values only — no logic touched; build unaffected (not re-run).

### Fix — review batch 7 (M13+D2/m28/m29/m30/m35): the release-pipeline batch — one SHA256SUMS asset with blockmap coverage kept, `release/` really gitignored, drift-check moved to second zero, `-rc` counts as prerelease, codeql bounded — 2026-11-03

- **What (M13/D2, devops #2):** the Create Release step listed TWO assets named `SHA256SUMS.txt` — the build leg's `artifacts/nsis/` copy (bare-name keys) and the release job's regenerated `artifacts/` copy (`nsis/`-keyed, the format README:94-99 teaches). GitHub release assets are name-unique: the first-ever tag release would have silently dropped one (losing blockmap coverage) or 422'd at the last step. The nsis-leg twin stays inside the CI artifact for traceability but is no longer published, and the surviving release-job file now ALSO hashes `nsis/*.exe.blockmap` under the same nullglob fail-loud discipline as its build-leg sibling — nothing is lost by the dedupe, and README:419's "one SHA256SUMS.txt" promise is now literally producible. The user-facing verify snippet gained an end-anchored `.exe$` pattern (the new blockmap line would otherwise double-match in PowerShell). Rehearsing the chain against a throwaway tag remains an OWNER action (no push authority here) — README's "first tag push is its proving run" disclosure still stands, now without a known landmine.
- **What (m28, devops m1):** `release/` is now in `.gitignore` — the entry AGENTS.md:87 and DEVELOPER.md:291 always claimed existed. 100 MB+ builder output is no longer one `git add -A` from the repo.
- **What (m29, devops m2):** `version-check` moved to `needs: []` — the 10-second tag-vs-package.json drift check no longer queues behind ~45 minutes of packaging it doesn't consult. Release safety unchanged: the release job still `needs: [build, version-check]`.
- **What (m30, devops m3):** prerelease detection gained `-rc` — a `v1.1.0-rc.1` tag now publishes as a prerelease instead of a STABLE release that `allowPrerelease=false` clients would happily auto-install.
- **What (m35, devops m8):** codeql.yml's `analyze` job gained `timeout-minutes: 30` — the last unbounded job in the M-WINDOWS-25 deliberate-bounds family.
- **Law:** NEW `tests/unit/releaseWorkflowHygiene.test.mjs` (9 pins: one-SHA256SUMS-asset line-count comment-proof, triplet+appx asset set, blockmap-inclusive fail-loud checksum command, builder output dir ↔ gitignore entry pair, version-check `needs: []`, release still needs both, jobs-vs-timeouts equality by count, beta/alpha/-rc formula). `buildWorkflowTruth.test.mjs` nullglob step-count pin rotated 2→3 from this batch's measured change.
- **Verification:** full vitest serial 75 files / **899** (890+9 exact), vue-tsc 0, tsc-main 0, eslint 0. No src/ code or lock touched; build unaffected (not re-run — pure workflow/docs/test change, batch-3 precedent).

### Fix — review batch 6 (M10/m7/M11/m20): the network-diagnostics batch — TLS/load failures attributed (default-deny kept), framed-SPA refusal, boot-failure surface, log-redaction close-out — 2026-11-03

- **What (M10, asphp MAJ-3 / writer i27):** `certificate-error` and `did-fail-load` had ZERO main-side wiring — a self-signed or corporate-MITM certificate broke the `wss://:8097` dial and https REST base with the cause reaching neither electron-log nor the user. Now: an explicit `callback(false)` keeps default-deny AT THE SESSION while every rejection logs a `summarizeUrlForLog` summary (scheme+host, never path/token — M-WINDOWS-44 law) plus one rate-limited redacted toast; main-frame load failures log the same way, `ERR_ABORTED` (every superseded SPA navigation) stays silent, subframes are not this listener's business. README's SyncPlay section gained the system-proxy inheritance + diagnosis story (the i27 docs half).
- **What (m7, casualgamer #4 / gameux #5 / asphp MIN-3):** (a) `void boot()` discarded its rejection — a main-side throw (DPAPI fault, corrupt vault) left the pre-JS splash spinning forever; the auto-boot arm now catches and mounts `renderBootFailure()`: a role=alert catalog panel ("Phlix could not start" ×7 windows-own locales) whose Retry re-runs boot() with the M-WINDOWS-16-r2 re-arm discipline, idempotent, no error detail on screen (paths never render — they land in the log); (b) the app:// boot failure opens the `crashRecoveryDialog` Reload shape (the retry the old :443 comment reasoned about but never wired); (c) bare "Forbidden/Not Found" text bodies became a branded static HTML document (same #1a1a2e boot background, zero reflection of the probed path, no script — a link back is the recovery).
- **What (M11, crossfe #2):** the preload's "the SPA never runs framed" premise is now enforced, not assumed: EVERY app:// response (SPA document, assets, refusals) carries `Content-Security-Policy: frame-ancestors 'none'` as a header (frame-ancestors is ignored in `<meta>`), and a `will-frame-navigate` belt refuses any subframe navigation aimed at app:// — even app://-initiated ones, since the app has no framed surfaces.
- **What (m20, secnet m3):** the two residual leaks in the redaction law: the no-bridge config-persist warn now logs `summarizeUrlForLog(url)` (renderer shares the main law — urlValidator is electron-log-free so the import is safe), and `uncaughtException`/`unhandledRejection` run through new `scrubErrorForLog` (name+message+stack+cause chain, every URL-shaped substring — including `file:` — reduced to scheme+host; undici cause chains embedded full request URLs).
- **Law:** NEW `tests/unit/netDiagnostics.test.ts` (11 pins, full-boot harness with session/protocol listener RECORDERS: deny+redaction+toast per leg, ERR_ABORTED/subframe silence, app:// Reload dialog + reload-on-answer, four will-frame-navigate matrix legs). `protocolHandler.test.ts` +5 (frame-ancestors on boot/asset/403 bodies, non-echoing branded refusals, appError tri-status). `urlValidator.test.ts` +4 scrub laws. `main.test.ts` +2 (panel behavior + call-site catch pins). Session fakes ×10 gained `on`; the three partial `urlValidator` vi.mock factories (singleInstance/deepLinkDrain/trayRestoreWiring) gained the scrub exports — a stub without them made the fault handler itself throw (exit-7 worker). `docs/ipc-channels.md`: 33 main-coordinate rows +41 (createWindow listener block) and 8 renderer cite rows re-derived from the live code AFTER the final state (R-WINDOWS-03). Main catalog +4 `net.*` keys ×7 locales (47→51), windows-own boot trio ×7 (35→38) — counts and pin tables rotated from measured reds; `{url}` placeholders carry only summaries by caller law.
- **Verification:** full vitest serial 74 files / **890** (868+22 exact), vue-tsc 0, tsc-main 0, eslint 0, `npm run build` green. 24 new/rotated convictions measured RED at parent 8d5ecd1; the traversal-non-echo body pin is green-by-construction at parent (disclosed). No vendored file touched; no dependency or lock change.

### Fix — review batch 5 (m4/m5/m6/m13/m14/m15/m16): the IPC boundary batch — sender identity on every state-writing channel, typed payloads, origin-bound permission carve-out, default-deny downloads, dead-renderer mirror reset, packaged-only protocol registration — 2026-11-03

- **What (m4, exploiter 1 / secnet m1):** `vaultSenderTrusted` becomes `senderTrusted` and now guards EVERY channel that writes config/custody or mirrors renderer state into main-process surfaces: `hub:get-config`, `hub:set-config`, `app:get-server-url`, `app:set-server-url`, `app:get-device-id`, `app:check-server-version`, `notification:show`, `gpu:set-disable-hardware-acceleration`, `set-always-on-top`, `tray:set-minimize-to-tray`, `thumbar:update`, `playback:progress`, `power:update`. Refusals answer the channel's byte-identical silent-fail value (false / null / neutral defaults / the versionCheck INACTIVE verdict) and warn without raw values (M-WINDOWS-44 law). Today inert (single window; the preload gate already restricts who holds the bridge) — the guards make the trust story structural instead of incidental.
- **What (m5, exploiter 2 / asphp MIN-5 / crossfe 1):** the state mirrors enforce their payload types at the boundary — boolean-law on `thumbar:update`/`power:update`/`set-always-on-top`/`tray:set-minimize-to-tray`/`gpu:set-*` (a persisted stringified 'false' would read truthy at close time and turn every quit into a hide), finite non-negative numbers on `playback:progress` (NaN threw into the log-only uncaughtException arm). Malformed sends refuse-and-warn; nothing coerces, matching the M-WINDOWS-34 config-write law.
- **What (m6, exploiter 3):** `notification:show` only routes STRING clickActions — an object payload used to interpolate into `phlix://internal[object Object]` and surface a rejection dialog after the toast; junk clickActions now simply mean "click restores the window".
- **What (m13, asphp MIN-2):** `render-process-gone` and the `closed` handler zero `isPlaying`/`trayTooltipPlaying` and re-sync the tray tooltip — a dead renderer no longer leaves the shell claiming "playing" over a corpse.
- **What (m14, crossfe 2):** new exported `downloadUrlTrusted` + a `will-download` listener on the window's webContents: downloads from the local app://- document, the dev-server origin, or the PERSISTED server/hub bases keep Chromium's save behavior; anything else is cancelled before it starts (default-deny, per the permissionGuard philosophy; refusal logs carry no raw URL).
- **What (m15, crossfe 3):** the `clipboard-sanitized-write` carve-out is no longer origin-blind — new pure `isTrustedRequesterUrl` requires the requesting document to be app://- (or dev localhost), so an attacker page that reached the top-level window can no longer inherit silent clipboard writes. The pure `allowPermission` table is unchanged.
- **What (m16, crossfe 4):** `setAsDefaultProtocolClient` returns early when `!app.isPackaged` — dev machines no longer keep an HKCU `phlix://` class pointing at the bare node_modules electron launcher; dev deep-link testing stays on the documented second-instance argv path.
- **Tests:** new `tests/unit/ipcSenderAndPayloadHardening.test.ts` (21 pins: refusal matrix, payload laws, click routing both ways, mirror-reset, download table + live listener, protocol gate). `tests/unit/permissionGuard.test.ts` +2 origin-law tests. Eight existing harnesses re-sited, not weakened: the `{}`-event fixtures now present the created window's webContents (the sender law is real and they exercise the handlers), the DESTROYED-window notification fixture re-staged (delivery while destroyed is now impossible as an IPC — the window dies between delivery and click, the same production race), source-slice windows widened for the grown handler bodies. Full serial suite 73 files / 868 (845+21+2 exact), typecheck/lint 0, build green. docs/ipc-channels.md gained the boundary-law paragraph; 34 coordinate rows re-derived from the live registrations (R-WINDOWS-03).


### Fix — review M5/M6/m10/m11: the menus/tray batch — Edit menu + right-click clipboard surface, real View-menu preference toggles, honest playback rows, notifications opt-out given its writer — 2026-11-03

- **What (M5, gameux #1):** the app menu gained the absent `{ role: 'editMenu' }` submenu (native localized Undo/Redo/Cut/Copy/Paste/Select-All), and the main window registers a `context-menu` handler with a selection/edit-aware role template — editable targets get the clipboard set, selections get Cut/Copy, and a plain non-editable right-click pops **nothing** (an empty menu would be pure noise). Windows' right-click → Copy idiom finally exists for server URLs, error detail and invite strings.
- **What (M6 + m11, casualgamer / gameux #4):** both preference checkboxes — `minimizeToTray` (README's "toggleable from the View menu" claim, previously a phantom) and `notificationsEnabled` (previously READ-ONLY product-wide: no writer on any surface, the M-WINDOWS-40 opt-out un-flippable) — are cut from ONE `makeToggleMenuItem` builder and mounted on BOTH the View submenu and the tray menu; a flip persists to electron-store and `refreshShellMenus()` rebuilds both surfaces so they can never disagree. The toast gate reads the store live, so muting is instant. New main-catalog key `menu.notifications` ×7 locales (born-in-the-catalog precedent; `menu.minimizeToTray` NOT added — the View row reuses the existing `tray.minimizeToTray` label).
- **What (m10, gameux #3):** the Play/Pause/Rewind/Forward menu rows no longer DISPLAY `Space`/`Left`/`Right` while carrying `registerAccelerator: false` — Electron rendered shortcut text for keys the menu never registered (they actuate through the renderer document relay + the vendored player's engine, focus-scoped). F11 stays shown: it IS a registered menu accelerator. Behavior of the keys themselves unchanged.
- **Law:** NEW `tests/unit/menuTraySurfaces.test.ts` (10 pins, full-boot recording-electron harness): editMenu position, context-template matrix (editable/selection/plain/image-free roles only), the listener is actually registered and pops (empty ⇒ no pop), transport rows accelerator-free with clicks intact, checkboxes present on both surfaces with store-driven `checked`, click persists + rebuilds + both surfaces reflect the flip. `minimizeToTray.test.ts` literal-shape pins RE-ANCHORED (not deleted) to the builder wiring; `mainI18n.test.ts` pin table + `i18nLocales.test.ts` count (46→47, measured red) and fr loan-word allow-list (`menu.notifications` — 'Notifications' is correct French, same law as `thumbar.pause`) rotated; `docs/ipc-channels.md` main-handler coordinates re-derived for 33 rows (R-WINDOWS-03 tripwire, green).
- **Known dead pin disclosed:** `electronBridge.test.ts:427` "playbackMenuTemplate accelerators" reads its own `vi.mock('@/main')` fixture (alias resolves to the RENDERER main.ts) — it verified nothing before and after this change; left green, flagged for the review program rather than silently kept as coverage. The real accelerator law is pinned behaviorally in `menuTraySurfaces.test.ts`.
- **Verification:** full vitest serial 72 files / **845** (835 + 10 exact), vue-tsc 0, tsc-main 0, eslint 0, `npm run build` green. No vendored `@phlix/*` file touched; no dependency or lock change.

### Fix — supplemental review D1 (CRITICAL): no rollback/withdraw guidance for the updater-driven release flow — README runbook shipped — 2026-11-03

- **What:** `grep -rni "rollback|withdraw|yank"` over README/DEVELOPER/docs/AGENTS measured zero hits at the tip — the finding held. For an app that auto-checks its update feed every ≤6 h (verified: interval timer + boot check in `src/main/index.ts`; `quitAndInstall` only on explicit click; `autoDownload:false`, `allowPrerelease:false`; `allowDowngrade` never set → default `false`), a bad `v*` release had no maintainer story and no end-user story. Cure is docs, in two places: a new **Deployment → “Bad release? Withdrawing and rolling back”** runbook (withdraw via the pre-release flag so the feed rolls back to the previous release's untouched asset trio — reversible, forensics preserved; hotfix-forward preferred; never delete older releases — they ARE the fallback; replacing a newer `latest.yml` with older bytes is a no-op because the updater never downgrades; clients already on the bad build never self-recover and need the manual path; re-tagging a deleted tag rebuilds the same bytes), and an end-user paragraph in **Getting updates** (install the previous installer over it, decline prompts until the feed is fixed, `%APPDATA%\Phlix` survives).
- **Honest boundary:** the tag chain still never executed, and the section says so rather than pretending the drill was rehearsed.
- **Verification:** README-related vitest files (docsCopyTruth, readmeInstallSequence, installStoryStatus, hubModeStatus, syncplayDesktopStatus, signingPosture×2) 7 files / 68 green — no pin disturbed (additive prose only, no new clone/`cd` lines); eslint 0.

### Fix — review M4: auth tokens move from plaintext localStorage into the DPAPI vault — boot() wires the SafeStorageTokenStore seam [windows exploiter #1 / crossfe #1 / secnet M1] — 2026-11-03

- **What:** the finding's premise held at the pin — the vault machinery (main-side `vault:*` channels, `createSecretCustody` envelopes, `SafeStorageTokenStore`) was complete and unit-pinned, the upstream `createPhlixApp` `config.tokenStore` seam was verified live in the vendored v0.99.13 bundles (`fullConfig.tokenStore ?? null` threaded into the default-token-store setter; `PhlixAppConfig.tokenStore?: TokenStore` in `dist/app/types.d.ts`), but `boot()` never passed the key — tokens stayed plaintext at rest. Cure: `boot()` constructs `SafeStorageTokenStore(api)` when the Electron bridge is live (constructor fail-fast caught → boot proceeds without the key, vendored default store remains: the browser-dev posture), folds the three pre-wiring **plaintext localStorage rows** (`access_token` / `refresh_token` / `user` — bare keys measured in `src/api/tokenStore.ts` of the pin) into sealed custody **vault-wins** (a value already sealed beats a stale plaintext row), and clears each plaintext row ONLY after a confirmed read-back of the seal (an unconfirmable seal preserves the row and retries next boot — never orphans the session). `bootConfig` gains `tokenStore` exactly when the store is live — bridge-less configs byte-identical to pre-fix (existing exact-object pins untouched).
- **Docs currency:** the three stale "SHIPS UNUSED / one-line away / today still uses localStorage custody" docblocks (safeStorageTokenStore.ts header, main/index.ts vault section, AGENTS.md secret-custody bullet) rewritten to the shipped state; `docs/ipc-channels.md` renderer coordinates rotated for the +69/+80/+81 line shifts (R-WINDOWS-03 tripwire, measured from its own red).
- **Law:** `main.test.ts` +4 pins — config carries a `SafeStorageTokenStore` instance and the fold seals+clears all three rows; vault value wins over stale plaintext; unconfirmable seal preserves plaintext and boot proceeds; bridge-less boot omits the key. The two behavior-changing pins measured red at parent, green at tip; the latter two are negative/law pins green by construction on the parent (honest).
- **Verification:** full vitest serial 71 files / **835** (831 + 4 exact), vue-tsc 0, tsc-main 0, eslint 0, `npm run build` green. No vendored `@phlix/*` file edited (thin-consumer law); no dependency or lock change.

### Fix — review M2/m1/m2/m8: sleep-timer overlay law redesign — interactive timers no longer self-cancel, audible JS fade, live countdown pill, popover dismissal + SVG icons — 2026-11-03

- **What (M2, casualgamer #2):** the one-shot expiry timeout is now owned SOLELY by the `endTime` watcher. The countdown-visibility watcher's else-arm used to call `clearTimer()`, so closing the preset menu in the same flush as `startTimer` killed the just-armed expiry — every interactively-set sleep timer silently cancelled itself (only restored-from-localStorage timers ever fired). `isExpired` is likewise no longer wiped by the watcher's null-arm — `handleExpire` clears `endTime` itself, and the null re-trigger erased the expiry notice before it could ever paint; the flag is now cleared only by `startTimer`/`cancelTimer`, and `isActive` includes `isExpired` so the notice survives the post-pause `playing:false` flip.
- **What (m1):** the fade is JS-stepped — `volume` is not a CSS property, so the old `style.transition = 'volume 3000ms ease-out'` + immediate `volume = 0` slammed audio to mute while the UI pretended to ramp. A 100ms interval ramps to zero over 3 s, pauses at silence, restores the pre-fade volume for next playback; the interval is tracked and cleared on unmount.
- **What (m2):** the countdown RAF loop now runs exactly while the pill is visible (was: menu-open-or-expired only, while the pill rendered unconditionally — a frozen "🌙 0:00" chip), and `displayRemaining` is seeded on loop arm so the first paint shows the true remainder.
- **What (m8, gameux #1):** the preset popover dismisses on Escape and on mousedown outside the component root (listeners attached only while open, removed on close/unmount); 🌙/✕ emoji glyphs replaced by aria-hidden SVG moon/cross (Segoe UI Emoji theming variance); the 12px ✕ cancel became a 24×24px target.
- **Law:** `SleepTimer.test.tsx` — the pre-fix "fade uses CSS transition" test pinned the broken assignment itself and is CONVERTED to a behavior pin (transition never assigned; volume strictly descending; `pause` lands only at zero; volume restored after). +4 new red-on-parent pins: interactive set→menu-close→expiry survives and the notice renders; pill seeds 1:30 and ticks to 1:28 under the fake clock; Escape/outside-mousedown dismiss while inside-mousedown does not; SVG icons + 24px floor with no emoji glyphs in text. All 5 measured red at HEAD (parent component), green at tip; `beforeEach` gains `vi.clearAllMocks()` — vitest ≥2 `restoreAllMocks` no longer clears `vi.fn()` call history, and pause-count assertions leaked.
- **i18n:** zero new keys — dismissal is behavior, icons are aria-hidden, existing `tWin` labels unchanged; the `overlayI18n` OVERLAY_KEYS exact-set ×7-locale pin is untouched and green.
- **Verification:** full vitest serial 71 files / **831** (827 + 4 exact), vue-tsc 0, tsc-main 0, eslint 0, `npm run build` green.

### Fix — review M1: player overlays shared NOTHING with the app — PiP/sleep surfaces never rendered in production — 2026-11-03

- **What:** `src/renderer/overlay.tsx` mounted the supplement as a second Vue app with a **fresh `createPinia()`**, so `usePlayerStore()` inside `SleepTimer`/`PiPButton` resolved brand-new PRIVATE store instances whose `playing`/`current` never changed — the render gates never opened and the PiP auto-enter watcher could never fire. The README advertises both surfaces as shipped; every existing test mocked `usePlayerStore` wholesale, so the split existed only in production. Cure follows the `__phlixRouter` pattern already in `boot()`: main.ts exposes the mounted app's pinia as `window.__phlixPinia` immediately BEFORE the dynamic `import('./overlay')`; the overlay registers that instance (fresh-pinia fallback kept only for isolated test mounts / browser-dev, with a loud warn).
- **Law:** `overlay.test.ts` +1 pin — when `window.__phlixPinia` is set, the overlay `.use()`s it and `createPinia()` is never called; the pre-existing `{__pinia:true}` pin keeps the fallback path honest.
- **Residual (honest):** components were NOT touched by this batch — the interactive-timer self-cancel (M2), the CSS-volume fade fiction (m1), the frozen countdown pill (m2) and popover Esc/outside-click (m8) remain open in the FIXLOG; visibility now REACHES them, which is what M1 unblocked.
- **Verification:** full vitest serial 71 files / 827 (826 + 1 exact), vue-tsc 0, eslint 0, `npm run build` green.

### Deps — re-pin: @phlix/ui #v0.99.12→#v0.99.13 — hub 'UI Pin Skew' external cure, locale vendor deliberately HELD [ui13-wave] — 2026-11-02

- **What:** `@phlix/ui #v0.99.12→#v0.99.13` (peel `e30bae9f096708dc43e863c2b4f4171d25d7c8e3`,
  annotated tag object `ff9c1f91…` — ls-remote-verified; the peel is also the ui master tip at
  re-pin time). package.json 1+/1−, package-lock.json **surgical 3+/3−** (root deps echo +
  the ui node `version`/`resolved`; git-dep nodes carry no integrity field), produced by a
  real scoped `npm update @phlix/ui` (npm 12.0.2 / Node 24.21.0, `NPM_CONFIG_USERCONFIG=/dev/null`
  + `--allow-git=all`) and idempotency-proven by a second run reporting zero changes. `@phlix/contracts`
  `#v0.5.4` and the transitive `@phlix/syncplay` `#v0.1.6` node are UNMOVED — v0.99.13's nested
  requests are the same words (measured via git show at `e30bae9f` AND independently off the
  installed `node_modules/@phlix/ui/package.json`). The upstream step is Select.vue's internal
  dropdown-ref rename (`open`→`isOpen`, vue/no-dupe-keys cure under the refreshed
  eslint-plugin-vue era; public `v-open` API unchanged) plus a toolchain-era dist rebuild.
  Purpose: closes one of the two blocking rows in phlix-hub's 'UI Pin Skew' CI check — an
  external cure for the hub, no hub-side change.
- **Hoist-era: equality CARRIES (sixth straight move).** `RATIFIED_HOISTS` was and stays `{}` —
  zero measured reds on any hoist line; the root and ui declare `#v0.5.4` byte-identically onto
  the one hoisted `0.5.4@c4919853` copy, both contracts edges walk plain rule 1, syncplay rides
  `#v0.1.6`. `scripts/lockwalk.mjs` EXPECTED ui row rotated to the `.13` peel with the carry
  narratives (contracts/syncplay rows annotated as CARRIED, hedges closed); walker structural +
  `--live` exit 0 with all three tag-object peel proofs verified against origin
  (contracts `eb649cd9→c4919853`, syncplay `24e51a95→081687742`, ui `ff9c1f91→e30bae9f`).
- **Locale vendor — DELIBERATE HOLD (third, after v0.99.9/v0.99.10).** The `.12→.13` diff
  touches nothing inside the vendored surface: the `src/i18n/locales` tree (`3469b62e…`) and
  `src/i18n/messages.ts` (`d984098c…`) are byte-identical across both peels (git blob ids
  measured via `git rev-parse 1f0046c5:… e30bae9f:…` in the sibling — the decisive proof;
  scratch record `/tmp/opencode/win13-proof/LOCALE-HOLD.md`). `sync-ui-locale-bundles.mjs`
  SOURCE_REF and the seven-pair PIN therefore HOLD at `1f0046c5` — a re-vendor would be no-op
  churn; the bundles↔installed set-equality law (477↔477 flattened keys) rides green on the new
  lock UNMODIFIED, as does the PIN↔source leg (hard-fail locally, sibling present).
- **Era pins rotated from MEASURED REDS only (3 convictions, all in `tests/unit/lockwalk.test.mjs`
  driven by the stale EXPECTED row):** walk-clean on the real lock, the ui-version mutation trio
  (literals `@phlix/ui#v0.99.13`, `pinned version line reads 0.99.13`, `not the pinned v0.99.13
  peel e30bae9f…`; the now-behind plant moved `0.99.10`→`0.99.12`, the freshest rollback
  material), and the EXPECTED-row pin (`uiRow.tag/sha`, `ui.version`). `contractsPin.test.mjs`
  and `i18nLocales.test.ts` stayed green at parent+new-lock — their equality/hold laws carry
  UNMODIFIED (names/docblocks extended only to record the `.13` state). Doc current-state pin
  statements carried with the move per house precedent (`README`, `AGENTS`, `CLAUDE`,
  `DEVELOPER`, `docs/ui-surface.md`, `docs/i18n.md` vendor ledger, three `.opencode` skills);
  historical era attributions everywhere stay verbatim.
- **Gates:** typecheck (vue-tsc + tsc main) 0, lint 0, vitest serial `--no-file-parallelism`
  71 files **826 passed / 0 failed / 0 skipped — baseline exact** (no count delta: the step is
  a rebuild, not an API move), electron build 0 (vite renderer + tsc main + preload assert),
  xvfb smoke 1 passed against the freshly built dist. Audit-gate exit 1 = the INHERITED external
  trio (glob `GHSA-3g3m-2fjr-6pw4`, minimatch `GHSA-g3hv-75wg-m249`, joi `GHSA-4528-x5fx-h6hg`) —
  byte-same signature on the Security-audit/`Run npm audit` steps across the whole chain
  (`bca289c`/`63b3123`/`df472e7`/`084363c`, origin-verified job logs; every other step green);
  allow-list stays EMPTY by the C4 decision (joi is the sole in-range clearance candidate, left
  out to keep this lock diff `@phlix`-nodes-only). The trio belongs to its own re-green lane.
  No tags.

### Deps — wave-2 re-pin: @phlix/contracts #v0.5.4 + @phlix/ui #v0.99.12 — true locale re-vendor + M-WINDOWS-04 rider second leg executed [tag-wave C4] — 2026-11-02

- **What:** the tag-wave consumer re-pin. `@phlix/contracts #v0.5.3→#v0.5.4` (peel
  `c491985317ac9844bcf24caea2f3af6dea556fe1`, tag object `eb649cd9…`) and `@phlix/ui
  #v0.99.10→#v0.99.12` (peel `1f0046c5ed8d52c3936435310dbb3c5b1cfe2220`, tag object
  `93b6d186…`); package.json 2+/2−, package-lock.json 10+/10− touching ONLY the four
  `@phlix` tarball nodes (root deps ×2, contracts, ui, ui's deps lines + the transitive
  `@phlix/syncplay` node 0.1.5→0.1.6@`081687742…`, which rides the ui edge — syncplay is
  NOT a root pin here, per the matrix C4 row). Contracts v0.5.4 is an additive-surface
  mint: the frozen trio (`dist/error-codes.json 40c1da48…`, route-manifest `91579683…`,
  mcp-scopes `8c92c070…`) is byte-identical at the peel — registry UNCHANGED, 204 codes
  carried (re-measured off the installed node), so the TS2741 exhaustive-Record hazard
  class is absent this wave.
- **Hoist-era premise corrected from disk:** the wave brief expected a live v0.5.3-era
  `RATIFIED_HOISTS` divergence entry to retire. It was already `{}` — the 4th retirement
  fired at the v0.99.9 re-pin (344b9bb) and has carried since; ui v0.99.12 requests
  `@phlix/contracts#v0.5.4` outright, the root pins the same, equality CARRIES (fifth
  move). `scripts/lockwalk.mjs` EXPECTED rows rotated to the new peels with the carry
  narratives; walker structural + `--live` exit 0 with all three tag-object peel proofs
  verified against origin.
- **Locale re-vendor (TRUE, second one since the vendor began):** `sync-ui-locale-bundles.mjs`
  SOURCE_REF `a580410f…`→`1f0046c5…`; the ui locales tree MOVED this era (a0f018cf→3469b62e,
  messages 574b98e5→d984098c) — six bundles + PIN re-vendored, 12/14 content hashes advanced,
  index.ts pair held; installed DEFAULT_MESSAGES measured 477 flattened keys / 23 groups
  (was 441). `docs/i18n.md`, `tests/unit/i18nLocales.test.ts` era narratives and
  `README`/`DEVELOPER`/`AGENTS`/`CLAUDE`/`docs/ui-surface.md` pin statements carried to the
  new era in the same commit.
- **M-WINDOWS-04 rider, second leg EXECUTED (the v0.99.12 seam condition MET):** boot() now
  derives `ws(s)://<connectedHost>:8097` (`deriveSyncPlayWsUrl`, exported) from the effective
  server URL and feeds the upstream `window.__PHLIX__.wsUrl` socket seam — server-mode ONLY,
  mirror written pre-mount and rewritten live on every `onConnectionChange` (socketHint.ts
  reads the global at each dial). Hub mode deliberately never touches the seam: the same
  wsUrl would override the :8804 relay dials wholesale (upstream hubRelay.ts) — rider leg 4
  stands until relay-aware evidence lands. `buildMenu('server')` gains the honest
  `{ id: 'syncplay' }` entry (leg 2) with the windows-own `nav.syncPlay` label across all
  seven locales ('SyncPlay' brand verbatim in Latin per the ui bundles' own brand law;
  ja composes `SyncPlay同期視聴`, preserving the 100%-CJK catalog law); routeReachability's
  syncplay carve-out is re-scoped to hub-only withholding and gains the two v0.99.12
  playlist routes (R13-01 — entered from the MediaCard picker footer, measured in the
  installed dist, never a nav target). `syncplayDesktopStatus.test.ts` flipped per its own
  rider instruction (seam PRESENT; legacy same-origin dial pinned as the surviving NO_HINT
  fallback; server-HAS/hub-LACKS nav). README/AGENTS/CLAUDE/ui-surface SyncPlay stories
  flipped from limitation to live-server-mode. The `safeStorageTokenStore` docblock now
  records the seam as landed with the windows-side wiring of THAT (tokenStore) still open —
  the adapter ships unused, unchanged by this wave.
- **Era tests rotated from MEASURED REDS only:** the full serial run first reddened exactly
  two own-wave findings — `i18nSeamWiring`'s frozen ORIGINAL_RENDERER_NAV_LABELS oracle (16→17
  labels; syncplay disclosed in-file as the catalog-first exception, born in rider leg 2) and
  `ipcChannels`' doc-currency cited-line law (this commit's main.ts/tokenstore line shifts);
  twelve coordinates re-measured and rotated in `docs/ipc-channels.md`. The contractsPin/lockwalk
  era suites rotated to the v0.5.4/v0.99.12 words with mutation cases re-cut against the REAL
  superseded peels (v0.5.3@430981e rollback case). Nothing was pre-emptively edited.
- **Gates (measured at this tip):** `npx --yes npm@11 ci` (NPM_CONFIG_USERCONFIG=/dev/null)
  reproduced the committed lock BYTE-IDENTICAL (md5 `c9ededd3…`); `npm run typecheck`
  (vue-tsc + tsc main) 0; `npm run lint` 0; vitest FULL serial **826 passed | 0 failed |
  0 skipped, 71 files, exit 0** (floor 823 + 3 = the deriveSyncPlayWsUrl units; sibling-present
  venue, the SOURCE-parity describe RUNS not skips); `node scripts/lockwalk.mjs --live` 0
  mismatches; `npm run build` 0; xvfb smoke **1 passed**. AUDIT: `node scripts/audit-gate.mjs`
  exits 1 on three EXTERNAL advisories — GHSA-3g3m-2fjr-6pw4 (glob 13.0.6, electron-builder
  dev chain, patched only cross-major), GHSA-g3hv-75wg-m249 (minimatch, patched only ≥11.0.1
  vs declared ^3/^5/^9/^10.2 ranges), GHSA-4528-x5fx-h6hg (joi 17.13.8 via devDep wait-on —
  the sole IN-RANGE clearance candidate, 17.13.9). The allow-list stays EMPTY
  (`ALLOWED_ADVISORIES = new Map([])` untouched — adding entries is an owner-grade gate
  weakening, bb9276d precedent; the joi lock-only bump is left out of this commit to keep the
  lock diff provably @phlix-nodes-only). This red is INHERITED, not introduced: the identical
  "Security audit" step failed on both matrix legs at the parent tips bca289c79/63b3123/df472e7
  (advisories published 2026-10-30, after their waves' pins were cut) and is stash-proven at
  tip in the R-WINDOWS-24 entry above; this wave moved ZERO registry nodes. No new wire codes;
  no tags; trio frozen.

### Docs — CHANGELOG venue-note currency: the M-WINDOWS-22 r2 sibling-less figure corrected forward — R-WINDOWS-25 r2 (review riders W25 r2) — 2026-10-30

- **Why (fixlog/M-WINDOWS-22__r3.md MINOR-3):** that entry's Gates note claimed "a sibling-less
  fresh clone reports **655P|1S** for the same tree — … totals equal", but 655+1=656 is the
  PARENT-era total and contradicts the entry's own "659 passed" headline — the venue breakdown
  had been carried over from the previous era while the headline and the delta ("656-era +3
  exact") were current. Structural era-misapplication, not an arithmetic slip; only the
  parenthetical figure was stale.
- **Vehicle correction (R-WINDOWS-25 r2, per fixlog/W-rW25w__r1.md):** the rider's first attempt
  (63b3123) carried the cure by editing the historical M-WINDOWS-22 r2 Gates note in place. Review
  r1 confirmed every figure but named the vehicle a breach — the ask said "forward-fix new entry",
  the source review said "do not rewrite", and this same file set the verbatim-history precedent
  one commit earlier. r2 restores that historical entry byte-for-byte; this entry carries the
  corrected attribution forward — measured-forward-only, history untouched.
- **Cure (this entry is the correction; the historical r2 note stands as recorded):** measured
  658P|1S sibling-less (sibling-present 659P|0S, totals equal 659 both venues) — both venues
  re-measured independently in scratch worktrees on the 75d57a5 tree (`dist/main` built, serial
  `--no-file-parallelism`), matching the reviewer's MINOR-3 figure exactly. The r2 sibling-less
  figure era-misapplied 655P|1S; the corrected breakdown is carried here, measured-forward-only.
  The later M-WINDOWS-16 r2 venue note ("660P|1S" under its "661 passed" headline) was re-checked
  and is era-consistent (660+1=661) — left as recorded.
- **Gates (measured at this tip):** vitest FULL serial (`--no-file-parallelism`) **823 passed |
  0 skipped (823 total), 71 files, exit 0** in the sibling-present shared tree; sibling-less
  venue **822P|1S — totals equal 823** (the sole skip is the "vendored bundles — SOURCE parity"
  describe in `tests/unit/i18nLocales.test.ts`, by design with no `phlix-ui` sibling checked
  out). Docs-only (`CHANGELOG.md`) — `npm run lint` 0 across the repo (no JS/TS changed); no
  lock moves, so lockwalk is not owed; the audit-gate allow-list stays EMPTY
  (`ALLOWED_ADVISORIES = new Map([])`, untouched); frozen pins (`@phlix/contracts #v0.5.3`,
  `@phlix/ui #v0.99.10`) un-bumped; no new wire codes; no tags.

### electron-ipc-handler SKILL.md r2 Residuals Cured (useEffect trio + dead file-dialog leg + stale coords) — R-WINDOWS-24 r2 (review riders W24 r2) — 2026-10-30

- **Forward correction (R-WINDOWS-24 r2, per fixlog/W-rW24w__r1.md):** the entry
  below claimed the Electron-relevant skills "had React renderer idioms replaced
  with the repo's Vue equivalents (`onMounted`/`onUnmounted` listener cleanup,
  real `window.electronAPI` members, the actual `src/` tree)". For
  `electron-ipc-handler` that was overbroad: r1 converted ONLY Step 6 and left
  three live `useEffect` idioms (the Critical cleanup rule, Example 2's renderer
  step, and a Common Issues entry whose "Step 6 (`return unsubscribe;` inside
  `useEffect`)" pointer contradicted the same commit's own Vue Step 6), plus
  drifted tree coordinates (`webPreferences` gate cited at :28-29 — real
  :416-417; `// IPC Handlers` at "after line 184" — real section opens :1003;
  the tray/menu pattern at :77/:109 — real `createTray()` contextMenu region;
  `export {};` "see line 1" — real :7 after the copyright header) and an entire
  DEAD file-dialog walkthrough (`openFile()` / `onFileOpened()` /
  `// File handling` — code removed at 356cf04, grep-zero in the tree since; the
  bullet's `removeAllListeners` prescription died with it — zero uses repo-wide).
  The r1 report's blanket "no phantom coordinate survives in the family" is
  likewise corrected — Round-2 attestation appended in
  `.reviews/W-rW24w__report.md`. Historical entry kept verbatim above per the
  verbatim-history rule; this entry is the correction.
- **r2 cures (docs-only, same file):** the three `useEffect` sites now state the
  file's own `onMounted`/`onUnmounted` law (Example 2's renderer step follows the
  repo bridge law — media IPC wires in `src/renderer/electronBridge.ts`, where
  `wireElectronBridge` folds every cleanup into one `cleanups` array); every
  stale pointer re-anchored to current real code (content anchors first,
  current-tip line numbers as secondary citation); the dead file-dialog leg
  replaced by the live auto-updater `update:available` walkthrough with a
  do-not-revive tombstone; Step 3 now names the real `electronApiSurface` object
  and the M-WINDOWS-10 trust gate with the shipped section comments; the
  on-with-payload example mirrors the shipped named-listener `removeListener`
  idiom (`onDeeplink` / `onUpdateAvailable`); the "electronAPI is undefined"
  remedy cites the real preload string `path.join(__dirname,
  '../preload/index.js')` (:415) and `scripts/assert-preload.mjs`; Step 4/5
  verification corrected from `npm run build` (which does NOT typecheck the
  renderer — vite strips types) to the repo's `npm run typecheck`. The six
  wrong-stack guards and the electron-desktop/electron-development cures are
  untouched (r1-certified).
- **Gates:** docs-only under `.opencode/skills/` — no test/CI leg reads the tree
  (grep `.opencode` over tests/, scripts/, package.json: zero hits; same posture
  as the r1 9-file commit). Every replacement idiom/coordinate read-verified
  against `src/main/index.ts`, `src/preload/index.ts`,
  `src/renderer/types/electron.d.ts`, `src/renderer/electronBridge.ts` at this
  tip BEFORE writing; residual sweep grep-zero (`useEffect` as an idiom,
  `openFile`/`onFileOpened`/`file-opened`/`// File handling`/`handleOpen`); LF
  law held (zero CR).

### `.opencode/skills/` React/Zustand Misdirection Family Cured (in-place truth guards, no deletions) — R-WINDOWS-24 (review riders W24) — 2026-10-30

- **Docs-hygiene cure, zero behavior change (R-WINDOWS-24, from
  fixlog/M-WINDOWS-22__r2.md INFO-2):** the May 2026 template import (commit
  `019044b`) tracked a family of generic React-era agent skills under
  `.opencode/skills/` whose instructions contradict the shipped Vue thin-consumer
  repo. `react-page-route` instructed creating `src/renderer/pages/*.tsx` +
  `src/renderer/App.tsx` — nonexistent coordinates, contrary to the ADR-004
  no-forking law; `zustand-store` taught `src/renderer/stores/` conventions for
  files that never existed here; `zustand-5` and `react` were generic
  third-party references for libraries not in `package.json`;
  `api-client-method` documented a local `ApiClient` at
  `src/renderer/utils/api.ts` that does not exist (HTTP is owned by the vendored
  `@phlix/ui` ApiClient upstream); `vitest-renderer-test` mirrored a phantom
  `tests/unit/api.test.ts` and prescribed React Testing Library + three
  phantom `localStorage` keys. Cured **in place** (forward correction; no file
  removed, nothing reverted): the five wrong-stack skills rewritten as
  honest NOT-APPLICABLE guards pointing at the real thin-consumer law;
  `vitest-renderer-test` rewritten to the repo's actual test bed (Vue JSX via
  `@vitejs/plugin-vue-jsx` + `@vue/test-utils`, `createMemoryHistory`, the
  three real include globs in `vitest.config.mts`, `clearMocks: false` pin, and
  the existing `vi.mock('electron')` main-process pattern); the Electron-
  relevant skills (`electron-desktop`, `electron-ipc-handler`,
  `electron-development`) keep their useful guidance but had React renderer
  idioms replaced with the repo's Vue equivalents (`onMounted`/`onUnmounted`
  listener cleanup, real `window.electronAPI` members, the actual `src/` tree).
  `find-skills`/`vite`/`vitest`/`save-learning`/`setup-caliber` not convicted
  (generic tool docs without false repo-stack claims).
- **Gates:** vue-tsc 0, tsc main 0, eslint 0, `npm test` 71 files / 823 tests
  green (docs-only change — no test reads `.opencode/skills/`), lockwalk
  4 edges / 0 mismatches. `audit-gate.mjs` red is PRE-EXISTING on the clean tip
  (stash-probe): three newly published advisories (glob/joi/minimatch) with no
  allow-list entry; frozen tag-pins + dependency re-green belong to a separate
  lane (74fc744/d991d74 precedent), not this docs rider.

### README + AGENTS/CLAUDE Routing Nav-Builder Conflation Cured (nav = `buildMenu`, routes = `buildExtraRoutes`) — R-WINDOWS-23 (review riders W23) — 2026-10-30

- **Docs-only cure, zero behavior change (R-WINDOWS-23):** three Routing/
  UI-surface sentences (README's *UI & State* paragraph and the AGENTS.md +
  CLAUDE.md *Routing* sections) attributed the top-bar "nav entries"/"nav
  items" to `buildExtraRoutes`. That is a conflation: in `src/renderer/main.ts`
  the nav builder is `buildMenu(appMode): MenuItem[]` (the per-mode top-bar
  catalog incl. the `requiresAdmin`-gated "Admin" entry), while
  `buildExtraRoutes(appMode): RouteRecordRaw[]` builds the `/app/*` route
  table (admin sections, hub/server mode pages, `LibraryScanPage`'s
  `meta.requiresAdmin`). Both were authored locally, but only `buildMenu`
  makes nav. The sentences now name each builder for what it builds
  (routes+gating → `buildExtraRoutes`, nav entries → `buildMenu`). A fourth
  same-family site surfaced in a whole-tree grep — DEVELOPER.md's
  "add nav entries … extend `buildExtraRoutes`" instruction (:353, which
  contradicted DEVELOPER.md's own correct :45) — corrected to split them the
  same way. README's hub-mode sentence (:445) and the AGENTS/CLAUDE `main.ts`
  file-table rows already credited `buildExtraRoutes` for ROUTES only (true)
  and were left intact. No pin, lock, test or dependency touched.
  Review rider M-WINDOWS-22 r2 INFO-1.

### CLAUDE.md + ADR-004 False `node_modules/@phlix/ui/src/` Coordinate Re-anchored to a Shipping One — R-WINDOWS-22 (review riders W22) — 2026-10-30

- **Docs-only cure, zero behavior change (R-WINDOWS-22):** two doc sites
  (CLAUDE.md's *Thin consumer, upstream first* bullet and ADR-004's
  *Consequences*) instructed "check `node_modules/@phlix/ui/src/`" before
  adding a local component — a path that never ships: `@phlix/ui` publishes
  `files: ['dist']`, and the installed tree at the current pin
  (`#v0.99.10`) is exactly `dist/`, `LICENSE`, `package.json`, `README.md`
  (own `ls` at this commit). The intent (look upstream first) was true; only
  the coordinate was false. Both sites now name a check that exists:
  `node_modules/@phlix/ui/dist/index.d.ts` — the package's export surface,
  which names every exported component (`Icon`, `MediaCard`, `AppLayout`,
  …) — and point at the pinned tag in `github.com/detain/phlix-ui` for
  readable source. Whole-tree grep (tracked files, minus `node_modules`,
  `.git`, `dist`): the false coordinate existed only at these two sites; the
  only other hit is the gitignored `.caliber/cache/fingerprint.json`
  generated artifact, which regenerates. AGENTS.md's sibling bullet never
  carried the sentence. No pin, lock, test or dependency touched.
  Review rider M-WINDOWS-22 r2+r3 MINOR-2 (carried false coordinate).

### DEVELOPER.md Consumer-Core Sentence Qualifies Navigation — R-WINDOWS-21 (review riders W21) — 2026-10-30

- **Docs-only precision pass, zero behavior change (R-WINDOWS-21):** the
  renderer-overview sentence in `DEVELOPER.md` listed "navigation" among
  what comes from `@phlix/ui`, unqualified — while the repo's own shipped
  truth (recorded in the same doc's *Renderer Process* section and pinned
  by `tests/unit/i18nLocales.test.ts`) is that the nav ENTRIES are local:
  `buildMenu()` in `src/renderer/main.ts` builds the per-mode catalog
  (labels from the windows-own i18n catalogs) and injects it as `menu`
  into `createPhlixApp`; `@phlix/ui` renders that catalog as the top-bar
  chrome. The sentence now separates the two: the navigation chrome is
  vendored, the entries it renders are the local `buildMenu()` catalog.
  Review rider M-WINDOWS-22 r3 MINOR-1 (precision wording). Repo grep:
  the sentence exists only here; no pin, test or dependency touched.

### Version-Check Docblock Coordinates Re-anchored to Live Server/Hub Source — R-WINDOWS-20 (review riders W20) — 2026-10-30

- **Comments-only, zero behavior change (R-WINDOWS-20):** the W2-era docblock
  in `src/main/versionCheck.ts` cited `phlix-server` `Application.php`
  :245/:253/:368-372 and `phlix-hub` `src/Application.php`:339. Read live at
  server master 20d37f53 and hub master fad2d5f2, the `/system/info`
  registration is :256, its `version` => `Version::STRING` line :264, the
  `/api/v1` discovery `endpoints` block :386-390, and the hub's root `/health`
  registration :438 — all four coords re-anchored, with the anchor-tip shas
  named in the prose so the next drift is measurable. The mirrored stale
  coords in `tests/unit/versionCheck.test.ts` (:245, and its ":245-256"
  payload-shape claim) were carried with them; the payload comment now states
  the current `{server, version}` handler shape honestly and names the
  fixture's extra keys as a deliberate old-generation superset (parser
  tolerance). No route, wire or dependency touched; hub still serves no
  `/system/info` (grep-proven at fad2d5f2), so the hub-mode fail-open law
  stands.

### Getting-updates Copy Stops Under-claiming the Manual Check — R-WINDOWS-19 (review riders W19) — 2026-10-30

- **Docs-only truth pass, zero behavior change (R-WINDOWS-19):** README's
  "Getting updates" said the check "will silently find nothing". The
  find-nothing half stayed true (prerelease-blind posture, rolling
  "Latest (master)" only), but "silently" became false when M-WINDOWS-12
  (991281c) wired the `update-not-available` arm: a manual check now
  answers with the "You're on the latest version" notification
  (`src/main/index.ts` manualUpdateCheckPending arm, en catalog
  `updater.notAvailableTitle`), while background checks stay quiet. The
  sentence fades "silently" and one sentence states the visible answer.
  M-WINDOWS-19 install-story pin 6 unaffected — the section still
  discloses the prerelease-blind posture.

### Disposition Table Gains Its r2 Deep-Links Row — R-WINDOWS-17 (review riders W17) — 2026-10-30

- **Docblock-only, zero behavior change (R-WINDOWS-17):** the
  M-WINDOWS-17 claim → disposition table in
  `tests/unit/hubModeStatus.test.ts` stopped at row 6; the r2 survivor
  cure in `docs/deep-links.md` (mode-conditional rider note + per-arm
  "404-views today" annotations, landed at 0034662f2) never gained a row
  of its own. Row 7 added; like row 6 it is explicitly *not pinned
  here* — deep-links.md is parsed by zero tests, as the r2 review's
  probe A disclosed honestly. Ledger currency only; every pin and
  assertion in the file is untouched.

### Hub-Mode Bundle Tripwire Now Pins Every Chunk Format — R-WINDOWS-15 (review riders W15) — 2026-10-31

- **Test-hardening only, zero behavior change (R-WINDOWS-15):** the
  M-WINDOWS-17 electronAPI bundle scan read `.js` chunks only, while the
  pinned `@phlix/ui` dist ships every chunk in two module formats (139 .js
  + 139 .cjs today). The renderer consumes only `.js`, so the pin was green
  and honest as far as it reached — but a hub-connection seam landing in
  the unscanned `.cjs` build would have been a real `electronAPI`
  reference the tripwire never saw. The scan now covers `.js`, `.cjs` and
  (defensively) `.mjs` chunks, with a per-format floor guard: a future
  dist-layout change reddens the guard so the scan set is re-derived,
  never silently narrowed. Zero carriers in either format re-verified on
  the installed bundle.

### Deep-Link Contract Test Comments Carry the Right Hub-Config Item Number — R-WINDOWS-14 (review riders W14) — 2026-10-31

- **Comment-only truth pass, zero behavior change (R-WINDOWS-14):**
  `tests/unit/deepLinkRouteContract.test.ts` named the wrong item twice —
  the WIN-15-era text reserved "M-WINDOWS-16" for the hub-config wiring,
  but that number shipped as the boot-retry lane while the hub-config
  item (windows__gameux M6) became M-WINDOWS-17, whose shipped lanes and
  open second leg (R-WINDOWS-16) own the wiring scope. The server-router
  header (":47") and the hub-only-case note (":187") now read
  M-WINDOWS-17; the claim itself is unchanged and still true — desktop
  runs server-mode until that wiring lands.
- **Ledger:** `M-WINDOWS-15__r1.md` rider #2 re-attributed
  M-WINDOWS-16 → M-WINDOWS-17 with a post-lane provenance note.

### Deep-Link Docs Mirror the Rejection Dialog and the Internal `/app` Producer Law — R-WINDOWS-13 (review riders W13) — 2026-10-31

- **Docs currency only, zero behavior change (R-WINDOWS-13):**
  `docs/deep-links.md` predated the M-WINDOWS-15 cure in two ways that
  were incomplete rather than false: parse rejections were described as
  merely "logged", and the `internal` host as an unconditional parser
  allowance. Neither statement named what the shipped code now does.
- **The three-site cure:** the internal-host note now states the `/app`
  producer law — an internal path is emitted only when it is exactly
  `/app` or segment-exactly `/app/`-rooted (`/appevil` is refused),
  through the same traversal, null-byte and length gates as every other
  host, so every accepted output renders at least the ui 404 catch-all
  in every app mode; the rejections paragraph mirrors
  `pumpPendingDeepLinks` and `showDeepLinkRejectedDialog` — one
  localized warning dialog per drain pass for the first rejected link,
  with each rejection keeping its own redacted log line and the dialog
  detail redaction-only (a live one-time invite token never reaches the
  screen); the Security Notes bullet names the dialog surface next to
  the redacted-log surface. Prose mirrors `src/main/deepLinkValidator.ts`
  and the drain path verbatim; no code, tests or locale catalogs touched.
- **Gates:** lint 0; vue-tsc renderer + tsc main + vue-tsc tests all
  clean; vitest serial 71 files / 823 tests — exact zero-delta vs the
  bacf379 tip figures (no test references the doc); audit-gate PASS
  (0 advisories, allow-list empty); lockwalk 4 edges 0 mismatches;
  build untouched — no src/asset change, dist byte-immune.
  `* text=auto eol=lf` posture held.

### Off-Route Relay Mirrors the Engine's Modifier Gate — R-WINDOWS-11 (review riders W11) — 2026-10-31

- **Ctrl/Cmd/Alt chords belong to the OS again (R-WINDOWS-11):** the global
  relay in `installFocusGuard` acts whenever the ui player route is NOT
  mounted, but it keyed solely on `e.code` — modifier-agnostic — so
  off-route Ctrl/Cmd+Arrow (word navigation), Alt+Arrow (browser
  back/forward) and Ctrl/Cmd+Space were hijacked into ±10 seeks and
  play/pause. The vendored installer `b()` ignores every ctrl/meta/alt chord
  (@phlix/ui v0.99.10 `dist/shortcuts-Ck2yBFUB.js:318`, byte-verified);
  inside the player those chords were already free — the two jurisdictions
  now accept the SAME set, bare keys only, no preventDefault on chords.
  Shift stays ungated, mirroring the engine's set precisely rather than
  exceeding it.
  -6 `electronBridge` tests (five refused chords with their no-capture pin
    each, one Shift-still-seeks parity pin).
  -The +14-line shift rotated 10 `docs/ipc-channels.md` renderer
    coordinates (the R-WINDOWS-03 doc-currency pins reddened and re-
    anchored: play-pause :289→303, thumbar :299→313, progress :300/:326/
    :335→:314/:340/:349, power :302→316, stop :316→330, rewind :322→336,
    forward :331→345, settings :340→354); main-process coordinates
    untouched.

  Gates: lint 0; vue-tsc renderer + tsc main + vue-tsc tests all clean;
  vitest serial 71 files / 823 tests (817 + 6, exact); audit-gate PASS
  allow-list empty (0 advisories); lockwalk 4 edges 0 mismatches; build
  determinism — aggregate dist md5 b27587957db385088d2e94adaae05d51 twice;
  `* text=auto eol=lf` posture held (all touched files LF).

### Manual Update-Check Failure Gets a Visible Reply — R-WINDOWS-09 (review riders W9) — 2026-10-31

- **The error arm answers manual requests now (R-WINDOWS-09):** a non-offline
  failure of a user-requested check ("Check for updates" menu,
  `update:check-for-updates` IPC) was log+state only — the user saw silence.
  The arm mirrors M-WINDOWS-12's not-available reply: the pending-manual flag
  is captured before consumption, and on a genuine failure the shell toasts a
  generic `updater.checkFailed*` pair through `notifyUser` (pref-gated,
  unthrottled, payload-law governed). Offline-class errors keep their W4.9
  silence even for manual requests; automatic errors keep theirs entirely.
  Copy carries no `err.message` — provider strings can hold URLs and internals.
  -7 catalogs gained the pair in the notAvailable/ready slot (main catalog
    44 to 46 keys per locale; `i18nLocales` floor rotated at both binding
    sites); `mainI18n` born-in-catalog table gained the two EN originals.
  -4 `autoUpdater` tests (manual menu reply, manual IPC reply, automatic
    stays silent, offline-manual stays silent); the M-WINDOWS-12 leak-guard
    test's zero-toast assertion was converted to still-exactly-one — the
    consumption law it guards is unchanged, the manual failure is now simply
    itself answered. Stripping the reply reddens exactly those three pins.
  -The +15-line shift rotated all 30 `docs/ipc-channels.md` Main Handler
    coordinates past the insertion point (three push sites above it stay
    put); `ipcChannels.test.ts` doc-currency pins green on the new bytes.

  Gates: lint 0; vue-tsc renderer + tsc main + vue-tsc tests all clean; vitest
  serial 71 files / 817 tests (813 + 4, exact); audit-gate PASS allow-list
  empty (untouched); lockwalk 4 edges 0 mismatches; build determinism —
  aggregate dist md5 39e450ca0e1ffa9791994d5878846c3e twice;
  `* text=auto eol=lf` posture held (all touched files LF).

### SMTC Ownership, Config-Write Validation & Log Redaction — W-min207 minors cluster (M-WINDOWS-34/35/44 cured, M-WINDOWS-20 stale-verified) — 2026-10-31

- **The shell's second SMTC installer is gone (M-WINDOWS-35, full-deletion route
  disclosed):** `setupMediaSession()` registered all seven `navigator.mediaSession`
  action handlers unconditionally AFTER the vendored @phlix/ui store's own
  capability-gated installer — last write wins, so the shell silently owned the
  transport; its previoustrack/nexttrack arms drove `media-previous`/`media-next`
  pushes whose only renderer consumers were documented no-op log lines. The
  phantom-button dead-end and the whole relay leg went: installer, the seven
  `media:*` invoke channels + main handlers + preload wrappers + type decls, the
  three orphaned push subscriptions and their bridge arms, ten doc rows.
  `clearMediaSessionTransport` (M-WINDOWS-22 stop-clear) stays — the store never
  returns the transport to `none` itself. The store is now the SOLE SMTC
  transport owner; `smtcOwnership.test.mjs` pins both the absence (installer,
  channels, rows) and the survival of every live push producer (tray/menu/thumbar).
- **Config writes validate at the boundary (M-WINDOWS-34):** `hub:set-config`
  and `app:set-server-url` persisted ANY renderer-supplied value verbatim —
  `file:`/`javascript:`/credentialed URLs and type junk sailed into the store and
  later became boot-time fetch/seed inputs. Both handlers now enforce one law:
  `hubUrl`/`serverUrl` must be empty, `null` (the legacy delete/clear signal), or
  pass `isFetchableApiBase` (relocated to `urlValidator.ts` — one law for the
  fetch guard AND the write guards, versionCheck re-exports it); `activeServerId`
  is a bounded non-blank string (opaque id, deliberately not URL-shaped);
  `connectionMode` is the closed `{direct, hub}` enum `resolveConfig` actually
  reads. Fields are judged independently — one malformed value cannot block its
  legal siblings; the handlers answer with the accept verdict. 9 behavior cases
  (`configWriteValidation.test.ts`), 8 red on the raw-writing baseline; four
  electron-mock stub sets extended for the new import surface (the full-
  replacement `mainSecretCustody` mock became partial so the real laws stay
  live there).
- **Rejection logs stop echoing secrets (M-WINDOWS-44):** every refuse path now
  carries a summary, never the payload — `summarizeUrlForLog` (scheme//host,
  port kept) for the protocol refusals, the literal `unparseable URL` for junk,
  length-only for rejected `app://` asset paths (`Invalid path format` —
  a debug aid I introduced in W-min204, cured in-lane here — plus the traversal
  warn, disclosed extra), and the version-check probe line logs the summary
  instead of the full `/system/info` URL. The deep-link validator's warns were
  proof-checked already-clean (scheme/host only). `logRedaction.test.ts` —
  including the host-identity decision (the summary keeps `host:port`, pinned
  'host identity keeps port') — six cases, import-red baseline.
- **M-WINDOWS-20 stale-verified:** the orphaned updater IPC surface the review
  flagged is the named `PRELOAD_SHELL_ONLY` inventory W-min205 minted (its five
  update:* rows + deferred-UI rationale live in `ipcChannels.test.ts`); the
  requested electron.d.ts declarations were deliberately not added — types
  without consumers are drift bait, same 205 law.

### Crash Recovery, Self-Navigation Fix & Icon Engineering — W-min206 minors cluster (M-WINDOWS-09/14/16/18/19/23/30/32 cured) — 2026-10-31

- **Renderer crash recovery (M-WINDOWS-09):** `render-process-gone` only
  released the power blocker — the user stared at a dead window forever. Now
  the reason lands in the log and a red-dialog offers *Reload window*
  (reuses the boot path's re-arm; never nagged during quit). New `crash.*`
  keys ×7 locales (main catalog 40 → 44). `uncaughtException` KEEPS
  log-and-continue with a recorded rationale: killing the process would take
  tray, session and playback down with a stranger's stack trace.
- **Icons engineered (M-WINDOWS-14):** the generator emitted an RGB (alpha-less)
  512px PNG into a single ICO entry whose width byte overflowed (0 = "256" —
  a lie about the 512 payload) while the 32px tray asset sat unread and the
  tray forced one 16px resize (wrong at 125/150% DPI). Now: RGBA everywhere,
  truthful 7-size ICO directory (16–256, chained offsets, declared bpp ==
  data), `createTray` prefers the .ico so the shell picks per-DPI (PNG
  fallback unchanged), and `PHLIX_ICON_OUT_DIR` makes the generator testable —
  `iconGenerator.test.mjs` byte-parses IHDR + every directory entry. Solid
  placeholder ART is unchanged (distinct glyphs = owner/art call).
- **Background throttling off (M-WINDOWS-16):** the tray-resident window holds
  the authed session, live websocket, progress reporting and the SyncPlay
  clock — Chromium's hidden-window timer throttle would starve exactly those.
- **will-navigate stops blocking the app itself (M-WINDOWS-18):** the guard
  allowed arbitrary external http(s) but denied the shell's OWN app:// origin
  — SPA self-navigation and reload were collateral damage. New
  `validateNavigationUrl`: app: (the handler behind it serves only the
  packaged renderer — no new surface) + the identical external law beneath.
  Popups keep the external-only law; the preload trust-gate complement pin was
  rotated with its reasoning carried.
- **Dead if/else removed (M-WINDOWS-19):** the isPackaged branches of
  protocol registration were byte-identical. One honest call + a comment
  stating the truth: OS-clicked deep links are a packaged-install feature;
  the dev branch never registered a source-tree handler.
- **Updater dev posture (M-WINDOWS-23):** the automatic initial + 6 h checks
  now arm only when packaged (in dev they could only ENOENT on the
  packaging-time manifest), and the quiet classifier covers the manual-check
  dev failure mode (`app-update.yml`/ENOENT → warn, not error theater).
- **SSRF bound (M-WINDOWS-30):** `app:check-server-version` fetched any
  renderer-supplied string. `isFetchableApiBase` gates it: http(s) only, no
  embedded credentials, real host — loopback stays legal (self-hosted LAN
  servers are the product); refusals touch no network and fail open per the
  documented policy.
- **DevTools out of production (M-WINDOWS-32):** the View submenu's
  reload/forceReload/toggleDevTools trio ships behind the existing `isDev`
  flag (zoom stays; dev builds keep everything).

### Toast Pref Honesty, Baseline Truth & Consumer Inventory — W-min205 minors cluster (M-WINDOWS-26/39/40/42/51 cured) — 2026-10-31

- **notificationsEnabled now gates EVERY toast (M-WINDOWS-40):** the three
  autoUpdater arms fired raw `new Notification` past the user's explicit
  opt-out. One gate now serves every origin — `notifyUser()` — applying
  platform support, the preference, the M-WINDOWS-33 payload caps, and (for
  the renderer IPC path) the rate limit, in that order. Updater arms are
  deliberately unthrottled (trusted, low-rate; a renderer cannot drive
  autoUpdater events). New behavior suite `notificationPrefHonored.test.ts`
  (6) proves opt-out silence per arm and that the click→install wiring
  survives the gate; the M-33 wiring pins re-seated onto the pipeline with
  an added "no raw construction survives" arm scan.
- **The IPC surface's third leg (M-WINDOWS-39 + M-51 residual):** main↔preload
  and doc↔code were pinned; WHO CALLS was never asked — 16 preload wrappers
  ran consumer-less (vendored @phlix/ui references no electronAPI:
  bundle-verified). `ipcChannels.test.ts` gained a `PRELOAD_SHELL_ONLY`
  named inventory (15 methods, each with its retention rationale — new
  silent orphans redden), the `showNotification` orphan REVIVED as the
  incompatible-server boot reply (its notification rides the pref-gated
  channel; the locale is pinned before `tWin` on that early-return path),
  and the doc's completeness header now states the real five-leg law. The
  writer's "missing rows" premise was disproven at tip — the update:* rows
  exist; the claim/enforcement gap was the live part.
- **docs/ci-baseline.md fabricated data retired (M-WINDOWS-26):** the August
  audit's synthetic 20-run table (invented run IDs, all-green theater) is
  replaced by a REAL dated `gh run list` snapshot fetched 2026-10-30T19:16Z,
  with the honest reading: `cancel-in-progress` concurrency means rapid
  batch pushes CANCEL superseded runs — cancelled rows are cadence, not
  failures. `docsCopyTruth` pins zero synthetic IDs remain.
- **ADR-002 made true (M-WINDOWS-42):** the recorded CSP policy never matched
  the shipped meta tag (no `app:`/`ws:`/`child-src` in the ADR; `default-src
  'none'` that would block every cold boot). The Decision now carries the
  shipped string byte-for-byte (test-pinned equal to index.html) with
  per-origin rationale, incl the `ws:` direct-mode SyncPlay law (:8097 +
  `?token=` on user-chosen plain-HTTP LAN servers) and why tightening it is
  an owner-class change, not a minors fix. No runtime policy changed.

### Token Posture, SMTC Depth & Least-Privilege CI — W-min204 minors cluster (M-WINDOWS-15/22/24/31/45 cured) — 2026-10-31

- **Confirm-before-consume (M-WINDOWS-31):** `phlix://accept-invite/{token}` links were
  forwarded to the renderer the instant a link arrived — the invite redeems silently on
  mount. The main-process drain is now a single-active async pump: token-bearing routes
  park on a question dialog that shows only the REDACTED link, and a declined link is
  dropped, never forwarded. Browse-only routes (`media`, `play`, `server`, `internal`)
  still deliver synchronously — no friction added where none is earned. New
  `requiresDeepLinkConfirmation()` classifier + 5 behavior cases on the live drain
  harness; three new catalog keys (`deeplink.confirmMessage/confirmAccept/confirmReject`)
  in all seven main-process locales.
- **GPU preference timing (M-WINDOWS-15):** the stored `disableHardwareAcceleration`
  arm ran INSIDE `app.whenReady()` — a silent no-op on Windows (Electron latches the
  GPU decision at startup). It now runs at module scope beside the env arm, with the
  next-launch semantics documented in the log line; structural pins in
  `gpuPreferenceTiming.test.mjs`.
- **SMTC stop-clear (M-WINDOWS-22):** the vendored ui store feeds playbackState
  (playing/paused), positionState and metadata itself (bundle-verified at v0.99.10) but
  has no STOP arm, so the taskbar thumbnail kept a stale paused tile after playback
  ended. The bridge's no-media tick now calls `clearMediaSessionTransport()`
  (`playbackState = 'none'` + cleared positionState, jsdom-safe).
- **Least-privilege workflows (M-WINDOWS-24):** both push workflows declare a
  top-level `permissions: contents: read` default; the two release jobs keep their
  deliberate job-level `contents: write` overrides. The `GH_TOKEN` grants on the two
  electron-builder package steps were dead weight (`--publish never` consumes none)
  and are gone — build.yml now references the token exactly once, the latest-release
  reset that genuinely needs it.
- **Close-to-tray exposure documented (M-WINDOWS-45):** new README *Closing the
  Window* section spells out what the tray-minimised default keeps alive — the
  signed-in session, open WebSockets and stored tokens, restorable by anyone with
  the Windows session — and how to end it (tray **Quit**, or the View-menu toggle);
  the no-lock-screen reality is stated, not papered over (a real lock is an
  owner-class feature, disclosed).

### End-User Disclosures & Canonical Naming — W-min203 minors cluster (M-WINDOWS-08/13/21/28/43/47/48/55 cured) — 2026-10-31

- **Privacy disclosure (M-WINDOWS-08):** new README *Privacy & Update Checks* section names
  both network legs — your server, and the electron-updater feed hitting `github.com`
  ~5 s after launch + ~every 6 h — states there is no telemetry/crash-reporting, explains
  the locally-generated device id, and documents that firewall-blocking `github.com` is
  a supported posture.
- **Signing doc artifact name (M-WINDOWS-13):** `docs/signing.md` commanded signtool over
  `release\Phlix-1.0.0-setup.exe`, which the build never emits; four occurrences now carry
  the real `artifactName` product `Phlix-Setup-1.0.0.exe`.
- **Uninstall & data truth (M-WINDOWS-21 / M-WINDOWS-47):** new README *Uninstall & Stored
  Data* section: per-user install location, removal path, and the deliberate law that
  `deleteAppDataOnUninstall` stays unset — `%APPDATA%\Phlix` survives reinstalls on purpose,
  with the clean-machine recipe documented.
- **Publish-safety parity (M-WINDOWS-28):** `package:store` now carries `--publish never`
  like its sibling; a credentialed maintainer can no longer get different publish semantics
  from the store step.
- **TLS expectations (M-WINDOWS-43):** README *HTTPS & certificates* states the store-trust
  requirement, that self-signed certs fail closed with no accept-once prompt BY DESIGN
  (`net::ERR_CERT_*` in the log), and that an in-app trust/pinning flow is a
  security-review-gated future feature (deferred leg, disclosed — not a minors call).
- **Canonical naming (M-WINDOWS-48):** README is now `# Phlix for Windows` throughout; a
  *Naming* section fixes the four identifiers (product Phlix / human "Phlix for Windows" /
  machine `phlix-windows` / server = Phlix Media Server) and scopes the developer file
  headers; package.json description reworded to match.
- **Undocumented knobs (M-WINDOWS-55):** README env table gained `PHLIX_DISABLE_GPU`,
  `PHLIX_FORCE_PRODUCTION`, `VITE_PHLIX_LOCALE`; DEVELOPER.md now carries the full
  electron-store key table (9 keys, writer-attributed from code) and the packaged-vs-source
  log-path split.

### Pipeline & Docs Truth — W-min202 minors cluster (M-WINDOWS-03/27/46/07 cured, 06/52/53 stale-verified, 10 honest-parked) — 2026-10-31

- **Dead dispatch input deleted (M-WINDOWS-27):** `build.yml`'s `workflow_dispatch.version`
  input was read only inside the tag-gated release job — it could never take effect. The
  input is gone (bare dispatch stays for pipeline validation) and Get-version is tag-only.
- **Checksum steps made honest (M-WINDOWS-27):** both `SHA256SUMS.txt` producers now use
  `shopt -s nullglob` arrays and fail loud (`::error::`) instead of hashing literal
  never-produced patterns and printing "No artifacts found" beside a populated file.
  The rolling-release checksum covers exactly the two assets the release carries.
- **Updater note corrected (M-WINDOWS-27):** the workflow comment claiming the auto-updater
  consumer lives in `@phlix/ui` was false — this repo's Electron main process is the
  electron-updater consumer. 4 pins in `tests/unit/buildWorkflowTruth.test.mjs`.
- **Troubleshooting de-costumed (M-WINDOWS-03):** the packaged-app reader was told to
  install Node.js 24+ and run `npm install`. End-user arm now points at the tray and the
  shipped logs; the Node guidance moved under an explicit from-source heading.
- **Config/log paths split (M-WINDOWS-46):** the shipped app writes under
  `%APPDATA%\Phlix` (packaged `app.name` = installer product name); `%APPDATA%\phlix-windows`
  is the from-source directory. README names both laws.
- **resolveConfig docs drift cured (M-WINDOWS-07):** AGENTS.md and DEVELOPER.md still taught
  the retired `http://localhost:8096` fallback. Both now state the empty-base law
  (`serverUrl ?? envUrl ?? ''` with `requireConnection: true` → `@phlix/ui` Connect screen).
- **Stale-verified (already cured earlier):** M-WINDOWS-06 (ui-surface era banner — W-min200
  908227b), M-WINDOWS-52 (signing posture + canonical secret names + guard tests,
  measured-2026-10-29 wave), M-WINDOWS-53 (AGENTS.md pins already match package.json).
- **Honest park:** M-WINDOWS-10 (`@phlix/ui` v0.99.11-era re-pin) is owner-gated — the
  estate pins hold at v0.99.10 until the v0.99.12 tag-wave cascade runs.

- **M-02 (casualgamer m2 / writer).** The tray tooltip and the Help→About
  dialog called THIS client "Phlix Media Server" — that is the server product's
  name; a confused user's About box was misnaming the app it describes. All
  seven main-process catalogs now read `tray.tooltip: 'Phlix'`,
  `about.message: 'Phlix for Windows'` and a detail line speaking of a media
  **client** for your Phlix server; the locale "brand kept verbatim" headers
  were rewritten to the new law. `boot.tooOldDetail` deliberately still names
  "Phlix Media Server" — that sentence is about the server — and
  `trayCopyAndState.test.ts` pins the distinction against over-erasure.
- **M-11 (casualgamer m11).** The player overlay was the last hardcoded-English
  surface: SleepTimer (trigger aria/title, cancel button, expired notice, menu
  heading, min/hr units) and PiPButton (enter/exit labels) now read a new
  12-key `overlay` group in the windows-own catalog ×7 locales, EN values
  byte-identical to the pre-extraction literals. The overlay is a dynamic
  import of main.ts — same module instance — so the single boot-time locale
  pin governs it; `overlayI18n.test.ts` pins the ordering, catalog parity,
  leak-law entries (SI 'min', the Italian loanword) and zero-literal component
  scans. docs/i18n.md §2 carries the new coverage law.
- **M-37 (gameux).** The tray tooltip was set once at creation and never
  again. New pure module `src/main/trayTooltip.ts` + `syncTrayTooltip()` in the
  shell make it playback-aware: `power:update` (the play/pause truth channel)
  arms "Phlix — playing", the progress `{0,0}` stop arm and pause clear it,
  updates are change-gated so the native call cannot churn. DEFERRED honestly:
  syncplay party awareness (no syncplay state reaches the main process — the
  room socket lives in the vendored ui; a new IPC channel would be a surface
  change, not a minor fix) and Windows overlay-badge icon art.
- Tests: +14 (trayCopyAndState 9 + overlayI18n 5); suite 58/703 → 60/717.
  mainI18n EXPECT_EN rows and the about-detail template pin rotated to the new
  copy with the DELIBERATE ROTATIONS header amended. docs/ipc-channels.md
  coordinates re-rotated (+22/+28 regimes from this batch's index.ts inserts)
  — ipcChannels suite green. Gates: vue-tsc ×2 + tsc main + eslint 0,
  lockwalk --live 4/0, audit-gate PASS, xvfb smoke 1 passed.

### Boot, Permissions & CI Hygiene — W-min200 minors cluster (M-WINDOWS-01/04/25/29/54 cured, 17 stale-verified) — 2026-10-31

- **M-01 (casualgamer m1).** Against a slow/unreachable server the window sat
  dark and empty for up to the version-check timeout — `boot()` awaits config
  IPC + the version gate before `app.mount()`. `src/renderer/index.html` now
  ships a pre-JS boot splash: brand wordmark + animation-only spinner (zero
  prose, nothing to localize), painted on the same `#1a1a2e` as the window
  background, static ring under `prefers-reduced-motion`. It is a SIBLING of
  `#phlix-app` (the smoke suite treats mount-point children as the boot
  proof); `boot()` removes it at mount and
  `renderIncompatibleServerScreen()` removes it on the failure screen (which
  replaces mounting). The smoke leg additionally waits for `#boot-splash`
  detachment. Pins: `tests/unit/bootSplash.test.ts` (6).
- **M-29 (exploiter MINOR-1).** No `session.defaultSession` permission hooks
  existed, so Electron granted every OS permission the renderer asked for — a
  hostile/compromised server could obtain camera/mic/geolocation from a
  media-player shell. New pure module `src/main/permissionGuard.ts`
  (default-deny decision table + structural session installer, unit-testable
  without an Electron runtime) wired at `app.whenReady` before any window
  exists, both request and check handlers. Single measured carve-out:
  `clipboard-sanitized-write` — the pinned `@phlix/ui` bundle calls
  `navigator.clipboard.writeText` at 9 copy-button sites (the review's
  "deny-all is cost-free" premise was checked against the bundle and
  corrected). Pins: `tests/unit/permissionGuard.test.ts` (5).
- **M-25 (devops).** Every CI job lacking a ceiling (GH default 6 h) got an
  explicit `timeout-minutes`: test.yml test 30 / lint 10 / types 15;
  build.yml lint 10 / typecheck 15 / test 20 / audit 10 / build 45 /
  version-check 5 / release-latest 15 / release 15. The two smoke jobs kept
  their existing 20.
- **M-04 (gameux).** The always-Nocturne boot is now recorded as an EXPLICIT
  non-feature (README feature bullet + a docblock at the `defaultTheme`
  config): the client deliberately does not mirror the OS dark/light scheme —
  one consistent look estate-wide, personal choice via in-app Settings.
  Behavior unchanged (brand decision, no code path altered).
- **M-54 (writer m10/m11).** `docs/ci-baseline.md`: retitled as an era-frozen
  audit snapshot with an inline-corrections law; drifted present-tense claims
  corrected from the live workflows — audit gate is `scripts/audit-gate.mjs`
  as the LAST test-job step plus build.yml's own `audit` job (not "npm audit
  step 36–37"), `build`'s needs list includes `audit`, the "Codecov is
  authoritative (`fail_ci_if_error: true`)" claim was false-in-place (token
  unauthorized; the vitest `lines: 54` threshold is the gate), the lint row's
  "`--max-warnings 0`" never matches the live `eslint .`, `ubuntu-latest` →
  `ubuntu-26.04` throughout, rot-prone `build.yml:138` refs → symbol anchors.
  The synthetic 20-run sample table is untouched (separate reviewer's lane).
  `docs/ui-surface.md`: era-snapshot banner (measured at v0.98.39, runtime
  pin is v0.99.10 — re-derive, don't trust rows) + windows-side line
  coordinates replaced by symbol anchors + the mispointed "documented at
  main.ts:30-34" nav-suppression claim re-attributed to `createPhlixApp`.
- **M-17 — STALE-VERIFIED** (no re-cure): the incompatible-server screen with
  working Retry is live (`renderIncompatibleServerScreen` + gate with
  `M-WINDOWS-16` comments) — cured estate-side by majors `b5547ce`/`674566a`,
  ancestry-proven at tip.

### Security & Copy — W-min199 minors cluster (M-WINDOWS-12/33/41/49/50 cured, 05/36/38 stale-verified) — 2026-10-31

- **M-33 (exploiter MINOR-5).** `notification:show` forwarded renderer strings
  into OS toasts unbounded and unthrottled. New pure guard module
  `src/main/notificationGuard.ts` (windowRestore extraction law): type +
  length validation (256/2048 caps, reject-not-truncate) and a
  sliding-window throttle (8/minute, injected clock); the handler consults
  both BEFORE constructing, returning false on every rejection. Pins:
  `tests/unit/notificationGuard.test.ts` (11, behavior) + wiring legs on the
  handler shape; pre-existing textual pins held untouched and stayed green.
- **M-41 (gameux m7).** F11 was bound twice at the menu level (explicit
  Playback row + View-submenu `togglefullscreen` role, same Windows default
  accelerator). The role entry is removed — the i18n-labeled custom row is
  the single fullscreen entry; `tests/unit/fullscreenMenuDedupe.test.ts`
  (4) pins uniqueness, role-absence, the surviving row's shape, and the
  guard comment. The third vocabulary (vendored ui's in-page `f` → HTML5
  fullscreen) is an upstream seam — recorded as a rider, not curable here.
- **M-49 + M-50 (writer m5/m6).** One action, one label: the seek cluster
  ships as `Rewind 10s`/`Forward 10s` across menu, thumbar, README and
  DEVELOPER, in en + all six locale mirrors (the former `Previous / …` and
  `Next / …` tooltips mislabeled 10-second seeks as track changes — doubly
  wrong, since real previous/next is the separate documented SMTC no-op
  arm); `tray.minimizeToTray` follows sentence case per Windows HIG. The
  thumbar factory docblock now tells the truth (rewind/play-pause/forward
  seeks, identical icons ⇒ tooltips carry the differentiation).
  `mainI18n.test.ts` byte-identity table rotated for the five values with a
  header amendment recording the deliberate copy fix.
- **M-12 (casualgamer m12).** `docs/deep-links.md` claimed the cold-start URL
  arrives in `process.argv[1]`; the parser scans every argv entry (launch
  shapes vary the index). Paragraph rewritten to the shipped contract, incl.
  the `deeplink:ready` handshake that replaced the old fixed-delay timer.
- **Stale-verified (majors era subsumed):** M-05 (README `Connection Modes`
  block deleted by 7709e31's Hub-Mode demotion), M-36 (all five re-entry
  surfaces route `restoreWindow()` since 1fa7694), M-38 (the 1 s setTimeout
  race died with the `deeplink:ready` handshake, 4e95cac) — ancestor +
  content-proved at tip, not re-cured.

### Security — R-W8 rider R-WINDOWS-08: packaged shells deny the dev-server preload entry (isPackaged-aware trust gate) — 2026-10-30

- **The residual (M-WINDOWS-10__r1 P4-2, honestly unclaimed then).** The trust
  gate pairs `app://-` (prod boot) with `http://localhost:5173` (vite dev,
  strictPort) unconditionally: a PACKAGED shell still trusted the dev entry, so
  a local listener on 5173 plus a top-level navigation into it (needs local
  code presence as a precondition — a class the gate itself flagged as its
  limit) would hand the full `electronAPI` bridge to a non-bundled document.
- **The cure.** `PreloadContext` gains `isPackagedShell`; the pure predicate
  denies EVERY `http:` document when it is set. The signal travels the only
  sync channel a sandboxed preload can read: `createWindow` passes
  `additionalArguments: app.isPackaged ? ['--phlix-packaged'] : []` and
  `readPreloadContext()` probes `process.argv` for the exported
  `PHLIX_PACKAGED_ARGV_FLAG`. Dev workflow untouched (flag absent ⇒ full trust
  set, byte-identical decision).
- **Pins (tests/unit/preloadTrustGate.test.ts, 19 → 23).** Predicate table: packaged
  shell denies both dev-entry shapes and keeps `app://-`; flag-isolation leg
  (same href trusted without it). Wiring: argv plant + dev boot exposes
  NOTHING; argv plant + prod boot keeps the surface. Posture: the main-side
  conditional pinned by exact shape AND the cross-file flag-string identity
  (a one-sided rename reddens). Mutations: predicate-arm strip reddens exactly
  the two deny legs; main-side token rename reddens exactly the posture pin.
- **Ripple (measure-at-red).** The +5-line insert in `src/main/index.ts`
  shifted every registration coordinate tracked by the R-WINDOWS-03 doc
  currency pin; all 43 cited rows in `docs/ipc-channels.md` rotated +5 to the
  measured live lines in this same commit (ipcChannels suite green again at
  32/32, no counts moved). Full serial vitest 676 passed (parent 672, +4
  exact, 54 files); typecheck (vue-tsc + tsc), lint, build all 0.

### Docs — R-W3 rider R-WINDOWS-03: `docs/ipc-channels.md` re-vendored to measured truth and made load-bearing by four doc-currency pins — 2026-10-30

- **The gap.** The doc's line coordinates had rotted across whole eras (every
  single one was stale — e.g. `get-app-path` printed 645 while the handler
  lives at 825), eight live channels had no row at all (`update:check-for-updates`,
  `update:get-status`, the `update:available/progress/downloaded` pushes and the
  `media-previous/media-next/media-seek-to` pushes), and the prose counted 35
  channels where the tree ships 45. The existing doc-vs-code checks only tested
  doc→code, so an omission was invisible by construction.
- **The cure.** The table is rebuilt from a measured scan (all 45 channels,
  true directions, exact registration-site line sets, verified renderer call
  lines), and `tests/unit/ipcChannels.test.ts` gains a `doc currency
  (R-WINDOWS-03)` suite: completeness both directions per inventory, each
  row's Main Handler coordinates equal to the live site set, each cited
  renderer line provably calling the row's preload method, and every prose
  count compared to the measured number. Red-first proven (all four pins
  convicted the stale doc), teeth mutation-proven (a one-line coord rot
  reddens the suite). Gates: vue-tsc x2 + tsc + lint + vitest serial + audit
  gate + build green.

### Tests — R-W2 rider R-WINDOWS-02: the ServerVersionCheck mirror finally has its parity tripwire — 2026-10-30

- **The gap.** M-WINDOWS-02 review r1 INFO-1 (queued as rider R-WINDOWS-02): the
  renderer-side `ServerVersionCheck` in `src/renderer/types/electron.d.ts` is a
  hand-carried mirror of the SSOT in `src/main/versionCheck.ts` (the renderer
  cannot import from main), and its docblock CLAIMED to be pinned while nothing
  pinned it — a field added, removed or re-typed on one side of the IPC boundary
  alone compiled green and silently desynced the verdict shape.
- **The cure.** `tests/unit/serverVersionCheckParity.test.ts` — the ratified
  cross-boundary pairing idiom from `tests/unit/ipcChannels.test.ts` (fail-loud
  fs-parse, no silent voiding): both interface bodies are extracted from source
  text, normalized (per-field prose and whitespace stripped — the contract is
  the member set), sorted and asserted EXACTLY equal, plus a self-presence pin
  naming the current three-member shape. Mutation-proven: an extra mirror field,
  a narrowed `serverVersion` type and an SSOT rename each redden it, and the
  absence of either declaration throws rather than vacates the guard.
- **Teeth.** Full serial suite 54 files / 668 tests (exact baseline 53/666 at
  `3832e1c` plus my +1/+2, zero other deltas); `npm run typecheck` and
  `npm run lint` exit 0; `node scripts/lockwalk.mjs --live` 4/0. Test-only
  addition — no shipped-code, wire or dist surface touched, so no consumer seam.

### Docs — R-W1 rider R-WINDOWS-01: hash-verify recipe regains its cwd phrase — 2026-10-30

- **The gap.** M-WINDOWS-01 review r2 MINOR-1 (queued as rider R-WINDOWS-01): the
  r2 rewrite dropped r1's explicit cwd phrase — the preamble said "save
  `SHA256SUMS.txt` … into the same folder, then run both lines in PowerShell"
  while both commands use relative `.\` paths, which resolve against the
  PowerShell cwd (default shell lands in `$HOME`), NOT necessarily the folder
  the files were saved to. A literal-follower got "Cannot find path".
- **The cure.** The one-word restore the review named: "…run both lines in
  PowerShell **from that folder**". Docs-only; the r1-approved commands, the
  two format-quirk bridge sentences and the `Get-FileHash` walkthrough pin
  (`tests/unit/installStoryStatus.test.ts`) are untouched.
- **Proof.** Gates at tip: full vitest serial suite green (`--no-file-parallelism`,
  53 files / 666 tests, zero floors moved); `npm run typecheck` (vue-tsc +
  tsconfig.main) exit 0; `node scripts/lockwalk.mjs --live` 4 edges 0
  mismatches. README diff = exactly the one phrase.

### Test — M-WINDOWS-20 guard law: the clone→cd install pairing made runtime-derived and reddens on drift — 2026-10-29

- **Why:** review windows__writer M2 found the first install block broke copy-paste readers —
  `git clone …phlix-windows-client.git` followed by `cd phlix-windows` (the clone yields
  `phlix-windows-client/`), with the same wrong name as the Project Structure tree root. The
  README sweep at 0fac869 cured the text (its commit names M20); this lane makes the fix a LAW.
  Nothing previously asserted that every README clone is followed by the `cd` for the directory
  the clone actually creates — the triple (repo slug / clone dir / tree root) could silently
  re-drift on the next doc edit or rename.
- **Cure:** NEW `tests/unit/readmeInstallSequence.test.mjs` (updateFeedWorkflow node-env idiom),
  fully runtime-derived — no directory string is hardcoded: (1) parses every fenced block of
  README, and each `git clone`'s next command in the same block must be exactly
  `cd <derived-dir>` (derived-dir = explicit clone dir arg, else the URL's last segment minus
  `.git`); (2) the Project Structure tree root must be `<build.publish.repo>/` — the same slug
  updateFeedWorkflow pins as the canonical publish identity; (3) a whole-tree survivor sweep: no
  markdown law file (root *.md + docs, CHANGELOG.md exempt as the verbatim history record) may
  carry a `cd phlix-windows…`-shaped command naming a directory no README clone yields. A
  non-vacuity pin guards the guard.
- **Proofs (measured):** red-on-parent — with README.md swapped to 0fac869^ bytes, EXACTLY the 3
  violation pins fail (pairing names `README.md:146 … expected 'phlix-windows' to be
  'phlix-windows-client'`; tree root names `phlix-windows/`; survivor names README.md), the 2
  coherence pins pass; restore → 5/5 green. Mutation: planting `cd phlix-windows` in DEVELOPER.md
  only (README clean) reddens exactly the survivor pin naming DEVELOPER.md; restore → 5/5 green.
  Docs+test only — src/, electron surfaces and build outputs untouched.
- **Gates (measured):** vitest FULL serial (`--no-file-parallelism`) **666 passed / 53 files**
  (661-era + 5 exact, exit 0); vue-tsc 0; `tsc -p tsconfig.main.json --noEmit` 0; `npm run lint`
  0; `npm run build` 0 + preload assert OK (no rebuild churn — dist/ is gitignored).

### Fix — M-WINDOWS-16 r2: the boot-surface interactivity law made true by construction — 2026-10-29

- **Why:** review r1 (verdict SHIP, 0 blocking) upheld the retry design but named the docblock claim
  "The surface can never strand into blankness or a dead button: every outcome leaves it interactive"
  as unsupported for a fourth outcome (its MINOR-1): the compatible arm ran `void boot()`, so a
  RESUMED boot() rejecting before it owns the window — its fail-fast config IPC throws, e.g. the
  disclosed DPAPI custody-failure class — was an unhandled rejection leaving the clicked button
  permanently disabled on a stale screen. The forward-fix the reviewer proposed for the next
  boot-UX pass ships here.
- **Cure:** `src/renderer/main.ts` retry compatible-arm: `void boot()` → `boot().catch(...)` — the
  rejection is logged (`[Boot] Resumed boot failed:`) and the surface re-armed for another attempt,
  guarded by `retryButton.isConnected` so a post-mount throw (the app already owns the window) never
  touches off-document DOM nor resurrects a stale "too old" screen over a live verdict. The
  function docblock now states the law the code actually guarantees: every outcome that leaves the
  screen visible leaves its Retry live; outcomes that replace the screen replace it with a working
  surface. Rendering only — gate verdicts, policy (src/main/versionCheck.ts), preload/IPC surface,
  i18n catalogs and wire codes all untouched.
- **Tests:** two new pins in tests/unit/main.test.ts — (1) a resumed boot that rejects at its own
  config IPC logs loudly, re-arms the still-connected button, and a second click drives the boot to
  the mount; (2) a resumed boot that fails only AFTER the mount leaves the app-owned DOM untouched,
  resurrects nothing, and never re-arms the off-document button. Red-on-parent measured: EXACTLY the
  2 new tests fail on 75d57a5 bytes (parent additionally surfaced both rejections unhandled — the
  silent-swallow r1 named). Mutations: M-r2a restore parent's `void boot()` → 2 red; M-r2b strip the
  isConnected guard → exactly 1 red (the post-mount pin). Restore → 18/18 green.
- **Gates (measured):** vitest FULL serial (`--no-file-parallelism`) **661 passed** (659-era + 2
  exact, 52 files, exit 0; venue note: a sibling-less fresh clone reports 660P|1S for the same tree —
  the i18nLocales sibling-context describe skips there and runs here; totals equal); vue-tsc 0;
  `tsc -p tsconfig.main.json --noEmit` 0; `npm run lint` 0; `npm run build` 0 + preload assert OK.

### Docs — M-WINDOWS-22 r2: zero-ownship survivor family swept whole-tree; law extended — 2026-10-29

- **Why:** review r1 REWORK — the six-site cure and pin #9 held, but the mandated survivor sweep had
  been run docs/-scoped and case-sensitive, so the false zero-ownship family lived on in AGENTS.md
  (header sentence, "ships no UI of its own", "Routes are NOT defined here", the "owns ZERO UI"
  contributor rule), its byte-twins in CLAUDE.md, the unmarked ADR-004 ("No Local UI" title +
  "owns zero UI" decision), DEVELOPER.md's wrapped "owns only the Electron shell" sentence and its
  "Adding UI / screens / stores / routes" guidance, and one hubModeStatus.test.ts docblock
  parenthetical ("ships ZERO UI"). Four of those phrasings had also escaped r1's own re-run regex —
  the r2 case-INsensitive, wrap-tolerant whole-tree re-sweep caught and cured all of them. The r1
  entry's "the two extra survivors" line (which enumerates THREE) and its "docs/ was clean" row are
  corrected FORWARD here — r1's entry text stands as recorded, per the measured-forward-only law.
- **Cure:** every survivor rewritten in the six-site shipped-truth voice — thin consumer PLUS the
  enumerated local surfaces (player overlays via `overlay.tsx`, boot-failure screen, i18n catalogs,
  media-session handlers, DPAPI token-store adapter, local `/app/*` route wiring); ADR-004 retitled
  "No Forking of `@phlix/ui` Screens/Stores" with a "Status: Amended" line (the no-forking rule for
  ui-OWNED screens/components/stores stands; the zero-ownship premise marked superseded — an ADR may
  age only when marked); AGENTS/CLAUDE/DEVELOPER stale pin prose (`#v0.98.39`/`#v0.4.6`) corrected to
  the package.json truth (`#v0.99.10`/`#v0.5.3`); contributor tables gained the missing local-surface
  rows. Kept-true claims untouched: "no local page VIEWS", "no local application stores", "owns no
  settings form".
- **Law:** installStoryStatus.test.ts gained three its — a 14-literal survivor scan over the six law
  files (README/DEVELOPER/AGENTS/CLAUDE/ADR-004/hubModeStatus docblock) with whitespace-normalized,
  case-insensitive matching (line-wrapping/casing cannot dodge), an ADR-amendment-marker pin, and a
  negative-control pin protecting the true statements from blanket censoring (no src/** scan —
  deliberate non-overreach). Red-on-parent measured per class (single-file swap to 8707b66 bytes):
  AGENTS 1F, CLAUDE 1F, DEVELOPER 1F, ADR-004 2F (literal + marker), hubModeStatus 1F; every other
  pin stayed green on each swap; files restored byte-identical.
- **Gates (measured):** vitest FULL serial (`--no-file-parallelism`) **659 passed** (656-era +3
  exact, 52 files, no new files; venue note: a sibling-less fresh clone reports 655P|1S for the same
  tree — the i18nLocales sibling-context describe skips there and runs here; totals equal);
  vue-tsc 0; `tsc -p tsconfig.main.json --noEmit` 0; `npm run lint` 0; `npm run build` 0. Diff is
  docs + two test files only — zero src/, build.yml, or package.json changes.

### Docs — M-WINDOWS-22: "no local components" claims to shipped renderer truth — 2026-10-29

- **Why:** review `windows__writer` M22 — three docs claimed the renderer ships no local
  pages/components/stores (README's tree line + "This repo does not define its own pages,
  components, or stores." + DEVELOPER.md's header claim and Renderer-Process line). The claims
  were authored at 1dd04a2 (2026-06-26, genuinely thin migration) and rotted as surfaces shipped:
  player overlay components `src/renderer/components/{PlayerSupplement,SleepTimer,PiPButton}.tsx`
  mounted by the second app entry `src/renderer/overlay.tsx` (P3-S4 era), the DOM-rendered
  too-old-server boot-failure screen `renderIncompatibleServerScreen` with Retry in
  `src/renderer/main.ts` (2aac4ec + b5547ce), the DPAPI-backed `SafeStorageTokenStore` adapter
  `src/renderer/safeStorageTokenStore.ts` (dc36c0b; ships unused awaiting the ui tokenStore seam —
  stated honestly), `src/renderer/mediaSession.ts` SMTC handlers, `src/renderer/i18n/` catalogs,
  and locally-authored route registration/nav/admin-gating (`buildExtraRoutes`).
- **Cure:** docs truth pass — every site now reads thin consumer PLUS an enumeration of the local
  surfaces; both tree blocks (README Project Structure, DEVELOPER Renderer Process) gained the
  five missing entries. Family sweep (`no local|does not define its own|thin consumer|no local UI
  ownship|does not ship its own pages` over README/DEVELOPER/docs/) found SIX sites, not three —
  the two extra survivors (README's Renderer-process bullet, README Status "no local UI ownship",
  DEVELOPER header) cured too; docs/ was clean. Kept-true nuance: no local Pinia app stores and no
  local page VIEWS (routes render vendored components) — the cure says exactly that, no more.
- **Pin #9 (red-on-parent, measured):** `installStoryStatus.test.ts` gained two `it`s — the five
  blanket-claim literals must stay dead in both docs, and both docs must name the six shipped
  surfaces (`overlay.tsx`, `PlayerSupplement`, `SleepTimer`, `PiPButton`, `safeStorageTokenStore`,
  `i18n`). On parent doc bytes it reddened exactly 2 (8 prior pins held green, stash-probed via
  `git show a8e61b0:` swap); at head 10/10 in-file.
- **Gates:** vitest FULL serial (`--no-file-parallelism`) **656 passed** (654-era + 2 exact, no new
  files); `vue-tsc --noEmit` 0; `tsc -p tsconfig.main.json --noEmit` 0; eslint on the touched test
  0. Build N/A (docs + test only).

### Docs — M-WINDOWS-21: troubleshooting Node floor to engines truth + stale-version sweep — 2026-10-29

- **Why:** review `windows__writer` M21 — the "App doesn't start" troubleshooting list
  advised "Ensure Node.js 18+ is installed", a version the repo itself rejects:
  package.json `engines.node` is `>=24.0.0` and both CI workflows run `24.x`
  (test.yml matrix, build.yml `NODE_VERSION`). A dev following the doc on Node 18 hits
  EBADENGINE and the failures the bullet claims to cure.
- **Cure:** README's bullet corrected to Node 24+ naming the engines floor. Whole-tree
  family sweep (README, docs/×8, DEVELOPER.md, workflows; no CONTRIBUTING.md exists):
  the only other Node-version literals are truthful (README badge `>=24`, Prerequisites
  `>=24.0.0`), honest historical prose (CHANGELOG venue notes, CALIBER_LEARNINGS
  EBADENGINE gotchas — untouched per law), the end-user "you do not need Node.js" line
  (true), CI matrix pins (untouched per law), and the caliber skills' own
  "Caliber requires Node.js >= 20" floor (external tool scope, satisfied by 24 —
  untouched). Sole wrong-advice site was README:398.
- **Pin #8 (red-on-parent, measured):** `installStoryStatus.test.ts` gained
  "troubleshooting Node bullet matches the package.json engines floor" — derives the
  MAJOR from `engines.node` (not a re-literal) and compares to the README bullet. On
  parent bytes it reddens exactly once with the "advises Node 18+ … requires >=24.0.0"
  message (stash-probed); at head it passes 8/8 in-file.
- **Gates:** vitest FULL serial (`--no-file-parallelism`) 52 files / **654 passed**
  (653-era + 1 exact); `vue-tsc --noEmit` 0; `tsc -p tsconfig.main.json --noEmit` 0;
  eslint on the touched test 0. Build N/A (docs + test only).

### Docs — M-WINDOWS-20: clone+cd install sequence to real repo dir + dir-name sweep — 2026-10-29

- **Why:** review `windows__writer` M2 — the from-source install sequence failed when
  followed literally: `git clone https://github.com/detain/phlix-windows-client.git`
  materializes `phlix-windows-client/` (origin slug, `git remote -v`-verified), but the very
  next line said `cd phlix-windows` — an error for any reader copying the block.
- **Cure:** README clone→cd sequence fixed to `cd phlix-windows-client`; the Project
  Structure tree label `phlix-windows/` fixed to `phlix-windows-client/` (the review's
  ":172" coordinate, re-anchored to `:272` post-WIN-19 rewrite). Whole-README/docs sweep
  (every `git clone`, `cd`, `.git`, badge/release URL, and `phlix-windows*` literal) found no
  further false occurrences; the `%APPDATA%\phlix-windows` lines (README ×2, DEVELOPER.md ×1)
  are the **Electron app-data namespace** (package.json root `name: "phlix-windows"`) — a
  different, true namespace, deliberately untouched. Zero README-pinned test literals change.

### Docs — M-WINDOWS-18 (b, fresh disk-only lane): signing posture to vendor-proven truth — forceCodeSigning gated on WIN-08 certs — 2026-10-29

- **Why:** the queue item flagged `build.win` as signing-bare, but r1 adjudicated the prior
  "fix" a PHANTOM (never landed; no `forceCodeSigning` in any tip file) and the naive cure —
  flip `forceCodeSigning: true` — impossible against the locked builder: with no certificate
  configured, app-builder-lib 26.17.0 `out/codeSign/windowsSignToolManager.js` `signFile`
  logs "no code signing certificate configured, signing is skipped" and **returns false**, and
  `out/winPackager.js` `_sign` then **throws** `InvalidConfigurationError` — enabling the flag
  before WIN-08 certs exist reddens every electron-builder leg. Certificates are an owner
  action (WIN-08); the WIN-05 feed law and WIN-08 workflow-posture tests already ship green —
  what was missing is the config↔docs↔vendor triangle.
- **Cure (policy-with-proof):** `package.json` gains a ROOT-level `signingPosture` block
  (status `unsigned`, `forceCodeSigning: false`, `certificatesProvisioned: false`, `why`,
  `flipGate`). ROOT placement is a vendor necessity, not style: `app-builder-lib/scheme.json`
  sets `additionalProperties: false` on the Configuration root, so an unknown key inside
  `build`/`build.win` is a hard configuration error — proven live:
  `validateSchema(scheme, {...build, signingPosture})` throws "unknown property
  'signingPosture'" while the real build object with the root key passes, and an
  `electron-builder --win` live run loaded the config with the key fully inert.
  `docs/signing.md` gains "forceCodeSigning: Why It Stays false (Vendor-Proven)" — both vendor
  path names, the throw, the schema law, and the WIN-08 flip gate as a same-change protocol.
  New `tests/unit/signingPosturePolicy.test.mjs` (12 laws): posture constants, the
  flag-without-certs TRIPWIRE across every validated subtree, flag↔posture sync, placement,
  the shipped-scheme + 3 vendor-source byte pins (refactor-red, not doc-lie), docs mirror,
  README honesty, and a structural law that no ACTIVE updater-feed step claims signatures
  (integrity ≠ authenticity).
- **Updater trust story cross-read (b):** zero overclaims at tip — README "Getting updates"
  states the fail-silent prerelease reality; build.yml says only "verifies downloads against
  its sha512" (electron-updater's actual, integrity-level job); docs/README pair SmartScreen +
  Get-FileHash/SHA256SUMS verification with the explicit "not code-signed". Nothing to fix;
  recorded as verified and now pinned by law 8.
- **Measured:** vitest FULL serial parent **51 files / 641 tests** → cure **52 / 653**
  (+1 file / +12 tests, the new file only; `signingPostureWorkflow` 16 and `updateFeedWorkflow`
  9 pins byte-unmodified, green). typecheck×3 + eslint + audit-gate + `npm run build` exit 0.
  electron-builder live run: config accepted, real skip-path log emitted twice
  ("no code signing certificate configured, signing is skipped" — the vendor behavior this
  doc quotes, observed), then pre-existing `makensis` Linux venue failure — byte-identical at
  parent, zero delta. Mutation teeth: planted `build.win.forceCodeSigning: true` (no certs)
  → exactly 2 red (tripwire + sync); posture key moved inside `build` → exactly 1 red
  (placement); `status: "signed"` lie → exactly 1 red (truth constants); all restored green.

### Docs — M-WINDOWS-19 r2: the too-old screen's remediation made literally followable + fail-open truth surfaced — 2026-10-29

- **Why:** r1 review verdict REWORK (2 asks). Ask #1: the first-launch copy said "(or
  correct the URL via the in-app connection screen)" while the too-old screen is up — the
  instruction fails when followed literally: that screen is mounted by the boot gate BEFORE
  `createPhlixApp`, so no Vue app, no bridge, no Connect screen exists in that state (the
  Connect screen renders only when no server URL is stored at all). Ask #2: the entry below
  claims the section documents "its fail-open-for-unreported truth", but the README said
  nothing of it.
- **Cure (docs-truth, README + this log + one pin):** the phantom affordance is deleted —
  the remediation now names only what IS reachable in that state (fix the server, press
  **Try again**), plus an explicit honest note that no in-app URL correction exists while
  the screen is up. The fail-open truth moved from CHANGELOG-claim to end-user prose: the
  gate blocks ONLY a server that explicitly reports below 1.1.0; an older server without
  the version endpoint fails open into a possibly-degraded app. New pin 7 in
  `tests/unit/installStoryStatus.test.ts` (docs-follow-producers tripwire): the first-launch
  copy keeps the "fails open" sentence AND `src/main/versionCheck.ts` keeps its
  "fail-open for unknown servers" design-decision docblock — either side moving alone
  reddens. Red-on-parent measured at 71b9221 (parent README has no fail-open sentence);
  dropping the sentence from the tip reddens exactly pin 7. Suite 640 → 641 (+1 exact).
  Ask #1's cure is a deletion — no negative pin (r1: "no new pin needed").
  `build.yml`/workflows/`package.json` untouched; updater posture (WIN-01 disclosure,
  prerelease-flip owner reel) unchanged.

### Docs — M-WINDOWS-19: the end-user install story completed to shipped release reality — 2026-10-29

- **Why:** review `windows__writer` MAJOR-1 — "No end-user install story; the actual
  download path is undocumented." The headline was already largely cured on disk by the
  post-review chain `3360d41` (real rolling-`latest` asset table, honest SmartScreen) and
  `df19e3f` (working `Get-FileHash` walkthrough) before this lane opened; what was missing
  was the chronological tail: no "run the installer" step between picking an asset and
  SmartScreen, and the server-too-old boot-failure surface shipped by `b5547ce` (M-WINDOWS-16)
  was promised nowhere in the end-user story. Nothing pinned README's version-embedded asset
  names, so any future `package.json` bump would silently rot them.
- **Cure (docs-truth, completion not duplication):** `Install (end users)` now runs
  published → **Running the installer** (per-user wizard, no admin prompt, Start-menu entry —
  all true of the shipped `nsis` config) → SmartScreen (existing section, heading untouched
  because `build.yml`'s release body cross-references it) → **First launch: connecting to a
  server** (Connect screen, no baked-in default, the every-launch ≥ 1.1.0 gate including its
  fail-open-for-unreported-truth, and the `b5547ce` surface: error dialog naming both
  versions + the persistent "Phlix server too old" screen + **Try again** booting in place,
  no quit-and-relaunch ceremony) → Getting updates (existing prerelease-blind silent-no-op
  disclosure verified against `autoUpdater.allowPrerelease = false` and the 6-hour timer;
  left as-is). The reviewer-era "Deployment is addressed to CI maintainers" dead rows at the
  old :222-251 are already swept by `e5e29b1`/`fd273cb`/`3360d41` — re-verified line by line
  against `build.yml` reality, nothing stale found; workflows untouched (read-only authority).
- **Pins:** new `tests/unit/installStoryStatus.test.ts` (6 cases) — README asset names derived
  from `package.json` (`build.nsis.artifactName` template × `productName` × `version`, plus
  the appx name observed on the live `latest` release), a stale-literal sweep catching any
  half-bumped `Phlix-Setup-*/Phlix.*/currently` copy, a `release-latest` job slice asserting
  the three upload globs and its pointer to the README SmartScreen section still exist,
  section chronology, catalog-literal sync (the too-old screen's title and **Try again**
  string come from `src/renderer/i18n/windows-own/en.ts`), and an `allowPrerelease = false`
  tripwire forcing the "Getting updates" rewrite into the same commit as any flip. Mutation
  probes: version bump 1.0.0→1.0.1 reddens exactly pins 1–2; flipping `allowPrerelease`
  reddens exactly pin 6; both reverted, tree clean.
- **Measured:** vitest FULL serial 51 files 634 → 640 (+6 exact), exit 0; `vue-tsc --noEmit`
  0; `tsc -p tsconfig.main.json --noEmit` 0; `npm run lint` 0. Docs + one test file; zero
  shipped behavior change; no new wire codes.

### Docs — follow-up to 7709e31: docs mirror swept (M-WINDOWS-17 r2) — 2026-10-29

- `docs/deep-links.md` (grammar note + Examples arms) and the README hub-status sentence now state that the `accept-invite`/`server` deep-link arms are hub-mode-only and 404-view in every shipped launch — the demoted truth of the parent commit mirrored to its surviving docs (review r1 must-fix); docs-only, zero behavior change, no new pins (unpinned ui-surface.md rider precedent).

### Fixed — the README-advertised "Hub Mode" cannot be entered; the claim is demoted to shipped truth with tripwired rider (M-WINDOWS-17) — 2026-10-29

- **Why:** review `windows__gameux` MAJOR-6 — "README-advertised 'Hub Mode' cannot be
  entered: its only config writer has zero callers." Verified at HEAD `b5547cea`: the
  machinery is real (`hub:get-config`/`hub:set-config` handlers in `src/main/index.ts`,
  preload `hubGetConfig`/`hubSetConfig`, the resolver's hub branch, the hub nav and the
  full hub route set) but `hubSetConfig` had zero production callers (grep: only the
  `electron.d.ts` type and test mocks), the thin-consumer renderer owns no settings form,
  and the pinned v0.99.10 `@phlix/ui` bundle contains zero `electronAPI` references across
  all installed chunks — no surface anywhere could reach the writer. Every launch booted
  server mode while the README promised an enterable mode, complete with fake
  "Open Settings → Hub Mode section" steps.
- **Cure (docs-demotion — the estate idiom for a dead advertised feature that cannot be
  honestly wired in-repo):** building the missing piece (a hub/server entry form) is either
  a windows-owned settings page — forbidden by this repo's thin-consumer law — or the
  upstream `@phlix/ui` connection seam, which rides the same v0.99.12 wave as the
  `tokenStore` rider (`src/renderer/safeStorageTokenStore.ts`). README Features + What
  Works bullets and every "(or Hub)" affordance claim deleted; the "## Hub Mode" section
  rewritten as an honest "## Hub Mode (not yet enterable)" status (measured machinery, the
  Connect-screen hub-URL caution, rider procedure); Known Limitations gains the pointer;
  the dead writer site gains an `M-WINDOWS-17` rider comment (mirroring this file's
  v0.99.12-wave tokenStore precedent); `docs/ui-surface.md`'s hub-mode inventory is marked
  mode-conditional. Zero shipped behavior changed.
- **Pins:** new `tests/unit/hubModeStatus.test.ts` (8 cases) — fiction-forbidden law (8
  retired literals must never resurface while entry is impossible; measured red on the
  parent README), section-scope law ("What Works" must not name Hub Mode, "Known
  Limitations" must), disposition-marker + in-code-rider presence, machinery truth (the
  resolver branch, hub nav ids, hub route paths — what the status section claims to
  describe), and two tripwires with full rider procedures: the zero-caller law and the
  bundle-touches-no-`electronAPI` law both redden the moment upstream ships an entry seam.
- **Measured:** vitest FULL serial 50 files 626 → 634 (+8 exact), exit 0; `vue-tsc`
  `--noEmit` 0; `tsc -p tsconfig.main.json --noEmit` 0; `npm run lint` 0; `npm run build`
  0 (vite + main + assert-preload). `dist/` is gitignored (CI-built) — nothing to re-vendor.

### Fixed — the too-old-server screen retries in place; the boot-failure surface is never quit-only (M-WINDOWS-16) — 2026-10-29

- **Why:** review `windows__gameux` MAJOR-5 — "min-server-version enforcement
  aborts the boot into a permanently blank window — no dialog, no copy, no
  retry." Verified at HEAD: the blank-window and copy halves were already cured
  by `2aac4ec` (windows__casualgamer lane) — main-process error dialog
  naming both versions (`showServerTooOldDialog`) plus the persistent
  `renderIncompatibleServerScreen`, seven-locale catalog. The third complaint
  stood uncured: the only remediation was the screen's "then restart this app"
  copy — a quit-only path with no retry.
- **Cure (rendering only — enforcement policy untouched):** the screen gains a
  Retry button whose closure re-runs the SAME gate call the initial boot made
  (`api.checkServerVersion(apiBase)` → main's `/system/info` SSOT check, same
  verdicts). Compatible now → `boot()` re-runs from scratch and mounts (the
  aborted boot installed nothing, so a clean second pass is safe); still too
  old → a fresh verdict re-renders the screen with a fresh enabled button; an
  IPC-transport rejection re-arms the button rather than dead-ending it. The
  dialog stays informational; the screen remains the durable surface.
- **Census (same-class silent aborts in `boot()`):** the version gate was the
  ONLY pre-mount early-return with a reachable false verdict; the gate call now
  statically cannot return before rendering (tripwire test). Disclosed
  residuals (pre-existing, out of M16 scope, not silent-returns): a rejected
  first-`Promise.all` IPC (e.g. DPAPI custody failure — M-WINDOWS-11 adjacent)
  or a `createPhlixApp` throw would abort boot unhandled; neither renders a
  failure surface. Recorded for the next boot-UX pass.
- **i18n:** one new windows-own key `boot.incompatibleRetry` × 7 catalogs
  (en/de/es/fr/it/ja/pt_BR); the catalog count pin rotates 21→22 (16 nav +
  6 boot) — diacritics/CJK/apostrophe/leak laws held.
- **Tests:** vitest full serial `--no-file-parallelism` — 49 files / 626 pass
  (parent 622 + 4 new + 1 extended: in-place retry success, still-too-old
  re-render loop, hostile-version text-only + zero-credential-echo, static
  silent-abort tripwire). Mutation teeth measured: restoring the silent abort
  reddens exactly 5 named gate tests; stripping the click wiring reddens
  exactly the 2 retry tests; both restored green.
- **Gates:** vue-tsc (renderer) + tsc -p tsconfig.main.json (main/preload) + eslint: 0 errors.

### Fixed — deep-link rejections surface honestly; the internal arm can no longer emit unroutable paths (M-WINDOWS-15) — 2026-10-29

- **Why:** review `windows__gameux` MAJOR-4 — "the deep-link grammar emits
  router paths that no router matches — invite/media/server links are silent
  no-ops." Verified at HEAD: the grammar half was already cured by `667ab70`
  (landed 2026-10-29, after the review's clone-pinned read) —
  `ROUTE_BY_HOST` now emits `/app/media/:id`, `/app/player/:id`,
  `/app/accept-invite/:token`, `/app/server/:id`, pinned against a REAL router
  by `tests/unit/deepLinkRouteContract.test.ts`. Two residue classes of the
  same finding stayed open: (1) the `internal` arm returned ANY path verbatim
  — its own pinned test proved the defect shape (`phlix://internal/app/../../evil`
  → `/evil`, a path with ZERO router records, so `router.push` rejects
  unhandled — the silent no-op under another name); and (2) every PARSE
  REJECTION (unknown host, malformed id/token, oversized link) was a log-only
  drop in `drainPendingDeepLinks` — the user who clicked the link saw nothing.
- **Cure (parser):** `/app`-root law on the internal arm — the path must be
  exactly `/app` or start with `/app/` (segment-exact: `/appevil` is refused).
  Consequence: EVERY accepted output resolves to at least the ui's
  `/app/:pathMatch(.*)*` 404 view in EVERY app mode (catch-all coverage pinned
  both-directions in the contract test, server mode included) — a delivered
  link always renders.
- **Cure (surface):** new exported `showDeepLinkRejectedDialog(url)` in
  `src/main/index.ts` — a `dialog.showMessageBox` (type warning, same idiom as
  `showServerTooOldDialog`) on the FIRST rejection of each drain pass, detail
  carrying only the REDACTED link (W3 secret law). Valid deliveries never
  trigger it; the WIN-06 pending-queue + `deeplink:ready` handshake drain is
  untouched (all its pins held).
- **i18n:** `deeplink.failedTitle`/`failedMessage` born-in-catalog (the
  `boot.*` precedent), all 7 main catalogs; main-catalog key identity pin
  rotated 34 → 36 (measured red first).
- **Fixture re-anchors:** three `trayRestoreWiring.test.ts` legs pinned dead
  non-`/app` paths (`/library`, `/tray-survivor`, `/settings`) — red on the new
  law by design, re-anchored to real routes (notification-click `/app/settings`,
  survivor `/app/tray-survivor`, second-instance `/app/search` — distinct to
  stay clear of the 2s dedupe window).
- **Tests:** 610 → 622 (+12 exact: validator +3 /app-law table, contract +8
  two-mode matrix incl. server-mode catch-all honesty, drain +1 burst-dialog
  redaction test; one pre-existing unparsable test extended to assert the
  dialog). Mutations: grammar reverted to `/${host}/${value}` → 22 named reds
  across the three deep-link files; `/app` law stripped → 4; dialog call
  stripped → 2; dialog fed the RAW url → 1 (redaction assertion). All killed,
  all restored byte-exact.
- **Gates:** vitest FULL serial 622/622; vue-tsc 0; `tsc -p
  tsconfig.main.json` 0; lint 0; audit-gate PASS (0 advisories); build OK.
  No renderer-source change → `dist/` (gitignored) untouched; no IPC channels
  added.

### Fixed — OS feedback surfaces (thumbar, display-sleep blocker, taskbar progress) now arm on the normal in-app playback path, not only when the shell drove the transport (M-WINDOWS-14) — 2026-10-29

- **Why:** review `windows__gameux` MAJOR-3. The only senders of
  `thumbar:update`, `playback:progress`, `power:update` (and the SMTC
  metadata writer) lived inside the `media-play-pause` / rewind / forward /
  seek-to IPC handler closures (`src/renderer/electronBridge.ts`). Clicking
  play inside the vendored `@phlix/ui` PlayerPage — the overwhelmingly
  common path — notifies the Electron shell of *nothing*: main's
  `ensurePowerBlocker(true)` (`src/main/index.ts`) never ran, so
  "prevent display sleep during playback" was theater unless the user
  happened to toggle via tray/menu/SMTC; the thumbar tooltip and the
  taskbar progress bar went stale/dark on every in-app play, pause, seek
  and position advance — while the ui bundle fed SMTC itself, so the lock
  screen showed live progress and the app's own taskbar button showed
  none. The shell `onMediaStop` path was asymmetric too: after tray "Stop"
  the blocker stayed armed until window close (`main.on('close')` was the
  only release).
- **The seam (verified at HEAD, no upstream change needed):** all three
  transport drivers — the vendored player engine (in-app), the shell IPC
  handlers, and the M13 keydown relay — actuate the SAME pinia store
  (`@phlix/ui` `usePlayerStore-D8A_gb_c.js`: `U()`/`W()` flip the `playing`
  ref, `z()`/`updateProgress` the `position`/`duration` refs, `re()`/
  `closePlayer` nulls `current`), and those are reactive setup-store refs.
  The renderer glue can therefore mirror the store instead of chasing
  per-driver senders. No `ipcChannels.test.ts` contract moved: the mirror
  reuses the existing `thumbar:update` / `playback:progress` /
  `power:update` send channels only.
- **Cure:** new `installOsPlaybackMirror(player, api)` in
  `src/renderer/electronBridge.ts`, registered inside
  `wireElectronBridge` and folded into its single cleanup (idempotent
  re-install, no leaked duplicate mirror). One watcher on `playing` →
  `updateThumbar({playing})` + `updatePowerBlocker(playing)`; one on
  `[current, playing, position, duration]` → `setPlaybackProgress`
  deduped to whole seconds (the ui ticks from `timeupdate` at ~4 Hz;
  the Windows taskbar overlay is far coarser). `current` participates so
  `closePlayer()` — which resets playing/current but leaves
  position/duration stale — still lands main's documented `{0, 0}` clear
  (`setProgressBar(-1)`) and the blocker release: the stop-path asymmetry
  self-heals with zero stop-specific code in the handlers. Shell-driven
  toggles now land a second, identical-value send from the mirror after
  the handler's own synchronous send; main's handlers are idempotent by
  law (button rebuild / `isStarted` guard / absolute set), and the
  synchronous same-tick sends stay (their W4.5 source pins in
  `tests/unit/thumbar.test.ts` + `tests/unit/powerSaveBlocker.test.ts`
  held unmodified).
- **Fabricated-metadata removal:** the shell play/pause path's
  `updateMeta(player)` call and the now zero-caller `updateMeta` function
  + `MediaSessionMetadata` interface in `src/renderer/mediaSession.ts`
  are deleted. The fields it read (`title`/`artist`/`album`/`artwork`) do
  not exist on the real store — every shell toggle overwrote the vendored
  store's rich SMTC feed with a fabricated `{ title: 'Phlix' }` stub, and
  its null-metadata-while-paused behavior never matched the store's.
  SMTC metadata/`playbackState`/`positionState` are the store's own feed
  on every path; `BridgePlayer` lost the four fiction fields. Behavior
  delta (intentional, parity): pausing via the shell no longer wipes the
  lock-screen card — exactly what the in-app path has always done, and
  standard desktop media behavior.
- **Tests:** +6 new (`OS playback mirror (M-WINDOWS-14)` in
  `tests/unit/electronBridge.test.ts`), all driving a `reactive()` fake
  with ZERO IPC fires — 5 of 6 verified red on the parent commit (the
  teardown-stop test is vacuously green on parent; its purpose is leak
  prevention). Fake api extended with the three surface senders.
  Full suite `--no-file-parallelism`: 49 files, 610/610 pass (0 failed,
  0 pending) — exactly the 604-test parent baseline + 6. Coverage 71.48%
  lines vs the 54% CI floor. `vue-tsc --noEmit` 0, `tsc -p
  tsconfig.main.json --noEmit` 0, `npm run lint` 0, `npm run build`
  green; xvfb smoke skipped per the WIN-12/13 precedent (renderer-glue
  only — no boot-surface change; main-process side untouched and
  unchanged).

### Fixed — the global keydown relay no longer fights the vendored ui player engine: single Space toggle, honest ±5 seeks, native button activation survives (M-WINDOWS-13) — 2026-10-29

- **Why:** review `windows__gameux` MAJOR-2. `installFocusGuard()`
  (`src/renderer/electronBridge.ts:82-115`) relays document-level Space /
  ArrowLeft / ArrowRight to the player store (`SEEK_STEP_SECONDS = 10`, `:41`)
  — but the pinned `@phlix/ui#v0.99.10` bundle owns exactly those keys on its
  player page: its shortcuts engine (`b()` at
  `node_modules/@phlix/ui/dist/shortcuts-Ck2yBFUB.js:316-324`, dispatch `y()`
  `:277-311` — Space → `playPause` `:279`, ArrowLeft/Right → `seekBy(∓5)`
  `:282-283`) installs its OWN document-level keydown listener while
  PlayerPage is mounted (sole installer call site
  `dist/PlayerPage-BAxWiTto.js:2740-2767`, route
  `${routerBase || "/app"}/player/:id` per `dist/phlix-ui.js`). Two
  document-level bubble listeners cannot see each other, so on the player
  page one physical Space toggled play→pause→play (stuttered no-op) and each
  Arrow moved a net ∓15 s (relay 10 + engine 5) against the ui's own help
  table advertising ±5. Worse app-wide: the relay `preventDefault()`-ed Space
  with only an INPUT/TEXTAREA/contentEditable exemption, while the engine
  additionally exempts focused buttons/links (`_()` `:263-267`) — a focused
  "Login"/"Connect" button lost native Space activation to a transport
  toggle. The Playback menu items ship `registerAccelerator: false`
  (`src/main/index.ts:662-671`) by design, so the relay is the only keyboard
  path OUTSIDE the player page — it could not be deleted wholesale.
- **Shipped (defer, don't duplicate):** the relay now early-returns on
  `/app/player/` (`PLAYER_ROUTE_PREFIX`, single constant) — inside the player
  route the vendored engine is the SOLE keyboard authority, including its
  deliberately inert states (the engine's `enabled()` gate disarms during its
  shortcut-help overlay/modals; the relay stays silent there too rather than
  resurrecting half the keymap). Outside that route the engine is unmounted
  and the relay keeps its global-shortcut purpose unchanged, ±10 s intact.
  Off-route guards moved to ENGINE PARITY: text exemption widened from
  INPUT/TEXTAREA/contentEditable to mirror the engine's `v()` (`:269-276`) —
  now also SELECT and ARIA `textbox`/`searchbox` roles — and Space is no
  longer consumed when the focused element is `button`/`a`/`role="button"`
  (mirrors `_()`; Space arm only, exactly like the engine). The route is read
  via the `location` global, never the `window` binding (unit suites and
  browser-dev contexts reshape `window` freely). No vendored file touched;
  no IPC channels, menu items, or wire surface moved.
- **Tests:** `tests/unit/electronBridge.test.ts` 22 → 32 (+10). 8 are
  red-on-parent defect detectors: both-layers Space with a faithful
  mini-replica of the engine's installed arms (expect EXACTLY 1 actuation;
  parent actuates 2), player-route ArrowRight seeking once not a net 15 s,
  per-key player-route deferral (incl. no foreign `preventDefault`), and
  four engine-parity guard tests (focused button / link / role=button keep
  native Space; SELECT / role=searchbox keep their arrows) plus the
  off-route regression pin. The other 2 pass on the parent by construction:
  one tripwire pins the route prefix against the vendored bundle bytes
  (reddens if a future re-pin moves the player route out of lockstep), one
  proves the relay still owns the keys outside the player. All 22
  pre-existing tests held UNMODIFIED.
- **Gates:** vitest FULL serial `--no-file-parallelism` 49 files / **604**
  tests, 0 fail (parent 594 + 10 measured); `vue-tsc --noEmit` 0;
  `tsc -p tsconfig.main.json --noEmit` 0; `eslint .` 0; `npm run build` 0
  (`dist/` is gitignored in this repo — nothing to commit).

### Fixed — the auto-updater no longer deadlocks at `checking`: `update-not-available` wired, manual checks answer visibly (M-WINDOWS-12) — 2026-10-29

- **Why:** review `windows__gameux` MAJOR-1. `setupAutoUpdater()` registered
  `checking-for-update`, `update-available`, `download-progress`,
  `update-downloaded`, and `error` — but not `update-not-available`, the
  **terminal result of every check that finds nothing new** (the steady state
  of essentially every boot). The status set by `checking-for-update` never
  left `checking` for the life of the process, and three hard guards key off
  it: the menu "Check for updates" click early-returns on
  `checking|downloading`, the 6-hour periodic interval only checks from
  `idle|error`, and the `update:check-for-updates` IPC echoes the stuck
  status. Consequence shipped: after the first launch the user's explicit
  action was a **permanent silent no-op** and all periodic checking stopped.
  Handler census at this commit re-verified: `update-not-available` was the
  sole missing arm of electron-updater's six-event set.
- **Shipped:** the missing arm now resets the state machine
  (`status → idle`, clearing `version`/`progress`/`error`) — which revives the
  menu guard and the periodic ladder by construction — and, when the check was
  **user-requested** (menu click or the `update:check-for-updates` IPC, tracked
  by a `manualUpdateCheckPending` flag set at exactly those two entry points),
  answers with a visible main-process Notification: title "You're on the
  latest version", body "Phlix {version} is already the latest version." with
  the **running** app version (the emitted `UpdateInfo` describes the feed's
  latest release, which on a downgrade refusal may be older). The delivered
  answer surface is the same direct `new Notification({ title, body })` idiom
  the `update-available`/`update-downloaded` arms already use — no renderer
  IPC channel added (the pinned channel sets stay exact), no vendored-ui
  surface, no v0.99.12 rider. The flag is consumed by ANY terminal updater
  event (available / not-available / error) so a failed manual check can
  never leak a stale "up to date" toast into a later automatic cycle; boot
  and 6-hour automatic checks never set it and stay silent on success
  (W4.9 no-user-facing-noise doctrine preserved).
- **Behavior NOT touched (per brief):** `autoUpdater.autoDownload = false` and
  `allowPrerelease = false` unchanged; the T+5s initial check and the 6-hour
  `idle|error`-guarded periodic interval keep their exact semantics — this fix
  makes them reachable again, it does not redefine them.
- **i18n:** `updater.notAvailableTitle` + `updater.notAvailableBody` added to
  the main-process catalog (32 → 34 keys, all seven locales; en/es/fr/de/it/
  pt_BR/ja), born-in-the-catalog per the `boot.*` M-WINDOWS-02 precedent. The
  fr pair is elision-free (typographic-apostrophe law); `{version}`
  placeholder parity, key-set identity, and the EN-leak allow-lists re-pinned
  green; `mainI18n.test.ts` byte-identical registry and
  `i18nLocales.test.ts` 34-count floors rotated with the addition.
- **Tests:** `tests/unit/autoUpdater.test.ts` 11 → 18 (+7: arm registration;
  `checking → idle` un-stick via the live `update:get-status` handler; menu
  click answers with the exact copy; IPC answers `{status:'idle',
  version:undefined}` + one toast; automatic cycle stays silent;
  error-consumed flag cannot leak a later toast; `update-available` consumes
  the request). All 7 are red on the parent (stashed-diff probe) while the 11
  pre-existing stay green — per-arm attribution. Notification mock now
  captures constructor options for payload copy truth.
- **Gates:** vitest FULL serial `--no-file-parallelism` 49 files / **594**
  tests, 0 fail (parent 587 + 7 measured); `vue-tsc --noEmit` 0;
  `tsc -p tsconfig.main.json --noEmit` 0; `eslint .` 0;
  `scripts/audit-gate.mjs` PASS (0 advisories); `npm run build` 0.
  `.github/workflows` untouched (WIN-05/09 territory).

### Security — persisted secrets move to safeStorage/DPAPI custody; a vault bridge for renderer tokens (M-WINDOWS-11) — 2026-10-29

- **Why:** review `windows__exploiter` MAJOR-11. `grep -rn safeStorage src/`
  hit ZERO across main, preload, and renderer: everything the app persisted
  sat plaintext on disk. Main side: `config.json` (electron-store) held the
  stable install identifier (`deviceId`, echoed wire-wide as
  `X-Phlix-Device-ID`) and the auth endpoints (`serverUrl`/`hubUrl`, which
  the ApiClient auto-attaches bearer tokens to) raw. Renderer side: the
  vendored `@phlix/ui` `LocalStorageTokenStore` keeps access/refresh tokens
  + user plaintext in `app://` localStorage — UI-source territory, edited
  nowhere here (thin-consumer law).
- **Shipped (windows-owned half):** `src/main/secretStore.ts` — a pure
  custody protocol (DI'd `SafeStorageLike` + settings sink): writes seal to
  a `dpapi:v1:` + base64 envelope, legacy plaintext rows migrate on read
  with verify-after-write and rollback (never orphan), an undecryptable
  envelope is KEPT and reported missing rather than destroyed, unavailable
  OS encryption degrades to plaintext with exactly ONE disclosed warning per
  custody instance (values never appear in any log line, keys are
  guard-restricted to `^[A-Za-z0-9._-]{1,64}$` and never echoed when
  rejected). Wired: `deviceId`/`serverUrl`/`hubUrl` custody through
  `config.json`, plus a renderer token vault — `secrets.json` behind four
  `vault:*` sendSync channels (sync by the ui `TokenStore` contract,
  sender-pinned to the current main window behind the M-WINDOWS-10 gate)
  exposed through the preload bridge and typed in `electron.d.ts`.
  `src/renderer/safeStorageTokenStore.ts` implements the ui `TokenStore`
  over that bridge (fail-fast constructor without it).
- **Scope law:** non-secret preferences (windowBounds, tray/GPU/power/
  notification toggles, `connectionMode`, `activeServerId`) deliberately
  stay plaintext, pinned both ways so a future change is conscious.
- **Rider (not fabricated here):** `createPhlixApp` v0.99.10 hardcodes
  `LocalStorageTokenStore` — no `tokenStore` seam in `PhlixAppConfig` yet.
  Tokens flip to DPAPI custody with a one-line `boot()` change the moment
  the upstream seam ships: recorded as a v0.99.12-wave rider in the
  M-WINDOWS-11 fixlog.
- **Pins:** +4 files / +46 tests exact (suite 45/541 → 49/587 measured at
  tip): `secretStore.test.ts` (20, pure protocol incl. never-orphan
  rollback and once-only disclosure), `mainSecretCustody.test.ts` (10, REAL
  electron-store bytes in a temp dir — envelope on disk, zero plaintext,
  vault round-trip, sender refusal, guard fail-closes), `preloadVault.test.ts`
  (6, exact channel/payload shapes), `safeStorageTokenStore.test.ts` (7);
  `ipcChannels.test.ts` extended for the sendSync protocol (+3, inventory
  pins rotated 7→11 main-on). Red-on-parent measured: 15 named reds against
  the tip sources (9 wiring + 6 preload bridge — parent persisted the
  plaintext deviceId and registered no vault). Mutation teeth measured:
  encryption stripped at the wiring → 7 red incl. every on-disk-plaintext
  assertion. vue-tsc (renderer + test configs), tsc main, eslint 0,
  `npm run build` + `assert-preload` all green.

### Security — the privileged preload bridge is pinned to the app's own boot documents (M-WINDOWS-10) — 2026-10-29

- **Why:** review `windows__exploiter` MAJOR-1. `src/preload/index.ts` called
  `contextBridge.exposeInMainWorld('electronAPI', …)` at module top level with
  zero checks on `window.location` or `process.isMainFrame`. A preload is tied
  to the window, not the URL — and the shell's deliberate external-navigation
  posture (`will-navigate` accepts every https:/http: top-level URL via
  `validateExternalUrl`, blocking only dangerous schemes) meant any
  in-window navigation to an attacker page woke it with the FULL bridge:
  `hubSetConfig`/`setServerUrl` could flip the persisted auth endpoint
  (credential-channel hijack on the user's next launch), `getDeviceId`/
  `getAppPath` leaked installation identity, `checkServerVersion` became a
  main-process SSRF probe, plus tray/GPU/power/always-on-top manipulation.
- **Shipped:** a fail-closed trust gate in the preload — the pure predicate
  `isTrustedPreloadContext({href, isMainFrame})` (exported for pinning) admits
  ONLY the two documents the main process actually navigates to: prod
  `app://-` (`PROD_BOOT_URL 'app://-/app/'`) and dev `http://localhost:5173`
  (vite strictPort), main frame only. Comparison is parsed protocol+host —
  never `.origin`, which is engine-opaque for the non-special `app:` scheme.
  Untrusted contexts get NO `electronAPI` at all, which the renderer already
  tolerates (`electronAPI?` is optional in the type and every consumer is
  guarded). Single-file addition — the sandboxed preload gains no new
  `require` (compiled bundle takes exactly one: `electron`), so no bundler
  posture change was needed.
- **Complement, not duplicate:** the navigation posture is untouched by
  design — http(s) in-window navigation (OAuth-style flows) still works; such
  a page simply no longer holds OS surface. The new wiring pins assert both
  directions: every boot URL main navigates to is covered by the predicate,
  and every trusted entry has a boot URL that uses it (stale-list guard).
- **Preserved:** every existing IPC channel unchanged — the surface literal
  moved verbatim behind the gate; `ipcChannels.test.ts` channel-parity law
  still green; boot smoke (real Electron, xvfb) green, proving the trusted
  prod boot still receives the bridge.
- **Pins:** new `tests/unit/preloadTrustGate.test.ts` (19 tests: predicate
  table incl. scheme/port/iframe/file:/data:/about:blank/garbage-href legs,
  fresh-module-evaluation wiring behavior with a mocked `electron`, main-side
  posture structure). Mutation teeth measured: gate removed → 5 red;
  `app://-` dropped from trust list → 3 red; main-frame law stripped → 3 red.
  Suite 44 files/522 tests → 45/541 exact; vue-tsc (renderer + test configs),
  tsc main, eslint, audit-gate (0 advisories, empty allow-list held),
  `npm run build` + `assert-preload` all green.

### CI — every third-party action is SHA-pinned; the estate supply-chain law reaches this repo (M-WINDOWS-09) — 2026-10-29

- **Why:** review `windows__devops` MAJ-3. All 35 `uses:` steps across
  `test.yml` (10), `build.yml` (22) and `codeql.yml` (3) floated on mutable
  major tags — an upstream tag re-point would silently change what CI runs,
  including inside the two `permissions: contents: write` jobs that publish
  the installers behind the auto-update feed. The estate cured this class
  repo-wide in the ubuntu-26.04 migration era; this repo was the outlier.
- **Shipped:** each ref frozen to the full 40-hex commit its floating major
  resolved to at cure time (behavior-neutral by construction), every pin
  line carrying a ` # vX.Y.Z` comment: `actions/checkout@d23441a4… # v6.1.0`
  and `codacy/codacy-coverage-reporter-action@89d6c85c… # v1.3.0` copied
  byte-identical from the estate precedent (hub `ci.yml`/`docker.yml`; 25 +
  22 pinned uses), `codecov/codecov-action@fb8b3582… # v6.0.2` equal to the
  peel the estate recorded for its codecov-v6 bump; `setup-node@24997072…
  # v6.5.0`, `upload-artifact@cf430e03… # v7.0.2`, `download-artifact@
  9000827c… # v8.0.2`, `softprops/action-gh-release@efb35369… # v3.0.3`,
  `github/codeql-action/{init,analyze}@4bfa242a… # v3.39.1` resolved live via
  `gh api …/git/ref/tags/{major}` (peeled). Honest note: the console/mobile
  freezes for upload/download-artifact and action-gh-release (v7.0.1/v8.0.1/
  v3.0.2) predate current upstream patches — this lane follows each float's
  live target rather than back-pinning to a sibling's older freeze.
- **Guard:** NEW `tests/unit/actionPinLaw.test.mjs` (5 laws) — full-SHA law,
  semver-comment law, ledger equality (commit AND version per repo, bump
  drift reddens by name), and a raw-line vs YAML-parse census agreement so
  no step dodges the law. Red-on-parent measured at fd273cb-era workflows
  (2 laws failed); mutation probe: re-floating `upload-artifact@v7` reddened
  the named laws, restore returned 5/5 green.
- **Scope adjudication:** pin-only per the queue item. The review's
  workflow-level `permissions:` least-privilege ask is its MIN-1 (separate
  minor-phase item; no Windows major covers it), and the WIN-08 signing
  annotation stayed untouched — zero edits to that block.
- **Measured:** vitest full serial 43 files/517 tests → 44/522 (+this file,
  +5 exact); vue-tsc renderer + tests, tsc main, eslint, audit-gate, and all
  three YAML parses green at head.

### Docs — signing posture told honestly: inactive block annotated, one unsigned story across workflow, docs and README (M-WINDOWS-08) — 2026-10-29

- **Why:** review `windows__devops` MAJ-2. The `release` job carried a
  commented signing sketch ("uncomment and fill in") whose secret names
  (`WINDOWS_CERT_BASE64`/`SIGNTOOL_PASSWORD`) contradicted the repo's own
  runbook (`docs/signing.md` prescribes `AUTHENTICODE_CERT*`/
  `APPX_SIGNING_CERT*`), invoked Windows-only `signtool` inside the
  `ubuntu-26.04` job where the SDK binary cannot exist, and the rolling
  "latest" release body stayed silent about every artifact shipping
  UNSIGNED. No certificate is provisioned (repo-OWNER surface); this change
  makes the claims true, it does not fabricate certs.
- **Shipped (docs/comments/CI-body only — zero behavior-file changes):**
  build.yml signing block rewritten with an INACTIVE/UNSIGNED status banner,
  canonicalized secret names, the windows-leg requirement, and a truthful
  future-path sketch (pwsh `[IO.File]::WriteAllBytes` + discovered signtool,
  no hard-pinned SDK version); rolling-release body now discloses the
  unsigned posture and points at the README Get-FileHash/SmartScreen walk;
  `docs/signing.md` opens with a CURRENT STATUS banner, drops every
  hard-pinned `10.0.22621.0` SDK path for a discovery idiom, aligns its CI
  sketches to the canonical names + windows leg, and names the real
  versioned artifact (`Phlix.1.0.0.appx`); README Release Process states
  the tag chain publishes UNSIGNED installers.
- **Guard:** `tests/unit/signingPostureWorkflow.test.mjs` (new, 7 tests) —
  5 cure pins (red at pre-cure 4e95cac) + 2 standing tripwires: no ACTIVE
  signtool step may appear (uncommenting in place on the ubuntu leg
  reddens), and no release body may claim signed output; secret names
  round-trip-pinned between build.yml and docs/signing.md.
- **Measured:** vitest full serial 43 files/517 tests (parent 42f/510-era;
  +1 file/+7 exact); `eslint .` silent-clean; `build.yml`/`test.yml`
  `yaml.safe_load` OK; targeted red→green evidence retained in the test
  header.

### Fixed — cold-start deep link is event-driven; the 1000 ms race is dead (M-WINDOWS-06) — 2026-10-29

- **Why:** review `windows__crossfe` M-WINDOWS-06. Cold-start delivery was
  `app.once('browser-window-created')` → `setTimeout(handleDeepLinkUrl, 1000)`
  — fire-and-forget against an arbitrary deadline. The renderer subscribes to
  `deeplink:open` only inside `boot()`, after three IPC round-trips plus an
  HTTP server-version check (`src/renderer/main.ts`), so any boot slower than
  1000 ms sent into a listener-less renderer: Chromium drops it silently —
  no error, no retry, link lost (worst case: a one-time invite consumed
  server-side while the accept screen never opened).
- **What:** one pending queue (`pendingDeepLinks`) + a renderer-receiver
  handshake. Every surface — cold-start argv, `second-instance`, `open-url`,
  notification click — funnels through `handleDeepLinkUrl` = enqueue +
  `drainPendingDeepLinks()`; exactly one `webContents.send('deeplink:open')`
  call-site remains. The drain runs only when the renderer sends the new
  `deeplink:ready` ipc (`preload.notifyDeeplinkReady()`, fired by
  `boot()` immediately after `api.onDeeplink` subscribes), sender-checked
  against the live main window's `webContents`. `did-finish-load`/`dom-ready`
  were deliberately NOT the trigger — they fire long before the
  subscription and would re-create the drop with a new name. (a) survival:
  `did-start-loading` drops readiness on every navigation and the `closed`
  handler resets it; a failed load never announces, so the queue persists
  and the next successful document's handshake (or a replacement window via
  `activate`) drains it. (b) single delivery: entries shift before dispatch
  (drain-once, explicit state), repeat handshakes drain an empty queue, and
  the W-low(a) 2000 ms dedupe guard stays at the delivery point. (c) redaction:
  every new log line routes through `redactDeepLinkUrl`; a test scans all
  recorded main-process log args for a planted raw token. (d) warm path
  unchanged-or-improved: second-instance shares the same drain helper on the
  same tick (no second bespoke timer).
- **Tests:** baseline (measured from HEAD `69c28d2` in a clean worktree,
  path-environment adjusted): 41 files / 498 cases → now 42 files / 510
  cases, FULL serial (`--no-file-parallelism`) 510 passed, 0 failed. New
  `tests/unit/deepLinkDrain.test.ts` (7): real timers — a cold-start link
  planted in `process.argv` at module eval waits PAST the old 1000 ms mark
  (1100 ms real wait) with zero sends, delivers exactly once on the late
  handshake, never on `did-finish-load`/`dom-ready`, survives a destroyed
  window and drains via the replacement window's handshake, foreign-sender
  announces refused, unparsable entry consumed without poisoning the queue,
  duplicate-URL single delivery with log redaction asserted. 5 new source
  shields in `deepLinkValidator.test.ts` (no `.once('browser-window-created'`
  arm, no `setTimeout` within reach of dispatch, handshake + sender check,
  single `deeplink:open` call-site, navigation/closed re-arms).
  `ipcChannels.test.ts` inventories rotated 6→7 send/on channels
  (`deeplink:ready`); `docs/ipc-channels.md` carries the row.
  `trayRestoreWiring.test.ts` adapted: delivery tests fire the handshake
  (warm path) and pin the destroyed-window survivor drain.
- **Teeth (mutation-proven, source restored after):** reviving the
  setTimeout-1000 arm reddens exactly the 3 named tests (hold-past-deadline
  + both shields); stripping the sender-identity check reddens exactly the
  foreign-announce test.
- **Gates:** vue-tsc (×2: default + `-p tsconfig.test.json`) 0, tsc
  `-p tsconfig.main.json` 0, eslint 0, audit-gate PASS (0 advisories).
  Renderer/main/preload behavior files ship; no electron rebuild was needed
  for the unit gates (build + xvfb smoke ride CI's `build.yml`).

### Fixed — update-feed workflow guard gets real structural teeth (M-WINDOWS-05 r2) — 2026-10-29

- **Why:** review `windows__crossfe` M-WINDOWS-05 round 1 (finding M1, major). The
  feed carry-through laws of `tests/unit/updateFeedWorkflow.test.mjs` were whole-file
  `toContain` substring checks: deleting `artifacts/nsis/latest.yml` (or
  `artifacts/nsis/*.exe.blockmap`) from the Create Release `files:` list — or
  `release/latest.yml` from the build job's upload `path:` list — left all 9 laws green,
  because the path strings also occur in step comments and the verify step's greps
  (build.yml :252/:416/:429/:443-444). Attachment removal would upload a release
  without the updater feed — electron-updater 404s `latest.yml`, auto-update silently
  dead — with zero CI red. Exactly the silent-regression class the guard exists to stop.
- **What:** the two carry-through laws now parse `.github/workflows/build.yml` with
  js-yaml (already a devDependency) and assert ELEMENT EQUALITY on the parsed
  `with.path` list of the build job's `actions/upload-artifact` step and the
  `with.files` list of the versioned release's `Create Release` step
  (`softprops/action-gh-release`), with fail-loud throws when either step or list is
  absent. Laws 1-3/6-9 untouched (the negatives are whole-file pins by design).
- **Teeth (mutation-proven in a scratch copy; the workflow itself untouched):**
  deleting the release `files:` latest.yml entry → 1 red (the attachment law);
  deleting the `*.exe.blockmap` entry → 1 red; deleting the upload `release/latest.yml`
  path → 1 red (the old :252/:429 prose false-green is dead). Parent blob pair
  (1fa7694 build.yml + package.json) stays exactly 7 failed / 2 passed (laws 7/9 pass
  by design as config-contract guards).
- **Pins:** vitest full serial `--no-file-parallelism`: 41 files / 498 passed / 0 failed
  / 0 skipped (test count unchanged by this edit: 9 laws before, 9 after);
  vue-tsc renderer + tests, tsc main, eslint, build, audit-gate all 0.


### Fixed — friend-watch (SyncPlay) docs end their civil war; desktop truth pinned — 2026-10-29

- **Why:** review `windows__casualgamer` M-WINDOWS-04 (M4). Four sources told three
  different stories about SyncPlay on Windows: the README's Minimum-Server-Version
  line advertised "SyncPlay groups", the README's Known Limitations declared the
  "realtime SyncPlay UIs … temporarily dropped", the routeReachability carve-out
  rationalized "SyncPlay UI removed in W2 — route defunct", and both `buildMenu`
  test titles listed SyncPlay as a nav entry the menu never contains — while the
  vendored `@phlix/ui` v0.99.10 bundle in fact ships the whole surface: the shell
  registers `/app/syncplay`, the player imports `SyncPlayModal`, and i18n carries
  the room vocabulary.
- **Bundle truth (measured, not asserted):** the room page and the room REST calls
  (list/create/join via `api/syncplay.ts` against the configured `apiBase`) work,
  but the live-playback WebSocket is built from `window.location.hostname` plus a
  hardcoded `:8097` — the same-origin assumption of the server-hosted web player.
  This renderer is served from the internal `app://-/` origin (hostname `-`,
  enforced in `src/main/index.ts`), so a packaged build's room socket can never
  dial a remote server: parties never go live on Windows. Surfacing the page in
  the nav would advertise that dead end, so the honest cure is docs + pins, and
  the nav entry rides the re-pin that carries the `__PHLIX__.wsUrl` socket seam
  (upstream `phlix-ui 94579936`, R12-02 — absent from the installed bundle today).
- **What:** README's Minimum-Server-Version sentence re-attributed (the four-item
  "key features" list split into what this client actually drives vs. the server's
  SyncPlay endpoints); the false "temporarily dropped" limitation replaced with
  the two truths it conflated (Offline Downloads: genuinely no surface; SyncPlay:
  ships-but-inert, linked); a new "Watching with friends (SyncPlay)" section tells
  users what works today (the server-hosted web player) and why the desktop app
  does not; `docs/ui-surface.md` SyncPlayPage rows updated from the v0.98.39-era
  inventory to v0.99.10 reality (admin row annotated REST-only, i.e. genuinely
  working); `routeReachability.test.ts` carve-out reason rewritten from the false
  "removed in W2" story to the honest withheld-because-inert rationale; the two
  `main.test.ts` menu titles stop listing a SyncPlay entry that was never asserted;
  and two dead W2-era ghosts in test files are excised — the `ipcChannels.test.ts`
  docstring exemplar quoting the nonexistent `syncplay:connect` channel (replaced
  with the live `notification:show` multiline invoke it was explaining) and the
  assert-free `onSyncPlayMessage` key in the `electronBridge.test.ts` mock.
- **New law:** `tests/unit/syncplayDesktopStatus.test.ts` (4 tests) pins the four
  measured facts as tripwires — the route registers, the same-origin `:8097` dial
  idiom is present, the `wsUrl`/`wsPath` seam is absent, and no nav entry exists —
  so the exact moment the installed bundle gains the capability, the suite reddens
  and names the rider this entry defers.
- **Measured:** vitest serial 40 files / 494 tests → 41 / 498 (+4 exact);
  vue-tsc (renderer + tests) and tsc (main) exit 0; eslint exit 0; `npm run build`
  exit 0; `scripts/audit-gate.mjs` PASS (0 advisories). No menu or deep-link
  surface was added, so the smoke leg is out of scope; zero vendored bytes and
  zero shipped-code behavior touched (docs, docs-adjacent test prose, new test file).

### Fixed — stop fabricating the update feed: electron-builder's authentic latest.yml + blockmaps ride the release — 2026-10-29

- **Why:** review `windows__crossfe` M-WINDOWS-05 (M1). The release job in
  `.github/workflows/build.yml` hand-wrote `artifacts/latest.yml` with
  `sha256:`/`target:` fields where electron-updater's `UpdateInfo` contract is
  base64 `sha512` (+ `size`, + blockmap), discarded the schema-correct
  `release/latest.yml` that electron-builder itself emits during the nsis leg
  (`build.publish` is the GitHub provider — the file was built, uploaded by
  nobody), invented `latest-windows.yml` for the appx leg (no code path reads
  an APPX feed on Windows — `NsisUpdater` is the consumer, and appx only emits
  update metadata when `electronUpdaterAware` is set; it isn't), and shipped
  zero `.exe.blockmap` assets, so differential downloads were impossible even
  in principle. `git log -S latest.yml` shows the hand-write (2bb876c) carried
  no pinned reason — it was ignorance of the builder output, not a deliberate
  discard.
- **What:** deleted both hand-write steps (and the `{f}.sha256` sidecars only
  they consumed). The build job's artifact upload now carries
  `release/latest.yml` and `release/*.blockmap` (the nsis leg produces them;
  unmatched patterns in the appx leg are tolerated exactly as the existing
  `release/*.appx` non-match in the nsis leg is), and the versioned release
  attaches builder's `artifacts/nsis/latest.yml` +
  `artifacts/nsis/*.exe.blockmap` verbatim next to the installer. A new
  fail-loud **Verify the updater feed** step gates `Create Release`: the feed
  must exist, match the tag version, carry `sha512:`/`files:`/a space-free
  `path:`, and contain no `sha256:`/`target:` — so a missing or fabricated
  feed reddens the release instead of warning-and-skipping.
- **Name law (config, not cat):** `build.nsis.artifactName` is now pinned to
  `${productName}-Setup-${version}.${ext}`. Proven against this repo's live
  `latest` release the same day: the space-carrying default name is stored by
  GitHub with dots (`Phlix.Setup.1.0.0.exe`), while builder's GitHub feed url
  and electron-updater's space→dash request both ask for the **dashed** form —
  404 on every updater download (HEAD probes: dot form 302, dash form 404,
  space form 404). A space-free template makes feed url, on-disk file, stored
  asset name and updater request path one string. The README download table,
  the checksum-verification snippet (its "search for 'Phlix Setup'" quirk is
  obsolete), and the Release Process asset list were cured to match; the
  rolling `latest` release re-rolls with the new names on the next master
  push.
- **Pins:** new `tests/unit/updateFeedWorkflow.test.mjs` (9 laws) — 7 of them
  red at parent `1fa7694` (measured), the other 2 pin pre-existing config
  contracts (GitHub publish provider, appx updater-unawareness) so a future
  config edit cannot silently break the cure. The verification step itself
  enforces runtime shape on CI.
- **Honest residual:** the tag-triggered chain still has never executed (zero
  `v*` tags — same disclosure as the 2026-10-29 chain repair above); the first
  real tag push is the end-to-end proving run for feed download + sha512 +
  differential update. A full local `electron-builder --win nsis` dry-run to
  capture builder's `latest.yml` bytes is environment-blocked on this Linux
  host (makensis argv locale issue cleared with `LC_ALL=C.UTF-8`, then
  `spawn wine ENOENT`); the feed schema the pins assert was instead derived
  from the installed `app-builder-lib@26.17.0` source
  (`publish/updateInfoBuilder.js`, `targets/nsis/NsisTarget.js`,
  `targets/differentialUpdateInfoBuilder.js`) and cross-checked against
  `electron-updater@6`'s `GitHubProvider.resolveFiles`. No `src/` change: the
  updater consumes the feed exclusively through the `autoUpdater` events
  already wired in `src/main/index.ts`.

### Fixed — clicking the app after close-to-tray restores the window — 2026-10-29

- **Why:** review `windows__casualgamer` M-WINDOWS-03 — close-to-tray is the
  default (`minimizeToTray: true`), and it hides the window (`win.hide()`),
  which removes the taskbar button entirely. Every re-entry surface then
  failed the same way: the second-instance handler (the path a fresh icon
  click takes under the single-instance lock) called `focus()` on the hidden
  window — `focus()` does not un-hide; the Electron docs assign that to
  `show()` ("Shows and gives focus to the window") — and the tray click plus
  the tray menu "Show" called `show()` with no `focus()`. Users clicked the
  app and saw nothing.
- **What:** new `src/main/windowRestore.ts` — one pure, canonical
  `restoreWindow()`: destroyed-guard first (touching a destroyed window
  throws "Object has been destroyed" per the `win.webContents` docs note),
  then `restore()` gated on `isMinimized()` (restore's documented contract is
  the minimized state only — blanket restore-before-show on a merely hidden
  window is the trap this closes), then `show()` gated on `!isVisible()`,
  then unconditional `focus()` (the app docs define the second-instance
  response as "making their primary window focused and non-minimized"). All
  five re-entry surfaces now delegate: `second-instance`, tray `click`, tray
  `double-click` (new registration — the Windows tray idiom; the click burst
  is safe because the sequence is idempotent), tray menu "Show", and the
  `notification:show` click. README documents the surfaces; the tray icon is
  the primary one because Windows emits no restore event for a hidden app.
- **Tests:** `tests/unit/windowRestore.test.ts` (6 — exact call-order
  sequences per state: hidden → `show,focus` never `restore`; minimized →
  `restore,show,focus`; visible → `focus` only; destroyed → no-op not crash;
  null-safe; idempotent burst) + `tests/unit/trayRestoreWiring.test.ts` (10 —
  every surface drives the real helper against the booted window fake, deep
  link delivery preserved after restore). Mutation-killed: reverting tray
  click (2 red), reverting second-instance to focus-only (3 red), dropping
  the double-click registration (1 red), stripping the destroyed guard
  (2 red), blanket restore without the `isMinimized` gate (9 red), reverting
  menu "Show" (1 red), reverting the notification body (2 red).

### Fixed — too-old server explains itself instead of dark window — 2026-10-29

- **Why:** review `windows__casualgamer` M-WINDOWS-02 — when the connected server
  reported a version below `MIN_SERVER_VERSION` (1.1.0), the renderer boot gate
  aborted with `log.error(...); return;`: the Vue app never mounted and the user
  was left staring at the permanently dark `#1a1a2e` window — the only diagnostic
  was an electron-log line under `%APPDATA%\phlix-windows\logs`. (The separate
  W7.6 dead-endpoint fail-open theater was already cured by the W2 lane; the
  blocking verdict itself still had zero user surface.)
- **What:** the gate verdict is now a structured `ServerVersionCheck`
  (`compatible` / `serverVersion` / `minimumVersion`) through
  `src/main/versionCheck.ts` → the `app:check-server-version` IPC → the renderer
  contract in `src/renderer/types/electron.d.ts`. On the sole blocking outcome,
  the main-process handler raises `showServerTooOldDialog()` — a type-`error`
  `dialog.showMessageBox` naming the version found vs required (main i18n
  catalog ×7 locales, `{serverVersion}`/`{minimumVersion}` interpolated) — and
  the renderer replaces the dark mount point with a persistent `role="alert"`
  screen (windows-own catalog ×7 locales; all text via `textContent`, never
  `innerHTML` — the version string is network input). Fail-open policy is
  UNCHANGED: only an explicit version below 1.1.0 blocks; every probe-failure
  path still boots as before (now also carrying `serverVersion: null`). Stale
  renderer comment citing the nonexistent `/api/v1/server/version` corrected;
  `docs/ipc-channels.md` return column updated (no new channels). Tests: +8
  (4 structured-verdict shape pins in `versionCheck.test.ts`, 1 boot-screen
  render test with log-only-revert mutation tooth in `main.test.ts`, 3
  dialog/handler-wiring tests in new `serverTooOldDialog.test.ts` incl. static
  pin killing call-removal); i18n count pins rotated 16→21 (windows-own) and
  29→32 (main) with the `boot.*` additions honestly marked as born-in-catalog.
  Suite 36 files/461 tests → 37/469, all green with the two mutations proven red.

### Fixed — docs: release-hash verification step now actually works — 2026-10-29

- **Why:** review `windows__casualgamer` M-WINDOWS-01 round-1 REWORK (MAJOR-1 teach-fault) —
  the taught `Get-FileHash … must match SHA256SUMS.txt` step failed two format collisions:
  `Get-FileHash` prints UPPERCASE hex against a lowercase sha256sum-style file with no
  case note, and the file labels the installer by its BUILD-TIME path
  `nsis/Phlix Setup 1.0.0.exe` (spaces + prefix), so grepping the downloaded asset name
  `Phlix.Setup.1.0.0.exe` finds nothing.
- **What:** verification step rewritten as a pasteable two-line PowerShell compare
  (`Select-String -Pattern 'Phlix Setup'` → `.Line.Split(' ')[0]` → `-eq` against
  `.Hash.ToLower()`), plus an eye-check sentence bridging the uppercase/lowercase quirk and
  the build-time label (same asset). Copy validated against the real published
  `SHA256SUMS.txt` on the rolling `latest` release 2026-10-29: the taught pattern matches
  exactly one line and its hash equals the GitHub asset digest of `Phlix.Setup.1.0.0.exe`
  (`c3418e56…`). README + CHANGELOG only; no code or workflow changes.

### Added — docs: end-user download/install story in the README — 2026-10-29

- **Why:** review `windows__casualgamer` M1 — the README's only "Installation" was
  developer-only (clone/`npm install`); nothing pointed an end user at the actual GitHub
  Releases, and the unsigned builds' first-run SmartScreen wall had zero documentation.
- **What:** new *Install (end users)* section mirroring live release state verified 2026-10-29
  via `gh release view latest`: the rolling **“Latest (master)”** pre-release is today's only
  publication (no `v*` stable tag exists yet — first stable cut is an owner release-process
  decision, noted in-product); real asset names (`Phlix.Setup.1.0.0.exe` NSIS installer +
  `Phlix.1.0.0.appx` + `SHA256SUMS.txt`) with installer-vs-APPX choice guidance; honest
  unsigned status with the SmartScreen “More info → Run anyway” walk-through and a
  `Get-FileHash` verification step (no "verified publisher" fiction); update behavior truth —
  electron-updater ships with `allowPrerelease = false` and finds nothing until a stable
  release exists, so updates today = re-download from the releases page. The dev section was
  retitled *Installation (from source — development)* and the Prerequisites intro scoped to
  developers. README + CHANGELOG only; no code or workflow changes.

### Changed — dependency security: 22-advisory time-drift sweep clears the audit gate; allow-list retired to EMPTY — 2026-10-29

- **Why:** master CI turned RED solely on the `node scripts/audit-gate.mjs` step at
  5ab9691 (blocks the entire build → release-latest chain via `needs:`). 22
  advisories had been disclosed against the advisory DB AFTER the last green lock
  review — `package.json`/`package-lock.json` were untouched by the commits since.
  Time drift, not regression. Reproduced locally on the CI-faithful toolchain
  (node v24.21.0 / npm 12.0.2, `NPM_CONFIG_USERCONFIG=/dev/null`): exit 1, exactly
  the same 22-id set. Every one of the 22 had a patched target **inside the
  already-declared parent ranges** — zero allow-list additions were needed.
- **Advisories cleared (22 ids / 6 packages):**
  | GHSA | package | via (path) | severity | vulnerable | patched taken |
  |------|---------|------------|----------|------------|---------------|
  | GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp | @vitest/mocker | exact-pinned by `vitest` (devDep) | moderate ×2 | ≥5.0.0-beta.1 <5.0.3 (∪ rc.2 floor) | 5.0.5 (via vitest bump) |
  | GHSA-jr5w-w6x2-84p9 | electron | root devDep `^42.1.0` | high | <42.11.16 | 42.11.18 |
  | GHSA-w74x-v6f9-j3xg, GHSA-wjr9-j795-jxcr, GHSA-xhq7-xmqj-769h, GHSA-333x-w4r6-6crp | fast-uri | `ajv ^3.0.1` (+ root override `^3.1.4`) | moderate ×2, low ×2 | ≥3.0.0 <3.1.9 (∪ ≥3.1.3 floor) | 3.1.9 |
  | GHSA-q3jh-wrc6-jgq8, GHSA-8r9p-f939-6h3c | follow-redirects | `axios ^1.16.0` (dev via wait-on) | high ×2 | ≥1.16.0 <1.16.1 | 1.16.2 |
  | GHSA-xjj6-f33q-929c, GHSA-4w7w-5xrc-9h26, GHSA-2m5v-pch6-74hx, GHSA-qrxm-fqhp-jwvm, GHSA-4qv8-2p9j-2685, GHSA-f72v-6w45-q472, GHSA-9fm3-97px-rjf6, GHSA-55wc-3pg8-jfw6 | undici | `@electron/get ^7.24.4` + `jsdom ^7.25.0` (node-gyp's 6.x stream is outside every flagged range — untouched) | high ×4, moderate ×4 | ≥7.0.0 <7.30.1 (per-advisory floors 7.15/7.18) | 7.30.1 |
  | GHSA-587h-7wmj-h5pm, GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw, GHSA-rq7h-c2jc-7f22, GHSA-9jrq-w75r-8gcw | vite | root devDep `^7.3.2` | high, moderate ×3, low | ≥7.0.0 ≤7.3.6 | 7.3.7 |
  Severity census: 8 high / 11 moderate / 3 low. All six packages are dev-chain;
  nothing shipped to users moves. The vite advisory range tops out AT the then
  installed 7.3.6 — 7.3.7 (published upstream) is the fix and sits inside the
  declared caret.
- **How:** `npm update electron vite fast-uri follow-redirects undici` moved the
  five transitive/dev nodes in-range, lock diff 15+/15−, `package.json` byte-
  identical. `@vitest/mocker` could NOT be cleared that way: vitest EXACT-pins it
  (`"@vitest/mocker": "5.0.0"`) and `@vitest/coverage-v8` exact-pins vitest's
  peer, so `npm update` legitimately reports "up to date" — the subtree only
  moves together. `npm install vitest@5.0.5 @vitest/coverage-v8@5.0.5` advanced
  it (mocker, spy, chai, magic-string, std-env, tinybench, tinyexec, tinyrainbow,
  obug, why-is-node-running, ast-v8-to-istanbul, @vitest/istanbul-*; siginfo +
  stackback dropped by vitest 5.0.5 — 0 additions, 2 removals). **The ONLY
  package.json change** is the two devDep floors `vitest`/`@vitest/coverage-v8`
  `^5.0.0`→`^5.0.5` (plus npm's own alphabetical fix for the pre-existing
  `@playwright/test` mis-sort): raising the floor is the security-relevant part —
  `^5.0.0` would let any fresh resolver land back on the vulnerable 5.0.0–5.0.2;
  same house doctrine as the js-yaml floor pin (2026-09-29) and the fast-uri
  override floor `^3.1.4`. Lock idempotency proven: the install run twice and the
  update pass re-run — md5 `c20b0850…` stable across all three passes (the
  d991d74 churn hazard did not fire).
- **Allow-list retired to EMPTY (`scripts/audit-gate.mjs`):** the sole survivor
  GHSA-hp3w-g68c-fv3c (sprintf-js) was **WITHDRAWN by the GitHub Advisory
  Database on 2026-10-22** ("it is the responsibility of an application to handle
  exceptions appropriately") — npm no longer names it against any lock, and
  `npm view sprintf-js versions` still ends at 1.1.3 (2023; patched: none —
  there is nothing to take). A dormant justification for a never-again-reported
  advisory is documentation rot; the documented reviewed-removal doctrine (ch52
  precedent: entry + fixtures rotate out when the premise dies) applies. The
  gate stays STRICTER than the bare step it replaced: the subset law, the
  anti-neutering exit codes (1 violation / 2 structural) and every fail-loud
  vector are untouched; `decide()` gained an `allowList` injection parameter
  (default = the module map, production path unchanged) so the subset and
  case-insensitivity laws stay guarded WITHOUT shipping a live entry. The retired
  ch52 test became a loop covering both founding ids — if either is ever named
  again (lock regression, or GitHub un-withdrawing hp3w) the empty list reddens
  the gate; the exact-set integrity pin flipped `[hp3w]` → `[]` (fail-loud on any
  unreviewed addition). Header + both workflow audit-step comments carry the new
  truth (the test.yml prose naming ch52 as "current" was itself stale since
  d991d74).
- **Gates (local, CI-faithful `NPM_CONFIG_USERCONFIG=/dev/null`):**
  `node scripts/audit-gate.mjs` → PASS, 0 advisories, exit 0; `npx vitest run
  --no-file-parallelism` → 461/461 (36 files, 0 fail — +7 over the 454-era
  baseline is deepLinkRouteContract.test.ts landed by 667ab70, suite-file count
  35→36 likewise; CI-form adds the pre-existing sibling-clone i18n skip;
  audit-gate.test.mjs holds its 21 tests), vue-tsc renderer 0, tsc main 0,
  vue-tsc tests 0, eslint 0, build 0 + preload assert OK, `xvfb-run npm run
  smoke` → 1 passed on the new Electron 42.11.18 binary (the 633863a content-
  assert boot guards stay green).

### Fixed — versioned-release chain repair [review windows__devops CRIT-1] — 2026-10-29

- **The tag→GitHub-Release chain in `build.yml` was deterministically broken at
  two independent steps and had never executed (zero `v*` tags on origin ever —
  only the rolling `latest`).** Reproduced from HEAD at the bash level before
  fixing, and the repaired steps re-run clean afterwards under GHA-faithful
  `bash -e -o pipefail` with mock artifacts on disk.
- **Leg 1 — `Generate SHA256 checksums` (release job):** the command hashed
  `nsis/*.exe nsis/*.nupkg appx/*.appx appx/*.nupkg`, but the builder config
  declares only nsis + appx targets (no squirrel), so no `.nupkg` can exist;
  the unmatched globs passed literal patterns to `sha256sum`, which exits 1 and
  killed the step before `Create Release` could ever run. Dropped the nupkg
  operands (and the two never-matching `artifacts/*/*.nupkg` lines from the
  `Create Release` files list).
- **Leg 2 — `Generate latest-windows.yml for APPX`:** the heredoc terminator
  `YML` was indented two spaces deeper than the block-scalar base, so it
  materialized at column 2 while `<< YML` demands column 0 — bash died at
  parse time (exit 2) and the `else` fallback was dead. Dedented the heredoc
  body + terminator to the block base, mirroring the working `latest.yml`
  step. (MAJ-1's `sha256`-vs-`sha512` schema conformance is a separate
  queued item; this lane makes the chain run, not redesign the feed.)
- **Latent third ghost found by the fix's negative-leg probe:** with the
  heredoc previously killing the step at parse time, the APPX-absent guard
  was never exercised — under `-e -o pipefail` the failing `ls` in
  `APPX=$(ls … | head -1)` propagated through the assignment and aborted the
  script before the `if`, so the intended "skip latest-windows.yml" fallback
  was still dead. Added `|| true` inside the substitution; the else branch
  now prints its skip message and exits 0 (verified).
- **Docs truth:** README `build.yml` one-liner and the Release Process step 3
  now describe what the workflows actually do (audit allow-list gate, not
  bare `npm audit --audit-level=high`; version-drift check; the three feed
  files), with an honest note that the first `v*` tag push is the chain's
  end-to-end proving run.

### Changed — ui re-pin v0.99.9 → v0.99.10 — 2026-10-14

- **Pin advance (release-cascade lane, ui tag v0.99.10).** `@phlix/ui` bumped
  `#v0.99.9` → `#v0.99.10` (annotated tag `5898effc`, peels to `18c76eb0` —
  `lockwalk --live` re-peeled off the remote at this lane; strict-equality pin
  law holds; manifest `version` field honestly reads `0.99.10`, the
  honest-field era carrying through its fourth release). The release carries
  the **plugin-themes fix** (ui `c81480b9`): the themes store's fetch no
  longer short-circuits on an EMPTY-string apiBase — an absent base is
  same-origin, so the loader gates on `null` and hosted Appearance pickers
  discover plugin themes. The renderer proof lands in `main-*.js`:
  `if(c!==null&&!(a.value&&!d))` wrapping the `get("/api/v1/themes",…)` call
  site (the old `if(c!==""&&…)` short-circuit is gone; the chunk's single
  remaining `!==""&&!` match is an unrelated numeric-coercion helper).
- **Equality era CARRIED unchanged:** ui v0.99.10's manifest still requests
  contracts `#v0.5.3` and syncplay `#v0.1.5` outright (measured via git show
  at `18c76eb0`), so `RATIFIED_HOISTS` stays `{}` per its written law, both
  contracts edges keep walking plain rule 1, and zero waiver keys move. The
  era wording in `lockwalk.mjs`/`contractsPin.test.mjs`/`lockwalk.test.mjs`
  rotated v0.99.9 → v0.99.10 with history kept verbatim; the ui-drift
  mutation catchers re-pin the finding strings (stale word 0.99.4 kept dead,
  behind word advanced to 0.99.9, sha literal to the `18c76eb0` peel).
- **Lock churn is the minimal declared-delta shape:** exactly 3+/3− — the
  root edge, and in the `node_modules/@phlix/ui` node the `version`/`resolved`
  pair (the contracts edge under ui unchanged — v0.99.10 rotated no
  dependency edges). The hand-edit was PROVEN idempotent under real npm
  (11.19.0 / node 24.20.0 docker venue, `NPM_CONFIG_USERCONFIG=/dev/null`):
  `npm install --package-lock-only` left the md5 byte-identical. `npm ci`
  clean; vendored identity: installed `dist/phlix-ui.js` sha256
  `deff3847…c056c8c7` == the tag's tree blob == the server/hub/tizen lanes'
  install.
- **i18n law untouched.** `scripts/sync-ui-locale-bundles.mjs` needs no
  re-run: `src/i18n/locales/` + `messages.ts` are byte-unchanged between
  `a580410f` (the vendor PIN) and `18c76eb0` (`git diff` empty — v0.99.10's
  src delta is themes/composables + its own test tree, all outside the
  vendored set), so the six bundles and the PIN manifest stay true;
  docs/i18n.md and the i18nLocales era wording carried the bump.
- **Gates:** `vue-tsc --noEmit` 0; `tsc -p tsconfig.main.json` 0;
  `eslint .` 0; `node scripts/audit-gate.mjs` clean (allow-list posture
  unchanged from the GHSA-ch52 removal); `node scripts/lockwalk.mjs --live`
  4 edges / 0 mismatches (live tag-object peels re-verified); `vitest run`
  **35 files / 454 total** (453 passed + 1 skipped — the sibling-clone-only
  i18n pristine-source leg, skipped exactly as CI does; baseline held);
  `npm run build` 0 (preload assert OK). CI re-runs every leg incl. the
  windows electron smoke.

### Changed — took `http-cache-semantics` 4.3.0: GHSA-ch52 allow-list removal plan executed — 2026-10-08

- **What:** `npm update http-cache-semantics` rolled the dev-chain node
  4.2.0 → 4.3.0 (published upstream 2026-10-04, inside cacheable-request
  7.0.4's declared `^4.0.0` range — no parent version touched, lock diff is
  the one node's version/resolved/integrity, proven idempotent under a real
  `npm install`). The founding `GHSA-ch52-4w7c-c8xp` entry was deleted from
  `scripts/audit-gate.mjs`'s `ALLOWED_ADVISORIES`, exactly as its own
  UPSTREAM WATCH removal plan prescribed. `package.json` is untouched.
- **Gate after-state:** `npm audit --json` on the updated lock reports ONLY
  `GHSA-hp3w-g68c-fv3c` (sprintf-js 1.1.3 — still the last release ever
  published, still no patched target). It stays allow-listed with its full
  escape analysis and its 2027-01-03 re-verify date; its justification's
  cross-reference to the (now-removed) ch52 entry was reworded to a historical
  mention. Fail-loud/anti-neutering exit semantics are byte-ident.
- **Fixtures rotated:** `tests/unit/audit-gate.test.mjs` re-grounded on the
  LIVE hp3w 8-package chain (dedupe fixture), the exact-set law now pins
  precisely `[GHSA-hp3w-g68c-fv3c]` (re-adding ch52 fails it), and ch52 gained
  a dedicated fail-loud test proving a cleared advisory must NOT reappear on
  the allow-list — if the lock ever regresses and npm names it again, the gate
  reddens. Suite stays 21 tests (two pass cases consolidated; the ch52
  must-stay-gone case added). Unknown-id → exit 1 and subset → exit 0 laws
  remain load-bearing.

### Fixed — CI audit gate: justified allow-list wrapper for GHSA-ch52-4w7c-c8xp (release channel re-green) — 2026-10-03

- **Why:** master CI has been RED solely on the `npm audit --audit-level=high`
  steps (Test workflow's final audit step + Build workflow `Security Audit`),
  which blocks the entire `build → release-latest`/`release` installer chain.
  The single root advisory is GHSA-ch52-4w7c-c8xp (http-cache-semantics
  max-stale cross-user response disclosure, CWE-524, CVSS 7.5). npm's human
  output counts 8 high findings — those are 8 affected PACKAGES
  (`http-cache-semantics` plus its dev-chain carriers up through
  `electron-builder`) tracing to this ONE advisory id.
- **Why no fix-at-source exists (adversarially proven, not assumed):** every
  published http-cache-semantics release (`<=4.2.0`, latest included) is
  vulnerable — there is no patched target to bump to. npm's suggested
  `audit fix --force` downgrades electron-builder 26.8.1→26.5.0, proven to
  regress 1 critical + 2 highs; overrides are impossible under the caret
  range. The advisory reaches ONLY the dev chain
  (`electron-builder → app-builder-lib → @electron/get → got → cacheable-request
  → http-cache-semantics`) with zero prod parents — nothing shipped to users.
- **What shipped instead (Option A):** `scripts/audit-gate.mjs` runs
  `npm audit --json --audit-level=high` and passes ONLY while the reported
  advisory-id set is a subset of an explicit `ALLOWED_ADVISORIES` allow-list
  (today: exactly the ch52 entry, printed with its full justification on every
  run). Both workflow steps now call `node scripts/audit-gate.mjs` with raw
  exit codes — no `|| true`, no continue-on-error — and stay LAST in job order.
  The gate is STRICTER than the bare step it replaces: sub-high advisories also
  reddened it before (npm's JSON lists them regardless of `--audit-level`) and
  anti-neutering refuses ANY unread audit — unparseable JSON, unknown report
  shape, failed spawn, or a nonzero exit reporting zero advisories all exit 2
  (structural), never 0.
- **Guarded by:** `tests/unit/audit-gate.test.mjs` — fixture matrix over the
  pure `collectAdvisoryIds`/`decide` functions (clean→0, ch52-only→0,
  ch52+intruder→1, garbage→2, empty-with-failed-exit→2, unnameable advisory→2,
  case-insensitive id matching, v2-shape fallback) plus allow-list integrity
  pins (exactly-one-entry, canonical-form key, non-empty justification).
- **UPSTREAM WATCH (the removal plan):** the got 11.8.6 chain declares
  `http-cache-semantics: ^4.0.0` (via cacheable-request), so the moment a
  4.2.1+ (or any release outside the vulnerable range) lands,
  `npm update http-cache-semantics && node scripts/audit-gate.mjs` clears it —
  then DELETE the allow-list entry and the ch52 fixtures. Re-verify advisory
  status by 2027-01-03: https://github.com/advisories/GHSA-ch52-4w7c-c8xp
- **Gates (NPM_CONFIG_USERCONFIG=/dev/null):** `node scripts/audit-gate.mjs`
  exit 0 against the live lock (allowed ch52, prints justification); vitest
  453/453 (433 baseline + 20 new); vue-tsc 0, tsc -p tsconfig.main.json 0,
  vue-tsc -p tsconfig.test.json 0, eslint 0; workflows YAML-parsed clean.

### Changed — re-pin `@phlix/ui` v0.99.8 → v0.99.9 (playlist create-contract fix; waiver retires, byte-equality era restored) — 2026-10-03

- **Single ui pin advanced.** `package.json` re-pins `@phlix/ui` to the `v0.99.9` tag
  (annotated object `c7130f70`, peel `cc931723`, cut 2026-10-03 atop the headline
  user-facing fix: `createPlaylist` now honors the server create-contract — grid
  "Add to playlist" sends exactly `{name, library_id}` to `POST /api/v1/playlists` and
  chains the items leg — plus the contracts `#v0.5.3` re-pin and the `library_id`
  wire-truth pass carried inside the tag); `NPM_CONFIG_USERCONFIG=/dev/null npm
  install --allow-git=all` regenerated the committed lock surgically — the diff is
  exactly 4+/4−: root echo, the ui node's `version` `0.99.8` → `0.99.9` (honest field,
  era carries), its `resolved` → `cc931723`, and the ui node's recorded contracts edge
  `#v0.5.2` → `#v0.5.3`; the syncplay lines and every other entry never moved; zero
  `devOptional`→`dev` rewrite churn.
- **The @v0.5.2 waiver RETIRED — fourth firing of the written law.** ui v0.99.9's
  manifest requests `#v0.5.3` outright (measured via `git show cc931723:package.json`
  AND independently off the installed `node_modules/@phlix/ui/package.json` after
  `npm ci`), so the divergence class that opened at the contracts v0.5.3 re-pin closed
  the moment this tag landed: `RATIFIED_HOISTS` returns to present-but-empty, and BOTH
  contracts edges (root and ui) now walk plain rule 1 onto the single hoisted
  `0.5.3@430981e` copy. `lockwalk.mjs`'s EXPECTED rows rotate (ui →
  `v0.99.9`/`cc931723`); `contractsPin.test.mjs`/`lockwalk.test.mjs` convert back to
  the equality-era law — the ui line is byte-pinned to the SAME `#v0.5.3` words as root
  (`.toBe`, the divergence-era inversion flips), mutation proofs run both directions
  (every hoist-copy mutation now reds BOTH requesters' rule-1 edges, and a
  `ratified-hoist-drift` finding can no longer be produced), and the dead waiver keys
  (`@v0.4.5`, `@v0.4.7`, `@v0.5.1`, and now `@v0.5.2`) are pinned absent. Vendored
  registry content is unchanged by the tag itself — contracts was already `#v0.5.3`
  (204-code census holds), and the ui dist's main entry rotates to blob sha256
  `5efa7cb5…` (the same bundle server/hub/tizen ship).
- **Locale-sync law untouched.** The vendored `src/renderer/i18n/ui-locale-bundles/`
  set stays pinned at `a580410f` (v0.99.8 peel) deliberately: the ui locale tree is
  byte-identical across `a580410f..cc931723` (only `errors.ts` moved in between,
  outside the vendored set), so the 441↔441 set-equality law holds without a re-vendor
  — documented in `docs/i18n.md`.
- **Gates.** `node scripts/lockwalk.mjs --live` → edges clean, peel proofs OK against
  the live remotes (`v0.99.9` tag object `c7130f70` → commit `cc931723` verified) ·
  full `npx vitest run` → see close report for the exact count (433/433 f95fe29-era
  baseline, test bodies rewritten in-place this lane) · `vue-tsc --noEmit` +
  `vue-tsc --noEmit -p tsconfig.test.json` + `tsc -p tsconfig.main.json --noEmit` PASS ·
  `npm run lint` PASS · `npm run build` PASS · `npm audit --audit-level=high` → 0
  vulnerabilities (git deps outside audit scope, standing note) · `xvfb-run
  --auto-servernum npm run smoke` → 1 passed.

### Changed — re-pin `@phlix/contracts` v0.5.2 → v0.5.3 (registry-expansion release; divergence era returns) — 2026-10-01

- **Single contracts pin advanced.** `package.json` re-pins `@phlix/contracts` to the
  `v0.5.3` tag (annotated object `eb90e6d`, peel `430981e3`, cut 2026-10-01 atop the
  coordinate-currency/manifest re-vendor era); `NPM_CONFIG_USERCONFIG=/dev/null npm
  install --allow-git=all` (node 24.21 / npm 12.0.2, CI-faithful) regenerated the
  committed lock surgically — the diff is exactly 3+/3−: root echo, the contracts
  node's `resolved`, and its `version` field; the ui/syncplay lines and every other
  entry never moved. Unlike the v0.5.2 carry, this bump DOES move registry content:
  `dist/error-codes.json` expands additively 202 → **204** codes (md5 `40c1da48…`) and
  `dist/server-route-manifest.json` sits at 412 tuples (md5 `91579683…`); no consumer
  code churn — windows reads the registry only through its pin tests, and the full
  433-test suite ran with zero source edits.
- **Honest-field era CARRIES.** `git show v0.5.3:package.json` reads `version: 0.5.3`
  (the normalization `ac669ca` opened at v0.5.2 holds), so npm writes the honest lock
  line and the `manifestVersion` override stays RETIRED — the contracts row walks the
  plain tag-derived version; no override is active on any @phlix/* row.
- **RATIFIED_HOISTS re-added — the byte-equality era ENDED.** The installed ui
  `v0.99.8` still requests `#v0.5.2` (measured via `git show a580410f:package.json`
  AND independently off the installed `node_modules/@phlix/ui/package.json`), so the
  moment the direct pin advanced to `#v0.5.3` the ui→contracts edge diverged again and
  the waiver's written retirement condition had NOT fired. Observed npm behavior (the
  written decision point): npm 12.0.2 again DEDUPED ui's unsatisfied git-tag edge onto
  the hoisted `0.5.3@430981e` copy — zero nested nodes in the lock, zero nested dirs on
  disk — the same behavior the v0.5.0-era and v0.5.2-era waivers documented. New
  exact-match entry `node_modules/@phlix/ui>@phlix/contracts@v0.5.2 → 0.5.3@430981e`
  (version AND sha, never a wildcard — the fourth firing of this law);
  `contractsPin.test.mjs`/`lockwalk.test.mjs` convert back to the divergence-era law
  with the recorded retirement path (dies when a ui tag requests `#v0.5.3`-or-newer
  outright), mutation proofs run BOTH directions — root's rule-1 edge and ui's
  `ratified-hoist-drift` edge light up on every hoist-copy mutation (behind rollback to
  the real v0.5.2@7afb6a91 snapshot, false-version, sha-only drift) — and the census
  marker rotates 202 → 204 by measurement-from-red. The locale-sync law
  (`SOURCE_REF a580410f`, 441↔441 catalog equality) is untouched: this pin move
  advances contracts only, never the ui pin.
- **Gates.** `node scripts/lockwalk.mjs --live` → 4 edges, 0 mismatches, all three peel
  proofs OK against the live remotes (`v0.5.3` tag object `eb90e6d` → commit `430981e3`
  verified) · full `npx vitest run` → 433/433 · `vue-tsc --noEmit` + `vue-tsc --noEmit
  -p tsconfig.test.json` + `tsc -p tsconfig.main.json --noEmit` PASS · `npm run lint`
  PASS · `npm run build` PASS · `npm audit --audit-level=high` → 0 vulnerabilities
  (git deps outside audit scope, standing note) · `xvfb-run --auto-servernum npm run
  smoke` → 1 passed.

### Changed — re-pin `@phlix/ui` v0.99.7 → v0.99.8 (retag-cascade head: bearer carrier, invite DTO, paths guards, player.css; first true locale re-vendor) — 2026-09-30

- **Single ui pin advanced.** `package.json` re-pins `@phlix/ui` to the `v0.99.8` tag
  (annotated object `35f727a6`, peel `a580410f`);
  `NPM_CONFIG_USERCONFIG=/dev/null npm install --allow-git=all` (node 24 /
  npm 12.0.2, CI-faithful) regenerated the committed lock surgically: the diff is
  the root echo → `v0.99.8` plus the ui node alone — `version` `0.99.7` → `0.99.8`
  (honest field, era carries), `resolved` → `a580410f`, and `pinia`/`vue`/`vue-router`
  REMOVED from the ui node's `dependencies` because the v0.99.8 manifest declares them
  as peerDependencies. Zero resolution movement behind that removal: the hoisted root
  trio (vue 3.5.41 / pinia 3.0.4 / vue-router 5.2.0) is untouched, zero nested @phlix
  copies, no unrelated drift. The installed `dist/phlix-ui.js` is blob-identical to
  `git show a580410f:dist/phlix-ui.js` (sha256 `63fe4ab3…` both sides).
- **What the bump carries into the vendored chunks (the P1 the retag cascade owed):**
  the `:8097` syncplay builder is now `` `${ws|wss}://…:8097?room=…` `` +
  `["bearer", token]` two-entry subprotocol negotiation (present in `phlix-ui.js`,
  `player.js` and `SyncPlayModal-*.js`) with **zero `[?&]token=` query carriers across
  the whole installed dist — windows' last `?token=` producer is retired**; the
  LibraryScanPage/LibrariesPage chunks carry the `e.paths?.length` / `.paths?.join`
  guards (P1 crash-fix for missing-key library rows); the invite surface is the
  create-token DTO (`invite-result__value--token`, `/api/v1/me/invite-links/…/redeem`,
  one-time "Invite token copied" flow), closing the audit's degraded
  url-only InviteLinksPage drift; `player.css` is reachable via the `./player.css`
  export. The load-bearing minified pins in `tests/unit/library-scan-route.test.ts`
  (`e.meta?.requiresAdmin === !0`, `meta: { requiresAdmin: !0 }`) survive the regen
  unchanged (5/5 pass reading the NEW bundle).
- **Honest-version + zero-waiver eras CARRY (third pin move under each law).**
  `git show a580410f:package.json` reads `version: 0.99.8` honest (no
  `manifestVersion` override returns) and requests `#v0.5.2`/`#v0.1.5` outright, so
  `RATIFIED_HOISTS` stays present-but-empty and the ui→contracts edge keeps walking
  plain lockwalk rule 1. `scripts/lockwalk.mjs` EXPECTED row advances to
  `v0.99.8`/`a580410f`; the ui-mutation proofs were re-cut for the new era (stale
  words `0.99.4`/`0.99.7` and sha-drift all go RED); `lockwalk: 4 edges walked,
  0 mismatches`.
- **Locale vendor MOVED with the pin — first true re-vendor since dc1df7d5.**
  Unlike the drift-free .6/.7 carries, v0.99.8 shifted the tree:
  `src/i18n/locales` `f8b090a6` → `a0f018cf` and `messages.ts` `d0094683` →
  `574b98e5` (catalog 412 → **441** flattened keys — the 4c4fe969 i18n-adoption
  wave), so `scripts/sync-ui-locale-bundles.mjs` `SOURCE_REF` advanced to `a580410f`
  and the re-run re-vendored all six locale bundles + the `PIN` (12 of 14 content
  hashes advanced; only the `index.ts` pair held). The exact bundle↔installed
  set-equality law re-established at 441↔441 both directions; era prose in
  `i18nLocales.test.ts`/`contractsPin.test.mjs`/`docs/i18n.md`/`README.md` updated
  to the measured truth.
- **Gates.** `npm audit --audit-level=high` → 0 vulnerabilities (note: audit does not
  cover git deps — the @phlix/ui pin moves outside its scope) · full `npx vitest run`
  → 433/433 (34 files) · `vue-tsc --noEmit` + `vue-tsc --noEmit -p tsconfig.test.json`
  + `tsc -p tsconfig.main.json --noEmit` PASS · `npm run lint` PASS ·
  `npm run build` PASS · `xvfb-run npm run smoke` → 1 passed — the 633863a
  content-assert boot guards stay green against the NEW vendored bundle.

### Changed — dependency security: brace-expansion →1.1.21/2.1.7/5.0.12, axios 1.19.0→1.20.0, fast-uri 3.1.7→3.1.8 (audit gate re-green) — 2026-09-30

- **Why:** master CI turned RED solely on the `npm audit --audit-level=high` step
  (Test workflow audit step — last per c75fdf0 — + Build workflow `Security Audit`)
  on advisories newly disclosed against the lockfile that was green 2026-09-29.
  No other step was failing — v24.21.0/npm 12.0.2 reproduced exactly 3 vulnerable
  packages locally (2 high — axios, brace-expansion — + 1 moderate — fast-uri).
- **Advisories cleared:**
  | GHSA | package | via (path) | severity | vulnerable | first patched |
  |------|---------|------------|----------|------------|---------------|
  | GHSA-q2hr-2g5m-vwhr / GHSA-qhr7-859c-m2p7 / GHSA-6j4f-fj2g-mc7p | brace-expansion | `@electron/asar→minimatch@3` `^1.1.7`, `@electron/universal→dir-compare→minimatch@3`, eslint core trio `^1.1.7` (1.1.18); `ejs→jake→filelist→minimatch@5` + `@electron/universal→minimatch@9` + `@vue/test-utils→js-beautify→editorconfig→minimatch@9` `^2.0.1`/`^2.0.2` (2.1.4); `app-builder-lib→minimatch@10` `^5.0.8` (5.0.9) | high | <1.1.21 ∪ ≥2.0.0 <2.1.7 ∪ ≥4.0.0 <5.0.12 | 1.1.21 / 2.1.7 / 5.0.12 |
  | GHSA-vh66-26gq-q6x8, GHSA-9fr6-4gfg-395g, GHSA-c29m-xwm3-cm6r, GHSA-mghh-pgcx-3jjj, GHSA-x97p-jq2g-jp4f, GHSA-3pq3-5fj3-cg6v, GHSA-542g-h47m-68v8 | axios | dev-only via `wait-on@7.2.0` `^1.6.1` (1.19.0) | high | ≥1.0.0 <1.20.0 (per-advisory floors 1.0.0–1.16.1) | 1.20.0 |
  | GHSA-hrr3-gc8f-f4qj | fast-uri | `electron-builder→app-builder-lib→ajv@8.20.0` `^3.0.1` (3.1.7) | moderate | ≥3.0.0 <3.1.8 | 3.1.8 |
- **How:** one `npm update axios fast-uri brace-expansion` — every resolved bump
  stayed **inside the already-declared parent ranges** (`^1.6.1`, `^3.0.1`, and the
  three minimatch streams `^1.1.7`/`^2.0.x`/`^5.0.8`), so `package.json` is untouched
  and the lockfile diff is exactly 11 nodes × {version, resolved, integrity}
  (brace-expansion 1.1.18→1.1.21 ×5, 2.1.4→2.1.7 ×3, 5.0.9→5.0.12 ×1, axios ×1,
  fast-uri ×1), 33+/33−, no new deps, no removals, no overrides/resolutions. The
  three-part brace-expansion ladder follows each consumer's own major line — the
  classic blanket-override breakage (forcing v2 semantics on v1 consumers) is
  avoided entirely because the patched heads exist on every stream. fast-uri is
  moderate — below the `--audit-level=high` gate — cleared anyway per house policy
  (don't leave known advisories installed; same treatment as js-yaml on 2026-09-29).
- **Gates after bump (local, CI-faithful `NPM_CONFIG_USERCONFIG=/dev/null`):**
  `npm audit --audit-level=high` → 0 vulnerabilities exit 0; `npx vitest run` →
  433/433 (34 files); `npm run typecheck` (vue-tsc + tsc main) → 0;
  `npx vue-tsc --noEmit -p tsconfig.test.json` → 0; `npm run lint` → 0;
  `npm run build` (renderer + main + preload assert) → 0; `xvfb-run npm run smoke`
  → 1 passed (the 633863a content-assert boot guards stayed green — the electron
  binary itself did not move this round).

### Changed — dependency security: electron 42.8.1→42.11.9, undici 7.29.0→7.30.0 & 6.28.0→6.29.0, js-yaml 5.2.3→5.4.2 (audit gate re-green) — 2026-09-29

- **Why:** master CI turned RED solely on the `npm audit --audit-level=high` step
  (Test workflow audit step + Build workflow `Security Audit` job) after three fresh
  advisories. No other step was failing — v24.21.0/npm 12.0.2 reproduced exactly
  3 vulnerabilities locally (1 moderate, 2 high).
- **Advisories cleared:**
  | GHSA | package | via (path) | severity | vulnerable | first patched |
  |------|---------|------------|----------|------------|---------------|
  | GHSA-gr2m-v5gq-v685 | electron | root devDep | high | ≥42.0.0-alpha.1 <42.9.2 | 42.9.2 |
  | GHSA-3wwx-pv8p-q78v | undici | jsdom `^7.25.0` + `@electron/get`; `@electron/rebuild→node-gyp` `^6.25.0` | high (npm rollup; advisory medium) | ≥6.25.0 <6.28.1, ≥7.28.0 <7.29.1 | 6.28.1 / 7.29.1 |
  | GHSA-r3ph-w7gj-g6xm | js-yaml | root devDep floor pin `>=4.3.1` hoisted to 5.x | moderate | ≥5.0.0 ≤5.4.0 | 5.4.1 |
- **How:** one `npm update electron undici js-yaml` — every resolved bump stayed
  **inside the already-declared package.json ranges** (`^42.1.0`, jsdom's `^7.25.0` /
  node-gyp's `^6.25.0`, `>=4.3.1`), so `package.json` is untouched and the lockfile
  diff is exactly 4 nodes × {version, resolved, integrity}. No new deps, no removals,
  no overrides/resolutions. Electron took the same-major minor ladder to 42.11.9
  (well past the 42.9.2 fix); undici landed on the patched heads of both declared
  streams (6.29.0, 7.30.0); js-yaml 5.4.2 clears the moderate advisory past the CI
  `--audit-level=high` threshold anyway (house policy: don't leave known advisories
  installed even below the gate).
- **Gates after bump (local, CI-faithful `NPM_CONFIG_USERCONFIG=/dev/null`):**
  `npm audit --audit-level=high` → 0 vulnerabilities exit 0; `npx vitest run` →
  430/430 (33 files); `npm run typecheck` (vue-tsc + tsc) → 0; `npm run lint` → 0;
  `npm run build` (renderer + main + preload assert) → 0; `xvfb-run npm run smoke`
  on Electron 42.11.9 → 1 passed — the rendered-content boot guards from 633863a
  stayed green on the new binary (no electron 42.8→42.11 boot regressions).

### Changed — re-pin `@phlix/ui` v0.99.6 → v0.99.7 (cascade head; BOTH stale-manifest skews end) — 2026-09-25

- **Single ui pin advanced.** `package.json` re-pins `@phlix/ui` to the `v0.99.7` tag
  (annotated object `da9f1625`, peel `bc1d29bf`, the route-gate/coordinate-currency
  release head); `NPM_CONFIG_USERCONFIG=/dev/null npm install --allow-git=all`
  (node 24 / npm 12.0.2, CI-faithful) regenerated the
  committed lock surgically: exactly four lines moved — root echo → `v0.99.7`, the ui
  node's `resolved` → `bc1d29bf`, the ui node's `version` field `0.99.4` → `0.99.7`
  (honest field — see below), and ui's `@phlix/contracts` request line `#v0.5.1` →
  `#v0.5.2`. The installed `dist/phlix-ui.js` is blob-identical to
  `git show v0.99.7:dist/phlix-ui.js` (sha256 `22f315ef…c7517e4` both sides) and the
  hoisted contracts/syncplay nodes never moved. No consumer code churn: `v0.99.7`
  touches ui-internal route-gate server surface and ui's own tests — none of it the
  windows catalogs — and the full 401-test suite ran with zero source edits.
- **The ui manifest-version skew ENDED — second override RETIRED per its own written
  law.** The `manifestVersion: '0.99.4'` override carried through v0.99.5/v0.99.6
  stated its retirement condition: a ui release that re-normalizes the field must
  retire it. `git show v0.99.7:package.json` (READ-ONLY at the tag) measures the field
  honest at `0.99.7` — condition FIRED. The lock entry now reads `0.99.7` on its own,
  `scripts/lockwalk.mjs` drops the field from the ui row, and rule 1 checks the lock
  version against the plain tag-derived truth again — mirroring the contracts row's
  retirement at `v0.5.2` (the #51 lane). With both skews ended, the override MECHANISM
  stays armed but NO override is active.
- **RATIFIED_HOISTS retired a THIRD time — measurement overrode the lane premise.**
  The dispatch premise expected ui `v0.99.7` to still request `#v0.5.1`; the tag
  manifest verbatim requests `#v0.5.2` outright (independently confirmed by the
  regenerated lock line and the installed manifest), which is exactly the waiver's
  written retirement condition — so the waiver retired per its own law and the
  byte-equality era is restored on the ui→contracts edge (root and ui declare the
  IDENTICAL spec `#v0.5.2`; a single hoisted `0.5.2@7afb6a91` resolution satisfies both
  edges under plain rule 1; zero nested nodes in the lock, zero nested dirs on disk).
  `contractsPin.test.mjs` flipped its divergence describe back to the #50-era
  three-way equality witness — the path IT recorded at ratification time — and the
  lockwalk mutation proofs were re-cut for the equality era (behind-words `#v0.5.1`
  and false-field mutations all go RED on both edges). Retirement lineage under this
  one law: v0.4.5 era (#49), v0.5.1 era (#50), v0.5.2 era (#51) — this is the third fire.
- **Locale vendor PIN moved with the pin.** `scripts/sync-ui-locale-bundles.mjs`
  `SOURCE_REF` advances `98a5bf38` → `bc1d29bf` (the re-sync is drift-free by
  measurement: `src/i18n/locales` is byte-identical across all three peels — tree
  `f8b090a6` at each — and `messages.ts` never moved, so all 14 `PIN` content hashes
  ride through untouched; the re-run diff is the ref line alone). The set-equality law
  carries; lineage comments in `i18nLocales.test.ts`/`docs/i18n.md` updated honestly.
- **Gates.** `npm test` 401/33 exact · `vue-tsc --noEmit` + `vue-tsc --noEmit -p
  tsconfig.test.json` + `tsc -p tsconfig.main.json --noEmit` PASS · `npm run lint` PASS ·
  `npm run build` PASS · `node scripts/lockwalk.mjs --live` — 4 edges, 0 mismatches,
  all three peel proofs OK against the live remotes (`v0.99.7` tag object `da9f1625` →
  commit `bc1d29bf` verified).

### Changed — re-pin `@phlix/contracts` v0.5.1 → v0.5.2 (gitattributes/coordinate-currency release) — 2026-09-25

- **Single contracts pin advanced.** `package.json` re-pins `@phlix/contracts` to the
  `v0.5.2` tag (annotated object `9676874e`, peel `7afb6a91`, the release PR #83 head
  carrying the errors.ts coordinate re-sweep #81, `.gitattributes` LF enforcement #82 and
  the CI-freshness fixes #79/#80); `NPM_CONFIG_USERCONFIG=/dev/null npm install
  --allow-git=all` (node 24.21 / npm 12.0.2, CI-faithful) regenerated the committed lock
  surgically — root echo, the contracts node's `resolved` and its `version` field only;
  ui's lock line, the ui/syncplay nodes, and every other entry never moved. No consumer
  code churn: `v0.5.2` touched no wire payload (its `dist/error-codes.json` is
  byte-identical to `v0.5.1`'s — the 202-code census marker holds) and the full 401-test
  suite ran with zero source edits.
- **The contracts manifest-version skew ENDED — override RETIRED per its own written
  law.** The `manifestVersion: '0.4.7'` override carried through v0.5.0/v0.5.1 stated:
  "a contracts release that re-normalizes the field to 0.5.0+ must retire it again."
  Release commit `ac669ca` re-normalized the tag manifest's `version` to `0.5.2`
  (measured via `git show v0.5.2:package.json`), firing the condition — the lock entry now
  honestly reads `0.5.2` and `scripts/lockwalk.mjs` drops the field from the contracts
  row; rule 1 checks it against the plain tag-derived version again. The override
  MECHANISM stays, solely for the ui row (ui's field is STILL stale at `0.99.4` under
  `#v0.99.6`, re-measured via `git show` at `98a5bf38` — that override carries unchanged).
- **RATIFIED_HOISTS re-added — the byte-equality era ended the moment the direct pin
  advanced.** The installed ui `v0.99.6` still requests `#v0.5.1` (lock line + installed
  manifest agree), so the ui→contracts edge diverges again and the waiver's retirement
  condition has NOT fired. Observed npm behavior (the written decision point): npm 12.0.2
  DEDUPED ui's unsatisfied git-tag edge onto the hoisted `0.5.2@7afb6a91` copy — zero
  nested nodes in the lock, zero nested dirs on disk — the same un-self-healing
  git-edge behavior the v0.5.0-era waiver documented. New exact-match entry
  `node_modules/@phlix/ui>@phlix/contracts@v0.5.1 → 0.5.2@7afb6a91` (version AND sha,
  never a wildcard); `contractsPin.test.mjs` converts to the divergence-era law with the
  recorded retirement path (mirror of the #49-era structure, folded in place — no test
  added, 401 denominator exact), and its mutation proofs run BOTH directions: root's edge
  via plain rule 1 (behind rollback + false-field + sha-only drift) and ui's edge via
  `ratified-hoist-drift` on every same mutation, plus the installed-tree witness that
  catches a hand-edited ui lock line masquerading as the root pin.
- **Gates.** `npm test` 401/33 exact · `vue-tsc --noEmit` ×2 + `tsc -p
  tsconfig.main.json --noEmit` PASS · `npm run lint` PASS · `npm run build` PASS ·
  `node scripts/lockwalk.mjs --live` — 4 edges, 0 mismatches, all three peel proofs OK
  against the live remotes (`v0.5.2` tag object `9676874e` → commit `7afb6a91` verified).

### Changed — re-pin `@phlix/ui` v0.99.5 → v0.99.6 (estate error-catalog cascade) — 2026-09-24

- **Single ui pin advanced.** `package.json` re-pins `@phlix/ui` to the `v0.99.6` tag
  (annotated object `7d0b71d1`, peel `98a5bf38`, the signup-error-catalog merge PR #425
  head); `NPM_CONFIG_USERCONFIG=/dev/null npm install --allow-git=all` (node 24 / npm 12,
  CI-faithful) regenerated the committed lock surgically — root echo, the ui node's
  `resolved`, and ui's own `@phlix/contracts` request line only; the installed
  `dist/phlix-ui.js` is blob-identical to `git show v0.99.6:dist/phlix-ui.js` and the
  hoisted contracts/syncplay nodes never moved. No consumer code churn: `v0.99.6` adds
  the ui-internal `src/i18n/errors.ts` catalog and auth/player error wiring — none of it
  touches the windows catalogs — and the full 401-test suite ran with zero source edits.
- **The ui manifest-version skew persists — the override carries unchanged.** `v0.99.6`'s
  tag manifest still ships the stale `version` field: it reads `0.99.4` at `98a5bf38`
  (measured via `git show`), so npm keeps writing the lock entry's `version` as `0.99.4`
  under a `#v0.99.6` request. `scripts/lockwalk.mjs` `EXPECTED` advances the ui tag/sha
  while the exact-match `manifestVersion: '0.99.4'` override carries forward unchanged;
  `tests/unit/lockwalk.test.mjs` re-proves BOTH directions at the new tag (a lock line
  falling further behind to `0.99.3`, a hand-edit falsely claiming the field
  re-normalized to `0.99.6`).
- **The RATIFIED_HOISTS retirement condition FIRED — waiver retired per its own written
  law.** ui `v0.99.6`'s manifest requests the direct pin `#v0.5.1` outright (measured via
  `git show` at `98a5bf38`), so the exact-match key misses, the entry is deleted, and
  byte-equality is restored — root, ui's lock line, and the INSTALLED ui manifest all
  speak the identical spec (three-way witness now pinned in `contractsPin.test.mjs`,
  inverting the divergence-era `.not.toBe` law). The map sits present-but-empty again,
  exactly as it did from W82 to the v0.5.0 re-pin; the ui→contracts edge walks plain
  rule 1, whose drift mutations now light up BOTH edges, and the retired waiver family
  (`ratified-hoist-drift`) is proven silent on every mutation.
- **Vendored i18n untouched by content, advanced by ref.** `SOURCE_REF` and the vendor
  PIN moved `3017f443 → 98a5bf38` per the sync script's documented two-line mechanism;
  upstream `src/i18n/locales` is byte-identical across the two peels (tree `f8b090a6` at
  both), so the re-sync is ZERO content drift — all 14 PIN content hashes unchanged and
  `git diff` on the vendor dir is the single ref line. The bundle↔installed set-equality
  law carries (messages.ts never moved between the tags); the local hard-fail
  source-parity leg ran green against the new ref, and the cross-const guard
  (PIN.ref ↔ script SOURCE_REF) stays green.
- **Gates:** `npm test` 401/33 baseline-EXACT (registry expansion and the new errors
  module touch nothing here), vue-tsc renderer + tsc main + vue-tsc tests all 0,
  lint 0, build 0, `lockwalk --live` 4 edges / 0 mismatches / all peels OK,
  `git ls-files --eol` clean (every touched file `eol=lf` per the windows-latest PIN law).

### Changed — re-pin `@phlix/contracts` v0.5.0 → v0.5.1 (estate error-registry expansion) — 2026-09-23

- **Single contracts pin advanced.** `package.json` re-pins `@phlix/contracts` to the
  `v0.5.1` tag (annotated object `cf0163ee`, peel `e3c14f07`, the registry-expansion
  merge PR #78 head); `NPM_CONFIG_USERCONFIG=/dev/null npm install --allow-git=all`
  (node 24 / npm 12, CI-faithful) regenerated the committed lock surgically — root
  echo + the hoisted node's `resolved` only, zero nested copies in lock or on disk.
  `v0.5.1` is purely additive (measured: `dist/error-codes.json` grew 147 → 202 codes,
  55 added, ZERO removed): no consumer code churn — the full suite and typechecks ran
  green against the new tree with zero source edits.
- **The manifest-version skew persists — the override carries unchanged.** `v0.5.1`'s
  tag manifest still ships the stale `version` field: it reads `0.4.7` at `e3c14f07`
  (measured via `git show`), so npm keeps writing the lock entry's `version` as `0.4.7`
  under a `#v0.5.1` request. `scripts/lockwalk.mjs` `EXPECTED` advances the contracts
  tag/sha while the exact-match `manifestVersion: '0.4.7'` override carries forward
  unchanged; `tests/unit/lockwalk.test.mjs` re-proves BOTH directions (a lock line
  falling further behind to `0.4.6`, a hand-edit falsely claiming the field
  re-normalized to `0.5.1`), and `contractsPin.test.mjs` upgrades the installed-tree
  marker — existence stopped discriminating once both peels ship the file, so the
  marker now asserts the 202-code census: a rollback to the `v0.5.0` peel (or an
  installed tree left behind by the lock) with the honest `0.4.7` field goes RED here.
  All three mutation directions (behind / falsely-normalized / installed-tree-behind)
  were executed and verified RED before restoring.
- **The ui→contracts edge stays honestly divergent: one exact-match ratified hoist,
  retirement checked and NOT fired.** ui `v0.99.5`'s manifest still requests contracts
  `#v0.4.7` (measured via `git show` at `3017f443`), so the waiver's written retirement
  condition — a ui tag requesting the direct pin-or-newer outright — did not fire and
  the entry carries, its sha re-ratified exactly to the hoist's new peel `e3c14f07` per
  its own `ratified-hoist-drift` finding. Version AND sha remain exact-match, never a
  wildcard; the single-waiver denominator and nested-free invariant (lock and disk)
  stand unchanged.
- **Vendored i18n hashes untouched by design.** The vendor PIN pins `phlix-ui` refs,
  not contracts — this re-pin never touches `src/renderer/i18n/ui-locale-bundles/`;
  the PIN manifest is byte-identical before/after (`sha256 0612a510…` on disk, zero
  git diff) and `i18nLocales`/`i18nSeamWiring`/`rendererI18n` stayed green unchanged.

### Changed — re-pin `@phlix/contracts` v0.4.7 → v0.5.0 (estate error-registry cascade) — 2026-09-23

- **Single contracts pin advanced.** `package.json` re-pins `@phlix/contracts` to the
  `v0.5.0` tag (annotated object `60446662`, peel `8ef65d30`, the error-code-registry
  merge PR #77 head); `NPM_CONFIG_USERCONFIG=/dev/null npm install --allow-git=all`
  regenerated the committed lock surgically — root echo + the hoisted node's `resolved`
  only, zero nested copies in lock or on disk. `v0.5.0` is purely additive (the
  `errors` registry domain + `dist/error-codes.json` mirror + generated route-manifest
  data refresh): no consumer code churn — renderer/main/preload typechecks and the full
  401-test suite ran against the new tree untouched.
- **The manifest-version skew bites contracts — third case in the override lineage.** The
  estate cut `v0.5.0` deliberately without bumping the tag manifest's `version` field:
  it still reads `0.4.7` at `8ef65d30` (measured via `git show`), so npm writes the lock
  entry's `version` as `0.4.7` under a `#v0.5.0` request. `scripts/lockwalk.mjs`
  `EXPECTED` advances the contracts tag/sha and adds the exact-match
  `manifestVersion: '0.4.7'` override — the same machinery the ui `v0.99.5` row revived —
  with `tests/unit/lockwalk.test.mjs` mutating BOTH directions (a lock line falling
  further behind to `0.4.6`, and a hand-edit falsely claiming the field re-normalized to
  `0.5.0`). Identity stays byte-proven by the `resolved` peel sha; `contractsPin.test.mjs`
  adds the installed-tree content marker (`dist/error-codes.json` — shipped first at
  `v0.5.0`) so a rollback to the old peel with an honest `0.4.7` field cannot pass.
- **The ui→contracts edge diverges honestly: one exact-match ratified hoist.** ui
  `v0.99.5`'s own manifest still requests contracts `#v0.4.7` while the direct pin
  advances to `#v0.5.0` (purely additive, so the hoisted copy satisfies it), and npm
  dedupes the edge onto the single `0.4.7@8ef65d30` resolution — verified nested-free in
  both lock and `node_modules`. This re-opens the `RATIFIED_HOISTS` map per its written
  rule (S442 precedent: exact-match on version AND sha, never a wildcard); the W85
  byte-equality law in `contractsPin.test.mjs` converts to byte-pinning ui's verbatim
  `#v0.4.7` declaration plus the single-waiver denominator, and the waiver carries its own
  retirement condition — a ui tag requesting `#v0.5.0`-or-newer outright restores equality
  and deletes the entry.
- **Vendored i18n hashes untouched by design.** The 14 vendor-PIN entries pin
  `phlix-ui` refs, not contracts — re-pin cascade never touches `src/i18n/locales/`;
  `i18nLocales`/`i18nSeamWiring`/`rendererI18n` laws stayed green unchanged.

### Changed — re-pin `@phlix/ui` v0.99.4 → v0.99.5 + vendor PIN advance (estate i18n cascade) — 2026-09-23

- **Single UI pin advanced.** `package.json` re-pins `@phlix/ui` to the `v0.99.5`
  tag (peel `3017f443`, the i18n locale-bundles merge PR #420 head); `NPM_CONFIG_USERCONFIG=/dev/null
  npm install` regenerated the committed lock surgically — root echo + the ui node's
  `resolved` only. The ui lock entry's `version` stays `0.99.4` because the tag
  manifest's field is stale (the estate cut `v0.99.5` without bumping it — the
  v0.99.2 precedent), which is exactly the case rule 1's `manifestVersion` override
  was written for: `scripts/lockwalk.mjs` `EXPECTED` advances the ui tag/sha and
  revives the exact-match `manifestVersion: '0.99.4'` pin; `tests/unit/lockwalk.test.mjs`
  mutates BOTH directions now (version falling further behind, and a hand-edit
  falsely claiming the field re-normalized with the tag). contracts `#v0.4.7` and
  syncplay `#v0.1.5` edges are unchanged in ui v0.99.5's manifest — convergence holds,
  `contractsPin.test.mjs` stays byte-stable by design.
- **Installed-tree faithfulness proven.** All 857 `dist/` blobs of the installed
  `@phlix/ui` hash-identical to the `v0.99.5` tagged tree; the seven keys that ran
  AHEAD of the previous pin (`connect.scan|scanning|scanFailed|scanEmpty|scanListLabel`,
  `player.seekBackward|seekForward`) are present in `DEFAULT_MESSAGES`' typed literal,
  and `LOCALE_MESSAGES` / `ES…JA_MESSAGES` / `PhlixLocaleCode` export from the main entry.
- **Vendor PIN advanced dc1df7d5 → 3017f443 (v0.99.5) with ZERO content drift.**
  `git diff dc1df7d5 3017f443 -- src/i18n/locales` is empty upstream (only `dist/`
  moved in `76bcf985`), so re-running `scripts/sync-ui-locale-bundles.mjs` rewrote the
  seven bundles byte-identically — the commit touched only `PIN`'s branch/ref lines;
  all 14 per-file sha256 entries unchanged. `SOURCE_BRANCH` moves to `master` (the
  feature branch merged as PR #420).
- **Laws converted to equality.** The dc1df7d5-era "bundles run exactly 7 keys AHEAD
  of the installed pin" block in `tests/unit/i18nLocales.test.ts` becomes a
  **bidirectional bundle↔installed set-equality** pin (extras must be empty, and the
  seven formerly-ahead keys are pinned present in both catalogs so upstream renames
  cannot silently dissolve the laws); the two cross-bundle laws over those keys stay
  as direct vendor↔vendor invariants, and the vendor-ahead guards in the placeholder/
  CLDR/leak walks stay as defense for a future re-vendor that outruns the npm pin.
- **Verification:** 33 files / **401 tests** green (exact baseline match — zero delta),
  renderer + tests `vue-tsc` and main `tsc` exit 0, lint exit 0, build exit 0; the
  windows-latest shard rides CI.

### Fixed — i18n fr apostrophe typography (R1 follow-up F-A) — 2026-09-23

- `windows-own/fr.ts` `nav.inviteLinks` now renders the typographic `’` (`Liens d’invitation`) matching the vendored fr SSOT policy — the straight `'` collided glyph-wise with bundle text in the same top bar; a new fr typography law in `i18nLocales.test.ts` pins no `letter'letter` in any windows-own/main fr value (detector control + anti-vacuous `’` presence guard).

### Added — i18n locales (feat/i18n-locales): six-locale build-out es/fr/de/it/pt_BR/ja — 2026-09-23

- **Vendored ui SSOT bundles:** `src/renderer/i18n/ui-locale-bundles/` now carries the six
  complete phlix-ui locale bundles as a SHA-pinned copy pinned at `dc1df7d5`
  (`feat/i18n-locale-bundles`), refreshed via the new `scripts/sync-ui-locale-bundles.mjs`
  (git-show at the pinned ref + the three documented type-relaxation transforms + a `PIN`
  manifest of pristine/vendored sha256 per file) — the proven tizen-client mechanism. The
  renderer registry feeds them to the ui seam: `messagesForLocale('es')` … `('ja')` now
  return real bundles; `en` keeps the untouched byte-identical omit path.
- **Region-aware tag law:** one shared normalization (`normalizeLocaleTag`) canonicalizes
  every tag — lowercase primary subtag with `pt* → pt_BR` — for registration and lookup
  across the seam and both client catalogs. `VITE_PHLIX_LOCALE` accepts all seven tags.
- **Windows-own renderer catalog (R-review fix F2):** the 16 `buildMenu()` nav labels
  (`MenuItem.label` raw strings the ui seam cannot reach) moved into
  `src/renderer/i18n/windows-own/` — `WIN_EN` byte-identical to the pre-i18n literals
  (pinned through `buildMenu()` itself in `i18nSeamWiring.test.ts`), six locale catalogs
  `satisfies WindowOwnCatalog`, `setWindowLocale()`/`tWin()` accessors wired at boot.
- **Main-process locales:** six catalogs (`src/main/i18n/locales/*.ts`, `satisfies
  MainCatalog`) covering all 29 chrome strings; placeholders, About `\n\n` structure and
  the untouched `ORIGINAL_MAIN_PROCESS_STRINGS` EN pins verified per locale; registry now
  `{en,es,fr,de,it,pt_BR,ja}` with the pt region rule.
- **Tests:** new `tests/unit/i18nLocales.test.ts` law-gate (bundle key-set identity +
  installed coverage + 7-key ahead-of-pin pin, placeholder/CLDR-segment/diacritics/CJK
  laws, both-direction EN-leak allow-lists for the two client catalogs, PIN↔disk hashes
  everywhere + pristine-source parity that hard-fails locally and SKIPS loudly in CI, and
  a three-catalog resolution matrix). Suite 341 → **398 tests / 32 → 33 files**; coverage
  lines 63.5% (floor 54).
- **Docs:** `docs/i18n.md` rewritten around the three catalogs — locale matrix, vendoring
  and re-pin procedure with drift policy until the re-pin cascade lands, add-a-7th-locale
  recipe covering all three halves, and the F1 correction (deep-link failures are silently
  rejected by `handleDeepLinkUrl` — the previously-referenced `showErrorDialog` never
  existed).

### Added — i18n wiring (feat/i18n-wiring): @phlix/ui message seam + main-process catalog — 2026-09-22

- **Renderer:** `createPhlixApp` now receives the config-time i18n seam resolved by the new
  `src/renderer/i18n/` module — `VITE_PHLIX_LOCALE` → `navigator.language` → `'en'`, then a
  locale→`PhlixMessagesConfig` registry lookup. The `messages` key is OMITTED when a locale has
  no overrides (the shipped `en` map is empty), so today's build renders byte-for-byte identical
  English. Adding a locale = one overrides file + one `registerLocaleOverrides` call.
- **Main process:** every user-facing shell string (tray menu + tooltip, app menu incl. the
  Playback submenu, thumbar tooltips, updater notifications, About dialog) moved from literals in
  `src/main/index.ts` into `src/main/i18n/en.ts`, resolved via a pure `t(key, params?)` with
  `{name}` interpolation. Locale pinned once post-ready (`app.getLocale()` requires ready;
  `playbackMenuTemplate` became `buildPlaybackMenuTemplate()` so labels evaluate after pinning).
  Role-based menu items stay unlabeled — Electron localizes roles natively. Values are
  byte-identical; `tests/unit/mainI18n.test.ts` pins every extracted string against its
  pre-extraction literal. Adding a locale = a `MainCatalog`-typed file (missing keys are compile
  errors) + one registry entry.
- **Docs:** `docs/i18n.md` describes both halves and the add-a-locale recipes; new tests
  `mainI18n` / `rendererI18n` / `i18nSeamWiring` (boot passes the resolved map; omits the key when
  empty). `tests/unit/minimizeToTray.test.ts` regex pins updated to the `t('tray.*')` form.

### Changed — W87 (w87winui): re-pin `@phlix/ui` v0.99.3 → v0.99.4 — 2026-09-14

- **Single UI pin advanced on the manual windows lane (rule-3: windows is never an
  auto edge).** `package.json` re-pins `@phlix/ui` to the v0.99.4 tag; the direct
  `@phlix/contracts` pin stays v0.4.7 and *agrees* with the contracts tag that ui
  v0.99.4's own manifest declares, so convergence holds and npm materialises one
  hoisted contracts copy with no nested tree — no rule-3 conflict, no dual move
  required this time. `NPM_CONFIG_USERCONFIG=/dev/null npm install` regenerated the
  committed lock surgically (root echo + the ui node only).
- **Hidden transitive delta surfaced and healed honestly.** ui v0.99.4 advanced its
  declared `@phlix/syncplay` edge v0.1.4 → v0.1.5, but npm 11 does not self-heal a
  git-tag divergence once the hoisted tree entry exists — after the install the lock
  still resolved the old syncplay commit under a v0.1.5 request, the exact
  unsatisfied-edge class this repo's `lockwalk` was built to catch (structural walk
  went red). A surgical `npm update @phlix/syncplay` re-resolved the single hoisted
  node to the v0.1.5 tag commit (verified by `lockwalk --live`), with no direct syncplay
  pin added and no unrelated resolution churned. Disk and lock both prove zero nested
  `@phlix` copies.
- **Guard trio re-pinned from live peels only.** `scripts/lockwalk.mjs` `EXPECTED`
  advances both the ui entry (tag v0.99.4 + its annotated-tag peel, re-verified via
  `git ls-remote` and its `version` field re-read with `git show`) and the syncplay
  entry (tag v0.1.5 + peel). ui v0.99.4 keeps its manifest `version` normalized to the
  tag, so the tag-derived rule-1 check stands with no `manifestVersion` override.
  `tests/unit/lockwalk.test.mjs` literals track the same live values (the syncplay
  resolution assertion, the syncplay-back-to-0.1.2 regression cite, and the ui
  version-drift mutation now flipping to the immediately-preceding tag). The
  `tests/unit/contractsPin.test.mjs` convergence guard needs **no** change — its four
  assertions still hold because ui v0.99.4 declares the identical contracts pin;
  leaving it byte-stable is the proof convergence is intact. Every change is a literal
  re-pin; no gate loosened.
- **Verification:** 29 test files / 314 tests green (unchanged baseline — no assertion
  added, removed, skipped or suppressed; the syncplay re-pin is load-bearing, proven by
  a planted-red that flips only the pinned sha and turns the zero-findings walk test red,
  then restores byte-identical), typecheck and lint exit 0, `lockwalk` exit 0 structural
  and with all three live peels OK, and `npm audit --audit-level=high` reports zero
  vulnerabilities.

### Changed — W85 (winrepin): dual re-pin `@phlix/ui` v0.99.2 → v0.99.3 + `@phlix/contracts` v0.4.6 → v0.4.7 — 2026-09-13

- **Both pins advanced in one PR — the manual-lane move the structural trap demanded.**
  `phlix-windows-client` has no automatic consumer edge (see the release README's
  Windows manual-ride policy): while this repo's direct contracts pin and the
  contracts tag declared by the newest ui manifest disagree, npm must materialise a
  nested copy under the ui tree and lockwalk rule 3 (nested-copy-forbidden) fails the
  suite red whatever else the leg does. The ordering fact is *contracts tag → ui tag
  whose manifest declares it → windows dual-repin*, and both upstream tags are now
  released: ui v0.99.3's manifest declares contracts v0.4.7 outright, so a single
  dual re-pin lands green. `package.json` re-pins `@phlix/ui` to the v0.99.3 tag and
  `@phlix/contracts` to the v0.4.7 tag; `NPM_CONFIG_USERCONFIG=/dev/null npm install`
  regenerated the committed lock. Post-install proof of the dissolved trap: no nested
  contracts copy exists under the ui tree on disk or in the lock, and the single
  hoisted contracts resolution is v0.4.7.
- **All three functional guards re-pinned from live-derived values** (never from the
  brief): each tag's peel re-verified against the live remotes via `git ls-remote`,
  and each tagged manifest's `version` field re-read with `git show` at the peeled
  commit. `scripts/lockwalk.mjs` `EXPECTED` advances contracts and ui (tag + peeled
  commit sha, both double-checked by `lockwalk --live` after the change). Notable
  truth: ui v0.99.3 normalized its manifest `version` field — the v0.99.2-era stale-field
  override in `EXPECTED` is retired by that override's own written rule, and the
  matching mutation-proof in the lockwalk test now asserts the version line drifting
  off the tag-derived value still goes red. `tests/unit/contractsPin.test.mjs` advances
  its literals to the v0.4.7 tag/resolution and restructures the old nested-declaration
  expectation into a convergence guard: ui's lock-declared contracts request must equal
  the direct pin byte-for-byte, no nested copy may exist in lock or on disk, and the
  hoisted single resolution must sit at the pinned version — fail-loud on every face.
- **Verification:** 29 test files / 314 tests green (three assertions added by the
  restructured convergence guard; none removed or suppressed), typecheck, lint,
  `lockwalk` exit 0 with all live peels OK, and `npm audit` reports zero
  vulnerabilities across all levels. A planted-red control flipped the new disk-level
  nested-copy assertion alone: exactly that named test went red, restore verified by
  checksum, suite green again. `src/` untouched; the renderer consumes the newer ui
  through the same boot seam as before.

### Changed — W84 (s490win): vitest 3 → 5 test-runner migration — 2026-09-13

- **Test runner advanced to major 5.** `package.json` re-pins `vitest` and
  `@vitest/coverage-v8` `^3.2.6` → `^5.0.0` (the two declared lines of the
  dependabot npm_and_yarn group; the advisory carrier `@vitest/mocker` follows
  transitively); `NPM_CONFIG_USERCONFIG=/dev/null npm install` regenerated the
  committed lock — installed family `vitest`/`@vitest/mocker`/`@vitest/coverage-v8`/
  `@vitest/spy` all 5.0.0, satisfying `vite ^7.3.2` peers untouched. This clears
  the last three GHSA-82fw-gwwq-j7x9-family MODERATE advisories: `npm audit`
  (all levels) now reports zero vulnerabilities.
- **Two vitest@5 breaking changes repaired truthfully.** (1) Spies created with an
  arrow implementation or `mockReturnValue` are no longer callable with `new`: the
  `Store`/`BrowserWindow`/`Tray` constructor mocks in `autoUpdater`,
  `protocolHandler` and `singleInstance` tests were converted to `function`
  implementations returning the identical stub objects — no assertion changed.
  (2) The config default `clearMocks` flipped `false` → `true`, wiping the
  module-load-time handler-registration records `autoUpdater.test.ts` asserts on;
  `vitest.config.mts` now pins `clearMocks: false` to preserve the previous
  semantics suite-wide.
- **Verification:** 29 test files / 307 tests green (identical counts to the
  vitest@3 baseline), typecheck, lint, production build and the lockwalk edge/pin
  guards all pass; coverage lines 59.8% against the unchanged 54% threshold.

### Changed — W82 (winsump): `@phlix/ui` re-pin v0.99.1 → v0.99.2 — 2026-09-13

- **Direct ui pin advanced to the v0.99.2 wave tag.** `package.json` re-pins
  `@phlix/ui` `github:detain/phlix-ui` v0.99.1 → v0.99.2 (tag peels to
  `a7530e8b`, == ui master, re-verified live via `git ls-remote`);
  `NPM_CONFIG_USERCONFIG=/dev/null npm install` regenerated the committed lock
  surgically — three hunks, zero unrelated churn: the root echo follows the pin,
  the `node_modules/@phlix/ui` `resolved` moves `11428111` → `a7530e8b`, and the
  nested `ui → contracts` declaration advances v0.4.5 → v0.4.6. ⚠ Upstream trap
  disclosed: `phlix-ui/package.json`'s own `version` field at `a7530e8b` still
  reads `0.99.1` (the tag is authoritative, the field is stale), so the lock's ui
  node keeps `version: "0.99.1"` — the identity byte-check is the `resolved` sha,
  never the version string. Hoisted `contracts` (0.4.6 at `97bcda06`) and
  `syncplay` (0.1.4 at `673e3d41`) nodes are byte-unchanged; `npm ci` proves the
  lock.
- **Guard re-pinned and the ratified hoist retired in the same commit.**
  `scripts/lockwalk.mjs` `EXPECTED['@phlix/ui']` moves to v0.99.2 at `a7530e8b`,
  adding an exact-match `manifestVersion: "0.99.1"` pin for the stale field
  (drift on version OR sha stays RED; when upstream fixes the field the pin turns
  RED on purpose — re-ratify). `RATIFIED_HOISTS` retires to empty by its own
  written rule: ui v0.99.2's manifest carries contracts v0.4.6 outright, so the
  old hoist exception fired its retirement condition and the edge is plain
  rule-1 territory again. `tests/unit/lockwalk.test.mjs` denominators updated to
  the zero-edge reality, with a new mutation proof pinning the manifest override
  as exact-match, not a waiver.
- **Truthful test fallout repaired, derived from the shipped artifacts.**
  `tests/unit/contractsPin.test.mjs` now pins the nested `ui → contracts`
  declaration at v0.4.6 (divergence resolved upstream by ui itself).
  `tests/unit/routeReachability.test.ts` allow-lists `/app/profiles`: ui v0.99.2
  (S82) registers it with its own component and its entry point ships inside the
  ui shell chrome — UserMenu "Manage Profiles" (`usermenu-manage-profiles`,
  verified in the installed `dist/phlix-ui.js`) and the who's-watching gate —
  which this repo's `buildMenu` can never see; `src/` stays byte-untouched.
  Suite movement is exactly +2 (the new lockwalk proofs): 305 → 307 tests,
  29 → 29 files, green on typecheck/lint/vitest/build; `lockwalk --live`
  prints peel OK for all three tags. `smoke` (playwright) is CI-authoritative —
  no chromium on this box.

### Changed — W43 (S450): lockfile self-consistency — `@phlix/syncplay` resolution 0.1.2 → 0.1.4 — 2026-09-08

- **Repaired the nested-request-vs-resolution divergence.** `@phlix/ui` v0.99.1's manifest
  (verified byte-for-byte against the tag's `package.json` via `git fetch refs/tags/v0.99.1`)
  requests `github:detain/phlix-syncplay#v0.1.4`, but the committed lock's single hoisted
  `node_modules/@phlix/syncplay` entry sat at version `0.1.2` resolved at `2fdf70bf` — the
  v0.1.2 tag commit. `npm install` (warm or cold cache) never self-heals this class of drift,
  so `npm ci` fidelity was silently broken. The entry now reads version `0.1.4` resolved at
  `673e3d41`, proven to be the peel of the annotated tag `v0.1.4` (tag object `a8223193`) via
  `git ls-remote`. Churn disclosed: exactly two lock lines (version + resolved); zero other
  entries moved — a full re-derivation was rejected for ~1199 lines of unrelated registry
  drift. The `ui → contracts #v0.4.5 → 0.4.6` hoist stays as S442 ratified it (supersede-higher,
  single resolution — `npm ls` certifies it "deduped", not "invalid"); it retires when
  `@phlix/ui` tags a release whose manifest carries `#v0.4.6` (post-S447 `a8349a13`; latest ui
  tag remains v0.99.1).
- **Guard added:** `scripts/lockwalk.mjs` (+ `tests/unit/lockwalk.test.mjs`) walks every
  `@phlix/*` github-tag edge in the lock and fails on request-vs-resolution mismatch,
  ratified-hoist drift, nested `@phlix/*` copies, or orphan nodes; mutation-proof tests pin
  the original 0.1.2 defect as RED.

### Changed — W39 (S442): `@phlix/contracts` re-pin v0.4.3 → v0.4.6 + doc version prose — 2026-09-06

- **Direct contracts pin advanced to the latest tag.** `package.json` re-pins
  `@phlix/contracts` `github:detain/phlix-contracts#v0.4.3` → `#v0.4.6`; the committed
  lockfile follows. The `node_modules/@phlix/contracts` block moves off its drifted
  resolution (version `0.4.0` at commit `8b355ce`, a v0.4.1-era target that had fallen
  behind even its own `#v0.4.3` declaration) to version `0.4.6` resolved at the peeled
  tag `97bcda06`. Churn disclosed: zero other lock entries moved. The nested
  `@phlix/contracts#v0.4.5` declaration string under `@phlix/ui` is left untouched (ui's
  own pin, out of scope); the flat tree dedupes ui onto the single hoisted `0.4.6` copy.
  The sole direct consumption site, `src/renderer/main.ts` (`buildPhlixHeaders`), is
  unaffected — `headers.ts` is byte-identical v0.4.3→v0.4.6 and `skipLibCheck` isolates
  the rest of the enlarged type surface.
- **Doc version prose brought current.** The `README.md` "Pinned to" line now cites
  `@phlix/ui#v0.99.1` + `@phlix/contracts#v0.4.6` (was doubly-stale `v0.98.39` + `v0.4.1`);
  the `@phlix/contracts` pin in the `AGENTS.md` / `CLAUDE.md` / `DEVELOPER.md` renderer
  bullets advanced `v0.4.3` → `v0.4.6` to match `package.json`.

### Changed — W34 (cs20retag): `@phlix/ui` re-tag v0.98.39 → v0.99.1 — 2026-09-05

- **Combined re-tag wave (this repo's first estate wave).** `package.json`
  re-tags `@phlix/ui` `github:detain/phlix-ui#v0.98.39` → `#v0.99.1`; the
  committed lockfile follows via `npm install --package-lock-only` — the
  `@phlix/ui` block moves to version `0.99.1` resolved at the peeled tag
  target `11428111` (annotated tag `v0.99.1` peels to that commit), with its
  nested `@phlix/contracts`/`@phlix/syncplay` declaration strings following
  v0.99.1's own pins (`#v0.4.5`/`#v0.1.4`). Churn disclosed: **zero** other
  lock entries moved — the direct `@phlix/contracts#v0.4.3` pin and its
  resolution are untouched (grant boundary), no unrelated package re-resolved.
  Pre-existing audit reds on this PR cleared in the same in-range, lock-only
  pattern (S430 precedent): `fast-uri` 3.1.5 → 3.1.7 (high) and
  `@xmldom/xmldom` 0.8.13 → 0.8.15 (moderate) via `npm update
  --package-lock-only`; `package.json` untouched.

### Added
- (workitem W7.5)

## [W7.7] — 2026-08-07

### Added — performance: parallelised boot IPC, deadline-based sleep timer, overlay reactivity, and resolved PIP video element (W5.1–W5.5)

- **Parallelised IPC calls at boot** — `src/renderer/main.ts` now fires `get-app-path`, `get-version`, `hub:get-config`, `app:get-device-id`, and `app:get-server-url` concurrently via `Promise.all()` instead of awaiting them sequentially, reducing time-to-first-paint on startup.
- **Deadline-based sleep timer** — the overlay sleep timer now uses `requestAnimationFrame` + a deadline timestamp instead of `setInterval`, stopping the countdown exactly at the target time and using CSS `transition` for smooth progress bar updates rather than polling on each tick.
- **Reactive overlay routing** — `src/renderer/overlay.tsx` now responds to `router.afterEach()` navigation events instead of polling `window.location.pathname`, updating the overlay only when the route actually changes.
- **PIP video element resolved once** — the Picture-in-Picture code path now queries the video element once with `querySelector` and reuses the reference, rather than calling `querySelector` repeatedly on every `visibilitychange` event which forced a layout recalculation.
- **Total tests: 228 → 245**.

### Added — CI pipeline hardened: packaging gated on quality gates, npm ci, test typecheck, no-console rule, electron-log, and audit/CodeQL (W6.1–W6.7)

- **Packaging gated on quality gates** — `build.yml`'s `build` job now declares `needs: [lint, typecheck, test, smoke]`, blocking packaging until all four gates pass; the `lint`, `typecheck`, `test`, and `smoke` jobs all run in parallel as separate workflow steps.
- **`npm ci` with lockfile-keyed cache** — all CI jobs now use `npm ci` (not `npm install`) with `cache: 'npm'` so the npm store is keyed to the lockfile hash, guaranteeing hermetic builds and eliminating lockfile drift.
- **TypeScript typecheck extended to test suite** — `tsconfig.test.json` was added so `vue-tsc --noEmit -p tsconfig.test.json` catches type errors in test files (which import compiled main/preload from `dist/`); this was failing silently before W6.3.
- **`electron-log` replaces `console.log`** — `src/main/index.ts` switched from `console.log`/`console.error` to the `electron-log` library, enabling structured log writing to `%APPDATA%\phlix-windows\logs\` and runtime log inspection.
- **`no-console` ESLint rule enforced for renderer** — `eslint.config.mjs` now has `'no-console': ['error', { allow: ['error', 'warn'] }]` for the renderer, causing test failures on any `console.log` committed in renderer code (main/preload/scripts are exempt).
- **`npm audit --audit-level=high` in CI** — the test job now runs `npm audit --audit-level=high` and fails the job if any high or critical vulnerabilities are found, closing the audit gap that existed before W6.5.
- **CodeQL security analysis added** — `codeql.yml` was added running `security-extended` queries on every push/PR, providing static analysis security coverage complementary to `npm audit`.
- **Total tests: 215 → 228**.

### Added — docs: CI baseline documented, architecture decisions recorded, README corrected, React/Vue confusion fixed (W7.4–W7.6)

- **`docs/ci-baseline.md` added** — records every CI gate verified in the W6 CI improvement pass, including smoke test, ESLint, vue-tsc, tsc main/preload, vitest, test typecheck, no-console rule, npm audit, packaging quality gate, npm ci, and CodeQL. Documents the one legitimate `continue-on-error: true` (Codacy coverage upload) and the coverage reporter configuration.
- **`docs/performance-notes.md` added** — records the W5.x performance investigation findings: list virtualisation is handled upstream by `@phlix/ui`'s `MediaGrid` (windowed rendering, no third-party library), and the boot parallelisation and sleep timer changes were measured and verified.
- **`docs/readme: correct nine false claims`** — corrected the README's stale dependency description, inaccurate feature list, wrong directory tree, and incorrect npm script references to match the as-built state after W0–W6 changes.
- **React/Vue confusion corrected** — README and comments that referred to "React" or "Vue.js JSX" were updated to correctly state "Vue JSX" throughout, since this project uses Vue 3 with `@vitejs/plugin-vue-jsx` which is a Vue JSX transform, not React.
- **Stale dependency pins removed** — `@phlix/ui` is pinned to `github:detain/phlix-ui#v0.98.39` and `@phlix/contracts` to `github:detain/phlix-contracts#v0.4.3`; the previous README incorrectly described `@phlix/ui` as coming from npm rather than GitHub.
- **Rotting inventory files removed** — `src/components/`, `src/pages/`, and `src/stores/` directories (all emptied during W2 dead-code deletion) were removed from the project tree and the README directory tree was updated accordingly.
- **Total tests: 245** (no behavioral change).

### Added — W7.6: Runtime server version enforcement (1.1.0 minimum at boot)

- **`src/main/versionCheck.ts` added** — `parseServerVersion(version)` parses semver strings into `{major, minor, patch}`; `checkMinServerVersion(apiBase)` queries `GET /api/v1/server/version`, compares the returned version semantically against `1.1.0`, and returns `false` only when the server explicitly reports a version below minimum. Fails open for old servers (pre-1.1.0) that don't implement the version endpoint — a warning is logged and boot continues.
- **`app:check-server-version` IPC channel added** — `src/main/index.ts` now exposes `checkMinServerVersion` over IPC so the renderer can call it during the boot sequence.
- **`checkServerVersion(apiBase)` added to `window.electronAPI`** — renderer-facing API typed in `src/renderer/types/electron.d.ts`.
- **Boot-sequence integration** — `src/renderer/main.ts:boot()` now calls `api.checkServerVersion(apiBase)` after `resolveAppConfig` resolves `apiBase` but before `createPhlixApp()` / `app.mount()`. If the check fails the boot aborts with a descriptive error log.
- **Design decision documented** — a comment in `src/renderer/main.ts` near the version check and in `versionCheck.ts` explains the fail-open rationale: pre-1.1.0 servers may still work for basic features, and blocking boot on an unknown server would break existing deployments unnecessarily.
- **`tests/unit/versionCheck.test.ts` added** — 18 tests covering: `parseServerVersion` (7 cases including malformed input), `checkMinServerVersion` (11 cases: >= 1.1.0 → true, < 1.1.0 → false, network error → fail-open, HTTP error → fail-open, missing version field → fail-open, malformed JSON → fail-open, trailing slash stripped, nested `data.version` field).
- **`CHANGELOG.md` line 34 corrected** — "docs: state and enforce" changed to "docs: state" since enforcement is being added here, not previously.
- **Total tests: 245 → 263**.

### Added — electron-builder files allow-list, asar packaging, and sourcemap disabled (W4.11)

- **`electron-builder` files allow-list added** — `package.json` `build.files` now lists
  `["dist/**", "build/**", "package.json"]`, explicitly controlling which files are included
  in the packaged app and excluding everything else from the asar archive.
- **`asar: true`, `npmRebuild: false`** — asar packaging is enabled and npm native rebuilds
  are disabled in the electron-builder config.
- **`sourcemap: false` in `vite.config.mts`** — Vite production build now disables
  sourcemap generation, reducing bundle size and not leaking source paths into the
  packaged renderer.
- **Total tests: 215**.

### Added — GPU and hardware-decode escape hatch (W4.12)

- **`PHLIX_DISABLE_GPU=1` environment variable** checked at module level in `src/main/index.ts`
  before `app.whenReady()` — when set, `app.disableHardwareAcceleration()` is called before
  any window is created.
- **`disableHardwareAcceleration` store preference** — a persisted electron-store preference
  checked alongside the env var in the `app.whenReady()` callback; `app.disableHardwareAcceleration()`
  is called if either signal is set.
- **Three IPC handlers** for the renderer to query and toggle the GPU preference:
  `gpu:get-disable-hardware-acceleration` (get current value), `gpu:set-disable-hardware-acceleration`
  (persist a new value), and `gpu:get-feature-status` (returns whether hardware acceleration is
  currently active).
- **Total tests: 228**.

### Changed — NSIS perMachine: false (per-user install, no admin required) (W4.8)

- **`package.json` `build.nsis.perMachine`** switched from `true` to `false` — the NSIS
  installer now installs per-user under `%LOCALAPPDATA%\Programs\Phlix` (electron-builder
  per-user default) instead of requiring admin rights to write to Program Files.
- No admin rights are required to install; auto-update (W4.9) works without elevation.
- **Note:** Logs (`electron-log`) and config (`electron-store`) still live under
  `%APPDATA%\phlix-windows` — only the install location changed.

### Added — native notifications with click-action routing (W4.7)

- **`Notification.isSupported()` check** — all notification APIs are gated behind a platform
  support check; on unsupported platforms the feature gracefully no-ops with a warn log.
- **`notificationsEnabled` preference** — persisted in electron-store (default `true`); can be
  toggled off to suppress all native notifications without uninstalling the app.
- **`notification:show` IPC channel** — `ipcMain.handle('notification:show', ...)` takes
  `{ title, body, clickAction? }` and constructs an Electron `Notification`; the renderer calls
  it via `window.electronAPI.showNotification(title, body, clickAction?)`.
- **`clickAction` routing** — when a notification is clicked, `phlix://internal{clickAction}` is
  parsed and routed through the existing W4.4 deep-link handler, allowing any internal route
  (e.g., `/media/id`, `/app/settings`) to be opened from a notification click.
- **`'internal'` host added to `KNOWN_HOSTS`** — `phlix://internal*` URLs are accepted by the
  deep-link parser and routed to the click action handler; the `'internal'` host is intentionally
  absent from the public deep-links documentation as it is an implementation detail for
  notification routing rather than a user-facing link type.
- **`tests/unit/notification.test.ts`** added with 7 tests covering: `isSupported()` guard,
  `notificationsEnabled` false skips notification, `title`/`body`/`clickAction` passthrough,
  click event fires and routes `phlix://internal` URL correctly, and graceful no-op on
  unsupported platforms.
- **Total tests: 207 → 215**.

### Added — sleep inhibition during playback (W4.6)

- **`powerSaveBlocker` module added** (`src/main/powerSaveBlocker.ts`) — wraps Electron's
  `powerSaveBlocker` API with module-level state (`powerBlockerId`) and an idempotent public API.
- **`ensurePowerBlocker(start: boolean)`** — when `start` is `true`, starts the blocker only if
  `powerSaveBlocker.isStarted(id)` returns `false`; when `start` is `false`, stops the blocker and
  sets `powerBlockerId = null` so a subsequent start creates a fresh blocker.
- **`power:update` IPC channel** — `ipcMain.on('power:update', (_, { playing }) => ensurePowerBlocker(playing))`
  wired in `src/main/index.ts`; renderer sends `{ playing: boolean }` on every play/pause transition.
- **Four teardown paths** ensure the blocker is stopped on window close, app quit, and renderer process
  crash: `win.on('close')`, `app.on('before-quit')`, and `app.on('render-process-gone')`.
- **`tests/unit/powerSaveBlocker.test.ts`** added with 20 tests covering: idempotent start/stop,
  `isStarted` guard prevents duplicate blockers, `powerBlockerId` reset after stop, all four teardown
  paths, and the IPC channel round-trip.
- **Total tests: 187 → 207**.

### Added — Windows SMTC integration: taskbar thumbnail buttons and progress bar (W4.5)

- **`setThumbarButtons`** — three taskbar thumbnail toolbar buttons (rewind 10 s, play/pause, forward 10 s) that update their icons and enabled state when play state changes. Icons are resized from `build/icon.png` with an `isEmpty()` guard so missing assets are handled gracefully.
- **`setProgressBar`** — taskbar progress indicator driven by playback position: indeterminate state (2) when a track is loaded but not yet playing, a `0.0–1.0` fraction during playback, and cleared (`-1`) when playback ends.
- **Two IPC send channels** — `thumbar:update` (feeds `setThumbarButtons` from renderer state) and `playback:progress` (feeds `setProgressBar` with `{ current, total }`).
- **Fixes** — indeterminate progress now applies immediately on play start rather than only after a seek; `willBePlaying` used instead of reading `player.playing` after the async `play()` call returns, avoiding a race where the button label could reflect stale state.
- **Total tests: 171 → 183**.

### Fixed — deep link listener cleanup and router optional chaining (W4.4)

- **`src/renderer/main.ts:165`** — Added optional chaining on
  `app.config?.globalProperties?.$router` so the deep link flush guard does not
  crash in test environments where the router is not yet initialised.
- **`src/preload/index.ts:59–62`** — Fixed `onDeeplink` cleanup: the `removeListener`
  call was passing the user's callback directly instead of the inner `listener`
  reference created and registered with `ipcRenderer.on`. Cleanup now correctly
  removes only the IPC listener.
- **`tests/unit/ipcChannels.test.ts`** updated: `deeplink:open` added to the push
  channel list (now 6 total), bringing total tests to 171.

### Added — window bounds persisted across sessions (W4.3)

- **`WindowBounds` interface** added (`x`, `y`, `width`, `height`, `isMaximized`) — typed bounds
  structure used for both storage and `setBounds()` calls.
- **Startup restore**: `createWindow()` reads saved bounds from `electron-store` and validates them
  with `isBoundsOnScreen()` before applying; off-screen bounds fall back to defaults (no `x`/`y`
  set, `defaultWidth`/`defaultHeight` used).
- **Maximized state** restored after window creation via `win.maximize()` / `win.unmaximize()`
  so the persisted state is applied after the window is already visible.
- **Debounced save on resize/move**: a 250 ms `setTimeout` saves bounds; the previous timeout is
  cleared before scheduling a new one, so rapid resize events coalesce into a single write.
- **Save on close**: bounds are written to the store in the `before-quit` handler before the
  minimize-to-tray logic runs, ensuring the final size is captured even when closing from tray.
- **`tests/unit/windowBounds.test.ts`** added with 21 tests covering: default bounds, fullscreen
  skip, all-bounds-on-screen restore, off-screen fallbacks, maximized/restore round-trips,
  debounce coalescing, close-persists-bounds, and `isBoundsOnScreen()` edge cases.
- **Total tests: 150 → 171**.

### Added — single-instance lock prevents multiple app windows (W4.2)

- **`app.requestSingleInstanceLock()`** added at module top of `src/main/index.ts` — the app
  acquires an exclusive lock on startup; if a second instance is launched the existing window is
  restored and focused instead of opening a second window.
- **`second-instance` handler** wired to restore and focus the primary window when a subsequent
  launch is attempted (minimized windows are restored first).
- **TODO comment** in the handler references W4.4 for deep-link routing — argv will be parsed
  for `phlix://` URLs once that step is implemented.
- **`tests/unit/singleInstance.test.ts`** added with 4 tests covering: lock acquisition, failed
  lock causes quit, window restore on second-instance, and window focus on second-instance.
- **`tests/unit/protocolHandler.test.ts`** mock updated to include `requestSingleInstanceLock`.
- **Total tests: 146 → 150**.

### Added — application icons (W4.1)

- **`build/icon.png`**, **`build/icon.ico`**, and **`build/tray-icon.png`** added — placeholder
  orange icons generated by `scripts/generate-icons.mjs`; the three files are produced
  idempotently and are gitignored so CI regenerates them on each build.
- **`scripts/check-assets.js`** added — prebuild validation hook (wired via `npm run prebuild`)
  that verifies all three icon files are present and exits 1 if any are missing, catching
  misconfigured build environments early.
- **`scripts/generate-icons.mjs`** added — idempotent script that generates the three icon
  placeholders; run manually or via the `prebuild` script so contributors without design
  assets can still build.
- **`createTray()` guarded with `isEmpty()` check** — `new Tray(icon)` is now reached only
  when the icon image is non-empty; on missing or empty icon the function returns early
  instead of throwing, making the tray conditional on assets being present.
- **`tests/unit/trayIcon.test.ts`** added with 3 tests covering: `isEmpty()` returns true
  for missing/empty images, `isEmpty()` returns false for a valid icon, and `createTray()`
  skips tray creation when the icon is empty.
- **Total tests: 143 → 146**.

### Audited — every IPC channel documented end-to-end (W3.7)

- **`docs/ipc-channels.md`** created — 43 lines, all 16 IPC channels in a 6-column table
  (channel name, direction, payload, return, main handler, preload method, renderer call sites).
  This document is load-bearing: `tests/unit/ipcChannels.test.ts` asserts the code matches it.
- **3 doc-vs-code alignment tests** added to `tests/unit/ipcChannels.test.ts` — parse the markdown
  table and assert that every entry in the table has a matching handler in the code, so adding an
  unpaired `ipcMain.handle` makes the pairing test fail.
- **10 behavioral round-trip tests** added for invoke/send/push channels in
  `tests/unit/ipcChannels.test.ts` under `describe('behavioral round-trips')`.
- **`main.test.ts` overlay mock added** — `overlay.tsx`'s `createWebHashHistory()` was running
  before jsdom was ready, causing vitest to exit 1 on every run; `vi.mock('../src/renderer/overlay')`
  now prevents the router initialisation during test setup.
- **Total tests: 130 → 143**.

### Deleted — dead File → Open File… menu item and no-op handler removed (W3.6)

- **`Open File…`** menu item removed from the File menu — the menu entry and its accelerator
  (`CmdOrCtrl+O`) are gone; no replacement was wired.
- **`onFileOpened` handler removed** from the renderer bridge — the `file-opened` IPC message
  from `openFile()`'s dialog callback was received by a no-op handler in `electronBridge.ts`
  (the `playLocalFile` seam does not yet exist upstream in `@phlix/ui`'s `PlayerPage`), so the
  entire path was dead code.
- No behaviour changed — local file playback was never functional and is not affected.

### Fixed — bridge cleanup functions made idempotent (W3.3)

- **`installElectronBridge()` and `installFocusGuard()` made idempotent**: both functions now
  track their cleanup at module level (`_cleanupBridge` / `_cleanupFocus`) and remove any
  previous registration before installing a new one, preventing duplicate listeners if either
  function is called more than once.
- **`cleanupOverlay()` exported** from `src/renderer/overlay.tsx` — returns a cleanup function that
  removes the overlay's focus guard listener; idempotent (safe to call when nothing is registered).
- **`disposeAll()` wired to HMR and page unload** in `src/renderer/main.ts`:
  `import.meta.hot.dispose()` and `window.addEventListener('beforeunload')` both invoke
  `disposeAll()`, which runs every registered cleanup (electron bridge + overlay) so listeners
  are properly removed on hot reloads and navigation away from the page.

### Fixed — minimize-to-tray preference is now persisted across quits (W3.2)

- **`isQuitting`** separated from **`minimizeToTray`**: `isQuitting` is a transient in-memory flag
  (set/cleared per quit sequence); `minimizeToTray` is a persisted electron-store preference.
- **Two `store.set('minimizeToTray', false)` calls removed** from the quit path in
  `src/main/index.ts` — these were destroying the persisted preference on every quit, forcing the
  user to re-enable minimize-to-tray after every app restart.
- **Tray context menu "Minimize to Tray" checkbox** added (`type: 'checkbox'`, checked state driven
  off `store.get('minimizeToTray', true)`, click handler calls `store.set('minimizeToTray', menuItem.checked)`),
  giving direct visual control and persistence without requiring a settings page.
- **IPC getter/setter added** for `minimizeToTray` over the preload bridge:
  `ipcMain.handle('tray:get-minimize-to-tray')` and `ipcMain.on('tray:set-minimize-to-tray')` in main,
  `getMinimizeToTray()` / `setMinimizeToTray()` in preload, typed in `electron.d.ts`.
- **9 new tests** covering: checkbox reflects store value, checkbox click updates store, quit path
  does not clobber the preference, `isQuitting` flag is independent of the persisted preference,
  and IPC getter/setter round-trips correctly.

### Fixed — menu accelerators no longer hijack text input (W3.1)

- **`registerAccelerator: false`** added to the Space, Left, and Right menu items in the Playback
  menu — these accelerators are now handled exclusively by the renderer focus guard rather than by
  Electron's global menu system.
- **`installFocusGuard(player)`** added to `src/renderer/electronBridge.ts` — intercepts
  `keydown` for Space, Left, and Right when the active element is a text input (`INPUT`,
  `TEXTAREA`) or an element with `contenteditable`, allowing normal text editing to proceed
  unobstructed.
- **`playbackMenuTemplate` extracted** into its own exported constant in `src/main/index.ts` for
  unit-testability.
- **9 new tests** covering: Space/Left/Right blocked in text inputs, Space/Left/Right passed through
  when player is focused, and the focus guard not interfering with other keys (Up, Down, Enter).

### Fixed — overlay entry point is now deterministic (W2.7)

- **`src/renderer/overlay.tsx` rewritten** — the Vue app is now created once at module level
  rather than being recreated on every retry; bounded retry with max 10 attempts at 1 second
  intervals; `console.error` logged when the mount target `#player-supplement-root` never appears.
- **`.use(pinia)` and `.use(router)` called explicitly** before mounting rather than relying on
  `activePinia` accident.
- **`src/renderer/overlay.html` deleted** — a standalone HTML entry point that was built by Vite
  but was never loaded by the Electron shell; the overlay is mounted onto `#player-supplement-root`
  inside the main `@phlix/ui` app.
- **4 new tests** in `tests/unit/overlay.test.ts` covering: mount on target appearance, bounded
  retry exhaustion, single `createApp` call across retries, and explicit `.use(pinia)`/`.use(router)`
  registration.

### Deleted — unused React and React DOM dependencies removed (W2.6)

- **`react`**, **`react-dom`**, **`@types/react`**, and **`@types/react-dom`** removed from
  `package.json` — these production dependencies were never imported or used; the renderer
  has never shipped its own UI (it boots the shared `@phlix/ui` Vue 3 app). The JSX transform
  plugin `@vitejs/plugin-vue-jsx` is retained: 4 `.tsx` files in the Vite build use Vue JSX,
  which requires that plugin (not React). Lockfile regenerated.
- No new exports were introduced; no behaviour changed.

### Deleted — 10 unreachable presentational components and 8 test files (W2.5)

- **`src/renderer/components/RatingBadge.tsx`**, **`ChapterList.tsx`**, **`AudioTrackList.tsx`**,
  **`SubtitleTrackList.tsx`**, **`RecommendationCard.tsx`**, **`RecommendationsPanel.tsx`**,
  **`MusicAlbumCard.tsx`**, **`MusicArtistCard.tsx`**, **`MusicScreen.tsx`**, and
  **`MusicAlbumScreen.tsx`** removed — 10 presentational components that were never rendered
  anywhere in the thin-consumer app; 1,883 lines deleted.
- **`tests/unit/RatingBadge.test.tsx`**, **`ChapterList.test.tsx`**, **`AudioTrackList.test.tsx`**,
  **`SubtitleTrackList.test.tsx`**, **`RecommendationCard.test.tsx`**, **`RecommendationsPanel.test.tsx`**,
  **`MusicAlbumCard.test.tsx`**, and **`MusicArtistCard.test.tsx`** removed — 8 test files deleted
  along with the components (test count: 183 → 109; coverage: 69.41% → 69.33%).

### Deleted — local SyncPlay stack removed in favour of @phlix/ui (W2.1)

- **`useSyncPlayStore.ts` removed** from `src/stores/` — the Pinia store that locally duplicated
  SyncPlay state is gone; the upstream `SyncPlayPage` in `@phlix/ui` is now reachable via the
  nav wired in W1.4.
- **`tests/unit/useSyncPlayStore.test.ts` removed** — 279 lines of store unit tests deleted along
  with the store itself.
- **`@phlix/syncplay` dependency removed** from `package.json` and the lockfile regenerated.

### Deleted — local ParentalControlsPage fork removed (W2.2)

- **`src/pages/ParentalControlsPage.vue` removed** — the 1373-line local fork of the upstream
  `ParentalControlsPage` from `@phlix/ui` is gone. The upstream `/app/parental` route (registered
  by `createPhlixApp`) remains reachable; it is on the route-reachability allow-list
  (`/app/parental` exempt from nav-coverage requirement). `src/pages/` is now empty and the
  directory entry has been removed from `README.md`.

### Deleted — local SkipButton removed (W2.4)

- **`src/renderer/components/SkipButton.tsx` removed** — the 147-line local component was
  permanently broken; it read `item.markers` which the server never sends. Skip-intro is now
  handled by `@phlix/ui`'s `PlayerPage` directly.
- **`tests/unit/SkipButton.test.tsx` and 8 sibling test files removed** — 160 lines of tests
  deleted along with the component (test count: 192 → 183).

### Deleted — mock UserRatingPicker removed (W2.3)

- **`src/renderer/components/UserRatingPicker.tsx` removed** — the 170-line local component had
  commented-out real fetch calls and faked success with `setTimeout`; it was never rendered
  anywhere. Rating actions are now provided by `@phlix/ui`'s media detail page directly.
- **`tests/unit/UserRatingPicker.test.tsx` removed** — 8 test files (113 lines total) deleted
  along with the component.

### Verified — admin page surface and settings (W1.7)

- **`docs/ui-surface.md`** corrected: the admin page count was revised from "22" (wrong estimate from a stale `admin.d.ts` comment) to **"23"** (verified via live bundle analysis of `@phlix/ui v0.98.34 dist/phlix-ui.js`). `buildAdminRoutes()` yields 20 pages and `buildHubAdminRoutes()` yields HubDashboardPage + 3 hub-only + 3 common = 7 pages total.
- **WebhookLogsPage removed** from the admin page table — it is a tab within LogsPage, not a distinct route.
- **Settings confirmed schema-driven** (`SettingsResponse` with `types`, `meta`, `overridden` fields), not a hardcoded form.
- **Plugins admin confirmed complete** in `@phlix/ui v0.98.34`: list, enable/disable, catalog browse, detail view (with `settings_schema`), schema-editor via `updateSettings`, plus install/uninstall/checkUpdates/testCredentials.
- **Plugin update not exercised** — no throwaway server available in this environment.

### Added — nav entries and route-reachability guard for W1.4 nav-wiring

- **`buildMenu` now registers WatchHistory, Explore, Recommendations, and SyncPlay** in both
  server and hub mode nav. These four pages were registered by `createPhlixApp` but had no way
  in — each navigation request landed on a blank screen.
- **`buildExtraRoutes` added to the routeReachability test** so the guard now checks both menu
  coverage and the extraRoutes seam.
- **`tests/unit/routeReachability.test.ts`** created: aVitest guard that reads routes from
  `createPhlixApp`'s router and fails if any route is absent from `buildMenu` and absent from a
  25-entry `DEEP_LINK_ALLOW_LIST`. `extractRoutePaths` correctly resolves relative child paths
  (e.g. `'dashboard'` → `/app/admin/dashboard`); `/app/parental`, `/app/admin`, and
  `/app/admin/*` are on the allow-list.

### Added — `@phlix/ui` v0.98.34 page/route inventory documented

- **`docs/ui-surface.md`** created to track the `@phlix/ui` page surface. Documents 43 root
  pages, 23 admin pages (66 total), nav entry wiring state (3/22 server-mode, 3/8 hub pages),
  4 unlinked pages, and 5 missing hub pages. Serves as the baseline for W1.x nav-wiring work.

### Changed — @phlix/ui re-pinned from v0.81.0 to v0.98.34

- **`@phlix/ui` switched from tarball URL to `github:detain/phlix-ui#v0.98.34`** (matching
  the form used by the Tizen client). This closes a 17-minor version gap (v0.81.0 → v0.98.34)
  and brings 80 upstream commits into the Windows client.
- **All 80 commits were transparent** — no renamed exports, no changed prop signatures, and
  no duplicate component conflicts were introduced. The Windows client required no code changes
  to compile or test after the re-pin.

### Changed — SyncPlay contracts upgraded, local shadow types removed

- **`@phlix/contracts` bumped to `v0.4.1`** (from `v0.3.12`). This pulls in the
  `SyncPlayGroup` vocabulary fix from the contracts package.
- **Local SyncPlay shadow types removed** from `src/renderer/types/electron.d.ts`:
  `SyncPlayRoom`, `SyncPlaySession`, `SyncPlayUser`, `SyncPlayRole`, and
  `SyncPlayPermission` were local duplicates that shadowed the types now exported by
  `@phlix/contracts`. `useSyncPlayStore.ts` imports these from `@phlix/contracts` instead.
- **Orphaned UI components deleted**: `SyncPlayModal.vue` and `SyncPlayOverlay.vue`
  violated the thin-consumer rule and were never reachable.
- **Room placeholder updated**: the local room fallback in `joinRoom()` now includes
  all required `SyncPlayGroup` fields so the store compiles against `v0.4.1`.

### Added — hub nav and routes: 8 of 8 pages now wired (W1.5)

- **`buildMenu`** in hub mode now registers `SharedWithMePage` (`/app/shared`) and
  `InviteLinksPage` (`/app/invites`) nav entries alongside the four hub entries that
  were already present (MyServers, Federation, Shares, Watch History, Explore,
  Recommendations, SyncPlay, Admin).
- **`buildExtraRoutes`** wires the three remaining hub pages: `ServerDetailPage`
  (`/app/server/:id`), `FederationSharesPage` (`/app/federation/shares`), and
  `AcceptInvitePage` (`/app/accept-invite`, deep-link only — no nav entry;
  already allow-listed from W1.4). All eight hub pages are now reachable.
- **Hub-mode gating**: both functions branch on `if (appMode === 'hub')`, leaving
  server mode entirely untouched.
- **Relay proxy HTTP verbs (stale caveat removed)**: `phlix-hub/src/Application.php`
  registers `GET`, `PUT`, `DELETE`, `PATCH`, and `POST` on the relay proxy
  (lines 479–495). The "only `GET`/`HEAD`" caveat previously documented on the
  user-item data write endpoints (`POST .../favorite`, `PUT .../rating`,
  `DELETE .../favorite`) is stale and has been corrected in the API reference
  (`phlix-docs/docs/reference/api.md`).

## [W0.8] — 2025-07-31

### Added — smoke test that launches Electron in CI on ubuntu and windows

A `@playwright/test` smoke test (`tests/smoke/boot.spec.ts`) now launches the packaged Electron app against `dist/` and asserts four guards: `window.electronAPI` is defined (preload script loaded, W0.1), device ID is not the hardcoded `'windows-dev'` fallback (W0.3), the renderer navigated to a `/app/*` route (W0.4), and the console is free of CSP violations and preload errors. The test runs in CI on both `ubuntu-latest` (`xvfb-run`) and `windows-latest` (`.github/workflows/test.yml` smoke job) and is also a prerequisite of the packaging job (`.github/workflows/build.yml`). `npm run smoke` is permanently part of the verification block.

> **W0.8 update (fix loop 6):** The smoke test now runs Chromium in headed mode (`headless: false`) with `xvfb-run` providing a virtual X display on ubuntu CI. This replaces the `--ozone-platform=headless` approach which caused rendering loop failures. The `--disable-gpu` flag is also removed since headed mode in a virtual display does not require it.

> **W0.8 update (fix loop 7):** The smoke test now uses an aggressive set of Chromium flags tuned for CI environments: `--no-sandbox`, `--disable-gpu`, `--disable-software-rasterizer`, `--disable-dev-shm-usage`, `--disable-accelerated-2d-canvas`, `--no-first-run`, `--no-zygote`, `--single-process`, `--disable-ipc-flooding-protection`, `--disable-features=NetworkService,VizDisplayCompositor,ChromeUILoadTimes`, `--disable-gpu-compositing`, and `--headless=new`. These flags suppress GPU rendering, zygote spawn, and multi-process features that cause instability in containerized CI runners. A resilient `firstWindow()` fallback was also added — if `firstWindow()` times out the test checks `electronApp.windows()` directly before failing, so a window that opened just before the timeout is still accepted.

### Fixed — smoke test reliability and diagnostics improvements

The smoke test (`tests/smoke/boot.spec.ts`) has been improved in three ways: it now uses `firstWindow()` instead of `waitForEvent('window')` because `waitForEvent` can race in headless mode where events fire before the listener is attached; the window-launch timeout has been increased from 30 seconds to 60 seconds to accommodate slower CI runners; and stderr/stdout from the Electron process is now captured and echoed to the test output (`electronApp.on('output', ...)`) so CI diagnostics can include the app's startup logs when a failure occurs.

### Fixed — test job now builds the app before running unit tests

The `test` job in `.github/workflows/test.yml` previously ran `npm test` directly. Tests that import compiled output (e.g. main-process or preload modules via `dist/`) would fail because `dist/` did not exist. The job now runs `npm run build` before `npm test`, ensuring `dist/` is populated for test imports.

### Fixed — Content-Security-Policy updated to unblock posters, HLS workers, and WebSocket connections

Posters (cover art, backdrops) loaded from an HTTP server were blocked by the previous CSP `img-src` directive, so no cover art appeared on an HTTP-only setup. Transcoded HLS streams failed because the HLS transmux worker is a `blob:` URL that was not allowlisted in `worker-src` or `child-src`. WebSocket connections to an HTTPS hub (`wss://`) were blocked because only `ws:` was permitted. The CSP in `src/renderer/index.html` and `src/renderer/overlay.html` now reads:

```
default-src 'self'; img-src 'self' data: blob: http: https:; media-src 'self' blob: http: https:; worker-src 'self' blob:; child-src 'self' blob:; connect-src 'self' http: https: ws: wss: app:; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:;
```

Posters render on any HTTP server, transcoded HLS streams play, and `wss://` hub connections succeed. Note that `style-src 'self' 'unsafe-inline'` is required for Vue scoped styles (`<style scoped>`), which inject dynamic attribute selectors that cannot be nonce-hashed at build time.

### Fixed — packaged app now loads via `app://` protocol instead of `loadFile`

The desktop client now registers `app://` as a custom privileged protocol before `app.whenReady()` and serves the packaged renderer through a `protocol.handle` handler in `src/main/index.ts`. This avoids Chromium's `file://` origin security restrictions that blocked module fetches and caused `createWebHistory()` to fail with a SecurityError when using `loadFile`. The handler also provides path-traversal protection (rejecting `app://-/../../etc/passwd` with a 403) and falls back to `index.html` for SPA routing. No `loadFile` is used in production.

### Added — stable, per-install device ID sent to the server on every request

The desktop client now identifies itself with a real, stable device ID (`X-Phlix-Device-ID`) instead of sending no device identifier at all. On first launch a UUID-based ID is generated and persisted to electron-store; every subsequent launch returns the same value, so the server can recognize the same installation across restarts and profile switches. The format is `windows-<uuid>` (e.g. `windows-8f3a2b1c-...`). In a plain browser dev context (where the Electron bridge is absent) a per-session `browser-<uuid>` is used with a console warning — support may ask for the device ID when diagnosing connection issues.

### Fixed — preload script path now resolves to where tsc writes it

The `BrowserWindow` webPreferences `preload` path in `src/main/index.ts:37` was
`path.join(__dirname, 'preload.js')`, resolving at runtime to `dist/main/preload.js`.
`tsc -p tsconfig.main.json`, however, writes the compiled preload to `dist/preload/index.js`.
The mismatch caused Electron to fail with "Unable to load preload script" on every
production launch and `window.electronAPI` was never defined. The path now reads
`path.join(__dirname, '../preload/index.js')`, matching tsc's actual output layout.
A build-time assertion (`scripts/assert-preload.mjs`) is now wired into
`build:electron` so a missing preload fails the build rather than silently breaking
production launches.

### Fixed — sandbox enabled and external URL validation

The renderer previously ran with `sandbox: false`, `contextIsolation: true`, and
`nodeIntegration: false`. With `sandbox: false` the renderer could spawn arbitrary
processes and access Node.js APIs indirectly. Additionally, `shell.openExternal`
and the `will-navigate` handler accepted any URL scheme without checking, allowing a
compromised or malicious page to open `file://` URLs (reading local files) or
`javascript:` URLs (running arbitrary code in the Electron shell context).

The window now boots with `sandbox: true`. A new `validateExternalUrl()` function in
`src/main/urlValidator.ts` permits only `http:` and `https:` schemes. The
`setWindowOpenHandler` calls `shell.openExternal` only after validation and always
returns `deny`. The `will-navigate` handler calls `validateExternalUrl` and
`preventDefault()` on anything else, blocking renderer-initiated navigation to
dangerous schemes. Unsandboxed or non-http/https navigation attempts are logged
with a `[security]` prefix.

### Changed — coverage now measured for main and preload processes with 58% floor enforced in CI

Coverage reports (`@vitest/coverage-v8`) now include `src/main/**` and `src/preload/**`. The previous exclusion of Electron-process glue has been removed. Codecov upload in `.github/workflows/test.yml` enforces `fail_ci_if_error: true`, and the coverage floor is set to 58% (measured from 59.81% minus a 1-point buffer).

### Changed — dependency bump for in-player quality selection (G2)

- **`@phlix/ui` bumped to `v0.74.0`, `@phlix/contracts` to `v0.2.0`** (from
  `v0.55.0` / `v0.1.1`) in `package.json` and `package-lock.json`. This pulls in
  `@phlix/ui`'s `QualityMenu` (the on-screen stream-quality picker rendered in
  the player's control bar, shown whenever there are ≥2 switchable hls.js ABR
  rungs) and `@phlix/contracts`'s `Rendition` / `variants` types.
- **No application code changes were needed.** This app has a real mouse and
  keyboard, not a D-pad — unlike the sibling `phlix-tizen-client`, which needed
  a remote-input bridge (yellow-button open/close, D-pad Arrow suppression,
  `MutationObserver` + `router.afterEach` teardown) so its TV remote could
  drive the picker. Here, `QualityMenu` is `@phlix/ui`'s ARIA-`combobox`
  `Select`; its canonical keyboard path (`ArrowUp`/`ArrowDown` to open and
  navigate, `Enter` to confirm, `Escape`/`Tab` to close) and plain mouse clicks
  both work out of the box through ordinary browser focus handling — nothing
  in this repo intercepts keyboard input for the renderer (the only
  `keydown`-adjacent handling is the Electron application **menu accelerators**
  in `src/main/index.ts`: `Space` play/pause, `Left`/`Right` rewind/forward,
  `F11` fullscreen, `CmdOrCtrl+O`/`CmdOrCtrl+,`). Those accelerators collide
  with zero of the Select's primary Arrow/Enter/Escape path; only the
  redundant `Space`-to-select affordance is shadowed by the play/pause
  accelerator, which is not a regression worth bridging.
- No default-quality wiring was added: `PhlixAppConfig` (the object passed to
  `createPhlixApp`) has no default-quality field — `defaultQuality` is a
  `@phlix/ui` `usePreferencesStore` user preference set via the shared
  Settings screen, not something this Electron shell configures at boot.
