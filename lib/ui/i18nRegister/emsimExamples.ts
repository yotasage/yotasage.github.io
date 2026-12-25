// The words of the EM simulation's Examples (lib/ui/i18n/emExamples.ts, English and Norwegian), registered when the
// chunk of components/EmSim/Examples.tsx loads (it imports this), not with the page's other words in ./emsim.ts
// (BL711). Only Examples.tsx uses these keys.
import * as emExamples from '../i18n/emExamples';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([emExamples]);
