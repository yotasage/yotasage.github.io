/**
 * W5a (B-JS): the part `logs` of the Logs panel (LogsPanel.tsx keeps its head, the empty and failed lines and
 * `swapPair`), loaded when files start opening (lazyPart.tsx). L6a: the Logs panel (design.md "Left panel", the
 * plotter's Data & Layers): the P/N pair with its clock chip (D18,
 * D19: suggested, accept, swap, unpair), then every log with its colour mark, name (rename), readings and times, and its
 * parts in order with the reason each is there (D5); a part can be moved to another log or a log of its own, a log
 * split at a part or joined with another. Every change is one undo entry (useInlSession `commit`).
 * W2 (D58, the plotter's trace rows): a press on a log's box (not its ⋯ menus or P/N badge) or on the pair's box opens it
 * in the Inspector (`onLook`, `onPair`), which makes no undo entry; the name (the pair's heading) is the row's button for
 * the keyboard, and the focus is put on it first so the Inspector's × gives it back there.
 * W5a (D59): a log's trash button, "Remove log" in its ⋯ menu, "Remove file" in a part's menu and Delete (or
 * Backspace) on a focused row (the log's name or buttons; a part's ⋯) remove it, one undo entry each (LogRemove.tsx);
 * the focus then goes to the next log's name (the previous one's, else Open files).
 * W5c (D60): after a file's remove the focus goes to the ⋯ of the log's next file (else the one before); after the last
 * log's remove, LogsPanel puts it on Open files (`onLastGone`, this part is gone with the logs).
 */
import '../../lib/ui/i18nRegister/inlLater3';
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import type { GroupReason, LogClock } from '../../lib/inl/types';
import type { LogInfo, LogsPayload, PartInfo } from '../../lib/inl/worker/protocol';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import ToolbarMenu, { MenuItem, MenuLabel, MenuSeparator } from '../Plotter/ToolbarMenu';
import { ALL_KINDS } from '../../lib/inl/plot/plotState';
import { IconMore, IconTrash } from './InlIcons';
import { removeFile, removeLog } from './LogRemove';
import tb from '../../styles/PlotterToolbar.module.css';
import ClockChip from './ClockChip';
import { leftOutPair } from './LeftOut';
import { bytesText, countText, durationText, stampText, timeText } from './format';
import { pairKeyOf, SUGGESTED, type InlEditState, type InlSession } from './useInlSession';
import { makePair, swapPair, unpair } from './pairSwap';
import s from '../../styles/InlPanels.module.css';
import { acceptedPairs, freeLogs, logColour, logName, pairsOf, shownPair } from './logLook';
import { pairTraceId } from '../../lib/inl/pairLane';
import { MAX_PAIRS } from '../../lib/inl/pairId';
import { ownWords } from './ownWords';
import { pairRangeNote } from './rangeOps';
import { shownIntervalS } from '../../lib/inl/timeCorrection';

function reasonText(t: TFunc, r: GroupReason | undefined, parts: Map<string, PartInfo>): string {
  if (!r) return '';
  const file = (id: string | null) => (id ? parts.get(id)?.fileName ?? id : '');
  switch (r.kind) {
    case 'first':
      return t('inl.reason.first');
    case 'continues':
      return t(r.outOfNameOrder ? 'inl.reason.continuesOut' : 'inl.reason.continues', { after: file(r.after), gap: durationText(r.gapMs) });
    case 'gap':
      return t('inl.reason.gap', { after: file(r.after), gap: durationText(r.gapMs) });
    case 'overlap':
      return t('inl.reason.overlap', { after: file(r.after), overlap: durationText(r.overlapMs) });
    case 'no-time':
      return r.after ? t('inl.reason.noTime', { after: file(r.after) }) : t('inl.reason.noTimeFirst');
    default:
      return t('inl.reason.edited');
  }
}

/** W2: a press on a row's box, not on a control inside it (a menu, a badge, a field, the pair's other buttons). */
const SKIP = 'input, select, textarea, a, label, [role=menu], [data-row-skip], button:not([data-row-open])';
const pressed = (ev: MouseEvent): boolean => !(ev.target as Element).closest(SKIP) && ev.detail < 2;

/** The pairs (K24c, BL251): each accepted one, the suggestion among the logs left over, else a button that makes one. */
function PairBlocks({ x, onAccept, onPair }: { x: InlSession; onAccept?(): void; onPair(name: string, trace: string): void }) {
  const { t } = useI18n();
  const e = x.edit;
  const list = pairsOf(x).map((q, k) => ({ ...q, trace: pairTraceId('diff', k) })).filter((q) => shownPair(x, q.id) || leftOutPair(x, t, q.id));
  const logs = x.logs?.logs ?? [];
  // The two to make a pair of: the first by name (of those in no pair, once there is one).
  const left = list.length ? freeLogs(x) : logs;
  const [a, b] = [...left].sort((u, v) => u.name.localeCompare(v.name, 'en', { numeric: true }));
  const make = !x.busy && b && !list.some((q) => q.candidate) && list.length < MAX_PAIRS;
  return (
    <>
      {list.map((q) => <PairBlock key={q.key} x={x} id={q.id} trace={q.trace} onAccept={onAccept} onPair={onPair} />)}
      {make && (
        <section className={s.pair} data-testid="inl-pair" data-state="none">
          <button
            type="button"
            className={s.btn}
            data-testid="inl-pair-make"
            onClick={() => {
              makePair(x, t, a, b);
              onAccept?.();
            }}
          >
            {t('inl.pair.make', { p: logName(e, a), n: logName(e, b) })}
          </button>
        </section>
      )}
    </>
  );
}

function PairBlock({ x, id, trace, onAccept, onPair }: { x: InlSession; id: string; trace: string; onAccept?(): void; onPair(name: string, trace: string): void }) {
  const { t } = useI18n();
  const openRef = useRef<HTMLButtonElement | null>(null);
  const sp = shownPair(x, id);
  const e = x.edit;
  if (!sp) {
    // K30: one of its logs has no results; the pair stays, with the reason.
    const o = leftOutPair(x, t, id);
    if (!o) return null;
    return (
      <section className={s.pair} data-testid="inl-pair" data-state="left-out" data-id={id} data-p={logName(e, o.p)} data-n={logName(e, o.n)}>
        <h3 className={s.pairHead}>{t('inl.pair.accepted', { p: logName(e, o.p), n: logName(e, o.n) })}</h3>
        <p className={s.muted}>{o.text}</p>
        <div className={s.rowBtns}>
          <button type="button" className={s.btn} data-testid="inl-pair-unpair" onClick={() => unpair(x, t, o.p, o.n)}>
            {t('inl.pair.unpair')}
          </button>
        </div>
      </section>
    );
  }
  const { pa, p, n } = sp;
  const pr = pa.pair.value!;
  const key = pairKeyOf(p.id, n.id);
  const pName = logName(e, p);
  const nName = logName(e, n);
  const rel = pr.relation;
  const relText = rel.kind === 'mirror' ? t('inl.pair.mirror', { c: rel.constant }) : t('inl.pair.follow', { c: rel.constant });
  const state = id === SUGGESTED ? (pr.suggestion.suggested ? 'suggested' : 'unlikely') : 'accepted';
  const nPart = x.logs?.parts.find((q) => q.id === n.parts[0]);
  const intervalMs = shownIntervalS(nPart?.intervalS || 1, n) * 1000;
  const onClock = (next: LogClock | null, label: string) => {
    const clocks = { ...e.clocks };
    if (next) clocks[key] = next;
    else delete clocks[key];
    x.commit(label, { ...e, clocks });
  };
  const rangeNote = pairRangeNote(x, t, id);
  const open = (ev: MouseEvent) => {
    if (!pressed(ev)) return;
    openRef.current?.focus({ preventScroll: true });
    onPair(`${pName} − ${nName}`, trace);
  };
  return (
    <section className={`${s.pair} ${s.press}`} data-testid="inl-pair" data-state={state} data-id={id} data-p={pName} data-n={nName} onClick={open}>
      <h3 className={s.pairHead}>
        <button ref={openRef} type="button" className={s.pairOpen} data-row-open="" data-testid="inl-pair-open" title={t('inl.pair.openTip')}>
          {state === 'accepted' ? t('inl.pair.accepted', { p: pName, n: nName }) : state === 'suggested' ? t('inl.pair.suggested', { p: pName, n: nName }) : t('inl.pair.unlikely', { p: pName, n: nName })}
        </button>
      </h3>
      <p className={s.muted}>
        {t('inl.pair.facts', { pct: Math.round(pr.suggestion.coincide * 100), relation: relText })}
        {state === 'accepted' ? ` ${t('inl.pair.shown', { p: pName, n: nName })}` : ''}
      </p>
      {rangeNote && <p className={s.muted} data-testid="inl-pair-ranges">{rangeNote}</p>}
      <div data-row-skip="" style={{ display: 'contents' }}>
        <ClockChip pName={pName} nName={nName} pair={pr} typed={pr.settings.useClock ?? null} intervalMs={intervalMs} onClock={onClock} />
      </div>
      <div className={s.rowBtns}>
        {state !== 'accepted' ? (
          <>
            <button type="button" className={`${s.btn} ${s.primary}`} data-testid="inl-pair-accept" onClick={() => { makePair(x, t, p, n); onAccept?.(); }}>
              {t('inl.pair.accept')}
            </button>
            <button type="button" className={s.btn} data-testid="inl-pair-dismiss" onClick={() => x.commit(t('inl.undo.notPair', { p: pName, n: nName }), { ...e, dismissed: [...e.dismissed, key] })}>
              {t('inl.pair.dismiss')}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={s.btn}
              data-testid="inl-pair-swap"
              onClick={() => swapPair(x, t, p, n)}
            >
              {t('inl.pair.swap')}
            </button>
            <button type="button" className={s.btn} data-testid="inl-pair-unpair" onClick={() => unpair(x, t, p, n)}>
              {t('inl.pair.unpair')}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** W5a: Delete or Backspace on a focused row, not while typing or in a menu. */
const deleteKey = (ev: KeyboardEvent): boolean =>
  (ev.key === 'Delete' || ev.key === 'Backspace') && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !(ev.target as Element).closest('input, select, textarea, [role=menu]');

/** K16 (BL250): a file being moved to another log: by a drag of its row (`keys` false) or picked with Space and moved
 *  with ↑/↓ (`keys` true); `to` is the log it would go to. */
interface FileMove {
  pid: string;
  from: string;
  to: string | null;
  keys: boolean;
}

function LogCard({ x, log, index, selected, onSelect, onLook, onRemove, move, onMove, onMoveTo }: { x: InlSession; log: LogInfo; index: number; selected: boolean; onSelect(): void; onLook(name: string): void; onRemove(part: string | null): void; move: FileMove | null; onMove(m: FileMove | null): void; onMoveTo(pid: string, to: string): void }) {
  const { t } = useI18n();
  const [renaming, setRenaming] = useState<string | null>(null);
  const nameRef = useRef<HTMLButtonElement | null>(null);
  const e = x.edit;
  const logs = x.logs?.logs ?? [];
  const parts = new Map((x.logs?.parts ?? []).map((q) => [q.id, q]));
  const name = logName(e, log);
  const colour = logColour(e, log, index);
  const hidden = !!e.plots?.looks?.[ALL_KINDS]?.traces[`log:${log.id}`]?.hidden;
  const reasons = new Map(log.reasons.map((r) => [r.part, r]));
  const others = logs.filter((l) => l.id !== log.id);
  const pair = acceptedPairs(x).map((q) => shownPair(x, q.id)).find((q) => q && (q.p.id === log.id || q.n.id === log.id));
  const role = pair ? (pair.p.id === log.id ? 'P' : 'N') : null;
  // K24c (BL251): the logs this one can be paired with, when there are more than the two the buttons offer.
  const free = freeLogs(x);
  const mates = free.length > 2 && free.includes(log) ? free.filter((l) => l !== log) : [];
  const finishRename = () => {
    const v = renaming?.trim();
    setRenaming(null);
    if (!v || v === name) return;
    x.commit(t('inl.undo.rename', { from: name, to: v }), { ...e, names: { ...e.names, [log.id]: v } });
  };
  // W2 (D58): a press on the card (not on its menus, badge or field) selects the log and opens its trace (every chart, kind `*`) in the Inspector; the
  // second click of a double-click is left to the rename.
  const open = (ev: MouseEvent) => {
    if (renaming !== null || !pressed(ev)) return;
    nameRef.current?.focus({ preventScroll: true });
    onSelect();
    onLook(name);
  };
  return (
    <li
      className={`${s.log} ${s.press}`}
      data-testid="inl-log"
      data-log-id={log.id}
      data-name={name}
      data-parts={log.parts.length}
      aria-current={selected ? 'true' : undefined}
      data-drop={move && move.to === log.id ? '' : undefined}
      onClick={open}
      // K16 (BL250): a file's row dropped on another log's card moves it there (one undo entry, as the ⋯ menu's Move to).
      onDragOver={(ev) => {
        if (!move || move.keys || move.from === log.id) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'move';
        if (move.to !== log.id) onMove({ ...move, to: log.id });
      }}
      onDragLeave={(ev) => {
        if (move?.to === log.id && !ev.currentTarget.contains(ev.relatedTarget as Node | null)) onMove({ ...move, to: null });
      }}
      onDrop={(ev) => {
        if (!move || move.keys || move.from === log.id) return;
        ev.preventDefault();
        onMoveTo(move.pid, log.id);
        onMove(null);
      }}
      onKeyDown={(ev) => {
        if (renaming !== null || !deleteKey(ev)) return;
        ev.preventDefault();
        onRemove((ev.target as Element).closest<HTMLElement>('[data-part-id]')?.dataset.partId ?? null);
      }}
    >
      <div className={s.logHead}>
        <span className={s.swatch} style={{ background: colour }} data-hidden={hidden ? '' : undefined} aria-hidden="true" data-testid="inl-log-swatch" />
        {renaming !== null ? (
          <input
            className={s.input}
            autoFocus
            value={renaming}
            aria-label={t('inl.log.rename')}
            onChange={(ev) => setRenaming(ev.target.value)}
            onBlur={finishRename}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') finishRename();
              if (ev.key === 'Escape') setRenaming(null);
            }}
          />
        ) : (
          <button ref={nameRef} type="button" className={s.logName} data-row-open="" data-testid="inl-log-name" onDoubleClick={() => setRenaming(name)} title={t('inl.log.selectTip')}>
            {name}
          </button>
        )}
        {role && <span className={s.role} data-row-skip="" data-testid="inl-log-role">{role}</span>}
        <button type="button" className={tb.btn} aria-label={t('inl.log.removeName', { name })} title={t('inl.log.removeName', { name })} onClick={() => onRemove(null)} data-testid="inl-log-remove">
          <IconTrash />
        </button>
        <ToolbarMenu label={t('inl.log.menu', { name })} icon={<IconMore />} testId="inl-log-menu">
          <MenuItem onSelect={() => setRenaming(name)}>{t('inl.log.rename')}</MenuItem>
          <MenuItem onSelect={() => onRemove(null)} keys="Del" testId="inl-log-remove-menu">{t('inl.log.remove')}</MenuItem>
          {others.length > 0 && <MenuSeparator />}
          {others.length > 0 && <MenuLabel>{t('inl.log.joinWith')}</MenuLabel>}
          {others.map((o) => (
            <MenuItem key={o.id} onSelect={() => x.commit(t('inl.undo.join', { a: name, b: logName(e, o) }), { ...e, edits: [...e.edits, { kind: 'join', logs: [log.id, o.id] }] })}>
              {logName(e, o)}
            </MenuItem>
          ))}
          {mates.length > 0 && <MenuSeparator />}
          {mates.length > 0 && <MenuLabel>{t('inl.pair.with')}</MenuLabel>}
          {mates.map((o) => <MenuItem key={o.id} onSelect={() => makePair(x, t, log, o)} testId="inl-log-pair-with">{t('inl.pair.withOne', { p: name, n: logName(e, o) })}</MenuItem>)}
        </ToolbarMenu>
      </div>
      <p className={`${s.muted} ${s.mono}`}>
        {t('inl.log.facts', { n: countText(log.n), parts: log.parts.length })} · {stampText(log.startMs)} → {stampText(log.endMs)}
        {log.flagged > 0 ? ` · ${t('inl.log.flagged', { n: countText(log.flagged) })}` : ''}
        {log.time && <span data-testid="inl-log-time"> · {t('inl.time.on', { c: timeText(log.time) })}</span>}
        {e.own?.[log.id] && <span data-testid="inl-log-own"> · {t('inl.own.card', { what: ownWords(t, e.own[log.id]) })}</span>}
      </p>
      <ol className={s.parts}>
        {log.parts.map((pid, k) => {
          const part = parts.get(pid);
          const file = part?.fileName ?? pid;
          const held = !!move && move.pid === pid;
          const movable = others.length > 0 && renaming === null;
          return (
            <li
              key={pid}
              className={s.part}
              data-testid="inl-part"
              data-part={file}
              data-part-id={pid}
              data-held={held ? '' : undefined}
              draggable={movable}
              onDragStart={(ev) => {
                ev.dataTransfer.setData('text/plain', file);
                ev.dataTransfer.effectAllowed = 'move';
                onMove({ pid, from: log.id, to: null, keys: false });
              }}
              onDragEnd={() => onMove(null)}
            >
              <div className={s.partHead}>
                <span
                  className={s.partName}
                  tabIndex={movable ? 0 : undefined}
                  role={movable ? 'button' : undefined}
                  aria-pressed={movable ? held : undefined}
                  aria-keyshortcuts={movable ? 'Space ArrowUp ArrowDown Enter Escape' : undefined}
                  title={movable ? t('inl.part.grabTitle') : undefined}
                  data-testid="inl-part-grab"
                  onKeyDown={(ev) => {
                    if (!movable) return;
                    const keyed = held && move!.keys;
                    if (ev.key === ' ' || ev.key === 'Enter') {
                      ev.preventDefault();
                      ev.stopPropagation();
                      if (!keyed) onMove({ pid, from: log.id, to: others[0].id, keys: true });
                      else {
                        if (move!.to) onMoveTo(pid, move!.to);
                        onMove(null);
                      }
                    } else if (keyed && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
                      ev.preventDefault();
                      const n = others.length;
                      const i = others.findIndex((o) => o.id === move!.to);
                      onMove({ ...move!, to: others[(i + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n].id });
                    } else if (keyed && ev.key === 'Escape') {
                      ev.preventDefault();
                      ev.stopPropagation();
                      onMove(null);
                    }
                  }}
                  onBlur={() => {
                    if (held && move!.keys) onMove(null);
                  }}
                >
                  {file}
                </span>
                <span className={`${s.muted} ${s.mono}`}>{part ? countText(part.n) : ''}</span>
                <ToolbarMenu label={t('inl.part.menu', { file })} icon={<IconMore />} testId="inl-part-menu">
                  {others.map((o) => (
                    <MenuItem key={o.id} onSelect={() => x.commit(t('inl.undo.move', { part: file, to: logName(e, o) }), { ...e, edits: [...e.edits, { kind: 'move', part: pid, to: o.id }] })}>
                      {t('inl.part.moveTo', { name: logName(e, o) })}
                    </MenuItem>
                  ))}
                  {log.parts.length > 1 && (
                    <MenuItem onSelect={() => x.commit(t('inl.undo.own', { part: file }), { ...e, edits: [...e.edits, { kind: 'move', part: pid, to: null }] })}>{t('inl.part.own')}</MenuItem>
                  )}
                  {k > 0 && (
                    <MenuItem onSelect={() => x.commit(t('inl.undo.split', { name, part: file }), { ...e, edits: [...e.edits, { kind: 'split', log: log.id, at: pid }] })}>{t('inl.part.split')}</MenuItem>
                  )}
                  {others.length === 0 && log.parts.length === 1 && <MenuLabel>{t('inl.part.nothing')}</MenuLabel>}
                  <MenuSeparator />
                  <MenuItem onSelect={() => onRemove(pid)} keys="Del" testId="inl-part-remove">{t('inl.part.remove')}</MenuItem>
                  {part?.sha256 && <MenuSeparator />}
                  {part?.sha256 && (
                    <MenuLabel>
                      <span className={s.mono} title={t('inl.part.shaTitle', { sha: part.sha256 })} data-testid="inl-part-sha" data-sha={part.sha256}>{t('inl.part.sha', { short: part.sha256.slice(0, 16) })}</span>
                    </MenuLabel>
                  )}
                  {part?.sha256 && <MenuItem onSelect={() => void navigator.clipboard?.writeText(part.sha256!).catch(() => undefined)}>{t('inl.part.copySha')}</MenuItem>}
                </ToolbarMenu>
              </div>
              <p className={s.reason} data-testid="inl-reason" data-kind={reasons.get(pid)?.kind ?? ''}>{reasonText(t, reasons.get(pid), parts)}</p>
            </li>
          );
        })}
      </ol>
    </li>
  );
}

/** V2b (D30): `onAccept` runs when the visitor defines the pair (the stage then shows its sweep once). */
export interface LogCardsProps {
  x: InlSession;
  selected: string | null;
  onSelect(id: string): void;
  onAccept?(): void;
  onLook(id: string, name: string): void;
  onPair(name: string, trace: string): void;
  /** The panel's Open files button, the focus's last place after a remove. */
  openRef: RefObject<HTMLButtonElement | null>;
  /** W5c: the last log is being removed (LogsPanel focuses Open files once the logs given have changed). */
  onLastGone(from: LogsPayload | null): void;
}

/** The pair block and the log cards (the panel's body while logs are open). */
export default function LogCards({ x, selected, onSelect, onAccept, onLook, onPair, openRef, onLastGone }: LogCardsProps) {
  const { t } = useI18n();
  const logs = x.logs?.logs ?? [];
  // W5a: where the focus goes once the remove has regrouped the logs: a log's name, or (W5c) a file's ⋯ by its part id.
  const refocus = useRef<{ to: string | null; part: string | null; grab?: boolean; from: LogsPayload | null } | null>(null);
  useEffect(() => {
    const r = refocus.current;
    if (!r || x.logs === r.from) return;
    refocus.current = null;
    const menu = r.part ? document.querySelector<HTMLElement>(`[data-testid=inl-part][data-part-id="${CSS.escape(r.part)}"] [data-testid=${r.grab ? 'inl-part-grab' : 'inl-part-menu'}]`) : null;
    const name = r.to ? document.querySelector<HTMLElement>(`[data-testid=inl-log][data-log-id="${CSS.escape(r.to)}"] [data-testid=inl-log-name]`) : null;
    (menu ?? name ?? document.querySelector<HTMLElement>('[data-testid=inl-log] [data-testid=inl-log-name]') ?? openRef.current)?.focus({ preventScroll: false });
  }, [x.logs]);
  const [move, setMove] = useState<FileMove | null>(null);
  // K16 (BL250): the drop or the key's move, as the ⋯ menu's Move to; the focus stays on the file's row in its new log.
  const moveTo = (pid: string, to: string) => {
    const target = logs.find((l) => l.id === to);
    const from = logs.find((l) => l.parts.includes(pid));
    if (!target || !from || from.id === to) return;
    const file = (x.logs?.parts ?? []).find((q) => q.id === pid)?.fileName ?? pid;
    refocus.current = { to, part: pid, grab: true, from: x.logs };
    x.commit(t('inl.undo.move', { part: file, to: logName(x.edit, target) }), { ...x.edit, edits: [...x.edit.edits, { kind: 'move', part: pid, to }] });
  };
  const remove = (log: LogInfo, i: number, part: string | null) => {
    const whole = part === null || log.parts.length <= 1;
    const next = whole ? (logs[i + 1] ?? logs[i - 1]) : null;
    const k = part === null ? -1 : log.parts.indexOf(part);
    if (whole && !next) onLastGone(x.logs);
    else refocus.current = { to: next?.id ?? log.id, part: whole ? null : (log.parts[k + 1] ?? log.parts[k - 1] ?? null), from: x.logs };
    if (whole) removeLog(x, t, log);
    else removeFile(x, t, log, part);
  };
  return (
    <>
      <PairBlocks x={x} onAccept={onAccept} onPair={onPair} />
      <ol className={s.logs}>
        {logs.map((l, i) => (
          <LogCard key={l.id} x={x} log={l} index={i} selected={selected === l.id} onSelect={() => onSelect(l.id)} onLook={(n) => onLook(l.id, n)} onRemove={(part) => remove(l, i, part)} move={move} onMove={setMove} onMoveTo={moveTo} />
        ))}
      </ol>
      {move?.keys && (
        <p className={s.moveNote} role="status" data-testid="inl-part-moving">
          {t('inl.part.moving', { file: (x.logs?.parts ?? []).find((q) => q.id === move.pid)?.fileName ?? move.pid, name: logName(x.edit, logs.find((l) => l.id === move.to) ?? logs[0]) })}
        </p>
      )}
      <HeldNote logs={x.logs} />
    </>
  );
}

/** K10 (BL463): what the parts of removed logs and files hold in memory until no undo step reaches them (≈ 25 bytes a
 *  reading in the core: the value, two times and the flags). */
function HeldNote({ logs }: { logs: LogsPayload | null }) {
  const { t } = useI18n();
  if (!logs) return null;
  const used = new Set(logs.logs.flatMap((l) => l.parts));
  const n = logs.parts.reduce((a, p) => a + (used.has(p.id) ? 0 : p.n), 0);
  if (!n) return null;
  return <p className={s.muted} data-testid="inl-data-held" data-n={n}>{t('inl.mem.held', { n: countText(n), size: bytesText(n * 25) })}</p>;
}
