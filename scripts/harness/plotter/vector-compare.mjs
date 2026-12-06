// The SVG and PDF exports against the PNG export of the same figure (E2a SVG, E2b PDF): the cases of ENTRY below
// (render fixtures, some with every overlay item added) are bundled with esbuild (tsx's own) into one page, drawn in
// the harness's browser on a canvas (the PNG export's drawing at 1 device pixel per unit), as the SVG export in an
// <img> and as the PDF export rendered by pdf.js (the site's self-hosted copy, served to the page by request routing),
// and compared pixel by pixel: the share of pixels where a channel differs by more than 32 of 255. Text is drawn by
// different rasterisers (and the PDF uses the standard fonts), so a few per cent of text pixels differ; a feature
// missing or misplaced shows as more. Writes out/vector-compare/<case>-png.png, -svg.png, -pdf.png and -svg-diff.png,
// -pdf-diff.png (differing pixels in red over a faded PNG). Run: `npx tsx vector-compare.mjs`.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, ROOT } from './lib.mjs';
import { launchBrowser } from './ui-lib.mjs';

const OUT_DIR = join(HERE, 'out', 'vector-compare');
const LIMIT = Number(process.env.VECTOR_LIMIT ?? 0.02);
// The PDF shows the standard fonts (Helvetica, Times, Courier) where the PNG has the page's faces, and pdf.js
// anti-aliases lines a little differently, so its share is about 0.6 points above the SVG's.
const PDF_LIMIT = Number(process.env.VECTOR_PDF_LIMIT ?? 0.035);
mkdirSync(OUT_DIR, { recursive: true });

// The page's script (TypeScript, bundled with lib/plotter): the cases, their PNG-export drawing and their SVG export.
const ENTRY = `import * as pdfLib from '@cantoo/pdf-lib';
import { drawExportList } from '../../../lib/plotter/exporters';
import { exportPlotPdf } from '../../../lib/plotter/exportPdf';
import { exportPlotSvg } from '../../../lib/plotter/exportSvg';
import { exportDisplayList } from '../../../lib/plotter/scene/export';
import { type RenderFixture, renderFixtures } from '../../../lib/plotter/render/renderFixtures';
import type { CursorState, FigureConfig, ResolvedTrace } from '../../../lib/plotter/types';

interface Case {
  name: string;
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  width: number;
  height: number;
  transparentBg?: boolean;
  isSiteDark?: boolean;
}

/** A figure with every overlay item: A/B (shown), Y1/Y2, an extra cursor, a marker, a text box and an arrow. */
function withOverlay(c: Case): Case {
  const tr = c.traces.find((t) => t.config.visible && t.kind !== 'digital') ?? c.traces[0];
  const xs = tr.x as Float64Array;
  const x0 = xs[0];
  const x1 = xs[xs.length - 1];
  const at = (f: number) => x0 + (x1 - x0) * f;
  const ys = tr.y as Float64Array;
  const yAt = (f: number) => ys[Math.round((ys.length - 1) * f)];
  return {
    ...c,
    name: \`\${c.name}+overlay\`,
    figure: {
      ...c.figure,
      exportShowCursors: true,
      markers: [{ id: 'm1', x: at(0.3), y: yAt(0.3), traceId: tr.config.id, label: 'Peak', color: '#dc2626', subplot: tr.config.subplot ?? 0, yAxis: 'left' }],
      annotations: [
        { id: 't1', kind: 'textbox', x: at(0.45), y: yAt(0.45), text: 'Text box\\nsecond line', color: '#2563eb', bgColor: '#fef3c7', textAlign: 'center', padding: 10, borderWidth: 2, subplot: tr.config.subplot ?? 0, yAxis: 'left' },
        { id: 'a1', kind: 'arrow', x: at(0.62), y: yAt(0.62), x2: at(0.72), y2: yAt(0.72), text: 'Arrow', color: '#059669', subplot: tr.config.subplot ?? 0, yAxis: 'left' },
      ],
    },
    cursors: { ...c.cursors, enabled: true, a: at(0.2), b: at(0.8), yEnabled: true, snapMode: 'selected', extraCursors: [{ id: 'c3', orientation: 'v', value: at(0.55), label: 'C3', color: '#0891b2' }] },
  };
}

export function cases(): Case[] {
  const fx = new Map<string, RenderFixture>(renderFixtures().map((f) => [f.name, f] as const));
  const plain = (name: string): Case => {
    const f = fx.get(name)!;
    const height = Math.round(f.width / Math.max(0.6, f.figure.aspectRatio || 1));
    return { name, traces: f.traces, figure: f.figure, cursors: f.cursors, width: f.width, height, transparentBg: f.transparentBg, isSiteDark: f.isSiteDark };
  };
  return [withOverlay(plain('line')), plain('eye'), withOverlay(plain('decoders')), plain('fit-damped-sine-residuals'), plain('mini-fft-cursors'), plain('line-zoomed')];
}

/** The PNG export's drawing (\`exportPlotPng\` at 150 dpi: 1 device pixel per unit) on \`ctx\`. */
export function drawPng(c: Case, ctx: CanvasRenderingContext2D): void {
  drawExportList(ctx, exportDisplayList(c.traces, c.figure, c.cursors, c.width, c.transparentBg, c.isSiteDark ?? false).list, 1);
}

export function pdf(c: Case): Promise<Uint8Array> {
  return exportPlotPdf(c.traces, c.figure, c.cursors, { widthPt: c.width * 0.75, isSiteDark: c.isSiteDark, pdfLib });
}

export function svg(c: Case): string {
  return exportPlotSvg(c.traces, c.figure, c.cursors, c.width, c.transparentBg, c.isSiteDark);
}
`;

const bundle = await build({
  stdin: { contents: ENTRY, loader: 'ts', resolveDir: HERE, sourcefile: 'vector-compare-entry.ts' },
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'VC',
  platform: 'browser',
  target: 'es2022',
  logLevel: 'silent',
});

// The page and pdf.js come from one made-up origin through request routing (module imports and the pdf.js worker need
// one): pdf.js from node_modules, its fonts and wasm from the site's self-hosted copy in public/pdfjs/.
const ORIGIN = 'http://vector-compare.invalid';
const FILES = {
  '/': ['text/html', '<!doctype html><html><body style="margin:0"></body></html>'],
  '/vc.js': ['text/javascript', bundle.outputFiles[0].text],
  '/pdfjs/pdf.min.mjs': ['text/javascript', join(ROOT, 'node_modules', 'pdfjs-dist', 'build', 'pdf.min.mjs')],
};
const MIME = { mjs: 'text/javascript', js: 'text/javascript', wasm: 'application/wasm', pfb: 'application/octet-stream', ttf: 'font/ttf', bcmap: 'application/octet-stream', icc: 'application/octet-stream' };

/** Share of pixels differing by more than 32/255, and the diff picture (red over the faded first picture). */
const DIFF = `(pa, pb, out) => {
  let diff = 0;
  for (let p = 0; p < pa.length; p += 4) {
    const m = Math.max(Math.abs(pa[p] - pb[p]), Math.abs(pa[p + 1] - pb[p + 1]), Math.abs(pa[p + 2] - pb[p + 2]), Math.abs(pa[p + 3] - pb[p + 3]));
    if (m > 32) {
      diff++;
      out.set([255, 0, 0, 255], p);
    } else {
      const g = 255 - (255 - (pa[p] + pa[p + 1] + pa[p + 2]) / 3) * 0.25;
      out.set([g, g, g, 255], p);
    }
  }
  return diff / (pa.length / 4);
}`;

const { browser, name, version } = await launchBrowser();
let failed = 0;
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.route(`${ORIGIN}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const f = FILES[path];
    if (f) return route.fulfill({ contentType: f[0], body: f[1].startsWith('<') || path === '/vc.js' ? f[1] : readFileSync(f[1]) });
    if (path.startsWith('/pdfjs/') && !path.includes('..')) {
      try {
        return route.fulfill({ contentType: MIME[path.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(join(ROOT, 'public', path)) });
      } catch { /* not there */ }
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${ORIGIN}/`);
  await page.addScriptTag({ url: `${ORIGIN}/vc.js` });
  await page.evaluate(async (diffSrc) => {
    const lib = await import('/pdfjs/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
    window.PDFJS = lib;
    window.DIFF = (0, eval)(diffSrc);
  }, DIFF);
  const names = await page.evaluate(() => VC.cases().map((c) => c.name));
  console.log(`${name} ${version}; ${names.length} cases; a pixel differs when a channel differs by more than 32/255`);
  for (let i = 0; i < names.length; i++) {
    const r = await page.evaluate(async (i) => {
      const c = VC.cases()[i];
      const mk = () => {
        const cv = document.createElement('canvas');
        cv.width = c.width;
        cv.height = c.height;
        return cv;
      };
      const pixels = (cv) => cv.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const a = mk();
      VC.drawPng(c, a.getContext('2d'));
      const pa = pixels(a);
      const compare = (b) => {
        const d = mk();
        const dctx = d.getContext('2d');
        const out = dctx.createImageData(c.width, c.height);
        const share = window.DIFF(pa, pixels(b), out.data);
        dctx.putImageData(out, 0, 0);
        return { share, diff: d.toDataURL(), pic: b.toDataURL() };
      };
      // SVG in an <img>.
      let t0 = performance.now();
      const text = VC.svg(c);
      const svgMs = performance.now() - t0;
      const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
      const img = new Image();
      img.src = url;
      await img.decode();
      const b = mk();
      b.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const svg = compare(b);
      // PDF through pdf.js, at 1/0.75 pixels per point (one pixel per figure unit).
      t0 = performance.now();
      const bytes = await VC.pdf(c);
      const pdfMs = performance.now() - t0;
      const task = window.PDFJS.getDocument({ data: bytes.slice(), standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/', enableXfa: false });
      const doc = await task.promise;
      const pg = await doc.getPage(1);
      const viewport = pg.getViewport({ scale: 1 / 0.75 });
      const p = mk();
      await pg.render({ canvas: p, viewport, background: '#ffffff' }).promise;
      const pageSize = `${Math.round(viewport.width)}x${Math.round(viewport.height)}`;
      await task.destroy();
      const pdf = compare(p);
      return { name: c.name, w: c.width, h: c.height, svg, pdf, svgBytes: text.length, svgMs, pdfBytes: bytes.length, pdfMs, pageSize, png: a.toDataURL() };
    }, i);
    const save = (k, uri) => writeFileSync(join(OUT_DIR, `${r.name}-${k}.png`), Buffer.from(uri.split(',')[1], 'base64'));
    save('png', r.png);
    save('svg', r.svg.pic);
    save('svg-diff', r.svg.diff);
    save('pdf', r.pdf.pic);
    save('pdf-diff', r.pdf.diff);
    const ok = r.svg.share <= LIMIT && r.pdf.share <= PDF_LIMIT;
    if (!ok) failed++;
    console.log(
      `${ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(30)} ${r.w}x${r.h}  SVG ${(r.svg.share * 100).toFixed(2)} % (${(r.svgBytes / 1024).toFixed(1)} kB, ${r.svgMs.toFixed(1)} ms)` +
        `  PDF ${(r.pdf.share * 100).toFixed(2)} % (${(r.pdfBytes / 1024).toFixed(1)} kB, ${r.pdfMs.toFixed(1)} ms, page ${r.pageSize})`
    );
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
