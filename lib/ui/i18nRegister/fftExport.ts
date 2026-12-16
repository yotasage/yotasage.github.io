// E1a: the FFT figure caption's words (lib/ui/i18n/fftExport.ts), English and Norwegian together, as ./plotterExport.ts:
// imported only by the Export dialog's lazily loaded chunk (E1d-1), so they stay out of the page's first load (B-JS).
import { registerI18nModules } from '../i18nCore';
import * as fftExport from '../i18n/fftExport';

registerI18nModules([fftExport]);
