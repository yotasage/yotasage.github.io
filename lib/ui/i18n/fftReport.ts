// E2b: the words of the FFT tool's one-page measurement report (lib/fft/export/reportLayout.ts, reportPdf.ts,
// reportHtml.ts), English; the Norwegian is in ./fftReportNb.ts. Both are registered by
// lib/ui/i18nRegister/fftReport.ts, which only the report's chunk imports, so they stay out of the page's first load
// (B-JS). The report also prints the results model's words (lib/fft/export/reportModel.ts) and the tool's name
// (`fft.title`).
export const en = {
  'fft.report.title': 'Measurement report',
  'fft.report.exported': 'Exported',
  'fft.report.details': 'Details',
  'fft.report.moreRowsOne': '1 more row in the CSV and JSON files',
  'fft.report.moreRows': '{n} more rows in the CSV and JSON files',
  'fft.report.moreChecksOne': '1 more check in the CSV and JSON files',
  'fft.report.moreChecks': '{n} more checks in the CSV and JSON files',
  'fft.report.figure': 'The spectrum of {name}',
  // E2c-2: the Export dialog's report part (components/Fft/export/ExportReport.tsx).
  'fft.report.paper': 'Paper',
  'fft.report.paper.a4': 'A4',
  'fft.report.paper.letter': 'Letter',
  'fft.report.previewPdf': 'The report’s page as the PDF draws it',
  'fft.report.previewHtml': 'The report as the HTML file shows it',
  'fft.report.about': 'One page: the spectrum as the page shows it, in the Figure group’s line width and publication font, then the conditions, the figures of merit, the checks, the harmonics and the spurs.',
  'fft.report.aboutHtml': 'One file that fetches and runs nothing. Printed from a browser it keeps the PDF’s one page; on screen it has every row.',
  'fft.report.cut': 'To keep one page, {n} rows are left out of the PDF and of the HTML’s print; they are in the CSV and JSON files.',
  'fft.report.cutOne': 'To keep one page, 1 row is left out of the PDF and of the HTML’s print; it is in the CSV and JSON files.',
};
