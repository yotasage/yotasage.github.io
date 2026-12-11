// U6a-1: the Norwegian words of fftCompare.ts (loaded only when Norwegian is chosen).
import type { en } from './fftCompare';

export const nb: Record<keyof typeof en, string> = {
  'fft.compare.overlay': 'Vis i plottet',
  'fft.compare.overlayTip': 'Tegner spektrene til de viste datasettene over det analyserte i spektervisningen',
  'fft.compare.onSpectrum': 'Overleggene tegnes i spektervisningen.',
  'fft.compare.caption': 'Datasett: det analyserte med sitt oppsett, hvert av de andre med sine egne standardverdier',
  'fft.compare.show': 'Vis {name} i plottet',
  'fft.compare.analysed': 'analysert',
  'fft.compare.pending': 'Analyserer for sammenligning: {count} igjen…',
  'fft.compare.rowPending': 'Analyserer…',
  'fft.compare.empty': 'Åpne et annet datasett i Datasett-delen for å sammenligne det her.',
  'fft.compare.removeWhere': 'Datasett åpnes og fjernes i Datasett-delen (Data og oppsett).',
  'fft.compare.export': 'Eksporter…',
  'fft.compare.exportTip': 'Åpner Eksporter med sammenligningen som CSV eller LaTeX',
  // U6a-1 (P19): the Compare table's headers (also the phone's stacked rows).
  'fft.compare.dataset': 'Datasett',
  'fft.compare.window': 'Vindu',
  'fft.compare.checks': 'Diagnostikk',
};
