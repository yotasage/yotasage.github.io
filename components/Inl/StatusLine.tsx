/**
 * K8: the analyser's status note (top) and status line (bottom), moved out of InlTool.tsx (kept under 40 kB).
 * `StatusNote` is the note on what works (two lines, "What works" opens the rest). `StatusLine` holds the waits, the
 * chips (levels, BL416 the chosen range as a button to the Sweep tab, the clock, the pair, the line), the pick, the
 * warnings and the right end (view hint, remove note, undo, dock). BL437: the warnings that do not fit whole are
 * folded into a "+ n" chip (measured: the chips past the box's end are hidden, never cut), which opens the dock's
 * Notes tab where every warning is listed with its link (BL261); on a phone the line has only that chip, "n warnings".
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { refTime } from '../../lib/inl/overview';
import { IconX } from './InlIcons';
import InlWait from './InlWait';
import { ViewHint } from './ViewTools';
import { RemoveNote } from './LogRemove';
import { logName, shownPair } from './LogsPanel';
import { pairsOf } from './logLook';
import { aheadWords, clockText, timeText } from './format';
import type { LaneMeta } from './overviewLanes';
import type { InlSession } from './useInlSession';
import type { InlPick, InlWarning } from './warnings';
import s from '../../styles/InlShell.module.css';
import ts from '../../styles/InlTables.module.css';

export function StatusNote({ onClose }: { onClose(): void }) {
  const { t } = useI18n();
  // L8b: the note is two lines at most; what works in detail opens on demand.
  const [more, setMore] = useState(false);
  return (
    <div className={s.note} data-testid="inl-status-note" role="note" data-more={more ? '' : undefined}>
      <p>
        <span className={s.noteText}>{t('inl.note.text')}</span>{' '}
        <button type="button" className={s.noteMore} aria-expanded={more} onClick={() => setMore((v) => !v)} data-testid="inl-status-note-more">
          {t(more ? 'inl.note.less' : 'inl.note.more')}
        </button>
        {more && <span className={s.noteDetail} data-testid="inl-status-note-detail">{t('inl.note.detail')}</span>}
      </p>
      <button type="button" className={s.titleBtn} onClick={onClose} aria-label={t('inl.note.close')} title={t('inl.note.close')}>
        <IconX />
      </button>
    </div>
  );
}

export function statusChips(x: InlSession, t: TFunc): string[] {
  const out: string[] = [];
  const r = x.result;
  if (!r) return out;
  const levels = r.logs[0]?.levels.value?.levels.length;
  if (levels) out.push(t('inl.chip.levels', { n: levels }));
  for (const q of pairsOf(x)) {
    const sp = shownPair(x, q.id);
    if (!sp || (q.candidate && !x.candidate)) continue;
    const pr = sp.pa.pair.value!;
    out.push(aheadWords(t, logName(x.edit, sp.p), logName(x.edit, sp.n), -pr.clock.offsetMs));
    if (!q.candidate) out.push(t('inl.chip.pair', { p: logName(x.edit, sp.p), n: logName(x.edit, sp.n) }));
  }
  // K27a (BL581): a typed time correction, wherever times are shown.
  for (const l of x.logs?.logs ?? []) if (l.time) out.push(t('inl.time.chip', { log: logName(x.edit, l), c: timeText(l.time) }));
  const line = r.logs[0]?.linearity.value?.linearity.table.chosen?.kind;
  if (line) out.push(t(`inl.line.${line}`));
  return out;
}

/** BL416 (D29): the chosen range of the logs on the shown clock, and how many stretches are left out; null for all. */
export function rangeText(x: InlSession, metas: readonly LaneMeta[], t: TFunc): string | null {
  let range: string | null = null;
  const own: string[] = [];
  let left = 0;
  for (const m of metas) {
    const sel = x.edit.selections[m.id];
    if (!sel) continue;
    left = Math.max(left, sel.exclusions.length);
    if (!sel.own && (range !== null || (sel.fromMs === null && sel.toMs === null))) continue;
    const a = sel.fromMs === null ? null : refTime(sel.fromMs, m.clock, m.first);
    const b = sel.toMs === null ? null : refTime(sel.toMs, m.clock, m.first);
    const multi = a !== null && b !== null && new Date(a).toDateString() !== new Date(b).toDateString();
    const words = t('inl.chip.range', { from: a === null ? '…' : clockText(a, m.timed, multi), to: b === null ? '…' : clockText(b, m.timed, multi) });
    // K24c (BL255): a log's own range by its name.
    if (sel.own) own.push(`${m.name}: ${words}`);
    else range = words;
  }
  if (own.length) range = [range, ...own].filter(Boolean).join(' · ');
  const leftText = left ? t('inl.chip.left', { n: left }) : null;
  return range && leftText ? `${range} · ${leftText}` : range ?? leftText;
}

export interface StatusLineProps {
  x: InlSession;
  metas: readonly LaneMeta[];
  warns: readonly InlWarning[];
  onWarn(w: InlWarning): void;
  /** Opens the dock's Notes tab, where every warning is listed. */
  onAllWarns(): void;
  /** Opens the Sweep tab (the range chip). */
  onRange(): void;
  pick: InlPick | null;
  onClearPick(): void;
  phone: boolean;
  dockShown: boolean;
  onDock(): void;
}

export default function StatusLine({ x, metas, warns, onWarn, onAllWarns, onRange, pick, onClearPick, phone, dockShown, onDock }: StatusLineProps) {
  const { t } = useI18n();
  const chips = statusChips(x, t);
  const range = rangeText(x, metas, t);
  const boxRef = useRef<HTMLDivElement>(null);
  // BL437: how many warnings fit whole (the rest are hidden and counted on the "+ n" chip); all until measured.
  const [fit, setFit] = useState(warns.length);
  const key = warns.map((w) => w.text).join('\n');
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (phone || !box) return undefined;
    const measure = () => {
      const right = box.getBoundingClientRect().right + 0.5;
      const kids = [...box.children] as HTMLElement[];
      let n = 0;
      while (n < kids.length && kids[n].getBoundingClientRect().right <= right) n++;
      setFit(n);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [key, phone]);
  const shown = phone ? 0 : Math.min(fit, warns.length);
  const rest = warns.length - shown;
  return (
    <div className={s.status} data-testid="inl-status-line" role="region" aria-label={t('inl.shell.status')} data-warns={rest > 0 ? '' : undefined}>
      <InlWait />
      <div className={s.chips} data-testid="inl-chips">
        {chips.map((c) => (
          <span key={c} className={c.length > 12 ? `${s.chip} ${s.chipLong}` : s.chip} title={c}>{c}</span>
        ))}
        {range && (
          <button type="button" className={`${s.chip} ${s.chipLong} ${s.chipBtn}`} onClick={onRange} title={`${range}: ${t('inl.chip.rangeTitle')}`} data-testid="inl-range-chip">
            {range}
          </button>
        )}
      </div>
      {pick && (pick.code !== null || pick.run !== null) && (
        <span className={ts.pick} data-testid="inl-pick" data-code={pick.code ?? ''}>
          {pick.code !== null ? t('inl.pick.code', { c: pick.code }) : t('inl.pick.run', { n: (pick.run ?? 0) + 1 })}
          <button type="button" onClick={onClearPick} aria-label={t('inl.pick.clear')} title={t('inl.pick.clear')}>×</button>
        </span>
      )}
      {warns.length > 0 && (
        <>
          <div ref={boxRef} className={ts.warns} data-testid="inl-warnings" role="group" aria-label={t('inl.warn.title')} hidden={phone} data-fit={shown}>
            {warns.map((w, i) => (
              <button key={w.key} type="button" className={ts.warn} data-testid="inl-warn" data-kind={w.kind} data-over={i >= shown ? '' : undefined} title={t('inl.warn.go')} onClick={() => onWarn(w)}>
                {w.text}
              </button>
            ))}
          </div>
          {rest > 0 && (
            <button type="button" className={`${ts.warn} ${ts.warnMore}`} onClick={onAllWarns} title={t('inl.rail.warnsTitle')} data-testid="inl-warn-more" data-n={rest}>
              {shown ? t('inl.warn.more', { n: rest }) : rest === 1 ? t('inl.rail.warn1') : t('inl.rail.warns', { n: rest })}
            </button>
          )}
        </>
      )}
      <div className={s.statusRight}>
        <ViewHint className={s.statusItem} />
        <RemoveNote x={x} />
        {x.undoLabel && !phone && <span className={s.statusItem} data-testid="inl-undo-label">{t('inl.undo.undoWhat', { what: x.undoLabel })}</span>}
        {!phone && (
          <button type="button" className={s.statusBtn} aria-expanded={dockShown} onClick={onDock} data-testid="inl-toggle-dock">
            {t('inl.dock.title')}
          </button>
        )}
      </div>
    </div>
  );
}
