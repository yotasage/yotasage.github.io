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
  'fft.report.paper': 'Papir',
  'fft.report.paper.a4': 'A4',
  'fft.report.paper.letter': 'Letter',
  'fft.report.previewPdf': 'Rapportens side slik PDF-en tegner den',
  'fft.report.previewHtml': 'Rapporten slik HTML-filen viser den',
  'fft.report.about': 'Én side: spekteret slik siden viser det, med Figur-gruppens linjebredde og publiseringsskrift, deretter betingelsene, nøkkeltallene, meldingene, de harmoniske og spurene.',
  'fft.report.aboutHtml': 'Én fil som verken henter eller kjører noe. Skrevet ut fra en nettleser holder den PDF-ens ene side; på skjermen har den alle radene.',
  'fft.report.cut': 'For å holde én side er {n} rader utelatt fra PDF-en og fra HTML-ens utskrift; de står i CSV- og JSON-filene.',
  'fft.report.cutOne': 'For å holde én side er 1 rad utelatt fra PDF-en og fra HTML-ens utskrift; den står i CSV- og JSON-filene.',
};
