// E1d-2 (docs/fft/notes-E1d-2.md): the Export dialog's caption switch, remembered in the FFT tool's own storage
// (`ys.fft.exportCaption.v1`, `{"on":true}`), never in the plotter's shared export setup (`ys.plotter.exportSetup.v1`,
// ExportSetup): the Plotter and the INL & DNL analyser draw no conditions caption (E1b's condition). On by default at
// every preset (the coordinator's E1d-2 decision); anything stored that is not that shape gives the default.

export const FFT_EXPORT_CAPTION_KEY = 'ys.fft.exportCaption.v1';

/** Whether the caption is drawn under the figure: the stored choice, else on. */
export function loadCaptionOn(): boolean {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(FFT_EXPORT_CAPTION_KEY);
    if (!raw || raw.length > 100) return true;
    const v: unknown = JSON.parse(raw);
    const on = v && typeof v === 'object' ? (v as { on?: unknown }).on : undefined;
    return typeof on === 'boolean' ? on : true;
  } catch {
    return true;
  }
}

export function saveCaptionOn(on: boolean): void {
  try {
    localStorage.setItem(FFT_EXPORT_CAPTION_KEY, JSON.stringify({ on }));
  } catch {
    // Storage full or blocked: the switch still works for this visit.
  }
}
