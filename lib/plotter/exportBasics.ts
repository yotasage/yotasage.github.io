/**
 * The small parts of the export that the page needs before any export runs (P5): the size presets the Export
 * dialog lists and `triggerDownload`. Kept apart from exporters.ts so the page's first load does not carry the
 * SVG, PDF, code and PNG exporters, which run in the data core.
 */

export type PhysicalSizePresetId = 'auto' | 'ieee-single' | 'ieee-double' | 'slide-16x9' | 'square';

export interface PhysicalSizePreset {
  id: PhysicalSizePresetId;
  label: string;
  widthIn: number;
  aspectRatio: number;
  pdfWidthPt: number;
  svgWidthPx: number;
}

export const PHYSICAL_SIZE_PRESETS: ReadonlyArray<PhysicalSizePreset> = [
  { id: 'auto', label: 'Current aspect (6.4 in)', widthIn: 6.4, aspectRatio: 0, pdfWidthPt: 792, svgWidthPx: 960 },
  { id: 'ieee-single', label: 'IEEE Single-Col (3.5 in)', widthIn: 3.5, aspectRatio: 1.45, pdfWidthPt: 252, svgWidthPx: 640 },
  { id: 'ieee-double', label: 'IEEE Double-Col (7.16 in)', widthIn: 7.16, aspectRatio: 2.1, pdfWidthPt: 515.5, svgWidthPx: 1080 },
  { id: 'slide-16x9', label: 'Slide 16:9 (10 in)', widthIn: 10, aspectRatio: 16 / 9, pdfWidthPt: 720, svgWidthPx: 1280 },
  { id: 'square', label: 'Square 1:1 (5 in)', widthIn: 5, aspectRatio: 1, pdfWidthPt: 360, svgWidthPx: 760 },
];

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
