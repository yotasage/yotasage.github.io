// The words of the EM simulation's Theory (lib/ui/i18n/emTheory1.ts to emTheory4.ts, English and Norwegian), registered
// when the chunk of components/EmSim/Theory.tsx loads (it imports this), not with the page's other words in
// ./emsim.ts: the first load does not carry them (BL711; ui-theory.mjs holds the first load free of the theory's
// text). Only the Theory's own files use these keys (Theory*.tsx, theoryKit.tsx).
import * as emTheory1 from '../i18n/emTheory1';
import * as emTheory2 from '../i18n/emTheory2';
import * as emTheory3 from '../i18n/emTheory3';
import * as emTheory4 from '../i18n/emTheory4';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([emTheory1, emTheory2, emTheory3, emTheory4]);
