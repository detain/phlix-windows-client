# @phlix/ui — Page and Route Surface Inventory (page catalog: v0.98.39 · windows verdicts: re-derived at v1.1.1 · web-ui column: stale, pre-v1.0.3)

> **Era snapshot (M-WINDOWS-54, 2026-10-31; windows columns re-censused by
> phlix-windows-038 / S-windows-44, 2026-12-02, at the PLATE2-WINDOWS
> v1.1.0 re-vendor, 2026-12-12, and re-derived at the current pin era
> `github:detain/phlix-ui#v1.1.1` — dated re-derive 2026-12-16 at the 472df4b
> re-pin, equality era carries; full re-census duty on the next re-pin):** the **page catalog** below (the row set
> and the `Path (createPhlixApp)` / `web-ui` columns) was measured against
> `@phlix/ui` **v0.98.39** and has NOT been re-inventoried — treat every
> `web-ui`-column cell as **stale: pre-v1.0.3**. The **windows-client columns were
> re-derived against the current pinned runtime `github:detain/phlix-ui#v1.1.1`** —
> dated re-derive 2026-12-16 (472df4b), carrying the 2026-12-12 census, which ran
> with a live headless router census (per-mode `createPhlixApp` boot under jsdom,
> `router.getRoutes()`, both modes) plus the shipped `buildMenu`/`buildExtraRoutes` at
> this HEAD. Windows-side line coordinates have been replaced by
> symbol anchors (coordinates rot; symbols don't).

**Purpose:** Track every page available in the `@phlix/ui` v0.98.39 page catalog, which ones
are wired in the reference web-ui (`phlix-server/web-ui` — stale: pre-v1.0.3 measurement), and
which are wired in this repo (`phlix-windows-client` — verdicts re-derived at v1.1.1).

- **Page count:** 43 root-table rows + 23 admin-table rows = **66 rows**. `AuditLogsPage` and
  `RequestsPage` appear in both tables (they are admin pages that the root inventory also
  lists), so the **distinct** page count is **64**; every tally below counts table rows.
- **Reference web-ui (stale: pre-v1.0.3):** `phlix-server/web-ui/src/main.ts` (menu + extraRoutes — the
  `buildMenu`/`buildExtraRoutes` call sites, v0.98.39 era; every `web-ui` cell below is that
  historical measurement, NOT re-derived at the current pin)
- **This repo (re-derived at v1.1.1, 2026-12-16 — re-pin carry of the 2026-12-12 census):** `buildMenu(appMode)` / `buildExtraRoutes(appMode)`
  in `src/renderer/main.ts` (symbol anchors: `buildMenu`, `buildExtraRoutes`). Every windows-client
  cell below carries **two verdicts, `server:` and `hub:`**, because the two modes ship different
  menus and routes. Verdicts were re-derived against the shipped `buildMenu`/`buildExtraRoutes` and
  the router that `createPhlixApp` builds from them at the pinned `@phlix/ui` **v1.1.1** — live
  headless census, both modes: server mode registers 42 paths (18 shell app-routes incl. `playlists`/
  `playlists/:id`/`profiles`, 22 `buildAdminRoutes()` children — the 21 at v1.0.3 plus the NEW
  `/app/admin/webhook-logs` — incl. `/app/admin/tasks`, the
  `/app/admin` parent record, plus `/app/library/scan` — 18+22+1+1); hub mode registers 35 paths
  (19 shell app-routes incl. the hub-only `/app/mcp-tokens`, the 8 windows hub pages, 7
  `buildHubAdminRoutes()` children plus the `/app/admin` parent record — 19+8+7+1 — hub admin
  unchanged at v1.1.1). Every
  `buildMenu` `to` target is LIVE in its mode (server 8/8, hub 9/9 — pinned by
  `tests/unit/routeReachability.test.ts`, green at v1.1.1); the former dead-nav four entries (`books`, `audiobooks`,
  `photos`, `search`) were removed from `buildMenu('server')` by S-windows-15 (commit 494d357) and
  the v1.0.3 AND v1.1.0 censuses confirm no such routes exist in either mode (the v1.1.0 dist dropped
  even the component-internal `/app/photo/...` router.push literals that fooled the original finding),
  so those four pages are plain
  MISSING with no dead link left; the **web-ui column stays the stale v0.98.39-era measurement**.
- The shared @phlix/ui app renders **no default nav** once `menu` is supplied — behavior of
  `@phlix/ui`'s own `createPhlixApp` (no windows-side code involved)

## Status Key

| Status | Meaning |
|--------|---------|
| `OK` | Registered and has a navigation link (in `menu` / `buildMenu`) |
| `UNREACHABLE` | Registered (in `createPhlixApp`/`buildRoutes` or `extraRoutes`) but has no nav link |
| `MISSING` | Not registered at all in this context |

---

## Root Pages (43)

App routes (`browse`, `media`, `season`, `library`, `player`, `login`, `signup`, `connect`,
`settings`, `explore`, `recommendations`, `history`, `syncplay`, `music`, `parental`, plus
`playlists`, `playlists/:id`, `profiles`) are registered in **both** modes; a page with an app
route but no menu entry in a mode is UNREACHABLE there, not MISSING. `playlists`, `profiles`
and the hub `mcp-tokens` route are v0.99.x additions outside the 66-row inventory — the v1.0.3
census re-confirms `playlists`/`profiles` registered in both modes, with `mcp-tokens` still hub-only
(re-confirmed unchanged at v1.1.0, 2026-12-12).

| Page | Path (createPhlixApp) | web-ui | windows-client (server / hub mode) |
|------|-----------------------|--------|----------------|
| AcceptInvitePage | `/app/accept-invite` | MISSING | server: MISSING / hub: UNREACHABLE (route `/app/accept-invite/:token`, deep-link only) |
| AudiobookDetailPage | via AudiobooksPage | OK (extraRoutes) | server: MISSING / hub: MISSING |
| AudiobookPlayerPage | via AudiobooksPage | OK (extraRoutes) | server: MISSING / hub: MISSING |
| AudiobooksPage | `/app/audiobooks` | OK (extraRoutes) | server: MISSING (no route; the `audiobooks` nav entry was removed at v1.0.3 — S-windows-15) / hub: MISSING |
| AuditLogsPage | `/app/admin/audit-logs` | OK (buildAdminRoutes) | server: MISSING / hub: OK (buildHubAdminRoutes) |
| BookDetailPage | via BooksPage | OK (extraRoutes) | server: MISSING / hub: MISSING |
| BookReaderPage | via BooksPage | OK (extraRoutes) | server: MISSING / hub: MISSING |
| BooksPage | `/app/books` | OK (extraRoutes) | server: MISSING (no route; the `books` nav entry was removed at v1.0.3 — S-windows-15) / hub: MISSING |
| BrowsePage | `/app` | OK (menu) | server: OK (buildMenu) / hub: UNREACHABLE (app route, not in hub menu) |
| ConnectPage | `/app/connect` | UNREACHABLE | server: UNREACHABLE / hub: UNREACHABLE |
| ExplorePage | `/app/explore` | UNREACHABLE | server: OK (buildMenu) / hub: OK (buildMenu) |
| FederationPage | `/app/federation` | UNREACHABLE | server: MISSING / hub: OK (buildMenu) |
| FederationSharesPage | `/app/federation/shares` | MISSING | server: MISSING / hub: UNREACHABLE (route only, no menu entry) |
| InviteLinksPage | `/app/invites` | MISSING | server: MISSING / hub: OK (buildMenu) |
| LibraryPage | `/app/library/:id` | UNREACHABLE | server: UNREACHABLE / hub: UNREACHABLE |
| LibraryScanPage | `/app/library/scan` | OK (extraRoutes) | server: UNREACHABLE (admin-gated `buildExtraRoutes` route, no menu entry) / hub: MISSING |
| LoginPage | `/app/login` | UNREACHABLE | server: UNREACHABLE / hub: UNREACHABLE |
| ManageSharesPage | `/app/shares` | UNREACHABLE | server: MISSING / hub: OK (buildMenu) |
| MediaDetailPage | `/app/media/:id` | UNREACHABLE | server: UNREACHABLE / hub: UNREACHABLE |
| MusicAlbumPage | `/app/music/album/:name` | OK (extraRoutes) | server: MISSING / hub: MISSING |
| MusicArtistPage | `/app/music/artist/:name` | OK (extraRoutes) | server: MISSING / hub: MISSING |
| MusicArtistsPage | `/app/music/artists` | OK (extraRoutes) | server: MISSING / hub: MISSING |
| MusicLibraryPage | `/app/music` | UNREACHABLE | server: OK (buildMenu) / hub: UNREACHABLE (app route, not in hub menu) |
| MusicPlayerPage | `/app/music/player` | OK (extraRoutes) | server: MISSING / hub: MISSING |
| MusicTracksPage | `/app/music/tracks` | OK (extraRoutes) | server: MISSING / hub: MISSING |
| MyServersPage | `/app/servers` | UNREACHABLE | server: MISSING / hub: OK (buildMenu) |
| ParentalControlsPage | `/app/parental` | MISSING | server: UNREACHABLE / hub: UNREACHABLE |
| PhotoAlbumPage | `/app/photo/album/:id` | OK (extraRoutes) | server: MISSING / hub: MISSING |
| PhotoAlbumsPage | `/app/photo/albums` | OK (extraRoutes) | server: MISSING (no route; the `photos` nav entry was removed at v1.0.3 — S-windows-15; photo content stays reachable via Browse's per-library `/app/library/:id` links) / hub: MISSING |
| PhotoSlideshowPage | `/app/photo/slideshow` | OK (extraRoutes) | server: MISSING / hub: MISSING |
| PhotoViewPage | `/app/photo/photo/:id` | OK (extraRoutes) | server: MISSING / hub: MISSING |
| PlayerPage | `/app/player/:id` | UNREACHABLE | server: UNREACHABLE / hub: UNREACHABLE |
| RecommendationsPage | `/app/recommendations` | UNREACHABLE | server: OK (buildMenu) / hub: OK (buildMenu) |
| RequestsPage | `/app/admin/requests` | OK (buildAdminRoutes) | server: MISSING / hub: OK (buildHubAdminRoutes) |
| SearchPage | `/app/search` | OK (extraRoutes) | server: MISSING (no route; the `search` nav entry was removed at v1.0.3 — S-windows-15) / hub: MISSING |
| SeasonPage | `/app/media/:id/season/:season` | UNREACHABLE | server: UNREACHABLE / hub: UNREACHABLE |
| SecuritySettingsPage | `/app/admin/security` | OK (buildAdminRoutes) | server: MISSING / hub: MISSING |
| ServerDetailPage | `/app/server/:id` | MISSING | server: MISSING / hub: UNREACHABLE (route only, deep-linked) |
| SettingsPage | `/app/settings` | OK (menu) | server: OK (buildMenu) / hub: UNREACHABLE (app route, not in hub menu) |
| SharedWithMePage | `/app/shared` | MISSING | server: MISSING / hub: OK (buildMenu) |
| SignupPage | `/app/signup` | UNREACHABLE | server: UNREACHABLE / hub: UNREACHABLE |
| SyncPlayPage | `/app/syncplay` | OK (menu) | server: OK (buildMenu) / hub: UNREACHABLE (nav deliberately withheld — relay rider leg 4; details below) |
| WatchHistoryPage | `/app/history` | UNREACHABLE | server: OK (buildMenu) / hub: OK (buildMenu) |

---

## Admin Pages (23 total)

All admin pages are registered at `/app/admin/{path}` via `buildAdminRoutes()` / `buildHubAdminRoutes()`.
**Catalog source of truth (stale: pre-v1.0.3):** the 23 distinct admin pages were confirmed directly
from `@phlix/ui v0.98.39 dist/phlix-ui.js` (`Object.fromEntries` of 23 admin page objects).
**v1.0.3 re-census (2026-12-02) — RE-DERIVED AT v1.1.0 (2026-12-12, PLATE2-WINDOWS):** the windows-mode registration below was re-derived by the live
router census — `buildAdminRoutes()` registered **21** children at v1.0.3 (the 20 inventoried pages
plus `/app/admin/tasks`, still outside this catalog) and **22** at v1.1.0 (the new
`/app/admin/webhook-logs` child — WebhookLogsPage is likewise outside this 66-row catalog, so no
row verdict moves); `buildHubAdminRoutes()` registers **7** in both eras;
`/app/admin/security` is still registered in **neither** mode. Counts per route builder
(v0.98.39 catalog era):

- `buildAdminRoutes()` (server mode, default): **20 catalogued pages** — 17 server-only + 3 common (Users, Logs, Settings); + `/app/admin/tasks` from the v0.99.x wave onward (21 records at v1.0.3; 22 at v1.1.0 with `/app/admin/webhook-logs` — both `tasks` and `webhook-logs` sit outside this page catalog)
- `buildHubAdminRoutes()` (hub mode): **7 pages** — HubDashboardPage + 3 hub-only (AuditLogsPage, RequestsPage, MetricsPage) + 3 common (Users, Logs, Settings)

> **Note on original estimate:** Step W1.7 stated "22 admin pages" based on a reading of the then-current
> `admin.d.ts` comment. That comment listed 14 server + 3 common + 2 hub = 19 and omitted 3 pages that
> were later added to `serverAdminPages` in the bundle (MetricsPage, RequestsPage, and HubDashboardPage).
> Live bundle analysis confirms 23 distinct pages and 20 via `buildAdminRoutes()`.

**Verified 2026-08-05 (W1.7 — headless analysis of @phlix/ui v0.98.39 dist) — HISTORICAL (stale:
pre-v1.0.3):** the behavior notes below are v0.98.39-era measurements, not re-verified at v1.0.3;
route presence for the inventoried admin pages WAS re-confirmed at v1.0.3 (2026-12-02 census):
- SettingsPage is **schema-driven** (v0.90 behavior): `SettingsResponse` provides `types`
  (bool/int/float/string), `meta` (labels, helpText, enum, validation bounds), `overridden`
  keys. Not a hardcoded form.
- PluginsPage supports: list, enable/disable, catalog browse, detail view (with manifest
  `settings_schema`), schema-editor via `updateSettings`, plus
  install/uninstall/update/checkUpdates/testCredentials.
- **Plugin update was NOT exercised** — no throwaway server available in this environment.
- All 23 admin routes confirmed present in @phlix/ui v0.98.39 dist (`phlix-ui.js`).

| Page | Route name | web-ui | windows-client (server / hub mode) |
|------|------------|--------|----------------|
| AuditLogsPage | admin-audit-logs | OK | server: MISSING / hub: OK (buildHubAdminRoutes) |
| BackupPage | admin-backup | OK | server: OK / hub: MISSING |
| CastDevicesPage | admin-cast | OK | server: OK / hub: MISSING |
| CollectionsPage | admin-collections | OK | server: OK / hub: MISSING |
| DashboardPage | admin-dashboard | OK | server: OK / hub: MISSING (hub `/app/admin/dashboard` is HubDashboardPage) |
| DlnaServerPage | admin-dlna | OK | server: OK / hub: MISSING |
| DuplicatesPage | admin-duplicates | OK | server: OK / hub: MISSING |
| HistoryPage | admin-history | OK | server: OK / hub: MISSING |
| HubDashboardPage | admin-hub-dashboard | OK (hub) | server: MISSING / hub: OK (buildHubAdminRoutes) |
| IntegrationsPage | admin-integrations | OK | server: OK / hub: MISSING |
| LibrariesPage | admin-libraries | OK | server: OK / hub: MISSING |
| LiveTvPage | admin-livetv | OK | server: OK / hub: MISSING |
| LogsPage | admin-logs | OK | server: OK / hub: OK |
| MetricsPage | admin-metrics | OK | server: OK (buildAdminRoutes) / hub: OK (buildHubAdminRoutes) |
| PluginsPage | admin-plugins | OK | server: OK / hub: MISSING |
| RemoteAccessPage | admin-remote-access | OK | server: OK / hub: MISSING |
| RequestsPage | admin-requests | OK | server: MISSING / hub: OK (buildHubAdminRoutes) |
| ServicesPage | admin-services | OK | server: OK / hub: MISSING |
| SettingsPage | admin-settings | OK | server: OK / hub: OK |
| SyncPlayPage | admin-syncplay | OK | server: OK (REST-only AdminSyncPlayApi — works from the desktop; unaffected by the room-socket limitation) / hub: MISSING |
| TranscodingSettingsPage | admin-transcoding | OK | server: OK / hub: MISSING |
| UsersPage | admin-users | OK | server: OK / hub: OK |
| WebhooksPage | admin-webhooks | OK | server: OK / hub: MISSING |

---

## Hub Pages — 8 of 8 Routed (5 with a nav entry)

The eight hub pages from `@phlix/ui` (catalog v0.98.39), against the shipped hub `buildMenu` and
`buildExtraRoutes('hub')`. **All eight rows re-confirmed at v1.0.3 (2026-12-02 hub-mode census:
every route registered; the five nav entries live 5/5) and again at v1.1.0 (2026-12-12 census,
PLATE2-WINDOWS: same eight routes, same 5/5).** Hub mode itself is not enterable in the
shipped build (see Summary), so these verdicts are mode-conditional:

| Hub Page | Hub-mode route (`buildExtraRoutes`) | Hub-mode nav (`buildMenu`) | Status |
|----------|-------------------------------------|----------------------------|--------|
| MyServersPage | `/app/servers` | `my-servers` | **OK** |
| FederationPage | `/app/federation` | `federation` | **OK** |
| ManageSharesPage | `/app/shares` | `manage-shares` | **OK** |
| SharedWithMePage | `/app/shared` | `shared-with-me` | **OK** |
| InviteLinksPage | `/app/invites` | `invite-links` | **OK** |
| AcceptInvitePage | `/app/accept-invite/:token` (deep-link, props: true) | none | **UNREACHABLE** |
| FederationSharesPage | `/app/federation/shares` | none | **UNREACHABLE** |
| ServerDetailPage | `/app/server/:id` | none | **UNREACHABLE** |

---

## Explicitly Unlinked Pages (Registered but No Nav Link)

The reference web-ui supplies a `menu`, which suppresses all default navigation, so
`WatchHistoryPage`, `ExplorePage`, `RecommendationsPage` (registered by `createPhlixApp`) and
`SyncPlayPage` carry UNREACHABLE in the web-ui column. **windows-client differs**: its shipped
`buildMenu` links `history`, `explore` and `recommendations` in BOTH modes (hub list and server
list), so those three rows were rotated out of this section. The unlinked-page rows
are below — in windows-client exactly one page still remains among them. No navigation link exists for any of them **in hub mode**:

| Page | Path | web-ui | Note |
|------|------|--------|------|
| SyncPlayPage | `/app/syncplay` | UNREACHABLE | registered in hub mode too, but the nav entry is deliberately withheld **in hub mode only** (rider leg 4): hub rooms run over the :8804 relay and the wsUrl seam would override relay dials wholesale — needs relay-aware evidence; see `syncplayDesktopStatus.test.ts`. In SERVER mode this page is NOT unlinked: the boot menu registers its nav entry (the SyncPlayPage row in the *Root Pages* table, windows-client column) — the v0.99.12 rider leg 2, story in README "Watching with friends (SyncPlay)". |

---

## Summary

All counts are regenerated from the *Root Pages* and *Admin Pages* tables above (66 rows;
`AuditLogsPage`/`RequestsPage` counted once per table).

| Context | Rows | OK | UNREACHABLE | MISSING |
|---------|------|----|-------------|---------|
| web-ui (stale: pre-v1.0.3 — v0.98.39-era measurement) | 66 | 46 | 14 | 6 |
| windows-client server mode (re-derived v1.1.1, 2026-12-16) | 66 | 27 | 9 | 30 |
| windows-client hub mode (re-derived v1.1.1, 2026-12-16) | 66 | 17 | 15 | 34 |

Per table (OK / UNREACHABLE / MISSING): Root (43) — web-ui 23/14/6, windows server 7/9/27,
windows hub 10/15/18. Admin (23) — web-ui 23/0/0, windows server 20/0/3, windows hub 7/0/16.

**windows-client server mode (re-derived at v1.1.1):** OK = browse, music, history, explore,
recommendations, syncplay, settings (7 menu-linked root pages) + 20 catalogued admin pages via
`buildAdminRoutes()` = 27. The four once-dead `buildMenu` entries — `books`, `audiobooks`,
`photos`, `search` — no longer exist: S-windows-15 (commit 494d357) removed them, and the v1.0.3
and v1.1.0 censuses re-confirm no `/app/books`, `/app/audiobooks`, `/app/photo/albums` or `/app/search` route
in either mode, so those pages stay MISSING with no dead link left standing (the nav↔router
liveness guard in `tests/unit/routeReachability.test.ts` fails any re-vendor that reintroduces
one). `library/scan` is an admin-gated route with no menu entry (UNREACHABLE).
`SecuritySettingsPage` still has no route at v1.1.1 in either mode.

**windows-client hub mode (v1.1.1 re-derivation — all 9 hub menu targets live):** OK = my-servers, federation, shares, shared, invites, history,
explore, recommendations (8 menu-linked root rows) + AuditLogs, Requests (root rows for the hub
admin pages) + the 7 hub admin routes (admin-table rows: AuditLogs, Requests, HubDashboard, Logs,
Metrics, Settings, Users) = 17 table rows.
Mode-conditional inventory: hub mode itself is not enterable in the shipped build
(`hub:set-config` has zero callers, no upstream connection form), see README *Hub Mode (not
yet enterable)* and `tests/unit/hubModeStatus.test.ts` [M-WINDOWS-17]
