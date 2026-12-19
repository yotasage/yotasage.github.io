/**
 * V6c: the head of the charts that show one code (Drift, Averaging, Auxiliary), a row above the chart that is its title
 * ("Code ◀ 37 ▶ · the largest run-to-run spread") and the code selector in one (the strip has no room for it at 1280 px):
 * ◀ and ▶ step
 * through the codes that have data for the chart, the field takes a typed code (a code without data is refused with
 * the reason under it), and a button goes back to the chart's own suggestion (Drift: the largest run-to-run spread;
 * Averaging and Auxiliary: mid-scale). Every change sets the page's one pick, so INL and DNL follow. `codeChoice` says
 * which code a chart shows and why; `codeTitle` is the chart's title; `stepCode` is shared with Page Up / Page Down.
 * K11 (BL439): Shift+Page Up / Page Down (and Shift+↑/↓ in the field) step ten codes with data, and two buttons jump to
 * the code of the largest |INL| and the step of the largest |DNL| among the codes the chart has (`jumps`).
 */
import { useEffect, useState } from 'react';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import rs from '../../styles/InlResults.module.css';
import { codeJumps, keyStep, stepCode, type CodeChoice, type CodeJumps } from './export/inputs/choice';

export type { CodeChoice, CodeJumps, CodeWhy } from './export/inputs/choice';
export { codeJumps, keyStep, stepCode };

/** "Code 37 · the largest run-to-run spread" (the screen), or "Code 37" with `plain` (a figure export). */
export function codeTitle(t: TFunc, c: CodeChoice, plain = false): string {
  return plain ? t('inl.pick.code', { c: c.code }) : t('inl.codesel.title', { c: c.code, why: t(`inl.codesel.why.${c.why}`) });
}

/** A typed code: the code, or the reason it is refused. */
export function parseCode(t: TFunc, text: string, codes: readonly number[]): { code: number } | { error: string } {
  const s = text.trim().replace('−', '-');
  const v = /^[+-]?\d+$/.test(s) ? Number(s) : NaN;
  if (!Number.isSafeInteger(v)) return { error: t('inl.codesel.notWhole') };
  const i = stepCode(codes, v - 1, 1);
  return i === v ? { code: v } : { error: t('inl.codesel.noData', { c: v }) };
}

export default function CodeSelector({ choice, onCode, jumps }: { choice: CodeChoice; onCode(code: number): void; jumps?: CodeJumps }) {
  const { t } = useI18n();
  const { code, codes, suggestion, sugWhy } = choice;
  const [text, setText] = useState(String(code));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setText(String(code));
    setError(null);
  }, [code]);
  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 6000);
    return () => window.clearTimeout(id);
  }, [error]);
  const prev = stepCode(codes, code, -1);
  const next = stepCode(codes, code, 1);
  const go = (c: number | null) => {
    setError(null);
    if (c !== null && c !== code) onCode(c);
  };
  const commit = () => {
    if (text.trim() === String(code)) return setError(null);
    const r = parseCode(t, text, codes);
    setText(String(code));
    if ('error' in r) setError(r.error);
    else go(r.code);
  };
  const sugLabel = t(sugWhy === 'spread' ? 'inl.codesel.spread' : sugWhy === 'mid' ? 'inl.codesel.mid' : 'inl.codesel.first');
  const title = codeTitle(t, choice);
  const why = t(`inl.codesel.why.${choice.why}`);
  return (
    <div className={rs.codeHead} role="group" aria-label={t('inl.codesel.group')} data-testid="inl-code-sel" data-code={code} data-why={choice.why} data-title={title}>
      <span className={rs.codeLabel} aria-hidden="true">{t('inl.codesel.code')}</span>
      <button type="button" className={rs.codeStep} onClick={() => go(prev)} disabled={prev === null} aria-label={t('inl.codesel.prev')} title={t('inl.codesel.prev')} data-testid="inl-code-prev">
        {'◀︎'}
      </button>
      <input
        className={rs.codeField}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        value={text}
        aria-label={t('inl.codesel.field')}
        title={t('inl.codesel.field')}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'inl-code-error' : undefined}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setText(String(code));
            setError(null);
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault();
            // ↑ and Page Down go up the codes, as ▶ does; Shift steps ten (BL439).
            go(stepCode(codes, code, e.key === 'ArrowUp' || e.key === 'PageDown' ? 1 : -1, keyStep(e.shiftKey)));
          }
        }}
        data-testid="inl-code-field"
      />
      <button type="button" className={rs.codeStep} onClick={() => go(next)} disabled={next === null} aria-label={t('inl.codesel.next')} title={t('inl.codesel.next')} data-testid="inl-code-next">
        {'▶︎'}
      </button>
      <span className={rs.codeWhy} title={title} data-testid="inl-code-why">· {why}</span>
      <button
        type="button"
        className={rs.codeSuggest}
        onClick={() => go(suggestion)}
        disabled={code === suggestion}
        title={t(sugWhy === 'spread' ? 'inl.codesel.spreadTitle' : 'inl.codesel.midTitle')}
        data-testid={`inl-code-${sugWhy}`}
      >
        {sugLabel}
      </button>
      {jumps && (['inl', 'dnl'] as const).map((k) => {
        const c = jumps[k];
        return (
          <button key={k} type="button" className={rs.codeSuggest} onClick={() => go(c)} disabled={c === null || c === code}
            title={c === null ? t(`inl.codesel.max.${k}None`) : t(`inl.codesel.max.${k}Title`, { c })} data-testid={`inl-code-max${k}`} data-to={c ?? ''}>
            {t(`inl.codesel.max.${k}`)}
          </button>
        );
      })}
      {error && (
        <span id="inl-code-error" className={rs.codeError} role="alert" data-testid="inl-code-error">
          {error}
        </span>
      )}
    </div>
  );
}
