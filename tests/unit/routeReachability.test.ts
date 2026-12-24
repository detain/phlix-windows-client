// @vitest-environment jsdom
/**
 * Route reachability guard test.
 *
 * Verifies that every route registered by createPhlixApp is reachable via
 * either:
 *   1. A navigation entry in the menu (buildMenu), OR
 *   2. An explicit deep-link allow-list entry with a documented reason
 *
 * This guard prevents regressions where a new @phlix/ui version registers a
 * route that has no way in — the trap this repo fell into (see W1.4).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect } from 'vitest';
import { createPhlixApp } from '@phlix/ui';
import { buildMenu, buildExtraRoutes } from '@/main';
import { PLAYER_ROUTE_NAME } from '@/components/PlayerSupplement';

// Pages that are intentionally NOT reachable from the menu.
// Each entry is a route prefix (or full path pattern) + reason.
// Keep this list short and the reasons specific — it is a bug magnet.
const DEEP_LINK_ALLOW_LIST: Array<{ pattern: RegExp; reason: string }> = [
  // Auth pages: handled by the auth flow, not nav
  { pattern: /^\/app\/login$/, reason: 'auth flow redirects here, not a nav target' },
  { pattern: /^\/app\/signup$/, reason: 'auth flow redirects here, not a nav target' },
  { pattern: /^\/app\/connect$/, reason: 'connect gate for unconfigured clients, not a nav target' },

  // AcceptInvitePage: deep-link only from invitation emails
  { pattern: /^\/app\/accept-invite\/:token$/, reason: 'deep-link from invitation emails, never shown in nav' },

  // Player: terminal view, navigated to from media items
  { pattern: /^\/app\/player\//, reason: 'terminal player view, reached by clicking media' },

  // Media detail pages: reached by clicking items in browse/search/results
  { pattern: /^\/app\/media\//, reason: 'detail pages reached by clicking media items' },

  // Library detail page: reached by clicking a library in browse
  { pattern: /^\/app\/library\//, reason: 'detail page reached by clicking a library' },

  // Music detail pages: reached from the music page
  { pattern: /^\/app\/music\/album\//, reason: 'music album detail, reached from music page' },
  { pattern: /^\/app\/music\/artist\//, reason: 'music artist detail, reached from music page' },

  // Book detail pages: reached from books page
  { pattern: /^\/app\/books\//, reason: 'book detail/reader, reached from books page' },

  // Audiobook detail pages: reached from audiobooks page
  { pattern: /^\/app\/audiobooks\//, reason: 'audiobook detail/player, reached from audiobooks page' },

  // Photo detail pages: reached from photo albums
  { pattern: /^\/app\/photo\//, reason: 'photo album/view/slideshow, reached from photo albums' },

  // Hub-specific detail pages: only reachable when a server is selected
  { pattern: /^\/app\/server\//, reason: 'server detail page, reached by selecting a server in hub' },
  { pattern: /^\/app\/federation\/shares$/, reason: 'federation shares detail, reached from federation page' },

  // Hub-only pages that are deep links (InviteLinksPage, SharedWithMePage)
  // MyServersPage is in menu (buildMenu hub mode has it), so these are truly deep-only
  { pattern: /^\/app\/invites$/, reason: 'invite links page, hub admin feature reached via federation page' },
  { pattern: /^\/app\/shared$/, reason: 'shared with me page, hub feature reached via shares' },

  // Catch-all route for unmatched paths (404 handling)
  { pattern: /^\/app\/:pathMatch\(.*\)\*$/, reason: 'catch-all for unmatched routes, not a nav target' },

  // ParentalControlsPage: @phlix/ui registers /app/parental (own component).
  { pattern: /^\/app\/parental$/, reason: '@phlix/ui built-in parental controls route' },

  // ProfilesPage: @phlix/ui v0.99.2 (S82) registers /app/profiles with its own
  // component. Entry point ships inside @phlix/ui's shell chrome — the UserMenu
  // "Manage Profiles" item (data-testid=usermenu-manage-profiles, verified in
  // the installed dist/phlix-ui.js) and the who's-watching gate — so it can
  // never appear in this repo's buildMenu, which only seeds nav items.
  { pattern: /^\/app\/profiles$/, reason: '@phlix/ui built-in profiles route; entered from the ui UserMenu (usermenu-manage-profiles), not a nav-menu target' },

  // Admin section: all sub-routes are gated to admin users, reached via admin dashboard
  { pattern: /^\/app\/admin$/, reason: 'admin section parent route, content rendered by active child' },
  { pattern: /^\/app\/admin\//, reason: 'admin sub-routes, gated to admin users, reached via admin dashboard' },

  // The router history base (/app) is a valid route entry — it resolves to the
  // first matching child; include it so the guard does not flag it as unreachable
  { pattern: /^\/app$/, reason: 'router history base, renders first matched child' },

  // Server-mode pages that appear in hub router but are not in hub menu.
  // These are registered by createPhlixApp but are not hub pages - they're
  // either irrelevant in hub context or would redirect to a selected server.
  // phlix-windows-027 currency note (v1.0.3; census RE-CONFIRMED at v1.1.0,
  // 2026-12-12; RE-DERIVED at the installed v1.1.1 pin for windows-076 /
  // S-win-018, 2026-12-24): the books/audiobooks/photo-albums rows that used
  // to sit below were INERT — the shell registers none of those routes in
  // either mode, and buildMenu no longer advertises them (dead nav removed;
  // the nav-liveness guard at the bottom of this file enforces the class).
  // The v1.1.1 re-derivation confirmed the forward-looking re-registration
  // never materialized, so those rows are dropped exactly as the old note
  // directed. If a future re-pin registers /app/books, /app/audiobooks or
  // /app/photo/albums without a menu entry, the reachability guard reddens
  // and a fresh evidence-backed row goes in then. /app/search is likewise
  // absent from the pinned ui entirely (zero 'app/search' strings in the
  // installed dist) — any search-parity gap is upstream @phlix/ui work, not
  // a desktop-side omission.
  { pattern: /^\/app\/settings$/, reason: 'server settings page, not a hub navigation target' },
  { pattern: /^\/app\/mcp-tokens$/, reason: 'hub MCP tokens page, exposed via mcpTokensMenuItem in hub web-ui only' },
  { pattern: /^\/app\/music$/, reason: 'music page is server-mode, hub has no music libraries' },

  // The root /app path is the browse page - in hub mode home is /app/servers
  { pattern: /^\/app$/, reason: 'browse page root, hub uses /app/servers as home instead' },

  // SyncPlay (M-WINDOWS-04 rider, second leg executed @v0.99.12): server mode
  // now HAS a nav entry (buildMenu 'syncplay' + the boot-derived
  // window.__PHLIX__.wsUrl socket hint — the surface is LIVE), so this
  // carve-out exists for HUB mode only: the shell registers /app/syncplay in
  // both routers, and leg 4 deliberately keeps the hub nav-less — the hub
  // transport runs the :8804 relay and the same wsUrl seam would override
  // relay dials wholesale (upstream hubRelay.ts); surfacing a watch party
  // there needs relay-aware evidence. Live status is pinned by
  // tests/unit/syncplayDesktopStatus.test.ts.
  { pattern: /^\/app\/syncplay$/, reason: 'shell-registered route; nav entry is server-mode only (M-WINDOWS-04 leg 4) — hub mode stays withheld pending relay-aware transport evidence' },

  // Playlists (R13-01, @phlix/ui v0.99.12 — arrived with this pin's re-pin): the
  // shell registers /app/playlists + /app/playlists/:id in both routers. The
  // entry point ships INSIDE the ui chrome — the add-to-playlist picker's
  // footer 'Manage playlists →' RouterLink (string verified in the installed
  // dist/MediaCard-*.js) — and neither the server nor the hub web-ui nav
  // carries a playlists item (measured on origin/master web-ui/src/main.ts),
  // so it can never appear in this repo's buildMenu, which only seeds nav items.
  { pattern: /^\/app\/playlists$/, reason: '@phlix/ui built-in playlists route; entered from the MediaCard playlist-picker footer (Manage playlists →), not a nav-menu target' },
  { pattern: /^\/app\/playlists\//, reason: '@phlix/ui playlist detail route (/app/playlists/:id), reached from the playlists list page' },
];

/**
 * Extract all route paths (including nested children) from a route record.
 * Child routes use relative paths that must be resolved against their parent.
 * The router base path `/app` itself is excluded (it has no component).
 */
function extractRoutePaths(
  routes: import('vue-router').RouteRecordRaw[],
  parentPath = ''
): string[] {
  const paths: string[] = [];
  for (const route of routes) {
    // Resolve the full path: relative children are挂 under their parent
    const fullPath = parentPath
      ? `${parentPath}/${route.path.replace(/^\//, '')}`
      : route.path;
    // Skip the bare router base; it has no component and no navigation entry
    if (fullPath !== '/app') {
      paths.push(fullPath);
    }
    if (route.children) {
      paths.push(...extractRoutePaths(route.children, fullPath));
    }
  }
  return paths;
}

/**
 * Check if a route path is covered by the menu.
 * Menu items can have `to` (internal route) or `href` (external URL).
 * We only check `to` paths.
 */
function isRouteInMenu(path: string, menuItems: import('@phlix/ui').MenuItem[]): boolean {
  for (const item of menuItems) {
    if (item.to === path) return true;
    if (item.children) {
      if (isRouteInMenu(path, item.children)) return true;
    }
  }
  return false;
}

/**
 * Check if a route path matches any allow-list pattern.
 */
function isAllowListed(path: string): boolean {
  return DEEP_LINK_ALLOW_LIST.some(({ pattern }) => pattern.test(path));
}

describe('route reachability guard', () => {
  it('server mode: every registered route is in the menu or allow-listed', () => {
    // Create a minimal app instance to get access to the router
    const app = createPhlixApp({
      app: 'server',
      apiBase: 'http://localhost:8096',
      menu: [],
      extraRoutes: buildExtraRoutes('server'),
      requireConnection: true,
    });

    const router = app.config.globalProperties.$router as import('vue-router').Router;
    const allRoutes = router.getRoutes();
    const allPaths = extractRoutePaths(allRoutes);

    const menu = buildMenu('server');

    const unreachable = allPaths.filter(
      (path) => !isRouteInMenu(path, menu) && !isAllowListed(path)
    );

    expect(unreachable, `Unreachable routes found:\n${unreachable.join('\n')}`).toHaveLength(0);
  });

  it('hub mode: every registered route is in the menu or allow-listed', () => {
    const app = createPhlixApp({
      app: 'hub',
      apiBase: 'http://localhost:8096',
      menu: [],
      extraRoutes: buildExtraRoutes('hub'),
      requireConnection: true,
    });

    const router = app.config.globalProperties.$router as import('vue-router').Router;
    const allRoutes = router.getRoutes();
    const allPaths = extractRoutePaths(allRoutes);

    const menu = buildMenu('hub');

    const unreachable = allPaths.filter(
      (path) => !isRouteInMenu(path, menu) && !isAllowListed(path)
    );

    expect(unreachable, `Unreachable routes found:\n${unreachable.join('\n')}`).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// phlix-windows-027 [review XPARITY R-001] — the MIRROR-IMAGE law. The guards
// above prove every REGISTERED route has a way in; they are blind to the
// inverse defect: a buildMenu entry whose route is NOT registered (dead nav —
// a guaranteed trip to the catch-all NotFoundPage). That class lived here
// through two re-vendor rotations: `/app/books`, `/app/audiobooks` and
// `/app/search` stayed advertised in the server menu after the vendored
// router stopped carrying them (docs/ui-surface.md flagged DEAD NAV at the
// v0.98.39 era; at v1.0.3 the live router census convicts a fourth —
// re-convicted at v1.1.0 (2026-12-12 census) and at v1.1.1 (2026-12-24
// re-derivation, windows-076: still no route record in either mode) —
// `/app/photo/albums`: the finding's 'photos IS present' note matched only
// component-internal router.push literals inside dist chunks, never a route
// record). Extract every nav `to` route and cross-check it against
// the LIVE vendored router table, so a re-vendor that drops or renames an
// upstream route reddens the nav guard instead of shipping a dead menu item.
// ---------------------------------------------------------------------------

/**
 * Registered route paths for a mode, read from the ACTUAL router the vendored
 * shell builds for the same createPhlixApp inputs boot() uses (extraRoutes
 * included), minus the 404 catch-all. `router.getRoutes()` returns flattened
 * records whose `path` is fully resolved, which is exactly the table nav
 * targets must match.
 */
function registeredRoutePaths(appMode: 'server' | 'hub'): Set<string> {
  const app = createPhlixApp({
    app: appMode,
    apiBase: 'http://localhost:8096',
    menu: [],
    extraRoutes: buildExtraRoutes(appMode),
    requireConnection: true,
  });
  const router = app.config.globalProperties.$router as import('vue-router').Router;
  const paths = new Set<string>();
  for (const record of router.getRoutes()) {
    // The catch-all matches anything — counting it would make the guard vacuous.
    if (record.path.includes(':pathMatch')) continue;
    paths.add(record.path);
  }
  return paths;
}

/**
 * Every internal route target a menu advertises, recursively (submenus may
 * carry their own dead arms in the future). `href` items are external URLs,
 * not router targets, and are skipped — same law as isRouteInMenu above.
 */
function navTargetPaths(menuItems: import('@phlix/ui').MenuItem[]): string[] {
  const targets: string[] = [];
  for (const item of menuItems) {
    if (item.to) targets.push(item.to);
    if (item.children) targets.push(...navTargetPaths(item.children));
  }
  return targets;
}

describe('nav route liveness guard (phlix-windows-027)', () => {
  for (const appMode of ['server', 'hub'] as const) {
    it(`${appMode} mode: every buildMenu 'to' route exists in the vendored router table`, () => {
      const live = registeredRoutePaths(appMode);
      // The browse entry's '/app' is the router base the shell renders itself
      // (libraryLinks expands it into per-library links) — same exemption the
      // reverse guard's extractRoutePaths applies to the bare base.
      const dead = navTargetPaths(buildMenu(appMode)).filter(
        (path) => path !== '/app' && !live.has(path)
      );
      expect(
        dead,
        `Dead nav routes (advertised by buildMenu, absent from the vendored router — ` +
          `each lands on the catch-all NotFound):\n${dead.join('\n')}`
      ).toHaveLength(0);
    });
  }
});

// ---------------------------------------------------------------------------
// windows-047 [S-win-018] — the ROUTE-NAME tripwire. The guards above are
// path-shaped; PlayerSupplement gates the whole overlay layer on a route
// NAME (WIN-36: PLAYER_ROUTE_NAME === 'player'), and the reachability tests
// never read names, so a re-pin that renames or drops the vendored player
// route used to disable the supplement layer with nothing reddening. This
// pin closes that: it reads the LIVE installed @phlix/ui router (the same
// createPhlixApp inputs boot() uses) and cross-checks the route record at
// /app/player/:id against the constant the overlay actually gates on.
// Measured green at the installed pin #v1.1.1 (2026-12-24 census: both
// modes register /app/player/:id under name 'player'); by design it rotates
// to measured red on any future re-pin that renames the route — the rename
// must then either update PLAYER_ROUTE_NAME in the same commit or explain
// why the overlay gating moves. A stub-rename mutation on either side
// (constant or vendored record) reddens it.
// ---------------------------------------------------------------------------

const PLAYER_ROUTE_PATH = '/app/player/:id';

describe('player route-name tripwire (windows-047)', () => {
  for (const appMode of ['server', 'hub'] as const) {
    it(`${appMode} mode: the installed @phlix/ui router still names ${PLAYER_ROUTE_PATH} '${PLAYER_ROUTE_NAME}'`, () => {
      const app = createPhlixApp({
        app: appMode,
        apiBase: 'http://localhost:8096',
        menu: [],
        extraRoutes: buildExtraRoutes(appMode),
        requireConnection: true,
      });
      const router = app.config.globalProperties.$router as import('vue-router').Router;
      const record = router.getRoutes().find((r) => r.path === PLAYER_ROUTE_PATH);

      expect(record, `${PLAYER_ROUTE_PATH} vanished from the ${appMode} router`).toBeDefined();
      expect(
        record?.name,
        `vendored ${appMode} router renamed the player route (overlay gates on ` +
          `PLAYER_ROUTE_NAME='${PLAYER_ROUTE_NAME}' — update it in the same commit)`
      ).toBe(PLAYER_ROUTE_NAME);
    });
  }
});
