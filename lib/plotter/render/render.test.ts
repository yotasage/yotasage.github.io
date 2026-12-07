// Step P3b1 of docs/plotter/plan.md: the renderer split out of engine.ts draws exactly what the engine drew, the
// layout snapshot survives structuredClone, and movedFrameTransform maps a frame as the axes do.
//
// golden.json holds, per fixture of renderFixtures.ts, the number of recorded operations and the SHA-256 of their
// JSON. It was recorded from the engine of 6da5f79 (base layer, then drawHoveredTraceOverlay for the hover
// fixtures) before the split, with the same fixtures and recording context, and matched by the split renderer in
// a4cae97; F51 (the self-hosted font names) then changed the `font` assignments only and golden.json was rewritten; U4a (the tick rules of ticks.ts, minor tick marks, grid and spines on device pixels) rewrote it again, and U6b (colours that reach 3:1 on the canvas: the dark spine, the examples' lime and orange, the figure themes' palettes; the same number of operations in every fixture) once more. E1 (the base layer drawn through the scene's display list) changed only the order and number of state assignments, saves and restores: every paint call of every fixture draws the same path or text with the same effective state (colour, width, dash, alpha, font, transform, clip, shadow), compared on GOLDEN_DUMP before and after (notes-E1.md), and golden.json was rewritten; O2e (the eye's phase as one remainder of a non-negative time, more exact) moved the uniform eye's points by at most 2.3e-13 px (eye-uniform rewritten, every other fixture the same). CP3 (CI on Node 22) hashes every number rounded to 1e-6, so last-bit differences of the maths between V8 versions do not count; golden.json was rewritten from the same drawing (the unrounded recording matched it on the workstation first). `UPDATE_GOLDEN=1 npm test` rewrites it
// from the current renderer (only for an intended change in what is drawn); `GOLDEN_DUMP=<folder>` writes each
// fixture's operations there for a diff.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { AxisDomain, mapValueToPx } from '../layout';
import { PLOT_THEMES, type ResolvedTrace } from '../types';
import { renderPlotBaseCanvas } from './base';
import { MONO_FONT } from './ctx';
import { loadPlotFontsInDocument, loadPlotFontsInWorker, PLOT_FONT_FACES, PLOT_MONO, PLOT_SANS } from './fonts';
import { movedFrameTransform, type AxisView } from './present';
import { createRecordingCanvas, createRecordingContext, type RecordedOp } from './recording';
import { renderFixtures, type RenderFixture } from './renderFixtures';
import { layoutOfSnapshot, snapshotOf } from './snapshot';

const GOLDEN = join(process.cwd(), 'lib', 'plotter', 'render', 'golden.json');

// The eye's persistence image is put into image data (the engine checked `typeof ImageData`).
(globalThis as Record<string, unknown>).ImageData ??= class {};

function record(fx: RenderFixture): { ops: RecordedOp[]; layout: ReturnType<typeof renderPlotBaseCanvas> } {
  const ops: RecordedOp[] = [];
  const ctx = createRecordingContext(ops, undefined, fx.scale);
  const layout = renderPlotBaseCanvas(ctx, fx.traces, fx.figure, fx.width, fx.height, {
    isSiteDark: fx.isSiteDark,
    transparentBg: fx.transparentBg,
    cursors: fx.cursors,
    hoveredTraceId: fx.hoveredTraceId,
  });
  return { ops, layout };
}

test('the renderer records the same operations as the engine of 6da5f79, in every mode', () => {
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, { ops: number; sha256: string }>;
  const dump = process.env.GOLDEN_DUMP;
  if (dump) mkdirSync(dump, { recursive: true });
  const now: typeof golden = {};
  const fixtures = renderFixtures();
  assert.deepEqual(fixtures.map((f) => f.name).sort(), Object.keys(golden).sort(), 'the fixtures are the recorded ones');
  for (const fx of fixtures) {
    const { ops } = record(fx);
    // Numbers to a millionth (of a pixel, mostly): far below anything drawn, and above the last-bit differences of
    // Math.log10/pow between V8 versions (CI's Node 22 against the workstation's newer Node gave another hash).
    const json = JSON.stringify(ops, (_k, v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 + 0 : v));
    now[fx.name] = { ops: ops.length, sha256: createHash('sha256').update(json).digest('hex') };
    if (dump) writeFileSync(join(dump, `${fx.name}.json`), json.replace(/\],\[/g, '],\n['));
  }
  if (process.env.UPDATE_GOLDEN === '1') {
    writeFileSync(GOLDEN, JSON.stringify(now, null, 1) + '\n');
    return;
  }
  for (const name of Object.keys(golden)) assert.deepEqual(now[name], golden[name], `fixture ${name}`);
});

test('the fixtures cover every mode and extra (the recordings contain what each draws)', () => {
  const byName = new Map(renderFixtures().map((f) => [f.name, f]));
  const texts = (name: string) => record(byName.get(name)!).ops.filter((o) => o[0] === 'fillText').map((o) => String(o[1]));
  const count = (name: string, op: string) => record(byName.get(name)!).ops.filter((o) => o[0] === op).length;
  assert.ok(count('eye', 'drawImage') === 1, 'the eye draws its persistence image');
  assert.ok(count('eye-uniform', 'drawImage') === 0, 'the uniform eye draws strokes');
  assert.ok(texts('decoders').some((t) => /^0x[0-9A-F]{2}$/.test(t)), 'the SPI decoder draws its frames');
  assert.ok(count('line-hover', 'stroke') > count('line', 'stroke') - 10, 'the hover fixture draws');
  for (const name of byName.keys()) assert.ok(count(name, 'stroke') + count(name, 'fill') + count(name, 'fillRect') > 3, name);
});

test('the layout snapshot survives structuredClone and gives the layout back', () => {
  for (const fx of renderFixtures()) {
    const { layout } = record(fx);
    const snap = snapshotOf(layout);
    const clone = structuredClone(snap);
    assert.deepEqual(clone, snap, fx.name);
    const byId = new Map<string, ResolvedTrace>(fx.traces.map((t) => [t.config.id, t]));
    const back = layoutOfSnapshot(clone, byId);
    const { subplots, cachedHistogram, cachedEye, cachedMiniFft: _m, ...rest } = layout;
    const { subplots: bSubs, cachedHistogram: bHist, cachedEye: bEye, cachedMiniFft: _b, ...bRest } = back;
    assert.deepEqual(bRest, rest, fx.name);
    assert.equal(bSubs.length, subplots.length);
    subplots.forEach((s, i) => {
      const b = bSubs[i];
      assert.ok(b.traces.length === s.traces.length && b.traces.every((t, k) => t === s.traces[k]), `${fx.name} traces`);
      const { traces: _t, ...sr } = s;
      const { traces: _u, ...br } = b;
      assert.deepEqual(br, sr, `${fx.name} subplot ${i}`);
    });
    assert.deepEqual(bHist ?? null, cachedHistogram ?? null, `${fx.name} histogram`);
    assert.deepEqual(bEye?.metrics ?? null, cachedEye?.metrics ?? null, `${fx.name} eye metrics`);
    assert.ok(JSON.stringify(snap).length < 40_000, `${fx.name} snapshot size`);
  }
});

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('movedFrameTransform maps every value as the axes do (brute force)', () => {
  const r = rng(7);
  const dom = (v: AxisView): AxisDomain => ({ ...v, ticks: [], minorTicks: [] });
  for (let k = 0; k < 4000; k++) {
    const log = k % 3 === 0;
    const view = (): AxisView => {
      if (log) {
        const lo = 10 ** (r() * 12 - 9);
        return { min: lo, max: lo * 10 ** (0.05 + r() * 6), log };
      }
      const scale = 10 ** Math.floor(r() * 12 - 6);
      const lo = (r() - 0.5) * 10 * scale;
      return { min: lo, max: lo + (0.01 + r() * 5) * scale, log };
    };
    const rect = { x: r() * 200, y: r() * 200, width: 20 + r() * 1800, height: 20 + r() * 900 };
    const fx = view();
    const tx = view();
    const withY = k % 2 === 0;
    const fy = withY ? view() : null;
    const ty = withY ? view() : null;
    const m = movedFrameTransform(rect, fx, tx, fy, ty);
    if (!m) throw new Error(`case ${k}: no transform`);
    for (let j = 0; j < 8; j++) {
      const u = r() * 1.4 - 0.2;
      const vx = log ? 10 ** (Math.log10(fx.min) + u * Math.log10(fx.max / fx.min)) : fx.min + u * (fx.max - fx.min);
      const p0 = mapValueToPx(vx, dom(fx), rect.x, rect.width);
      const p1 = mapValueToPx(vx, dom(tx), rect.x, rect.width);
      const tol: number = 1e-6 * (Math.abs(p1) + Math.abs(m.sx * p0) + 1);
      assert.ok(Math.abs(m.sx * p0 + m.tx - p1) <= tol, `X case ${k}: ${m.sx * p0 + m.tx} vs ${p1}`);
      if (fy && ty) {
        const vy = log ? 10 ** (Math.log10(fy.min) + u * Math.log10(fy.max / fy.min)) : fy.min + u * (fy.max - fy.min);
        const q0 = mapValueToPx(vy, dom(fy), rect.y, rect.height, true);
        const q1 = mapValueToPx(vy, dom(ty), rect.y, rect.height, true);
        const tolY: number = 1e-6 * (Math.abs(q1) + Math.abs(m.sy * q0) + 1);
        assert.ok(Math.abs(m.sy * q0 + m.ty - q1) <= tolY, `Y case ${k}: ${m.sy * q0 + m.ty} vs ${q1}`);
      } else {
        assert.equal(m.sy, 1);
        assert.equal(m.ty, 0);
      }
    }
  }
  const rect = { x: 0, y: 0, width: 100, height: 100 };
  const lin = { min: 0, max: 1, log: false };
  assert.equal(movedFrameTransform(rect, lin, { min: 1, max: 1, log: false }), null, 'zero span');
  assert.equal(movedFrameTransform(rect, lin, { min: 0, max: 1, log: true }), null, 'linear to log');
  assert.equal(movedFrameTransform(rect, { min: 0, max: 10, log: true }, { min: 1, max: 10, log: true }), null, 'log of 0');
  assert.deepEqual(movedFrameTransform(rect, lin, lin, lin, lin), { sx: 1, sy: 1, tx: 0, ty: 0 }, 'unmoved');
});

test('the recording context keeps state and describes objects stably', () => {
  const ops: RecordedOp[] = [];
  const ctx = createRecordingContext(ops, undefined, 2);
  ctx.font = '700 10px Inter';
  assert.equal(ctx.measureText('abcd').width, 24);
  ctx.save();
  ctx.font = '20px x';
  ctx.scale(2, 2);
  assert.equal(ctx.getTransform().a, 4);
  ctx.restore();
  assert.equal(ctx.font, '700 10px Inter');
  assert.equal(ctx.getTransform().a, 2);
  const g = ctx.createLinearGradient(0, 0, 1, 1);
  g.addColorStop(0, 'red');
  ctx.fillStyle = g;
  const c = createRecordingCanvas(4, 3);
  c.getContext('2d').fillRect(0, 0, 1, 1);
  ctx.drawImage(c as unknown as CanvasImageSource, 0, 0);
  assert.deepEqual(ops.slice(-4), [
    ['createLinearGradient', 0, 0, 1, 1],
    ['LinearGradient#1.addColorStop', 0, 'red'],
    ['=', 'fillStyle', 'LinearGradient#1'],
    ['drawImage', 'canvas 4x3 ["fillRect",0,0,1,1]', 0, 0],
  ]);
});

test('the plot names the self-hosted faces first and lists them as the CSS declares them (F51)', () => {
  const css = readFileSync(join(process.cwd(), 'styles', 'design-system.css'), 'utf8');
  const rules = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => {
    const get = (k: string) => (new RegExp(`${k}:\s*([^;]*);`).exec(m[1])?.[1] ?? '').replace(/\s+/g, ' ').trim();
    return {
      family: get('font-family').replace(/'/g, ''),
      style: get('font-style'),
      weight: get('font-weight'),
      url: /url\('([^']*)'\)/.exec(m[1])?.[1] ?? '',
      unicodeRange: get('unicode-range'),
    };
  });
  const sort = (a: { url: string }, b: { url: string }) => a.url.localeCompare(b.url);
  assert.deepEqual([...PLOT_FONT_FACES].sort(sort), rules.filter((r) => /Inter|JetBrains/.test(r.family)).sort(sort));
  for (const f of PLOT_FONT_FACES) assert.ok(existsSync(join(process.cwd(), 'public', f.url)), f.url);
  assert.ok(MONO_FONT.startsWith(`"${PLOT_MONO}", "JetBrains Mono"`), MONO_FONT);
  for (const id of Object.keys(PLOT_THEMES) as (keyof typeof PLOT_THEMES)[]) {
    const fam = PLOT_THEMES[id].fontFamily;
    if (/"Inter"/.test(fam)) assert.ok(fam.indexOf(`"${PLOT_SANS}"`) >= 0 && fam.indexOf(`"${PLOT_SANS}"`) < fam.indexOf('"Inter"'), fam);
    if (/"JetBrains Mono"/.test(fam)) assert.ok(fam.indexOf(`"${PLOT_MONO}"`) < fam.indexOf('"JetBrains Mono"'), fam);
  }
});

test('the worker adds and loads every face before use; the page loads each family once (F51)', async () => {
  const added: { family: string; source: string; d: FontFaceDescriptors | undefined }[] = [];
  class FakeFace {
    constructor(public family: string, public source: string, public d?: FontFaceDescriptors) {}
    load(): Promise<this> {
      return this.source.includes('italic') ? Promise.reject(new Error('offline')) : Promise.resolve(this);
    }
  }
  const set = {
    load: async () => [],
    add: (f: FontFace) => void added.push({ family: f.family, source: (f as unknown as FakeFace).source, d: (f as unknown as FakeFace).d }),
  };
  const n = await loadPlotFontsInWorker(set, FakeFace as unknown as typeof FontFace, 'https://example.test/plotter/main');
  assert.equal(n, PLOT_FONT_FACES.length - 1, 'the failing face is skipped, not thrown');
  assert.equal(added.length, PLOT_FONT_FACES.length);
  assert.ok(added.every((a) => a.source.startsWith('url(https://example.test/fonts/') && a.d?.unicodeRange));
  const loads: string[] = [];
  const doc = { load: async (font: string, text?: string) => void loads.push(`${font}|${text}`), add: () => undefined };
  await Promise.all([loadPlotFontsInDocument(doc), loadPlotFontsInDocument(doc)]);
  assert.deepEqual(loads.sort(), [
    `italic 400 16px "${PLOT_SANS}"|Aā`,
    `normal 400 16px "${PLOT_SANS}"|Aā`,
    `normal 400 16px "${PLOT_MONO}"|Aā`,
  ]);
});
