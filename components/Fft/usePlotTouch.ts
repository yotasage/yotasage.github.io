// U5b-1, U8c-2: touch on the plot. Mouse and pen events go to the gestures of ./usePlotView unchanged; touch's own
// gestures (the long press for cursor A, the double tap, the readout's finger) are ./plotTouch, loaded on the first
// touch (U5c §3: off the first load). Until it arrives the view hook has the finger as it is (a pan, a box, a pinch, a
// cursor or a callout drag all work), and this hook notes the latest finger so the part can adopt it (a long press
// still counts from its start); the load is a wait of lib/fft/waits.ts (shown after 150 ms, like every wait).
import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { fftWaits } from '../../lib/fft/waits';
import { DOUBLE_TAP_PX, LONG_PRESS_MS, TAP_MS, TOUCH_SLOP_PX } from '../../lib/plotter/touch';
import type { CursorId } from '../../lib/fft/state/marks';
import type { PlotViewApi } from './usePlotView';
import type { PlotHover } from './usePlotHover';
import type * as PlotTouchModule from './plotTouch';

export type PEvent = ReactPointerEvent<HTMLCanvasElement>;

export interface TouchArgs {
  /** The view hook's canvas handlers (mouse, pen, one finger's tool and two fingers). */
  handlers: PlotViewApi['handlers'];
  /** What the one-finger press does now, and dropping it before it moved. */
  press: PlotViewApi['press'];
  /** A double tap at canvas px: puts a moved callout there back, else Fit (usePlotView `fitAt`). */
  fit: (x: number, y: number) => void;
  /** The view shows cursors (Spectrum, Integrated noise). */
  cursorsOn: () => boolean;
  /** Places a cursor at canvas px with the hover's peak snap (./usePlotCursors `placeAtPx`). */
  place: (which: CursorId, x: number, y: number) => boolean;
  hover: Pick<PlotHover, 'cancelTap'>;
  /** The ring shown when a long press is recognised. */
  cueRef: RefObject<HTMLDivElement | null>;
}

/** The latest finger while ./plotTouch loads: where it went down and is now, when it ended (−1 cancelled), more fingers. */
export interface EarlyTouch {
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  t0: number;
  up: number;
  many: boolean;
}

/** ./plotTouch's handler of touch events (`kind` 0 down, 1 move, 2 up, 3 cancel). */
export interface TouchPart {
  on: (e: PEvent, kind: number) => void;
  dispose: () => void;
}

export interface PlotTouchHandlers {
  onPointerDown: (e: PEvent) => void;
  onPointerMove: (e: PEvent) => void;
  onPointerUp: (e: PEvent) => void;
  onPointerCancel: (e: PEvent) => void;
  onDoubleClick: (e: ReactMouseEvent<HTMLCanvasElement>) => void;
}

export function usePlotTouch(args: TouchArgs): PlotTouchHandlers {
  const a = useRef(args);
  a.current = args;
  const part = useRef<TouchPart | null>(null);
  const early = useRef<EarlyTouch | null>(null);
  const loading = useRef(false);
  const lastType = useRef('mouse');
  useEffect(() => () => part.current?.dispose(), []);

  const load = () => {
    loading.current = true;
    const wait = fftWaits.begin({ kind: 'touch' });
    // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
    (import('./plotTouch') as Promise<typeof PlotTouchModule>)
      .then(
        (m) => {
          part.current = m.plotTouch(a, early.current, [LONG_PRESS_MS, TOUCH_SLOP_PX, TAP_MS, DOUBLE_TAP_PX]);
        },
        () => {
          loading.current = false;
        },
      )
      .finally(() => wait.end());
  };

  /** One canvas event: `kind` 0 down, 1 move, 2 up, 3 cancel. */
  const pass = (e: PEvent, kind: number) => {
    if (e.pointerType === 'touch') {
      if (part.current) return part.current.on(e, kind);
      // The part is not here yet: note the finger (and start the load) for the part to adopt.
      const f = early.current;
      const r = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (!kind && (!f || f.up)) early.current = { id: e.pointerId, x0: x, y0: y, x, y, t0: performance.now(), up: 0, many: false };
      else if (!kind) f!.many = true;
      else if (f?.id === e.pointerId) {
        f.x = x;
        f.y = y;
        if (kind > 1) f.up = kind === 3 ? -1 : performance.now();
      }
      if (!loading.current) load();
    }
    const h = a.current.handlers;
    [h.onPointerDown, h.onPointerMove, h.onPointerUp, h.onPointerCancel][kind](e);
  };

  return {
    onPointerDown: (e) => {
      lastType.current = e.pointerType;
      pass(e, 0);
    },
    onPointerMove: (e) => pass(e, 1),
    onPointerUp: (e) => pass(e, 2),
    onPointerCancel: (e) => pass(e, 3),
    // A double tap is handled at its second touch: the browser's own double click after touches is not used again.
    onDoubleClick: (e) => {
      if (lastType.current !== 'touch') a.current.handlers.onDoubleClick(e);
    },
  };
}
