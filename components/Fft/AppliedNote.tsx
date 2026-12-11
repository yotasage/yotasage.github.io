// U4c-1 (P2, P18, ux.md §1): a change the tool made on a click (Snap to integer cycles, a check's fix) is said where it
// was clicked, worded as its undo entry ("Snap to integer cycles: N 4096 → 4093"), for as long as that entry is the
// last one; the toolbar's Undo (or Ctrl+Z) takes it back, and the line goes with it. Not a toast: it stays in place.
import { useCallback, useState } from 'react';
import type { HistoryLabel } from '../../lib/fft/state/history';
import { selectUndoLabel } from '../../lib/fft/state/store';
import { useI18n } from '../../lib/ui/i18n';
import { undoText, useFft, useStore } from './fftStore';

/** `mark()` right after a dispatch keeps that entry's label; `shown` is it while it is still the last entry. */
export function useApplied(): { shown: HistoryLabel | null; mark: () => void } {
  const store = useStore();
  const [label, setLabel] = useState<HistoryLabel | null>(null);
  const last = useFft(selectUndoLabel);
  const mark = useCallback(() => setLabel(selectUndoLabel(store.getState())), [store]);
  return { shown: label !== null && last === label ? label : null, mark };
}

export default function AppliedNote({ label, testId, className }: { label: HistoryLabel; testId: string; className?: string }) {
  const { t } = useI18n();
  return (
    <p className={className} role="status" data-testid={testId}>
      {t('fft.fix.applied', { change: undoText(label, t) })}
    </p>
  );
}
