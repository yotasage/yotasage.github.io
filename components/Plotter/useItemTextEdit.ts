/**
 * The open inline edit of a text box, arrow label or marker label (X3b). Only the state is here (in the page's first
 * load); the field and how its end becomes one undo entry are in ItemTextEditor.tsx, loaded on first use.
 */
import { useCallback, useRef, useState } from 'react';
import type { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import type { FigureConfig } from '../../lib/plotter/types';

export interface ItemEdit {
  kind: 'annotation' | 'marker';
  id: string;
  /** Placed just now: its gesture (begun by the tool) runs until this edit ends. */
  isNew: boolean;
}

/** The open inline edit: `open` starts it (false for items without text), `close` ends it once the field applied it. */
export function useItemTextEdit(figure: FigureConfig) {
  const figureRef = useRef(figure);
  figureRef.current = figure;
  const [edit, setEdit] = useState<ItemEdit | null>(null);

  const open = useCallback((item: SelectedCanvasItem, isNew = false): boolean => {
    const f = figureRef.current;
    const kind = item.kind === 'marker' || item.kind === 'annotation' ? item.kind : null;
    // A new item is in the gesture's state but not yet in this render's figure.
    if (!kind || (!isNew && !(kind === 'marker' ? f.markers : f.annotations).some((x) => x.id === item.id))) return false;
    setEdit({ kind, id: item.id, isNew });
    return true;
  }, []);
  const close = useCallback(() => setEdit(null), []);

  return { edit, open, close };
}
