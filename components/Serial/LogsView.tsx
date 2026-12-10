// The Logs tab's view (U3a, R17, R22, D420–D429): over the Monitor as the title bar's other views (D347), a compact file
// browser on the left (the logs of this visit and of earlier ones as a tree by day, then logger, one line a file with
// its state and size; the folder line with Choose, Stop using, Reconnect folder and Firefox's words) and the selected
// logs on the right (U3b: LogTabs.tsx, several open at once, each in a tab). The tree follows the WAI-ARIA tree pattern
// (one Tab stop, ↑ ↓ Home End, → ← to open, close and climb, Enter or a click previews the file in the reader, a
// double-click keeps it open, Delete asks); the selected file is the shown tab's; a file being written grows in its own
// row only. On a phone one pane at a time: the browser, then the log with a way back. A part loaded on first use
// (lazy.tsx `LogsView`) with its own words (serialLogView.ts, D332) and styles.
import { type KeyboardEvent, memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { SerialView } from '../../lib/serial/page/layoutExtras';
import { afterRemove, dayOf, fileKey, logTree, treeMove, visibleItems, type TreeItem } from '../../lib/serial/page/logTree';
import type { LogRow } from '../../lib/serial/page/logs';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialLogView';
import sv from '../../styles/Serial.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import v from '../../styles/SerialLogView.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { LiveCounts } from './LogDetails';
import LogTabs from './LogTabs';
import { closeLog, openLog, viewer } from './logViewer';
import { folderWanted, NoteText, ReconnectBar } from './LogsFolder';
import { formatBytes } from './usePorts';
import type { LoggerLive, Loggers } from './useLoggers';
import type { Reading } from './useReading';

/** What the view keeps while the visitor is on other tabs (the page's lifetime; D425). */
const kept = { focus: null as string | null, folded: new Set<string>(), pane: 'list' as 'list' | 'detail' };

const phoneNow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;

interface RowProps {
  t: TFunc;
  item: TreeItem;
  focused: boolean;
  selected: boolean;
  folded: boolean;
  dayText: string;
  colour: string | null;
  live: LoggerLive;
  setEl: (key: string, el: HTMLLIElement | null) => void;
  onPress: (item: TreeItem) => void;
  onKeep: (item: TreeItem) => void;
}

/** One line of the tree; memo'd so a focus or selection change redraws two lines. */
const TreeRow = memo(function TreeRow({ t, item, focused, selected, folded, dayText, colour, live, setEl, onPress, onKeep }: RowProps) {
  const common = {
    ref: (el: HTMLLIElement | null) => setEl(item.key, el),
    role: 'treeitem',
    className: v.item,
    style: { ['--lv' as string]: item.level },
    'aria-level': item.level,
    tabIndex: focused ? 0 : -1,
    'data-key': item.key,
    onClick: () => onPress(item),
    onDoubleClick: () => onKeep(item),
  } as const;
  if (item.kind === 'file') {
    const r = item.row;
    const name = r.status === 'folder' && r.entry.target ? r.entry.target : r.entry.name;
    return (
      <li {...common} aria-selected={selected} title={name} data-testid="serial-log-row" data-id={r.entry.id} data-row={r.key} data-status={r.status} data-live={r.live ? '' : undefined}>
        <span className={v.fileName}>{name}</span>
        <span className={v.chip} data-status={r.status} title={t(`serialLogView.status.${r.status}`)}>{t(`serialLogView.short.${r.status}`)}</span>
        <span className={v.meta} data-testid="serial-log-size">{r.status === 'writing' && r.live ? <LiveCounts live={live} row={r} /> : formatBytes(r.size)}</span>
      </li>
    );
  }
  const n = item.kind === 'day' ? item.day.files : item.group.rows.length;
  return (
    <li {...common} aria-expanded={!folded} aria-selected={false} data-testid={item.kind === 'day' ? 'serial-logtree-day' : 'serial-logtree-logger'} data-day={item.kind === 'day' ? item.day.day : item.group.day}>
      <span className={v.caret} aria-hidden="true">›</span>
      {item.kind === 'logger' && <span className={v.dot} style={colour ? { background: colour } : undefined} aria-hidden="true" />}
      <span className={`${v.name} ${item.kind === 'day' ? v.dayName : ''}`}>{item.kind === 'day' ? dayText : item.group.logger}</span>
      <span className={v.meta}>{n === 1 ? t('serialLogView.files1') : t('serialLogView.files', { n })}{item.kind === 'day' ? ` · ${formatBytes(item.day.bytes)}` : ''}</span>
    </li>
  );
});

export interface LogsViewProps {
  t: TFunc;
  lo: Loggers;
  onView: (view: SerialView) => void;
  /** U3b: the page's reading (its view settings, colour rules and messages) and whether lines wrap, for the tabs. */
  rd: Reading;
  wrap: boolean;
}

export default function LogsView({ t, lo, rd, wrap }: LogsViewProps) {
  const L = lo.logs;
  const vs = useSyncExternalStore(viewer.subscribe, viewer.get, viewer.get);
  const selected = vs.list.active;
  const [focusKey, setFocusState] = useState(kept.focus);
  const [folded, setFoldedState] = useState(kept.folded);
  const [pane, setPaneState] = useState(kept.pane);
  const [confirm, setConfirm] = useState<LogRow | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const tree = useRef<HTMLUListElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const els = useRef(new Map<string, HTMLLIElement>());
  /** Where the focus goes after the next render: a tree item, the log's heading (a phone), or nowhere. */
  const want = useRef<'tree' | 'head' | null>(null);

  const setFocus = (k: string | null) => setFocusState((kept.focus = k));
  const setFolded = (s: Set<string>) => setFoldedState((kept.folded = s));
  const setPane = (p: 'list' | 'detail') => setPaneState((kept.pane = p));

  const scan = L.scan;
  useEffect(() => {
    void scan();
  }, [scan]);

  const days = useMemo(() => logTree(L.rows), [L.rows]);
  const items = useMemo(() => visibleItems(days, folded), [days, folded]);
  const row = useMemo(() => L.rows.find((r) => r.key === selected) ?? null, [L.rows, selected]);
  const selectedItem = row ? fileKey(row) : null;
  // the roving Tab stop: the focused item while it is shown, else the selected file's, else the first item
  const stop = items.some((x) => x.key === focusKey) ? focusKey : items.some((x) => x.key === selectedItem) ? selectedItem : (items[0]?.key ?? null);

  useEffect(() => {
    const w = want.current;
    want.current = null;
    if (w === 'tree' && stop) els.current.get(stop)?.focus();
    else if (w === 'head') head.current?.focus();
  });

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (confirm && !d.open) d.showModal();
    else if (!confirm && d.open) d.close();
  }, [confirm]);

  const setEl = useCallback((key: string, el: HTMLLIElement | null) => {
    if (el) els.current.set(key, el);
    else els.current.delete(key);
  }, []);

  const deps = useMemo(() => ({ kept: L.kept }), [L.kept]);
  /** A press previews the file in the reader, a double-click keeps it open (D460). */
  const select = (key: string, keep = false) => {
    const it = items.find((x) => x.key === key);
    if (!it || it.kind !== 'file') return;
    openLog(it.row, keep, deps);
    setFocus(key);
    setPane('detail');
    want.current = phoneNow() ? 'head' : 'tree';
  };
  const toggle = (key: string, fold = !folded.has(key)) => {
    const next = new Set(folded);
    if (fold) next.add(key);
    else next.delete(key);
    setFolded(next);
    setFocus(key);
    want.current = 'tree';
  };
  const ask = (r: LogRow) => {
    if (r.status !== 'writing') setConfirm(r);
  };
  const remove = async (r: LogRow) => {
    const next = afterRemove(days, r.key);
    if (!(await L.remove(r))) return;
    // D461: the deleted log's tab closes; the next file shows in its place
    closeLog(r.key);
    const nr = next ? L.rows.find((x) => x.key === next) : undefined;
    if (nr) openLog(nr, false, deps);
    setFocus(next ? fileKey({ key: next }) : null);
    if (phoneNow()) setPane('list');
    want.current = 'tree';
  };

  const pressRef = useRef<(item: TreeItem) => void>(() => undefined);
  pressRef.current = (item) => (item.kind === 'file' ? select(item.key) : toggle(item.key));
  const onPress = useCallback((item: TreeItem) => pressRef.current(item), []);
  const keepRef = useRef<(item: TreeItem) => void>(() => undefined);
  keepRef.current = (item) => {
    if (item.kind === 'file') select(item.key, true);
  };
  const onKeep = useCallback((item: TreeItem) => keepRef.current(item), []);

  const onKey = (ev: KeyboardEvent<HTMLUListElement>) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const m = treeMove(items, stop, ev.key, folded);
    if (!m) return;
    ev.preventDefault();
    if (m.do === 'focus') {
      setFocus(m.key);
      want.current = 'tree';
    } else if (m.do === 'fold') toggle(m.key, m.fold);
    else if (m.do === 'toggle') toggle(m.key);
    else if (m.do === 'select') select(m.key);
    else {
      const it = items.find((x) => x.key === m.key);
      if (it?.kind === 'file') ask(it.row);
    }
  };

  const back = () => {
    setPane('list');
    want.current = 'tree';
  };

  const now = Date.now();
  const today = dayOf(now);
  const yesterday = dayOf(now - 86_400_000);
  const dayText = (day: string) => (day === today ? `${t('serialLogView.today')} · ${day}` : day === yesterday ? `${t('serialLogView.yesterday')} · ${day}` : day);
  const colours = new Map(lo.list.map((e) => [e.spec.name, e.colour]));

  const f = L.folder;
  const rows = L.rows;
  const keptOnly = confirm && (confirm.status === 'browser' || confirm.status === 'interrupted' || confirm.status === 'unsaved' || confirm.status === 'waiting');
  return (
    <section id="serial-ws-panel-logs" className={`${sv.wsView} ${v.view}`} role="tabpanel" aria-labelledby="serial-ws-tab-logs" tabIndex={-1} data-testid="serial-view-logs" data-pane={pane}>
      <div className={v.browser} data-testid="serial-logview-browser">
        <div className={v.head}>
          <h2 className={v.title}>{t('serial.ws.logs')}</h2>
          <span className={v.count} data-testid="serial-logview-count">{rows.length === 1 ? t('serialLogView.count1') : t('serialLogView.count', { n: rows.length })}</span>
        </div>
        {folderWanted(lo) && <ReconnectBar t={t} lo={lo} testId="serial-logview-ask" />}
        {L.canPick ? (
          <div className={v.folder} data-testid="serial-logs-folder" data-state={f.kind}>
            {f.kind === 'none' ? (
              <span>{t('serialLogView.folder.none')}</span>
            ) : (
              <>
                <span>{t('serialLogView.folder.label')}</span>
                <span className={v.folderName} title={f.name}>{f.name}</span>
                {f.kind === 'ask' && <span>{t('serialLogView.folder.asks')}</span>}
              </>
            )}
            <button type="button" className={lg.act} onClick={() => void L.choose()} data-testid="serial-logs-choose">
              {f.kind === 'none' ? t('serialLogs.folder.choose') : t('serialLogs.folder.other')}
            </button>
            {f.kind !== 'none' && (
              <button type="button" className={lg.act} onClick={L.forget} title={t('serialLogView.folder.forgetTitle')} data-testid="serial-logs-forget">
                {t('serialLogView.folder.forget')}
              </button>
            )}
          </div>
        ) : (
          <p className={v.note} data-testid="serial-logs-firefox">{t('serialLogs.firefox')}</p>
        )}
        <NoteText t={t} note={L.note} onClose={L.clearNote} />
        {rows.length === 0 ? (
          <p className={v.empty} role="status" data-testid="serial-logs-none">{L.scanned ? t('serialLogView.none') : t('serialLogView.looking')}</p>
        ) : (
          <ul ref={tree} className={v.tree} role="tree" aria-label={t('serialLogView.tree')} onKeyDown={onKey} data-testid="serial-logs-list">
            {items.map((it) => (
              <TreeRow
                key={it.key}
                t={t}
                item={it}
                focused={it.key === stop}
                selected={it.key === selectedItem}
                folded={folded.has(it.key)}
                dayText={it.kind === 'day' ? dayText(it.day.day) : ''}
                colour={it.kind === 'logger' ? (colours.get(it.group.logger) ?? null) : null}
                live={lo.live}
                setEl={setEl}
                onPress={onPress}
                onKeep={onKeep}
              />
            ))}
          </ul>
        )}
      </div>
      <div className={v.detail} data-testid="serial-logview-detail">
        <LogTabs t={t} lo={lo} rd={rd} wrap={wrap} onAsk={ask} onBack={back} headRef={head} />
      </div>
      <dialog ref={dialog} className={pp.dialog} aria-labelledby="serial-logdel-title" data-testid="serial-logdel-dialog" onCancel={(ev) => { ev.preventDefault(); setConfirm(null); want.current = 'tree'; }}>
        <h2 id="serial-logdel-title" className={pp.dialogTitle}>{t('serialLogView.del.title', { name: confirm?.entry.name ?? '' })}</h2>
        <p className={pp.dialogText}>{t(keptOnly ? 'serialLogView.del.only' : 'serialLogView.del.copy', { size: formatBytes(confirm?.size ?? 0) })}</p>
        <div className={pp.dialogRow}>
          <button type="button" className={pp.btn} onClick={() => { setConfirm(null); want.current = 'tree'; }} data-testid="serial-logdel-cancel" autoFocus>
            {t('serialLogView.del.cancel')}
          </button>
          <button type="button" className={pp.btn} data-primary="" onClick={() => {
              const r = confirm;
              setConfirm(null);
              if (r) void remove(r);
            }} data-testid="serial-logdel-go">
            {t('serialLogView.del.go')}
          </button>
        </div>
      </dialog>
    </section>
  );
}
