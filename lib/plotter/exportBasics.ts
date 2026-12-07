/**
 * The small part of the export that the page needs before any export runs (P5): `triggerDownload`. Kept apart from
 * exporters.ts so the page's first load does not carry the SVG, PDF, code and PNG exporters, which run in the data
 * core. The Export dialog's publication presets (E3b) are in exportPresets.ts.
 */

/** Trigger client-side file download cleanly. */
export function triggerDownload(data: Blob | Uint8Array | string, filename: string, mime: string): void {
  const blob =
    data instanceof Blob
      ? data
      : data instanceof Uint8Array
        ? new Blob([new Uint8Array(data)], { type: mime })
        : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
