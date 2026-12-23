/**
 * L7b: the dock's Runs and Levels tabs for one log. Runs: each run's direction, codes, visits, full or partial and
 * why, its dwell class (D20), start and end, readings, and whether it counts; the check box (and Count / Leave out on
 * the selected run) is L7a's "which runs count" setting turned into a chosen list (one undo entry; every log's run of
 * that number). Levels: per code the pooled level, u, spread, visits, runs and readings used, and each run's level at
 * the code against the pooled one (µV, the first 12 runs); a row click selects the code everywhere.
 */
import { unitCols, type LevelUnit } from '../../lib/inl/unitWords';
import { useMemo } from 'react';
import type { LevelsResult, Run } from '../../lib/inl/levelTypes';
import type { LinearityResult } from '../../lib/inl/linearityTypes';
import type { StepsResult } from '../../lib/inl/types';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import InlTable, { type TableCol } from './InlTable';
import { clockText, countText, signed, timeText, voltText } from './format';
import { commitStages, withKey } from './stageOps';
import type { InlSession } from './useInlSession';
import type { InlPick } from './warnings';
import s from '../../styles/InlTables.module.css';

const PER_RUN_MAX = 12;

export function runKind(t: TFunc, r: Run): string {
  if (r.full) return t('inl.runs.full');
  const ends: string[] = [];
  if (r.missingAtStart > 0) ends.push(t('inl.runs.missStart', { n: r.missingAtStart, why: t(`inl.runs.cause.${r.startCause}`) }));
  if (r.missingAtEnd > 0) ends.push(t('inl.runs.missEnd', { n: r.missingAtEnd, why: t(`inl.runs.cause.${r.endCause}`) }));
  return `${t('inl.runs.partial')}${ends.length ? `: ${ends.join(', ')}` : ''}`;
}

interface RunRow {
  k: number;
  r: Run;
  counts: boolean | null;
}

export function DockRuns({ x, log, name, timed, steps, levels, lin, pick, onPick }: {
  x: InlSession;
  log: string;
  name: string;
  timed: boolean;
  steps: StepsResult;
  levels: LevelsResult;
  lin: LinearityResult | null;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
}) {
  const { t } = useI18n();
  const le = x.edit.stages.linearity;
  const rows = useMemo<RunRow[]>(() => levels.runs.map((r, k) => ({ k, r, counts: lin?.runs.find((q) => q.run === k)?.included ?? null })), [levels, lin]);
  const vs = steps.visits;
  const cols = useMemo<Array<TableCol<RunRow>>>(() => [
    { id: 'n', label: '#', width: 40, num: true, text: (q) => String(q.k + 1), sort: (q) => q.k },
    { id: 'counts', label: t('inl.runs.col.counts'), title: t('inl.runs.col.countsTitle'), width: 64, text: (q) => (q.counts === null ? '–' : q.counts ? t('inl.runs.yes') : t('inl.runs.no')) },
    { id: 'dir', label: t('inl.runs.col.dir'), width: 76, text: (q) => t(q.r.direction > 0 ? 'inl.runs.up' : 'inl.runs.down'), sort: (q) => q.r.direction },
    { id: 'codes', label: t('inl.runs.col.codes'), width: 84, num: true, text: (q) => `${q.r.firstCode} → ${q.r.lastCode}`, sort: (q) => q.r.firstCode },
    { id: 'visits', label: t('inl.runs.col.visits'), width: 56, num: true, text: (q) => String(q.r.members.length), sort: (q) => q.r.members.length },
    { id: 'kind', label: t('inl.runs.col.kind'), width: 220, text: (q) => runKind(t, q.r), sort: (q) => (q.r.full ? 0 : 1) },
    { id: 'class', label: t('inl.runs.col.class'), title: t('inl.runs.col.classTitle'), width: 120, text: (q) => classText(t, levels, q.r), sort: (q) => q.r.dwellClass },
    { id: 'start', label: t('inl.vis.col.start'), width: 96, num: true, text: (q) => clockText(vs[q.r.members[0]]?.startMs ?? q.r.startMs, timed, false), sort: (q) => q.r.startMs },
    { id: 'end', label: t('inl.vis.col.end'), width: 96, num: true, text: (q) => clockText(vs[q.r.members[q.r.members.length - 1]]?.endMs ?? q.r.endMs, timed, false), sort: (q) => q.r.endMs },
    { id: 'readings', label: t('inl.runs.col.readings'), width: 80, num: true, text: (q) => countText(q.r.readings), sort: (q) => q.r.readings },
  ], [t, levels, vs, timed]);

  const sel = pick && pick.log === log && pick.run !== null && pick.run < rows.length ? pick.run : -1;
  const chosen = (): number[] => (Array.isArray(le.runs) ? le.runs : (lin?.runs ?? []).filter((q) => q.included).map((q) => q.run));
  const setCounts = (k: number, on: boolean) => {
    const cur = chosen();
    const next = on ? [...new Set([...cur, k])].sort((a, b) => a - b) : cur.filter((q) => q !== k);
    if (!next.length) return;
    commitStages(x, t('inl.undo.setTo', { what: t('inl.lin.runs'), to: next.map((q) => q + 1).join(', ') }), { linearity: withKey(le, 'runs', next) });
  };
  const cur = sel >= 0 ? rows[sel] : null;
  const time = x.logs?.logs.find((l) => l.id === log)?.time;
  return (
    <div className={s.tab} data-testid="inl-runs" data-log={log} data-count={rows.length}>
      <div className={s.bar}>
        <span className={s.info} data-testid="inl-runs-info">{t('inl.runs.count', { n: rows.length, log: name })}{time ? ` · ${t('inl.time.on', { c: timeText(time) })}` : ''}</span>
        <label className={s.check}>
          <input type="checkbox" disabled={!cur || cur.counts === null} checked={!!cur?.counts} data-testid="inl-run-counts"
            onChange={(e) => cur && setCounts(cur.k, e.target.checked)} />
          {cur ? t('inl.runs.countsThis', { n: cur.k + 1 }) : t('inl.runs.pickOne')}
        </label>
        <span className={s.info}>{t('inl.runs.hint')}</span>
      </div>
      <InlTable rows={rows} cols={cols} label={t('inl.runs.title', { log: name })} testId="inl-runs-table" selected={sel}
        onSelect={(i) => onPick({ log, code: null, visitMs: null, run: i })} scrollTo={pick?.seq} />
    </div>
  );
}

function classText(t: TFunc, levels: LevelsResult, r: Run): string {
  const c = levels.runClasses[r.dwellClass];
  if (!c) return '–';
  return t('inl.runs.classText', { k: r.dwellClass + 1, d: c.medianDwell, star: c.dominant ? ' ★' : '' });
}

interface LevelRow {
  i: number;
  code: number;
  value: number;
  se: number;
  spread: number;
  visits: number;
  runs: number;
  readings: number;
  state: string;
  perRun: Float64Array;
}

export function DockLevels({ log, name, steps, levels, pick, onPick, unit }: {
  log: string;
  name: string;
  steps: StepsResult;
  levels: LevelsResult;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  /** K24b (BL297): the levels' unit (a ratio to a reference). */
  unit?: LevelUnit;
}) {
  const { t } = useI18n();
  const nRuns = Math.min(PER_RUN_MAX, levels.runs.length);
  const rows = useMemo<LevelRow[]>(() => levels.levels.map((lv, i) => {
    const sum = new Float64Array(nRuns);
    const w = new Float64Array(nRuns);
    let readings = 0;
    for (const vi of lv.visits) {
      const v = steps.visits[vi];
      if (!v || !(v.n > 0)) continue;
      readings += v.n;
      const run = levels.visits[vi]?.run ?? -1;
      if (run >= 0 && run < nRuns && Number.isFinite(v.mean)) {
        sum[run] += v.mean * v.n;
        w[run] += v.n;
      }
    }
    const perRun = new Float64Array(nRuns);
    for (let k = 0; k < nRuns; k++) perRun[k] = w[k] > 0 ? sum[k] / w[k] - lv.value : NaN;
    const state = lv.filled ? t('inl.lev.filled') : lv.shared ? t('inl.lev.shared') : lv.measured ? t('inl.lev.measured') : t('inl.lev.notMeasured');
    return { i, code: lv.code, value: lv.value, se: lv.se, spread: lv.spread, visits: lv.visits.length, runs: lv.runs.length, readings, state, perRun };
  }), [levels, steps, nRuns, t]);
  const cols = useMemo<Array<TableCol<LevelRow>>>(() => {
    const out: Array<TableCol<LevelRow>> = [
      { id: 'code', label: t('inl.vis.col.code'), width: 52, num: true, text: (r) => String(r.code), sort: (r) => r.code },
      { id: 'value', label: t('inl.lev.col.value'), width: 116, num: true, text: (r) => voltText(r.value, 7), sort: (r) => r.value },
      { id: 'u', label: 'u (µV)', title: t('inl.lev.col.uTitle'), width: 64, num: true, text: (r) => (Number.isFinite(r.se) ? (r.se * 1e6).toFixed(1) : '–'), sort: (r) => r.se },
      { id: 'spread', label: t('inl.lev.col.spread'), title: t('inl.lev.col.spreadTitle'), width: 80, num: true, text: (r) => (Number.isFinite(r.spread) ? (r.spread * 1e6).toFixed(1) : '–'), sort: (r) => r.spread },
      { id: 'visits', label: t('inl.runs.col.visits'), width: 56, num: true, text: (r) => String(r.visits), sort: (r) => r.visits },
      { id: 'runs', label: t('inl.lev.col.runs'), width: 48, num: true, text: (r) => String(r.runs), sort: (r) => r.runs },
      { id: 'readings', label: t('inl.lev.col.readings'), title: t('inl.vis.col.usedTitle'), width: 76, num: true, text: (r) => String(r.readings), sort: (r) => r.readings },
      { id: 'state', label: t('inl.lev.col.state'), width: 96, text: (r) => r.state },
    ];
    for (let k = 0; k < nRuns; k++) {
      out.push({ id: `r${k}`, label: t('inl.lev.col.run', { n: k + 1 }), title: t('inl.lev.col.runTitle', { n: k + 1 }), width: 64, num: true,
        text: (r) => (Number.isFinite(r.perRun[k]) ? signed(r.perRun[k] * 1e6, 1) : '–'), sort: (r) => r.perRun[k] });
    }
    return unitCols(out, unit);
  }, [t, nRuns, unit]);
  const sel = pick && pick.log === log && pick.code !== null ? rows.findIndex((r) => r.code === pick.code) : -1;
  return (
    <div className={s.tab} data-testid="inl-levels" data-log={log} data-count={rows.length}>
      <div className={s.bar}>
        <span className={s.info}>
          {t('inl.lev.count', { n: rows.length, log: name })}
          {levels.runs.length > PER_RUN_MAX ? ` · ${t('inl.lev.firstRuns', { n: PER_RUN_MAX })}` : ''}
        </span>
      </div>
      <InlTable rows={rows} cols={cols} label={t('inl.lev.title', { log: name })} testId="inl-levels-table" selected={sel}
        onSelect={(i) => onPick({ log, code: rows[i].code, visitMs: null, run: null })} scrollTo={pick?.seq} />
    </div>
  );
}
