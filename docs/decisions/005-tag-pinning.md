# ADR-005: Tag Pinning

**Status: Accepted** — in force as of 2026-11-12.

## Context

`@phlix/ui` and `@phlix/contracts` are pinned by GitHub tag, not branch. This means upstream `master` changes are invisible until both the tag and the pin move.

## Decision

Pin by GitHub tag (e.g., `github:detain/phlix-ui#v0.98.34` — an example as of 2026-08; the live pin is whatever `package.json` carries, v1.0.0 at 2026-11-13). The `dist/` directory is built before the tag is created — `@phlix/ui`'s `dist/` is included in the tarball at tag time.

## Consequences

A `master` change in `@phlix/ui` does nothing until someone cuts a new tag AND bumps the pin in this repo. This is intentional — it prevents upstream drift from silently breaking the packaged app.

---

**Note (2026-12-04, S-windows-49):** the parenthetical "v1.0.0 at 2026-11-13" in the
Decision text is a frozen point-in-time observation — decision prose is never
rewritten here. The live pin is whatever `package.json` carries today (v1.0.3-era
at this writing); read the manifest, not this ADR, for current values.
