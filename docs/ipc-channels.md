# IPC Channel Reference

Every channel is documented with its direction, payload/return types, handler location,
preload bridge method, and renderer call sites. This document is load-bearing —
`tests/unit/ipcChannels.test.ts` pins it four ways (R-WINDOWS-03): the table enumerates
every live channel with its true direction, each row's Main Handler coordinates equal the
live registration-site set exactly, every cited renderer line really calls the row's
preload method, and the prose counts match the measured inventories. Coordinates are
`src/main/index.ts` lines in the parentheses; renderer sites are `file:line`.
Since windows-024 (S-win-042) the four media-* push sites are consolidated in
this file's `transportSenders` block — the thumbar/tray/Playback click bodies
that fire them live in `src/main/transportSurfaces.ts` and call those closures.

A fifth leg (M-WINDOWS-39) covers a question the four legs above never ask:
which preload wrappers have NO renderer consumer. That set is not hidden in "preload-only"
prose — it is an explicit named inventory with per-method retention rationale in
`tests/unit/ipcChannels.test.ts` (`PRELOAD_SHELL_ONLY`), so a new silent orphan or a
retired wrapper left behind both redden the suite.

## Channel Table

| Channel | Direction | Payload | Return | Main Handler | Preload Method | Renderer Call Sites |
|---|---|---|---|---|---|---|
| `get-app-path` | invoke | none | `string` | `ipcMain.handle` (2106) | `getAppPath` | Not directly called by renderer; preload-only |
| `get-version` | invoke | none | `string` | `ipcMain.handle` (2114) | `getVersion` | Not directly called by renderer; preload-only |
| `set-always-on-top` | send | `boolean` | — | `ipcMain.on` (2122) | `setAlwaysOnTop` | Not directly called by renderer; preload-only |
| `minimize-to-tray` | send | none | — | `ipcMain.on` (2130) | `minimizeToTray` | Not directly called by renderer; preload-only |
| `tray:get-minimize-to-tray` | invoke | none | `boolean` | `ipcMain.handle` (2141) | `getMinimizeToTray` | Not directly called by renderer; preload-only |
| `tray:set-minimize-to-tray` | send | `boolean` | — | `ipcMain.on` (2151) | `setMinimizeToTray` | Not directly called by renderer; preload-only |
| `hub:get-config` | invoke | none | `HubConfig` | `ipcMain.handle` (2171) | `hubGetConfig` | `src/renderer/main.ts:736` & `src/renderer/resolveConfig.ts:17` |
| `hub:set-config` | invoke | `HubConfigPartial` | `boolean` | `ipcMain.handle` (2196) | `hubSetConfig` | Not directly called by renderer; preload-only |
| `app:get-server-url` | invoke | none | `string \| null` | `ipcMain.handle` (2233) | `getServerUrl` | `src/renderer/main.ts:738` & `src/renderer/resolveConfig.ts:19` |
| `app:set-server-url` | invoke | `string` | `boolean` | `ipcMain.handle` (2241) | `setServerUrl` | `src/renderer/main.ts:1039` (S-win-015: the boolean is consumed — the connect-screen persist awaits the verdict through `persistChosenBase`, which gates the sealed reseat stamp advance; the two recovery-screen "change server" arms await it directly at :651/:1367) |
| `app:check-server-version` | invoke | `{ apiBase: string }` | `ServerVersionCheck` | `ipcMain.handle` (2261) | `checkServerVersion` | `src/renderer/main.ts:849, 988, 1005` |
| `app:get-device-id` | invoke | none | `string` | `ipcMain.handle` (2339) | `getDeviceId` | `src/renderer/main.ts:737` |  |
| `notification:show` | invoke | `{ title: string; body: string; clickAction?: string }` | `boolean` | `ipcMain.handle` (2899) | `showNotification` | `src/renderer/main.ts:868, 1001, 1222` (M-WINDOWS-39: the incompatible-server boot reply is this channel's consumer; main-side gates per M-WINDOWS-33/40) |
| `theme:set-launch-background` | invoke | `string` (validated `#rgb`/`#rrggbb`) | `boolean` | `ipcMain.handle` (2928) | `setLaunchBackground` | `src/renderer/launchThemeReporter.ts:22` (WIN-52: active theme `--bg` mirrored for the next launch's BrowserWindow backgroundColor) |
| `gpu:get-disable-hardware-acceleration` | invoke | none | `boolean` | `ipcMain.handle` (2940) | `getDisableHardwareAcceleration` | `src/renderer/gpuEscapeHatch.ts:149` (S-win-043 / windows-075: the GPU escape-hatch dialog's initial read-back and its confirm-after-write read at :159) |
| `gpu:set-disable-hardware-acceleration` | invoke | `boolean` | `void` | `ipcMain.handle` (2948) | `setDisableHardwareAcceleration` | `src/renderer/gpuEscapeHatch.ts:157` (S-win-043: the dialog's checkbox write — first user-facing producer of the preference) |
| `gpu:get-feature-status` | invoke | none | `GPUFeatureStatus` | `ipcMain.handle` (2959) | `getGpuFeatureStatus` | Not directly called by renderer; preload-only |
| `update:check-for-updates` | invoke | none | `UpdateState` | `ipcMain.handle` (2980) | `checkForUpdates` | Not directly called by renderer; preload-only |
| `update:get-status` | invoke | none | `UpdateState` | `ipcMain.handle` (3017) | `getUpdateStatus` | Not directly called by renderer; preload-only |
| `thumbar:update` | send | `{ playing: boolean }` | — | `ipcMain.on` (2529) | `updateThumbar` | `src/renderer/electronBridge.ts:213, 424` |
| `playback:progress` | send | `{ current: number; total: number; live: boolean }` | — | `ipcMain.on` (2562) | `setPlaybackProgress` | `src/renderer/electronBridge.ts:228, 244, 429, 461, 472` |
| `power:update` | send | `{ playing: boolean }` | — | `ipcMain.on` (2637) | `updatePowerBlocker` | `src/renderer/electronBridge.ts:214, 431, 510` |
| `shell:renderer-error` | send | `{ kind: 'error' \| 'rejection'; message: string; source: string; lineno: number; colno: number }` | — | `ipcMain.on` (2688) | `reportRendererError` | `src/renderer/main.ts:131` (S-windows-08: module-scope window error/unhandledrejection listeners funnel through one forwarder; main validates m4/m5, caps message/source, dedups per a 60s suppression window with a capped fingerprint map, and persists via the electron-log file transport) |
| `deeplink:ready` | send | none | — | `ipcMain.on` (477) | `notifyDeeplinkReady` | `src/renderer/main.ts:1252` (M-WINDOWS-06: fires only after `onDeeplink` subscribed; main drains its pending-deeplink queue on it) |
| `deeplink:teardown` | send | none | — | `ipcMain.on` (500) | `notifyDeeplinkTeardown` | `src/renderer/main.ts:84` (S-windows-11: `cleanupRenderer` announces receiver removal BEFORE unsubscribing; main flips readiness so later links park in the pending queue and replay on the next `deeplink:ready`) |
| `vault:get` | sendSync | `{ key: string }` | `string \| null` | `ipcMain.on` (2412) | `vaultGet` | `src/renderer/safeStorageTokenStore.ts:78, 128, 143` — M-WINDOWS-11 DPAPI token vault (sendSync because the `@phlix/ui` `TokenStore` contract is synchronous — the async-path estate ask is tracked in `docs/decisions/007-cross-repo-duplication-proposals.md` proposal 3; sender-pinned to the current main window) |
| `vault:set` | sendSync | `{ key: string; value: string }` | `boolean` | `ipcMain.on` (2432) | `vaultSet` | `src/renderer/safeStorageTokenStore.ts:79, 158` — M-WINDOWS-11 |
| `vault:delete` | sendSync | `{ key: string }` | `boolean` | `ipcMain.on` (2457) | `vaultDelete` | `src/renderer/safeStorageTokenStore.ts:80, 182` — M-WINDOWS-11 |
| `vault:is-available` | sendSync | none | `boolean` | `ipcMain.on` (2478) | `vaultIsAvailable` | `src/renderer/safeStorageTokenStore.ts:81` & `src/renderer/main.ts:790, 793` — M-WINDOWS-11 |
| `deeplink:open` | push | `string` | — | `webContents.send` (285) | `onDeeplink` | `src/renderer/main.ts:1242, 1243` |
| `media-play-pause` | push | none | — | `webContents.send` (1263) | `onMediaPlayPause` | `src/renderer/electronBridge.ts:414` |
| `media-stop` | push | none | — | `webContents.send` (1264) | `onMediaStop` | `src/renderer/electronBridge.ts:447` |
| `media-rewind` | push | none | — | `webContents.send` (1265) | `onMediaRewind` | `src/renderer/electronBridge.ts:453` |
| `media-forward` | push | none | — | `webContents.send` (1266) | `onMediaForward` | `src/renderer/electronBridge.ts:466` |
| `open-settings` | push | none | — | `webContents.send` (2039) | `onOpenSettings` | `src/renderer/electronBridge.ts:477` |
| `power:resume` | push | — | — | `webContents.send` (3603) | `onPowerResume` | `src/renderer/electronBridge.ts:509` (phlix-windows-006 / S-windows-04: the bridge subscribes — on wake it re-derives media truth with `player.playing && hasPlayableMedia(player)` and re-asserts the display-sleep blocker through the validated `power:update` send; a ghost `playing` flag with no media loaded can no longer re-arm the blocker, and main dropped its blind `ensurePowerBlocker(true)` re-arm) |

## Behavioral Tests

The pairing test (`tests/unit/ipcChannels.test.ts`) enforces bidirectional contract
correctness for all 36 channels (16 invoke + 9 send + 4 sendSync + 7 push):
preload invoke → main handle, preload send → main on, preload sendSync → main on,
main webContents.send → preload on, plus the doc-currency pins above.

The `describe('behavioral round-trips')` block samples 3 invoke channels and 4 send
channels through the real preload surface, verifying correct channel + payload dispatch;
the remaining invoke/send channels are covered by the pairing and inventory pins. The
9 send channels are fire-and-forget (`ipcRenderer.send` / `ipcMain.on`) and cannot
produce a round-trip response — they are verified by the pairing test. The 4 sendSync
channels (M-WINDOWS-11 vault, `ipcRenderer.sendSync` / `ipcMain.on` + `event.returnValue`)
are round-trip by protocol; their behavior is pinned in
`tests/unit/mainSecretCustody.test.ts` against the real main-process handlers. The 7
push channels (main→renderer via `webContents.send`) are verified by the pairing test;
listener registration is tested for 3 of them in the `push channels` block. The
`deeplink:open` channel is verified by the pairing test and the doc-currency pins only.

## Notes

- `HubConfig` type: `{ hubUrl: string | null; activeServerId: string | null; connectionMode: string | null }`
- `HubConfigPartial` type: `{ hubUrl?: string; activeServerId?: string; connectionMode?: string }`
- `UpdateState` type: the shared updater state object (`status`, `version`, progress fields) — declared at `src/main/index.ts` (the updater section).
- Invoke channels return `Promise<T>` via `ipcRenderer.invoke`; send channels are fire-and-forget via `ipcRenderer.send`.
- Push channels (main→renderer) use `webContents.send` in main and `ipcRenderer.on` in preload.
- Preload bridge methods return cleanup functions for `on*` listeners (returns `() => void`).
- All 16 invoke channels have matching main-process `ipcMain.handle` handlers.
- All 9 send channels have matching main-process `ipcMain.on` handlers.
- All 4 sendSync channels (M-WINDOWS-11 vault) have matching main-process `ipcMain.on` handlers answering via `event.returnValue`.
- All 7 push channels have matching preload `ipcRenderer.on` listeners.
- No `any` payload types exist in any channel definitions.
