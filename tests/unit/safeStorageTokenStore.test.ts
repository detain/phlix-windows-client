// @vitest-environment jsdom
/**
 * M-WINDOWS-11 — SafeStorageTokenStore adapter pins.
 *
 * The adapter is the windows-side implementation of @phlix/ui's TokenStore
 * contract over the DPAPI vault bridge. Layering law proved here: THIS layer
 * adds no crypto (main seals the bytes; see src/main/secretStore.ts) — it
 * maps the ui contract onto the vault channels with namespaced keys, JSON
 * for the user object, and fail-fast construction when the bridge is absent.
 *
 * S-windows-05 adds three families of law: base-scoped reseat
 * (phlix-windows-007), renderer memoization of custody reads
 * (phlix-windows-009), and checked sealed write/delete results with
 * key-name-only logging + an observable unconfirmed-custody marker
 * (phlix-windows-047).
 *
 * Wiring status: createPhlixApp v0.99.10 hardcodes LocalStorageTokenStore;
 * this class goes live the moment the upstream tokenStore seam lands
 * (v0.99.12-wave rider, recorded in the M-WINDOWS-11 fixlog).
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { TokenStore } from '@phlix/ui';
import log from 'electron-log';
import {
  SafeStorageTokenStore,
  VAULT_KEY_ACCESS_TOKEN,
  VAULT_KEY_REFRESH_TOKEN,
  VAULT_KEY_USER,
  VAULT_KEY_SERVER_BASE
} from '../../src/renderer/safeStorageTokenStore';

vi.mock('electron-log', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), initialize: vi.fn() }
}));

const warnSpy = vi.mocked(log.warn);

type VaultBridge = NonNullable<Window['electronAPI']>;

function makeVaultBridge(): { rows: Map<string, string>; api: VaultBridge } {
  const rows = new Map<string, string>();
  const api = {
    vaultGet: (key: string) => rows.get(key) ?? null,
    vaultSet: (key: string, value: string) => {
      rows.set(key, value);
      return true;
    },
    vaultDelete: (key: string) => rows.delete(key),
    vaultIsAvailable: () => true
  };
  return { rows, api: api as unknown as VaultBridge };
}

/** Everything this suite ever logged, concatenated — for redaction assertions. */
function loggedSoFar(): string {
  return warnSpy.mock.calls.map((call) => call.map(String).join(' ')).join('\n');
}

beforeEach(() => {
  warnSpy.mockClear();
});

afterEach(() => {
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
});

describe('SafeStorageTokenStore (ui TokenStore over the vault bridge)', () => {
  it('satisfies the @phlix/ui TokenStore contract (compile-time + runtime)', () => {
    const { api } = makeVaultBridge();
    const store: TokenStore = new SafeStorageTokenStore(api);
    for (const method of ['getAccessToken', 'setAccessToken', 'getRefreshToken', 'setRefreshToken', 'getUser', 'setUser', 'clear']) {
      expect(typeof (store as unknown as Record<string, unknown>)[method]).toBe('function');
    }
  });

  it('round-trips access + refresh tokens through the namespaced vault keys, values passed through untouched', () => {
    const { rows, api } = makeVaultBridge();
    const store = new SafeStorageTokenStore(api);

    store.setAccessToken('access.tok-abc');
    store.setRefreshToken('refresh.tok-def');

    // This layer forwards; the sealing happens in main (secretStore.ts).
    expect(rows.get(VAULT_KEY_ACCESS_TOKEN)).toBe('access.tok-abc');
    expect(rows.get(VAULT_KEY_REFRESH_TOKEN)).toBe('refresh.tok-def');
    expect(store.getAccessToken()).toBe('access.tok-abc');
    expect(store.getRefreshToken()).toBe('refresh.tok-def');
    // Keys are ui.* namespaced — no collision with main's own custody rows.
    expect([...rows.keys()].every((k) => k.startsWith('ui.'))).toBe(true);
  });

  it('round-trips the user object via JSON and answers null for absent/corrupt rows', () => {
    const { rows, api } = makeVaultBridge();
    const store = new SafeStorageTokenStore(api);

    expect(store.getUser()).toBeNull();
    store.setUser({ id: 'u1', username: 'kumar' });
    expect(rows.get(VAULT_KEY_USER)).toBe('{"id":"u1","username":"kumar"}');
    expect(store.getUser()).toEqual({ id: 'u1', username: 'kumar' });

    // Corrupt custody answers null through a FRESH memo (phlix-windows-009
    // memoizes per store instance — the corrupt-row law is about what a
    // boot reading custody sees, never forwarded garbage).
    rows.set(VAULT_KEY_USER, 'not-json{');
    const reborn = new SafeStorageTokenStore(api);
    expect(reborn.getUser()).toBeNull(); // corrupt row = re-login condition, not a crash
  });

  it('setUser(null/undefined) deletes the row; clear() wipes all three keys', () => {
    const { rows, api } = makeVaultBridge();
    const store = new SafeStorageTokenStore(api);

    store.setUser({ id: 'u1' });
    store.setUser(null);
    expect(rows.has(VAULT_KEY_USER)).toBe(false);
    store.setUser({ id: 'u2' });
    store.setAccessToken('a');
    store.setRefreshToken('r');

    store.clear();
    expect(rows.size).toBe(0);
    expect(store.getAccessToken()).toBeNull();
    expect(store.getUser()).toBeNull();
  });

  it('a bridge answering a non-string becomes null (never forwarded garbage)', () => {
    const api = {
      vaultGet: vi.fn(() => 42),
      vaultSet: vi.fn(() => true),
      vaultDelete: vi.fn(() => true),
      vaultIsAvailable: vi.fn(() => true)
    } as unknown as VaultBridge;
    const store = new SafeStorageTokenStore(api);
    expect(store.getAccessToken()).toBeNull();
  });

  it('constructor fails fast when the vault bridge is absent (plain browser / gated document)', () => {
    expect(() => new SafeStorageTokenStore({} as VaultBridge)).toThrow(/vault bridge/);
    expect(() => new SafeStorageTokenStore()).toThrow(/vault bridge/); // window.electronAPI undefined in jsdom
    const partial = makeVaultBridge();
    delete (partial.api as unknown as { vaultIsAvailable?: unknown }).vaultIsAvailable;
    expect(() => new SafeStorageTokenStore(partial.api)).toThrow(/vault bridge/);
  });

  it('defaults to window.electronAPI when no bridge is injected (the boot()-time shape)', () => {
    const { rows, api } = makeVaultBridge();
    (window as unknown as { electronAPI: VaultBridge }).electronAPI = api;
    const store = new SafeStorageTokenStore();
    store.setAccessToken('from-window');
    expect(rows.get(VAULT_KEY_ACCESS_TOKEN)).toBe('from-window');
  });
});

describe('reseatToBase — base-scoped custody (phlix-windows-007)', () => {
  it('adopts an un-stamped legacy vault WITHOUT wiping it (upgrade boot keeps the session)', () => {
    const { rows, api } = makeVaultBridge();
    rows.set(VAULT_KEY_ACCESS_TOKEN, 'legacy.tok');
    rows.set(VAULT_KEY_REFRESH_TOKEN, 'legacy.refresh');
    const store = new SafeStorageTokenStore(api);

    expect(store.reseatToBase('https://server-a')).toBe(false);
    expect(rows.get(VAULT_KEY_SERVER_BASE)).toBe('https://server-a');
    expect(rows.get(VAULT_KEY_ACCESS_TOKEN)).toBe('legacy.tok');
    expect(store.getAccessToken()).toBe('legacy.tok');
  });

  it('a same-base reseat is a no-op (marker equal — rows kept)', () => {
    const { rows, api } = makeVaultBridge();
    const store = new SafeStorageTokenStore(api);
    store.reseatToBase('https://server-a');
    store.setAccessToken('session.tok');

    expect(store.reseatToBase('https://server-a')).toBe(false);
    expect(rows.get(VAULT_KEY_ACCESS_TOKEN)).toBe('session.tok');
  });

  it('a differing base flushes ALL token rows before the reseat and answers null after', () => {
    const { rows, api } = makeVaultBridge();
    const store = new SafeStorageTokenStore(api);
    store.reseatToBase('https://old-base');
    store.setAccessToken('old.base.token');
    store.setRefreshToken('old.base.refresh');
    store.setUser({ id: 'u-old' });

    expect(store.reseatToBase('https://new-base')).toBe(true);
    // The previous base's session cannot answer for the new base.
    expect(rows.has(VAULT_KEY_ACCESS_TOKEN)).toBe(false);
    expect(rows.has(VAULT_KEY_REFRESH_TOKEN)).toBe(false);
    expect(rows.has(VAULT_KEY_USER)).toBe(false);
    expect(rows.get(VAULT_KEY_SERVER_BASE)).toBe('https://new-base');
    expect(store.getAccessToken()).toBeNull();
    expect(store.getUser()).toBeNull();

    // Redaction law: no token material AND no raw base strings in any warn.
    const logged = loggedSoFar();
    expect(logged).not.toContain('old.base.token');
    expect(logged).not.toContain('old.base.refresh');
    expect(logged).not.toContain('https://old-base');
    expect(logged).not.toContain('https://new-base');
  });
});

describe('custody read memoization (phlix-windows-009)', () => {
  it('repeated getAccessToken calls pay ONE synchronous vault IPC', () => {
    const { rows, api } = makeVaultBridge();
    const get = vi.fn((key: string) => rows.get(key) ?? null);
    const store = new SafeStorageTokenStore({ ...api, vaultGet: get } as unknown as VaultBridge);
    rows.set(VAULT_KEY_ACCESS_TOKEN, 'memo.tok');

    expect(store.getAccessToken()).toBe('memo.tok');
    expect(store.getAccessToken()).toBe('memo.tok');
    expect(store.getAccessToken()).toBe('memo.tok');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('setAccessToken is write-through: fresh value served with ZERO extra reads', () => {
    const { rows, api } = makeVaultBridge();
    const get = vi.fn((key: string) => rows.get(key) ?? null);
    const store = new SafeStorageTokenStore({ ...api, vaultGet: get } as unknown as VaultBridge);

    expect(store.getAccessToken()).toBeNull(); // cold read: 1 call
    store.setAccessToken('rotated.tok');
    expect(store.getAccessToken()).toBe('rotated.tok');
    expect(rows.get(VAULT_KEY_ACCESS_TOKEN)).toBe('rotated.tok');
    expect(get).toHaveBeenCalledTimes(1); // served from the memo
  });

  it('clear() invalidates the memo: the next read re-checks custody and answers null', () => {
    const { rows, api } = makeVaultBridge();
    const get = vi.fn((key: string) => rows.get(key) ?? null);
    const store = new SafeStorageTokenStore({ ...api, vaultGet: get } as unknown as VaultBridge);
    rows.set(VAULT_KEY_ACCESS_TOKEN, 'gone.after.clear');

    expect(store.getAccessToken()).toBe('gone.after.clear');
    store.clear();
    expect(store.getAccessToken()).toBeNull();
    expect(get).toHaveBeenCalledTimes(2); // cold read + post-clear re-read
  });
});

describe('refused sealed operations are never silent success (phlix-windows-047)', () => {
  it('vaultSet=false keeps the session working, writes NO custody row, marks the key, and logs the key name only', () => {
    const { rows, api } = makeVaultBridge();
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);

    const secret = 'LEAK.me.if.logged';
    store.setAccessToken(secret);

    expect(store.getAccessToken()).toBe(secret); // in-memory fallback: session works
    expect(rows.has(VAULT_KEY_ACCESS_TOKEN)).toBe(false); // custody was refused
    // The memo is session truth, never seal proof: the custody view says null.
    expect(store.sealedCustodyRead(VAULT_KEY_ACCESS_TOKEN)).toBeNull();
    expect(store.inMemoryFallbackKeys()).toContain(VAULT_KEY_ACCESS_TOKEN);
    const logged = loggedSoFar();
    expect(logged).toContain(VAULT_KEY_ACCESS_TOKEN); // key name is fine …
    expect(logged).not.toContain(secret); // … the value never is
  });

  it('a THROWING vaultSet takes the same fallback path as a false answer', () => {
    const { api } = makeVaultBridge();
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => {
      throw new Error('ipc blew up');
    });
    const store = new SafeStorageTokenStore(api);

    store.setRefreshToken('throw.session.tok');
    expect(store.getRefreshToken()).toBe('throw.session.tok');
    expect(store.inMemoryFallbackKeys()).toContain(VAULT_KEY_REFRESH_TOKEN);
    expect(loggedSoFar()).not.toContain('throw.session.tok');
  });

  it('vaultDelete=false tombstones the key — a refused clear never resurrects the row this session', () => {
    const { rows, api } = makeVaultBridge();
    rows.set(VAULT_KEY_ACCESS_TOKEN, 'stuck.in.custody');
    (api as unknown as { vaultDelete: (k: string) => boolean }).vaultDelete = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);

    expect(store.getAccessToken()).toBe('stuck.in.custody');
    store.clear();
    expect(store.getAccessToken()).toBeNull(); // tombstone, despite custody still holding it
    expect(rows.get(VAULT_KEY_ACCESS_TOKEN)).toBe('stuck.in.custody'); // custody untouched (honest)
    expect(store.sealedCustodyRead(VAULT_KEY_ACCESS_TOKEN)).toBe('stuck.in.custody'); // the refusal is visible in custody
    expect(store.inMemoryFallbackKeys()).toContain(VAULT_KEY_ACCESS_TOKEN);
    expect(loggedSoFar()).not.toContain('stuck.in.custody');
  });

  it('the unconfirmed marker is not sticky: a later sealed success clears it', () => {
    const { api } = makeVaultBridge();
    let refuse = true;
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => !refuse);
    const store = new SafeStorageTokenStore(api);

    store.setAccessToken('first.tok');
    expect(store.inMemoryFallbackKeys()).toContain(VAULT_KEY_ACCESS_TOKEN);

    refuse = false; // main starts accepting (e.g. the oversized row was replaced)
    store.setAccessToken('small.tok');
    expect(store.inMemoryFallbackKeys()).not.toContain(VAULT_KEY_ACCESS_TOKEN);
    expect(store.getAccessToken()).toBe('small.tok');
  });

  it('the ui.user JSON row obeys the same checked-write law (setUser routes through sealed custody)', () => {
    const { rows, api } = makeVaultBridge();
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);

    store.setUser({ username: 'secret-sue' });
    expect(rows.has(VAULT_KEY_USER)).toBe(false);
    expect(store.getUser()).toEqual({ username: 'secret-sue' });
    expect(store.inMemoryFallbackKeys()).toContain(VAULT_KEY_USER);
    expect(loggedSoFar()).not.toContain('secret-sue');
  });
});

// ---------------------------------------------------------------------------
// S-win-028 (windows-069): the 047 marker had NO UI consumer — the user kept
// a working session on refused custody that silently would not survive a
// restart. The store gains an observer seam (onSealRefusal) so boot() can
// mount the one-time notice; these pins prove the seam's laws. Red on the
// parent: onSealRefusal does not exist.
// ---------------------------------------------------------------------------
describe('seal-refusal observer seam (windows-069 / S-win-028)', () => {
  it('a refused sealed WRITE fires the listener with the post-refusal fallback-key snapshot', () => {
    const { api } = makeVaultBridge();
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);
    const seen: string[][] = [];
    store.onSealRefusal((keys) => seen.push(keys));

    store.setAccessToken('session.tok');

    expect(seen).toEqual([[VAULT_KEY_ACCESS_TOKEN]]);
    // The snapshot is the marker itself — same content law, never values.
    expect(JSON.stringify(seen)).not.toContain('session.tok');
  });

  it('a refused sealed DELETE fires it too (a row custody may still hold is the same disclosure)', () => {
    const { api } = makeVaultBridge();
    (api as unknown as { vaultDelete: (k: string) => boolean }).vaultDelete = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);
    const seen: string[][] = [];
    store.onSealRefusal((keys) => seen.push(keys));

    store.setUser(null); // routes through sealedDelete(VAULT_KEY_USER)

    expect(seen).toEqual([[VAULT_KEY_USER]]);
  });

  it('a THROWING bridge fires it the same as a false answer', () => {
    const { api } = makeVaultBridge();
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => {
      throw new Error('ipc blew up');
    });
    const store = new SafeStorageTokenStore(api);
    const seen: string[][] = [];
    store.onSealRefusal((keys) => seen.push(keys));

    store.setRefreshToken('throw.session.tok');

    expect(seen).toEqual([[VAULT_KEY_REFRESH_TOKEN]]);
  });

  it('sealed successes never fire the listener (healthy custody stays silent)', () => {
    const { api } = makeVaultBridge();
    const store = new SafeStorageTokenStore(api);
    const seen: string[][] = [];
    store.onSealRefusal((keys) => seen.push(keys));

    store.setAccessToken('sealed.tok');
    store.setRefreshToken('sealed.refresh');
    store.setUser({ id: 'u1' });
    store.setUser(null);

    expect(seen).toEqual([]);
  });

  it('repeated refusals of the SAME key fire once — the disclosure tracks the set GROWING', () => {
    const { api } = makeVaultBridge();
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);
    const seen: string[][] = [];
    store.onSealRefusal((keys) => seen.push(keys));

    store.setAccessToken('a1');
    store.setAccessToken('a2'); // same key refused again — set did not grow

    expect(seen).toHaveLength(1);
  });

  it('a later refusal of a DIFFERENT key fires with the cumulative snapshot', () => {
    const { api } = makeVaultBridge();
    let refuseWrites = true;
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => !refuseWrites);
    (api as unknown as { vaultDelete: (k: string) => boolean }).vaultDelete = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);
    const seen: string[][] = [];
    store.onSealRefusal((keys) => seen.push(keys));

    store.setAccessToken('a');
    refuseWrites = false;
    store.setUser(null); // refused delete — user joins the set

    expect(seen).toHaveLength(2);
    expect([...seen[1]].sort()).toEqual([VAULT_KEY_ACCESS_TOKEN, VAULT_KEY_USER].sort());
  });

  it('the unsubscribe handle stops delivery', () => {
    const { api } = makeVaultBridge();
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);
    let fired = 0;
    const off = store.onSealRefusal(() => {
      fired += 1;
    });

    store.setAccessToken('a');
    expect(fired).toBe(1);
    off();
    store.setRefreshToken('r');
    expect(fired).toBe(1);
  });

  it('a THROWING listener cannot corrupt custody — the refusal path stays whole', () => {
    const { rows, api } = makeVaultBridge();
    (api as unknown as { vaultSet: (k: string, v: string) => boolean }).vaultSet = vi.fn(() => false);
    const store = new SafeStorageTokenStore(api);
    store.onSealRefusal(() => {
      throw new Error('UI seam blew up');
    });

    expect(() => store.setAccessToken('still.works')).not.toThrow();
    expect(store.getAccessToken()).toBe('still.works'); // session fallback intact
    expect(store.inMemoryFallbackKeys()).toContain(VAULT_KEY_ACCESS_TOKEN); // marker intact
    expect(rows.has(VAULT_KEY_ACCESS_TOKEN)).toBe(false); // and no custody row was faked
  });
});
