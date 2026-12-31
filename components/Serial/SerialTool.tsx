import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import type { DeviceId } from '../../lib/serial/devices';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { PortSettings, SourceOptions } from '../../lib/serial/worker/protocol';
import { DEFAULT_SETTINGS, scrollbackBytes, SettingsHub, stepFont, wrapsAt, type Settings, type ViewSettings } from '../../lib/serial/settings';
import { portKey } from '../../lib/serial/page/readingSettings';
import { RULES_CODEC } from '../../lib/serial/page/rulesCodec';
import { useTheme } from '../../lib/ui/theme';
import ReadingTools from './ReadingTools';
import SendBar from './SendBar';
import { useReading, type Reading } from './useReading';
import { waits } from './waits';
import { useI18n } from '../../lib/ui/i18n';
import { CapturesView, FilterBar, FindBar, KeyMap, LogsView, MacroRow, LoggerEditor, MacroEditor, PortInspector, CaptureBuilder, RulesInspector, SerialViewPanel, SessionReview, TileInspector } from './lazy';
import { useKeyMap } from './useKeyMap';
import PortsPanel from './PortsPanel';
import { usePorts } from './usePorts';
import SerialShell from './SerialShell';
import SerialStatusLine from './SerialStatusLine';
import SerialNote from './SerialNote';
import SerialTitleBar from './SerialTitleBar';
import SerialToolbar, { setView } from './SerialToolbar';
import StartScreen from './StartScreen';
import Terminal from './Terminal';
import type { TerminalView } from './terminalView';
import type { SourceEntry, ValuePick } from './types';
import { copySelection, type CopyMode } from './copySelection';
import { monitorShown, SERIAL_LAYOUT_KEY, useSerialLayout } from './useSerialLayout';
import { parseExtras, RIGHT_TABS, shownTab, type SerialView } from '../../lib/serial/page/layoutExtras';
import { RightPane, RightTabBar } from './RightTabs';
import { LoggersPanel } from '../Logging/LoggersPanel';
import { LoggersHead, RecordTools, useLoggerHost } from './loggerHost';
import { CapturesPanel } from './CapturesPanel';
import { CaptureRows } from './lazy';
import { useLoggers, type Loggers } from './useLoggers';
import lgcss from '../../styles/Loggers.module.css';
import { loadModel, modelHub } from './modelLoad';
import { useValues } from './useValues';
import { useCaptureEdit } from '../Logging/useCaptureEdit';
import ValuesStrip, { AwakeChip, TilePin } from './ValuesStrip';
import { RecoverBar, SaveMenu } from './SessionUi';
import { useSession } from './useSession';
import { useLogFile } from './useLogFile';
import { simPortName } from '../../lib/serial/simPorts';

type SpawnModule = typeof import('../../lib/serial/worker/spawn');
type DevicesModule = typeof import('../../lib/serial/devices');
const SERVER_SETTINGS: Settings = DEFAULT_SETTINGS;
const now = (): number => performance.timeOrigin + performance.now();

/** "115200 8N1" (and "RTS/CTS" with flow control). */
export function settingsText(s: PortSettings): string {
  const parity = s.parity === 'even' ? 'E' : s.parity === 'odd' ? 'O' : 'N';
  return `${s.baudRate} ${s.dataBits ?? 8}${parity}${s.stopBits ?? 1}${s.flowControl === 'hardware' ? ' RTS/CTS' : ''}`;
}

function sourceOptions(v: ViewSettings, deviceTime?: string): SourceOptions {
  return {
    limits: { lines: v.scrollback, bytes: scrollbackBytes(v.scrollback) },
    line: { clearSeparator: v.clearSeparator },
    ...(deviceTime ? { deviceTime } : {}),
  };
}

/** The median of a few animation-frame intervals (ms), so the worker's batches follow this screen's frames (D60). */
function frameInterval(): Promise<number> {
  return new Promise((resolve) => {
    const ts: number[] = [];
    const step = (t: number) => {
      ts.push(t);
      if (ts.length < 12) requestAnimationFrame(step);
      else {
        const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b);
        resolve(Math.max(4, Math.min(50, d[d.length >> 1])));
      }
    };
    requestAnimationFrame(step);
  });
}

/**
 * The serial monitor's page (S5a1): the sources open (simulated devices and granted ports), the client to the serial
 * worker (opened on first use), the settings hub (D20, D80), and the shell's parts. The terminal's drawing is outside
 * React (terminalView.ts); batches only schedule its next frame.
 */
export default function SerialTool() {
  const { t, locale } = useI18n();
  const [hub] = useState(() => {
    const h = new SettingsHub(typeof window === 'undefined' ? null : safeStorage(), { rules: RULES_CODEC });
    modelHub(h);
    return h;
  });
  // V2a (D560): the model part, which reads the kept captures, loggers and tiles, as soon as the page is up
  useEffect(() => void loadModel(), []);
  const settings = useSyncExternalStore(hub.subscribe, hub.get, () => SERVER_SETTINGS);
  const view = settings.view;
  const L = useSerialLayout();
  const wrap = wrapsAt(view.wrap, L.mode === 'phone');
  const [hasSerial, setHasSerial] = useState(true);
  const [sources, setSources] = useState<SourceEntry[]>([]);
  const [states, setStates] = useState<Record<string, string>>({});
  const [mirrors, setMirrors] = useState<Record<string, SourceMirror>>({});
  const [active, setActive] = useState<string | null>(null);
  const [showStart, setShowStart] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [engine, setEngine] = useState<'worker' | 'local' | null>(null);
  const [stalled, setStalled] = useState(false);
  const [message, setMessage] = useState<{ text: string; kind: 'info' | 'error' } | null>(null);
  const [start, setStart] = useState(0);
  const clientRef = useRef<SerialClient | null>(null);
  const pending = useRef<Promise<SerialClient> | null>(null);
  const viewRef = useRef<TerminalView | null>(null);
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const viewSet = useRef(view);
  viewSet.current = view;
  const portSeq = useRef(0);
  const msgTimer = useRef(0);
  const attachPorts = useRef<((c: SerialClient) => void) | null>(null);
  const rdRef = useRef<Reading | null>(null);
  // S5c2: the loggers (useLoggers.ts); the Inspector opens for the logger editor in every layout.
  const loRef = useRef<Loggers | null>(null);
  const layoutRef = useRef(L);
  layoutRef.current = L;
  // U1b (R16, D381): opening a logger or a tile selects its tab of the right sidebar, as a new port selects Port
  const openLogger = useCallback(() => {
    layoutRef.current.setOpen('right', true);
    layoutRef.current.setRightTab('logger');
  }, []);
  const openTile = useCallback(() => {
    layoutRef.current.setOpen('right', true);
    layoutRef.current.setRightTab('tile');
  }, []);
  // V2b (D570, D571): the Captures section's "+" and rows, "Comes from" in Inspector › Tile and the logger editor's
  // Values open a capture (null: a new one) in Inspector › Capture. V3a (D584): the builder's state is useCaptureEdit's,
  // every opening selects the Capture tab; a value pick is "Capture this value" (D581). The harness reads the last ask.
  const openCaptureTab = useCallback(() => {
    // V3b (D590): in the Captures view the builder is there; the Monitor's Inspector only keeps the tab chosen
    if (layoutRef.current.view !== 'captures') layoutRef.current.setOpen('right', true);
    layoutRef.current.setRightTab('capture');
  }, []);
  const cap = useCaptureEdit(openCaptureTab);
  const capOpen = cap.openCapture;
  const openCapture = useCallback((id: string | null, pick?: ValuePick) => {
    (window as unknown as { __serialCaptureOpened?: string | null }).__serialCaptureOpened = id;
    capOpen(id, pick);
  }, [capOpen]);
  const { theme } = useTheme();

  useEffect(() => setHasSerial(typeof navigator !== 'undefined' && 'serial' in navigator), []);

  const say = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setMessage({ text, kind });
    window.clearTimeout(msgTimer.current);
    msgTimer.current = window.setTimeout(() => setMessage(null), kind === 'error' ? 10000 : 4000);
  }, []);
  // S6c1 (D288): a message said in one language goes when the page switches to the other (finding 17)
  useEffect(() => setMessage(null), [locale]);

  const getClient = useCallback((): Promise<SerialClient> => {
    if (!pending.current) {
      const w = waits.begin({ kind: 'engine' });
      // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
      const p = (import('../../lib/serial/worker/spawn') as Promise<SpawnModule>)
        .then((mod) => mod.openSerialClient())
        .then((c) => {
          clientRef.current = c;
          attachPorts.current?.(c);
          setEngine(c.kind);
          c.on('batch', () => viewRef.current?.schedule());
          c.on('state', (id, st) => setStates((s) => (s[id] === st.kind ? s : { ...s, [id]: st.kind })));
          c.on('stall', () => setStalled(true));
          c.on('answer', () => setStalled(false));
          c.on('restart', () => {
            setStalled(false);
            viewRef.current?.schedule();
          });
          // Batches at half this screen's frame interval (D83): a line then waits at most half a frame for its batch
          // and one frame for the paint, so it is on screen about a frame after it arrived (B-LATENCY at B-RATE).
          void frameInterval().then((ms) => c.frame(ms / 2));
          return c;
        })
        .finally(() => w.end());
      p.catch(() => {
        pending.current = null;
      });
      pending.current = p;
    }
    return pending.current;
  }, []);

  const begin = useCallback((entry: SourceEntry) => {
    setShowStart(false);
    setSources((list) => [...list, entry]);
    setStates((s) => ({ ...s, [entry.id]: 'opening' }));
    setActive(entry.id);
    setStart((s) => s || now());
    window.setTimeout(() => document.querySelector<HTMLElement>('[data-testid=serial-scroller]')?.focus({ preventScroll: true }), 0);
  }, []);

  const failed = useCallback((id: string, name: string, e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    setStates((s) => ({ ...s, [id]: 'failed' }));
    say(t('serial.err.open', { name, message: msg }), 'error');
  }, [say, t]);

  const openExample = useCallback(async (d: DeviceId) => {
    const id = `dev-${d}`;
    if (sourcesRef.current.some((s) => s.id === id)) {
      setShowStart(false);
      setActive(id);
      return;
    }
    // W2 (R37, D660): a simulated device's port is named like a real one (SCOM1); its own name shows beside it
    const name = simPortName(d);
    begin({ id, name, kind: 'device', device: d, settings: '115200 8N1' });
    const w = waits.begin({ kind: 'open', name });
    try {
      // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
      const devs = import('../../lib/serial/devices') as Promise<DevicesModule>;
      const md = loadModel();
      const c = await getClient();
      setMirrors((m) => ({ ...m, [id]: c.mirror(id) }));
      const entry = (await devs).DEVICES.find((x) => x.id === d);
      if (entry) setSources((list) => list.map((s) => (s.id === id ? { ...s, settings: settingsText(entry.settings) } : s)));
      if (entry) rdRef.current?.seedExample(id, entry, await md);
      await c.openSource(id, { kind: 'device', device: d }, { ...sourceOptions(viewSet.current, entry?.deviceTime), name });
    } catch (e) {
      failed(id, name, e);
    } finally {
      w.end();
    }
  }, [begin, failed, getClient, t]);

  const closeSource = useCallback(async (id: string) => {
    const c = clientRef.current;
    const list = sourcesRef.current;
    const i = list.findIndex((s) => s.id === id);
    const next = list.filter((s) => s.id !== id);
    setSources(next);
    setActive((a) => (a === id ? next[Math.min(i, next.length - 1)]?.id ?? null : a));
    setMirrors((m) => {
      const n = { ...m };
      delete n[id];
      return n;
    });
    viewRef.current?.forget(id);
    if (!c) return;
    try {
      await c.closeSource(id);
    } catch {
      // already closed or never opened
    }
    c.removeSource(id);
  }, []);

  // S5a2: real ports, their profiles, the Inspector's actions and the reopen after a reload (usePorts.ts).
  const ports = usePorts({
    t,
    hub,
    getClient,
    clientRef,
    sources,
    sourcesRef,
    setSources,
    setMirrors,
    begin,
    failed,
    say,
    options: () => sourceOptions(viewSet.current),
    nextId: () => `port-${++portSeq.current}`,
    close: (id) => void closeSource(id),
    openInspector: () => {
      if (L.mode === 'wide') L.setOpen('right', true);
      L.setRightTab('port');
    },
    // D25: the port's macros flagged "send on connect" (S5b) go after every open and reconnect
    connectFor: (usb) => rdRef.current?.connectFor(portKey({ kind: 'port', usb })) ?? [],
  });
  attachPorts.current = ports.attach;
  const connectPort = ports.connect;

  // Settings that the worker applies (D31, D32) go to every open source.
  const applied = useRef({ scrollback: view.scrollback, clearSeparator: view.clearSeparator });
  useEffect(() => {
    const a = applied.current;
    if (a.scrollback === view.scrollback && a.clearSeparator === view.clearSeparator) return;
    applied.current = { scrollback: view.scrollback, clearSeparator: view.clearSeparator };
    const c = clientRef.current;
    if (!c) return;
    const o = sourceOptions(view);
    for (const s of sourcesRef.current) c.setOptions(s.id, { limits: o.limits, line: o.line });
  }, [view]);

  // S5c1: Ctrl+C, Copy and the terminal's menu copy the selection exactly, fetching lines the page does not hold.
  const onCopy = useCallback((mode?: CopyMode) => {
    void copySelection(viewRef.current, clientRef.current, typeof mode === 'string' ? mode : 'shown', t, say);
  }, [say, t]);
  // S5c1's "Log this value" (D142) opens S5c2's logger editor with the suggested rule (D150).
  // S6c1 (D283): once the editor has the value, the selection, its button and the pause it made go; the view follows
  // again, so the new values are seen arriving (finding 7)
  // V3a (D581): "Capture this value" opens the capture builder with steps suggested for the value; the view follows again
  const onCaptureValue = useCallback((pick: ValuePick) => {
    openCapture(null, pick);
    const v = viewRef.current;
    v?.clearSelection();
    v?.follow();
  }, [openCapture]);
  const onLogValue = useCallback((pick: ValuePick) => void loRef.current?.logValue(pick).then((ok) => {
    const v = viewRef.current;
    if (!ok || !v) return;
    v.clearSelection();
    v.follow();
  }), []);

  // Ctrl+= / Ctrl+− / Ctrl+0 change the terminal's text size anywhere on the page (D30), not the browser's zoom.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || !monitorShown()) return;
      const v = hub.get().view;
      let size = 0;
      if (e.key === '=' || e.key === '+') size = stepFont(v.fontSize, 1);
      else if (e.key === '-' || e.key === '_') size = stepFont(v.fontSize, -1);
      else if (e.key === '0') size = 13;
      else return;
      e.preventDefault();
      if (size !== v.fontSize) setView(hub, t, { fontSize: size });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hub, t]);

  // The harness's handle (and a console's): the client, the view and the sources.
  useEffect(() => {
    (window as unknown as { __serial?: unknown }).__serial = {
      get client() {
        return clientRef.current;
      },
      get view() {
        return viewRef.current;
      },
      sources: () => sourcesRef.current,
      hub,
    };
  }, [hub]);

  useEffect(() => () => {
    window.clearTimeout(msgTimer.current);
    void clientRef.current?.dispose();
  }, []);

  const entry = sources.find((s) => s.id === active) ?? null;
  const mirror = active ? mirrors[active] ?? null : null;
  const startShown = sources.length === 0 || showStart;
  const toggleFreeze = useCallback(() => setFrozen((f) => !f), []);
  const restart = useCallback(() => void clientRef.current?.restart(), []);
  const names = useMemo(() => sources.map((s) => (s.kind === 'device' && s.device ? { ...s, name: simPortName(s.device) } : s)), [sources]);
  const named = names.find((s) => s.id === active) ?? null;
  const rd = useReading({ t, hub, settings, theme, clientRef, viewRef, entry, mirror, active, say });
  rdRef.current = rd;
  // S6d2 (D323): Inspector › Colour rules and Inspector › Macro open the Inspector; a macro's section closes when another
  // port is shown (its macros are the port's). U1b (D381): each opening selects its tab, during this render.
  const rulesOpen = rd.rulesOpen, macroEdit = rd.macroEdit, setRulesOpen = rd.setRulesOpen, setMacroEdit = rd.setMacroEdit;
  const [seenTick, setSeenTick] = useState(0);
  if (rd.inspectTick !== seenTick) {
    setSeenTick(rd.inspectTick);
    L.setRightTab(rd.inspectWhat);
  }
  useEffect(() => {
    if (rd.inspectTick) layoutRef.current.setOpen('right', true);
  }, [rd.inspectTick]);
  useEffect(() => setMacroEdit(null), [active, setMacroEdit]);
  // U1b (D383): a kept Colours tab brings the colour rules back on load, without opening a hidden Inspector
  useEffect(() => {
    if (parseExtras(safeStorage()?.getItem(SERIAL_LAYOUT_KEY)).rightTab === 'colours') setRulesOpen(true, false);
  }, [setRulesOpen]);
  const lo = useLoggers({ t, hub, settings, history: rd.history, clientRef, engine, sources: names, states, paused: ports.paused, mirrors, active, say, openInspector: openLogger });
  loRef.current = lo;
  const values = useValues({ t, locale, hub, settings, history: rd.history, clientRef, engine, lo, sources: names, states, mirrors, active, say, openInspector: openTile, openCapture });
  // S5e2: Save ▾ (session file, the terminal's lines), Open session with its review, and the recovery note on load.
  const ss = useSession({ t, hub, settings, history: rd.history, clientRef, sources: names, mirrors, active, mirror, lo, rd, ports, openExample, say, start });
  // S5d3: a saved log opened as a read-only tab (Save ▾ › Open a saved log…, and Logs' Open).
  const lf = useLogFile({ t, getClient, begin, setMirrors, failed, say, limits: () => ({ lines: viewSet.current.scrollback, bytes: scrollbackBytes(viewSet.current.scrollback) }) });
  const editingMacro = macroEdit ? rd.macros.find((m) => m.id === macroEdit) ?? null : null;
  const loHost = useLoggerHost(lo);
  // U1b (R16, D380–D382): the right sidebar's tabs with something to show; the chosen one is shown while it has, else
  // the next one with content. When the chosen tab's subject goes (its port closed, the logger deleted or closed), the
  // tab shown in its place becomes the chosen one, so a reload does not bring back what was closed.
  const tabKey = `${named ? 'port,' : ''}${lo.draft ? 'logger,' : ''}${values.selected ? 'tile,' : ''}${cap.ask ? 'capture,' : ''}${rulesOpen ? 'colours,' : ''}${editingMacro ? 'macro' : ''}`;
  const tabs = useMemo(() => RIGHT_TABS.filter((k) => tabKey.includes(k)), [tabKey]);
  const shown = shownTab(L.rightTab, tabs);
  const hadTab = useRef(false);
  useEffect(() => {
    const has = tabs.includes(L.rightTab);
    if (!has && (shown || hadTab.current)) layoutRef.current.setRightTab(shown ?? 'port');
    hadTab.current = has;
  }, [tabs, shown, L.rightTab]);
  // V3b (D503, D590): one builder over one draft, in Inspector › Capture or wide in the Captures view (mounted in one place at a time)
  const capB = (wide?: boolean) => <CaptureBuilder t={t} ed={cap} hub={hub} settings={settings} history={rd.history} mirror={mirror} viewRef={viewRef} open={wide || L.rightOpen}
    layout={wide ? 'wide' : 'side'} frame={!wide} onTile={values.select} onLogger={lo.edit} onGuide={() => L.setView('guide')} />;
  const rightPart = shown === 'colours' ? <RulesInspector rd={rd} open={L.rightOpen} />
    : shown === 'macro' && editingMacro ? <MacroEditor key={editingMacro.id} rd={rd} m={editingMacro} open={L.rightOpen} />
    : shown === 'tile' ? <TileInspector t={t} v={values} lo={lo} sources={names} open={L.rightOpen} openCapture={openCapture} />
    : shown === 'logger' ? <LoggerEditor t={t} lo={loHost} open={L.rightOpen} captures={settings.captures.list} pin={(col) => <TilePin t={t} v={values} column={col} isNew={!!lo.draft?.isNew} />} pinned={values.pinned} openCapture={openCapture} />
    : shown === 'capture' ? (L.view === 'captures' ? null : capB())
    : shown === 'port' && named ? <PortInspector t={t} open={L.rightOpen} entry={named} state={states[named.id] ?? 'closed'} mirror={mirror} ports={ports} onClose={(id) => void closeSource(id)} />
    : null;
  // S6d2 (D320, D321): the key map on `?` (outside text fields and Type in terminal) and the title bar's Keys
  const keys = useKeyMap(() => !!rdRef.current?.typing && rdRef.current.entry?.kind !== 'file');
  const filtered = rd.filterList.some((f) => f.on && f.text) && rd.filterInfo ? rd.filterInfo.visible : null;
  // V2b (D570): the Captures section between Ports and Loggers; its rows (lazy) read the port shown
  const shownPort = entry && entry.kind !== 'file' ? { key: portKey(entry), name: entry.name } : null;
  const capRows = <CaptureRows t={t} v={values} lo={lo} hub={hub} history={rd.history} client={() => clientRef.current} port={shownPort} openCapture={openCapture} />;
  const capsPanel = <CapturesPanel t={t} captures={settings.captures.list} folded={L.folded.captures} onFold={(f) => L.setFold('captures', f)} onNew={() => openCapture(null)} rows={capRows} />;
  const withLoggers = (ports: ReactNode) => (L.leftOpen ? <div className={lgcss.leftCol}>{ports}{capsPanel}<LoggersPanel t={t} lo={loHost} head={<LoggersHead t={t} live={lo.live} folded={L.folded.loggers} onFold={(f) => L.setFold('loggers', f)} />} folded={L.folded.loggers} logCount={lo.logs.rows.length} onLogs={() => L.setView('logs')} /></div> : ports);
  const isOpen = !!active && states[active] === 'open';
  const setWs = L.setView;
  // W6 (R42, D700, D703): the terminal's × shows the start page (only the view: ports, loggers and lines run on); its
  // Back, Escape, a port's row, the Monitor tab or anything opened shows the terminal again
  const backToTerminal = useCallback(() => {
    setShowStart(false);
    window.setTimeout(() => document.querySelector<HTMLElement>('[data-testid=serial-scroller]')?.focus({ preventScroll: true }), 0);
  }, []);
  const onView = (v: SerialView) => {
    if (v === 'monitor') setShowStart(false);
    setWs(v);
  };
  /** The status line's chips open the Monitor's panels: from the Logs or Guide tab they go back to the Monitor first. */
  const toMonitor = (fn: () => void) => () => {
    setWs('monitor');
    fn();
  };

  return (
    <SerialShell
      t={t}
      layout={L}
      view={L.view === 'captures' ? <CapturesView t={t} ed={cap} count={settings.captures.list.length} rows={capRows} builder={capB(true)} onView={onView} /> : L.view === 'logs' ? <LogsView t={t} lo={lo} onView={onView} rd={rd} wrap={wrap} /> : L.view === 'guide' ? <SerialViewPanel t={t} view="guide" onKeys={keys.show} /> : null}
      titleBar={<><SerialTitleBar name={named?.name} onMonitor={() => setShowStart(false)} view={L.view} onView={onView} keys={{ open: keys.open, onOpen: keys.show }} /><SerialNote />{keys.open && <KeyMap t={t} onClose={keys.close} />}</>}
      toolbar={
        <SerialToolbar
          t={t}
          hub={hub}
          view={view}
          wrap={wrap}
          hasSerial={hasSerial}
          hasSource={!!entry}
          leftOpen={L.leftOpen}
          frozen={frozen}
          onToggleLeft={() => L.setOpen('left', !L.leftOpen)}
          onConnect={connectPort}
          onExample={(d) => void openExample(d)}
          onFreeze={toggleFreeze}
          onCopy={onCopy}
          onClear={() => active && clientRef.current?.clear(active)}
          reading={<><RecordTools t={t} lo={lo} active={active} shown={() => (mirror ? mirror.end - mirror.first : 0)} /><ReadingTools rd={rd} rulesShown={rulesOpen && L.rightOpen && shown === 'colours'} /></>}
          save={<SaveMenu t={t} s={ss} onOpenLog={lf.open} shown={mirror ? mirror.end - mirror.first : 0} filtered={filtered} hasSource={!!entry} />}
          right={L.mode === 'phone' ? undefined : { shown: L.rightOpen, has: !!(rightPart && shown), onToggle: () => L.setOpen('right', !L.rightOpen) }}
        />
      }
      left={withLoggers(<PortsPanel t={t} open={L.leftOpen} sources={names} states={states} active={active} mirrors={mirrors} ports={ports} hasSerial={hasSerial} onConnect={connectPort} folded={L.folded.ports} onFold={(f) => L.setFold('ports', f)} onOpen={() => L.setOpen('left', true)} onActivate={(id) => { setShowStart(false); setActive(id); L.setRightTab('port'); }} onClose={(id) => void closeSource(id)} />)}
      stage={
        <>
          <RecoverBar t={t} s={ss} />
          {ss.review && <SessionReview t={t} s={ss} />}
          {/* The start card lies over all of this (the recover bar above stays on top of it): while it shows, nothing
              under it takes the focus or a key (BL721: Tab stopped on the covered terminal, and over an open port
              also on the tiles', the filters' and the send bar's buttons). The box itself is not laid out, so the
              stage's column is as before. */}
          <div style={COVERED_BOX} inert={startShown} data-testid="serial-under-start">
            <ValuesStrip t={t} v={values} loggers={lo.list} canAdd={!!entry && entry.kind !== 'file'} tileShown={shown === 'tile' && L.rightOpen} />
            {rd.find.open && <FindBar rd={rd} />}
            {!!rd.active && (rd.filterOpen || rd.filterList.length > 0) && <FilterBar rd={rd} />}
            <Terminal
              t={t}
              sources={names}
              active={active}
              states={states}
              onActivate={setActive}
              onClose={(id) => void closeSource(id)}
              mirror={mirror}
              view={view}
              wrap={wrap}
              start={start}
              frozen={frozen}
              onFrozen={setFrozen}
              viewRef={viewRef}
              onCopy={onCopy}
              onLogValue={onLogValue}
              onCaptureValue={onCaptureValue}
              onValuesIn={values.valuesIn}
              onCloseView={() => setShowStart(true)}
            />
            {entry && <SendBar rd={rd} open={isOpen} />}
            {entry && <MacroRow rd={rd} open={isOpen} />}
          </div>
          {startShown && (
            <StartScreen
              t={t}
              hasSerial={hasSerial}
              onClose={sources.length > 0 ? backToTerminal : undefined}
              onConnect={connectPort}
              onExample={(d) => void openExample(d)}
              onOpenLog={(f, n, m) => { setShowStart(false); return lf.open(f, n, m); }}
            />
          )}
        </>
      }
      right={rightPart && shown ? <RightPane t={t} tabs={tabs} shown={shown} onChoose={L.setRightTab} open={L.rightOpen} head={L.mode !== 'phone'}>{rightPart}</RightPane> : null}
      rightTabs={shown ? <RightTabBar t={t} tabs={tabs} shown={shown} onChoose={L.setRightTab} sheet /> : undefined}
      status={<SerialStatusLine t={t} entry={named} mirror={mirror} engine={engine} stalled={stalled} onRestart={restart} message={message} frozen={frozen} onPort={toMonitor(() => { L.setOpen('right', true); L.setRightTab('port'); })} loggers={values.running} onLoggers={toMonitor(() => L.showLeft('loggers'))} state={active ? states[active] : undefined} paused={!!active && !!ports.paused[active]} extra={<AwakeChip t={t} v={values} />} />}
    />
  );
}

/** A box that is not laid out: its children stand in the stage's column as if it were not there. */
const COVERED_BOX = { display: 'contents' } as const;

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
