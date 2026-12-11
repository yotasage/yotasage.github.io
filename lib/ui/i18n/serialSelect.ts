// The serial monitor's words for the terminal's selection (S5c1): its menu, copies, "Log this value" and the hidden
// lines' bars, in English; the Norwegian is serialSelectNb.ts, loaded only when Norwegian is chosen (D236, S5d4).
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
  'serialSelect.captureValue': 'Capture this value',
  'serialSelect.captureValueTitle': 'Make a capture that finds this value in every line like this one, step by step',
  'serialSelect.showHidden': 'Show these lines',
  'serialSelect.wait.copy': 'Copying lines',
  'serialSelect.copyLost': 'Copied {lines}; lines dropped by the scrollback limit before they were copied: {m}',
  'serialSelect.copyStopped': 'Copy stopped',
  'serialSelect.copyFailed': 'Could not copy: {message}',
};
