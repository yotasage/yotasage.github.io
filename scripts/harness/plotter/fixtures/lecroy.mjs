// N1b-5: synthetic Teledyne LeCroy `.trc` files written from LeCroy's template text (LECROY_2_3 as RigolWFM's Kaitai
// descriptions give it, LECROY_1_0 as the 7200's template.txt, notes-N1b.md "N1b-5"), field by field with a cursor in
// the template's order, so no offset is shared with the reader; with the values they must read to
// (Y = VERTICAL_GAIN·raw − VERTICAL_OFFSET, ACQ_VERT_OFFSET for 1_0; X = HORIZ_OFFSET + i·HORIZ_INTERVAL).

class Writer {
  constructor(le) {
    this.le = le;
    this.parts = [];
    this.at = 0;
  }
  raw(u8) { this.parts.push(u8); this.at += u8.length; }
  text(s, n) { const b = new Uint8Array(n); for (let i = 0; i < Math.min(n, s.length); i++) b[i] = s.charCodeAt(i); this.raw(b); }
  num(kind, v) {
    const n = { u1: 1, u2: 2, s2: 2, s4: 4, f4: 4, f8: 8 }[kind];
    const b = new Uint8Array(n);
    const d = new DataView(b.buffer);
    if (kind === 'u1') d.setUint8(0, v);
    else if (kind === 'u2') d.setUint16(0, v, this.le);
    else if (kind === 's2') d.setInt16(0, v, this.le);
    else if (kind === 's4') d.setInt32(0, v, this.le);
    else if (kind === 'f4') d.setFloat32(0, v, this.le);
    else d.setFloat64(0, v, this.le);
    this.raw(b);
  }
  bytes() {
    const out = new Uint8Array(this.at);
    let o = 0;
    for (const p of this.parts) { out.set(p, o); o += p.length; }
    return out;
  }
}

/** The default sample code of point k (int8 or int16 range, both signs). */
export function lecroyCode(type, k, a = 0) {
  return type === 'int8' ? (((k * 37 + a * 11 + 5) & 0xff) << 24) >> 24 : (((k * 2731 + a * 977 + 13) & 0xffff) << 16) >> 16;
}

/**
 * A `.trc` file. Options: template '2_3' | '1_0', le, type 'int8' | 'int16', points (per segment), segments,
 * recordType, dual (a second array), prefix (the `#9` SCPI prefix), gain, offset, acqOffset, interval, horizOffset,
 * waveSource, instrument, number, label, stamp, userText, vertUnit, horUnit, codes(k, array), set (raw field overrides:
 * desc, userText, trigTime, ris, array1, array2, count, subarray, commType, commOrder, template).
 * Returns { bytes, expect: { names, n, x0, dx, channels: [{ name, values }] } }.
 */
export function lecroyBytes(o = {}) {
  const v1 = o.template === '1_0';
  const le = o.le ?? true;
  const type = o.type ?? 'int16';
  const bps = type === 'int8' ? 1 : 2;
  const segs = o.segments ?? 1;
  const n = o.points ?? 500;
  const total = n * segs;
  const recordType = o.recordType ?? (o.dual ? 6 : 0);
  const arrays = o.dual ? 2 : 1;
  const gain = Math.fround(o.gain ?? 0.000124995);
  const voff = Math.fround(o.offset ?? -1);
  const acq = Math.fround(o.acqOffset ?? (v1 ? 2.5 : voff));
  const interval = Math.fround(o.interval ?? 1e-9);
  const horizOffset = o.horizOffset ?? -1.2345e-7;
  const set = o.set ?? {};
  const userText = o.userText ?? '';
  const codes = o.codes ?? ((k, a) => lecroyCode(type, k, a));
  const desc = v1 ? 320 : 346;
  const utLen = userText.length;
  const ttLen = segs > 1 ? 16 * segs : 0;
  const a1 = total * bps;
  const a2 = arrays === 2 ? a1 : 0;
  const st = o.stamp ?? { seconds: 19.888565341, minutes: 51, hours: 18, days: 16, months: 5, year: 2023 };

  const w = new Writer(le);
  w.text('WAVEDESC', 16);
  w.text(set.template ?? (v1 ? 'LECROY_1_0' : 'LECROY_2_3'), 16);
  w.num('u2', set.commType ?? (type === 'int8' ? 0 : 1));
  w.num('u2', set.commOrder ?? (le ? 1 : 0));
  w.num('s4', set.desc ?? desc);
  w.num('s4', set.userText ?? utLen);
  if (!v1) w.num('s4', 0); // RES_DESC1
  w.num('s4', set.trigTime ?? ttLen);
  if (!v1) { w.num('s4', set.ris ?? 0); w.num('s4', 0); } // RIS_TIME_ARRAY, RES_ARRAY1
  w.num('s4', set.array1 ?? a1);
  w.num('s4', set.array2 ?? a2);
  if (!v1) { w.num('s4', 0); w.num('s4', 0); } // RES_ARRAY2, RES_ARRAY3
  w.text(o.instrument ?? 'LECROYWR64Xi-A', 16);
  w.num('s4', o.number ?? 50699);
  w.text(o.label ?? '', 16);
  if (!v1) { w.num('s2', 0); w.num('s2', 0); } // RESERVED1, RESERVED2
  w.num('s4', set.count ?? total);
  w.num('s4', 10 * Math.ceil(total / 10)); // PNTS_PER_SCREEN
  w.num('s4', 0); // FIRST_VALID_PNT
  w.num('s4', total - 1); // LAST_VALID_PNT
  if (!v1) { w.num('s4', 0); w.num('s4', 1); w.num('s4', 0); } // FIRST_POINT, SPARSING_FACTOR, SEGMENT_INDEX
  w.num('s4', set.subarray ?? segs);
  if (v1) w.num('s4', segs); // NOM_SUBARRAY_COUNT (s4 in 1_0)
  w.num('s4', 1); // SWEEPS_PER_ACQ
  if (!v1) { w.num('s2', 0); w.num('s2', 0); } // POINTS_PER_PAIR, PAIR_OFFSET
  w.num('f4', gain);
  w.num('f4', voff);
  if (v1) { w.num('s2', 32512); w.num('s2', -32768); } else { w.num('f4', 32512); w.num('f4', -32768); }
  w.num('s2', type === 'int8' ? 8 : 12); // NOMINAL_BITS
  if (!v1) w.num('s2', segs); // NOM_SUBARRAY_COUNT
  w.num('f4', interval);
  w.num('f8', horizOffset);
  w.num('f8', 0); // PIXEL_OFFSET
  w.text(o.vertUnit ?? 'V', 48);
  w.text(o.horUnit ?? 'S', 48);
  if (!v1) w.num('f4', 1e-12); // HORIZ_UNCERTAINTY
  w.num('f8', st.seconds); w.num('u1', st.minutes); w.num('u1', st.hours); w.num('u1', st.days); w.num('u1', st.months); w.num('s2', st.year); w.num('s2', 0);
  w.num('f4', 0); // ACQ_DURATION
  w.num('u2', recordType);
  w.num('u2', 0); // PROCESSING_DONE
  if (!v1) { w.num('s2', 0); w.num('s2', 1); } // RESERVED5, RIS_SWEEPS
  w.num('u2', 14); // TIMEBASE
  w.num('u2', 2); // VERT_COUPLING
  w.num('f4', 1); // PROBE_ATT
  w.num('u2', 12); // FIXED_VERT_GAIN
  w.num('u2', 0); // BANDWIDTH_LIMIT
  w.num('f4', 1); // VERTICAL_VERNIER
  w.num('f4', acq);
  if (v1) w.num('s2', 0); // WAVE_SOURCE_PLUGIN
  const src = o.waveSource ?? 1;
  w.num(v1 ? 's2' : 'u2', src);
  if (v1) { for (let i = 0; i < 4; i++) w.num('s2', 0); w.num('f4', 0); w.num('s4', 1); w.num('s4', 0); w.num('s2', 0); }
  if (w.at !== desc) throw new Error(`lecroy.mjs: WAVEDESC is ${w.at} bytes, not ${desc}`);
  w.text(userText, utLen);
  const trigTimes = [];
  for (let s = 0; s < (ttLen ? segs : 0); s++) { const t = s * 1.25e-3 + s * s * 1e-6; trigTimes.push(t); w.num('f8', t); w.num('f8', horizOffset + s * 1e-11); }
  const values = [];
  for (let a = 0; a < arrays; a++) {
    const b = new Uint8Array(a1);
    const d = new DataView(b.buffer);
    const all = new Float64Array(total);
    for (let k = 0; k < total; k++) {
      const c = codes(k, a);
      if (bps === 1) d.setInt8(k, c);
      else d.setInt16(2 * k, c, le);
      all[k] = gain * c - (v1 ? acq : voff);
    }
    w.raw(b);
    values.push(all);
  }
  const body = w.bytes();
  let bytes = body;
  if (o.prefix) {
    bytes = new Uint8Array(11 + body.length + 1);
    for (let i = 0; i < 11; i++) bytes[i] = `#9${String(body.length).padStart(9, '0')}`.charCodeAt(i);
    bytes.set(body, 11);
    bytes[bytes.length - 1] = 0x0a;
  }
  const isChannel = src >= (v1 ? 1 : 0) && src <= (v1 ? 4 : 3);
  const base = isChannel ? `C${src + (v1 ? 0 : 1)}` : o.label || 'Trace';
  const arrayName = arrays === 1 ? [''] : recordType === 6 ? [' max', ' min'] : [' array 1', ' array 2'];
  const channels = [];
  for (let a = 0; a < arrays; a++) for (let s = 0; s < segs; s++) channels.push({ name: `${base}${arrayName[a]}${segs > 1 ? ` segment ${s + 1}` : ''}`, values: values[a].subarray(s * n, (s + 1) * n) });
  return { bytes, expect: { n, x0: horizOffset, dx: interval, channels, trigTimes, gain, offset: v1 ? acq : voff } };
}
