// The words of the EM simulation's Via tab (lib/ui/i18n/emVia.ts, English and Norwegian), registered when a part
// that shows them loads, not with the page's first load (BL732; scripts/harness/emsim/size.mjs measures it). The
// parts that use these keys each import this file: the Via tab (ViaSection.tsx), the Waves tab (its suggestions and
// 3D picture name the via's ends), the Export tab (the report shows the via's results) and the Theory (the via
// figures' part names). A new part that shows a via's words imports it too.
import * as emVia from '../i18n/emVia';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([emVia]);
