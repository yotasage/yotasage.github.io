// M5 (D76): the files on an HMC8012's USB stick or in its internal memory, on one `ScpiSession`. Every line goes
// through the action gate (`stick-list`, `stick-read`, exact patterns in scpi/policy.ts, D80), opened on the session
// for this call only (`grant`, closed in `finally`), so polling, connect and the console can never send them. Only
// the meter's policy allows them: a supply's session refuses every one (D36, D77, hmc8042.md rule 12).
//
// The rules (hmc8012.md "Logging and files", rules 0–2, "Timing"): never `DATA:DEL` (the third delete makes file
// access stuck); never `DATA:LIST?` without an argument (never answered); `DATA:LIST? INT` may take more than 4 s
// (timeout 6 s); `DATA:DATA?` is plain text with no length and no terminator: read until the line is quiet (0.4 s
// internal, 3 s stick), 30 kB/s from the stick; a line sent while it comes cuts it short (`-410`), so after a read
// that ends at its time limit the line is drained until quiet before anything else is sent. The meter's own log is
// asked (`DATA:LOG:STAT?`) right before each list and each read: reading while it logs is not measured on the
// HMC8012 and froze the HMC8042's USB, so either is refused then.
//
// What the caller does (worker/stick.ts): pause the meter's polling first, keep the bytes, show the progress.

import { ScpiError, type ReadResult, type ScpiSession } from '../scpi/session';

export type Memory = 'EXT' | 'INT';

/** Bytes a second `DATA:DATA?` gives, for the estimates (measured 30.1–31.1 kB/s from the stick; an internal
 * 400-row log of 18 kB in 1.22 s). */
export const READ_RATE: Readonly<Record<Memory, number>> = { EXT: 30_000, INT: 15_000 };
/** The reply is whole once the line has been quiet this long (hmc8012.md). */
export const QUIET_MS: Readonly<Record<Memory, number>> = { EXT: 3000, INT: 400 };
/** `DATA:LIST?` (EXT 0.1–0.35 s; INT sometimes after more than 4 s). */
export const LIST_TIMEOUT_MS: Readonly<Record<Memory, number>> = { EXT: 2000, INT: 6000 };
/** `DATA:POIN?` (9–48 ms measured). */
export const POIN_TIMEOUT_MS = 1000;
/** No first byte of `DATA:DATA?` within this long: a timeout (the error queue says why, e.g. `-256`). */
export const FIRST_BYTE_MS = 5000;
/** Bytes of a row of the owner's one-function logs (`0.071741;;15:29:57:006` CR LF) and of the head before the rows;
 * the estimate before a read, refined from the rows as they come (`SizeGuess`). */
export const ROW_BYTES = 24;
export const HEAD_BYTES = 420;
/** The most bytes a row is taken to have for the read's time limit (three functions are 44). */
const MAX_ROW_BYTES = 64;
const ASK_MS = 1000;

/** A file the meter listed. `rows` null: `DATA:POIN?` gave no number. `bytes` and `seconds` are estimates. */
export interface MeterFile {
  name: string;
  rows: number | null;
  bytes: number | null;
  seconds: number | null;
}

/** A name the tool may ask for: as the gate's pattern takes it (at most 12 characters, `.CSV` or `.TXT`). */
export const FILE_NAME = /^[A-Z0-9_]{1,12}\.(CSV|TXT)$/;

/** The names in a `DATA:LIST?` reply (`"A2.CSV","A0.CSV"`; `"No Logging Files found"` is none), in its order;
 * null for a reply that is not such a list. */
export function parseList(reply: string): string[] | null {
  const s = reply.trim();
  if (/^"?No Logging Files found"?$/i.test(s)) return [];
  const out: string[] = [];
  const re = /\s*"([^"]*)"\s*(,|$)/y;
  let at = 0;
  while (at < s.length) {
    re.lastIndex = at;
    const m = re.exec(s);
    if (m === null) return null;
    out.push(m[1]);
    at = re.lastIndex;
  }
  return out;
}

/** The size and read time a file of `rows` rows is estimated at. */
export function estimate(rows: number, where: Memory): { bytes: number; seconds: number } {
  const bytes = HEAD_BYTES + rows * ROW_BYTES;
  return { bytes, seconds: bytes / READ_RATE[where] + QUIET_MS[where] / 1000 };
}

/** The read's time limit from its send: twice the time of the largest rows, and a minute more. */
export function readLimitMs(rows: number | null, where: Memory): number {
  if (rows === null) return 2 * 3_600_000;
  return 60_000 + (2000 * (HEAD_BYTES + rows * MAX_ROW_BYTES)) / READ_RATE[where];
}

/** Why the meter's own log stops a list or a read ('' when it is off), asked right now through `action`. */
async function ownLog(session: ScpiSession, action: 'stick-list' | 'stick-read'): Promise<string> {
  let reply: string;
  try {
    reply = (await session.action(action, 'DATA:LOG:STAT?', { expectReply: true, timeoutMs: ASK_MS })).text.trim();
  } catch (e) {
    // The gate's own refusal (a supply's link allows no file action) goes up as it is: nothing was sent.
    if (e instanceof ScpiError && e.code === 'refused') throw e;
    return `The meter did not say whether its own log runs (${e instanceof Error ? e.message : String(e)}), so its files were not touched.`;
  }
  if (reply === '0') return '';
  if (reply === '1') return 'The meter’s own log is running: stop it at the meter first (reading a file while it logs is not measured).';
  return `The meter did not say whether its own log runs (it answered "${reply}"), so its files were not touched.`;
}

/** Refused before anything about the files was sent. */
export class Refused extends Error {}

/** `DATA:LIST? EXT|INT`, then `DATA:POIN?` of each name the gate takes, after `DATA:LOG:STAT?` says the meter's own
 * log is off. `onFile` after each row count (for a progress). */
export async function listFiles(session: ScpiSession, where: Memory, onFile?: (done: number, total: number) => void): Promise<MeterFile[]> {
  const close = session.grant('stick-list');
  try {
    const why = await ownLog(session, 'stick-list');
    if (why !== '') throw new Refused(why);
    const reply = (await session.action('stick-list', `DATA:LIST? ${where}`, { expectReply: true, timeoutMs: LIST_TIMEOUT_MS[where] })).text;
    const names = parseList(reply);
    if (names === null) throw new Error(`The meter's list of files could not be read: "${reply.slice(0, 120)}".`);
    const out: MeterFile[] = [];
    for (const name of names) {
      const f: MeterFile = { name, rows: null, bytes: null, seconds: null };
      if (FILE_NAME.test(name)) {
        try {
          const n = (await session.action('stick-list', `DATA:POIN? "${name}",${where}`, { expectReply: true, timeoutMs: POIN_TIMEOUT_MS })).text.trim();
          if (/^\d{1,9}$/.test(n)) {
            f.rows = Number(n);
            const e = estimate(f.rows, where);
            f.bytes = e.bytes;
            f.seconds = e.seconds;
          }
        } catch (e) {
          // No count (a timeout reads the error queue): the file is listed with what is known.
          if (!session.open) throw e;
        }
      }
      out.push(f);
      if (onFile) onFile(out.length, names.length);
    }
    return out;
  } finally {
    close();
  }
}

/** The size of a file being read, refined from its rows as they come: the head ends at the column line (the line
 * holding `Timestamp`, looked for in the first 8 kB); after 64 rows the total is the head and the rows at their mean
 * size. Never below the bytes already read. */
export class SizeGuess {
  total: number;
  bytes = 0;
  private lines = 0;
  private headBytes = -1;
  private headLines = 0;
  private head = '';

  constructor(private readonly rows: number | null, where: Memory) {
    this.total = rows === null ? 0 : estimate(rows, where).bytes;
  }

  add(chunk: Uint8Array): void {
    const n = chunk.length;
    for (let k = 0; k < n; k++) if (chunk[k] === 10) this.lines++;
    if (this.headBytes < 0 && this.head.length < 8192) {
      const from = this.head.length;
      this.head += String.fromCharCode.apply(null, chunk.subarray(0, Math.min(n, 8192 - from)) as unknown as number[]);
      const c = this.head.indexOf('Timestamp');
      const end = c < 0 ? -1 : this.head.indexOf('\n', c);
      if (end >= 0) {
        this.headBytes = end + 1;
        for (let k = 0; k <= end; k++) if (this.head.charCodeAt(k) === 10) this.headLines++;
        this.head = '';
      }
    }
    this.bytes += n;
    if (this.rows !== null && this.headBytes >= 0) {
      const seen = this.lines - this.headLines;
      if (seen >= 64) this.total = Math.round(this.headBytes + (this.rows * (this.bytes - this.headBytes)) / seen);
    }
    if (this.total < this.bytes) this.total = this.bytes;
  }
}

/** `DATA:DATA? "<name>",EXT|INT`, read until the line is quiet (`QUIET_MS`), after `DATA:LOG:STAT?` says the meter's
 * own log is off; every chunk to `onBytes` as it comes. A reply still coming at the time limit (`quiet` false) is
 * drained until quiet before this returns, so nothing is ever sent into it (rule 1). */
export async function readFile(session: ScpiSession, where: Memory, name: string, rows: number | null, onBytes: (bytes: Uint8Array, t: number) => void): Promise<ReadResult> {
  if (!FILE_NAME.test(name)) throw new Refused(`"${name}" is not a name this version asks the meter for.`);
  const close = session.grant('stick-read');
  try {
    const why = await ownLog(session, 'stick-read');
    if (why !== '') throw new Refused(why);
    const limit = readLimitMs(rows, where);
    const r = await session.readUntilQuiet('stick-read', `DATA:DATA? "${name}",${where}`, { quietMs: QUIET_MS[where], firstMs: FIRST_BYTE_MS, maxMs: limit, onBytes });
    if (!r.quiet) await session.drain(QUIET_MS[where], limit);
    return r;
  } finally {
    close();
  }
}
