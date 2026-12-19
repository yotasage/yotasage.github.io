import test from 'node:test';
import assert from 'node:assert/strict';

import { columnsFor, fitWidth, type Measure, readZoom, shareOf, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, zoomedWidth } from './fit';

/** A row whose tallest card is a·w + b high, plus `steps` (a container query adding a line under a width), counting
 * the measurements; `cap` is the most the row's room gives. */
function row(a: number, b: number, steps: ReadonlyArray<readonly [number, number]> = [], cap = Infinity): Measure & { n: number } {
  const f = ((width: number) => {
    f.n++;
    const w = Math.min(width, cap);
    let h = a * w + b;
    for (const [under, add] of steps) if (w < under) h += add;
    return { w, h };
  }) as Measure & { n: number };
  f.n = 0;
  return f;
}

test('BL568 the zoom: whole steps from 50 % to 150 %, anything else is Fit (null), as in settings stored before it', () => {
  assert.deepEqual([ZOOM_MIN, ZOOM_MAX, ZOOM_STEP], [50, 150, 5]);
  assert.deepEqual([50, 100, 150, 72, 73].map(readZoom), [50, 100, 150, 70, 75]);
  for (const v of [undefined, null, '100', 45, 155, NaN, Infinity, true]) assert.equal(readZoom(v), null, String(v));
});

test('BL568 columns as before: as many as fit at the least width, evened out over the rows', () => {
  assert.equal(columnsFor(4, 1262, 300, 12), 4);
  assert.equal(columnsFor(4, 900, 300, 12), 2, 'three fit, so two rows: two and two');
  assert.equal(columnsFor(1, 1262, 300, 12), 1);
  assert.equal(columnsFor(5, 1262, 300, 12), 3, 'four fit, two rows: three and two');
  assert.equal(columnsFor(4, 1262, 390, 12), 2, 'a 130 % zoom: three fit, two rows');
  assert.equal(columnsFor(0, 1262, 300, 12), 1);
  assert.equal(shareOf(1262, 2, 12), 625);
});

test('BL568 fit: one measurement when the widest card fits; the linear case lands in one more step; never above the room', () => {
  const room = 560;
  const fits = row(0.9, 80);
  assert.equal(fitWidth(fits, room, 300, 290), 290, 'hi under lo: hi');
  assert.equal(fits.n, 1);
  const tall = row(0.9, 80);
  const w = fitWidth(tall, room, 300, 732);
  assert.ok(Math.abs(w - Math.floor((room - 80) / 0.9)) <= 1, `${w}`);
  assert.ok(0.9 * w + 80 <= room);
  assert.ok(tall.n <= 4, `${tall.n} measurements`);
  // Too little height for even the minimum: the minimum.
  assert.equal(fitWidth(row(0.9, 80), 200, 300, 732), 300);
  // ...unless the minimum is the taller (a front that flows under 706 px): left as wide as it was.
  assert.equal(fitWidth((w) => ({ w, h: 1700 - w }), 400, 540, 620), 620);
  assert.equal(fitWidth(row(0.4, 60, [[706, 700]]), 400, 720, 1080), 850);
  // The same layout measured again gives the same width (no swing).
  assert.equal(fitWidth(row(0.9, 80), room, 300, 732), w);
});

test('BL568 fit: a container query\'s step under some width is found, and the width found always fits', () => {
  for (const [a, b, steps, room] of [
    [0.9, 80, [[520, 40]], 560],
    [0.6, 200, [[400, 24], [520, 18]], 470],
    [1.4, 30, [[480, 60]], 700],
    [0.75, 120, [[620, 90]], 560],
  ] as Array<[number, number, Array<[number, number]>, number]>) {
    const m = row(a, b, steps);
    const w = fitWidth(m, room, 260, 732);
    const h = row(a, b, steps)(w).h;
    assert.ok(h <= room || w === 260, `a ${a} b ${b}: ${w} px is ${h} px high in ${room}`);
    assert.ok(row(a, b, steps)(w + 6).h > room || w === 732, `a ${a} b ${b}: ${w} px leaves room for more`);
    assert.ok(m.n <= 6, `${m.n} measurements`);
  }
});

test('BL568 fit: a row whose room gives less than asked works on the widths it got', () => {
  // The row gives 500 px at most, where the card fits: no cap is needed (the width asked is the largest).
  const m = row(0.9, 80, [], 500);
  assert.equal(fitWidth(m, 560, 300, 732), 732);
  assert.equal(m.n, 1);
  // It gives 500 px, where the card does not fit: found on the widths it got.
  const w = fitWidth(row(0.9, 80, [], 500), 480, 300, 732);
  assert.ok(0.9 * Math.min(500, w) + 80 <= 480 && w >= 440, `${w}`);
});

test('BL568 the zoom scales the fitted width within the minimum and the row', () => {
  assert.equal(zoomedWidth(450, null, 260, 1262), 450, 'Fit');
  assert.equal(zoomedWidth(450, 70, 260, 1262), 315);
  assert.equal(zoomedWidth(450, 130, 260, 1262), 585);
  assert.equal(zoomedWidth(450, 50, 260, 1262), 260, 'never under the minimum');
  assert.equal(zoomedWidth(900, 150, 260, 1262), 1262, 'never wider than the row');
});
