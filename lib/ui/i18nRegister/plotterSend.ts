// The plotter's words for Send to FFT (O1b), English and Norwegian together: imported by the Advanced dialog's chunk and asked
// for by useSendFft.ts right after the first render, so they stay out of the first load (P5c). The File menu's item
// shows them only once the menu is opened.
import { registerI18nModules } from '../i18nCore';
import * as plotterSend from '../i18n/plotterSend';

registerI18nModules([plotterSend]);
