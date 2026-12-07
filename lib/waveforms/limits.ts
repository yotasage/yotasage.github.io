/**
 * Size and archive limits of every reader in `lib/waveforms/` (docs/plotter/security.md I2, I3). A file past a limit
 * is refused with a `WaveformLimitError`, whose English message the FFT tool shows as it is and whose `code` and
 * `params` the plotter turns into its own words (`plotter.limit.<code>`, English and Norwegian). The limits are
 * generous: the harness's largest fixtures (a 100 MB CSV, a 10 M × 4 WAV, a VCD of 1 M transitions) stay well inside.
 *
 * Since P2a (docs/plotter/notes-P2.md) the numbers a file may hold follow the memory rule of performance.md §2: the
 * arrays kept after reading may take at most `maxArrayBytes` (1.5 GiB) at the precision they are stored in (D9), with
 * the X column counted as float64 (a time axis that is not uniform keeps its float64 samples). The FFT tool and the
 * plotter until P2c read at `f64`; the plotter's worker sets its precision setting with `setReaderPrecision`.
 */

/** The sample precision setting (D9): `auto` stores 32-bit above `AUTO_F32_ROWS` samples per channel. */
export type StoragePrecision = 'auto' | 'f64' | 'f32';

/** Above this many samples per channel, the `auto` precision stores 32-bit values (D9). */
export const AUTO_F32_ROWS = 20_000_000;

/** Bytes per stored value of a channel of `rows` samples at `precision`. */
export function storedValueBytes(precision: StoragePrecision, rows: number): 8 | 4 {
  return precision === 'f32' || (precision === 'auto' && rows > AUTO_F32_ROWS) ? 4 : 8;
}

export interface WaveformLimits {
  /**
   * Data rows of a text table, objects of a JSON array, points of a Touchstone or SPICE file, frames of a WAV: 2^28,
   * a bound on indices only; the memory a file may take is `maxArrayBytes`.
   */
  maxRows: number;
  /** Columns of a text table or .npy, numeric keys of JSON, channels of a WAV, variables of a SPICE file. */
  maxChannels: number;
  /** Signals (`$var`) of a VCD file. */
  maxSignals: number;
  /** Value changes of a VCD file. */
  maxTransitions: number;
  /** Bytes of arrays a file may keep after reading (performance.md §2): 1.5 GiB, at `precision`, X as float64. */
  maxArrayBytes: number;
  /** The precision the arrays will be stored at (D9); `f64` unless the plotter's worker sets its setting. */
  precision: StoragePrecision;
  /** Header lengths: the first line of a text table, the header of a .npy, the definitions of a VCD. */
  maxTextHeaderBytes: number;
  maxNpyHeaderBytes: number;
  maxVcdHeaderBytes: number;
  /** Archives (.npz): entries, the sum of the declared unpacked sizes, and unpacked ÷ packed size per entry. */
  maxZipEntries: number;
  maxZipBytes: number;
  maxZipRatio: number;
}

/** The bytes of arrays a file may keep after reading (performance.md §2): 1.5 GiB. Also the FFT tool's cap (O1d-1). */
export const MAX_ARRAY_BYTES = 1_610_612_736;

const DEFAULT_LIMITS: Readonly<WaveformLimits> = Object.freeze({
  maxRows: 268_435_456,
  maxChannels: 4096,
  maxSignals: 4096,
  maxTransitions: 50_000_000,
  maxArrayBytes: MAX_ARRAY_BYTES,
  precision: 'f64',
  maxTextHeaderBytes: 1_048_576,
  maxNpyHeaderBytes: 65_536,
  maxVcdHeaderBytes: 16_777_216,
  maxZipEntries: 256,
  maxZipBytes: 2_147_483_648,
  maxZipRatio: 200,
});

let current: Readonly<WaveformLimits> = DEFAULT_LIMITS;

/** The limits in force (the defaults, except inside `withWaveformLimits`). */
export function waveformLimits(): Readonly<WaveformLimits> {
  return current;
}

/**
 * Sets the precision the next reads are counted at (the plotter's worker, from the page's setting); the other limits
 * stay. Returns the previous one.
 */
export function setReaderPrecision(precision: StoragePrecision): StoragePrecision {
  const before = current.precision;
  if (precision === 'auto' || precision === 'f64' || precision === 'f32') current = Object.freeze({ ...current, precision });
  return before;
}

/** The default limits, as recorded in docs/plotter/notes-B3.md and notes-P2.md. */
export const WAVEFORM_LIMITS: Readonly<WaveformLimits> = DEFAULT_LIMITS;

/**
 * Runs `fn` with some limits lowered, then puts the defaults back. For the harness only: it checks each limit at the
 * limit and one past it with small inputs. Never used by the site.
 */
export async function withWaveformLimits<T>(patch: Partial<WaveformLimits>, fn: () => T | Promise<T>): Promise<T> {
  const before = current;
  current = Object.freeze({ ...before, ...patch });
  try {
    return await fn();
  } finally {
    current = before;
  }
}

export type WaveformLimitCode =
  | 'rows'
  | 'channels'
  | 'signals'
  | 'transitions'
  | 'values'
  | 'header'
  | 'zipEntries'
  | 'zipName'
  | 'zipSize'
  | 'zipRatio'
  | 'unpacked'
  | 'npyShape';

const fmt = (n: number) => n.toLocaleString('en-US');
const bytes = (n: number) => (n >= 2 ** 30 ? `${n / 2 ** 30} GiB` : n >= 2 ** 20 ? `${n / 2 ** 20} MiB` : `${fmt(n)} bytes`);

const MESSAGES: Record<WaveformLimitCode, (p: Record<string, string>) => string> = {
  rows: (p) => `This file has more than ${p.limit} rows, the most a file can have here.`,
  channels: (p) => `This file has more than ${p.limit} columns or channels, the most a file can have here.`,
  signals: (p) => `This VCD file has more than ${p.limit} signals, the most a file can have here.`,
  transitions: (p) => `This VCD file has more than ${p.limit} value changes, the most a file can have here.`,
  values: (p) => `This file holds more than ${p.limit} numbers in all, the most a file can have here.`,
  header: (p) => `The header of this file is longer than ${p.limit}, so the file was not read.`,
  zipEntries: (p) => `This archive holds more than ${p.limit} files, so it was not opened.`,
  zipName: (p) => `This archive holds a file named "${p.name}", which points outside the archive, so it was not opened.`,
  zipSize: (p) => `This archive would unpack to more than ${p.limit}, so it was not opened.`,
  zipRatio: (p) => `A file in this archive claims to unpack to more than ${p.limit} times its packed size, so it was not opened.`,
  unpacked: (p) => `This file would unpack to more than ${p.limit}, so it was not opened.`,
  npyShape: (p) => `The array ${p.name} claims more numbers than the file holds, so it was not read.`,
};

/** A file refused at a limit; `params.limit` is already formatted for display. */
export class WaveformLimitError extends Error {
  readonly code: WaveformLimitCode;
  readonly params: Record<string, string>;
  constructor(code: WaveformLimitCode, params: Record<string, string> = {}) {
    super(MESSAGES[code](params));
    this.name = 'WaveformLimitError';
    this.code = code;
    this.params = params;
  }
}

/** Throws the limit error `code` when `count` is over `limit` (a count of items: rows, channels, …). */
export function checkCount(code: WaveformLimitCode, count: number, limit: number): void {
  if (!(count <= limit)) throw new WaveformLimitError(code, { limit: fmt(limit) });
}

/**
 * Bytes the arrays of `rows` × `columns` numbers keep after reading: the first column (X) as float64, the others at
 * the precision in force.
 */
export function arrayBytes(rows: number, columns: number, precision: StoragePrecision = current.precision): number {
  if (rows === 0 || columns === 0) return 0;
  return rows * (8 + (columns - 1) * storedValueBytes(precision, rows));
}

/**
 * Throws when `rows × columns` numbers (X included) would keep more than `maxArrayBytes` of arrays at the precision in
 * force. The message gives the numbers a file with this many columns may hold.
 */
export function checkValues(rows: number, columns: number): void {
  const { maxArrayBytes, precision } = current;
  if (arrayBytes(rows, columns, precision) <= maxArrayBytes) return;
  const perRow = 8 + Math.max(0, columns - 1) * storedValueBytes(precision, rows);
  const limit = Math.floor(maxArrayBytes / perRow) * Math.max(1, columns);
  // `f32`: the same numbers would fit at 32-bit (the page offers to read the file so, P4b).
  const f32 = precision !== 'f32' && arrayBytes(rows, columns, 'f32') <= maxArrayBytes;
  throw new WaveformLimitError('values', f32 ? { limit: fmt(limit), f32: 'yes' } : { limit: fmt(limit) });
}

/** Throws when a header of `length` bytes is longer than `limit`. */
export function checkHeader(length: number, limit: number): void {
  if (!(length <= limit)) throw new WaveformLimitError('header', { limit: bytes(limit) });
}

/** Rebuilds a `WaveformLimitError` sent across a worker as `{ code, params }`; `null` when it is not one. */
export function limitErrorFrom(value: unknown): WaveformLimitError | null {
  if (!value || typeof value !== 'object') return null;
  const { code, params } = value as { code?: unknown; params?: unknown };
  if (typeof code !== 'string' || !Object.prototype.hasOwnProperty.call(MESSAGES, code)) return null;
  const clean: Record<string, string> = {};
  if (params && typeof params === 'object') {
    for (const k of ['limit', 'name', 'f32']) {
      const v = (params as Record<string, unknown>)[k];
      if (typeof v === 'string') clean[k] = v.slice(0, 200);
    }
  }
  return new WaveformLimitError(code as WaveformLimitCode, clean);
}

// ---------------------------------------------------------------------------------------------- archives (I2)

/** What fflate's `unzipSync` filter sees of an entry before it unpacks it. */
export interface ZipEntryInfo {
  name: string;
  /** Packed size in bytes. */
  size: number;
  /** Declared unpacked size in bytes. */
  originalSize: number;
  compression: number;
}

/** True for an entry name that climbs out of the archive or is absolute: `..` parts, a leading `/` or `\`, `C:`. */
export function unsafeEntryName(name: string): boolean {
  if (!name || name.length > 1024) return true;
  if (/^[\\/]/.test(name) || /^[A-Za-z]:/.test(name) || /[\u0000-\u001f]/.test(name)) return true;
  return name.split(/[\\/]/).some((part) => part === '..');
}

/**
 * A checker for every entry of an archive, called before anything is unpacked: at most `maxZipEntries` entries, safe
 * names, declared sizes summed against `maxZipBytes`, and each deflated entry at most `maxZipRatio` × its packed size.
 * `archiveBytes` is the archive's length: a stored entry cannot be larger than the file.
 */
export function zipEntryChecker(archiveBytes: number): (entry: ZipEntryInfo) => void {
  const lim = current;
  let count = 0;
  let total = 0;
  return (e) => {
    count++;
    checkCount('zipEntries', count, lim.maxZipEntries);
    if (unsafeEntryName(e.name)) throw new WaveformLimitError('zipName', { name: e.name.slice(0, 120) });
    const packed = e.size;
    const unpacked = e.originalSize;
    if (!Number.isSafeInteger(packed) || !Number.isSafeInteger(unpacked) || packed < 0 || unpacked < 0 || packed > archiveBytes) {
      throw new WaveformLimitError('zipSize', { limit: bytes(lim.maxZipBytes) });
    }
    total += unpacked;
    if (unpacked > lim.maxZipBytes || total > lim.maxZipBytes) throw new WaveformLimitError('zipSize', { limit: bytes(lim.maxZipBytes) });
    if (e.compression === 0 ? unpacked !== packed : unpacked > lim.maxZipRatio * Math.max(packed, 1)) {
      throw new WaveformLimitError('zipRatio', { limit: fmt(lim.maxZipRatio) });
    }
  };
}
