// The plotter's words for the eye's unit interval (O2c), English and Norwegian together: imported only by the eye's
// lazily loaded parts (EyeUiStage.tsx, EyeUiControls.tsx, EyeResults.tsx), so they stay out of the first load (P5c).
import { registerI18nModules } from '../i18nCore';
import * as plotterEye from '../i18n/plotterEye';

registerI18nModules([plotterEye]);
