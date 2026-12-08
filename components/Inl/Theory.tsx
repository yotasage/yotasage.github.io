/**
 * L14a: the INL & DNL analyser's theory, below the studio shell on /inl-dnl/main and folded by default: seven topics
 * (theoryTopics.ts) in plain sentences (lib/ui/i18n/inlTheory.ts, inlTheory2.ts), the equations by KatexSpan, the
 * citations by the page's Bibliography (IEEE style, numbered by first citation) with the clause, section or equation
 * each was read for (docs/inl-dnl/research.md, claims.md), and the reference list at the end. A link to
 * `#inl-theory-<topic>` anywhere on the page (the tiles, the ADC box, the hints) opens the section and the topic and
 * scrolls to it.
 */
import React, { useEffect, useState } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import { useI18n } from '../../lib/ui/i18n';
import useReplayHighlight from '../../lib/useReplayHighlight';
import css from '../../styles/InlTheory.module.css';
import Bibliography from '../Bibliography';
import KatexSpan from '../KatexSpan';
import { THEORY_ID, THEORY_TOPICS, theoryHref, theoryId, type TheoryTopic } from './theoryTopics';

/** Where in a source a claim was read: a clause of a standard, a section of a note, equation numbers. */
type Loc = { cl?: string; sec?: string; eq?: string };
type Cite = readonly [key: string, loc?: Loc];
/** A paragraph by its word key, then its citations; or a display equation. */
type Block = { p: string; cites?: readonly Cite[] } | { eq: string };

const S1 = 'IEEE1241v2010';
const S2 = 'IEEE1658';
const S3 = 'TISLAA013';
const S4 = 'Doernberg1984';
const S5 = 'Zieba2010';

const BLOCKS: Record<TheoryTopic, readonly Block[]> = {
  lines: [
    { p: 'lines.p1', cites: [[S1]] },
    { p: 'lines.p2', cites: [[S1, { cl: '7.4' }], [S3, { sec: '3.4' }]] },
    { eq: String.raw`Q_\mathrm{T} = \frac{V[M-1] - V[0]}{M-1}, \qquad L_\mathrm{T}[k] = V[0] + k\,Q_\mathrm{T}` },
    { eq: String.raw`\min_{a,\,b} \sum_k \bigl(V[k] - a - b\,k\bigr)^2, \qquad Q_\mathrm{I} = b` },
    { p: 'lines.p3', cites: [[S1, { cl: '8.2', eq: '40, 43' }], [S3, { sec: '3.3, 3.4' }]] },
    { eq: String.raw`\mathrm{DNL}[k] = \frac{V[k] - V[k-1]}{Q} - 1, \qquad \mathrm{INL}[k] = \frac{V[k] - L[k]}{Q}` },
    { eq: String.raw`\mathrm{INL}_\mathrm{T}[k] = \sum_{j=1}^{k} \mathrm{DNL}[j]` },
    { p: 'lines.p4', cites: [[S1, { cl: '8.2', eq: '39, 45' }]] },
    { eq: String.raw`\mathrm{DNL}_\mathrm{RMS} = \sqrt{\frac{1}{2^N - 2} \sum_{k=1}^{2^N - 2} \mathrm{DNL}[k]^2}` },
    { p: 'lines.p5', cites: [[S3, { sec: '3.1, 3.2' }]] },
    { p: 'lines.p6', cites: [[S3, { sec: '3.3' }], [S1, { cl: '8.6' }]] },
    { p: 'lines.p7', cites: [[S2]] },
  ],
  pooling: [
    { p: 'pooling.p1' },
    { p: 'pooling.p2', cites: [[S5, { eq: '10, 12' }]] },
    { eq: String.raw`\sigma^2(\bar x) = \frac{\sigma^2}{n_\mathrm{eff}}, \qquad n_\mathrm{eff} = \frac{n}{1 + 2 \sum_{k=1}^{n-1} \left(1 - \frac{k}{n}\right) \rho_k}` },
    { p: 'pooling.p3' },
    { eq: String.raw`\mathrm{SE} = \frac{s_B}{\sqrt{m}}, \qquad b = \bigl\lceil \sqrt{n}\, \bigr\rceil, \quad m = \lfloor n / b \rfloor` },
    { p: 'pooling.p4' },
  ],
  runs: [
    { p: 'runs.p1' },
    { p: 'runs.p2' },
    { p: 'runs.p3' },
    { eq: String.raw`V(k, t) = L[k] + o(t) + g(t)\,(k - k_0)` },
    { p: 'runs.p4' },
  ],
  bits: [
    { p: 'bits.p1' },
    { eq: String.raw`V(k) = V_0 + \sum_{i=0}^{N-1} b_i(k)\, w_i + r(k)` },
    { p: 'bits.p2' },
    { eq: String.raw`\mathrm{DNL}\bigl[2^j\bigr] = \frac{w_j - \sum_{i<j} w_i}{Q} - 1` },
    { p: 'bits.p3' },
  ],
  allan: [
    { p: 'allan.p1' },
    { eq: String.raw`\sigma^2(\tau) = \frac{1}{2\,(N - 2m + 1)} \sum_{j=0}^{N-2m} \bigl(\bar y_{j+m} - \bar y_j\bigr)^2, \qquad \tau = m\,\tau_0` },
    { p: 'allan.p2', cites: [[S5]] },
    { eq: String.raw`r_B(m) = \frac{\mathrm{SE}(m)}{\sigma / \sqrt{N}}` },
    { p: 'allan.p3' },
    { p: 'allan.p4' },
  ],
  adc: [
    { p: 'adc.p1', cites: [[S4], [S1, { cl: '6.3' }]] },
    { p: 'adc.p2', cites: [[S1, { eq: '20' }], [S4, { eq: '2.1' }]] },
    { eq: String.raw`H_\mathrm{ideal} = \frac{S - H[0] - H[2^N - 1]}{2^N - 2}, \qquad \mathrm{DNL}[k] = \frac{H[k]}{H_\mathrm{ideal}} - 1` },
    { eq: String.raw`T[k] = C + A\,H_c[k-1], \qquad H_c[j] = \sum_{i=0}^{j} H[i]` },
    { p: 'adc.p3', cites: [[S1, { cl: '6.4', eq: '27' }]] },
    { eq: String.raw`T[k] = C - A \cos\!\left(\frac{\pi\, H_c[k-1]}{S}\right)` },
    { p: 'adc.p4' },
    { p: 'adc.p5', cites: [[S1, { eq: '44' }], [S4, { eq: '2.8' }]] },
    { eq: String.raw`N_t = \frac{\pi\, 2^{N-1} Z_{\alpha/2}^2}{\beta^2}` },
    { p: 'adc.p6' },
  ],
  fullscale: [
    { p: 'fullscale.p1' },
    { eq: String.raw`Q_0 = \operatorname{median}_i \bigl(V[2i+1] - V[2i]\bigr), \qquad \mathrm{FS} = 2^N Q_0` },
    { p: 'fullscale.p2' },
    { p: 'fullscale.p3' },
    { p: 'fullscale.p4' },
    { p: 'fullscale.p5', cites: [[S1], [S3]] },
    { eq: String.raw`Q = \frac{\mathrm{FSR}}{2^N} \;\;\text{(IEEE 1241)}, \qquad Q = \frac{\mathrm{FSR}}{2^N - 1} \;\;\text{(TI)}` },
  ],
};

const isTopic = (s: string): s is TheoryTopic => (THEORY_TOPICS as readonly string[]).includes(s);

export default function Theory({ references }: { references: BibEntry[] }) {
  const { t } = useI18n();
  useReplayHighlight();
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState<Partial<Record<TheoryTopic, boolean>>>({});

  // A link to the section or a topic opens both and scrolls there, also when the hash is already that link's.
  useEffect(() => {
    const go = (hash: string): boolean => {
      if (hash !== `#${THEORY_ID}` && !hash.startsWith(`#${THEORY_ID}-`)) return false;
      const topic = hash.slice(THEORY_ID.length + 2);
      setOpen(true);
      if (isTopic(topic)) setClosed((was) => (was[topic] ? { ...was, [topic]: false } : was));
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })));
      return true;
    };
    go(window.location.hash);
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.(`a[href^="#${THEORY_ID}"]`);
      const hash = link?.getAttribute('href');
      if (!hash || !go(hash)) return;
      event.preventDefault();
      if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    };
    const onHash = () => void go(window.location.hash);
    document.addEventListener('click', onClick);
    window.addEventListener('hashchange', onHash);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  // Made on every render: the numbers follow the order of the citations below, and the list comes last.
  const bib = new Bibliography(references);
  const loc = (l: Loc | undefined): string => {
    if (!l) return '';
    const parts = [l.cl && `${t('inl.th.cl')} ${l.cl}`, l.sec && `§${l.sec}`, l.eq && `${t('inl.th.eq')} ${l.eq}`].filter(Boolean);
    return parts.length ? ` (${parts.join(', ')})` : '';
  };
  const cites = (list: readonly Cite[]) => (
    <span className={css.cites}>
      {list.map(([key, l], i) => (
        <React.Fragment key={key}>
          {i > 0 ? '; ' : ' '}
          {bib.cite(key)}
          {l && <span className={css.loc}>{loc(l)}</span>}
        </React.Fragment>
      ))}
    </span>
  );

  return (
    <details
      id={THEORY_ID}
      className={css.theory}
      data-testid="inl-theory"
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        if (now !== open) setOpen(now);
      }}
    >
      <summary className={css.head}>
        <h2>{t('inl.th.title')}</h2>
        <span className={css.chevron} aria-hidden="true" />
      </summary>
      <div className={css.body}>
        <p className={css.intro}>{t('inl.th.intro')}</p>
        <nav aria-label={t('inl.th.contents')} className={css.contents}>
          <h3>{t('inl.th.contents')}</h3>
          <ol>
            {THEORY_TOPICS.map((id) => (
              <li key={id}>
                <a href={theoryHref(id)}>{t(`inl.th.topic.${id}`)}</a>
              </li>
            ))}
          </ol>
        </nav>
        {THEORY_TOPICS.map((id, n) => (
          <details
            key={id}
            id={theoryId(id)}
            className={css.topic}
            data-topic={id}
            open={!closed[id]}
            onToggle={(e) => {
              const now = e.currentTarget.open;
              setClosed((was) => (!was[id] === now ? was : { ...was, [id]: !now }));
            }}
          >
            <summary>
              <span className={css.topicNo}>{n + 1}</span>
              <h3>{t(`inl.th.topic.${id}`)}</h3>
            </summary>
            <div className={css.topicBody}>
              {BLOCKS[id].map((b, i) =>
                'eq' in b ? (
                  <div key={i} className={css.eq} data-testid="inl-theory-eq">
                    <KatexSpan text={b.eq} displayMode />
                  </div>
                ) : (
                  <p key={i} data-key={b.p}>
                    {t(`inl.th.${b.p}`)}
                    {b.cites && cites(b.cites)}
                  </p>
                ),
              )}
            </div>
          </details>
        ))}
        <section className={css.refs} data-testid="inl-theory-refs" aria-label={t('inl.th.refs')}>
          <h3>{t('inl.th.refs')}</h3>
          {bib.list()}
        </section>
      </div>
    </details>
  );
}
