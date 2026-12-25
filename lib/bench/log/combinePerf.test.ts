// M3 (D73): a 10-hour night of four instruments (a meter at SLOW, one at FAST with a 10-minute hole, two supplies,
// one with CH2 off and one whose 70-minute hole starts a new file), across midnight, combined within a time and
// memory budget, with progress at least every second, every cell at 1 s checked against the readings fed.

import test from 'node:test';
import assert from 'node:assert/strict';

import { isoLocal } from '../../serial/logger/format';
import type { LogFile } from '../../serial/logger/sink';
import type { SupplyReading } from '../drivers/hmc8042';
import { combineFiles, type CombineSource } from './combine';
import { MeterLog, SupplyLog } from './instrumentLog';
import { bench, hash, reading, STATE, TEXTS, ZONE, type Bench } from './testrig';

const HOURS = 10;
/** Budgets: about 20 times the time measured on the owner's laptop (170 and 250 ms, notes-M3) for a slower CI
 * runner; the memory is the growth of heap and array buffers at its peak, garbage not yet collected included (the
 * inputs are 19 MiB; what the reader holds at once is 1 MiB a track and the 256 kB output piece). */
const BUDGET_MS = 5_000;
const BUDGET_MB = 64;

interface Row {
  wall: number;
  fields: (string | null)[];
  file: string;
}

interface Track {
  period: number;
  cols: number;
  rows: Row[];
}

const SUPPLY_TEXT: [string, string, string, string][] = [
  ['5.000E+00', '1.0000E-01', '1.2000E+01', '5.0000E-02'],
  ['5.001E+00', '1.0002E-01', '1.2001E+01', '5.0001E-02'],
  ['4.999E+00', '9.9990E-02', '1.1999E+01', '4.9999E-02'],
];

async function night(b: Bench): Promise<Track[]> {
  const t0 = b.clock.now();
  const end = t0 + HOURS * 3_600_000;
  const tracks: Track[] = [];
  const note = (rows: Row[], file: LogFile | null, wall: number, fields: (string | null)[], last: { f: LogFile | null; n: number }): void => {
    if (file === null || (file === last.f && file.records === last.n)) return;
    last.f = file;
    last.n = file.records;
    rows.push({ wall, fields, file: file.name });
  };
  // Meters: SLOW every 200 ms; FAST every 97 ms with no reading from 3 h to 3 h 10 min.
  for (const [serial, rate, step] of [['100001', 'SLOW', 200], ['100002', 'FAST', 97]] as const) {
    const log = new MeterLog(b.store, b.events, { model: 'HMC8012', serial, firmware: '01.207' });
    log.setState({ ...STATE, rate, settingsKey: `VOLT|40|${rate}` });
    const rows: Row[] = [];
    const last = { f: null as LogFile | null, n: 0 };
    let i = 0;
    for (let t = t0; t < end; t += step, i++) {
      if (rate === 'FAST' && t - t0 >= 3 * 3_600_000 && t - t0 < 3 * 3_600_000 + 600_000) continue;
      const text = i % 997 === 0 ? '9.9E+37' : TEXTS[i % TEXTS.length];
      log.reading(reading(t, text));
      note(rows, log.file, b.wall(t), [text === '9.9E+37' ? null : text], last);
      if (i === 0) await b.idle();
    }
    log.stop(end);
    tracks.push({ period: step === 200 ? 200 : 97, cols: 1, rows });
  }
  // Supplies: polled every second with up to 40 ms of jitter; the first with a 70-minute hole (a new file).
  for (const [serial, ch2] of [['200001', true], ['200002', false]] as const) {
    const log = new SupplyLog(b.store, b.events, { model: 'HMC8042', serial, firmware: '01.303' });
    const rows: Row[] = [];
    const last = { f: null as LogFile | null, n: 0 };
    let i = 0;
    for (let t = t0; t < end; t += 1000, i++) {
      if (ch2 && t - t0 >= 5 * 3_600_000 && t - t0 < 5 * 3_600_000 + 4_200_000) continue;
      const tt = t + Math.floor(40 * hash(i + (ch2 ? 0 : 7_777_777)));
      const x = SUPPLY_TEXT[i % 3];
      const text: SupplyReading['text'] = ch2 ? [...x] : [x[0], x[1], null, null];
      log.reading({ t: tt, v: [null, null], i: [null, null], text, anyLive: true });
      note(rows, log.file, b.wall(tt), text, last);
      if (i === 0) await b.idle();
    }
    log.stop(end);
    tracks.push({ period: 1000, cols: 4, rows });
  }
  b.store.flush();
  await b.idle();
  return tracks;
}

test(`D73 a ${HOURS}-hour night of two meters and two supplies combined at 1 s and 0.2 s within its time and memory budget, progress at least every second, every cell at 1 s as computed from the readings`, async () => {
  const b = await bench('2026-12-15T19:00:00.000+01:00');
  const tracks = await night(b);
  const sources: CombineSource[] = [];
  for (const f of b.store.list()) {
    if (f.kind !== 'data') continue;
    const e = b.store.find(f.id);
    assert.ok(e);
    await b.store.released(e);
    sources.push({ name: f.name, rows: f.rows, blob: await b.store.blob(e) });
  }
  assert.equal(sources.length, 5, 'the 70-minute hole started a new file');
  const inputBytes = sources.reduce((a, s) => a + s.blob.size, 0);
  const inputRows = tracks.reduce((a, t) => a + t.rows.length, 0);

  const mem = (): number => {
    const m = process.memoryUsage();
    return m.heapUsed + m.arrayBuffers;
  };
  for (const rate of [1000, 200]) {
    const keep = rate === 1000;
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    const base = mem();
    let peak = base;
    const ticks: number[] = [];
    const s0 = performance.now();
    const res = await combineFiles(sources, {
      rateMs: rate,
      zone: ZONE,
      write: (x) => {
        bytes += x.length;
        if (keep) chunks.push(x.slice());
      },
      progress: () => {
        ticks.push(performance.now());
        const m = mem();
        if (m > peak) peak = m;
      },
    });
    const ms = performance.now() - s0;
    let gap = 0;
    for (let k = 1; k < ticks.length; k++) gap = Math.max(gap, ticks[k] - ticks[k - 1]);
    gap = Math.max(gap, (ticks[0] ?? performance.now()) - s0);
    const extraMb = (peak - base) / 2 ** 20;
    console.log(`combine ${HOURS} h at ${rate} ms: ${inputRows} input rows (${(inputBytes / 2 ** 20).toFixed(1)} MiB) -> ${res.rows} rows (${(bytes / 2 ** 20).toFixed(1)} MiB) in ${ms.toFixed(0)} ms (${((inputRows / ms) * 1000 / 1e6).toFixed(2)} M rows/s); peak memory +${extraMb.toFixed(1)} MB${keep ? ' (output kept)' : ''}; longest wait between progress reports ${gap.toFixed(0)} ms`);
    assert.equal(res.inputRows, inputRows);
    assert.ok(ms < BUDGET_MS, `${ms.toFixed(0)} ms within ${BUDGET_MS} ms`);
    assert.ok(extraMb < BUDGET_MB + (keep ? bytes / 2 ** 20 : 0), `+${extraMb.toFixed(1)} MB within ${BUDGET_MB} MB besides the output kept`);
    assert.ok(gap < 1000, `progress every ${gap.toFixed(0)} ms at most`);
    if (!keep) continue;
    // Every cell at 1 s, from the readings fed, with a pointer per instrument.
    const text = new TextDecoder().decode(Buffer.concat(chunks));
    const got = text.split('\r\n').filter((l) => l !== '' && l[0] !== '#').slice(1);
    const at = tracks.map(() => -1);
    let lo = Infinity;
    let hi = -Infinity;
    for (const t of tracks) {
      lo = Math.min(lo, t.rows[0].wall);
      hi = Math.max(hi, t.rows[t.rows.length - 1].wall);
    }
    let k = 0;
    for (let t = Math.ceil(lo / rate) * rate; t <= hi; t += rate) {
      const cells: string[] = [];
      tracks.forEach((tr, j) => {
        while (at[j] + 1 < tr.rows.length && tr.rows[at[j] + 1].wall <= t) at[j]++;
        const r = at[j] >= 0 ? tr.rows[at[j]] : null;
        const lastOfFile = r !== null && (at[j] === tr.rows.length - 1 || tr.rows[at[j] + 1].file !== r.file);
        const ok = r !== null && !(lastOfFile && t > r.wall) && t - r.wall <= Math.max(rate, 1.5 * tr.period);
        for (let c = 0; c < tr.cols; c++) cells.push(ok ? (r as Row).fields[c] ?? '' : '');
      });
      if (cells.every((c) => c === '')) continue;
      assert.equal(got[k], [isoLocal(t, ZONE), ...cells].join(','), `row ${k}`);
      k++;
    }
    assert.equal(got.length, k);
    assert.ok(k > HOURS * 3600 - 10, 'a row a second through the night');
  }
  await b.end();
});
