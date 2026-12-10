// U8c-1 (D42): moved callouts on the figure. The placement puts the moved ones first, at their offset from the pin clamped
// inside the plot at all four sides and never hidden, with the automatic ones clear of them; `leaderDash` is false only
// on the moved ones; `labelPlaces` gives the boxes the display list draws (spectrum, two-tone, integrated noise); the
// exported SVG draws a moved caption at its offset with a solid leader, and TikZ and matplotlib dash the automatic
// leaders only.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';

import { analyzeDataset, createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { generateBuiltinPreset } from '../data/presetGen';
import { defaultSetupFor, defaultSignalFor, metaOf } from '../state/doc';
import type { AnalysisResult } from '../types';
import type { PlotMarker } from '../../plotter/types';
import { canvasFigure } from '../../plotter/render/base';
import { createRecordingContext } from '../../plotter/render/recording';
import { MONO_FONT } from '../../plotter/render/ctx';
import { toDisplayList, walkItems, type DisplayItem } from '../../plotter/scene/display';
import { runStepsAsync } from '../../plotter/scene/steps';
import { englishWords, type FftView } from './figure';
import { exportFigureOf, figureFileSteps } from './figureExport';
import { clampBox, placeMarkerLabels, type LabelFrame } from './figureLabels';
import { dragLabel, labelAt, labelPlaces, sceneFigure, type FftScene } from './scene';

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
    x[i] = 0.9 * Math.sin(p) + 2e-3 * Math.sin(2 * p) + 1e-3 * Math.sin(3 * p) + 1e-5 * Math.sin(i * 1.7);
  }
  return runAnalysis({ datasetName: 'tone', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 2 }) });
}

function twoTone(): AnalysisResult {
  const ds = generateBuiltinPreset('two-tone');
  const meta = metaOf(ds, 'file');
  return analyzeDataset(ds, defaultSignalFor(meta), defaultSetupFor(meta));
}

// ---- The placement ----------------------------------------------------------------------------------------------

const W = 400;
const H = 300;
const mono = (t: string, px: number) => t.length * px * 0.6;
const mk = (id: string, x: number, y: number): PlotMarker => ({ id, x, y, traceId: null, label: id, color: '#c00', subplot: 0, yAxis: 'left' });
const frameOf = (moved: LabelFrame['moved']): LabelFrame => ({
  xLim: [0, 100],
  yLim: [0, 100],
  xLog: false,
  width: W,
  height: H,
  xUnit: 'Hz',
  measure: mono,
  unitOf: () => 'dB',
  curves: [],
  refLines: [],
  legend: [],
  moved,
});
const pinOf = (m: PlotMarker) => ({ x: (m.x / 100) * W, y: (1 - m.y / 100) * H });
const boxOf = (m: PlotMarker) => {
  const p = pinOf(m);
  const w = mono(`${m.label} (${m.x} Hz, ${m.y} dB)`, 10.5) + 12;
  return { x: p.x + m.labelDx!, y: p.y + m.labelDy!, w, h: 20 };
};
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('moved callouts in the placement (U8c-1)', () => {
  it('are placed at their offset, clamped by EDGE at all four sides, never hidden, the automatic ones clear of them', () => {
    const ms = [mk('f0', 50, 50), mk('H2', 52, 48), mk('H3', 48, 52), mk('H4', 20, 20), mk('H5', 80, 80), mk('spur', 50, 55)];
    // f0 at its offset; H4 pushed past the left and top, H5 past the right and bottom; spur on top of f0's box.
    const moved = { f0: [12, -40], H4: [-5000, -5000], H5: [5000, 5000], spur: [12, -20] } as const;
    placeMarkerLabels(ms, frameOf(moved), [0, 1, 2, 5]);
    const [f0, h2, h3, h4, h5, spur] = ms;
    assert.deepEqual([f0.labelDx, f0.labelDy], [12, -40]);
    const b4 = boxOf(h4);
    assert.deepEqual([b4.x, b4.y], [4, 4], 'left and top: EDGE');
    const b5 = boxOf(h5);
    assert.ok(Math.abs(b5.x + b5.w - (W - 4)) < 1e-9 && Math.abs(b5.y + 20 - (H - 4)) < 1e-9, `right and bottom: ${JSON.stringify(b5)}`);
    // The spur's moved box overlaps f0's: both are still shown (a moved callout is never hidden).
    assert.ok(overlap(boxOf(spur), boxOf(f0)));
    for (const m of [f0, h4, h5, spur]) assert.equal(m.leaderDash, false, m.id);
    for (const m of [f0, h4, h5, spur]) assert.notEqual(m.showLabel, false, m.id);
    // The automatic ones: dashed, and clear of every moved box.
    for (const m of [h2, h3]) {
      if (m.showLabel === false) continue;
      assert.equal(m.leaderDash, true, m.id);
      for (const q of [f0, h4, h5, spur]) assert.ok(!overlap(boxOf(m), boxOf(q)), `${m.id} clear of ${q.id}`);
    }
    assert.ok([h2, h3].some((m) => m.showLabel !== false), 'an automatic callout found a place');
  });

  it('without moved callouts the automatic places are what they were, now with dashed leaders', () => {
    const a = [mk('f0', 50, 50), mk('H2', 30, 40)];
    const b = a.map((m) => ({ ...m }));
    placeMarkerLabels(a, frameOf(undefined));
    placeMarkerLabels(b, frameOf({}));
    assert.deepEqual(a, b);
    assert.ok(a.every((m) => m.leaderDash === true));
    // A box wider than the plot keeps its left edge in.
    assert.deepEqual(clampBox(-50, 10, W + 100, 20, W, H), { x: 4, y: 10 });
  });
});

// ---- labelPlaces against the display list ------------------------------------------------------------------------

type Rr = { k: 'rrect'; x: number; y: number; w: number; h: number; r: number };
type Path = { k: 'path'; stroke?: { dash?: number[] } };

/** The callouts' boxes and their leaders as the scene draws them (drawScene's list). */
function drawn(scene: FftScene) {
  const fig = canvasFigure(createRecordingContext([]), scene.traces, scene.figure, 900, 500, { isSiteDark: false, precomputedLayout: scene.layout, cursors: scene.cursors });
  const items: DisplayItem[] = [...walkItems(toDisplayList(fig, { overlay: true }).items)];
  const out: { box: Rr; dashed: boolean }[] = [];
  items.forEach((it, i) => {
    const prev = items[i - 1] as unknown as Path | undefined;
    if (it.k === 'rrect' && (it as unknown as Rr).r === 4 && (it as unknown as Rr).h === 20 && prev?.k === 'path') out.push({ box: it as unknown as Rr, dashed: !!prev.stroke?.dash?.length });
  });
  return { fig, out };
}

function checkPlaces(name: string, r: AnalysisResult, view: FftView, movedIds: string[]) {
  const scene = sceneFigure(r, view, englishWords, 900, 500, 'auto', null);
  const { fig, out } = drawn(scene);
  const places = labelPlaces(scene, (t, px) => fig.measure(t, `600 ${px}px ${MONO_FONT}`));
  assert.equal(places.length, out.length, `${name}: ${places.length} places, ${out.length} drawn`);
  assert.ok(places.length >= Math.max(2, movedIds.length + 1) || (name === 'intnoise' && places.length >= 1), name);
  places.forEach((p, i) => {
    const b = out[i].box;
    for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Math.abs(p[k] - b[k]) < 1e-6, `${name} ${p.id}.${k}: ${p[k]} vs ${b[k]}`);
    assert.equal(p.moved, movedIds.includes(p.id), `${name} ${p.id} moved`);
    assert.equal(out[i].dashed, !p.moved, `${name} ${p.id}: dashed only when automatic`);
  });
  for (const id of movedIds) assert.ok(places.some((p) => p.id === id), `${name}: ${id} shown`);
  // leaderDash: false exactly on the moved markers, true on every other shown one.
  for (const m of scene.figure.markers) {
    if (m.showLabel === false || m.labelDx === undefined) assert.equal(m.leaderDash, undefined, m.id);
    else assert.equal(m.leaderDash, !movedIds.includes(m.id), `${name} ${m.id}`);
  }
  return { scene, places };
}

describe('labelPlaces (U8c-1)', () => {
  const r = tone();
  it('spectrum: the boxes the display list draws, within 1e-6', () => {
    const { scene, places } = checkPlaces('spectrum', r, { ...VIEW, labels: { f0: [30, 40], H3: [-160, 20] } }, ['f0', 'H3']);
    const f0 = places.find((p) => p.id === 'f0')!;
    assert.ok(Math.abs(f0.x - f0.px - 30) < 1e-9 && Math.abs(f0.y - f0.py - 40) < 1e-9, 'f0 at its offset');
    // labelAt finds the topmost box under a point; dragLabel keeps the box inside the plot.
    assert.equal(labelAt(places, f0.x + 2, f0.y + 2)?.id, 'f0');
    assert.equal(labelAt(places, -100, -100), null);
    const [dx, dy] = dragLabel(scene, f0, { x: f0.x, y: f0.y }, { x: f0.x - 1e4, y: f0.y + 1e4 });
    assert.ok(Math.abs(f0.px + dx - (scene.sub.x + 4)) < 1e-9 && Math.abs(f0.py + dy + 20 - (scene.sub.y + scene.sub.height - 4)) < 1e-9);
    assert.deepEqual(dragLabel(scene, f0, { x: 0, y: 0 }, { x: 5, y: -3 }), [f0.x + 5 - f0.px, f0.y - 3 - f0.py]);
  });
  it('two-tone: f1 and an IMD product moved', () => {
    checkPlaces('two-tone', twoTone(), { ...VIEW, labels: { f1: [20, -60], IM0: [-150, -30] } }, ['f1', 'IM0']);
  });
  it('integrated noise: a pinned marker moved', () => {
    const k = r.tone.bin;
    const pinned = [
      { id: 'm1', bin: k, label: 'M1' },
      { id: 'm2', bin: Math.round(k * 4.5), label: 'M2' },
    ];
    checkPlaces('intnoise', r, { ...VIEW, tab: 'intnoise', pinned, labels: { 'pin-m1': [-90, 30] } }, ['pin-m1']);
  });
});

// ---- Exports ------------------------------------------------------------------------------------------------------

const num = '(-?[\\d.]+(?:e-?\\d+)?)';

describe('exports of moved callouts (U8c-1)', () => {
  const r = tone();
  const view: FftView = { ...VIEW, labels: { f0: [40, 30] } };
  const fig = exportFigureOf(r, view, englishWords, 'auto');
  const movedAt = fig.figure.markers.findIndex((m) => m.leaderDash === false);

  it('SVG: the moved caption at its offset from the pin (within 1 unit), its leader solid, the others dashed', async () => {
    assert.equal(fig.figure.markers[movedAt]?.id, 'f0');
    assert.deepEqual([fig.figure.markers[movedAt].labelDx, fig.figure.markers[movedAt].labelDy], [40, 30], 'not clamped at the export\'s size');
    const file = await runStepsAsync(figureFileSteps(fig, 'svg', 'u8c'));
    const svg = await file.blob.text();
    const lines = svg.split(/(?=<)/);
    const at = lines.findIndex((l) => /^<text [^>]*>f0 \(/.test(l));
    assert.ok(at > 0, 'the f0 caption');
    const tx = Number(new RegExp(`x="${num}"`).exec(lines[at])![1]);
    const ty = Number(new RegExp(`y="${num}"`).exec(lines[at])![1]);
    const paths = lines.slice(0, at).filter((l) => l.startsWith('<path'));
    const leader = paths[paths.length - 2];
    const pin = new RegExp(`d="M\\s*${num}[ ,]${num}`).exec(leader)!;
    const [px, py] = [Number(pin[1]), Number(pin[2])];
    assert.ok(Math.abs(tx - 6 - px - 40) <= 1, `caption x ${tx} pin ${px}`);
    assert.ok(Math.abs(ty - 10 - py - 30) <= 1, `caption y ${ty} pin ${py}`);
    assert.ok(!leader.includes('stroke-dasharray'), `solid leader: ${leader}`);
    // The H2 caption's leader (automatic) is dashed.
    const h2 = lines.findIndex((l) => /^<text [^>]*>H2 \(/.test(l));
    if (h2 > 0) {
      const p2 = lines.slice(0, h2).filter((l) => l.startsWith('<path'));
      assert.ok(p2[p2.length - 2].includes('stroke-dasharray'), 'H2 dashed');
    }
  });

  it('TikZ and matplotlib: dashed leaders on the automatic callouts only', async () => {
    const tex = await (await runStepsAsync(figureFileSteps(fig, 'tikz', 'u8c'))).blob.text();
    const draws = [...tex.matchAll(/\\draw\[([^\]]*)\] \(axis cs:[^)]*\) -- \(mk(\d+)\);/g)];
    assert.ok(draws.length >= 2, `${draws.length} leaders`);
    for (const d of draws) assert.equal(d[1].includes('dash pattern=on'), Number(d[2]) !== movedAt, d[0]);
    const zip = unzipSync(new Uint8Array(await (await runStepsAsync(figureFileSteps(fig, 'mpl', 'u8c'))).blob.arrayBuffer()));
    const py = strFromU8(zip[Object.keys(zip).find((k) => k.endsWith('.py'))!]);
    const notes = py.split('\n').filter((l) => l.includes('.annotate(') && l.includes('arrowstyle="-"') && l.includes('zorder=7'));
    // matplotlib annotates every labelled marker, those off the view too (clipped; they have no place, so no leaderDash).
    const shown = fig.figure.markers.filter((m) => m.showLabel !== false);
    assert.equal(notes.length, shown.length);
    notes.forEach((l, i) => assert.equal(l.includes('ls=(0, (3, 2))'), shown[i].leaderDash === true, l));
    const placed = shown.map((m, i) => (m.leaderDash !== undefined ? notes[i] : null)).filter((l): l is string => l !== null);
    assert.equal(placed.length, draws.length, 'the placed callouts are the ones TikZ draws');
    assert.equal(placed.filter((l) => !l.includes('ls=(0, (3, 2))')).length, 1, 'one solid leader: the moved one');
  });
});
