// The serial monitor's words (S5a1): the shell, start screen, terminal and status line, English and Norwegian together.
import * as serial from '../i18n/serial';
import * as serialLoggers from '../i18n/serialLoggers';
import * as serialLogs from '../i18n/serialLogs';
import * as serialNote from '../i18n/serialNote';
import * as serialPorts from '../i18n/serialPorts';
import * as serialSend from '../i18n/serialSend';
import * as serialSession from '../i18n/serialSession';
import * as serialSelect from '../i18n/serialSelect';
import * as serialValues from '../i18n/serialValues';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([serial, serialPorts, serialSend, serialSelect, serialLoggers, serialValues, serialLogs, serialSession, serialNote]);
