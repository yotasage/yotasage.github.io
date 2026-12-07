// The plotter's words for Fit Y and a trace's sampling rate (O1a), English and Norwegian together: asked for by
// components/Plotter/useFitY.ts right after the first render (the Fit Y menu, the key table's names and the notice show
// them only later) and imported by the Stats tab's rate (TraceRate.tsx) and the dataset info dialog, so they stay out
// of the first load (P5c).
import { registerI18nModules } from '../i18nCore';
import * as plotterFit from '../i18n/plotterFit';

registerI18nModules([plotterFit]);
