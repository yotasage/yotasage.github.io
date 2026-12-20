// The capture windows' trigger table (G7, docs/debug-log/retention.md "Details of the owner's brief"): what a probe
// saw (an observation) is checked against one row per trigger kind, each a tick box with a threshold where it has
// one and a severity, and either triggers a capture or not. Framework-free; the page edits the rows (step G9) through
// `set` and keeps `settings()` as JSON (`readTriggerSettings` checks what it reads back).

import type { LineCategory } from './categories';
import type { Details } from './format';

/** 1 a note, 2 a warning, 3 a fault, 4 the visitor's own mark. The budget drops the lowest first. */
export type Severity = 1 | 2 | 3 | 4;
export const SEVERITY_NAMES: Readonly<Record<Severity, string>> = { 1: 'note', 2: 'warning', 3: 'fault', 4: 'mark' };

export const TRIGGER_IDS = [
  'worker-late', 'worker-held', 'link-fault', 'link-timeout', 'link-receive', 'storage-slow', 'log-slow',
  'log-failed', 'clock-jump', 'error', 'port', 'page-frozen', 'page-discarded', 'page-late',
] as const;
export type TriggerId = (typeof TRIGGER_IDS)[number];

/** How an observation's value is compared with the threshold. */
export type Compare = 'ge' | 'gt' | 'abs-gt';

export interface TriggerDef {
  id: TriggerId;
  /** One line on what it is (English; the page's words come with the page). */
  text: string;
  /** The category whose probe sees it (G7b runs that probe for the trigger even when its lines are off). */
  category: LineCategory;
  /** The default threshold in ms; none for a trigger that is an event of its own. */
  threshold?: number;
  compare?: Compare;
  severity: Severity;
  /** On by default. */
  on: boolean;
  /** Only while the page is visible: a hidden page's lateness is the browser's throttling. */
  visibleOnly?: boolean;
}

export const TRIGGERS: readonly TriggerDef[] = [
  { id: 'worker-late', text: 'The worker 250 ms or more late.', category: 'lag', threshold: 250, compare: 'ge', severity: 2, on: true },
  { id: 'worker-held', text: 'The worker held up (a driver found its poll late).', category: 'lag', severity: 3, on: true },
  { id: 'link-fault', text: 'A link fault (an instrument refused, lost or broke its link).', category: 'links', severity: 3, on: true },
  { id: 'link-timeout', text: 'A reply that did not come in time.', category: 'links', severity: 2, on: true },
  { id: 'link-receive', text: 'A receive error on a port or a socket.', category: 'links', severity: 3, on: true },
  { id: 'storage-slow', text: 'A storage operation over 200 ms.', category: 'storage', threshold: 200, compare: 'gt', severity: 2, on: true },
  { id: 'log-slow', text: "The debug log's own write over 200 ms.", category: 'log', threshold: 200, compare: 'gt', severity: 2, on: true },
  { id: 'log-failed', text: "A write of the debug log's that failed.", category: 'log', severity: 3, on: true },
  { id: 'clock-jump', text: "The PC's clock jumped over 1 s (a sleep, a clock set).", category: 'clocks', threshold: 1000, compare: 'abs-gt', severity: 1, on: true },
  { id: 'error', text: 'An uncaught error or a rejected promise.', category: 'errors', severity: 3, on: true },
  { id: 'port', text: 'A USB port added or removed.', category: 'links', severity: 1, on: true },
  { id: 'page-frozen', text: 'The page frozen by the browser.', category: 'page', severity: 2, on: true },
  { id: 'page-discarded', text: 'The page discarded by the browser (found at the next load).', category: 'page', severity: 3, on: true },
  { id: 'page-late', text: 'The page over 1 s late while visible.', category: 'lag', threshold: 1000, compare: 'gt', severity: 2, on: true, visibleOnly: true },
];

const DEFS = new Map<string, TriggerDef>(TRIGGERS.map((d) => [d.id, d]));

export function isTrigger(id: unknown): id is TriggerId {
  return typeof id === 'string' && DEFS.has(id);
}

/** What a probe saw. */
export interface Observation {
  trigger: TriggerId;
  /** The line's source: the instrument's key, `worker`, `page`, `storage`. */
  source: string;
  /** When (DebugClock ms). */
  t: number;
  /** Compared with the threshold (ms late, ms taken, the jump in ms); needed by a trigger that has one. */
  value?: number;
  /** The page was hidden (for `visibleOnly` triggers; unknown counts as visible). */
  hidden?: boolean;
  details?: Details;
}

/** An observation that triggers. */
export interface Hit {
  trigger: TriggerId;
  source: string;
  t: number;
  severity: Severity;
  value?: number;
  details?: Details;
}

export interface TriggerRow {
  def: TriggerDef;
  on: boolean;
  /** NaN for a trigger without one. */
  threshold: number;
  severity: Severity;
}

/** The changes from the defaults, per trigger: what the page stores. */
export interface TriggerSetting {
  on?: boolean;
  threshold?: number;
  severity?: Severity;
}
export type TriggerSettings = Partial<Record<TriggerId, TriggerSetting>>;

const isSeverity = (v: unknown): v is Severity => v === 1 || v === 2 || v === 3 || v === 4;

/** Settings read back (JSON): unknown triggers and fields, and values of the wrong kind, are left out. */
export function readTriggerSettings(x: unknown): TriggerSettings {
  const out: TriggerSettings = {};
  if (x === null || typeof x !== 'object') return out;
  for (const [id, v] of Object.entries(x as Record<string, unknown>)) {
    if (!isTrigger(id) || v === null || typeof v !== 'object') continue;
    const s = v as Record<string, unknown>;
    const o: TriggerSetting = {};
    if (typeof s.on === 'boolean') o.on = s.on;
    if (typeof s.threshold === 'number' && Number.isFinite(s.threshold) && s.threshold >= 0 && DEFS.get(id)!.threshold !== undefined) o.threshold = s.threshold;
    if (isSeverity(s.severity)) o.severity = s.severity;
    out[id] = o;
  }
  return out;
}

export class TriggerTable {
  private readonly rowMap = new Map<TriggerId, TriggerRow>();

  constructor(settings: TriggerSettings = {}) {
    for (const def of TRIGGERS) this.rowMap.set(def.id, { def, on: def.on, threshold: def.threshold ?? NaN, severity: def.severity });
    this.set(settings);
  }

  /** Applies changes (checked as readTriggerSettings does). */
  set(settings: TriggerSettings): void {
    const s = readTriggerSettings(settings);
    for (const id in s) {
      const row = this.rowMap.get(id as TriggerId)!;
      const o = s[id as TriggerId]!;
      if (o.on !== undefined) row.on = o.on;
      if (o.threshold !== undefined) row.threshold = o.threshold;
      if (o.severity !== undefined) row.severity = o.severity;
    }
  }

  /** Back to the defaults. */
  reset(): void {
    for (const row of this.rowMap.values()) {
      row.on = row.def.on;
      row.threshold = row.def.threshold ?? NaN;
      row.severity = row.def.severity;
    }
  }

  row(id: TriggerId): TriggerRow {
    return this.rowMap.get(id)!;
  }

  rows(): TriggerRow[] {
    return TRIGGERS.map((d) => this.rowMap.get(d.id)!);
  }

  /** The rows that differ from the defaults (what the page stores). */
  settings(): TriggerSettings {
    const out: TriggerSettings = {};
    for (const row of this.rowMap.values()) {
      const o: TriggerSetting = {};
      if (row.on !== row.def.on) o.on = row.on;
      if (row.def.threshold !== undefined && row.threshold !== row.def.threshold) o.threshold = row.threshold;
      if (row.severity !== row.def.severity) o.severity = row.severity;
      if (Object.keys(o).length > 0) out[row.def.id] = o;
    }
    return out;
  }

  /** Whether an observation triggers: its row is on, the page was not hidden for a visible-only row, and the value
   * passes the threshold where the row has one (a missing value never does). */
  check(o: Observation): Hit | null {
    const row = this.rowMap.get(o.trigger);
    if (row === undefined || !row.on) return null;
    if (row.def.visibleOnly === true && o.hidden === true) return null;
    if (row.def.threshold !== undefined) {
      const v = o.value;
      if (v === undefined || !Number.isFinite(v)) return null;
      const th = row.threshold;
      const cmp = row.def.compare ?? 'ge';
      if (cmp === 'ge' ? v < th : cmp === 'gt' ? v <= th : Math.abs(v) <= th) return null;
    }
    const hit: Hit = { trigger: o.trigger, source: o.source, t: o.t, severity: row.severity };
    if (o.value !== undefined) hit.value = o.value;
    if (o.details !== undefined) hit.details = o.details;
    return hit;
  }
}
