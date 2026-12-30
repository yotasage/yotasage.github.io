// S5c3's page logic for values (D165–D172): the strip's tiles kept by the settings hub under `serial.tiles` (every
// tile made, removed, moved and set is one undo entry; the tiles a logger's pins make join its entry), the live board
// that draws them outside React (tileBoard.ts), the Tile Inspector's selection, the "Values in these lines" offer over
// the newest lines of the port shown (D26), and the long-run guards while a logger runs (D11): the screen kept awake
// (asked again whenever the tab is shown), a Web Lock and the leave warning. V2a (D500, D561–D565): a tile is a port
// and a value of the captures list, fed by its port's hidden watch, made and moved on its own, and waits for its port.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { PortRef } from '../../lib/logging/page/loggers';
import { portKey } from '../../lib/serial/page/readingSettings';
import type { PortTileSpec, StripTileSpec } from '../../lib/serial/page/tiles';
import type { UndoHistory } from '../../lib/serial/page/undo';
import { meterPatch, meterShown, tilesPatch } from '../../lib/serial/page/tileMeter';
import { activeLoggers, moved } from '../../lib/serial/page/values';
import type { Settings, SettingsHub, TilesSettings } from '../../lib/serial/settings';
import type { TFunc } from '../../lib/ui/i18n';
import { shownPort } from '../../lib/serial/simPorts';
import { TileBoard } from './tileBoard';
import type { SourceEntry } from './types';
import type { Loggers } from './useLoggers';
import { loadModel, model } from './modelLoad';
import { waits } from './waits';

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
  /** V3a (D584): opens a capture of the list in Inspector › Capture. */
  openCapture?: (id: string | null) => void;
}

export interface ValuesOffer {
  source: string;
  port: string;
  names: string[];
}

/** The screen's state while loggers run (D11, D171): held, asked again when shown, off by the visitor, or refused. */
export type AwakeState = 'idle' | 'held' | 'asking' | 'off' | 'none' | 'refused';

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
  const { t, locale, hub, settings, history, clientRef, engine, lo, sources, states, mirrors, active, say, openInspector, openCapture } = d;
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

  /** The open source of a port key (D130), or undefined. */
  const sourceOf = (port: string) => sourcesRef.current.find((x) => portKey(x) === port);

  // --- the board ---------------------------------------------------------------------------------------------------------
  board.t = t;
  board.comma = locale === 'nb';
  board.locale = locale;
  useEffect(() => {
    // a port tile reads its port's watch (D561); it waits while the port is not open (D500)
    board.resolve = (tile) => loRef.current.tileFeed(tile.id)?.key ?? null;
    board.noteOf = (tile: PortTileSpec) => {
      const s = sourceOf(tile.port);
      if (!s) return tRef.current('serialValues.waits', { port: shownPort(tile.port, tile.portName) });
      const m = model();
      return !loRef.current.tileFeed(tile.id) && m && !m.valueMap(hub.get().captures.list).has(tile.value)
        ? tRef.current('serialValues.noValue', { name: tile.value }) : tRef.current('serialValues.none');
    };
    board.mirrorOf = (source: string) => {
      const s = sourcesRef.current.find((x) => x.id === source || portKey(x) === source);
      return s ? mirrorsRef.current[s.id] ?? null : null;
    };
    board.start();
    return () => board.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, hub]);
  useEffect(() => {
    board.setClient(clientRef.current);
  }, [board, clientRef, engine]);
  // before React binds the frames of new tiles (ref callbacks run before any effect)
  const boardList = useRef<readonly StripTileSpec[] | null>(null);
  if (boardList.current !== tiles.list) {
    boardList.current = tiles.list;
    board.setTiles(tiles.list);
  }

  // --- changes (one undo entry each, D165) ----------------------------------------------------------------------------
  const commit = useCallback((patch: Partial<TilesSettings>, label: string, seal = true) => {
    if (hub.set('tiles', tilesPatch(patch), label) && seal) history.seal();
  }, [history, hub]);
  const nameOf = (tile: StripTileSpec | undefined) => (tile ? tile.label || (tile.kind === 'value' ? tile.value : tile.counts) : '');
  const portRef = (sourceId: string | null): PortRef | null => {
    const s = sourcesRef.current.find((x) => x.id === sourceId);
    return s ? { key: portKey(s), name: s.name } : null;
  };

  const remove = useCallback((id: string) => {
    const tile = tilesRef.current.list.find((x) => x.id === id);
    if (!tile) return;
    commit({ list: tilesRef.current.list.filter((x) => x.id !== id) }, tRef.current('serialValues.undo.remove', { name: nameOf(tile) }));
    setSelected((s) => (s === id ? null : s));
  }, [commit]);

  /** A tile's settings; `seal` false while a name is typed (the keystrokes join, D109). */
  const update = useCallback((id: string, patch: Partial<StripTileSpec>, seal = true) => {
    const list = tilesRef.current.list;
    const tile = list.find((x) => x.id === id);
    if (!tile) return;
    const next = { ...tile, ...patch } as StripTileSpec;
    commit({ list: list.map((x) => (x.id === id ? next : x)) }, tRef.current('serialValues.undo.edit', { name: nameOf(next) }), seal);
  }, [commit]);

  const move = useCallback((id: string, by: -1 | 1) => {
    const next = moved(tilesRef.current.list, id, by);
    if (next) commit({ list: next }, tRef.current('serialValues.undo.move', { name: nameOf(next.find((x) => x.id === id)) }));
  }, [commit]);

  /** V2a (D564): a tile moved to another port (open or not: it waits for it), one undo entry. */
  const setPort = useCallback((id: string, port: PortRef) => {
    const next = model()?.moveTile(tilesRef.current.list, id, port);
    if (next) commit({ list: next }, tRef.current('serialValues.undo.port', { name: nameOf(next.find((x) => x.id === id)), port: shownPort(port.key, port.name) }));
  }, [commit]);

  /** V2a (D564): a tile set to another value of the list, one undo entry. */
  const setValue = useCallback((id: string, value: string) => {
    const m = model();
    const list = tilesRef.current.list;
    const tile = list.find((x) => x.id === id);
    if (!m || !tile || tile.kind !== 'value' || tile.value === value) return;
    const next = m.withValue(tile, value, hub.get().captures.list);
    commit({ list: list.map((x) => (x.id === id ? next : x)) }, tRef.current('serialValues.undo.value', { name: nameOf(next), value }));
  }, [commit, hub]);

  const setCollapsed = useCallback((on: boolean) => commit({ collapsed: on }, tRef.current(on ? 'serialValues.undo.collapse' : 'serialValues.undo.expand')), [commit]);
  /** W4 (R41, D681): the tiles as meters over the stage, one undo entry each way. */
  const setMeter = useCallback((on: boolean) => commit(meterPatch(on), tRef.current(on ? 'serialValues.undo.meterOn' : 'serialValues.undo.meterOff')), [commit]);
  const meter = meterShown(tiles, sources.length === 0);

  /** The editor's pin beside a value the logger picks (D166): a tile of the logger's port and the value. A new logger
   * keeps the pin in its draft until it is saved. */
  const togglePin = useCallback((value: string) => {
    const l = loRef.current;
    const dr = l.draft;
    const m = model();
    if (!dr || !m) return;
    if (dr.isNew) {
      const pins = dr.pin ?? [];
      l.setPins(pins.includes(value) ? pins.filter((c) => c !== value) : [...pins, value]);
      return;
    }
    const list = tilesRef.current.list;
    const port = { key: dr.entry.port, name: dr.entry.portName };
    const on = list.some((x) => x.kind === 'value' && x.port === port.key && x.value === value);
    const next = m.togglePin(list, port, value, hub.get().captures.list);
    if (next.length !== list.length) commit({ list: next }, tRef.current(on ? 'serialValues.undo.unpin' : 'serialValues.undo.pin', { name: value }));
  }, [commit, hub]);

  /** Whether the editor's value has a tile of the logger's port (or, on a new logger, will have). */
  const pinned = useCallback((value: string): boolean => {
    const dr = lo.draft;
    if (!dr) return false;
    if (dr.isNew) return !!dr.pin?.includes(value);
    return tiles.list.some((x) => x.kind === 'value' && x.port === dr.entry.port && x.value === value);
  }, [lo.draft, tiles.list]);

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
  // so "Edit the capture" keeps the Tile tab one click away; each opening only selects its own tab
  const select = useCallback((id: string | null) => {
    setSelected(id);
    if (id) openInspector();
  }, [openInspector]);
  useEffect(() => {
    if (selected && !tiles.list.some((x) => x.id === selected)) setSelected(null);
  }, [selected, tiles.list]);

  /** V2a (D565): "+ Tile": a tile of the port shown for a value of the list (one its tiles do not show yet), selected in
   * Inspector › Tile to choose its value. */
  const addTile = useCallback(() => {
    const port = portRef(active);
    const tile = port ? model()?.newTile(hub.get(), port) : null;
    if (!tile) return;
    commit({ list: [...tilesRef.current.list, tile] }, tRef.current('serialValues.undo.tile', { name: tile.label }));
    select(tile.id);
  }, [active, commit, hub, select]);

  /** "Edit the capture" (D566; V3a, D584): the capture of the tile's value, in Inspector › Capture. */
  const editCapture = useCallback((id: string) => {
    const tile = tilesRef.current.list.find((x) => x.id === id);
    const c = tile?.kind === 'value' && 'port' in tile ? model()?.valueMap(hub.get().captures.list).get(tile.value)?.captureId : undefined;
    if (c) openCapture?.(c);
  }, [hub, openCapture]);

  // --- "Values in these lines" (D26, D170; D509) ----------------------------------------------------------------------
  /** One click: a pairs capture of the labels and a tile per value on the port, one undo entry; no logger (D509). */
  const take = useCallback(async (sourceId: string, names: readonly string[]): Promise<boolean> => {
    const port = portRef(sourceId);
    if (!port || names.length === 0) return false;
    const m = await loadModel();
    m.commitParts(hub, history, m.offerParts(hub.get(), port, names), tRef.current('serialValues.undo.take', { names: names.join(', ') }));
    setOffer(null);
    say(tRef.current('serialValues.taken', { names: names.join(', ') }));
    return true;
  }, [history, hub, say]);

  /** The terminal menu's "Values in these lines" over a selection (its newest SELECTION_LINES lines). */
  const valuesIn = useCallback(async (sourceId: string, lines: readonly string[]): Promise<boolean> => {
    const w = model() ? null : waits.begin({ kind: 'values' });
    let s: ReturnType<NonNullable<ReturnType<typeof model>>['suggestValues']> = null;
    try {
      s = (await loadModel()).suggestValues(lines.slice(-SELECTION_LINES));
    } finally {
      w?.end();
    }
    if (!s) {
      say(tRef.current('serialValues.noValues'));
      return false;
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
      const md = await loadModel();
      const sg = md.suggestValues(lines);
      if (!alive) return;
      const port = portKey(s);
      const want = sg && sg.labelled && md.offers(hub.get(), port, sg.names) && dismissed.current.get(port) !== sg.names.join('\u0000')
        ? { source: active, port, names: sg.names } : null;
      if (JSON.stringify(offerRef.current) !== JSON.stringify(want)) setOffer(want);
    };
    void look();
    const id = window.setInterval(() => void look(), OFFER_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [active, isOpen, hub]);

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

  const captures = settings.captures.list;
  const api = useMemo(() => ({
    tiles, captures, board, selected, select, offer, take, dismiss, valuesIn, remove, update, move, setPort, setValue, setCollapsed, setMeter, meter, addRate, addTile, togglePin, pinned, editCapture,
    running, awake, awakeOn: settings.awake.on, setAwakeOn, seal: history.seal.bind(history),
  }), [tiles, captures, board, selected, select, offer, take, dismiss, valuesIn, remove, update, move, setPort, setValue, setCollapsed, setMeter, meter, addRate, addTile, togglePin, pinned, editCapture, running, awake, settings.awake.on, setAwakeOn, history]);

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
