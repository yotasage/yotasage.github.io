// K18b (BL489): the settling chart's figure spec: its arrays are the profile's in % of the step, its limits the
// chart's own layout (or the offsets shown), its legend the two curves and the trims, and the drawn chart the same range.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settlingLayout } from '../../chart/settling';
import { settlingCase } from '../settlingCases';
import { figureField, figureSpec } from './index';
import { settlingBuilt, settlingFigureLayout } from './settling';
import type { PyFill, PyLine, PyVline } from './types';

test('settling spec: the chart\'s limits, the medians and bands in % from the profile', () => {
  const input = settlingCase();
  const L = settlingLayout(input.width, input.height, input.profile, 6);
  const fig = figureSpec({ family: 'settling', input });
  assert.equal(fig.kind, 'settling');
  assert.equal(fig.panels.length, 1);
  const p = fig.panels[0];
  assert.deepEqual(p.xLim, [L.x0, L.x1]);
  assert.deepEqual(p.yLim, [L.lo, L.hi]);
  assert.equal(p.xInteger, true);
  const lines = p.series.filter((s): s is PyLine => s.kind === 'line');
  assert.deepEqual(lines.map((s) => s.trace), ['trail', 'lead']);
  const shown = Math.round(L.x1 - 0.5);
  for (const s of lines) {
    const f = figureField({ family: 'settling', input }, s.src!.fields.y);
    assert.deepEqual(s.y, s.src!.idx!.map((i) => f[i]));
    assert.equal(s.x.length, Math.min(shown, 26) + 1);
    assert.ok(s.y.every(Number.isFinite));
  }
  const lead = lines.find((s) => s.trace === 'lead')!;
  assert.equal(lead.y[0], 85);
  const fills = p.series.filter((s): s is PyFill => s.kind === 'fill');
  assert.equal(fills.length, 2);
  assert.ok(fills.every((s) => s.label === null && s.lo.every((v, i) => v <= s.hi[i])));
  // The suggested trims dashed in the curves' colours, the used ones in the accent; the legend names four traces.
  const v = p.series.filter((s): s is PyVline => s.kind === 'vline');
  assert.deepEqual(v.map((s) => [s.trace, s.x[0]]), [['suggested', 5.5], ['suggested', 1.5], ['used', 5.5], ['used', 2.5]]);
  assert.deepEqual(p.series.filter((s) => s.label !== null).map((s) => s.label), ['end of a visit', 'start of a visit', 'suggested trim', 'trim used']);
  assert.ok(fig.legend);
});

test('settling spec: the offsets shown set the x range of the spec and of the drawn chart', () => {
  const input = settlingCase({ shown: 12 });
  const L = settlingFigureLayout(input);
  assert.deepEqual([L.x0, L.x1], [-0.5, 12.5]);
  const p = figureSpec({ family: 'settling', input }).panels[0];
  assert.deepEqual(p.xLim, [-0.5, 12.5]);
  assert.ok(p.series.filter((s): s is PyLine => s.kind === 'line').every((s) => s.x.length === 13));
  const b = settlingBuilt(input);
  assert.deepEqual([b.panels[0].x0, b.panels[0].x1], [-0.5, 12.5]);
  assert.equal(b.traces.length, 4);
  assert.ok(b.list.items.length > 5);
  // More than the profile has: its J.
  assert.equal(settlingFigureLayout(settlingCase({ shown: 500 })).x1, 40.5);
  // None: the chart's own.
  assert.deepEqual(settlingFigureLayout(settlingCase()), settlingLayout(560, 220, input.profile, 6));
});

test('settling spec: without trim words the trims are frame items, out of the legend', () => {
  const input = { ...settlingCase(), trims: undefined };
  const p = figureSpec({ family: 'settling', input }).panels[0];
  assert.ok(p.series.filter((s) => s.kind === 'vline').every((s) => s.trace === null && s.label === null));
});
