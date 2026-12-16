/**
 * O3c: the FFT tool's registry of waits (lib/waits/registry.ts, the plotter's own kind of registry without the
 * plotter's code): what the visitor waits for in this tool, its share and its time left (lib/waits/timeLeft.ts), shown
 * by components/Fft/FftWait.tsx once a wait has run `SHOW_AFTER_MS`. Kinds (`WaitWhat.kind`, words in
 * lib/ui/i18n/fftWaits.ts): `receive` (a send from the plotter: `name`, `bytes`), `analysis` (`name`, `model` the
 * estimator, `samples` the record), `read` (a file from the picker: `name`, `bytes`, `index` of `count`), `touch`
 * (U8c-2: components/Fft/plotTouch.ts loading on the first touch), `notes` (U8d-2a: the notes part,
 * components/Fft/notes/NotesLayer.tsx, through components/Fft/lazy.tsx `notesPart`), `export` (E1d-1: a figure file or
 * the preview of the Export dialog, components/Fft/export/ExportDialog.tsx; `name` is its text, `format` the format).
 */
import { WaitRegistry } from '../waits/registry';

export const fftWaits = new WaitRegistry();
