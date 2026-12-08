/**
 * L6b: the overview's controls: what a drag does (choose the range, leave a stretch out, pan), the whole log, the
 * range typed as clock times, the flags filter (D11: flagged readings left out by default), band colours by code or
 * run, zoom, show all and fullscreen; under them the readings each log uses and why the others are not, and the
 * stretches left out, each with a button to use it again. Every change of the selection is one undo entry.
 */
import { useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { ownTime } from '../../lib/inl/overview';
import { IconMaximize, IconMinimize, IconX } from '../Plotter/PlotterIcons';
import tb from '../../styles/PlotterToolbar.module.css';
import s from '../../styles/InlOverview.module.css';
import { clockText, countText, parseClock } from './format';
import type { DragMode } from './Overview';
import { laneSelection, PAIR_TRACES, type LaneMeta, type PairTrace } from './overviewLanes';
import { EMPTY_SELECTION, type InlSession } from './useInlSession';

interface Props {
  x: InlSession;
  metas: LaneMeta[];
  mode: DragMode;
  onMode(m: DragMode): void;
  colourBy: 'code' | 'run';
  onColourBy(c: 'code' | 'run'): void;
  onZoom(k: number): void;
  onFit(): void;
  fullscreen: boolean;
  onFullscreen(on: boolean): void;
  /** V2b: an accepted pair's traces on the Sweep tab (A − B, P, N, common mode), each shown or not; null without one. */
  traces: { shown: Readonly<Record<PairTrace, boolean>>; names: Record<PairTrace, string>; onToggle(k: PairTrace): void } | null;
}

function RangeField({ label, hint, value, start, timed, testId, onSet }: { label: string; hint: string; value: string; start: number; timed: boolean; testId: string; onSet(ms: number | null): void }) {
  const { t } = useI18n();
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  const [bad, setBad] = useState(false);
  if (shown !== value) {
    setShown(value);
    setText(value);
    setBad(false);
  }
  const apply = () => {
    if (text.trim() === value.trim()) return;
    if (!text.trim()) {
      onSet(null);
      return;
    }
    const ms = parseClock(text, start, timed);
    setBad(ms === null);
    if (ms !== null) onSet(ms);
  };
  return (
    <label className={s.field}>
      <span>{label}</span>
      <input
        type="text"
        inputMode={timed ? 'text' : 'decimal'}
        value={text}
        placeholder="–"
        title={bad ? t('inl.ov.badTime') : hint}
        aria-invalid={bad || undefined}
        data-testid={testId}
        onChange={(e) => setText(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === 'Enter') apply();
          else if (e.key === 'Escape') setText(value);
        }}
      />
    </label>
  );
}

export default function OverviewBar({ x, metas, mode, onMode, colourBy, onColourBy, onZoom, onFit, fullscreen, onFullscreen, traces }: Props) {
  const { t } = useI18n();
  const timed = metas.length > 0 && metas.every((m) => m.timed);
  const first = metas[0];
  const sel = first ? laneSelection(x, first) : null;
  const start = Math.min(...metas.map((m) => (m.startMs ?? 0) + (m.clock?.offsetMs ?? 0)));
  const end = Math.max(...metas.map((m) => (m.endMs ?? 0) + (m.clock?.offsetMs ?? 0)));
  const multi = timed && new Date(start).toDateString() !== new Date(end).toDateString();
  const text = (ms: number) => (Number.isFinite(ms) ? clockText(ms, timed, multi) : '');

  const setRange = (from: number | null, to: number | null) => {
    const selections = { ...x.edit.selections };
    for (const m of metas) {
      const cur = selections[m.id] ?? EMPTY_SELECTION;
      selections[m.id] = { ...cur, fromMs: from === null ? null : ownTime(from, m.clock, m.first), toMs: to === null ? null : ownTime(to, m.clock, m.first) };
    }
    const label = from === null && to === null ? t('inl.undo.wholeLog') : t('inl.undo.range', { from: from === null ? '–' : text(from), to: to === null ? '–' : text(to) });
    x.commit(label, { ...x.edit, selections });
  };
  const ranged = metas.some((m) => {
    const e = x.edit.selections[m.id];
    return !!e && (e.fromMs !== null || e.toMs !== null);
  });
  const fromRef = sel && Number.isFinite(sel.range.fromMs) ? sel.range.fromMs : null;
  const toRef = sel && Number.isFinite(sel.range.toMs) ? sel.range.toMs : null;

  const removeExclusion = (m: LaneMeta, k: number, what: string) => {
    const cur = x.edit.selections[m.id] ?? EMPTY_SELECTION;
    x.commit(t('inl.undo.include', { what }), { ...x.edit, selections: { ...x.edit.selections, [m.id]: { ...cur, exclusions: cur.exclusions.filter((_, i) => i !== k) } } });
  };

  const modes: Array<[DragMode, string]> = [['range', t('inl.ov.modeRange')], ['exclude', t('inl.ov.modeExclude')], ['pan', t('inl.ov.modePan')]];
  const exclusions = metas.flatMap((m) => laneSelection(x, m).exclusions.map(([a, b], k) => ({ m, k, what: `${m.name} ${text(a)} – ${text(b)}` })));

  return (
    <div className={s.bar}>
      <div className={s.row} role="toolbar" aria-label={t('inl.ov.title')}>
        <div className={s.seg} role="group" aria-label={t('inl.ov.mode')}>
          {modes.map(([m, label]) => (
            <button key={m} type="button" className={s.segBtn} aria-pressed={mode === m} onClick={() => onMode(m)} data-testid={`inl-ov-mode-${m}`}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className={s.btn} onClick={() => setRange(null, null)} disabled={!ranged} title={t('inl.ov.wholeTitle')} data-testid="inl-ov-whole">
          {t('inl.ov.whole')}
        </button>
        <RangeField label={t('inl.ov.from')} hint={timed ? t('inl.ov.timeHint') : t('inl.ov.secondsHint')} value={fromRef === null ? '' : text(fromRef)} start={start} timed={timed} testId="inl-ov-from" onSet={(ms) => setRange(ms, toRef)} />
        <RangeField label={t('inl.ov.to')} hint={timed ? t('inl.ov.timeHint') : t('inl.ov.secondsHint')} value={toRef === null ? '' : text(toRef)} start={start} timed={timed} testId="inl-ov-to" onSet={(ms) => setRange(fromRef, ms)} />
        <label className={s.check}>
          <input
            type="checkbox"
            checked={x.edit.flagsIn}
            data-testid="inl-ov-flags"
            onChange={(e) => x.commit(e.target.checked ? t('inl.undo.flagsIn') : t('inl.undo.flagsOut'), { ...x.edit, flagsIn: e.target.checked })}
          />
          <span>{t('inl.ov.flagsIn')}</span>
        </label>
        <label className={s.field}>
          <span>{t('inl.ov.colour')}</span>
          <select value={colourBy} onChange={(e) => onColourBy(e.target.value as 'code' | 'run')} data-testid="inl-ov-colour">
            <option value="code">{t('inl.ov.byCode')}</option>
            <option value="run">{t('inl.ov.byRun')}</option>
          </select>
        </label>
        {traces && (
          <span className={s.traces} role="group" aria-label={t('inl.ov.traces')} title={t('inl.ov.tracesTitle')} data-testid="inl-ov-traces">
            <span>{t('inl.ov.traces')}</span>
            {PAIR_TRACES.map((k) => (
              <label key={k} className={s.check}>
                <input type="checkbox" checked={traces.shown[k]} onChange={() => traces.onToggle(k)} data-testid={`inl-ov-trace-${k}`} />
                <span>{traces.names[k]}</span>
              </label>
            ))}
          </span>
        )}
        <span className={s.spacer} />
        <button type="button" className={s.btn} onClick={() => onZoom(1 / 1.6)} aria-label={t('inl.ov.zoomIn')} title={t('inl.ov.zoomIn')} data-testid="inl-ov-zoom-in">+</button>
        <button type="button" className={s.btn} onClick={() => onZoom(1.6)} aria-label={t('inl.ov.zoomOut')} title={t('inl.ov.zoomOut')} data-testid="inl-ov-zoom-out">−</button>
        <button type="button" className={s.btn} onClick={onFit} data-testid="inl-ov-fit">{t('inl.ov.fit')}</button>
        <button
          type="button"
          className={`${tb.btn} ${fullscreen ? tb.on : ''}`}
          onClick={() => onFullscreen(!fullscreen)}
          aria-pressed={fullscreen}
          aria-label={fullscreen ? t('inl.ov.exitFullscreen') : t('inl.ov.fullscreen')}
          title={fullscreen ? t('inl.ov.exitFullscreen') : t('inl.ov.fullscreen')}
          data-testid="inl-ov-fullscreen"
        >
          {fullscreen ? <IconMinimize /> : <IconMaximize />}
        </button>
      </div>
      <p className={s.help}>{t('inl.ov.help')}</p>
      <ul className={s.used}>
        {(x.result?.logs ?? []).map((la) => {
          const m = metas.find((q) => q.id === la.log);
          const mask = la.mask.value;
          if (!m || !mask) return null;
          const why = [
            mask.dropped.flagged ? t('inl.ov.usedFlagged', { n: countText(mask.dropped.flagged) }) : '',
            mask.dropped.excluded ? t('inl.ov.usedExcluded', { n: countText(mask.dropped.excluded) }) : '',
            mask.dropped.range ? t('inl.ov.usedRange', { n: countText(mask.dropped.range) }) : '',
          ].filter(Boolean);
          return (
            <li
              key={la.log}
              data-testid="inl-ov-used"
              data-name={m.name}
              data-kept={mask.kept}
              data-n={mask.n}
              data-flagged={mask.dropped.flagged}
              data-excluded={mask.dropped.excluded}
              data-range={mask.dropped.range}
            >
              {t('inl.ov.used', { name: m.name, kept: countText(mask.kept), n: countText(mask.n) })}
              {why.length ? ` (${why.join(', ')})` : ''}
            </li>
          );
        })}
      </ul>
      {exclusions.length > 0 && (
        <div className={s.exclusions} data-testid="inl-ov-exclusions">
          <span className={s.exLabel}>{t('inl.ov.exclusions')}</span>
          {exclusions.map(({ m, k, what }) => (
            <span key={`${m.id}-${k}`} className={s.exChip} data-testid="inl-ov-exclusion">
              {what}
              <button type="button" onClick={() => removeExclusion(m, k, what)} aria-label={t('inl.ov.remove', { what })} title={t('inl.ov.remove', { what })}>
                <IconX />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
