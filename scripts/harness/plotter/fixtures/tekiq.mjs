// N1d-2: synthetic Tektronix IQ files from the documented layouts (docs/plotter/notes-N1d.md §3.1, §3.2): `.tiq`
// (SignalVu-PC / RSA API: line 1 `<DataFile offset="<9 digits>" version="0.3">`, the XML header with the elements of the
// public iqtools sample, then interleaved I, Q) and `.siq` / `.siqh` + `.siqd` (RSA API: `RSASIQHT:<size>,1` and
// `<key>:<value>` lines ending CR LF, padded with spaces to the header size, then I, Q). Every field can be overridden
// or broken for the hostile cases. The codes are a deterministic sine and cosine with a little noise, so I and Q differ.

const enc = new TextEncoder();

/** `n` IQ codes of `type` (int16, int32, float32): I = A·sin, Q = A·cos plus a small hash, as plain numbers. */
export function iqCodes(n, type, seed = 1) {
  const A = type === 'int16' ? 30000 : type === 'int32' ? 2_000_000_000 : 0.75;
  const i = new Array(n);
  const q = new Array(n);
  for (let k = 0; k < n; k++) {
    const ph = (2 * Math.PI * k * (seed + 3)) / 97;
    const h = (((k * 2654435761) ^ seed) >>> 0) % 1000;
    if (type === 'float32') {
      i[k] = Math.fround(A * Math.sin(ph) + h * 1e-4);
      q[k] = Math.fround(A * Math.cos(ph) - h * 1e-4);
    } else {
      i[k] = Math.round(A * Math.sin(ph)) - h;
      q[k] = Math.round(A * Math.cos(ph)) + h;
    }
  }
  return { i, q };
}

const BPS = { int16: 2, int32: 4, float32: 4 };

/** The samples interleaved I, Q in the byte order given. */
export function iqData(codes, type, little = true) {
  const n = codes.i.length;
  const bps = BPS[type];
  const b = new Uint8Array(n * 2 * bps);
  const v = new DataView(b.buffer);
  const put = type === 'int16' ? (o, x) => v.setInt16(o, x, little) : type === 'int32' ? (o, x) => v.setInt32(o, x, little) : (o, x) => v.setFloat32(o, x, little);
  for (let k = 0; k < n; k++) {
    put(2 * k * bps, codes.i[k]);
    put((2 * k + 1) * bps, codes.q[k]);
  }
  return b;
}

function join(...parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * A `.tiq`: `spec` = { n, type ('int32'|'int16'), little, scale, rate, centre, model, serial, firmware, codes,
 * setN (NumberSamples text), setOffset (the 9 digits), numberFormat, samplesType, noScaling, cut (bytes cut off the
 * end), extra (bytes added) }.
 */
export function tiqBytes(spec) {
  const s = { n: 1000, type: 'int32', little: true, scale: 5.2372117103283264e-12, rate: 390625, centre: 244778900, model: 'RSA306B', serial: 'B012345', firmware: '3.11.0047', ...spec };
  const codes = s.codes ?? iqCodes(s.n, s.type, 2);
  const nf = s.numberFormat ?? (s.type === 'int16' ? 'Int16' : 'Int32');
  const body = [
    '<DataSetsCollection xmlns="http://www.tektronix.com" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">',
    '<DataSets version="1" count="1" xmlns="http://www.tektronix.com">',
    '<DataDescription>',
    `<SamplingFrequency units="Hz">${s.rate}</SamplingFrequency>`,
    `<NumberSamples>${s.setN ?? s.n}</NumberSamples>`,
    `<SamplesType>${s.samplesType ?? 'IQ'}</SamplesType>`,
    `<NumberFormat>${nf}</NumberFormat>`,
    `<Endian>${s.little ? 'Little' : 'Big'}</Endian>`,
    s.noScaling ? '' : `<Scaling>${s.scale}</Scaling>`,
    '<DateTime>2026-12-07T10:33:15.9782727+01:00</DateTime>',
    '</DataDescription>',
    '<DataSet>',
    '<TriggerPosition units="Seconds">0.001</TriggerPosition>',
    '<TimestampOffset units="Seconds">0.00000000</TimestampOffset>',
    '<Errors />',
    '</DataSet>',
    `<ProductSpecific name="${s.model}">`,
    `<SerialNumber>${s.serial}</SerialNumber>`,
    `<FirmwareVersion>${s.firmware}</FirmwareVersion>`,
    '<OptionKey>XXXXX-XXXXX</OptionKey>',
    `<Frequency units="Hz">${s.centre}</Frequency>`,
    '<AcquisitionBandwidth units="Hz">312500</AcquisitionBandwidth>',
    '<RFAttenuation units="dB">10</RFAttenuation>',
    '<ReferenceLevel units="dBm">-35</ReferenceLevel>',
    '</ProductSpecific>',
    '</DataSets>',
    '</DataSetsCollection>',
    '<Setup><RSAPersist version="1.12"><Application>SignalVu-PC</Application></RSAPersist></Setup>',
    '</DataFile>',
  ].filter(Boolean).join('\r\n');
  // Line 1 has a fixed length, so the offset is known before it is written.
  const first = (off) => `<DataFile offset="${String(off).padStart(9, '0')}" version="0.3">\r\n`;
  const head = enc.encode(first(0) + body);
  const offset = head.length;
  const text = enc.encode((s.setOffset !== undefined ? `<DataFile offset="${s.setOffset}" version="0.3">\r\n` : first(offset)) + body);
  let out = join(text, iqData(codes, s.type, s.little), new Uint8Array(s.extra ?? 0));
  if (s.cut) out = out.subarray(0, out.length - s.cut);
  return out;
}

/** The SIQ header text (padded with spaces to `size` when given). */
export function siqHeaderText(spec, size) {
  const s = spec;
  const lines = [
    `FileDateTime:2026-12-07T13:48:33.570+01:00`,
    `Hardware:${s.hardware ?? 'RSA306B-B012345'}`,
    `Software/Firmware:${s.software ?? '3.11.0047 / 1.6.0067'}`,
    `ReferenceLevel:-10.00`,
    `CenterFrequency:${s.centre ?? 1000000000}`,
    `SampleRate:${s.rate ?? 56000000}`,
    `AcqBandwidth:40000000.00`,
    `NumberSamples:${s.setN ?? s.n}`,
    `NumberFormat:${s.numberFormat ?? { int16: 'IQ-Int16', int32: 'IQ-Int32', float32: 'IQ-Single' }[s.type]}`,
    s.noScale ? '' : `DataScale:${s.scale ?? 6.103515625e-5}`,
    `DataEndian:${s.little === false ? 'Big' : 'Little'}`,
    `RecordUtcSec:1796642913.570000000`,
    `RecordUtcTime:2026-12-07T12:48:33.570000000`,
    `RecordLclTime:2026-12-07T13:48:33.570000000`,
    `TriggerIndex:0`,
    `AcqStatus:0x00000000`,
    `RefTimeSource:System`,
    `FreqRefSource:Intern`,
  ].filter(Boolean).map((l) => `${l}\r\n`).join('');
  const body = lines;
  // The size counts line 1 too; with `size` the header is padded with spaces to it.
  const firstFor = (h) => `RSASIQHT:${h},${s.version ?? 1}\r\n`;
  let h = firstFor(0).length + body.length;
  if (size !== undefined) h = size;
  else while (firstFor(h).length + body.length !== h) h = firstFor(h).length + body.length;
  const text = firstFor(s.setSize ?? h) + body;
  return text.padEnd(h, ' ');
}

/** A single-file `.siq`: `spec` = { n, type, little, scale, rate, centre, codes, pad (header size), setN, … }. */
export function siqBytes(spec) {
  const s = { n: 1000, type: 'int16', ...spec };
  const codes = s.codes ?? iqCodes(s.n, s.type, 3);
  const head = enc.encode(siqHeaderText(s, s.pad));
  let out = join(head, iqData(codes, s.type, s.little !== false), new Uint8Array(s.extra ?? 0));
  if (s.cut) out = out.subarray(0, out.length - s.cut);
  return out;
}

/** A `.siqh` header and its `.siqd` samples. */
export function siqPairBytes(spec) {
  const s = { n: 1000, type: 'int16', ...spec };
  const codes = s.codes ?? iqCodes(s.n, s.type, 4);
  let d = iqData(codes, s.type, s.little !== false);
  if (s.cut) d = d.subarray(0, d.length - s.cut);
  return { h: enc.encode(siqHeaderText(s, s.pad)), d };
}

/** The synthetic set: name, bytes (or a pair), the spec and the codes it holds. */
export function tekIqSet() {
  const out = [];
  const add = (name, kind, spec) => {
    const s = { n: 1000, ...spec };
    const codes = iqCodes(s.n, s.type, out.length + 5);
    const full = { ...s, codes };
    if (kind === 'tiq') out.push({ name, kind, spec: full, bytes: tiqBytes(full) });
    else if (kind === 'siq') out.push({ name, kind, spec: full, bytes: siqBytes(full) });
    else {
      const p = siqPairBytes(full);
      out.push({ name, kind, spec: full, h: p.h, d: p.d });
    }
  };
  add('int32-le.tiq', 'tiq', { type: 'int32', little: true, scale: 5.2372117103283264e-12, rate: 390625, centre: 244778900 });
  add('int16-le.tiq', 'tiq', { type: 'int16', little: true, scale: 3.0517578125e-5, rate: 56e6, centre: 2.4e9, n: 4097 });
  add('int32-be.tiq', 'tiq', { type: 'int32', little: false, scale: 1.1e-11, rate: 14e6, centre: 915e6 });
  add('int16-be.tiq', 'tiq', { type: 'int16', little: false, scale: 2e-6, rate: 1e6, centre: 100e6, n: 33 });
  add('int16-le.siq', 'siq', { type: 'int16', little: true, scale: 6.103515625e-5, rate: 56e6, centre: 1e9 });
  add('int32-be.siq', 'siq', { type: 'int32', little: false, scale: 4.656612873077393e-10, rate: 28e6, centre: 433.92e6, pad: 4096 });
  add('single-le.siq', 'siq', { type: 'float32', little: true, scale: 1, rate: 7e6, centre: 868e6, n: 5001 });
  add('single-be.siq', 'siq', { type: 'float32', little: false, scale: 0.5, rate: 3.5e6, centre: 50e6 });
  add('rec-int16', 'pair', { type: 'int16', little: true, scale: 6.103515625e-5, rate: 56e6, centre: 1.5e9, n: 3000 });
  add('rec-int32', 'pair', { type: 'int32', little: false, scale: 4.656612873077393e-10, rate: 14e6, centre: 2.45e9, pad: 2048 });
  return out;
}
