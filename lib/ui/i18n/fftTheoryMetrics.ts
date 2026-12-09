// U6a-2 (P41): each metric's description in the Theory panel (components/Fft/TheoryPanel.tsx), `fft.theory.d.<id>`,
// registered in English with the panel's chunk (lib/ui/i18nRegister/fftTheory.ts). The English is exactly the engine's
// `description` (lib/fft/metrics/metricsList.ts), which the exports keep; lib/fft/resultsWords.test.ts checks it.
export const en = {
  'fft.theory.d.M-FUND': 'Fundamental frequency (IEEE 1057 4-parameter sine fit, or the integer bin of a coherent tone) and the power summed over the bins its exact window response needs.',
  'fft.theory.d.M-CYCLES': 'Number of fundamental periods captured in the N-sample record and prime/coprime coherence status.',
  'fft.theory.d.M-SNDR': 'Signal-to-Noise-and-Distortion ratio over all active band bins excluding DC and fundamental.',
  'fft.theory.d.M-ENOB': 'Effective Number of Bits derived from SNDR, optionally corrected for input drive below full scale.',
  'fft.theory.d.M-SNR': 'Signal-to-Noise Ratio excluding DC, fundamental, and (by default) harmonic bins H2–Hn.',
  'fft.theory.d.M-THDN': 'Total Harmonic Distortion plus Noise relative to the fundamental tone.',
  'fft.theory.d.M-THD': 'Total Harmonic Distortion summed across folded harmonics H2 through Hn inside the active band.',
  'fft.theory.d.M-HD2': '2nd and 3rd harmonic distortion levels relative to the fundamental (including Nyquist folding).',
  'fft.theory.d.M-SFDR': 'Spurious-Free Dynamic Range from fundamental to the largest spur (harmonic or non-harmonic).',
  'fft.theory.d.M-SFDR-NH': 'Dynamic range to the strongest non-harmonic spur outside DC, signal, and H2–Hn.',
  'fft.theory.d.M-NF': 'Linear mean of noise-bin power converted to dB (avoids the ~2.5 dB chi-square log-average bias).',
  'fft.theory.d.M-NINT': 'Total integrated RMS noise over the active frequency band, divided by input gain G.',
  'fft.theory.d.M-JIT': 'Upper-bound RMS aperture/clock jitter assuming 100% of measured noise originated from jitter.',
  'fft.theory.d.M-STAT': 'Record mean (DC offset), peak-to-peak swing, AC RMS, and clipped sample fraction.',
  'fft.theory.d.M-IMD': 'Worst 3rd-order and 2nd-order intermodulation products relative to the weaker fundamental tone.',
  'fft.theory.d.M-IP3': 'Output and input third-order intercept points computed from tone power and worst IM3 product.',
  'fft.theory.d.M-ILV': 'Strongest offset or gain/timing-skew interleaving image spur across M channels.',
  'fft.theory.d.M-FOMW': 'Energy per conversion step (Walden Figure of Merit). Lower is better.',
  'fft.theory.d.M-FOMS': 'Schreier Figure of Merit combining SNDR, signal bandwidth, and power dissipation. Higher is better.',
} as const;
