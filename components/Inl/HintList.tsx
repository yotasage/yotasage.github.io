/**
 * L13b: "What stands out" at the top of the dock's Notes tab: each source's hints (lib/inl/hints.ts) as plain sentences
 * in the page's language (lib/inl/hintWords.ts), facts and never a verdict, each with a link that shows the source on
 * the chart the hint rests on (chartLink.ts) and picks its code. L14a: and a link to its theory topic (TermLink.tsx).
 */
import { hintTarget, hintText, targetText } from '../../lib/inl/hintWords';
import { useI18n } from '../../lib/ui/i18n';
import { requestChart } from './chartLink';
import TermLink from './TermLink';
import { hintTopic } from './theoryTopics';
import type { ResultSource } from './resultSources';
import type { InlPick } from './warnings';
import rs from '../../styles/InlResults.module.css';

export default function HintList({ sources, onSource, onPick }: { sources: readonly ResultSource[]; onSource(id: string): void; onPick(p: Omit<InlPick, 'seq'>): void }) {
  const { t } = useI18n();
  const withHints = sources.filter((q) => q.arch);
  if (!withHints.length) return null;
  return (
    <div data-testid="inl-hints">
      {withHints.map((src) => (
        <section key={src.id} className={rs.hints} data-source={src.id} data-name={src.name}>
          <h3>{t('inl.hint.for', { name: src.pn ? t('inl.sum.pairHead', { p: src.pn[0], n: src.pn[1] }) : src.name })}</h3>
          {src.arch!.hints.length ? (
            <ul>
              {src.arch!.hints.map((h, i) => {
                const g = hintTarget(h);
                return (
                  <li key={i} data-key={h.key}>
                    {hintText(t, h)}
                    <button
                      type="button"
                      className={rs.hintLink}
                      data-testid="inl-hint-link"
                      onClick={() => {
                        onSource(src.id);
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
        </section>
      ))}
    </div>
  );
}
