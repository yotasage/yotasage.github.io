// U2b-2 (P49): the plot's keys, split from ./usePlotView (ux.md §8): R Fit, B and Shift+B zoom Back and Forward, T Zoom
// to tone and Shift+T Zoom to band, and Space held over the plot pans with a drag (the plotter's rule), also when a
// toolbar button has the focus; elsewhere Space is the page's own. Never while typing in a field. U8b (D41): V, H and Z
// pick the Pointer, Pan and Zoom box tools (the plotter's letters; Ctrl+Z stays undo). U8d-2a (D43): A the Arrow tool
// (Text has no key: T is Zoom to tone); Escape back to Pointer is the notes part's (components/Fft/notes/NotesLayer.tsx).
import { useEffect, type RefObject } from 'react';
import { keysOff } from './fftStore';
import type { PlotTool } from './usePlotPointer';

export interface PlotKeyActions {
  fit: () => void;
  back: () => void;
  forward: () => void;
  tone: () => void;
  band: () => void;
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
  useEffect(() => {
    const canvasCursor = () => {
      const c = canvasRef.current;
      if (c) c.dataset.hand = space.current || tool.current === 'pan' ? 'grab' : '';
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || keysOff(e.target) || !ready()) return;
      if (e.key === ' ' || e.code === 'Space') {
        if (!over.current) return;
        e.preventDefault();
        if (!space.current) {
          space.current = true;
          canvasCursor();
        }
        return;
      }
      if (e.repeat) return;
      const a = actions.current;
      const k = e.key.toLowerCase();
      if (k === 'r' && !e.shiftKey) a.fit();
      else if (k === 'b') (e.shiftKey ? a.forward : a.back)();
      else if (k === 't') (e.shiftKey ? a.band : a.tone)();
      else if (!e.shiftKey && (k === 'v' || k === 'h' || k === 'z' || k === 'a')) setTool(k === 'v' ? 'pointer' : k === 'h' ? 'pan' : k === 'z' ? 'zoom' : 'arrow');
      else return;
      e.preventDefault();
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
