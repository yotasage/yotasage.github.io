/**
 * K26b (BL892): the weighted polynomial INL (K7's `PolyResult.chosen`, lib/inl/polyChoice.ts) in the Inspector's
 * Linearity section: for the selected log and, when a pair is shown, its differential (A − B), the order chosen, by
 * which rule (the F-test or AICc, Show ▾ on the INL chart), the reduced χ² and the codes fitted, then every order tried
 * with its χ², degrees of freedom, F against the order below with its 95 % point, and AICc, the chosen one marked. The
 * INL chart draws the curve (Show ▾ "Weighted polynomial"). Part of the Inspector's stage sections (InspectorParts.ts).
 */
import '../../lib/ui/i18nRegister/inlReport';
import type { PolyChoice } from '../../lib/inl/polyChoice';
import type { LinearityResult } from '../../lib/inl/linearityTypes';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { logName, shownPair } from './logLook';
import type { InlSession } from './useInlSession';
import css from '../../styles/InlPoly.module.css';

const fin = Number.isFinite;
/** χ² and AICc to four significant figures, F to three; '–' where there is none (the first order's F). */
export const chiText = (v: number): string => (fin(v) ? (Math.abs(v) >= 1e4 ? v.toFixed(0) : v.toPrecision(4)) : '–');
export const fText = (v: number): string => (fin(v) ? (Math.abs(v) >= 1e3 ? v.toFixed(0) : v.toPrecision(3)) : '–');
export const aiccText = (v: number): string => (fin(v) ? v.toFixed(1) : '–');

/** The polynomials to show: the selected log's and, when a pair is shown, its differential's. */
function polysOf(x: InlSession, lin: LinearityResult | null, pair: string | null): { id: string; name: string; c: PolyChoice | null }[] {
  const out: { id: string; name: string; c: PolyChoice | null }[] = [];
  const la = lin ? x.result?.logs.find((a) => a.linearity.value?.linearity === lin) : undefined;
  const log = la && x.logs?.logs.find((l) => l.id === la.log);
  if (la && log) out.push({ id: log.id, name: logName(x.edit, log), c: la.linearity.value?.arch?.poly.chosen ?? null });
  const sp = pair !== null ? shownPair(x, pair) : null;
  if (sp) out.push({ id: pair!, name: `${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}`, c: sp.pa.linearity.value?.arch?.poly.chosen ?? null });
  return out;
}

function OnePoly({ id, name, c, t }: { id: string; name: string; c: PolyChoice | null; t: TFunc }) {
  if (!c) return <p className={css.head} data-testid="inl-insp-poly" data-source={id} data-degree="">{t('inl.poly.none', { name })}</p>;
  const rule = t(c.settings.select === 'aic' ? 'inl.poly.ruleAic' : 'inl.poly.ruleF');
  const chi = c.reducedChi2 >= 100 ? c.reducedChi2.toFixed(0) : c.reducedChi2.toPrecision(3);
  return (
    <div className={css.poly} data-testid="inl-insp-poly" data-source={id} data-degree={c.degree} data-rule={c.settings.select} data-reduced={String(c.reducedChi2)} data-n={c.n}>
      <p className={css.head}>
        {t('inl.poly.head', { name, d: c.degree, rule, chi, n: c.n })}
        {c.settings.endpoints ? t('inl.poly.ends') : ''}
      </p>
      <div className={css.scroll}>
        <table className={css.table}>
          <caption>{t('inl.poly.caption', { name })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('inl.poly.order')}</th>
              <th scope="col">χ²</th>
              <th scope="col">{t('inl.poly.dof')}</th>
              <th scope="col" title={t('inl.poly.fTip')}>F</th>
              <th scope="col" title={t('inl.poly.fCritTip')}>{t('inl.poly.fCrit')}</th>
              <th scope="col" title={t('inl.poly.aiccTip')}>AICc</th>
            </tr>
          </thead>
          <tbody>
            {c.degrees.map((g) => (
              <tr key={g.degree} className={g.degree === c.degree ? css.chosen : undefined} aria-current={g.degree === c.degree ? 'true' : undefined}
                data-testid="inl-insp-poly-row" data-degree={g.degree} data-p={g.p} data-chi2={String(g.chi2)} data-dof={g.dof} data-f={String(g.f)} data-fcrit={String(g.fCrit)} data-aicc={String(g.aicc)}>
                <td>{g.degree === c.degree ? t('inl.poly.chosenOrder', { d: g.degree }) : g.degree}</td>
                <td>{chiText(g.chi2)}</td>
                <td>{g.dof}</td>
                <td>{fText(g.f)}</td>
                <td>{fText(g.fCrit)}</td>
                <td>{aiccText(g.aicc)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The Linearity section's weighted polynomials (nothing before the first result). */
export default function PolyFacts({ x, lin, pair }: { x: InlSession; lin: LinearityResult | null; /** The pair shown with it, by its source id. */ pair: string | null }) {
  const { t } = useI18n();
  const polys = polysOf(x, lin, pair);
  if (!polys.length) return null;
  return (
    <section className={css.poly} aria-label={t('inl.poly.title')} data-testid="inl-insp-polys">
      <p className={css.head} title={t('inl.poly.hint')}>
        <strong>{t('inl.poly.title')}</strong>
      </p>
      {polys.map((q) => (
        <OnePoly key={q.id} {...q} t={t} />
      ))}
    </section>
  );
}
