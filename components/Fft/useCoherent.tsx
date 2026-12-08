// FFT U1c-2c (P48): Snap to integer cycles and Coherent setup, out of FftTool, with the undo keys and a slider's drag
// as one entry (both blocked while Coherent setup is open). `CoherentOverlay` reads the setup and the signal itself,
// so the page does not re-render on a setting.
import { useCallback, useRef, useState } from 'react';
import type { AnalysisResult, ParsedDataset } from '../../lib/fft/types';
import { selectSetup, selectSignal, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { useSliderGestures, useUndoKeys } from './fftStore';
import { CoherentSetup } from './lazy';

/**
 * Snap (`fft.undo.snap`: N for a whole number of cycles of the found tone) and Coherent setup (BL227): a gesture from
 * opening to Done (one entry) or Cancel (none); each choice is used at once. ux.md §3: Ctrl+Z, Ctrl+Shift+Z and
 * Ctrl+Y on the page, a slider's drag one entry (./fftStore.tsx); `onPointerDownCapture` goes on the shell.
 */
export function useCoherent(store: FftStore, result: AnalysisResult | null, activeDs: ParsedDataset | undefined) {
  const dispatch = store.dispatch;
  const onSnap = useCallback(() => {
    if (!result || !activeDs) return;
    const f0 = result.tone.refinedFreqHz;
    if (!Number.isFinite(f0) || f0 <= 0) return;
    const s = store.getState().history.present.setup;
    const targetCycles = Math.max(1, Math.round((f0 * s.n) / s.fs));
    const idealN = Math.round((targetCycles * s.fs) / f0);
    const n = Math.max(16, Math.min(activeDs.rows - s.start, idealN));
    dispatch({ type: 'setup', patch: { n }, label: { key: 'fft.undo.snap', params: { n } } });
  }, [result, activeDs, store, dispatch]);

  const [coherentOpen, setCoherentOpen] = useState(false);
  const coherentRef = useRef(false);
  const openCoherent = useCallback(() => {
    if (coherentRef.current) return;
    coherentRef.current = true;
    dispatch({ type: 'begin', label: { key: 'fft.undo.coherent' } });
    setCoherentOpen(true);
  }, [dispatch]);
  const applyCoherentN = useCallback(
    (n: number) => dispatch({ type: 'setup', patch: { estimator: 'dft', n, window: 'auto' } }),
    [dispatch],
  );
  const endCoherent = useCallback((how: 'commit' | 'cancel') => {
    coherentRef.current = false;
    dispatch({ type: how });
    setCoherentOpen(false);
  }, [dispatch]);
  const cancelCoherent = useCallback(() => endCoherent('cancel'), [endCoherent]);
  const doneCoherent = useCallback(() => endCoherent('commit'), [endCoherent]);

  useUndoKeys(store, coherentRef);
  const onPointerDownCapture = useSliderGestures(store, coherentRef);
  return { onSnap, coherentOpen, openCoherent, applyCoherentN, cancelCoherent, doneCoherent, onPointerDownCapture };
}

export interface CoherentOverlayProps {
  store: FftStore;
  dataset: ParsedDataset;
  result: AnalysisResult;
  analysing: boolean;
  onApply: (n: number) => void;
  onCancel: () => void;
  onDone: () => void;
}

/** The "Coherent setup…" panel (lazy) with the setup and signal in use. */
export function CoherentOverlay({ store, dataset, result, analysing, onApply, onCancel, onDone }: CoherentOverlayProps) {
  const setup = useFftStore(store, selectSetup);
  const signal = useFftStore(store, selectSignal);
  return (
    <CoherentSetup
      dataset={dataset}
      signal={signal}
      setup={setup}
      result={result}
      analysing={analysing}
      onApply={onApply}
      onCancel={onCancel}
      onDone={onDone}
    />
  );
}
