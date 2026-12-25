// E1a: the FFT figure's export core at a publication preset. The Default setup gives the menu's files (U2a-3b's
// exportJob call at 960 × 720 units) byte for byte in SVG and TikZ and in the PDF's content; IEEE one column gives a
// PDF 252 × 180 pt with every text at least 8 pt but the title, STIX Two Text embedded, and the FFT's callouts (placed
// in the figure at the preset's 8 pt floor) apart from each other and inside the plot in the list every format is
// written from.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync, unzlibSync } from 'fflate';

import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { exportDisplayList, exportFigure } from '../../plotter/scene/export';
import type { DisplayItem } from '../../plotter/scene/list';
import { defaultSetup, presetSetup, PRESET_TEXT_UNITS, type ExportPresetId } from '../../plotter/exportPresets';
import { setFontFileLoader } from '../../plotter/fonts/load';
import { exportJob } from '../../plotter/worker/exportRun';
import { englishWords, type FftView } from './figure';
import { calloutPx, CAPTION_PX, labelRoom, measureAtFloor } from './figureLabels';
import { captionedWords, EXPORT_H, EXPORT_W, exportFigureOf, exportLayout, figureExportOpts, figureFileSteps, runSliced, type ExportFigure, type FigureFormat } from './figureExport';
import type { AnalysisResult } from '../types';
import type { Words } from '../resultsWords';
import { captionText } from '../export/caption';
import { computePlotLayout } from '../../plotter/layout';
import { en as resEn } from '../../ui/i18n/fftResults';
import { en as plotEn } from '../../ui/i18n/fftPlot';
import { en as expEn } from '../../ui/i18n/fftExport';
import { en as figEn } from '../../ui/i18n/fftFigure';
import { nb as figNb } from '../../ui/i18n/fftFigureNb';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));

/** A tone with H2–H5 and a spur, so the spectrum has several callouts to place. */
function record(n = 4096): AnalysisResult {
  const x = new Float64Array(n);
  const c = 401;
  for (let i = 0; i < n; i++) {
    const p = (2 * Math.PI * c * i) / n;
    x[i] = 0.9 * Math.sin(p + 0.3) + 0.01 * Math.sin(2 * p) + 0.004 * Math.sin(3 * p + 1) + 0.002 * Math.sin(4 * p) + 0.001 * Math.sin(5 * p) + 3e-4 * Math.sin((2 * Math.PI * 1234 * i) / n) + 1e-5 * Math.sin(i * 1.7);
  }
  return runAnalysis({ datasetName: 'r', signalLabel: 'r', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 2 }) });
}

const VIEW: FftView = { tab: 'spectrum', yUnit: 'dBFS', xScale: 'linear', xLim: null, yLim: null, markers: true, idealFloor: true, noiseFloor: true, windowView: 'shape', windowCompare: null, windowed: false, windowAtF0: false };
const VIEWS: FftView[] = [VIEW, { ...VIEW, cursors: { a: 300, b: 500 }, pinned: [{ id: 'm1', bin: 802, label: 'M1' }] }, { ...VIEW, tab: 'window' }, { ...VIEW, tab: 'intnoise', xScale: 'log' }, { ...VIEW, tab: 'harmonics' }];

/** The caption's words from a dictionary (as the dialog's `t`). */
const capWords = (dict: Record<string, string>): Words => (key, params) => (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));

const text = async (f: { blob: Blob }) => new Uint8Array(await f.blob.arrayBuffer());

/** The PDF with its streams inflated, without what changes from run to run (dates, ID, stream lengths, the xref). */
function pdfContent(bytes: Uint8Array): string {
  const raw = strFromU8(bytes, true);
  let out = '';
  let last = 0;
  const re = /(?<!end)stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    let t: string;
    try {
      t = strFromU8(unzlibSync(bytes.subarray(start, end)), true);
    } catch {
      t = raw.slice(start, end);
    }
    out += raw.slice(last, start) + t;
    last = end;
    re.lastIndex = end;
  }
  const all = out + raw.slice(last);
  const x = all.lastIndexOf('/Type /XRef');
  return (x >= 0 ? all.slice(0, all.lastIndexOf(' obj', x)) : all).replace(/D:\d{14}[^)>]*/g, 'D').replace(/\/ID\s*\[[^\]]*\]/g, 'ID').replace(/\/Length \d+/g, 'L');
}

/** Every text size in points (Tf size times the content's `cm` scale) and the font resources of a one-page PDF. */
function pdfText(bytes: Uint8Array): { box: number[]; sizes: number[]; fonts: string[]; raw: string } {
  const raw = strFromU8(bytes, true);
  const box = (/\/MediaBox\s*\[\s*([^\]]+)\]/.exec(raw)?.[1] ?? '').trim().split(/\s+/).map(Number);
  const fonts: string[] = [];
  const sizes: number[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    let t: string;
    try {
      t = strFromU8(unzlibSync(bytes.subarray(start, raw.indexOf('endstream', start))), true);
    } catch {
      continue;
    }
    const cm = /q ([\d.]+) 0 0 -([\d.]+) 0 [\d.]+ cm/.exec(t);
    if (!cm || !t.includes(' Tf')) continue;
    for (const f of t.matchAll(/\/(\S+) ([\d.]+) Tf/g)) {
      fonts.push(f[1]);
      sizes.push(Number(f[2]) * Number(cm[1]));
    }
  }
  return { box, sizes, fonts, raw };
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const flat = (items: readonly DisplayItem[]): DisplayItem[] => items.flatMap((it) => (it.k === 'clip' ? flat(it.items) : [it]));

/** The callouts' boxes in the export's display list (the overlay's marker captions: 20 units tall, corner 4) and the plot. */
function callouts(fig: ExportFigure, preset: ExportPresetId): { boxes: Box[]; plot: Box; placed: number } {
  const o = figureExportOpts(fig, presetSetup(preset));
  const lo = { height: o.heightPx, textSize: o.textSize, lineWidth: o.lineWidth, xUnit: o.xUnit };
  const { list } = exportDisplayList(fig.traces, fig.figure, fig.cursors, o.widthPx, false, false, lo);
  const { scene } = exportFigure(fig.traces, fig.figure, fig.cursors, o.widthPx, false, false, lo);
  const sub = scene.layout.subplots.find((s) => s.kind === 'analog') ?? scene.layout.subplots[0];
  const boxes = (flat(list.items).filter((it) => it.k === 'rrect') as unknown as (Box & { r: number })[]).filter((b) => b.r === 4 && b.h === 20);
  // The callouts the figure placed (the others are hidden for want of room, or their pins are outside the view).
  const placed = fig.figure.markers.filter((m) => m.showLabel !== false && Number.isFinite(m.labelDx) && Number.isFinite(m.labelDy)).length;
  return { boxes, plot: { x: sub.x, y: sub.y, w: sub.width, h: sub.height }, placed };
}

describe('the FFT figure export at a preset (E1a)', () => {
  it('the callouts\' size: 10.5 units, measured at a preset\'s floor', () => {
    assert.equal(CAPTION_PX, 10.5);
    assert.equal(calloutPx(), 10.5);
    assert.equal(calloutPx(PRESET_TEXT_UNITS), 11);
    assert.equal(calloutPx(9), 10.5);
    const m = measureAtFloor((t, px) => t.length * px, 11);
    assert.equal(m('ab', 10.5), 22);
    assert.equal(m('ab', 11.5), 23);
    const plain = (t: string, px: number) => t.length * px;
    assert.equal(measureAtFloor(plain, undefined), plain);
  });

  it('the Default setup is the menu\'s 960 × 720 units at 0.75 pt per unit', () => {
    const L = exportLayout(defaultSetup());
    assert.equal(L.widthU, EXPORT_W);
    assert.equal(L.heightU, EXPORT_H);
    assert.equal(L.ptPerUnit, 0.75);
    assert.equal(L.textSize, undefined);
    assert.equal(L.dpi, 300);
  });

  it('Default: SVG, TikZ and the PDF\'s content byte for byte as the menu\'s exportJob call', async () => {
    const r = record();
    let moved = 0;
    for (const view of VIEWS) {
      const fig = exportFigureOf(r, view, englishWords, 'auto');
      // BL713: the TikZ document is drawn 600 units wide by the plotter's writer, so it is written from the figure
      // laid out at 600 × 450 (its callouts placed in that plot area), not from the 960 × 720 one of the other files.
      const at600 = exportFigureOf(r, view, englishWords, 'auto', { ...exportLayout(defaultSetup()), widthU: 600, heightU: 450 });
      const place = (f: ExportFigure) => JSON.stringify(f.figure.markers.map((m) => [m.showLabel, m.labelDx, m.labelDy]));
      if (place(at600) !== place(fig)) moved++;
      // U2a-3b's call, as it was before E1a.
      const old = { isSiteDark: false, transparentBg: false, dpi: 300, widthPx: EXPORT_W, heightPx: EXPORT_H, name: 'x' } as const;
      for (const fmt of ['svg', 'tikz', 'pdf'] as FigureFormat[]) {
        const job = fmt === 'pdf' ? 'pdf' : fmt === 'svg' ? 'svg' : 'tikz';
        const src = fmt === 'tikz' ? at600 : fig;
        const want = await runSliced(exportJob(src.traces, src.figure, src.cursors, job, old));
        const wantBytes = want.bytes ?? new TextEncoder().encode(want.text ?? '');
        for (const setup of [undefined, defaultSetup()]) {
          const got = await text(await runSliced(figureFileSteps(exportFigureOf(r, view, englishWords, 'auto', setup && exportLayout(setup)), fmt, 'x', setup)));
          const tag = `${view.tab} ${fmt} ${setup ? 'Default' : 'no setup'}`;
          if (fmt === 'pdf') assert.equal(pdfContent(got), pdfContent(wantBytes), tag);
          else assert.equal(strFromU8(got), strFromU8(wantBytes), tag);
        }
      }
    }
    assert.ok(moved > 0, 'a view whose callouts sit elsewhere at 600 units than at 960 (so the TikZ row tells the two apart)');
  });

  it('BL742: the matplotlib script and the SVG in its ZIP are laid out at the script\'s 960 units at every setup', async () => {
    const r = record();
    let moved = 0;
    for (const view of VIEWS) {
      for (const setup of [defaultSetup(), presetSetup('ieee-single'), presetSetup('ieee-double')]) {
        const L = exportLayout(setup);
        const fig = exportFigureOf(r, view, englishWords, 'auto', L);
        const at960 = exportFigureOf(r, view, englishWords, 'auto', { ...L, widthU: 960, heightU: Math.round((960 * L.heightU) / L.widthU), textSize: undefined });
        const place = (f: ExportFigure) => JSON.stringify(f.figure.markers.map((m) => [m.showLabel, m.labelDx, m.labelDy]));
        if (place(at960) !== place(fig)) moved++;
        const o = { isSiteDark: false, transparentBg: false, name: 'x' } as const;
        const want = unzipSync((await runSliced(exportJob(at960.traces, at960.figure, at960.cursors, 'zip', o))).bytes!);
        const got = unzipSync(await text(await runSliced(figureFileSteps(fig, 'mpl', 'x', setup))));
        assert.deepEqual(Object.keys(got), Object.keys(want));
        for (const k of Object.keys(want)) assert.equal(strFromU8(got[k]), strFromU8(want[k]), `${view.tab} ${setup.preset} ${k}`);
        const py = Object.keys(got).find((k) => k.endsWith('.py'))!;
        assert.ok(strFromU8(got[py]).includes('W, H = 960, '), 'the size the script draws');
      }
    }
    assert.ok(moved > 0, 'a view whose callouts sit elsewhere at a preset than at 960 units');
  });

  it('IEEE one column: a 252 × 180 pt PDF, every text 8 pt or more but the title, STIX Two Text embedded', async () => {
    const r = record();
    const setup = presetSetup('ieee-single');
    for (const view of [VIEW, VIEWS[1], VIEWS[3]]) {
      const fig = exportFigureOf(r, view, englishWords, 'auto', exportLayout(setup));
      assert.equal(fig.figure.fontSize, PRESET_TEXT_UNITS + 0.5, 'laid out at the preset\'s text size');
      const bytes = await text(await runSliced(figureFileSteps(fig, 'pdf', 'x', setup)));
      const pdf = pdfText(bytes);
      assert.ok(Math.abs(pdf.box[2] - pdf.box[0] - 252) < 0.01 && Math.abs(pdf.box[3] - pdf.box[1] - 180) < 0.01, `MediaBox ${pdf.box.join(' ')}`);
      assert.ok(pdf.sizes.length >= 2, `${pdf.sizes.length} Tf`);
      const title = (8 * 12) / 11;
      const off = pdf.sizes.filter((v) => v < 8 - 0.005 || (v > 8 + 0.005 && Math.abs(v - title) > 0.005));
      assert.deepEqual(off, [], `${view.tab}: sizes ${[...new Set(pdf.sizes.map((v) => v.toFixed(3)))].join(', ')}`);
      assert.ok(pdf.fonts.some((f) => /^STIXTwoText/.test(f)), pdf.fonts.join(', '));
      // The program itself (FontFile2, a subset with its tag), in the inflated objects.
      const all = pdfContent(bytes);
      assert.match(all, /\/FontName \/[A-Z]{6}\+STIXTwoText/, 'a subset of STIX Two Text');
      assert.match(all, /\/FontFile2 \d+ 0 R/, 'its program embedded');
      const svg = strFromU8(await text(await runSliced(figureFileSteps(fig, 'svg', 'x', setup))));
      assert.match(svg, /<svg [^>]*width="252pt" height="180pt"/);
      assert.ok(svg.includes('@font-face'), 'the SVG carries the font');
    }
  });

  it('IEEE one and two columns: the callouts are apart from each other and inside the plot', () => {
    const r = record();
    // At 3.5 in only the callouts with room are placed (8 pt mono captions in a plot about 250 units wide); at 7.16 in more.
    // F4: the others are named by their short form, so at 3.5 in every marker is named, if not one with its numbers.
    for (const [preset, least] of [['ieee-single', 0], ['ieee-double', 3]] as [ExportPresetId, number][]) {
      for (const view of [VIEW, VIEWS[1]]) {
        const fig = exportFigureOf(r, view, englishWords, 'auto', exportLayout(presetSetup(preset)));
        const { boxes, plot, placed } = callouts(fig, preset);
        const room = labelRoom(fig.figure);
        assert.ok(placed >= least, `${preset} ${view.tab}: ${placed} callouts placed`);
        assert.equal(room.out, 0, `${preset} ${view.tab}: ${room.short} short, ${room.out} left out`);
        assert.equal(boxes.length, placed, 'every placed callout drawn');
        checkApart(boxes, plot);
      }
    }
  });

  it('E1b: the caption when asked for: its words under the plot the callouts were placed in, in every format, no text under 8 pt at IEEE', async () => {
    const r = record();
    const t = capWords({ ...resEn, ...plotEn, ...expEn });
    const hex = (s: string) => [...s].map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).join('');
    for (const setup of [defaultSetup(), presetSetup('ieee-single')]) {
      const L = exportLayout(setup);
      for (const view of [VIEW, VIEWS[1], VIEWS[3]]) {
        const tag = `${setup.preset} ${view.tab}`;
        const fig = exportFigureOf(r, view, englishWords, 'auto', L, { caption: t });
        const caption = captionText(r, view, t);
        assert.equal(fig.figure.caption, caption, tag);
        // The plotter's layout with the caption at the full height has the plot area the scene was laid out in.
        const withCap = computePlotLayout(fig.traces, fig.figure, L.widthU, L.heightU, fig.cursors);
        const c = withCap.caption!;
        // Whole, or (at one column, where it would take more) cut at 40 % of the height with an ellipsis.
        const whole = caption.replace(/\s+/g, ' ').trim();
        const joined = c.lines.join(' ');
        assert.ok(joined === whole || (joined.endsWith('…') && whole.startsWith(joined.slice(0, -1)) && c.room <= 0.4 * L.heightU), `${tag}: ${c.lines.length} lines`);
        const without = computePlotLayout(fig.traces, { ...fig.figure, caption: undefined }, L.widthU, L.heightU - c.room, fig.cursors);
        const [a, b] = [withCap.subplots[0], without.subplots[0]];
        assert.deepEqual([a.x, a.y, a.width, a.height], [b.x, b.y, b.width, b.height], tag);
        // Files: the first words in the SVG, the TikZ and the script; the Default PDF's text (Helvetica, WinAnsi).
        const first = c.lines[0].split(' ').slice(0, 2).join(' ');
        const svg = strFromU8(await text(await runSliced(figureFileSteps(fig, 'svg', 'x', setup))));
        assert.ok(svg.includes(`>${first}`), `${tag}: SVG`);
        const tex = strFromU8(await text(await runSliced(figureFileSteps(fig, 'tikz', 'x', setup))));
        assert.ok(tex.includes('% Caption') && tex.includes(first), `${tag}: TikZ`);
        const pdfBytes = await text(await runSliced(figureFileSteps(fig, 'pdf', 'x', setup)));
        if (!setup.pubFont) assert.ok(pdfContent(pdfBytes).includes(`<${hex(first)}`), `${tag}: PDF`);
        else {
          const sizes = pdfText(pdfBytes).sizes;
          const title = (8 * 12) / 11;
          assert.deepEqual(sizes.filter((v) => v < 8 - 0.005 || (v > 8 + 0.005 && Math.abs(v - title) > 0.005)), [], `${tag}: sizes`);
        }
      }
    }
  });

  it('E1c-2 (E50): with the caption the spectrum’s Y label leaves out what the caption says; without it the label is whole', () => {
    const r = record();
    const t = capWords({ ...resEn, ...plotEn, ...expEn });
    const L = exportLayout(presetSetup('ieee-single'));
    const cases: [FftView, string, string][] = [
      [VIEW, 'Tone level, dBFS (peak-calibrated, window: Rectangular)', 'Tone level, dBFS'],
      [{ ...VIEW, yUnit: 'dBm' }, 'Tone level, dBm, 50 Ω (peak-calibrated, window: Rectangular)', 'Tone level, dBm, 50 Ω'],
      [{ ...VIEW, yUnit: 'asd' }, 'Noise density, dB V/√Hz (ENBW corrected)', 'Noise density, dB V/√Hz'],
    ];
    for (const [view, whole, short] of cases) {
      assert.equal(exportFigureOf(r, view, englishWords, 'auto', L).figure.yLeftLabel, whole);
      assert.equal(exportFigureOf(r, view, englishWords, 'auto', L, { caption: t }).figure.yLeftLabel, short);
    }
    // Every other word is the same, so the rest of the figure is too.
    const a = exportFigureOf(r, VIEWS[2], englishWords, 'auto', L, { caption: t }).figure;
    const b = exportFigureOf(r, VIEWS[2], englishWords, 'auto', L).figure;
    assert.equal(a.yLeftLabel, b.yLeftLabel, 'the Window view’s label');
    assert.equal(captionedWords(englishWords)('fft.plot.yCzt', { label: 'x' }), englishWords('fft.plot.yCzt', { label: 'x' }));
  });
});

/** Every box inside `plot` and none over another. */
function checkApart(boxes: Box[], plot: Box): void {
  for (const b of boxes) {
    assert.ok(b.x >= plot.x - 0.01 && b.y >= plot.y - 0.01 && b.x + b.w <= plot.x + plot.w + 0.01 && b.y + b.h <= plot.y + plot.h + 0.01, `${JSON.stringify(b)} outside ${JSON.stringify(plot)}`);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.ok(!hit, `${JSON.stringify(a)} over ${JSON.stringify(b)}`);
    }
  }
}

describe('f₀ in the figure words and callouts (BL335)', () => {
  it('the words, English and Norwegian, write f₀, and no figure word is left with a plain f0', () => {
    for (const [name, dict] of [['en', figEn], ['nb', figNb]] as const) {
      const d = dict as Record<string, string>;
      for (const key of ['fft.fig.winAtF0', 'fft.fig.toneAt', 'fft.fig.f0Bin']) assert.ok(d[key].includes('f₀'), `${name} ${key}: ${d[key]}`);
      for (const [key, v] of Object.entries(d)) assert.ok(!/\bf[0-9]\b/.test(v), `${name} ${key}: ${v}`);
    }
  });

  it('the callouts name the tone f₀ (f₁, f₂ of two tones) and every text writer carries the character', async () => {
    const one = exportFigureOf(record(), { ...VIEW, windowAtF0: true }, englishWords, 'auto');
    assert.deepEqual(one.figure.markers.filter((m) => m.id === 'f0').map((m) => m.label), ['f₀'], 'the label; the id stays f0');
    const svg = strFromU8(await text(await runSliced(figureFileSteps(one, 'svg', 'x'))));
    assert.ok(/>f₀ \([^<]*\)</.test(svg) && svg.includes('Window at f₀ ('), 'SVG: the callout and the legend entry');
    const tex = strFromU8(await text(await runSliced(figureFileSteps(one, 'tikz', 'x'))));
    assert.ok(tex.includes('{f\\textsubscript{0} (') && tex.includes('Window at f\\textsubscript{0} ('), 'TikZ: as a subscript');
    assert.ok(!/f\?|f0 \(/.test(tex), 'TikZ: no "f?" and no plain f0');
    const zip = unzipSync(await text(await runSliced(figureFileSteps(one, 'mpl', 'x'))));
    const py = strFromU8(Object.entries(zip).find(([k]) => k.endsWith('.py'))![1]);
    assert.ok(py.includes('"f₀" + " (') && py.includes('Window at f₀ ('), 'matplotlib: the character in the strings');
    // Two tones.
    const n = 4096;
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = 0.45 * Math.sin((2 * Math.PI * 401 * i) / n) + 0.45 * Math.sin((2 * Math.PI * 431 * i) / n + 1);
    const two = runAnalysis({ datasetName: 'r', signalLabel: 'r', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 2, twoToneMode: true }) });
    const labels = exportFigureOf(two, VIEW, englishWords, 'auto').figure.markers.filter((m) => m.id === 'f1' || m.id === 'f2').map((m) => m.label);
    assert.deepEqual(labels, ['f₁', 'f₂']);
  });
});
