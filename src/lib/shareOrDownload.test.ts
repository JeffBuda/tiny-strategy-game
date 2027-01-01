// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shareOrDownload } from './shareOrDownload';

function installSavePicker(picker: unknown): void {
  Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: picker });
}

function domError(name: string): DOMException {
  return new DOMException('simulated', name);
}

async function flushPromises(): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

describe('shareOrDownload', () => {
  const file = new File(['{}'], 'tactics-save.json', { type: 'application/json' });
  let clickedLinks: HTMLAnchorElement[];
  let createObjectURL: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clickedLinks = [];
    createObjectURL = vi.fn(() => 'blob:test');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clickedLinks.push(this);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, 'showSaveFilePicker');
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'canShare');
  });

  it('opens a native save dialog and writes the file when the picker is available', async () => {
    const write = vi.fn(() => Promise.resolve());
    const close = vi.fn(() => Promise.resolve());
    const createWritable = vi.fn(() => Promise.resolve({ write, close }));
    const picker = vi.fn(() => Promise.resolve({ createWritable }));
    installSavePicker(picker);

    shareOrDownload(file);
    await flushPromises();

    expect(picker).toHaveBeenCalledWith(
      expect.objectContaining({ suggestedName: 'tactics-save.json' })
    );
    expect(write).toHaveBeenCalledWith(file);
    expect(close).toHaveBeenCalled();
    expect(clickedLinks).toHaveLength(0);
  });

  it('does nothing when the user cancels the save dialog', async () => {
    installSavePicker(vi.fn(() => Promise.reject(domError('AbortError'))));

    shareOrDownload(file);
    await flushPromises();

    expect(clickedLinks).toHaveLength(0);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('falls back to a download when the save dialog fails for another reason', async () => {
    installSavePicker(vi.fn(() => Promise.reject(domError('SecurityError'))));

    shareOrDownload(file);
    await flushPromises();

    expect(clickedLinks).toHaveLength(1);
    expect(clickedLinks[0]?.download).toBe('tactics-save.json');
  });

  it('hands the file to the share sheet when sharing files is supported', async () => {
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });

    shareOrDownload(file);
    await flushPromises();

    expect(share).toHaveBeenCalledWith({ files: [file], title: 'tactics-save.json' });
    expect(clickedLinks).toHaveLength(0);
  });

  it('falls back to a download when the share sheet rejects', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.reject(domError('NotAllowedError'))),
    });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });

    shareOrDownload(file);
    await flushPromises();

    expect(clickedLinks).toHaveLength(1);
  });

  it('does nothing when the user dismisses the share sheet', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.reject(domError('AbortError'))),
    });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });

    shareOrDownload(file);
    await flushPromises();

    expect(clickedLinks).toHaveLength(0);
  });

  it('downloads the file directly when neither a dialog nor sharing is available', () => {
    shareOrDownload(file);

    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(clickedLinks).toHaveLength(1);
    expect(clickedLinks[0]?.download).toBe('tactics-save.json');
  });
});
