// The serial monitor's words for the rows of the Captures section (V2b, D570–D575): a capture's values with their
// latest reading, "Used by" with its links, the pin and the delete question. Registered when the rows' part
// (components/Serial/CaptureRows.tsx) loads, not with the page's words in serial.ts; the Norwegian is
// serialCapsListNb.ts, loaded only when Norwegian is chosen (D236).
export const en = {
  'serialCaps.pairs': 'label=value pairs: {labels}',
  'serialCaps.openTitle': 'Edit the capture {name}',
  'serialCaps.values': 'Values of {name}',
  'serialCaps.readingTitle': 'The latest reading on {port}',
  'serialCaps.noReadingTitle': 'No reading: no tile or logger on {port} uses {name}',
  'serialCaps.noPort': 'No port shown',
  'serialCaps.usedBy': 'Used by:',
  'serialCaps.unused': 'Not used yet',
  'serialCaps.tile': 'tile {name} ({port})',
  'serialCaps.logger': 'logger {name}',
  'serialCaps.tileTitle': 'Show the tile {name} in the Inspector',
  'serialCaps.loggerTitle': 'Open the logger {name}',
  'serialCaps.pin': 'Make a tile of {name} on {port}',
  'serialCaps.unpin': 'Take the tile of {name} on {port} off the values strip',
  'serialCaps.undo.pin': 'Pinned {name}',
  'serialCaps.undo.unpin': 'Took {name} off the values strip',
  'serialCaps.delete': 'Delete the capture {name}',
  'serialCaps.ask.title': 'Delete the capture {name}?',
  'serialCaps.ask.users': '{users} use its values.',
  'serialCaps.ask.tiles': 'The tiles go with it.',
  'serialCaps.ask.loggers': 'The loggers stop picking its values; a logger that picks nothing else says “Not started” until it picks another value.',
  'serialCaps.ask.undo': 'Undo (Ctrl+Z) brings everything back.',
  'serialCaps.ask.cancel': 'Keep it',
  'serialCaps.ask.go': 'Delete',
  'serialCaps.undo.delete': 'Deleted the capture {name}',
  'serialCaps.and': ' and ',
};
