// The serial monitor's words for the terminal's selection (S5c1): its menu, copies, "Log this value" and the hidden
// lines' bars, English and Norwegian together (S5d reviews the Norwegian).
export const en = {
  'serialSelect.menu': 'Terminal',
  'serialSelect.copy': 'Copy',
  'serialSelect.copyNoTimes': 'Copy without times',
  'serialSelect.copyTimes': 'Copy with times',
  'serialSelect.copyEscapes': 'Copy as escapes',
  'serialSelect.copyEscapesTitle': 'Control characters and bad bytes as \\r \\n \\xHH, as the send bar reads them',
  'serialSelect.selectAll': 'Select all',
  'serialSelect.logValue': 'Log this value',
  'serialSelect.logValueTitle': 'Record this value from every line like this one (a logger)',
  'serialSelect.showHidden': 'Show these lines',
  'serialSelect.wait.copy': 'Copying lines',
  'serialSelect.copyLost': 'Copied {n} lines; {m} lines were dropped by the scrollback limit before they were copied',
  'serialSelect.copyStopped': 'Copy stopped',
  'serialSelect.copyFailed': 'Could not copy: {message}',
};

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
