// U1c-1: the Norwegian words of fftShell.ts (loaded only when Norwegian is chosen).
import type { en } from './fftShell';

export const nb: Record<keyof typeof en, string> = {
  'fft.shell.left': 'Data og oppsett',
  'fft.shell.right': 'Resultater',
  'fft.shell.dock': 'Harmoniske og spuriøse',
  'fft.shell.toolbar': 'Verktøylinje for plottet',
  'fft.shell.status': 'Status',
  'fft.shell.showLeft': 'Vis Data og oppsett',
  'fft.shell.hideLeft': 'Skjul Data og oppsett',
  'fft.shell.showRight': 'Vis Resultater',
  'fft.shell.hideRight': 'Skjul Resultater',
  'fft.shell.showDock': 'Vis harmoniske og spuriøse',
  'fft.shell.hideDock': 'Skjul harmoniske og spuriøse',
  'fft.shell.splitLeft': 'Endre bredden på Data og oppsett (piltastene; Enter skjuler eller viser)',
  'fft.shell.splitRight': 'Endre bredden på Resultater (piltastene; Enter skjuler eller viser)',
  'fft.shell.splitDock': 'Endre høyden på feltet med harmoniske og spuriøse (piltastene; Enter skjuler eller viser)',
  'fft.shell.analysing': 'Analyserer…',
  'fft.shell.coherent': 'koherent M = {m}',
  'fft.shell.nonCoherent': 'ikke koherent, {c} perioder',
  'fft.shell.pending': 'Lagrer…',
  'fft.shell.saved': 'Lagret i denne nettleseren',
  'fft.shell.failed': 'Ikke lagret',
  'fft.shell.exports': 'Lagre figuren',
};
