// The words of the EM simulation's Export tab (lib/ui/i18n/emExport.ts: figures, data, project, report), registered
// when the Export tab's part (ExportSection.tsx) loads, not with the page's first load (BL732). Only that part uses
// these keys.
import * as emExport from '../i18n/emExport';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([emExport]);
