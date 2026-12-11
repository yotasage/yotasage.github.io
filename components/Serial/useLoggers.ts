// S5c2's page logic for loggers (D150–D158): the entries the settings hub keeps under `serial.loggers` (every add,
// edit, start, stop, colour and delete is one undo entry through S5b's history), the worker's loggers brought in line
// with them (`planLoggers`, so undo and redo only change entries), their live states, counters and journal files for
// the panel (at most four updates a second, outside React's tree), the editor's draft with its live preview (regexes
// tried first in S4c's trial worker, D45/D113; then a LoggerSet over a MemorySink on the page), "Log this value"
// (suggestRule) and Record (D28, with "include the lines already shown").
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import type { JournalEntry } from '../../lib/serial/logger/journal';
import type { LoggerSpec } from '../../lib/serial/logger/logger';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { ListCapture } from '../../lib/serial/page/captureList';
import type { LoggerDest, LoggerEntry, Placed, PortRef } from '../../lib/serial/page/loggers';
import { unsavedLines } from '../../lib/serial/page/logs';
import type { LoggerPreview, PreviewLine } from '../../lib/serial/page/loggerPreview';
import { portKey } from '../../lib/serial/page/readingSettings';
import type { UndoHistory } from '../../lib/serial/page/undo';
import type { Settings, SettingsHub } from '../../lib/serial/settings';
import type { LoggerInfo } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import { shownPort } from '../../lib/serial/simPorts';
import { CURATED_SWATCHES } from '../../lib/ui/swatches';
import type { WaitHandle } from '../../lib/waits/registry';
import type { SourceEntry, ValuePick } from './types';
import { waits } from './waits';
import { useLogs } from './useLogs';
import { loadModel, model } from './modelLoad';

type PreviewModule = typeof import('../../lib/serial/page/loggerPreview');
type SpawnModule = typeof import('../../lib/serial/worker/spawn');

/** The editor's preview lines (B-PREVIEW, D155) and how long the draft rests before it is tried. */
export const PREVIEW_LINES = 200;
const PREVIEW_DELAY = 150;
const LIVE_MS = 250;
const PALETTE = CURATED_SWATCHES.map((s) => s.hex);

export interface LoggersDeps {
  t: TFunc;
  hub: SettingsHub;
  settings: Settings;
  history: UndoHistory;
  clientRef: MutableRefObject<SerialClient | null>;
  /** Changes when the client is made (S5a1's `engine`). */
  engine: string | null;
  sources: readonly SourceEntry[];
  states: Readonly<Record<string, string>>;
  /** U4a (D442): sources whose reading is paused; their loggers show "File open, waiting for <port>". */
  paused?: Readonly<Record<string, number>>;
  mirrors: Readonly<Record<string, SourceMirror>>;
  active: string | null;
  say: (text: string, kind?: 'info' | 'error') => void;
  /** Shows the Inspector (the editor's place). */
  openInspector: () => void;
}

/** The editor's preview state (D155, D156). */
export type PreviewState =
  | { kind: 'idle' }
  | { kind: 'trying'; where: string }
  | { kind: 'ok'; result: LoggerPreview; untried: boolean }
  /** A regex took the trial's whole second on one line: named, never saved (D45, D156). */
  | { kind: 'runaway'; where: string; line: number; text: string; ms: number }
  | { kind: 'error'; where: string; message: string }
  | { kind: 'nolines' };

export interface Draft {
  entry: LoggerEntry;
  isNew: boolean;
  /** The saved entry's JSON (for "changed"), '' for a new one. */
  base: string;
  /** S5c3 (D166): capture columns this new logger pins to the values strip when it is saved. */
  pin?: string[];
  /** U2b (R14, D397, D398): made with no port shown (New logger, Record): the editor picks the first port it lists and
   * asks the visitor to check it; `record` says it was Record. */
  ask?: 'new' | 'record';
  /** V2a (D562): captures made for it ("Log this value") that join the list when it is saved. */
  add?: ListCapture[];
  /** V4 (D601): "New capture…" opened the builder: the list's capture ids then. The first capture the list gains has
   * its values picked in this draft. */
  waitFor?: string[];
}

/** U2b: a draft's port before the editor has chosen one (no port shown, D397). */
const NO_PORT: PortRef = { key: '', name: '' };

/** Live data of the panel, outside React's tree (a batch can bring logger counters every frame). */
export class LoggerLive {
  infos = new Map<string, LoggerInfo>();
  /** Journal files by logger name, newest last (D10 names; S5e's Logs list will read the same). */
  files = new Map<string, JournalEntry[]>();
  private version = 0;
  private timer = 0;
  private readonly fns = new Set<() => void>();
  subscribe = (fn: () => void): (() => void) => {
    this.fns.add(fn);
    return () => {
      this.fns.delete(fn);
    };
  };
  get = (): number => this.version;
  changed(now = false): void {
    if (now) {
      window.clearTimeout(this.timer);
      this.timer = 0;
      this.version++;
      for (const f of [...this.fns]) f();
      return;
    }
    if (this.timer) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.version++;
      for (const f of [...this.fns]) f();
    }, LIVE_MS);
  }
  dispose(): void {
    window.clearTimeout(this.timer);
  }
}

const specJson = (s: LoggerSpec): string => JSON.stringify(s);

export function useLoggers(d: LoggersDeps) {
  const { t, hub, settings, history, clientRef, engine, sources, states, mirrors, active, say, openInspector } = d;
  const list = settings.loggers.list;
  const [live] = useState(() => new LoggerLive());
  const [draft, setDraftState] = useState<Draft | null>(null);
  const [preview, setPreview] = useState<PreviewState>({ kind: 'idle' });
  const placed = useRef(new Map<string, Placed>());
  const byKey = useRef(new Map<number, string>());
  const historyUsed = useRef(new Set<string>());
  /** Entries the worker refused (a bad column): their spec JSON, so they are not tried again until edited. */
  const refused = useRef(new Map<string, string>());
  const [refusals, setRefusals] = useState<Record<string, string>>({});
  /** V2a: the plan's entries (loggers in the engine's form and the watches), each tile's watch and column, and the
   * loggers left out for a value the list lacks (D556), by id with the names. */
  const planned = useRef<LoggerEntry[]>([]);
  const feeds = useRef<Record<string, { id: string; column: string }>>({});
  const [blocked, setBlocked] = useState<Record<string, string[]>>({});
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const mirrorsRef = useRef(mirrors);
  mirrorsRef.current = mirrors;
  const listRef = useRef(list);
  listRef.current = list;
  const tRef = useRef(t);
  tRef.current = t;
  // S5e1: the folder, Firefox's downloads and the Logs list; a folder logger gets downloads where no folder can be picked.
  const logs = useLogs({ t, clientRef, engine, say });
  const canPickRef = useRef(true);
  canPickRef.current = logs.canPick;

  // --- the worker's loggers follow the entries (D153, D154) --------------------------------------------------------------
  const queue = useRef<Promise<void>>(Promise.resolve());
  const again = useRef(false);
  const busy = useRef(false);
  const reconcile = useCallback(() => {
    const c = clientRef.current;
    if (!c) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    queue.current = (async () => {
      // V2a (D560, D561): the model part plans the worker's loggers: the visitor's (a logger picking values gets them
      // as its captures; one missing a value waits, D556) and a hidden watch per port and capture its tiles use
      const m = await loadModel();
      do {
        again.current = false;
        const pl = m.plan(hub.get());
        planned.current = pl.entries;
        feeds.current = pl.feeds;
        const bl = Object.fromEntries(pl.blocked.map((b) => [b.id, b.missing]));
        setBlocked((o) => (JSON.stringify(o) === JSON.stringify(bl) ? o : bl));
        const entries = pl.entries.filter((e) => refused.current.get(e.id) !== specJson(e.spec));
        const srcs = sourcesRef.current;
        const sourceOf = (key: string): string | null => srcs.find((s) => portKey(s) === key)?.id ?? null;
        // A refused entry still placed (it was edited into a bad form) goes like a deleted one.
        const ops = m.planLoggers(entries, placed.current, sourceOf, historyUsed.current, (e) => m.effectiveDest(e.dest, canPickRef.current));
        for (const op of ops) {
          try {
            if (op.op === 'remove') {
              placed.current.delete(op.id);
              byKey.current.delete(op.key);
              live.infos.delete(op.id);
              await c.logger(op.key, 'remove', op.reason).catch(() => undefined);
            } else if (op.op === 'add') {
              const e = planned.current.find((x) => x.id === op.id);
              if (!e) continue;
              if (op.history) historyUsed.current.add(op.id);
              const key = await c.addLogger(op.spec, op.dest);
              placed.current.set(op.id, { key, source: op.source, spec: m.placedSpec(e, op.source), on: true, dest: op.dest, port: e.port });
              byKey.current.set(key, op.id);
              if (op.history) watchHistory(c, op.id, key, op.source);
            } else if (op.op === 'dest') {
              c.loggerDest(op.key, op.dest);
              const p = placed.current.get(op.id);
              if (p) p.dest = op.dest;
            } else {
              await c.logger(op.key, op.op);
              const p = placed.current.get(op.id);
              if (p) p.on = op.op === 'arm';
            }
          } catch (err) {
            const e = planned.current.find((x) => x.id === op.id);
            if (e && op.op === 'add') {
              const msg = err instanceof Error ? err.message : String(err);
              refused.current.set(e.id, specJson(e.spec));
              setRefusals((r) => ({ ...r, [e.id]: msg }));
              say(tRef.current('serialLoggers.refused', { name: e.spec.name, message: msg }), 'error');
            }
          }
        }
        live.changed();
      } while (again.current);
      busy.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientRef, hub, live, say]);

  // Record's "include the lines already shown" (D28): the wait while the old lines go into the file.
  const historyWaits = useRef(new Map<number, { w: WaitHandle; of: number; last: number; at: number }>());
  const watchHistory = (c: SerialClient, id: string, key: number, source: string) => {
    const m = mirrorsRef.current[source] ?? c.mirrors.get(source);
    const of = m ? m.end - m.first : 0;
    if (of < 1000) return;
    const name = listRef.current.find((e) => e.id === id)?.spec.name ?? '';
    historyWaits.current.set(key, { w: waits.begin({ kind: 'history', name }), of, last: 0, at: performance.now() });
  };

  useEffect(() => {
    const c = clientRef.current;
    if (!c) return undefined;
    const offL = c.on('loggers', (infos) => {
      const seen = new Set<string>();
      for (const info of infos) {
        const id = byKey.current.get(info.key);
        if (!id) continue;
        seen.add(id);
        live.infos.set(id, info);
        const h = historyWaits.current.get(info.key);
        if (h) {
          const nowMs = performance.now();
          if (info.lines !== h.last) {
            h.last = info.lines;
            h.at = nowMs;
          }
          h.w.progress(Math.min(1, info.lines / h.of), { n: Math.min(info.lines, h.of), of: h.of, unit: 'rows' });
          // caught up: every old line written, or nothing more for a second (lines the rule left out)
          if (info.lines >= h.of || info.state === 'stopped' || nowMs - h.at > 1000) {
            h.w.end();
            historyWaits.current.delete(info.key);
          }
        }
      }
      live.changed();
    });
    const offS = c.on('storage', (e) => {
      if (e.type !== 'open' && e.type !== 'close' && e.type !== 'released') return;
      const arr = live.files.get(e.entry.logger) ?? [];
      const i = arr.findIndex((x) => x.id === e.entry.id);
      if (i >= 0) arr[i] = e.entry;
      else arr.push(e.entry);
      if (arr.length > 50) arr.splice(0, arr.length - 50);
      live.files.set(e.entry.logger, arr);
      live.changed();
    });
    reconcile();
    return () => {
      offL();
      offS();
    };
  }, [clientRef, engine, live, reconcile]);

  // every change of the entries, the sources or their states
  useEffect(() => {
    reconcile();
  }, [list, settings.tiles.list, settings.captures.list, sources, states, reconcile, logs.canPick]);

  useEffect(() => () => {
    live.dispose();
    for (const h of historyWaits.current.values()) h.w.end();
  }, [live]);

  // --- changes through the hub (each one undo entry, D158) ------------------------------------------------------------
  // V2a (D506, D560): a logger that comes in with captures of its own (Record, addSpec) is in the model at once, as it
  // would be at the next load: its captures join the list and it picks their values (one undo entry with the list)
  const commit = useCallback((next: LoggerEntry[], label: string) => {
    const m = model();
    const now = hub.get();
    const r = m ? m.imported(now.captures.list, next, now.tiles.list) : null;
    if (r && JSON.stringify(r.captures) !== JSON.stringify(now.captures.list)) {
      m?.commitParts(hub, history, { captures: { list: r.captures }, loggers: { list: r.loggers }, tiles: { ...now.tiles, list: r.tiles } }, label);
      return;
    }
    if (hub.set('loggers', { list: r ? r.loggers : next }, label)) history.seal();
  }, [history, hub]);

  const nameOf = (id: string) => listRef.current.find((e) => e.id === id)?.spec.name ?? '';
  const put = useCallback((id: string, patch: Partial<LoggerEntry>, label: string) => {
    commit(listRef.current.map((e) => (e.id === id ? { ...e, ...patch } : e)), label);
  }, [commit]);

  const start = useCallback((id: string) => {
    const e = listRef.current.find((x) => x.id === id);
    if (!e) return;
    const info = live.infos.get(id);
    // on, but its stop rule stopped it: start it again by hand (no setting changed, so no undo entry)
    if (e.on && info && info.state === 'stopped') {
      const p = placed.current.get(id);
      if (p) void clientRef.current?.logger(p.key, 'arm');
      return;
    }
    put(id, { on: true }, tRef.current('serialLoggers.undo.start', { name: e.spec.name }));
  }, [clientRef, live, put]);
  const stop = useCallback((id: string) => put(id, { on: false }, tRef.current('serialLoggers.undo.stop', { name: nameOf(id) })), [put]);
  const resume = useCallback((id: string) => {
    const p = placed.current.get(id);
    if (p) void clientRef.current?.logger(p.key, 'resume');
  }, [clientRef]);
  /** S5e1 (ux.md): a logger whose lines are kept only in this browser asks before it goes (`asking`); `force` skips it. */
  const [asking, setAsking] = useState<{ id: string; name: string; lines: number } | null>(null);
  const remove = useCallback((id: string, force = false) => {
    const name = nameOf(id);
    const e = listRef.current.find((x) => x.id === id);
    const lines = e ? unsavedLines(e.dest === 'folder' && !canPickRef.current ? 'download' : e.dest, live.infos.get(id)?.records) : 0;
    if (!force && lines > 0) {
      setAsking({ id, name, lines });
      return;
    }
    setAsking(null);
    commit(listRef.current.filter((x) => x.id !== id), tRef.current('serialLoggers.undo.remove', { name }));
    setDraftState((dr) => (dr && dr.entry.id === id ? null : dr));
  }, [commit, live]);
  const cancelRemove = useCallback(() => setAsking(null), []);
  /** S5e1: where a logger saves, applied at once as its own undo entry (no new file, D180). */
  const setDest = useCallback((id: string, dest: LoggerDest) => put(id, { dest }, tRef.current('serialLogs.undo.dest', { name: nameOf(id) })), [put]);
  const setColour = useCallback((id: string, hex: string) => put(id, { colour: hex.toLowerCase() }, tRef.current('serialLoggers.undo.colour', { name: nameOf(id) })), [put]);

  // --- the editor -------------------------------------------------------------------------------------------------------
  const openDraft = useCallback((entry: LoggerEntry, isNew: boolean, pin?: string[], ask?: Draft['ask'], add?: ListCapture[]) => {
    setDraftState({ entry, isNew, base: isNew ? '' : JSON.stringify(entry), ...(pin ? { pin } : {}), ...(ask ? { ask } : {}), ...(add?.length ? { add } : {}) });
    setPreview({ kind: 'idle' });
    openInspector();
    // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
    void (import('../../lib/serial/worker/spawn') as Promise<SpawnModule>).then((m) => m.regexTrial().warm());
  }, [openInspector]);

  const edit = useCallback((id: string) => {
    const e = listRef.current.find((x) => x.id === id);
    if (e) openDraft(e, false);
  }, [openDraft]);

  const closeEditor = useCallback(() => {
    setDraftState(null);
    setPreview({ kind: 'idle' });
  }, []);

  const setDraft = useCallback((fn: (e: LoggerEntry) => LoggerEntry) => {
    setDraftState((dr) => (dr ? { ...dr, entry: fn(dr.entry) } : dr));
  }, []);
  // S5c3: the values strip's pins of a new logger (the editor's pin buttons) and who adds them when it is saved (D166)
  const setPins = useCallback((pin: string[]) => setDraftState((dr) => (dr ? { ...dr, pin } : dr)), []);
  /** V4 (D601): "New capture…": the next capture the list gains (the builder's Apply) is picked in the draft. */
  const awaitCapture = useCallback(() => setDraftState((dr) => (dr ? { ...dr, waitFor: hub.get().captures.list.map((c) => c.id) } : dr)), [hub]);

  // An undo or redo that changes the entry under an unchanged draft shows the entry as it now is; a deleted one closes.
  useEffect(() => {
    setDraftState((dr) => {
      if (!dr || dr.isNew) return dr;
      const e = list.find((x) => x.id === dr.entry.id);
      if (!e) return null;
      const now = JSON.stringify(e);
      if (now === dr.base) return dr;
      // a dirty draft keeps its edits and takes the colour, which changes at once (not through Apply)
      return JSON.stringify(dr.entry) === dr.base ? { entry: e, isNew: false, base: now } : { ...dr, entry: { ...dr.entry, colour: e.colour, on: e.on, dest: e.dest }, base: now };
    });
  }, [list]);

  /** The preview's lines: the newest PREVIEW_LINES of the port's mirror (the tail is always there, D62). */
  const linesOf = useCallback((port: string): PreviewLine[] => {
    const src = sourcesRef.current.find((s) => portKey(s) === port);
    const m = src ? mirrorsRef.current[src.id] ?? clientRef.current?.mirrors.get(src.id) : undefined;
    if (!m) return [];
    const out: PreviewLine[] = [];
    for (let n = Math.max(m.first, m.end - PREVIEW_LINES); n < m.end; n++) if (m.has(n)) out.push({ text: m.text(n), time: m.time(n), flags: m.flags(n) });
    return out;
  }, [clientRef]);

  // The live preview (D155, D156): the draft's regexes in the trial worker first, then the logger over the lines here.
  const previewSeq = useRef(0);
  // V2a (D562): a logger picking values previews its planned spec (its new captures joined to the list)
  const draftSpec = draft ? JSON.stringify([draft.entry, draft.add ?? null]) : '';
  const draftPort = draft?.entry.port ?? '';
  const captures = settings.captures.list;
  // V4 (D601): a capture the builder added after "New capture…" has its values picked in the open draft (the logger's
  // own change, applied with the rest of the draft; the capture's Apply was its own undo entry)
  useEffect(() => {
    const m = model();
    if (!m) return;
    setDraftState((dr) => {
      const known = dr?.waitFor;
      if (!dr || !known) return dr;
      const fresh = captures.filter((c) => !known.includes(c.id));
      if (fresh.length === 0) return dr;
      const names = fresh.flatMap((c) => m.captureValues(c).map((v) => v.name));
      const { waitFor: _w, ...rest } = dr;
      return { ...rest, entry: m.pickValues(dr.entry, names) };
    });
  }, [captures]);
  useEffect(() => {
    if (!draft) return undefined;
    const seq = ++previewSeq.current;
    let w: WaitHandle | null = null;
    const timer = window.setTimeout(async () => {
      const spec = (await loadModel()).draftSpec(captures, draft);
      if (seq !== previewSeq.current) return;
      const lines = linesOf(draftPort);
      // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
      const pv = (await import('../../lib/serial/page/loggerPreview')) as PreviewModule;
      if (seq !== previewSeq.current) return;
      const pats = pv.specPatterns(spec);
      let untried = false;
      if (pats.length > 0 && lines.length > 0) {
        // @ts-expect-error -- as above
        const sp = (await import('../../lib/serial/worker/spawn')) as SpawnModule;
        const texts = lines.map((l) => l.text);
        w = waits.begin({ kind: 'trial', name: spec.name });
        for (const p of pats) {
          if (seq !== previewSeq.current) return;
          setPreview({ kind: 'trying', where: p.where });
          const r = await sp.trialRegex(p.pattern, p.flags, texts, { mode: 'first' });
          if (seq !== previewSeq.current || r.kind === 'superseded') return;
          if (r.kind === 'timeout') {
            w.end();
            setPreview({ kind: 'runaway', where: p.where, line: r.line, text: r.text, ms: r.ms });
            return;
          }
          if (r.kind === 'error') {
            w.end();
            setPreview({ kind: 'error', where: p.where, message: r.message });
            return;
          }
          if (r.kind === 'untried') untried = true;
        }
        w.end();
      }
      if (lines.length === 0) {
        setPreview({ kind: 'nolines' });
        return;
      }
      const result = pv.previewLogger(spec, lines, { rows: 8 });
      if (seq !== previewSeq.current) return;
      setPreview(result.error ? { kind: 'error', where: 'columns', message: result.error } : { kind: 'ok', result, untried });
    }, PREVIEW_DELAY);
    return () => {
      window.clearTimeout(timer);
      w?.end();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftSpec, draftPort, draft !== null, linesOf, captures]);

  /** Saving is allowed once the trial passed (or could not run) and the engine took the spec (D156). */
  const canSave = !!draft && draft.entry.spec.name.trim() !== '' && draft.entry.port !== '' && (preview.kind === 'ok' || preview.kind === 'nolines');

  const saveDraft = useCallback((startIt: boolean) => {
    const m = model();
    if (!draft || !canSave || !m) return false;
    const all = listRef.current;
    const name = m.uniqueName(all, draft.entry.spec.name, draft.entry.id);
    const e: LoggerEntry = { ...draft.entry, spec: { ...m.cleanSpec(draft.entry.spec), name } };
    refused.current.delete(e.id);
    setRefusals((r) => {
      if (!(e.id in r)) return r;
      const n = { ...r };
      delete n[e.id];
      return n;
    });
    // V2a (D562): the draft's new captures join the list and its pinned tiles come with it, one undo entry (D166)
    const done = (entry: LoggerEntry, list: LoggerEntry[], label: string) => {
      const after = m.savedParts(hub.get(), { entry, add: draft.add, pin: draft.isNew ? draft.pin : undefined }, entry, list);
      m.commitParts(hub, history, after, label);
      const now = after.loggers.list.find((x) => x.id === entry.id) ?? entry;
      setDraftState({ entry: now, isNew: false, base: JSON.stringify(now) });
    };
    if (draft.isNew) {
      const entry = { ...e, id: m.newLoggerId(all), on: startIt };
      done(entry, [...all, entry], tRef.current(startIt ? 'serialLoggers.undo.addStart' : 'serialLoggers.undo.add', { name }));
    } else {
      // U2b (R15, D364, D399): a new port is moveLogger's change with the edit on top, still one undo entry
      const old = all.find((x) => x.id === e.id);
      const moved = old && old.port !== e.port ? m.moveLogger(all, e.id, { key: e.port, name: e.portName }) : null;
      const base = moved ?? all;
      const at = base.find((x) => x.id === e.id);
      const { history: _h, ...rest } = e;
      const saved: LoggerEntry = { ...(moved ? rest : e), on: at?.on ?? e.on };
      done(saved, base.map((x) => (x.id === e.id ? saved : x)), tRef.current(moved ? 'serialLoggers.undo.move' : 'serialLoggers.undo.edit', { name, port: shownPort(e.port, e.portName) }));
    }
    return true;
  }, [canSave, draft, history, hub]);

  // --- "Log this value" (D46, D150) and Record (D28, D151) ------------------------------------------------------------
  const portOf = useCallback((sourceId: string | null): PortRef | null => {
    const s = sourcesRef.current.find((x) => x.id === sourceId);
    return s ? { key: portKey(s), name: s.name } : null;
  }, []);

  // V2a (D563): a capture made of steps (a regex when no steps find the value), a CSV logger picking its value and
  // the value's tile on the port; the capture and the tile join the list when the logger is saved
  const logValue = useCallback(async (pick: ValuePick): Promise<boolean> => {
    const port = portOf(pick.source);
    if (!port) return false;
    const m = await loadModel();
    const r = m.logValueDraft(hub.get(), pick, port, m.nextColour(listRef.current, PALETTE));
    if (!r) {
      say(tRef.current('serialLoggers.noValue'));
      return false;
    }
    openDraft(r.entry, true, r.pin ? [...r.pin] : undefined, undefined, r.add ? [...r.add] : undefined);
    return true;
  }, [hub, openDraft, portOf, say]);

  /** V2a (D553, D562): a value renamed in the list, every logger and tile that uses it following, one undo entry. */
  const renameValue = useCallback(async (from: string, to: string): Promise<boolean> => {
    const m = await loadModel();
    const now = hub.get();
    const r = m.renameValue({ captures: now.captures.list, loggers: now.loggers.list, tiles: now.tiles.list }, from, to);
    if (!r.value) {
      say(r.problem.detail, 'error');
      return false;
    }
    m.commitParts(hub, history, { captures: { list: r.value.captures }, loggers: { list: r.value.loggers }, tiles: { ...now.tiles, list: r.value.tiles } }, tRef.current('serialLoggers.undo.rename', { from, to }));
    setDraftState((dr) => (dr?.entry.values?.includes(from) ? { ...dr, entry: { ...dr.entry, values: dr.entry.values.map((v) => (v === from ? to : v)) } } : dr));
    return true;
  }, [history, hub, say]);

  /** S6c1 (D286): a read-only saved-log tab (no logger runs over a finished file, so Record is not offered there). */
  const isFile = useCallback((sourceId: string | null): boolean => sourcesRef.current.find((x) => x.id === sourceId)?.kind === 'file', []);

  const record = useCallback((withShown: boolean) => {
    const port = portOf(active);
    const m = model();
    if (isFile(active) || !m) return null;
    const { recordEntry, nextColour } = m;
    const all = listRef.current;
    if (!port) {
      // U2b (R14, D398): no port shown: Record opens its logger in the editor, which asks which port
      openDraft(recordEntry(all, NO_PORT, nextColour(all, PALETTE), false), true, undefined, 'record');
      return null;
    }
    const e = recordEntry(all, port, nextColour(all, PALETTE), withShown);
    commit([...all, e], tRef.current(withShown ? 'serialLoggers.undo.recordShown' : 'serialLoggers.undo.record', { name: e.spec.name, port: shownPort(port.key, port.name) }));
    openDraft(e, false);
    return e.id;
  }, [active, commit, isFile, openDraft, portOf]);

  const newLogger = useCallback(() => {
    // U2b (R14, D397): with no port shown the editor picks one and asks; V2a (D562): it picks values of the list
    const port = portOf(active) ?? NO_PORT;
    const all = listRef.current;
    const m = model();
    if (!m) return;
    openDraft({ id: m.newLoggerId(all), port: port.key, portName: port.name, spec: { name: m.uniqueName(all, 'log'), format: 'text' }, on: true, colour: m.nextColour(all, PALETTE), dest: 'browser', values: [] }, true, undefined, port.key ? undefined : 'new');
  }, [active, openDraft, portOf]);

  /** A logger of the port shown from a spec (session files and links in S5e and S5d check theirs first, D106). */
  const addSpec = useCallback((spec: LoggerSpec, on = true): string | null => {
    const port = portOf(active);
    const m = model();
    if (!port || !m) return null;
    const all = listRef.current;
    const e: LoggerEntry = { id: m.newLoggerId(all), port: port.key, portName: port.name, spec: { ...m.cleanSpec(spec), name: m.uniqueName(all, spec.name) }, on, colour: m.nextColour(all, PALETTE), dest: 'browser' };
    commit([...all, e], tRef.current(on ? 'serialLoggers.undo.addStart' : 'serialLoggers.undo.add', { name: e.spec.name }));
    return e.id;
  }, [active, commit, portOf]);

  /** The port's state for a logger: its open source and that source's state ('paused' while paused), or null. */
  const paused = d.paused;
  const sourceFor = useCallback((e: LoggerEntry): { id: string; state: string } | null => {
    const s = sources.find((x) => portKey(x) === e.port);
    if (!s) return null;
    const st = states[s.id] ?? 'closed';
    return { id: s.id, state: st === 'open' && paused?.[s.id] ? 'paused' : st };
  }, [sources, states, paused]);

  const profiles = settings.ports.list;
  const api = useMemo(() => ({
    sources, profiles, list, live, draft, preview, canSave, refusals, setDraft, saveDraft, closeEditor, edit, newLogger, start, stop, resume, remove, setColour,
    logValue, record, isFile, addSpec, sourceFor, placedKey: (id: string) => placed.current.get(id)?.key ?? null,
    /** V2a: a port tile's worker key (its watch's) and column, or null while it is not placed. */
    tileFeed: (tile: string): { key: number; column: string } | null => {
      const f = feeds.current[tile];
      const key = f ? placed.current.get(f.id)?.key : undefined;
      return f && key !== undefined ? { key, column: f.column } : null;
    },
    blocked, logs, setDest, asking, cancelRemove, setPins, renameValue, awaitCapture,
  }), [sources, profiles, setPins, renameValue, awaitCapture, list, live, draft, preview, canSave, refusals, blocked, setDraft, saveDraft, closeEditor, edit, newLogger, start, stop, resume, remove, setColour, logValue, record, isFile, addSpec, sourceFor, logs, setDest, asking, cancelRemove]);

  // The harness's handle (S5c1's terminal sends picks through onLogValue; until then the harness calls logValue here).
  const apiRef = useRef(api);
  apiRef.current = api;
  useEffect(() => {
    (window as unknown as { __serialLoggers?: unknown }).__serialLoggers = {
      get api() {
        return apiRef.current;
      },
      logValue: (pick: ValuePick) => apiRef.current.logValue(pick),
      placed: () => [...placed.current.entries()].map(([id, p]) => ({ id, ...p })),
      planned: () => planned.current,
      feeds: () => feeds.current,
      infos: () => Object.fromEntries(live.infos),
      files: () => Object.fromEntries(live.files),
      idle: () => !busy.current,
    };
  }, [live]);

  return api;
}

export type Loggers = ReturnType<typeof useLoggers>;
