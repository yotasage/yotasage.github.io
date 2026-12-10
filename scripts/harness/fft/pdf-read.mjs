// E1c: a PDF as pdf.js reads it (an independent reader: the repo's own pdfjs-dist, its legacy build in Node), for the
// check group `exp` (check-exp.mjs). Copied from the plotter harness's ui-presets.mjs `readPdf` (not exported there; the
// FFT harness keeps its own copies, as it does ui-lib.mjs), with each text item's string and font kept: page size in
// points, every text item's string and size in points (the glyphs' height from its transform, which includes the content's
// `cm`; `hScale` is a `Tz` squeeze: the width over the height, 1 unsqueezed), and the
// fonts the text uses with whether their file is embedded.

/**
 * @param {Uint8Array} bytes the PDF
 * @returns {Promise<{ w: number, h: number, items: Array<{ str: string, size: number, hScale: number, font: string, x: number, y: number, width: number, dx: number, dy: number }>, text: string, fonts: Array<{ id: string, name: string, embedded: boolean }> }>}
 */
export async function readPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0, isEvalSupported: false, fontExtraProperties: true });
  const doc = await task.promise;
  try {
    const pg = await doc.getPage(1);
    const [x0, y0, x1, y1] = pg.view;
    const content = await pg.getTextContent({ disableNormalization: true });
    const items = content.items.filter((it) => typeof it.str === 'string' && it.str.trim()).map((it) => {
      const t = it.transform;
      const size = Math.hypot(t[2], t[3]);
      // E1c-2: where the text starts (x, y in points from the page's lower left), its advance along the baseline
      // (`width` in points) and its baseline's direction (unit vector), so a check can tell it lies inside the page.
      const len = Math.hypot(t[0], t[1]) || 1;
      return { str: it.str, size, hScale: size > 0 ? Math.hypot(t[0], t[1]) / size : 1, font: it.fontName, x: t[4] - x0, y: t[5] - y0, width: it.width, dx: t[0] / len, dy: t[1] / len };
    });
    const ops = await pg.getOperatorList();
    const ids = new Set();
    for (let i = 0; i < ops.fnArray.length; i++) if (ops.fnArray[i] === pdfjs.OPS.setFont) ids.add(ops.argsArray[i][0]);
    const fonts = [...ids].map((id) => {
      const f = pg.commonObjs.get(id);
      return { id, name: f.name ?? f.loadedName ?? id, embedded: !f.missingFile && !f.isInvalidPDFjsFont };
    });
    return { w: x1 - x0, h: y1 - y0, items, text: items.map((it) => it.str).join(' '), fonts };
  } finally {
    await task.destroy();
  }
}
