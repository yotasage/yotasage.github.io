// U2a-3b: the FFT figure's English words (lib/ui/i18n/fftFigure.ts), registered when the plot's scene chunk loads
// (lib/fft/plot/scene.ts imports this), so they are not in the page's first load (B-JS). Their Norwegian loads with
// the tool's other Norwegian words (./fft.ts).
import { en as fftFigureEn } from '../i18n/fftFigure';
import { registerI18n } from '../i18nCore';

registerI18n(fftFigureEn, {});
