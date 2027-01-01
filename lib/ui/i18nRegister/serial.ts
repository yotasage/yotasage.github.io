// The serial monitor's words (S5a1 on): English at once, registered here; Norwegian (the `<stem>Nb.ts` files) loaded
// only when Norwegian is chosen (D236: serialPhone in S5d1, the rest in S5d4), as the plotter's and the INL & DNL
// analyser's; until it arrives the page reads English. The storage manager's words (serialFilesStore.ts) are registered
// by lib/logging/page/keptStore.ts with the Data tab, not here. With "module": "node16" our own files need the
// `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en as serialEn } from '../i18n/serial';
import { en as serialFilesEn } from '../i18n/serialFiles';
import { en as serialLoggersEn } from '../i18n/serialLoggers';
import { en as serialLogsEn } from '../i18n/serialLogs';
import { en as serialNoteEn } from '../i18n/serialNote';
import { en as serialPhoneEn } from '../i18n/serialPhone';
import { en as serialPortsEn } from '../i18n/serialPorts';
import { en as serialSelectEn } from '../i18n/serialSelect';
import { en as serialSendEn } from '../i18n/serialSend';
import { en as serialSessionEn } from '../i18n/serialSession';
import { en as serialValuesEn } from '../i18n/serialValues';
import type * as SerialNb from '../i18n/serialNb';
import type * as SerialFilesNb from '../i18n/serialFilesNb';
import type * as SerialLoggersNb from '../i18n/serialLoggersNb';
import type * as SerialLogsNb from '../i18n/serialLogsNb';
import type * as SerialNoteNb from '../i18n/serialNoteNb';
import type * as SerialPhoneNb from '../i18n/serialPhoneNb';
import type * as SerialPortsNb from '../i18n/serialPortsNb';
import type * as SerialSelectNb from '../i18n/serialSelectNb';
import type * as SerialSendNb from '../i18n/serialSendNb';
import type * as SerialSessionNb from '../i18n/serialSessionNb';
import type * as SerialValuesNb from '../i18n/serialValuesNb';

for (const en of [
  serialEn,
  serialFilesEn,
  serialLoggersEn,
  serialLogsEn,
  serialNoteEn,
  serialPhoneEn,
  serialPortsEn,
  serialSelectEn,
  serialSendEn,
  serialSessionEn,
  serialValuesEn,
]) {
  registerI18n(en, {});
}

registerI18nNbLoader(() =>
  Promise.all([
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialNb') as Promise<typeof SerialNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialFilesNb') as Promise<typeof SerialFilesNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialLoggersNb') as Promise<typeof SerialLoggersNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialLogsNb') as Promise<typeof SerialLogsNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialNoteNb') as Promise<typeof SerialNoteNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialPhoneNb') as Promise<typeof SerialPhoneNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialPortsNb') as Promise<typeof SerialPortsNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialSelectNb') as Promise<typeof SerialSelectNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialSendNb') as Promise<typeof SerialSendNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialSessionNb') as Promise<typeof SerialSessionNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/serialValuesNb') as Promise<typeof SerialValuesNb>,
  ]).then((mods) => mods.map((m) => m.nb as Readonly<Record<string, string>>)),
);
