/**
 * Which lane each visible trace is drawn in (the grouping `computePlotLayout` lays out), framework-free and without
 * samples, so the page's dock can name a trace's lane as the plot draws it (N3, linked cursors). Keys are the traces'
 * `subplot` settings (or the digital and analog lanes of the Digital layout); the lanes are drawn in key order.
 */
import type { FigureConfig, TraceInfo } from './types';

export function laneGroups<T extends Pick<TraceInfo, 'config' | 'kind'>>(visible: ReadonlyArray<T>, figure: FigureConfig): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  const special = figure.mode === 'histogram' || figure.mode === 'eye' || figure.mode === 'xy' || figure.mode === 'spectrogram';
  if (figure.mode === 'digital') {
    const digital = visible.filter((t) => t.kind === 'digital');
    const analog = visible.filter((t) => t.kind === 'analog');
    if (digital.length > 0) groups.set(0, digital);
    if (analog.length > 0) groups.set(digital.length > 0 ? 1 : 0, analog);
  } else if (figure.subplotMode === 'stacked' && !special) {
    for (const tr of visible) {
      const list = groups.get(tr.config.subplot);
      if (list) list.push(tr);
      else groups.set(tr.config.subplot, [tr]);
    }
    // Every trace in one lane while stacked: each trace gets its own lane (up to four).
    if (groups.size <= 1 && visible.length > 1) {
      groups.clear();
      visible.forEach((tr, i) => {
        const slot = Math.min(3, i);
        const list = groups.get(slot);
        if (list) list.push(tr);
        else groups.set(slot, [tr]);
      });
    }
  } else {
    groups.set(0, [...visible]);
  }
  return groups;
}

/** The lanes in drawing order (index = the layout's subplot index), each with its traces. */
export function orderedLanes<T extends Pick<TraceInfo, 'config' | 'kind'>>(visible: ReadonlyArray<T>, figure: FigureConfig): T[][] {
  const g = laneGroups(visible, figure);
  return Array.from(g.keys())
    .sort((a, b) => a - b)
    .map((k) => g.get(k) ?? []);
}
