/**
 * Phlix Media Server Client for Windows.
 *
 * S-win-038 (phlix-windows-020) support module: shape probes shared by
 * tests/unit/uiMockFidelity.test.ts — pure text scanners over (a) the
 * installed @phlix/ui / @phlix/contracts declaration files and (b) the
 * `vi.mock` factory literals and store fakes in the pinned test files.
 *
 * Nothing here imports the mocked packages at runtime: the guard compares
 * the mocks against the installed TYPINGS, which is the surface vitest type
 * resolution and the CI typecheck actually consume (mirror of
 * electronMockFidelity.test.ts reading electron.d.ts instead of electron).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { existsSync, readFileSync } from 'node:fs';

/** The shape a real (installed-typings) export declares. */
export interface RealShape {
  /** 'function' = a flat `export declare function` signature; 'value' = a
   *  const/class export (components, Pinia store definitions) whose callable
   *  arity the typings do not state as a flat signature. */
  kind: 'function' | 'value';
  /** Declared parameter count for 'function' exports; null otherwise. */
  arity: number | null;
  /** File the shape was resolved from (diagnostics). */
  source: string;
}

/** One top-level `key: value` entry of an object literal body. */
export interface MockEntry {
  key: string;
  value: string;
}

export function readText(path: string): string {
  return readFileSync(path, 'utf8');
}

// --- bracket / string / comment walkers ---------------------------------------

function skipString(text: string, i: number): number {
  const q = text[i];
  for (let j = i + 1; j < text.length; j++) {
    if (text[j] === '\\') { j++; continue; }
    if (text[j] === q) return j;
  }
  return text.length - 1;
}

function skipLineComment(text: string, i: number): number {
  const nl = text.indexOf('\n', i);
  return nl < 0 ? text.length - 1 : nl - 1;
}

function skipBlockComment(text: string, i: number): number {
  const end = text.indexOf('*/', i + 2);
  return end < 0 ? text.length - 1 : end + 1;
}

/** Index of the bracket closing the one at `openIdx` (or -1). Strings and
 *  comments inside are skipped so their brackets cannot miscount. */
export function matchBracket(text: string, openIdx: number): number {
  const open = text[openIdx];
  const close = open === '{' ? '}' : open === '(' ? ')' : open === '[' ? ']' : null;
  if (!close) throw new Error(`matchBracket: '${open}' at ${openIdx} is not an opening bracket`);
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') { i = skipString(text, i); continue; }
    if (ch === '/' && text[i + 1] === '/') { i = skipLineComment(text, i); continue; }
    if (ch === '/' && text[i + 1] === '*') { i = skipBlockComment(text, i); continue; }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

// --- object literal scanning -------------------------------------------------

/** Top-level `key: value` entries of an object literal BODY (the text between
 *  a matched pair of braces, braces excluded). Spread entries are ignored —
 *  a mock factory that spreads cannot be key-pinned and must stay explicit. */
export function objectEntries(body: string): MockEntry[] {
  const entries: MockEntry[] = [];
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === "'" || ch === '"' || ch === '`') { i = skipString(body, i); i++; continue; }
    if (ch === '/' && body[i + 1] === '/') { i = skipLineComment(body, i); i++; continue; }
    if (ch === '/' && body[i + 1] === '*') { i = skipBlockComment(body, i); i++; continue; }
    const ident = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(body.slice(i));
    if (ident) {
      // key candidate: identifier, optional spaces, then ':' — but NOT '?:'
      // (never appears at top level here) and not a property access (a '.'
      // before the identifier would already have advanced past it below).
      const after = i + ident[0].length;
      let k = after;
      while (k < body.length && (body[k] === ' ' || body[k] === '\t' || body[k] === '\n')) k++;
      if (body[k] === ':') {
        const valueStart = k + 1;
        // read the value until the next top-level comma or the end.
        let j = valueStart;
        let depth = 0;
        while (j < body.length) {
          const c = body[j];
          if (c === "'" || c === '"' || c === '`') { j = skipString(body, j); j++; continue; }
          if (c === '/' && body[j + 1] === '/') { j = skipLineComment(body, j); j++; continue; }
          if (c === '/' && body[j + 1] === '*') { j = skipBlockComment(body, j); j++; continue; }
          if (c === '{' || c === '(' || c === '[') depth++;
          else if (c === '}' || c === ')' || c === ']') depth--;
          else if (c === ',' && depth === 0) break;
          j++;
        }
        entries.push({ key: ident[0], value: body.slice(valueStart, j).trim() });
        i = j;
        continue;
      }
    }
    i++;
  }
  return entries;
}

/** The body of the first `{...}` literal at or after `fromIdx`. */
export function objectBodyAfter(text: string, fromIdx: number, what: string): string {
  const open = text.indexOf('{', fromIdx);
  if (open < 0) throw new Error(`S-win-038 probe: no '{' after anchor for ${what}`);
  const close = matchBracket(text, open);
  if (close < 0) throw new Error(`S-win-038 probe: unbalanced literal for ${what}`);
  return text.slice(open + 1, close);
}

/** Body of the first `{...}` literal at or after an anchor regex match. */
export function objectBodyMatching(text: string, anchor: RegExp, what: string): string {
  const m = anchor.exec(text);
  if (!m) throw new Error(`S-win-038 probe: anchor ${anchor} for ${what} no longer matches — re-derive this guard deliberately, not silently`);
  return objectBodyAfter(text, m.index + m[0].length - 1, what);
}

// --- arity -------------------------------------------------------------------

/** Split a parameter list on top-level commas; returns the count (0 for an
 *  empty list). */
export function countParams(list: string): number {
  const trimmed = list.trim();
  if (!trimmed) return 0;
  let count = 1;
  let depth = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "'" || ch === '"' || ch === '`') { i = skipString(trimmed, i); continue; }
    if (ch === '{' || ch === '(' || ch === '[') depth++;
    else if (ch === '}' || ch === ')' || ch === ']') depth--;
    else if (ch === ',' && depth === 0) count++;
  }
  return count;
}

/** Parameters of the first paren group of a function expression text
 *  (`(a, b) => …` / `function (a, b) {}`); null when it is not one. */
function arrowOrFnParams(v: string): string | null {
  if (v.startsWith('(')) {
    const close = matchBracket(v, 0);
    if (close < 0) return null;
    return v.slice(1, close);
  }
  const fnMatch = /^function\s*\*?\s*[A-Za-z0-9_$]*\s*\(/.exec(v);
  if (fnMatch) {
    const open = fnMatch[0].length - 1;
    const close = matchBracket(v, open);
    if (close < 0) return null;
    return v.slice(open + 1, close);
  }
  return null;
}

/** First top-level comma-separated argument of a call-argument list. */
function firstTopLevelArg(inner: string): string | null {
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "'" || ch === '"' || ch === '`') { i = skipString(inner, i); continue; }
    if (ch === '{' || ch === '(' || ch === '[') depth++;
    else if (ch === '}' || ch === ')' || ch === ']') depth--;
    else if (ch === ',' && depth === 0) return inner.slice(0, i).trim();
  }
  return inner.trim() === '' ? null : inner.trim();
}

/** Resolve `const NAME = <value>` (plain or destructured-hoisted form) from a
 *  test file's source; returns the initializer text or null. */
function resolveConst(source: string, name: string): string | null {
  const direct = new RegExp(`(?:const|let)\\s+${name}\\s*=\\s*`).exec(source);
  if (direct) {
    const start = direct.index + direct[0].length;
    let j = start;
    let depth = 0;
    while (j < source.length) {
      const ch = source[j];
      if (ch === "'" || ch === '"' || ch === '`') { j = skipString(source, j); j++; continue; }
      if (ch === '{' || ch === '(' || ch === '[') depth++;
      else if (ch === '}' || ch === ')' || ch === ']') depth--;
      else if (ch === ';' && depth === 0) break;
      j++;
    }
    return source.slice(start, j).trim();
  }
  // destructured const (vi.hoisted pattern): `const { NAME } = ...` — the
  // binding's real value is the property literal `NAME: <value>` inside.
  const destructure = new RegExp(`const\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*=`).exec(source);
  if (destructure) {
    const prop = new RegExp(`${name}:\\s*`).exec(source.slice(destructure.index));
    if (prop) {
      const start = destructure.index + prop.index + prop[0].length;
      let j = start;
      let depth = 0;
      while (j < source.length) {
        const ch = source[j];
        if (ch === "'" || ch === '"' || ch === '`') { j = skipString(source, j); j++; continue; }
        if (ch === '{' || ch === '(' || ch === '[') depth++;
        else if (ch === '}' || ch === ')' || ch === ']') depth--;
        else if ((ch === ',' || ch === ';') && depth === 0) break;
        j++;
      }
      return source.slice(start, j).trim();
    }
  }
  return null;
}

/** Declared parameter count of a mock-site value: follows `vi.fn(impl)` /
 *  `vi.hoisted(() => …)` wrappers, `IDENT as any` indirection and `const`
 *  bindings. Returns null for values that are not functions (objects,
 *  primitives, unresolvable references). */
export function declaredArity(value: string, source: string): number | null {
  const v = value.trim();
  const asMatch = /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+/.exec(v);
  if (asMatch) {
    const resolved = resolveConst(source, asMatch[1]);
    return resolved === null ? null : declaredArity(resolved, source);
  }
  const wrapper = /^(?:vi\.)?(?:fn|hoisted|mock)\s*\(/.exec(v);
  if (wrapper) {
    const open = v.indexOf('(');
    const close = matchBracket(v, open);
    if (close < 0) return null;
    const impl = firstTopLevelArg(v.slice(open + 1, close));
    if (impl === null) return 0; // vi.fn() with no implementation
    return declaredArity(impl, source);
  }
  const params = arrowOrFnParams(v);
  if (params !== null) return countParams(params);
  // bare identifier → its const binding (e.g. `PageStub`, or a hoisted mock)
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(v)) {
    const resolved = resolveConst(source, v);
    return resolved === null ? null : declaredArity(resolved, source);
  }
  return null;
}

// --- returned-object scanning ------------------------------------------------

/** Read an arrow RHS / call tail from `fromIdx` up to the first top-level
 *  `,` `;` `)` `}` (the closer that drops below depth 0 ends it). */
function readUntilTopLevelClose(text: string, fromIdx: number): string {
  let depth = 0;
  for (let i = fromIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') { i = skipString(text, i); continue; }
    if (ch === '{' || ch === '(' || ch === '[') depth++;
    else if (ch === '}' || ch === ')' || ch === ']') {
      if (depth === 0) return text.slice(fromIdx, i);
      depth--;
    } else if ((ch === ',' || ch === ';') && depth === 0) return text.slice(fromIdx, i);
  }
  return text.slice(fromIdx);
}

/** Unwrap `IDENT as any` casts through their const bindings. */
function unwrapAsCast(value: string, source: string): string {
  const v = value.trim();
  const asMatch = /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+/.exec(v);
  if (asMatch) {
    const resolved = resolveConst(source, asMatch[1]);
    if (resolved !== null) return unwrapAsCast(resolved, source);
  }
  return v;
}

/** The object literal a mock factory's value RETURNS (the fake store / fake
 *  app an entry hands back). Handles `vi.fn(() => ({…}))`,
 *  `vi.fn(() => IDENT)` (IDENT resolved through its const), `IDENT as any`
 *  indirection and plain literals. Throws when the value returns no object. */
export function functionReturnedObjectBody(value: string, source: string): string {
  const v = unwrapAsCast(value, source);
  const arrow = v.indexOf('=>');
  let rhs = (arrow >= 0 ? readUntilTopLevelClose(v, arrow + 2) : v).trim();
  if (rhs.startsWith('(') && matchBracket(rhs, 0) === rhs.length - 1) {
    rhs = rhs.slice(1, -1).trim();
  }
  const ident = /^[A-Za-z_$][A-Za-z0-9_$]*$/.exec(rhs);
  if (ident) {
    const resolved = resolveConst(source, ident[0]);
    if (resolved !== null) return functionReturnedObjectBody(resolved, source);
  }
  const brace = rhs.indexOf('{');
  if (brace < 0) {
    throw new Error(`S-win-038 probe: value '${v.slice(0, 60)}…' returns no object literal — mock site shape moved; re-derive this guard`);
  }
  const close = matchBracket(rhs, brace);
  if (close < 0) throw new Error('S-win-038 probe: unbalanced object literal in mock factory value');
  return rhs.slice(brace + 1, close);
}

// --- installed typings -------------------------------------------------------

function targetFile(distDir: string, target: string): string {
  const rel = target.replace(/^\.\//, '').replace(/\.js$/, '');
  return `${distDir}/${rel}.d.ts`;
}

/** Find the declaration of `name` inside a .d.ts file: a flat function
 *  signature (arity parsed) or a const/class value. Null when the file does
 *  not declare it. */
function findDeclInFile(file: string, name: string): RealShape | null {
  if (!existsSync(file)) return null;
  const text = readText(file);
  const fn = new RegExp(`export declare function\\s+${name}\\s*\\(`).exec(text);
  if (fn) {
    const open = fn.index + fn[0].length - 1;
    const close = matchBracket(text, open);
    if (close > open) {
      return { kind: 'function', arity: countParams(text.slice(open + 1, close)), source: file };
    }
    return { kind: 'function', arity: null, source: file };
  }
  const val = new RegExp(`export declare (?:const|class)\\s+${name}\\b`).exec(text);
  if (val) return { kind: 'value', arity: null, source: file };
  return null;
}

/** Scan a package's index .d.ts into a name → shape map. Handles inline
 *  `export declare` lines, named re-export lines (resolved into the target
 *  file for arity) and `export * from` targets (scanned for their top-level
 *  `export declare` lines). Type-only exports are erased at runtime and carry
 *  no shape obligation — they are skipped. */
export function parseRealExports(indexPath: string): Map<string, RealShape> {
  const text = readText(indexPath);
  const distDir = indexPath.slice(0, indexPath.lastIndexOf('/'));
  const shapes = new Map<string, RealShape>();

  const addNames = (list: string, target: string): void => {
    for (const raw of list.split(',')) {
      const entry = raw.trim();
      if (!entry) continue;
      const asMatch = /\bas\s+([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(entry);
      const name = asMatch ? asMatch[1] : entry;
      if (name === 'default') continue;
      if (!shapes.has(name)) shapes.set(name, { kind: 'value', arity: null, source: target });
    }
  };

  // named re-exports: export { A, B as C } from './x'   (NOT `export type {`)
  const reExport = /export\s*\{([^}]*)\}\s*from\s*'([^']+)'/g;
  let m: RegExpExecArray | null;
  while ((m = reExport.exec(text)) !== null) {
    addNames(m[1], m[2]);
    // resolve arity from the target declaration file where possible
    for (const raw of m[1].split(',')) {
      const entry = raw.trim();
      if (!entry) continue;
      const asMatch = /\bas\s+([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(entry);
      const name = asMatch ? asMatch[1] : entry;
      const shape = shapes.get(name);
      if (shape && shape.kind === 'value' && shape.arity === null) {
        const decl = findDeclInFile(targetFile(distDir, m[2]), name);
        if (decl) shapes.set(name, decl);
      }
    }
  }

  // star re-exports: scan each target for its top-level declares
  const star = /export\s+\*\s+from\s*'([^']+)'/g;
  while ((m = star.exec(text)) !== null) {
    const file = targetFile(distDir, m[1]);
    if (!existsSync(file)) continue;
    const body = readText(file);
    const fnRe = /export declare function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g;
    let fm: RegExpExecArray | null;
    while ((fm = fnRe.exec(body)) !== null) {
      const name = fm[1];
      if (shapes.has(name)) continue;
      const decl = findDeclInFile(file, name);
      if (decl) shapes.set(name, decl);
    }
    const valRe = /export declare (?:const|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
    while ((fm = valRe.exec(body)) !== null) {
      if (!shapes.has(fm[1])) shapes.set(fm[1], { kind: 'value', arity: null, source: file });
    }
  }

  // inline declarations in the index itself
  const inlineFn = /export declare function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g;
  let im: RegExpExecArray | null;
  while ((im = inlineFn.exec(text)) !== null) {
    const decl = findDeclInFile(indexPath, im[1]);
    if (decl) shapes.set(im[1], decl);
  }
  const inlineVal = /export declare (?:const|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
  while ((im = inlineVal.exec(text)) !== null) {
    if (!shapes.has(im[1])) shapes.set(im[1], { kind: 'value', arity: null, source: indexPath });
  }

  return shapes;
}

/** Members of a Pinia setup-store's return type as declared in its .d.ts:
 *  the flat `    name: …;` lines (4-space indent) inside the
 *  `export declare const <constName>: … { … }` literal, each with its
 *  function-type parameter count when the member is a flat function type. */
export function storeMembers(dtsPath: string, constName: string): Map<string, number | null> {
  const text = readText(dtsPath);
  const anchor = text.indexOf(`export declare const ${constName}:`);
  if (anchor < 0) {
    throw new Error(`S-win-038 probe: ${dtsPath} no longer declares 'export declare const ${constName}:' — re-derive this guard`);
  }
  const body = objectBodyAfter(text, anchor, `${constName} setup-store return type`);
  const members = new Map<string, number | null>();
  const lineRe = /^ {4}(?:readonly\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\??\s*:\s*/gm;
  let m: RegExpExecArray | null;
  while ((m = lineRe.exec(body)) !== null) {
    const name = m[1];
    if (members.has(name)) continue;
    const valueStart = m.index + m[0].length;
    let arity: number | null = null;
    if (body[valueStart] === '(') {
      const close = matchBracket(body, valueStart);
      if (close > valueStart) arity = countParams(body.slice(valueStart + 1, close));
    }
    members.set(name, arity);
  }
  return members;
}

// --- source-under-test imports -----------------------------------------------

/** VALUE import names a source file takes from `moduleName` (type-only
 *  imports are erased at runtime and carry no mock obligation). */
export function valueImports(srcText: string, moduleName: string): string[] {
  const names: string[] = [];
  const re = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*'${moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(srcText)) !== null) {
    for (const raw of m[1].split(',')) {
      const entry = raw.trim();
      if (!entry || entry.startsWith('type ')) continue;
      names.push(entry.split(/\s+as\s+/)[0].trim());
    }
  }
  return names;
}

/** The body of a `vi.mock('<module>', () => ({ … }))` factory literal. */
export function mockFactoryBody(testSource: string, moduleName: string): string {
  const anchor = new RegExp(`vi\\.mock\\('${moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}',\\s*\\(\\)\\s*=>\\s*\\(`).exec(testSource);
  if (!anchor) {
    throw new Error(`S-win-038 probe: no vi.mock('${moduleName}', () => ({ … })) factory found — mock site moved; re-derive this guard`);
  }
  return objectBodyAfter(testSource, anchor.index + anchor[0].length, `vi.mock('${moduleName}') factory`);
}
