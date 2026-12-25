/**
 * L6a: the INL & DNL analyser's page state. The core runs in a worker (lib/inl/worker, made on the first open with
 * `await import`, so the first load carries none of it); this hook sends it files, the grouping edits and the
 * settings, and keeps what comes back: the logs (`LogsPayload`) and the results (`AnalysePayload`).
 *
 * What the visitor changes by hand (grouping edits, names, colours, the P/N pair, typed clocks, pairs not wanted) is
 * one `InlEditState`; every change is one undo entry with a label (architecture.md §5), opening and closing files are
 * not. A pair is suggested by analysing the first two logs by name as P and N until the visitor accepts or dismisses
 * it (D18); its clock is N's fitted onto P's unless typed (D19).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LogClock, Selection, VisitEdit } from '../../lib/inl/types';
import type { AnalysePayload, FileInput, FixtureRequestName, GroupEdit, InlSettingsV1, LogInfo, LogsPayload, OverviewLaneSpec, OverviewPayload, PairSpec } from '../../lib/inl/worker/protocol';
import type { InlClient, InlJob } from '../../lib/inl/worker/client';
import type { openInlClient as OpenInlClientFn } from '../../lib/inl/worker/spawn';
import type * as SynthModule from '../../lib/inl/synth';
import { inlWaits } from '../../lib/inl/waits';
import { applyOwn, applyStages, EMPTY_STAGES, type OwnStages, type StageEdit } from './stageEdit';
import { applyLinks, linkedLogs, type LogLinks } from './links';
import type { KindLook, PlotsState } from '../../lib/inl/plot/plotState';
import type { HeadDoc } from '../../lib/inl/headline/config';
import { NO_ADC, runAdc, type AdcEdit, type AdcState } from './adcRuns';
import type * as FreeableModule from '../../lib/inl/freeable';
import { FIRST_PAIR } from '../../lib/inl/pairLane';
import { withoutRemoved } from '../../lib/inl/removed';
import type { TimeCorrection } from '../../lib/inl/timeCorrection';
import type { PairEdit } from '../../lib/inl/pairId';

export interface InlEditState {
  edits: GroupEdit[];
  /** Shown names by log id (the core's names otherwise). */
  names: Record<string, string>;
  /** Palette index or (P5a, D53) a hex colour by log id (the log's place otherwise). */
  colours: Record<string, number | string>;
  /** Accepted P/N pairs, each log in one of them (K24c, BL251: with ids of their own, lib/inl/pairId.ts). */
  pairs: PairEdit[];
  /** Typed clocks of N by pair key `p|n` (fitted otherwise). */
  clocks: Record<string, LogClock>;
  /** Pair keys the visitor said are not pairs. */
  dismissed: string[];
  /** L6b: the chosen range and excluded ranges by log id, on the log's own clock (D11; null: from the start, to the end). */
  selections: Record<string, LogSelectionEdit>;
  /** L6b, D11: flagged readings let in (left out by default). */
  flagsIn: boolean;
  /** L7a: the stage settings typed in the Inspector (automatic where left out). */
  stages: StageEdit;
  /** L7b: hand edits of each log's visits (exclude, split, merge), in order, keyed by time on the log's own clock. */
  visitEdits: Record<string, VisitEdit[]>;
  /** L12b: the reference, code and auxiliary logs of each analysed log, by its id (none in a state made before L12b). */
  links?: Record<string, LogLinks>;
  /** L11b: the typed test of each log (mode, histogram input) by its id; automatic where left out. */
  adc?: Record<string, AdcEdit>;
  /** K27a (BL881): the typed time correction of each log by its id (lib/inl/timeCorrection.ts); none where left out. The
   *  selections, visit edits and typed clocks above are on the corrected clock. */
  times?: Record<string, TimeCorrection>;
  /** K24c (BL256): the Steps and Levels settings a log has of its own, by its id (stageEdit.ts); none where left out. */
  own?: Record<string, OwnStages>;
  /**
   * V4b-2 (D37): the charts' looks per chart kind (hidden traces, colours, legend place) and V5's annotations, so each
   * change is an undo entry; `views` stay empty here (views are not undone, plotViews.ts). A change of only this field
   * draws again without analysing again. Close all keeps the looks (they are kept per browser too).
   */
  plots?: PlotsState;
  /**
   * H2b (D43): the headline strip's tiles, units, limits, reference and `chosen` (headState.ts holds its views,
   * collapse and the meter view, outside undo), so each change is one undo entry. Like the looks, a change of only this
   * field analyses nothing again, and Close all keeps it.
   */
  head?: HeadDoc;
}

/** The plots state holding only these looks. */
export const looksPlots = (looks: Readonly<Record<string, KindLook>>): PlotsState => ({ views: {}, looks, notes: {} });

/** Whether two edits differ in nothing but their plots and headline (H2b), which analyse nothing again. */
const VIEW_KEYS = new Set(['plots', 'head']);
function onlyPlots(a: InlEditState, b: InlEditState): boolean {
  if (a.plots === b.plots && a.head === b.head) return false;
  const ka = Object.keys(a).filter((k) => !VIEW_KEYS.has(k));
  const kb = Object.keys(b).filter((k) => !VIEW_KEYS.has(k));
  return ka.length === kb.length && ka.every((k) => (a as unknown as Record<string, unknown>)[k] === (b as unknown as Record<string, unknown>)[k]);
}

export interface LogSelectionEdit {
  fromMs: number | null;
  toMs: number | null;
  exclusions: Array<[number, number]>;
  /** K24c (BL255): `fromMs` and `toMs` are this log's own; the shared range leaves them alone (rangeOps.ts). */
  own?: true;
}

export const EMPTY_SELECTION: LogSelectionEdit = { fromMs: null, toMs: null, exclusions: [] };

export const EMPTY_EDIT: InlEditState = { edits: [], names: {}, colours: {}, pairs: [], clocks: {}, dismissed: [], selections: {}, flagsIn: false, stages: EMPTY_STAGES, visitEdits: {} };
const UNDO_MAX = 100;

export interface UndoEntry {
  state: InlEditState;
  label: string;
}

export type InlPhase = 'empty' | 'opening' | 'ready';

export interface InlSession {
  phase: InlPhase;
  logs: LogsPayload | null;
  result: AnalysePayload | null;
  /** True while an analysis runs (the result shown is from before). */
  busy: boolean;
  error: string | null;
  cancelled: boolean;
  /** L11b: each log's ADC test (detected mode, result) and the logs in an ADC mode, left out of the DAC analysis. */
  adc: AdcState;
  /** L11b: every log is in an ADC mode (or used by one), so no DAC analysis runs. */
  noDac: boolean;
  /** `worker` or `page` once the core runs. */
  host: 'worker' | 'page' | null;
  edit: InlEditState;
  /** W5a (D59): the edit as shown and analysed, `withoutRemoved(edit, logs.removed)`: what names a removed log is left
   *  out while the remove holds (`edit` itself when nothing is removed). Read it, never commit from it. */
  view: InlEditState;
  /** The first pair: accepted, or the suggestion being tried (`candidate`). */
  pairKey: string | null;
  candidate: boolean;
  /** K24c (BL251): every pair analysed, the accepted ones first (logLook.ts' `pairsOf` reads it). */
  pairs?: readonly PairRef[];
  undoLabel: string | null;
  redoLabel: string | null;
  openFiles(files: ReadonlyArray<File | FileInput>): void;
  openText(text: string): void;
  openExample(): void;
  closeAll(): void;
  commit(label: string, next: InlEditState): void;
  /** V4b-2: a change worked out from the edit as it is now (several in one tick each see the one before). */
  commitWith(label: string, f: (cur: InlEditState) => InlEditState): void;
  /** K27a: the core, once it runs, for a question of a lazy part's own (the settling of one step). */
  core(): Promise<InlClient> | null;
  /** L6b: min/max per column over a span (null when no core runs yet or the logs changed meanwhile). */
  overview(fromMs: number, toMs: number, width: number, lanes: OverviewLaneSpec[]): Promise<OverviewPayload | null>;
  undo(): void;
  redo(): void;
  /**
   * L10: the stage settings new files start with (kept per browser): the edit of a page with nothing open and after
   * Close all. Applied at once (no undo entry) while nothing has been changed by hand.
   */
  setBase(stages: StageEdit, flagsIn: boolean, adc?: Record<string, AdcEdit>, times?: Record<string, TimeCorrection>, own?: Record<string, OwnStages>): void;
  /** V4b-2: the looks kept in this browser, read when the page opens: the looks of the edit (no undo entry). */
  setBaseLooks(looks: Readonly<Record<string, KindLook>>): void;
  /** H2b: the headline kept in this browser, read when the page opens: the edit's `head` (no undo entry). */
  setBaseHead(head: HeadDoc): void;
}

/** L10: told after each successful open (S6: also one that read no log) with the files given and what the core made of them. */
export type OpenedListener = (files: ReadonlyArray<File | FileInput>, payload: LogsPayload) => void;

/** The id of the pair only suggested: no source has it. */
export const SUGGESTED = 'suggested';

export const pairKeyOf = (p: string, n: string) => `${p}|${n}`;

/** K24c (BL251): a pair analysed: its source id (`pair` for the first), its key `p|n`, and whether it is only suggested. */
export interface PairRef {
  id: string;
  key: string;
  candidate: boolean;
}

/** The two halves' letters or signs in the names of a pair's logs. */
const HALVES: Readonly<Record<string, string>> = { a: 'b', b: 'a', p: 'n', n: 'p', '+': '-', '-': '+' };
/** Among several free logs, the one named as `a` but for the half ("A0" and "B0"), else the next one by name. */
function otherHalf(a: LogInfo, rest: readonly LogInfo[]): LogInfo {
  const x = a.name.toLowerCase();
  return rest.find((b) => {
    const y = b.name.toLowerCase();
    if (y.length !== x.length) return false;
    const at = [...x].flatMap((c, i) => (c === y[i] ? [] : [i]));
    return at.length === 1 && HALVES[x[at[0]]] === y[at[0]];
  }) ?? rest[0];
}

/** The settings for `analyse` and the pairs analysed: the accepted ones, then the suggestion to try among the free logs. */
export function settingsFor(edit: InlEditState, logs: readonly LogInfo[], adcIds: ReadonlySet<string> = new Set()): { settings: InlSettingsV1; pairKey: string | null; candidate: boolean; pairs: PairRef[] } {
  const ids = new Set(logs.map((l) => l.id));
  // L12b: a log used as another's reference, code or auxiliary log is neither analysed nor paired; L11b: nor a log in an ADC mode.
  const used: Map<string, unknown> = linkedLogs(edit.links, ids);
  for (const id of adcIds) if (ids.has(id)) used.set(id, null);
  const spec = (p: string, n: string): PairSpec => {
    const typed = edit.clocks[pairKeyOf(p, n)];
    return typed ? { p, n, settings: { useClock: typed } } : { p, n };
  };
  // K24c (BL251): every accepted pair, the one with the id `pair` first; no log in two.
  const pairs: PairSpec[] = [];
  const refs: PairRef[] = [];
  for (const q of [...edit.pairs].sort((u, v) => Number(!!u.as) - Number(!!v.as))) {
    if (!ids.has(q.p) || !ids.has(q.n) || q.p === q.n || used.has(q.p) || used.has(q.n)) continue;
    used.set(q.p, null);
    used.set(q.n, null);
    pairs.push(spec(q.p, q.n));
    refs.push({ id: q.as ?? FIRST_PAIR, key: pairKeyOf(q.p, q.n), candidate: false });
  }
  // One suggestion at a time, among the logs left over: the first by name with its other half; past two that are not a pair.
  const free = logs.filter((l) => !used.has(l.id)).sort((x, y) => x.name.localeCompare(y.name, 'en', { numeric: true }));
  while (free.length >= 2 && pairs.length < 8) {
    const a = free.shift()!;
    const b = otherHalf(a, free);
    free.splice(free.indexOf(b), 1);
    if (edit.dismissed.includes(pairKeyOf(a.id, b.id))) continue;
    pairs.push(spec(a.id, b.id));
    refs.push({ id: SUGGESTED, key: pairKeyOf(a.id, b.id), candidate: true });
    break;
  }
  const settings: InlSettingsV1 = { v: 1 };
  if (pairs.length) settings.pairs = pairs;
  // L6b: the range, exclusions and the flags filter go to the selection stage (D11).
  for (const [id, sel] of Object.entries(edit.selections)) {
    if (!ids.has(id)) continue;
    const s: Partial<Selection> = {};
    if (sel.fromMs !== null) s.fromMs = sel.fromMs;
    if (sel.toMs !== null) s.toMs = sel.toMs;
    if (sel.exclusions.length) s.exclusions = sel.exclusions.map(([a, b]): [number, number] => [a, b]);
    if (Object.keys(s).length) (settings.logs ??= {})[id] = { selection: s };
  }
  if (edit.flagsIn) settings.defaults = { selection: { flagMask: 0 } };
  // L7b: the visit edits go to the visits stage (between steps and levels).
  for (const [id, list] of Object.entries(edit.visitEdits)) {
    if (!ids.has(id) || !list.length) continue;
    ((settings.logs ??= {})[id] ??= {}).visits = list.map((e) => ({ ...e }));
  }
  applyStages(settings, edit.stages);
  applyOwn(settings, edit.own, ids);
  applyLinks(settings, edit.links, ids);
  if (adcIds.size) settings.only = (settings.only ?? [...ids]).filter((id) => !adcIds.has(id));
  return { settings, pairKey: refs[0]?.key ?? null, candidate: !!refs[0]?.candidate, pairs: refs };
}

const sameEdits = (a: GroupEdit[], b: GroupEdit[]) => JSON.stringify(a) === JSON.stringify(b);

function text(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** K27a: whether two sets of time corrections are the same (another order of logs counts as another: grouped once more). */
const sameTimes = (a: InlEditState['times'], b: InlEditState['times']) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

export function useInlSession(onOpened?: OpenedListener): InlSession {
  const [phase, setPhase] = useState<InlPhase>('empty');
  const [logs, setLogs] = useState<LogsPayload | null>(null);
  const [result, setResult] = useState<AnalysePayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [host, setHost] = useState<'worker' | 'page' | null>(null);
  const [adc, setAdc] = useState<AdcState>(NO_ADC);
  const [noDac, setNoDac] = useState(false);
  const adcRef = useRef<AdcState>(NO_ADC);
  const [edit, setEdit] = useState<InlEditState>(EMPTY_EDIT);
  const [pair, setPair] = useState<{ key: string | null; candidate: boolean; pairs?: PairRef[] }>({ key: null, candidate: false });
  const [past, setPast] = useState<UndoEntry[]>([]);
  const [future, setFuture] = useState<UndoEntry[]>([]);

  const clientRef = useRef<Promise<InlClient> | null>(null);
  const jobRef = useRef<InlJob<AnalysePayload> | null>(null);
  const genRef = useRef(0);
  const editRef = useRef(edit);
  editRef.current = edit;
  const logsRef = useRef(logs);
  logsRef.current = logs;
  const openedRef = useRef(onOpened);
  openedRef.current = onOpened;
  const baseRef = useRef<InlEditState>(EMPTY_EDIT);
  const pastLen = useRef(0);
  // K27a: the time corrections the core holds (null: not known, sent again with the next change).
  const sentTimes = useRef<InlEditState['times'] | null>(undefined);

  const client = useCallback((): Promise<InlClient> => {
    if (!clientRef.current) {
      const forceLocal = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('inlHost') === 'local';
      // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
      clientRef.current = (import('../../lib/inl/worker/spawn') as Promise<{ openInlClient: typeof OpenInlClientFn }>).then(async ({ openInlClient }) => {
        const c = await openInlClient({ waits: inlWaits, forceLocal });
        setHost(c.kind === 'worker' ? 'worker' : 'page');
        return c;
      });
    }
    return clientRef.current;
  }, []);

  useEffect(() => () => {
    jobRef.current?.cancel();
    void clientRef.current?.then((c) => c.dispose());
  }, []);

  /** Analyses with `state` over `list` (cancelling the analysis before); stale replies are dropped. */
  const analyse = useCallback(async (stored: InlEditState, list: readonly LogInfo[], removed: readonly string[]) => {
    // W5a (D59): the view of the edit while a remove holds (lib/inl/removed.ts), so a removed log is neither paired nor
    // suggested and its typed settings are left out; Undo of the remove analyses the stored edit again.
    const state = withoutRemoved(stored, removed);
    const gen = ++genRef.current;
    jobRef.current?.cancel();
    jobRef.current = null;
    if (list.length === 0) {
      setResult(null);
      setBusy(false);
      setPair({ key: null, candidate: false });
      adcRef.current = NO_ADC;
      setAdc(NO_ADC);
      setNoDac(false);
      return;
    }
    const c = await client();
    if (gen !== genRef.current) return;
    setBusy(true);
    setCancelled(false);
    try {
      // L11b: each log's test first (detection is quick), so a log in an ADC mode is never analysed as a DAC.
      const a = await runAdc(c, state, list, adcRef.current, logsRef.current?.parts, () => gen === genRef.current);
      if (gen !== genRef.current) return;
      adcRef.current = a;
      setAdc(a);
      const { settings, pairKey, candidate, pairs } = settingsFor(state, list, new Set(a.ids));
      if (settings.only && settings.only.length === 0) {
        setResult(null);
        setPair({ key: null, candidate: false });
        setNoDac(true);
        setError(null);
        return;
      }
      setNoDac(false);
      const job = c.analyse(settings);
      jobRef.current = job;
      const r = await job.result;
      if (gen !== genRef.current) return;
      setResult(r);
      setPair({ key: pairKey, candidate, pairs });
      setError(null);
    } catch (e) {
      if (gen !== genRef.current) return;
      if (e instanceof Error && e.name === 'InlCancelledError') setCancelled(true);
      else setError(text(e));
    } finally {
      if (gen === genRef.current) {
        setBusy(false);
        jobRef.current = null;
      }
    }
  }, [client]);

  const took = useCallback((p: LogsPayload) => {
    // K27a: corrections kept from before (settings, a session) that came after the files were asked for.
    if (p.logs.length && (sentTimes.current === null || !sameTimes(editRef.current.times, sentTimes.current))) {
      const times = editRef.current.times;
      sentTimes.current = times;
      void client().then((c) => c.group(editRef.current.edits, times ?? {}).result).then(took, (e) => {
        sentTimes.current = null;
        setError(text(e));
      });
      return;
    }
    setLogs(p);
    setPhase(p.logs.length ? 'ready' : 'empty');
    void analyse(editRef.current, p.logs, p.removed);
  }, [analyse, client]);

  const openFiles = useCallback((input: ReadonlyArray<File | FileInput>) => {
    if (input.length === 0) return;
    // S6 (BL512): bytes (the example, pasted text) go to the core as a Blob, copied once here, not transferred: a
    // transferred buffer is empty afterwards, and the recent logs kept such files as 0 B, so Continue had nothing to open.
    const files = input.map((f) => (f instanceof Blob || f.data instanceof Blob ? f : { ...f, data: new Blob([f.data as BlobPart]) }));
    setPhase((ph) => (ph === 'ready' ? ph : 'opening'));
    setError(null);
    void (async () => {
      try {
        const c = await client();
        const times = editRef.current.times;
        sentTimes.current = times;
        const p = await c.open(files, {}, times ?? {}).result;
        took(p);
        openedRef.current?.(files, p);
      } catch (e) {
        sentTimes.current = null;
        setError(text(e));
        setPhase(logsRef.current?.logs.length ? 'ready' : 'empty');
      }
    })();
  }, [client, took]);

  const openText = useCallback((t: string) => {
    const n = (logsRef.current?.parts.filter((x) => x.fileName.startsWith('pasted')).length ?? 0) + 1;
    openFiles([{ name: `pasted-${n}.csv`, data: new TextEncoder().encode(t), lastModified: Date.now() }]);
  }, [openFiles]);

  const openExample = useCallback(() => {
    setPhase((ph) => (ph === 'ready' ? ph : 'opening'));
    void (async () => {
      // D15: the owner-like pair, built here as HMC8012 text and read through the same path as a dropped file.
      // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
      const S = (await import('../../lib/inl/synth')) as typeof SynthModule;
      const { p, n } = S.synthPair(S.ownerPairSpec({ dwell: 300, runs: 3, filesPerLog: 2 }));
      const enc = new TextEncoder();
      const now = Date.now();
      openFiles([...p.files, ...n.files].map((f) => ({ name: f.name, data: enc.encode(f.text), lastModified: now })));
    })().catch((e) => {
      setError(text(e));
      setPhase('empty');
    });
  }, [openFiles]);

  const core = useCallback(() => clientRef.current, []);

  const overview = useCallback(async (fromMs: number, toMs: number, width: number, lanes: OverviewLaneSpec[]): Promise<OverviewPayload | null> => {
    if (!clientRef.current || !lanes.length) return null;
    try {
      const c = await clientRef.current;
      return await c.overview(fromMs, toMs, width, lanes).result;
    } catch {
      return null;
    }
  }, []);

  // L6b: `?inlFixture=10M` (or 1M) opens a synthetic log made in the core: the harness's 10M log for B-PAN; L8c: `flags`, runs up and down; L12b: `drift`, a drift log with its reference, code and temperature logs; L11b: `adc`, an 8-bit sine histogram with code 77 missing (adc-sine) and a 6-bit stepped test (adc-in with its code log adc-code, code 20 missing).
  useEffect(() => {
    const name = new URLSearchParams(window.location.search).get('inlFixture');
    if (name !== '1M' && name !== '10M' && name !== 'flags' && name !== 'drift' && name !== 'adc') return;
    setPhase('opening');
    void (async () => {
      try {
        const c = await client();
        took(await c.fixture(name as FixtureRequestName).result);
      } catch (e) {
        setError(text(e));
        setPhase('empty');
      }
    })();
  }, [client, took]);

  const closeAll = useCallback(() => {
    genRef.current++;
    jobRef.current?.cancel();
    jobRef.current = null;
    setLogs(null);
    setResult(null);
    adcRef.current = NO_ADC;
    setAdc(NO_ADC);
    setNoDac(false);
    setBusy(false);
    setError(null);
    setPhase('empty');
    const looks = editRef.current.plots?.looks;
    if (looks && Object.keys(looks).length) baseRef.current = { ...baseRef.current, plots: looksPlots(looks) };
    const head = editRef.current.head;
    if (head) baseRef.current = { ...baseRef.current, head };
    setEdit(baseRef.current);
    editRef.current = baseRef.current;
    setPast([]);
    setFuture([]);
    setPair({ key: null, candidate: false });
    sentTimes.current = undefined;
    void clientRef.current?.then((c) => c.close(null).result.catch(() => {}));
  }, []);

  /** Puts `next` in place: regroups when the edits or (K27a, with logs open) the time corrections changed, then analyses. */
  const apply = useCallback((next: InlEditState, prev: InlEditState) => {
    setEdit(next);
    editRef.current = next;
    if (onlyPlots(next, prev)) return;
    const timed = !!logsRef.current?.logs.length && (sentTimes.current === null || !sameTimes(next.times, sentTimes.current));
    if (timed || !sameEdits(next.edits, prev.edits)) {
      sentTimes.current = next.times;
      void (async () => {
        try {
          const c = await client();
          const p = await c.group(next.edits, next.times ?? {}).result;
          // K27a: still wanted when only something else (a setting, a look) changed while the core was busy.
          const cur = editRef.current;
          if (!sameEdits(cur.edits, next.edits) || !sameTimes(cur.times, next.times)) return;
          setLogs(p);
          // W5a: removing the last log gives the start view; Undo of it the studio again.
          setPhase(p.logs.length ? 'ready' : 'empty');
          void analyse(cur, p.logs, p.removed);
        } catch (e) {
          sentTimes.current = null;
          setError(text(e));
        }
      })();
    } else void analyse(next, logsRef.current?.logs ?? [], logsRef.current?.removed ?? []);
  }, [analyse, client]);

  const commit = useCallback((label: string, next: InlEditState) => {
    const prev = editRef.current;
    setPast((s) => [...s.slice(-(UNDO_MAX - 1)), { state: prev, label }]);
    setFuture([]);
    apply(next, prev);
  }, [apply]);

  const commitWith = useCallback((label: string, f: (cur: InlEditState) => InlEditState) => commit(label, f(editRef.current)), [commit]);

  const undo = useCallback(() => {
    const last = past[past.length - 1];
    if (!last) return;
    const cur = editRef.current;
    setPast(past.slice(0, -1));
    setFuture((f) => [...f, { state: cur, label: last.label }]);
    apply(last.state, cur);
  }, [past, apply]);

  const redo = useCallback(() => {
    const last = future[future.length - 1];
    if (!last) return;
    const cur = editRef.current;
    setFuture(future.slice(0, -1));
    setPast((s) => [...s, { state: cur, label: last.label }]);
    apply(last.state, cur);
  }, [future, apply]);

  // K10 (BL463): once the undo history is full, the parts of the removes no undo step reaches are freed in the core
  // (`close`), and those removes are dropped from every state (lib/inl/freeable.ts; K27a: also with joins, splits and
  // moves in reach, when every state keeps the same logs without them).
  const freeing = useRef(false);
  useEffect(() => {
    if (past.length < UNDO_MAX || freeing.current || !clientRef.current) return;
    const states = [...past.map((e) => e.state), ...future.map((e) => e.state), editRef.current];
    // A remove in every state is needed at all; the check itself loads only then.
    if (!states.every((q) => q.edits.some((e) => e.kind === 'remove'))) return;
    const held = logsRef.current?.parts ?? [];
    freeing.current = true;
    void (async () => {
      try {
        // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
        const F = (await import('../../lib/inl/freeable')) as typeof FreeableModule;
        const r = await F.free(states, held, await clientRef.current!);
        if (!r || !logsRef.current) return; // Nothing to free, or Close all meanwhile
        setPast(r.dropAll);
        setFuture(r.dropAll);
        setEdit((editRef.current = r.drop(editRef.current)));
        setLogs(r.logs);
      } catch {
        // The parts stay held until Close all, as before K10.
      } finally {
        freeing.current = false;
      }
    })();
  }, [past, future]);

  pastLen.current = past.length;
  const setBase = useCallback((stages: StageEdit, flagsIn: boolean, adc?: Record<string, AdcEdit>, times?: Record<string, TimeCorrection>, own?: Record<string, OwnStages>) => {
    const b = baseRef.current;
    if (b.stages === stages && b.flagsIn === flagsIn && b.adc === adc && b.times === times && b.own === own) return;
    const cur = editRef.current;
    const untouched = cur === baseRef.current && pastLen.current === 0;
    const { plots, head } = baseRef.current;
    baseRef.current = { ...EMPTY_EDIT, stages, flagsIn, ...(adc ? { adc } : {}), ...(times ? { times } : {}), ...(own ? { own } : {}), ...(plots ? { plots } : {}), ...(head ? { head } : {}) };
    if (untouched) apply(baseRef.current, cur);
  }, [apply]);
  const setBaseLooks = useCallback((looks: Readonly<Record<string, KindLook>>) => {
    const cur = editRef.current;
    const untouched = cur === baseRef.current;
    baseRef.current = { ...baseRef.current, plots: looksPlots(looks) };
    if (untouched || !cur.plots) apply(untouched ? baseRef.current : { ...cur, plots: looksPlots(looks) }, cur);
  }, [apply]);
  const setBaseHead = useCallback((head: HeadDoc) => {
    const cur = editRef.current;
    const untouched = cur === baseRef.current;
    baseRef.current = { ...baseRef.current, head };
    if (untouched || !cur.head) apply(untouched ? baseRef.current : { ...cur, head }, cur);
  }, [apply]);

  const view = useMemo(() => withoutRemoved(edit, logs?.removed ?? []), [edit, logs]);

  return {
    phase, logs, result, busy, error, cancelled, host, edit, view, setBase, setBaseLooks, setBaseHead, adc, noDac,
    pairKey: pair.key, candidate: pair.candidate, pairs: pair.pairs,
    undoLabel: past.length ? past[past.length - 1].label : null,
    redoLabel: future.length ? future[future.length - 1].label : null,
    openFiles, openText, openExample, closeAll, commit, commitWith, core, overview, undo, redo,
  };
}
