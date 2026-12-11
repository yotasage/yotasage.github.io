// U6a-1: the English words of lib/ui/i18n/fftCompare.ts, registered when the chunk of components/Fft/CompareDock.tsx loads (it
// imports this), so they are not in the page's first load (B-JS), as ./fftStripView.ts. Their Norwegian loads with the
// tool's other Norwegian words (./fft.ts).
import { en as fftCompareEn } from '../i18n/fftCompare';
import { registerI18n } from '../i18nCore';

registerI18n(fftCompareEn, {});
