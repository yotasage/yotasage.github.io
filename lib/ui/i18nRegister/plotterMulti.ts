// The plotter's words for several traces in Histogram and Eye (N5), English and Norwegian together: imported only by
// lazily loaded parts (FigureMode.tsx, HistStatsTable.tsx, EyeLanesDock.tsx, EyeLanesStage.tsx), so they stay out of the first load (P5c).
import { registerI18nModules } from '../i18nCore';
import * as plotterMulti from '../i18n/plotterMulti';

registerI18nModules([plotterMulti]);
