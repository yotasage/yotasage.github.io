// BL235: a family of runs in the matplotlib script and the TikZ document, against the display list the SVG, PNG and PDF
// are drawn from: every shown run a series of its own in the same colour, never joined to the next, the envelope band
// and the colour scale; a trace on another X than the data file's brings its own points; many runs stay within TeX's
// memory. Running both files for real is the harness's code-run.mjs (cases `family…`).
import assert from 'node:assert/strict';
import test from 'node:test';
import { IDENTITY_TRANSFORM } from '../data/draw';
import { detectTimeAxis } from '../data/timeAxis';
import { exportPlotTikz, generateMatplotlibCode } from '../exportCode';
import { exportTracesDelimited } from '../exporters';
import { renderFixtures } from '../render/renderFixtures';
import { envelopeSl } from '../sweep';
import { rememberEnvelope } from '../sweepCache';
import { shownRuns } from '../sweepView';
import { makeTrace } from '../traceData';
import type { FigureConfig, ResolvedTrace, TraceConfig } from '../types';
import type { SweepInfo } from '../../waveforms/spiceSweep';
import { CODE_CAPS, ownRows } from './code';
import { walkItems } from './display';
import { exportDisplayList } from './export';
import type { DLPath, DLText } from './list';

const FX = renderFixtures()[0];
const FIG: FigureConfig = { ...FX.figure, mode: 'line', subplotMode: 'single', subplotConfigs: {}, title: '', xLim: [0, 1], yLeftLim: [0, 8], refLines: [], spans: [], markers: [], annotations: [] };
const cfgOf = (over: Partial<TraceConfig>): TraceConfig => ({
  id: 'fam', datasetId: 'ds', channelId: 'ch', label: 'V(out)', unit: 'V', visible: true, color: '#d55e00', lineWidth: 2,
  lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0, ...over,
});

/** Runs of 50, 51, 52… samples over X 0…1 (uneven), run k at the level k + 1 plus a small ramp. */
function family(view?: TraceConfig['sweepView'], R = [1000, 2000, 4700, 10000], over: Partial<TraceConfig> = {}): ResolvedTrace {
  const x: number[] = [];
  const y: number[] = [];
  const runs: SweepInfo['runs'] = [];
  R.forEach((r, k) => {
    const per = 50 + (k % 4);
    runs.push({ start: x.length, count: per, label: `r=${r}`, values: [r] });
    for (let i = 0; i < per; i++) {
      x.push((i / (per - 1)) ** (1 + (k % 4) * 0.1));
      y.push(k + 1 + 0.002 * i);
    }
  });
  const tr = makeTrace(cfgOf({ ...over, ...(view ? { sweepView: view } : {}) }), detectTimeAxis(Float64Array.from(x)), Float64Array.from(y), IDENTITY_TRANSFORM, 'analog', undefined, 'fam', { params: ['r'], runs, from: 'log' });
  if (view?.envelope) {
    const include = view.hidden?.length ? shownRuns(tr.sweep!, view) : null;
    const g = envelopeSl(tr.x, tr.y, runs, include);
    for (;;) {
      const s = g.next();
      if (!s.done) continue;
      rememberEnvelope(tr, include, s.value);
      break;
    }
  }
  return tr;
}

function plain(): ResolvedTrace {
  const x = Float64Array.from({ length: 80 }, (_, i) => i / 79);
  return makeTrace(cfgOf({ id: 'plain', datasetId: 'other', label: 'Measured', color: '#0072b2' }), detectTimeAxis(x), x.map((v) => 6 + v), IDENTITY_TRANSFORM, 'analog', undefined, 'plain');
}

const py = (t: ResolvedTrace[], f = FIG) => generateMatplotlibCode(t, f, FX.cursors);
const tex = (t: ResolvedTrace[], f = FIG) => exportPlotTikz(t, f, FX.cursors);
/** The figure's list at the width each writer lays it out at. */
const list = (t: ResolvedTrace[], f = FIG, width = 960) => [...walkItems(exportDisplayList(t, f, FX.cursors, width, false, false).list.items)];
/** The runs' own lines in the list: their colours in drawing order. */
const lineColours = (t: ResolvedTrace[], f = FIG) => list(t, f).filter((i): i is DLPath => i.k === 'path' && !!i.stroke && !i.segments && i.xy.length >= 100).map((p) => p.stroke!.color);

interface Plot { opts: string; xs: number[]; ys: number[] }
/** The `\addplot`s of a TikZ document with their points and their colour as #rrggbb. */
function plots(doc: string): Array<Plot & { colour: string }> {
  const names = new Map([...doc.matchAll(/\\definecolor\{(\w+)\}\{HTML\}\{(\w+)\}/g)].map((m) => [m[1], `#${m[2].toLowerCase()}`]));
  return [...doc.matchAll(/\\addplot\[([^\n]*)\] coordinates \{([^}]*)\}/g)].map((m) => {
    const pts = [...m[2].matchAll(/\(([^,()]+),([^,()]+)\)/g)].map((p) => [Number(p[1]), Number(p[2])]);
    return { opts: m[1], xs: pts.map((p) => p[0]), ys: pts.map((p) => p[1]), colour: names.get(/(?:draw|fill)=(\w+)/.exec(m[1])?.[1] ?? '') ?? '' };
  });
}
const rises = (xs: number[]) => xs.every((v, i) => i === 0 || v >= xs[i - 1]);
const numbers = (s: string) => s.split(',').map((v) => v.trim()).filter(Boolean).map(Number);
/** The script's list of runs: first sample, samples, colour, name. */
const pyRuns = (code: string) => [...code.matchAll(/^ {4}\((\d+), (\d+), "(#\w+)", "([^"]*)"(?:, "([^"]*)")?\),$/gm)].map((m) => ({ start: Number(m[1]), count: Number(m[2]), colour: m[3], name: m[4], mark: m[5] }));

test('each shown run is a series of its own, in the colours of the drawn figure', () => {
  for (const view of [undefined, { hidden: [1] }, { colorBy: '' }] as Array<TraceConfig['sweepView']>) {
    const tr = family(view);
    const shown = shownRuns(tr.sweep!, view);
    const want = lineColours([tr]);
    assert.equal(want.length, shown.length);
    const code = py([tr]);
    assert.deepEqual(pyRuns(code), shown.map((k, i) => ({ start: tr.sweep!.runs[k].start, count: tr.sweep!.runs[k].count, colour: want[i], name: `r=${[1000, 2000, 4700, 10000][k]}`, mark: undefined })));
    assert.ok(code.includes('ax0.plot(x[i:i + n], y_1[i:i + n], color=c,'));
    assert.ok(!code.includes('.plot(x, y_1'), 'the record is not one line');
    const drawn = plots(tex([tr]));
    assert.equal(drawn.length, shown.length);
    drawn.forEach((p, i) => {
      assert.ok(rises(p.xs), `run ${shown[i]}: X never goes back`);
      assert.equal(p.xs.length, tr.sweep!.runs[shown[i]].count);
      assert.ok(p.ys.every((v) => v >= shown[i] + 1 && v < shown[i] + 2), `run ${shown[i]} holds only its own samples`);
      assert.equal(p.colour, want[i]);
    });
  }
});

test('step and scatter draw runs apart, markers as the figure draws them; bar and stem take the record as before', () => {
  const tr = family(undefined, undefined, { marker: 'square' });
  const step = { ...FIG, mode: 'step' as const };
  assert.ok(py([tr], step).includes('drawstyle="steps-post"'));
  assert.deepEqual(pyRuns(py([tr], step)).map((r) => r.mark), ['s', 's', 's', 's']);
  assert.ok(plots(tex([tr], step)).every((p) => p.opts.includes('const plot') && p.opts.includes('mark=square*') && rises(p.xs)));
  const scatter = { ...FIG, mode: 'scatter' as const };
  assert.ok(py([tr], scatter).includes('ax0.scatter(x[i:i + n], y_1[i:i + n],'));
  assert.equal(plots(tex([tr], scatter)).filter((p) => p.opts.includes('only marks') && rises(p.xs)).length, 4);
  assert.ok(py([tr], { ...FIG, mode: 'stem' }).includes('thin(x, y_1, '));
});

test('the envelope band is the drawn one, under the runs', () => {
  for (const view of [{ envelope: true }, { envelope: true, hidden: [3] }]) {
    const tr = family(view);
    for (const width of [960, 600]) {
      const bands = list([tr], FIG, width).filter((i): i is DLPath => i.k === 'path' && !!i.close && !!i.fill);
      assert.equal(bands.length, 1);
      const n = bands[0].xy.length / 4;
      // The list's Y as values: the lane's top is 8 and its bottom 0; checked by the polygon's own proportions.
      const ys = Array.from({ length: 2 * n }, (_, i) => bands[0].xy[2 * i + 1]);
      let got: number[];
      if (width === 960) {
        const code = py([tr]);
        const m = /ax0\.fill_between\(np\.array\(\[([^\]]*)\]\), np\.array\(\[([^\]]*)\]\), np\.array\(\[([^\]]*)\]\), color="#d55e00", alpha=0\.16, lw=0\)/.exec(code);
        assert.ok(m, 'the band');
        assert.ok(code.indexOf('fill_between') < code.indexOf('ax0.plot('), 'under the runs');
        assert.ok(rises(numbers(m[1])));
        got = [...numbers(m[3]), ...numbers(m[2]).reverse()];
      } else {
        const p = plots(tex([tr]));
        assert.ok(p[0].opts.includes('fill opacity=0.16') && p[0].colour === '#d55e00', 'under the runs');
        got = p[0].ys;
      }
      assert.equal(got.length, 2 * n, `as many points as the drawn band at ${width}`);
      const a = ys.indexOf(Math.min(...ys));
      const b = ys.indexOf(Math.max(...ys));
      const scale = (ys[b] - ys[a]) / (got[a] - got[b]);
      got.forEach((v, i) => assert.ok(Math.abs(ys[a] + (got[a] - v) * scale - ys[i]) < 1e-3, `point ${i}`));
    }
  }
  assert.ok(!py([family()]).includes('fill_between'));
});

test('the colour scale: the drawn box, title, rows and ramp, only when it is drawn', () => {
  const many = Array.from({ length: 12 }, (_, k) => 1000 * (k + 1));
  for (const R of [undefined, many]) {
    const tr = family(undefined, R);
    const texts = (width: number) => list([tr], FIG, width).filter((i): i is DLText => i.k === 'text');
    const title = texts(960).find((t) => t.text === 'r');
    assert.ok(title);
    const rows = texts(960).filter((t) => /^[\d.]+k$/.test(t.text));
    assert.equal(rows.length, R ? 3 : 4);
    const code = py([tr]);
    assert.ok(code.includes(`/ W, 1 - ${title.y} / H, "r", ha="left"`), 'the title at its height');
    for (const r of rows) assert.ok(code.includes(`/ W, 1 - ${r.y} / H, "${r.text}", ha="left"`), r.text);
    assert.equal(code.includes('for i, c in enumerate(["#'), !!R, 'a ramp past eight runs');
    const doc = tex([tr]);
    const pt = (v: number) => Math.round(v * 0.75 * 100) / 100;
    for (const t of texts(600).filter((i) => i.text === 'r' || /^[\d.]+k$/.test(i.text))) assert.ok(doc.includes(`at (${pt(t.x)}pt,${pt(-t.y)}pt) {${t.text}};`), t.text);
  }
  for (const [t, f] of [[family({ colorBy: '' }), FIG], [family(), { ...FIG, showLegend: false }]] as const) {
    assert.ok(!py([t], f).includes('Colour scale'));
    assert.ok(!tex([t], f).includes('Colour scale'));
  }
});

test('a trace whose X is not the data file\'s brings its own points', () => {
  const fam = family();
  const own = plain();
  // What the data file holds: `ownRows` says whether a column is the trace's own samples.
  for (const traces of [[fam, own], [own, fam], [fam, family(undefined, undefined, { id: 'f2' })]]) {
    const rows = exportTracesDelimited(traces, ',', true).split('\n').slice(1).map((r) => r.split(',').map(Number));
    traces.forEach((t, j) => assert.equal(ownRows(traces, t), rows.length === t.y.length && rows.every((r, i) => r[j + 1] === t.y[i]), `${traces.map((x) => x.config.id)}: ${t.config.id}`));
  }
  const arrays = (code: string) => [...code.matchAll(/np\.array\(\[([^\]]*)\]\)/g)].map((m) => numbers(m[1]));
  // The family beside a plain trace that comes first: each run's points in the script.
  let code = py([own, fam]);
  assert.ok(code.includes('ax0.plot(x, y_1,') && code.includes('ax0.plot(xs, ys, color=c,') && !code.includes('y_2[i:'));
  let a = arrays(code);
  assert.equal(a.length, 8);
  for (let k = 0; k < 4; k++) {
    assert.ok(rises(a[2 * k]));
    assert.ok(a[2 * k + 1].every((v) => v >= k + 1 && v < k + 2));
  }
  // The plain trace on a family's X: its own points, once.
  code = py([fam, own]);
  assert.ok(code.includes('ax0.plot(xs, ys, color="#0072b2"') && !code.includes('.plot(x, y_2'));
  a = arrays(code);
  assert.equal(a.length, 2);
  assert.equal(a[0].length, 80);
  assert.ok(rises(a[0]));
});

test('many runs of many samples: the line in the TikZ stays on the samples (0.6 units at most)', () => {
  // 100 runs of 2000 samples of a sine, run k at k + 1: over the budget at the lane's columns.
  const per = 2000;
  const N = 100;
  const x = Float64Array.from({ length: N * per }, (_, i) => (i % per) / (per - 1));
  const y = x.map((v, i) => 1 + Math.floor(i / per) + 10 * Math.sin(20 * v));
  const runs = Array.from({ length: N }, (_, k) => ({ start: k * per, count: per, label: `r=${k}`, values: [k] }));
  const tr = makeTrace(cfgOf({}), detectTimeAxis(x), y, IDENTITY_TRANSFORM, 'analog', undefined, 'fam', { params: ['r'], runs, from: 'log' });
  const fig = { ...FIG, yLeftLim: [-10, 112] as [number, number] };
  const drawn = plots(tex([tr], fig));
  assert.equal(drawn.length, N);
  const total = drawn.reduce((n, p) => n + p.xs.length, 0);
  assert.ok(total <= CODE_CAPS.runPoints && total > 2000, `${total} points`);
  // A lane of the 600 unit figure is under 450 high.
  const unit = 122 / 450;
  let worst = 0;
  drawn.forEach((p, k) => {
    assert.ok(rises(p.xs));
    let j = 0;
    for (let i = 0; i < per; i += 7) {
      const xv = i / (per - 1);
      while (j < p.xs.length - 2 && p.xs[j + 1] < xv) j++;
      const at = p.ys[j] + ((xv - p.xs[j]) / (p.xs[j + 1] - p.xs[j])) * (p.ys[j + 1] - p.ys[j]);
      worst = Math.max(worst, Math.abs(at - (1 + k + 10 * Math.sin(20 * xv))) / unit);
    }
  });
  assert.ok(worst < 0.6, `${worst.toFixed(2)} units off`);
});

test('many runs: at most the capped lines and points in the TikZ, the first and the last run among them', () => {
  const R = Array.from({ length: 300 }, (_, k) => 1000 + k);
  const fams = [family(undefined, R), family(undefined, R, { id: 'f2' })];
  const drawn = plots(tex(fams, { ...FIG, yLeftLim: [0, 301] }));
  assert.equal(drawn.length, CODE_CAPS.runs);
  assert.ok(drawn.reduce((n, p) => n + p.xs.length, 0) <= CODE_CAPS.runPoints * 1.1);
  assert.ok(drawn[0].ys[0] >= 1 && drawn[0].ys[0] < 2 && drawn[CODE_CAPS.runs / 2 - 1].ys[0] >= 300);
  assert.ok(tex(fams).includes(`% ${CODE_CAPS.runs / 2} of the 300 runs shown are drawn`));
  assert.equal(pyRuns(py(fams)).length, 600, 'the script draws them all');
});
