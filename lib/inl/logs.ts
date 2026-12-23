/**
 * Files → parts → logs (docs/inl-dnl/architecture.md §2–3 stages 1 and 2; decisions D3, D4, D5, D19).
 *
 * A file is read by `lib/waveforms` (`streamWaveform`, always `precision: 'f64'`, D3) into a `Part`: the measured
 * channel, absolute times in ms since the epoch from the reader's `timeOrigin` (the HMC8012 header's date and the first
 * row's clock time; midnights are the reader's), a flag bit per flag channel, the header. Parts whose names share a
 * stem and differ in a trailing number (`A0`, `A1`; `log_003`) and whose times follow each other within a day join one
 * `Log` in time order (D5), with the reason kept for every part; the grouping can be edited (move, split, join). A log is
 * joined into one `LogView` by copying its parts once. Meter clock corrections (D19) are applied by `clockTime` and
 * `alignedTimes` for display and pairing only; the view keeps the log's own times.
 */

import { byteSource, streamWaveform, type ByteSource, type StreamControl } from '../waveforms/stream/index';
import { basenameNoExt, type WaveformDataset } from '../waveforms/types';
import { type FileColumn, type Gap, type GroupReason, type Log, type LogClock, type LogView, MAX_FLAG_BITS, type Part, type PartColumn, type PcClock } from './types';
import type { GroupEdit } from './worker/protocol';

const DAY_MS = 86_400_000;
const OTHER_BIT = MAX_FLAG_BITS - 1;

/** A file to read: its name, bytes (a `File` is a `Blob`) and last-modified time. */
export interface PartInput {
  name: string;
  data: Blob | ArrayBuffer | Uint8Array;
  lastModified?: number | null;
}

export interface ReadPartOptions {
  /** The value column to measure (by name, any case); the first value column when left out. */
  channel?: string;
  /** Progress, slices and cancel of the read (`lib/waveforms/stream/source.ts`). */
  control?: StreamControl;
  /** K12 (BL281): the bytes as the reader sees them (worker/sha256.ts `StreamHash.wrap` hashes each read). */
  wrap?(src: ByteSource): ByteSource;
  /** K21 (BL401): the file's other columns to keep (adc/columns.ts `keepColumns`); none are kept without it. */
  keep?: KeepColumns;
}

/** Picks the columns kept beside the measured one, from the other value columns and the reader's X. */
export type KeepColumns = (own: FileColumn, others: readonly FileColumn[], x: FileColumn | null) => PartColumn[];

/** The default clock: the log's own times. */
export const DEFAULT_CLOCK: Readonly<LogClock> = Object.freeze({ offsetMs: 0, ratePpm: 0, refMs: null, auto: true });

/** Reads one file into a part through `lib/waveforms` (D3). */
export async function readPart(input: PartInput, options: ReadPartOptions = {}): Promise<Part> {
  const src = options.wrap ? options.wrap(byteSource(input.data)) : byteSource(input.data);
  const { ds } = await streamWaveform(src, input.name, { precision: 'f64' }, options.control);
  return partFromDataset(ds, { fileName: input.name, bytes: src.size, lastModified: input.lastModified ?? null }, options.channel, options.keep);
}

/** D5: the stem and trailing number of a file name (`A0.CSV` → `A`, 0; `log_003.txt` → `log_`, 3; `A.csv` → `A`, null). */
export function nameParts(fileName: string): { base: string; stem: string; index: number | null } {
  const base = basenameNoExt(fileName);
  const m = /^(.*?)(\d+)$/.exec(base);
  if (!m) return { base, stem: base, index: null };
  const index = Number(m[2]);
  return Number.isSafeInteger(index) ? { base, stem: m[1], index } : { base, stem: base, index: null };
}

/** The name a stem gives its log: trailing separators dropped (`log_` → `log`), the file's base name when empty. */
export function stemName(stem: string, base: string): string {
  return stem.replace(/[\s_.\-]+$/, '') || base;
}

/** The median step of `t` over [from, to), from at most 4097 evenly spaced differences (0 when none is finite). */
export function medianStep(t: ArrayLike<number>, from = 0, to = t.length): number {
  const m = to - from - 1;
  if (m < 1) return 0;
  const count = Math.min(m, 4097);
  const d: number[] = [];
  for (let k = 0; k < count; k++) {
    const i = from + 1 + Math.floor((k * m) / count);
    const v = t[i] - t[i - 1];
    if (v - v === 0) d.push(v);
  }
  if (!d.length) return 0;
  d.sort((a, b) => a - b);
  return d[d.length >> 1];
}

/** A part from a dataset the readers made; throws when the file has no value column (or not the one asked for). */
export function partFromDataset(ds: WaveformDataset, meta: { fileName: string; bytes: number; lastModified: number | null }, channel?: string, keep?: KeepColumns): Part {
  const analog = ds.channels.filter((c) => c.kind === 'analog');
  if (!analog.length) throw new Error(`${meta.fileName}: no value column was found.`);
  const want = channel?.toLowerCase();
  const ch = want ? analog.find((c) => c.name.toLowerCase() === want) : analog[0];
  if (!ch) throw new Error(`${meta.fileName}: no value column named "${channel}".`);
  const values = ch.values instanceof Float64Array ? ch.values : Float64Array.from(ch.values as ArrayLike<number>);
  const n = values.length;
  const tRelS = ds.x instanceof Float64Array ? ds.x : Float64Array.from(ds.x as ArrayLike<number>);
  let tAbsMs: Float64Array | null = null;
  const origin = ds.timeOrigin;
  if (origin !== undefined && origin - origin === 0 && ds.xUnit === 's') {
    // Whole µs: the reader's seconds are ms/1000, so integer-ms clocks come back exactly.
    const o = Math.round(origin * 1000);
    tAbsMs = new Float64Array(n);
    for (let i = 0; i < n; i++) tAbsMs[i] = o + Math.round(tRelS[i] * 1e6) / 1000;
  }
  const flagChannels = ds.channels.filter((c) => c.kind === 'digital' && c.unit === 'bit');
  const flags = new Uint8Array(n);
  const flagNames: string[] = [];
  for (let k = 0; k < flagChannels.length; k++) {
    let bit = k;
    if (k >= OTHER_BIT && flagChannels.length > MAX_FLAG_BITS) {
      bit = OTHER_BIT;
      if (flagNames.length <= OTHER_BIT) flagNames.push('Other flags');
    } else flagNames.push(flagChannels[k].name);
    const mask = 1 << bit;
    const v = flagChannels[k].values;
    for (let i = 0; i < n; i++) if (v[i] > 0) flags[i] |= mask;
  }
  let flagged = 0;
  let nanCount = 0;
  for (let i = 0; i < n; i++) {
    if (flags[i]) flagged++;
    const x = values[i];
    if (x !== x) nanCount++;
  }
  const header: Record<string, string> = {};
  for (const f of ds.sourceInfo?.fields ?? []) if (!(f.key in header)) header[f.key] = f.unit ? `${f.value} ${f.unit}` : f.value;
  const inst = ds.sourceInfo?.instrument;
  const instrument = inst ? `${inst.vendor} ${inst.model ?? inst.family ?? ''}`.trim() : undefined;
  const { stem, index } = nameParts(meta.fileName);
  const f64 = (v: ArrayLike<number>) => (v instanceof Float64Array ? v : Float64Array.from(v));
  const columns = keep?.({ name: ch.name, unit: ch.unit, values }, analog.filter((c) => c !== ch).map((c) => ({ name: c.name, unit: c.unit, values: f64(c.values as ArrayLike<number>) })), { name: ds.xName, unit: ds.xUnit, values: tRelS }) ?? [];
  const intervalS = ds.xUnit === 's' ? medianStep(tRelS) : 0;
  return {
    id: `${meta.fileName}:${meta.bytes}:${meta.lastModified ?? ''}`,
    fileName: meta.fileName,
    bytes: meta.bytes,
    lastModified: meta.lastModified,
    channel: ch.name,
    unit: ch.unit,
    otherChannels: analog.filter((c) => c !== ch).map((c) => c.name),
    ...(columns.length ? { columns } : {}),
    values,
    tAbsMs,
    tRelS,
    flags,
    flagNames,
    flagged,
    nanCount,
    startMs: tAbsMs && n ? tAbsMs[0] : null,
    endMs: tAbsMs && n ? tAbsMs[n - 1] : null,
    intervalS,
    source: { reader: ds.sourceInfo?.reader ?? ds.format, format: ds.format, ...(instrument ? { instrument } : {}), header, warnings: ds.warnings.slice() },
    stem,
    index,
  };
}

type Lookup = ReadonlyMap<string, Part> | readonly Part[];

function lookupOf(parts: Lookup): ReadonlyMap<string, Part> {
  return Array.isArray(parts) ? new Map((parts as readonly Part[]).map((p) => [p.id, p])) : (parts as ReadonlyMap<string, Part>);
}

function partOf(map: ReadonlyMap<string, Part>, id: string): Part {
  const p = map.get(id);
  if (!p) throw new Error(`Unknown part ${id}.`);
  return p;
}

const byName = (a: Part, b: Part) => (a.index ?? -1) - (b.index ?? -1) || a.fileName.localeCompare(b.fileName, undefined, { numeric: true });

function uniqueName(base: string, taken: Set<string>): string {
  let name = base;
  for (let k = 2; taken.has(name); k++) name = `${base} (${k})`;
  taken.add(name);
  return name;
}

/**
 * D5: groups parts into logs. Parts of one stem (any case), channel and unit join in time order while each starts no
 * earlier than the previous one ends and within a day of it; a longer gap or an overlap starts a new log. Parts without
 * a time origin join end to end in the order of their names' numbers. A name without a trailing number is a log of its
 * own. Logs are ordered by name, then start.
 */
export function groupParts(parts: readonly Part[]): Log[] {
  const taken = new Set<string>();
  return autoGroups(parts).map((g) => named(g, uniqueName(g.name, taken)));
}

/** D5: a part's bucket: stem (any case), channel and unit; a name without a trailing number is a bucket of its own. */
function bucketOf(p: Part): string {
  const key = `${p.stem.toLowerCase()}\u0000${p.channel.toLowerCase()}\u0000${p.unit}`;
  return p.index === null ? `${key}\u0000${p.id}` : key;
}

interface AutoGroup {
  /** The name before numbering (the stem as the bucket's first part names it). */
  name: string;
  start: number;
  parts: string[];
  reasons: GroupReason[];
}

const named = (g: AutoGroup, name: string): Log => ({ id: `log:${name}`, name, parts: g.parts, reasons: g.reasons, clock: { ...DEFAULT_CLOCK } });
const byGroup = (a: AutoGroup, b: AutoGroup) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.start - b.start;

/** `groupParts`' groups before they are named, ordered by name, then start. */
function autoGroups(parts: readonly Part[]): AutoGroup[] {
  const buckets = new Map<string, Part[]>();
  for (const p of parts) {
    const key = bucketOf(p);
    const b = buckets.get(key);
    if (b) b.push(p);
    else buckets.set(key, [p]);
  }
  const groups: AutoGroup[] = [];
  for (const bucket of buckets.values()) {
    const name = stemName(bucket[0].stem, nameParts(bucket[0].fileName).base);
    const timed = bucket.filter((p) => p.startMs !== null && p.endMs !== null).sort((a, b) => (a.startMs as number) - (b.startMs as number) || byName(a, b));
    const untimed = bucket.filter((p) => p.startMs === null || p.endMs === null).sort(byName);
    let cur: (typeof groups)[number] | null = null;
    let prev: Part | null = null;
    for (const p of timed) {
      const s = p.startMs as number;
      if (cur && prev) {
        const gap = s - (prev.endMs as number);
        if (gap >= 0 && gap <= DAY_MS) {
          cur.parts.push(p.id);
          cur.reasons.push({ kind: 'continues', part: p.id, after: prev.id, gapMs: gap, outOfNameOrder: (p.index ?? 0) < (prev.index ?? 0) });
          prev = p;
          continue;
        }
        const reason: GroupReason = gap < 0 ? { kind: 'overlap', part: p.id, after: prev.id, overlapMs: -gap } : { kind: 'gap', part: p.id, after: prev.id, gapMs: gap };
        cur = { name, start: s, parts: [p.id], reasons: [reason] };
      } else cur = { name, start: s, parts: [p.id], reasons: [{ kind: 'first', part: p.id, stem: p.stem }] };
      groups.push(cur);
      prev = p;
    }
    if (untimed.length) {
      groups.push({
        name,
        start: Infinity,
        parts: untimed.map((p) => p.id),
        reasons: untimed.map((p, k) => ({ kind: 'no-time', part: p.id, after: k ? untimed[k - 1].id : null })),
      });
    }
  }
  return groups.sort(byGroup);
}

/** Parts in time order when all have times, else as given. */
function ordered(ids: string[], map: ReadonlyMap<string, Part>): string[] {
  const ps = ids.map((id) => partOf(map, id));
  if (ps.some((p) => p.startMs === null)) return ids.slice();
  return ps.sort((a, b) => (a.startMs as number) - (b.startMs as number) || byName(a, b)).map((p) => p.id);
}

/** Moves a part to another log (`to` a log id) or into a log of its own (`to` null); empty logs are dropped. */
export function movePart(logs: readonly Log[], partId: string, to: string | null, parts: Lookup): Log[] {
  const map = lookupOf(parts);
  const p = partOf(map, partId);
  const from = logs.find((l) => l.parts.includes(partId));
  if (!from || from.id === to) return logs.slice();
  const target = to ? logs.find((l) => l.id === to) : null;
  if (to && !target) throw new Error(`Unknown log ${to}.`);
  const left: Log = { ...from, parts: from.parts.filter((id) => id !== partId), reasons: from.reasons.filter((r) => r.part !== partId) };
  const edited: GroupReason = { kind: 'edited', part: partId };
  const out = logs.map((l) => (l.id === from.id ? left : target && l.id === target.id ? { ...l, parts: ordered([...l.parts, partId], map), reasons: [...l.reasons, edited] } : l));
  if (!target) {
    const name = uniqueName(stemName(p.stem, nameParts(p.fileName).base), new Set(out.filter((l) => l.parts.length).map((l) => l.name)));
    out.push({ id: `log:${name}`, name, parts: [partId], reasons: [edited], clock: { ...DEFAULT_CLOCK } });
  }
  return out.filter((l) => l.parts.length > 0);
}

/** Splits a log before `atPart`: that part and those after it become a new log. */
export function splitLog(logs: readonly Log[], logId: string, atPart: string): Log[] {
  const log = logs.find((l) => l.id === logId);
  const at = log ? log.parts.indexOf(atPart) : -1;
  if (!log || at <= 0) return logs.slice();
  const tail = log.parts.slice(at);
  const keep: Log = { ...log, parts: log.parts.slice(0, at), reasons: log.reasons.filter((r) => !tail.includes(r.part)) };
  const name = uniqueName(log.name, new Set(logs.map((l) => l.name)));
  const reasons: GroupReason[] = log.reasons.filter((r) => tail.includes(r.part)).map((r) => (r.part === atPart ? { kind: 'edited', part: atPart } : r));
  const added: Log = { id: `log:${name}`, name, parts: tail, reasons, clock: { ...log.clock } };
  const out: Log[] = [];
  for (const l of logs) {
    if (l.id !== logId) out.push(l);
    else out.push(keep, added);
  }
  return out;
}

/** Joins logs into the first of `ids` (its name and clock), parts in time order when all have times. */
export function joinLogs(logs: readonly Log[], ids: readonly string[], parts: Lookup): Log[] {
  const map = lookupOf(parts);
  const chosen = ids.map((id) => logs.find((l) => l.id === id)).filter((l): l is Log => !!l);
  if (chosen.length < 2) return logs.slice();
  const first = chosen[0];
  const all = chosen.flatMap((l) => l.parts);
  const reasons: GroupReason[] = chosen.flatMap((l, k) => (k === 0 ? l.reasons : l.reasons.map((r): GroupReason => (r.part === l.parts[0] ? { kind: 'edited', part: r.part } : r))));
  const joined: Log = { ...first, parts: ordered(all, map), reasons };
  const drop = new Set(chosen.slice(1).map((l) => l.id));
  return logs.filter((l) => !drop.has(l.id)).map((l) => (l.id === first.id ? joined : l));
}

/**
 * D59: takes parts out of the logs. A log left without parts is gone; a log keeping some keeps its id, name and clock
 * and is joined again from the rest (its group key changes with its parts). A part that continued a removed one is
 * marked `edited`.
 */
export function removeParts(logs: readonly Log[], parts: Iterable<string>): Log[] {
  const gone = new Set(parts);
  const out: Log[] = [];
  for (const l of logs) {
    if (!l.parts.some((id) => gone.has(id))) {
      out.push(l);
      continue;
    }
    const kept = l.parts.filter((id) => !gone.has(id));
    if (!kept.length) continue;
    const reasons = l.reasons
      .filter((r) => !gone.has(r.part))
      .map((r): GroupReason => ((r.kind === 'continues' || r.kind === 'no-time') && r.after !== null && gone.has(r.after) ? { kind: 'edited', part: r.part } : r));
    out.push({ ...l, parts: kept, reasons });
  }
  return out;
}

/** Why a grouping edit cannot be applied to these logs and parts (null when it can), with the core's error code. */
export function editProblem(e: GroupEdit, logs: readonly Log[], parts: ReadonlyMap<string, Part>): { code: 'unknown-log' | 'unknown-part'; why: string } | null {
  const noLog = (id: string) => ({ code: 'unknown-log' as const, why: `No log ${id.slice(0, 80)} is open.` });
  const has = (id: string) => logs.some((l) => l.id === id);
  if (e.kind === 'move' || e.kind === 'remove') {
    const missing = e.kind === 'move' ? (parts.has(e.part) ? null : e.part) : e.parts.find((id) => !parts.has(id));
    if (missing !== undefined && missing !== null) return { code: 'unknown-part', why: `No part ${missing.slice(0, 80)} is open.` };
    return e.kind === 'move' && e.to !== null && !has(e.to) ? noLog(e.to) : null;
  }
  if (e.kind === 'split') {
    const log = logs.find((l) => l.id === e.log);
    if (!log) return noLog(e.log);
    return log.parts.includes(e.at) ? null : { code: 'unknown-log', why: `Part ${e.at.slice(0, 80)} is not in ${log.name}.` };
  }
  const missing = e.logs.find((id) => !has(id));
  return missing ? noLog(missing) : e.logs.length < 2 ? { code: 'unknown-log', why: 'Joining needs two logs or more.' } : null;
}

/**
 * D5, D59: the grouping edits applied to the automatic grouping `logs`: moves, splits and joins in their order, then
 * every remove. An edit that cannot be applied is skipped (`bad` is the first such in the list's order); `kept` are the
 * others in their order; `removed` the ids of the logs the removes took out whole.
 */
export function applyEdits(logs: readonly Log[], edits: readonly GroupEdit[], parts: ReadonlyMap<string, Part>): {
  logs: Log[];
  kept: GroupEdit[];
  removed: string[];
  bad: { code: 'unknown-log' | 'unknown-part'; why: string } | null;
} {
  let out = logs.slice();
  const skipped = new Map<GroupEdit, { code: 'unknown-log' | 'unknown-part'; why: string }>();
  const gone: string[] = [];
  for (const e of edits) {
    const why = editProblem(e, out, parts);
    if (why) skipped.set(e, why);
    else if (e.kind === 'remove') gone.push(...e.parts);
    else out = e.kind === 'move' ? movePart(out, e.part, e.to, parts) : e.kind === 'split' ? splitLog(out, e.log, e.at) : joinLogs(out, e.logs, parts);
  }
  let removed: string[] = [];
  if (gone.length) {
    const left = removeParts(out, gone);
    const ids = new Set(left.map((l) => l.id));
    removed = out.filter((l) => !ids.has(l.id)).map((l) => l.id);
    out = left;
  }
  const first = edits.find((e) => skipped.has(e));
  return { logs: out, kept: edits.filter((e) => !skipped.has(e)), removed, bad: first ? skipped.get(first)! : null };
}

const isRemove = (e: GroupEdit): e is Extract<GroupEdit, { kind: 'remove' }> => e.kind === 'remove';

/**
 * W5d (D65, BL472): the removed parts set aside for parts opened since. A part of a remove is set aside when a part of
 * its bucket was opened after the remove (neither among the remove's parts nor its `open`) and no part kept open at the
 * remove (in its `open` and not removed since) shares its automatic log, which a partial remove leaves as W3 has it.
 */
function setAside(parts: readonly Part[], auto: readonly Log[], edits: readonly GroupEdit[], map: ReadonlyMap<string, Part>): Set<string> {
  const out = new Set<string>();
  const removes = edits.filter(isRemove).filter((e) => e.open && e.parts.every((id) => map.has(id)));
  if (!removes.length) return out;
  const gone = new Set(edits.flatMap((e) => (e.kind === 'remove' ? e.parts : [])));
  const logOf = new Map<string, Log>();
  for (const l of auto) for (const id of l.parts) logOf.set(id, l);
  for (const e of removes) {
    const seen = new Set([...e.parts, ...e.open!]);
    const since = new Set(parts.filter((p) => !seen.has(p.id)).map(bucketOf));
    if (!since.size) continue;
    for (const id of e.parts) {
      if (since.has(bucketOf(map.get(id)!)) && !logOf.get(id)!.parts.some((q) => seen.has(q) && !gone.has(q))) out.add(id);
    }
  }
  return out;
}

/**
 * W5d (D65, BL472): the held parts grouped with the edits applied, `applyEdits(groupParts(parts), edits, map)` unless a
 * part was opened after a remove that recorded the parts open then (`open`). Such a part is grouped as if the removed
 * parts were not open: the parts `setAside` finds are grouped on their own (as the logs the remove took, so the edits
 * naming those logs apply as before and the remove takes them out whole) and the other parts without them. A log
 * with an automatic log's parts keeps that log's name; then the set-aside logs take theirs; the others take the next
 * names free of those and of the names the edits gave before, so a log opened again never takes a removed log's id
 * (whose settings the edit keeps for Undo).
 */
export function groupHeld(parts: readonly Part[], edits: readonly GroupEdit[], map: ReadonlyMap<string, Part>): ReturnType<typeof applyEdits> {
  const auto = groupParts(parts);
  const aside = setAside(parts, auto, edits, map);
  if (!aside.size) return applyEdits(auto, edits, map);
  const key = (ids: readonly string[]) => ids.slice().sort().join('\u0000');
  const was = new Map(auto.map((l) => [key(l.parts), l.name]));
  const groups = [
    ...autoGroups(parts.filter((p) => aside.has(p.id))).map((g) => ({ g, aside: true, name: '' })),
    ...autoGroups(parts.filter((p) => !aside.has(p.id))).map((g) => ({ g, aside: false, name: '' })),
  ].sort((a, b) => byGroup(a.g, b.g));
  const taken = new Set<string>();
  for (const x of groups) {
    const n = was.get(key(x.g.parts));
    if (n !== undefined && !taken.has(n)) taken.add((x.name = n));
  }
  for (const x of groups) if (x.aside && !x.name) x.name = uniqueName(x.g.name, taken);
  // Nor the names the edits gave the logs before (a split of a removed log): the parts every remove saw, as they were.
  const seen = edits.filter(isRemove).filter((e) => e.open).map((e) => new Set([...e.parts, ...e.open!]));
  const before = parts.filter((p) => seen.every((x) => x.has(p.id)));
  for (const l of applyEdits(groupParts(before), edits.filter((e) => e.kind !== 'remove'), map).logs) taken.add(l.name);
  for (const x of groups) if (!x.name) x.name = uniqueName(x.g.name, taken);
  return applyEdits(groups.map((x) => named(x.g, x.name)), edits, map);
}

/**
 * Joins a log's parts into one view, copying each part once (a one-part log with nothing to remap uses the part's own
 * arrays). With times on every part the view's times are ms since the epoch; otherwise the parts are put end to end
 * (each one median interval after the previous one) in ms after the log's first reading. Flags are remapped onto the
 * union of the parts' flag texts.
 */
/** BL577: `#UTC Offset;+01:00` as minutes (null when it is not one). */
export function utcOffsetMinutes(text: string | undefined): number | null {
  const m = /^\s*(?:UTC)?\s*([+\-\u2212])\s*(\d{1,2})(?::?(\d{2}))?\s*$/i.exec(text ?? '');
  if (!m) return null;
  const v = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return v > 18 * 60 ? null : m[1] === '+' ? v : -v;
}

/** BL577: whether a part is Instrument control's own file, stamped by the PC's clock (`#Logged By;… PC clock`). */
export function isPcClockPart(part: Pick<Part, 'source'>): boolean {
  const by = part.source.header['Logged By'];
  return typeof by === 'string' && /\bPC clock\b/i.test(by);
}

/** BL577: the PC clock of a log whose every part carries it (the UTC offset when all parts give the same), else null. */
export function pcClockOf(ps: readonly Pick<Part, 'source'>[]): PcClock | null {
  if (!ps.length || !ps.every(isPcClockPart)) return null;
  const offs = ps.map((p) => utcOffsetMinutes(p.source.header['UTC Offset']));
  return { utcOffsetMin: offs.every((o) => o !== null && o === offs[0]) ? offs[0] : null };
}

export function joinLog(log: Log, parts: Lookup): LogView {
  const map = lookupOf(parts);
  const ps = log.parts.map((id) => partOf(map, id));
  const timed = ps.length > 0 && ps.every((p) => p.tAbsMs !== null);
  const flagNames: string[] = [];
  const remaps: Uint8Array[] = [];
  let identity = true;
  for (const p of ps) {
    const bitMap = new Uint8Array(MAX_FLAG_BITS);
    for (let b = 0; b < p.flagNames.length; b++) {
      let k = flagNames.indexOf(p.flagNames[b]);
      if (k < 0) {
        if (flagNames.length < OTHER_BIT || (flagNames.length === OTHER_BIT && p.flagNames[b] === 'Other flags')) k = flagNames.push(p.flagNames[b]) - 1;
        else {
          if (flagNames.length === OTHER_BIT) flagNames.push('Other flags');
          k = OTHER_BIT;
        }
      }
      bitMap[b] = k;
      if (k !== b) identity = false;
    }
    const table = new Uint8Array(256);
    for (let v = 1; v < 256; v++) {
      let o = 0;
      for (let b = 0; b < MAX_FLAG_BITS; b++) if (v & (1 << b)) o |= 1 << bitMap[b];
      table[v] = o;
    }
    remaps.push(table);
  }
  let n = 0;
  for (const p of ps) n += p.values.length;
  const partStarts = new Int32Array(ps.length);
  if (ps.length === 1 && identity && timed) {
    const p = ps[0];
    return { log: log.id, n, values: p.values, tMs: p.tAbsMs as Float64Array, timed, flags: p.flags, flagNames, partStarts, partIds: [p.id], intervalMs: medianStep(p.tAbsMs as Float64Array), pcClock: pcClockOf(ps) };
  }
  const values = new Float64Array(n);
  const tMs = new Float64Array(n);
  const flags = new Uint8Array(n);
  let at = 0;
  let nextStart = 0;
  for (let k = 0; k < ps.length; k++) {
    const p = ps[k];
    const m = p.values.length;
    partStarts[k] = at;
    values.set(p.values, at);
    if (timed) tMs.set(p.tAbsMs as Float64Array, at);
    else {
      const scale = p.intervalS > 0 ? 1000 : 1;
      const t0 = m ? p.tRelS[0] : 0;
      for (let i = 0; i < m; i++) tMs[at + i] = nextStart + (p.tRelS[i] - t0) * scale;
      const step = p.intervalS > 0 ? p.intervalS * 1000 : 1;
      nextStart = (m ? tMs[at + m - 1] : nextStart) + step;
    }
    const table = remaps[k];
    const f = p.flags;
    for (let i = 0; i < m; i++) {
      const v = f[i];
      if (v) flags[at + i] = table[v];
    }
    at += m;
  }
  return { log: log.id, n, values, tMs, timed, flags, flagNames, partStarts, partIds: ps.map((p) => p.id), intervalMs: medianStep(tMs), pcClock: timed ? pcClockOf(ps) : null };
}

/** Time gaps (a step more than `factor` × the median interval, either way) and part boundaries of a view. */
export function logGaps(view: LogView, factor = 3): Gap[] {
  const out: Gap[] = [];
  const t = view.tMs;
  const limit = factor * (view.intervalMs > 0 ? view.intervalMs : medianStep(t));
  let p = 1;
  for (let i = 1; i < view.n; i++) {
    while (p < view.partStarts.length && view.partStarts[p] < i) p++;
    const atPart = p < view.partStarts.length && view.partStarts[p] === i;
    const dt = t[i] - t[i - 1];
    if (atPart || dt > limit || dt < -limit) out.push({ at: i, fromMs: t[i - 1], toMs: t[i], kind: atPart ? 'part' : 'time' });
  }
  return out;
}

/** D19: a time of the log on the reference clock. `firstMs` stands in for the clock's `refMs` when that is null. */
export function clockTime(t: number, clock: LogClock, firstMs: number): number {
  return t + clock.offsetMs + clock.ratePpm * 1e-6 * (t - (clock.refMs ?? firstMs));
}

/** D19: the view's times on the reference clock (the view's own array when the clock is not corrected). */
export function alignedTimes(view: LogView, clock: LogClock): Float64Array {
  if (clock.offsetMs === 0 && clock.ratePpm === 0) return view.tMs;
  const t = view.tMs;
  const out = new Float64Array(view.n);
  const ref = clock.refMs ?? (view.n ? t[0] : 0);
  const r = clock.ratePpm * 1e-6;
  for (let i = 0; i < view.n; i++) out[i] = t[i] + clock.offsetMs + r * (t[i] - ref);
  return out;
}

/** What the logs panel and the harness show of a view: counts, first and last time, flagged and NaN readings. */
export function viewSummary(view: LogView): { n: number; parts: number; startMs: number; endMs: number; flagged: number; nan: number; flagCounts: Record<string, number> } {
  let flagged = 0;
  let nan = 0;
  const counts = new Float64Array(MAX_FLAG_BITS);
  for (let i = 0; i < view.n; i++) {
    const f = view.flags[i];
    if (f) {
      flagged++;
      for (let b = 0; b < MAX_FLAG_BITS; b++) if (f & (1 << b)) counts[b]++;
    }
    const v = view.values[i];
    if (v !== v) nan++;
  }
  const flagCounts: Record<string, number> = {};
  view.flagNames.forEach((name, b) => (flagCounts[name] = counts[b]));
  return { n: view.n, parts: view.partIds.length, startMs: view.n ? view.tMs[0] : NaN, endMs: view.n ? view.tMs[view.n - 1] : NaN, flagged, nan, flagCounts };
}
