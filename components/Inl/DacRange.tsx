/**
 * K28 (BL715): the codes a DAC chart shows, typed (CodeRange.tsx), on the charts drawn against the code; nothing on the
 * others. The value axes fit the codes shown once the chart has drawn them: both are one step of its zoom, so Back takes
 * the range away at once. In the part `more` (MoreChart.tsx).
 */
import { useMemo } from 'react';
import { codeSpan, codesInView, codesX, fitYs, typesCodes } from '../../lib/inl/chart/codeRange';
import { fitAll, chartKey } from '../../lib/inl/plot/view';
import { viewDomain } from '../../lib/inl/plot/frame';
import CodeRange from './CodeRange';
import { activeChart, changeView, getViews, useChartView } from './plotViews';
import type { ResultSource } from './resultSources';

/** Frames to wait for the chart to draw the codes asked for (it draws in the next one or two). */
const FRAMES = 30;

function show(key: string, a: number, b: number) {
  const next = codesX(a, b);
  const gesture = { tag: `codes:${a}-${b}`, at: performance.now() };
  changeView(key, next, gesture);
  const asked = getViews()[key];
  const fit = (left: number) => {
    // Another change since, or another chart shown: what the visitor did last stays.
    if (getViews()[key] !== asked) return;
    const chart = activeChart();
    const { panels, items } = chart?.key === key ? chart.drawn() : { panels: [], items: [] };
    const main = panels.find((p) => p.id === 'main');
    const x = viewDomain(next, 'main', 'x')!;
    if (main && main.x0 === x[0] && main.x1 === x[1]) changeView(key, fitYs(next, panels, items), gesture);
    else if (left > 0) requestAnimationFrame(() => fit(left - 1));
  };
  requestAnimationFrame(() => fit(FRAMES));
}

export default function DacRange({ kind, source, sources }: { kind: string; source: ResultSource; sources: readonly ResultSource[] }) {
  const key = chartKey(kind, source.id);
  const view = useChartView(key);
  // Logs draws every source's codes, the DNL the code each step goes to.
  const all = useMemo(() => {
    if (!typesCodes(kind)) return null;
    const table = source.table;
    return codeSpan(kind === 'logs' ? sources.map((q) => q.table.levels.map((l) => l.code)) : [kind === 'dnl' ? table.steps.map((q) => q.code) : table.levels.map((l) => l.code)]);
  }, [kind, source, sources]);
  if (!all) return null;
  return <CodeRange all={all} shown={codesInView(view, all)} onCodes={(a, b) => (a === all[0] && b === all[1] ? changeView(key, fitAll()) : show(key, a, b))} testId="inl-code-range" />;
}
