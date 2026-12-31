// V3a (R24, R26; D528, D583, D588): the capture builder's "As a regular expression" (folded at first): the regex the
// capture runs as (a steps capture's compiled one, a hand-written one as typed), Explain (lib/logging/page/explain.ts,
// loaded on its first press) as a list of pieces whose source is marked in the regex while pointed at or focused, and
// for steps Edit, which turns them into this regex as a capture of the list (one undo entry; steps cannot be read back
// from a regex). Also the regex field of a hand-written capture and the examples (V5a's catalogue) with their Use.
import { useEffect, useState } from 'react';
import { CAPTURE_EXAMPLES, exampleIdeaKey, exampleTitleKey, type CaptureExample } from '../../lib/logging/page/captureExamples';
import type { ExplainPiece } from '../../lib/logging/page/explain';
import type { TFunc } from '../../lib/ui/i18n';
import ins from '../../styles/PlotterInspector.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import c from '../../styles/SerialCapture.module.css';

type ExplainModule = typeof import('../../lib/logging/page/explain');
let explainMod: Promise<ExplainModule> | null = null;
const loadExplain = (): Promise<ExplainModule> => {
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  explainMod ??= import('../../lib/logging/page/explain') as Promise<ExplainModule>;
  return explainMod;
};

/** The regex with one piece marked. */
function RegexText({ source, mark }: { source: string; mark: ExplainPiece | null }) {
  return (
    <p className={`${c.regex} ${c.mono}`} data-testid="serial-cb-regex">
      {mark ? <>{source.slice(0, mark.start)}<mark>{source.slice(mark.start, mark.end)}</mark>{source.slice(mark.end)}</> : source}
    </p>
  );
}

export function RegexSection({ t, source, onEdit, editing }: {
  t: TFunc;
  /** The regex the capture runs as; '' when it has none yet. */
  source: string;
  /** Steps: turn them into this regex (absent for a hand-written regex). */
  onEdit?: () => void;
  /** Whether the section starts open (a hand-written regex's own Explain). */
  editing?: boolean;
}) {
  const [open, setOpen] = useState(!!editing);
  const [pieces, setPieces] = useState<{ source: string; list: ExplainPiece[]; text: (p: ExplainPiece) => string } | null>(null);
  const [on, setOn] = useState(-1);
  const shown = pieces && pieces.source === source ? pieces : null;
  // Explain follows the regex while it is shown
  useEffect(() => {
    if (!pieces || pieces.source === source) return;
    let live = true;
    void loadExplain().then((m) => {
      if (!live) return;
      try {
        setPieces({ source, list: m.explainRegex(source), text: (p) => m.pieceText(p, t) });
      } catch {
        setPieces(null);
      }
    });
    return () => {
      live = false;
    };
  }, [source, pieces, t]);
  const explain = () => {
    if (shown) {
      setPieces(null);
      return;
    }
    void loadExplain().then((m) => {
      try {
        setPieces({ source, list: m.explainRegex(source), text: (p) => m.pieceText(p, t) });
      } catch {
        setPieces({ source, list: [], text: () => '' });
      }
    });
  };
  const body = (
    <>
      {source !== '' && <RegexText source={source} mark={shown && on >= 0 ? shown.list[on] ?? null : null} />}
      <div className={lg.actions} style={{ padding: 0 }}>
        <button type="button" className={lg.act} disabled={source === ''} aria-pressed={!!shown} onClick={explain} data-testid="serial-cb-explain">{t('serialCapture.b.explain')}</button>
        {onEdit && <button type="button" className={lg.act} disabled={source === ''} onClick={onEdit} data-testid="serial-cb-edit">{t('serialCapture.b.edit')}</button>}
      </div>
      {onEdit && <p className={ins.hint}>{t('serialCapture.b.editNote')}</p>}
      {shown && (
        <ul className={c.pieces} aria-label={t('serialCapture.b.explainTitle')} data-testid="serial-cb-pieces" onMouseLeave={() => setOn(-1)}>
          {shown.list.map((p, i) => (
            <li key={i} className={c.piece} tabIndex={0} data-on={on === i ? '' : undefined} data-key={p.key} style={{ paddingLeft: 4 + p.depth * 14 }}
              onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(-1)} data-testid="serial-cb-piece">
              <span className={c.pieceSrc}>{p.source}</span>
              <span>{shown.text(p)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  if (editing) return body;
  return (
    <section className={ins.section} data-testid="serial-cb-regex-sec">
      <button type="button" className={ins.sectionHead} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="serial-cb-regex-head">
        <span className={ins.chev} aria-hidden="true">›</span>
        {t('serialCapture.b.secRegex')}
      </button>
      {open && <div className={ins.sectionBody}>{body}</div>}
    </section>
  );
}

/** A hand-written regex: its field, why it does not work, and Explain under it. */
export function RegexField({ t, pattern, problem, set }: { t: TFunc; pattern: string; problem: string | null; set: (p: string) => void }) {
  return (
    <>
      <label className={ins.field}>
        <span className={ins.label}>{t('serialCapture.b.regex')}</span>
        <span className={ins.ctrl}><input type="text" value={pattern} spellCheck={false} className={c.mono} onChange={(e) => set(e.target.value)} data-testid="serial-cb-pattern" /></span>
      </label>
      {problem && <p className={c.err} role="alert" data-testid="serial-cb-pattern-err">{problem}</p>}
      <RegexSection t={t} source={pattern} editing />
    </>
  );
}

export function Examples({ t, onUse }: { t: TFunc; onUse: (ex: CaptureExample) => void }) {
  return (
    <>
      <p className={ins.hint}>{t('serialCapture.b.exHint')}</p>
      <ul className={c.examples} data-testid="serial-cb-examples">
        {CAPTURE_EXAMPLES.map((ex) => (
          <li key={ex.id} className={c.example} data-example={ex.id}>
            <span className={c.exHead}>
              {t(exampleTitleKey(ex.id))}
              <button type="button" className={lg.act} onClick={() => onUse(ex)} title={t('serialCapture.b.useTitle')} data-testid="serial-cb-use">{t('serialCapture.b.use')}</button>
            </span>
            <span className={c.small}>{t(exampleIdeaKey(ex.id))}</span>
            <p className={`${c.exSample} ${c.mono}`}>{ex.sample}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
