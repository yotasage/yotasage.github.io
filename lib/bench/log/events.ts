// The events file of a session (D24, D42): everything that is not a reading. Plain text, UTF-8, lines end in LF.
//
//   # Instrument control events, format 1
//   # columns: time<TAB>source<TAB>kind<TAB>details
//   # clock pair: unix_ms=1765787400000 stamp_ms=1765787400000.250 local=2026-12-15T09:30:00.000+01:00
//   2026-12-15T09:30:00.000+01:00<TAB>session<TAB>start<TAB>session=s-…
//   2026-12-15T09:30:00.412+01:00<TAB>HMC8012:029970603<TAB>state<TAB>func=VOLT; range=40; rate=SLOW; …
//
// A line starting with `#` is a comment; the clock pair line (as lib/serial/logger/format.ts `clockLine`) is one,
// written at the start and every hour: it ties the PC's clock to the stamps the rows' times come from. Every other
// line has four fields split by a tab: the PC's local date and time with the UTC offset (ISO 8601, milliseconds),
// the source (`session`, or the instrument's key `<model>:<serial>`), the kind (one word from KINDS) and the
// details: `key=value` pairs joined by `; `, or free text for `note`, `error` and `fault`. A tab, CR or LF inside a
// field is written as a space, so a line is always one event.
//
// One file per run, and no event is lost between two (step G1): a file is closed when the last log stops, so it
// can be downloaded with its data files; the store's journal does not open a closed file again, so the next run
// gets a new one. Events that happen while no file is open are kept with their own times (at most PENDING_MAX)
// and written at the head of the next file, before its `start` line; after `start` the owner's `head` writes who
// is connected and in what state, so every file can be read without the one before it. `stop(true)` (leaving)
// writes kept events into a file of their own. BL524: kept events are also in the session folder's
// `pending-events.txt` (lib/bench/log/pending.ts, cut when they reach a file), and `adopt` makes a file of its own of
// one a dead session left.

import type { Clock } from '../clock';
import type { MeterEvent, MeterState } from '../drivers/hmc8012';
import type { SupplyEvent, SupplyState } from '../drivers/hmc8042';
import type { Instrument } from '../drivers/identify';
import type { CloseInfo } from '../transport/transport';
import { clockLine, isoLocal, localFields, type ClockPair } from '../../serial/logger/format';
import type { LogFile } from '../../serial/logger/sink';
import { eventsName } from './names';
import { parsePending } from './pending';
import type { BenchStore } from './store';

/** Every kind a line can have. */
export const KINDS = [
  'start', 'stop', 'connect', 'disconnect', 'state', 'settings', 'set', 'master', 'armed', 'mode', 'trip', 'selection',
  'outputs-off', 'output-live', 'gap', 'resume', 'panel-pause', 'panel-resume', 'power-cycle', 'file', 'file-closed',
  'error', 'fault', 'compound', 'probe', 'note', 'present', 'auto-start', 'console', 'nickname', 'stream-stop',
  // M1: a log's plan set (`rate=…; format=…; applies=now|next start`), a stop time set or taken away
  // (`at=<local ISO>` or `at=none`), and a run or instrument stopped at its time (`at=…; stopped=<keys>`).
  'plan', 'stop-after', 'scheduled-stop',
  // M4: a clock measured (`offset_s=…; unc_ms=…; why=connect|request`, or `failed=…`), and a set (`result=set|refused|
  // failed; before_s=…; after_s=…; unc_ms=…; date=…; time=…; late_ms=…; tries=…; errors=…; reason=…`).
  'clock', 'clock-set',
  // M5: the files on a meter, listed or read (`action=list|read; where=EXT|INT; …; result=…`).
  'stick',
  // BL525: the folder copy (K2), source `session`: `action=set|reconnected|cleared; name=<folder>` (`; before=<old>`
  // when another one replaced it), `action=refused|failed|copying; name=…` (`; error=…` on failed) when its state
  // changes, and `action=save; file=<name>; target=<name in the folder>` (`; session=<earlier session>` for a
  // recovered file) for each file saved or joined on request.
  'folder',
  // BL556: a receive error on a Web Serial port (worker/rxerrors.ts), source the instrument's key or `session` while
  // the port holds none: `error=<name>; count=<n>; port=<label>; message=<browser's text>`, and `; folded=yes` after
  // count on the line that counts the errors of that name folded in over the 10 s after the one before.
  'rx-error',
  // BL566a (D-S4): a meter on SENSOR showed SENSOR? (`invalid=yes; reading=<FETC?>; count=<CALC:AVER:COUN?>`) or no
  // longer does (`invalid=no; reading=…`, `reading=` empty when a settings change ended it): one line each.
  'sensor',
] as const;
export type EventKind = (typeof KINDS)[number];

export const SESSION = 'session';
const HOUR_MS = 3_600_000;
/** Events kept while no file is open; past it the oldest go, and the next file says how many. */
export const PENDING_MAX = 20_000;
const ENC = new TextEncoder();
const field = (s: string): string => s.replace(/[\t\r\n]+/g, ' ');
const yes = (b: boolean | null): string => (b === null ? '?' : b ? 'on' : 'off');
/** K1 (D65): `; name=<nickname>` on `connect` and `present` lines, nothing when it has none (a nickname holds no
 * `;`, tab or line break, so the pairs stay readable). */
const named = (name: string): string => (name === '' ? '' : `; name=${name}`);
const num = (v: number | null): string => (v === null || v !== v ? '?' : String(v));

/** The meter's state as `key=value` pairs. */
export function meterStateText(s: MeterState): string {
  // BL566a (D-S5): SENS adds its set-up (unit C, F or K).
  const sn = s.sensor ? `; sensor=${s.sensor.pt}; wires=${s.sensor.wires}; unit=${s.sensor.unit}` : '';
  return `func=${s.func}; conf=${s.conf}${sn}; range=${num(s.range)}; autoRange=${yes(s.autoRange)}; rate=${s.rate}; null=${yes(s.nullOn)}; nullValue=${num(s.nullValue)}; trigMode=${s.trigMode}; logging=${yes(s.logging)}; errors=${s.errors.length}`;
}

/** The supply's state as `key=value` pairs. */
export function supplyStateText(s: SupplyState): string {
  let out = `selected=${s.selected}; master=${yes(s.master)}; anyLive=${yes(s.anyLive)}`;
  for (let k = 0; k < s.channels.length; k++) {
    const c = s.channels[k];
    const p = `ch${k + 1}.`;
    out += `; ${p}setV=${num(c.setV)}; ${p}setI=${num(c.setI)}; ${p}armed=${yes(c.armed)}; ${p}mode=${c.mode}; ${p}cond=${c.cond}; ${p}ovp=${yes(c.ovp)}; ${p}opp=${yes(c.opp)}; ${p}fuse=${yes(c.fuse)}`;
  }
  return `${out}; errors=${s.errors.length}`;
}

export interface EventLogOptions {
  clock: Clock;
  /** Reads the PC's clock and the stamp clock together: `{ stamp: stamp(), wall: Date.now() }`. */
  pair: () => ClockPair;
  /** A clock pair line this often; default every hour. */
  everyMs?: number;
  /** Called by `start()` after the `start` line with the stamp of it: writes who is connected and their state. */
  head?: (t: number) => void;
}

export class EventLog {
  file: LogFile | null = null;
  /** Event lines written (comments not counted). */
  lines = 0;
  private readonly everyMs: number;
  /** Events kept while no file is open. */
  pending = 0;
  private kept: string[] = [];
  private keptAt = 0;
  private dropped = 0;
  private lastName = '';
  private sameName = 1;
  private cancel: (() => void) | null = null;

  constructor(
    private readonly store: BenchStore,
    private readonly options: EventLogOptions,
  ) {
    this.everyMs = options.everyMs ?? HOUR_MS;
  }

  /** Opens the session's events file, writes its head and the first clock pair, and starts the hourly one. */
  start(): void {
    if (this.file !== null) return;
    const t = this.options.clock.now();
    const file = (this.file = this.open(t));
    this.clockPair();
    const n = this.pending;
    if (n > 0 || this.dropped > 0) {
      this.raw(`# ${n} event${n === 1 ? '' : 's'} from before this file was opened (no log was running), with their own times:\n`);
      if (this.dropped > 0) this.line(t, SESSION, 'error', `${this.dropped} earlier events were not kept: more than ${PENDING_MAX} happened while no events file was open`);
      const kept = this.kept;
      // In pieces, so that a long list is not one string.
      file.records += n;
      this.lines += n;
      for (let at = this.keptAt; at < kept.length; at += 500) this.store.write(file, ENC.encode(kept.slice(at, Math.min(at + 500, kept.length)).join('')));
      this.kept = [];
      this.keptAt = 0;
      this.pending = 0;
      this.dropped = 0;
      // In the events file now: never in both (BL524).
      this.store.pending.clear();
    }
    this.line(t, SESSION, 'start', `session=${this.store.session}`);
    this.options.head?.(t);
    this.arm();
  }

  /** A new events file at stamp `t` with its two head lines. Two files started in the same second are told apart:
   * `…_093000.txt`, `…_093000-2.txt`. */
  private open(t: number): LogFile {
    const time = this.store.time;
    let name = eventsName(localFields(time.wall(t), time.zone));
    if (name === this.lastName) name = `${name.slice(0, -4)}-${++this.sameName}.txt`;
    else {
      this.lastName = name;
      this.sameName = 1;
    }
    const file = this.store.create(name, 'events', 'text', t);
    this.store.write(file, ENC.encode('# Instrument control events, format 1\n# columns: time\tsource\tkind\tdetails\n'));
    return file;
  }

  /** BL524: the `pending-events.txt` a dead session left (`text`) becomes an events file of its own, closed at once;
   * false when it holds no whole line. The lines keep their own times; no clock pair, start or stop line. */
  adopt(text: string, session: string): boolean {
    const { lines, dropped } = parsePending(text, PENDING_MAX);
    if (lines.length === 0 && dropped === 0) return false;
    const t = this.options.clock.now();
    const file = this.open(t);
    const n = lines.length;
    let head = `# ${n} event${n === 1 ? '' : 's'} kept by session ${field(session)} while no events file was open, recovered after it ended without writing them, with their own times:\n`;
    if (dropped > 0) head += `# ${dropped} earlier events of it were not kept: more than ${PENDING_MAX} happened while no events file was open\n`;
    this.store.write(file, ENC.encode(head));
    file.records += n;
    for (let at = 0; at < n; at += 500) this.store.write(file, ENC.encode(lines.slice(at, Math.min(at + 500, n)).join('')));
    this.store.close(file);
    return true;
  }

  /** Writes the last line, stops the hourly clock pair and closes the file. `flush`: events kept while no file
   * was open get a file of their own first (on leaving), so they are in storage and not only in memory. */
  stop(flush = false): void {
    if (this.file === null && flush && (this.pending > 0 || this.dropped > 0)) this.start();
    if (this.file === null) return;
    this.cancel?.();
    this.cancel = null;
    this.clockPair();
    this.line(this.options.clock.now(), SESSION, 'stop', `lines=${this.lines + 1}`);
    this.store.close(this.file);
    this.file = null;
  }

  private arm(): void {
    this.cancel = this.options.clock.timer(this.everyMs, () => {
      this.cancel = null;
      if (this.file === null) return;
      this.clockPair();
      this.arm();
    });
  }

  private raw(text: string): void {
    if (this.file !== null) this.store.write(this.file, ENC.encode(text));
  }

  /** A clock pair line now, with how far the rows' times are from the PC's clock (also written by itself at the start, every hour and at the stop). */
  clockPair(): void {
    const pair = this.options.pair();
    const time = this.store.time;
    const off = time.wall(pair.stamp) - pair.wall;
    this.raw(clockLine('text', pair, time.zone).replace(/\n$/, ` rows_off_ms=${(Math.round(off * 10) / 10 || 0).toFixed(1)}\n`));
  }

  /** One event at stamp `t`. While no file is open it is kept and written at the head of the next one. */
  line(t: number, source: string, kind: EventKind, details: string): void {
    const file = this.file;
    const time = this.store.time;
    const text = `${isoLocal(time.wall(t), time.zone)}\t${field(source)}\t${kind}\t${field(details)}\n`;
    if (file === null) {
      this.kept.push(text);
      const side = this.store.pending;
      side.append(text);
      if (this.pending === PENDING_MAX) {
        this.dropped++;
        // The oldest goes: the array is cut only now and then, so this stays cheap.
        if (++this.keptAt >= PENDING_MAX) {
          this.kept = this.kept.slice(this.keptAt);
          this.keptAt = 0;
        }
        // The side file is appended to; rewritten with the kept lines once it holds twice as many.
        if (side.lines >= 2 * PENDING_MAX) side.rewrite(this.kept, this.keptAt, this.dropped);
      } else this.pending++;
      return;
    }
    file.records++;
    this.lines++;
    this.store.write(file, ENC.encode(text));
  }

  /** The visitor's note. */
  note(text: string, t = this.options.clock.now()): void {
    this.line(t, SESSION, 'note', text);
  }

  /** An instrument answered `*IDN?` on a port (`label`: the port as the page names it). */
  connect(t: number, instrument: Instrument, label: string, name = ''): void {
    this.line(t, instrument.key, 'connect', `serial=${instrument.serial}; model=${instrument.model}; firmware=${instrument.firmware}; port=${label}${named(name)}; idn=${instrument.idn}`);
  }

  /** At the head of a file: an instrument that is connected already (`status` as the page shows it). Its `state`
   * line follows from the owner. */
  present(t: number, instrument: Instrument, label: string, status: string, logging: boolean, name = ''): void {
    this.line(t, instrument.key, 'present', `status=${status}; logging=${logging ? 'yes' : 'no'}; serial=${instrument.serial}; model=${instrument.model}; firmware=${instrument.firmware}; port=${label}${named(name)}; idn=${instrument.idn}`);
  }

  /** Its link ended: lost, closed, or frozen (the close did not return while its port is still there). `gone`
   * (X2): its port went away (unplugged), said as `port=gone`. */
  disconnect(t: number, source: string, info: CloseInfo, frozen = false, gone = false): void {
    this.line(t, source, 'disconnect', `lost=${info.lost ? 'yes' : 'no'}; frozen=${frozen ? 'yes' : 'no'}${gone ? '; port=gone' : ''}; message=${info.message}`);
  }

  /** A driver's fault, with the line that was asked when one was (X2) and what is known around it (D61). */
  private fault(source: string, e: { t: number; code: string; fatal: boolean; message: string; command?: string; note?: string }): void {
    const asked = e.command !== undefined && e.command !== '' ? `; command=${e.command}` : '';
    const note = e.note !== undefined && e.note !== '' ? `; note=${e.note}` : '';
    this.line(e.t, source, 'fault', `code=${e.code}; fatal=${e.fatal ? 'yes' : 'no'}${asked}${note}; message=${e.message}`);
  }

  private gap(t: number, source: string, open: boolean, reason: string): void {
    if (reason === 'panel') this.line(t, source, open ? 'panel-pause' : 'panel-resume', open ? 'readings paused for the front panel' : 'readings go on');
    else this.line(t, source, open ? 'gap' : 'resume', `reason=${reason}`);
  }

  private errors(t: number, source: string, errors: readonly string[]): void {
    for (const e of errors) this.line(t, source, 'error', e);
  }

  /** A meter driver's event. */
  meter(source: string, e: MeterEvent): void {
    switch (e.kind) {
      case 'state':
        // HOLD coming and going is said by its gap and resume lines.
        if (e.previous !== null && e.changed.length === 1 && e.changed[0] === 'held') break;
        if (e.previous === null) this.line(e.t, source, 'state', meterStateText(e.state));
        else this.line(e.t, source, 'settings', `changed=${e.changed.join(',')}; ${meterStateText(e.state)}`);
        this.errors(e.t, source, e.state.errors);
        break;
      case 'gap':
        this.gap(e.t, source, e.open, e.reason);
        break;
      case 'errors':
        this.errors(e.t, source, e.errors);
        break;
      case 'fault':
        this.fault(source, e);
        break;
      case 'sensor':
        this.line(e.t, source, 'sensor', `invalid=${e.invalid ? 'yes' : 'no'}; reading=${e.text}${e.count !== null ? `; count=${e.count}` : ''}`);
        break;
    }
  }

  /** A supply driver's event. `live` is left to SupplyLog, which writes `outputs-off` and `output-live` (D52). */
  supply(source: string, e: SupplyEvent): void {
    switch (e.kind) {
      case 'state':
        this.line(e.t, source, 'state', supplyStateText(e.state));
        this.errors(e.t, source, e.state.errors);
        break;
      case 'set':
        this.line(e.t, source, 'set', `channel=${e.channel}; what=${e.what}; from=${num(e.from)}; to=${num(e.to)}`);
        break;
      case 'master':
        this.line(e.t, source, 'master', `from=${yes(e.from)}; to=${yes(e.to)}`);
        break;
      case 'armed':
        this.line(e.t, source, 'armed', `channel=${e.channel}; from=${yes(e.from)}; to=${yes(e.to)}`);
        break;
      case 'mode':
        this.line(e.t, source, 'mode', `channel=${e.channel}; from=${e.from}; to=${e.to}`);
        break;
      case 'trip':
        this.line(e.t, source, 'trip', `channel=${e.channel}; what=${e.what}; tripped=${e.on ? 'yes' : 'no'}`);
        break;
      case 'selection':
        this.line(e.t, source, 'selection', `from=${e.from}; to=${e.to}`);
        break;
      case 'gap':
        this.gap(e.t, source, e.open, e.reason);
        break;
      case 'errors':
        this.errors(e.t, source, e.errors);
        break;
      case 'compound':
        this.line(e.t, source, 'compound', `combined=${yes(e.on)}`);
        break;
      case 'probe':
        this.line(e.t, source, 'probe', `command=${e.command}; reply=${e.reply === null ? 'none' : e.reply}; errors=${e.errors.join(' | ')}`);
        break;
      case 'fault':
        this.fault(source, e);
        break;
      case 'live':
        break;
    }
  }
}
