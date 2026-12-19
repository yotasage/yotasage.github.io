import React, { memo, useMemo } from 'react';

import type { NumberFormat } from '../../lib/calc/display';
import { type ExampleReadout, evaluateExample } from '../../lib/calc/exampleReadout';
import { CALC_EXAMPLE_SECTIONS, CALC_EXAMPLES, type CalcExamplePreset } from '../../lib/calc/examples';
import { type TranslationKey, useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/CalculatorExamples.module.css';
import SafeKatex from './SafeKatex';

export interface ExamplesViewProps {
  /** The display format the results are shown in; a change works every example out again. */
  numberFormat: NumberFormat;
  onSelect: (id: string) => void;
}

interface CardProps {
  ex: CalcExamplePreset;
  readout: ExampleReadout;
  title: string;
  desc: string;
  action: string;
  readoutAria: string;
  sheetAria: string;
  onSelect: (id: string) => void;
}

/** The input and its result, typeset, read-only. */
function MainReadout({ readout, aria }: { readout: ExampleReadout; aria: string }) {
  const { t } = useI18n();
  const main = readout.main;
  if (!main) return null;
  return (
    <div className={styles.readout} role="group" aria-label={aria}>
      {readout.variables.length > 0 && (
        <div className={styles.vars}>
          {readout.variables.map((v, i) => (
            <div key={i} className={styles.varLine}>
              {v.error ? <span className={styles.err}>{v.error}</span> : <SafeKatex text={v.inputLatex} />}
            </div>
          ))}
        </div>
      )}
      <div className={styles.inputLine}>
        <SafeKatex text={main.inputLatex} />
      </div>
      {main.error ? (
        <div className={styles.err}>{main.error}</div>
      ) : (
        <div className={styles.resultLine} data-testid="calc-example-result">
          <span className={styles.eq} aria-hidden="true">=</span>
          <SafeKatex text={main.resultLatex} />
        </div>
      )}
      {readout.hints.length > 0 && (
        <div className={styles.hints}>
          {readout.hints.map((h) => (
            <span key={h.key} className={styles.hint}>
              <span className={styles.hintLabel}>{t(`calc.hint.${h.key}` as TranslationKey)}</span>
              <span className={styles.hintVal}>{h.text}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** A Notebook sheet: each line typeset with its result, comments muted; scrolls inside the card when long. */
function SheetReadout({ readout, aria }: { readout: ExampleReadout; aria: string }) {
  return (
    // A scrolling region is focusable so the keyboard can scroll it.
    <div className={`${styles.readout} ${styles.sheet}`} role="region" aria-label={aria} tabIndex={0}>
      {readout.lines.map((line) =>
        line.kind === 'comment' ? (
          <div key={line.lineNumber} className={styles.sheetComment}>
            # {line.comment}
          </div>
        ) : (
          <div key={line.lineNumber} className={styles.sheetLine}>
            <div className={styles.sheetIn}>
              <SafeKatex text={line.math?.inputLatex ?? ''} />
            </div>
            {line.math?.error ? (
              <div className={styles.err}>{line.math.error}</div>
            ) : (
              <div className={styles.sheetOut}>
                <span className={styles.eq} aria-hidden="true">=</span>
                <SafeKatex text={line.math?.resultLatex ?? ''} />
              </div>
            )}
            {line.comment && <div className={styles.sheetInlineComment}># {line.comment}</div>}
          </div>
        ),
      )}
    </div>
  );
}

const ExampleCard = memo(function ExampleCard({
  ex,
  readout,
  title,
  desc,
  action,
  readoutAria,
  sheetAria,
  onSelect,
}: CardProps) {
  const titleId = `calc-ex-${ex.id}`;
  // The whole card opens the example for a pointer; the button is the keyboard's way (and the screen reader's).
  const handleCardClick = (e: React.MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const selection = typeof window !== 'undefined' ? window.getSelection() : null;
    if (selection && !selection.isCollapsed && e.currentTarget.contains(selection.anchorNode)) return;
    onSelect(ex.id);
  };
  return (
    <article
      className={styles.card}
      aria-labelledby={titleId}
      data-example-id={ex.id}
      data-workflow={ex.workflow}
      onClick={handleCardClick}
    >
      <h4 id={titleId} className={styles.cardTitle}>
        {title}
      </h4>
      <p className={styles.cardDesc}>{desc}</p>
      {ex.workflow === 'notebook' ? (
        <SheetReadout readout={readout} aria={sheetAria} />
      ) : (
        <MainReadout readout={readout} aria={readoutAria} />
      )}
      <button
        type="button"
        className={styles.action}
        aria-describedby={titleId}
        onClick={() => onSelect(ex.id)}
      >
        {action}
      </button>
    </article>
  );
});

/**
 * The calculator's own Examples tab: every example in its section, with its input and the result the engine gives for
 * it typeset in a small read-only readout. The page mounts it only once the tab is first opened.
 */
export default function ExamplesView({ numberFormat, onSelect }: ExamplesViewProps) {
  const { t } = useI18n();

  // Worked out once per display format; each card's KaTeX is memoised by SafeKatex.
  const readouts = useMemo(() => {
    const map = new Map<string, ExampleReadout>();
    for (const ex of CALC_EXAMPLES) map.set(ex.id, evaluateExample(ex));
    return map;
    // The engine's texts follow the module-level display format the page sets from `numberFormat`.
  }, [numberFormat]);

  const sections = useMemo(
    () =>
      CALC_EXAMPLE_SECTIONS.map((section) => ({
        section,
        items: CALC_EXAMPLES.filter((ex) => ex.section === section),
      })).filter((s) => s.items.length > 0),
    [],
  );

  const readoutAria = t('ex.calc.readoutAria');
  const sheetAria = t('ex.calc.sheetAria');

  return (
    <div className={styles.wrap} data-testid="calc-examples">
      <header className={styles.header}>
        <h2 className={styles.title}>{t('ex.calc.title')}</h2>
        <p className={styles.lead}>{t('ex.calc.lead')}</p>
      </header>

      {sections.map(({ section, items }) => (
        <section key={section} className={styles.section} aria-labelledby={`calc-ex-sec-${section}`}>
          <h3 id={`calc-ex-sec-${section}`} className={styles.sectionTitle}>
            {t(`ex.calc.sec.${section}` as TranslationKey)}
          </h3>
          <div className={section === 'notebook' ? `${styles.grid} ${styles.gridWide}` : styles.grid}>
            {items.map((ex) => (
              <ExampleCard
                key={ex.id}
                ex={ex}
                readout={readouts.get(ex.id)!}
                title={t(ex.titleKey as TranslationKey)}
                desc={t(ex.descKey as TranslationKey)}
                action={t(`ex.calc.open.${ex.workflow}` as TranslationKey)}
                readoutAria={readoutAria}
                sheetAria={sheetAria}
                onSelect={onSelect}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
