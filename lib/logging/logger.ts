// The logger engine (D6): a LoggerSet holds a port's (or several ports') loggers in the worker and feeds them S2's
// line batches and, for raw loggers, the bytes as they came. Each line is decoded once per batch for every logger
// (one TextDecoder call per store block), then each logger runs its own loop: due times (start, stop, rotation),
// start and stop patterns, the rule, captures, throttling, and the record in its format, collected as one string
// per batch and encoded once into a shared buffer for the sink. A logger whose work takes too long is paused with a
// reason (D45, D720: over `batchLimit` ms in a batch twice in a row, or over `shareLimit` of the line clock's time over
// a second or more)
// and the stream and the other loggers go on.

import { capturesOf, createCaptures, type Capture, type CaptureSpec } from './capture';
import type { DeviceTimeRule } from './deviceTime';
import {
  clockLine, CsvWriter, EOL, jsonValue, LOCAL_ZONE, TimeWriter, type ClockPair, type LogFormat, type TimeKind, type TimeZone,
} from './format';
import { Gate, NOT_LINE, WITH_LINE, GO_ON, type StartSpec, type StopSpec } from './gate';
import { CLEAR, NOTE, SENT } from './lineFlags';
import { PcClock, readTick } from './pcclock';
import { fileName, Rotation, type RotateSpec } from './rotate';
import { Rule, type RuleSpec } from './rule';
import type { CloseReason, LogFile, LogSink } from './sink';
import type { LineSource } from './source';
import { parseTemplate } from './template';
import { Throttle, throttleActive, type ThrottleSpec } from './throttle';

export interface LoggerSpec {
  name: string;
  format: LogFormat;
  /** Include and exclude steps, and the sources listened to. */
  rule?: RuleSpec;
  /**
   * The captures (U2a, R19, D360): a line matching any of them makes a row; the columns are theirs in order, a name two
   * share being one column. A spec written before U2a holds a single `capture`, read as a list of one (`capturesOf`).
   */
  captures?: readonly CaptureSpec[];
  /** D362: a column the line gives no value (its capture did not match, or its group was empty) keeps its last value
   * instead of staying empty; default off. */
  keepLast?: boolean;
  /**
   * CSV and JSON columns in order: `time`, `deviceTime`, `source`, `line` or a capture column. Default: time, the
   * source when the rule names several, then the captures (or the line when there are none).
   */
  columns?: readonly string[];
  /**
   * V1b (D504, D542): a text logger's row from a template (template.ts: `{time}  T1 = {temp} °C`) instead of the whole
   * line; `{name}` is a capture column or `time`, `port`, `line`, `deviceTime`. Only for the text format.
   */
  template?: string;
  /**
   * V1b (D505, D543): `all`: a row only when the line gives every capture column (a non-empty value from this line;
   * "Keep the last value" does not count). Absent: any of them, as before.
   */
  when?: 'all';
  throttle?: ThrottleSpec;
  /** Default: now. */
  start?: StartSpec;
  /** Default: by hand. */
  stop?: StopSpec;
  rotate?: RotateSpec;
  /** D9; default iso. */
  time?: TimeKind;
  /** Sent lines (and for raw, sent bytes) are logged; default: yes for text and raw, no for CSV and JSON (D6). */
  sent?: boolean;
  /** D8's clock pair line at the top of each file (never in raw files); default true. */
  clockLine?: boolean;
  /** CSV delimiter, default `,`; the formula guard (D40), default on. */
  delimiter?: string;
  guard?: boolean;
  /** False: a watch, whose captures only feed the values (D6). */
  save?: boolean;
  /**
   * D28 (S5c2, D152): the lines already in the source's store are logged first, from its oldest line, then the new ones
   * (Record's "include the lines already shown"); fed in slices of HISTORY_SLICE lines per batch of new lines. Not for
   * raw loggers (the store keeps lines, not the bytes as they came).
   */
  history?: boolean;
}

/** A spec as written before U2a (D360): its single `capture` is read as a list of one. The engine takes both forms. */
export type LegacyLoggerSpec = LoggerSpec & { capture?: CaptureSpec };

/**
 * Lines of the store a `history` logger takes per batch until it has caught up (D152); a slice also ends, without a
 * pause, once it has used HISTORY_SHARE of D45's batch limit (D265), so a busy machine slows the catch-up instead of
 * pausing the logger as too slow.
 */
export const HISTORY_SLICE = 8192;
export const HISTORY_SHARE = 0.5;

/** The shortest stretch of the line clock the share check judges (ms). */
export const SHARE_WINDOW = 1000;

export type LoggerState = 'stopped' | 'armed' | 'running' | 'paused';

export type PauseReason =
  | { kind: 'batch'; ms: number; lines: number; limit: number }
  | { kind: 'share'; ms: number; span: number; limit: number }
  /** S4b, D45: held when the worker was restarted after it stopped answering for `ms` (a regex may have run away). */
  | { kind: 'restart'; ms: number };

/** A batch of lines handed to each logger: lines [from, from + count) of `store`. */
export interface LineBatch {
  store: LineSource;
  source: string;
  from: number;
  count: number;
  texts: string[];
  times: Float64Array;
  flags: Uint16Array;
}

interface Env {
  sink: LogSink;
  zone: TimeZone;
  clock: () => ClockPair;
  /** The lines' times: the PC's clock, followed; one for every logger of the set. */
  time: PcClock;
  /** No logger of the set runs. */
  idle: () => boolean;
  cpu: () => number;
  batchLimit: number;
}

const ARMED = 1;
const RUNNING = 2;
const PAUSED = 3;
const STOPPED = 0;
const STATES: readonly LoggerState[] = ['stopped', 'armed', 'running', 'paused'];

const COL_TIME = -1;
const COL_DEV = -2;
const COL_SOURCE = -3;
const COL_LINE = -4;
/** A column named in the spec that the values learnt from the first line lack: always empty (BL847). */
const COL_NONE = -5;
const HEADER: Readonly<Record<string, string>> = { time: 'time', deviceTime: 'device_time', source: 'source', line: 'line' };
const SPECIAL: Readonly<Record<string, number>> = { time: COL_TIME, deviceTime: COL_DEV, source: COL_SOURCE, line: COL_LINE };

const encoder = new TextEncoder();
let scratch = new Uint8Array(1 << 16);
// eslint-disable-next-line no-control-regex
const ASCII = /^[\x00-\x7f]*$/;

function utf8Length(s: string): number {
  if (ASCII.test(s)) return s.length;
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n++;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

function seconds(v: number): string {
  return v === v ? String(Math.round(v * 1000) / 1000) : '';
}

export class Logger {
  readonly format: LogFormat;
  readonly rule: Rule;
  readonly capture: Capture | null;
  readonly gate: Gate;
  readonly saves: boolean;
  /** Latest captured values (also of lines held back by throttling) for the values strip; NaN time: none yet. */
  valueTime = NaN;
  valueTexts: string[] = [];
  valueNums: number[] = [];
  /** BL624 (D728): each column's newest text that was not empty, and its time (NaN: none yet): the reading of a
   * value the newest record did not give (another capture's line came after it). */
  lastTexts: string[] = [];
  lastTimes: number[] = [];
  file: LogFile | null = null;
  pause: PauseReason | null = null;
  // counters
  lines = 0;
  records = 0;
  unmatched = 0;
  bytes = 0;
  files = 0;
  cpu = 0;
  /** Internal (D152): the next store line a `history` logger takes before new ones, or -1 once it has caught up. */
  backlog = -1;
  /** Internal: the line-clock window of the share check. */
  windowStart = NaN;
  windowCpu = 0;
  /**
   * Internal (D720): the batch before this one passed the batch limit once. The clock is wall time, so one batch over
   * the limit may be the computer's doing; the second in a row is the rule's.
   */
  strike = false;

  private st = STOPPED;
  private due = Infinity;
  private pair: ClockPair = { stamp: 0, wall: 0 };
  private startWall = 0;
  private readonly throttle: Throttle | null;
  private readonly rot: Rotation;
  private readonly tw: TimeWriter;
  private readonly csv: CsvWriter;
  private readonly sent: boolean;
  private readonly clockLine: boolean;
  private readonly eol: string;
  /** V1b: the "all of them" rule (D543). */
  private readonly all: boolean;
  /** V1b: a text template's texts around its parts (`tplLit[k]` before part k, one more at the end), and each part's
   * capture column or special column (D542); null: the whole line. */
  private readonly tplLit: string[] | null = null;
  private readonly tplCols: Int32Array | null = null;
  private cols: Int32Array | null = null;
  private colKeys: string[] = [];
  private headerDue = false;
  private out = '';
  private outBytes = 0;
  private lastBase = '';
  private seq = 0;
  private fileIndex = 0;

  constructor(
    readonly spec: LoggerSpec,
    readonly id: number,
    private readonly env: Env,
  ) {
    this.format = spec.format;
    this.rule = new Rule(spec.rule);
    this.all = spec.when === 'all';
    this.capture = spec.format !== 'raw' ? createCaptures(capturesOf(spec), spec.keepLast === true && !this.all) : null;
    this.throttle = throttleActive(spec.throttle) ? new Throttle(spec.throttle as ThrottleSpec, this.capture) : null;
    this.gate = new Gate(spec.start ?? { kind: 'now' }, spec.stop ?? { kind: 'manual' });
    this.rot = new Rotation(spec.rotate ?? {}, env.zone);
    this.tw = new TimeWriter(spec.time ?? 'iso', env.zone);
    this.csv = new CsvWriter(spec.delimiter ?? ',', spec.guard !== false);
    this.sent = spec.sent ?? (spec.format === 'text' || spec.format === 'raw');
    this.clockLine = spec.clockLine !== false && spec.format !== 'raw';
    this.eol = EOL[spec.format];
    this.saves = spec.save !== false;
    if (this.capture === null || this.capture.columns.length > 0) this.resolveColumns();
    if (spec.history && spec.format !== 'raw') this.backlog = 0;
    if (spec.format === 'text' && spec.template !== undefined) {
      const t = parseTemplate(spec.template);
      if (!t.parts) throw new SyntaxError(t.error);
      const capNames = this.capture ? this.capture.columns.map((c) => c.name) : [];
      const lit = [''];
      const cols: number[] = [];
      for (const p of t.parts) {
        if (typeof p === 'string') {
          lit[lit.length - 1] += p;
          continue;
        }
        const k = capNames.indexOf(p.name);
        const special = p.name === 'port' ? COL_SOURCE : Object.hasOwn(SPECIAL, p.name) ? SPECIAL[p.name] : 0;
        if (k < 0 && special === 0) throw new SyntaxError(`There is no value “${p.name}” for the template.`);
        cols.push(k >= 0 ? k : special);
        lit.push('');
      }
      this.tplLit = lit;
      this.tplCols = Int32Array.from(cols);
    }
  }

  get state(): LoggerState {
    return STATES[this.st];
  }

  /** Line-clock time of the next start, stop or rotation (Infinity: none). */
  get nextDue(): number {
    return this.due;
  }

  /** Columns of CSV and JSON (header names). */
  get columnNames(): string[] {
    return this.colKeys.slice();
  }

  /** `late`: the values' names came with a line. A name they lack is then an empty column, as a throw amid a batch would
   * take its lines from the loggers after this one too. */
  private resolveColumns(late = false): void {
    const capNames = this.capture ? this.capture.columns.map((c) => c.name) : [];
    const sources = this.spec.rule?.sources;
    const names = this.spec.columns && this.spec.columns.length > 0
      ? [...this.spec.columns]
      : ['time', ...(sources && sources.length > 1 ? ['source'] : []), ...(this.capture ? capNames : ['line'])];
    this.cols = Int32Array.from(names, (n) => {
      const k = capNames.indexOf(n);
      if (k >= 0) return k;
      if (n in SPECIAL) return SPECIAL[n];
      if (late) return COL_NONE;
      throw new SyntaxError(`There is no column “${n}”.`);
    });
    this.colKeys = names.map((n) => {
      const k = capNames.indexOf(n);
      if (k < 0) return HEADER[n] ?? n;
      const unit = (this.capture as Capture).columns[k].unit;
      return unit && this.format === 'csv' ? `${n} [${unit}]` : n;
    });
  }

  private wallOf(t: number): number {
    return this.env.time.wall(t);
  }

  /** The times on the clock that lie ahead (start, stop, rotation), by the clock as it is now. */
  retime(): void {
    if (this.st === STOPPED) return;
    this.gate.retime(this.env.time.stampOf);
    this.rot.retime(this.env.time.stampOf);
    this.setDue();
  }

  private setDue(): void {
    this.due = this.st === ARMED ? this.gate.startDue : this.st >= RUNNING ? Math.min(this.gate.stopDue, this.rot.dueStamp) : Infinity;
  }

  /** Arm the logger by its start rule (it may start at once). */
  arm(): void {
    if (this.st !== STOPPED) return;
    this.pair = this.env.clock();
    if (this.env.idle()) this.env.time.restart();
    this.st = ARMED;
    this.pause = null;
    if (this.gate.arm(this.pair.stamp, this.env.time.stampOf)) this.begin(this.pair.stamp);
    else this.setDue();
  }

  /** Start by hand now (from stopped or armed). */
  startNow(): void {
    if (this.st === RUNNING || this.st === PAUSED) return;
    this.pair = this.env.clock();
    if (this.env.idle()) this.env.time.restart();
    this.begin(this.pair.stamp);
  }

  /** Stop by hand now; `reason` is the file's close reason (`move`: going on on another port, D364). */
  stopNow(reason: CloseReason = 'stop'): void {
    this.end(reason);
  }

  /** Go on after a pause. */
  resume(): void {
    if (this.st !== PAUSED) return;
    this.st = RUNNING;
    this.pause = null;
    this.windowStart = NaN;
    this.windowCpu = 0;
    this.strike = false;
  }

  /** Pause with a reason (the set's time checks). */
  hold(reason: PauseReason): void {
    if (this.st !== RUNNING) return;
    this.st = PAUSED;
    this.pause = reason;
  }

  private begin(stamp: number): void {
    this.st = RUNNING;
    this.throttle?.reset();
    this.gate.begin(stamp, this.env.time.stampOf);
    this.startWall = this.wallOf(stamp);
    if (this.saves) this.openFile(stamp, this.startWall);
    this.setDue();
  }

  private end(reason: CloseReason = 'stop'): void {
    if (this.st === STOPPED) return;
    if (this.file) this.closeFile(reason);
    this.st = STOPPED;
    this.setDue();
  }

  private openFile(stamp: number, wall: number): void {
    const env = this.env;
    this.pair = env.clock();
    let name = fileName(this.spec.name, wall, env.zone, this.format);
    if (name === this.lastBase) name = fileName(this.spec.name, wall, env.zone, this.format, ++this.seq);
    else {
      this.lastBase = name;
      this.seq = 0;
    }
    const file: LogFile = {
      logger: this.spec.name, loggerId: this.id, name, format: this.format, index: this.fileIndex++,
      pair: this.pair, stamp, wall, bytes: 0, records: 0,
    };
    this.file = file;
    this.files++;
    env.sink.open(file);
    this.rot.plan(stamp, wall, env.time.stampOf);
    let head = this.clockLine ? clockLine(this.format, this.pair, env.zone) : '';
    this.headerDue = this.format === 'csv';
    if (this.headerDue && this.cols !== null) {
      head += this.csv.header(this.colKeys) + this.eol;
      this.headerDue = false;
    }
    if (head !== '') this.append(head);
  }

  private closeFile(reason: CloseReason): void {
    this.flush();
    const f = this.file as LogFile;
    this.file = null;
    this.env.sink.close(f, reason);
  }

  private rotate(stamp: number, wall: number): void {
    this.closeFile('rotate');
    this.openFile(stamp, wall);
    this.setDue();
  }

  private append(s: string): void {
    this.out += s;
    if (this.rot.bySize) this.outBytes += utf8Length(s);
  }

  /** Hands what was collected to the sink (once per batch). */
  flush(): void {
    if (this.out === '' || this.file === null) return;
    const s = this.out;
    this.out = '';
    this.outBytes = 0;
    if (scratch.length < s.length * 3) scratch = new Uint8Array(Math.max(scratch.length * 2, s.length * 3));
    const n = encoder.encodeInto(s, scratch).written;
    this.env.sink.write(this.file, scratch.subarray(0, n));
    this.file.bytes += n;
    this.bytes += n;
  }

  /** Due starts, stops and rotations up to line-clock time `t`. */
  advance(t: number): void {
    for (let k = 0; k < 64 && this.due <= t; k++) {
      if (this.st === ARMED) this.begin(this.gate.startDue);
      else if (this.gate.stopDue <= this.rot.dueStamp) this.end();
      else this.rotate(this.rot.dueStamp, this.rot.dueWall);
    }
  }

  /**
   * A batch of lines; stops early (not paused) after a line that ends past `yieldAt` (D265, the history's slices), or
   * paused by D45's batch check as D720 has it: the CPU clock passing `deadline` is a strike, after which the batch
   * gets the batch limit once more, and the logger is held when the clock passes the limit again (in this batch, or
   * in the next when the strike is this batch's last word), or at once when it is past `hard`, where the share check
   * agrees. Returns the lines it went through.
   */
  process(b: LineBatch, deadline: number, yieldAt = Infinity, hard = Infinity): number {
    const { texts, times, flags } = b;
    const raw = this.format === 'raw';
    const gate = this.gate;
    const cpu = this.env.cpu;
    let struck = this.strike;
    this.strike = false;
    for (let i = 0; i < b.count; i++) {
      const t = times[i];
      if (t >= this.due) this.advance(t);
      const st = this.st;
      if (st === STOPPED) {
        if (this.due === Infinity) return b.count;
        continue;
      }
      if (st === PAUSED) continue;
      const f = flags[i];
      if (f & (CLEAR | NOTE | SENT)) {
        if (f & CLEAR) continue;
        if (f & NOTE) {
          if (st === RUNNING && this.format === 'text' && this.saves) this.note(texts[i], t);
          continue;
        }
        if (!this.sent) continue;
      }
      const text = texts[i];
      if (st === ARMED) {
        const r = gate.startLine(text);
        if (r === GO_ON) continue;
        this.begin(t);
        if (r === NOT_LINE) continue;
      }
      this.lines++;
      let last = false;
      if (gate.hasStopPattern) {
        const r = gate.stopLine(text);
        if (r === NOT_LINE) {
          this.end();
          continue;
        }
        last = r === WITH_LINE;
      }
      if ((raw ? true : this.take(b, i, text, t, f)) && gate.recorded()) last = true;
      if (last) this.end();
      const c = cpu();
      if (c > deadline) {
        if (struck || c > hard) {
          this.hold({ kind: 'batch', ms: 0, lines: i + 1, limit: this.env.batchLimit });
          return b.count;
        }
        struck = this.strike = true;
        deadline = c + this.env.batchLimit;
      }
      if (c > yieldAt) return i + 1;
    }
    return b.count;
  }

  private note(text: string, t: number): void {
    const wall = this.wallOf(t);
    const time = this.tw.write(wall, wall - this.startWall);
    this.append(`${time === '' ? '' : `${time} `}# ${text}${this.eol}`);
  }

  /** Rule, captures, throttle and the record; true when a record was made. */
  private take(b: LineBatch, i: number, text: string, t: number, f: number): boolean {
    if (!this.rule.every && !this.rule.test(text)) return false;
    const cap = this.capture;
    if (cap !== null) {
      if (!cap.exec(text)) {
        this.unmatched++;
        return false;
      }
      if (cap.devTime === cap.devTime) b.store.setDeviceTime(b.from + i, cap.devTime);
      const n = cap.texts.length;
      if (this.valueTexts.length !== n) {
        this.valueTexts = new Array<string>(n);
        this.valueNums = new Array<number>(n);
        this.lastTexts = new Array<string>(n).fill('');
        this.lastTimes = new Array<number>(n).fill(NaN);
      }
      for (let k = 0; k < n; k++) {
        const tx = cap.texts[k];
        this.valueTexts[k] = tx;
        this.valueNums[k] = cap.nums[k];
        if (tx !== '') {
          this.lastTexts[k] = tx;
          this.lastTimes[k] = t;
        }
      }
      this.valueTime = t;
      if (this.all) {
        const tx = cap.texts;
        for (let k = 0; k < n; k++) if (tx[k] === '') return false;
      }
    }
    if (this.throttle !== null && !this.throttle.pass(t, text)) return false;
    this.records++;
    if (!this.saves) return true;
    let row = this.row(b, i, text, t, f);
    if (this.rot.bySize) {
      const file = this.file as LogFile;
      const add = utf8Length(row);
      if (this.rot.full(file.bytes + this.outBytes, file.records, add)) {
        this.rotate(t, this.wallOf(t));
        row = this.row(b, i, text, t, f);
      }
    }
    this.append(row);
    (this.file as LogFile).records++;
    return true;
  }

  private row(b: LineBatch, i: number, text: string, t: number, f: number): string {
    const wall = this.wallOf(t);
    const time = this.tw.write(wall, wall - this.startWall);
    if (this.format === 'text') {
      if (this.tplLit === null) return `${time === '' ? '' : `${time} `}${f & SENT ? '→ ' : ''}${text}${this.eol}`;
      return this.fill(b, i, text, time);
    }
    if (this.cols === null) this.resolveColumns(true);
    const cols = this.cols as Int32Array;
    const cap = this.capture;
    let head = '';
    if (this.headerDue) {
      head = this.csv.header(this.colKeys) + this.eol;
      this.headerDue = false;
    }
    if (this.format === 'csv') {
      const d = this.csv.delimiter;
      let s = '';
      for (let k = 0; k < cols.length; k++) {
        const c = cols[k];
        if (k > 0) s += d;
        if (c >= 0) {
          const v = (cap as Capture).texts[c];
          s += (cap as Capture).nums[c] === (cap as Capture).nums[c] ? v : this.csv.field(v);
        } else if (c === COL_TIME) s += time;
        else if (c === COL_DEV) s += seconds(this.devTime(b, i));
        else if (c === COL_SOURCE) s += this.csv.field(b.source);
        else if (c === COL_LINE) s += this.csv.field(text);
      }
      return head + s + this.eol;
    }
    let s = '{';
    const keys = this.colKeys;
    for (let k = 0; k < cols.length; k++) {
      const c = cols[k];
      if (k > 0) s += ',';
      s += JSON.stringify(keys[k]) + ':';
      if (c >= 0) {
        const capc = cap as Capture;
        s += jsonValue(capc.texts[c], capc.nums[c], capc.columns[c].type !== 'text');
      } else if (c === COL_TIME) s += this.tw.kind === 'since' || this.tw.kind === 'unix' ? time || 'null' : time === '' ? 'null' : `"${time}"`;
      else if (c === COL_DEV) s += seconds(this.devTime(b, i)) || 'null';
      else if (c === COL_SOURCE) s += JSON.stringify(b.source);
      else s += c === COL_LINE ? JSON.stringify(text) : 'null';
    }
    if (f & SENT) s += ',"sent":true';
    return `${head}${s}}${this.eol}`;
  }

  /** A template's row (D542): its texts and, between them, each part's value ('' for one the line did not give). */
  private fill(b: LineBatch, i: number, text: string, time: string): string {
    const lit = this.tplLit as string[];
    const cols = this.tplCols as Int32Array;
    const cap = this.capture;
    let s = lit[0];
    for (let k = 0; k < cols.length; k++) {
      const c = cols[k];
      if (c >= 0) s += (cap as Capture).texts[c];
      else if (c === COL_TIME) s += time;
      else if (c === COL_DEV) s += seconds(this.devTime(b, i));
      else if (c === COL_SOURCE) s += b.source;
      else s += text;
      s += lit[k + 1];
    }
    return s + this.eol;
  }

  private devTime(b: LineBatch, i: number): number {
    const c = this.capture;
    return c !== null && c.devTime === c.devTime ? c.devTime : b.store.deviceTime(b.from + i);
  }

  /** Raw bytes as they came (raw loggers). */
  chunk(bytes: Uint8Array, t: number, sent: boolean): void {
    if (t >= this.due) this.advance(t);
    if (this.st !== RUNNING || !this.saves || (sent && !this.sent)) return;
    let file = this.file as LogFile;
    if (this.rot.full(file.bytes, file.records, bytes.length)) {
      this.rotate(t, this.wallOf(t));
      file = this.file as LogFile;
    }
    this.records++;
    file.records++;
    this.env.sink.write(file, bytes);
    file.bytes += bytes.length;
    this.bytes += bytes.length;
  }
}

export interface LoggerSetOptions {
  sink: LogSink;
  /** Default: the browser's zone. */
  zone?: TimeZone;
  /** D8's clock pair now; default `timeOrigin + performance.now()` and `Date.now()`. */
  clock?: () => ClockPair;
  /** The CPU-time clock of the time checks (ms); default `performance.now`. */
  cpu?: () => number;
  /** D45: ms one logger may spend on one batch; default 50. Passing it twice in a row holds the logger (D720). */
  batchLimit?: number;
  /** D45: share of the line clock's time one logger may use, over a second or more; default 0.25. */
  shareLimit?: number;
}

const defaultClock = (): ClockPair => readTick(() => performance.timeOrigin + performance.now());
/** The loggers' times ahead are looked at again after this long (ms of lines or ticks). */
const RETIME_MS = 10_000;

export class LoggerSet {
  readonly loggers: Logger[] = [];
  private readonly env: Env;
  private readonly shareLimit: number;
  private nextId = 0;
  private retimed = -Infinity;
  private readonly devRules = new Map<string, DeviceTimeRule>();
  private readonly names = new Map<string, string>();
  private times = new Float64Array(1024);
  private flags = new Uint16Array(1024);

  constructor(options: LoggerSetOptions) {
    const clock = options.clock ?? defaultClock;
    this.env = {
      sink: options.sink,
      zone: options.zone ?? LOCAL_ZONE,
      clock,
      time: new PcClock(clock),
      idle: () => this.loggers.every((l) => l.state === 'stopped' || l.state === 'armed'),
      cpu: options.cpu ?? (() => performance.now()),
      batchLimit: options.batchLimit ?? 50,
    };
    this.shareLimit = options.shareLimit ?? 0.25;
  }

  /** A new logger (armed unless its start is by hand); throws a SyntaxError for a bad regex or column. */
  add(spec: LegacyLoggerSpec): Logger {
    const lg = new Logger(spec, this.nextId++, this.env);
    this.loggers.push(lg);
    if (lg.gate.start.kind !== 'manual') lg.arm();
    return lg;
  }

  remove(lg: Logger, reason: CloseReason = 'stop'): void {
    lg.stopNow(reason);
    const i = this.loggers.indexOf(lg);
    if (i >= 0) this.loggers.splice(i, 1);
  }

  /** W2 (R37, D660): the port name a source's rows write (`{port}`, the `source` column); null writes its id. */
  sourceName(source: string, name: string | null): void {
    if (name) this.names.set(source, name);
    else this.names.delete(source);
  }

  /** A source's device-time rule (D8; the device's `deviceTime`); null removes it. */
  deviceTime(source: string, rule: DeviceTimeRule | null): void {
    if (rule) this.devRules.set(source, rule);
    else this.devRules.delete(source);
  }

  /** New lines [from, to) of a source's store; call after each push, before the next. */
  lines(store: LineSource, from: number, to: number, source = ''): void {
    from = Math.max(from, store.first);
    to = Math.min(to, store.end);
    const count = to - from;
    if (count <= 0) return;
    const dev = this.devRules.get(source);
    const batch = this.batch(store, from, to, source, dev);
    const last = batch.times[count - 1];
    this.follow(last);
    for (const lg of this.loggers) {
      if (!lg.rule.takesSource(source) || (lg.state === 'stopped' && lg.nextDue === Infinity)) continue;
      if (lg.backlog >= 0) {
        this.catchUp(lg, store, to, source);
        continue;
      }
      this.run(lg, batch, batch.times[0], last);
    }
  }

  /** Lines [from, to) decoded once (one TextDecoder call per store block) with their times and flags. */
  private batch(store: LineSource, from: number, to: number, source: string, dev?: DeviceTimeRule): LineBatch {
    const count = to - from;
    const texts = count === 1 ? [store.text(from)] : store.textRange(from, to).split('\n');
    if (this.times.length < count) {
      this.times = new Float64Array(count * 2);
      this.flags = new Uint16Array(count * 2);
    }
    const times = this.times;
    const flags = this.flags;
    for (let i = 0; i < count; i++) {
      times[i] = store.time(from + i);
      flags[i] = store.flags(from + i);
    }
    if (dev) {
      for (let i = 0; i < count; i++) {
        const v = dev.read(texts[i]);
        if (v === v) store.setDeviceTime(from + i, v);
      }
    }
    return { store, source: this.names.get(source) ?? source, from, count, texts, times, flags };
  }

  /**
   * One logger over one batch, with D45's checks; `last` is the line time of the batch's end, NaN to take it from the
   * lines gone through (a history slice that ended early, D265). Returns the lines gone through.
   */
  private run(lg: Logger, batch: LineBatch, first: number, last: number, yieldAt = Infinity): number {
    const cpu = this.env.cpu;
    const before = lg.pause;
    const t0 = cpu();
    // `hard`: the CPU time at which this logger has used its share of the shortest window the share check judges.
    const n = lg.process(batch, t0 + this.env.batchLimit, t0 + yieldAt, t0 + this.shareLimit * SHARE_WINDOW - lg.windowCpu);
    // D45 times the rule, not the sink: one slow storage write (S4b measured single OPFS writes of 100–220 ms)
    // must not pause a logger whose rule is cheap.
    const spent = cpu() - t0;
    lg.flush();
    lg.cpu += spent;
    if (lg.pause !== before && lg.pause?.kind === 'batch') lg.pause.ms = spent;
    else this.share(lg, spent, first, last === last ? last : batch.times[Math.max(0, n - 1)]);
    return n;
  }

  /**
   * D152: a `history` logger takes the store's lines from where it is, at most HISTORY_SLICE, up to `to`; D265: the
   * slice ends early, without a pause, once it has used HISTORY_SHARE of the batch limit, and the next batch goes on.
   */
  private catchUp(lg: Logger, store: LineSource, to: number, source: string): void {
    const a = Math.max(lg.backlog, store.first);
    const b = Math.min(to, a + HISTORY_SLICE);
    if (b <= a) {
      lg.backlog = -1;
      return;
    }
    // Its own arrays: the shared ones hold this call's new lines for the loggers after it.
    const keep = [this.times, this.flags] as const;
    this.times = new Float64Array(b - a);
    this.flags = new Uint16Array(b - a);
    const batch = this.batch(store, a, b, source);
    const n = this.run(lg, batch, batch.times[0], NaN, this.env.batchLimit * HISTORY_SHARE);
    [this.times, this.flags] = keep;
    lg.backlog = a + n >= to ? -1 : a + n;
  }

  private share(lg: Logger, spent: number, first: number, last: number): void {
    if (lg.state !== 'running') return;
    if (!(lg.windowStart === lg.windowStart)) lg.windowStart = first;
    lg.windowCpu += spent;
    const span = last - lg.windowStart;
    if (span < SHARE_WINDOW) return;
    if (lg.windowCpu > this.shareLimit * span) lg.hold({ kind: 'share', ms: lg.windowCpu, span, limit: this.shareLimit });
    lg.windowStart = last;
    lg.windowCpu = 0;
  }

  /** Bytes as they came, before decoding (raw loggers); `sent` for bytes the page sent. */
  bytes(chunk: Uint8Array, t: number, source = '', sent = false): void {
    this.follow(t);
    for (const lg of this.loggers) if (lg.format === 'raw' && lg.rule.takesSource(source)) lg.chunk(chunk, t, sent);
  }

  /** Now and then, the times on the clock that lie ahead by the PC's clock as it is now. */
  private follow(t: number): void {
    if (Math.abs(t - this.retimed) < RETIME_MS) return;
    this.retimed = t;
    for (const lg of this.loggers) lg.retime();
  }

  /** Due starts, stops and rotations without lines (call at `nextDue()`, from a timer). */
  tick(stamp: number): void {
    this.follow(stamp);
    for (const lg of this.loggers) {
      lg.advance(stamp);
      lg.flush();
    }
  }

  nextDue(): number {
    let d = Infinity;
    for (const lg of this.loggers) d = Math.min(d, lg.nextDue);
    return d;
  }

  stopAll(): void {
    for (const lg of this.loggers) lg.stopNow();
  }
}
