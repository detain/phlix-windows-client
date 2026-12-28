// @vitest-environment jsdom
/**
 * S-win-043 (review windows-075): the GPU escape-hatch dialog — the first
 * user-facing producer of the `disableHardwareAcceleration` store preference.
 *
 * Before this surface the preference had two writers, neither of them a user:
 * the `gpu:set-disable-hardware-acceleration` IPC (registered, sender-trusted,
 * and with NO renderer call site — `ipcChannels.test.ts` disclosed it as a
 * preload shell) and nothing else. Recovery from a permanently bad GPU path
 * was therefore a main-process log line plus the `PHLIX_DISABLE_GPU` env
 * variable: correct, but not a control.
 *
 * These pins hold the dialog contract the acceptance names: it writes the
 * EXISTING IPC (no new channel), it READS BACK the current preference before
 * it lets the user touch it, it reads back again after the write so what is on
 * screen is the stored truth rather than the clicked value, and it is fixed
 * chrome + caller-handed catalog labels only (the bootScreenStyle module
 * contract — no prose of its own, no user/network text).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GPU_HATCH_ID,
  mountGpuEscapeHatch,
  removeGpuEscapeHatch,
  type GpuHatchBridge
} from '@/gpuEscapeHatch';

const LABELS = {
  title: 'Hardware acceleration',
  toggle: 'Disable hardware acceleration — takes effect the next time Phlix starts',
  close: 'Close'
};

function bridge(overrides: Partial<GpuHatchBridge> = {}): GpuHatchBridge {
  return {
    getDisableHardwareAcceleration: vi.fn().mockResolvedValue(false),
    setDisableHardwareAcceleration: vi.fn().mockResolvedValue(undefined),
    ...overrides
  };
}

const box = (): HTMLInputElement | undefined =>
  document.getElementById(GPU_HATCH_ID)?.querySelector<HTMLInputElement>('input[type=checkbox]') ?? undefined;

afterEach(() => {
  removeGpuEscapeHatch();
  document.body.replaceChildren();
});

describe('GPU escape-hatch dialog (S-win-043 / windows-075)', () => {
  it('mounts nothing without the bridge — a browser-dev boot shows no control it cannot honour', () => {
    expect(mountGpuEscapeHatch(LABELS, undefined)).toBeNull();
    expect(document.getElementById(GPU_HATCH_ID)).toBeNull();

    const partial = { getDisableHardwareAcceleration: async () => false } as unknown as GpuHatchBridge;
    expect(mountGpuEscapeHatch(LABELS, partial)).toBeNull();
    expect(document.getElementById(GPU_HATCH_ID)).toBeNull();
  });

  it('mounts once: idempotent by element id, so a double click never stacks dialogs', () => {
    const first = mountGpuEscapeHatch(LABELS, bridge());
    expect(first).not.toBeNull();
    expect(first!.id).toBe(GPU_HATCH_ID);
    expect(mountGpuEscapeHatch(LABELS, bridge())).toBeNull();
    expect(document.querySelectorAll(`#${GPU_HATCH_ID}`)).toHaveLength(1);
  });

  it('is a labelled dialog carrying the caller-handed copy through textContent only', () => {
    const root = mountGpuEscapeHatch(LABELS, bridge())!;
    expect(root.getAttribute('role')).toBe('dialog');
    expect(root.getAttribute('aria-modal')).toBe('true');
    expect(root.getAttribute('aria-label')).toBe(LABELS.title);
    expect(root.textContent).toContain(LABELS.title);
    expect(root.textContent).toContain(LABELS.toggle);
    // Fixed overlay chrome, a body sibling (never inside an app mount point).
    expect(root.getAttribute('style')).toContain('position:fixed');
    expect(root.parentElement).toBe(document.body);
  });

  it('the toggle stays inert until the stored preference has been read back', async () => {
    let resolveRead: (value: boolean) => void = () => {};
    const api = bridge({
      getDisableHardwareAcceleration: vi.fn(
        () => new Promise<boolean>((res) => { resolveRead = res; })
      )
    });
    const root = mountGpuEscapeHatch(LABELS, api)!;
    const input = box()!;
    expect(api.getDisableHardwareAcceleration).toHaveBeenCalledTimes(1);
    expect(input.disabled, 'an unread preference must never be clickable').toBe(true);

    resolveRead(true);
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(input.checked, 'the dialog shows the STORED value, not a default').toBe(true);
    expect(root.querySelector('button')!.textContent).toBe(LABELS.close);
  });

  it('a rejected read still hands the user the control — inert forever is the strand this shell forbids', async () => {
    const api = bridge({
      getDisableHardwareAcceleration: vi.fn().mockRejectedValue(new Error('ipc transport broke'))
    });
    mountGpuEscapeHatch(LABELS, api);
    const input = box()!;
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(input.checked).toBe(false);
  });

  it('a click writes the existing IPC and the box then shows the CONFIRMED stored value', async () => {
    let stored = false;
    const api = bridge({
      getDisableHardwareAcceleration: vi.fn(async () => stored),
      setDisableHardwareAcceleration: vi.fn(async (value: boolean) => { stored = value; })
    });
    mountGpuEscapeHatch(LABELS, api);
    const input = box()!;
    await vi.waitFor(() => expect(input.disabled).toBe(false));

    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(api.setDisableHardwareAcceleration).toHaveBeenCalledWith(true);
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(input.checked).toBe(true);
    // initial read + the confirm-after-write read
    expect(api.getDisableHardwareAcceleration).toHaveBeenCalledTimes(2);
  });

  it('a refused write is not kept on screen: the read-back value wins and the control re-arms', async () => {
    let reads = 0;
    const api = bridge({
      // 1st read (mount) says false; the write is refused; the confirm read
      // answers the truth the store still holds — false.
      getDisableHardwareAcceleration: vi.fn(async () => (reads++ === 0 ? false : false)),
      setDisableHardwareAcceleration: vi.fn().mockRejectedValue(new Error('sender not trusted'))
    });
    mountGpuEscapeHatch(LABELS, api);
    const input = box()!;
    await vi.waitFor(() => expect(input.disabled).toBe(false));

    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(input.checked, 'the clicked value never survives a refused write').toBe(false);
  });

  it('Close and Escape retire the dialog; removeGpuEscapeHatch is a no-op when nothing is mounted', async () => {
    mountGpuEscapeHatch(LABELS, bridge());
    const close = document.querySelector<HTMLButtonElement>(`#${GPU_HATCH_ID} button`)!;
    close.click();
    expect(document.getElementById(GPU_HATCH_ID)).toBeNull();
    expect(() => removeGpuEscapeHatch()).not.toThrow();

    mountGpuEscapeHatch(LABELS, bridge());
    document.getElementById(GPU_HATCH_ID)!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(document.getElementById(GPU_HATCH_ID)).toBeNull();
  });

  it('Close owns keyboard focus the moment the dialog lands (the recovery-surface focus law)', () => {
    mountGpuEscapeHatch(LABELS, bridge());
    const close = document.querySelector<HTMLButtonElement>(`#${GPU_HATCH_ID} button`)!;
    expect(document.activeElement).toBe(close);
  });
});
