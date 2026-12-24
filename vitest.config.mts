import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { resolve } from 'path';

export default defineConfig({
  plugins: [vue(), vueJsx()],
  test: {
    globals: true,
    // Default 'node' (phlix-windows-062): jsdom boot was ~54-65% of tracked suite
    // time while the majority of suites are pure-node law tests. DOM-dependent
    // files opt in explicitly with a `// @vitest-environment jsdom` pragma.
    environment: 'node',
    setupFiles: ['./src/renderer/test-setup.ts'],
    // vitest@5 flipped this default from false to true: spies are now cleared
    // before every test. autoUpdater.test.ts captures module-load-time handlers
    // and asserts on their registration calls; test-setup.ts and other suites
    // likewise rely on v3's persist-by-default semantics. Pin the v3 behavior.
    clearMocks: false,
    // .mjs is included for tests/unit/copyright.test.mjs, which exercises the
    // plain-Node ESM helpers in scripts/lib/copyright.mjs. Those live outside
    // the TypeScript project (tsconfig.json's `include` is ["src/renderer"]),
    // so the test is authored as .mjs rather than .ts.
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx', 'tests/**/*.test.mjs'],
    coverage: {
      provider: 'v8',
      // 'lcov' is required, not cosmetic: CI (.github/workflows/build.yml) uploads
      // ./coverage/lcov.info to BOTH Codecov and Codacy. Without this reporter the
      // file is never written and both uploads silently no-op.
      reporter: ['text', 'json', 'html', 'lcov'],
      exclude: [
        'node_modules/',
        'tests/',
        'dist/',
        '**/*.d.ts',
        '**/*.config.{ts,mts,js,mjs,cjs}'
      ],
      thresholds: {
        // S-windows-29 (phlix-windows-064): floor is a RATCHET, not a relic.
        // 85 was derived from measured coverage (87.27% lines, 2026-12-04 at
        // origin tip c93b149d) — never from the old 54. tests/unit/
        // coverageFloorGuard.test.mjs fails if this number drifts below the
        // recorded floor or is raised without rotating that record in the
        // same commit. Bumps are measured-from-red: run --coverage, read the
        // number, rotate config + guard + docs/ci-baseline.md together.
        lines: 85,
        // S-win-041 (windows-023): per-file floor for the preload bridge —
        // the global 85% is computed over ALL sources and historically hid
        // this file's real ~34% line share behind over-covered siblings.
        // The relay surface IS the contextIsolation boundary, so it gets its
        // own ratchet: tests/unit/preloadSurface.test.ts now executes every
        // exposed member, lifting src/preload/index.ts from ~34% to 98.86%
        // lines (measured-from-red 2026-12-24) — the floor sits under the
        // measurement so it cannot be red on day one. Rotating this number
        // follows the same ritual as the global floor and is pinned by
        // tests/unit/coverageFloorGuard.test.mjs.
        'src/preload/index.ts': {
          lines: 95
        }
      }
    }
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src/renderer')
    }
  }
});
