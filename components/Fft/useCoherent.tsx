// FFT U1c-2c (P48): Snap to integer cycles and Coherent setup, out of FftTool, with the undo keys and a slider's drag
// as one entry (both blocked while Coherent setup is open). `CoherentOverlay` reads the setup and the signal itself,
// so the page does not re-render on a setting.
import { useCallback, useRef, useState } from 'react';
import type { AnalysisResult, ParsedDataset } from '../../lib/fft/types';
import { selectSetup, selectSignal, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import { useSliderGestures } from './fftStore';
import { useKeyActions } from './useFftKeys';
import { CoherentSetup } from './lazy';
import { snapN } from '../../lib/fft/checkFixes';

/**
 * Snap (N for whole cycles of the found tone, lib/fft/checkFixes.ts's snapN; `what` names the entry, the Checks' fix
 * of C1 and C10 passes its own) and Coherent setup (BL227): a gesture from opening to Done (one entry, worded with
 * what it changed on commit, U4c-1) or Cancel (none); each choice is used at once. ux.md §3: Ctrl+Z, Ctrl+Shift+Z and
 * Ctrl+Y on the page (./useFftKeys.ts), a slider's drag one entry (./fftStore.tsx); `onPointerDownCapture` goes on the shell.
 */
export function useCoherent(store: FftStore, result: AnalysisResult | null, activeDs: ParsedDataset | undefined) {
  const dispatch = store.dispatch;
  const onSnap = useCallback((what: string = 'fft.setup.snapCycles'): boolean => {
    if (!result || !activeDs) return false;
    const doc = store.getState().history.present;
    const n = snapN({ result, setup: doc.setup, signal: doc.signal, rows: activeDs.rows });
    if (n === null || n === doc.setup.n) return false;
    // U4c-1 (P2): one entry worded with its change, "Snap to integer cycles: N 4096 → 4093".
    dispatch({ type: 'setup', patch: { n }, label: { key: 'fft.undo.what', params: { what } } });
    return true;
  }, [result, activeDs, store, dispatch]);

  const [coherentOpen, setCoherentOpen] = useState(false);
  const coherentRef = useRef(false);
  const openCoherent = useCallback(() => {
    if (coherentRef.current) return;
    coherentRef.current = true;
    dispatch({ type: 'begin', label: { key: 'fft.undo.what', params: { what: 'fft.undo.coherent' } } });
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

  // X2b-1a: Mod+Z, Mod+Shift+Z and Mod+Y through the page's key router (./useFftKeys.ts), not while Coherent setup is open.
  const undoKey = (type: 'undo' | 'redo') => () => (coherentRef.current ? false : dispatch({ type }));
  useKeyActions({ 'edit.undo': undoKey('undo'), 'edit.redo': undoKey('redo') });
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
