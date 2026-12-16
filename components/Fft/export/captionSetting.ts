// E1d-2 (docs/fft/notes-E1d-2.md): the Export dialog's caption switch, remembered in the FFT tool's own storage
// (`ys.fft.exportCaption.v1`, `{"on":true}`), never in the plotter's shared export setup (`ys.plotter.exportSetup.v1`,
// ExportSetup): the Plotter and the INL & DNL analyser draw no conditions caption (E1b's condition).
// BL336 (E1e, the coordinator's decision): only a press of the switch is stored, and it wins at every size; with no
// choice stored (`null`) the dialog draws the caption where it fits whole and leaves it off at a size that would cut
// it. A stored `{"on":…}` from E1d-2 counts as a choice; anything else stored is no choice.

export const FFT_EXPORT_CAPTION_KEY = 'ys.fft.exportCaption.v1';

/** The visitor's stored choice for the caption, or null when there is none. */
export function loadCaptionChoice(): boolean | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(FFT_EXPORT_CAPTION_KEY);
    if (!raw || raw.length > 100) return null;
    const v: unknown = JSON.parse(raw);
    const on = v && typeof v === 'object' ? (v as { on?: unknown }).on : undefined;
    return typeof on === 'boolean' ? on : null;
  } catch {
    return null;
  }
}

/** Stores a press of the switch. */
export function saveCaptionChoice(on: boolean): void {
  try {
    localStorage.setItem(FFT_EXPORT_CAPTION_KEY, JSON.stringify({ on }));
  } catch {
    // Storage full or blocked: the switch still works for this visit.
  }
}
