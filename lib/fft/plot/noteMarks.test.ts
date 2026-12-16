// U8d-1 (D43): notes on the figure. Shown notes become the plotter's annotations (subplot 0, the theme's ink, the
// right axis on Integrated noise; another unit, scale or view, or outside the view, left out); `notePlaces` gives the
// boxes, tips and tails the display list draws (spectrum, two-tone, integrated noise) within 0.5 px; `noteAt` and
// `dragNote` find and move them; SVG, TikZ and matplotlib escape a hostile text.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';

import { analyzeDataset, createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { generateBuiltinPreset } from '../data/presetGen';
import { defaultSetupFor, defaultSignalFor, metaOf, type FftNote } from '../state/doc';
import { mplText } from '../../plotter/escape';
import type { AnalysisResult } from '../types';
import { canvasFigure } from '../../plotter/render/base';
import { createRecordingContext } from '../../plotter/render/recording';
import { toDisplayList, walkItems, type DisplayItem } from '../../plotter/scene/display';
import { runStepsAsync } from '../../plotter/scene/steps';
import { englishWords, type FftView } from './figure';
import { exportFigureOf, figureFileSteps } from './figureExport';
import { dragNote, noteAt, notePlaces, sceneFigure, type FftScene, type NotePlace } from './scene';

(globalThis as Record<string, unknown>).ImageData ??= class {};

const VIEW: FftView = {
  tab: 'spectrum',
  yUnit: 'dBFS',
  scale: 'tone',
  xScale: 'linear',
  xLim: null,
  yLim: null,
  markers: true,
  idealFloor: false,
  noiseFloor: false,
  windowView: 'shape',
  windowCompare: null,
  windowed: false,
  windowAtF0: false,
};

function tone(): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = (2 * Math.PI * 101 * i) / n + 0.3;
    x[i] = 0.9 * Math.sin(p) + 2e-3 * Math.sin(2 * p) + 1e-5 * Math.sin(i * 1.7);
  }
  return runAnalysis({ datasetName: 'tone', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 2 }) });
}

function twoTone(): AnalysisResult {
  const ds = generateBuiltinPreset('two-tone');
  const meta = metaOf(ds, 'file');
  return analyzeDataset(ds, defaultSignalFor(meta), defaultSetupFor(meta));
}

/** Notes at fractions of the figure's home range (so they are in view), on `tab`, in the view's unit and scale. */
function notesFor(scene: FftScene, view: FftView): FftNote[] {
  const [x0, x1] = scene.home.x;
  const [y0, y1] = scene.home.y;
  const at = (fx: number, fy: number) => ({ x: x0 + fx * (x1 - x0), y: y0 + fy * (y1 - y0) });
  const where = view.tab === 'spectrum' ? { unit: view.yUnit, scale: view.scale ?? 'tone' } : {};
  const a = at(0.3, 0.6);
  const b = at(0.55, 0.4);
  const c = at(0.7, 0.8);
  return [
    { id: 'n1', kind: 'textbox', tab: view.tab, ...a, text: 'One line', ...where },
    { id: 'n2', kind: 'arrow', tab: view.tab, ...b, x2: c.x, y2: c.y, text: 'An arrow\nof two lines', ...where },
    { id: 'n3', kind: 'textbox', tab: view.tab, ...at(0.2, 0.3), text: 'Wide\nwider text in a note\n', ...where },
    { id: 'n4', kind: 'arrow', tab: view.tab, ...at(0.4, 0.2), x2: at(0.6, 0.1).x, y2: at(0.6, 0.1).y, text: '', ...where },
  ];
}

type Rr = { x: number; y: number; w: number; h: number; r: number; fill?: string };
type Path = { xy: Float64Array };

function drawn(scene: FftScene) {
  const fig = canvasFigure(createRecordingContext([]), scene.traces, scene.figure, 900, 500, { isSiteDark: false, precomputedLayout: scene.layout, cursors: scene.cursors });
  const items: DisplayItem[] = [...walkItems(toDisplayList(fig, { overlay: true }).items)];
  return { fig, items };
}

const close = (a: number, b: number) => Math.abs(a - b) <= 0.5;

function checkPlaces(name: string, r: AnalysisResult, view: FftView): { scene: FftScene; places: NotePlace[] } {
  const bare = sceneFigure(r, view, englishWords, 900, 500, 'auto', null);
  const v = { ...view, notes: notesFor(bare, view) };
  const scene = sceneFigure(r, v, englishWords, 900, 500, 'auto', null);
  assert.equal(scene.figure.annotations.length, 4, `${name}: 4 annotations`);
  for (const a of scene.figure.annotations) {
    assert.equal(a.subplot, 0);
    assert.equal(a.color, '', 'the theme\'s ink');
    assert.equal(a.yAxis, view.tab === 'intnoise' ? 'right' : 'left');
  }
  const { fig, items } = drawn(scene);
  const places = notePlaces(scene, false, (t, f) => fig.measure(t, f));
  assert.deepEqual(places.map((p) => p.id), ['n1', 'n2', 'n3', 'n4']);
  const boxes = items.filter((it) => it.k === 'rrect') as unknown as Rr[];
  const segs = items.filter((it) => it.k === 'path' && (it as unknown as Path).xy?.length === 4) as unknown as Path[];
  for (const p of places) {
    if (p.box) assert.ok(boxes.some((b) => close(b.x, p.box!.x) && close(b.y, p.box!.y) && close(b.w, p.box!.w) && close(b.h, p.box!.h)), `${name} ${p.id}: box ${JSON.stringify(p.box)} drawn`);
    if (p.tail) assert.ok(segs.some((s) => close(s.xy[0], p.tail!.x) && close(s.xy[1], p.tail!.y) && close(s.xy[2], p.tip.x) && close(s.xy[3], p.tip.y)), `${name} ${p.id}: shaft drawn`);
  }
  assert.equal(places[3].box, undefined, 'an arrow without text has no box');
  return { scene, places };
}

describe('notePlaces (U8d-1)', () => {
  const r = tone();
  it('spectrum: the boxes and shafts the display list draws, within 0.5 px', () => {
    const { scene, places } = checkPlaces('spectrum', r, VIEW);
    // noteAt: the tip, the tail, the shaft and the label box of the arrow; the textbox's box.
    const [n1, n2] = places;
    assert.deepEqual(noteAt(places, n1.box!.x + 3, n1.box!.y + 3)?.handle, 'body');
    assert.deepEqual(noteAt(places, n2.tip.x + 5, n2.tip.y), { place: n2, handle: 'tip' });
    assert.deepEqual(noteAt(places, n2.tail!.x, n2.tail!.y - 2)?.handle, 'tail');
    const mid = { x: (n2.tip.x + n2.tail!.x) / 2, y: (n2.tip.y + n2.tail!.y) / 2 };
    assert.deepEqual(noteAt(places, mid.x + 3, mid.y)?.handle, 'body');
    assert.deepEqual(noteAt(places, n2.box!.x + n2.box!.w - 2, n2.box!.y + 2)?.place.id, 'n2');
    assert.equal(noteAt(places, -50, -50), null);
    // dragNote: the body by (12, −7) px moves both ends by that many pixels; the tip alone keeps the tail exactly.
    const note = scene.figure.annotations[1] as unknown as FftNote;
    const moved = dragNote(scene, { ...note, tab: 'spectrum' }, n2, 'body', { x: 0, y: 0 }, { x: 12, y: -7 });
    const again = sceneFigure(r, { ...VIEW, notes: [{ ...note, tab: 'spectrum', unit: 'dBFS', scale: 'tone', ...moved }] }, englishWords, 900, 500, 'auto', null);
    const p2 = notePlaces(again)[0];
    assert.ok(Math.abs(p2.tip.x - n2.tip.x - 12) < 1e-6 && Math.abs(p2.tip.y - n2.tip.y + 7) < 1e-6 && Math.abs(p2.tail!.x - n2.tail!.x - 12) < 1e-6, 'body');
    const tip = dragNote(scene, { ...note, tab: 'spectrum' }, n2, 'tip', { x: 0, y: 0 }, { x: 5, y: 5 });
    assert.deepEqual([tip.x2, tip.y2], [note.x2, note.y2], 'the tail kept exactly');
  });

  it('two-tone: the same', () => {
    checkPlaces('two-tone', twoTone(), VIEW);
  });

  it('integrated noise: on the right axis', () => {
    checkPlaces('intnoise', r, { ...VIEW, tab: 'intnoise' });
  });

  it('another unit or scale, or outside the view, leaves a note out of the figure', () => {
    const bare = sceneFigure(r, VIEW, englishWords, 900, 500, 'auto', null);
    const notes = notesFor(bare, VIEW);
    const ids = (v: FftView) => sceneFigure(r, { ...v, notes }, englishWords, 900, 500, 'auto', null).figure.annotations.map((a) => a.id);
    assert.deepEqual(ids(VIEW), ['n1', 'n2', 'n3', 'n4']);
    assert.deepEqual(ids({ ...VIEW, yUnit: 'dBV' }), []);
    assert.deepEqual(ids({ ...VIEW, scale: 'noise' }), []);
    assert.deepEqual(ids({ ...VIEW, tab: 'time' }), []);
    // Zoomed to the left third: only the notes inside (n1 at 0.3 and n3 at 0.2 of X; n2 and n4 reach past it).
    const [x0, x1] = bare.home.x;
    assert.deepEqual(ids({ ...VIEW, xLim: [x0, x0 + 0.35 * (x1 - x0)] }), ['n1', 'n3']);
  });
});

// ---- Exports --------------------------------------------------------------------------------------------------------

const HOSTILE = '"""\\ </svg>\n$x$';

/** A Python string literal as pyStr writes it, read back. */
function pyRead(lit: string): string {
  return lit.slice(1, -1).replace(/\\(x[0-9a-f]{2}|u[0-9a-f]{4}|.)/g, (_, e: string) =>
    e === 'n' ? '\n' : e === 'r' ? '\r' : e === 't' ? '\t' : e[0] === 'x' || (e[0] === 'u' && e.length === 5) ? String.fromCharCode(parseInt(e.slice(1), 16)) : e,
  );
}

describe('exports of a hostile note (U8d-1)', () => {
  const r = tone();
  const bare = sceneFigure(r, VIEW, englishWords, 900, 500, 'auto', null);
  const [n1] = notesFor(bare, VIEW);
  const fig = exportFigureOf(r, { ...VIEW, notes: [{ ...n1, text: HOSTILE }] }, englishWords, 'auto');

  it('SVG: the text as entities, one </svg> (the file\'s own end)', async () => {
    assert.equal(fig.figure.annotations.length, 1);
    const svg = await (await runStepsAsync(figureFileSteps(fig, 'svg', 'u8d'))).blob.text();
    assert.equal(svg.split('</svg>').length - 1, 1);
    assert.ok(svg.trimEnd().endsWith('</svg>'));
    assert.ok(svg.includes('&lt;/svg&gt;'), 'the text\'s </svg> escaped');
    assert.ok(/>(&quot;){3}\\ &lt;\/svg&gt;</.test(svg) || svg.includes('&quot;&quot;&quot;\\'), 'the quotes as entities');
    assert.ok(svg.includes('>$x$<'), 'the second line as text');
  });

  it('TikZ: the backslash, quotes and dollars escaped, the two lines kept', async () => {
    const tex = await (await runStepsAsync(figureFileSteps(fig, 'tikz', 'u8d'))).blob.text();
    const line = tex.split('\n').find((l) => l.includes('textbackslash'));
    assert.ok(line, 'the note\'s node');
    assert.ok(!/(^|[^\\])\$x/.test(line!), `no bare $: ${line}`);
    assert.ok(line!.includes('\\$x\\$'));
    assert.ok(!line!.includes('<') && !line!.includes('>'), `< and > as commands: ${line}`);
    assert.ok(line!.includes('\\\\'), 'the line break');
  });

  it('matplotlib: the Python literal reads back as the text with its dollars escaped for mathtext', async () => {
    const zip = unzipSync(new Uint8Array(await (await runStepsAsync(figureFileSteps(fig, 'mpl', 'u8d'))).blob.arrayBuffer()));
    const py = strFromU8(zip[Object.keys(zip).find((k) => k.endsWith('.py'))!]);
    const lits = [...py.matchAll(/"(?:[^"\\]|\\.)*"/g)].map((m) => m[0]);
    const lit = lits.find((l) => l.includes('svg'));
    assert.ok(lit, 'the note\'s literal');
    assert.equal(pyRead(lit!), mplText(HOSTILE));
    assert.ok(!py.includes('"""\\'), 'no raw triple quote');
  });
});
