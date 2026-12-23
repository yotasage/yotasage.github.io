/**
 * K20 (BL421): each figure of the Results rail has a paragraph of its own at the end of its topic in the theory: a
 * title, its formula (KaTeX, where it has one) and what it is and how to read it (lib/ui/i18n/inlTheoryParts.ts),
 * `id=inl-theory-<topic>-<part>` (theoryTopics.ts `THEORY_PARTS`, `partId`). The rail's "i" links there; useTheoryTab.ts
 * opens the tab at it and Theory.tsx scrolls the view to it and focuses its title. Part of the theory's chunk.
 */
import { useI18n } from '../../lib/ui/i18n';
import css from '../../styles/InlTheory.module.css';
import KatexSpan from '../KatexSpan';
import { THEORY_PARTS, partId, type TheoryTopic } from './theoryTopics';

const r = String.raw;
/** The formulas by `<topic>.<part>`: the same symbols as the topics' equations (Q the LSB, L the line, T the
 *  transition levels, H the counts, M = 2^N the codes, k_s and k_e the first and the last measured code). */
const EQ: Record<string, string> = {
  'lines.lsb': r`Q_\mathrm{T} = \frac{V[k_\mathrm{e}] - V[k_\mathrm{s}]}{k_\mathrm{e} - k_\mathrm{s}}, \qquad Q_\mathrm{I} = b, \qquad Q_0 = \frac{\mathrm{FS}}{2^N}`,
  'lines.zero': r`L[k] = L[0] + k\,Q`,
  'lines.offset': r`E_\mathrm{off} = \frac{V[k_\mathrm{s}] - L_0[k_\mathrm{s}]}{Q_0}\ \mathrm{LSB}, \qquad \frac{100\,E_\mathrm{off}\,Q_0}{\mathrm{FS}}\ \%`,
  'lines.gain': r`E_\mathrm{gain} = \frac{\bigl(V[k_\mathrm{e}] - V[k_\mathrm{s}]\bigr) - (k_\mathrm{e} - k_\mathrm{s})\,Q_0}{Q_0}\ \mathrm{LSB}`,
  'lines.dnl': r`\max_k \bigl|\mathrm{DNL}[k]\bigr|, \qquad \mathrm{DNL}[k] = \frac{V[k] - V[k-1]}{Q} - 1`,
  'lines.inl': r`\max_k \bigl|\mathrm{INL}[k]\bigr|, \qquad \mathrm{INL}[k] = \frac{V[k] - L[k]}{Q}`,
  'lines.rms': r`\mathrm{DNL}_\mathrm{RMS} = \sqrt{\frac{1}{n} \sum_k \mathrm{DNL}[k]^2}`,
  'lines.mono': r`\mathrm{DNL}[k] > -1 \quad \forall k`,
  'lines.limits': r`\bigl|\mathrm{INL}[k]\bigr| + t\,u_\mathrm{INL}[k] \le \ell_\mathrm{INL}, \qquad \bigl|\mathrm{DNL}[k]\bigr| + t\,u_\mathrm{DNL}[k] \le \ell_\mathrm{DNL}`,
  'lines.cm': r`V_\mathrm{cm} = \operatorname{median}_k \frac{V_\mathrm{P}[k] + V_\mathrm{N}[k]}{2}`,
  'pooling.readings': r`n = \sum_v n_v`,
  'pooling.levels': r`V[k] = \frac{1}{n_k} \sum_{i=1}^{n_k} x_{k,i}`,
  'allan.resolution': r`b_\mathrm{eff} = \log_2 \frac{V_\mathrm{max} - V_\mathrm{min}}{\sigma}, \qquad b_\mathrm{nf} = \log_2 \frac{V_\mathrm{max} - V_\mathrm{min}}{6.6\,\sigma}`,
  'adc.dnl': r`\mathrm{DNL}[k] = \frac{T[k+1] - T[k]}{Q} - 1`,
  'adc.inl': r`\mathrm{INL}[k] = \frac{T[k] - L[k]}{Q}`,
  'adc.missing': r`\mathrm{DNL}[k] \le -0.9`,
  'adc.sine': r`T[k] = C - A \cos\!\left(\frac{\pi\, H_c[k-1]}{S}\right), \qquad C - \frac{M-1}{2}`,
  'adc.lsb': r`Q_\mathrm{T} = \frac{T[M-1] - T[1]}{M-2}`,
  'adc.rms': r`\mathrm{DNL}_\mathrm{RMS} = \sqrt{\frac{1}{M-2} \sum_{k=1}^{M-2} \mathrm{DNL}[k]^2}`,
  'adc.beta': r`\beta_{99} = Z_{0.005} \sqrt{\frac{\pi\, 2^{N-1}}{N_t}}, \qquad \beta_{99} = \frac{Z_{0.005}}{\sqrt{H_\mathrm{ideal}}}`,
  'adc.samples': r`S = \sum_{k=0}^{M-1} H[k]`,
  'adc.gain': r`E_\mathrm{gain} = \frac{(M-2)\,\bigl(|b| - Q\bigr)}{Q}\ \mathrm{LSB}, \qquad \frac{100\,E_\mathrm{gain}}{M}\ \%`,
  'adc.offset': r`E_\mathrm{off} = \frac{L[1] - \left(x_\mathrm{low} + Q_0/2\right)}{Q_0}\ \mathrm{LSB}, \qquad \frac{100\,E_\mathrm{off}}{M}\ \%`,
  'adc.hysteresis': r`H[k] = \frac{T_\mathrm{up}[k] - T_\mathrm{down}[k]}{Q}\ \mathrm{LSB}`,
  'adc.fit': r`x[i] = C + A \cos\!\left(\frac{2\pi J i}{S} + \varphi\right), \qquad \min_{A,\,C,\,J,\,\varphi} \sum_i \bigl(c_i - x[i]\bigr)^2`,
  'fullscale.assumed': r`Q_0 = \operatorname{median}_i \bigl(V[2i+1] - V[2i]\bigr), \qquad \mathrm{FS} = 2^N Q_0`,
};


export default function TheoryParts({ topic }: { topic: TheoryTopic }) {
  const { t } = useI18n();
  const parts = THEORY_PARTS[topic];
  if (!parts.length) return null;
  const head = `${partId({ topic, part: 'parts' })}-h`;
  return (
    <section className={css.parts} aria-labelledby={head} data-testid="inl-theory-parts">
      <h4 id={head}>{t('inl.th.parts')}</h4>
      {parts.map((part) => {
        const id = partId({ topic, part });
        const eq = EQ[`${topic}.${part}`];
        return (
          <section key={part} id={id} className={css.part} data-part={part} aria-labelledby={`${id}-h`}>
            <h5 id={`${id}-h`} tabIndex={-1}>
              {t(`inl.th.pt.${topic}.${part}.t`)}
            </h5>
            {eq && (
              <div className={css.eq} data-testid="inl-theory-part-eq">
                <KatexSpan text={eq} displayMode />
              </div>
            )}
            <p data-key={`pt.${topic}.${part}`}>{t(`inl.th.pt.${topic}.${part}.p`)}</p>
          </section>
        );
      })}
    </section>
  );
}
