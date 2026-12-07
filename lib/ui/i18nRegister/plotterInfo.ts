// The plotter's words for the dataset info dialog (O1c), English and Norwegian together: imported only by the lazily
// loaded Data tab (components/Plotter/DataSidebarPanel.tsx) and the dialog, so they stay out of the first load (P5).
import { registerI18nModules } from '../i18nCore';
import * as plotterInfo from '../i18n/plotterInfo';

registerI18nModules([plotterInfo]);
