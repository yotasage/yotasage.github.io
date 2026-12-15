import * as bench from '../i18n/bench';
import * as benchDeck from '../i18n/benchDeck';
import * as benchDiag from '../i18n/benchDiag';
import * as benchView from '../i18n/benchView';
import * as benchWarn from '../i18n/benchWarn';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([bench, benchDeck, benchDiag, benchView, benchWarn]);
