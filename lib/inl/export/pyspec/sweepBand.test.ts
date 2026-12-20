// K18b (BL455): the Sweep's figure has the visits' colour band and the run bars at the foot of each panel, as many
// spans of each colour as the chart draws rectangles (one per pixel column at most), the y range widened below them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overviewChart, overviewLayout } from '../../chart/overview';
import { goldenCases } from '../../plot/goldenCases';
import { figureSpec } from './index';
import { FOOT, hslHex } from './sweep';
import type { PyText, PyVspan } from './types';

for (const name of ['overview-logs', 'overview-pair']) {
  test(`sweep spec (${name}): the band and run bars as spans at the panel's foot, the chart's rectangles`, () => {
    const g = goldenCases().find((q) => q.name === name)!;
    const fi = g.input!();
    if (fi.family !== 'sweep') throw new Error('not a sweep');
    const input = fi.input;
    const chart = overviewChart(input);
    const L = overviewLayout(input.width, input.height, input.lanes.length);
    const fig = figureSpec(fi);
    fig.panels.forEach((p, k) => {
      const box = L.lanes[k];
      const rects = chart.list.items.filter((it) => it.k === 'clip').flatMap((c) => (c.k === 'clip' ? c.items : []))
        .filter((it) => it.k === 'rect' && Math.abs(it.y - box.stripY) < 1e-9 && it.h === 7 && it.fill !== input.theme.accent);
      const spans = p.series.filter((s): s is PyVspan => s.kind === 'vspan' && !!s.yAxes);
      const band = spans.filter((s) => s.yAxes![0] === FOOT.band[0]);
      const runs = spans.filter((s) => s.yAxes![0] === FOOT.runs[0]);
      assert.equal(band.reduce((a, s) => a + s.x0.length, 0), rects.length, `lane ${k}: band spans`);
      assert.deepEqual(new Set(band.map((s) => s.look.colour)), new Set(rects.map((r) => hslHex((r as { fill: string }).fill))));
      assert.equal(runs.reduce((a, s) => a + s.x0.length, 0), input.lanes[k].runs.length);
      assert.ok(band.every((s) => /^#[0-9a-f]{6}$/.test(s.look.colour)), 'colours in hex');
      assert.ok(band.every((s) => s.trace === null && s.label === null && s.x0.every((v, i) => v < s.x1[i])));
      // The data keep their range: the panel's y range is widened below by the foot's share.
      const c = chart.panels[k];
      const want = c.y0 - ((c.y1 - c.y0) * FOOT.top) / (1 - FOOT.top);
      assert.ok(Math.abs(p.yLim[0] - want) < 1e-9 * Math.max(1, Math.abs(want)) && p.yLim[1] === c.y1);
      const names = p.series.filter((s): s is PyText => s.kind === 'text' && s.frame === 'xdata');
      assert.ok(names.every((t) => /^run \d$/.test(t.text)));
    });
  });
}

test('hslHex: codeColour\'s hsl as hex', () => {
  assert.equal(hslHex('hsl(0, 100%, 50%)'), '#ff0000');
  assert.equal(hslHex('hsl(120.0, 100%, 25%)'), '#008000');
  assert.equal(hslHex('hsl(215.0, 70%, 58%)'), '#4987df');
  assert.equal(hslHex('#123456'), '#123456');
});
