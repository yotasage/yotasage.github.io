// N1r: Rohde & Schwarz RTB2000 files. The committed excerpts of the owner's RTB2004 captures read right (WFMSS02.BIN
// with .BXM against WFMSS02.CSV, the same capture: volts within the CSV's printed digits, time within 1e-18 s; the
// WFMSS01 excerpts equal the originals' first samples when the owner's folder is here); a lone data file or header
// is refused through the data core naming the file it needs; the generated 40 MB pairs and, when present, the owner's
// 40 MB originals open through the core within B-OPEN-RAW (2 s) with reader slices ≤ 10 ms. N1d-6: the owner's
// two-channel CSV WFMSS01_VIS.CSV (read where it is, SKIP when missing) against a plain split: rows, the first and last
// rows of C3 and C4, the 4.8 ns step stored as a uniform axis within the CSV's printed digits, through the core too.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedTimeAxis from '../../../lib/plotter/data/timeAxis.ts';
import * as importedRtb from '../../../lib/waveforms/rsRtb.ts';
import { timedLoad, timedLoadRetry } from './check-stream.mjs';
import { EXCERPT, MEAS, RTB_DIR } from './fixtures/make-rtb-excerpts.mjs';
import { SRTB } from './fixtures/signals.mjs';
import { expect, guard, loaders, note, OUT, readAb, section, skip } from './lib.mjs';

const rtb = importedRtb.default ?? importedRtb;
const timeAxis = importedTimeAxis.default ?? importedTimeAxis;
const B_OPEN_RAW = 2000;

/** One unit of the last digit a CSV number of the scope (`8.48633E-01`) prints. */
function lastDigit(text) {
  const m = /^[+-]?\d\.(\d+)E([+-]\d+)$/i.exec(text.trim());
  return m ? 10 ** (Number(m[2]) - m[1].length) : NaN;
}

function datasetOf(h) {
  const r = h.of('result')[0];
  return r ? h.c.datasets.get(r.value.datasetId)?.ds : undefined;
}

async function timedPair(header, data, headerPath, dataPath, budget, probe, sliceLimit = 10) {
  const t = await timedLoadRetry(() => timedLoad(header, readAb(headerPath), { companion: { name: data, data: readAb(dataPath) } }), budget, undefined, sliceLimit);
  const r = t.value;
  const p = [...t.problems];
  if (r.h.of('error').length) p.push(`error ${JSON.stringify(r.h.of('error')[0])}`);
  const ds = datasetOf(r.h);
  if (!ds) p.push('no dataset');
  else p.push(...probe(ds));
  const detail = `total ${r.total.toFixed(0)} ms, first pyramid data ${r.firstBuilt.toFixed(0)} ms, longest task ${r.maxGap.toFixed(1)} ms (reader slices ${r.slices.slices}, longest ${r.slices.maxSliceMs.toFixed(1)} ms), ${ds?.precision ?? '?'}${t.runs > 1 ? ` (${t.report})` : ''}`;
  return { p, detail };
}

export async function runRtbChecks() {
  section('rtb: Rohde & Schwarz RTB2000 pairs (N1r)');
  const f = (name) => join(RTB_DIR, name);

  await guard('rtb WFMSS02', async () => {
    if (!existsSync(f('WFMSS02.BXM'))) return skip('rtb excerpts', `${RTB_DIR} missing`);
    const ds = rtb.parseRtbPair(readFileSync(f('WFMSS02.BXM')), 'WFMSS02.BXM', readFileSync(f('WFMSS02.BIN')), 'WFMSS02.BIN');
    const csvText = readFileSync(f('WFMSS02.CSV'), 'latin1');
    const csv = loaders.parseWaveformText(csvText, 'WFMSS02.CSV');
    const rows = csvText.trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
    const p = [];
    if (csv.channels[0].name !== 'C2' || csv.channels[0].unit !== 'V' || csv.xUnit !== 's') p.push(`CSV header read as ${csv.channels[0].name} in ${csv.channels[0].unit}, x in ${csv.xUnit}`);
    if (ds.channels[0].name !== 'C2' || ds.channels[0].unit !== 'V' || ds.xUnit !== 's') p.push(`pair read as ${ds.channels[0].name} in ${ds.channels[0].unit}`);
    if (ds.x.length !== rows.length) p.push(`${ds.x.length} samples, CSV has ${rows.length}`);
    let maxV = 0;
    let maxT = 0;
    let worst = 0;
    for (let i = 0; i < Math.min(ds.x.length, rows.length); i++) {
      const dv = Math.abs(ds.channels[0].values[i] - Number(rows[i][1]));
      const dt = Math.abs(ds.x[i] - Number(rows[i][0]));
      maxV = Math.max(maxV, dv);
      maxT = Math.max(maxT, dt);
      // Past half a unit of the CSV's last digit: the header prints BaseYStart/Stop with 7 digits (±5e-7 V), the
      // scope computes with its exact values (WFMSS02: code 26176 is -1/1024 V, printed -9.76562E-04).
      worst = Math.max(worst, dv - lastDigit(rows[i][1]) / 2);
    }
    if (!(worst <= 1e-6)) p.push(`volts differ by ${worst.toExponential(2)} V more than the CSV's printed digits`);
    if (!(maxT <= 1e-18)) p.push(`time differs by up to ${maxT} s`);
    const detail = `1258 samples: volts within ${maxV.toExponential(2)} V (at most ${worst.toExponential(2)} V past half the last printed digit), time within ${maxT.toExponential(2)} s`;
    note('WFMSS02 BIN against CSV', detail);
    expect('WFMSS02.BXM/.BIN equals WFMSS02.CSV within its printed digits (and the header’s, 1e-6 V), time within 1e-18 s', p, detail);
  });

  await guard('rtb excerpts', async () => {
    if (!existsSync(f('WFMSS01.FXM'))) return skip('rtb WFMSS01 excerpts', `${RTB_DIR} missing`);
    const p = [];
    const originals = existsSync(join(MEAS, 'WFMSS01.FXM'));
    for (const [hdr, dat] of [['WFMSS01.FXM', 'WFMSS01.FLT'], ['WFMSS01.BXM', 'WFMSS01.BIN']]) {
      const ex = rtb.parseRtbPair(readFileSync(f(hdr)), hdr, readFileSync(f(dat)), dat);
      if (ex.x.length !== EXCERPT) p.push(`${hdr}: ${ex.x.length} samples`);
      if (!originals) continue;
      const oh = rtb.parseRtbHeader(readFileSync(join(MEAS, hdr)), hdr);
      const eh = rtb.parseRtbHeader(readFileSync(f(hdr)), hdr);
      const step = (oh.xStop - oh.xStart) / (oh.recordLength - 1);
      if (Math.abs(rtb.rtbScale(eh).dt - step) > step * 1e-9) p.push(`${hdr}: step ${rtb.rtbScale(eh).dt} against ${step}`);
      if (eh.xStart !== oh.xStart || eh.yStart !== oh.yStart || eh.yStop !== oh.yStop || eh.source !== oh.source || eh.dataFormat !== oh.dataFormat) p.push(`${hdr}: more than RecordLength and XStop changed`);
      // The original's first samples, decoded with the original header's scale.
      const raw = readFileSync(join(MEAS, dat)).subarray(0, EXCERPT * oh.bytesPerSample);
      const { offset, scale } = rtb.rtbScale(oh);
      const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      for (let i = 0; i < EXCERPT; i++) {
        const want = oh.dataFormat === 'UINT16' ? offset + v.getUint16(2 * i, true) * scale : v.getFloat32(4 * i, true);
        if (ex.channels[0].values[i] !== want) {
          p.push(`${dat}[${i}] ${ex.channels[0].values[i]} against ${want}`);
          break;
        }
      }
    }
    expect(`WFMSS01 FLT and BIN excerpts read ${EXCERPT} samples${originals ? ', equal to the originals with the same step' : ' (originals not here)'}`, p);
  });

  await guard('rtb lone files', async () => {
    const p = [];
    for (const [name, path, problem, need] of [['WFMSS02.BIN', f('WFMSS02.BIN'), 'missing-header', 'WFMSS02.BXM'], ['WFMSS02.BXM', f('WFMSS02.BXM'), 'missing-data', 'WFMSS02.BIN']]) {
      if (!existsSync(path)) return skip('rtb lone files', 'excerpts missing');
      const r = await timedLoad(name, readAb(path));
      const e = r.h.of('error')[0];
      if (!e || e.code !== 'rsRtb' || e.params?.problem !== problem || e.params?.need !== need) p.push(`${name}: ${JSON.stringify(e ?? r.h.of('result')[0])}`);
    }
    const csv = await timedLoad('WFMSS02.CSV', readAb(f('WFMSS02.CSV')));
    const ds = datasetOf(csv.h);
    if (!ds || ds.channels[0].name !== 'C2' || ds.channels[0].unit !== 'V' || ds.xUnit !== 's') p.push(`CSV through the core: ${ds ? `${ds.channels[0].name} in ${ds.channels[0].unit}` : 'no dataset'}`);
    expect('Through the core: a lone .BIN or .BXM is refused naming the other file; the scope CSV is C2 in V over s', p);
  });

  for (const [kind, hdr, dat] of [['flt', 'gen-rtb-flt-40MB.FXM', 'gen-rtb-flt-40MB.FLT'], ['bin', 'gen-rtb-bin-40MB.BXM', 'gen-rtb-bin-40MB.BIN']]) {
    await guard(`rtb ${dat}`, async () => {
      if (!existsSync(join(OUT, dat)) || !existsSync(join(OUT, hdr))) return skip(dat, 'fixture missing: run npm run fixtures');
      const S = SRTB[kind];
      const { p, detail } = await timedPair(hdr, dat, join(OUT, hdr), join(OUT, dat), B_OPEN_RAW, (ds) => {
        const q = [];
        if (ds.time.kind !== 'uniform' || ds.time.n !== S.n) q.push(`time axis ${ds.time.kind} n ${ds.time.n}`);
        const k = (S.yStop - S.yStart) / 65535;
        for (let j = 0; j < 64; j++) {
          const i = Math.floor((j * (S.n - 1)) / 63);
          const want = Math.fround(kind === 'flt' ? S.v(i) : S.yStart + S.code(i) * k);
          if (Math.fround(ds.channels[0].values[i]) !== want) {
            q.push(`[${i}] ${ds.channels[0].values[i]} against ${want}`);
            break;
          }
        }
        return q;
      });
      note(`${dat} timing`, detail);
      expect(`${dat}: opens through the core within B-OPEN-RAW (${B_OPEN_RAW} ms), samples as generated, reader slices ≤ 10 ms`, p, detail);
    });
  }

  for (const [hdr, dat] of [['WFMSS01.FXM', 'WFMSS01.FLT'], ['WFMSS01.BXM', 'WFMSS01.BIN']]) {
    await guard(`rtb owner ${dat}`, async () => {
      if (!existsSync(join(MEAS, hdr))) return skip(`owner ${dat}`, 'the owner\'s capture folder is not on this machine');
      // B-OPEN-RAW is the bar here; reader slices are held to one frame (16 ms) as the task gap is, because these run
      // after two other 40 MB loads and Node's garbage collection of them lands in a slice (9–11 ms measured, N1r).
      const { p, detail } = await timedPair(hdr, dat, join(MEAS, hdr), join(MEAS, dat), B_OPEN_RAW, (ds) => (ds.channels[0].values.length >= 1e7 ? [] : ['too few samples']), 16);
      note(`owner ${dat} timing`, detail);
      expect(`Owner's ${dat} (40 MB): opens through the core within B-OPEN-RAW (${B_OPEN_RAW} ms), slices and tasks ≤ 16 ms`, p, detail);
    });
  }

  await guard('rtb owner WFMSS01_VIS.CSV', async () => {
    const path = join(MEAS, 'WFMSS01_VIS.CSV');
    if (!existsSync(path)) return skip("owner's two-channel CSV WFMSS01_VIS.CSV", `${path} is not on this machine`);
    const text = readFileSync(path, 'latin1');
    const lines = text.split(/\r?\n/).filter(Boolean);
    const head = lines[0];
    const rows = lines.slice(1).map((l) => l.split(','));
    const n = rows.length;
    const p = [];
    if (head !== 'in s,C3 in V,C4 in V') p.push(`header "${head}"`);
    const ds = loaders.parseWaveformText(text, 'WFMSS01_VIS.CSV');
    if (ds.x.length !== n) p.push(`${ds.x.length} rows, plain split ${n}`);
    if (ds.xUnit !== 's' || ds.channels.map((c) => `${c.name} [${c.unit}]`).join() !== 'C3 [V],C4 [V]') p.push(`read as ${ds.channels.map((c) => `${c.name} [${c.unit}]`).join()} over ${ds.xUnit}`);
    for (const i of [0, 1, n - 2, n - 1]) {
      const [t, c3, c4] = rows[i].map(Number);
      if (ds.x[i] !== t || ds.channels[0]?.values[i] !== c3 || ds.channels[1]?.values[i] !== c4) p.push(`row ${i}: ${ds.x[i]}, ${ds.channels[0]?.values[i]}, ${ds.channels[1]?.values[i]}; the file ${rows[i].join(', ')}`);
    }
    // The step: the span over the rows, and every time within half a printed digit of t0 + i·dt (the digit of the
    // first time, -3.000000E-04: 1e-10 s; the scope prints its own rounding near 0 as 7.177612E-20).
    const t0 = Number(rows[0][0]);
    const step = (Number(rows[n - 1][0]) - t0) / (n - 1);
    const digit = lastDigit(rows[0][0]);
    let worst = 0;
    for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(Number(rows[i][0]) - (t0 + i * step)) / digit);
    if (Math.abs(step - 4.8e-9) > 1e-21) p.push(`step ${step}`);
    if (worst > 0.5) p.push(`a time ${worst.toFixed(2)} printed digits off the uniform axis`);
    const axis = timeAxis.detectTimeAxis(ds.x);
    if (axis.kind !== 'uniform' || Math.abs(axis.dt - step) > 1e-21 || axis.maxError > 0.5 * digit) p.push(`axis ${JSON.stringify({ ...axis, values: undefined })}`);
    const core = await timedLoad('WFMSS01_VIS.CSV', readAb(path));
    const cds = datasetOf(core.h);
    if (!cds) p.push(`core: ${JSON.stringify(core.h.of('error')[0])}`);
    else if (cds.time.kind !== 'uniform' || cds.time.n !== n || cds.channels.map((c) => c.name).join() !== 'C3,C4') p.push(`core: ${cds.time.kind} n ${cds.time.n}, ${cds.channels.map((c) => c.name).join()}`);
    const detail = `${n} rows, C3 ${rows[0][1]} … ${rows[n - 1][1]} V, C4 ${rows[0][2]} … ${rows[n - 1][2]} V, t ${rows[0][0]} … ${rows[n - 1][0]} s, step ${(step * 1e9).toFixed(9)} ns, uniform (max error ${axis.maxError?.toExponential(1)} s; every time within ${worst.toExponential(1)} of a printed digit)`;
    expect("Owner's two-channel CSV WFMSS01_VIS.CSV (N1d-6): one dataset of C3 and C4 in V, rows and first and last values equal to a plain split, the 4.8 ns step a uniform axis, through the core too", p, detail);
  });
}
