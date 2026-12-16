// U6a-1, U6a-2: the English words of lib/ui/i18n/fftTheory.ts and fftTheoryMetrics.ts, registered when the chunk of components/Fft/TheoryPanel.tsx loads (it
// imports this), so they are not in the page's first load (B-JS), as ./fftStripView.ts. Their Norwegian loads with the
// tool's other Norwegian words (./fft.ts).
import { en as fftTheoryEn } from '../i18n/fftTheory';
import { en as fftTheoryMetricsEn } from '../i18n/fftTheoryMetrics';
import { registerI18n } from '../i18nCore';

registerI18n(fftTheoryEn, {});
registerI18n(fftTheoryMetricsEn, {});
