// The Norwegian of serialSelect.ts, loaded only when Norwegian is chosen (S5d4, D236; lib/ui/i18nRegister/serial.ts).
import type { en } from './serialSelect';

export const nb: Record<keyof typeof en, string> = {
  'serialSelect.menu': 'Terminal',
  'serialSelect.copy': 'Kopier',
  'serialSelect.copyNoTimes': 'Kopier uten tidsstempler',
  'serialSelect.copyTimes': 'Kopier med tidsstempler',
  'serialSelect.copyEscapes': 'Kopier som escape-koder',
  'serialSelect.copyEscapesTitle': 'Kontrolltegn og ugyldige byte som \\r \\n \\xHH, slik sendefeltet leser dem',
  'serialSelect.selectAll': 'Merk alt',
  'serialSelect.logValue': 'Logg denne verdien',
  'serialSelect.logValueTitle': 'Registrer denne verdien fra hver linje som denne (en logger)',
  'serialSelect.showHidden': 'Vis disse linjene',
  'serialSelect.wait.copy': 'Kopierer linjer',
  'serialSelect.copyLost': 'Kopierte {n} linjer; {m} linjer ble fjernet av grensen for linjer som beholdes, før de ble kopiert',
  'serialSelect.copyStopped': 'Kopieringen ble stoppet',
  'serialSelect.copyFailed': 'Kunne ikke kopiere: {message}',
};
