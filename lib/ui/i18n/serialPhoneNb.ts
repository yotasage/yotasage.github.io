// The serial monitor's phone-layout words in Norwegian (S5d1): loaded only when Norwegian is chosen (D236), by
// lib/ui/i18nRegister/serial.ts's registerI18nNbLoader.
import type { en } from './serialPhone';

export const nb: Record<keyof typeof en, string> = {
  'serialPhone.nav': 'Paneler',
  'serialPhone.ports': 'Porter',
  'serialPhone.loggers': 'Loggere',
  'serialPhone.inspector': 'Inspektør',
  'serialPhone.portsTitle': 'Porter',
  'serialPhone.loggersTitle': 'Loggere og loggfiler',
  'serialPhone.rightTitle': 'Inspektør',
  'serialPhone.noInspector': 'Inspektøren viser en port, en logger, en flis, fargereglene eller en makro: åpne en port eller et eksempel først',
  'serialPhone.full': 'Full høyde',
  'serialPhone.half': 'Halv høyde',
  'serialPhone.close': 'Lukk',
  'serialPhone.handle': 'Dra opp for full høyde, ned for å gjøre det mindre eller lukke det',
  'serialPhone.loading': 'Laster …',
  'serialPhone.loading.editor': 'Laster loggeredigeringen …',
  'serialPhone.loading.tile': 'Laster innstillingene for flisen …',
  'serialPhone.loading.capture': 'Laster fangstbyggeren …',
  'serialPhone.loading.port': 'Laster portinnstillingene …',
  'serialPhone.loading.rules': 'Laster fargereglene …',
  'serialPhone.loading.macro': 'Laster makroredigeringen …',
  'serialPhone.loading.view': 'Laster visningen …',
  'serialPhone.noSerial': 'Denne nettleseren har ikke Web Serial og kan ikke åpne en port. Edge, Chrome og Opera på en datamaskin har det, og Firefox fra versjon 151; Safari og nettlesere på telefoner har det ikke. Eksemplene virker her slik de gjør der.',
  'serialPhone.noSerialShort': 'Ingen Web Serial i denne nettleseren: prøv et eksempel',
};
