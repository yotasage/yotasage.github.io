// R1a: the status note's opened part's words (lib/ui/i18n/fftNoteMore.ts and its Norwegian), registered when the
// popover's chunk loads (components/Fft/FftNoteMore.tsx imports this), so they are not in the page's first load (B-JS).
import { en } from '../i18n/fftNoteMore';
import { nb } from '../i18n/fftNoteMoreNb';
import { registerI18n } from '../i18nCore';

registerI18n(en, nb);
