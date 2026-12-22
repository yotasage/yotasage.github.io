// check-py.mjs' checks of the stacked figures' scripts (moved here in K27b): the charts as (a) over (b): with one x
// axis every panel at one range and only the bottom one with x tick labels and a label, each letter (and name) at its
// axes' left above it, the axes apart and in order (K19a, BL488). K26b (BL597): the drift-model stacks' six axes (three
// parts of o over g) in order, each part's title "(a) A − B" over its first, each part on its own clock. K27b (BL593):
// the legend in the panel and at the place the drawn figure has it, or above the panels where that has it (`moved`
// counts the scripts whose own layout covers something there and that took the next free place).

/** Checks case `k`'s stack in the script's JSON `J`; `cmu` writes a text as the CMU page does. */
export function checkStack(k, J, cmu, ok, tally) {
  const ps = k.spec.panels;
  const shared = ps.slice(1).every((p) => p.xFrom === ps[0].id);
  // The thesis page's cmr10 writes its titles' minus as mathtext (python.ts `cmuText`).
  const asTitle = (t) => (k.setup.pubFont === 'cmu' ? cmu(t ?? '') : (t ?? ''));
  const letters = ps.map((p) => asTitle(p.title));
  const inOrder = J.axes.every((a, i) => i === 0 || J.axes[i - 1].box[1] >= a.box[3] - 0.5);
  ok(J.axes.length === ps.length && inOrder, `${k.name}: ${J.axes.length} axes in order (${J.axes.map((a) => a.box.join(',')).join(' / ')})`);
  ok(J.axes.map((a) => a.title).join('|') === letters.join('|'), `${k.name}: titles ${J.axes.map((a) => a.title).join('|')}, expected ${letters.join('|')}`);
  const last = J.axes[J.axes.length - 1];
  if (k.look.golden === 'model-pn') {
    const parts = k.input.parts.length;
    ok(parts === 3 && J.axes.length === 6 && [0, 2, 4].every((i) => J.axes[i].title === letters[i] && letters[i].endsWith(asTitle(k.input.parts[i / 2].name))), `${k.name}: three parts named ${J.axes.filter((a) => a.title).map((a) => a.title).join(', ')}`);
    ok(JSON.stringify(J.axes[2].xlim) !== JSON.stringify(J.axes[0].xlim) && J.axes[1].xlim.join() === J.axes[0].xlim.join(), `${k.name}: P on its own clock ${J.axes[2].xlim} against ${J.axes[0].xlim}; g with its o`);
    tally.pnStacks = (tally.pnStacks ?? 0) + 1;
  } else if (shared) {
    const up = J.axes.slice(0, -1);
    ok(up.every((a) => JSON.stringify(a.xlim) === JSON.stringify(last.xlim) && a.ticks[0].length === 0 && !a.xlabel) && !!last.xlabel && last.ticks[0].length >= 3, `${k.name}: shared x ${J.axes.map((a) => a.xlim).join(' / ')}, x labels ${J.axes.map((a) => `${a.ticks[0].length} "${a.xlabel}"`).join(', ')}`);
  } else ok(J.axes[0].ticks[0].length >= 3 && !!J.axes[0].xlabel || !!ps[1].xFrom, `${k.name}: apart, the top axes keeps its x labels`);
  tally.stacks = (tally.stacks ?? 0) + 1;

  const spot = k.extra?.spot;
  const lg = k.spec.legend;
  if (!spot || !lg || !J.legend) return;
  const [x0, y0, x1, y1] = J.legend.box;
  if (lg.places) {
    if (spot === 'above') ok(y0 >= J.axes[0].box[3] - 1, `${k.name}: the legend above the panels, as drawn (${J.legend.box} over ${J.axes[0].box})`);
    else {
      const b = J.axes[ps.findIndex((p) => p.id === spot.panel)].box;
      const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
      const at = `${cy > (b[1] + b[3]) / 2 ? 'upper' : 'lower'} ${cx > (b[0] + b[2]) / 2 ? 'right' : 'left'}`;
      const there = cx > b[0] && cx < b[2] && cy > b[1] && cy < b[3] && at === spot.loc;
      if (!there) (tally.spotMoved ??= []).push(`${k.name} (drawn ${spot.panel} ${spot.loc})`);
    }
    tally.spots = (tally.spots ?? 0) + 1;
  }
}

export function reportStack(tally) {
  console.log(`  K19a: ${tally.stacks ?? 0} stacked figures checked: axes in order, letters, the shared x axis; K26b: ${tally.pnStacks ?? 0} of them the pair's drift model with P and N (six axes, named parts, own clocks)`);
  console.log(`  K27b (BL593): ${tally.spots ?? 0} automatic stack legends, ${(tally.spots ?? 0) - (tally.spotMoved ?? []).length} where the drawn figure has them${tally.spotMoved ? `; the next free place in ${tally.spotMoved.join(', ')}` : ''}`);
}
