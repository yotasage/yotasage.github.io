/**
 * L6a: the results as text in the canvas region until L8's charts: per log and for the accepted pair the levels,
 * runs, LSB, max |DNL| and |INL| with their codes and 95 % intervals (D23) against the chosen line, and monotonicity.
 * L7a: the bars are the 95 % interval by default or the standard uncertainty (the Linearity section), with k and the
 * degrees of freedom in the tooltip; the gain (and offset) error against a typed ideal line.
 * While an analysis runs, the numbers from before are dimmed with a note (ux.md "Every wait shown"). L7b: the picked
 * code's level, INL and DNL in every card that has it.
 */
import type { Extreme, LinearityTable } from '../../lib/inl/linearityTypes';
import type { LevelsResult } from '../../lib/inl/levelTypes';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { logColour, logName, shownPair } from './LogsPanel';
import { signed, voltText } from './format';
import { dfOfK } from './stageEdit';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlPanels.module.css';

/** The value with its bar: the 95 % interval k·u (default) or the standard uncertainty u (L7a, the Linearity section). */
function extreme(t: TFunc, e: Extreme | null, dnl: boolean, interval: '95' | 'u'): string {
  if (!e) return '–';
  const at = dnl ? t('inl.sum.atStep', { a: e.prevCode, b: e.code }) : t('inl.sum.atCode', { c: e.code });
  return `${signed(e.value, 3)} ± ${(interval === '95' ? e.k * e.u : e.u).toFixed(3)} LSB ${at}`;
}

/** The bar's tooltip: what it is, its coverage factor and degrees of freedom (notes-CPE.md: another run narrows it). */
function barTitle(t: TFunc, e: Extreme | null, interval: '95' | 'u'): string | undefined {
  if (!e) return undefined;
  const df = dfOfK(e.k);
  const dfText = Number.isFinite(df) ? df.toFixed(df < 10 ? 1 : 0) : '∞';
  return t(interval === '95' ? 'inl.sum.bar95' : 'inl.sum.barU', { k: e.k.toFixed(2), df: dfText, u: e.u.toFixed(4) });
}

function Rows({ t, table, levels, cm, interval, zeroTyped, pick }: { t: TFunc; table: LinearityTable; levels?: LevelsResult | null; cm?: number; interval: '95' | 'u'; zeroTyped: boolean; pick: number | null }) {
  const line = table.chosen;
  const mono = table.monotonic === 'non-monotonic' ? t('inl.sum.nonMono', { codes: table.nonMonotonicAt.join(', ') }) : t(table.monotonic === 'monotonic' ? 'inl.sum.mono' : 'inl.sum.monoInv');
  const rows: Array<[string, string, string, string?]> = [
    ['levels', t('inl.sum.levels'), String(table.levels.length)],
    ...(levels ? ([['runs', t('inl.sum.runs'), String(levels.runs.length)]] as Array<[string, string, string]>) : []),
    ['lsb', t('inl.sum.lsb', { line: line ? t(`inl.line.${line.kind}`) : '' }), line ? voltText(line.lsb) : '–'],
    ['dnl', t('inl.sum.maxDnl'), extreme(t, line?.maxDnl ?? null, true, interval), barTitle(t, line?.maxDnl ?? null, interval)],
    ['inl', t('inl.sum.maxInl'), extreme(t, line?.maxInl ?? null, false, interval), barTitle(t, line?.maxInl ?? null, interval)],
    ['mono', t('inl.sum.monotonic'), mono],
  ];
  // L7a: against a typed ideal line, the gain error (and the offset error when the output at code 0 is typed).
  const ie = table.idealErrors;
  if (ie) {
    if (zeroTyped) rows.push(['offset', t('inl.sum.offset', { c: ie.atCode }), `${signed(ie.offsetLsb, 3)} LSB (${signed(ie.offsetPctFs, 3)} % FS)`]);
    rows.push(['gain', t('inl.sum.gain'), `${signed(ie.gainLsb, 3)} LSB (${signed(ie.gainPctFs, 3)} % FS)`]);
  }
  if (cm !== undefined) rows.push(['cm', t('inl.sum.cm'), voltText(cm)]);
  // L7b: the picked code's level, INL and the DNL of the step into it.
  const li = pick === null ? -1 : table.levels.findIndex((q) => q.code === pick);
  if (li >= 0 && line) {
    const si = table.steps.findIndex((q) => q.code === pick);
    const dnl = si >= 0 ? ` · DNL ${signed(line.dnl[si], 3)}` : '';
    rows.push(['pick', t('inl.sum.pick', { c: pick! }), `${voltText(table.levels[li].value)} · INL ${signed(line.inl[li], 3)}${dnl} LSB`]);
  }
  return (
    <dl className={s.sumRows}>
      {rows.map(([k, label, value, title]) => (
        <div key={k} className={s.sumRow} data-k={k}>
          <dt>{label}</dt>
          <dd className={s.mono} title={title}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ResultReadout({ x, pick }: { x: InlSession; pick: number | null }) {
  const { t } = useI18n();
  const r = x.result;
  const logs = x.logs?.logs ?? [];
  const sp = x.candidate ? null : shownPair(x);
  const pl = sp?.pa.linearity.value?.linearity ?? null;
  const interval = x.edit.stages.interval;
  const zeroSides = x.edit.stages.ideal.zeroV !== null;
  const zeroDiff = x.edit.stages.ideal.diffZeroV !== null;
  return (
    <div className={s.readout} data-testid="inl-summary" data-busy={x.busy ? 'true' : 'false'} aria-busy={x.busy}>
      <p className={s.readoutNote}>{t('inl.sum.note')} {t(interval === '95' ? 'inl.sum.shows95' : 'inl.sum.showsU')}</p>
      {x.error && <p className={s.failed} role="alert" data-testid="inl-error">{x.error}</p>}
      {x.cancelled && <p className={s.muted}>{t('inl.wait.cancelled')}</p>}
      {!r && !x.error && <p className={s.muted}>{t('inl.sum.working')}</p>}
      <div className={s.cards} data-stale={x.busy ? 'true' : undefined}>
        {sp && pl?.differential && (
          <section className={s.card} data-testid="inl-summary-pair" data-name={`${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}`}>
            <h3 className={s.cardHead}>{t('inl.sum.pairHead', { p: logName(x.edit, sp.p), n: logName(x.edit, sp.n) })}</h3>
            <p className={s.muted}>{t(pl.settings.differential === 'matched' ? 'inl.sum.matched' : 'inl.sum.pooled')}</p>
            <Rows t={t} table={pl.differential} cm={pl.commonMode?.median} interval={interval} zeroTyped={zeroDiff} pick={pick} />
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
              {lin ? <Rows t={t} table={lin.table} levels={la.levels.value} interval={interval} zeroTyped={zeroSides} pick={pick} /> : <p className={s.muted}>–</p>}
            </section>
          );
        })}
      </div>
      {x.busy && r && <p className={s.muted} data-testid="inl-summary-busy">{t('inl.sum.updating')}</p>}
    </div>
  );
}
