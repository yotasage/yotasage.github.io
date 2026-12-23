// E1c: a PDF as pdf.js reads it (an independent reader: the repo's own pdfjs-dist, its legacy build in Node), for the
// check group `exp` (check-exp.mjs). Copied from the plotter harness's ui-presets.mjs `readPdf` (not exported there; the
// FFT harness keeps its own copies, as it does ui-lib.mjs), with each text item's string and font kept: page size in
// points, every text item's string and size in points (the glyphs' height from its transform, which includes the content's
// `cm`; `hScale` is a `Tz` squeeze: the width over the height, 1 unsqueezed), and the
// fonts the text uses with whether their file is embedded. E2b: the rectangles the page's form XObjects are drawn in
// (`forms`: the report's embedded figure), the fonts the page's own content sets and those only a form sets
// (`pageFonts`, `formFonts`), and the document's page count (`pages`).

/**
 * BL707: the texts under `floor` pt that are not sub- or superscripts. The PDF writer draws a Unicode sub- or
 * superscript no font has (f₁, 10⁻⁴) as its plain character at 0.6 of the text's size (lib/plotter/scene/pdf.ts): such
 * an item follows, in the same font or Symbol, an item of the text's own size (at the floor or over it) or another
 * such piece, and is not text set too small.
 * @param {Array<{ str: string, size: number, font: string }>} items `readPdf`'s items, in the page's order
 */
export function smallTexts(items, floor = 8) {
  const out = [];
  let base = 0; // the size of the text the last items belong to
  for (const it of items) {
    const script = base >= floor - 0.005 && Math.abs(it.size / base - 0.6) < 0.01 && /^[-0-9+−=()a-z]+$/.test(it.str.trim());
    if (!script) {
      base = it.size;
      if (it.size < floor - 0.005) out.push(it);
    }
  }
  return out;
}

/**
 * @param {Uint8Array} bytes the PDF
 * @returns {Promise<{ w: number, h: number, items: Array<{ str: string, size: number, hScale: number, font: string, x: number, y: number, width: number, dx: number, dy: number }>, text: string, fonts: Array<{ id: string, name: string, embedded: boolean }>, forms: Array<{ x0: number, y0: number, x1: number, y1: number }>, pageFonts: Set<string>, formFonts: Set<string>, pages: number }>}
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
    // E2b: where each form XObject (an embedded page: the report's figure) is drawn, in points from the page's lower
    // left: its BBox through its Matrix and the transformation in force (save, restore and cm followed).
    const forms = [];
    const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
    // And which fonts the page's own content sets and which only a form's (pdf.js keeps text a form clips away).
    const pageFonts = new Set();
    const formFonts = new Set();
    let depth = 0;
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i];
      if (fn === pdfjs.OPS.setFont) (depth ? formFonts : pageFonts).add(args[0]);
      if (fn === pdfjs.OPS.paintFormXObjectBegin) depth++;
      else if (fn === pdfjs.OPS.paintFormXObjectEnd) depth--;
      if (fn === pdfjs.OPS.save) stack.push(ctm);
      else if (fn === pdfjs.OPS.restore) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      else if (fn === pdfjs.OPS.transform) ctm = mul([...args], ctm);
      else if (fn === pdfjs.OPS.paintFormXObjectBegin) {
        stack.push(ctm);
        const [m, bbox] = args;
        if (m) ctm = mul([...m], ctm);
        if (bbox) {
          const pts = [[bbox[0], bbox[1]], [bbox[2], bbox[1]], [bbox[0], bbox[3]], [bbox[2], bbox[3]]].map(([px, py]) => [ctm[0] * px + ctm[2] * py + ctm[4] - x0, ctm[1] * px + ctm[3] * py + ctm[5] - y0]);
          forms.push({ x0: Math.min(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), x1: Math.max(...pts.map((p) => p[0])), y1: Math.max(...pts.map((p) => p[1])) });
        }
      } else if (fn === pdfjs.OPS.paintFormXObjectEnd) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    }
    const fonts = [...ids].map((id) => {
      const f = pg.commonObjs.get(id);
      return { id, name: f.name ?? f.loadedName ?? id, embedded: !f.missingFile && !f.isInvalidPDFjsFont };
    });
    return { w: x1 - x0, h: y1 - y0, items, text: items.map((it) => it.str).join(' '), fonts, forms, pageFonts, formFonts, pages: doc.numPages };
  } finally {
    await task.destroy();
  }
}
