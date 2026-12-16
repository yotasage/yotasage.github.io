// U2b-2 (P49): the plot's keys, split from ./usePlotView (ux.md §8): R Fit, B and Shift+B zoom Back and Forward, T Zoom
// to tone and Shift+T Zoom to band, and Space held over the plot pans with a drag (the plotter's rule), also when a
// toolbar button has the focus; elsewhere Space is the page's own. Never while typing in a field. U8b (D41): V, H and Z
// pick the Pointer, Pan and Zoom box tools (the plotter's letters; Ctrl+Z stays undo). U8d-2a (D43): A the Arrow tool
// (Text has no key: T is Zoom to tone); Escape back to Pointer is the notes part's (components/Fft/notes/NotesLayer.tsx).
// X2b-1a: the letters are rows of lib/fft/keys.ts run by the page's router (./useFftKeys.ts); Space stays here.
// X2b-1b: Y fits Y to the X range shown, + and − zoom X about the centre (./usePlotView).
import { useEffect, type RefObject } from 'react';
import { keysOff } from './fftStore';
import { typesInto, type RunKeyId } from '../../lib/fft/keys';
import { useKeyActions, type KeyAction } from './useFftKeys';
import type { PlotTool } from './usePlotPointer';

export interface PlotKeyActions {
  fit: () => void;
  back: () => void;
  forward: () => void;
  tone: () => void;
  band: () => void;
  /** X2b-1b: Y (Fit Y to the X range shown), + and − (zoom X about the centre); false when there was nothing to do. */
  fitY: () => boolean | void;
  zoomIn: () => boolean | void;
  zoomOut: () => boolean | void;
}

export function usePlotKeys(
  actions: RefObject<PlotKeyActions>,
  ready: () => boolean,
  over: RefObject<boolean>,
  space: RefObject<boolean>,
  tool: RefObject<PlotTool>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  setTool: (t: PlotTool) => void,
): void {
  // Each acts once the plot has drawn a scene; before that the key is left alone.
  const acts: Partial<Record<RunKeyId, KeyAction>> = {};
  for (const k of ['fit', 'back', 'forward', 'tone', 'band', 'fitY', 'zoomIn', 'zoomOut'] as const) acts[`view.${k}`] = () => (ready() ? actions.current[k]() : false);
  for (const k of ['pointer', 'pan', 'zoom', 'arrow'] as const) acts[`tool.${k}`] = () => (ready() ? setTool(k) : false);
  useKeyActions(acts);
  useEffect(() => {
    const canvasCursor = () => {
      const c = canvasRef.current;
      if (c) c.dataset.hand = space.current || tool.current === 'pan' ? 'grab' : '';
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || keysOff() || typesInto(e.target) || !ready() || !(e.key === ' ' || e.code === 'Space') || !over.current) return;
      e.preventDefault();
      if (!space.current) {
        space.current = true;
        canvasCursor();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if ((e.key === ' ' || e.code === 'Space') && space.current) {
        space.current = false;
        canvasCursor();
      }
    };
    const onBlur = () => {
      space.current = false;
      canvasCursor();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
    // The refs and `ready` read live values; the listeners are added once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
