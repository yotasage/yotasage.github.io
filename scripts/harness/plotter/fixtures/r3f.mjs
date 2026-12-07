// N1d-3: synthetic Tektronix RSA306B IF streaming files from the RSA API reference 077-1031-04, Table 5, as
// docs/plotter/notes-N1d.md §3.3 lists its offsets: a 16384-byte little-endian header (ID, endian check 0x12345678 at
// 512, versions, serial, nomenclature, settings, file data type 161 at 2048, the frame descriptor at 2052, IF centre,
// sample rate, bandwidth, time stamps, gain scaling factor at 3072, correction table), then frames of int16 IF samples
// with a 28-byte footer (`.r3f`), or the header alone (`.r3h`) with the bare samples (`.r3a`). Written here from the
// documented layout only (never from iqtools, which is GPL-3.0). The footer is 8 reserved bytes, the frame counter
// (u32), trigger 2 and trigger 1 indices (u16, 0xFFFF for none), the time sync index and status (u16), a u64 time stamp:
// **not confirmed**, as in the reader. The samples are a sine of `amp` volts at `tone` Hz, rounded to counts of `gain`
// volts, at the time the frame counter says (frames lost in a gap are not written, the sine runs on).

export const R3_ID = 'Tektronix RSA300 Data File';
export const HEADER = 16384;

const DEFAULT = {
  frames: 6,
  first: 16384,
  frameSize: 16384,
  sampleOffset: 0,
  spf: 8178,
  footerOffset: 16356,
  footerSize: 28,
  rate: 112e6,
  ifCentre: 28e6,
  rfCentre: 2.4e9,
  gain: 3.0517578125e-5,
  tone: 28e6,
  amp: 0.25,
  phase: 0.3,
  refLevel: -10,
  temperature: 41.5,
  version: [1, 2, 0],
  api: [3, 11, 47],
  fx3: [1, 6, 0],
  fpga: [2, 4, 7],
  serial: 'B012345',
  nomenclature: 'RSA306B',
  bandwidth: 40e6,
  wall: [2026, 12, 5, 14, 30, 15, 250_000_000],
  utc: [2026, 12, 5, 13, 30, 15, 250_000_000],
  refCount: 1_000_000n,
  ticks: 112_000_000n,
  startCount: 1_112_000n,
  startWall: [2026, 12, 5, 14, 30, 15, 251_000_000],
};

/** The time slot of each frame from its counter: +1 normally, +d over a gap of d − 1 frames, +1 on a repeat or step back. */
export function slotsOf(counters) {
  const s = [0];
  for (let k = 1; k < counters.length; k++) {
    const d = (counters[k] - counters[k - 1]) >>> 0;
    s.push(s[k - 1] + (d > 1 && d - 1 <= 1 << 20 ? d : 1));
  }
  return s;
}

function header(o, descriptor) {
  const b = new Uint8Array(HEADER);
  const v = new DataView(b.buffer);
  const str = (at, s, max) => { for (let i = 0; i < Math.min(s.length, max - 1); i++) b[at + i] = s.charCodeAt(i); };
  const ver = (at, p) => { if (p) { b[at] = p[0]; b[at + 1] = p[1]; v.setUint16(at + 2, p[2], true); } };
  const date = (at, p) => { if (p) p.forEach((x, k) => v.setInt32(at + 4 * k, x, true)); };
  str(0, o.id ?? R3_ID, 28);
  v.setUint32(512, o.endian ?? 0x12345678, true);
  ver(516, o.version);
  ver(520, o.api);
  ver(524, o.fx3);
  ver(528, o.fpga);
  str(532, o.serial ?? '', 64);
  if (o.nomenclature) str(596, o.nomenclature, 32);
  v.setFloat64(1024, o.refLevel, true);
  v.setFloat64(1032, o.rfCentre, true);
  v.setFloat64(1040, o.temperature, true);
  v.setInt32(1048, 1, true);
  v.setInt32(1052, 2, true);
  v.setInt32(1056, o.triggerMode ?? 0, true);
  v.setInt32(1060, 1, true);
  v.setInt32(1064, 1, true);
  v.setFloat64(1068, -20, true);
  v.setInt32(2048, o.dataType ?? 161, true);
  descriptor.forEach((x, k) => v.setInt32(2052 + 4 * k, x, true));
  v.setFloat64(2076, o.ifCentre, true);
  v.setFloat64(2084, o.rate, true);
  v.setFloat64(2092, o.bandwidth, true);
  v.setInt32(2100, 0, true);
  v.setInt32(2104, 1, true);
  date(2108, o.wall);
  v.setBigUint64(2136, o.refCount, true);
  v.setBigUint64(2144, o.ticks, true);
  date(2152, o.utc);
  v.setInt32(2180, 1, true);
  if (o.startCount) v.setBigUint64(2184, o.startCount, true);
  date(2192, o.startWall);
  v.setFloat64(3072, o.gain, true);
  v.setFloat64(3080, 1.5e-6, true);
  v.setInt32(4096, 1, true);
  v.setInt32(4352, 501, true);
  for (let k = 0; k < 501; k++) {
    v.setFloat32(4356 + 4 * k, k * 80e3, true);
    v.setFloat32(6360 + 4 * k, -0.01 * k, true);
    v.setFloat32(8364 + 4 * k, 0.1 * k, true);
  }
  return b;
}

/**
 * A `.r3f` (or with `pair`, a `.r3h` + `.r3a` of the same samples). Returns the bytes, the codes in file order, the
 * time of each sample (`t`, from the counter's slots) and the options used.
 */
export function r3fFile(opts = {}) {
  const o = { ...DEFAULT, ...opts };
  const counters = o.counters ?? Array.from({ length: o.frames }, (_, k) => 1 + k);
  const slots = slotsOf(counters);
  const n = o.frames * o.spf;
  const codes = new Int16Array(n);
  const t = new Float64Array(n);
  for (let f = 0; f < o.frames; f++) {
    for (let i = 0; i < o.spf; i++) {
      const k = f * o.spf + i;
      const tt = (slots[f] * o.spf + i) / o.rate;
      t[k] = tt;
      codes[k] = Math.max(-32768, Math.min(32767, Math.round((o.amp * Math.sin(2 * Math.PI * o.tone * tt + o.phase)) / o.gain)));
    }
  }
  if (o.pair) {
    const h = header(o, o.descriptor ?? [0, 0, 0, 0, 0, 0]);
    const d = new Uint8Array(n * 2 + (o.odd ? 1 : 0));
    const dv = new DataView(d.buffer);
    for (let k = 0; k < n; k++) dv.setInt16(2 * k, codes[k], true);
    return { h, d, codes, t, o, counters };
  }
  const desc = o.descriptor ?? [o.first, o.frameSize, o.sampleOffset, o.spf, o.footerOffset, o.footerSize];
  const h = header(o, desc);
  const size = o.first + o.frames * o.frameSize + (o.cut ?? 0);
  const b = new Uint8Array(Math.max(size, HEADER));
  b.set(h);
  const v = new DataView(b.buffer);
  for (let f = 0; f < o.frames; f++) {
    const base = o.first + f * o.frameSize;
    for (let i = 0; i < o.spf; i++) v.setInt16(base + o.sampleOffset + 2 * i, codes[f * o.spf + i], true);
    if (o.footerSize >= 28) {
      const ft = base + o.footerOffset;
      v.setUint32(ft + 8, counters[f] >>> 0, true);
      const [t1, t2] = o.triggers?.[f] ?? [0xffff, 0xffff];
      v.setUint16(ft + 12, t2, true);
      v.setUint16(ft + 14, t1, true);
      v.setUint16(ft + 16, 0xffff, true);
      v.setUint16(ft + 18, o.triggers?.[f] ? 1 : 0, true);
      v.setBigUint64(ft + 20, o.startCount + BigInt(slots[f] * o.spf), true);
    }
  }
  // A cut last frame: some bytes of a frame that never finished.
  for (let k = o.first + o.frames * o.frameSize; k < size; k++) b[k] = k & 0xff;
  return { bytes: b, codes, t, o, counters, slots };
}

/** The synthetic set of check-r3f.mjs. */
export function r3fSet() {
  return [
    { name: 'tone-28MHz.r3f', ...r3fFile({ triggers: { 2: [100, 0xffff], 4: [0xffff, 8000] } }) },
    { name: 'offset-tone.r3f', ...r3fFile({ frames: 9, tone: 29.5e6, gain: 1.234567e-5, amp: 0.3 }) },
    { name: 'own-layout.r3f', ...r3fFile({ frames: 7, first: 20480, frameSize: 4096, sampleOffset: 32, spf: 2000, footerOffset: 4064, footerSize: 28, tone: 26.25e6, rate: 56e6, ifCentre: 26e6 }) },
    { name: 'gap.r3f', ...r3fFile({ frames: 6, counters: [10, 11, 14, 15, 15, 16] }) },
    { name: 'cut.r3f', ...r3fFile({ frames: 3, cut: 5000 }) },
    { name: 'v10.r3f', ...r3fFile({ frames: 2, version: [1, 0, 0], nomenclature: '', utc: null, startCount: 0n, startWall: null }) },
    { name: 'no-footer.r3f', ...r3fFile({ frames: 4, frameSize: 8178 * 2, footerOffset: 0, footerSize: 0 }) },
    { name: 'long.r3f', ...r3fFile({ frames: 1400, tone: 30e6, amp: 0.5 }) },
  ];
}
