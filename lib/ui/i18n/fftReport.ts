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
};
