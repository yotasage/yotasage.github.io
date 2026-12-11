// U8c-2 (D42): the callouts' grip (labelMarks.ts `labelGrip`) on a stand-in canvas and window: a press takes the
// callout under it, a drag stores one `label` action at the dragged offset (clamped inside the plot) on release, a move
// under 1 px stores nothing, a cancel or Escape stores nothing and draws the stored places again, a double click puts a
// moved callout back (and is not taken on an automatic one), nothing is pressable when the host is off, and
// `labelsText` is PlotStage's `data-labels`.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import type { AnalysisResult } from '../types';
import { englishWords, type FftView } from './figure';
import { labelGrip, labelPlaces, labelsText, sceneFigure, type FftScene, type LabelHost } from './scene';
import { defaultDoc } from '../state/doc';
import type { EditAction } from '../state/store';

/** U8d-1: the grip dispatches the store's `edit` (lib/fft/state/labelEdits.ts); read back as the callout it changed. */
function asLabel(a: EditAction, labels: FftView['labels']) {
  const before = { ...defaultDoc(), ...(labels ? { labels: { spectrum: labels } } : {}) };
  const after = a.edit(before).labels?.spectrum ?? {};
  const was = labels ?? {};
  const id = [...new Set([...Object.keys(was), ...Object.keys(after)])].find((k) => JSON.stringify(was[k]) !== JSON.stringify(after[k]))!;
  return { type: 'label', tab: 'spectrum', id, at: after[id] ?? null, label: a.label };
}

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

type Listener = (e: unknown) => void;

/** A window with animation frames run on `flush` and key listeners, and a canvas with a dataset. */
function stage() {
  const frames: (() => void)[] = [];
  const keys = new Set<Listener>();
  (globalThis as Record<string, unknown>).window = {
    requestAnimationFrame: (f: () => void) => frames.push(f),
    cancelAnimationFrame: (id: number) => {
      if (id) frames[id - 1] = () => {};
    },
    addEventListener: (t: string, f: Listener) => t === 'keydown' && keys.add(f),
    removeEventListener: (t: string, f: Listener) => t === 'keydown' && keys.delete(f),
  };
  const moves = new Set<Listener>();
  const canvas = {
    dataset: {} as Record<string, string>,
    addEventListener: (_: string, f: Listener) => moves.add(f),
    removeEventListener: (_: string, f: Listener) => moves.delete(f),
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  return {
    canvas,
    flush: () => frames.splice(0).forEach((f) => f()),
    key: (key: string) => [...keys].forEach((f) => f({ key, preventDefault() {}, stopPropagation() {} })),
    hover: (x: number, y: number) => [...moves].forEach((f) => f({ buttons: 0, clientX: x, clientY: y })),
    listeners: () => keys.size + moves.size,
  };
}

function setup(labels?: FftView['labels'], on = true) {
  const scene: FftScene = sceneFigure(tone(), { ...VIEW, labels }, englishWords, 900, 500, 'auto', null);
  const painted: (Record<string, readonly [number, number]> | undefined)[] = [];
  const sent: unknown[] = [];
  const host = {
    current: {
      on: () => on,
      scene,
      tab: 'spectrum',
      record: labels,
      paint: (l) => painted.push(l),
      dispatch: (a) => sent.push(asLabel(a, labels)),
    } as LabelHost,
  };
  const s = stage();
  const grip = labelGrip(host, s.canvas as unknown as HTMLCanvasElement);
  const places = labelPlaces(scene);
  return { scene, grip, places, painted, sent, s };
}

describe('labelGrip (U8c-2)', () => {
  it('a drag stores one entry at the dragged offset, drawn live once per frame', () => {
    const { grip, places, painted, sent, s } = setup();
    const h3 = places.find((p) => p.id === 'H3')!;
    const p0 = { x: h3.x + 5, y: h3.y + 5 };
    assert.equal(grip.hit(p0.x, p0.y)?.id, 'H3');
    grip.start(h3, p0);
    assert.equal(s.canvas.dataset.label, 'drag');
    assert.equal(s.canvas.dataset.labelPress, '1');
    grip.move(p0.x - 30, p0.y - 20);
    grip.move(p0.x - 60, p0.y - 40);
    s.flush();
    assert.equal(painted.length, 1, 'one frame for two moves');
    assert.deepEqual(painted[0]?.H3, [h3.x - 60 - h3.px, h3.y - 40 - h3.py]);
    grip.end(false);
    assert.deepEqual(sent, [{ type: 'label', tab: 'spectrum', id: 'H3', at: [h3.x - 60 - h3.px, h3.y - 40 - h3.py], label: { key: 'fft.undo.labelMove', params: { name: 'H3' } } }]);
    assert.equal(s.canvas.dataset.label, '1');
    assert.equal(s.listeners(), 1, 'the key listener goes with the drag');
  });
  it('a drag past the plot stays 4 px inside it', () => {
    const { scene, grip, places, sent } = setup();
    const f0 = places.find((p) => p.id === 'f0')!;
    grip.start(f0, { x: f0.x, y: f0.y });
    grip.move(f0.x + 1e4, f0.y - 1e4);
    grip.end(false);
    const at = (sent[0] as { at: [number, number] }).at;
    assert.ok(Math.abs(f0.px + at[0] + f0.w - (scene.sub.x + scene.sub.width - 4)) < 1e-9);
    assert.ok(Math.abs(f0.py + at[1] - (scene.sub.y + 4)) < 1e-9);
  });
  it('under 1 px, a cancel or Escape stores nothing; a cancel after a move draws the stored places again', () => {
    const { grip, places, painted, sent, s } = setup();
    const h2 = places.find((p) => p.id === 'H2')!;
    grip.start(h2, { x: h2.x, y: h2.y });
    grip.move(h2.x + 0.5, h2.y + 0.5);
    grip.end(false);
    grip.start(h2, { x: h2.x, y: h2.y });
    grip.move(h2.x + 40, h2.y);
    grip.end(true);
    assert.deepEqual(painted, [undefined]);
    grip.start(h2, { x: h2.x, y: h2.y });
    grip.move(h2.x + 40, h2.y);
    s.key('Escape');
    grip.end(false);
    assert.equal(sent.length, 0);
    assert.deepEqual(painted, [undefined, undefined]);
  });
  it('a double click puts a moved callout back; an automatic one is left to Fit', () => {
    const { grip, places, sent } = setup({ H3: [-60, -40] });
    const h3 = places.find((p) => p.id === 'H3')!;
    const f0 = places.find((p) => p.id === 'f0')!;
    assert.equal(h3.moved, true);
    assert.equal(grip.reset(f0.x + 2, f0.y + 2), false);
    assert.equal(grip.reset(h3.x + 2, h3.y + 2), true);
    assert.deepEqual(sent, [{ type: 'label', tab: 'spectrum', id: 'H3', at: null, label: { key: 'fft.undo.labelReset', params: { name: 'H3' } } }]);
  });
  it('the hand over a callout, none beside it or with another tool; dispose removes the listeners', () => {
    const on = setup();
    const f0 = on.places.find((p) => p.id === 'f0')!;
    on.s.hover(f0.x + 2, f0.y + 2);
    assert.equal(on.s.canvas.dataset.label, '1');
    on.s.hover(-50, -50);
    assert.equal(on.s.canvas.dataset.label, undefined);
    on.grip.dispose();
    assert.equal(on.s.listeners(), 0);
    const off = setup(undefined, false);
    assert.equal(off.grip.hit(f0.x + 2, f0.y + 2), null);
  });
  it('labelsText: "id|x|y|w|h|m;…" to 0.1 px, m 1 on the moved ones', () => {
    const { scene, places } = setup({ H3: [-60, -40] });
    const rows = labelsText(scene).split(';').map((r) => r.split('|'));
    assert.equal(rows.length, places.length);
    rows.forEach((r, i) => {
      assert.equal(r[0], places[i].id);
      assert.ok(Math.abs(Number(r[1]) - places[i].x) <= 0.05 && Math.abs(Number(r[2]) - places[i].y) <= 0.05);
      assert.equal(r[5], places[i].moved ? '1' : '0');
    });
    assert.ok(rows.some((r) => r[0] === 'H3' && r[5] === '1'));
  });
});
