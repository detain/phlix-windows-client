# Release QA — the manual gate before stable

> **What this file is.** The per-release manual checklist that stands between a
> green CI build and a **stable** Phlix for Windows release. CI proves every
> *pure* law this app has; it cannot prove a single one of the behaviors a real
> Windows shell owns — and the built-in updater ships those behaviors to every
> installed client. So before a versioned release is left in the stable (feed-
> visible) state, the owner runs the rows below against **the artifact CI built
> from that tag**, on real hardware, and signs each one.
>
> **Status (measured 2026-12-28): never executed.** No `v*.*.*` tag has ever
> been published and `origin` carries only the rolling `latest` pre-release
> (README, *What is published today*), so no row below carries a date. The first
> real versioned release is this file's debut run: write what the machine
> actually did into the row, never what the prose expects it to do.

## Why the gate exists

Auto-updating ships to users on evidence that, up to now, stops at
unit + smoke + CI. That evidence is real but narrow: the suite runs on headless
Linux and on a `windows-2025` CI runner with the app never installed, so it has
no system tray, no HKCU registry, no `navigator.mediaSession` stack, no DPI
manager, no Action Center, no SmartScreen, no `powercfg`, and no crypt32/DPAPI.
Eleven behavior classes therefore reach users **unproven by the pipeline** —
they are merged in the review record as WINDOWS-QA-002 … QA-012. This file is
the documented manual pass that closes that gap; the review that asked for it is
windows-034, and the owner ratified the gate as a release-law decision (so the
rows are law, not a suggestion box).

## The law

1. **CI is the end of the repo-side release procedure.** The tag chain
   (README, *Release process* steps 0–3) publishes the release; nothing in this
   repo automates, or may be claimed to substitute for, the rows below.
2. **Stable promotion is an owner act gated on this file.** A plain `v*.*.*`
   tag publishes **stable** — only `-alpha`/`-beta`/`-rc` tags come out
   pre-release-flagged — and the updater feed is exactly the newest
   non-prerelease release. Until this checklist is signed for that build, the
   release stays pre-release-flagged; un-flagging it is the promotion. If a tag
   published stable before the rows ran, re-check the flag (README, *Bad
   release?* step 1) until the sign-off exists.
3. **Evidence is the packaged artifact on a real Windows box.** A row may not
   be signed from a dev host, from `npm run dev`, from a Linux/macOS machine, or
   from a green suite. Sideload/dev builds differ from the installed app in
   exactly the surfaces these rows test (package identity, the
   `app.setAppUserModelId` claim, HKCU protocol registration, DPAPI-backed
   storage paths).
4. **Every row is answered, not skipped.** `N/A` is allowed only with a reason
   on the same line (for example a hardware class the test bench does not have),
   and an unanswered row blocks promotion.
5. **A failure is filed against the code, not waved through.** Record what the
   machine did, open the finding, and re-run the row on the next build. In
   particular a blurry tray/taskbar icon is a `scripts/generate-icons.mjs`
   regression, not "how Windows looks".
6. **The signing posture is part of the evidence.** While `build.win.publisherName`
   is unset, electron-updater's `verifySignature` skips verification and update
   trust is feed integrity only (TLS + `latest.yml` sha512) — the `package.json`
   `flipGate` sentence. QA-009 below flips from "SmartScreen must appear" to
   "SmartScreen must NOT appear" in the same change that lands the certificate.

## What CI already proves — do not re-run these by hand

| Evidence | Where it is proven |
|---|---|
| Update-policy literals (`autoDownload`/`allowPrerelease` `false`, no `autoInstallOnAppQuit`, no `allowDowngrade`) | unit pins on `src/main/index.ts` + `tests/unit/autoUpdater.test.ts` |
| A fabricated `latest.yml` schema is refused; the authentic feed shape is accepted | `tests/unit/autoUpdater.test.ts`, `tests/unit/updateFeedWorkflow.test.mjs` |
| Deep-link **grammar** (host set, id/token charsets, length caps, traversal and look-alike folds, redaction) | `tests/unit/deepLinkValidator.test.ts`, `tests/unit/deepLinkRouteContract.test.ts` |
| Window-geometry **math** against fabricated display lists (`resolveBootBounds`, `boundsOnScreen`, `clampBoundsToDisplays`) | `tests/unit/windowBounds.test.ts`, `tests/unit/windowRestore`-era pins |
| DPAPI **envelope bytes** against a mocked `safeStorage` | `tests/unit/mainSecretCustody.test.ts`, `tests/unit/secretStore.test.ts` |
| IPC doc-table ↔ live-registration equivalence, tray/menu/thumbar construction, mirror zeroing on `render-process-gone` | `tests/unit/ipcChannels.test.ts`, `tests/unit/menuTraySurfaces.test.ts`, `tests/unit/thumbar.test.ts` |
| Packaging legs (NSIS + APPX x64/ARM64), single `SHA256SUMS.txt` asset, tag/`package.json` version + CHANGELOG-fold drift, boot of the packaged asar | `build.yml` (`lint`/`typecheck`/`test`/`smoke`/`audit`/`build`/`version-check`), `tests/unit/buildAssetGate.test.mjs`, `tests/unit/releaseWorkflowHygiene.test.mjs`, `tests/smoke/asarBoot.spec.ts` |

Everything that is *shell* behavior — what the registry actually holds, what the
tray renders, what `powercfg` reports, what SmartScreen shows, what a second
process does — is below the line and belongs to this checklist.

## Setup for a sign-off pass

- A Windows 11 x64 machine (and, for QA-005/QA-004, a second display and a
  125/150/200 %-scaled one), **not** a dev box used for the build.
- The exact artifacts of the tag release: `Phlix-Setup-<version>.exe`, the
  installer `.blockmap`, `latest.yml`, `SHA256SUMS.txt`, and the x64 `.appx` for
  the Store-channel arm.
- A terminal **as administrator** (for `powercfg /requests`) and a plain user
  terminal (for `reg query`, `start phlix://…`, `Get-FileHash`).
- A **second local Windows user profile** (QA-008 roaming arm).
- A way to kill a *child* process by PID — Process Explorer or Task Manager's
  details view (QA-010). `taskkill /f /im Phlix.exe` kills main too and makes a
  real bug look like a clean exit.
- A previous version N installed, and a feed carrying N+1 (QA-002). With no
  older stable release on the feed, say so on the row instead of pretending the
  arm ran.
- Close other media apps (QA-006) so the SMTC card is unambiguous.

## Row index

| Row | Scenario | Class |
|---|---|---|
| QA-002 | Updater end-to-end × assisted NSIS | Medium |
| QA-003 | `phlix://` click-through matrix (hosts × cold/warm/hidden) | Medium |
| QA-004 | Tray / close-to-tray lifecycle | Medium |
| QA-005 | Multi-monitor, DPI-change and hotplug geometry | Low |
| QA-006 | SMTC / hardware media keys | Low |
| QA-007 | Display-sleep blocker and `powercfg /requests` leaks | Low |
| QA-008 | DPAPI envelope truth, loss and roaming | Low |
| QA-009 | Unsigned artifacts and the SmartScreen report | Low |
| QA-010 | Renderer-death recovery and mirror zeroing | Low |
| QA-011 | Action Center identity and notification click routing | Low |
| QA-012 | Single-instance pairs and hard-kill relaunch | Low |

---

## QA-002 — Updater end-to-end × assisted NSIS

*Not CI-provable because:* the policy literals and the feed guards are pinned,
but the toast → download → menu-row → wizard sequence, and the wizard running
while close-to-tray is active, need the installed app on Windows.

1. Install N from a previous release, then publish N+1 (version bump + tag) to
   the GitHub feed.
2. Launch N. First check lands roughly 5 s after ready. Expect **a toast only**
   — no silent download (`autoDownload` is `false`).
3. Accept the toast → *Download*; watch progress. Expect a downloaded toast and
   a Help-menu row reading `Restart to install Phlix {version}`; the row is
   created by `handleUpdateDownloaded` **before** the downloaded toast fires.
4. Trigger the install with the window **hidden to tray**. Expect a clean quit
   (the `isQuitting` path, tray icon gone) and then the visible assisted NSIS
   wizard — `quitAndInstall(false, false)` under `oneClick: false` — with **no
   UAC elevation surprise** (the install is per-user, `perMachine: false`).
5. Negative: cut the network, then Help → *Check for updates*. Expect silence
   (offline-class error suppression) and **no** red-herring dialog.
6. With View → *Notifications* **off**, run the same manual check. Expect the
   answer through the Download/Later modal (`answerManualCheck`), not a toast.
7. Confirm the rolling `latest` **pre-release** is never offered as an update
   (`allowPrerelease` is `false` on a stable install) while a stable tag release
   **is** offered.
8. Note on the row the signing posture actually in force (see *The law* #6).

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-003 — `phlix://` click-through matrix

*Not CI-provable because:* the parser and the emission contract are pinned here;
the OS association (the HKCU handler written only when packaged), browser /
Explorer click-through and the renderer handshake under a hidden window are not.

For **each** shipped host — `phlix://media/{id}`, `phlix://play/{id}`,
`phlix://accept-invite/{token}` (and its hub-web alias `phlix://invite/{token}`),
`phlix://server/{id}` — run **three** window states: cold (app not running),
running visible, running hidden-to-tray. (`internal` is the sixth host in
`KNOWN_HOSTS` and is notification-internal only — never OS-reachable; see
QA-011.)

1. `media` → navigates to the detail page. `play` → navigates **and** starts.
2. `accept-invite` → a native confirm appears **before** consuming
   (`confirmDeepLinkFollow`). Deny it and re-fire the same link: the token must
   still be unconsumed and re-fireable (M-WINDOWS-31).
3. In a shipped server-mode build, `server` and `accept-invite` show the
   hub-mode refusal notice (`HUB_ONLY_ROUTES`) and must **never** reach the 404
   view.
4. Malformed input — `phlix://media/../../x`, a >1024-char URL, an embedded
   null byte, a percent-double-encoded token — → one **redacted** reject dialog
   per drain, and nothing logged verbatim (check the log file, not just the UI).
5. Same valid link twice inside the 2000 ms dedupe window → delivered once.
6. Burst: fire more than `MAX_PENDING_DEEPLINKS` (32) links while the renderer
   is down → the queue drops over-cap entries with a redacted log line, and the
   30/min delivery gate holds; nothing throws.
7. Registry truth: `reg query HKCU\Software\Classes\phlix\shell\open\command`
   exists for the NSIS install, and is **absent** for a package-identity
   (`.appx`) install — `hasMsixPackageIdentity()` skips registration there.
8. Near-miss path arm: install NSIS into a directory whose name contains the
   literal segment `WindowsApps` (e.g. `C:\WindowsApps-test\Phlix`) and confirm
   registration still happens — the packaged-identity check is a path heuristic
   and must not mistake such an install for a Store package.
9. Store-channel arm: sideload the `.appx` and confirm `start phlix://media/ABC`
   activates it through the manifest. The manifest/activation truth of the Store
   package is the APPX-identity row the Store runbook owns — see
   `docs/signing.md`, *Microsoft Store Submission Identity*.
10. Say on the row **how** the links were produced. No estate producer emits
    `phlix://` today, so every click-through here is hand-typed; do not record a
    "live E2E from the hub" that did not happen.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-004 — Tray / close-to-tray lifecycle

*Not CI-provable because:* there is no system tray on a Linux host and the CI
Windows runner never installs the app.

1. Play a video, press **X**. Expect the window to **hide**, not quit, and
   audio/SyncPlay to continue (`backgroundThrottling: false`).
2. Single-click the tray icon → restore. Double-click rapidly → exactly **one**
   sane restore, no hide/show flip-flop (`restoreWindow` is burst-safe).
3. With nothing playing, open the tray menu: *Play/Pause* and *Stop* are greyed.
   Start playback → both enabled. Press *Stop* → greyed again and the tooltip
   reverts to idle.
4. Tooltip text: `Phlix` at idle, `Phlix — playing` during playback, and it
   must not thrash (the update is change-gated, M-WINDOWS-37).
5. Taskbar thumbbar buttons are present at `ready-to-show` and mirror the same
   transport state.
6. Uncheck *Minimize to tray* in View, press **X** → real quit: tray icon gone,
   single-instance lock released, and a second launch cold-boots.
7. At 125 %, 150 % and 200 % display scaling, and with a dark taskbar: tray and
   taskbar icons render crisp (the shell picks the multi-size `build/icon.ico`
   entry; the 16 px PNG is the fallback). A blurry icon is a
   `scripts/generate-icons.mjs` regression — file it as one.
8. Tray *Quit* while a download is staged still leaves the app able to relaunch.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-005 — Multi-monitor, DPI-change and hotplug geometry

*Not CI-provable because:* the geometry math is unit-tested against fabricated
display lists; real DIP ↔ device-pixel behavior is not.

1. Move the window straddling primary/secondary, quit, **disconnect** the
   secondary, relaunch. Expect the window visible and clamped onto a live
   display — never phantom-offscreen.
2. Maximize on a 150 %-scaled display, quit, relaunch. The titlebar must stay
   grabbable (the maximized-outset tolerance in `boundsOnScreen`).
3. Change display scaling **while running**, then restore from tray. The
   clamp-after-raise probe in `clampBoundsToDisplays` keeps it reachable.
4. Save + quit on a secondary-only session (notebook lid closed), relaunch.
   Expect boot centered on the remaining screen (`resolveBootBounds`, with
   `fellBack` set on the saved-bounds rejection).
5. Hotplug a display in and out across a restart; the 250 ms debounced bounds
   save must not strand the window offscreen.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-006 — SMTC / hardware media keys

*Not CI-provable because:* there is no `navigator.mediaSession` in jsdom or on
the Linux test host, and nothing here can render the Windows volume-overlay
card.

1. Start playback in-app with other media apps closed. Hardware media keys
   (play/pause, next, previous) route into Phlix, and the SMTC card shows
   title / artist / thumbnail.
2. Press **Stop** on the card → the transport clears and the app's own player
   stops.
3. Close/clear playback in-app (the bridge's no-media arm) → the card must
   vanish or flip to *none*, never sit stale (the M-WINDOWS-22 bug class;
   `clearMediaSessionTransport`).
4. Hide to tray mid-playback → keys and card stay live.
5. Triage note: the shell installs **no** SMTC transport of its own — the
   vendored `@phlix/ui` store owns transport, metadata, `playbackState` and
   `positionState`. A regression here is upstream: file it against the pinned
   `@phlix/ui`, not against this repo's bridge.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-007 — Display-sleep blocker and `powercfg` leaks

*Not CI-provable because:* suspend/resume and the power-request table are OS
state; `powerSaveBlocker` on a headless runner proves nothing about the shell.

1. Start playback, sleep the machine (Start → Sleep, or close the lid), wake
   mid-film. Expect playback to continue and the blocker to re-arm — the
   `power:resume` event reaches the renderer, which re-derives it.
2. In an **admin** terminal during playback: `powercfg /requests` shows a
   `DISPLAY` request held by Phlix (`ensurePowerBlocker`).
3. Quit the app **while hidden to tray** and re-run `powercfg /requests`: no
   leftover Phlix display request. Run this leak check on **every** exit path —
   tray *Quit*, File → Quit, the crash-recovery dialog's reload, and after a
   `render-process-gone` (which calls `ensurePowerBlocker(false)`).
4. Sleep 10+ minutes with the window hidden during a SyncPlay group session; on
   wake the clock has re-synced (the drift law), not drifted ahead.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-008 — DPAPI envelope truth, loss and roaming

*Not CI-provable because:* the suite pins the `dpapi:v1:` envelope against a
**mocked** `safeStorage`; the real crypt32 round-trip never runs in CI.

1. Sign in on an installed build, then inspect `%APPDATA%\Phlix\config.json`
   and `secrets.json`: secret fields read `dpapi:v1:…` and **no** plaintext
   token appears anywhere on disk (search both files, and the log directory).
2. Copy the whole data directory to a **second Windows user profile** and launch
   there. Expect the undecryptable rows to report *missing* → forced re-login,
   no crash — and the original ciphertext file's bytes **unchanged** (hash it
   before and after; the law is keep-and-report, never silent destruction).
3. Log out and back in as the **same** user: the session survives (per-user
   DPAPI, not per-boot).
4. Dev-only arm, on a Linux desktop run: confirm the one-time visible
   plaintext-storage notice actually renders (`storageMode()` — the honesty
   surface, since Electron reports encryption as available with its unprotected
   basic-text backend).
5. This is the row to demand written evidence for in any security sign-off: a
   passing unit suite says nothing about crypt32.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-009 — Unsigned artifacts and the SmartScreen report

*Not CI-provable because:* SmartScreen reputation is a client-side OS verdict on
downloaded bytes; no runner produces it.

1. On a fresh VM (or after clearing the browser download cache), download
   `Phlix-Setup-<version>.exe` **and** `SHA256SUMS.txt` from the tag release.
2. `Get-FileHash .\Phlix-Setup-*.exe -Algorithm SHA256` matches the sums file.
3. Run it: SmartScreen's "Windows protected your PC" with publisher **Unknown**
   must appear, with *More info* → *Run anyway* reachable. It appearing is the
   **expected** result today — and the README section *First run: "Windows
   protected your PC"* must still describe exactly that.
4. After an auto-update wizard install, the installed `Phlix.exe` file
   properties show **no** digital signature. That is acceptable only while
   `docs/signing.md` and the `package.json` `flipGate` say signing is inactive.
5. Flip law: the moment `AUTHENTICODE_CERT` lands, rows 3–4 invert — SmartScreen
   must **not** appear and the installed exe must carry the signature — and this
   file, `docs/signing.md` and the flip-gate block rotate in that same change.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-010 — Renderer-death recovery and mirror zeroing

*Not CI-provable because:* it is only observable by killing a real child process
on real hardware; the unit pin drives the event, not the OS.

1. Play media, then kill the **renderer child** — the `--type=renderer` process
   whose parent is the Phlix main process (Process Explorer / Task Manager
   details view). Do **not** use `taskkill /f /im Phlix.exe`: that kills main
   too, which looks like a crash-free exit and hides the bug class.
2. Expect the crash-recovery dialog (`crashRecoveryDialog`), and *Reload* to
   restore a usable session. Confirm the auth token really survived the reload
   via the DPAPI vault rather than a re-login.
3. While the window is dead, the tray tooltip shows **idle**, not a stale
   `Phlix — playing`, and the tray/thumbar transport rows are greyed — the
   mirror contract on `render-process-gone`.
4. `powercfg /requests` afterwards shows no stale Phlix `DISPLAY` blocker
   (cross-check QA-007 step 3).
5. Confirm the log holds a scrubbed entry (`scrubErrorForLog`) and that the app
   kept running after the unhandled event — the log-and-continue posture
   (M-WINDOWS-09), not a silent swallow.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-011 — Action Center identity and notification click routing

*Not CI-provable because:* Windows 11 has changed tile semantics twice since
this code was written, and a deferred Action Center click is exactly the class a
unit test never sees.

1. Hide to tray, trigger an update-available toast, click it → the window
   restores **and** lands on the update route.
2. Same toast, **do not** click. Open Start → Notifications & actions → Action
   Center and click the queued tile later → the same restore + routing.
3. Turn **Do not disturb** on: toasts queue silently, and the Action Center
   click still works.
4. Turn the app's View → *Notifications* preference off: the update flow falls
   back to the modal path (cross-check QA-002 step 6).
5. Malformed `clickAction` (dev build, devtools) → **restore only**: no
   navigation, no throw.
6. **Identity:** the toast is attributed to Phlix — its display name and icon,
   grouped with the Start-menu shortcut rather than a host executable — and
   appears under Phlix in Settings → System → Notifications. On an NSIS install
   that identity comes from the packaged `app.setAppUserModelId` claim matching
   `build.nsis.appUserModelId`; on a package-identity (`.appx`) install the AUMID
   comes from the AppxManifest and the runtime claim is deliberately skipped, so
   check **both** channels and record which one you were on.
7. Cross-check with QA-002: notification-off must never strand the update flow
   with no visible answer.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

## QA-012 — Single-instance pairs and hard-kill relaunch

*Not CI-provable because:* the lock API is unit-covered, but the *shell*
behavior of a second process — silent exit, focus restore, stale-lock cleanup —
is OS behavior.

1. Launch, hide to tray, then double-click the Start-menu shortcut again. Expect
   the second process to exit **silently**: no second window, no tray-icon
   churn, no "already running" dialog — and the first window restored and
   focused (`requestSingleInstanceLock` + the second-instance handler).
2. Repeat from a terminal: `start "" "C:\Program Files\…\Phlix.exe" phlix://media/ABC`
   → restore **and** route (the URI handoff on the second-instance arm).
3. With *Minimize to tray* **off**, close the window → full quit (`window-all-closed`
   → `app.quit`): tray icon gone, lock released, next launch cold-boots to the
   saved bounds.
4. Hard-kill arm (the one no other row implies): `taskkill /f` the **main**
   process while hidden to tray, then relaunch immediately. The next launch must
   succeed — no stale-lock or stale-named-pipe residue.
5. Repeat step 4 with a deep link on the command line of the relaunched process;
   the handoff still works after a hard kill.

**Sign-off:** ☐ pass ☐ fail ☐ N/A — machine: ______ date: ______ build: ______

---

## Promotion record

One block per release; copy it, do not edit history.

| Field | Value |
|---|---|
| Version / tag | `v`______ |
| Commit the tag points at | ______ |
| Installer SHA256 (from `SHA256SUMS.txt`) | ______ |
| Machine(s) used (OS build, GPU, scaling, monitors) | ______ |
| Rows signed off | QA-002 … QA-012: ______ of 11 |
| Rows failed (with finding link) | ______ |
| Rows N/A (with reason) | ______ |
| Signing posture at sign-off | unsigned / signed |
| **Decision** | ☐ promote to stable ☐ keep pre-release ☐ withdraw |
| Owner signature + date | ______ |

**Rule:** the release may be left non-prerelease only when every row is answered
and the decision line says *promote*.

## Where this file is linked from

- README, *Release process* — the procedure stops at CI and names this gate.
- `AGENTS.md`, *CI* — the release law, so an agent never "automates" a row.
- `docs/security-posture.md` — the updater-trust posture these rows evidence.
