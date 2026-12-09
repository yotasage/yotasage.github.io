import test from 'node:test';
import assert from 'node:assert/strict';

import { FramePacer, SPACER_CAP, ViewWindow } from './window';

const RH = 18, VP = 500;
const COUNTS = [1, 1000, 1_000_000, 10_000_000];

/** The brute-force reference: content offset of a scroll position (proportional above the cap). */
function refOffset(rows: number, top: number): number {
  const H = rows * RH, S = Math.min(H, SPACER_CAP);
  const maxOff = Math.max(0, H - VP), maxScroll = Math.max(0, S - VP);
  if (H <= SPACER_CAP) return Math.min(Math.max(top, 0), maxOff);
  return maxScroll > 0 ? (Math.min(Math.max(top, 0), maxScroll) / maxScroll) * maxOff : 0;
}

function make(rows: number, lo = 0): ViewWindow {
  const w = new ViewWindow({ rowHeight: RH, viewport: VP, overscan: 3 });
  w.sync(lo, lo + rows);
  return w;
}

test('spacer is capped and both ends are exact at any count', () => {
  for (const n of COUNTS) {
    const w = make(n, 7);
    assert.ok(w.spacer <= SPACER_CAP, `spacer ${w.spacer} at ${n}`);
    assert.equal(w.spacer, Math.min(n * RH, SPACER_CAP));
    // Following: at the end, the last row wholly in sight.
    const f = w.frame();
    assert.equal(f.last, 7 + n);
    assert.equal(w.scrollTop, w.maxScroll);
    if (n * RH > VP) assert.ok(Math.abs(f.y + (f.last - f.from) * RH - VP) < 1, `bottom edge at ${n}`);
    // Top end.
    w.onScroll(0);
    assert.equal(w.frame().first, 7);
    assert.equal(w.offset, 0);
    assert.equal(w.following, n * RH <= VP);
    // Thumb back to the end: exact and following again.
    w.onScroll(w.maxScroll);
    assert.equal(w.offset, w.maxOffset);
    assert.equal(w.following, true);
  }
});

test('thumb positions map like the brute-force reference; scrollToRow round-trips through a rounded scrollTop', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (const n of COUNTS) {
    const w = make(n);
    for (let k = 0; k < 2000; k++) {
      const top = Math.floor(rnd() * (w.maxScroll + 1));
      if (w.onScroll(top)) {
        assert.ok(Math.abs(w.offset - refOffset(n, top)) <= 1e-9 * Math.max(1, w.offset), `offset at ${n}, top ${top}`);
        assert.ok(Math.abs(w.scrollTop - top) < 1e-6 * Math.max(1, top), 'scrollTop kept');
      }
      const f = w.frame();
      assert.equal(f.first, Math.floor(w.offset / RH));
      assert.ok(f.from <= f.first && f.to >= f.last && f.to - f.from <= Math.ceil(VP / RH) + 1 + 6);
      // Round trip: go to a row; the browser rounds scrollTop and echoes it; the row stays at the top.
      const r = Math.floor(rnd() * n);
      w.scrollToRow(r, 'start');
      const echoed = Math.round(w.scrollTop);
      w.onScroll(echoed);
      const g = w.frame();
      const expect = Math.min(r, Math.max(0, Math.ceil((n * RH - VP) / RH)));
      if (r * RH <= w.maxOffset) assert.equal(g.first, r, `row ${r} of ${n}`);
      else assert.ok(g.first <= expect && g.last === n);
    }
  }
});

test('wheel steps move by their own pixels above the cap; the scroller handles them below it', () => {
  const small = make(1000);
  assert.equal(small.wheel(54), false);
  for (const n of [1_000_000, 10_000_000]) {
    const w = make(n);
    w.scrollToRow(n / 2, 'start');
    const before = w.topRow;
    assert.equal(w.wheel(3, 1), true);
    assert.equal(w.topRow - before, 3);
    w.wheel(-54);
    assert.equal(w.topRow, before);
    w.wheel(1, 2);
    assert.ok(Math.abs((w.topRow - before) * RH - VP) < 1e-6);
    // A relative pan (touch) moves the content by the same pixels.
    const t0 = w.topRow;
    w.onScroll(w.scrollTop + 36, true);
    assert.ok(Math.abs(w.topRow - t0 - 2) < 1e-9);
  }
});

test('follow mode: arrivals stick to the end, a move up leaves it and counts new rows, the end resumes', () => {
  const w = make(10_000);
  w.sync(0, 10_100);
  assert.equal(w.following, true);
  assert.equal(w.frame().last, 10_100);
  w.scrollBy(-200);
  assert.equal(w.following, false);
  const top = w.topRow;
  w.sync(0, 10_412);
  assert.equal(w.topRow, top);
  assert.equal(w.newRows, 312);
  assert.equal(w.frame().newRows, 312);
  w.scrollBy(1e9);
  assert.equal(w.following, true);
  assert.equal(w.newRows, 0);
  w.pause();
  w.sync(0, 10_500);
  assert.equal(w.newRows, 88);
  w.follow();
  assert.equal(w.frame().last, 10_500);
  // Freeze holds still while following.
  w.frozen = true;
  const t = w.topRow;
  w.sync(0, 11_000);
  assert.equal(w.topRow, t);
  w.frozen = false;
  w.sync(0, 11_000);
  assert.equal(w.frame().last, 11_000);
});

test('dropping rows at the top keeps the rows in sight still, also above the cap', () => {
  for (const n of [1000, 1_000_000, 10_000_000]) {
    const w = make(n);
    w.scrollToRow(Math.floor(n * 0.6), 'start');
    w.onScroll(Math.round(w.scrollTop));
    const top = w.topRow, y = w.frame().y, first = w.frame().first;
    // Drop 10 % and add 10 %, as a store at its limit does.
    const k = Math.floor(n / 10);
    w.sync(k, n + k);
    assert.ok(Math.abs(w.topRow - top) < 1e-6, `top at ${n}`);
    assert.equal(w.frame().first, first);
    assert.equal(w.frame().y, y);
    // Everything in sight dropped: the view shows the oldest row.
    w.sync(first + 5_000_000_000, first + 5_000_000_000 + n);
    assert.equal(w.frame().first, first + 5_000_000_000);
  }
});

test('resize keeps the top row; rowAt maps viewport y to rows', () => {
  const w = make(100_000);
  w.scrollToRow(5000, 'start');
  w.resize(VP, 24);
  assert.equal(w.frame().first, 5000);
  assert.equal(w.rowAt(0), 5000);
  assert.equal(w.rowAt(24 * 3 + 1), 5003);
  assert.equal(w.rowAt(-1e9), 0);
  const e = new ViewWindow({ rowHeight: RH, viewport: VP });
  assert.equal(e.rowAt(10), -1);
});

test('frame pacer paints every second frame when following faster than a screen per frame', () => {
  const p = new FramePacer();
  const screen = Math.ceil(VP / RH);
  let paints = 0;
  for (let i = 0; i < 600; i++) if (p.frame(250, screen, true)) paints++; // 15 000 lines/s at 60 Hz
  assert.equal(paints, 300);
  paints = 0;
  for (let i = 0; i < 600; i++) if (p.frame(10, screen, true)) paints++;
  assert.equal(paints, 600);
  // A scroll or not following paints at once; nothing new paints nothing.
  assert.equal(p.frame(250, screen, true), false);
  assert.equal(p.frame(0, screen, true), true);
  assert.equal(p.frame(0, screen, true), false);
  assert.equal(p.frame(250, screen, true, true), true);
  assert.equal(p.frame(250, screen, false), true);
});

test('rows added at the top (a filter scanning back) keep the rows in sight still; following stays at the end', () => {
  for (const n of [1000, 1_000_000]) {
    const base = 2 ** 40;
    const w = make(n, base);
    w.scrollToRow(base + Math.floor(n * 0.6), 'start');
    w.onScroll(Math.round(w.scrollTop));
    const top = w.topRow, first = w.frame().first;
    w.sync(base - 4096, base + n);
    assert.ok(Math.abs(w.topRow - top) < 1e-6, `top at ${n}`);
    assert.equal(w.frame().first, first);
    const f = make(n, base);
    f.sync(base - 4096, base + n);
    assert.ok(f.following && f.atEnd);
    assert.equal(f.frame().last, base + n);
  }
});
