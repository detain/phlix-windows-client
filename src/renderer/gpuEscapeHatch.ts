/**
 * Phlix Media Server Client for Windows.
 *
 * S-win-043 (review windows-075): the GPU escape-hatch dialog — the first
 * USER-FACING producer of the `disableHardwareAcceleration` store preference.
 *
 * Pre-fix the preference had two writers and neither was a user: the
 * `gpu:set-disable-hardware-acceleration` IPC sat registered, sender-trusted
 * and with no renderer call site at all (disclosed as a preload shell by
 * tests/unit/ipcChannels.test.ts), and the only real recovery path was the
 * `PHLIX_DISABLE_GPU` env var plus a main-process log line the user never
 * reads. This module closes that gap with a local control over the EXISTING
 * IPC — no new channel, no new preload surface.
 *
 * The module follows the bootScreenStyle contract it shares with the other
 * blocking boot surfaces: fixed chrome + CALLER-HANDED catalog labels,
 * textContent-only (no user/network text ever reaches here), idempotent BY
 * ELEMENT ID so a double click never stacks dialogs.
 *
 * The honesty rules the dialog pins (tests/unit/gpuHatchDialog.test.ts):
 * 1. The checkbox is INERT until the stored preference has been read back —
 *    the screen must never show a value the store does not hold.
 * 2. A rejected read still hands the user the control (safe default false) —
 *    "inert forever" would strand the one user this surface exists for.
 * 3. After a click the box re-reads the store and shows the CONFIRMED value,
 *    so a refused write visibly reverts instead of lying about taking effect.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 */

/** Element id the dialog is deduplicated by — same idempotence law as the boot notices. */
export const GPU_HATCH_ID = 'phlix-gpu-hatch';

/**
 * The two preload bridge methods this dialog needs. Declared structurally (not
 * as `window.electronAPI`) so the test can hand a fake and a partial API (a
 * browser-dev boot, or the boot-failure panel's `{ setServerUrl }`-only stub)
 * fails closed to "no dialog" instead of throwing on click.
 */
export interface GpuHatchBridge {
  getDisableHardwareAcceleration: () => Promise<boolean>;
  setDisableHardwareAcceleration: (value: boolean) => Promise<void>;
}

/** Caller-handed windows-own catalog labels (`boot.gpuHatch*`) — this module owns no prose. */
export interface GpuHatchLabels {
  title: string;
  toggle: string;
  close: string;
}

function completeBridge(bridge: GpuHatchBridge | null | undefined): bridge is GpuHatchBridge {
  return Boolean(
    bridge
    && typeof bridge.getDisableHardwareAcceleration === 'function'
    && typeof bridge.setDisableHardwareAcceleration === 'function'
  );
}

/**
 * Mount the dialog as a fixed overlay sibling of the body (never inside an
 * app mount point — the smoke law treats children of #phlix-app as the
 * "renderer booted" proof). Returns the root element, or null when nothing
 * was mounted: no document (SSR-safe), an incomplete bridge, or a copy
 * already on screen.
 */
export function mountGpuEscapeHatch(
  labels: GpuHatchLabels,
  bridge: GpuHatchBridge | null | undefined
): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  if (!completeBridge(bridge)) return null; // a control we cannot honour would be a lie
  if (document.getElementById(GPU_HATCH_ID)) return null; // never stack

  const overlay = document.createElement('div');
  overlay.id = GPU_HATCH_ID;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', labels.title);
  overlay.setAttribute('style', [
    'position:fixed', 'inset:0', 'z-index:2147483647',
    'display:flex', 'align-items:center', 'justify-content:center',
    'padding:24px', 'box-sizing:border-box', 'background:rgba(10,10,20,0.86)',
    'color:#e8e8f0', 'font-family:system-ui,-apple-system,"Segoe UI",sans-serif',
    'text-align:center'
  ].join(';') + ';');

  const card = document.createElement('div');
  card.style.maxWidth = '480px';

  const title = document.createElement('h1');
  title.textContent = labels.title;
  title.setAttribute('style', 'font-size:20px;margin:0 0 16px;');
  card.appendChild(title);

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = `${GPU_HATCH_ID}-toggle`;
  // Inert until the stored preference has been read back — law 1.
  input.disabled = true;
  input.setAttribute('style', 'width:16px;height:16px;accent-color:#9aa0ff;margin:0;flex:0 0 auto;');

  const toggleText = document.createElement('span');
  toggleText.textContent = labels.toggle;
  toggleText.setAttribute('style', 'font-size:14px;text-align:left;');

  const row = document.createElement('label');
  row.htmlFor = input.id;
  row.setAttribute('style', 'display:flex;align-items:center;gap:12px;margin:0 0 20px;cursor:pointer;');
  row.appendChild(input);
  row.appendChild(toggleText);
  card.appendChild(row);

  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = labels.close;
  close.setAttribute('style', [
    'padding:8px 20px;font-size:14px;font-family:inherit;color:#e8e8f0;',
    'background:#26264a;border:1px solid #3a3a5e;border-radius:6px;cursor:pointer;'
  ].join(''));
  close.addEventListener('click', () => removeGpuEscapeHatch());
  card.appendChild(close);

  overlay.appendChild(card);

  // The dialog is the whole escape hatch on a dead-boot screen, so it owns
  // the keyboard from the first frame — same focus-by-construction law as
  // the recovery buttons it is mounted beside.
  overlay.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape') removeGpuEscapeHatch();
  });

  document.body.appendChild(overlay);
  close.focus();

  // The value the store last CONFIRMED. The screen only ever shows this,
  // never a clicked-and-unconfirmed value (law 3).
  let stored = false;

  const show = (value: boolean): void => {
    stored = value;
    input.checked = value;
  };

  const arm = (): void => {
    input.disabled = false;
  };

  void bridge.getDisableHardwareAcceleration()
    .then((value) => show(value))
    .catch(() => { /* law 2: read failed — show the safe default, do not strand */ })
    .finally(arm);

  input.addEventListener('change', () => {
    const desired = input.checked;
    input.disabled = true; // one write in flight; the box re-arms on its outcome
    void bridge.setDisableHardwareAcceleration(desired)
      .catch(() => { /* a refused write is disclosed by the read-back below */ })
      .then(() => bridge.getDisableHardwareAcceleration())
      .then((value) => show(value))
      .catch(() => show(stored))
      .finally(arm);
  });

  return overlay;
}

/** Retire the dialog. No-op when nothing is mounted (browser-dev boots). */
export function removeGpuEscapeHatch(doc: Document = document): void {
  doc.getElementById(GPU_HATCH_ID)?.remove();
}
