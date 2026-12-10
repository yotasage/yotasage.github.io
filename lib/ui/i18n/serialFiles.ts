// The serial monitor's words for files and links (S5d3): settings in a link (copy, too long, the review's name) and
// opening a saved log as a read-only tab, in English; the Norwegian is serialFilesNb.ts, loaded only when Norwegian is
// chosen (D236, S5d4). The storage manager's words are in serialFilesStore.ts (loaded with the Data tab).
export const en = {
  'serialFiles.link.copy': 'Copy settings link',
  'serialFiles.link.copyTitle': 'A link to this page with the shown port’s example or port profile, its loggers, macros and filters, and the colour rules and tiles (never the lines received or what you typed)',
  'serialFiles.link.copied': 'Settings link copied ({n} characters)',
  'serialFiles.link.shown': 'Settings link ({n} characters): copy it from the address bar',
  'serialFiles.link.tooLong': 'The setup is too long for a link: {n} characters, at most {max}. Save a session file instead.',
  'serialFiles.link.name': 'settings link',
  'serialFiles.link.err.too-long': 'The settings link is too long ({n} characters, at most {max}); nothing was opened.',
  'serialFiles.link.err.corrupt': 'The settings link is damaged; nothing was opened.',
  'serialFiles.link.err.too-large': 'The settings link holds too much; nothing was opened.',
  'serialFiles.link.err.newer': 'The settings link was made by a newer version of this page; nothing was opened.',
  'serialFiles.link.err.unsupported': 'This browser cannot read compressed settings links; nothing was opened.',
  'serialFiles.open': 'Open a saved log…',
  'serialFiles.openTitle': 'Open a .txt, .log, .csv or .jsonl log from disk as a read-only tab, with the times the file has',
  'serialFiles.opened': 'Opened {name}: {lines} with their times',
  'serialFiles.openedNoTimes': 'Opened {name}: {lines} (the file has no times)',
  'serialFiles.cut': 'Opened {name}: the newest {n} lines are kept (the scrollback holds {max})',
  'serialFiles.failed': 'Could not open {name}: {message}',
  'serialFiles.empty': '{name} is empty',
  'serialFiles.readOnly': 'Saved log · read-only',
  'serialFiles.noSend': 'A saved log is read-only: nothing is sent from this tab. Open a port or an example to send.',
  'serialFiles.noSendShort': 'Read-only saved log: nothing is sent',
  'serialFiles.startHint': 'A .txt, .log, .csv or .jsonl log, read on this device into a read-only tab.',
  'serialFiles.wait': 'Reading {name}',
};
