// Instrument control, the real-run comparison (D34, D42). Dependency-free; Node 22 or newer.
//
//   node compare.mjs <bench file> <meter's own log file> [--window <s>] [--min-minutes <n>] [--list <n>]
//   node compare.mjs --pair <bench file of meter A> <bench file of meter B>
//
// Both files are read where they are, by exact path. Nothing of the site is imported: the parser below is this
// script's own (the HMC log shape of docs/bench/notes-B1a-R0.md §3). See README.md for what is reported and why.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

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
 * Compares the bench's file with the meter's own log of the same readings.
 * `bench`, `meter`: results of `parseLog`. Options: `windowMs` (how far the two clocks may be apart; default 30 s),
 * `minMinutes` (D34: 10). Returns the report as data; `reportText` prints it.
 */
export function compare(bench, meter, options = {}) {
  const windowMs = options.windowMs ?? 30_000;
  const minMinutes = options.minMinutes ?? 10;
  // Decimals as the meter writes them (6 for DC V); the bench's longer text is rounded to that, half away from zero.
  let decimals = -1;
  for (let n = 0; n < meter.rows.length && decimals < 0; n++) decimals = decimalsOf(meter.rows[n].text);
  if (decimals < 0) decimals = 6;
  const pack = (log) => ({ t: Float64Array.from(log.rows, (r) => r.t), v: log.rows.map((r) => scaled(r.text, decimals)), rows: log.rows });
  const a = pack(bench);
  const m = pack(meter);
  const out = {
    bench: bench.name, meter: meter.name, decimals, benchRows: a.t.length, meterRows: m.t.length, benchSkipped: bench.skipped, meterSkipped: meter.skipped,
    aligned: false, reason: '', verdict: 'FAIL', why: [],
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
  const found = findOffset(a, m, windowMs);
  if (found === null) {
    out.reason = `no run of values of the bench's file was found in the meter's within ${windowMs / 1000} s of the same clock time: other readings, a clock further off (try --window), or values that never change`;
    out.why.push(out.reason);
    return out;
  }
  out.aligned = true;
  out.coarse = found;
  // The span both cover, on the meter's clock.
  const from = Math.max(m.t[0], a.t[0] - found.offset);
  const to = Math.min(m.t[m.t.length - 1], a.t[a.t.length - 1] - found.offset);
  out.from = from;
  out.to = to;
  out.spanMs = Math.max(0, to - from);
  let i = 0;
  let j = 0;
  while (i < a.t.length && a.t[i] - found.offset < from - P / 2) i++;
  while (j < m.t.length && m.t[j] < from - P / 2) j++;
  const i0 = i;
  const j0 = j;
  const endA = to + P / 2;
  const score = (x, y) => {
    let n = 0;
    for (let k = 0; k < 6 && x + k < a.v.length && y + k < m.v.length; k++) if (same(a.v[x + k], m.v[y + k])) n++;
    return n;
  };
  let off = found.offset;
  const px = [];
  const py = [];
  const pairs = [];
  const missed = [];
  const extra = [];
  let equal = 0;
  let lastDigit = 0;
  const different = [];
  for (;;) {
    const hasA = i < a.t.length && a.t[i] - off <= endA;
    const hasM = j < m.t.length && m.t[j] <= endA;
    if (!hasA && !hasM) break;
    let act;
    if (!hasA) act = 'missed';
    else if (!hasM) act = 'extra';
    else {
      const d = a.t[i] - off - m.t[j];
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
      off += 0.05 * (dt - off); // follows the drift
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
  out.edge = missed.filter((r) => edge(r.t)).length + extra.filter((e) => edge(e.row.t - found.offset)).length;
  out.missed = missed.filter((r) => !edge(r.t));
  out.extra = extra.filter((e) => !edge(e.row.t - found.offset));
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
  if (out.spanMs < minMinutes * 60_000) why.push(`the two files overlap for ${span(out.spanMs)}: D34 asks for at least ${minMinutes} minutes`);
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
  const L = [];
  L.push(`bench file   ${r.bench}: ${r.benchRows} rows${r.benchSkipped ? ` (${r.benchSkipped} lines skipped)` : ''}`);
  L.push(`meter's log  ${r.meter}: ${r.meterRows} rows${r.meterSkipped ? ` (${r.meterSkipped} lines skipped)` : ''}, values with ${r.decimals} decimals`);
  if (!r.aligned) {
    L.push(`not aligned: ${r.reason}`);
    L.push(`FAIL: ${r.why.join('; ')}`);
    return L.join('\n');
  }
  L.push(`meter's row period ${r.periodMs.toFixed(0)} ms (median)`);
  L.push(`aligned by value runs: ${r.coarse.votes} of ${r.coarse.cast} matching runs agree on bench − meter = ${(r.coarse.offset / 1000).toFixed(3)} s (next best place ${r.coarse.second})`);
  L.push(`overlapping span ${span(r.spanMs)}: ${clockText(r.from)} to ${clockText(r.to)} on the meter's clock`);
  L.push(`rows over the span: bench ${r.benchInSpan}, meter ${r.meterInSpan}`);
  L.push(`matched pairs ${r.pairs}: equal to ${r.decimals} decimals ${r.equal}, one last digit apart ${r.lastDigit} (rounding class), different ${r.different.length}`);
  L.push(`missed (in the meter's log, not the bench's) ${r.missed.length}; extra or doubled (in the bench's, not the meter's) ${r.extra.length}; unpaired at the span's edges ${r.edge} (not counted)`);
  for (const m of r.missed.slice(0, list)) L.push(`  missed  meter ${clockText(m.t)}  ${m.text}  (line ${m.line})`);
  if (r.missed.length > list) L.push(`  … ${r.missed.length - list} more`);
  for (const e of r.extra.slice(0, list)) L.push(`  ${e.doubled ? 'doubled' : 'extra  '} bench ${clockText(e.row.t)}  ${e.row.text}  (line ${e.row.line})`);
  if (r.extra.length > list) L.push(`  … ${r.extra.length - list} more`);
  for (const d of r.different.slice(0, list)) L.push(`  differ  bench ${clockText(d.bench.t)} ${d.bench.text} (line ${d.bench.line})  meter ${clockText(d.meter.t)} ${d.meter.text} (line ${d.meter.line})`);
  if (r.different.length > list) L.push(`  … ${r.different.length - list} more`);
  if (r.jitter !== undefined) {
    L.push(`clock offset, bench (PC) − meter: ${(r.offsetStartMs / 1000).toFixed(3)} s at the start, ${(r.offsetEndMs / 1000).toFixed(3)} s at the end; drift ${(r.offsetEndMs - r.offsetStartMs).toFixed(1)} ms over the run (${r.driftPpm.toFixed(1)} ppm)`);
    L.push(`bench stamp against the meter's row time, the offset and drift taken out: median ${r.jitter.median.toFixed(1)} ms, p95 ${r.jitter.p95.toFixed(1)} ms, max ${r.jitter.max.toFixed(1)} ms (earliest ${r.jitter.early.toFixed(1)}, latest +${r.jitter.late.toFixed(1)}); the meter's log has whole milliseconds`);
  }
  if (r.verdict === 'PASS') L.push(`PASS: ${r.meterInSpan} rows in both over ${span(r.spanMs)}, all ${r.equal} values equal to ${r.decimals} decimals`);
  else if (r.verdict === 'PASS-ROUNDING') L.push(`PASS-ROUNDING: ${r.meterInSpan} rows in both over ${span(r.spanMs)}; ${r.equal} values equal to ${r.decimals} decimals and ${r.lastDigit} one last digit apart (the meter rounds its own number, the bench the 9 digits FETC? gave), none further`);
  else L.push(`FAIL: ${r.why.join('; ')} (pairs ${r.pairs}, equal ${r.equal}, last digit ${r.lastDigit}, different ${r.different.length}, missed ${r.missed.length}, extra ${r.extra.length})`);
  return L.join('\n');
}

// ---- two bench files of two meters (D42) ----------------------------------------------------------------------------

/** For every row of A within the span both cover: the time to the nearest row of B (both stamped by the same PC). */
export function pairTimes(fileA, fileB) {
  const ta = fileA.rows.map((r) => r.t);
  const tb = fileB.rows.map((r) => r.t);
  const out = { a: fileA.name, b: fileB.name, rowsA: ta.length, rowsB: tb.length, n: 0 };
  if (ta.length === 0 || tb.length === 0) return out;
  const from = Math.max(ta[0], tb[0]);
  const to = Math.min(ta[ta.length - 1], tb[tb.length - 1]);
  out.spanMs = Math.max(0, to - from);
  const signed = [];
  let j = 0;
  let inB = 0;
  for (const t of tb) if (t >= from && t <= to) inB++;
  for (const t of ta) {
    if (t < from || t > to) continue;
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
  L.push(`overlapping span ${span(r.spanMs)}: ${r.n} rows of A, ${r.inB} of B; A's row period ${r.periodMs.toFixed(0)} ms (median)`);
  L.push(`time from a row of A to the nearest row of B (PC stamps): median ${r.median.toFixed(1)} ms, p95 ${r.p95.toFixed(1)} ms, max ${r.max.toFixed(1)} ms; B is ${Math.abs(r.signedMedian).toFixed(1)} ms ${r.signedMedian >= 0 ? 'after' : 'before'} A at the median`);
  L.push('D42: the two ADCs run free, so up to half a row period between nearest rows is expected; more than that is rows missing on one side.');
  return L.join('\n');
}

// ---- command line ---------------------------------------------------------------------------------------------------

const read = (file) => parseLog(readFileSync(file, 'utf8'), file);

export function main(argv) {
  const args = [];
  const opt = { window: 30, 'min-minutes': 10, list: 20 };
  let pair = false;
  for (let n = 0; n < argv.length; n++) {
    const x = argv[n];
    if (x === '--pair') pair = true;
    else if (x.startsWith('--') && x.slice(2) in opt) opt[x.slice(2)] = Number(argv[++n]);
    else args.push(x);
  }
  if (args.length !== 2 || Object.values(opt).some((v) => !(v >= 0))) {
    return { code: 2, text: 'usage: node compare.mjs <bench file> <meter\'s own log file> [--window <s>] [--min-minutes <n>] [--list <n>]\n       node compare.mjs --pair <bench file of meter A> <bench file of meter B>' };
  }
  if (pair) return { code: 0, text: pairText(pairTimes(read(args[0]), read(args[1]))) };
  const r = compare(read(args[0]), read(args[1]), { windowMs: opt.window * 1000, minMinutes: opt['min-minutes'] });
  return { code: r.verdict === 'FAIL' ? 1 : 0, text: reportText(r, opt.list) };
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
