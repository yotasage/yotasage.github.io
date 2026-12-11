// Counts in words (S6c2, D296): "1 line" and "2 lines", "1 linje" and "2 linjer". A message that carries a count of
// lines takes it whole as `{lines}`; a second count in the same message is written as "…: 3", so no verb or noun has
// to agree with it.
import type { TFunc } from '../../lib/ui/i18n';

/** "1 line" or "12,345 lines" in the page's language. */
export function lineCount(t: TFunc, n: number): string {
  return n === 1 ? t('serial.count.line') : t('serial.count.lines', { n: n.toLocaleString() });
}
