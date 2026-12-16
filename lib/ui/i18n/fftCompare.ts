// U6a-1 (P49, P19): the FFT tool's words for the dock's Compare tab (components/Fft/CompareDock.tsx), `fft.compare.*`
// with its table's headers, registered in English when its chunk loads (lib/ui/i18nRegister/fftCompare.ts).
export const en = {
  'fft.compare.overlay': 'Show on the plot',
  'fft.compare.overlayTip': "Draws the shown datasets' spectra over the analysed one on the Spectrum view",
  'fft.compare.onSpectrum': 'The overlays are drawn on the Spectrum view.',
  'fft.compare.caption': 'Datasets: the analysed one with its setup, each other one with its own defaults',
  'fft.compare.show': 'Show {name} on the plot',
  'fft.compare.analysed': 'analysed',
  'fft.compare.pending': 'Analysing for Compare: {count} left…',
  'fft.compare.rowPending': 'Analysing…',
  'fft.compare.empty': 'Open another dataset in the Datasets section to compare it here.',
  'fft.compare.removeWhere': 'Datasets are opened and removed in the Datasets section (Data & Setup).',
  'fft.compare.export': 'Export…',
  'fft.compare.exportTip': 'Opens Export at the comparison as CSV or LaTeX',
  // U6a-1 (P19): the Compare table's headers (also the phone's stacked rows).
  'fft.compare.dataset': 'Dataset',
  'fft.compare.window': 'Window',
  'fft.compare.checks': 'Checks',
} as const;
