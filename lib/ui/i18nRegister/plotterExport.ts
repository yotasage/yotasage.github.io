// The Export dialog's parity notes (E2d), English and Norwegian together: imported only by the lazily loaded Export
// dialog (components/Plotter/ExportModal.tsx), so they stay out of the first load (P5c).
import { registerI18nModules } from '../i18nCore';
import * as plotterExport from '../i18n/plotterExport';

registerI18nModules([plotterExport]);
