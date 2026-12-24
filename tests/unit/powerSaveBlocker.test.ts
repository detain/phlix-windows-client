/**
 * @vitest-environment node
 *
 * Tests for W4.6: Sleep inhibition during playback.
 *
 * Verifies:
 * - powerBlockerId is module-level state in main/index.ts
 * - ensurePowerBlocker() function is defined and exported for testing
 * - ensurePowerBlocker(true) calls powerSaveBlocker.start('prevent-display-sleep')
 * - ensurePowerBlocker(false) calls powerSaveBlocker.stop(id) then resets id to null
 * - second start doesn't call start again (idempotency via isStarted check)
 * - power:update IPC handler is registered
 * - preload exposes updatePowerBlocker (ipcRenderer.send)
 * - electron.d.ts declares updatePowerBlocker type
 * - electronBridge calls updatePowerBlocker after play/pause toggle
 * - Four teardown paths: close handler, before-quit handler, render-process-gone
 * - power:resume re-arm is renderer-truth-driven (phlix-windows-006 / S-windows-04)
 * - windows-007 (S-win-008): a close that becomes a minimize-to-tray KEEPS the
 *   blocker (behavioral legs at the bottom boot the real main module)
 */

import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const PROJECT_ROOT = resolve(__dirname, '../..');

const mainSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8');
const preloadSource = readFileSync(resolve(PROJECT_ROOT, 'src/preload/index.ts'), 'utf-8');
const bridgeSource = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/electronBridge.ts'), 'utf-8');
const typesSource = readFileSync(resolve(PROJECT_ROOT, 'src/renderer/types/electron.d.ts'), 'utf-8');

describe('powerBlockerId module-level state (W4.6)', () => {
  it('powerBlockerId is declared as module-level variable', () => {
    // Should be: let powerBlockerId: number | null = null;
    expect(mainSource).toMatch(/let\s+powerBlockerId\s*:\s*number\s*\|\s*null\s*=/);
  });

  it('powerBlockerId is initialized to null', () => {
    expect(mainSource).toMatch(/let\s+powerBlockerId\s*:\s*number\s*\|\s*null\s*=\s*null/);
  });
});

describe('ensurePowerBlocker function (W4.6)', () => {
  it('ensurePowerBlocker function is defined', () => {
    expect(mainSource).toMatch(/function\s+ensurePowerBlocker\s*\(\s*start:\s*boolean\s*\)/);
  });

  it('ensurePowerBlocker(true) calls powerSaveBlocker.start with prevent-display-sleep', () => {
    // When start is true and blocker not started, call powerSaveBlocker.start('prevent-display-sleep')
    expect(mainSource).toMatch(/powerSaveBlocker\s*\.\s*start\s*\(\s*['"]prevent-display-sleep['"]\s*\)/);
  });

  it('ensurePowerBlocker(false) calls powerSaveBlocker.stop with the blocker id', () => {
    // When start is false, call powerSaveBlocker.stop(powerBlockerId)
    expect(mainSource).toMatch(/powerSaveBlocker\s*\.\s*stop\s*\(\s*powerBlockerId\s*\)/);
  });

  it('ensurePowerBlocker(false) resets powerBlockerId to null after stopping', () => {
    // After stopping, powerBlockerId should be set to null
    expect(mainSource).toMatch(/powerBlockerId\s*=\s*null/);
  });

  it('ensurePowerBlocker(true) checks isStarted before calling start (idempotency)', () => {
    // Should check if blocker is already started before calling start again
    expect(mainSource).toMatch(/powerSaveBlocker\s*\.\s*isStarted\s*\(\s*powerBlockerId\s*\)/);
  });

  it('ensurePowerBlocker uses null check before calling start', () => {
    // Should check if powerBlockerId is null before starting
    expect(mainSource).toMatch(/powerBlockerId\s*===\s*null/);
  });

  it('ensurePowerBlocker logs when display sleep is blocked', () => {
    // Log message in template literal: `[power] Display sleep blocked (id: ${powerBlockerId})`
    expect(mainSource).toMatch(/\[power\]\s+Display sleep blocked/);
  });

  it('ensurePowerBlocker logs when display sleep is unblocked', () => {
    // Log message in template literal: `[power] Display sleep unblocked (id: ${powerBlockerId})`
    expect(mainSource).toMatch(/\[power\]\s+Display sleep unblocked/);
  });
});

describe('power:update IPC handler (W4.6)', () => {
  it('main process registers ipcMain.on handler for power:update', () => {
    expect(mainSource).toMatch(/ipcMain\.on\s*\(\s*['"]power:update['"]\s*,/);
  });

  it('power:update handler destructures playing from the payload', () => {
    // m5: the payload arrives untyped and the boolean law moved INTO the
    // handler (refuse-and-warn) — the destructure-shape pin follows.
    expect(mainSource).toMatch(/payload: \{ playing\?: unknown \}/);
  });

  it('power:update handler calls ensurePowerBlocker with playing boolean', () => {
    expect(mainSource).toMatch(/ensurePowerBlocker\s*\(\s*payload\.playing\s*\)/);
  });
});

describe('preload updatePowerBlocker (W4.6)', () => {
  it('preload exposes updatePowerBlocker that sends power:update', () => {
    expect(preloadSource).toMatch(/ipcRenderer\.send\s*\(\s*['"]power:update['"]\s*,\s*\{\s*playing\s*\}/);
  });
});

describe('type declaration for updatePowerBlocker (W4.6)', () => {
  it('electron.d.ts declares updatePowerBlocker function type', () => {
    expect(typesSource).toMatch(/updatePowerBlocker:\s*\(\s*playing:\s*boolean\s*\)\s*=>\s*void/);
  });
});

describe('electronBridge calls updatePowerBlocker (W4.6)', () => {
  it('bridge calls updatePowerBlocker after play/pause toggle', () => {
    // The updatePowerBlocker should be called in onMediaPlayPause handler after play/pause
    expect(bridgeSource).toMatch(/updatePowerBlocker\s*\?\.\s*\(\s*willBePlaying\s*\)/);
  });
});

describe('teardown paths release the power blocker (W4.6)', () => {
  it('close handler calls ensurePowerBlocker(false)', () => {
    // The close event handler should release the blocker
    // Use a broader pattern to capture the full handler body
    const closeHandler = mainSource.match(/mainWindow\.on\s*\(\s*['"]close['"][\s\S]*?ensurePowerBlocker\s*\(\s*false\s*\)[\s\S]*?\}\s*\)\s*;/);
    expect(closeHandler).not.toBeNull();
  });

  it('close handler evaluates the tray arm BEFORE any blocker release (windows-007)', () => {
    // windows-007 (S-win-008): the release moved INTO the else branch of the
    // minimize-to-tray decision — a close that becomes a tray minimize keeps
    // the blocker. The ordering is the law: preventDefault must be evaluated
    // before ensurePowerBlocker(false) inside the close body. The behavioral
    // legs at the bottom of this file boot the real handler and prove the
    // retention; this pin guards the shape from being re-interleaved.
    const closeHandler = mainSource.match(/mainWindow\.on\s*\(\s*['"]close['"][\s\S]*?\n\s\s\}\);/);
    expect(closeHandler, 'close handler body').not.toBeNull();
    const preventIndex = closeHandler![0].indexOf('event.preventDefault()');
    const releaseIndex = closeHandler![0].indexOf('ensurePowerBlocker(false)');
    expect(preventIndex).toBeGreaterThan(-1);
    expect(releaseIndex).toBeGreaterThan(-1);
    expect(preventIndex).toBeLessThan(releaseIndex);
  });

  it('before-quit handler calls ensurePowerBlocker(false)', () => {
    // The before-quit event should release the blocker
    const beforeQuitHandler = mainSource.match(/app\.on\s*\(\s*['"]before-quit['"][\s\S]*?ensurePowerBlocker\s*\(\s*false\s*\)[\s\S]*?\}\s*\)/);
    expect(beforeQuitHandler).not.toBeNull();
  });

  it('render-process-gone handler calls ensurePowerBlocker(false)', () => {
    // When renderer crashes, the blocker should be released
    const crashHandler = mainSource.match(/webContents\.on\s*\(\s*['"]render-process-gone['"][\s\S]*?ensurePowerBlocker\s*\(\s*false\s*\)[\s\S]*?\}\s*\)\s*;/);
    expect(crashHandler).not.toBeNull();
  });
});

describe('powerSaveBlocker import (W4.6)', () => {
  it('electron import includes powerSaveBlocker', () => {
    // powerSaveBlocker should be imported from electron
    expect(mainSource).toMatch(/powerSaveBlocker/);
  });
});

describe('power:resume re-arm is renderer-truth-driven (phlix-windows-006 / S-windows-04)', () => {
  it('main registers no powerMonitor suspend arm at all', () => {
    // phlix-windows-068: the suspend push went to a renderer that never
    // subscribed — sender, preload wrapper, type and doc row were dropped
    // together. A re-introduced arm must redden this pin (and the channel
    // inventories in ipcChannels.test.ts).
    expect(mainSource).not.toMatch(/powerMonitor\.on\s*\(\s*['"]suspend['"]/);
  });

  it('the resume arm pushes power:resume but re-arms nothing itself', () => {
    // The old body re-started the blocker off main's possibly-ghost isPlaying
    // snapshot (`if (isPlaying) ensurePowerBlocker(true)`) — that blind re-arm
    // is the #006 defect. The arm is now pure signal delivery.
    const resumeArm = mainSource.match(/powerMonitor\.on\s*\(\s*['"]resume['"]\s*,[\s\S]*?\n\s*\}\s*\)/);
    expect(resumeArm, 'resume arm still registered').not.toBeNull();
    expect(resumeArm![0]).toMatch(/webContents\.send\(\s*'power:resume'/);
    expect(resumeArm![0]).not.toMatch(/ensurePowerBlocker/);
  });

  it('the bridge derives resume truth from hasPlayableMedia, not the bare playing flag', () => {
    // Ghost-state law (#004 predicate, S-windows-01): `playing=true` with
    // `current=null` must re-assert NOT playing on wake. The behavioral legs
    // live in tests/unit/electronBridge.test.ts; this is the shape pin.
    expect(bridgeSource).toMatch(/onPowerResume\??\.\(\s*\(\)\s*=>\s*\{[\s\S]{0,200}?player\.playing && hasPlayableMedia\(player\)/);
  });

  it('the re-assertion rides the existing power:update sender (no new wire)', () => {
    expect(bridgeSource).toMatch(/updatePowerBlocker\??\.\(\s*player\.playing && hasPlayableMedia\(player\)\s*\)/);
  });
});

// ---------------------------------------------------------------------------
// windows-007 (S-win-008): BEHAVIORAL legs. Everything above is source-text
// pinning; this block boots the real main module over recording mocks (harness
// shape follows tests/unit/ipcSenderAndPayloadHardening.test.ts) so the close
// handler actually RUNS. The finding: a close that becomes a minimize-to-tray
// tore the display-sleep blocker down BEFORE the preventDefault arm was
// evaluated — the tray-minimized transport kept playing with the display free
// to sleep. Red-first against the old ordering: the retention leg below fails
// (stopCalls non-empty, id gone) the moment ensurePowerBlocker(false) is
// hoisted back above the tray decision.
// ---------------------------------------------------------------------------

const { tracks, WIN } = vi.hoisted(() => {
  // Stateful blocker mock: start hands out ids and marks them live, stop
  // retires them — so "blocker id retained" is observable, not inferred.
  const power = {
    startCalls: [] as string[],
    stopCalls: [] as number[],
    live: new Set<number>(),
    nextId: 7,
    start(kind: string): number {
      power.startCalls.push(kind);
      const id = power.nextId++;
      power.live.add(id);
      return id;
    },
    stop(id: number): void {
      power.stopCalls.push(id);
      power.live.delete(id);
    },
    isStarted(id: number): boolean {
      return power.live.has(id);
    }
  };
  const t = {
    power,
    prefs: {} as Record<string, unknown>,
    hideCalls: 0,
    winOn: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
    appOn: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
    ipcOn: new Map<string, (event: unknown, payload?: unknown) => unknown>()
  };
  const WIN: Record<string, unknown> = {
    loadURL: () => undefined,
    loadFile: () => undefined,
    show: () => undefined,
    hide: () => {
      t.hideCalls += 1;
    },
    close: () => undefined,
    isDestroyed: () => false,
    setAlwaysOnTop: () => undefined,
    setFullScreen: () => undefined,
    isFullScreen: () => false,
    isMinimized: () => false,
    isVisible: () => true,
    focus: () => undefined,
    restore: () => undefined,
    isFocused: () => true,
    maximize: () => undefined,
    isMaximized: () => false,
    getBounds: () => ({ x: 0, y: 0, width: 1280, height: 870 }),
    setBounds: () => undefined,
    setProgressBar: () => undefined,
    setThumbarButtons: () => undefined,
    webContents: {
      send: () => undefined,
      setWindowOpenHandler: () => undefined,
      on: () => undefined,
      openDevTools: () => undefined
    },
    on: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
      t.winOn.set(channel, fn);
    },
    once: () => undefined
  };
  return { tracks: t, WIN };
});

vi.mock('electron-log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), initialize: vi.fn() }
}));
vi.mock('electron-updater', () => ({
  autoUpdater: {
    logger: null, autoDownload: false, allowPrerelease: false,
    checkForUpdates: vi.fn().mockResolvedValue(undefined),
    downloadUpdate: vi.fn(), quitAndInstall: vi.fn(),
    on: vi.fn().mockReturnThis(), once: vi.fn()
  }
}));
vi.mock('electron-store', () => ({
  default: class {
    get(key: string, fallback?: unknown) {
      return key in tracks.prefs ? tracks.prefs[key] : fallback;
    }
    set(key: string, value: unknown) {
      tracks.prefs[key] = value;
    }
  }
}));
vi.mock('electron', () => ({
  powerMonitor: { on: vi.fn(), once: vi.fn(), off: vi.fn() },
  app: {
    isPackaged: false,
    getVersion: () => '1.0.0',
    getPath: () => '/tmp',
    getAppPath: () => '/tmp',
    getLocale: () => 'en',
    disableHardwareAcceleration: vi.fn(),
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    setAsDefaultProtocolClient: vi.fn(),
    setAppUserModelId: vi.fn(),
    whenReady: vi.fn(() => ({ then: (cb: () => void) => { cb(); } })),
    quit: vi.fn(),
    getGPUFeatureStatus: vi.fn().mockReturnValue({}),
    on: vi.fn((event: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
      const list = tracks.appOn.get(event) ?? [];
      list.push(fn);
      tracks.appOn.set(event, list);
    })
  },
  // vitest@5: constructor mocks must be function impls to be newable.
  BrowserWindow: vi.fn(function () {
    return WIN;
  }),
  Menu: { buildFromTemplate: vi.fn().mockReturnValue({ popup: vi.fn() }), setApplicationMenu: vi.fn() },
  // windows-042 (S-win-030): before-quit now destroys the tray — the fake
  // carries destroy()/isDestroyed() with a flipping flag.
  Tray: vi.fn(function () {
    let destroyed = false;
    return { setToolTip: vi.fn(), setContextMenu: vi.fn(), isDestroyed: () => destroyed, destroy: () => { destroyed = true; }, on: vi.fn() };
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
    on: vi.fn((channel: string, fn: (event: unknown, payload?: unknown) => unknown) => {
      tracks.ipcOn.set(channel, fn);
    })
  },
  shell: { openExternal: vi.fn() },
  nativeImage: {
    createFromPath: vi.fn().mockReturnValue({ isEmpty: () => false, resize: vi.fn() }),
    createEmpty: vi.fn().mockReturnValue({ isEmpty: () => true, resize: vi.fn() })
  },
  dialog: {
    showMessageBox: vi.fn().mockResolvedValue({ response: 1 }),
    showMessageBoxSync: vi.fn().mockReturnValue(1)
  },
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  screen: {
    getPrimaryDisplay: vi.fn().mockReturnValue({ scaleFactor: 1 }),
    getAllDisplays: vi.fn().mockReturnValue([{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }])
  },
  powerSaveBlocker: {
    start: (kind: string) => tracks.power.start(kind),
    stop: (id: number) => tracks.power.stop(id),
    isStarted: (id: number) => tracks.power.isStarted(id)
  },
  Notification: class {
    static isSupported = vi.fn().mockReturnValue(true);
    on = vi.fn();
    show = vi.fn();
    close = vi.fn();
  }
}));

// Boot runs synchronously through the whenReady().then trick when this import
// evaluates (same seam ipcSenderAndPayloadHardening.test.ts uses), registering
// the real close/power handlers into the recording maps above.
import '../../src/main/index';

const TRUSTED = { sender: WIN.webContents };

function invoke(channel: string, event: unknown, payload?: unknown): unknown {
  const fn = tracks.ipcOn.get(channel);
  if (!fn) throw new Error(`no ipcMain.on handler registered for ${channel}`);
  return fn(event, payload);
}

/** Arm the blocker from a guaranteed-clean slate (renderer truth: playing). */
function armFreshBlocker(): number {
  invoke('power:update', TRUSTED, { playing: false }); // release any leak
  tracks.power.startCalls.length = 0;
  tracks.power.stopCalls.length = 0;
  invoke('power:update', TRUSTED, { playing: true });
  const id = tracks.power.nextId - 1;
  expect(tracks.power.startCalls).toEqual(['prevent-display-sleep']);
  expect(tracks.power.isStarted(id)).toBe(true);
  return id;
}

function fireClose(): { prevented: number } {
  const fn = tracks.winOn.get('close');
  if (!fn) throw new Error('no window close handler registered');
  let prevented = 0;
  fn({ preventDefault: () => { prevented += 1; } });
  return { prevented };
}

describe('windows-007 (S-win-008): close-to-tray keeps the display-sleep blocker', () => {
  it('a close that becomes a minimize-to-tray retains the armed blocker id', () => {
    delete tracks.prefs.minimizeToTray; // shipped default: true
    const id = armFreshBlocker();
    tracks.hideCalls = 0;

    const { prevented } = fireClose();

    expect(prevented, 'the tray arm still prevents the close').toBe(1);
    expect(tracks.hideCalls, 'window hidden to tray').toBe(1);
    expect(tracks.power.stopCalls, 'tray minimize must NOT tear the blocker down').toEqual([]);
    expect(tracks.power.isStarted(id), 'mocked blocker id retained').toBe(true);
  });

  it('a close with minimize-to-tray OFF releases the blocker (genuine window close)', () => {
    tracks.prefs.minimizeToTray = false;
    const id = armFreshBlocker();

    const { prevented } = fireClose();

    expect(prevented).toBe(0);
    expect(tracks.power.stopCalls).toEqual([id]);
    expect(tracks.power.isStarted(id)).toBe(false);
    delete tracks.prefs.minimizeToTray;
  });

  it('transport end (power:update playing=false) still releases the blocker', () => {
    const id = armFreshBlocker();

    invoke('power:update', TRUSTED, { playing: false });

    expect(tracks.power.stopCalls).toEqual([id]);
    expect(tracks.power.isStarted(id)).toBe(false);
  });

  it('genuine quit releases the blocker and latches closes through', () => {
    const id = armFreshBlocker();

    const beforeQuit = tracks.appOn.get('before-quit')?.[0];
    expect(beforeQuit, 'before-quit handler registered').toBeDefined();
    beforeQuit!({});
    expect(tracks.power.stopCalls).toEqual([id]);
    expect(tracks.power.isStarted(id)).toBe(false);

    // isQuitting is now latched: the next close must NOT hide-to-tray — the
    // release arm runs unconditionally in that path (idempotent on the
    // already-null blocker: nothing live to stop, no throw).
    tracks.hideCalls = 0;
    tracks.power.stopCalls.length = 0;
    const { prevented } = fireClose();
    expect(prevented, 'a quitting app does not minimize to tray').toBe(0);
    expect(tracks.hideCalls).toBe(0);
    expect(tracks.power.stopCalls, 'no double-stop on an already-null blocker').toEqual([]);
  });
});
