// U4d-1: the headline strip's own English words (lib/ui/i18n/fftStripView.ts), registered when the strip's chunk loads
// (components/Fft/HeadlineStrip.tsx imports this), so they are not in the page's first load (B-JS). Their Norwegian
// loads with the tool's other Norwegian words (./fft.ts).
import { en as fftStripViewEn } from '../i18n/fftStripView';
import { registerI18n } from '../i18nCore';

registerI18n(fftStripViewEn, {});
