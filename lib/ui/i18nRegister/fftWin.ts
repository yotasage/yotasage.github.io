// U6a-1: the English words of lib/ui/i18n/fftWin.ts, registered when the chunk of components/Fft/WindowFigures.tsx loads (it
// imports this), so they are not in the page's first load (B-JS), as ./fftStripView.ts. Their Norwegian loads with the
// tool's other Norwegian words (./fft.ts).
import { en as fftWinEn } from '../i18n/fftWin';
import { registerI18n } from '../i18nCore';

registerI18n(fftWinEn, {});
