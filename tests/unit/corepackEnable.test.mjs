/**
 * @vitest-environment node
 *
 * S-windows-33 (phlix-windows-059): package.json declares
 * `packageManager: npm@11.21.2`, but until this wave no workflow enabled
 * Corepack — every CI install ran under whatever npm the runner image
 * bundles instead of the pinned one. That is the documented lock-churn
 * hazard: a differing npm re-resolves around the lockfile's intent and
 * drifts the CI tree from the local one. The cure is an `Enable Corepack`
 * step before every install leg (six in build.yml after S-windows-31
 * retired test.yml, one in codeql.yml's Build leg).
 *
 * Law pinned here (adjacency/order regex style of
 * electronToolingCache.test.mjs law #5 — deleting any one site's step
 * reddens this suite):
 *  1. exactly seven `run: corepack enable` steps — six in build.yml, one
 *     in codeql.yml, no creep anywhere else;
 *  2. every install site is covered: six `npm ci` in build.yml + one in
 *     codeql.yml = seven, and no `npm install` anywhere in the workflows
 *     (the seven are the only install surfaces the law must guard);
 *  3. the three ubuntu direct legs (lint/typecheck/audit) keep the step
 *     IMMEDIATELY before `- name: Install dependencies`;
 *  4. the three cache-chain legs (test/smoke/build) keep the step
 *     IMMEDIATELY before their `# m32:` cache comment blocks — combined
 *     with electronToolingCache law #5 (cache step immediately before the
 *     install) that pins corepack transitively before `npm ci` there too;
 *  5. codeql.yml: the step sits IMMEDIATELY before the Build leg whose
 *     run block opens with `npm ci`;
 *  6. package.json still declares the pinned npm via the `packageManager`
 *     field (version may bump; the declaration itself may not vanish).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const wf = (name) =>
  readFileSync(resolve(__dirname, '../../.github/workflows', name), 'utf-8');

const count = (doc, re) => (doc.match(re) ?? []).length;

const STEP = /- name: Enable Corepack\n {8}run: corepack enable/g;
// Step-run forms only: the workflows also mention `npm ci` in prose
// comments (nine textual hits in build.yml); the law guards the six
// inline `run: npm ci` steps and the one 10-space line in codeql's
// folded Build block.
const NPM_CI_INLINE = /^ {8}run: npm ci$/gm;
const NPM_CI_FOLDED = /^ {10}npm ci$/gm;
const NPM_INSTALL = /^ {8}run: npm install|^ {10}npm install/gm;
const DIRECT =
  /run: corepack enable\n\n {6}- name: Install dependencies\n {8}run: npm ci/g;
const CACHE_CHAIN = /run: corepack enable\n\n {6}# m32:/g;
const CODEQL_BUILD =
  /run: corepack enable\n\n {6}- name: Build\n {8}run: \|\n {10}npm ci/g;

describe('S-windows-33: installs honor the packageManager npm pin via Corepack', () => {
  it('build.yml carries exactly six Enable Corepack steps (one per install job)', () => {
    expect(count(wf('build.yml'), STEP)).toBe(6);
  });

  it('codeql.yml carries exactly one Enable Corepack step (the Build leg)', () => {
    expect(count(wf('codeql.yml'), STEP)).toBe(1);
  });

  it('the install sites are exactly seven npm ci and zero npm install', () => {
    expect(count(wf('build.yml'), NPM_CI_INLINE)).toBe(6);
    expect(count(wf('codeql.yml'), NPM_CI_FOLDED)).toBe(1);
    expect(count(wf('build.yml'), NPM_INSTALL)).toBe(0);
    expect(count(wf('codeql.yml'), NPM_INSTALL)).toBe(0);
  });

  it('the ubuntu direct legs keep corepack immediately before Install dependencies', () => {
    // lint + typecheck + audit; deleting any one step drops this to 2.
    expect(count(wf('build.yml'), DIRECT)).toBe(3);
  });

  it('the cache-chain legs keep corepack immediately before their cache blocks', () => {
    // test + smoke + build. electronToolingCache law #5 pins the cache
    // step immediately before the install, so corepack < cache < npm ci.
    expect(count(wf('build.yml'), CACHE_CHAIN)).toBe(3);
  });

  it('codeql keeps corepack immediately before the npm ci Build leg', () => {
    expect(count(wf('codeql.yml'), CODEQL_BUILD)).toBe(1);
  });

  it('package.json still declares the pinned npm via packageManager', () => {
    const pkg = readFileSync(resolve(__dirname, '../../package.json'), 'utf-8');
    expect(pkg).toMatch(/"packageManager": "npm@\d+\.\d+\.\d+"/);
  });
});
