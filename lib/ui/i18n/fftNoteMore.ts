// The FFT status note's opened part (R1a): how the tool is checked and what is not done yet, in English and Norwegian,
// registered by lib/ui/i18nRegister/fftNoteMore.ts when the popover's chunk loads at the first press (B-JS), so neither
// is in the page's first load. The line and the toggle are fftNote.ts.
export const en = {
  'fft.note.checked':
    'The numbers are checked against numpy, scipy and MATLAB on generated test signals and real captures. Every export and the one-page report are checked to show the same numbers as the page. The page itself is tested in the browser in English and Norwegian, on a phone and with the keyboard alone.',
  'fft.note.limits':
    'Still to come: more analyses (decimation, I/Q input, averaging modes, an ADC swept across files, phase noise) and the studio layout shared with the INL & DNL analyser. With the caption on at the narrowest figure size, one harmonic may be left without its label.',
};
