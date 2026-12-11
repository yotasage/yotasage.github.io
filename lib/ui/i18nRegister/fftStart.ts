// X1b-1a: the start screen's English words (lib/ui/i18n/fftStart.ts), registered when its chunk loads
// (components/Fft/start/StartScreen.tsx imports this), so they are not in the page's first load (B-JS). Their Norwegian
// loads with the tool's other Norwegian words (./fft.ts).
import { en as fftStartEn } from '../i18n/fftStart';
import { registerI18n } from '../i18nCore';

registerI18n(fftStartEn, {});
