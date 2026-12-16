// The FFT & Spectrum Analyzer's status note in the title bar (R1a, after the serial monitor's S5d2): what the tool does,
// in the site's own words, in English, on the first load; the Norwegian is fftNoteNb.ts, loaded only when Norwegian is
// chosen (lib/ui/i18nRegister/fft.ts). What is checked and what is not done yet are fftNoteMore.ts, loaded with the
// popover at the first press. Update them when a step changes what they say (N1–N10, the shared studio layout, BL347).
export const en = {
  'fft.note.aria': 'About this tool',
  'fft.note.lead': 'New.',
  'fft.note.now': 'Spectra and the SNR, SINAD, THD, SFDR and ENOB of a capture, worked out in your browser; no file is uploaded.',
  'fft.note.more': 'What is checked',
};
