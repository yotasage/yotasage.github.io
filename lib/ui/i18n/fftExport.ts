// E1a (P17, D24): the FFT figure's conditions caption (lib/fft/export/caption.ts), English and Norwegian together as
// the plotter's Export words (./plotterExport.ts). Registered by lib/ui/i18nRegister/fftExport.ts, which only the
// Export dialog's chunk imports (E1d-1), so they stay out of the page's first load (B-JS).
export const en = {
  'fft.cond.windowEnbw': '{line}, ENBW {bins} bins ({hz})',
  'fft.cond.windowEnbwOne': '{line}, ENBW 1 bin ({hz})',
  'fft.cap.yTone': 'Levels on the amplitude scale: a tone’s peak bin reads its level',
  'fft.cap.yNoise': 'Levels as power per bin on the noise scale (ENBW corrected)',
  'fft.cap.yDensity': 'Noise density (ENBW corrected)',
  'fft.cap.compare': 'Compared with {names}',
  'fft.cap.sep': '; ',
  'fft.cap.end': '.',
};

export const nb: Record<keyof typeof en, string> = {
  'fft.cond.windowEnbw': '{line}, ENBW {bins} bins ({hz})',
  'fft.cond.windowEnbwOne': '{line}, ENBW 1 bin ({hz})',
  'fft.cap.yTone': 'Nivåer på amplitudeskalaen: toppbinnen til en tone viser nivået',
  'fft.cap.yNoise': 'Nivåer som effekt per bin på støyskalaen (ENBW-korrigert)',
  'fft.cap.yDensity': 'Støytetthet (ENBW-korrigert)',
  'fft.cap.compare': 'Sammenlignet med {names}',
  'fft.cap.sep': '; ',
  'fft.cap.end': '.',
};
