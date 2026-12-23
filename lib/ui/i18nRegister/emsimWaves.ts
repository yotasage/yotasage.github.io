// The words of the EM simulation's Waves tab (lib/ui/i18n/emWaves.ts), registered when a part that shows them loads,
// not with the page's first load (BL732): the Waves tab (WavesSection.tsx), and the Via and the Export tab, whose via
// results suggest a full-wave run in the Waves tab's words (wavesSuggest.ts).
import * as emWaves from '../i18n/emWaves';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([emWaves]);
