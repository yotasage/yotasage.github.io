// E2b: the Norwegian words of ./fftReport.ts (the measurement report), registered with the English by
// lib/ui/i18nRegister/fftReport.ts.
import type { en } from './fftReport';

export const nb: Record<keyof typeof en, string> = {
  'fft.report.title': 'Målerapport',
  'fft.report.exported': 'Eksportert',
  'fft.report.details': 'Detaljer',
  'fft.report.moreRowsOne': '1 rad til i CSV- og JSON-filene',
  'fft.report.moreRows': '{n} rader til i CSV- og JSON-filene',
  'fft.report.moreChecksOne': '1 melding til i CSV- og JSON-filene',
  'fft.report.moreChecks': '{n} meldinger til i CSV- og JSON-filene',
  'fft.report.figure': 'Spekteret til {name}',
};
