// U6a-1 (P49): the FFT tool's words for the Theory panel (components/Fft/TheoryPanel.tsx), `fft.theory.*`, registered in
// English when its chunk loads (lib/ui/i18nRegister/fftTheory.ts); U6a-2 moves the rest of the Theory's prose here. The
// drawer's frame (title, width, close) is in fftShell.ts.
export const en = {
  'fft.theory.subtitle': 'Exact definitions, window trade-offs, coherent sampling, and non-uniform resampling error bounds used by this analyzer.',
  'fft.theory.s1Title': '1. Unified Single-Sided Power Spectrum',
  'fft.theory.s1Body': 'Every figure of merit in this tool derives from a single Parseval-exact per-bin mean-square power spectrum P[k] computed in IEEE-754 double precision:',
  'fft.theory.s2Title': '2. Figures of Merit (IEEE Std 1241 / 1057)',
  'fft.theory.s2Body': 'All metrics display their active convention tag directly in the table and in every export so results are unambiguous across CAD tools and lab reports.',
  'fft.theory.s3Title': '3. Window Functions & Leakage Trade-Offs',
  'fft.theory.s3Body': 'When coherent sampling holds (integer cycles inside the record), the Rectangular window gives exact bin alignment with ENBW = 1 bin. Otherwise, a low-sidelobe window such as 4-term Blackman-Harris suppresses spectral leakage below −92 dB at the cost of a wider main lobe.',
  'fft.theory.s3Tab': 'The analyzer\'s Window tab draws the window in use, its frequency response with the tone\'s DFT bins on it (with a coherent tone every bin beyond the main lobe falls on a null) and these figures at the record\'s length.',
  'fft.theory.s4Title': '4. Non-Uniform SPICE Grids & Resampling Bounds',
  'fft.theory.s4Body': 'Transient circuit simulators output variable-timestep grids. The analyzer classifies the time column automatically and resamples onto a uniform grid using either linear interpolation or natural cubic splines, reporting the worst-case interpolation error bound in dB below the signal.',
  'fft.theory.refsTitle': 'References',
} as const;
