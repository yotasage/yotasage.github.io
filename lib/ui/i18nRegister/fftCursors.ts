// R1a (B-JS): the Cursors readout's English words (lib/ui/i18n/fftCursors.ts), registered when its chunk loads
// (components/Fft/CursorReadout.tsx imports this; ./lazy.tsx `CursorReadout`, fetched at mount and shown with the first
// result), so they are not in the page's first load. Their Norwegian loads with the tool's other Norwegian words (./fft.ts).
import { en as fftCursorsEn } from '../i18n/fftCursors';
import { registerI18n } from '../i18nCore';

registerI18n(fftCursorsEn, {});
