# CI Baseline — phlix-windows-client

Dated: 2026-08-07 — **era-frozen audit snapshot** (the W0–W6 closure review).
The gate inventory below is still checked against the live workflows and the
prose carries inline corrections where reality drifted; treat any line number
this doc once quoted as a symbol anchor instead (coordinates rot, symbols
don't).

> **M-WINDOWS-54 note (2026-10-31):** present-tense claims below that were true at
> audit time but have since drifted were corrected in place — audit gate shape,
> the Codecov authoritativeness claim, and the `build` job's `needs:` list.

> **S-windows-31 note (2026-12-03):** finding phlix-windows-015 closed — test.yml
> is retired and build.yml is the single CI gate source (matrix test job, lint,
> typecheck, smoke and the audit hard gate all run there once, then feed the
> `build` job via `needs:`). The historical run table below predates the
> unification; its "Test" workflow rows were real at fetch time.

> **S-windows-42 note (2026-12-03):** finding phlix-windows-037 closed — the
> Notes bullet that defined "fail-fast" as the concurrency `cancel-in-progress`
> flag conflated two unrelated GitHub Actions mechanisms and stated the matrix
> posture backwards. It is replaced by two bullets stating both semantics with
> the values measured at the current workflow tip.

> **S-windows-29 note (2026-12-04):** finding phlix-windows-064 closed — the
> floor is now a RATCHET, not a relic. `thresholds.lines` was raised from the
> decayed W0.7-era `54` to **`85`**, derived from measured coverage, never
> from the old number: `npm run build && npx vitest run --coverage
> --no-file-parallelism` on a clean clone of origin/master `c93b149d`
> (node 24.22.3) measured **87.27% lines**. The guard
> `tests/unit/coverageFloorGuard.test.mjs` fails if the config floor drops
> below the recorded value, if it is raised without rotating that record in
> the same commit, or if this document's floor quotes drift out of sync.
> Bumps follow the rotation ritual in that file's header (measured-from-red,
> config + guard + doc together).

## W0-W6 Gates Verified

| Gate | Location | Status |
|------|----------|--------|
| Smoke test (W0.8) | build.yml:smoke job | ✅ Present |
| ESLint | build.yml:lint job | ✅ Present |
| vue-tsc (renderer) | build.yml:typecheck | ✅ Present |
| tsc main (main/preload) | build.yml:typecheck | ✅ Present |
| vitest unit tests | build.yml:test | ✅ Present |
| Test typecheck (W6.3) | build.yml:typecheck (tsconfig.test.json) | ✅ Present |
| no-console error (W6.4) | eslint.config.mjs rule `'no-console': ['error', { allow: ['error', 'warn'] }]` (renderer only; off for main/preload/scripts) | ✅ Present |
| Audit gate (W6.5) | `node scripts/audit-gate.mjs` (wraps `npm audit --json --audit-level=high` with a justified allow-list, fail-loud on any neutering vector) — single standalone build.yml:audit job gating `build` via `needs:` (S-windows-31) | ✅ Present |
| Packaging gated on quality (W6.1) | build.yml:build needs: [lint, typecheck, test, smoke, audit] | ✅ Present |
| npm ci (W6.2) | All workflow jobs use `npm ci` with `cache: 'npm'` | ✅ Present |
| CodeQL security analysis (W6.5) | codeql.yml with `security-extended` queries | ✅ Present |

## continue-on-error checks

**One `continue-on-error: true` found** in `.github/workflows/build.yml` (the Codacy upload step of the `test` job):

```yaml
- name: Upload coverage to Codacy
  uses: codacy/codacy-coverage-reporter-action@v1
  continue-on-error: true
```

**Assessment: LEGITIMATE.** This step uploads coverage to Codacy, a third-party SaaS service. Failure of the Codacy upload step (e.g., due to network issues or temporary Codacy unavailability) should not block CI.

**Correction (M-WINDOWS-54):** the original text named Codecov the "authoritative gate" via `fail_ci_if_error: true` — that is no longer (and per the workflow's own comment, can currently not be) the case: the repo's CODECOV_TOKEN does not authorize uploads here, so the step runs `fail_ci_if_error: false` as best-effort. The authoritative coverage gate is the **vitest threshold** (`thresholds: { lines: 85 }` in `vitest.config.mts` — ratcheted from `54` by S-windows-29, see the note above), which fails the job in CI — and locally as well, whenever coverage runs against the same config.

## Coverage Floor

**Coverage enforced at `lines: 85`** (ratcheted 2026-12-04 from measured 87.27% lines; previously `54` since W0.7, which the S-windows-29 note above dissects). The `vitest.config.mts` coverage `thresholds` block specifies:

```javascript
thresholds: {
  lines: 85
}
```

### History

| Phase | Config state | Coverage |
|-------|-------------|----------|
| **Before W0.7** | `src/main/**` and `src/preload/**` were **excluded** from coverage; no threshold set | Renderer-only (~58%) |
| **After W0.7** | Removed `src/main/**` and `src/preload/**` from `exclude`; added `thresholds: { lines: 54 }` | ~69% |
| **After W2.5** (deletions: offline/syncplay UI) | Config unchanged | 69.41% → 69.33% (negligible impact) |
| **After S-windows-29** (2026-12-04, floor ratchet + drift guard) | `thresholds: { lines: 85 }` — measured-from-red raise from the decayed `54`, guarded by tests/unit/coverageFloorGuard.test.mjs | 87.27% lines measured |

**Config at audit time** (the `coverage` block of `vitest.config.mts`; exclude-list unchanged today):
```javascript
coverage: {
  provider: 'v8',
  reporter: ['text', 'json', 'html', 'lcov'],
  exclude: [
    'node_modules/',
    'tests/',
    'dist/',
    '**/*.d.ts',
    '**/*.config.{ts,mts,js,mjs,cjs}'
    // src/main/** and src/preload/** are INCLUDED (no longer excluded)
  ],
  thresholds: {
    lines: 54
  }
}
```

CI fails if overall line coverage drops below 85%. The vitest threshold is the authoritative gate; Codecov upload is best-effort (`fail_ci_if_error: false` — token cannot authorize uploads here yet); Codacy upload is `continue-on-error: true`. The floor itself is ratcheted (S-windows-29 / phlix-windows-064): `tests/unit/coverageFloorGuard.test.mjs` fails CI if `thresholds.lines` drops below the recorded value, and the history row above is the record.

## Recent CI Snapshot (`gh run list`, fetched 2026-10-30T19:16Z)

Real runs — this section replaces the fabricated illustrative table the
August audit carried (M-WINDOWS-26: a baseline document must not hold
invented data, even labelled-as-illustrative). One row per workflow run;
the SHA column is the pushed commit each run tested.

| Run ID | Workflow | SHA | Conclusion |
|--------|----------|-----|------------|
| 41113883883 | Test | b34178d | in progress at fetch |
| 41113883703 | Build | b34178d | in progress at fetch |
| 41113883332 | CodeQL | b34178d | success |
| 41112207579 | Build | 3ab97f3 | cancelled |
| 41112207362 | Test | 3ab97f3 | success |
| 41111546320 | Build | 9761d7d | cancelled |
| 41111546261 | Test | 9761d7d | cancelled |
| 41110722229 | Test | 0b71e31 | cancelled |
| 41110722159 | CodeQL | 0b71e31 | success |
| 41110722155 | Build | 0b71e31 | cancelled |
| 41107760055 | CodeQL | 908227b | success |
| 41107759567 | Build | 908227b | cancelled |
| 41107759547 | Test | 908227b | success |
| 41104827965 | CodeQL | f5b301a | success |

**Patterns observed (honest reading):**
- Test, Build and CodeQL all fired per push to master at fetch time (path
  filters as inventoried above). S-windows-31 has since retired the separate
  Test workflow — the rows above predate that unification.
- The workflows set `concurrency.cancel-in-progress`, so a rapid push chain
  — like the minors-batch cadence of 2026-10-30 — CANCELS superseded
  in-flight runs. The cancelled rows are that cadence, not failures; each
  batch tip was attested on its own completing run before the next push.
- The "20 consecutive green" shape the audit needed its invented table for
  is unverifiable from here on; per-run conclusions live on the Actions tab.


## Workflow Structure Summary

### build.yml — the single CI gate source

It runs on every push to master (and `v*.*.*` tags) and on every PR to master — S-windows-31 retired test.yml and its paths filter, and the packaging legs ride the same gates.

Master-only: the retired main/develop trigger entries could never fire in this master-only repo.

- **lint** (ubuntu-26.04): `npm ci` → `npm run lint`
- **typecheck** (ubuntu-26.04): `npm ci` → build main project → `vue-tsc --noEmit` → `tsc -p tsconfig.main.json --noEmit` → `vue-tsc --noEmit -p tsconfig.test.json`
- **test** (ubuntu-26.04 + windows-2025 matrix): `npm ci` → `npm run build` → `npm test -- --coverage` on BOTH legs (windows-066 / S-win-047: one suite run per leg — the old bare `npm test` + ubuntu-only coverage re-run doubled the matrix cost) + Codecov/Codacy upload on the ubuntu leg (uploads are best-effort by the documented token posture)
- **smoke** (ubuntu-26.04 + windows-2025 matrix): `npm ci` → Playwright install → `npm run build` → `npm run smoke` (with xvfb-run on Linux) — the DEV-ENTRY leg: `electron dist/main/index.js` with `PHLIX_FORCE_PRODUCTION=1`, i.e. an unpackaged process (see the S-win-036 note under **build** for why that is not the shipped layout)
- **audit** (ubuntu-26.04): `node scripts/audit-gate.mjs` — the allow-list hard gate; its only list source is the `ALLOWED_ADVISORIES` constant in the script
- **build** (windows-2025, needs: [lint, typecheck, test, smoke, audit]): `npm ci` → `node scripts/check-assets.mjs` → `npm run build:vite` → `npm run build:electron` → electron-builder (NSIS x64 + APPX x64/ARM64 legs); the NSIS leg then boots the packaged artifact — `Boot the packaged asar artifact` runs `npx playwright test --project=packaged-asar` against `release/win-unpacked` via `PHLIX_PACKAGED_DIR` (`tests/smoke/asarBoot.spec.ts`, S-win-036 / phlix-windows-018), so asar path resolution and electron-store v12 under asar are CI-proven before the installer is uploaded
- **release-latest** / **release** (on tag push or master push)

### codeql.yml — Runs on push/PR to master touching `src/**` or `.github/workflows/codeql.yml` itself

Master-only, like the rest (w08/L2).
- **analyze** (ubuntu-26.04): `npm ci` → `node scripts/check-assets.mjs` → `npm run build:vite` + `npm run build:electron` → CodeQL `security-extended` analysis

## Notes

- **No W5.x perf gates in CI.** Performance optimizations (W5.1-5.6) are implemented in code but not enforced via explicit CI thresholds. This is acceptable as performance was improved and there is no regression tracking infrastructure in place.
- **Lockfile integrity** is enforced via `npm ci` (always uses package-lock.json; `npm install` is not used in CI).
- **Matrix strategy** for smoke/test runs on both ubuntu-26.04 and windows-2025 for cross-platform coverage. Both labels are deliberately pinned: no workflow anywhere floats a `-latest` label, so a hosted-image rollover can never silently change the toolchain under the release chain.
- **Matrix `fail-fast` is `false` on every matrix job — deliberately (the W7.1 posture: never kill a sibling leg mid-diagnosis).** Measured at the S-windows-31 workflow tip: `build.yml:test` declares `strategy.fail-fast: false` (matrix `os: [ubuntu-26.04, windows-2025]` × `node-version: [24.x]`), `build.yml:smoke` declares `false` (same OS matrix), `build.yml:build` declares `false` (the nsis + appx + appx-arm64 include-matrix), and `codeql.yml:analyze` declares `false` (its language matrix) — 4 of 4 matrix jobs, no exceptions. The build.yml comment records why: the legs validate independent surfaces, and under the GitHub default (`fail-fast: true`) an ubuntu-leg failure cancelled the Windows results before they could be read.
- **Concurrency `cancel-in-progress` is a different mechanism** — it cancels superseded whole *runs* of the same concurrency group when a newer push lands; it neither is nor replaces matrix fail-fast. Measured: the `build.yml` workflow group `build-${{ github.ref }}` and the `codeql.yml` workflow group `codeql-${{ github.ref }}` both set `cancel-in-progress: true` (the cancelled rows in the snapshot above are this cadence, as its honest reading says). One deliberate exception, measured: `build.yml:release-latest` overrides with its own group `release-latest-${{ github.repository }}` and `cancel-in-progress: false` — a cancel landing between the delete and the create of the rolling `latest` release would leave no release at all (the WIN-15 / WIN-S13 uncancellable delete+create guard).

## Mutation Proof

Each CI gate is structured so that bypassing it in isolation does not allow the build to proceed silently. This section documents, for each gate, what "breaking" the gate looks like and why the CI dependency graph prevents silent failures.

| Gate | How to break it (mutations) | Why CI still catches it |
|------|----------------------------|------------------------|
| **test** (vitest + coverage) | Add `describe.skip`, `it.skip`, or `test.skip` to all test files; or delete tests entirely | `npx vitest run --coverage` still runs — skipped tests count as 0 pass. Coverage threshold `lines: 85` fails if sufficient test code is removed. The `test` job is a `needs:` dependency of `build` (`build.yml:build`'s `needs:` list), so missing/skipped tests block packaging. And lowering the threshold itself reddens `tests/unit/coverageFloorGuard.test.mjs` (S-windows-29 ratchet). |
| **lint** (ESLint) | Add `/* eslint-disable */` comments to suppress all errors; or delete/rename the ESLint config | ESLint runs as `npm run lint` (`eslint .`) — errors always redden the exit code, and the ruleset itself pins the critical patterns to `error` severity in `eslint.config.mjs` (e.g. renderer `no-console`), which inline disables cannot survive a review of the config. The `lint` job is a `needs:` dependency of `build`, so suppressed lint does not unblock packaging. |
| **typecheck** (vue-tsc + tsc) | Cast all types to `any`; add `// @ts-ignore` everywhere; or disable `strict` mode | `vue-tsc --noEmit` and `tsc -p tsconfig.main.json --noEmit` return non-zero exit code on type errors regardless of file contents. The `typecheck` job is a `needs:` dependency of `build`, so type suppressions block packaging. |
| **smoke** (Playwright) | Make smoke tests always pass (empty `test()` block, `test.skip`, or remove all assertions); delete smoke tests | The `smoke` job still executes — an empty/skipped test is not a test success signal, it is a no-op that does not produce a passing result. The `smoke` job is a `needs:` dependency of `build` (`build.yml:build`'s `needs:` list), so removing smoke from the `needs:` list or making it always-pass requires modifying the YAML, which would be caught in code review. |

### Packaging gate is the final backstop

`build.yml:build` declares `needs: [lint, typecheck, test, smoke, audit]` (audit joined the list with the 2026-08 gate work). Removing any of these dependencies from the list requires a commit to `.github/workflows/build.yml`, which triggers the standard PR review process. There is no configuration flag or environment variable that can disable this gating — it is structural.

### Audit gate shape

Corrected per M-WINDOWS-54; re-shaped by S-windows-31.

The audit is no longer a bare `npm audit --audit-level=high` mid-step of the `test` job. It runs as the standalone `audit` job in build.yml, wired into `build`'s `needs:` — a red audit blocks packaging, and no earlier step can skip it because no other gate step shares its job. The allow-list exists in exactly one place: the `ALLOWED_ADVISORIES` constant in `scripts/audit-gate.mjs` (S-windows-31 retired the hand-copied advisory-id narratives from workflow comments — that duplication was the drift risk the finding named). The script wraps `npm audit --json --audit-level=high` with an explicit, justified allow-list and fails loudly on any neutering vector (unparseable audit output, failed spawn, an audit reporting zero advisories, `|| true`, `continue-on-error`). Raw exit code, no suppression. `npm ci` (used in all jobs) respects `package-lock.json`, so the audited dependencies are the exact ones installed.
