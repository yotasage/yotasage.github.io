// The diagnostic history of each instrument (step X2, the owner's W1 and W4 after R1): a bounded ring of entries
// from its first connect in the worker's life, whether or not anything is logged, with counts per kind that are
// never reset (not by Start all, not by a lost link), and an acknowledge mark so the page can say "new since you
// last looked". Framework-free; core.ts feeds it from the drivers' events and its own link changes.
//
// The ring keeps the newest `DIAG_MAX` (2 000) entries per instrument. In R1's 25 quiet minutes an instrument made
// fewer than ten; one in trouble makes at most about three a poll cycle before its link is closed and tried again
// every 5 s (a fault, a missed answer, an error-queue entry, then lost and back), so 2 000 hold the last hour of a
// bad hour and days of a good one. An entry is about 200 bytes: four instruments keep at most about 1.6 MB, and the
// page's whole fetch stays one message of that size.

import type { MeterEvent } from '../drivers/hmc8012';
import type { SupplyEvent } from '../drivers/hmc8042';
import type { DiagEntry, DiagInstrument, DiagKind, DiagnosticsReply, DiagSummary } from './protocol';

export const DIAG_MAX = 2000;

export const DIAG_KINDS: readonly DiagKind[] = [
  'connect', 'back', 'state', 'settings', 'missed', 'fault', 'hold', 'holdEnd', 'errorQueue', 'trip', 'panel', 'panelEnd', 'lost', 'notAnswering', 'frozen', 'portGone', 'disconnect', 'console', 'rxError',
];

const WARNINGS: ReadonlySet<DiagKind> = new Set<DiagKind>(['missed', 'fault', 'errorQueue', 'trip', 'lost', 'notAnswering', 'frozen', 'rxError']);

export function isWarning(kind: DiagKind): boolean {
  return WARNINGS.has(kind);
}

/** An entry before it is numbered: `t` on the stamp clock (the core makes it Unix ms). */
export interface DiagNote {
  t: number;
  kind: DiagKind;
  message: string;
  raw?: string;
  command?: string | null;
  /** BL556: how many happenings the entry stands for in `counts` (folded receive errors); 1 when absent. */
  count?: number;
}

/** The fault codes of the session (scpi/session.ts `ScpiErrorCode`) in the site's words. */
function faultText(code: string, fatal: boolean): string {
  const then = fatal ? ' Readings stopped; the link is closed and tried again.' : '';
  switch (code) {
    case 'timeout':
      return `No answer in time.${then}`;
    case 'late':
      return `The page was held up (a paused tab or a busy computer): nothing was read meanwhile, and those readings are written with the value before.${then}`;
    case 'notAnswering':
      return `It stopped answering, also to the question for its error queue.${then}`;
    case 'writeTimeout':
      return `A question could not be sent: the USB write did not finish.${then}`;
    case 'closed':
    case 'lost':
      return `The link ended during a question.${then}`;
    case 'refused':
      return `A command was refused by the tool's own list of allowed commands.${then}`;
    default:
      return `An answer could not be read.${then}`;
  }
}

function common(t: number, kind: 'errors' | 'fault' | 'gap', e: { errors?: readonly string[]; code?: string; message?: string; fatal?: boolean; command?: string; note?: string; open?: boolean; reason?: string }): DiagNote[] {
  if (kind === 'errors') return (e.errors ?? []).map((raw) => ({ t, kind: 'errorQueue', message: "An entry in the instrument's error queue.", raw }));
  if (kind === 'fault') {
    const code = e.code ?? 'reply';
    // D61: a timeout soon after the meter's own logging started or stopped is a missed answer like any other, the fact
    // noted ("It came 1.2 s after the meter's own logging started.").
    const note = e.note !== undefined && e.note !== '' ? ` It ${e.note}.` : '';
    // R3: a held-up page (`late`, seen by a meter's polling) is missed answers too.
    return [{ t, kind: (code === 'timeout' || code === 'late') && !e.fatal ? 'missed' : 'fault', message: faultText(code, e.fatal === true) + note, raw: e.message ?? '', command: e.command ?? null }];
  }
  switch (e.reason) {
    case 'panel':
      return [e.open ? { t, kind: 'panel', message: 'Reading paused (Pause reading): nothing is read until it is resumed.' } : { t, kind: 'panelEnd', message: 'Reading resumed.' }];
    case 'hold':
      return [e.open ? { t, kind: 'hold', message: 'HOLD on the instrument: its reading stands still, no rows are kept.' } : { t, kind: 'holdEnd', message: 'HOLD released: readings go on.' }];
    default:
      return []; // a fault's or a stop's gap: the fault or the link change says it
  }
}

/** A meter driver's event as diagnostic entries (none for most). */
export function meterNotes(e: MeterEvent): DiagNote[] {
  switch (e.kind) {
    case 'state': {
      const errors = common(e.t, 'errors', { errors: e.state.errors });
      if (e.previous === null) return [{ t: e.t, kind: 'state', message: 'State read.', raw: e.state.settingsKey }, ...errors];
      const changed = e.changed.filter((c) => c !== 'held');
      if (changed.length === 0) return errors; // HOLD alone: its gap says it
      return [{ t: e.t, kind: 'settings', message: `Changed: ${changed.join(', ')}.`, raw: e.state.settingsKey }, ...errors];
    }
    case 'gap':
      return common(e.t, 'gap', e);
    case 'errors':
      return common(e.t, 'errors', e);
    case 'fault':
      return common(e.t, 'fault', e);
    case 'sensor':
      // BL566a (D-S4): a warning when it starts, a note when it ends (no kind of their own yet).
      if (!e.invalid) return [{ t: e.t, kind: 'settings', message: 'SENSOR? ended: the meter gives valid readings again.', raw: e.text }];
      return [{
        t: e.t, kind: 'fault', command: 'CALC:AVER:COUN?', raw: `FETC? ${e.text}; CALC:AVER:COUN? ${e.count ?? ''}`,
        message: 'SENSOR? on the meter: no valid reading (check the sensor and its PT type and 2W/4W settings). FETC? answers 0 °C and the statistics count stopped; the readings are written as Invalid until it ends.',
      }];
  }
}

/** A supply driver's event as diagnostic entries. */
export function supplyNotes(e: SupplyEvent): DiagNote[] {
  const t = e.t;
  switch (e.kind) {
    case 'state':
      return [{ t, kind: 'state', message: 'State read.' }, ...common(t, 'errors', { errors: e.state.errors })];
    case 'set':
      return [{ t, kind: 'settings', message: `CH${e.channel} set ${e.what === 'V' ? 'voltage' : 'current'} changed: ${e.from ?? '?'} → ${e.to ?? '?'}.` }];
    case 'master':
      return [{ t, kind: 'settings', message: `Master output switched ${e.to ? 'on' : 'off'}.` }];
    case 'armed':
      return [{ t, kind: 'settings', message: `CH${e.channel} ${e.to ? 'armed' : 'no longer armed'}.` }];
    case 'mode':
      return [{ t, kind: 'settings', message: `CH${e.channel} mode ${e.from} → ${e.to}.` }];
    case 'selection':
      return [{ t, kind: 'settings', message: `Channel ${e.to} chosen at the panel (was ${e.from}).` }];
    case 'compound':
      return e.on ? [] : [{ t, kind: 'settings', message: 'Combined questions got no answer: each is asked on its own from now on.' }];
    case 'trip':
      // A trip is a warning; its clearing is not (review 3, 11a).
      return [{ t, kind: e.on ? 'trip' : 'settings', message: `CH${e.channel} ${e.what} ${e.on ? 'tripped' : 'cleared'}.` }];
    case 'gap':
      return common(t, 'gap', e);
    case 'errors':
      return common(t, 'errors', e);
    case 'fault':
      return common(t, 'fault', e);
    default:
      return []; // live (the outputs file lines say it), probe
  }
}

function zeroCounts(): Record<DiagKind, number> {
  const c = {} as Record<DiagKind, number>;
  for (const k of DIAG_KINDS) c[k] = 0;
  return c;
}

/** One instrument's history. */
class Book {
  readonly ring: DiagEntry[] = [];
  /** Index of the oldest entry once the ring is full. */
  head = 0;
  readonly counts = zeroCounts();
  total = 0;
  warnings = 0;
  unseen = 0;
  dropped = 0;
  acked = 0;
  last = 0;

  constructor(
    readonly key: string,
    readonly since: number,
  ) {}

  /** Oldest first. */
  entries(): DiagEntry[] {
    const r = this.ring;
    return this.head === 0 ? r.slice() : r.slice(this.head).concat(r.slice(0, this.head));
  }

  summary(): DiagSummary {
    return { total: this.total, warnings: this.warnings, unseen: this.unseen, last: this.last, acked: this.acked };
  }
}

const NO_SUMMARY: DiagSummary = { total: 0, warnings: 0, unseen: 0, last: 0, acked: 0 };

export class Diagnostics {
  private seq = 0;
  private readonly books = new Map<string, Book>();

  constructor(private readonly max = DIAG_MAX) {}

  /** The newest `seq` of any instrument. */
  get latest(): number {
    return this.seq;
  }

  has(key: string): boolean {
    return this.books.has(key);
  }

  /** Numbers and keeps an entry; `t` Unix ms. */
  add(key: string, t: number, note: DiagNote): DiagEntry {
    let b = this.books.get(key);
    if (b === undefined) {
      b = new Book(key, t);
      this.books.set(key, b);
    }
    const warning = WARNINGS.has(note.kind);
    const e: DiagEntry = { seq: ++this.seq, t, key, kind: note.kind, warning, message: note.message, raw: note.raw ?? '', command: note.command ?? null };
    b.counts[e.kind] += note.count ?? 1;
    b.total++;
    b.last = e.seq;
    if (warning) {
      b.warnings++;
      b.unseen++;
    }
    if (b.ring.length < this.max) b.ring.push(e);
    else {
      b.ring[b.head] = e;
      b.head = (b.head + 1) % this.max;
      b.dropped++;
    }
    return e;
  }

  summary(key: string): DiagSummary {
    const b = this.books.get(key);
    return b === undefined ? { ...NO_SUMMARY } : b.summary();
  }

  /** The visitor has seen `key`'s warnings (every instrument's without a key) up to `upTo`. A mark never moves
   * back; warnings no longer kept count as seen once any later one is. */
  ack(key: string | undefined, upTo: number): void {
    for (const b of this.books.values()) {
      if (key !== undefined && b.key !== key) continue;
      const to = Math.min(upTo, b.last);
      if (to <= b.acked) continue;
      b.acked = to;
      let n = 0;
      for (const e of b.ring) if (e.warning && e.seq > to) n++;
      b.unseen = n;
    }
  }

  /** Entries after `since`, the newest `limit` of each, per instrument (by key). */
  reply(o: { key?: string; since?: number; limit?: number }, t: number): DiagnosticsReply {
    const instruments: DiagInstrument[] = [];
    const keys = Array.from(this.books.keys()).sort();
    for (const key of keys) {
      if (o.key !== undefined && key !== o.key) continue;
      instruments.push(this.instrument(key, o.since ?? 0, o.limit));
    }
    if (o.key !== undefined && instruments.length === 0) throw new Error(`No diagnostics for ${o.key}: it has not connected in this visit.`);
    return { t, seq: this.seq, instruments };
  }

  instrument(key: string, since = 0, limit?: number): DiagInstrument {
    const b = this.books.get(key);
    if (b === undefined) return { key, since: 0, counts: zeroCounts(), dropped: 0, entries: [], ...NO_SUMMARY };
    let entries = b.entries();
    if (since > 0) entries = entries.filter((e) => e.seq > since);
    if (limit !== undefined && limit >= 0 && entries.length > limit) entries = entries.slice(entries.length - limit);
    return { key, since: b.since, counts: { ...b.counts }, dropped: b.dropped, entries, ...b.summary() };
  }
}
