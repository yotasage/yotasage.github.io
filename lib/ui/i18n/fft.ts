// The FFT tool's first words: the page's title and description, the Plotter's hand-over (`fft.received.*`) and the
// coherence badge. U6a-1 (P49) split the rest by area into fftCoh, fftWin, fftPlot, fftTables and fftTheory and moved
// the setup, data, checks and results words into those parts (lib/ui/i18nRegister/fft.ts registers them all).
export const en = {
  // FFT / Spectrum Analyzer namespace
  'fft.pageTitle': 'FFT & Spectrum Analyzer · yotasage',
  'fft.metaDescription':
    'Client-side FFT and spectrum analyzer for CSV, NumPy .npy, WAV, and SPICE .raw waveforms — SNDR, ENOB, SFDR, THD, SNR, Welch PSD, diagnostics, and publication-grade PNG/SVG/PDF/TikZ/Matplotlib exports.',
  'fft.title': 'FFT & Spectrum Analyzer',
  'fft.subtitle':
    'Analyze waveforms locally in your browser with convention-tagged ADC/RF figures of merit, coherent sampling checks, and publication-ready Matplotlib-style plots.',

  // U7 (D40): the title bar's tabs.
  'fft.ws.analyzer': 'Analyzer',
  'fft.ws.theory': 'Theory',
  'fft.lazy.loading': 'Loading…',

  'fft.received': 'From the Plotter: {trace}, {range} ({from} to {to}), {what}',
  'fft.received.view': 'X range in view',
  'fft.received.all': 'whole trace',
  'fft.received.ab': 'between cursors A and B',
  'fft.received.typed': 'chosen X range',
  'fft.received.none': 'all {samples} samples at {rate}',
  'fft.received.decimated': '{samples} samples at {rate}, decimated ×{factor} with an anti-alias filter from {n}',
  'fft.received.resampled': '{samples} samples at {rate}, resampled to a uniform grid from {n} unevenly spaced samples',
  'fft.received.resampledDecimated': '{samples} samples at {rate}, resampled to a uniform grid from {n} unevenly spaced samples, then decimated ×{factor} with an anti-alias filter',
  'fft.received.filled': '{n} missing samples held at the last value',
  'fft.received.bad': 'The data from the Plotter held numbers that are not finite and was not opened.',
  'fft.worker.lost': 'The analysis stopped unexpectedly. Files kept only by it are gone: open them again to analyse them.',
  'fft.received.columns': 'Columns: {names}.',
  'fft.received.pair': 'Differential pair: {p} − {n}, shown as Diff with the common-mode monitor.',
  'fft.received.mapped': '{n} of the traces had another time base and were mapped onto that of {first} over the range they share by linear interpolation.',
  'fft.received.mappedFiltered': '{n} of the traces had another time base and were mapped onto that of {first} over the range they share by linear interpolation, after an anti-alias low-pass filter where their rate was higher.',
  'fft.received.dropped': '{n} older datasets from the Plotter were removed to stay within the memory budget.',

  'fft.kpi.coherentOpen': 'Open Coherence in Record',

  'fft.kpi.coherent': 'Coherent',
  'fft.kpi.nonCoherent': 'Non-coherent',
  'fft.kpi.windowUsed': 'Window',
} as const;
