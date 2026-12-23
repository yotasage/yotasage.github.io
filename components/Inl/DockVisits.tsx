/**
 * L7b: the dock's Visits tab: every visit of one log in the virtualised table (log, run, code, start and end on the
 * log's clock, readings used, mean, u, σ, n_eff, slope, quality, dwell class, role), sortable; a row click selects its
 * code and visit everywhere. The bar above acts on the selected visit, each change one undo entry sent to the core's
 * visits stage (`VisitEdit`, keyed by time): leave it out or use it again, split it at a typed time (its middle by
 * default), merge it with the next visit, show it in the overview. The log's hand edits are listed, each with ×.
 */
import { unitCols } from '../../lib/inl/unitWords';
import { logUnit } from './resultSources';
import { useEffect, useMemo, useState } from 'react';
import {
  VISIT_CUT, VISIT_DRIFTING, VISIT_EXCLUDED, VISIT_FEW, VISIT_FLAGGED, VISIT_NOISY, VISIT_OFF_SCHEDULE, VISIT_OUTLIERS,
  type StepsResult, type Visit, type VisitEdit,
} from '../../lib/inl/types';
import type { LevelsResult, VisitAssignment } from '../../lib/inl/levelTypes';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import InlTable, { type TableCol } from './InlTable';
import { clockText, countText, parseClock, signed, timeText, voltText } from './format';
import type { InlSession } from './useInlSession';
import { visitAt, visitKeyMs, type InlPick } from './warnings';
import s from '../../styles/InlTables.module.css';

const QUALITY: Array<[number, string]> = [
  [VISIT_EXCLUDED, 'excluded'], [VISIT_DRIFTING, 'drifting'], [VISIT_NOISY, 'noisy'], [VISIT_OUTLIERS, 'outliers'], [VISIT_FLAGGED, 'flagged'],
  [VISIT_FEW, 'few'], [VISIT_OFF_SCHEDULE, 'offSchedule'], [VISIT_CUT, 'cut'],
];

export function qualityText(t: TFunc, q: number): string {
  const words = QUALITY.filter(([bit]) => q & bit).map(([, k]) => t(`inl.vis.q.${k}`));
  return words.length ? words.join(', ') : t('inl.vis.q.ok');
}

interface VisitRow {
  i: number;
  v: Visit;
  a: VisitAssignment | undefined;
  code: number | null;
}

/** µV with one decimal, for u, σ and the slope (µV/s). */
const micro = (v: number) => (Number.isFinite(v) ? (v * 1e6).toFixed(1) : '–');

export function editLabel(t: TFunc, e: VisitEdit, timed: boolean): string {
  return t(`inl.vis.edit.${e.kind}`, { at: clockText(e.atMs, timed, false) });
}

export default function DockVisits({ x, log, name, timed, steps, levels, pick, onPick, onShow }: {
  x: InlSession;
  log: string;
  name: string;
  timed: boolean;
  steps: StepsResult;
  levels: LevelsResult;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  onShow(fromMs: number, toMs: number): void;
}) {
  const { t } = useI18n();
  const vs = steps.visits;
  const rows = useMemo<VisitRow[]>(() => vs.map((v, i) => {
    const a = levels.visits[i];
    const code = a && a.level >= 0 ? levels.levels[a.level]?.code ?? null : null;
    return { i, v, a, code };
  }), [vs, levels]);
  const unit = logUnit(x, log);
  const cols = useMemo<Array<TableCol<VisitRow>>>(() => unitCols([
    { id: 'n', label: '#', width: 52, num: true, text: (r) => String(r.i + 1), sort: (r) => r.i },
    { id: 'log', label: t('inl.vis.col.log'), width: 64, text: () => name },
    { id: 'run', label: t('inl.vis.col.run'), width: 44, num: true, text: (r) => (r.a && r.a.run >= 0 ? String(r.a.run + 1) : '–'), sort: (r) => (r.a && r.a.run >= 0 ? r.a.run : NaN) },
    { id: 'code', label: t('inl.vis.col.code'), width: 52, num: true, text: (r) => (r.code === null ? '–' : String(r.code)), sort: (r) => r.code ?? NaN },
    { id: 'start', label: t('inl.vis.col.start'), width: 96, num: true, text: (r) => clockText(r.v.startMs, timed, false), sort: (r) => r.v.startMs },
    { id: 'end', label: t('inl.vis.col.end'), width: 96, num: true, text: (r) => clockText(r.v.endMs, timed, false), sort: (r) => r.v.endMs },
    { id: 'used', label: t('inl.vis.col.used'), title: t('inl.vis.col.usedTitle'), width: 64, num: true, text: (r) => String(r.v.n), sort: (r) => r.v.n },
    { id: 'mean', label: t('inl.vis.col.mean'), width: 116, num: true, text: (r) => voltText(r.v.mean, 7), sort: (r) => r.v.mean },
    { id: 'u', label: 'u (µV)', title: t('inl.vis.col.uTitle'), width: 64, num: true, text: (r) => micro(r.v.se), sort: (r) => r.v.se },
    { id: 'sigma', label: 'σ (µV)', title: t('inl.vis.col.sigmaTitle'), width: 64, num: true, text: (r) => micro(r.v.sigma), sort: (r) => r.v.sigma },
    { id: 'neff', label: 'n_eff', title: t('inl.vis.col.neffTitle'), width: 56, num: true, text: (r) => (Number.isFinite(r.v.nEff) ? r.v.nEff.toFixed(0) : '–'), sort: (r) => r.v.nEff },
    { id: 'slope', label: t('inl.vis.col.slope'), title: t('inl.vis.col.slopeTitle'), width: 80, num: true, text: (r) => (Number.isFinite(r.v.slope) ? signed(r.v.slope * 1e6, 2) : '–'), sort: (r) => r.v.slope },
    { id: 'quality', label: t('inl.vis.col.quality'), width: 150, text: (r) => qualityText(t, r.v.quality), sort: (r) => r.v.quality },
    { id: 'dwell', label: t('inl.vis.col.dwell'), title: t('inl.vis.col.dwellTitle'), width: 72, num: true, text: (r) => dwellText(steps, r.v.dwellClass), sort: (r) => r.v.dwellClass },
    { id: 'role', label: t('inl.vis.col.role'), width: 110, text: (r) => (r.a ? t(`inl.vis.role.${r.a.role}`) : '–') },
  ], unit), [t, name, timed, steps, unit]);

  const sel = pick && pick.log === log ? visitAt(vs, pick.visitMs) : -1;
  const cur = sel >= 0 ? vs[sel] : null;
  const edits = x.edit.visitEdits[log] ?? [];
  const [splitText, setSplitText] = useState('');
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setBad(false);
    setSplitText(cur ? clockText(visitKeyMs(cur), timed, false) : '');
  }, [cur, timed]);

  const commitEdits = (label: string, next: VisitEdit[]) => {
    const visitEdits = { ...x.edit.visitEdits };
    if (next.length) visitEdits[log] = next;
    else delete visitEdits[log];
    x.commit(label, { ...x.edit, visitEdits });
  };
  const which = (i: number) => t('inl.vis.which', { n: i + 1, log: name });
  const excluded = !!cur && !!(cur.quality & VISIT_EXCLUDED);
  const exclude = () => {
    if (!cur) return;
    if (excluded) {
      const keep = edits.filter((e) => !(e.kind === 'exclude' && e.atMs >= cur.startMs && e.atMs <= cur.endMs));
      commitEdits(t('inl.undo.useVisit', { what: which(sel) }), keep);
    } else commitEdits(t('inl.undo.excludeVisit', { what: which(sel) }), [...edits, { kind: 'exclude', atMs: visitKeyMs(cur) }]);
  };
  const split = () => {
    if (!cur) return;
    const at = parseClock(splitText, cur.startMs, timed);
    if (at === null || !(at > cur.startMs && at < cur.endMs)) {
      setBad(true);
      return;
    }
    commitEdits(t('inl.undo.splitVisit', { what: which(sel), at: clockText(at, timed, false) }), [...edits, { kind: 'split', atMs: at }]);
  };
  const merge = () => {
    if (!cur || sel >= vs.length - 1) return;
    commitEdits(t('inl.undo.mergeVisit', { what: which(sel), next: sel + 2 }), [...edits, { kind: 'merge', atMs: visitKeyMs(cur) }]);
  };
  const ve = steps.visitEdits;
  const time = x.logs?.logs.find((l) => l.id === log)?.time;

  return (
    <div className={s.tab} data-testid="inl-visits" data-log={log} data-count={vs.length}>
      <div className={s.bar}>
        <span className={s.info} data-testid="inl-visits-info">
          {t('inl.vis.count', { n: countText(vs.length), log: name })}
          {ve ? ` · ${t('inl.vis.applied', { n: ve.applied })}${ve.missed ? ` · ${t('inl.vis.missed', { n: ve.missed })}` : ''}` : ''}
          {time ? ` · ${t('inl.time.on', { c: timeText(time) })}` : ''}
        </span>
        <button type="button" className={s.btn} disabled={!cur} onClick={exclude} data-testid="inl-visit-exclude">
          {excluded ? t('inl.vis.useAgain') : t('inl.vis.exclude')}
        </button>
        <label className={s.check}>
          {t('inl.vis.splitAt')}
          <input type="text" value={splitText} disabled={!cur} aria-invalid={bad} title={bad ? t('inl.vis.splitBad') : undefined}
            onChange={(e) => { setSplitText(e.target.value); setBad(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') split(); }} data-testid="inl-visit-split-at" />
        </label>
        <button type="button" className={s.btn} disabled={!cur} onClick={split} data-testid="inl-visit-split">{t('inl.vis.split')}</button>
        <button type="button" className={s.btn} disabled={!cur || sel >= vs.length - 1} onClick={merge} data-testid="inl-visit-merge">{t('inl.vis.merge')}</button>
        <button type="button" className={s.btn} disabled={!cur} data-testid="inl-visit-show"
          onClick={() => {
            if (!cur) return;
            const a = vs[Math.max(0, sel - 2)];
            const b = vs[Math.min(vs.length - 1, sel + 2)];
            onShow(a.startMs, b.endMs);
          }}>
          {t('inl.vis.show')}
        </button>
      </div>
      {edits.length > 0 && (
        <ul className={s.edits} aria-label={t('inl.vis.editsTitle')} data-testid="inl-visit-edits">
          {edits.map((e, k) => (
            <li key={k}>
              {editLabel(t, e, timed)}
              <button type="button" aria-label={t('inl.vis.removeEdit', { what: editLabel(t, e, timed) })} title={t('inl.vis.removeEdit', { what: editLabel(t, e, timed) })}
                onClick={() => commitEdits(t('inl.undo.removeEdit', { what: editLabel(t, e, timed) }), edits.filter((_, q) => q !== k))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <InlTable
        rows={rows}
        cols={cols}
        label={t('inl.vis.title', { log: name })}
        testId="inl-visits-table"
        selected={sel}
        marked={(r) => pick !== null && pick.log === log && pick.code !== null && r.code === pick.code}
        onSelect={(i) => onPick({ log, code: rows[i].code, visitMs: visitKeyMs(vs[i]), run: rows[i].a && rows[i].a!.run >= 0 ? rows[i].a!.run : null })}
        scrollTo={pick?.seq}
      />
    </div>
  );
}

export function dwellText(steps: StepsResult, c: number): string {
  const cl = steps.classes[c];
  return cl ? `${c + 1}${cl.dominant ? ' ★' : ''} · ${cl.medianLen}` : '–';
}
