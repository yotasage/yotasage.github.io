// Instrument control, the real-run comparison (D56's bar in bar.mjs; the rows paired one by one here, D42 for two
// meters). Dependency-free; Node 22 or newer.
//
//   node compare.mjs <bench file> <meter's own log file> [options]   (a staircase, or a few long levels: levels.mjs)
//   node compare.mjs --pair <bench file of meter A> <bench file of meter B> [options]
//
// Both files are read where they are, by exact path. Nothing of the site is imported: the parser below is this
// script's own (the HMC log shape of docs/bench/notes-B1a-R0.md §3). See README.md for what is reported and why.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BAR, parseEvents } from './bar.mjs';
import { checkPair, checkRun, pairText as sumPairText, runText } from './levels.mjs';

const DAY = 86_400_000;

// ---- reading a log -------------------------------------------------------------------------------------------------

/** `hh:mm:ss:mmm` (the meter and the bench), also `hh:mm:ss`, `hh:mm:ss.fff`: ms after midnight, or -1. */
export function timeOfDay(text) {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})(?:[:.,](\d{1,3}))?$/.exec(text.trim());
  if (m === null) return -1;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3]);
  if (h > 23 || min > 59 || s > 60) return -1;
  // After a colon the digits are milliseconds as a number; after a point or comma a fraction.
  const ms = m[4] === undefined ? 0 : text.trim()[m[0].length - m[4].length - 1] === ':' ? Number(m[4]) : Number(`0.${m[4]}`) * 1000;
  return ((h * 60 + min) * 60 + s) * 1000 + Math.round(ms);
}

/** A number as text (`-3.066519`, `-5.77011919E+00`) in units of 10^-decimals, rounded half away from zero, in
 * whole-number arithmetic (no binary fraction in between). Null for text that is no number; Infinity over range. */
export function scaled(text, decimals) {
  const m = /^([+-]?)(\d*)[.,]?(\d*)(?:[eE]([+-]?\d+))?$/.exec(text.trim());
  if (m === null || (m[2] === '' && m[3] === '')) return null;
  const exp = (m[4] === undefined ? 0 : Number(m[4])) - m[3].length + decimals;
  if (exp > 30) return Number.POSITIVE_INFINITY; // 9.9E+37: over range
  let n = BigInt(m[2] + m[3]);
  if (exp >= 0) n *= 10n ** BigInt(exp);
  else if (-exp > 60) n = 0n;
  else {
    const d = 10n ** BigInt(-exp);
    const q = n / d;
    n = (n % d) * 2n >= d ? q + 1n : q;
  }
  const v = Number(n);
  return m[1] === '-' ? -v : v;
}

/** Digits after the decimal point of a plain number as written, -1 for one with an exponent or none. */
function decimalsOf(text) {
  const m = /^[+-]?\d*[.,](\d+)$/.exec(text.trim());
  return m === null ? -1 : m[1].length;
}

/**
 * A meter log, the meter's own or the bench's: `{ title, date, column, rows: { t, text }[], skipped, lines }`.
 * `t` is ms on a scale of its own: the header's date (taken as if UTC: only differences are used) plus the time of
 * day, a day added when the time steps back by more than 12 h. `text` is the first value column as written.
 */
export function parseLog(source, name = 'log') {
  const lines = source.replace(/^﻿/, '').split('\n');
  let date = null;
  let column = null;
  let timeAt = -1;
  let title = '';
  const rows = [];
  let skipped = 0;
  let day = 0;
  let last = -1;
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n].replace(/\r$/, '');
    if (line.trim() === '') continue;
    if (column === null) {
      if (title === '') title = line.replace(/"/g, '').trim();
      const d = /^[#"\s]*Date:?"?\s*[;:\t,]\s*(\d{4})-(\d{2})-(\d{2})/i.exec(line);
      if (d !== null) date = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]));
      if (line[0] !== '#' && /timestamp/i.test(line)) {
        column = line.replace(/"/g, '').replace(/;\s*$/, '').split(';').map((c) => c.trim());
        timeAt = column.findIndex((c) => /^timestamp$/i.test(c));
        if (timeAt < 1) throw new Error(`${name}: line ${n + 1} names no value column before Timestamp`);
      }
      continue;
    }
    if (line[0] === '#') continue;
    const f = line.split(';');
    const tod = f.length > timeAt ? timeOfDay(f[timeAt]) : -1;
    if (tod < 0 || f[0].trim() === '') {
      skipped++;
      continue;
    }
    if (last >= 0 && tod < last - DAY / 2) day++;
    last = tod;
    rows.push({ t: day * DAY + tod, text: f[0].trim(), line: n + 1 });
  }
  if (column === null) throw new Error(`${name}: no column line with "Timestamp" was found: is it an HMC8012 log?`);
  if (date === null) throw new Error(`${name}: no "Date" line in the header`);
  for (const r of rows) r.t += date;
  return { name, title, date, column, rows, skipped, lines: lines.length };
}

// ---- small numbers --------------------------------------------------------------------------------------------------

const sorted = (list) => Float64Array.from(list).sort();
const quantile = (s, q) => (s.length === 0 ? Number.NaN : s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]);
const median = (list) => quantile(sorted(list), 0.5);
const p2 = (n) => String(n).padStart(2, '0');
/** A time of the scale above as `hh:mm:ss.mmm` (of its own file's clock). */
export const clockText = (t) => {
  const d = new Date(Math.round(t));
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}.${String(d.getUTCMilliseconds()).padStart(3, '0')}`;
};
const span = (ms) => `${Math.floor(ms / 60000)} min ${((ms % 60000) / 1000).toFixed(1)} s`;

// ---- bench against the meter's own log ------------------------------------------------------------------------------

const same = (a, b) => a === b || (a !== null && b !== null && Math.abs(a - b) <= 1);

/**
 * The clock offset (bench − meter, ms) from the values alone: runs of `K` consecutive values that are not all the
 * same are looked up in the other file; every place both hold the same run within `windowMs` of each other votes
 * for its time difference. The clocks are trusted only to within the window.
 */
export function findOffset(a, m, windowMs, K = 5) {
  const key = (v, i) => {
    let flat = true;
    let k = '';
    for (let n = 0; n < K; n++) {
      if (v[i + n] === null) return null;
      if (v[i + n] !== v[i]) flat = false;
      k += `${v[i + n]},`;
    }
    return flat ? null : k;
  };
  const where = new Map();
  for (let j = 0; j + K <= m.v.length; j++) {
    const k = key(m.v, j);
    if (k === null) continue;
    const list = where.get(k);
    if (list === undefined) where.set(k, [j]);
    else if (list.length < 64) list.push(j);
  }
  const BIN = 50;
  const votes = new Map();
  let cast = 0;
  for (let i = 0; i + K <= a.v.length; i++) {
    const k = key(a.v, i);
    const list = k === null ? undefined : where.get(k);
    if (list === undefined) continue;
    for (const j of list) {
      const dt = a.t[i] - m.t[j];
      if (Math.abs(dt) > windowMs) continue;
      const b = Math.round(dt / BIN);
      votes.set(b, (votes.get(b) ?? 0) + 1);
      cast++;
    }
  }
  if (cast === 0) return null;
  // The fullest three neighbouring bins (drift and stamp jitter spread one offset over more than one bin).
  let best = 0;
  let top = -1;
  let second = 0;
  for (const b of votes.keys()) {
    const n = (votes.get(b - 1) ?? 0) + (votes.get(b) ?? 0) + (votes.get(b + 1) ?? 0);
    if (n > top) {
      top = n;
      best = b;
    }
  }
  for (const [b, n0] of votes) if (Math.abs(b - best) > 3) second = Math.max(second, (votes.get(b - 1) ?? 0) + n0 + (votes.get(b + 1) ?? 0));
  const near = [];
  for (let i = 0; i + K <= a.v.length; i++) {
    const k = key(a.v, i);
    const list = k === null ? undefined : where.get(k);
    if (list === undefined) continue;
    for (const j of list) {
      const dt = a.t[i] - m.t[j];
      if (Math.abs(dt - best * BIN) <= 2 * BIN) near.push(dt);
    }
  }
  return { offset: median(near), votes: top, second, cast };
}

/** Least squares `y = a + b·x`. */
function fit(x, y) {
  const n = x.length;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += x[i];
    sy += y[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i] - mx) * (x[i] - mx);
    sxy += (x[i] - mx) * (y[i] - my);
  }
  const b = sxx > 0 ? sxy / sxx : 0;
  return { a: my - b * mx, b };
}

/**
 * Pairs the rows of the bench's file with the meter's own log one by one (informational since D56; D34's bar was the
 * same rows and the same values). `bench`, `meter`: results of `parseLog`. Options: `line` (the clock line of
 * bar.mjs, bench − meter = a + b·(t − x0); without it the offset is found from runs of equal values within
 * `windowMs`), `valueOffsetV` (taken from the bench's values first: the meter's own log can be offset, notes-X3),
 * `minMinutes` (10). Returns the report as data; `reportText` prints it. `verdict` is D34's old one.
 */
export function compare(bench, meter, options = {}) {
  const windowMs = options.windowMs ?? 30_000;
  const minMinutes = options.minMinutes ?? 10;
  // Decimals as the meter writes them (6 for DC V); the bench's longer text is rounded to that, half away from zero.
  let decimals = -1;
  for (let n = 0; n < meter.rows.length && decimals < 0; n++) decimals = decimalsOf(meter.rows[n].text);
  if (decimals < 0) decimals = 6;
  const shift = Math.round((options.valueOffsetV ?? 0) * 10 ** decimals);
  const pack = (log, by) => ({ t: Float64Array.from(log.rows, (r) => r.t), v: log.rows.map((r) => { const x = scaled(r.text, decimals); return x === null ? null : x - by; }), rows: log.rows });
  const a = pack(bench, shift);
  const m = pack(meter, 0);
  const out = {
    bench: bench.name, meter: meter.name, decimals, benchRows: a.t.length, meterRows: m.t.length, benchSkipped: bench.skipped, meterSkipped: meter.skipped,
    aligned: false, reason: '', verdict: 'FAIL', why: [], valueOffset: shift,
  };
  if (a.t.length < 10 || m.t.length < 10) {
    out.reason = 'fewer than 10 rows in one of the files';
    out.why.push(out.reason);
    return out;
  }
  const steps = [];
  for (let j = 1; j < m.t.length; j++) steps.push(m.t[j] - m.t[j - 1]);
  const P = median(steps);
  out.periodMs = P;
  const line = options.line;
  const found = line !== undefined ? { offset: line.a + line.b * (m.t[0] - line.x0), byEdges: true } : findOffset(a, m, windowMs);
  if (found === null) {
    out.reason = `no run of values of the bench's file was found in the meter's within ${windowMs / 1000} s of the same clock time: other readings, a clock further off (try --window), or values that never change`;
    out.why.push(out.reason);
    return out;
  }
  out.aligned = true;
  out.coarse = found;
  // Bench − meter at a meter time: the line, or the offset found; the walk follows what is left of the drift.
  const L = line ?? { a: found.offset, b: 0, x0: 0 };
  const at = (tm) => L.a + L.b * (tm - L.x0);
  const toMeter = (tb) => (tb - L.a + L.b * L.x0) / (1 + L.b);
  // The span both cover, on the meter's clock.
  const from = Math.max(m.t[0], toMeter(a.t[0]));
  const to = Math.min(m.t[m.t.length - 1], toMeter(a.t[a.t.length - 1]));
  out.from = from;
  out.to = to;
  out.spanMs = Math.max(0, to - from);
  let i = 0;
  let j = 0;
  while (i < a.t.length && toMeter(a.t[i]) < from - P / 2) i++;
  while (j < m.t.length && m.t[j] < from - P / 2) j++;
  const i0 = i;
  const j0 = j;
  const endA = to + P / 2;
  const score = (x, y) => {
    let n = 0;
    for (let k = 0; k < 6 && x + k < a.v.length && y + k < m.v.length; k++) if (same(a.v[x + k], m.v[y + k])) n++;
    return n;
  };
  let off = 0;
  const px = [];
  const py = [];
  const pairs = [];
  const missed = [];
  const extra = [];
  let equal = 0;
  let lastDigit = 0;
  const different = [];
  for (;;) {
    const hasA = i < a.t.length && toMeter(a.t[i] - off) <= endA;
    const hasM = j < m.t.length && m.t[j] <= endA;
    if (!hasA && !hasM) break;
    let act;
    if (!hasA) act = 'missed';
    else if (!hasM) act = 'extra';
    else {
      const d = a.t[i] - off - at(m.t[j]) - m.t[j];
      if (Math.abs(d) <= 0.25 * P) act = 'pair';
      else if (d > 0.75 * P) act = 'missed';
      else if (d < -0.75 * P) act = 'extra';
      else {
        // Between a quarter and three quarters of a period apart: the values that follow decide; a tie goes by time.
        const asPair = score(i, j);
        const other = d > 0 ? score(i, j + 1) : score(i + 1, j);
        act = asPair > other || (asPair === other && Math.abs(d) <= 0.5 * P) ? 'pair' : d > 0 ? 'missed' : 'extra';
      }
    }
    if (act === 'pair') {
      const dt = a.t[i] - m.t[j];
      const va = a.v[i];
      const vm = m.v[j];
      if (va === vm) equal++;
      else if (va !== null && vm !== null && Math.abs(va - vm) === 1) lastDigit++;
      else different.push({ bench: a.rows[i], meter: m.rows[j] });
      pairs.push(i, j);
      px.push(m.t[j]);
      py.push(dt);
      off += 0.05 * (dt - at(m.t[j]) - off); // follows the drift the line leaves
      i++;
      j++;
    } else if (act === 'missed') {
      missed.push(m.rows[j]);
      j++;
    } else {
      extra.push({ row: a.rows[i], doubled: i > 0 && a.v[i] === a.v[i - 1] });
      i++;
    }
  }
  // A row without a partner within a period of either end of the span is the span's edge, not a lost reading.
  const edge = (t) => t < from + P || t > to - P;
  // The meter's rows inside a gap of the bench's file (rows further apart than `gapMs` and 5 periods) are the gap's.
  const holes = [];
  for (let k = 1; k < a.t.length; k++) if (a.t[k] - a.t[k - 1] > Math.max(options.gapMs ?? 1000, 5 * P)) holes.push([toMeter(a.t[k - 1]), toMeter(a.t[k])]);
  const inHole = (t) => holes.some(([x, y]) => t > x && t < y);
  out.inGaps = missed.filter((r) => !edge(r.t) && inHole(r.t)).length;
  out.gaps = holes.length;
  out.edge = missed.filter((r) => edge(r.t)).length + extra.filter((e) => edge(toMeter(e.row.t))).length;
  out.missed = missed.filter((r) => !edge(r.t) && !inHole(r.t));
  out.extra = extra.filter((e) => !edge(toMeter(e.row.t)));
  out.benchInSpan = i - i0 - (extra.length - out.extra.length);
  out.meterInSpan = j - j0 - (missed.length - out.missed.length);
  out.pairs = px.length;
  out.equal = equal;
  out.lastDigit = lastDigit;
  out.different = different;
  if (px.length >= 2) {
    const x0 = px[0];
    const line = fit(px.map((x) => x - x0), py);
    const x1 = px[px.length - 1] - x0;
    out.offsetStartMs = line.a;
    out.offsetEndMs = line.a + line.b * x1;
    out.driftPpm = line.b * 1e6;
    const res = py.map((y, k) => y - (line.a + line.b * (px[k] - x0)));
    const abs = sorted(res.map(Math.abs));
    const s = sorted(res);
    out.jitter = { median: quantile(abs, 0.5), p95: quantile(abs, 0.95), max: abs[abs.length - 1], early: s[0], late: s[s.length - 1] };
  }
  const why = out.why;
  if (out.spanMs < minMinutes * 60_000) why.push(`the two files overlap for ${span(out.spanMs)}: D34 asked for at least ${minMinutes} minutes`);
  if (out.missed.length > 0) why.push(`${out.missed.length} row(s) of the meter's log are not in the bench's file`);
  if (out.extra.length > 0) why.push(`${out.extra.length} row(s) of the bench's file are not in the meter's log`);
  if (out.benchInSpan !== out.meterInSpan) why.push(`${out.benchInSpan} rows against ${out.meterInSpan} over the same span`);
  if (different.length > 0) why.push(`${different.length} pair(s) differ by more than one last digit`);
  if (out.pairs === 0) why.push('no pair of rows');
  if (why.length === 0) out.verdict = lastDigit === 0 ? 'PASS' : 'PASS-ROUNDING';
  return out;
}

/** The report of `compare` as text. `list`: how many missed, extra and differing rows are printed each. */
export function reportText(r, list = 20) {
  const L = ['rows paired one by one (informational; the verdict is D56\'s above):'];
  L.push(`bench file   ${r.bench}: ${r.benchRows} rows${r.benchSkipped ? ` (${r.benchSkipped} lines skipped)` : ''}`);
  L.push(`meter's log  ${r.meter}: ${r.meterRows} rows${r.meterSkipped ? ` (${r.meterSkipped} lines skipped)` : ''}, values with ${r.decimals} decimals`);
  if (!r.aligned) {
    L.push(`not aligned: ${r.reason}`);
    L.push(`D34's old bar: FAIL: ${r.why.join('; ')}`);
    return L.join('\n');
  }
  L.push(`meter's row period ${r.periodMs.toFixed(0)} ms (median)`);
  if (r.coarse.byEdges) L.push(`aligned by the staircase's edges (the clock line above), bench − meter = ${(r.coarse.offset / 1000).toFixed(3)} s at the meter log's start`);
  else L.push(`aligned by value runs: ${r.coarse.votes} of ${r.coarse.cast} matching runs agree on bench − meter = ${(r.coarse.offset / 1000).toFixed(3)} s (next best place ${r.coarse.second})`);
  L.push(`overlapping span ${span(r.spanMs)}: ${clockText(r.from)} to ${clockText(r.to)} on the meter's clock`);
  L.push(`rows over the span: bench ${r.benchInSpan}, meter ${r.meterInSpan}${r.gaps > 0 ? ` (outside the bench file's ${r.gaps} gap(s), which hold ${r.inGaps} of the meter's rows)` : ''}`);
  L.push(`matched pairs ${r.pairs}: equal to ${r.decimals} decimals${r.valueOffset !== 0 ? ` once the levels' offset (${r.valueOffset} in the last digit) is taken from the bench's values` : ''} ${r.equal}, one last digit apart ${r.lastDigit} (rounding class), different ${r.different.length}`);
  L.push(`missed (in the meter's log, not the bench's) ${r.missed.length}; extra or doubled (in the bench's, not the meter's) ${r.extra.length}; unpaired at the span's edges ${r.edge} (not counted)`);
  for (const m of r.missed.slice(0, list)) L.push(`  missed  meter ${clockText(m.t)}  ${m.text}  (line ${m.line})`);
  if (list > 0 && r.missed.length > list) L.push(`  … ${r.missed.length - list} more`);
  for (const e of r.extra.slice(0, list)) L.push(`  ${e.doubled ? 'doubled' : 'extra  '} bench ${clockText(e.row.t)}  ${e.row.text}  (line ${e.row.line})`);
  if (list > 0 && r.extra.length > list) L.push(`  … ${r.extra.length - list} more`);
  for (const d of r.different.slice(0, list)) L.push(`  differ  bench ${clockText(d.bench.t)} ${d.bench.text} (line ${d.bench.line})  meter ${clockText(d.meter.t)} ${d.meter.text} (line ${d.meter.line})`);
  if (list > 0 && r.different.length > list) L.push(`  … ${r.different.length - list} more`);
  if (r.jitter !== undefined) {
    L.push(`clock offset, bench (PC) − meter: ${(r.offsetStartMs / 1000).toFixed(3)} s at the start, ${(r.offsetEndMs / 1000).toFixed(3)} s at the end; drift ${(r.offsetEndMs - r.offsetStartMs).toFixed(1)} ms over the run (${r.driftPpm.toFixed(1)} ppm)`);
    L.push(`bench stamp against the meter's row time, the offset and drift taken out: median ${r.jitter.median.toFixed(1)} ms, p95 ${r.jitter.p95.toFixed(1)} ms, max ${r.jitter.max.toFixed(1)} ms (earliest ${r.jitter.early.toFixed(1)}, latest +${r.jitter.late.toFixed(1)}); the meter's log has whole milliseconds`);
  }
  if (r.verdict === 'PASS') L.push(`D34's old bar: PASS: ${r.meterInSpan} rows in both over ${span(r.spanMs)}, all ${r.equal} values equal to ${r.decimals} decimals`);
  else if (r.verdict === 'PASS-ROUNDING') L.push(`D34's old bar: PASS-ROUNDING: ${r.meterInSpan} rows in both over ${span(r.spanMs)}; ${r.equal} values equal to ${r.decimals} decimals and ${r.lastDigit} one last digit apart (the meter rounds its own number, the bench the 9 digits FETC? gave), none further`);
  else L.push(`D34's old bar: FAIL: ${r.why.join('; ')} (pairs ${r.pairs}, equal ${r.equal}, last digit ${r.lastDigit}, different ${r.different.length}, missed ${r.missed.length}, extra ${r.extra.length})`);
  return L.join('\n');
}

// ---- two bench files of two meters (D42) ----------------------------------------------------------------------------

/** For every row of A within the span both cover, outside either file's gaps (rows more than `gapMs` and 5 periods
 * apart): the time to the nearest row of B (both stamped by the same PC). */
export function pairTimes(fileA, fileB, gapMs = 1000) {
  const ta = fileA.rows.map((r) => r.t);
  const tb = fileB.rows.map((r) => r.t);
  const out = { a: fileA.name, b: fileB.name, rowsA: ta.length, rowsB: tb.length, n: 0 };
  if (ta.length === 0 || tb.length === 0) return out;
  const from = Math.max(ta[0], tb[0]);
  const to = Math.min(ta[ta.length - 1], tb[tb.length - 1]);
  out.spanMs = Math.max(0, to - from);
  const holes = [];
  for (const t of [ta, tb]) {
    const d = [];
    for (let k = 1; k < t.length; k++) d.push(t[k] - t[k - 1]);
    const limit = Math.max(gapMs, 5 * median(d));
    for (let k = 1; k < t.length; k++) if (t[k] - t[k - 1] > limit) holes.push([t[k - 1], t[k]]);
  }
  const out_ = (t) => t < from || t > to || holes.some(([x, y]) => t > x && t < y);
  out.gaps = holes.length;
  const signed = [];
  let j = 0;
  let inB = 0;
  for (const t of tb) if (!out_(t)) inB++;
  for (const t of ta) {
    if (out_(t)) continue;
    while (j + 1 < tb.length && Math.abs(tb[j + 1] - t) <= Math.abs(tb[j] - t)) j++;
    signed.push(tb[j] - t);
  }
  out.n = signed.length;
  out.inB = inB;
  if (signed.length === 0) return out;
  const abs = sorted(signed.map(Math.abs));
  out.median = quantile(abs, 0.5);
  out.p95 = quantile(abs, 0.95);
  out.max = abs[abs.length - 1];
  out.signedMedian = median(signed);
  const stepsA = [];
  for (let k = 1; k < ta.length; k++) stepsA.push(ta[k] - ta[k - 1]);
  out.periodMs = median(stepsA);
  return out;
}

export function pairText(r) {
  const L = [`meter A  ${r.a}: ${r.rowsA} rows`, `meter B  ${r.b}: ${r.rowsB} rows`];
  if (r.n === 0) {
    L.push('the two files do not overlap in time');
    return L.join('\n');
  }
  L.push(`overlapping span ${span(r.spanMs)}${r.gaps > 0 ? `, ${r.gaps} gap(s) left out` : ''}: ${r.n} rows of A, ${r.inB} of B; A's row period ${r.periodMs.toFixed(0)} ms (median)`);
  L.push(`time from a row of A to the nearest row of B (PC stamps): median ${r.median.toFixed(1)} ms, p95 ${r.p95.toFixed(1)} ms, max ${r.max.toFixed(1)} ms; B is ${Math.abs(r.signedMedian).toFixed(1)} ms ${r.signedMedian >= 0 ? 'after' : 'before'} A at the median`);
  L.push('D42: the two ADCs run free, so up to half a row period between nearest rows is expected; more than that is rows missing on one side.');
  return L.join('\n');
}

// ---- command line ---------------------------------------------------------------------------------------------------

const read = (file) => parseLog(readFileSync(file, 'utf8'), file);

const USAGE = `usage: node compare.mjs <bench file> <meter's own log file> --events <the run's events file> [--key <model:serial>] [options]
       node compare.mjs --pair <bench file of meter A> <bench file of meter B> [options]
options (defaults in brackets): --min-minutes [10] --level-mv [0.1] --equal-pp [1.5] --gap <s> [1] --step-mv [auto]
  --window <s> [30] --max-ppm [10000] --pair-mv [2] --repeat-mv [1] --drift-mv [0.3] --list [20]
  --trim-ms [500] --min-rows [5] (a step's flat part: left out after and before its edges, rows it needs; R3's 1 s steps: 250 and 2)
  --levels (judge as a few long levels; by default when fewer than 10 steps are shared)
  --ppm <meter log's clock rate against the PC> [fitted from 2 live edges up, else 2360]`;

/** Each option: its name on the command line, the bar's key, and the factor from the command line's unit. */
const OPTIONS = { 'min-minutes': ['minMinutes', 1], 'level-mv': ['levelV', 1e-3], 'equal-pp': ['equalPp', 1], gap: ['gapMs', 1000], 'step-mv': ['stepV', 1e-3], window: ['windowMs', 1000], 'max-ppm': ['maxPpm', 1], 'pair-mv': ['pairV', 1e-3], 'repeat-mv': ['repeatV', 1e-3], 'drift-mv': ['driftV', 1e-3], list: ['list', 1], 'trim-ms': ['trimMs', 1], 'min-rows': ['minRows', 1] };

/** Exit codes: 0 PASS or PASS-OFFSET, 1 FAIL, 2 a wrong call or a file that is no HMC8012 log, 3 NO-STEPS. */
export const exitCode = (verdict) => (verdict === 'PASS' || verdict === 'PASS-OFFSET' ? 0 : verdict === 'NO-STEPS' ? 3 : 1);

export function main(argv) {
  const args = [];
  const o = { list: 20 };
  let pair = false;
  let bad = false;
  for (let n = 0; n < argv.length; n++) {
    const x = argv[n];
    if (x === '--pair') pair = true;
    else if (x === '--levels') o.levels = true;
    else if (x === '--ppm' && n + 1 < argv.length) {
      o.ppm = Number(argv[++n]);
      if (!Number.isFinite(o.ppm)) bad = true;
    }
    else if (x === '--events' && n + 1 < argv.length) o.events = parseEvents(readFileSync(argv[++n], 'utf8'));
    else if (x === '--key' && n + 1 < argv.length) o.key = argv[++n];
    else if (x.startsWith('--') && x.slice(2) in OPTIONS) {
      const [key, unit] = OPTIONS[x.slice(2)];
      const v = Number(argv[++n]);
      if (!(v > 0) && !(v === 0 && (key === 'minMinutes' || key === 'list'))) bad = true;
      o[key] = v * unit;
    } else if (x.startsWith('--')) bad = true;
    else args.push(x);
  }
  if (args.length !== 2 || bad) return { code: 2, text: USAGE };
  const one = read(args[0]);
  const two = read(args[1]);
  if (pair) {
    const r = checkPair(one, two, o);
    return { code: exitCode(r.verdict), text: `${sumPairText(r, o.list)}\n\n${pairText(pairTimes(one, two))}` };
  }
  const r = checkRun(one, two, o);
  const rows = compare(one, two, { line: r.line, valueOffsetV: r.levels?.offset, windowMs: o.windowMs ?? BAR.windowMs, minMinutes: o.minMinutes ?? BAR.minMinutes });
  return { code: exitCode(r.verdict), text: `${runText(r, o.list)}\n\n${reportText(rows, o.list)}` };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { code, text } = main(process.argv.slice(2));
    console.log(text);
    process.exitCode = code;
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 2;
  }
}
