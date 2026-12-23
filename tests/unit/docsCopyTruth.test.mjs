/**
 * @vitest-environment node
 *
 * README/AGENTS copy truth (M-WINDOWS-03 / M-WINDOWS-46 / M-WINDOWS-07):
 *  - the packaged .exe user needs NO Node.js — yet Troubleshooting told them
 *    to install Node and run npm install (dev-source steps wearing an
 *    end-user costume);
 *  - the shipped app's Electron userData dir is %APPDATA%\Phlix (packaged
 *    app.name == builder productName; vendor: app-builder-lib sets it at
 *    packaging time), while %APPDATA%\phlix-windows belongs to `npm run dev`
 *    (package.json name). The README taught only the dev path to end users;
 *  - AGENTS.md still described resolveConfig's fallback as
 *    `http://localhost:8096` — the code's law since the Connect-screen era is
 *    serverUrl -> envUrl -> EMPTY base with requireConnection routing.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';

const read = (p) => readFileSync(resolve(__dirname, '../../', p), 'utf-8');
const readme = read('README.md');
const agents = read('AGENTS.md');

describe('README end-user truth (M-WINDOWS-03 / M-WINDOWS-46)', () => {
  it('troubleshooting no longer tells packaged users to install Node', () => {
    const trouble = readme.slice(readme.indexOf('## Troubleshooting'));
    // The source-build guidance (Node 24+, npm install) may survive ONLY after
    // an explicit from-source marker — a packaged .exe user needs no Node.
    expect(trouble).toMatch(/from source/i);
    const srcIdx = trouble.toLowerCase().indexOf('from source');
    const nodeIdx = trouble.indexOf('Node.js 24');
    const npmIdx = trouble.indexOf('npm install');
    expect(nodeIdx, 'Node guidance may not precede the from-source arm').toBeGreaterThan(srcIdx);
    expect(npmIdx, 'npm guidance may not precede the from-source arm').toBeGreaterThan(srcIdx);
    // The end-user arm exists and points at something REAL: the shipped logs.
    const startIdx = trouble.indexOf("**App doesn't start:**");
    expect(startIdx).toBeGreaterThanOrEqual(0);
    expect(trouble.slice(startIdx, srcIdx)).toMatch(/logs|electron-log/);
  });

  it('config/log paths distinguish packaged %APPDATA%\\Phlix from dev phlix-windows', () => {
    const cfg = readme.slice(readme.indexOf('## Configuration'), readme.indexOf('## Configuration') + 900);
    expect(cfg).toMatch(/%APPDATA%\\Phlix\b/);
    expect(cfg).toMatch(/phlix-windows/); // dev path still disclosed
    expect(cfg.match(/packaged|installer/i).length, 'packaged-vs-dev distinction named').toBeGreaterThan(0);
    const logs = readme.slice(readme.indexOf('### Logs'), readme.indexOf('### Logs') + 700);
    expect(logs).toMatch(/%APPDATA%\\Phlix\\logs\\/);
    expect(logs).toMatch(/phlix-windows\\logs/);
  });
});

describe('AGENTS.md resolveConfig law (M-WINDOWS-07)', () => {
  it('describes the empty-base fallback, not the retired localhost guess', () => {
    const line = agents.split('\n').find((l) => l.includes('resolveConfig.ts'));
    expect(line, 'resolveConfig row present').toBeDefined();
    expect(line).not.toMatch(/localhost:8096/);
    expect(line).toMatch(/empty/i);
    expect(line).toMatch(/Connect/i);
  });
});

// ---- W-min203 ----

const pkg = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf-8'));
const signing = read('docs/signing.md');
const developer = read('DEVELOPER.md');

describe('package scripts publish-safety (M-WINDOWS-28)', () => {
  it('both package targets carry --publish never', () => {
    expect(pkg.scripts.package).toMatch(/--publish never/);
    expect(pkg.scripts['package:store'], 'appx step must not inherit publish semantics').toMatch(/--publish never/);
  });
});

describe('dev script builds electron main first (WIN-44)', () => {
  it('npm run dev compiles dist/main before launching electron', () => {
    // `main` points at dist/main/index.js (gitignored). Without build:electron ahead of the
    // concurrent launch, a fresh-clone `npm run dev` dies inside Electron ("Unable to load
    // app") instead of failing at a named build step.
    expect(pkg.main).toBe('dist/main/index.js');
    expect(pkg.scripts.dev).toMatch(/^npm run build:electron && concurrently /);
    expect(pkg.scripts.dev).toContain('npm run dev:electron');
  });

  it('DEVELOPER.md states the dist/main prerequisite for dev:electron', () => {
    expect(developer).toMatch(/`npm run dev` \| `build:electron` first/);
    expect(developer).toMatch(/`npm run dev:electron`[^\n]*`dist\/main\/` must already exist/);
  });
});

describe('signing.md artifact name (M-WINDOWS-13)', () => {
  it('names the artifact the build actually produces', () => {
    // package.json build.nsis.artifactName = ${productName}-Setup-${version}.${ext}
    //   → Phlix-Setup-1.0.0.exe. The doc's old 'Phlix-1.0.0-setup.exe' never matches.
    expect(pkg.build.nsis.artifactName).toBe('${productName}-Setup-${version}.${ext}');
    expect(signing).not.toMatch(/Phlix-1\.0\.0-setup\.exe/);
    expect(signing).toMatch(/Phlix-Setup-1\.0\.0\.exe/);
  });
});

describe('README end-user disclosures (M-WINDOWS-08 / 21 / 43 / 47 / 55)', () => {
  it('privacy section discloses the updater phone-home and nothing else', () => {
    expect(readme).toMatch(/## Privacy/);
    const privacy = readme.slice(readme.indexOf('## Privacy'));
    expect(privacy).toMatch(/github\.com/);
    expect(privacy).toMatch(/update/i);
    expect(privacy.slice(0, 1200)).toMatch(/no usage data|no telemetry/i);
  });
  it('uninstall + data-persistence truth is documented', () => {
    expect(readme).toMatch(/## Uninstall/);
    const un = readme.slice(readme.indexOf('## Uninstall'), readme.indexOf('## Uninstall') + 1500);
    expect(un).toMatch(/%APPDATA%\\Phlix/);
    expect(un).toMatch(/deleteAppDataOnUninstall/); // named law: unset on purpose
  });
  it('TLS expectations cover self-signed certificates', () => {
    expect(readme).toMatch(/self-signed/i);
    expect(readme).toMatch(/certificate/i);
  });
  it('env table names every knob the code reads', () => {
    for (const knob of ['PHLIX_DISABLE_GPU', 'PHLIX_FORCE_PRODUCTION', 'VITE_PHLIX_LOCALE', 'VITE_PHLIX_SERVER_URL']) {
      expect(readme, `README env docs: ${knob}`).toContain(knob);
    }
  });
  it('DEVELOPER.md enumerates the electron-store keys the main process writes', () => {
    for (const key of ['serverUrl', 'hubUrl', 'deviceId', 'windowBounds', 'minimizeToTray',
      'notificationsEnabled', 'connectionMode', 'activeServerId', 'disableHardwareAcceleration']) {
      expect(developer, `DEVELOPER store-key docs: ${key}`).toContain(`'${key}'`);
    }
  });
});

describe('canonical naming (M-WINDOWS-48)', () => {
  it('the human name is Phlix for Windows everywhere end-user facing', () => {
    expect(readme.split('\n')[0]).toBe('# Phlix for Windows');
    expect(readme).not.toMatch(/Phlix Windows\b/); // bare drift form retired
    expect(readme).toMatch(/## Naming/);           // the law itself is recorded
  });
  it('package.json description drops the server/client ambiguity', () => {
    expect(pkg.description).not.toBe('Phlix Media Server Client for Windows');
    expect(pkg.description).toMatch(/Phlix for Windows/);
  });
});

describe('close-to-tray exposure is documented (M-WINDOWS-45)', () => {
  it('README tells the user what keeps running after the window closes', () => {
    expect(readme).toMatch(/^### Closing the Window$/m);
    const sec = readme.slice(readme.indexOf('### Closing the Window'), readme.indexOf('### Closing the Window') + 2000);
    expect(sec).toMatch(/minimizeToTray/);
    expect(sec).toMatch(/signed-in|session/i);
    expect(sec).toMatch(/lock/i);
    expect(sec).toMatch(/Quit/i);
  });
});

describe('ci-baseline holds no fabricated data (M-WINDOWS-26)', () => {
  const doc = read('docs/ci-baseline.md');
  it('the August synthetic run-id block is gone', () => {
    expect(doc).not.toMatch(/10876543/);
    expect(doc).not.toMatch(/illustrative, not real/);
  });
  it('a real dated snapshot replaced it', () => {
    expect(doc).toMatch(/Recent CI Snapshot/);
    expect(doc).toMatch(/fetched 2026-10-30T19:16Z/);
    // cancel-in-progress cadence is explained, not presented as failure.
    expect(doc).toMatch(/cancel-in-progress/);
  });
});

describe('ADR-002 records the SHIPPED CSP (M-WINDOWS-42)', () => {
  const adr = read('docs/decisions/002-csp-directives.md');
  const html = read('src/renderer/index.html');
  it('the Decision block is byte-identical to the meta tag content', () => {
    const shipped = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1].trim();
    const fenced = adr.match(/## Decision[\s\S]*?```\n([^\n]+)\n```/)[1].trim();
    expect(fenced).toBe(shipped);
  });
  it('the ws: grant carries its direct-mode rationale', () => {
    expect(adr).toMatch(/`ws:` in `connect-src`/);
    expect(adr).toMatch(/SyncPlay websocket/);
    expect(adr).toMatch(/Revision 2026-10-31/);
  });
});

describe('the IPC doc states the real enforcement law (M-WINDOWS-39/51)', () => {
  const doc = read('docs/ipc-channels.md');
  it('the five-leg truth: the no-consumer set is a named inventory, not prose', () => {
    expect(doc).toMatch(/PRELOAD_SHELL_ONLY/);
    // The blanket 'renderer call sites' column claim is scoped by the law note.
    expect(doc).toMatch(/A fifth leg/);
  });
  it('the revived notification consumer is cited on its row', () => {
    expect(doc).toMatch(/`notification:show`.*incompatible-server boot reply/s);
  });
});

// ---- w03/L6 (reviews 2026-11-04 docmaint#1 / writer#1) ----

const claude = read('CLAUDE.md');

describe('tokenStore custody is live (MW-051)', () => {
  // The v0.99.12 wave shipped the ui tokenStore seam and boot() threads the
  // vault adapter through it (main.ts createVaultTokenStore + the tokenStore
  // spread into createPhlixApp). Every "ships unused until the seam lands"
  // sentence was false prose about a security-custody surface — forbidden now.
  const STALE = [
    /ships?\s+UNUSED\s+until/i,
    /unused\s+until\s+the\s+.{0,40}seam\s+lands/i,
    /boots\s+into\s+place\s+the\s+moment/i,
    /seam\s+rider\b/i,
  ];
  it('no doc still claims the DPAPI adapter ships unused', () => {
    for (const [name, doc] of [
      ['README.md', readme], ['DEVELOPER.md', developer],
      ['CLAUDE.md', claude], ['AGENTS.md', agents],
    ]) {
      for (const rx of STALE) {
        expect(doc, `${name}: ships-unused era prose must not return (${rx.source})`).not.toMatch(rx);
      }
    }
    // The positive truth stays stated (What Works) — purge must not erase it.
    expect(readme, 'README must keep asserting the adapter is WIRED').toMatch(/token-store adapter WIRED/i);
  });
  it('boot() really threads the vault store through the ui seam', () => {
    const main = read('src/renderer/main.ts');
    expect(main).toMatch(/const tokenStore = createVaultTokenStore\(api\);/);
    expect(main).toMatch(/foldPlaintextTokensToVault\(tokenStore\)/);
    expect(main).toMatch(/\.\.\.\(tokenStore \? \{ tokenStore \} : \{\}\)/);
  });
});

// ---------------------------------------------------------------------------
// w10/L1 (windows__casualgamer #5): the Keyboard shortcuts section had never
// been rotated after the m10 pass stripped the displayed accelerators, and it
// claimed the transport keys work ONLY inside the player — the relay
// (src/renderer/electronBridge.ts installFocusGuard) returns early ON the
// player route, so the exact opposite is true: the shell relays those keys on
// every route EXCEPT the player, where the vendored engine owns them.
// ---------------------------------------------------------------------------
describe('README keyboard-shortcuts truth (w10/L1)', () => {
  const FORBIDDEN = [
    /Only while the \*\*player\*\* has focus/,
    /menu rows? show them as a hint/i,
    /show them as a hint/i,
    /carrying displayed-but-unregistered keys/i
  ];
  it('no shortcut prose claims the menu hints unregistered keys or player-only scope', () => {
    for (const rx of FORBIDDEN) {
      expect(readme, `README shortcuts: stale era prose must not return (${rx.source})`).not.toMatch(rx);
    }
    // The intro promised displayed-but-unregistered keys existed; m10 made
    // that sentence about nothing — it must not come back either.
    expect(readme, 'README shortcuts: a menu row never displays an unregistered key').not.toMatch(/everything else that a menu row \*displays\*/);
  });
  it('the transport row states the relay scope truth and the no-hint law', () => {
    const section = (() => {
      const start = readme.indexOf('### Keyboard shortcuts');
      expect(start, 'README lost its Keyboard shortcuts section').toBeGreaterThan(-1);
      const end = readme.indexOf('### ', start + 5);
      return readme.slice(start, end === -1 ? undefined : end);
    })();
    expect(section, 'the relay scope (outside the player) must be stated').toMatch(/outside\*\* the player/);
    expect(section, 'the vendored-engine jurisdiction must be stated').toMatch(/engine/i);
    expect(section, 'the no-hint law must be stated').toMatch(/no (shortcut )?hint/i);
    expect(section, 'F11/Ctrl-, stay described as registered').toContain('registered menu accelerator');
    expect(section, 'the click surfaces keep routing regardless of focus').toMatch(/regardless of focus/);
  });
});

// ---------------------------------------------------------------------------
// S-windows-39 (phlix-windows-002 / -029 / -030 / -067): CLAUDE.md is AGENTS.md's
// Caliber twin and rotted silently — it still taught the retired
// `http://localhost:8096` boot fallback (an agent "restoring" it would undo the
// M-WINDOWS-07 empty-base security law), claimed a 58% coverage floor the config
// never had, and BOTH docs omitted the `lcov` reporter (CI uploads lcov.info to
// Codecov + Codacy) and the *.test.mjs include glob (the plain-Node law-pin
// corpus — this file among them). The guard now reads CLAUDE.md with the same
// law as AGENTS.md and pins the test-tooling sentences against vitest.config.mts,
// the single authority.
// ---------------------------------------------------------------------------

const vitestConfig = read('vitest.config.mts');

describe('resolveConfig law in the CLAUDE.md twin + localhost:8096 fail-loud (phlix-windows-002)', () => {
  it('CLAUDE.md file-table row describes the empty-base fallback, not the retired localhost guess', () => {
    const line = claude.split('\n').find((l) => l.includes('resolveConfig.ts'));
    expect(line, 'CLAUDE.md resolveConfig row present').toBeDefined();
    expect(line).not.toMatch(/localhost:8096/);
    expect(line).toMatch(/empty/i);
    expect(line).toMatch(/Connect/i);
  });
  it('no agent doc may revive the localhost:8096 fallback prose', () => {
    expect(agents, 'AGENTS.md: retired-guess prose must not return').not.toMatch(/localhost:8096/);
    expect(claude, 'CLAUDE.md: retired-guess prose must not return').not.toMatch(/localhost:8096/);
  });
});

describe('test-tooling sentences are true to vitest.config.mts in both agent docs (phlix-windows-029 / -030 / -067)', () => {
  it('the authority itself holds the shape the docs teach: three globs, lcov reporter, lines: 85', () => {
    expect(vitestConfig).toMatch(/include:\s*\[[^\]]*'tests\/\*\*\/\*\.test\.ts'[^\]]*'tests\/\*\*\/\*\.test\.tsx'[^\]]*'tests\/\*\*\/\*\.test\.mjs'[^\]]*\]/s);
    expect(vitestConfig).toMatch(/reporter:\s*\[[^\]]*'lcov'[^\]]*\]/s);
    expect(vitestConfig).toMatch(/lines:\s*85\b/);
  });
  for (const [name, doc] of [['AGENTS.md', agents], ['CLAUDE.md', claude]]) {
    it(`${name} enumerates all three test globs including *.test.mjs (phlix-windows-030)`, () => {
      expect(doc, `${name}: tests/**/*.test.ts glob`).toContain('tests/**/*.test.ts');
      expect(doc, `${name}: tests/**/*.test.tsx glob`).toContain('tests/**/*.test.tsx');
      expect(doc, `${name}: the .mjs law-pin corpus must be visible to agents`).toContain('tests/**/*.test.mjs');
    });
    it(`${name} names the lcov reporter and the CI upload it feeds (phlix-windows-067)`, () => {
      expect(doc, `${name}: lcov is listed among the reporters`).toMatch(/`lcov`/);
      expect(doc, `${name}: the lcov.info upload purpose is stated`).toMatch(/lcov\.info/);
    });
    it(`${name} states the real coverage floor (lines: 85), not the fabricated 58% (phlix-windows-029)`, () => {
      expect(doc, `${name}: the vitest.config.mts threshold is quoted`).toMatch(/lines: 85/);
      expect(doc, `${name}: 58% floor prose must not return`).not.toMatch(/58\s*%/);
    });
  }
});

// ---------------------------------------------------------------------------
// S-windows-40 (phlix-windows-032 / -033 / -034): DEVELOPER.md's procedure
// recipes were false-complete — the IPC handler recipe stopped at the type
// declaration and never named `docs/ipc-channels.md` (which
// tests/unit/ipcChannels.test.ts enforces table-exhaustive), the @phlix/ui
// re-pin recipe skipped the lockfile regeneration and locale re-vendor legs
// (lockwalk + the locale law pins redden without them), and no doc anywhere
// told Linux/macOS contributors which CI legs their OS can actually
// reproduce. The pins below hold all three procedures open.
// ---------------------------------------------------------------------------

const contributing = read('CONTRIBUTING.md');

describe('DEVELOPER.md procedure truth (phlix-windows-032 / -033 / -034)', () => {
  it('the IPC recipe names the sender-trust law and the docs/ipc-channels.md registration leg', () => {
    const security = developer.slice(developer.indexOf('### IPC Security'), developer.indexOf('### Content Security'));
    expect(security, 'sender-trust convention must be law-stated in IPC Security').toMatch(/senderTrusted/);
    expect(security, 'deny-by-default posture must be named').toMatch(/deny-by-default/i);
    const recipe = developer.slice(developer.indexOf('### Adding a New IPC Handler'), developer.indexOf('### Adding UI'));
    expect(recipe, 'step 1 must gate the handler with the sender check').toMatch(/senderTrusted\(event\)/);
    expect(recipe, 'recipe must carry a 4th step (phlix-windows-032)').toMatch(/^4\. /m);
    expect(recipe, 'step 4 must name the channel registry doc').toContain('docs/ipc-channels.md');
    expect(recipe, 'step 4 must name the enforcing test').toContain('ipcChannels.test.ts');
  });

  it('the @phlix/ui re-pin recipe is the full 5-leg loop, not bump-and-test', () => {
    const ui = developer.slice(developer.indexOf('### Adding UI'), developer.indexOf('### Bridging a new Electron media command'));
    expect(ui, 'leg 1: pin bump').toMatch(/bump the pinned/);
    expect(ui, 'leg 2: lockfile regeneration').toMatch(/npm install/);
    expect(ui, 'leg 2: the lockwalk enforcement is named').toContain('lockwalk');
    expect(ui, 'leg 3: locale re-vendor').toContain('scripts/sync-ui-locale-bundles.mjs');
    expect(ui, 'leg 4: the pin lines ride SOURCE_REF').toContain('SOURCE_REF');
    expect(ui, 'leg 4: the pin-history table home is named').toContain('docs/i18n.md');
    expect(ui, 'leg 5: the verification run').toMatch(/npm test/);
    expect([...ui.matchAll(/^\d+\. /gm)].length, 're-pin loop is exactly five numbered legs').toBe(5);
  });

  it('a dev-OS capability matrix exists and CONTRIBUTING points at it', () => {
    expect(developer, 'matrix section exists').toMatch(/^### Dev-OS capability matrix$/m);
    const matrix = developer.slice(developer.indexOf('### Dev-OS capability matrix'), developer.indexOf('### TypeScript Configuration'));
    expect(matrix, 'matrix names the packaging leg Windows-only').toContain('npm run package');
    expect(matrix, 'matrix mirrors the Windows CI runner').toContain('windows-2025');
    expect(matrix, 'matrix mirrors the Linux CI runner').toContain('ubuntu-26.04');
    expect(matrix, 'matrix names the DPAPI custody surface').toMatch(/DPAPI/i);
    expect(matrix, 'matrix names tray/thumbar verification').toMatch(/tray/i);
    expect(matrix, 'matrix names SMTC / media-session verification').toMatch(/SMTC|mediaSession/);
    expect(contributing, 'CONTRIBUTING points contributors at the matrix').toMatch(/capability matrix/i);
  });
});


// ---------------------------------------------------------------------------
// S-win-044 (phlix-windows-079): the README quotes main-process chrome labels
// the app renders from src/main/i18n/en.ts. The quotes had drifted from the
// shipped strings ('Update ready' vs 'Update Ready', 'Restart to install Phlix
// <version>' vs the {version} placeholder form, ellipsis-worn "Something went
// wrong…", bare 'Reload' vs the 'Reload window' button label). Re-quoted from
// the catalog; the pairing is pinned here so a future rotation of either side
// reddens a test instead of shipping prose about labels the app never shows.
// ---------------------------------------------------------------------------

const mainEn = read('src/main/i18n/en.ts');

// Pull one catalog value out of the en.ts source, scoped to its group (the
// .mjs law-pin corpus stays plain-Node ESM — no TS import). The groups read
// here are flat and 2-space indented, so the next `\n  }` closes the block —
// brace counts inside string values (`{version}`) never truncate it.
const enVal = (group, key) => {
  const open = mainEn.indexOf(`\n  ${group}: {`);
  if (open === -1) throw new Error(`en.ts group '${group}' not found`);
  const close = mainEn.indexOf('\n  }', open);
  const blk = mainEn.slice(open, close === -1 ? undefined : close);
  const m = blk.match(new RegExp(`\\b${key}: (['"])((?:\\\\.|(?!\\1).)*)\\1`));
  if (!m) throw new Error(`en.ts key '${group}.${key}' not found`);
  return m[2].replace(/\\'/g, "'").replace(/\\"/g, '"');
};

describe('README quoted chrome labels are byte-equal to en.ts (phlix-windows-079)', () => {
  for (const [group, key] of [
    ['updater', 'availableTitle'],
    ['updater', 'readyTitle'],
    ['updater', 'notAvailableTitle'],
    ['menu', 'installUpdate'],
    ['crash', 'title'],
    ['crash', 'reload'],
  ]) {
    it(`the README quotes the shipped en.ts value for '${group}.${key}'`, () => {
      expect(readme, `README must quote the shipped '${group}.${key}' label verbatim`).toContain(enVal(group, key));
    });
  }
  it('the retired drift forms never return', () => {
    expect(readme).not.toMatch(/Update ready/);
    expect(readme).not.toMatch(/Restart to install Phlix <version>/);
    expect(readme).not.toMatch(/\*Restart to install Phlix …\*/);
    expect(readme).not.toMatch(/\*Restart to install …\*/);
    expect(readme).not.toMatch(/Something went wrong…/);
    expect(readme).not.toMatch(/offers Reload\b/);
    expect(readme).not.toMatch(/\*\*Reload\*\* button/);
    expect(readme).not.toMatch(/"update available" prompt/);
  });
});

describe('heading shape — no lane ids in doc headings (phlix-windows-072)', () => {
  const LANE_ID_HEADING = /^#{1,6} .*(W\d+\.\d+|w\d+\/L\d+|S-windows-\d+|M-WINDOWS-\d+|WIN-\d+|phlix-windows-\d+)/;
  const lawDocs = ['README.md', 'AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md', 'DEVELOPER.md']
    .map((p) => [p, read(p)])
    .concat(
      readdirSync(resolve(__dirname, '../../docs'))
        .filter((f) => f.endsWith('.md'))
        .map((f) => ['docs/' + f, read('docs/' + f)]),
    );
  for (const [file, text] of lawDocs) {
    it(`${file} carries no lane-id headings`, () => {
      const offenders = text.split('\n').filter((line) => LANE_ID_HEADING.test(line));
      expect(offenders, `${file}: lane ids belong in body prose, not headings`).toEqual([]);
    });
  }
});
