// M5: the simulated HMC8012's USB stick and internal memory (hmc8012.md "Logging and files", rules 0–2, "Timing").
// Files in the meter's own log format (the title, `"Date:"`, the settings as `#` lines, `"Actual Count:"` padded,
// the column line, rows ending in `hh:mm:ss:mmm`, CR LF), made on first use so a bench that never reads them costs
// nothing. As measured:
//
// - `DATA:LIST? EXT` answers `"A2.CSV","A0.CSV"` after 0.1–0.35 s (`"No Logging Files found"` when empty);
//   `DATA:LIST? INT` sometimes after more than 4 s; `DATA:LIST?` without an argument never answers.
// - `DATA:POIN? "<name>",EXT|INT` answers the rows (9–48 ms).
// - `DATA:DATA? "<name>",EXT|INT` answers the file as plain text with no length and no terminator of its own, at
//   30 kB/s from the stick whatever the link, an internal 400-row log (18 kB) in 1.22 s.
// - A line that comes while a reply is on its way cuts it short and leaves `-410,"Query INTERRUPTED"` (rule 1).
// - A name it does not hold: `-256,"File name not found"`, no reply. The third `DATA:DEL` on one memory since power-on
//   makes that memory's file access stuck (`-257,"File name error"`, rule 0); the files stay whole. The tool never
//   sends `DATA:DEL`: the simulator does it, so a test that let one through would see the damage.
// - While the meter's own log runs, a file query gets no reply at all (a guess from the HMC8042, hmc8042.md rule 12:
//   not measured on the HMC8012; the tool never asks then).

import type { Clock } from '../clock';

export type Memory = 'EXT' | 'INT';

/** A file the simulated meter holds: its text is made from `rows` on first use, or given. */
export interface SimFileSpec {
  name: string;
  where: Memory;
  rows?: number;
  /** Functions logged: 1 (`DCV[V]`, the owner's logs, 24 bytes a row) or 3 (`DCV[V];DCI[A];P[W]`, 44 bytes). */
  functions?: 1 | 3;
  /** Local date and start time of the log (`2026-12-11`, `15:29:57`). */
  date?: string;
  start?: string;
  /** Ms between rows. Default 200. */
  intervalMs?: number;
  /** The whole text, instead of one made from `rows`. */
  text?: string;
}

export interface SimFilesOptions {
  /** Bytes a second `DATA:DATA?` sends. Default EXT 30 600 (30.1–31.1 kB/s measured), INT 15 000 (18 kB in 1.22 s). */
  rate?: Partial<Record<Memory, number>>;
  /** Time to the first byte of `DATA:DATA?`, ms. Default EXT 120, INT 30. */
  firstMs?: Partial<Record<Memory, number>>;
  /** Time to the reply of `DATA:LIST?`, ms. Default EXT 200, INT 4 500. */
  listMs?: Partial<Record<Memory, number>>;
  /** Time to the reply of `DATA:POIN?`, ms. Default 20. */
  poinMs?: number;
  /** A chunk of `DATA:DATA?` every this many ms. Default 20. */
  chunkMs?: number;
}

/** What the meter around the files is: its error queue, its own log, and the link's way back. */
export interface FilesOwner {
  readonly errors: string[];
  readonly logging: boolean;
  readonly emit: ((text: string) => void) | null;
}

const p2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);
const p3 = (n: number): string => (n < 10 ? `00${n}` : n < 100 ? `0${n}` : `${n}`);

/** A log in the meter's own format, as `DATA:DATA?` answers it (hmc8012.md: the sample of 2026-12-11). */
export function meterLogText(o: { rows: number; functions?: 1 | 3; date?: string; start?: string; intervalMs?: number; seed?: number }): string {
  const fns = o.functions ?? 1;
  const date = o.date ?? '2026-12-11';
  const start = o.start ?? '15:29:57';
  const every = o.intervalMs ?? 200;
  const [h, m, s] = start.split(':').map(Number);
  const t0 = ((h * 60 + m) * 60 + s) * 1000 + 6;
  const tod = (ms: number): string => {
    const d = ((ms % 86_400_000) + 86_400_000) % 86_400_000;
    const sec = Math.floor(d / 1000);
    return `${p2(Math.floor(sec / 3600))}:${p2(Math.floor(sec / 60) % 60)}:${p2(sec % 60)}`;
  };
  const stamp = (ms: number): string => `${tod(ms)}:${p3(((ms % 1000) + 1000) % 1000)}`;
  const n = o.rows;
  const lines: string[] = [
    '"Rohde&Schwarz HMC8012 -Log-File"',
    `"Date:"; ${date}`,
    `"Start Time:"; ${start}`,
    `"Stop Time:"; ${tod(t0 + Math.max(0, n - 1) * every)}`,
    '',
    '"Measurement Settings:"',
    '#ADC Rate;Fast',
    '#AC Filter;------',
    '#Input Imp.;10M',
    '',
    '"Logging Settings:"',
    '#Mode;Count',
    `#Logging Interval[s];${(every / 1000).toFixed(3)}`,
    `#Specified Logging Count;${n}`,
    '#Specified Logging Time[s];------',
    '',
    `"Actual Count:";${String(n).padEnd(14)};`,
    '',
    fns === 1 ? '"DCV[V];Flag;Timestamp";' : '"DCV[V];DCI[A];P[W];Flag;Timestamp";',
  ];
  const seed = o.seed ?? 1;
  for (let k = 0; k < n; k++) {
    // A staircase of 0.1 V steps with a little noise: the shape the INL & DNL analyser reads.
    const v = 0.1 * (Math.floor(k / 25) % 100) + 1e-5 * Math.sin(k * 12.9898 + seed);
    const ms = t0 + k * every;
    if (fns === 1) lines.push(`${v.toFixed(6)};;${stamp(ms)}`);
    else {
      const i = -7e-6 + 1e-7 * Math.cos(k + seed);
      lines.push(`${v.toFixed(6)};${i.toFixed(7)};${(v * i).toFixed(6)};;${stamp(ms)}`);
    }
  }
  return lines.join('\r\n') + '\r\n';
}

/** The simulated bench's meters (M5): sizes as the owner's own (a day's log of 126 000 readings is 3 MB, hmc8012.md
 * "Timing"), a 300 kB and a small one on the first meter's stick, a 400-row internal log of three functions
 * (18 kB, as measured), and a 100 kB file on the second meter's stick. */
export const SIM_FILES: [SimFileSpec[], SimFileSpec[]] = [
  [
    { name: 'A0.CSV', where: 'EXT', rows: 126_000, date: '2026-12-11', start: '09:12:40', intervalMs: 686 },
    { name: 'A1.CSV', where: 'EXT', rows: 12_500, date: '2026-12-12', start: '10:01:05' },
    { name: 'A2.CSV', where: 'EXT', rows: 400, date: '2026-12-14', start: '15:29:57' },
    { name: 'BT0001.CSV', where: 'INT', rows: 400, functions: 3, date: '2026-12-11', start: '15:29:57', intervalMs: 33 },
  ],
  [{ name: 'B0.CSV', where: 'EXT', rows: 4_200, date: '2026-12-11', start: '09:12:41' }],
];

interface Held {
  spec: SimFileSpec;
  text: string | null;
}

export class SimMeterFiles {
  /** Every `DATA:DEL` it was sent, per memory (the third makes that memory stuck). */
  readonly deletes: Record<Memory, number> = { EXT: 0, INT: 0 };
  readonly stuck: Record<Memory, boolean> = { EXT: false, INT: false };
  /** Each `DATA:DATA?` reply cut short by a line sent during it: the bytes it had sent. */
  readonly cuts: number[] = [];
  private readonly held = new Map<string, Held>();
  private readonly rate: Record<Memory, number>;
  private readonly first: Record<Memory, number>;
  private readonly listMs: Record<Memory, number>;
  private readonly poinMs: number;
  private readonly chunkMs: number;
  /** A reply on its way: its cancel and the bytes sent so far. */
  private sending: { cancel: () => void; sent: () => number } | null = null;

  constructor(
    private readonly clock: Clock,
    private readonly owner: FilesOwner,
    files: readonly SimFileSpec[] = [],
    o: SimFilesOptions = {},
  ) {
    this.rate = { EXT: 30_600, INT: 15_000, ...o.rate };
    this.first = { EXT: 120, INT: 30, ...o.firstMs };
    this.listMs = { EXT: 200, INT: 4_500, ...o.listMs };
    this.poinMs = o.poinMs ?? 20;
    this.chunkMs = o.chunkMs ?? 20;
    for (const f of files) this.add(f);
  }

  /** Puts a file on the stick or in internal memory (replacing one of the same name). */
  add(spec: SimFileSpec): void {
    this.held.set(`${spec.where}:${spec.name.toUpperCase()}`, { spec, text: spec.text ?? null });
  }

  /** The names in one memory, newest first as the meter lists them (the order they were added, reversed). */
  names(where: Memory): string[] {
    const out: string[] = [];
    for (const h of this.held.values()) if (h.spec.where === where) out.push(h.spec.name.toUpperCase());
    return out.reverse();
  }

  /** The bytes of a file exactly as `DATA:DATA?` sends them (a test's truth). */
  text(where: Memory, name: string): string {
    const h = this.held.get(`${where}:${name.toUpperCase()}`);
    if (h === undefined) throw new Error(`no ${name} in ${where}`);
    if (h.text === null) {
      const s = h.spec;
      h.text = meterLogText({ rows: s.rows ?? 0, functions: s.functions, date: s.date, start: s.start, intervalMs: s.intervalMs, seed: s.name.length });
    }
    return h.text;
  }

  rows(where: Memory, name: string): number {
    const h = this.held.get(`${where}:${name.toUpperCase()}`)!;
    if (h.spec.rows !== undefined && h.spec.text === undefined) return h.spec.rows;
    const m = /"Actual Count:";\s*(\d+)/.exec(this.text(where, name));
    return m === null ? 0 : Number(m[1]);
  }

  /** Off and on again: the stuck state ends (rule 0); a reply on its way is gone. */
  powerCycle(): void {
    if (this.sending !== null) this.sending.cancel();
    this.sending = null;
    this.deletes.EXT = this.deletes.INT = 0;
    this.stuck.EXT = this.stuck.INT = false;
  }

  /** A reply is on its way. */
  get busy(): boolean {
    return this.sending !== null;
  }

  /** A line came while a reply was on its way: the reply stops where it is and `-410` is queued (rule 1). */
  interrupt(): void {
    const s = this.sending;
    if (s === null) return;
    this.sending = null;
    s.cancel();
    this.cuts.push(s.sent());
    this.owner.errors.push('-410,"Query INTERRUPTED"');
  }

  /** A `DATA:` part (upper case, no leading colon): the reply now, `null` for none (or one sent later), `undefined`
   * when it is not a file command. */
  command(p: string): string | null | undefined {
    if (p === 'DATA:LIST?') return null; // never answered (hmc8012.md): it hangs the queue until its timeout
    let m = /^DATA:(LIST\?|POIN\?|DATA\?|DEL)\s+(.*)$/.exec(p);
    if (m === null) return undefined;
    const verb = m[1];
    const args = m[2].trim();
    if (this.owner.logging) return null; // a guess (see the head of this file): no reply while its own log runs
    if (verb === 'LIST?') {
      if (args !== 'EXT' && args !== 'INT') return this.fail('-224,"Illegal parameter value"');
      const where = args as Memory;
      const names = this.stuck[where] ? [] : this.names(where);
      if (this.stuck[where]) this.owner.errors.push('-257,"File name error"');
      this.later(this.listMs[where], names.length === 0 ? '"No Logging Files found"\n' : names.map((n) => `"${n}"`).join(',') + '\n');
      return null;
    }
    m = /^"([^"]*)"\s*,\s*(EXT|INT)$/.exec(args);
    if (m === null) return this.fail('-109,"Missing parameter"');
    const name = m[1].toUpperCase();
    const where = m[2] as Memory;
    if (this.stuck[where]) return this.fail('-257,"File name error"');
    const key = `${where}:${name}`;
    if (!this.held.has(key)) return this.fail('-256,"File name not found"');
    switch (verb) {
      case 'POIN?':
        this.later(this.poinMs, `${this.rows(where, name)}\n`);
        return null;
      case 'DATA?':
        this.stream(this.text(where, name), this.first[where], this.rate[where]);
        return null;
      default:
        // DATA:DEL: what the tool never sends (rule 0).
        this.held.delete(key);
        if (++this.deletes[where] >= 3) this.stuck[where] = true;
        return null;
    }
  }

  private fail(entry: string): null {
    this.owner.errors.push(entry);
    return null;
  }

  /** A short reply after `ms`, cut short like any other by a line that comes before it. */
  private later(ms: number, text: string): void {
    let sent = 0;
    const cancel = this.clock.timer(ms, () => {
      this.sending = null;
      sent = text.length;
      this.owner.emit?.(text);
    });
    this.sending = { cancel, sent: () => sent };
  }

  /** The file at `rate` bytes a second in chunks every `chunkMs`, the first after `firstMs`; no terminator. */
  private stream(text: string, firstMs: number, rate: number): void {
    const t0 = this.clock.now() + firstMs;
    const per = Math.max(1, Math.round((rate * this.chunkMs) / 1000));
    let at = 0;
    let cancel: () => void = () => {};
    const step = (): void => {
      const end = Math.min(text.length, at + per);
      const chunk = text.slice(at, end);
      at = end;
      if (at >= text.length) this.sending = null;
      else cancel = this.clock.timer(t0 + (at / rate) * 1000 - this.clock.now(), step);
      this.owner.emit?.(chunk);
    };
    cancel = this.clock.timer(firstMs, step);
    this.sending = { cancel: () => cancel(), sent: () => at };
  }
}
