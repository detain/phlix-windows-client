/**
 * WIN-22/WIN-23: shared styling for the two blocking boot surfaces (the
 * incompatible-server screen and the boot-failure panel). Both render before
 * the app's stylesheet/theme exists, so the look is built here from inline
 * styles plus ONE injected <style> sheet (inline styles cannot express
 * :hover / :focus-visible / :disabled).
 *
 * No user/network text passes through here — only fixed literals and the
 * catalog labels handed in by callers (set via textContent).
 */

const STYLE_ID = 'phlix-boot-screen-style';
export const RECOVERY_BUTTON_CLASS = 'phlix-recovery-btn';

/** S-windows-06: element id the plaintext-custody notice is deduplicated by. */
export const CUSTODY_NOTICE_ID = 'phlix-custody-notice';

/** S-win-027 (windows-036): element id the cleartext-connection notice is deduplicated by. */
export const CLEARTEXT_NOTICE_ID = 'phlix-cleartext-notice';

/** S-win-014 (windows-012): element id the pre-gate boot shell is deduplicated by. */
export const BOOT_SHELL_ID = 'phlix-boot-shell';

// S-win-022 (windows-026): the custody notice text and its Dismiss label are
// NO LONGER fixed literals here — the module contract admits only fixed
// literals and CALLER-HANDED catalog labels, and a security disclosure must
// speak the user's locale. boot() hands both through from the windows-own
// catalog (tWin('boot.custodyNotice') / tWin('boot.custodyDismiss')).
const SHEET = [
  `.${RECOVERY_BUTTON_CLASS}{padding:10px 22px;font-size:14px;font-family:inherit;color:#e8e8f0;`
    + 'background:#26264a;border:1px solid #3a3a5e;border-radius:6px;cursor:pointer;}',
  `.${RECOVERY_BUTTON_CLASS}[data-variant="secondary"]{background:transparent;}`,
  `.${RECOVERY_BUTTON_CLASS}:hover:not(:disabled){background:#33335e;border-color:#5a5a8e;}`,
  `.${RECOVERY_BUTTON_CLASS}:focus-visible{outline:2px solid #9aa0ff;outline-offset:2px;}`,
  `.${RECOVERY_BUTTON_CLASS}:disabled{opacity:0.6;cursor:progress;}`
].join('\n');

function ensureSheetIn(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = SHEET;
  (doc.head ?? doc.body).appendChild(style);
}

function ensureSheet(): void {
  ensureSheetIn(document);
}

/** Shared centered dark container look (incompatible-card container). */
export function applyFailureScreenContainer(el: HTMLElement, opts: { overlay?: boolean } = {}): void {
  el.setAttribute('style', [
    ...(opts.overlay ? ['position:fixed', 'inset:0', 'z-index:2147483647'] : []),
    'display:flex', 'align-items:center', 'justify-content:center', 'height:100vh',
    'padding:24px', 'box-sizing:border-box', 'background:#1a1a2e', 'color:#e8e8f0',
    'font-family:system-ui,-apple-system,"Segoe UI",sans-serif', 'text-align:center'
  ].join(';') + ';');
}

/** Gives a recovery button the shared affordance (hover/focus-visible/disabled). */
export function styleRecoveryButton(
  button: HTMLButtonElement,
  variant: 'primary' | 'secondary' = 'primary'
): void {
  ensureSheet();
  button.classList.add(RECOVERY_BUTTON_CLASS);
  button.dataset.variant = variant;
  button.dataset.idleLabel = button.textContent ?? '';
}

/**
 * In-flight toggle: busy disables and shows the "Checking…" label; idle
 * re-enables and restores the original label. Call on EVERY re-arm so the
 * label can never stay stuck on a re-enabled button.
 */
export function setRecoveryBusy(button: HTMLButtonElement, busy: boolean, busyLabel?: string): void {
  if (busy) {
    button.disabled = true;
    if (busyLabel !== undefined) button.textContent = busyLabel;
  } else {
    button.disabled = false;
    if (button.dataset.idleLabel !== undefined) button.textContent = button.dataset.idleLabel;
  }
}

/**
 * S-windows-06 (APPSEC R-002 / WEB-AUTH R-003 / XPLAT R-004): one-time
 * VISIBLE disclosure that OS credential storage is unavailable and secrets
 * therefore persist not protected at rest. Pre-fix the only disclosure was
 * a main-process log line — a reply the user never sees. This is the
 * status-bar surface boot() mounts when the vault boolean answers anything
 * other than "true".
 *
 * Idempotent BY ELEMENT ID: re-boots (Retry / Change-server) never stack
 * copies. A Dismiss click removes the bar for good — the disclosure was
 * made; nagging is not the goal, visibility is.
 *
 * `doc` is injectable so the chrome is pinned in a node-environment test
 * without a DOM library. S-win-022 (windows-026): the disclosure copy and
 * its Dismiss label are CALLER-HANDED catalog labels (tWin('boot.custodyNotice')
 * / tWin('boot.custodyDismiss') in boot()) — a security disclosure must speak
 * the user's locale, and this module still admits only fixed chrome and
 * caller-handed labels, never catalog text of its own.
 */
export function mountPlaintextCustodyNotice(
  noticeText: string,
  dismissLabel: string,
  doc: Document = document
): HTMLElement | null {
  if (doc.getElementById(CUSTODY_NOTICE_ID)) {
    return null; // a copy is already on screen — re-boots never stack disclosures
  }
  ensureSheetIn(doc);

  const bar = doc.createElement('div');
  bar.id = CUSTODY_NOTICE_ID;
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');
  bar.setAttribute('style', [
    'position:fixed', 'left:0', 'right:0', 'bottom:0', 'z-index:2147483646',
    'display:flex', 'align-items:center', 'justify-content:center', 'gap:16px',
    'padding:10px 24px', 'box-sizing:border-box', 'background:#26264a',
    'color:#e8e8f0', 'border-top:1px solid #3a3a5e', 'text-align:center',
    'font-family:system-ui,-apple-system,"Segoe UI",sans-serif', 'font-size:13px'
  ].join(';') + ';');

  const label = doc.createElement('span');
  label.textContent = noticeText;
  bar.appendChild(label);

  // Class affordance is applied directly (styleRecoveryButton would pull the
  // sheet from the GLOBAL document, which an injected fake doc does not own).
  const dismiss = doc.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = dismissLabel;
  dismiss.classList.add(RECOVERY_BUTTON_CLASS);
  dismiss.addEventListener('click', () => {
    bar.remove();
  });
  bar.appendChild(dismiss);

  doc.body.appendChild(bar);
  return bar;
}

/**
 * S-win-027 (windows-036): one-time VISIBLE disclosure that the API base this
 * boot pairs with is cleartext http — sign-in tokens and media ride the wire
 * unencrypted. Pre-fix the app surfaced the plaintext-CUSTODY bar (values at
 * rest) yet silently paired with an http server (values in transit) — the
 * asymmetry the finding names. This reuses the custody-notice pattern: fixed
 * chrome + CALLER-HANDED catalog labels (this module admits no prose of its
 * own), idempotent BY ELEMENT ID so a re-boot never stacks copies, and a
 * Dismiss click that removes the bar for good — visibility is the goal, not
 * nagging. boot() re-shows it on a base CHANGE by retiring the prior bar
 * first (see the caller), so a fresh cleartext server always re-discloses.
 *
 * It anchors to the TOP (the custody bar owns bottom:0) so the two security
 * disclosures never hide one another when both fire on the same boot. `doc` is
 * injectable so the chrome is pinned in a node-environment test without a DOM
 * library.
 */
export function mountCleartextNotice(
  noticeText: string,
  dismissLabel: string,
  doc: Document = document
): HTMLElement | null {
  if (doc.getElementById(CLEARTEXT_NOTICE_ID)) {
    return null; // a copy is already on screen — re-boots never stack disclosures
  }
  ensureSheetIn(doc);

  const bar = doc.createElement('div');
  bar.id = CLEARTEXT_NOTICE_ID;
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');
  bar.setAttribute('style', [
    'position:fixed', 'left:0', 'right:0', 'top:0', 'z-index:2147483646',
    'display:flex', 'align-items:center', 'justify-content:center', 'gap:16px',
    'padding:10px 24px', 'box-sizing:border-box', 'background:#3a2e12',
    'color:#f0e6d2', 'border-bottom:1px solid #6e5a2e', 'text-align:center',
    'font-family:system-ui,-apple-system,"Segoe UI",sans-serif', 'font-size:13px'
  ].join(';') + ';');

  const label = doc.createElement('span');
  label.textContent = noticeText;
  bar.appendChild(label);

  // Class affordance is applied directly (styleRecoveryButton would pull the
  // sheet from the GLOBAL document, which an injected fake doc does not own).
  const dismiss = doc.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = dismissLabel;
  dismiss.classList.add(RECOVERY_BUTTON_CLASS);
  dismiss.addEventListener('click', () => {
    bar.remove();
  });
  bar.appendChild(dismiss);

  doc.body.appendChild(bar);
  return bar;
}

/**
 * S-win-014 (review windows-012): the JS-mounted boot shell — the pre-verdict
 * surface boot() paints BEFORE it awaits the version gate, so a slow or
 * unreachable server shows the shell and its localized 'checking server…'
 * status instead of the static splash alone (worst case ~5s while the gate sat
 * unresolved). It is a SIBLING of #phlix-app (never inside — the smoke leg
 * treats children of the mount point as the "renderer booted" proof), and it
 * retires in the same synchronous task that hands the window to its successor
 * (the Vue mount, the incompatible-server screen or the boot-failure panel),
 * so there is no visible-regression window between shell and verdict surface.
 *
 * Idempotent BY ELEMENT ID like the custody notice: re-boots (Retry /
 * Change-server) never stack copies. The localized status line is a caller-
 * handed catalog label (this module admits only fixed literals and those);
 * everything else is fixed chrome. `doc` is injectable so the surface is
 * pinned in a node-environment test without a DOM library.
 */
export function mountBootShell(statusLabel: string, doc: Document = document): HTMLElement | null {
  if (doc.getElementById(BOOT_SHELL_ID)) {
    return null; // a copy is already on screen — re-boots never stack shells
  }
  // The shell replaces the pre-JS splash the moment it lands — same task, so
  // the paint order never shows an empty frame between the two.
  doc.getElementById('boot-splash')?.remove();

  const shell = doc.createElement('div');
  shell.id = BOOT_SHELL_ID;
  shell.setAttribute('role', 'status');
  shell.setAttribute('aria-label', statusLabel);
  shell.setAttribute('style', [
    'position:fixed', 'inset:0', 'z-index:1',
    'display:flex', 'flex-direction:column', 'align-items:center', 'justify-content:center', 'gap:18px',
    'background:var(--launch-bg, #1a1a2e)', 'color:#e8e8f0',
    'font-family:system-ui,-apple-system,"Segoe UI",sans-serif', 'text-align:center'
  ].join(';') + ';');

  const wordmark = doc.createElement('span');
  wordmark.textContent = 'Phlix';
  wordmark.setAttribute('style', 'font-size:26px;font-weight:600;letter-spacing:0.06em;');
  shell.appendChild(wordmark);

  const status = doc.createElement('span');
  status.setAttribute('style', 'font-size:14px;opacity:0.85;');
  status.textContent = statusLabel;
  shell.appendChild(status);

  doc.body.appendChild(shell);
  return shell;
}

/**
 * S-win-014: retire the boot shell. Call from EVERY surface that takes
 * ownership of the window (Vue mount, incompatible screen, boot-failure
 * panel) — the shell is a fixed overlay and would otherwise cover its
 * successor. No-op when the shell never mounted (browser-dev boots).
 */
export function removeBootShell(doc: Document = document): void {
  doc.getElementById(BOOT_SHELL_ID)?.remove();
}
