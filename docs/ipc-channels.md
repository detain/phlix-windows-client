# IPC Channel Reference

Every channel is documented with its direction, payload/return types, handler location,
preload bridge method, and renderer call sites. This document is load-bearing —
`tests/unit/ipcChannels.test.ts` pins it four ways (R-WINDOWS-03): the table enumerates
every live channel with its true direction, each row's Main Handler coordinates equal the
live registration-site set exactly, every cited renderer line really calls the row's
preload method, and the prose counts match the measured inventories. Coordinates are
`src/main/index.ts` lines in the parentheses; renderer sites are `file:line`.

A fifth leg (M-WINDOWS-39) covers the third question the pairing pins never asked:
which preload wrappers have NO renderer consumer. That set is not hidden in "preload-only"
prose — it is an explicit named inventory with per-method retention rationale in
`tests/unit/ipcChannels.test.ts` (`PRELOAD_SHELL_ONLY`), so a new silent orphan or a
retired wrapper left behind both redden the suite.

## Channel Table

| Channel | Direction | Payload | Return | Main Handler | Preload Method | Renderer Call Sites |
|---|---|---|---|---|---|---|
| `get-app-path` | invoke | none | `string` | `ipcMain.handle` (1647) | `getAppPath` | Not directly called by renderer; preload-only |
| `get-version` | invoke | none | `string` | `ipcMain.handle` (1655) | `getVersion` | Not directly called by renderer; preload-only |
| `set-always-on-top` | send | `boolean` | — | `ipcMain.on` (1663) | `setAlwaysOnTop` | Not directly called by renderer; preload-only |
| `minimize-to-tray` | send | none | — | `ipcMain.on` (1671) | `minimizeToTray` | Not directly called by renderer; preload-only |
| `tray:get-minimize-to-tray` | invoke | none | `boolean` | `ipcMain.handle` (1682) | `getMinimizeToTray` | Not directly called by renderer; preload-only |
| `tray:set-minimize-to-tray` | send | `boolean` | — | `ipcMain.on` (1692) | `setMinimizeToTray` | Not directly called by renderer; preload-only |
| `hub:get-config` | invoke | none | `HubConfig` | `ipcMain.handle` (1712) | `hubGetConfig` | `src/renderer/main.ts:613` & `src/renderer/resolveConfig.ts:17` |
| `hub:set-config` | invoke | `HubConfigPartial` | `boolean` | `ipcMain.handle` (1737) | `hubSetConfig` | Not directly called by renderer; preload-only |
| `app:get-server-url` | invoke | none | `string \| null` | `ipcMain.handle` (1774) | `getServerUrl` | `src/renderer/main.ts:615` & `src/renderer/resolveConfig.ts:19` |
| `app:set-server-url` | invoke | `string` | `boolean` | `ipcMain.handle` (1782) | `setServerUrl` | `src/renderer/main.ts:854` |
| `app:check-server-version` | invoke | `{ apiBase: string }` | `ServerVersionCheck` | `ipcMain.handle` (1802) | `checkServerVersion` | `src/renderer/main.ts:679, 807, 824` |
| `app:get-device-id` | invoke | none | `string` | `ipcMain.handle` (1869) | `getDeviceId` | `src/renderer/main.ts:614` |
| `notification:show` | invoke | `{ title: string; body: string; clickAction?: string }` | `boolean` | `ipcMain.handle` (2276) | `showNotification` | `src/renderer/main.ts:698, 820, 964` (M-WINDOWS-39: the incompatible-server boot reply is this channel's consumer; main-side gates per M-WINDOWS-33/40) |
| `theme:set-launch-background` | invoke | `string` (validated `#rgb`/`#rrggbb`) | `boolean` | `ipcMain.handle` (2305) | `setLaunchBackground` | `src/renderer/launchThemeReporter.ts:22` (WIN-52: active theme `--bg` mirrored for the next launch's BrowserWindow backgroundColor) |
| `gpu:get-disable-hardware-acceleration` | invoke | none | `boolean` | `ipcMain.handle` (2317) | `getDisableHardwareAcceleration` | Not directly called by renderer; preload-only |
| `gpu:set-disable-hardware-acceleration` | invoke | `boolean` | `void` | `ipcMain.handle` (2325) | `setDisableHardwareAcceleration` | Not directly called by renderer; preload-only |
| `gpu:get-feature-status` | invoke | none | `GPUFeatureStatus` | `ipcMain.handle` (2336) | `getGpuFeatureStatus` | Not directly called by renderer; preload-only |
| `update:check-for-updates` | invoke | none | `UpdateState` | `ipcMain.handle` (2357) | `checkForUpdates` | Not directly called by renderer; preload-only |
| `update:get-status` | invoke | none | `UpdateState` | `ipcMain.handle` (2387) | `getUpdateStatus` | Not directly called by renderer; preload-only |
| `thumbar:update` | send | `{ playing: boolean }` | — | `ipcMain.on` (2037) | `updateThumbar` | `src/renderer/electronBridge.ts:153, 354` |
| `playback:progress` | send | `{ current: number; total: number }` | — | `ipcMain.on` (2046) | `setPlaybackProgress` | `src/renderer/electronBridge.ts:168, 180, 355, 381, 390` |
| `power:update` | send | `{ playing: boolean }` | — | `ipcMain.on` (2086) | `updatePowerBlocker` | `src/renderer/electronBridge.ts:154, 357` |
| `shell:renderer-error` | send | `{ kind: 'error' \| 'rejection'; message: string; source: string; lineno: number; colno: number }` | — | `ipcMain.on` (2130) | `reportRendererError` | `src/renderer/main.ts:119` (S-windows-08: module-scope window error/unhandledrejection listeners funnel through one forwarder; main validates m4/m5, caps message/source, dedups per a 60s suppression window with a capped fingerprint map, and persists via the electron-log file transport) |
| `deeplink:ready` | send | none | — | `ipcMain.on` (374) | `notifyDeeplinkReady` | `src/renderer/main.ts:987` (M-WINDOWS-06: fires only after `onDeeplink` subscribed; main drains its pending-deeplink queue on it) |
| `deeplink:teardown` | send | none | — | `ipcMain.on` (397) | `notifyDeeplinkTeardown` | `src/renderer/main.ts:72` (S-windows-11: `cleanupRenderer` announces receiver removal BEFORE unsubscribing; main flips readiness so later links park in the pending queue and replay on the next `deeplink:ready`) |
| `vault:get` | sendSync | `{ key: string }` | `string \| null` | `ipcMain.on` (1938) | `vaultGet` | `src/renderer/safeStorageTokenStore.ts:78, 120, 135` — M-WINDOWS-11 DPAPI token vault (sync by @phlix/ui TokenStore contract; sender-pinned to the current main window) |
| `vault:set` | sendSync | `{ key: string; value: string }` | `boolean` | `ipcMain.on` (1952) | `vaultSet` | `src/renderer/safeStorageTokenStore.ts:79, 150` — M-WINDOWS-11 |
| `vault:delete` | sendSync | `{ key: string }` | `boolean` | `ipcMain.on` (1971) | `vaultDelete` | `src/renderer/safeStorageTokenStore.ts:80, 174` — M-WINDOWS-11 |
| `vault:is-available` | sendSync | none | `boolean` | `ipcMain.on` (1990) | `vaultIsAvailable` | `src/renderer/safeStorageTokenStore.ts:81` & `src/renderer/main.ts:647, 650` — M-WINDOWS-11 |
| `deeplink:open` | push | `string` | — | `webContents.send` (259) | `onDeeplink` | `src/renderer/main.ts:977, 978` |
| `media-play-pause` | push | none | — | `webContents.send` (985, 1291, 1362) | `onMediaPlayPause` | `src/renderer/electronBridge.ts:344` |
| `media-stop` | push | none | — | `webContents.send` (1292, 1363) | `onMediaStop` | `src/renderer/electronBridge.ts:371` |
| `media-rewind` | push | none | — | `webContents.send` (979, 1365) | `onMediaRewind` | `src/renderer/electronBridge.ts:377` |
| `media-forward` | push | none | — | `webContents.send` (991, 1366) | `onMediaForward` | `src/renderer/electronBridge.ts:386` |
| `open-settings` | push | none | — | `webContents.send` (1589) | `onOpenSettings` | `src/renderer/electronBridge.ts:395` |
| `update:available` | push | `{ version: string }` | — | `webContents.send` (1099) | `onUpdateAvailable` | No renderer subscriber; the preload listener exists for API completeness (updater UX is main-driven) |
| `update:progress` | push | `{ percent: number }` | — | `webContents.send` (1156) | `onUpdateProgress` | No renderer subscriber; the preload listener exists for API completeness (updater UX is main-driven) |
| `power:suspend` | push | — | — | `webContents.send` (2683) | `onPowerSuspend` | No renderer subscriber yet — the vendored ui's wake consumer (force-reconnect + SyncPlay clock re-anchor) is an upstream seam; signal wire shipped (M8) |
| `power:resume` | push | — | — | `webContents.send` (2693) | `onPowerResume` | As `power:suspend` (M8); on resume main ALSO re-asserts the display-sleep blocker when media believed itself playing |
| `update:downloaded` | push | `{ version: string }` | — | `webContents.send` (1058) | `onUpdateDownloaded` | No renderer subscriber; the preload listener exists for API completeness (updater UX is main-driven) |

## Behavioral Tests

The pairing test (`tests/unit/ipcChannels.test.ts`) enforces bidirectional contract
correctness for all 40 channels (16 invoke + 9 send + 4 sendSync + 11 push):
preload invoke → main handle, preload send → main on, preload sendSync → main on,
main webContents.send → preload on, plus the doc-currency pins above.

The `describe('behavioral round-trips')` block samples 3 invoke channels and 4 send
channels through the real preload surface, verifying correct channel + payload dispatch;
the remaining invoke/send channels are covered by the pairing and inventory pins. The
9 send channels are fire-and-forget (`ipcRenderer.send` / `ipcMain.on`) and cannot
produce a round-trip response — they are verified by the pairing test. The 4 sendSync
channels (M-WINDOWS-11 vault, `ipcRenderer.sendSync` / `ipcMain.on` + `event.returnValue`)
are round-trip by protocol; their behavior is pinned in
`tests/unit/mainSecretCustody.test.ts` against the real main-process handlers. The 11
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
- All 11 push channels have matching preload `ipcRenderer.on` listeners.
- No `any` payload types exist in any channel definitions.
