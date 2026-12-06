// The SVG export against the PNG export of the same figure (E2a; E2b can add the PDF through pdf.js): the cases of
// ENTRY below (render fixtures, some with every overlay item added) are bundled with esbuild (tsx's own) into one page, drawn in the harness's browser on a
// canvas (the PNG export's drawing at 1 device pixel per unit) and as the SVG export in an <img>, and compared pixel by
// pixel: the share of pixels where a channel differs by more than 32 of 255. Text is drawn by two rasterisers, so a
// few per cent of text pixels differ; a feature missing or misplaced shows as more. Writes out/vector-compare/<case>
// -png.png, -svg.png and -diff.png (differing pixels in red over a faded PNG). Run: `npx tsx vector-compare.mjs`.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE } from './lib.mjs';
import { launchBrowser } from './ui-lib.mjs';

const OUT_DIR = join(HERE, 'out', 'vector-compare');
const LIMIT = Number(process.env.VECTOR_LIMIT ?? 0.02);
mkdirSync(OUT_DIR, { recursive: true });

// The page's script (TypeScript, bundled with lib/plotter): the cases, their PNG-export drawing and their SVG export.
const ENTRY = `import { exportPlotSvg } from '../../../lib/plotter/exportSvg';
import { renderPlotCanvas } from '../../../lib/plotter/render/full';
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

/** The PNG export's drawing (\`exportPlotPng\` at 1 device pixel per unit) on \`ctx\`. */
export function drawPng(c: Case, ctx: CanvasRenderingContext2D): void {
  renderPlotCanvas(ctx, c.traces, c.figure, c.cursors, c.width, c.height, {
    showCursors: c.figure.exportShowCursors && c.cursors.enabled,
    transparentBg: c.transparentBg,
    isSiteDark: c.isSiteDark,
  });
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

const { browser, name, version } = await launchBrowser();
let failed = 0;
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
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
      const a = mk();
      const actx = a.getContext('2d');
      VC.drawPng(c, actx);
      const t0 = performance.now();
      const text = VC.svg(c);
      const ms = performance.now() - t0;
      const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
      const img = new Image();
      img.src = url;
      await img.decode();
      const b = mk();
      const bctx = b.getContext('2d');
      bctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const pa = actx.getImageData(0, 0, c.width, c.height).data;
      const pb = bctx.getImageData(0, 0, c.width, c.height).data;
      const d = mk();
      const dctx = d.getContext('2d');
      const out = dctx.createImageData(c.width, c.height);
      let diff = 0;
      for (let p = 0; p < pa.length; p += 4) {
        const m = Math.max(Math.abs(pa[p] - pb[p]), Math.abs(pa[p + 1] - pb[p + 1]), Math.abs(pa[p + 2] - pb[p + 2]), Math.abs(pa[p + 3] - pb[p + 3]));
        if (m > 32) {
          diff++;
          out.data.set([255, 0, 0, 255], p);
        } else {
          const g = 255 - (255 - (pa[p] + pa[p + 1] + pa[p + 2]) / 3) * 0.25;
          out.data.set([g, g, g, 255], p);
        }
      }
      dctx.putImageData(out, 0, 0);
      return { name: c.name, w: c.width, h: c.height, share: diff / (pa.length / 4), bytes: text.length, ms, png: a.toDataURL(), svg: b.toDataURL(), diff: d.toDataURL() };
    }, i);
    for (const k of ['png', 'svg', 'diff']) writeFileSync(join(OUT_DIR, `${r.name}-${k}.png`), Buffer.from(r[k].split(',')[1], 'base64'));
    const ok = r.share <= LIMIT;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(34)} ${r.w}x${r.h}  ${(r.share * 100).toFixed(2)} % differ  SVG ${(r.bytes / 1024).toFixed(1)} kB in ${r.ms.toFixed(1)} ms`);
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
