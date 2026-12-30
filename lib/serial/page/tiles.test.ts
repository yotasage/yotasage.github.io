import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from '../devices';
import { capturesOf } from '../../logging/capture';
import { fromPreset } from '../logger/preset';
import { ValueTrack } from '../../logging/valueTrack';
import { newerText } from './newerText';
import {
  ageParts, checkTiles, formatValue, parseDecimal, RateMeter, siDefault, sparkPath, textPlaces, tileFromPreset, tilesForCapture, TileStats,
  tileView, windowStats, type TileSpec, type ValueTileSpec,
} from './tiles';

const f = (x: string | number, decimals: number | null, si = false, comma = false, places?: number) => {
  const r = formatValue(x, { decimals, si, comma }, places);
  return r ? `${r.text}${r.prefix ? ` ${r.prefix}` : ''}` : null;
};

test('tiles: numbers from their decimal text', () => {
  assert.equal(f('31.20', null), '31.20');
  assert.equal(f('31.25', 1), '31.3');
  assert.equal(f('1.005', 2), '1.01');
  assert.equal(f('2.675', 2), '2.68'); // the double 2.675 is 2.67499…; the text is not
  assert.equal(f('-0.004', 2), '0.00');
  assert.equal(f('-1.5', 0), '−2');
  assert.equal(f('0.96', 0), '1');
  assert.equal(f('0.04', 0), '0');
  assert.equal(f('9.999', 2), '10.00');
  assert.equal(f('+12', 3), '12.000');
  assert.equal(f('1e3', null), '1000');
  assert.equal(f('31.25', null, false, true), '31,25');
  assert.equal(f('31,25', null), '31.25');
  assert.equal(f('0x1F', null), '31');
  assert.equal(f('-0x10', null), '−16');
  assert.equal(f('abc', null), null);
  assert.equal(f('', null), null);
  assert.equal(f('.', null), null);
  assert.equal(f(Number.NaN, null), null);
  // SI prefixes
  assert.equal(f('25000000', null, true), '25.00 M');
  assert.equal(f('1000.000', null, true), '1.000 k');
  assert.equal(f('0.00125', null, true), '1.25 m');
  assert.equal(f('31.25', null, true), '31.25');
  assert.equal(f('999.96', null, true), '1.000 k');
  assert.equal(f('999.996', 2, true), '1.00 k');
  assert.equal(f('0.000', null, true), '0.000');
  assert.equal(f('1e-30', null, true), '1 q');
  assert.equal(f('-4700', 1, true), '−4.7 k');
  assert.equal(f('0.0000125', null, true), '12.5 µ');
  // doubles: 4 significant digits, trailing zeros dropped; with places: the column's decimals
  assert.equal(f(1234.5678, null, true), '1.235 k');
  assert.equal(f(1000, null, true), '1 k');
  assert.equal(f(31.236666666666665, null, false, false, 2), '31.24');
  assert.equal(f(31.236666666666665, null, true, false, 2), '31.24');
  assert.equal(f(1e-7, null, true), '100 n');
  assert.deepEqual(parseDecimal('007.50'), { neg: false, digits: '750', exp: -2 });
  assert.equal(textPlaces('31.20'), 2);
  assert.equal(textPlaces('31'), 0);
  assert.equal(siDefault('Hz'), true);
  assert.equal(siDefault('°C'), false);
  assert.equal(siDefault('C'), false);
});

test('tiles: decimal rounding agrees with exact arithmetic', () => {
  let s = 1;
  const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  for (let k = 0; k < 5000; k++) {
    const intPart = Math.floor(r() * 100000);
    const fracDigits = Math.floor(r() * 7);
    const frac = Array.from({ length: fracDigits }, () => Math.floor(r() * 10)).join('');
    const text = `${r() < 0.3 ? '-' : ''}${intPart}${fracDigits ? `.${frac}` : ''}`;
    const places = Math.floor(r() * 5);
    // exact: scaled BigInt, half away from zero
    const neg = text.startsWith('-');
    const digits = BigInt((text.replace('-', '').replace('.', '') || '0'));
    const shift = fracDigits - places;
    let q: bigint;
    if (shift <= 0) q = digits * 10n ** BigInt(-shift);
    else {
      const d = 10n ** BigInt(shift);
      q = digits / d;
      if ((digits % d) * 2n >= d) q += 1n;
    }
    let want = q.toString().padStart(places + 1, '0');
    if (places) want = `${want.slice(0, -places)}.${want.slice(-places)}`;
    if (neg && q !== 0n) want = `−${want}`;
    assert.equal(f(text, places), want, text);
  }
});

function track(samples: [number, ...number[]][], columns = ['temp'], cap = 512): ValueTrack {
  const t = new ValueTrack(cap);
  for (const [time, ...v] of samples) t.push(time, columns, v.map((x) => String(x)), v);
  return t;
}

test('tiles: window statistics and the running ones', () => {
  const t = new ValueTrack(64);
  const all: number[] = [];
  const st = new TileStats('temp');
  let time = 0;
  for (let b = 0; b < 40; b++) {
    const n = 1 + (b % 7);
    for (let i = 0; i < n; i++) {
      time += 1000 + ((b * 7 + i) % 5) - 2;
      const v = Math.round(Math.sin(time / 9000) * 1000) / 100 + 30;
      all.push(v);
      t.push(time, ['temp'], [v.toFixed(2)], [v]);
    }
    assert.equal(st.observe(t), true);
    assert.equal(st.observe(t), false);
  }
  const total = st.stats;
  assert.equal(total.n, all.length);
  assert.equal(total.min, Math.min(...all));
  assert.equal(total.max, Math.max(...all));
  assert.ok(Math.abs(total.mean - all.reduce((a, b) => a + b, 0) / all.length) < 1e-9);
  assert.ok(Math.abs(st.interval - 1000) <= 2, `interval ${st.interval}`);
  assert.equal(st.places, 2);
  // window: the last minute, or the last 100 values (the ring holds 64)
  const w = windowStats(t, 0, time, 9_500, 3);
  const last = all.slice(-64).filter((_, i, a) => i >= a.length - 10);
  assert.equal(w.n, last.length);
  assert.equal(w.min, Math.min(...last));
  const w2 = windowStats(t, 0, time + 1e9, 10_000, 5);
  assert.equal(w2.n, 5);
  assert.equal(windowStats(t, 3, time).n, 0);
  // a column change starts over
  t.push(time + 1000, ['temp', 'hum'], ['1', '2'], [1, 2]);
  st.observe(t);
  assert.equal(st.stats.n, 1);
});

test('tiles: the tile as drawn', () => {
  const spec: ValueTileSpec = { kind: 'value', id: 't1', logger: 'temperature', column: 'temp', label: 'T1', unit: '°C', decimals: null, si: null, staleMs: null };
  const none = tileView(spec, undefined, null, 0);
  assert.equal(none.state, 'none');
  const tr = new ValueTrack();
  for (const [time, v] of [[1000, 31.25], [2000, 31.25], [3000, 31.5], [4000, 31.5]]) tr.push(time, ['temp'], [v.toFixed(2)], [v]);
  const st = new TileStats('temp');
  st.observe(tr);
  const v = tileView(spec, tr, st, 5500);
  assert.equal(v.state, 'number');
  assert.equal(v.value?.text, '31.50');
  assert.equal(v.age, 1500);
  assert.equal(v.stale, false);
  assert.equal(v.minText, '31.25');
  assert.equal(v.maxText, '31.50');
  assert.equal(v.meanText, '31.38'); // 31.375, half away from zero
  assert.equal(tileView(spec, tr, st, 7001).stale, true); // 3 × 1000 ms
  assert.equal(tileView({ ...spec, staleMs: 10_000 }, tr, st, 7001).stale, false);
  assert.equal(tileView({ ...spec, decimals: 1 }, tr, st, 5000, true).value?.text, '31,5');
  const text = new ValueTrack();
  text.push(10, ['fix'], ['none'], [Number.NaN]);
  const tv = tileView({ ...spec, column: 'fix' }, text, null, 20);
  assert.equal(tv.state, 'text');
  assert.equal(tv.raw, 'none');
  assert.equal(tileView({ ...spec, column: 'other' }, tr, st, 0).state, 'none');
  assert.deepEqual(ageParts(500), { n: 0, unit: 'now' });
  assert.deepEqual(ageParts(2500), { n: 2, unit: 's' });
  assert.deepEqual(ageParts(125_000), { n: 2, unit: 'min' });
  assert.deepEqual(ageParts(7_300_000), { n: 2, unit: 'h' });
  assert.deepEqual(ageParts(Number.NaN), { n: 0, unit: 'now' });
});

test('tiles: sparkline and rate', () => {
  const tr = track([[0, 1], [1000, 3], [2000, Number.NaN], [3000, 2]]);
  assert.equal(sparkPath(tr, 0, 3000, 30, 10), 'M0 10L10 0M30 5');
  assert.equal(sparkPath(track([[0, 1]]), 0, 0, 30, 10), '');
  const flat = track([[0, 5], [1000, 5]]);
  assert.equal(sparkPath(flat, 0, 1000, 30, 10), 'M0 5L30 5');
  const m = new RateMeter(1000);
  for (let t = 0; t <= 5000; t += 16) m.push(t, t * 15);
  assert.ok(Math.abs(m.rate - 15000) < 1, String(m.rate));
  assert.equal(m.total, 4992 * 15);
  m.push(6000, 10);
  assert.equal(m.rate, 0);
});

test('tiles: from the examples and kept', () => {
  const list: TileSpec[] = [];
  for (const d of DEVICES) for (const p of d.tiles) list.push(tileFromPreset(p, d.id, list));
  assert.ok(list.some((t) => t.kind === 'counter'));
  assert.equal(new Set(list.map((t) => t.id)).size, list.length);
  assert.deepEqual(checkTiles(JSON.parse(JSON.stringify(list))), list);
  const lab = DEVICES.find((d) => d.id === 'lab-board')!;
  const spec = fromPreset(lab.loggers[0]);
  const pins = tilesForCapture(spec.name, capturesOf(spec), list);
  assert.deepEqual(pins.map((p) => p.column), ['temp']);
  assert.ok(!list.some((t) => t.id === pins[0].id));
  const cols = tilesForCapture('w', [{ kind: 'regex', pattern: 'x', columns: [{ name: 'v', unit: 'V' }] }], []);
  assert.deepEqual(cols.map((c) => [c.column, c.unit]), [['v', 'V']]);
  assert.deepEqual(tilesForCapture('w', [{ kind: 'regex', pattern: '(\\d+) (\\d+)' }], []).map((c) => c.column), ['g1', 'g2']);
  assert.deepEqual(tilesForCapture('w', [{ kind: 'values', names: ['a', 'b'] }], []).map((c) => c.id), ['t1', 't2']);
  assert.deepEqual(checkTiles([{ kind: 'value', id: 'x' }, { kind: 'counter', id: 'y', source: 'fire-hose', counts: 'bytes', label: 'B' }, { kind: 'value', id: 'z', logger: 'l', column: 'c', decimals: 99, si: 'no', staleMs: 5 }]), [
    { kind: 'counter', id: 'y', source: 'fire-hose', counts: 'bytes', label: 'B' },
    { kind: 'value', id: 'z', logger: 'l', column: 'c', label: '', unit: '', decimals: null, si: null, staleMs: null },
  ]);
});

test('tiles: a chosen window and the statistics left out (S5c3, D168)', () => {
  const spec: ValueTileSpec = { kind: 'value', id: 't1', logger: 'l', column: 'v', label: '', unit: '', decimals: null, si: null, staleMs: null };
  const tr = new ValueTrack();
  for (let i = 0; i < 30; i++) tr.push(i * 1000, ['v'], [String(i)], [i]);
  // the default: the last minute, or the last 100 values when fewer came in it (here all 30)
  assert.equal(tileView(spec, tr, null, 29_000).minText, '0');
  // 10 s: only its time, (19 … 29], not the last 100 values
  const ten = tileView({ ...spec, windowMs: 10_000 }, tr, null, 29_000);
  assert.equal(ten.minText, '19');
  assert.equal(ten.maxText, '29');
  assert.equal(ten.window.n, 11);
  const kept = checkTiles([{ ...spec, windowMs: 10_000, hide: ['mean', 'spark', 'bogus'] }, { ...spec, id: 't2', windowMs: 1234, hide: 'min' }, { ...spec, id: 't3', windowMs: 60_000, hide: [] }]);
  assert.deepEqual(kept[0], { ...spec, windowMs: 10_000, hide: ['mean', 'spark'] });
  assert.deepEqual(kept[1], { ...spec, id: 't2' });
  assert.deepEqual(kept[2], { ...spec, id: 't3' });
});

test('values (BL624): a reading is the value\'s own newest text, not the newest record\'s', () => {
  const read = (looks: [ValueTrack | undefined, string][]): string | null => {
    const best = { time: -Infinity, text: '' };
    for (const [tr, column] of looks) newerText(best, tr, column);
    return best.text !== '' ? best.text : null;
  };
  // the worker's batch: only its newest record, with each column's own newest text and time beside it
  const a = new ValueTrack();
  a.push(1020, ['temp', 'hum'], ['', '40'], [NaN, 40], ['21.5', '40'], [1010, 1020]);
  assert.equal(read([[a, 'temp']]), '21.5', 'the newest record gave no temperature');
  assert.equal(read([[a, 'hum']]), '40');
  assert.equal(read([[a, 'other']]), null);
  assert.equal(read([[undefined, 'temp']]), null);
  // a value that has not come at all
  const none = new ValueTrack();
  none.push(1000, ['temp', 'hum'], ['', '1'], [NaN, 1], ['', '1'], [NaN, 1000]);
  assert.equal(read([[none, 'temp']]), null);
  // several tracks feed one value: the newest that gave it, whichever has the newest record
  const b = new ValueTrack();
  b.push(1030, ['x', 'temp'], ['9', ''], [9, NaN], ['9', '20.0'], [1030, 1005]);
  assert.equal(read([[a, 'temp'], [b, 'temp']]), '21.5');
  assert.equal(read([[b, 'temp'], [a, 'temp']]), '21.5');
  const c = new ValueTrack();
  c.push(1040, ['temp'], ['22'], [22], ['22'], [1040]);
  assert.equal(read([[a, 'temp'], [c, 'temp'], [b, 'temp']]), '22');
  // records pushed without the worker's lists (a caller from before) are kept here; new columns start empty
  const d = new ValueTrack();
  d.push(1, ['temp', 'hum'], ['5', ''], [5, NaN]);
  d.push(2, ['temp', 'hum'], ['', '60'], [NaN, 60]);
  assert.deepEqual([d.last, d.lastTimes], [['5', '60'], [1, 2]]);
  d.push(3, ['hum'], [''], [NaN]);
  assert.equal(read([[d, 'hum']]), null);
});
