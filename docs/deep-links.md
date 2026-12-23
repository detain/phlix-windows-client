# Deep Links

Phlix for Windows supports the `phlix://` URL protocol for deep linking into specific app sections.

## URL Grammar

```text
phlix://<host>/<value>
```

### Supported Hosts

| Host | Internal Route | Example URL | Description |
|------|---------------|-------------|-------------|
| `media` | `/app/media/{id}` | `phlix://media/abc123` | Navigate to a media item |
| `play` | `/app/player/{id}` | `phlix://play/abc123` | Start playback of an item |
| `accept-invite` | `/app/accept-invite/{token}` | `phlix://accept-invite/abc_123` | Accept an invitation token |
| `invite` | `/app/accept-invite/{token}` | `phlix://invite/abc_123` | Accept an invitation token — hub-web mint grammar (windows-077): the validator rewrites this foreign form to the local accept route, so a link minted in either grammar reaches the desktop accept page |
| `server` | `/app/server/{id}` | `phlix://server/abc123` | Navigate to a server |

> Every target above is a route record that actually exists: `media`/`play`
> ship inside the vendored `@phlix/ui` router (no literal `/play` route exists —
> `phlix://play/{id}` maps to the player route `/app/player/{id}`),
> `accept-invite`/`server` are
> hub-mode routes registered by this repo — but they register only while
> hub mode runs, and hub mode is not enterable in the shipped build
> (`hub:set-config` has zero callers, no upstream connection form; see
> README *Hub Mode (not yet enterable)* and `tests/unit/hubModeStatus.test.ts`)
> [M-WINDOWS-17]. Every launch today boots server mode, so those two arms
> parse fine but are refused before navigation for every real user: the
> renderer's hub-only gate (`src/renderer/main.ts`, `HUB_ONLY_ROUTES`) shows a
> native "This link belongs to a Phlix Hub" notice (`deeplink.*` in
> `src/renderer/i18n/windows-own/`; invites: open the link in the browser
> where it arrived; with notifications off the refusal is only logged) and
> never pushes the route (were it pushed, the router
> would fall to the `/app/:pathMatch(.*)*` 404 view). They stay
> refused on this client until hub mode becomes enterable in a shipped
> build — see README *Hub Mode (not yet enterable)*. All app routes live
> under the `/app` history
> base; an unprefixed path would only match the 404 catch-all. The
> parser ↔ route-record pin (built over the hub route set) lives in
> `tests/unit/deepLinkRouteContract.test.ts`.

> **Note:** The `'internal'` host is also accepted by the parser (for notification click-action routing) but is omitted from this table as it is an implementation detail, not a user-facing link type. It is not a bypass: an internal path is emitted only when it is exactly `/app` or rooted at a `/app/` path-segment boundary (`/appevil` is refused), and it runs through the same traversal, null-byte and length gates (≤1024 chars) as every other host — so every path the parser accepts resolves to at least the `/app/:pathMatch(.*)*` 404 view in every app mode, and the renderer is never handed a dead off-base path [M-WINDOWS-15].

> **Grammar alignment (phlix-windows-077):** the hub web-ui registers its
> accept route as `/app/invite/:token`, the desktop one as
> `/app/accept-invite/:token`. Rather than duplicate the record, the desktop
> validator rewrites the foreign `invite` mint shape to the local route, so
> both grammars land on the same accept page and the local record stays the
> single registered grammar. The consent gate and log redaction cover the
> alias: the rewrite happens before classification, and the redactor's fold
> marker is the shorter `invite` (contained in every `accept-invite` fold),
> so a token riding either spelling never reaches a log line or dialog raw.

> **No producer today (finding phlix-windows-070):** Nothing in the estate mints
> `phlix://` URLs today — a `grep` for `phlix://` over `phlix-server/src`,
> `phlix-hub/src` and `phlix-ui/src` returns zero hits. Hub invites in
> particular are **https hub links** (the hub builds the share URL from its
> base URL: `InviteLinkHandler::createInviteLink()` produces
> `<hub-base-url>/invite/<token>`), meant to be opened in a browser; the hub
> never hands out a `phlix://accept-invite/...` URL, and no server/hub
> surface produces `phlix://media/...`, `phlix://play/...` or
> `phlix://server/...` either. The grammar above is what the app *accepts*,
> not what anything *emits*: links arrive only from outside the estate
> (manually typed, external tooling, or a future producer). The hub-mode
> arms in particular are refused with the honest notice described above on
> every launch today, and the refusal telemetry (redacted log lines plus the
> one-per-drain dialog) stays exactly as documented.

## Value Formats

| Host | Format | Allowed Characters |
|------|--------|-------------------|
| `media` | ID | Alphanumeric + dash (`[a-zA-Z0-9-]`) |
| `play` | ID | Alphanumeric + dash (`[a-zA-Z0-9-]`) |
| `accept-invite` | Token | Base64url-compatible (`[a-zA-Z0-9_-]`) |
| `invite` | Token | Base64url-compatible (`[a-zA-Z0-9_-]`) — same charset and ≤256-char cap as `accept-invite`; the alias never loosens the token law |
| `server` | ID | Alphanumeric + dash (`[a-zA-Z0-9-]`) |

> **Invite-token cap:** `accept-invite`/`invite` tokens are additionally bounded
> by `MAX_TOKEN_LENGTH = 256` in `src/main/deepLinkValidator.ts`: a value that
> passes the base64url charset but runs longer than 256 characters is rejected
> with its own redacted `[deeplink]` warn line. The cap is a length ceiling on
> the raw token value, so it holds for either spelling of the invite grammar.

## Validation Rules

1. **Protocol**: Only `phlix:` is accepted
2. **Host**: Must be one of the known hosts listed above
3. **Value**: Must not be empty and must match the required format for that host
4. **Security**: Path traversal attempts (`../`), null byte injection, and other suspicious patterns are rejected and logged

All rejections are logged with `[deeplink]` prefix at warn level — and logging is not the only surface [M-WINDOWS-15]: a link the app received but could not route is also shown to the user. Each delivery (drain) pass that hits one or more rejections raises exactly ONE warning dialog ("Could Not Open Link"; title and message are localized from the main-process catalog, all 7 locales) for the first rejected link of that pass — never a modal pile-up, while every individual rejection keeps its own log line. The dialog's detail line carries only the REDACTED form of the link: query strings and fragments are dropped, and an `accept-invite` path segment renders as `[redacted]`, because a malformed invite candidate may still contain a live one-time token. Valid links never trigger this dialog. The dialog is itself throttled: `deepLinkRejectSurface` allows at most 30 rejection dialogs per 60 s (declared beside the other phlix-windows-121 gates and consumed by `pumpPendingDeepLinks()` in `src/main/index.ts` — symbol cites per the coordinates-rot law); past that budget each rejection keeps only its redacted log line.

### Flood control

Deep-link arrival is bounded so a flood of `phlix://` links can neither pile up memory nor farm dialogs (phlix-windows-121; the bound/gate consts `MAX_PENDING_DEEPLINKS`, `deepLinkDeliveryGate`, `deepLinkDropSurface`, `deepLinkRejectSurface` plus `handleDeepLinkUrl()` and `pumpPendingDeepLinks()` in `src/main/index.ts` — symbol cites per the coordinates-rot law):

- **Pending queue cap** — `MAX_PENDING_DEEPLINKS = 32`. Over-cap links are dropped at the door (never queued); each drop keeps a redacted log line.
- **Delivery gate** — `deepLinkDeliveryGate` (30 links per 60 s) rate-limits delivery to the renderer; rate-dropped links are not delivered.
- **Drop surface** — rate drops and door-dropped overflow share one dialog per minute (`deepLinkDropSurface`, limit 1 per 60 s). Its detail line shows only the redacted link form (query/fragment dropped; `accept-invite` segment as `[redacted]`).
- **Reject surface** — see above: a separate 30/min budget (`deepLinkRejectSurface`) so reject-surfacing never consumes a delivery-gate grant.

## Arrival Paths

### Windows Cold Start
When the app is launched via a `phlix://` URL (e.g., from a browser link or another app), the URL arrives somewhere in `process.argv` before `app.whenReady()` fires — its index varies with the launch shape, so `extractDeepLinkUrl` (`src/main/deepLinkValidator.ts`) scans **every** argv entry for the `phlix://` prefix rather than trusting a fixed slot. The first matching entry is parsed and held in a pending queue; it is delivered when the renderer announces its listener via the `deeplink:ready` handshake, never by a fixed-delay timer.

### Windows Warm Start
When a second instance is launched with a `phlix://` URL while the app is already running, the `second-instance` event fires with the URL in its argv. The app focuses the existing window and routes the deep link.

### NSIS vs APPX (package-identity split)

Provenance: S-windows-35 / phlix-windows-001.
The two Windows install shapes register `phlix://` by different mechanisms, and only one of them can use the runtime one:

- **NSIS (the `phlix-windows` installer)** — a plain per-user install with no package identity. On packaged startup `setAsDefaultProtocolClient()` performs the runtime HKCU class registration (`app.setAsDefaultProtocolClient('phlix', …)`, the m16 packaged-only gate). Links then arrive exactly as described above: URI in `process.argv` on cold start, URI in the `second-instance` argv on warm start.
- **APPX (Store or sideloaded package)** — runs with package identity, so the same HKCU write would land inside the package's virtualised registry container and register nothing the shell honours. `setAsDefaultProtocolClient()` therefore skips it under package identity (`hasMsixPackageIdentity()` in `src/main/index.ts`). The registration is **declarative**: `build.protocols` in `package.json` makes electron-builder's AppxTarget emit `<uap:Protocol Name="phlix">` into the package manifest at packaging time. When the user clicks a `phlix://` link, the desktop bridge activates the packaged full-trust exe with the URI among its command-line arguments — the same argv arrival contract the cold-start and warm-start paths already handle (`extractDeepLinkUrl` scans every entry case-folded), and warm activations still hand off through the single-instance `second-instance` event.
- **Manifest truth note** — the produced APPX manifest contents and real activation behaviour cannot be exercised on this Linux host; verification lives on the CI Windows packaging leg (`package:store`) and owner Store validation. The config contract that drives it is pinned in `tests/unit/protocolHandler.test.ts` (AppxTarget emission + `scheme.json` schema-clean checks).
- **Manifest currency (phlix-windows-053)** — the APPX package previously shipped electron-builder's 2016-era default `maxVersionTested` (10.0.14316.0) and a single `en-US` language resource while the app ships seven locales. `build.appx` now pins `minVersion` 10.0.19041.0 (Windows 10 2004 servicing family; Electron 45 does not support older builds), `maxVersionTested` 10.0.26200.0 (Windows 11 25H2 — the current shipping SDK line, raised from the 24H2-era 10.0.26100.0 by S-win-033 / windows-049) and `languages` for all seven shipped locales (default `en-US` first).

### macOS (code path only — not a shipping platform)
Not a shipping platform: this client SHIPS FOR WINDOWS ONLY (README platform badge; NSIS x64 + APPX x64/ARM64 targets). The former `open-url` branch was removed (WIN-41).

## IPC Channel

- **Channel**: `deeplink:open` (main → renderer push)
- **Payload**: Internal route path (e.g., `/app/media/abc123`)

The renderer queues deep links if the router is not yet ready, then flushes the queue once `router.isReady()` resolves.

## Examples

```bash
# Open media item
phlix://media/my-media-id

# Start playback
phlix://play/episode-123

# Accept an invitation — hub-mode arm: refused with a notice today (see note above)
phlix://accept-invite/invite_token_here

# View server details — hub-mode arm: refused with a notice today (see note above)
phlix://server/server-456
```

## Security Notes

- Deep links are validated against strict allowlists before routing
- Invalid URLs are logged (redacted) and surfaced with the one-per-drain rejection dialog described under Validation Rules — they do not crash the app or expose internal state, and neither the log lines nor the dialog ever show a raw link
- The app never navigates to arbitrary URLs, only to predefined internal routes
