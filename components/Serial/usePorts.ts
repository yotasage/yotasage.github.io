// The page's real ports (S5a2): connecting through the browser's chooser, the profiles of D57 (kept in the settings
// hub's `ports` part, D80), names (D58), settings changes that reopen the port (given to the worker's link while it waits for its device, BL669), the 1200-baud confirmation for
// Raspberry Pi boards (D17), the states of D52–D55 (waiting, Reconnect, ask, Open again), output signals and break,
// and the reopen after a reload (D27). The Ports panel and the Inspector only call what this returns.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { SerialPortLike } from '../../lib/serial/port';
import { connectBytes, profileFor, sameAsKey, toReopen, upsertProfile, type PortProfile } from '../../lib/serial/profiles';
import { DEFAULT_SETTINGS as DEFAULT_LINE, isBootselTouch, requestFilter, sameSettings, settingsLabel, type LineSettings, type PortIds } from '../../lib/serial/portRules';
import { DEFAULT_SETTINGS, type SettingsHub } from '../../lib/serial/settings';
import type { InputSignals, SourceOptions, SourceSpec, SourceState } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import type { SourceEntry } from './types';
import { waits } from './waits';

type NamesModule = typeof import('../../lib/serial/usbNames');
type PortSpec = Extract<SourceSpec, { kind: 'port' }>;

interface PageSerial {
  requestPort(options?: { filters?: PortIds[] }): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
}

/** The profile fields the Inspector changes. */
export type ProfilePatch = Partial<Pick<PortProfile, 'name' | 'settings' | 'dtr' | 'rts' | 'pacing' | 'lineEnd' | 'reopen' | 'connectCommands' | 'connectDelay'>>;

export interface PortsDeps {
  t: TFunc;
  hub: SettingsHub;
  getClient: () => Promise<SerialClient>;
  clientRef: MutableRefObject<SerialClient | null>;
  sources: SourceEntry[];
  sourcesRef: MutableRefObject<SourceEntry[]>;
  setSources: Dispatch<SetStateAction<SourceEntry[]>>;
  setMirrors: Dispatch<SetStateAction<Record<string, SourceMirror>>>;
  begin: (entry: SourceEntry) => void;
  failed: (id: string, name: string, e: unknown) => void;
  say: (text: string, kind?: 'info' | 'error') => void;
  /** The view's source options (lines kept, clear separator). */
  options: () => SourceOptions;
  nextId: () => string;
  /** Closes and removes a source (SerialTool's closeSource). */
  close: (id: string) => void;
  /** Shows the Inspector (wide layout only). */
  openInspector: () => void;
  /** D25: the bytes of the macros flagged "send on connect" for this kind of device (S5b). */
  connectFor: (usb: { vendorId?: number; productId?: number }) => (string | Uint8Array)[];
}

/** What a port was opened with: its line settings, the rest's key, and whether it was the one-shot 1200 touch. */
interface Opened {
  settings: LineSettings;
  rest: string;
  touch: boolean;
}

/** The harness's trace (window.__serialPortsTrace, an array it sets up); nothing otherwise. */
const trace = (...a: unknown[]): void => {
  const w = typeof window !== 'undefined' ? (window as unknown as { __serialPortsTrace?: unknown[] }).__serialPortsTrace : undefined;
  if (w) w.push(a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' '));
};

let names: NamesModule | null = null;
function loadNames(): Promise<NamesModule> {
  if (names) return Promise.resolve(names);
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  return (import('../../lib/serial/usbNames') as Promise<NamesModule>).then((m) => (names = m));
}

const pageSerial = (): PageSerial | null => (typeof navigator !== 'undefined' ? ((navigator as Navigator & { serial?: PageSerial }).serial ?? null) : null);

/** A source's USB IDs as the port rules see them (no undefined keys). */
export function idsOf(e: SourceEntry): PortIds {
  const ids: PortIds = {};
  if (e.usb?.vendorId !== undefined) {
    ids.usbVendorId = e.usb.vendorId;
    if (e.usb.productId !== undefined) ids.usbProductId = e.usb.productId;
  }
  return ids;
}

function cleanInfo(info: { usbVendorId?: number; usbProductId?: number }): PortIds {
  const ids: PortIds = {};
  if (info.usbVendorId !== undefined) {
    ids.usbVendorId = info.usbVendorId;
    if (info.usbProductId !== undefined) ids.usbProductId = info.usbProductId;
  }
  return ids;
}

/** D115: a profile never opens a Raspberry Pi board at 1200 baud by itself; only the confirmed touch does. */
const safeSettings = (ids: PortIds, s: LineSettings): LineSettings => (isBootselTouch(ids, s.baudRate) ? { ...s, baudRate: DEFAULT_LINE.baudRate } : s);

/** The part of a profile that applies only at the next open (D116). */
const restKey = (p: PortProfile): string => JSON.stringify([p.dtr, p.rts, p.pacing, p.lineEnd, p.connectCommands, p.connectDelay]);

/** `1.2 kB`, `812 B`, `3.4 MB` (1000-based, as rates are). */
export function formatBytes(n: number): string {
  if (n < 1000) return `${Math.round(n)} B`;
  const units = ['kB', 'MB', 'GB', 'TB'];
  let v = n / 1000;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

/** Names of port sources: the profile's name or the device's (D58); alike names get " · 2", " · 3" in order. */
function portNames(list: readonly PortProfile[], sources: readonly SourceEntry[], mod: NamesModule): Map<string, string> {
  const base = new Map<string, string>();
  for (const s of sources) if (s.kind === 'port') base.set(s.id, mod.portLabel(idsOf(s), profileFor(list, idsOf(s)).name));
  const seen = new Map<string, number>();
  const total = new Map<string, number>();
  for (const n of base.values()) total.set(n, (total.get(n) ?? 0) + 1);
  const out = new Map<string, string>();
  for (const [id, n] of base) {
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    out.set(id, (total.get(n) ?? 0) > 1 && k > 1 ? `${n} · ${k}` : n);
  }
  return out;
}

/**
 * The ports' state and actions for the Ports panel and the Inspector. `attach(client)` must run as soon as the client
 * exists (before the first open), so no state or signal event is missed.
 */
export function usePorts(d: PortsDeps) {
  const deps = useRef(d);
  deps.current = d;
  const { hub, t } = d;
  const settings = useSyncExternalStore(hub.subscribe, hub.get, () => DEFAULT_SETTINGS);
  const list = settings.ports.list;
  const [full, setFull] = useState<Record<string, SourceState>>({});
  const [signals, setSignals] = useState<Record<string, InputSignals | null>>({});
  /** U4a (D440): sources whose reading is paused, with when (the worker's 'pause' events). */
  const [paused, setPaused] = useState<Record<string, number>>({});
  /** Port sources whose last open failed (Open again, then Reconnect when it is not found). */
  const [needsGrant, setNeedsGrant] = useState<Record<string, boolean>>({});
  const needsGrantRef = useRef(needsGrant);
  needsGrantRef.current = needsGrant;
  const [touch, setTouch] = useState<{ id: string; name: string } | null>(null);
  const [opened, setOpened] = useState<Record<string, Opened>>({});
  const openedRef = useRef(opened);
  openedRef.current = opened;
  const busy = useRef(new Set<string>());
  const again = useRef(new Set<string>());
  /** BL669 (D726): ports whose waiting link is being given a changed profile (how many answers are still to come). */
  const tuning = useRef(new Map<string, number>());
  /** D117: profiles whose ports were not there at the reload keep their open count until the visitor changes it. */
  const missing = useRef(new Map<string, number>());
  /** W2 (D660): the name each opened port's {port} writes, as last sent to the worker. */
  const sent = useRef(new Map<string, string>());
  const [synced, setSynced] = useState(false);

  const entry = (id: string) => deps.current.sourcesRef.current.find((s) => s.id === id) ?? null;
  const markOpened = (id: string, o: Opened | null) => {
    const n = { ...openedRef.current };
    if (o) n[id] = o;
    else delete n[id];
    openedRef.current = n;
    setOpened(n);
  };

  const specFor = (ids: PortIds, p: PortProfile, touchNow: boolean): PortSpec => ({
    kind: 'port',
    usbVendorId: ids.usbVendorId,
    usbProductId: ids.usbProductId,
    settings: touchNow ? { ...p.settings, baudRate: 1200 } : safeSettings(ids, p.settings),
    dtr: p.dtr,
    rts: p.rts,
    ...(touchNow ? { confirmTouch: true } : {}),
    connectCommands: touchNow ? [] : [...connectBytes(p), ...deps.current.connectFor({ vendorId: ids.usbVendorId, productId: ids.usbProductId })],
    connectDelay: p.connectDelay,
    pacing: { char: p.pacing.charDelay, line: p.pacing.lineDelay },
  });

  /** Opens (or opens again) source `id` with its profile; resolves true when open (or asking). */
  const openWith = useCallback(async (id: string, name: string, ids: PortIds, touchNow: boolean): Promise<boolean> => {
    const D = deps.current;
    const p = profileFor(D.hub.get().ports.list, ids);
    const spec = specFor(ids, p, touchNow);
    trace('openWith', id, spec.settings);
    const w = waits.begin({ kind: 'open', name });
    try {
      const c = await D.getClient();
      D.setMirrors((m) => (m[id] ? m : { ...m, [id]: c.mirror(id) }));
      markOpened(id, { settings: spec.settings as LineSettings, rest: restKey(p), touch: touchNow });
      D.setSources((l) => l.map((s) => (s.id === id ? { ...s, settings: settingsLabel(spec.settings as LineSettings) } : s)));
      // W2 (R37, D660): the worker writes the port's name for a logger's {port}, as the page shows it now
      const shown = entry(id)?.name ?? name;
      sent.current.set(id, shown);
      await c.openSource(id, spec, { ...D.options(), name: shown });
      setNeedsGrant((g) => (g[id] ? { ...g, [id]: false } : g));
      return true;
    } catch (e) {
      if (!touchNow) {
        D.failed(id, name, e);
        setNeedsGrant((g) => ({ ...g, [id]: true }));
      }
      return false;
    } finally {
      w.end();
    }
  }, []);

  /** Closes the link (when it has one) and opens it again with the profile, one at a time per source. */
  const reopen = useCallback(async (id: string, touchNow = false): Promise<boolean> => {
    if (busy.current.has(id)) {
      trace('reopen busy', id);
      if (!touchNow) again.current.add(id);
      return false;
    }
    const e = entry(id);
    const c = deps.current.clientRef.current;
    if (!e || e.kind !== 'port' || !c) return false;
    busy.current.add(id);
    try {
      // Always closed first, whatever the mirror says (BL615, D723): the mirror hears of an open a frame or more after
      // the open's own answer, so just after a reopen it may still say `closed` while the worker has the port open,
      // and an open without a close is then refused ("The source is open."). Closing a closed source does nothing.
      await c.closeSource(id).catch(() => undefined);
      return await openWith(id, e.name, idsOf(e), touchNow);
    } finally {
      busy.current.delete(id);
      if (again.current.delete(id)) {
        // Only when the port still runs with other line settings than its profile's.
        const o = openedRef.current[id];
        const want = safeSettings(idsOf(e), profileFor(deps.current.hub.get().ports.list, idsOf(e)).settings);
        const st = c.mirrors.get(id)?.state.kind;
        trace('again', id, o?.settings, want, st);
        if (st !== 'failed' && (!o || o.touch || !sameSettings(o.settings, want))) void reopen(id);
      }
    }
  }, [openWith]);

  /**
   * BL669 (D726): the profile changed while the port waits for its device (`waiting`, or `ask` between two): the
   * worker's link takes the profile now, so the open that brings the device back is made with it, and none at the old
   * baud rate first. When the worker's port no longer waits (the device came back before this was heard) the port is
   * closed and opened as an open port's is.
   */
  const retune = useCallback(async (id: string): Promise<void> => {
    const e = entry(id);
    const c = deps.current.clientRef.current;
    if (!e || e.kind !== 'port' || !c) return;
    const ids = idsOf(e);
    const p = profileFor(deps.current.hub.get().ports.list, ids);
    const spec = specFor(ids, p, false);
    const line = spec.settings as LineSettings;
    tuning.current.set(id, (tuning.current.get(id) ?? 0) + 1);
    let ok = false;
    try {
      ok = await c.retune(id, spec);
    } catch {
      ok = false;
    } finally {
      const n = (tuning.current.get(id) ?? 1) - 1;
      if (n > 0) tuning.current.set(id, n);
      else tuning.current.delete(id);
    }
    const o = openedRef.current[id];
    if (!entry(id) || !o || o.touch) return;
    trace('retune', id, line, ok);
    if (ok) {
      markOpened(id, { settings: line, rest: restKey(p), touch: false });
      deps.current.setSources((l) => l.map((s) => (s.id === id ? { ...s, settings: settingsLabel(line) } : s)));
    } else if (!needsGrantRef.current[id] && c.mirrors.get(id)?.state.kind !== 'failed' && !sameSettings(o.settings, line)) void reopen(id);
  }, [reopen]);

  /** "Connect a port": the browser's chooser in the click itself, then the profile's settings (D57). */
  const connect = useCallback(() => {
    const serial = pageSerial();
    if (!serial) return;
    serial.requestPort().then(
      async (port) => {
        const D = deps.current;
        const ids = cleanInfo(port.getInfo());
        const mod = await loadNames();
        const p = profileFor(D.hub.get().ports.list, ids);
        const id = D.nextId();
        const name = mod.portLabel(ids, p.name);
        missing.current.delete(p.id);
        D.begin({ id, name, kind: 'port', usb: { vendorId: ids.usbVendorId, productId: ids.usbProductId }, settings: settingsLabel(safeSettings(ids, p.settings)) });
        D.openInspector();
        await openWith(id, name, ids, false);
      },
      (e: unknown) => {
        const D = deps.current;
        if ((e as { name?: string })?.name === 'NotFoundError') D.say(D.t('serial.err.request'));
        else D.say(D.t('serial.err.open', { name: D.t('serial.tb.port'), message: e instanceof Error ? e.message : String(e) }), 'error');
      },
    );
  }, [openWith]);

  /** A change to the profile of source `id`'s kind of device, one undo entry (D80). 1200 baud on a Pi asks first. */
  const change = useCallback((id: string, patch: ProfilePatch, what: string) => {
    const D = deps.current;
    const e = entry(id);
    if (!e || e.kind !== 'port') return;
    const ids = idsOf(e);
    if (patch.settings && isBootselTouch(ids, patch.settings.baudRate)) {
      setTouch({ id, name: e.name });
      return;
    }
    const l = D.hub.get().ports.list;
    const p = profileFor(l, ids);
    if (l.some((q) => q.id === p.id) && JSON.stringify({ ...p, ...patch }) === JSON.stringify(p)) return;
    D.hub.set('ports', { list: upsertProfile(l, { ...p, ...patch }) }, D.t('serial.port.undo', { name: e.name, what }));
  }, []);

  /** A change to some line settings, merged with the kept ones at the time of the change (two quick changes both stay). */
  const changeLine = useCallback((id: string, patch: Partial<LineSettings>, what: string) => {
    const e = entry(id);
    if (!e || e.kind !== 'port') return;
    const cur = profileFor(deps.current.hub.get().ports.list, idsOf(e)).settings;
    change(id, { settings: { ...cur, ...patch } }, what);
  }, [change]);

  /** D17/D115: the confirmed touch opens at 1200 once and closes again, so a reconnect never repeats it. */
  const confirmTouch = useCallback(async () => {
    const tc = touch;
    setTouch(null);
    if (!tc) return;
    const D = deps.current;
    await reopen(tc.id, true);
    const c = D.clientRef.current;
    if (c) await c.closeSource(tc.id).catch(() => undefined);
    const e = entry(tc.id);
    if (e) {
      const p = profileFor(D.hub.get().ports.list, idsOf(e));
      D.setSources((l) => l.map((s) => (s.id === tc.id ? { ...s, settings: settingsLabel(safeSettings(idsOf(e), p.settings)) } : s)));
    }
    D.say(D.t('serial.port.touched', { name: tc.name }));
  }, [reopen, touch]);

  const askTouch = useCallback((id: string) => {
    const e = entry(id);
    if (e) setTouch({ id, name: e.name });
  }, []);

  /** D16/D52: the chooser filtered to this device (in the click), then the worker looks again or opens anew. */
  const reconnect = useCallback((id: string) => {
    const serial = pageSerial();
    const e = entry(id);
    if (!serial || !e) return;
    serial.requestPort({ filters: requestFilter(idsOf(e)) }).then(
      async () => {
        const c = deps.current.clientRef.current;
        const st = c?.mirrors.get(id)?.state.kind;
        if (c && (st === 'waiting' || st === 'ask')) await c.rescan(id).catch((err: unknown) => deps.current.say(String((err as Error)?.message ?? err), 'error'));
        else await reopen(id);
      },
      (err: unknown) => {
        const D = deps.current;
        if ((err as { name?: string })?.name === 'NotFoundError') D.say(D.t('serial.err.request'));
        else D.say(D.t('serial.err.open', { name: e.name, message: err instanceof Error ? err.message : String(err) }), 'error');
      },
    );
  }, [reopen]);

  const choose = useCallback((id: string, i: number) => {
    const D = deps.current;
    D.clientRef.current?.choose(id, i).catch((err: unknown) => D.say(D.t('serial.port.chooseErr', { message: err instanceof Error ? err.message : String(err) }), 'error'));
  }, []);

  /** Sets DTR or RTS; the Inspector shows the state the worker reports with the next batch (D124). */
  const setOut = useCallback((id: string, s: { dtr?: boolean; rts?: boolean }) => {
    const D = deps.current;
    D.clientRef.current
      ?.setSignals(id, s)
      .catch((err: unknown) => D.say(D.t('serial.err.open', { name: entry(id)?.name ?? id, message: err instanceof Error ? err.message : String(err) }), 'error'));
  }, []);

  /**
   * U4a (R20, D440): Pause stops taking the source's bytes while the port stays open and is read (the device notices
   * nothing; what it sends meanwhile is dropped), Resume takes them again. An action on the device, not an undo entry
   * (D20, like the signals). The notes are the terminal's and the text logs' lines, in the page's words.
   */
  const pause = useCallback((id: string, on: boolean) => {
    const D = deps.current;
    D.clientRef.current?.pause(id, on, D.t(on ? 'serial.port.pausedNote' : 'serial.port.resumedNote'));
  }, []);

  const sendBreak = useCallback((id: string) => {
    void deps.current.clientRef.current?.sendBreak(id, 250).catch(() => undefined);
  }, []);

  /** Listens for the client's state and signal events; call once when the client exists. */
  const attach = useCallback((c: SerialClient) => {
    c.on('state', (id, st) => setFull((m) => ({ ...m, [id]: st })));
    c.on('events', (id, evs) => {
      for (const ev of evs) {
        if (ev.type === 'signals') setSignals((m) => ({ ...m, [id]: ev.signals }));
        else if (ev.type === 'pause')
          setPaused((m) => {
            if (ev.on) return { ...m, [id]: ev.t };
            const n = { ...m };
            delete n[id];
            return n;
          });
      }
    });
  }, []);

  // A changed line setting reopens an open port (also after undo); names follow the profiles.
  useEffect(() => {
    const D = deps.current;
    const c = D.clientRef.current;
    for (const s of D.sourcesRef.current) {
      if (s.kind !== 'port') continue;
      const o = openedRef.current[s.id];
      const st = c?.mirrors.get(s.id)?.state.kind;
      const want = safeSettings(idsOf(s), profileFor(list, idsOf(s)).settings);
      // A port being reopened counts too: its open may have read the profile before this change.
      trace('effect', s.id, busy.current.has(s.id), o?.settings, want, st);
      if (busy.current.has(s.id)) again.current.add(s.id);
      // BL669 (D726): a waiting or asking link has no port to close and open; it is given the changed profile (line
      // settings, and what else an open takes: DTR and RTS, pacing, the commands on connect), which the open that
      // brings the device back uses. A change while an earlier one is still on its way is sent too, so the last wins.
      else if (st === 'waiting' || st === 'ask') {
        if (o && !o.touch && (tuning.current.has(s.id) || !sameSettings(o.settings, want) || o.rest !== restKey(profileFor(list, idsOf(s))))) void retune(s.id);
      }
      // The mirror may still say `closed` just after a reopen resolved; a port whose open failed waits for Open again
      // or Reconnect.
      else if (o && !o.touch && st !== 'failed' && !needsGrantRef.current[s.id] && !sameSettings(o.settings, want)) void reopen(s.id);
    }
  }, [list, reopen, retune]);

  const sources = d.sources;
  // U4a: a closed source is removed in the worker with its pause; its id may come back unpaused (an example).
  useEffect(() => {
    setPaused((m) => {
      const gone = Object.keys(m).filter((id) => !sources.some((x) => x.id === id));
      if (!gone.length) return m;
      const n = { ...m };
      for (const id of gone) delete n[id];
      return n;
    });
  }, [sources]);
  useEffect(() => {
    if (!names || !sources.some((s) => s.kind === 'port')) return;
    const n = portNames(list, sources, names);
    if (sources.every((s) => s.kind !== 'port' || n.get(s.id) === s.name)) return;
    deps.current.setSources((l) => l.map((s) => (s.kind === 'port' && n.has(s.id) && n.get(s.id) !== s.name ? { ...s, name: n.get(s.id)! } : s)));
  }, [list, sources]);
  // W2 (D660): a port renamed after it opened (its profile's name, " · 2") writes the new name in {port} from then on
  useEffect(() => {
    const c = deps.current.clientRef.current;
    for (const id of [...sent.current.keys()]) {
      const s = sources.find((x) => x.id === id);
      if (s && c && s.name !== sent.current.get(id)) {
        sent.current.set(id, s.name);
        c.setOptions(id, { name: s.name });
      }
    }
  }, [sources]);

  // D27/D57: each profile keeps how many of its ports are open (plus those missing at the reload), without an undo entry.
  useEffect(() => {
    if (!synced) return;
    const counts = new Map<string, { n: number; ids: PortIds }>();
    for (const s of sources) {
      if (s.kind !== 'port') continue;
      const ids = idsOf(s);
      const id = profileFor([], ids).id;
      const had = counts.get(id);
      counts.set(id, { n: (had?.n ?? 0) + 1, ids });
    }
    let next = list;
    let changed = false;
    for (const p of list) {
      const want = (counts.get(p.id)?.n ?? 0) + (missing.current.get(p.id) ?? 0);
      if (p.openCount !== want) {
        next = next.map((q) => (q.id === p.id ? { ...q, openCount: Math.min(want, 16) } : q));
        changed = true;
      }
    }
    for (const [id, c] of counts) {
      if (list.some((p) => p.id === id)) continue;
      next = upsertProfile(next, { ...profileFor([], c.ids), openCount: c.n });
      changed = true;
    }
    if (changed) hub.restore('ports', { list: next });
  }, [hub, list, sources, synced]);

  // D27: reopen after a reload the ports that were open and that this browser still allows; S5e2 (D199) reopens a
  // session file's ports the same way (`reopenProfiles`).
  const reopenRun = async (list: readonly PortProfile[], isGone: () => boolean): Promise<void> => {
    {
      const serial = pageSerial();
      const entries = serial ? [...list] : [];
      if (!serial || entries.length === 0) return;
      let granted: SerialPortLike[] = [];
      try {
        granted = await serial.getPorts();
      } catch {
        granted = [];
      }
      if (isGone()) return;
      const mod = await loadNames();
      const lost: string[] = [];
      const miss = (p: PortProfile) => {
        missing.current.set(p.id, (missing.current.get(p.id) ?? 0) + 1);
        const n = mod.portLabel(p.ids, p.name);
        if (!lost.includes(n)) lost.push(n);
      };
      if (granted.length > 0) {
        const D = deps.current;
        const c = await D.getClient();
        if (isGone()) return;
        const items = entries.map((p) => {
          const id = D.nextId();
          const name = mod.portLabel(p.ids, p.name);
          const spec = specFor(p.ids, p, false);
          D.begin({ id, name, kind: 'port', usb: { vendorId: p.ids.usbVendorId, productId: p.ids.usbProductId }, settings: settingsLabel(spec.settings as LineSettings) });
          D.setMirrors((m) => ({ ...m, [id]: c.mirror(id) }));
          markOpened(id, { settings: spec.settings as LineSettings, rest: restKey(p), touch: false });
          sent.current.set(id, name);
          return { id, spec, sameAs: sameAsKey(p), options: { ...D.options(), name } };
        });
        const w = waits.begin({ kind: 'open', name: items.length === 1 ? mod.portLabel(entries[0].ids, entries[0].name) : D.t('serial.port.reopening', { n: items.length }) });
        let kinds: string[];
        try {
          kinds = await c.reopen(items);
        } catch {
          kinds = items.map(() => 'failed');
        } finally {
          w.end();
        }
        kinds.forEach((k, i) => {
          if (k !== 'none' && k !== 'failed') return;
          miss(entries[i]);
          markOpened(items[i].id, null);
          D.close(items[i].id);
        });
      } else entries.forEach(miss);
      if (lost.length > 0) deps.current.say(deps.current.t('serial.port.reloadMissing', { names: lost.join(', ') }));
    }
  };
  const reopenRef = useRef(reopenRun);
  reopenRef.current = reopenRun;
  const reopenProfiles = useCallback((list: readonly PortProfile[]) => reopenRef.current(list, () => false), []);
  useEffect(() => {
    let gone = false;
    void reopenRef.current(toReopen(hub.get().ports.list), () => gone)
      .catch(() => undefined)
      .finally(() => {
        if (!gone) setSynced(true);
      });
    return () => {
      gone = true;
    };
  }, [hub]);

  const profileOf = useCallback((e: SourceEntry | null): PortProfile | null => (e && e.kind === 'port' ? profileFor(list, idsOf(e)) : null), [list]);

  /** True when the open port runs with other DTR/RTS-at-open, pacing or connect settings than its profile (D116). */
  const pending = useCallback((e: SourceEntry | null): boolean => {
    if (!e || e.kind !== 'port') return false;
    const o = opened[e.id];
    return !!o && !o.touch && o.rest !== restKey(profileFor(list, idsOf(e)));
  }, [list, opened]);

  return {
    list,
    full,
    signals,
    paused,
    pause,
    needsGrant,
    touch,
    connect,
    change,
    changeLine,
    reopen,
    reopenProfiles,
    reconnect,
    choose,
    setOut,
    sendBreak,
    askTouch,
    confirmTouch,
    cancelTouch: useCallback(() => setTouch(null), []),
    attach,
    profileOf,
    pending,
  };
}

export type PortsApi = ReturnType<typeof usePorts>;
