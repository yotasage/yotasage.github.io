// O2c (docs/plotter/notes-O2.md): the eye's mask badge never meets the legend, at every legend position and with a
// legend dragged onto a corner; with the mask in the opening and no opening, no mask and no badge are drawn.
import assert from 'node:assert/strict';
import test from 'node:test';
import { canvasFigure } from '../render/base';
import { createRecordingContext } from '../render/recording';
import { type RenderFixture, renderFixtures } from '../render/renderFixtures';
import type { FigureConfig, LegendPosition } from '../types';
import { toDisplayList, walkItems, type DLText } from './display';
import { boxesMeet, EYE_BADGE_INSET, placeEyeBadge } from './eyeBadge';
import type { SceneFigure } from './figure';

(globalThis as Record<string, unknown>).ImageData ??= class {};

const EYE = renderFixtures().find((f) => f.name === 'eye') as RenderFixture;

function scene(patch: (f: FigureConfig) => Partial<FigureConfig>, width = EYE.width, height = EYE.height): SceneFigure {
  const figure = { ...EYE.figure, ...patch(EYE.figure) };
  const ctx = createRecordingContext([], undefined, EYE.scale);
  return canvasFigure(ctx, EYE.traces, figure, width, height, { isSiteDark: EYE.isSiteDark, transparentBg: false, cursors: EYE.cursors });
}

const withMask = (f: FigureConfig, place: 'centre' | 'opening' = 'centre'): FigureConfig['eye'] => ({ ...f.eye, mask: { enabled: true, marginX: 0.2, marginY: 0.2, place } });
const texts = (fig: SceneFigure) => [...walkItems(toDisplayList(fig).items)].filter((i): i is DLText => i.k === 'text').map((t) => t.text);

test('placeEyeBadge: the first free corner, else below or above the legend, inside the lane', () => {
  const lane = { x: 60, y: 40, width: 600, height: 300 };
  assert.deepEqual(placeEyeBadge(lane, 100, null), { x: 70, y: 50, width: 100, height: 20 });
  const ul = placeEyeBadge(lane, 100, { x: 70, y: 50, width: 150, height: 60 });
  assert.equal(ul.x, lane.x + lane.width - EYE_BADGE_INSET - 100, 'upper right when the legend is upper left');
  // A legend over the whole top and bottom: below it.
  const wide = { x: 60, y: 40, width: 600, height: 100 };
  const tall = placeEyeBadge({ ...lane, height: 300 }, 100, wide);
  assert.ok(!boxesMeet(tall, wide), 'clear of a legend across the lane');
  // A legend covering the lane: placed above it but kept in the lane (nothing better exists).
  const cover = placeEyeBadge(lane, 100, { x: 50, y: 30, width: 620, height: 320 });
  assert.ok(cover.y >= lane.y && cover.x >= lane.x);
});

test('the scene places the badge clear of the legend at every legend position', () => {
  const positions: LegendPosition[] = ['upper-right', 'upper-left', 'lower-right', 'lower-left', 'outside-top'];
  for (const legendPos of positions) {
    for (const [w, h] of [[EYE.width, EYE.height], [420, 260]] as const) {
      const fig = scene((f) => ({ eye: withMask(f), legendPos, showLegend: true }), w, h);
      const s = fig.subplots.find((x) => x.eye);
      assert.ok(s?.eye?.mask && s.eye.mask.polygon.length >= 3, `${legendPos}: a mask`);
      const b = s.eye.badge;
      assert.ok(b, `${legendPos}: a badge`);
      assert.ok(fig.legend, `${legendPos}: a legend`);
      assert.ok(!boxesMeet(b.box, fig.legend.box), `${legendPos} ${w}×${h}: badge ${JSON.stringify(b.box)} meets legend ${JSON.stringify(fig.legend.box)}`);
      assert.ok(b.box.x >= s.x && b.box.x + b.box.width <= s.x + s.width + 1e-9, `${legendPos}: inside the lane`);
      assert.ok(texts(fig).includes(b.text), `${legendPos}: the badge is drawn`);
    }
  }
  // Dragged onto the upper-left corner (where the badge goes first).
  const dragged = scene((f) => ({ eye: withMask(f), legendPos: 'upper-left', showLegend: true, legendOffset: { x: 4, y: 2 } }));
  const b = dragged.subplots.find((x) => x.eye)!.eye!.badge!;
  assert.ok(!boxesMeet(b.box, dragged.legend!.box), 'clear of a dragged legend');
});

test('a mask in the opening is drawn with its badge; with no opening neither is', () => {
  const open = scene((f) => ({ eye: withMask(f, 'opening') }));
  const e = open.subplots.find((x) => x.eye)!.eye!;
  assert.ok(e.mask && e.mask.polygon.length === 6 && e.mask.opening, `the PRBS eye has an opening: ${JSON.stringify({ reason: e.mask?.reason, n: e.segments.length, ui: open.subplots.length })}`);
  assert.ok(e.badge && texts(open).some((t) => /^MASK (PASS|FAIL)/.test(t)));
  // A UI of a whole record per fold: no opening (fewer than two segments), so no mask and no badge.
  const closed = scene((f) => ({ eye: { ...withMask(f, 'opening'), uiPeriod: 1, uiSpan: 2 } }));
  const c = closed.subplots.find((x) => x.eye)!.eye!;
  assert.ok(c.mask, 'a mask result');
  assert.equal(c.mask.polygon.length, 0);
  assert.ok(c.mask.reason, 'with its reason');
  assert.equal(c.badge, null);
  assert.ok(!texts(closed).some((t) => /^MASK/.test(t)), 'no badge text');
  const list = [...walkItems(toDisplayList(closed).items)];
  assert.ok(!list.some((i) => i.k === 'path' && 'close' in i && i.close === true && 'fill' in i && /rgba\((16, 185, 129|220, 38, 38)/.test(String(i.fill))), 'no mask polygon');
});
