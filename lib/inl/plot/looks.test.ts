// Step P5a of docs/inl-dnl/milestones-4.md (D53): a trace's looks (width, dash, markers and their size, opacity, the
// legend name) on every golden case and trace: the goldens hold with no style and with explicit defaults; each property
// changes only that trace's items and only in that property; the legend's swatch draws the same look.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { dashOf, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import { LIGHT_THEME } from '../chart/theme';
import { lineStyleOf, TraceSink, type ChartStyle, type ChartTrace, type FrameOutput, type TraceStyle } from './frame';
import { restyle } from './restyle';
import hashes from './golden-charts.json';
import { canonicalItems, canonicalText, goldenCases, type GoldenCase } from './goldenCases';
import { chartLegend, LEGEND, legendEntries, legendItems } from './legend';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const NEW = '#123456';
type Row = Record<string, unknown> & { k?: string };

/** The items in drawing order as canonical JSON (clips as their rect only), as golden.test.ts flattens them. */
function flat(list: DisplayList): string[] {
  const out: string[] = [];
  const walk = (items: readonly DisplayItem[]) => {
    for (const it of items) {
      if (it.k === 'clip') {
        out.push(JSON.stringify(['clip', it.x, it.y, it.w, it.h]));
        walk(it.items);
      } else out.push(canonicalItems({ width: 0, height: 0, items: [it] })[1].json);
    }
  };
  walk(list.items);
  return out;
}

const parse = (s: string): Row => {
  const v = JSON.parse(s) as unknown;
  return Array.isArray(v) ? { k: 'cliprect' } : (v as Row);
};
/** An item of the trace coloured NEW. */
/** K27c (BL708): the Runs map's row names take their run's colour and nothing else of its look. */
const mapName = (o: Row): boolean => o.k === 'text' && o.align === 'right' && o.baseline === 'middle' && /^Run \d+$/.test(String(o.text));
const mine = (o: Row): boolean => !mapName(o) && (o.fill === NEW || o.color === NEW || (o.stroke as { color?: string } | undefined)?.color === NEW);
const points = (o: Row): number => {
  const xy = o.xy as Record<string, number[]> | undefined;
  return xy ? Object.values(xy)[0].length / 2 : 0;
};
const strokeOf = (o: Row) => o.stroke as { color: string; width: number; dash?: number[] } | undefined;
/** A copy without the named fields (top level, or in the stroke with `stroke.`). */
function without(o: Row, fields: string[]): string {
  const c = JSON.parse(JSON.stringify(o)) as Row;
  for (const f of fields) {
    if (f.startsWith('stroke.')) {
      const s = c.stroke as Record<string, unknown> | undefined;
      if (s) delete s[f.slice(7)];
    } else delete c[f];
  }
  return JSON.stringify(c);
}

type Built = FrameOutput & { list: DisplayList };
const build = (k: GoldenCase, traces: Record<string, TraceStyle>): Built => k.build({ style: { traces } }) as Built;

test('looks: the goldens hold with no style and with every trace\'s look given as drawn', () => {
  const known = hashes as Record<string, string>;
  let explicit = 0;
  for (const k of goldenCases()) {
    const base = k.build() as Built;
    const text = canonicalText(base.list);
    assert.equal(sha(text), known[k.name], `${k.name}: no style`);
    // Every trace at once, in its own look: hidden false, opacity 1, its own name, and its drawn width, dash, markers
    // and size where every item of the trace is drawn alike.
    const traces: Record<string, TraceStyle> = {};
    for (const t of base.traces) {
      const s: TraceStyle = { hidden: false, opacity: 1, label: t.label };
      const items = flat(build(k, { [t.id]: { colour: NEW } }).list).map(parse).filter(mine);
      const lines = items.filter((o) => o.k === 'path' && strokeOf(o));
      const marks = items.filter((o) => o.k === 'markers');
      const d = t.drawn ?? {};
      if (lines.length && d.width !== undefined && lines.every((o) => strokeOf(o)!.width === d.width)) s.width = d.width;
      if (lines.length && d.dash !== undefined && lines.every((o) => lineStyleOf(strokeOf(o)!.dash) === d.dash)) s.dash = d.dash;
      if (marks.length && d.markerSize !== undefined && marks.every((o) => o.size === d.markerSize && o.shape === d.marker)) {
        s.marker = d.marker;
        s.markerSize = d.markerSize;
      } else if (t.kind === 'line' && lines.length && !marks.length && d.marker === 'none') s.marker = 'none';
      if (s.width !== undefined || s.dash !== undefined || s.marker !== undefined) explicit++;
      traces[t.id] = s;
    }
    const styled = k.build({ style: { traces } }) as Built;
    assert.equal(canonicalText(styled.list), text, `${k.name}: explicit defaults ${JSON.stringify(traces).slice(0, 300)}`);
    assert.deepEqual(styled.traces.map((t) => t.label), base.traces.map((t) => t.label), `${k.name}: own names`);
  }
  assert.ok(explicit >= 80, `${explicit} traces with a drawn look given back`);
});

/** One property's check: the changed rows of `got` against `ref` (both coloured NEW on the trace). */
function onlyIn(name: string, ref: Row[], got: Row[], field: string[], ok: (a: Row, b: Row) => boolean): number {
  assert.equal(got.length, ref.length, `${name}: every item kept`);
  let changed = 0;
  for (let i = 0; i < ref.length; i++) {
    const a = ref[i];
    const b = got[i];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    changed++;
    assert.ok(mine(a) && mine(b), `${name}: item ${i} is the trace's: ${JSON.stringify(b).slice(0, 160)}`);
    assert.equal(without(b, field), without(a, field), `${name}: item ${i} changes only ${field.join()}`);
    assert.ok(ok(a, b), `${name}: item ${i} ${JSON.stringify(b).slice(0, 200)}`);
  }
  return changed;
}

test('looks: on every golden case and trace each property changes only that trace\'s items, and only in that property', () => {
  const tally: Record<string, number> = { width: 0, dash: 0, opacity: 0, size: 0, shape: 0, added: 0, none: 0, label: 0 };
  for (const k of goldenCases()) {
    const base = k.build() as Built;
    for (const t of base.traces) {
      const n = `${k.name} ${t.id} (${t.kind})`;
      const refBuilt = build(k, { [t.id]: { colour: NEW } });
      const ref = flat(refBuilt.list).map(parse);
      const at = (s: TraceStyle) => flat(build(k, { [t.id]: { colour: NEW, ...s } }).list).map(parse);
      const lines = ref.filter((o) => mine(o) && o.k === 'path' && strokeOf(o));
      const marks = ref.filter((o) => mine(o) && o.k === 'markers');
      const strokes = t.kind === 'line' || t.kind === 'guide';
      const symbols = t.kind === 'line' || t.kind === 'points';

      // Width: the stroked lines of a line or guide trace, nothing else.
      const w = onlyIn(`${n} width`, ref, at({ width: 3.25 }), ['stroke.width'], (_, b) => b.k === 'path' && strokeOf(b)!.width === 3.25);
      if (!strokes) assert.equal(w, 0, `${n}: a width changes nothing on a ${t.kind} trace`);
      else assert.equal(w, lines.filter((o) => strokeOf(o)!.width !== 3.25).length, `${n}: every line takes the width`);
      tally.width += w;

      // Dash: the same lines, dash-dot (and solid takes a dash away).
      const dd = onlyIn(`${n} dash`, ref, at({ dash: 'dashdot' }), ['stroke.dash'], (_, b) => JSON.stringify(strokeOf(b)!.dash) === JSON.stringify(dashOf('dashdot')));
      if (!strokes) assert.equal(dd, 0, `${n}: a dash changes nothing on a ${t.kind} trace`);
      else assert.equal(dd, lines.length, `${n}: every line takes the dash`);
      onlyIn(`${n} solid`, ref, at({ dash: 'solid' }), ['stroke.dash'], (_, b) => strokeOf(b)!.dash === undefined);
      tally.dash += dd;

      // Opacity: every item of the trace, its alpha multiplied.
      const op = onlyIn(`${n} opacity`, ref, at({ opacity: 0.5 }), ['alpha'], (a, b) => b.alpha === ((a.alpha as number | undefined) ?? 1) * 0.5);
      assert.equal(op, ref.filter(mine).length, `${n}: every item of the trace is fainter`);
      tally.opacity += op;

      // Marker size: the trace's own markers.
      const sz = onlyIn(`${n} marker size`, ref, at({ markerSize: 7 }), ['size'], (_, b) => b.k === 'markers' && b.size === 7);
      assert.equal(sz, symbols ? marks.filter((o) => o.size !== 7).length : 0, `${n}: marker size`);
      tally.size += sz;

      // A points trace: its symbol reshaped, `none` leaves it.
      if (t.kind !== 'line') {
        const sh = onlyIn(`${n} marker`, ref, at({ marker: 'diamond' }), ['shape'], (_, b) => b.k === 'markers' && b.shape === 'diamond');
        assert.equal(sh, t.kind === 'points' ? marks.filter((o) => o.shape !== 'diamond').length : 0, `${n}: marker shape`);
        assert.equal(onlyIn(`${n} none`, ref, at({ marker: 'none' }), [], () => false), 0, `${n}: none leaves a ${t.kind} trace`);
        tally.shape += sh;
      } else {
        // A line trace: its own markers reshaped, else markers added after each of its lines; the other items as they were.
        const noMarks = (rows: Row[]) => rows.filter((o) => !(mine(o) && o.k === 'markers')).map((o) => JSON.stringify(o));
        const got = at({ marker: 'diamond', markerSize: 4 });
        assert.deepEqual(noMarks(got), noMarks(ref), `${n}: markers leave every other item`);
        const gm = got.filter((o) => mine(o) && o.k === 'markers');
        assert.ok(gm.every((o) => o.shape === 'diamond' && o.size === 4), `${n}: in the look`);
        const want = marks.length ? marks.reduce((s, o) => s + points(o), 0) : lines.reduce((s, o) => s + points(o), 0);
        assert.equal(gm.reduce((s, o) => s + points(o), 0), want, `${n}: markers counted`);
        if (!marks.length) {
          assert.equal(gm.length, lines.length, `${n}: one markers item per line`);
          got.forEach((o, i) => {
            if (mine(o) && o.k === 'markers') {
              const p = got[i - 1];
              assert.ok(p.k === 'path' && JSON.stringify(p.xy) === JSON.stringify(o.xy), `${n}: markers after their line, at its points`);
              assert.equal(o.alpha, p.alpha, `${n}: the line's alpha`);
            }
          });
          tally.added += gm.length;
        } else tally.shape += gm.length;
        const gone = at({ marker: 'none' });
        assert.deepEqual(noMarks(gone), noMarks(ref), `${n}: none leaves every other item`);
        assert.equal(gone.filter((o) => mine(o) && o.k === 'markers').length, 0, `${n}: none takes its markers away`);
        tally.none += marks.length;
      }

      // The name: the list as it was, the trace renamed.
      const named = build(k, { [t.id]: { colour: NEW, label: 'Renamed' } });
      assert.deepEqual(flat(named.list), flat(refBuilt.list), `${n}: a name changes no item`);
      assert.equal(named.traces.find((x) => x.id === t.id)!.label, 'Renamed', `${n}: renamed`);
      tally.label++;
    }
  }
  for (const [p, c] of Object.entries(tally)) assert.ok(c >= 10, `${p}: ${c} items checked`);
});

/** The legend's items of one row: the swatch's (inside its rect) and its name. */
function swatchItems(items: readonly DisplayItem[], r: { swatch: { x: number; y: number; w: number; h: number } }): DisplayItem[] {
  const s = r.swatch;
  const inside = (x: number, y: number) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
  return items.filter((it) => (it.k === 'rect' && inside(it.x, it.y)) || ((it.k === 'path' || it.k === 'markers') && inside(it.xy[0], it.xy[1])));
}

test('looks: the legend\'s swatch and name follow the look on every golden case and trace', () => {
  let rows = 0;
  for (const k of goldenCases()) {
    const base = k.build() as Built;
    for (const t of base.traces) {
      const look: TraceStyle = { colour: NEW, width: 2.5, dash: 'dotted', marker: 'square', markerSize: 9, opacity: 0.4, label: 'Mine' };
      const style: ChartStyle = { traces: { [t.id]: look } };
      const g = k.build({ style }) as Built;
      const L = chartLegend(g, g.list.items, style, null);
      const r = L?.rows.find((x) => x.id === t.id);
      if (!L || !r) continue;
      rows++;
      assert.equal(r.label, 'Mine', `${k.name} ${t.id}: the name`);
      const sw = swatchItems(legendItems(L, LIGHT_THEME), r);
      const n = `${k.name} ${t.id} (${t.kind})`;
      for (const it of sw) assert.ok('alpha' in it && Math.abs((it.alpha ?? 1) - (t.kind === 'bars' ? 0.85 : t.kind === 'band' ? 0.35 : 1) * 0.4) < 1e-12, `${n}: faded`);
      if (t.kind === 'bars' || t.kind === 'band') {
        assert.ok(sw.length === 1 && sw[0].k === 'rect' && sw[0].fill === NEW, n);
      } else if (t.kind === 'points') {
        assert.ok(sw.length === 1 && sw[0].k === 'markers' && sw[0].shape === 'square' && sw[0].size === LEGEND.markerMax && sw[0].color === NEW, n);
      } else {
        const path = sw.find((it) => it.k === 'path');
        assert.ok(path && path.k === 'path' && path.stroke!.width === 2.5 && path.stroke!.color === NEW, `${n}: the line`);
        assert.deepEqual(path.stroke!.dash, dashOf('dotted'), `${n}: dotted`);
        const m = sw.find((it) => it.k === 'markers');
        if (t.kind === 'line') assert.ok(m && m.k === 'markers' && m.shape === 'square' && m.size === LEGEND.markerMax, `${n}: the marker`);
        else assert.equal(m, undefined, `${n}: a guide draws no marker`);
      }
      // Solid takes a guide's dash away; no marker keeps a line plain.
      const e = legendEntries(g.traces, { traces: { [t.id]: { dash: 'solid', marker: 'none' } } }).find((x) => x.id === t.id)!;
      assert.equal(e.dash, 'solid');
    }
  }
  assert.ok(rows >= 120, `${rows} legend rows checked`);
});

test('looks: restyle and the sink on hand-made items (clips, alpha, a line\'s own markers after its path)', () => {
  const path: DisplayItem = { k: 'path', xy: Float64Array.of(0, 0, 1, 1, 2, 0), stroke: { color: '#111', width: 1, dash: [2, 2] }, alpha: 0.8 };
  const clip: DisplayItem = { k: 'clip', x: 0, y: 0, w: 9, h: 9, items: [path] };
  const r = restyle(clip, { width: 2, dash: 'solid', opacity: 0.5 }, 'line');
  assert.ok(r.k === 'clip' && r.items[0].k === 'path');
  const p = r.items[0];
  assert.ok(p.k === 'path' && p.stroke!.width === 2 && p.stroke!.dash === undefined && p.alpha === 0.4);
  assert.equal((path as { stroke: { width: number } }).stroke.width, 1, 'the original is not changed');
  assert.equal(restyle(path, { width: 2 }, 'band'), path, 'a band has no lines to widen');
  // Own markers after the path: the added ones are taken out again, the own ones reshaped.
  const out: DisplayItem[] = [];
  const t = new TraceSink({ traces: { a: { marker: 'cross' } } }, null);
  t.add('a', 'A', 'line', '#111', 'main');
  t.put(out, 'a', path);
  assert.equal(out.length, 2);
  t.put(out, 'a', { k: 'markers', shape: 'circle', xy: Float64Array.of(5, 5), size: 2, color: '#111' });
  assert.deepEqual(out.map((it) => it.k), ['path', 'markers']);
  assert.ok(out[1].k === 'markers' && out[1].shape === 'cross' && out[1].xy.length === 2);
  t.put(out, 'a', path);
  assert.equal(out.length, 3, 'no markers added once its own came');
  assert.deepEqual(t.traces[0].drawn, { width: 1, marker: 'circle', markerSize: 2 }, 'drawn: dash [2, 2] is none of the line styles');
  const named = new TraceSink({ traces: { a: { label: 'Own name' } } }, { a: 'Page name' });
  named.add('a', 'A', 'line', '#111', 'main');
  assert.equal(named.traces[0].label, 'Own name');
  const traces: ChartTrace[] = [{ id: 'a', label: 'A', kind: 'guide', colour: '#111', panel: 'main' }];
  assert.deepEqual(legendEntries(traces, null), [{ id: 'a', label: 'A', colour: '#111', kind: 'guide', hidden: false }], 'no look, no extra fields');
});
