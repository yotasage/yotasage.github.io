/**
 * Recognition of a waveform file by its content (N1b-1; the table of docs/plotter/notes-N1a.md §1), the extension only
 * a hint, in the style of lib/pcb/detect.ts. `detectFormat` reads at most the first 4 KiB and the last 8 bytes and
 * checks each header's own consistency (sizes against the file size, version fields, model strings) before it claims a
 * file. The scope and data formats without a reader yet are recognised (so they are never read as text) and refused
 * with `FormatError` ('unsupported'), which the page's import error card turns into "recognised, not supported yet"
 * with **Read as raw samples** (stream/raw.ts); a binary file no test claims is 'unknown', one that two claim
 * 'ambiguous', and an encrypted Parquet footer or a TDMS index file is refused with a message of its own.
 */

import { isRtbHeader } from './rsRtb';

/** Formats told apart by content. The ones in `READABLE_FORMATS` have readers; the rest are only recognised. */
export type FormatId =
  | 'hdf5'
  | 'mat73'
  | 'parquet'
  | 'tdms'
  | 'mat5'
  | 'keysight-bin'
  | 'tek-wfm'
  | 'lecroy-trc'
  | 'tek-isf'
  | 'rigol-wfm'
  | 'rs-rtb'
  | 'tek-tiq'
  | 'tek-siq'
  | 'tek-r3f'
  | 'wav'
  | 'npy'
  | 'npz'
  | 'spice-raw'
  | 'vcd'
  | 'text';

export type ByteOrder = 'le' | 'be';

export interface FormatMatch {
  kind: 'format';
  format: FormatId;
  /** The model family where one format has several layouts (Rigol `.wfm`, the `.bin` of Keysight and Rigol). */
  family?: string;
  byteOrder?: ByteOrder;
  /** Where the format's signature starts (an HDF5 user block, a LeCroy file after its SCPI `#9` prefix). */
  offset?: number;
  /** A short magic that another file could carry by chance (the reader checks more before it reads). */
  weak?: boolean;
  /** What matched, in plain words (for the harness and the error card's details). */
  reason: string;
}

export type RefusedKey = 'parquet-encrypted' | 'tdms-index';

export type Detection =
  | FormatMatch
  | { kind: 'unknown'; binary: boolean; reason: string }
  | { kind: 'ambiguous'; candidates: FormatMatch[]; reason: string }
  | { kind: 'refused'; format: FormatId; key: RefusedKey; need?: string; reason: string };

/** Formats with a reader on the site (the rest are recognised and refused until their step). */
export const READABLE_FORMATS: ReadonlySet<FormatId> = new Set<FormatId>(['hdf5', 'mat73', 'tdms', 'parquet', 'keysight-bin', 'rigol-wfm', 'tek-wfm', 'tek-isf', 'lecroy-trc', 'mat5', 'rs-rtb', 'tek-tiq', 'tek-siq', 'tek-r3f', 'wav', 'npy', 'npz', 'spice-raw', 'vcd', 'text']);

/** Formats with several layouts of which only some are read yet (the rest stay recognised, not read): by family. */
export const READABLE_FAMILIES: Readonly<Partial<Record<FormatId, ReadonlySet<string>>>> = { 'rigol-wfm': new Set(['ds1000z', 'ds2000', 'ds1000e', 'ds1000c', 'ds1000b', 'ds4000', 'ds6000', 'dho']) };

/** Whether a recognised format (and its family, where only some are read) has a reader. */
export function isReadable(m: FormatMatch): boolean {
  if (!READABLE_FORMATS.has(m.format)) return false;
  const fam = READABLE_FAMILIES[m.format];
  return !fam || (m.family !== undefined && fam.has(m.family));
}

export const DETECT_HEAD_BYTES = 4096;
export const DETECT_TAIL_BYTES = 8;

/** Names a person would recognise, for messages (the card's words come from `plotter.formats.*`). */
export const FORMAT_NAMES: Readonly<Record<FormatId, string>> = {
  hdf5: 'HDF5',
  mat73: 'MATLAB v7.3 (.mat)',
  parquet: 'Parquet',
  tdms: 'NI TDMS',
  mat5: 'MATLAB (.mat)',
  'keysight-bin': 'Keysight/Agilent or Rigol .bin',
  'tek-wfm': 'Tektronix .wfm',
  'lecroy-trc': 'LeCroy .trc',
  'tek-isf': 'Tektronix .isf',
  'rigol-wfm': 'Rigol .wfm',
  'rs-rtb': 'Rohde & Schwarz RTB2000',
  'tek-tiq': 'Tektronix .tiq',
  'tek-siq': 'Tektronix .siq',
  'tek-r3f': 'Tektronix .r3f',
  wav: 'WAV',
  npy: 'NumPy .npy',
  npz: 'NumPy .npz',
  'spice-raw': 'SPICE .raw',
  vcd: 'VCD',
  text: 'text',
};

const HDF5_SIG = [0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a];

function ascii(b: Uint8Array, at: number, n: number): string {
  let s = '';
  const end = Math.min(b.length, at + n);
  for (let i = at; i < end; i++) s += String.fromCharCode(b[i]);
  return s;
}

function bytesAt(b: Uint8Array, at: number, sig: readonly number[]): boolean {
  if (at + sig.length > b.length) return false;
  for (let i = 0; i < sig.length; i++) if (b[at + i] !== sig[i]) return false;
  return true;
}

const u16le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32le = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** Printable ASCII of at least `min` characters from `at`, ended by a NUL within `max` bytes (a Rigol model string). */
function cString(b: Uint8Array, at: number, max: number, min = 4): string | null {
  let i = at;
  const end = Math.min(b.length, at + max);
  while (i < end && b[i] >= 0x20 && b[i] < 0x7f) i++;
  if (i >= end || b[i] !== 0 || i - at < min) return null;
  return ascii(b, at, i - at);
}

const MODEL = /^(DS|MSO|DHO|DZ)\d[\x20-\x7e]*$/;

/** Row 1: HDF5 at 0 or after a user block of 512, 1024 or 2048 bytes; MATLAB v7.3 is HDF5 with a MATLAB text block. */
function testHdf5(b: Uint8Array): FormatMatch | null {
  for (const at of [0, 512, 1024, 2048]) {
    if (!bytesAt(b, at, HDF5_SIG)) continue;
    if (at > 0 && ascii(b, 0, 7) === 'MATLAB ' && ascii(b, 10, 9) === ' MAT-file') {
      return { kind: 'format', format: 'mat73', offset: at, reason: `MATLAB text header and HDF5 signature at ${at}` };
    }
    return { kind: 'format', format: 'hdf5', offset: at, reason: `HDF5 signature at ${at}` };
  }
  return null;
}

/** Row 4: MATLAB v5/v6/v7: the text header, version 0x0100 and the endian indicator. */
function testMat5(b: Uint8Array): FormatMatch | null {
  if (b.length < 128 || ascii(b, 0, 19) !== 'MATLAB 5.0 MAT-file') return null;
  const ind = ascii(b, 126, 2);
  if (ind === 'IM' && b[124] === 0x00 && b[125] === 0x01) return { kind: 'format', format: 'mat5', byteOrder: 'le', reason: 'MATLAB 5.0 header, IM' };
  if (ind === 'MI' && b[124] === 0x01 && b[125] === 0x00) return { kind: 'format', format: 'mat5', byteOrder: 'be', reason: 'MATLAB 5.0 header, MI' };
  return null;
}

/**
 * Row 5: Keysight/Agilent `AGnn` and Rigol `RGnn` `.bin`: version `03` has a 64-bit file size, the others 32-bit;
 * then the waveform count and the first waveform header's size. Keysight's file size equals the file's; Rigol's
 * MSO5000 files do not keep it (RigolWFM's fixtures), so for `RG` it is not checked.
 */
function testBin(b: Uint8Array, size: number): FormatMatch | null {
  if (b.length < 24) return null;
  const cookie = ascii(b, 0, 2);
  if (cookie !== 'AG' && cookie !== 'RG') return null;
  const ver = ascii(b, 2, 2);
  if (!/^\d\d$/.test(ver)) return null;
  const wide = ver === '03';
  const fileSize = wide ? u32le(b, 4) + u32le(b, 8) * 2 ** 32 : u32le(b, 4);
  const waves = u32le(b, wide ? 12 : 8);
  const head = u32le(b, wide ? 16 : 12);
  if (waves < 1 || waves > 4096 || head < 140 || head > 4096 || head >= size) return null;
  if (cookie === 'AG' && fileSize !== size) return null;
  const family = cookie === 'AG' ? 'keysight' : wide ? 'rigol-dho' : 'rigol-mso5000';
  return { kind: 'format', format: 'keysight-bin', family, byteOrder: 'le', reason: `${cookie}${ver}, ${waves} waveform(s)` };
}

/** Row 6: Tektronix `.wfm`: the byte-order word and `:WFM#00n`. */
function testTekWfm(b: Uint8Array): FormatMatch | null {
  if (b.length < 10) return null;
  const v = ascii(b, 2, 8);
  if (!/^:WFM#00[123]$/.test(v)) return null;
  if (b[0] === 0x0f && b[1] === 0x0f) return { kind: 'format', format: 'tek-wfm', family: v.slice(5), byteOrder: 'le', reason: `0F0F ${v}` };
  if (b[0] === 0xf0 && b[1] === 0xf0) return { kind: 'format', format: 'tek-wfm', family: v.slice(5), byteOrder: 'be', reason: `F0F0 ${v}` };
  return null;
}

/** Row 7: LeCroy `WAVEDESC` at 0 or after a SCPI `#9nnnnnnnnn` prefix, its template name 16 bytes on. */
function testLecroy(b: Uint8Array): FormatMatch | null {
  let at = -1;
  if (ascii(b, 0, 8) === 'WAVEDESC') at = 0;
  else if (b[0] === 0x23 && b[1] === 0x39 && /^\d{9}WAVEDESC$/.test(ascii(b, 2, 17))) at = 11;
  if (at < 0 || b.length < at + 36) return null;
  const tpl = ascii(b, at + 16, 10);
  if (!/^LECROY_\d_\d$/.test(tpl)) return null;
  // COMM_ORDER (0 = big-endian, 1 = little-endian) is itself written in that order: 00 00 or 01 00.
  const o0 = b[at + 34];
  const o1 = b[at + 35];
  const byteOrder: ByteOrder | undefined = o1 !== 0 ? undefined : o0 === 1 ? 'le' : o0 === 0 ? 'be' : undefined;
  if (!byteOrder) return null;
  return { kind: 'format', format: 'lecroy-trc', family: tpl, byteOrder, offset: at, reason: `WAVEDESC at ${at}, ${tpl}` };
}

/**
 * Row 8: Tektronix `.isf`: a printable header of `NAME value;` fields (long or short names) up to a SCPI block
 * `#<n><count>` whose count, with the header before it, is the file's size (a trailing line feed allowed).
 */
function testIsf(b: Uint8Array, size: number): FormatMatch | null {
  // The first `#` outside double quotes (a `WFID` text may hold one).
  let hash = -1;
  for (let i = 0, quoted = false; i < b.length; i++) {
    if (b[i] === 0x22) quoted = !quoted;
    else if (b[i] === 0x23 && !quoted) {
      hash = i;
      break;
    }
  }
  if (hash < 8) return null;
  for (let i = 0; i < hash; i++) {
    const c = b[i];
    if ((c < 0x20 || c >= 0x7f) && c !== 0x0a && c !== 0x0d && c !== 0x09) return null;
  }
  const text = ascii(b, 0, hash);
  const fields = /(^|[;:])\s*(NR_PT?|BYT_NR?)\s+\S/gi;
  const names = new Set<string>();
  for (let m = fields.exec(text); m; m = fields.exec(text)) names.add(m[2].toUpperCase().startsWith('NR') ? 'NR' : 'BYT');
  if (!/:WFM(P|PRE|O|OUTPRE):/i.test(text) && names.size < 2) return null;
  const d = b[hash + 1] - 0x30;
  if (!(d >= 1 && d <= 9) || hash + 2 + d > b.length) return null;
  const digits = ascii(b, hash + 2, d);
  if (!/^\d+$/.test(digits)) return null;
  const end = hash + 2 + d + Number(digits);
  if (end !== size && !(end === size - 1)) return null;
  const order = /BYT_OR?\s+(MSB|LSB)/i.exec(text);
  const byteOrder: ByteOrder | undefined = order ? (order[1].toUpperCase() === 'MSB' ? 'be' : 'le') : undefined;
  return { kind: 'format', format: 'tek-isf', byteOrder, offset: hash, reason: `ISF header, #${d}${digits} block matches the size` };
}

/**
 * Row 9: Rigol `.wfm` families by magic, each with a further check, because the magics are short: the structure size
 * and model string of DS1000Z, the model string of DS2000/4000/6000 and DS1000B, the zero block and point count of
 * DS1000E/D and DS1000C, and for DHO800/1000 (`02 00 00 00`) a block length inside the file and a zlib stream at 36
 * (as all of RigolWFM's DHO fixtures have).
 */
function testRigolWfm(b: Uint8Array, size: number): FormatMatch | null {
  if (b.length < 40) return null;
  const m = (family: string, model: string | null, weak = false): FormatMatch => ({
    kind: 'format',
    format: 'rigol-wfm',
    family,
    byteOrder: 'le',
    weak,
    reason: `Rigol ${family}${model ? ` (${model})` : ''}`,
  });
  const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
  if (b0 === 0x01 && b1 === 0xff && b2 === 0xff && b3 === 0xff) {
    const model = cString(b, 8, 20);
    return u16le(b, 6) === 0x38 && model && MODEL.test(model) ? m('ds1000z', model) : null;
  }
  if (b0 === 0xa5 && b1 === 0xa5 && b2 === 0x38 && b3 === 0x00) {
    const model = cString(b, 4, 20);
    if (!model || !MODEL.test(model)) return null;
    const series = /^(?:DS|MSO)(\d)/.exec(model)?.[1];
    return m(series === '4' ? 'ds4000' : series === '6' ? 'ds6000' : 'ds2000', model);
  }
  if (b0 === 0xa5 && b1 === 0xa5 && b2 === 0xa4 && b3 === 0x01) {
    const model = cString(b, 4, 20);
    return model && MODEL.test(model) ? m('ds1000b', model) : null;
  }
  if ((b0 === 0xa5 || b0 === 0xa1) && b1 === 0xa5 && b2 === 0x00 && b3 === 0x00) {
    for (let i = 4; i < 16; i++) if (b[i] !== 0) return null;
    const points = u32le(b, 28);
    if (points < 1 || points > size - 256) return null;
    return m(b0 === 0xa1 ? 'ds1000c' : 'ds1000e', null, true);
  }
  if (b0 === 0x02 && b1 === 0x00 && b2 === 0x00 && b3 === 0x00) {
    const len = u32le(b, 8);
    if (u32le(b, 12) !== 0 || len < 16 || len >= size || u32le(b, 20) >= len) return null;
    if (b[36] !== 0x78 || ((b[36] << 8) | b[37]) % 31 !== 0) return null;
    return m('dho', null, true);
  }
  return null;
}

/**
 * Tektronix IQ files (notes-N1d §2, T2 and T3). TIQ: `<DataFile offset="` and nine digits at 18, `<DataSetsCollection`
 * in the first 4 KiB (the reader checks the offset). SIQ: `RSASIQHT:<size>,<version>` and a line end; a file no longer
 * than its header is a `.siqh` (family `siqh`, read with its `.siqd`) unless it is named `.siq` (the reader then finds
 * that it holds no samples).
 */
function testTekIq(b: Uint8Array, text: string, size: number, name: string): FormatMatch | null {
  if (text.startsWith('<DataFile offset="')) {
    const m = /^<DataFile offset="(\d{9})"/.exec(text);
    // An offset past the end is still claimed, so the reader refuses it as damaged rather than the text path reading XML.
    if (m && ascii(b, 0, b.length).includes('<DataSetsCollection')) return { kind: 'format', format: 'tek-tiq', byteOrder: 'le', reason: `<DataFile offset="${m[1]}"> with <DataSetsCollection>` };
    return null;
  }
  const m = /^RSASIQHT:(\d{1,9}),(\d{1,9})\r?\n/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  if (h < m[0].length) return null;
  if (size > h || /\.siq$/i.test(name)) return { kind: 'format', format: 'tek-siq', family: 'siq', byteOrder: 'le', reason: `RSASIQHT:${h}, ${size > h ? 'samples after the header' : 'no samples after the header'}` };
  return { kind: 'format', format: 'tek-siq', family: 'siqh', byteOrder: 'le', reason: `RSASIQHT:${h}, a header file` };
}

/**
 * Tektronix RSA306B IF streaming files (notes-N1d §2, T1): the ID `Tektronix RSA300 Data File` and a NUL. The endian
 * check at 512, the file data type at 2048 and the frame descriptor at 2052 are checked by the reader (a file with a
 * wrong one is refused as a damaged R3F rather than read as anything else). A file of exactly the 16384-byte
 * header is a `.r3h` (family `r3h`, read with its `.r3a`; its frame descriptor is zero), else a `.r3f`.
 */
function testR3f(b: Uint8Array, size: number): FormatMatch | null {
  const id = 'Tektronix RSA300 Data File';
  if (b.length < id.length + 1 || ascii(b, 0, id.length) !== id || b[id.length] !== 0) return null;
  const check = b.length >= 516 ? u32le(b, 512) : 0;
  const first = b.length >= 2060 ? u32le(b, 2052) : 0;
  const frame = b.length >= 2060 ? u32le(b, 2056) : 0;
  const why = `${id}, endian check 0x${check.toString(16)}`;
  if (size === 16384) return { kind: 'format', format: 'tek-r3f', family: 'r3h', byteOrder: 'le', reason: `${why}, a header file` };
  return { kind: 'format', format: 'tek-r3f', family: 'r3f', byteOrder: 'le', reason: `${why}, frames of ${frame} bytes from ${first}` };
}

/** Formats a file name says (for weak magics only: a name of another family makes the file ambiguous). */
const NAME_FORMATS: readonly [RegExp, FormatId][] = [
  [/\.(h5|hdf5|he5|hdf)$/i, 'hdf5'],
  [/\.mat$/i, 'mat5'],
  [/\.parquet$/i, 'parquet'],
  [/\.tdms$/i, 'tdms'],
  [/\.trc$/i, 'lecroy-trc'],
  [/\.isf$/i, 'tek-isf'],
  [/\.(wav|npy|npz|raw|vcd|csv|tsv|txt|json|s\d{1,2}p)$/i, 'text'],
];

function nameFormat(name: string): FormatId | null {
  for (const [re, f] of NAME_FORMATS) if (re.test(name)) return f;
  return null;
}

/** Whether the start of a file is text: no NUL (unless UTF-16 with a byte-order mark) and few control bytes. */
function looksText(b: Uint8Array): boolean {
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return true;
  let ctl = 0;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (c === 0) return false;
    if (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d && c !== 0x0c && c !== 0x1b) ctl++;
  }
  return ctl * 20 <= b.length;
}

/**
 * The format of a file from its first bytes (`head`, at most 4 KiB are looked at), its last 8 bytes (`tail`, for
 * Parquet; `null` when not read), its size and name. First match wins in the order of notes-N1a §1; a weak magic whose
 * file name says another family is 'ambiguous'.
 */
export function detectFormat(head: Uint8Array, tail: Uint8Array | null, size: number, name: string): Detection {
  const b = head.length > DETECT_HEAD_BYTES ? head.subarray(0, DETECT_HEAD_BYTES) : head;
  const sig4 = ascii(b, 0, 4);
  const hdf = testHdf5(b);
  if (hdf) return hdf;
  if (sig4 === 'PAR1' || sig4 === 'PARE') {
    const t4 = tail && tail.length >= 4 ? ascii(tail, tail.length - 4, 4) : null;
    if (t4 === 'PARE') return { kind: 'refused', format: 'parquet', key: 'parquet-encrypted', reason: 'Parquet with an encrypted footer (PARE)' };
    if (sig4 === 'PAR1' && (t4 === null || t4 === 'PAR1')) {
      const footer = tail && tail.length >= 8 ? u32le(tail, tail.length - 8) : 0;
      if (t4 === null || footer + 12 <= size) return { kind: 'format', format: 'parquet', byteOrder: 'le', reason: 'PAR1 at both ends' };
    }
  }
  if (sig4 === 'TDSm' && b.length >= 12) {
    const toc = u32le(b, 4);
    // Every number after the table of contents is in the segment's byte order (bit 0x40: big-endian).
    const ver = toc & 0x40 ? ((b[8] << 24) | (b[9] << 16) | (b[10] << 8) | b[11]) >>> 0 : u32le(b, 8);
    if (ver === 4712 || ver === 4713) return { kind: 'format', format: 'tdms', byteOrder: toc & 0x40 ? 'be' : 'le', family: ver === 4713 ? '2.0' : '1.0', reason: `TDSm, version ${ver}` };
  }
  if (sig4 === 'TDSh') {
    const need = /_index$/i.test(name) ? name.replace(/_index$/i, '') : `${name.replace(/\.[^.]*$/, '')}.tdms`;
    return { kind: 'refused', format: 'tdms', key: 'tdms-index', need, reason: 'TDMS index file (TDSh)' };
  }
  const matches: FormatMatch[] = [];
  for (const t of [testMat5(b), testBin(b, size), testTekWfm(b), testLecroy(b), testIsf(b, size), testRigolWfm(b, size), testR3f(b, size)]) if (t) matches.push(t);
  if (matches.length > 0) {
    const first = matches[0];
    if (matches.length > 1 && first.weak) return { kind: 'ambiguous', candidates: matches, reason: matches.map((m) => m.reason).join('; ') };
    if (first.weak) {
      const named = nameFormat(name);
      if (named && named !== first.format) {
        const other: FormatMatch = { kind: 'format', format: named, reason: `file name ${name}` };
        return { kind: 'ambiguous', candidates: [first, other], reason: `${first.reason}, but the name says ${FORMAT_NAMES[named]}` };
      }
    }
    return first;
  }
  // The formats that have readers, then text.
  if (sig4 === 'RIFF' && ascii(b, 8, 4) === 'WAVE') return { kind: 'format', format: 'wav', byteOrder: 'le', reason: 'RIFF WAVE' };
  if (b[0] === 0x93 && ascii(b, 1, 5) === 'NUMPY') return { kind: 'format', format: 'npy', reason: '\\x93NUMPY' };
  if (sig4 === 'PK\u0003\u0004') {
    return /\.npz$/i.test(name) ? { kind: 'format', format: 'npz', reason: 'zip archive named .npz' } : { kind: 'unknown', binary: true, reason: 'a zip archive' };
  }
  if (ascii(b, 0, 12) === 'T\0i\0t\0l\0e\0:\0') return { kind: 'format', format: 'spice-raw', byteOrder: 'le', reason: 'UTF-16 Title:' };
  const text = ascii(b, 0, Math.min(b.length, 512));
  // A SPICE file's text header may be followed by its binary values within the first 4 KiB.
  if (/^\s*Title:/.test(text)) return { kind: 'format', format: 'spice-raw', reason: 'Title:' };
  // N1d-2: a TIQ's XML header passes as text and a SIQ's text header is followed by binary: both before looksText.
  const iq = testTekIq(b, text, size, name);
  if (iq) return iq;
  if (!looksText(b)) return { kind: 'unknown', binary: true, reason: 'binary content that no reader claims' };
  if (isRtbHeader(b)) return { kind: 'format', format: 'rs-rtb', reason: 'R&S <Database SaveItemType="Data">' };
  if (/^\s*\$(date|version|timescale|scope|var|comment|enddefinitions)\b/.test(text)) return { kind: 'format', format: 'vcd', reason: 'VCD keywords' };
  return { kind: 'format', format: 'text', reason: 'text' };
}

/** Reads the first 4 KiB and the last 8 bytes of `source` and detects its format. */
export async function detectSource(source: { size: number; read(offset: number, length: number): Promise<Uint8Array> }, name: string): Promise<Detection> {
  const head = await source.read(0, Math.min(source.size, DETECT_HEAD_BYTES));
  const tail = source.size >= DETECT_TAIL_BYTES ? await source.read(source.size - DETECT_TAIL_BYTES, DETECT_TAIL_BYTES) : null;
  return detectFormat(head, tail, source.size, name);
}

/** Whether a detection must be refused before any reader runs (a recognised format without a reader, and the rest). */
export function refusesRead(d: Detection): boolean {
  return d.kind === 'refused' || d.kind === 'ambiguous' || (d.kind === 'format' && !isReadable(d));
}

export const RAW_SAMPLE_TYPES = ['int8', 'uint8', 'int16', 'uint16', 'int32', 'uint32', 'float32', 'float64'] as const;
export type RawSampleType = (typeof RAW_SAMPLE_TYPES)[number];

/** What "Read as raw samples" starts with: the sample type and byte order the format usually stores. */
export function rawGuess(d: Detection, size: number): { sampleType: RawSampleType; byteOrder: ByteOrder } {
  const m = d.kind === 'format' ? d : d.kind === 'ambiguous' ? d.candidates[0] : null;
  const byteOrder = m?.byteOrder ?? 'le';
  switch (m?.format) {
    case 'keysight-bin': return { sampleType: 'float32', byteOrder };
    case 'rigol-wfm': return { sampleType: 'uint8', byteOrder };
    case 'tek-tiq': return { sampleType: 'int32', byteOrder };
    case 'tek-siq':
    case 'tek-r3f': return { sampleType: 'int16', byteOrder };
    case 'tek-wfm':
    case 'tek-isf':
    case 'lecroy-trc': return { sampleType: 'int16', byteOrder };
    case 'mat5':
    case 'mat73':
    case 'hdf5':
    case 'tdms':
    case 'parquet': return { sampleType: 'float64', byteOrder };
    default: return { sampleType: size % 4 === 0 ? 'float32' : size % 2 === 0 ? 'int16' : 'uint8', byteOrder };
  }
}

export type FormatProblem = 'unsupported' | 'unknown' | 'ambiguous' | RefusedKey | 'raw-options' | 'raw-empty' | 'damaged' | 'not-read' | 'parquet-codec';

/**
 * A file refused by its content. `code` and `params` travel from the data core to the page as a limit error's do;
 * `params.problem` picks the card's words (`plotter.formats.<problem>`), `params.fixes` is `raw-samples` where reading
 * the bytes as samples is offered, `params.rawType`/`rawOrder` the form's first guess.
 */
export class FormatError extends Error {
  readonly code = 'format';
  readonly params: Record<string, string>;
  constructor(problem: FormatProblem, params: Record<string, string>, message: string) {
    super(message);
    this.name = 'FormatError';
    this.params = { problem, ...params };
  }
}

/** The error for a detection `refusesRead` refuses (or an unknown binary file), with the raw-samples offer. */
export function formatError(d: Detection, file: string, size: number): FormatError {
  if (d.kind === 'refused') {
    const p: Record<string, string> = { file, format: FORMAT_NAMES[d.format] };
    if (d.need) p.need = d.need;
    const msg = d.key === 'tdms-index' ? `${file} is a TDMS index file; open ${p.need} instead.` : `${file} is a Parquet file with an encrypted footer, which cannot be read.`;
    return new FormatError(d.key, p, msg);
  }
  const g = rawGuess(d, size);
  const p: Record<string, string> = { file, fixes: 'raw-samples', rawType: g.sampleType, rawOrder: g.byteOrder, reason: d.reason };
  if (d.kind === 'ambiguous') {
    p.formats = d.candidates.map((c) => FORMAT_NAMES[c.format]).join(', ');
    return new FormatError('ambiguous', p, `${file} could be ${p.formats}, so it was not read.`);
  }
  if (d.kind === 'format') {
    p.format = FORMAT_NAMES[d.format];
    if (d.family) p.family = d.family;
    return new FormatError('unsupported', p, `${file} was recognised as ${p.format}, which cannot be read here yet.`);
  }
  return new FormatError('unknown', p, `${file} is not a format that can be read here.`);
}
