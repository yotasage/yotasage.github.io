// The serial monitor's words (S5a1): the shell, start screen, terminal and status line, English and Norwegian together.
import * as serial from '../i18n/serial';
import * as serialLoggers from '../i18n/serialLoggers';
import * as serialFiles from '../i18n/serialFiles';
import * as serialLogs from '../i18n/serialLogs';
import * as serialNote from '../i18n/serialNote';
import { en as serialPhoneEn } from '../i18n/serialPhone';
import type * as SerialPhoneNb from '../i18n/serialPhoneNb';
import * as serialPorts from '../i18n/serialPorts';
import * as serialSend from '../i18n/serialSend';
import * as serialSession from '../i18n/serialSession';
import * as serialSelect from '../i18n/serialSelect';
import * as serialValues from '../i18n/serialValues';
import { registerI18n, registerI18nModules, registerI18nNbLoader } from '../i18nCore';

registerI18nModules([serial, serialPorts, serialSend, serialSelect, serialLoggers, serialValues, serialLogs, serialSession, serialFiles, serialNote]);

// S5d1 (B-JS, D236): English at once, Norwegian only when it is chosen, as the plotter's and the INL & DNL analyser's
// (until it arrives the page reads English). The other serial word files follow once S5d2 has reviewed their Norwegian
// (notes-S5d1.md). With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
registerI18n(serialPhoneEn, {});
registerI18nNbLoader(() =>
  Promise.all([
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialPhoneNb') as Promise<typeof SerialPhoneNb>,
  ]).then((mods) => mods.map((m) => m.nb as Readonly<Record<string, string>>)),
);
