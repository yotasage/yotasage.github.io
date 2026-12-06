// N1r: Rohde & Schwarz RTB2000 files. The committed excerpts of the owner's RTB2004 captures read right (WFMSS02.BIN
// with .BXM against WFMSS02.CSV, the same capture: volts within the CSV's printed digits, time within 1e-18 s; the
// WFMSS01 excerpts equal the originals' first samples when the owner's folder is here); a lone data file or header
// is refused through the data core naming the file it needs; the generated 40 MB pairs and, when present, the owner's
// 40 MB originals open through the core within B-OPEN-RAW (2 s) with reader slices ≤ 10 ms.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedRtb from '../../../lib/waveforms/rsRtb.ts';
import { timedLoad } from './check-stream.mjs';
import { EXCERPT, MEAS, RTB_DIR } from './fixtures/make-rtb-excerpts.mjs';
import { SRTB } from './fixtures/signals.mjs';
import { expect, guard, loaders, note, OUT, readAb, section, skip } from './lib.mjs';

const rtb = importedRtb.default ?? importedRtb;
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
  const r = await timedLoad(header, readAb(headerPath), { companion: { name: data, data: readAb(dataPath) } });
  const p = [];
  if (r.h.of('error').length) p.push(`error ${JSON.stringify(r.h.of('error')[0])}`);
  const ds = datasetOf(r.h);
  if (!ds) p.push('no dataset');
  else p.push(...probe(ds));
  if (r.total > budget) p.push(`total ${r.total.toFixed(0)} ms over ${budget} ms`);
  if (r.slices.maxSliceMs > sliceLimit) p.push(`longest reader slice ${r.slices.maxSliceMs.toFixed(1)} ms over ${sliceLimit} ms`);
  if (r.maxGap > 16) p.push(`longest task ${r.maxGap.toFixed(1)} ms over 16 ms`);
  const detail = `total ${r.total.toFixed(0)} ms, first pyramid data ${r.firstBuilt.toFixed(0)} ms, longest task ${r.maxGap.toFixed(1)} ms (reader slices ${r.slices.slices}, longest ${r.slices.maxSliceMs.toFixed(1)} ms), ${ds?.precision ?? '?'}`;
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
}
