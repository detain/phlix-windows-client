/**
 * @vitest-environment node
 *
 * phlix-windows-065 (S-win-048): renderer↔main import-boundary guard.
 *
 * src/renderer/main.ts statically imports ../main/urlValidator — safe TODAY
 * only because that module pulls electron-log and nothing else (the m20
 * comment at the import site). Nothing on disk stopped the boundary from
 * widening silently: if urlValidator ever gained an import of, say,
 * main/secretStore.ts, main-only code would ride into the renderer bundle
 * with every test still green. This file pins the law the finding asked for.
 *
 * The law:
 *   1. No file under src/renderer may reach a module under src/main — via a
 *      static import, a side-effect import, a re-export (`export … from`), a
 *      dynamic `import()`, or TRANSITIVELY through the closure of an
 *      allowlisted module — unless that module is on the approved shared
 *      allowlist below.
 *   2. The reverse direction holds too: no file under src/main may reach a
 *      module under src/renderer (none exist today; this arm keeps it that way).
 *   3. A planted violation must REDDEN the checker — the green tests are not a
 *      vacuous pass of a broken scanner (each arm below carries its plant).
 *
 * Plain-Node .mjs law pin (see the copyright.test.mjs header for why): it
 * reads src/ as text and lives outside the TypeScript project, so
 * `npm run typecheck` never sees it while `npm test` always does.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, sep } from 'node:path';

const SRC = join(__dirname, '..', '..', 'src');

/** All .ts/.tsx files under src/, keyed by src-relative slash paths. */
function readWorld() {
  const world = new Map();
  const walk = (dir, rel) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const key = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(dir, entry.name), key);
      else if (/\.tsx?$/.test(entry.name)) world.set(key, readFileSync(join(dir, entry.name), 'utf-8'));
    }
  };
  walk(SRC, '');
  return world;
}

const REAL_WORLD = readWorld();

/**
 * The approved shared allowlist: the ONLY src/main modules the renderer may
 * import. Widening this set is a deliberate law change, not a side effect —
 * the contents test below pins it exactly.
 */
const SHARED_ALLOWLIST = new Set(['main/urlValidator.ts']);

/**
 * Strip comments before scanning. House law (windowHardening.test.mjs header):
 * prose naming a literal must not poison a pin — a docblock that writes
 * `import('../main/secretStore')` as an example must not read as an edge.
 * Block comments go whole; line comments go to end of line (a `[^:]` guard
 * keeps `scheme://` inside strings from eating the rest of a code line).
 */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/**
 * Relative specifiers a file imports/re-exports/dynamically-imports.
 * Three arms, all anchored so prose and strings cannot fabricate edges:
 *  - static from-clause: keyword at line start, nothing but clause syntax
 *    (no quotes, no semicolons) between it and `from '…'` — multi-line
 *    import lists still match because newlines are allowed;
 *  - side-effect import: bare `import '…'` at line start;
 *  - dynamic import: `import('…')` anywhere (comments are already stripped).
 */
function rawSpecs(source) {
  const stripped = stripComments(source);
  const specs = [];
  for (const re of [
    /(?:^|\n)[ \t]*(?:import|export)\b[^;'"]*?\bfrom[ \t]*['"]([^'"]+)['"]/g,
    /(?:^|\n)[ \t]*import[ \t]*['"]([^'"]+)['"]/g,
    /\bimport[ \t]*\([ \t]*['"]([^'"]+)['"][ \t]*\)/g,
  ]) {
    for (const m of stripped.matchAll(re)) specs.push(m[1]);
  }
  return specs;
}

/** Resolve a relative specifier against the world; null when it is not local TS. */
function resolveLocal(world, fromRel, spec) {
  if (!spec.startsWith('.')) return null;
  const base = join(dirname(fromRel), spec).split(sep).join('/');
  for (const cand of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`, base]) {
    if (world.has(cand)) return cand;
  }
  return null;
}

/** Direct local imports of a file as `file -> module` edges. */
function directEdges(world, rel) {
  const out = [];
  for (const spec of rawSpecs(world.get(rel) ?? '')) {
    const target = resolveLocal(world, rel, spec);
    if (target && target !== rel) out.push(`${rel} -> ${target}`);
  }
  return out;
}

/**
 * Transitive closure of local imports from `start`, as `start -> mod (imported
 * by parent)` reach strings for every reachable module (parent === start for
 * direct edges, where the parenthetical is dropped).
 */
function reachEdges(world, start) {
  const parent = new Map([[start, null]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    for (const edge of directEdges(world, cur)) {
      const mod = edge.split(' -> ')[1];
      if (!parent.has(mod)) {
        parent.set(mod, cur);
        queue.push(mod);
      }
    }
  }
  const out = [];
  for (const [mod, by] of parent) {
    if (mod === start) continue;
    out.push(by === start ? `${start} -> ${mod}` : `${start} -> ${mod} (imported by ${by})`);
  }
  return out;
}

/** Every boundary breach in the world, as human-readable reach strings. */
function findViolations(world) {
  const violations = [];
  for (const rel of [...world.keys()].sort()) {
    const inRenderer = rel.startsWith('renderer/');
    const inMain = rel.startsWith('main/');
    if (!inRenderer && !inMain) continue;
    for (const edge of reachEdges(world, rel)) {
      const mod = edge.split(' -> ')[1].split(' (')[0];
      if (inRenderer && mod.startsWith('main/') && !SHARED_ALLOWLIST.has(mod)) violations.push(edge);
      if (inMain && mod.startsWith('renderer/')) violations.push(edge);
    }
  }
  return violations;
}

describe('phlix-windows-065: renderer↔main import boundary (S-win-048)', () => {
  it('green at commit: the real tree has no unapproved cross-boundary reach', () => {
    expect(findViolations(REAL_WORLD)).toEqual([]);
  });

  it('the live edge is real: renderer/main.ts reaches the allowlisted module, and the allowlist is exactly urlValidator', () => {
    // Guards against a vacuous green: if the scanner ever stops seeing the
    // one edge the law tolerates, its silence means nothing.
    expect(REAL_WORLD.has('renderer/main.ts')).toBe(true);
    expect(directEdges(REAL_WORLD, 'renderer/main.ts')).toContain('renderer/main.ts -> main/urlValidator.ts');
    expect([...SHARED_ALLOWLIST].sort()).toEqual(['main/urlValidator.ts']);
  });

  it('planted direct import of a main-only module reddens', () => {
    const world = new Map(REAL_WORLD);
    world.set('renderer/__planted__.ts', "import { openVault } from '../main/secretStore';\nexport const P = openVault;\n");
    expect(findViolations(world)).toContain('renderer/__planted__.ts -> main/secretStore.ts');
  });

  it('planted re-export and planted dynamic import both redden', () => {
    const world = new Map(REAL_WORLD);
    world.set('renderer/__plantedReexport__.ts', "export { isFetchableApiBase } from '../main/deepLinkValidator';\n");
    world.set('renderer/__plantedDynamic__.ts', "export const lazy = () => import('../main/windowBounds');\n");
    const violations = findViolations(world);
    expect(violations).toContain('renderer/__plantedReexport__.ts -> main/deepLinkValidator.ts');
    expect(violations).toContain('renderer/__plantedDynamic__.ts -> main/windowBounds.ts');
  });

  it('planted transitive reach reddens: an allowlisted module gaining a main-only import', () => {
    // The exact drift windows-065 names: urlValidator stays on the allowlist,
    // but whatever IT imports must stay renderer-safe too.
    const world = new Map(REAL_WORLD);
    world.set(
      'main/urlValidator.ts',
      `${REAL_WORLD.get('main/urlValidator.ts')}\nimport { sealSecret } from './secretStore';\nexport const S = sealSecret;\n`,
    );
    expect(findViolations(world)).toContain('renderer/main.ts -> main/secretStore.ts (imported by main/urlValidator.ts)');
  });

  it('planted main→renderer import reddens (reverse arm)', () => {
    const world = new Map(REAL_WORLD);
    world.set('main/__planted__.ts', "import { boot } from '../renderer/main';\nexport const B = boot;\n");
    expect(findViolations(world)).toContain('main/__planted__.ts -> renderer/main.ts');
  });

  it('prose in comments does not fabricate an edge', () => {
    const world = new Map(REAL_WORLD);
    world.set(
      'renderer/__prose__.ts',
      "// an old law read: import { x } from '../main/secretStore';\n/* and: export * from '../main/trayTooltip' */\nexport const OK = 1;\n",
    );
    expect(findViolations(world)).toEqual([]);
  });
});
