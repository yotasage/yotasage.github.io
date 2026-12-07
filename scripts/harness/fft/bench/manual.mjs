// The steps a person takes in programs that are not installed here (research.md §6): TI's HSDC Pro, ADI's
// VisualAnalog and the R&S RTB2004's own FFT. Counted from general knowledge, not checked: no manual was fetched and
// none of them was run, so the menu names and counts may be off by a step or two. Never timed. Each step is
// [actions, what], counted as session.mjs counts the tool's (a click, key, typed entry, a file double-click each one).
// A task a program cannot do on this fixture is `na` with the reason.

const SRC = 'counted from general knowledge, not checked (not installed, no manual fetched)';

export const MANUAL = {
  'T1/TI HSDC Pro': {
    source: SRC,
    steps: [
      [2, 'Select ADC list: open, choose a 16-bit device (or the generic "ADC data analysis" entry)'],
      [2, 'File > Load ADC data from file'],
      [1, 'double-click the codes file (a plain one-column CSV may first need its format matched)'],
      [2, 'ADC Output Data Rate: click, type 10M'],
      [2, 'Analysis Window: open, choose Blackman-Harris (the capture is not coherent)'],
      [1, 'Single Tone FFT tab: SNR, SFDR, THD, SINAD, ENOB shown'],
      [2, 'Number of harmonics: open, choose 5 (H2–H6)'],
      [3, 'File > Save FFT as image, file name + Enter (a raster image)'],
    ],
    missing: 'no vector PDF sized for a 3.5 in column with 8 pt text; ENOB without the full-scale correction unless set',
  },
  'T1/ADI VisualAnalog': {
    source: SRC,
    steps: [
      [3, 'New canvas from the ADC Analysis template (File > New, the template, OK)'],
      [2, 'the Input Formatter block: open its settings, set 16 bits, two\'s complement'],
      [2, 'Data source: Import from file, double-click the codes file'],
      [2, 'Encode Clock: click, type 10 MHz'],
      [2, 'FFT Analysis block settings: Window, choose Blackman-Harris'],
      [1, 'Run (the FFT and its table: SNR, SINAD, SFDR, THD, ENOB)'],
      [3, 'right-click the graph > Save image, file name + Enter (a raster image)'],
    ],
    missing: 'no vector PDF sized for a 3.5 in column with 8 pt text',
  },
  'T2/RTB2004 FFT': {
    source: SRC,
    na: 'the scope\'s FFT runs on its own acquisition and cannot open the WAV; counted for the same signal live',
    steps: [
      [1, 'FFT key'],
      [2, 'Span: key, type 200 kHz'],
      [2, 'Centre: key, type 100 kHz'],
      [2, 'RBW: key, choose the smallest'],
      [2, 'Window: open, choose Flat top (levels)'],
      [3, 'Cursor key, Peak search, read the spur'],
      [2, 'Span back to 500 kHz to see the spur above 100 kHz'],
    ],
    missing: 'no noise density in nV/√Hz and no integrated noise (levels per bin in dBV or dBm only); the record is the scope\'s FFT length, not 10 M samples',
  },
  'T3/TI HSDC Pro, ADI VisualAnalog, RTB2004': {
    source: 'n/a',
    na: 'the ADC programs read their own boards\' captures at the device\'s rate, not a 1.25 GS/s scope record; the RTB2004\'s FFT has no SNR readout and no coherent setup',
    steps: [],
    missing: 'the task itself',
  },
  'T4/RTB2004 FFT': {
    source: SRC,
    na: 'the scope cannot open the plotter\'s CSV captures; counted for the same signal live, before and after the change',
    steps: [
      [1, 'FFT key'],
      [2, 'Span and centre around the spur (two keys and entries, counted as two)'],
      [3, 'Cursor key, Peak search, Next peak to the spur; read its level'],
      [1, 'Run/Stop after the change'],
      [1, 'read the spur again at the same cursor'],
    ],
    missing: 'no overlay of the two spectra (one live FFT); the difference worked out by hand',
  },
};

export const manualCount = (key) => MANUAL[key].steps.reduce((a, [n]) => a + n, 0);
