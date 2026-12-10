// S5c3's page logic for values (D165–D172): the strip's tiles kept by the settings hub under `serial.tiles` (every pin,
// removal, move and setting is one undo entry; the tiles "Log this value" and "Values in these lines" pin join their
// logger's entry), the live board that draws them outside React (tileBoard.ts), the Tile Inspector's selection, the
// "Values in these lines" offer over the newest lines of the port shown (D26), and the long-run guards while a logger
// runs (D11): the screen kept awake (asked again whenever the tab is shown), a Web Lock and the leave warning.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import type { SourceMirror } from '../../lib/serial/mirror';
import { nextColour, type LoggerEntry, type PortRef } from '../../lib/serial/page/loggers';
import { portKey } from '../../lib/serial/page/readingSettings';
import type { TileSpec, ValueTileSpec } from '../../lib/serial/page/tiles';
import type { UndoHistory } from '../../lib/serial/page/undo';
import { activeLoggers, hasValuesLogger, moved, pinOf, pinsFor, renamedTiles, valuesEntry } from '../../lib/serial/page/values';
import type { Settings, SettingsHub, TilesSettings } from '../../lib/serial/settings';
import type { TFunc } from '../../lib/ui/i18n';
import { CURATED_SWATCHES } from '../../lib/ui/swatches';
import { TileBoard } from './tileBoard';
import type { SourceEntry } from './types';
import type { Loggers } from './useLoggers';
import { waits } from './waits';

type SuggestModule = typeof import('../../lib/serial/logger/suggest');

const PALETTE = CURATED_SWATCHES.map((s) => s.hex);
/** The offer looks at the newest lines of the port shown once a second (D170). */
export const OFFER_LINES = 20;
const OFFER_MS = 1000;
/** The most selected lines "Values in these lines" reads (the newest of them). */
export const SELECTION_LINES = 200;
const LOCK_NAME = 'serial-monitor-loggers';

export interface ValuesDeps {
  t: TFunc;
  locale: string;
  hub: SettingsHub;
  settings: Settings;
  history: UndoHistory;
  clientRef: MutableRefObject<SerialClient | null>;
  engine: string | null;
  lo: Loggers;
  sources: readonly SourceEntry[];
  states: Readonly<Record<string, string>>;
  mirrors: Readonly<Record<string, SourceMirror>>;
  active: string | null;
  say: (text: string, kind?: 'info' | 'error') => void;
  openInspector: () => void;
}

export interface ValuesOffer {
  source: string;
  port: string;
  names: string[];
}

/** The screen's state while loggers run (D11, D171): held, asked again when shown, off by the visitor, or refused. */
export type AwakeState = 'idle' | 'held' | 'asking' | 'off' | 'none' | 'refused';

let suggestMod: SuggestModule | null = null;
async function loadSuggest(): Promise<SuggestModule> {
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  return (suggestMod ??= (await import('../../lib/serial/logger/suggest')) as SuggestModule);
}

/** The newest `n` non-empty lines of a mirror the page holds. */
function newestLines(m: SourceMirror, n: number): string[] {
  const out: string[] = [];
  for (let i = m.end - 1; i >= m.first && out.length < n && m.end - i <= 4 * n; i--) {
    if (!m.has(i)) continue;
    const s = m.text(i);
    if (s.trim() !== '') out.unshift(s);
  }
  return out;
}

export function useValues(d: ValuesDeps) {
  const { t, locale, hub, settings, history, clientRef, engine, lo, sources, states, mirrors, active, say, openInspector } = d;
  const tiles = settings.tiles;
  const [board] = useState(() => new TileBoard());
  const [selected, setSelected] = useState<string | null>(null);
  const [offer, setOffer] = useState<ValuesOffer | null>(null);
  const [running, setRunning] = useState(0);
  const runningRef = useRef(0);
  const [awake, setAwake] = useState<AwakeState>('idle');
  const loRef = useRef(lo);
  loRef.current = lo;
  const tRef = useRef(t);
  tRef.current = t;
  const tilesRef = useRef(tiles);
  tilesRef.current = tiles;
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const mirrorsRef = useRef(mirrors);
  mirrorsRef.current = mirrors;
  const dismissed = useRef(new Map<string, string>());
  const offerRef = useRef(offer);
  offerRef.current = offer;

  // --- the board ---------------------------------------------------------------------------------------------------------
  board.t = t;
  board.comma = locale === 'nb';
  board.locale = locale;
  useEffect(() => {
    board.resolve = (tile: ValueTileSpec) => {
      const l = loRef.current;
      const e = l.list.find((x) => x.spec.name === tile.logger);
      return e ? l.placedKey(e.id) : null;
    };
    board.hasLogger = (name: string) => loRef.current.list.some((x) => x.spec.name === name);
    board.mirrorOf = (source: string) => {
      const s = sourcesRef.current.find((x) => x.id === source || portKey(x) === source);
      return s ? mirrorsRef.current[s.id] ?? null : null;
    };
    board.start();
    return () => board.dispose();
  }, [board]);
  useEffect(() => {
    board.setClient(clientRef.current);
  }, [board, clientRef, engine]);
  // before React binds the frames of new tiles (ref callbacks run before any effect)
  const boardList = useRef<readonly TileSpec[] | null>(null);
  if (boardList.current !== tiles.list) {
    boardList.current = tiles.list;
    board.setTiles(tiles.list);
  }

  // --- changes (one undo entry each, D165) ----------------------------------------------------------------------------
  const commit = useCallback((patch: Partial<TilesSettings>, label: string, seal = true) => {
    if (hub.set('tiles', patch, label) && seal) history.seal();
  }, [history, hub]);
  const nameOf = (tile: TileSpec | undefined) => (tile ? tile.label || (tile.kind === 'value' ? tile.column : tile.counts) : '');

  /** Tiles added together with the last undo entry (a logger just saved, D166). */
  const joinTiles = useCallback((add: TileSpec[]) => {
    if (add.length === 0) return;
    const before = hub.get().tiles;
    const after = { ...before, list: [...before.list, ...add] };
    hub.restore('tiles', after);
    history.join({ undo: () => hub.restore('tiles', before), redo: () => hub.restore('tiles', after) }, tRef.current('serialValues.undo.pin', { name: nameOf(add[0]) }));
  }, [history, hub]);

  // a new logger saved from a draft that asked for pins ("Log this value", the editor's pins on a new logger)
  useEffect(() => {
    lo.pinned.current = (e: LoggerEntry, columns: readonly string[]) => joinTiles(pinsFor(hub.get().tiles.list, e, columns));
    return () => {
      lo.pinned.current = null;
    };
  }, [hub, joinTiles, lo.pinned]);

  // tiles follow a renamed logger (D165); not an undo entry of its own, so the rename's undo takes them back the same way
  const prevLoggers = useRef<readonly LoggerEntry[]>(lo.list);
  useEffect(() => {
    const before = prevLoggers.current;
    prevLoggers.current = lo.list;
    const r = renamedTiles(hub.get().tiles.list, before, lo.list);
    if (r) hub.restore('tiles', { ...hub.get().tiles, list: r });
  }, [hub, lo.list]);

  const remove = useCallback((id: string) => {
    const tile = tilesRef.current.list.find((x) => x.id === id);
    if (!tile) return;
    commit({ list: tilesRef.current.list.filter((x) => x.id !== id) }, tRef.current('serialValues.undo.remove', { name: nameOf(tile) }));
    setSelected((s) => (s === id ? null : s));
  }, [commit]);

  /** A tile's settings; `seal` false while a name is typed (the keystrokes join, D109). */
  const update = useCallback((id: string, patch: Partial<ValueTileSpec> | Partial<TileSpec>, seal = true) => {
    const list = tilesRef.current.list;
    const tile = list.find((x) => x.id === id);
    if (!tile) return;
    const next = { ...tile, ...patch } as TileSpec;
    commit({ list: list.map((x) => (x.id === id ? next : x)) }, tRef.current('serialValues.undo.edit', { name: nameOf(next) }), seal);
  }, [commit]);

  const move = useCallback((id: string, by: -1 | 1) => {
    const next = moved(tilesRef.current.list, id, by);
    if (next) commit({ list: next }, tRef.current('serialValues.undo.move', { name: nameOf(next.find((x) => x.id === id)) }));
  }, [commit]);

  const setCollapsed = useCallback((on: boolean) => commit({ collapsed: on }, tRef.current(on ? 'serialValues.undo.collapse' : 'serialValues.undo.expand')), [commit]);

  /** The editor's pin on a capture column (design.md "pin on a capture in the logger editor"). A new logger keeps the
   * pin in its draft until it is saved (D166). */
  const togglePin = useCallback((column: string) => {
    const l = loRef.current;
    const dr = l.draft;
    if (!dr) return;
    if (dr.isNew) {
      const pins = dr.pin ?? [];
      l.setPins(pins.includes(column) ? pins.filter((c) => c !== column) : [...pins, column]);
      return;
    }
    const saved = l.list.find((x) => x.id === dr.entry.id);
    if (!saved) return;
    const list = tilesRef.current.list;
    const have = pinOf(list, saved.spec.name, column);
    if (have) {
      commit({ list: list.filter((x) => x.id !== have.id) }, tRef.current('serialValues.undo.unpin', { name: column }));
      return;
    }
    // the column as the saved logger names it (an unsaved edit of the pattern pins once it is applied)
    const add = pinsFor(list, { ...saved, spec: { ...saved.spec, captures: dr.entry.spec.captures } }, [column]);
    if (add.length) commit({ list: [...list, ...add] }, tRef.current('serialValues.undo.pin', { name: column }));
  }, [commit]);

  /** Whether the editor's column is pinned (or, on a new logger, will be). */
  const pinned = useCallback((column: string): boolean => {
    const dr = lo.draft;
    if (!dr) return false;
    if (dr.isNew) return !!dr.pin?.includes(column);
    const saved = lo.list.find((x) => x.id === dr.entry.id);
    return !!saved && !!pinOf(tiles.list, saved.spec.name, column);
  }, [lo.draft, lo.list, tiles.list]);

  /** A lines-per-second tile of the port shown. */
  const addRate = useCallback(() => {
    const s = sourcesRef.current.find((x) => x.id === active);
    if (!s) return;
    const list = tilesRef.current.list;
    const used = new Set(list.map((x) => x.id));
    let id = '';
    for (let i = list.length + 1; ; i++) if (!used.has((id = `t${i}`))) break;
    const label = `${s.name} lines/s`.slice(0, 64);
    commit({ list: [...list, { kind: 'counter', id, source: portKey(s), counts: 'lines', label }] }, tRef.current('serialValues.undo.rate', { name: label }));
  }, [active, commit]);

  // --- selection: Inspector › Tile ----------------------------------------------------------------------------------
  // U4b (BL607, D486): a tile and the logger editor no longer take turns: the Tile and Logger tabs are open at once,
  // so "Edit the logger" keeps the Tile tab one click away; each opening only selects its own tab
  const select = useCallback((id: string | null) => {
    setSelected(id);
    if (id) openInspector();
  }, [openInspector]);
  useEffect(() => {
    if (selected && !tiles.list.some((x) => x.id === selected)) setSelected(null);
  }, [selected, tiles.list]);
  const editLogger = useCallback((name: string) => {
    const e = loRef.current.list.find((x) => x.spec.name === name);
    if (!e) return;
    loRef.current.edit(e.id);
  }, []);

  // --- "Values in these lines" (D26, D170) ------------------------------------------------------------------------------
  const portRef = (sourceId: string): PortRef | null => {
    const s = sourcesRef.current.find((x) => x.id === sourceId);
    return s ? { key: portKey(s), name: s.name } : null;
  };

  /** One click: a started values logger of the port and a tile per value, one undo entry. */
  const take = useCallback((sourceId: string, names: readonly string[]): string | null => {
    const port = portRef(sourceId);
    if (!port || names.length === 0) return null;
    const all = loRef.current.list;
    const e = valuesEntry(all, names, port, nextColour(all, PALETTE));
    const label = tRef.current('serialValues.undo.take', { names: names.join(', ') });
    if (hub.set('loggers', { list: [...all, e] }, label)) history.seal();
    joinTiles(pinsFor(hub.get().tiles.list, e));
    setOffer(null);
    say(tRef.current('serialValues.taken', { names: names.join(', '), name: e.spec.name }));
    return e.id;
  }, [history, hub, joinTiles, say]);

  /** The terminal menu's "Values in these lines" over a selection (its newest SELECTION_LINES lines). */
  const valuesIn = useCallback(async (sourceId: string, lines: readonly string[]): Promise<string | null> => {
    const w = suggestMod ? null : waits.begin({ kind: 'values' });
    let s: ReturnType<SuggestModule['suggestValues']> = null;
    try {
      s = (await loadSuggest()).suggestValues(lines.slice(-SELECTION_LINES));
    } finally {
      w?.end();
    }
    if (!s) {
      say(tRef.current('serialValues.noValues'));
      return null;
    }
    return take(sourceId, s.names);
  }, [say, take]);

  const dismiss = useCallback(() => {
    setOffer((o) => {
      if (o) dismissed.current.set(o.port, o.names.join('\u0000'));
      return null;
    });
  }, []);

  // the offer: the newest lines of the open port shown, once a second
  const isOpen = !!active && states[active] === 'open';
  useEffect(() => {
    if (!active || !isOpen) {
      setOffer(null);
      return undefined;
    }
    let alive = true;
    const look = async () => {
      const m = mirrorsRef.current[active];
      const s = sourcesRef.current.find((x) => x.id === active);
      if (!m || !s || m.size === 0) return;
      const lines = newestLines(m, OFFER_LINES);
      if (lines.length < 2) return;
      const sg = (await loadSuggest()).suggestValues(lines);
      if (!alive) return;
      const port = portKey(s);
      const want = sg && sg.labelled && !hasValuesLogger(loRef.current.list, port, sg.names) && dismissed.current.get(port) !== sg.names.join('\u0000')
        ? { source: active, port, names: sg.names } : null;
      if (JSON.stringify(offerRef.current) !== JSON.stringify(want)) setOffer(want);
    };
    void look();
    const id = window.setInterval(() => void look(), OFFER_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [active, isOpen]);

  // --- long runs (D11, D171, D172) ------------------------------------------------------------------------------------
  useEffect(() => {
    const c = clientRef.current;
    if (!c) return undefined;
    // logger states ride on every batch (D60): React hears only a change of the count, never each batch
    const put = (n: number) => {
      if (n === runningRef.current) return;
      runningRef.current = n;
      setRunning(n);
    };
    put(activeLoggers(c.loggers));
    return c.on('loggers', (infos) => put(activeLoggers(infos)));
  }, [clientRef, engine]);
  const runs = running > 0;
  const wantAwake = runs && settings.awake.on;

  useEffect(() => {
    if (!runs) {
      setAwake('idle');
      return undefined;
    }
    if (!wantAwake) {
      setAwake('off');
      return undefined;
    }
    const wl = typeof navigator !== 'undefined' ? navigator.wakeLock : undefined;
    if (!wl || typeof wl.request !== 'function') {
      setAwake('none');
      return undefined;
    }
    let alive = true;
    let sentinel: WakeLockSentinel | null = null;
    let asking = false;
    const ask = () => {
      if (!alive || asking || document.visibilityState !== 'visible' || (sentinel && !sentinel.released)) return;
      asking = true;
      setAwake('asking');
      wl.request('screen').then((s) => {
        asking = false;
        if (!alive) {
          void s.release();
          return;
        }
        sentinel = s;
        setAwake('held');
        // the browser lets go when the tab is hidden; it is asked again when the tab is shown
        s.addEventListener('release', () => {
          if (alive) setAwake('asking');
        });
      }, () => {
        asking = false;
        if (alive) setAwake('refused');
      });
    };
    ask();
    const onVis = () => {
      if (document.visibilityState === 'visible') ask();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
      if (sentinel && !sentinel.released) void sentinel.release().catch(() => undefined);
    };
  }, [runs, wantAwake]);

  // a Web Lock while loggers run, so the browser does not freeze a background tab (D11, research-platform §5)
  const lockHeld = useRef(false);
  useEffect(() => {
    if (!runs || typeof navigator === 'undefined' || !navigator.locks) return undefined;
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => {
      release = r;
    });
    void navigator.locks.request(LOCK_NAME, { mode: 'shared' }, () => {
      lockHeld.current = true;
      return held.then(() => {
        lockHeld.current = false;
      });
    }).catch(() => undefined);
    return () => release();
  }, [runs]);

  // closing or reloading the tab asks first while a logger runs (the browser's own words)
  useEffect(() => {
    if (!runs) return undefined;
    const f = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [runs]);

  const setAwakeOn = useCallback((on: boolean) => {
    if (hub.set('awake', { on }, tRef.current(on ? 'serialValues.undo.awakeOn' : 'serialValues.undo.awakeOff'))) history.seal();
  }, [history, hub]);

  const api = useMemo(() => ({
    tiles, board, selected, select, offer, take, dismiss, valuesIn, remove, update, move, setCollapsed, addRate, togglePin, pinned, editLogger,
    running, awake, awakeOn: settings.awake.on, setAwakeOn, seal: history.seal.bind(history),
  }), [tiles, board, selected, select, offer, take, dismiss, valuesIn, remove, update, move, setCollapsed, addRate, togglePin, pinned, editLogger, running, awake, settings.awake.on, setAwakeOn, history]);

  // The harness's handle.
  const apiRef = useRef(api);
  apiRef.current = api;
  useEffect(() => {
    (window as unknown as { __serialValues?: unknown }).__serialValues = {
      get api() {
        return apiRef.current;
      },
      view: (id: string) => board.view(id),
      paint: () => board.paint(true),
      perf: () => ({ ...board.perf }),
      tiles: () => hub.get().tiles,
      offer: () => apiRef.current.offer,
      running: () => apiRef.current.running,
      awake: () => apiRef.current.awake,
      lockHeld: () => lockHeld.current,
    };
  }, [board, hub]);

  return api;
}

export type Values = ReturnType<typeof useValues>;
