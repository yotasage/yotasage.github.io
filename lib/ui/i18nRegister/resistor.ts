import * as resistor from '../i18n/resistor';
import * as resistorCombos from '../i18n/resistorCombos';
import * as resistorDesign from '../i18n/resistorDesign';
import * as resistorRef from '../i18n/resistorRef';
import * as resistorShell from '../i18n/resistorShell';
import * as resistorTheory from '../i18n/resistorTheory';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([resistorShell, resistor, resistorCombos, resistorDesign, resistorRef, resistorTheory]);
