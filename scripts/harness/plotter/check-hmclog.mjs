// N1d-4: the R&S HMC8012 / HMC804x logging files (lib/waveforms/hmcLog.ts).
// 1. Synthetic logs from the manuals' examples (fixtures/hmclog.mjs: HMC8012 in DCV+ACV, DCI, resistance,
//    temperature and frequency, decimal comma or point, `clipped` flags; HMC8043 with 3 channels, decimal comma;
//    HMC8041 across midnight; HMC8042 with 200 000 rows at 200 Sa/s; a tab-separated .txt) read whole and streamed in
//    4093-byte chunks: X (seconds after the first row, midnight added), the time origin, every value, names, units,
//    the instrument and header fields equal to the generator's truth exactly.
// 2. Hostile and broken logs: no header (not taken as an HMC log), ragged lines skipped and counted, huge header
//    counts not trusted, no column line, data before it, a 2 MiB header, no numbers, 5 000 columns, a 2 MB line.
// 3. N1d-6: the owner's real HMC8012 logs B0.CSV and A0.CSV, read where they are by exact path (SKIP when missing),
//    against a plain split written here (not the reader): rows equal to `Actual Count`, every reading and the flag
//    channels row by row, the clock time of the first and last rows and at both midnights, the header fields; whole,
//    streamed and through the data core.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import { timedLoad } from './check-stream.mjs';
import { hmcLogHostile, hmcLogSet } from './fixtures/hmclog.mjs';
import { MEAS } from './fixtures/make-rtb-excerpts.mjs';
import { expect, guard, loaders, readAb, section, skip } from './lib.mjs';

const stream = importedStream.default ?? importedStream;

function compare(tag, ds, want) {
  const p = [];
  const n = want.x.length;
  if (ds.x.length !== n) return [`${tag}: ${ds.x.length} rows, want ${n}`];
  for (let i = 0; i < n; i++) {
    if (ds.x[i] !== want.x[i]) {
      p.push(`${tag}: x[${i}] ${ds.x[i]} want ${want.x[i]}`);
      break;
    }
  }
  if ((ds.timeOrigin ?? null) !== want.timeOrigin) p.push(`${tag}: time origin ${ds.timeOrigin} want ${want.timeOrigin}`);
  if (ds.channels.length !== want.channels.length) p.push(`${tag}: ${ds.channels.length} channels, want ${want.channels.length}`);
  want.channels.forEach((w, k) => {
    const c = ds.channels[k];
    if (!c) return;
    if (c.name !== w.name || c.unit !== w.unit || c.kind !== w.kind) p.push(`${tag}: channel ${k} "${c.name}" [${c.unit}] ${c.kind}, want "${w.name}" [${w.unit}] ${w.kind}`);
    if (w.kind === 'digital') {
      // The transitions agree with the 0/1 column.
      const t = c.digital;
      let edges = 0;
      for (let i = 0, prev = -1; i < n; i++) if (w.values[i] !== prev) (edges++, (prev = w.values[i]));
      if (!t || t.times.length !== edges || t.values[0] !== String(w.values[0])) p.push(`${tag}: ${w.name}'s track has ${t?.times.length} transitions, want ${edges}`);
    }
    for (let i = 0; i < n; i++) {
      const a = c.values[i];
      const b = w.values[i];
      if (a !== b && !(a !== a && b !== b)) {
        p.push(`${tag}: ${w.name}[${i}] ${a} want ${b}`);
        break;
      }
    }
  });
  const si = ds.sourceInfo;
  if (si?.reader !== 'rsHmcLog') p.push(`${tag}: reader ${si?.reader}`);
  if (si?.instrument?.vendor !== 'Rohde & Schwarz' || si?.instrument?.model !== want.model) p.push(`${tag}: instrument ${JSON.stringify(si?.instrument)}`);
  const fields = Object.fromEntries((si?.fields ?? []).map((f) => [f.key, f.value]));
  for (const [k, v] of Object.entries(want.fields)) if (fields[k] !== v) p.push(`${tag}: field ${k} "${fields[k]}" want "${v}"`);
  if (fields['Logging Interval'] && (si.fields.find((f) => f.key === 'Logging Interval')?.unit ?? '') !== 's') p.push(`${tag}: logging interval without its unit s`);
  if (want.flagged && fields['Flagged rows'] !== `${want.flagged} (${want.flags})`) p.push(`${tag}: flagged rows "${fields['Flagged rows']}", want "${want.flagged} (${want.flags})"`);
  if (want.flagged && !ds.warnings.some((w) => w.startsWith(`${want.flagged} row(s) are flagged (${want.flags}); their readings are kept`))) p.push(`${tag}: no flagged-rows warning in ${JSON.stringify(ds.warnings)}`);
  if (ds.warnings.some((w) => /were logged|Skipped|steps back/.test(w))) p.push(`${tag}: warnings ${JSON.stringify(ds.warnings)}`);
  return p;
}

async function synthetic() {
  const set = hmcLogSet();
  const p = [];
  let rows = 0;
  let longMs = 0;
  for (const e of set) {
    try {
      p.push(...compare(`${e.name} (whole)`, loaders.parseWaveformText(e.text, e.name, {}), e.want));
    } catch (err) {
      p.push(`${e.name} (whole): refused: ${err.message}`);
    }
    const bytes = new TextEncoder().encode(e.text);
    const t0 = performance.now();
    try {
      const r = await stream.streamWaveform(stream.byteSource(bytes), e.name, { precision: 'f64' }, { chunkBytes: 4093 });
      if (e.name.includes('long')) longMs = performance.now() - t0;
      p.push(...compare(`${e.name} (stream)`, r.ds, e.want));
      if (r.skipped.malformed || r.skipped.empty) p.push(`${e.name}: skipped ${JSON.stringify(r.skipped)}`);
    } catch (err) {
      p.push(`${e.name} (stream): refused: ${err.message}`);
    }
    rows += e.want.x.length;
  }
  const mid = set.find((e) => e.name === 'hmc8041-midnight.csv');
  if (mid.want.days !== 1) p.push(`the midnight fixture passes ${mid.want.days} midnights`);
  const own = set.find((e) => e.name === 'hmc8012-owner-form.csv');
  if (own.want.days !== 2 || !/Overrange \d+, Clipped \d+/.test(own.want.flags)) p.push(`the owner-form fixture passes ${own.want.days} midnights with flags ${own.want.flags}`);
  expect('synthetic HMC8012 and HMC804x logs read as written (DCV/ACV, DCI, RES in Ω, TEMP, FREQ, flagged rows keeping their readings with a digital channel per flag, decimal comma and point, 3 channels, midnight, the owner’s quoted HMC8012 form over two midnights, 200 000 rows, tab), whole and streamed', p, `${set.length} files, ${rows} rows; values, X and time origins exact; the 200 000-row log streamed in ${longMs.toFixed(0)} ms`);
}

async function hostile() {
  const p = [];
  const list = hmcLogHostile();
  for (const h of list) {
    const bytes = new TextEncoder().encode(h.text);
    let r = null;
    let err = null;
    try {
      r = await stream.streamWaveform(stream.byteSource(bytes), h.name, {}, { chunkBytes: 65521 });
    } catch (e) {
      err = e;
    }
    const why = err ? `${err.code ?? ''} ${err.message}` : '';
    if (h.notHmc) {
      if (r && r.ds.sourceInfo?.reader === 'rsHmcLog') p.push(`${h.name}: read as an HMC log`);
    } else if (h.refuse) {
      if (!err) p.push(`${h.name}: read (${r.ds.x.length} rows)`);
      else if (!h.refuse.test(why)) p.push(`${h.name}: "${why}"`);
    } else if (err) p.push(`${h.name}: refused: ${why}`);
    else {
      const w = h.read;
      if (r.ds.x.length !== w.rows) p.push(`${h.name}: ${r.ds.x.length} rows, want ${w.rows}`);
      if (r.skipped.malformed !== w.malformed) p.push(`${h.name}: malformed ${r.skipped.malformed}, want ${w.malformed}`);
      if (w.empty !== undefined && r.skipped.empty !== w.empty) p.push(`${h.name}: empty ${r.skipped.empty}, want ${w.empty}`);
      if (w.warning && !r.ds.warnings.some((x) => w.warning.test(x))) p.push(`${h.name}: warnings ${JSON.stringify(r.ds.warnings)}`);
    }
  }
  expect('hostile and broken HMC logs: refused with the reason, or read with the bad lines skipped and counted', p, `${list.length} files`);
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

/**
 * The owner's HMC8012 log read independently: header lines `"Key:"; value` and `#Key;value` (unquoted, colon and
 * padding dropped), the column line, then `value;flag;hh:mm:ss:mmm` rows; a day is added whenever the time goes back.
 */
function plainHmc(text) {
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  const header = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (l.includes('Timestamp')) break;
    const at = l.indexOf(';');
    if (at < 0) continue;
    const key = l.slice(0, at).replaceAll('"', '').replace(/^#/, '').replace(/:$/, '').replace(/\[s\]$/, '').trim();
    header[key] = l.slice(at + 1).replaceAll(';', '').trim();
  }
  const columns = lines[i];
  const rows = [];
  let day = 0;
  let prev = -1;
  const crossings = [];
  for (i++; i < lines.length; i++) {
    if (!lines[i]) continue;
    const [v, flag, ts] = lines[i].split(';');
    const [hh, mm, ss, ms] = ts.split(':').map(Number);
    const tod = ((hh * 60 + mm) * 60 + ss) * 1000 + ms;
    if (prev >= 0 && tod < prev) {
      day++;
      crossings.push(rows.length);
    }
    prev = tod;
    rows.push({ v: Number(v), flag: flag.trim(), ts, day, tod });
  }
  return { header, columns, rows, crossings };
}

/** The local clock time of epoch second `t`, as the log writes it with the date in front. */
function clockOf(t) {
  const d = new Date(Math.round(t * 1000));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}:${pad(d.getMilliseconds(), 3)}`;
}

function compareReal(tag, ds, plain) {
  const p = [];
  const { rows, header, crossings } = plain;
  const n = rows.length;
  if (ds.x.length !== n) return { p: [`${tag}: ${ds.x.length} rows, plain split ${n}`], readings: 0, texts: [], counts: [], flagged: 0 };
  const fields = Object.fromEntries((ds.sourceInfo?.fields ?? []).map((f) => [f.key, f.value]));
  const tod0 = rows[0].tod;
  const [y, mo, d] = header.Date.split('-').map(Number);
  const wantClock = (r) => {
    const dt = new Date(y, mo - 1, d + r.day);
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${r.ts}`;
  };
  let readings = 0;
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const x = (r.day * 86_400_000 + r.tod - tod0) / 1000;
    if (ds.x[i] !== x) {
      p.push(`${tag}: x[${i}] ${ds.x[i]}, plain ${x}`);
      break;
    }
    if (ds.channels[0].values[i] !== r.v) {
      p.push(`${tag}: DCV[${i}] ${ds.channels[0].values[i]}, plain ${r.v}`);
      break;
    }
    readings++;
  }
  // The flags: one digital channel per text, 1 exactly on its rows.
  const texts = [...new Set(rows.map((r) => r.flag).filter(Boolean))];
  const counts = texts.map((t) => rows.filter((r) => r.flag === t).length);
  const flagged = rows.filter((r) => r.flag).length;
  const digital = ds.channels.filter((c) => c.kind === 'digital');
  if (digital.map((c) => c.name).join() !== texts.join()) p.push(`${tag}: flag channels ${digital.map((c) => c.name).join()}, plain ${texts.join()}`);
  for (const c of digital) {
    for (let i = 0; i < n; i++) {
      if (c.values[i] !== (rows[i].flag === c.name ? 1 : 0)) {
        p.push(`${tag}: ${c.name}[${i}] ${c.values[i]}`);
        break;
      }
    }
  }
  const flagText = `${flagged} (${texts.map((t, k) => `${t} ${counts[k]}`).join(', ')})`;
  if (fields['Flagged rows'] !== flagText) p.push(`${tag}: Flagged rows "${fields['Flagged rows']}", plain "${flagText}"`);
  if (!ds.warnings.some((w) => w.startsWith(`${flagged} row(s) are flagged`))) p.push(`${tag}: warnings ${JSON.stringify(ds.warnings)}`);
  if (ds.warnings.some((w) => /were logged|Skipped|steps back|not numbers/.test(w))) p.push(`${tag}: warnings ${JSON.stringify(ds.warnings)}`);
  // Clock time: the first and last rows and both sides of every midnight.
  if (ds.timeOrigin === undefined) p.push(`${tag}: no time origin`);
  else for (const i of [0, n - 1, ...crossings.flatMap((k) => [k - 1, k])]) if (clockOf(ds.timeOrigin + ds.x[i]) !== wantClock(rows[i])) p.push(`${tag}: row ${i} at ${clockOf(ds.timeOrigin + ds.x[i])}, the log ${wantClock(rows[i])}`);
  // The header.
  const si = ds.sourceInfo;
  if (si?.reader !== 'rsHmcLog' || si.instrument?.vendor !== 'Rohde & Schwarz' || si.instrument?.model !== 'HMC8012') p.push(`${tag}: ${si?.reader} ${JSON.stringify(si?.instrument)}`);
  if (Number(header['Actual Count']) !== n) p.push(`${tag}: Actual Count ${header['Actual Count']}, ${n} rows`);
  for (const k of ['Date', 'Start Time', 'Stop Time', 'ADC Rate', 'AC Filter', 'Input Imp.', 'Mode', 'Logging Interval', 'Actual Count']) if (fields[k] !== header[k]) p.push(`${tag}: field ${k} "${fields[k]}", the log "${header[k]}"`);
  if (si?.fields.find((f) => f.key === 'Logging Interval')?.unit !== 's') p.push(`${tag}: Logging Interval without its unit`);
  if (ds.channels[0].name !== 'DCV' || ds.channels[0].unit !== 'V') p.push(`${tag}: channel ${ds.channels[0].name} [${ds.channels[0].unit}]`);
  return { p, readings, texts, counts, flagged };
}

async function realFiles() {
  for (const name of ['B0.CSV', 'A0.CSV']) {
    const path = join(MEAS, name);
    await guard(`owner ${name}`, async () => {
      if (!existsSync(path)) return skip(`owner's HMC8012 log ${name}`, `${path} is not on this machine`);
      const bytes = readFileSync(path);
      const plain = plainHmc(bytes.toString('latin1'));
      const n = plain.rows.length;
      const p = [];
      const whole = loaders.parseWaveformText(bytes.toString('utf8'), name, {});
      const out = compareReal(`${name} (whole)`, whole, plain);
      p.push(...out.p);
      const t0 = performance.now();
      const r = await stream.streamWaveform(stream.byteSource(new Uint8Array(bytes)), name, { precision: 'f64' }, { chunkBytes: 65521 });
      const ms = performance.now() - t0;
      p.push(...compareReal(`${name} (stream)`, r.ds, plain).p);
      if (r.skipped.malformed || r.skipped.empty) p.push(`${name}: skipped ${JSON.stringify(r.skipped)}`);
      // Through the data core: the reading, the flag channels as digital, the time origin.
      const core = await timedLoad(name, readAb(path));
      const res = core.h.of('result')[0];
      const cds = res ? core.h.c.datasets.get(res.value.datasetId)?.ds : undefined;
      if (!cds) p.push(`core: ${JSON.stringify(core.h.of('error')[0])}`);
      else {
        const kinds = cds.channels.map((c) => `${c.name}:${c.kind}`).join();
        if (kinds !== ['DCV:analog', ...out.texts.map((t) => `${t}:digital`)].join()) p.push(`core channels ${kinds}`);
        if (cds.timeOrigin !== whole.timeOrigin) p.push(`core time origin ${cds.timeOrigin}`);
      }
      const first = plain.rows[0];
      const last = plain.rows[n - 1];
      const mid = plain.crossings.map((k) => `row ${k} ${clockOf(whole.timeOrigin + whole.x[k])} (x ${whole.x[k]} s)`).join(', ');
      const detail = `${n} rows = Actual Count, ${out.readings} readings exact, first ${first.v} V at ${clockOf(whole.timeOrigin)}, last ${last.v} V at ${clockOf(whole.timeOrigin + whole.x[n - 1])} (x ${whole.x[n - 1]} s), midnights at ${mid}; ${out.flagged} flagged (${out.texts.map((t, k) => `${t} ${out.counts[k]}`).join(', ')}); streamed in ${ms.toFixed(0)} ms`;
      if (plain.crossings.length !== 2) p.push(`${name}: the plain split finds ${plain.crossings.length} midnights, the file passes two`);
      expect(`owner's HMC8012 log ${name} (N1d-6): rows, readings, flag channels, clock time across two midnights and header fields equal to a plain split, whole, streamed and through the core`, p, detail);
    });
  }
}

export async function runHmcLogChecks() {
  section('Formats: R&S HMC8012 / HMC804x logs (N1d-4)');
  await synthetic();
  await hostile();
  await realFiles();
}
