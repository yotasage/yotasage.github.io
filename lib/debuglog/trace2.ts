// The debug log's SCPI trace in log format 2 (G6, docs/debug-log/retention.md "Format 2"): the raw tuples of
// tuple.ts written as one line per exchange, with repeated replies folded. Framework-free; it writes nothing itself:
// every line goes to the `emit` callback (G6b hands it to the trace's recorder, which writes the time and the line).
//
// Lines, in the events line shape of format.ts (`time<TAB>source<TAB>kind<TAB>details`, source = the instrument's key):
//
//   reply    cmd=FETC?; ms=4.1; text=+1.23456E+00     a send and its reply; the send was at time − ms
//   timeout  cmd=FETC?; waited_ms=500.2               a send and no reply; the send was at time − waited_ms
//   send     cmd=CONF:VOLT:DC 10                      a send that no reply or timeout followed (a write)
//   same     n=37; max_ms=4.1
//            37 more exchanges of the key's last `reply` line, same command and same text, none slower than max_ms;
//            they came after the key's line before this one, the last one's reply at this line's time
//   same     n=30; max_ms=7.2; cmd=SYST:ERR?
//            30 more exchanges of the key's last `reply` line of that command, same text: a status question whose
//            answer did not change (below); they came after the key's line of that command before this one
//
// A `reply` or `timeout` with `send=above` had its send written as a `send` line already (held longer than holdMs).
// A `same` line refers to the key's last `reply` line; a `send` or `timeout` line of the key, and `reset()`, end that
// reference, so the next reply of the key is written in full. A `same` line's time is its last repeat's, so it can be
// a little earlier than the lines of other keys written just before it.
//
// The fold (per key, one open fold at a time) is written when the reply's text changes, the command changes, a reply
// is slow (ms ≥ slowMs), a timeout or a write comes, the fold is maxFoldMs old (checked at each repeat and by
// `tick`), and at `flush()` and `reset()`. What it loses: each repeat's own latency (kept: the most; every reply at
// slowMs or slower has a line of its own) and each repeat's own time (kept: the last's; they all fall after the key's
// line before, and `expand` spreads them evenly from there, as a steady poll is).
//
// Status questions (every query without a reading in it: FETC?, READ?, MEAS…?) are asked every second or two between the
// readings and hardly ever answer anything new. Each has a reference and a fold of its own (since 2026-12-29), so an
// unchanged answer writes nothing and does not end the readings' fold; its fold is written when the answer changes or
// is slow, at a timeout, a write, `flush()` and `reset()`, and once it is statusFoldMs old. A status answer written in
// full ends the readings' fold and reference as before, so a `same` line without `cmd` still means the key's last
// `reply` line. What this loses: where between the readings each unchanged status answer came.
//
// Everything else (every command, every reply's text, their order per key and command, every slow reply and every timeout with
// their times and latencies) comes back from `expand` as format 1 wrote it: times to the millisecond, latencies to
// 0.1 ms, commands and replies clipped to 512 characters with tabs and line ends as spaces.

import { detailsText, field } from './format';
import { clip } from './probes/types';
import type { TraceTuple } from './tuple';

export type Trace2Kind = 'reply' | 'timeout' | 'send' | 'same';

/** Receives each format-2 line: the time (`DebugClock` ms), the source (the key), the kind and the details text. */
export type Trace2Emit = (t: number, key: string, kind: Trace2Kind, details: string) => void;

export interface Trace2Options {
  /** Fold repeated replies (default true); false writes every exchange in full, one line each. */
  fold?: boolean;
  /** A reply this slow or slower is written in full and ends the fold (default 60 ms). */
  slowMs?: number;
  /** A fold is written once its first repeat is this old (default 5000 ms). */
  maxFoldMs?: number;
  /** The same for a status question's fold (default 60 000 ms). */
  statusFoldMs?: number;
  /** `tick` writes a send held this long without its reply as a `send` line (default 10 000 ms). */
  holdMs?: number;
}

/** The limits of format 1's lines (`KeyTap` in lib/bench/worker/debugprobes.ts). */
export const CMD_MAX = 512;
export const TEXT_MAX = 512;

const ms1 = (ms: number): number => Math.round(ms * 10) / 10;

/** The commands whose replies are readings, also in a line of several (a supply's `INST:NSEL 1;MEAS:VOLT?;…`); every
 * other query is a status question. */
const READING = /(?:^|;):?(?:FETC|READ|MEAS)/i;
/** Status questions with a reference, per key; past it the one asked first is dropped (a console can send anything). */
const STATUS_MAX = 32;

/** A status question's last answer in full, and its open fold. */
interface StatusFold {
  text: string;
  n: number;
  tFirst: number;
  tLast: number;
  maxMs: number;
}

interface KeyState {
  /** A send not yet answered (held until its reply, timeout or the key's next send). */
  pendCmd: string | null;
  pendT: number;
  pendWritten: boolean;
  /** The last reply written in full (the fold's reference); `hasBase` false after a send, timeout or reset. */
  hasBase: boolean;
  baseCmd: string;
  baseText: string;
  /** The open fold: n repeats, the first's and the last's reply time, the most latency. */
  n: number;
  tFirst: number;
  tLast: number;
  maxMs: number;
  /** The status questions' references and folds, by command. */
  status: Map<string, StatusFold>;
}

export class Trace2Writer {
  private readonly keys = new Map<string, KeyState>();
  private readonly fold: boolean;
  private readonly slowMs: number;
  private readonly maxFoldMs: number;
  private readonly statusFoldMs: number;
  private readonly holdMs: number;
  /** Counts for the notes and the chip: tuples taken, lines written, repeats folded. */
  readonly counts = { tuples: 0, lines: 0, folded: 0 };

  constructor(
    private readonly emit: Trace2Emit,
    opts: Trace2Options = {},
  ) {
    this.fold = opts.fold ?? true;
    this.slowMs = opts.slowMs ?? 60;
    this.maxFoldMs = opts.maxFoldMs ?? 5000;
    this.statusFoldMs = opts.statusFoldMs ?? 60_000;
    this.holdMs = opts.holdMs ?? 10_000;
  }

  /** One tuple, in the order the taps saw them. */
  add(u: TraceTuple): void {
    this.counts.tuples++;
    let s = this.keys.get(u.key);
    if (s === undefined) {
      s = { pendCmd: null, pendT: 0, pendWritten: false, hasBase: false, baseCmd: '', baseText: '', n: 0, tFirst: 0, tLast: 0, maxMs: 0, status: new Map() };
      this.keys.set(u.key, s);
    }
    if (u.kind === 'reply') {
      let above = false;
      if (s.pendCmd !== null) {
        if (s.pendCmd === u.cmd) above = s.pendWritten;
        else this.writeSend(u.key, s);
        s.pendCmd = null;
      }
      const ms = u.ms;
      if (this.fold && !above && s.hasBase && ms < this.slowMs && u.cmd === s.baseCmd && u.text === s.baseText) {
        if (s.n > 0 && u.t - s.tFirst >= this.maxFoldMs) this.writeFold(u.key, s);
        if (s.n === 0) {
          s.tFirst = u.t;
          s.maxMs = ms;
        } else if (ms > s.maxMs) s.maxMs = ms;
        s.n++;
        s.tLast = u.t;
        this.counts.folded++;
        return;
      }
      // The readings' command is known by the reference already but for a status question or a change.
      const status = this.fold && u.cmd !== s.baseCmd && !READING.test(u.cmd);
      if (status) {
        const f = s.status.get(u.cmd);
        if (f !== undefined) {
          if (!above && ms < this.slowMs && u.text === f.text) {
            if (f.n > 0 && u.t - f.tFirst >= this.statusFoldMs) this.writeStatus(u.key, u.cmd, f);
            if (f.n === 0) {
              f.tFirst = u.t;
              f.maxMs = ms;
            } else if (ms > f.maxMs) f.maxMs = ms;
            f.n++;
            f.tLast = u.t;
            this.counts.folded++;
            return;
          }
          if (f.n > 0) this.writeStatus(u.key, u.cmd, f);
          f.text = u.text;
        } else {
          if (s.status.size >= STATUS_MAX) {
            const [cmd, old] = s.status.entries().next().value as [string, StatusFold];
            if (old.n > 0) this.writeStatus(u.key, cmd, old);
            s.status.delete(cmd);
          }
          s.status.set(u.cmd, { text: u.text, n: 0, tFirst: 0, tLast: 0, maxMs: 0 });
        }
      }
      if (s.n > 0) this.writeFold(u.key, s);
      this.out(u.t, u.key, 'reply', detailsText(above ? { cmd: clip(u.cmd, CMD_MAX), ms: ms1(ms), text: clip(u.text, TEXT_MAX), send: 'above' } : { cmd: clip(u.cmd, CMD_MAX), ms: ms1(ms), text: clip(u.text, TEXT_MAX) }));
      s.hasBase = !status;
      s.baseCmd = status ? '' : u.cmd;
      s.baseText = status ? '' : u.text;
      return;
    }
    if (u.kind === 'send') {
      // Held until its answer; an unanswered send before it was a write.
      if (s.pendCmd !== null) this.writeSend(u.key, s);
      s.pendCmd = u.cmd;
      s.pendT = u.t;
      s.pendWritten = false;
      return;
    }
    // timeout
    this.endFolds(u.key, s);
    let above = false;
    if (s.pendCmd !== null) {
      if (s.pendCmd === u.cmd) above = s.pendWritten;
      else this.writeSend(u.key, s);
      s.pendCmd = null;
    }
    const d: Record<string, string | number> = { cmd: clip(u.cmd, CMD_MAX), waited_ms: ms1(u.ms) };
    if (above) d.send = 'above';
    this.out(u.t, u.key, 'timeout', detailsText(d));
  }

  /** Writes folds whose first repeat is maxFoldMs old and sends held holdMs without an answer (call every few s). */
  tick(now: number): void {
    for (const [key, s] of this.keys) {
      if (s.n > 0 && now - s.tFirst >= this.maxFoldMs) this.writeFold(key, s);
      for (const [cmd, f] of s.status) if (f.n > 0 && now - f.tFirst >= this.statusFoldMs) this.writeStatus(key, cmd, f);
      if (s.pendCmd !== null && !s.pendWritten && now - s.pendT >= this.holdMs) {
        this.endFolds(key, s);
        this.out(s.pendT, key, 'send', detailsText({ cmd: clip(s.pendCmd, CMD_MAX) }));
        s.pendWritten = true;
      }
    }
  }

  /** At a new file part: writes every open fold and forgets the references, so each key's next reply is written in
   * full and a part never starts with a `same` line it cannot place. Held sends stay held (they are in flight). */
  reset(): void {
    for (const [key, s] of this.keys) this.endFolds(key, s);
  }

  /** At the end (close, stop): every open fold and every held send is written. */
  flush(): void {
    for (const [key, s] of this.keys) {
      this.endFolds(key, s);
      if (s.pendCmd !== null) {
        if (!s.pendWritten) this.out(s.pendT, key, 'send', detailsText({ cmd: clip(s.pendCmd, CMD_MAX) }));
        s.pendCmd = null;
      }
    }
  }

  /** Forgets a key (an instrument removed); call `flush` first to keep what it holds. */
  drop(key: string): void {
    this.keys.delete(key);
  }

  /** The held send as a write: the fold before it first, and the next reply in full. */
  private writeSend(key: string, s: KeyState): void {
    if (!s.pendWritten && s.pendCmd !== null) {
      this.endFolds(key, s);
      this.out(s.pendT, key, 'send', detailsText({ cmd: clip(s.pendCmd, CMD_MAX) }));
    }
    s.pendCmd = null;
  }

  /** Writes the key's open folds and forgets every reference: its next replies are written in full. */
  private endFolds(key: string, s: KeyState): void {
    if (s.n > 0) this.writeFold(key, s);
    s.hasBase = false;
    for (const [cmd, f] of s.status) if (f.n > 0) this.writeStatus(key, cmd, f);
    s.status.clear();
  }

  private writeStatus(key: string, cmd: string, f: StatusFold): void {
    this.out(f.tLast, key, 'same', `n=${f.n}; max_ms=${ms1(f.maxMs)}; ${detailsText({ cmd: clip(cmd, CMD_MAX) })}`);
    f.n = 0;
  }

  private writeFold(key: string, s: KeyState): void {
    this.out(s.tLast, key, 'same', `n=${s.n}; max_ms=${ms1(s.maxMs)}`);
    s.n = 0;
  }

  private out(t: number, key: string, kind: Trace2Kind, details: string): void {
    this.counts.lines++;
    this.emit(t, field(key), kind, details);
  }
}

// --- the reader ----------------------------------------------------------------------------------------------------

/** A tuple as `expand` gives it back. The exchanges of a `same` line are `folded`: their times are spread evenly
 * after the key's line before, a reply's `ms` is NaN (not kept) and `maxMs` the fold's most, and each send is put
 * `maxMs` before its reply. */
export interface ExpandedTuple extends TraceTuple {
  folded?: true;
  maxMs?: number;
}

export interface Trace2Read {
  tuples: ExpandedTuple[];
  /** `same` lines with no reply line of their key before them (a file part that starts mid-fold): skipped. */
  unplaced: number;
  /** Lines that are not format-2 trace lines (other kinds, comments excepted): skipped. */
  other: number;
}

/** The `key=value; …` pairs of a details text, with format.ts's quoting undone. */
export function parseDetails(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  const n = s.length;
  while (i < n) {
    const eq = s.indexOf('=', i);
    if (eq < 0) break;
    const k = s.slice(i, eq);
    let j = eq + 1;
    let v = '';
    if (s.charCodeAt(j) === 34) {
      j++;
      while (j < n) {
        const c = s.charCodeAt(j);
        if (c === 92 && j + 1 < n) {
          v += s[j + 1];
          j += 2;
        } else if (c === 34) {
          j++;
          break;
        } else {
          v += s[j];
          j++;
        }
      }
      const semi = s.indexOf('; ', j);
      i = semi < 0 ? n : semi + 2;
    } else {
      const semi = s.indexOf('; ', j);
      const end = semi < 0 ? n : semi;
      v = s.slice(j, end);
      i = semi < 0 ? n : semi + 2;
    }
    out[k] = v;
  }
  return out;
}

const num = (v: string | undefined): number => (v === undefined || v === '?' ? NaN : Number(v));

/** A `same` line's n exchanges, spread evenly after `from`, the last reply at `to`. */
function spread(out: ExpandedTuple[], key: string, cmd: string, text: string, from: number, to: number, n: number, maxMs: number): void {
  for (let i = 1; i <= n; i++) {
    const t = from + ((to - from) * i) / n;
    out.push({ t: t - maxMs, key, kind: 'send', cmd, text: '', ms: NaN, folded: true });
    out.push({ t, key, kind: 'reply', cmd, text, ms: NaN, folded: true, maxMs });
  }
}

/** Format-2 trace lines back into tuples, in the file's order (each `same` line as its n exchanges). `timeOf` reads a
 * line's time (default `Date.parse`, the PC's time in ms; give the debug clock's offset to get `DebugClock` ms). */
export function expand(text: string | readonly string[], timeOf: (s: string) => number = Date.parse): Trace2Read {
  const lines = typeof text === 'string' ? text.split('\n') : text;
  const tuples: ExpandedTuple[] = [];
  const base = new Map<string, { cmd: string; text: string } | null>();
  const prevT = new Map<string, number>();
  // Per key, each command's last reply line in full: its text, and the time of its last line (a `same` line's too).
  const byCmd = new Map<string, Map<string, { text: string; t: number }>>();
  let unplaced = 0;
  let other = 0;
  for (const raw of lines) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line === '' || line.charCodeAt(0) === 35) continue;
    const a = line.indexOf('\t');
    const b = line.indexOf('\t', a + 1);
    const c = line.indexOf('\t', b + 1);
    if (a < 0 || b < 0 || c < 0) {
      other++;
      continue;
    }
    const t = timeOf(line.slice(0, a));
    const key = line.slice(a + 1, b);
    const kind = line.slice(b + 1, c);
    const d = parseDetails(line.slice(c + 1));
    if (kind === 'same' && d.cmd !== undefined) {
      const r = byCmd.get(key)?.get(d.cmd);
      if (r === undefined) {
        unplaced++;
        continue;
      }
      spread(tuples, key, d.cmd, r.text, r.t, t, num(d.n), num(d.max_ms));
      r.t = t;
      continue;
    }
    const before = prevT.get(key);
    if (kind === 'reply' || kind === 'timeout' || kind === 'send' || kind === 'same') prevT.set(key, t);
    if (kind === 'reply') {
      const ms = num(d.ms);
      const cmd = d.cmd ?? '';
      const txt = d.text ?? '';
      if (d.send !== 'above') tuples.push({ t: t - ms, key, kind: 'send', cmd, text: '', ms: NaN });
      tuples.push({ t, key, kind: 'reply', cmd, text: txt, ms });
      base.set(key, { cmd, text: txt });
      let m = byCmd.get(key);
      if (m === undefined) byCmd.set(key, (m = new Map()));
      m.set(cmd, { text: txt, t });
    } else if (kind === 'timeout') {
      const ms = num(d.waited_ms);
      const cmd = d.cmd ?? '';
      if (d.send !== 'above') tuples.push({ t: t - ms, key, kind: 'send', cmd, text: '', ms: NaN });
      tuples.push({ t, key, kind: 'timeout', cmd, text: '', ms });
      base.set(key, null);
      byCmd.delete(key);
    } else if (kind === 'send') {
      tuples.push({ t, key, kind: 'send', cmd: d.cmd ?? '', text: '', ms: NaN });
      base.set(key, null);
      byCmd.delete(key);
    } else if (kind === 'same') {
      const r = base.get(key);
      if (r === undefined || r === null || before === undefined) {
        unplaced++;
        continue;
      }
      spread(tuples, key, r.cmd, r.text, before, t, num(d.n), num(d.max_ms));
    } else {
      other++;
    }
  }
  return { tuples, unplaced, other };
}
