// U2b-2 (P49): the plot's size, split from ./PlotStage (U1c-1): the canvas box's width and height from a ResizeObserver.
// While a splitter is dragged the shell sets data-dragging and only moves CSS variables: the canvas keeps its picture
// (stretched by CSS) and takes the new size once the drag pauses, so a drag never builds a figure per pixel (the
// plotter's rule).
import { useEffect, useState, type RefObject } from 'react';

export function usePlotSize(wrapRef: RefObject<HTMLDivElement | null>): { width: number; height: number } {
  const [width, setWidth] = useState(760);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    let pause = 0;
    const apply = () => {
      frame = 0;
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      if (w > 240) setWidth(w);
      setHeight(h);
    };
    const ro = new ResizeObserver(() => {
      if (el.closest('[data-dragging]')) {
        window.clearTimeout(pause);
        pause = window.setTimeout(apply, 120);
      } else if (!frame) frame = window.requestAnimationFrame(apply);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.cancelAnimationFrame(frame);
      window.clearTimeout(pause);
    };
  }, [wrapRef]);
  return { width, height };
}
