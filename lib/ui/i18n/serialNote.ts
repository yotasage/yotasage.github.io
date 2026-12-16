// The serial monitor's status note at the top of the page (S5d2): what works, what is checked and how, and what is not
// done yet, in the site's own words, in English; the Norwegian is serialNoteNb.ts, loaded only when Norwegian is chosen
// (D236, S5d4). Update it when a step changes what it says.
export const en = {
  'serialNote.aria': 'About this tool',
  'serialNote.lead': 'New.',
  'serialNote.now':
    'Reads and logs serial ports through Web Serial (Edge, Chrome, Firefox 151+), with seven simulated devices to try it without one. Values are found by captures made of plain steps, for tiles, large meters and logs.',
  'serialNote.more': 'What is checked',
  'serialNote.less': 'Less',
  'serialNote.checked':
    'Checked by automated tests in Edge: a stand-in serial port plays the simulated devices through the whole page, every saved log is compared byte for byte with the lines that came in, each speed and memory limit is measured, captures made of steps are checked against the same steps done one by one, and the meter view, the port names of the examples and deleting several logs at once each have their own checks. Two hours of fast text with four loggers and an hour in a minimised window lost no line. A real board has not been through these tests yet, so before a log that matters, a short test run is a good idea.',
  'serialNote.limits':
    'Not yet: a logger running over an opened saved log (its preview already works there). The capture builder is in two places, the Capture tab and the Captures view, to see which works best. Later: live plots of the values and a hex view.',
};
