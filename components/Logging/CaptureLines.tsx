// V3b (R31, BL626, D592): the wide builder's sample lines, in the Captures view: the tool's last lines the capture
// finds and does not find, up to SHOWN, each with the value it gives or "no value", the sample's line marked; a press
// makes a line the sample, so the steps show where a line that gives nothing goes wrong. Loaded with the builder.
import type { ReactNode } from 'react';
import type { LineValues } from '../../lib/logging/page/captureBuild';
import type { TFunc } from '../../lib/ui/i18n';
import c from '../../styles/CaptureBuilder.module.css';
import type { CaptureLine } from './host';

/** How many lines the wide builder lists. */
const SHOWN = 12;
/** Of them, at least this many (when there are) are lines the capture finds. */
const FOUND = 6;

/**
 * The lines to list, oldest first: the newest SHOWN lines, with the newest FOUND lines the capture finds kept among them
 * (older lines that give nothing make way for them), so a source that prints much else still shows where values come from.
 */
export function shownLines(lines: readonly CaptureLine[], matched: readonly CaptureLine[]): CaptureLine[] {
  const keep = new Set(matched.slice(-FOUND).map((l) => l.n));
  const at = new Set(lines.slice(-SHOWN).map((l) => l.n));
  for (const n of keep) at.add(n);
  const out = lines.filter((l) => at.has(l.n));
  for (let i = 0; out.length > SHOWN && i < out.length; ) {
    if (keep.has(out[i].n)) i++;
    else out.splice(i, 1);
  }
  return out;
}

/** The text with each value's span marked. */
export function marked(text: string, values: LineValues | null, testId = 'serial-cb-mark'): ReactNode[] {
  const spans = [...(values?.spans ?? [])].sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start < at) continue;
    if (s.start > at) out.push(text.slice(at, s.start));
    out.push(<mark key={s.start} className={c.val} title={s.name} data-value={s.name} data-testid={testId}>{text.slice(s.start, s.end)}</mark>);
    at = s.end;
  }
  out.push(text.slice(at));
  return out;
}

/** What a line gives: `31.25 °C`, `temp 21.3 °C · hum 45 %`, or null. */
function inWords(v: LineValues | null): string | null {
  const got = v?.ok ? v.values.filter((x) => x.text !== '') : [];
  if (got.length === 0) return null;
  const one = (x: LineValues['values'][number]) => `${x.text}${x.unit ? ` ${x.unit}` : ''}`;
  return got.length === 1 && v?.values.length === 1 ? one(got[0]) : got.map((x) => `${x.name} ${one(x)}`).join(' · ');
}

export function CaptureLines({ t, rows, given: by, pending, selected, onPick }: {
  t: TFunc;
  rows: readonly CaptureLine[];
  /** What each line's text gives; a line that is not in it gives nothing yet. */
  given: ReadonlyMap<string, LineValues>;
  /** The first answers are on their way: no word yet beside the lines. */
  pending: boolean;
  selected: number | undefined;
  onPick: (n: number) => void;
}) {
  return (
    <ol className={c.lines} aria-label={t('serialCapture.v.lines')} data-testid="serial-cb-lines">
      {rows.map((l) => {
        const v = by.get(l.text) ?? null;
        const g = inWords(v);
        const on = l.n === selected;
        return (
          <li key={l.n}>
            <button type="button" className={c.line} aria-pressed={on} onClick={() => onPick(l.n)} title={t('serialCapture.v.lineTitle')}
              data-testid="serial-cb-line" data-line={l.n} data-ok={g ? '' : undefined} data-selected={on ? '' : undefined}>
              <span className={`${c.lineText} ${c.mono}`}>{marked(l.text, v, 'serial-cb-line-mark')}</span>
              <span className={c.lineValue} data-none={g ? undefined : ''} data-testid="serial-cb-line-value">{g ?? (pending ? '\u00a0' : t('serialCapture.v.noValue'))}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
