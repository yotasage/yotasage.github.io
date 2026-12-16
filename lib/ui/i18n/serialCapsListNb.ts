// The Norwegian of serialCapsList.ts (V2b): loaded only when Norwegian is chosen (D236), by the registration of the
// Captures section's rows (components/Serial/CaptureRows.tsx, lib/ui/i18nRegister/serialCapsList.ts).
import type { en } from './serialCapsList';

export const nb: Record<keyof typeof en, string> = {
  'serialCaps.pairs': 'etikett=verdi-par: {labels}',
  'serialCaps.openTitle': 'Rediger fangsten {name}',
  'serialCaps.values': 'Verdiene til {name}',
  'serialCaps.readingTitle': 'Siste avlesning på {port}',
  'serialCaps.noReadingTitle': 'Ingen avlesning: ingen flis eller logger på {port} bruker {name}',
  'serialCaps.noPort': 'Ingen port vises',
  'serialCaps.usedBy': 'Brukt av:',
  'serialCaps.unused': 'Ikke brukt ennå',
  'serialCaps.tile': 'flisen {name} ({port})',
  'serialCaps.logger': 'loggeren {name}',
  'serialCaps.tileTitle': 'Vis flisen {name} i Inspektøren',
  'serialCaps.loggerTitle': 'Åpne loggeren {name}',
  'serialCaps.pin': 'Lag en flis av {name} på {port}',
  'serialCaps.unpin': 'Ta flisen for {name} på {port} av verdistripen',
  'serialCaps.undo.pin': 'Festet {name}',
  'serialCaps.undo.unpin': 'Tok {name} av verdistripen',
  'serialCaps.delete': 'Slett fangsten {name}',
  'serialCaps.ask.title': 'Slette fangsten {name}?',
  'serialCaps.ask.users': '{users} bruker verdiene.',
  'serialCaps.ask.tiles': 'Flisene forsvinner med den.',
  'serialCaps.ask.loggers': 'Loggerne slutter å velge verdiene; en logger som ikke velger noe annet, sier «Ikke startet» til den velger en annen verdi.',
  'serialCaps.ask.undo': 'Angre (Ctrl+Z) henter alt tilbake.',
  'serialCaps.ask.cancel': 'Behold den',
  'serialCaps.ask.go': 'Slett',
  'serialCaps.undo.delete': 'Slettet fangsten {name}',
  'serialCaps.and': ' og ',
};
