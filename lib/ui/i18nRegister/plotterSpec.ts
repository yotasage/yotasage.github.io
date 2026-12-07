// The plotter's words for Spectrogram mode and the harmonic table (N7b), English and Norwegian together: imported only
// by their lazily loaded parts (SpecControls.tsx, SpecStage.tsx, SpecDock.tsx, HarmonicTable.tsx), so they stay out
// of the first load (P5c).
import { registerI18nModules } from '../i18nCore';
import * as plotterSpec from '../i18n/plotterSpec';

registerI18nModules([plotterSpec]);
