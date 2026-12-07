// N3: linked cursors across lanes (linkedCursors.ts, laneGroups.ts): the values at A and B are `sampleAtX` of every
// visible analog trace, each linked lane gets its tags inside it without overlaps, a crowded lane shows its first
// trace, the dock's lanes (from the figure alone) are the layout's, and the exports' display list carries the tags.
import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleAtX } from './measurements';
import { canvasFigure } from './render/base';
import { createRecordingContext } from './render/recording';
import { renderFixtures } from './render/renderFixtures';
import { type DLText, toDisplayList, walkItems } from './scene/display';
import type { SceneFigure } from './scene/figure';
import { PLOT_THEMES, type CursorState, type FigureConfig, formatEng } from './types';
import { cursorDeltaX, cursorRowsOf, laneTagsText, layoutLaneTags, linkedLanes, linkedLanesOf } from './linkedCursors';

(globalThis as Record<string, unknown>).ImageData ??= class {};

const measure = (s: string) => s.length * 6.3;

/** The stacked fixture with its first two traces in lane 0 and the rest in lane 1 (a lane of two traces). */
function stacked() {
  const fx = renderFixtures().find((f) => f.name === 'line-stacked-dual')!;
  const traces = fx.traces.map((tr, i) => ({ ...tr, config: { ...tr.config, subplot: i < 2 ? 0 : 1 } }));
  return { ...fx, traces };
}

function scene(figPatch: Partial<FigureConfig>, cur: Partial<CursorState>, height = 560): { fig: SceneFigure; cursors: CursorState } {
  const fx = stacked();
  const figure = { ...fx.figure, exportShowCursors: true, ...figPatch };
  const xs = fx.traces[0].x;
  const a = xs[0] + 0.3 * (xs[xs.length - 1] - xs[0]);
  const b = xs[0] + 0.62 * (xs[xs.length - 1] - xs[0]);
  const cursors: CursorState = { ...fx.cursors, enabled: true, a, b, ...cur };
  const ctx = createRecordingContext([], undefined, 1);
  return { fig: canvasFigure(ctx, fx.traces, figure, fx.width, height, { isSiteDark: false, transparentBg: false, cursors }), cursors };
}

test('cursorRowsOf: every visible analog trace, values equal to sampleAtX, ΔY and slope from them', () => {
  const { fig, cursors } = scene({}, {});
  const visible = fig.layout.subplots.flatMap((s) => s.traces).filter((t) => t.kind === 'analog' && t.config.visible);
  const rows = cursorRowsOf(visible, cursors.a, cursors.b);
  assert.equal(rows.length, visible.length);
  for (const r of rows) {
    const tr = visible.find((t) => t.config.id === r.traceId)!;
    assert.equal(r.ya, sampleAtX(tr.x, tr.y, cursors.a), `${tr.config.label} at A`);
    assert.equal(r.yb, sampleAtX(tr.x, tr.y, cursors.b), `${tr.config.label} at B`);
    assert.equal(r.dy, r.yb - r.ya);
    assert.equal(r.slope, (r.yb - r.ya) / (cursors.b - cursors.a));
  }
  assert.deepEqual(cursorDeltaX(1, 3), { dx: 2, inv: 0.5 });
  assert.ok(Number.isNaN(cursorDeltaX(2, 2).inv));
});

test('layoutLaneTags: a tag per trace in every lane at A and B, inside its lane, none overlapping, on the outer sides', () => {
  const { fig, cursors } = scene({}, {});
  const lanes = linkedLanes(fig.layout);
  assert.ok(lanes.length >= 2, `linked lanes: ${lanes.length}`);
  assert.ok(fig.cursorRows.length >= 2, 'the scene carries the rows');
  const tags = layoutLaneTags(fig.layout, fig.cursorRows, cursors, PLOT_THEMES['mpl-default'], measure);
  for (const s of lanes) {
    const ids = s.traces.filter((t) => t.kind === 'analog' && t.config.visible).map((t) => t.config.id);
    for (const cur of ['a', 'b'] as const) {
      const mine = tags.filter((t) => t.lane === s.index && t.cursor === cur);
      assert.deepEqual(mine.map((t) => t.traceId).sort(), [...ids].sort(), `lane ${s.index} ${cur}`);
      const sorted = [...mine].sort((p, q) => p.y - q.y);
      sorted.forEach((t, i) => {
        assert.ok(t.y >= s.y - 1e-9 && t.y + t.h <= s.y + s.height + 1e-9, `tag inside lane ${s.index}`);
        assert.ok(t.x >= s.x - 1e-9 && t.x + t.w <= s.x + s.width + 1e-9, `tag inside the plot (${t.x}, ${t.w})`);
        if (i > 0) assert.ok(t.y >= sorted[i - 1].y + sorted[i - 1].h, 'no overlap');
        const row = fig.cursorRows.find((r) => r.traceId === t.traceId)!;
        assert.equal(t.value, cur === 'a' ? row.ya : row.yb);
        const tr = s.traces.find((x) => x.config.id === t.traceId)!;
        assert.equal(t.text, formatEng(t.value, tr.config.unit ?? ''));
      });
    }
    const aTag = tags.find((t) => t.lane === s.index && t.cursor === 'a')!;
    const bTag = tags.find((t) => t.lane === s.index && t.cursor === 'b')!;
    assert.ok(aTag.x + aTag.w <= bTag.x, 'A left of B: A\'s tags on the left, B\'s on the right');
    if (aTag.dot) assert.ok(aTag.x + aTag.w <= aTag.dot.x, "A's tag left of its line");
    if (bTag.dot) assert.ok(bTag.x >= bTag.dot.x, "B's tag right of its line");
  }
  assert.match(laneTagsText(tags), /^\d+\|[ab]\|[^|]+\|[-\d.e+]+\|/);
});

test('a lane too low for all its tags shows its first trace; one lane or Histogram links nothing', () => {
  const { fig, cursors } = scene({}, {}, 120);
  const tags = layoutLaneTags(fig.layout, fig.cursorRows, cursors, PLOT_THEMES['mpl-default'], measure);
  let crowded = 0;
  for (const s of linkedLanes(fig.layout)) {
    if (s.traces.length > 1 && tags.filter((t) => t.lane === s.index && t.cursor === 'a').length === 1) crowded++;
    const first = s.traces.find((t) => t.kind === 'analog' && t.config.visible)!.config.id;
    for (const cur of ['a', 'b'] as const) {
      const mine = tags.filter((t) => t.lane === s.index && t.cursor === cur);
      assert.ok(mine.length <= 1 || mine.length === s.traces.length, `lane ${s.index}: ${mine.length}`);
      if (mine.length === 1 && s.traces.length > 1) assert.equal(mine[0].traceId, first);
    }
  }
  assert.ok(crowded > 0, `a crowded lane (lanes: ${linkedLanes(fig.layout).map((s) => `${s.traces.length} traces in ${Math.round(s.height)} px`).join(', ')})`);
  const single = scene({ subplotMode: 'single' }, {});
  assert.equal(linkedLanes(single.fig.layout).length, 0);
  assert.equal(single.fig.cursorRows.length, 0);
  assert.deepEqual(layoutLaneTags(single.fig.layout, cursorRowsOf(single.fig.layout.subplots[0].traces, 0, 1), single.cursors, PLOT_THEMES['mpl-default'], measure), []);
  assert.equal(linkedLanes(scene({ mode: 'histogram' }, {}).fig.layout).length, 0);
});

test('linkedLanesOf: the dock\'s lanes from the figure and traces are the layout\'s lanes', () => {
  const { fig } = scene({}, {});
  const traces = fig.layout.subplots.flatMap((s) => s.traces);
  const fx = stacked();
  const dock = linkedLanesOf(fx.traces, fx.figure);
  const lanes = linkedLanes(fig.layout);
  assert.deepEqual(
    dock.map((l) => [l.lane, l.traces.map((t) => t.config.id)]),
    lanes.map((s) => [s.index, s.traces.filter((t) => t.kind === 'analog').map((t) => t.config.id)])
  );
  assert.ok(traces.length >= 2);
  assert.deepEqual(linkedLanesOf(fx.traces, { ...fx.figure, subplotMode: 'single' }), []);
});

test('exports: the display list shows each lane tag (PNG, SVG and PDF draw it), and none with lane values off', () => {
  const on = scene({}, {});
  const tags = layoutLaneTags(on.fig.layout, on.fig.cursorRows, on.cursors, on.fig.theme, (t) => on.fig.measure(t, '600 10.5px x'));
  const texts = (fig: SceneFigure) => [...walkItems(toDisplayList(fig, { overlay: true }).items)].filter((i): i is DLText => i.k === 'text').map((t) => t.text);
  const got = texts(on.fig);
  for (const t of tags) assert.ok(got.includes(t.text), `tag ${t.text} in the export`);
  const off = scene({}, { laneValues: false });
  assert.equal(off.fig.cursorRows.length, 0);
  const hidden = scene({ exportShowCursors: false }, {});
  const left = texts(hidden.fig);
  assert.ok(tags.some((t) => !left.includes(t.text)), 'no A and B (and so no tags) when exports hide the cursors');
});
