// K19c (BL478): the theory figures' words alone (lib/ui/i18n/inlTheoryFig.ts, inlTheoryFig2.ts, inlTheoryFig3.ts),
// English and Norwegian, registered when the Export tab first draws a theory figure (components/Inl/export/theory.ts
// loads this file with the figure's data), so the part `exportTab` carries none of them. The Theory tab registers the
// same modules with the rest of its words (inlTheory.ts); `registerI18nModules` takes each once.
import { registerI18nModules } from '../i18nCore';
import * as inlTheoryFig from '../i18n/inlTheoryFig';
import * as inlTheoryFig2 from '../i18n/inlTheoryFig2';
import * as inlTheoryFig3 from '../i18n/inlTheoryFig3';

registerI18nModules([inlTheoryFig, inlTheoryFig2, inlTheoryFig3]);
