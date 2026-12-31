// V3a (R24–R27, D503, D584): which capture the builder edits, kept on the page (first load: state and two callbacks,
// types only) so a draft outlives its tab while another tab is shown. `openCapture(id)` opens a capture of the list,
// `openCapture(null)` a new empty one with the examples, a value pick ("Capture this value") a new one suggested from
// it; every opening selects Inspector › Capture. The builder (CaptureBuilder.tsx, loaded on first use) turns an ask into its draft.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ListCapture } from '../../lib/logging/page/captureList';
import type { LinePick } from './host';

export interface CaptureAsk {
  /** A capture of the list, or null: a new one. */
  id: string | null;
  /** "Capture this value": the clicked or selected value and its line. */
  pick?: LinePick;
  /** Counts the openings, so asking for the same capture again starts from the list. */
  n: number;
}

/** The sample line: one of the tool's lines (by number), or a text (pasted, an example's, a line no longer kept). */
export interface CaptureSample {
  text: string;
  line?: number;
  source?: string;
}

export interface CaptureDraft {
  /** The ask it answers. */
  n: number;
  capture: ListCapture;
  /** Not in the list yet: Apply adds it. */
  isNew: boolean;
  /** The capture as the list has it (or as it was made), to tell edits and follow undo. */
  base: string;
  sample: CaptureSample | null;
  /** Edit turned a new capture into a regex: undoing it brings these steps back (D583). */
  prior?: CaptureDraft;
}

export interface CaptureEdit {
  ask: CaptureAsk | null;
  draft: CaptureDraft | null;
  setDraft: (fn: (d: CaptureDraft | null) => CaptureDraft | null) => void;
  openCapture: (id: string | null, pick?: LinePick) => void;
  close: () => void;
}

/** `show` opens the right sidebar on the Capture tab. */
export function useCaptureEdit(show: () => void): CaptureEdit {
  const [ask, setAsk] = useState<CaptureAsk | null>(null);
  const [draft, setDraftState] = useState<CaptureDraft | null>(null);
  const n = useRef(0);
  const openCapture = useCallback((id: string | null, pick?: LinePick) => {
    setAsk({ id, pick, n: ++n.current });
    show();
  }, [show]);
  const close = useCallback(() => {
    setAsk(null);
    setDraftState(null);
  }, []);
  return useMemo(() => ({ ask, draft, setDraft: setDraftState, openCapture, close }), [ask, draft, openCapture, close]);
}
