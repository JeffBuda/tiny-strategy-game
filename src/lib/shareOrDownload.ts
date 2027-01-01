const REVOKE_DELAY_MS = 10_000;

interface WritableFileStream {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface SaveFileHandle {
  createWritable: () => Promise<WritableFileStream>;
}

interface SaveFilePickerOptions {
  suggestedName: string;
  types?: readonly { description: string; accept: Record<string, readonly string[]> }[];
}

/** File System Access API (Chromium desktop). Not in the TypeScript DOM lib yet. */
type SaveFilePicker = (options: SaveFilePickerOptions) => Promise<SaveFileHandle>;

function hasSaveFilePicker(win: Window): win is Window & { showSaveFilePicker: SaveFilePicker } {
  return 'showSaveFilePicker' in win && typeof win.showSaveFilePicker === 'function';
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function clickDownloadLink(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_DELAY_MS);
}

function buildPickerOptions(file: File): SaveFilePickerOptions {
  const dot = file.name.lastIndexOf('.');
  if (dot <= 0 || file.type === '') return { suggestedName: file.name };
  return {
    suggestedName: file.name,
    types: [{ description: file.type, accept: { [file.type]: [file.name.slice(dot)] } }],
  };
}

async function writeToHandle(handle: SaveFileHandle, file: File): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(file);
  await writable.close();
}

/**
 * Saves `file` through a native Save dialog, share sheet, or plain download, in that order of
 * availability. Cancelling a dialog or share sheet does nothing; any other failure falls back to
 * a download so the tap never silently fails. Call it synchronously from the tap handler: an
 * `await` before it can cost the user gesture that the save dialog and share sheet require.
 */
export function shareOrDownload(file: File): void {
  if (hasSaveFilePicker(window)) {
    window
      .showSaveFilePicker(buildPickerOptions(file))
      .then((handle) => writeToHandle(handle, file))
      .catch((error: unknown) => {
        if (!isAbortError(error)) clickDownloadLink(file);
      });
    return;
  }
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: file.name }).catch((error: unknown) => {
      if (!isAbortError(error)) clickDownloadLink(file);
    });
    return;
  }
  clickDownloadLink(file);
}
