/**
 * L13b: "What stands out": a source's hints (lib/inl/hints.ts) as plain sentences in the page's language
 * (lib/inl/hintWords.ts), facts and never a verdict, each with a link that shows the source on the chart the hint rests
 * on (chartLink.ts) and picks its code. L14a: and a link to its theory topic (TermLink.tsx).
 * V1c (D32): moved from the dock's Notes into the Results rail, one list per source group (ResultsRail.tsx): the first
 * `first` hints, then "All (n)" unfolds the rest in place (they stay in the page, hidden, until then).
 */
import { inUnitOf } from '../../lib/inl/unitWords';
import { useState } from 'react';
import { hintTarget, hintText, targetText } from '../../lib/inl/hintWords';
import { useI18n } from '../../lib/ui/i18n';
import { requestChart } from './chartLink';
import TermLink from './TermLink';
import { hintTopic } from './theoryTopics';
import type { ResultSource } from './resultSources';
import type { InlPick } from './warnings';
import rs from '../../styles/InlResults.module.css';

export default function HintList({ src, onPick, first = 3 }: { src: ResultSource; onPick(p: Omit<InlPick, 'seq'>): void; first?: number }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const hints = src.arch?.hints;
  if (!hints) return null;
  return (
    <div data-testid="inl-hints">
      <section className={rs.hints} data-source={src.id} data-name={src.name}>
        <h3>{t('inl.rail.hints')}</h3>
        {hints.length ? (
          <ul>
            {hints.map((h, i) => {
              const g = hintTarget(h);
              return (
                <li key={i} data-key={h.key} hidden={!all && i >= first}>
                  {inUnitOf(src.unit, hintText(t, h))}
                  <button
                    type="button"
                    className={rs.hintLink}
                    data-testid="inl-hint-link"
                    onClick={() => {
                      if (g.code !== null) onPick({ log: src.log, code: g.code, visitMs: null, run: null });
                      requestChart(g);
                    }}
                  >
                    {targetText(t, g)}
                  </button>
                  <TermLink topic={hintTopic(h.key)} about />
                </li>
              );
            })}
          </ul>
        ) : (
          <p>{t('inl.hint.none')}</p>
        )}
        {hints.length > first && (
          <button type="button" className={rs.hintLink} data-testid="inl-hints-all" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t('inl.rail.hintsFewer') : t('inl.rail.hintsAll', { n: hints.length })}
          </button>
        )}
      </section>
    </div>
  );
}
