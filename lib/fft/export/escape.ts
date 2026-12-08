// Escaping for the FFT tool's text exports (U2a-3b: moved from lib/fft/plot/exporters.ts, whose figure writers the
// plotter's exporters replaced): XML, LaTeX (the results' table), CSV cells against formula injection, and Python
// string literals.

export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function escapeLatex(text: string): string {
  return text
    .replaceAll('\\', '\\textbackslash{}')
    .replaceAll('{', '\\{')
    .replaceAll('}', '\\}')
    .replaceAll('$', '\\$')
    .replaceAll('%', '\\%')
    .replaceAll('&', '\\&')
    .replaceAll('#', '\\#')
    .replaceAll('_', '\\_')
    .replaceAll('^', '\\textasciicircum{}')
    .replaceAll('~', '\\textasciitilde{}')
    // Symbols the plot texts use that pdflatex has no Unicode mapping for
    .replaceAll('−', '-')
    .replaceAll('δ', '$\\delta$')
    .replaceAll('±', '$\\pm$')
    .replaceAll('·', '$\\cdot$')
    .replaceAll('Ω', '$\\Omega$')
    .replaceAll('√', '$\\surd$')
    .replaceAll('µ', '$\\mu$')
    .replaceAll('μ', '$\\mu$')
    .replaceAll('₀', '$_0$');
}

/** Guard CSV text cells against spreadsheet formula injection (=, +, -, @, tab, CR). */
export function sanitizeCsvCell(value: string): string {
  const cleaned = value.replace(/\r?\n/g, ' ');
  const prefixed = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",]/.test(prefixed)) {
    return `"${prefixed.replaceAll('"', '""')}"`;
  }
  return prefixed;
}

/** Safe Python string literal using JSON.stringify + ASCII control stripping. */
export function pyStringLiteral(value: string): string {
  const safe = value.replace(/[\u0000-\u001f\u007f]/g, ' ');
  return JSON.stringify(safe);
}
