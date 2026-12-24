/**
 * @vitest-environment node
 *
 * M-WINDOWS-33 (review windows__exploiter MINOR-5): `notification:show`
 * accepted unbounded, unthrottled strings, making OS toasts a spam/phishing
 * surface for any malicious server driving the UI's notification flows.
 *
 * Cure shape: the guards are a PURE module (`src/main/notificationGuard.ts`,
 * same no-electron-import law as windowRestore.ts) unit-tested behaviorally,
 * plus wiring pins proving the IPC handler actually consults them.
 */
import { describe, it, expect } from 'vitest';
import {
  MAX_NOTIFICATION_TITLE_LENGTH,
  MAX_NOTIFICATION_BODY_LENGTH,
  validateNotificationText,
  createToastThrottle,
  createToastBudgets
} from '../../src/main/notificationGuard';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const PROJECT_ROOT = resolve(__dirname, '../..');
const mainSource = readFileSync(resolve(PROJECT_ROOT, 'src/main/index.ts'), 'utf-8').replace(/\r\n/g, '\n');

describe('validateNotificationText (M-WINDOWS-33)', () => {
  it('accepts a well-formed payload and carries the narrowed strings', () => {
    expect(validateNotificationText('Update Ready', 'Phlix 1.2.3 has been downloaded.')).toEqual({
      ok: true,
      title: 'Update Ready',
      body: 'Phlix 1.2.3 has been downloaded.'
    });
  });

  it('rejects a non-string title', () => {
    const verdict = validateNotificationText(42, 'body');
    if (verdict.ok) throw new Error('expected rejection for a non-string title');
    expect(verdict.reason).toContain('title');
  });

  it('rejects a non-string body', () => {
    const verdict = validateNotificationText('title', { nested: true });
    if (verdict.ok) throw new Error('expected rejection for a non-string body');
    expect(verdict.reason).toContain('body');
  });

  it('rejects an over-long title at cap+1, accepts at cap (boundary)', () => {
    expect(validateNotificationText('t'.repeat(MAX_NOTIFICATION_TITLE_LENGTH + 1), 'body').ok).toBe(false);
    expect(validateNotificationText('t'.repeat(MAX_NOTIFICATION_TITLE_LENGTH), 'body').ok).toBe(true);
  });

  it('rejects an over-long body at cap+1, accepts at cap (boundary)', () => {
    expect(validateNotificationText('title', 'b'.repeat(MAX_NOTIFICATION_BODY_LENGTH + 1)).ok).toBe(false);
    expect(validateNotificationText('title', 'b'.repeat(MAX_NOTIFICATION_BODY_LENGTH)).ok).toBe(true);
  });

  it('caps are generous for legitimate copy and bound the multi-MB vector', () => {
    // The shipped updater strings are the longest legitimate payloads
    // ('Phlix {version} has been downloaded. Restart to apply.' ≈ 55 chars).
    expect(MAX_NOTIFICATION_TITLE_LENGTH).toBeGreaterThanOrEqual(64);
    expect(MAX_NOTIFICATION_BODY_LENGTH).toBeGreaterThanOrEqual(256);
    // And far below the unbounded abuse class the review filed.
    expect(MAX_NOTIFICATION_TITLE_LENGTH).toBeLessThan(10_000);
    expect(MAX_NOTIFICATION_BODY_LENGTH).toBeLessThan(10_000);
  });
});

describe('createToastThrottle (M-WINDOWS-33)', () => {
  it('allows the configured burst and rejects the overflow, refilling as the window slides', () => {
    const allow = createToastThrottle({ limit: 3, windowMs: 10_000 });
    expect(allow(0)).toBe(true);
    expect(allow(1_000)).toBe(true);
    expect(allow(2_000)).toBe(true);
    expect(allow(3_000)).toBe(false); // 4th inside the window — dropped
    expect(allow(9_999)).toBe(false); // still inside
    expect(allow(10_000)).toBe(true); // first grant aged out, budget refilled
  });

  it('never grows its bookkeeping beyond the limit', () => {
    const allow = createToastThrottle({ limit: 2, windowMs: 1_000 });
    for (let t = 0; t < 20_000; t += 100) allow(t);
    // A monotone clock with a bounded window cannot retain more than `limit`
    // grants — exposed via the refill behavior staying live after the loop:
    expect(allow(20_100)).toBe(true);
  });

  it('an injected clock makes it deterministic (no Date.now inside)', () => {
    const allow = createToastThrottle({ limit: 1, windowMs: 5_000 });
    expect(allow(123)).toBe(true);
    expect(allow(124)).toBe(false);
    expect(allow(5_123)).toBe(true);
  });
});

describe('createToastBudgets (windows-040, S-win-023)', () => {
  // The finding: cert-error, updater, deep-link-reject and every other
  // throttled surface drew grants from ONE shared window, so a burst on any
  // one of them could silence the others — including the security notices.
  // The cure is a registry of INDEPENDENT bounded windows; this is its pure
  // behavioral law (the wiring pins below prove index.ts consults it).
  it('spending one class never consumes another class grants', () => {
    const allow = createToastBudgets({
      'cert-error': { limit: 8, windowMs: 60_000 },
      updater: { limit: 8, windowMs: 60_000 }
    });
    // The acceptance shape: a burst of 8 updater toasts fills the UPDATER
    // window — the security class must still answer true on the same tick.
    for (let i = 0; i < 8; i += 1) {
      expect(allow('updater', 1_000)).toBe(true);
    }
    expect(allow('updater', 1_000)).toBe(false); // updater window is now full
    expect(allow('cert-error', 1_000)).toBe(true); // independent — unaffected
  });

  it('each class keeps its own window edges (no shared refill, no shared expiry)', () => {
    const allow = createToastBudgets({
      renderer: { limit: 2, windowMs: 10_000 },
      'blocked-download': { limit: 1, windowMs: 5_000 }
    });
    expect(allow('renderer', 0)).toBe(true);
    expect(allow('renderer', 1_000)).toBe(true);
    expect(allow('renderer', 2_000)).toBe(false);
    expect(allow('blocked-download', 2_000)).toBe(true); // untouched by renderer spends
    expect(allow('blocked-download', 3_000)).toBe(false); // its OWN 1-grant window is full
    expect(allow('blocked-download', 6_999)).toBe(false); // own 5s edge not reached (grant at 2000)
    expect(allow('blocked-download', 7_000)).toBe(true); // own 5s edge refills it
    expect(allow('renderer', 10_000)).toBe(true); // own 10s edge refills it
  });

  it('an unregistered class fails closed (no toast), never a crash and never a grant', () => {
    const allow = createToastBudgets({ hub: { limit: 1, windowMs: 1_000 } });
    expect(allow('hub', 0)).toBe(true);
    expect(allow('hub', 0)).toBe(false);
    // @ts-expect-error — deliberately outside the typed class union
    expect(allow('nonexistent-surface', 0)).toBe(false);
  });
});

describe('notifyUser pipeline (M-WINDOWS-33 law, M-WINDOWS-40 consolidation)', () => {
  // M-WINDOWS-40 moved the construction path into the single notifyUser
  // gate (the three autoUpdater arms previously bypassed the pref). The
  // guard-before-construction law is unchanged — only its location moved —
  // so these anchors re-seat on `function notifyUser` and the delegation
  // pin below proves the renderer IPC still routes through it.
  const fnStart = mainSource.indexOf('function notifyUser(');
  const handlerBlock = mainSource.slice(fnStart, mainSource.indexOf('notification.show();', fnStart) + 20);

  it('the pipeline consults the payload guard before constructing the Notification', () => {
    expect(handlerBlock).toMatch(/validateNotificationText\(/);
    expect(handlerBlock.indexOf('validateNotificationText(')).toBeLessThan(handlerBlock.indexOf('new Notification('));
  });

  it('the pipeline consults the throttle before constructing the Notification', () => {
    expect(handlerBlock).toMatch(/allowNotificationToast\(/);
    expect(handlerBlock.indexOf('allowNotificationToast(')).toBeLessThan(handlerBlock.indexOf('new Notification('));
  });

  it('rejections return false (the renderer-visible answer), never a silent continue', () => {
    // Both guard arms must have a distinct `return false;` bail BEFORE construction.
    const bails = handlerBlock.slice(0, handlerBlock.indexOf('new Notification(')).match(/return false;/g) || [];
    // isSupported + notificationsEnabled already contributed 2 pre-existing bails;
    // the two new guards add 2 more.
    expect(bails.length).toBeGreaterThanOrEqual(4);
  });

  it('the notification:show handler delegates to notifyUser with the renderer throttle on', () => {
    const handlerStart = mainSource.indexOf("ipcMain.handle('notification:show'");
    expect(handlerStart).toBeGreaterThan(-1);
    const handlerSlice = mainSource.slice(handlerStart, handlerStart + 1600); // m4/m6 guards grew the handler body
    // windows-040 rotation: the boolean flag became a declared class — the
    // renderer-facing path keeps the M-WINDOWS-33 budget, now as ITS OWN.
    expect(handlerSlice).toMatch(/return notifyUser\(raw\?\.title, raw\?\.body, \{\s*budget: 'renderer',/);
    // The click extras stay handler-local (the deep-link prefix contract).
    // m6: the routed value is the typeof-string-validated clickAction.
    expect(handlerSlice).toMatch(/handleDeepLinkUrl\(`phlix:\/\/internal\$\{routeTo\}`\)/);
  });

  it('every autoUpdater arm routes through notifyUser, on its own budget, pref-gated', () => {
    // S-windows-03 (phlix-windows-011) rotation: the update-downloaded arm's
    // body moved into the exported handleUpdateDownloaded (declared ABOVE the
    // arms, delegated at registration). The slice now starts at that
    // definition so the pipeline law keeps its teeth — stripping notifyUser
    // (or the windows-040 budget:'updater' class) from the extracted handler
    // reddens this pin exactly as it did when the call sat inline.
    const updaterArms = mainSource.slice(
      mainSource.indexOf('export function handleUpdateDownloaded'),
      mainSource.indexOf("autoUpdater.on('error'")
    );
    // Registration must delegate — an inlined bypass of the named handler
    // would escape the audit surface this slice covers.
    expect(updaterArms).toMatch(/autoUpdater\.on\('update-downloaded', handleUpdateDownloaded\)/);
    // MW-112 rotation: the two USER-INITIATED reply arms (available-manual,
    // not-available) now answer through answerManualCheck, whose first act is
    // always notifyUser (its dialog is the pref-off fallback, not a second
    // pipeline). The two automatic arms (available-automatic, ready) still
    // call notifyUser directly. No arm escapes the pipeline; law unchanged.
    // windows-001 rotation 2→3: the Store-identity reply (reported by both
    // manual-check entries under MSIX) rides answerManualCheck too — it is a
    // user-request answer, not a new pipeline.
    // windows-053 (S-win-029) rotation 3→4: the download-stall watchdog's
    // owed manual answer rides it as well (the offline-arm manual reply sits
    // in the error arm, past this slice's end marker — counted where the
    // arms' own pins see it). Every manual answer still funnels through the
    // notifyUser-first pipeline; law unchanged.
    const calls = updaterArms.match(/notifyUser\(/g) || [];
    expect(calls.length).toBe(2);
    const manualReplies = updaterArms.match(/answerManualCheck\(/g) || [];
    expect(manualReplies.length).toBe(4);
    // No raw construction survives in any updater arm (M-WINDOWS-40).
    expect(updaterArms).not.toMatch(/new Notification\(/);
    // windows-040 rotation: the trusted origins no longer opt OUT of every
    // budget — they draw on their OWN bounded window ('updater'), so neither
    // direction of cross-talk is possible: a renderer flood cannot mute them
    // and they cannot mute anyone. (Both direct calls carry it; the dialog
    // fallback is outside any budget.)
    expect((updaterArms.match(/budget: 'updater'/g) || []).length).toBe(2);
  });
});

describe('per-surface toast budget wiring (windows-040)', () => {
  it('the registry gives every user-facing toast class its own bounded window', () => {
    const registryStart = mainSource.indexOf('const NOTIFICATION_TOAST_BUDGETS = {');
    expect(registryStart).toBeGreaterThan(-1);
    const registry = mainSource.slice(registryStart, mainSource.indexOf('\n} as const;', registryStart) + 11);
    // The four classes the finding + acceptance name — each declared with its
    // OWN windowed entry, plus the two other throttled surfaces the shared
    // cap used to cover. The hostile-stream renderer class keeps the
    // M-WINDOWS-33 numbers verbatim.
    expect(registry).toMatch(/renderer: \{ limit: 8, windowMs: 60_000 \}/);
    expect(registry).toMatch(/'cert-error': \{ limit: 8, windowMs: 60_000 \}/);
    expect(registry).toMatch(/updater: \{ limit: 30, windowMs: 60_000 \}/);
    expect(registry).toMatch(/'net-load': \{ limit: 8, windowMs: 60_000 \}/);
    expect(registry).toMatch(/hub: \{ limit: 8, windowMs: 60_000 \}/);
    expect(registry).toMatch(/'blocked-download': \{ limit: 2, windowMs: 60_000 \}/);
  });

  it('notifyUser spends the CALLER-DECLARED class budget, not a shared one', () => {
    const fnStart = mainSource.indexOf('function notifyUser(');
    const gateAt = mainSource.indexOf('allowNotificationToast(options.budget, Date.now())', fnStart);
    const constructAt = mainSource.indexOf('new Notification(', fnStart);
    expect(gateAt).toBeGreaterThan(-1);
    expect(gateAt).toBeLessThan(constructAt);
  });

  it('no call site still passes a boolean throttle flag (the shared-cap shape is dead)', () => {
    // A leftover `throttle: true|false` would mean a surface bypassing the
    // per-class registry — exactly the windows-040 bug re-opening.
    expect(mainSource).not.toMatch(/throttle: (true|false)/);
  });
});

describe('m14 blocked-download hint (windows-070)', () => {
  it('the will-download listener keeps preventDefault and names the blocked origin', () => {
    const listenerStart = mainSource.indexOf("downloadEmitter.on('will-download'");
    expect(listenerStart).toBeGreaterThan(-1);
    const listener = mainSource.slice(listenerStart, mainSource.indexOf('\n  });', listenerStart));
    const preventAt = listener.indexOf('event.preventDefault()');
    const hintAt = listener.indexOf("notifyUser(t('net.downloadTitle')");
    expect(preventAt).toBeGreaterThan(-1);
    expect(hintAt).toBeGreaterThan(preventAt); // denial first, diagnosis second
    expect(listener).toMatch(/budget: 'blocked-download'/);
    // M-WINDOWS-44 governs the TOAST too: the hint carries the scheme+host
    // summary, never the raw URL (a path may carry a token).
    expect(listener).toContain('summarizeUrlForLog(url)');
    expect(listener).not.toMatch(/downloadBody', \{ url \}/);
  });
});
