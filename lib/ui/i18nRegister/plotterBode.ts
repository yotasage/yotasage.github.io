// The plotter's words for the Bode margins (N6), English and Norwegian together: imported only by the lazily loaded
// measurement chips (components/Plotter/MeasureChips.tsx) and the dock's Margins readout (BodeMargins.tsx), so they
// stay out of the first load (P5c).
import { registerI18nModules } from '../i18nCore';
import * as plotterBode from '../i18n/plotterBode';

registerI18nModules([plotterBode]);
