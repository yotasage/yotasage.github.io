// Instrument control: the Files view's sort, filters and search (step C9, BL548). Framework-free; the page
// (components/Bench/FilesList.tsx) keeps the filters for the visit and the sort in the bench's settings
// (lib/bench/view/settings.ts, `filesSort`). Nothing here changes a file: it only picks and orders the rows shown.

import type { StoredFile } from '../log/store';

export type FileKind = StoredFile['kind'];
/** The kinds in the order the kind filter lists them. */
export const FILE_KINDS: readonly FileKind[] = ['data', 'events', 'combined', 'stick', 'debug'];

export type FileSortKey = 'date' | 'name' | 'size' | 'instrument';
export const FILE_SORT_KEYS: readonly FileSortKey[] = ['date', 'name', 'size', 'instrument'];
export interface FileSort {
  by: FileSortKey;
  /** Newest, last name, largest, last instrument first. */
  desc: boolean;
}
/** The newest file first (BL548: the newest were at the bottom, which was not clear). */
export const DEFAULT_FILE_SORT: FileSort = { by: 'date', desc: true };

/** A stored sort, or the default for anything else (settings stored before C9 have none). */
export function readFileSort(v: unknown): FileSort {
  if (v === null || typeof v !== 'object') return DEFAULT_FILE_SORT;
  const o = v as { by?: unknown; desc?: unknown };
  const by = FILE_SORT_KEYS.find((k) => k === o.by);
  return by === undefined ? DEFAULT_FILE_SORT : { by, desc: o.desc !== false };
}

/** A key's natural first direction: the newest and the largest first; names and instruments A to Z. */
export const firstDesc = (by: FileSortKey): boolean => by === 'date' || by === 'size';

export type DatePreset = 'all' | 'hour' | 'today' | 'week' | 'month' | 'range';
export const DATE_PRESETS: readonly DatePreset[] = ['all', 'hour', 'today', 'week', 'month', 'range'];

export interface FileFilter {
  /** '' : every kind. */
  kind: FileKind | '';
  /** '' : every file; `m:<model>`: that model's files; `i:<model>:<serial>`: one instrument's. */
  who: string;
  date: DatePreset;
  /** `range`: local dates `YYYY-MM-DD`, both days whole; '' leaves that end open. */
  from: string;
  to: string;
  /** Words that must all be found (case and accents ignored). */
  text: string;
}
export const NO_FILTER: FileFilter = { kind: '', who: '', date: 'all', from: '', to: '', text: '' };

/** Something is filtered out by the filter (a range with neither end set does nothing). */
export function filterOn(f: FileFilter): boolean {
  return f.kind !== '' || f.who !== '' || words(f.text).length > 0 || dateWindow(f, 0) !== null;
}

/** Letters NFD does not take apart (Norwegian ø and æ among them). */
const PLAIN: Readonly<Record<string, string>> = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', đ: 'd', ł: 'l' };
/** Lower case without accents: "Måling" and "maling", "Strøm" and "strom" match. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[øæœßđł]/g, (c) => PLAIN[c]);
}
const words = (text: string): string[] => fold(text).split(/\s+/).filter((w) => w !== '');

const DAY = 86400000;
function localDay(text: string, after: boolean): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m === null) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (after ? 1 : 0));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/** The window [start, end) (Unix ms) the date filter keeps, or null when it keeps every time. */
export function dateWindow(f: FileFilter, now: number): readonly [number, number] | null {
  switch (f.date) {
    case 'hour': return [now - 3600000, Infinity];
    case 'today': {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      return [d.getTime(), Infinity];
    }
    case 'week': return [now - 7 * DAY, Infinity];
    case 'month': return [now - 30 * DAY, Infinity];
    case 'range': {
      let a = localDay(f.from, false);
      let b = localDay(f.to, true);
      if (a === null && b === null) return null;
      // Ends given the wrong way round: the days between them.
      if (a !== null && b !== null && a >= b) [a, b] = [localDay(f.to, false) as number, localDay(f.from, true) as number];
      return [a ?? -Infinity, b ?? Infinity];
    }
    default: return null;
  }
}

/** The file's model and serial as the instrument filter knows them ('' for a file of no instrument). */
export const whoOf = (f: Pick<StoredFile, 'model' | 'serial'>): string => (f.model === '' ? '' : `i:${f.model}:${f.serial}`);

type Listed = Pick<StoredFile, 'kind' | 'model' | 'serial' | 'name' | 'size' | 'started' | 'ended'> & { stored?: number };

/** BL552: what a file takes in the browser's storage (the compressed size of a file kept compressed): Size sorts by it. */
const storedOf = (f: Listed): number => f.stored ?? f.size;

/**
 * The file is shown under the filter at `now`. A file is in a time window when any of its span (start to close, or
 * to now while it is open) is: "Today" keeps a log started last night that ran into today. `extra` gives more words
 * to search in (the instrument's nickname, the kind's words in the page's language).
 */
export function fileMatches(f: Listed, filter: FileFilter, now: number, extra = ''): boolean {
  if (filter.kind !== '' && f.kind !== filter.kind) return false;
  if (filter.who !== '') {
    if (filter.who.startsWith('m:') ? f.model !== filter.who.slice(2) : whoOf(f) !== filter.who) return false;
  }
  const w = dateWindow(filter, now);
  if (w !== null) {
    const end = f.ended > 0 ? f.ended : Math.max(now, f.started);
    if (f.started >= w[1] || end < w[0]) return false;
  }
  const want = words(filter.text);
  if (want.length > 0) {
    const hay = fold(`${f.name} ${f.model} ${f.serial} ${extra}`);
    for (const x of want) if (!hay.includes(x)) return false;
  }
  return true;
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * The files in the sort's order (a new array; stable). Equal keys go newest first, then by name. Sorting by
 * instrument, the files of no instrument (events, combined, debug) stay after the instruments' either way.
 */
export function sortFiles<T extends Listed>(files: readonly T[], sort: FileSort): T[] {
  const sign = sort.desc ? -1 : 1;
  const tie = (a: T, b: T): number => b.started - a.started || byName.compare(a.name, b.name);
  const cmp = (a: T, b: T): number => {
    switch (sort.by) {
      case 'name': return sign * byName.compare(a.name, b.name) || b.started - a.started;
      case 'size': return sign * (storedOf(a) - storedOf(b)) || tie(a, b);
      case 'instrument': {
        if ((a.model === '') !== (b.model === '')) return a.model === '' ? 1 : -1;
        return sign * (byName.compare(a.model, b.model) || byName.compare(a.serial, b.serial)) || tie(a, b);
      }
      default: return sign * (a.started - b.started) || byName.compare(a.name, b.name);
    }
  };
  return [...files].sort(cmp);
}

/** What the filters can offer, from the files listed: their kinds, models and instruments (sorted). */
export function choicesOf(files: readonly Listed[]): { kinds: FileKind[]; models: string[]; instruments: { model: string; serial: string }[] } {
  const kinds = new Set<FileKind>();
  const models = new Set<string>();
  const inst = new Map<string, { model: string; serial: string }>();
  for (const f of files) {
    kinds.add(f.kind);
    if (f.model === '') continue;
    models.add(f.model);
    inst.set(whoOf(f), { model: f.model, serial: f.serial });
  }
  return {
    kinds: FILE_KINDS.filter((k) => kinds.has(k)),
    models: [...models].sort(byName.compare),
    instruments: [...inst.values()].sort((a, b) => byName.compare(a.model, b.model) || byName.compare(a.serial, b.serial)),
  };
}
