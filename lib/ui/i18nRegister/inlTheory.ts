// V6d (B-JS): the INL & DNL analyser's theory words (lib/ui/i18n/inlTheory.ts, inlTheory2.ts), English and Norwegian
// together, registered by components/Inl/Theory.tsx, which loads on the Theory panel's first opening. Its title and
// topic names, shown before, are in inlRail.ts.
import { registerI18nModules } from '../i18nCore';
import * as inlTheory from '../i18n/inlTheory';
import * as inlTheory2 from '../i18n/inlTheory2';
// T2: the theory figures' words.
import * as inlTheoryFig from '../i18n/inlTheoryFig';
import * as inlTheoryFig2 from '../i18n/inlTheoryFig2';
// K20b (BL475): the drift model's figure.
import * as inlTheoryFig3 from '../i18n/inlTheoryFig3';
// K20 (BL421): each Results figure's own paragraph.
import * as inlTheoryParts from '../i18n/inlTheoryParts';

registerI18nModules([inlTheory, inlTheory2, inlTheoryFig, inlTheoryFig2, inlTheoryFig3, inlTheoryParts]);
