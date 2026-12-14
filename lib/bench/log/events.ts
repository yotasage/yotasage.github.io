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

import type { Clock } from '../clock';
import type { MeterEvent, MeterState } from '../drivers/hmc8012';
import type { SupplyEvent, SupplyState } from '../drivers/hmc8042';
import type { Instrument } from '../drivers/identify';
import type { CloseInfo } from '../transport/transport';
import { clockLine, isoLocal, localFields, type ClockPair } from '../../serial/logger/format';
import type { LogFile } from '../../serial/logger/sink';
import { eventsName } from './names';
import type { BenchStore } from './store';

/** Every kind a line can have. */
export const KINDS = [
  'start', 'stop', 'connect', 'disconnect', 'state', 'settings', 'set', 'master', 'armed', 'mode', 'trip', 'selection',
  'outputs-off', 'output-live', 'gap', 'resume', 'panel-pause', 'panel-resume', 'power-cycle', 'file', 'file-closed',
  'error', 'fault', 'compound', 'probe', 'note',
] as const;
export type EventKind = (typeof KINDS)[number];

export const SESSION = 'session';
const HOUR_MS = 3_600_000;
const ENC = new TextEncoder();
const field = (s: string): string => s.replace(/[\t\r\n]+/g, ' ');
const yes = (b: boolean | null): string => (b === null ? '?' : b ? 'on' : 'off');
const num = (v: number | null): string => (v === null || v !== v ? '?' : String(v));

/** The meter's state as `key=value` pairs. */
export function meterStateText(s: MeterState): string {
  return `func=${s.func}; conf=${s.conf}; range=${num(s.range)}; autoRange=${yes(s.autoRange)}; rate=${s.rate}; null=${yes(s.nullOn)}; nullValue=${num(s.nullValue)}; trigMode=${s.trigMode}; logging=${yes(s.logging)}; errors=${s.errors.length}`;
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
}

export class EventLog {
  file: LogFile | null = null;
  /** Event lines written (comments not counted). */
  lines = 0;
  private readonly everyMs: number;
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
    const time = this.store.time;
    const wall = t + time.offsetMs;
    this.file = this.store.create(eventsName(localFields(wall, time.zone)), 'events', 'text', t);
    this.raw('# Instrument control events, format 1\n# columns: time\tsource\tkind\tdetails\n');
    this.clockPair();
    this.line(t, SESSION, 'start', `session=${this.store.session}`);
    this.arm();
  }

  /** Writes the last line, stops the hourly clock pair and closes the file. */
  stop(): void {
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

  /** A clock pair line now (also written by itself at the start, every hour and at the stop). */
  clockPair(): void {
    this.raw(clockLine('text', this.options.pair(), this.store.time.zone));
  }

  /** One event at stamp `t`. Nothing is written before `start()` or after `stop()`. */
  line(t: number, source: string, kind: EventKind, details: string): void {
    const file = this.file;
    if (file === null) return;
    const time = this.store.time;
    file.records++;
    this.lines++;
    this.store.write(file, ENC.encode(`${isoLocal(t + time.offsetMs, time.zone)}\t${field(source)}\t${kind}\t${field(details)}\n`));
  }

  /** The visitor's note. */
  note(text: string, t = this.options.clock.now()): void {
    this.line(t, SESSION, 'note', text);
  }

  /** An instrument answered `*IDN?` on a port (`label`: the port as the page names it). */
  connect(t: number, instrument: Instrument, label: string): void {
    this.line(t, instrument.key, 'connect', `serial=${instrument.serial}; model=${instrument.model}; firmware=${instrument.firmware}; port=${label}; idn=${instrument.idn}`);
  }

  /** Its link ended: lost, closed, or frozen (the close did not return). */
  disconnect(t: number, source: string, info: CloseInfo, frozen = false): void {
    this.line(t, source, 'disconnect', `lost=${info.lost ? 'yes' : 'no'}; frozen=${frozen ? 'yes' : 'no'}; message=${info.message}`);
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
        this.line(e.t, source, 'fault', `code=${e.code}; fatal=${e.fatal ? 'yes' : 'no'}; message=${e.message}`);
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
        this.line(e.t, source, 'fault', `code=${e.code}; fatal=${e.fatal ? 'yes' : 'no'}; message=${e.message}`);
        break;
      case 'live':
        break;
    }
  }
}
