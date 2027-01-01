// The Logs tab's view (U3a, R17, R22, D420–D429): over the Monitor as the title bar's other views (D347), a compact file
// browser on the left (the logs of this visit and of earlier ones as a tree by day, then logger, one line a file with
// its state and size; the folder line with Choose, Stop using, Reconnect folder and Firefox's words) and the selected
// logs on the right (U3b: LogTabs.tsx, several open at once, each in a tab). The tree follows the WAI-ARIA tree pattern
// (one Tab stop, ↑ ↓ Home End, → ← to open, close and climb, Enter or a click previews the file in the reader, a
// double-click keeps it open, Delete asks); the selected file is the shown tab's; a file being written grows in its own
// row only. On a phone one pane at a time: the browser, then the log with a way back. A part loaded on first use
// (lazy.tsx `LogsView`) with its own words (serialLogView.ts, D332) and styles.
// W3 (R43, D670–D679): several logs selected at once (Ctrl/Cmd-click, Shift-click, Ctrl+A, Shift+↑/↓, Ctrl+Space, a
// checkbox on each line, a day's or logger's checkbox for all its logs; Escape clears); with any selected so, the
// details' place (a phone: a bar under the browser) shows LogSelection.tsx, and one Delete asks once for them all,
// leaving out the logs being written. A plain click previews one log as before and ends the selection.
import { type KeyboardEvent, type MouseEvent, memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { SerialView } from '../../lib/serial/page/layoutExtras';
import { afterRemoveAll, groupFiles, groupState, KEPT_ONLY, pickGroup, pickKeep, pickPlan, pickRange, pickToggle, shownFiles } from '../../lib/serial/page/logPick';
import { dayOf, fileKey, logTree, treeMove, visibleItems, type TreeItem } from '../../lib/logging/page/logTree';
import type { LogRow } from '../../lib/logging/page/logs';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialLogView';
import sv from '../../styles/Serial.module.css';
import lg from '../../styles/Loggers.module.css';
import v from '../../styles/SerialLogView.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { LiveCounts } from './LogDetails';
import LogSelection from './LogSelection';
import LogTabs from './LogTabs';
import { closeLog, openLog, viewer } from './logViewer';
import { folderWanted, NoteText, ReconnectBar } from '../Logging/LogsFolder';
import { formatBytes } from '../../lib/logging/page/bytes';
import type { LoggerLive, Loggers } from './useLoggers';
import type { Reading } from './useReading';

/** What the view keeps while the visitor is on other tabs (the page's lifetime; D425). */
const EMPTY: ReadonlySet<string> = new Set();
const kept = { focus: null as string | null, folded: new Set<string>(), pane: 'list' as 'list' | 'detail', sel: EMPTY, anchor: null as string | null };

const PHONE = '(max-width: 767px)';
const phoneNow = () => typeof window !== 'undefined' && window.matchMedia(PHONE).matches;
const onPhoneChange = (fn: () => void) => {
  const m = window.matchMedia(PHONE);
  m.addEventListener('change', fn);
  return () => m.removeEventListener('change', fn);
};

/** The keys a click was made with: Ctrl or Cmd adds or takes away one, Shift selects a range. */
interface Mods {
  ctrl: boolean;
  shift: boolean;
}
const modsOf = (e: MouseEvent | KeyboardEvent): Mods => ({ ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });

/** One delete question: a log (as before) or several; logs being written that a Delete of several leaves out. */
interface Ask {
  rows: LogRow[];
  writing: number;
}

interface RowProps {
  t: TFunc;
  item: TreeItem;
  focused: boolean;
  selected: boolean;
  /** Its checkbox: a file's is on when it is in a selection of several; a group's when all, some or none of its files are. */
  check: 'all' | 'some' | 'none';
  folded: boolean;
  dayText: string;
  colour: string | null;
  live: LoggerLive;
  setEl: (key: string, el: HTMLLIElement | null) => void;
  onPress: (item: TreeItem, m: Mods) => void;
  onKeep: (item: TreeItem) => void;
  onCheck: (item: TreeItem) => void;
}

/** One line of the tree; memo'd so a focus or selection change redraws two lines. */
const TreeRow = memo(function TreeRow({ t, item, focused, selected, check, folded, dayText, colour, live, setEl, onPress, onKeep, onCheck }: RowProps) {
  const common = {
    ref: (el: HTMLLIElement | null) => setEl(item.key, el),
    role: 'treeitem',
    className: v.item,
    style: { ['--lv' as string]: item.level },
    'aria-level': item.level,
    tabIndex: focused ? 0 : -1,
    'data-key': item.key,
    onClick: (e: MouseEvent) => onPress(item, modsOf(e)),
    onDoubleClick: (e: MouseEvent) => {
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) onKeep(item);
    },
  } as const;
  // a tree item holds no controls (D421): the checkbox is a picture (an <i>, so the row's spans keep their places) with a click of its own, its state is the item's
  // aria-selected (files) and the keys reach the same (Ctrl+Space on a group)
  const box = (
    <i
      className={v.check}
      data-state={check}
      aria-hidden="true"
      title={item.kind === 'file' ? t('serialLogView.sel.check') : t('serialLogView.sel.checkGroup')}
      data-testid={item.kind === 'file' ? 'serial-log-check' : 'serial-logtree-check'}
      onClick={(e) => {
        e.stopPropagation();
        onCheck(item);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
  if (item.kind === 'file') {
    const r = item.row;
    const name = r.status === 'folder' && r.entry.target ? r.entry.target : r.entry.name;
    return (
      <li {...common} aria-selected={selected} title={name} data-testid="serial-log-row" data-id={r.entry.id} data-row={r.key} data-status={r.status} data-live={r.live ? '' : undefined}>
        {box}
        <span className={v.fileName}>{name}</span>
        <span className={v.chip} data-status={r.status} title={t(`serialLogView.status.${r.status}`)}>{t(`serialLogView.short.${r.status}`)}</span>
        <span className={v.meta} data-testid="serial-log-size">{r.status === 'writing' && r.live ? <LiveCounts live={live} row={r} /> : formatBytes(r.size)}</span>
      </li>
    );
  }
  const n = item.kind === 'day' ? item.day.files : item.group.rows.length;
  return (
    <li {...common} aria-expanded={!folded} aria-selected={false} data-testid={item.kind === 'day' ? 'serial-logtree-day' : 'serial-logtree-logger'} data-day={item.kind === 'day' ? item.day.day : item.group.day}>
      {box}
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
  const [selRaw, setSelState] = useState(kept.sel);
  const [confirm, setConfirm] = useState<Ask | null>(null);
  const [busy, setBusy] = useState<{ done: number; of: number } | null>(null);
  const phone = useSyncExternalStore(onPhoneChange, phoneNow, () => false);
  const dialog = useRef<HTMLDialogElement>(null);
  const tree = useRef<HTMLUListElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const els = useRef(new Map<string, HTMLLIElement>());
  /** Where the focus goes after the next render: a tree item, the log's heading (a phone), or nowhere. */
  const want = useRef<'tree' | 'head' | null>(null);

  const setFocus = (k: string | null) => setFocusState((kept.focus = k));
  const setFolded = (s: Set<string>) => setFoldedState((kept.folded = s));
  const setPane = (p: 'list' | 'detail') => setPaneState((kept.pane = p));
  const setSel = (s: ReadonlySet<string>) => setSelState((kept.sel = s.size ? s : EMPTY));

  const scan = L.scan;
  useEffect(() => {
    void scan();
  }, [scan]);

  const days = useMemo(() => logTree(L.rows), [L.rows]);
  const items = useMemo(() => visibleItems(days, folded), [days, folded]);
  const row = useMemo(() => L.rows.find((r) => r.key === selected) ?? null, [L.rows, selected]);
  const selectedItem = row ? fileKey(row) : null;
  // W3: a selection of several (row keys); none = the one log shown is the selection, as before
  const sel = useMemo(() => pickKeep(selRaw, L.rows), [selRaw, L.rows]);
  const multi = sel.size > 0;
  const plan = useMemo(() => pickPlan(L.rows, sel), [L.rows, sel]);
  const groupsOf = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const d of days) {
      m.set(d.key, groupFiles(days, d.key));
      for (const g of d.groups) m.set(g.key, g.rows.map((r) => r.key));
    }
    return m;
  }, [days]);
  // the roving Tab stop: the focused item while it is shown, else the selected file's, else the first item
  const stop = items.some((x) => x.key === focusKey) ? focusKey : items.some((x) => x.key === selectedItem) ? selectedItem : (items[0]?.key ?? null);

  // before the focus below: a closed question gives the focus back to the tree (W3), not to the page
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (confirm && !d.open) d.showModal();
    else if (!confirm && d.open) d.close();
  }, [confirm]);

  useEffect(() => {
    const w = want.current;
    want.current = null;
    if (w === 'tree' && stop) els.current.get(stop)?.focus();
    else if (w === 'head') head.current?.focus();
  });

  const setEl = useCallback((key: string, el: HTMLLIElement | null) => {
    if (el) els.current.set(key, el);
    else els.current.delete(key);
  }, []);

  const deps = useMemo(() => ({ kept: L.kept, client: L.client }), [L.kept, L.client]);
  /** A press previews the file in the reader, a double-click keeps it open (D460); either ends a selection of several. */
  const select = (key: string, keep = false) => {
    const it = items.find((x) => x.key === key);
    if (!it || it.kind !== 'file') return;
    setSel(EMPTY);
    kept.anchor = it.row.key;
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
  /** The selection a Ctrl/Cmd action starts from: the one of several, else the log shown (D671). */
  const base = (): ReadonlySet<string> => (multi ? sel : row && items.some((x) => x.key === selectedItem) ? new Set([row.key]) : EMPTY);
  /** A selection of several made by a key or a click; empty ends it (the log shown is the selection again). */
  const pick = (next: ReadonlySet<string>, focus: string | null) => {
    setSel(next);
    if (focus) setFocus(focus);
    want.current = 'tree';
  };
  const pickOne = (item: TreeItem, from: ReadonlySet<string>) => {
    if (item.kind === 'file') {
      kept.anchor = item.row.key;
      pick(pickToggle(from, item.row.key), item.key);
    } else pick(pickGroup(from, groupsOf.get(item.key) ?? []), item.key);
  };
  const pickTo = (item: TreeItem, ctrl: boolean) => {
    if (item.kind !== 'file') return;
    const anchor = kept.anchor ?? row?.key ?? null;
    const range = pickRange(items, anchor, item.row.key);
    const next = new Set(ctrl ? base() : EMPTY);
    for (const k of range) next.add(k);
    // an anchor no longer shown (folded away, deleted) gives way to this file
    if (anchor === null || !range.includes(anchor)) kept.anchor = item.row.key;
    pick(next, item.key);
  };
  const ask = (r: LogRow) => {
    if (r.status !== 'writing') setConfirm({ rows: [r], writing: 0 });
  };
  const askAll = () => {
    if (plan.go.length) setConfirm({ rows: plan.go, writing: plan.writing.length });
  };
  /** Deletes one log or several, one after another (D673); the tabs of the deleted close and the next file shows. */
  const remove = async (rs: LogRow[]) => {
    const next = afterRemoveAll(days, new Set(rs.map((r) => r.key)));
    let ok = true;
    if (rs.length > 1) setBusy({ done: 0, of: rs.length });
    for (let i = 0; i < rs.length; i++) {
      // D461: a deleted log's tab closes
      if (await L.remove(rs[i])) closeLog(rs[i].key);
      else ok = false;
      if (rs.length > 1) setBusy({ done: i + 1, of: rs.length });
    }
    setBusy(null);
    // a log that could not be deleted (its message is on the status line) stays, and stays selected
    if (!ok) return;
    setSel(EMPTY);
    kept.anchor = next;
    const nr = next ? L.rows.find((x) => x.key === next) : undefined;
    if (nr) openLog(nr, false, deps);
    setFocus(next ? fileKey({ key: next }) : null);
    if (phoneNow()) setPane('list');
    want.current = 'tree';
  };

  const pressRef = useRef<(item: TreeItem, m: Mods) => void>(() => undefined);
  pressRef.current = (item, m) => {
    if (m.shift) return item.kind === 'file' ? pickTo(item, m.ctrl) : toggle(item.key);
    // on a phone a tap adds or takes away while some are selected (D672)
    if (m.ctrl || (multi && phoneNow() && item.kind === 'file')) return pickOne(item, m.ctrl ? base() : sel);
    return item.kind === 'file' ? select(item.key) : toggle(item.key);
  };
  const onPress = useCallback((item: TreeItem, m: Mods) => pressRef.current(item, m), []);
  const keepRef = useRef<(item: TreeItem) => void>(() => undefined);
  keepRef.current = (item) => {
    if (item.kind === 'file') select(item.key, true);
  };
  const onKeep = useCallback((item: TreeItem) => keepRef.current(item), []);
  // a checkbox adds or takes away from the selection of several only (D671): the log shown is not in it
  const checkRef = useRef<(item: TreeItem) => void>(() => undefined);
  checkRef.current = (item) => pickOne(item, sel);
  const onCheck = useCallback((item: TreeItem) => checkRef.current(item), []);

  const onKey = (ev: KeyboardEvent<HTMLUListElement>) => {
    if (ev.altKey) return;
    const m = modsOf(ev);
    const at = items.find((x) => x.key === stop);
    if (m.ctrl && !m.shift && (ev.key === 'a' || ev.key === 'A')) {
      ev.preventDefault();
      pick(new Set(shownFiles(items)), null);
      return;
    }
    if (m.ctrl && ev.key === ' ') {
      ev.preventDefault();
      if (at) pickOne(at, base());
      return;
    }
    if (m.ctrl) return;
    if (m.shift && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
      ev.preventDefault();
      const mv = treeMove(items, stop, ev.key, folded);
      if (!mv || mv.do !== 'focus') return;
      const to = items.find((x) => x.key === mv.key);
      if (to?.kind === 'file') {
        if (kept.anchor === null || !items.some((x) => x.kind === 'file' && x.row.key === kept.anchor)) kept.anchor = at?.kind === 'file' ? at.row.key : to.row.key;
        pickTo(to, false);
      } else {
        setFocus(mv.key);
        want.current = 'tree';
      }
      return;
    }
    if (ev.key === 'Delete' && multi) {
      ev.preventDefault();
      askAll();
      return;
    }
    const mv = treeMove(items, stop, ev.key, folded);
    if (!mv) return;
    ev.preventDefault();
    if (mv.do === 'focus') {
      setFocus(mv.key);
      want.current = 'tree';
    } else if (mv.do === 'fold') toggle(mv.key, mv.fold);
    else if (mv.do === 'toggle') toggle(mv.key);
    else if (mv.do === 'select') select(mv.key);
    else {
      const it = items.find((x) => x.key === mv.key);
      if (it?.kind === 'file') ask(it.row);
    }
  };

  // Escape ends a selection of several. A listener of the tree's own: the shell stops Escape at its root in this view
  // (D349), before React's root would hand it to onKey.
  const escRef = useRef<() => boolean>(() => false);
  escRef.current = () => {
    if (!multi) return false;
    pick(EMPTY, null);
    return true;
  };
  const hasTree = L.rows.length > 0;
  useEffect(() => {
    const el = tree.current;
    if (!el) return undefined;
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.altKey && escRef.current()) e.preventDefault();
    };
    el.addEventListener('keydown', onEsc);
    return () => el.removeEventListener('keydown', onEsc);
  }, [hasTree]);

  const back = () => {
    setPane('list');
    want.current = 'tree';
  };
  const clear = () => pick(EMPTY, null);

  const now = Date.now();
  const today = dayOf(now);
  const yesterday = dayOf(now - 86_400_000);
  const dayText = (day: string) => (day === today ? `${t('serialLogView.today')} · ${day}` : day === yesterday ? `${t('serialLogView.yesterday')} · ${day}` : day);
  const colours = new Map(lo.list.map((e) => [e.spec.name, e.colour]));

  const f = L.folder;
  const rows = L.rows;
  const one = confirm && confirm.rows.length === 1 ? confirm.rows[0] : null;
  const only = confirm ? confirm.rows.filter((r) => KEPT_ONLY.includes(r.status)).length : 0;
  const askBytes = confirm ? confirm.rows.reduce((s, r) => s + r.size, 0) : 0;
  const askText = !confirm
    ? ''
    : one
      ? t(only ? 'serialLogView.del.only' : 'serialLogView.del.copy', { size: formatBytes(askBytes) })
      : only === confirm.rows.length
        ? t('serialLogView.del.manyOnly', { size: formatBytes(askBytes) })
        : only === 0
          ? t('serialLogView.del.manyCopy', { size: formatBytes(askBytes) })
          : t('serialLogView.del.manyMixed', { only, saved: confirm.rows.length - only, size: formatBytes(askBytes) });
  const selection = multi ? <LogSelection t={t} lo={lo} plan={plan} busy={busy} bar={phone} onDelete={askAll} onClear={clear} /> : null;
  return (
    <section id="serial-ws-panel-logs" className={`${sv.wsView} ${v.view}`} role="tabpanel" aria-labelledby="serial-ws-tab-logs" tabIndex={-1} data-testid="serial-view-logs" data-pane={pane} data-multi={multi ? '' : undefined}>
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
          <ul ref={tree} className={v.tree} role="tree" aria-label={t('serialLogView.tree')} aria-multiselectable="true" onKeyDown={onKey} data-testid="serial-logs-list">
            {items.map((it) => {
              const on = it.kind === 'file' ? (multi ? sel.has(it.row.key) : it.key === selectedItem) : false;
              const check = it.kind === 'file' ? (multi && sel.has(it.row.key) ? 'all' : 'none') : multi ? groupState(sel, groupsOf.get(it.key) ?? []) : 'none';
              return (
                <TreeRow
                  key={it.key}
                  t={t}
                  item={it}
                  focused={it.key === stop}
                  selected={on}
                  check={check}
                  folded={folded.has(it.key)}
                  dayText={it.kind === 'day' ? dayText(it.day.day) : ''}
                  colour={it.kind === 'logger' ? (colours.get(it.group.logger) ?? null) : null}
                  live={lo.live}
                  setEl={setEl}
                  onPress={onPress}
                  onKeep={onKeep}
                  onCheck={onCheck}
                />
              );
            })}
          </ul>
        )}
        {phone && selection}
      </div>
      <div className={v.detail} data-testid="serial-logview-detail">
        <div className={v.slot} hidden={multi && !phone}>
          <LogTabs t={t} lo={lo} rd={rd} wrap={wrap} onAsk={ask} onBack={back} headRef={head} />
        </div>
        {!phone && selection}
      </div>
      <dialog ref={dialog} className={pp.dialog} aria-labelledby="serial-logdel-title" data-testid="serial-logdel-dialog" data-n={confirm?.rows.length ?? 0} onCancel={(ev) => { ev.preventDefault(); setConfirm(null); want.current = 'tree'; }}>
        <h2 id="serial-logdel-title" className={pp.dialogTitle}>{one ? t('serialLogView.del.title', { name: one.entry.name }) : t('serialLogView.del.titleMany', { n: confirm?.rows.length ?? 0 })}</h2>
        <p className={pp.dialogText}>{askText}</p>
        {confirm && confirm.writing > 0 && (
          <p className={pp.dialogText} data-testid="serial-logdel-writing">{confirm.writing === 1 ? t('serialLogView.del.writing1') : t('serialLogView.del.writing', { n: confirm.writing })}</p>
        )}
        <div className={pp.dialogRow}>
          <button type="button" className={pp.btn} onClick={() => { setConfirm(null); want.current = 'tree'; }} data-testid="serial-logdel-cancel" autoFocus>
            {one ? t('serialLogView.del.cancel') : t('serialLogView.del.cancelMany')}
          </button>
          <button type="button" className={pp.btn} data-primary="" onClick={() => {
              const c = confirm;
              setConfirm(null);
              if (c) void remove(c.rows);
            }} data-testid="serial-logdel-go">
            {one ? t('serialLogView.del.go') : t('serialLogView.del.goMany', { n: confirm?.rows.length ?? 0 })}
          </button>
        </div>
      </dialog>
    </section>
  );
}
