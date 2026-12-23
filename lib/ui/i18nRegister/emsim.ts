// The EM simulation page's words in its first load: the page's frame, the Stackup and the Trace tab and their short
// lines. The others come with their parts (BL711, BL732; size.mjs measures the first load): the Theory's and the
// Examples' with their chunks (./emsimTheory.ts, ./emsimExamples.ts), the Via, Waves and Export tabs' with theirs
// (./emsimVia.ts, ./emsimWaves.ts, ./emsimExport.ts) and those tabs' short lines (./emsimLaterWhys.ts).
import * as ee from '../i18n/ee';
import * as emCore from '../i18n/emCore';
import * as emStackup from '../i18n/emStackup';
import * as emTrace from '../i18n/emTrace';
import * as emWhys1 from '../i18n/emWhys1';
import * as emWhys2 from '../i18n/emWhys2';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([
  ee,
  emCore,
  emStackup,
  emTrace,
  emWhys1,
  emWhys2,
]);
