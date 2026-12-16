// E2b: the measurement report's words (lib/ui/i18n/fftReport.ts and fftReportNb.ts), English and Norwegian together,
// as ./fftExport.ts: imported only by the report's lazily loaded chunk, so they stay out of the page's first load (B-JS).
import { registerI18nModules } from '../i18nCore';
import { en } from '../i18n/fftReport';
import { nb } from '../i18n/fftReportNb';

registerI18nModules([{ en, nb }]);
