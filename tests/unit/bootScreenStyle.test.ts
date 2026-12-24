// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BOOT_SHELL_ID,
  CLEARTEXT_NOTICE_ID,
  CUSTODY_NOTICE_ID,
  RECOVERY_BUTTON_CLASS,
  applyFailureScreenContainer,
  mountBootShell,
  mountCleartextNotice,
  mountPlaintextCustodyNotice,
  removeBootShell,
  setRecoveryBusy,
  styleRecoveryButton
} from '@/bootScreenStyle';

afterEach(() => {
  document.getElementById('phlix-boot-screen-style')?.remove();
  document.body.replaceChildren();
});

describe('bootScreenStyle (WIN-22/WIN-23)', () => {
  it('injects one sheet carrying hover + focus-visible rules, once', () => {
    const a = document.createElement('button');
    const b = document.createElement('button');
    styleRecoveryButton(a);
    styleRecoveryButton(b, 'secondary');
    const sheets = document.querySelectorAll('#phlix-boot-screen-style');
    expect(sheets.length).toBe(1);
    expect(sheets[0].textContent).toContain(':hover');
    expect(sheets[0].textContent).toContain(':focus-visible');
    expect(a.classList.contains(RECOVERY_BUTTON_CLASS)).toBe(true);
    expect(b.dataset.variant).toBe('secondary');
  });

  it('busy shows the in-flight label; every re-arm restores the idle label', () => {
    const btn = document.createElement('button');
    btn.textContent = 'Try again';
    styleRecoveryButton(btn);
    setRecoveryBusy(btn, true, 'Checking…');
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe('Checking…');
    setRecoveryBusy(btn, false);
    expect(btn.disabled).toBe(false);
    expect(btn.textContent).toBe('Try again');
    // a label-less busy (the paired sibling) keeps its own label
    setRecoveryBusy(btn, true);
    expect(btn.textContent).toBe('Try again');
    setRecoveryBusy(btn, false);
  });

  it('shares the container look between screens; overlay adds fixed positioning', () => {
    const a = document.createElement('div');
    const b = document.createElement('div');
    applyFailureScreenContainer(a);
    applyFailureScreenContainer(b, { overlay: true });
    expect(a.getAttribute('style')).toContain('background:#1a1a2e');
    expect(b.getAttribute('style')).toContain('background:#1a1a2e');
    expect(b.getAttribute('style')).toContain('position:fixed');
    expect(a.getAttribute('style')).not.toContain('position:fixed');
  });
});

// S-win-014 (review windows-012): the JS-mounted boot shell — the pre-verdict
// surface boot() paints BEFORE awaiting the version gate, so a slow server
// shows the shell + localized 'checking server…' status instead of the
// static splash alone. These pins hold the chrome contract; the ordering
// (shell before gate, retirement at every window owner) is pinned
// statically in bootSplash.test.ts and behaviorally in main.test.ts.
describe('boot shell (S-win-014)', () => {
  it('mounts a role=status region carrying the handed label as a body sibling of #phlix-app', () => {
    const app = document.createElement('div');
    app.id = 'phlix-app';
    document.body.appendChild(app);
    const shell = mountBootShell('Checking server…');
    expect(shell).not.toBeNull();
    expect(shell!.id).toBe(BOOT_SHELL_ID);
    expect(shell!.getAttribute('role')).toBe('status');
    expect(shell!.getAttribute('aria-label')).toBe('Checking server…');
    expect(shell!.textContent).toContain('Checking server…');
    // Sibling of (never inside) the mount point — the smoke leg treats
    // children of #phlix-app as the "renderer booted" proof.
    expect(shell!.parentElement).toBe(document.body);
    expect(app.children.length).toBe(0);
  });

  it('retires the pre-JS splash in the same call — the window never shows an empty frame between them', () => {
    const splash = document.createElement('div');
    splash.id = 'boot-splash';
    document.body.appendChild(splash);
    mountBootShell('Checking server…');
    expect(document.getElementById('boot-splash'), 'splash must yield to the shell').toBeNull();
    expect(document.getElementById(BOOT_SHELL_ID)).not.toBeNull();
  });

  it('is idempotent by element id — re-boots (Retry/Change-server) never stack shells', () => {
    expect(mountBootShell('Checking server…')).not.toBeNull();
    expect(mountBootShell('Checking server…'), 'second mount must no-op').toBeNull();
    expect(document.querySelectorAll(`#${BOOT_SHELL_ID}`).length).toBe(1);
  });

  it('removeBootShell retires it and no-ops when no shell is mounted (browser-dev boots)', () => {
    expect(() => removeBootShell()).not.toThrow();
    mountBootShell('x');
    removeBootShell();
    expect(document.getElementById(BOOT_SHELL_ID)).toBeNull();
  });

  it('the handed label reaches the DOM as text only — never parsed as HTML', () => {
    const shell = mountBootShell('<img src=x onerror="steal()">');
    expect(shell!.querySelector('img')).toBeNull();
    expect(shell!.textContent).toContain('onerror');
  });
});

// S-win-022 (review windows-026): the plaintext-custody disclosure used to be
// a FIXED LITERAL in this module — the one security notice a non-English user
// could not read. The module contract is unchanged (fixed chrome + CALLER-
// HANDED catalog labels); what moved is that the copy is now handed in, so
// boot() resolves it through the windows-own catalog in all 7 locales. These
// pins hold the seam: whatever labels the caller hands are what renders, and
// nothing here re-hardcodes English.
describe('custody notice takes caller-handed catalog labels (S-win-022)', () => {
  it('renders the handed notice text and Dismiss label verbatim', () => {
    const bar = mountPlaintextCustodyNotice('Die Anmeldespeicher ist unavailable', 'Verwerfen');
    expect(bar).not.toBeNull();
    expect(bar!.id).toBe(CUSTODY_NOTICE_ID);
    expect(bar!.querySelector('span')!.textContent).toBe('Die Anmeldespeicher ist unavailable');
    expect(bar!.querySelector('button')!.textContent).toBe('Verwerfen');
  });

  it('no English disclosure copy survives as a literal in this module', () => {
    const source = readFileSync(resolve(__dirname, '../../src/renderer/bootScreenStyle.ts'), 'utf8');
    expect(source).not.toContain('OS credential storage unavailable —');
    expect(source).not.toContain("textContent = 'Dismiss'");
  });
});

// S-win-027 (review windows-036): the cleartext-in-transit disclosure reuses
// the custody-notice pattern — fixed chrome + CALLER-HANDED catalog labels,
// idempotent BY ELEMENT ID, dismissible. The behavior (which base mounts it,
// the re-show on a base change, https silence) is pinned in main.test.ts;
// these pins hold the chrome contract only.
describe('cleartext notice chrome (S-win-027)', () => {
  it('renders the handed notice text and Dismiss label verbatim in a status region', () => {
    const bar = mountCleartextNotice('Connexion non chiffrée', 'Ignorer');
    expect(bar).not.toBeNull();
    expect(bar!.id).toBe(CLEARTEXT_NOTICE_ID);
    expect(bar!.getAttribute('role')).toBe('status');
    expect(bar!.getAttribute('aria-live')).toBe('polite');
    expect(bar!.querySelector('span')!.textContent).toBe('Connexion non chiffrée');
    expect(bar!.querySelector('button')!.textContent).toBe('Ignorer');
    expect(bar!.parentElement).toBe(document.body);
  });

  it('is idempotent by element id — re-boots never stack copies', () => {
    expect(mountCleartextNotice('x', 'Dismiss')).not.toBeNull();
    expect(mountCleartextNotice('x', 'Dismiss'), 'second mount must no-op').toBeNull();
    expect(document.querySelectorAll(`#${CLEARTEXT_NOTICE_ID}`).length).toBe(1);
  });

  it('a Dismiss click removes the bar for good (visibility, not nagging)', () => {
    const bar = mountCleartextNotice('Unencrypted', 'Dismiss')!;
    const dismiss = bar.querySelector('button')!;
    dismiss.dispatchEvent(new Event('click'));
    expect(document.getElementById(CLEARTEXT_NOTICE_ID)).toBeNull();
  });

  it('anchors to the TOP so it never hides the bottom-anchored custody bar', () => {
    const cleartext = mountCleartextNotice('a', 'Dismiss');
    const custody = mountPlaintextCustodyNotice('b', 'Dismiss');
    expect(cleartext).not.toBeNull();
    expect(custody).not.toBeNull();
    // Both live at once (distinct ids) — the two disclosures never hide one
    // another: cleartext owns top:0, custody owns bottom:0.
    expect(cleartext!.getAttribute('style')).toContain('top:0');
    expect(cleartext!.getAttribute('style')).not.toContain('bottom:0');
    expect(custody!.getAttribute('style')).toContain('bottom:0');
  });

  it('no English disclosure copy is hardcoded in this module for the cleartext bar either', () => {
    const source = readFileSync(resolve(__dirname, '../../src/renderer/bootScreenStyle.ts'), 'utf8');
    expect(source).not.toContain('unencrypted connection');
    expect(source).not.toContain('clear text');
  });
});
