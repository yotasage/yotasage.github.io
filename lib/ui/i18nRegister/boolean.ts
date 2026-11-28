import * as mod1 from '../i18n/boolean';
import * as mod2 from '../i18n/booleanCatalog';
import * as mod3 from '../i18n/booleanCompare';
import * as mod4 from '../i18n/booleanExamples';
import * as mod5 from '../i18n/booleanGuide';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([mod1, mod2, mod3, mod4, mod5]);
