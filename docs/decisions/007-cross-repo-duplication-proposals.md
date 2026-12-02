# ADR-007: Cross-Repo Duplication Proposals (Deep-Link Grammar Fixtures + Locale-Sync Tooling)

**Status: Proposed** — recorded 2026-12-01 by step S-windows-48 (finding phlix-windows-069, Low). PROPOSE-ONLY: this repo implements nothing here; execution belongs to the `@phlix/contracts` and `@phlix/ui` homes and only if those teams fund it.

## Context

The estate review found two cross-repo twin pairs whose parity is maintained by hand-citation rather than by a shared source. The divergences below were measured against the working trees at recording time; all four files keep working exactly as they do today — this ADR changes no behavior.

### Twin pair 1 — locale-sync tooling (windows ↔ tizen)

`scripts/sync-ui-locale-bundles.mjs` exists twice:

| Repo | File | Lines |
|------|------|-------|
| phlix-windows-client | `scripts/sync-ui-locale-bundles.mjs` | **151** |
| phlix-tizen-client | `scripts/sync-ui-locale-bundles.mjs` | **181** |

Measured divergence (2026-12-01): 90 lines byte-identical between the two, 170 lines differing in the side-by-side diff. The two copies share one architecture — pristine-source-blob + transformed-blob `sha256` pinning into a `PIN` JSON, `SOURCE_BRANCH`/`SOURCE_REF` (40-hex, tag-peel form; both currently `1381cab3314fd7099991866d1fc0636d140b024d`, the v1.0.3 peel) constants, and a deterministic transform approach — but the transform sets themselves have diverged by policy: windows DROPS the `import type { PhlixMessages } from '../messages';` line and relaxes the bundles to `satisfies Record<string, Record<string, string>>` and the index registry to `Record<PhlixLocaleCode, Record<string, Record<string, string>>>` (the relaxation was kept after the v0.99.5 re-pin as an intentional decoupling of the vendor's compile surface from the installed catalog literal; the key-set law lives in the runtime suite instead), while tizen REWRITES the import to the `@phlix/ui` barrel and preserves the strict `satisfies PhlixMessages` / `Record<PhlixLocaleCode, PhlixMessages>` annotations verbatim, so its build compile-checks key sets against the installed catalog (its relaxation was deleted at the v0.99.5 re-pin). Neither copy strips per-locale headers. The prose and path legs have drifted too: windows vendores into `src/renderer/i18n/ui-locale-bundles/` and tizen into `src/i18n/ui-locale-bundles/`, the ADVANCING-THE-PIN narratives are worded independently, and the CI-posture paragraphs cite different sibling-clone facts (`phlix-windows-client`'s suites clone only their own repo; tizen's clone none at all). Every future ui-locale transform change (e.g. a new key-normalization rule) must be hand-ported twice, and each copy's bundle suite (`tests/unit/i18nLocales.test.ts` here) re-pins independently. That the transform sets have themselves diverged is the sharpest argument for proposal 2's parameterized design: a unified tool must take the transform set as an explicit parameter, never bake in one repo's policy.

### Twin pair 2 — deep-link grammar fixtures (windows ↔ mobile)

The `phlix://` grammar is hand-cited in two independent repos:

| Repo | Grammar lives in |
|------|------------------|
| phlix-windows-client | `src/main/deepLinkValidator.ts` (370 L: `KNOWN_HOSTS = {media, play, accept-invite, server, internal}`, `ID_PATTERN`, `TOKEN_PATTERN`, `MAX_TOKEN_LENGTH = 256`, `ROUTE_BY_HOST`) pinned by `tests/unit/deepLinkRouteContract.test.ts` (320 L) and documented in `docs/deep-links.md` |
| phlix-mobile-client | `src/navigation/linking.ts` (154 L: `PHLIX_URL_PREFIXES = ['phlix://']`, `PHLIX_LINKING_CONFIG`) + `src/navigation/deepLinkGate.ts` (154 L), with `AndroidManifest.xml` scheme registration |

The mobile copy does not import or share anything with the windows copy — it cites it in comments: its config carries literal `// windows parity: phlix://media/{itemId}` and `// windows parity: phlix://play/{itemId}` annotations, and its header declares "SCHEME PARITY with the windows client (`deepLinkValidator.ts`, W3 unification)". Parity is therefore maintained by docblock promise, not by a machine-checked source. The sets have already diverged by necessity: windows alone knows `accept-invite`/`server`/`internal` arms (and the token-length/id laws); mobile alone maps ~20 in-app route names (`favorites`, `history`, `collections`, `livetv`, `passkeys`, …) that no desktop grammar contains; and the estate has no single place that says which `phlix://` paths are *reserved vocabulary* versus client-local. (Related: `docs/deep-links.md` records finding phlix-windows-070 — nothing in the estate mints `phlix://` URLs today; the same absence of a canonical grammar is the mirror-image cause.)

## Decision (proposals — for the upstream homes to fund)

1. **Deep-link grammar fixtures → `@phlix/contracts`** (execution home: a future `S-contracts-*` step). Promote the scheme constant, the host/route-name vocabulary (media/play/accept-invite/server/internal as the desktop-accepted set, plus a reserved-name policy for client-local arms), and the accept/reject fixture corpus (valid/invalid id and token shapes, traversal and length boundaries) into a contracts-shipped grammar fixture module. Each client keeps its own parser/resolver glue (Electron route push vs react-navigation state resolution are genuinely client concerns) but pins its contract tests against the shared grammar instead of hand-citing the sibling repo in comments. On adoption, this repo's `deepLinkRouteContract.test.ts` and `docs/deep-links.md` grammar table would import/cite the contracts fixture; mobile's `linking.ts` docblock parity promise would become an imported test vector.

2. **`sync-ui-locale-bundles.mjs` unification → `@phlix/ui` tooling** (execution home: a future `S-ui-*` step). The script vendors *ui's own* locale bundles; its natural home is ui's tooling (alongside its i18n machinery), shipped as one parameterized tool — inputs: destination directory, PIN path, transform set — invoked by each consumer repo. The per-repo `PIN` files and pin tests (`tests/unit/i18nLocales.test.ts` here) stay local: they are era-stamp artifacts of *this* repo's vendored state and must keep rotating only when this repo's pin tests demand.

## Consequences

- Until funded and executed upstream, both twins remain hand-copied; this ADR is the recorded baseline for the merge proposals (the 151 L ↔ 181 L census and the windows↔mobile hand-citation map are the data future lanes re-measure against).
- No windows file changes behavior in this step. Regression sentinel proving that: `npx vitest run --no-file-parallelism tests/unit/i18nLocales.test.ts tests/unit/deepLinkValidator.test.ts` — single redirected run, RC=0, as of this ADR's commit.
- If proposal 1 lands, the `internal` arm and its redactor canonicalization seam (`REVIEW-w09L2windows-ff2`) should be evaluated for whether they belong in the shared grammar or are correctly windows-only (notification click-actions are an Electron concept); the contracts lane should start from this ADR rather than re-deriving.
- If proposal 2 lands, the windows and tizen `PIN`/SOURCE_REF advance rituals collapse to `node <ui-tool> --dest …` calls; the estate cascade law (pin rotates only via a funded re-pin wave) is unchanged.
