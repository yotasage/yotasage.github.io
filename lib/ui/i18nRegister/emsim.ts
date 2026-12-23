// The EM simulation page's words in its first load. The Theory's and the Examples' words (41 % of the tool's) come
// with their chunks: ./emsimTheory.ts and ./emsimExamples.ts.
import * as ee from '../i18n/ee';
import * as emCore from '../i18n/emCore';
import * as emExport from '../i18n/emExport';
import * as emStackup from '../i18n/emStackup';
import * as emTrace from '../i18n/emTrace';
import * as emVia from '../i18n/emVia';
import * as emWaves from '../i18n/emWaves';
import * as emWhys1 from '../i18n/emWhys1';
import * as emWhys2 from '../i18n/emWhys2';
import * as emWhys3 from '../i18n/emWhys3';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([
  ee,
  emCore,
  emExport,
  emStackup,
  emTrace,
  emVia,
  emWaves,
  emWhys1,
  emWhys2,
  emWhys3,
]);
