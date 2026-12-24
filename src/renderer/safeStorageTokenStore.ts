/**
 * Phlix Media Server Client for Windows.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

import type { TokenStore } from '@phlix/ui';
import log from 'electron-log';

/**
 * M-WINDOWS-11 — DPAPI-backed TokenStore adapter.
 *
 * What it cures: @phlix/ui's shipped `LocalStorageTokenStore` keeps the
 * access token, refresh token and user object as PLAINTEXT renderer
 * localStorage under the `app://` origin. This class is the windows-side
 * custody endpoint: identical sync contract, but every value is routed
 * through `window.electronAPI.vault*` into main-process safeStorage (DPAPI
 * on Windows) custody — sealed with the `dpapi:v1:` envelope in
 * secrets.json (src/main/secretStore.ts + the vault channels in
 * src/main/index.ts).
 *
 * Wiring status (honest): the upstream seam shipped — `@phlix/ui` v0.99.12+
 * `createPhlixApp` accepts `config.tokenStore` (measured at the pinned
 * v0.99.13 peel: the boot function threads `fullConfig.tokenStore ?? null`
 * into the default-token-store setter). The windows half landed with review
 * fix M4: `boot()` in src/renderer/main.ts constructs this adapter whenever
 * the vault bridge is live, folds any pre-wiring PLAINTEXT rows
 * (`access_token` / `refresh_token` / `user` — the bare keys the vendored
 * LocalStorageTokenStore uses) into sealed custody, and passes it in; a
 * bridge-less browser-dev boot omits the key and the vendored default store
 * remains. Tokens no longer touch localStorage on packaged boots.
 * Vendored ui files are not edited (thin-consumer law).
 *
 * S-windows-05 (phlix-windows-007 / 009 / 047) hardens this layer:
 * - 007: sealed custody is now BASE-SCOPED. The vault keys are fixed, so a
 *   server switch used to leave the previous base's tokens live against the
 *   new base. `reseatToBase()` stamps the connecting base in a sealed row
 *   and flushes the token rows whenever that stamp diverges.
 * - 009: every read used to pay a synchronous `vault:get` sendSync IPC —
 *   once per API call. Reads are memoized in the renderer; the memo is the
 *   write-through of every sealed write and the tombstone of every sealed
 *   delete, so the session view and the custody view cannot disagree.
 * - 047: `vaultSet`/`vaultDelete` answer `false` on oversized (>64 KiB),
 *   type-invalid or sender-failed custody operations. Those booleans used
 *   to be discarded — silent "success". They are checked now: a refused
 *   write stays usable in renderer memory (session works), a refused
 *   delete is tombstoned (never resurrected this session), and each case
 *   logs with the KEY NAME ONLY — this layer never logs values (redaction
 *   law), and `inMemoryFallbackKeys()` makes unsealed custody observable.
 *
 * The vault VALUES are already encrypted at rest by main; this layer adds
 * no crypto of its own and never logs values (Fail Fast on a missing
 * bridge: constructing outside a trusted Electron boot is a wiring bug,
 * not a runtime condition to swallow).
 */

/** Vault key for the bearer access token (guard-safe charset, `ui.` namespaced). */
export const VAULT_KEY_ACCESS_TOKEN = 'ui.access_token';
/** Vault key for the refresh token. */
export const VAULT_KEY_REFRESH_TOKEN = 'ui.refresh_token';
/** Vault key for the JSON-serialised user object. */
export const VAULT_KEY_USER = 'ui.user';
/**
 * S-windows-05 (phlix-windows-007): sealed marker row holding the server
 * base this custody belongs to. The URL is persisted verbatim in the vault
 * (it is the check) but is NEVER logged from this layer.
 */
export const VAULT_KEY_SERVER_BASE = 'ui.server_base';

/** The three rows that carry a session; flushed together on a base reseat. */
const VAULT_TOKEN_KEYS: readonly string[] = [VAULT_KEY_ACCESS_TOKEN, VAULT_KEY_REFRESH_TOKEN, VAULT_KEY_USER];

type ElectronApi = NonNullable<Window['electronAPI']>;

function hasVaultBridge(api: Window['electronAPI'] | undefined): api is ElectronApi {
  return (
    !!api &&
    typeof api.vaultGet === 'function' &&
    typeof api.vaultSet === 'function' &&
    typeof api.vaultDelete === 'function' &&
    typeof api.vaultIsAvailable === 'function'
  );
}

export class SafeStorageTokenStore implements TokenStore {
  private readonly vault: ElectronApi;
  /**
   * S-windows-05 (phlix-windows-009): renderer-side memo of custody. A `has`
   * hit serves the cached value — including a null tombstone from a refused
   * delete — so repeated reads never re-pay the synchronous vault IPC.
   */
  private readonly memo = new Map<string, string | null>();
  /**
   * S-windows-05 (phlix-windows-047): keys whose last sealed operation the
   * main side refused (or threw). Their values live in renderer memory this
   * session only — `inMemoryFallbackKeys()` is the observable marker.
   */
  private readonly unconfirmed = new Set<string>();
  /**
   * S-win-028 (windows-069): seal-refusal observers. The 047 marker made
   * unsealed custody OBSERVABLE but nothing read it — a user kept a working
   * session that silently would not survive restart. `onSealRefusal()` is the
   * seam boot() consumes to mount the one-time notice; listeners get the
   * post-refusal fallback-key snapshot (names only — redaction law).
   */
  private readonly sealListeners = new Set<(keys: string[]) => void>();

  /**
   * @param electronAPI injectable for tests; defaults to the live
   *        `window.electronAPI`. Fail-fast when the vault bridge is absent
   *        (plain-browser dev, or a document the preload trust gate excluded).
   */
  constructor(electronAPI?: Window['electronAPI']) {
    const api = electronAPI ?? (typeof window !== 'undefined' ? window.electronAPI : undefined);
    if (!hasVaultBridge(api)) {
      throw new Error(
        'SafeStorageTokenStore requires the M-WINDOWS-11 vault bridge (window.electronAPI.vault*)'
      );
    }
    this.vault = api;
  }

  /** Memoized custody read (phlix-windows-009); non-string answers normalize to null. */
  private readString(key: string): string | null {
    if (this.memo.has(key)) {
      return this.memo.get(key) ?? null;
    }
    const value = this.vault.vaultGet(key);
    const normalized = typeof value === 'string' ? value : null;
    this.memo.set(key, normalized);
    return normalized;
  }

  /**
   * HONEST custody view: reads the vault bridge directly, bypassing the
   * session memo. This is the seal-PROOF read — the memo is session truth
   * (phlix-windows-009 + the 047 in-memory fallback) and therefore can never
   * confirm that a write actually sealed. The plaintext-fold read-back in
   * src/renderer/main.ts uses this, so a refused (or throwing) seal is never
   * mistaken for a confirmed one by the migration path either.
   */
  sealedCustodyRead(key: string): string | null {
    const value = this.vault.vaultGet(key);
    return typeof value === 'string' ? value : null;
  }

  /**
   * Sealed write with the result CHECKED (phlix-windows-047). A refused
   * seal (false) or a throwing bridge never becomes silent success and never
   * loses the session either: the value is written through to the memo so
   * the app keeps working in renderer memory, and the key is marked as
   * unsealed custody. The warn names the key only — the value is never
   * interpolated (redaction law).
   */
  private sealedWrite(key: string, value: string): boolean {
    let sealed: boolean;
    try {
      sealed = this.vault.vaultSet(key, value) === true;
    } catch {
      sealed = false;
    }
    this.memo.set(key, value);
    if (sealed) {
      this.unconfirmed.delete(key);
    } else {
      this.markUnsealed(key);
      log.warn(`[vault] sealed write refused for "${key}" — value stays in renderer memory this session (unsealed custody); no value logged`);
    }
    return sealed;
  }

  /**
   * Sealed delete with the result CHECKED (phlix-windows-047). On a refused
   * (or throwing) delete the row may still sit in custody, so the memo keeps
   * a null tombstone: this session treats it as gone and a later read never
   * resurrects it. On success the memo entry is dropped so the next read
   * re-checks custody honestly.
   */
  private sealedDelete(key: string): boolean {
    let deleted: boolean;
    try {
      deleted = this.vault.vaultDelete(key) === true;
    } catch {
      deleted = false;
    }
    if (deleted) {
      this.memo.delete(key);
      this.unconfirmed.delete(key);
    } else {
      this.memo.set(key, null);
      this.markUnsealed(key);
      log.warn(`[vault] sealed delete refused for "${key}" — row tombstoned in this session (custody copy unconfirmed deleted); no value logged`);
    }
    return deleted;
  }

  /**
   * Keys whose latest sealed operation main refused — values under renderer
   * memory custody only, this session. Empty in the healthy path; the pin
   * surface for phlix-windows-047 ("never silent success" means observable).
   * S-win-028 (windows-069): observable is not OBSERVED — this marker used to
   * have no UI consumer. `onSealRefusal()` is the seam boot() mounts the
   * one-time notice through.
   */
  inMemoryFallbackKeys(): string[] {
    return [...this.unconfirmed];
  }

  /**
   * S-win-028 (windows-069): register a seal-refusal observer, called with
   * the post-refusal fallback-key snapshot whenever the unsealed SET GROWS
   * (a repeat refusal of an already-listed key stays quiet — the disclosure
   * tracks the set, not the traffic). Returns an unsubscribe handle.
   * Snapshots carry KEY NAMES only (redaction law).
   */
  onSealRefusal(listener: (keys: string[]) => void): () => void {
    this.sealListeners.add(listener);
    return () => {
      this.sealListeners.delete(listener);
    };
  }

  /**
   * Add `key` to the unsealed marker and, when that GREW the set, hand every
   * observer the fresh snapshot. A throwing listener is swallowed with a
   * key-name-only warn: the notice seam is presentation, and a broken
   * presentation must never corrupt the custody bookkeeping beside it.
   */
  private markUnsealed(key: string): void {
    const grew = !this.unconfirmed.has(key);
    this.unconfirmed.add(key);
    if (!grew) {
      return;
    }
    const snapshot = [...this.unconfirmed];
    for (const listener of [...this.sealListeners]) {
      try {
        listener(snapshot);
      } catch (err) {
        log.warn(`[vault] seal-refusal listener failed while disclosing "${key}" — notice seam is fail-soft; no value logged:`, err);
      }
    }
  }

  /**
   * phlix-windows-007 — base-scoped custody. Stamps the connecting base in
   * the sealed marker row; when an existing stamp differs from it, the
   * previous base's token rows are flushed BEFORE any session read can see
   * them against the new base. Returns true when a flush happened.
   *
   * A vault with no stamp yet (every pre-007 boot) is ADOPTED, not wiped:
   * an upgrade boot must not sign the user out of a valid session.
   *
   * Redaction law: neither the stamp nor the flushed values are ever logged
   * — the warn below is count-only.
   */
  reseatToBase(connectingBase: string): boolean {
    const stamped = this.readString(VAULT_KEY_SERVER_BASE);
    if (stamped === null) {
      this.sealedWrite(VAULT_KEY_SERVER_BASE, connectingBase);
      return false;
    }
    if (stamped === connectingBase) {
      return false;
    }
    let flushed = 0;
    for (const key of VAULT_TOKEN_KEYS) {
      if (this.sealedDelete(key)) {
        flushed += 1;
      }
    }
    this.sealedWrite(VAULT_KEY_SERVER_BASE, connectingBase);
    log.warn(
      `[vault] server base changed — flushed ${flushed} of ${VAULT_TOKEN_KEYS.length} sealed token rows before reseat ` +
        `(${VAULT_KEY_SERVER_BASE} restamped); refused keys are listed by inMemoryFallbackKeys(); no token material logged`
    );
    return true;
  }

  getAccessToken(): string | null {
    return this.readString(VAULT_KEY_ACCESS_TOKEN);
  }

  setAccessToken(token: string): void {
    this.sealedWrite(VAULT_KEY_ACCESS_TOKEN, token);
  }

  getRefreshToken(): string | null {
    return this.readString(VAULT_KEY_REFRESH_TOKEN);
  }

  setRefreshToken(token: string): void {
    this.sealedWrite(VAULT_KEY_REFRESH_TOKEN, token);
  }

  getUser(): unknown | null {
    const raw = this.readString(VAULT_KEY_USER);
    if (raw === null) {
      return null;
    }
    try {
      return JSON.parse(raw);
    } catch {
      // A corrupt user row must not crash boot — it is a re-login condition.
      return null;
    }
  }

  setUser(user: unknown): void {
    if (user === null || user === undefined) {
      this.sealedDelete(VAULT_KEY_USER);
      return;
    }
    this.sealedWrite(VAULT_KEY_USER, JSON.stringify(user));
  }

  clear(): void {
    for (const key of VAULT_TOKEN_KEYS) {
      this.sealedDelete(key);
    }
  }
}
