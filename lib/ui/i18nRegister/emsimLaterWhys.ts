// The short lines of the EM simulation's Via, Waves and Export tabs (lib/ui/i18n/emWhys3.ts), registered when one of
// those tabs' parts loads, not with the page's first load (BL732). Until then no line of those tabs is shown: each
// part that shows them (ViaSection, WavesSection, ExportSection) imports this file. ui-why.mjs reads every line on
// every tab in English and in Norwegian.
import * as emWhys3 from '../i18n/emWhys3';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([emWhys3]);
