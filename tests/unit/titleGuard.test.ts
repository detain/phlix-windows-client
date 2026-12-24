/**
 * @vitest-environment node
 *
 * MW-120 (review windows__secnet #1): window-title provenance.
 *
 * Navigation into the main window intentionally still admits every http(s)
 * target (OIDC/GitHub redirect chains — the narrowing alternative is rejected
 * in the enforceTitleProvenance docblock in src/main/index.ts). What ships
 * instead is the title half of the law: only OUR documents — the packaged
 * app://- shell, and in dev mode the vite entry — may relabel the window
 * chrome. Every other document's title update is preventDefault'd, and the
 * window's identity starts from the static `title: 'Phlix'` construction
 * option, so the chrome can never be spoofed by a foreign page.
 *
 * Mock header mirrors tests/unit/serverTooOldDialog.test.ts (the proven
 * index.ts-importable electron harness); nativeImage additionally carries
 * isEmpty() false so a synchronously-running boot path cannot throw on the
 * MW-114/115 asset probing.
 */
import { describe, it, expect, vi } from 'vitest';
import * as path from 'path';
import { readFileSync } from 'fs';

const PROJECT_ROOT = path.resolve(__dirname, '../..');

vi.mock('electron-log', () => ({
  default: {
    initialize: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

vi.mock('electron-store', () => ({
  default: vi.fn(function () {
    return {
      get: vi.fn(() => null),
      set: vi.fn()
    };
  })
}));

vi.mock('electron', () => ({
  powerMonitor: { on: vi.fn() },
  app: {
    getPath: vi.fn(() => path.join(PROJECT_ROOT, 'dist')),
    getVersion: vi.fn(() => '1.0.0'),
    isPackaged: true,
    whenReady: vi.fn(() => Promise.resolve()),
    quit: vi.fn(),
    on: vi.fn(),
    requestSingleInstanceLock: vi.fn(() => true)
  },
  BrowserWindow: vi.fn(function () {
    return {
      loadURL: vi.fn(),
      show: vi.fn(),
      hide: vi.fn(),
      close: vi.fn(),
      setAlwaysOnTop: vi.fn(),
      isFullScreen: vi.fn(() => false),
      setFullScreen: vi.fn(),
      isDestroyed: vi.fn(() => false),
      on: vi.fn(),
      once: vi.fn(),
      webContents: {
        send: vi.fn(),
        getURL: vi.fn(() => ''),
        setWindowOpenHandler: vi.fn(() => ({ action: 'deny' })),
        on: vi.fn()
      }
    };
  }),
  session: { defaultSession: { on: vi.fn(), setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() } },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: () => {
      throw new Error('mock safeStorage');
    },
    decryptString: () => {
      throw new Error('mock safeStorage');
    }
  },
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn()
  },
  protocol: {
    handle: vi.fn(),
    registerSchemesAsPrivileged: vi.fn()
  },
  shell: {
    openExternal: vi.fn()
  },
  nativeImage: {
    createFromPath: vi.fn(() => ({
      isEmpty: () => false,
      resize: vi.fn(() => ({ width: 16, height: 16 }))
    })),
    createEmpty: vi.fn(() => ({
      isEmpty: () => true,
      resize: vi.fn(() => ({ width: 16, height: 16 }))
    }))
  },
  Menu: {
    buildFromTemplate: vi.fn(() => ({})),
    setApplicationMenu: vi.fn()
  },
  Tray: vi.fn(function () {
    return {
      setToolTip: vi.fn(),
      setContextMenu: vi.fn(),
      on: vi.fn()
    };
  }),
  dialog: {
    showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
    showMessageBox: vi.fn(() => Promise.resolve({ response: 0 }))
  }
}));

import { enforceTitleProvenance, buildContextMenuTemplate, foreignChromeTitle } from '../../src/main/index';

function titleEvent() {
  return { preventDefault: vi.fn() };
}

describe('enforceTitleProvenance (MW-120)', () => {
  it('the packaged shell document keeps title control (every app://- path)', () => {
    for (const url of ['app://-/app/', 'app://-/app/settings', 'app://-/app/player/x']) {
      const event = titleEvent();
      enforceTitleProvenance(event, url, false);
      expect(event.preventDefault, url).not.toHaveBeenCalled();
    }
  });

  it('foreign documents cannot relabel the chrome — every one is prevented', () => {
    // https external (IdP landing page class), file, data, a hostile loopback
    // page, and the uncommitted empty URL (fail closed — keep last trusted
    // label rather than adopt a mid-transition document's title).
    for (const url of ['https://evil.example.com/title-spoof', 'http://127.0.0.1:5173/', 'file:///C:/x.html', 'data:text/html,<title>X</title>', '']) {
      const event = titleEvent();
      enforceTitleProvenance(event, url, false);
      expect(event.preventDefault, url).toHaveBeenCalledTimes(1);
    }
  });

  it('dev mode admits the vite entry ONLY — and still denies everything else', () => {
    const dev = titleEvent();
    enforceTitleProvenance(dev, 'http://localhost:5173/app/settings', true);
    expect(dev.preventDefault).not.toHaveBeenCalled();
    const hostile = titleEvent();
    enforceTitleProvenance(hostile, 'https://evil.example.com', true);
    expect(hostile.preventDefault).toHaveBeenCalledTimes(1);
    const lookalike = titleEvent();
    enforceTitleProvenance(lookalike, 'http://localhost:5174/', true);
    expect(lookalike.preventDefault).toHaveBeenCalledTimes(1);
  });

  // MW-120 fold (w13L10 review, Info class): the dev arm matched with
  // startsWith — a USERINFO look-alike ('http://localhost:5173@evil.example/'
  // parses to host evil.example, yet literally starts with the dev origin)
  // and a port superstring ('http://localhost:51730/') both won title
  // control in dev builds. The cure is the repo's own permissionGuard
  // idiom: parse, then compare protocol + hostname + port for equality.
  it('the parsed dev arm denies look-alikes a raw prefix match would admit', () => {
    for (const url of ['http://localhost:5173@evil.example/', 'http://localhost:51730/', 'http://localhost:5173.evil.example/']) {
      const event = titleEvent();
      enforceTitleProvenance(event, url, true);
      expect(event.preventDefault, url).toHaveBeenCalledTimes(1);
    }
  });

  it('the parsed dev arm still admits the real /app/ entry and its routes', () => {
    for (const url of ['http://localhost:5173/app/', 'http://localhost:5173/app/player/3']) {
      const event = titleEvent();
      enforceTitleProvenance(event, url, true);
      expect(event.preventDefault, url).not.toHaveBeenCalled();
    }
  });
});

describe('MW-120 wiring (static pins — the unit law alone cannot see registration)', () => {
  const source = readFileSync(path.resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8');

  it('windowOptions carry the static Phlix identity', () => {
    expect(source).toMatch(/\n {4}title: 'Phlix',/);
  });

  // S-win-039 (phlix-windows-021): the registration pin here ("createWindow
  // registers the provenance gate on page-title-updated, reading the live
  // document URL") is RETIRED — tests/unit/windowEventReplay.test.ts boots
  // the real main module and replays the live page-title-updated arm
  // (own document passes, foreign denied + indicator, empty fails closed),
  // which proves the registration AND that the registered body reads the
  // live URL correctly.
  it('the navigation allowlist law stays documented at the gate, not silently split', () => {
    // The narrowing-rejection rationale must live next to the shipped cure,
    // or a future reader "fixes" the allowlist the register rejected fixing.
    expect(source).toMatch(/DELIBERATELY REJECTED/);
    expect(source).toMatch(/OIDC\/GitHub/);
  });
});

/**
 * S-windows-20 (phlix-windows-045): the context-menu template is provenance-
 * aware. Editable fields inside FOREIGN documents lose the app-chrome roles
 * (undo/redo/cut/select-all) and keep exactly copy+paste; own documents (and
 * synthetic params carrying no frame URL — the M5 shape) keep the full
 * template; the non-editable arms are origin-independent (Copy out is always
 * the user's right, plain clicks never pop).
 */
describe('buildContextMenuTemplate foreign trim (S-windows-20)', () => {
  function menuRoles(template: ReadonlyArray<object>): string[] {
    return template.map((raw) => {
      const item = raw as { role?: unknown; type?: unknown; label?: unknown };
      return String(item.role ?? item.type ?? item.label);
    });
  }

  it('editable field in a foreign document: exactly copy+paste (trim, not suppress)', () => {
    const withSelection = menuRoles(buildContextMenuTemplate({
      isEditable: true, selectionText: 'typed', frameURL: 'https://evil.example/steal'
    } as never));
    expect(withSelection).toEqual(['copy', 'paste']);
    const bare = menuRoles(buildContextMenuTemplate({
      isEditable: true, selectionText: '', frameURL: 'https://evil.example/form'
    } as never));
    expect(bare, 'empty foreign selection must not restore the chrome roles').toEqual(['copy', 'paste']);
  });

  it('editable field in the own shell keeps the full M5 template', () => {
    expect(menuRoles(buildContextMenuTemplate({
      isEditable: true, selectionText: 'sel', frameURL: 'app://-/app/settings'
    } as never))).toEqual(['undo', 'redo', 'separator', 'cut', 'copy', 'paste', 'selectAll']);
    expect(menuRoles(buildContextMenuTemplate({
      isEditable: true, selectionText: '', frameURL: 'app://-/app/settings'
    } as never))).toEqual(['undo', 'redo', 'separator', 'paste', 'selectAll']);
  });

  it('packaged builds classify the dev vite entry as foreign (isDev false at unit time)', () => {
    // app.isPackaged is true in this harness → the dev entry is NOT own here;
    // the dev-own arm itself is pinned in tests/unit/navigationGuard.test.ts.
    expect(menuRoles(buildContextMenuTemplate({
      isEditable: true, selectionText: 'sel', frameURL: 'http://localhost:5173/app/'
    } as never))).toEqual(['copy', 'paste']);
  });

  it('no frame URL (synthetic/M5 shape) is not evidence of foreignness — full template', () => {
    expect(menuRoles(buildContextMenuTemplate({
      isEditable: true, selectionText: 'sel', mediaType: 'none', editFlags: {}
    } as never))).toEqual(['undo', 'redo', 'separator', 'cut', 'copy', 'paste', 'selectAll']);
  });

  it('non-editable arms stay origin-independent', () => {
    expect(menuRoles(buildContextMenuTemplate({
      isEditable: false, selectionText: 'foreign text', frameURL: 'https://evil.example'
    } as never))).toEqual(['copy']);
    expect(buildContextMenuTemplate({
      isEditable: false, selectionText: '', frameURL: 'https://evil.example'
    } as never)).toEqual([]);
  });
});

/**
 * S-windows-20 (phlix-windows-046): the additive foreign-doc chrome
 * indicator. Own documents get null (the MW-120 gate keeps sole charge of
 * their labels); foreign committed documents label the chrome with their REAL
 * origin — origin only, never href, so redirect-chain query secrets and
 * userinfo cannot ride the taskbar/Alt-Tab/screenshot plane. Empty or
 * unparseable URLs get null: no evidence, no chrome change (the same fail-
 * closed nuance as the title gate).
 */
describe('foreignChromeTitle (S-windows-20)', () => {
  it('own documents get NO indicator — the provenance gate stays sole-charge', () => {
    expect(foreignChromeTitle('app://-/app/settings', false)).toBeNull();
    expect(foreignChromeTitle('app://-/app/player/3', false)).toBeNull();
    expect(foreignChromeTitle('http://localhost:5173/app/', true)).toBeNull();
  });

  it('foreign documents carry a visible indicator with their real origin', () => {
    expect(foreignChromeTitle('https://evil.example/login?next=/steal', false))
      .toBe('Phlix — external page: https://evil.example');
    expect(foreignChromeTitle('http://127.0.0.1:8096/', false))
      .toBe('Phlix — external page: http://127.0.0.1:8096');
    // Packaged mode: even the vite entry is a foreign document.
    expect(foreignChromeTitle('http://localhost:5173/app/', false))
      .toBe('Phlix — external page: http://localhost:5173');
  });

  it('the label never carries userinfo, path, query or hash (no secrets into the title)', () => {
    const label = foreignChromeTitle('https://user:hunter2@phishing.example/callback?code=SECRET&state=x#frag', false);
    expect(label).toBe('Phlix — external page: https://phishing.example');
    expect(label).not.toMatch(/hunter2|SECRET|callback|frag/);
  });

  it('empty and unparseable URLs leave the chrome label untouched (fail closed)', () => {
    expect(foreignChromeTitle('', false)).toBeNull();
    expect(foreignChromeTitle('not a url', false)).toBeNull();
  });
});

describe('S-windows-20 wiring (static pins — unit laws alone cannot see registration)', () => {
  const source = readFileSync(path.resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8');

  // S-win-039 (phlix-windows-021): the two registration pins that lived
  // here — the title-event arm's indicator line and the did-navigate
  // chrome-label line — are RETIRED: tests/unit/windowEventReplay.test.ts
  // replays both live arms with fabricated events (foreign title denied +
  // origin-only indicator asserted, committed foreign nav labels, own nav
  // restores 'Phlix'), superseding what the source-text regexes could only
  // pin as shape. The context-menu trim pin below stays — replay does not
  // cover that arm.
  it('the context-menu trim classifies the frame URL through the single own-document law', () => {
    expect(source).toMatch(/params\.frameURL && !isOwnDocument\(params\.frameURL, isDev\)/);
    expect(source).toMatch(/return \[\{ role: 'copy' \}, \{ role: 'paste' \}\];/);
  });
});
