/**
 * L6a: the results as text in the canvas region until L8's charts: per log and for the accepted pair the levels,
 * runs, LSB, max |DNL| and |INL| with their codes and 95 % intervals (D23) against the chosen line, and monotonicity.
 * While an analysis runs, the numbers from before are dimmed with a note (ux.md "Every wait shown").
 */
import type { Extreme, LinearityTable } from '../../lib/inl/linearityTypes';
import type { LevelsResult } from '../../lib/inl/levelTypes';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { logColour, logName, shownPair } from './LogsPanel';
import { signed, voltText } from './format';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlPanels.module.css';

function extreme(t: TFunc, e: Extreme | null, dnl: boolean): string {
  if (!e) return '–';
  const at = dnl ? t('inl.sum.atStep', { a: e.prevCode, b: e.code }) : t('inl.sum.atCode', { c: e.code });
  return `${signed(e.value, 3)} ± ${(e.k * e.u).toFixed(3)} LSB ${at}`;
}

function Rows({ t, table, levels, cm }: { t: TFunc; table: LinearityTable; levels?: LevelsResult | null; cm?: number }) {
  const line = table.chosen;
  const mono = table.monotonic === 'non-monotonic' ? t('inl.sum.nonMono', { codes: table.nonMonotonicAt.join(', ') }) : t(table.monotonic === 'monotonic' ? 'inl.sum.mono' : 'inl.sum.monoInv');
  const rows: Array<[string, string, string]> = [
    ['levels', t('inl.sum.levels'), String(table.levels.length)],
    ...(levels ? ([['runs', t('inl.sum.runs'), String(levels.runs.length)]] as Array<[string, string, string]>) : []),
    ['lsb', t('inl.sum.lsb', { line: line ? t(`inl.line.${line.kind}`) : '' }), line ? voltText(line.lsb) : '–'],
    ['dnl', t('inl.sum.maxDnl'), extreme(t, line?.maxDnl ?? null, true)],
    ['inl', t('inl.sum.maxInl'), extreme(t, line?.maxInl ?? null, false)],
    ['mono', t('inl.sum.monotonic'), mono],
  ];
  if (cm !== undefined) rows.push(['cm', t('inl.sum.cm'), voltText(cm)]);
  return (
    <dl className={s.sumRows}>
      {rows.map(([k, label, value]) => (
        <div key={k} className={s.sumRow} data-k={k}>
          <dt>{label}</dt>
          <dd className={s.mono}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ResultReadout({ x }: { x: InlSession }) {
  const { t } = useI18n();
  const r = x.result;
  const logs = x.logs?.logs ?? [];
  const sp = x.candidate ? null : shownPair(x);
  const pl = sp?.pa.linearity.value?.linearity ?? null;
  return (
    <div className={s.readout} data-testid="inl-summary" data-busy={x.busy ? 'true' : 'false'} aria-busy={x.busy}>
      <p className={s.readoutNote}>{t('inl.sum.note')}</p>
      {x.error && <p className={s.failed} role="alert" data-testid="inl-error">{x.error}</p>}
      {x.cancelled && <p className={s.muted}>{t('inl.wait.cancelled')}</p>}
      {!r && !x.error && <p className={s.muted}>{t('inl.sum.working')}</p>}
      <div className={s.cards} data-stale={x.busy ? 'true' : undefined}>
        {sp && pl?.differential && (
          <section className={s.card} data-testid="inl-summary-pair" data-name={`${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}`}>
            <h3 className={s.cardHead}>{t('inl.sum.pairHead', { p: logName(x.edit, sp.p), n: logName(x.edit, sp.n) })}</h3>
            <p className={s.muted}>{t(pl.settings.differential === 'matched' ? 'inl.sum.matched' : 'inl.sum.pooled')}</p>
            <Rows t={t} table={pl.differential} cm={pl.commonMode?.median} />
          </section>
        )}
        {r?.logs.map((la) => {
          const log = logs.find((l) => l.id === la.log);
          const idx = log ? logs.indexOf(log) : 0;
          const lin = la.linearity.value?.linearity;
          const name = log ? logName(x.edit, log) : la.name;
          return (
            <section key={la.log} className={s.card} data-testid="inl-summary-log" data-name={name}>
              <h3 className={s.cardHead}>
                {log && <span className={s.dot} style={{ background: logColour(x.edit, log, idx) }} aria-hidden="true" />}
                {name}
              </h3>
              {lin ? <Rows t={t} table={lin.table} levels={la.levels.value} /> : <p className={s.muted}>–</p>}
            </section>
          );
        })}
      </div>
      {x.busy && r && <p className={s.muted} data-testid="inl-summary-busy">{t('inl.sum.updating')}</p>}
    </div>
  );
}
