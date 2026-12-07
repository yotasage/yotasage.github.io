// The plotter's words for the edge counter and the busy note of a running job (O2b), English and Norwegian together:
// imported only by the dock's lazily loaded parts that show them (EdgeCounter.tsx, EdgeEstimates.tsx, JobBusy.tsx),
// so they stay out of the first load (P5c).
import { registerI18nModules } from '../i18nCore';
import * as plotterEdges from '../i18n/plotterEdges';

registerI18nModules([plotterEdges]);
