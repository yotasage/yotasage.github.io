/**
 * The TikZ writer's cursors, markers with their callouts, text boxes, arrows and the legend (BL235, split from tikz.ts;
 * the lines they write are unchanged).
 */
import { texText } from '../escape';
import { analogLane, cursorBadges, deltaYReadout, hCursors, markerCaption, shownVCursors, timeLanes } from './code';
import { markerCallout } from './displayOverlay';
import type { SceneLegend, SceneSubplot } from './figure';
import { DASH, type Doc, L, MARK, font, fontOf, inDom, lines, plot, tn, yDom } from './tikzBase';

/** Cursors, markers and annotations of one lane, drawn in its axis (`right`: the right axis's own items). */
export function overlay(D: Doc, s: SceneSubplot, right: boolean): void {
  const f = D.fig;
  const th = f.theme;
  const xd = f.x.domain;
  const yd = yDom(s, right);
  const pill = (c: string) => `fill=${c}, text=white, rounded corners=${L(4)}, inner sep=${L(3)}, ${font(10, true)}\\ttfamily`;
  const lanes = timeLanes(f);
  if (!right && lanes.includes(s)) {
    // A digital lane's Y runs downwards, so its top is its minimum.
    const topY = s.kind === 'digital' ? yd.min : yd.max;
    const botY = s.kind === 'digital' ? yd.max : yd.min;
    for (const c of shownVCursors(f)) {
      const col = D.c(c.color, '#dc2626');
      D.push(`\\draw[${col}, line width=${L(1.5)}, dash pattern=on ${L(5)} off ${L(3)}] (axis cs:${tn(c.value)},${tn(yd.min)}) -- (axis cs:${tn(c.value)},${tn(yd.max)});`);
      if (s === lanes[0]) D.push(`\\node[anchor=south, ${pill(col)}] at (axis cs:${tn(c.value)},${tn(topY)}) {${texText(c.label || c.id.toUpperCase())}};`);
    }
    if (s === (lanes.find((l) => l.xAxis) ?? lanes[lanes.length - 1])) {
      for (const b of cursorBadges(f)) D.push(`\\node[anchor=north, ${pill(D.c(b.cursor.color, '#dc2626'))}] at (axis cs:${tn(b.cursor.value)},${tn(botY)}) [yshift=${L(-3)}] {${texText(b.text)}};`);
    }
  }
  if (s === analogLane(f, null)) {
    for (const c of shownVCursors(f)) {
      if (!c.sample || (c.sample.axis === 'right') !== right || !inDom(yd, c.sample.y)) continue;
      D.push(`\\draw[${D.c(c.color, '#dc2626')}, line width=${L(1.5)}] (axis cs:${tn(c.value)},${tn(c.sample.y)}) circle[radius=${L(4.5)}];`);
    }
  }
  for (const h of hCursors(f)) {
    if (h.lane !== s || (h.cursor.axis === 'right') !== right) continue;
    const col = D.c(h.cursor.color, '#d97706');
    D.push(
      `\\draw[${col}, line width=${L(1.4)}, dash pattern=on ${L(5)} off ${L(3)}] (axis cs:${tn(xd.min)},${tn(h.cursor.value)}) -- (axis cs:${tn(xd.max)},${tn(h.cursor.value)});`,
      `\\node[anchor=east, ${pill(col)}] at (axis cs:${tn(xd.max)},${tn(h.cursor.value)}) [xshift=${L(-4)}] {${texText(h.text)}};`
    );
  }
  const dy = !right ? deltaYReadout(f) : null;
  if (dy && dy.lane === s && hCursors(f).length > 0) {
    D.push(`\\node[anchor=south east, fill=${D.c(th.legendBg, '#ffffff')}, draw=${D.c(th.legendBorder, '#cbd5e1')}, rounded corners=${L(4)}, text=${D.c(th.fg, '#0f172a')}, ${font(10)}\\ttfamily] at (rel axis cs:1,0) [xshift=${L(-8)}, yshift=${L(6)}] {${texText(dy.text)}};`);
  }
  f.markers.forEach((m, i) => {
    if (analogLane(f, m.subplot) !== s || (m.axis === 'right') !== right || !inDom(xd, m.x) || !inDom(yd, m.y)) return;
    const col = D.c(m.color, '#dc2626');
    D.push(plot(['only marks', `mark=${MARK[m.shape] ?? 'diamond*'}`, `mark size=${L(5.5)}`, `mark options={solid, fill=${col}, draw=${D.c(th.bg, '#ffffff')}, line width=${L(1.5)}}`], `(${tn(m.x)},${tn(m.y)})`));
    if (!m.showLabel) return;
    const cap = markerCaption(f, m);
    // BL329, BL714: the box as the display list places it (displayOverlay.ts `markerCallout`): 20 units high, its top
    // left corner at the offsets from the pin (10 right and 26 up when they are not set), or its top right corner
    // 10 left of the pin where a label never moved has no room on the right; the text 6 units in.
    const box = markerCallout(f, m);
    if (!box) return;
    D.push(
      `\\node[anchor=north ${box.right ? 'east' : 'west'}, inner xsep=${L(6)}, inner ysep=0pt, minimum height=${L(20)}, fill=${D.c(th.legendBg, '#ffffff')}, draw=${col}, rounded corners=${L(4)}, text=${D.c(th.fg, '#0f172a')}, ${font(10.5)}] (mk${i}) at (axis cs:${tn(m.x)},${tn(m.y)}) [xshift=${L(box.dx)}, yshift=${L(-box.dy)}] {${texText(cap.label)}${texText(cap.coords)}};`,
      `\\draw[${col}, line width=${L(1)}${box.dashed ? `, dash pattern=on ${L(3)} off ${L(2)}` : ''}] (axis cs:${tn(m.x)},${tn(m.y)}) -- (mk${i});`
    );
  });
  for (const a of f.annotations) {
    const lane = f.subplots.find((x) => x.index === a.subplot) ?? f.subplots[0];
    if (lane !== s || lane.kind !== 'analog' || (a.yAxis === 'right' && !!s.yRight) !== right || !inDom(xd, a.x) || !inDom(yd, a.y)) continue;
    const bold = a.fontWeight !== 'normal';
    if (a.kind === 'textbox') {
      const pad = a.padding ?? 8;
      const bw = a.borderWidth ?? 1.25;
      const op = a.bgOpacity ?? 0.94;
      const align = a.textAlign === 'center' || a.textAlign === 'right' ? a.textAlign : 'left';
      const fillOpt = op > 0.01 ? `fill=${D.c(a.bgColor || th.bg, '#ffffff')}, fill opacity=${tn(Math.min(1, op) * D.alpha(a.bgColor || th.bg))}, text opacity=1` : '';
      const drawOpt = bw > 0 ? `draw=${D.c(a.color || th.legendBorder, '#cbd5e1')}, line width=${L(bw)}` : '';
      D.push(`\\node[${[`anchor=west`, `align=${align}`, fillOpt, drawOpt, `rounded corners=${L(4)}`, `inner sep=${L(pad)}`, `text=${D.c(a.color || th.fg, '#0f172a')}`, font(a.fontSize ?? 11.5, bold)].filter(Boolean).join(', ')}] at (axis cs:${tn(a.x)},${tn(a.y)}) {${lines(a.text || 'Note')}};`);
    } else {
      const col = D.c(a.color || th.fg, '#0f172a');
      const x2 = a.x2 ?? a.x;
      const y2 = a.y2 ?? a.y;
      if (!inDom(xd, x2) || !inDom(yd, y2)) continue;
      D.push(`\\draw[-{Stealth[length=${L(10)}, width=${L(11.5)}]}, ${col}, line width=${L(1.8)}] (axis cs:${tn(x2)},${tn(y2)}) -- (axis cs:${tn(a.x)},${tn(a.y)});`);
      if (a.text) D.push(`\\node[anchor=south, align=center, fill=${D.c(a.bgColor || th.legendBg, '#ffffff')}, draw=${col}, rounded corners=${L(4)}, text=${col}, ${font(a.fontSize ?? 11, bold)}] at (axis cs:${tn(x2)},${tn(y2)}) [yshift=${L(4)}] {${lines(a.text)}};`);
    }
  }
}

/** The legend's entries as legend images of the lane's axis, placed where the plot has the legend. */
export function legendOpts(D: Doc, s: SceneSubplot, lg: SceneLegend): string[] {
  if (lg.entries.length === 0) return [];
  const th = D.fig.theme;
  const ax = (lg.box.x - s.x) / s.width;
  const ay = 1 - (lg.box.y - s.y) / s.height;
  return [
    `legend style={at={(${tn(ax)},${tn(ay)})}, anchor=north west, fill=${D.c(th.legendBg, '#ffffff')}, draw=${D.c(th.legendBorder, '#cbd5e1')}, text=${D.c(th.fg, '#0f172a')}, ${fontOf(lg.font)}, rounded corners=${L(4)}${lg.box.outsideTop ? ', legend columns=-1' : ''}}`,
    'legend cell align=left',
  ];
}

export function legendEntries(D: Doc, lg: SceneLegend): void {
  for (const e of lg.entries) {
    const c = D.c(e.color, '#2563eb');
    const img = lg.scatter ? `only marks, mark=${MARK[e.marker] ?? '*'}, color=${c}` : `draw=${c}, line width=${L(2.2)}${DASH[e.lineStyle] ? `, ${DASH[e.lineStyle]}` : ''}${e.marker !== 'none' ? `, mark=${MARK[e.marker] ?? '*'}, mark options={solid}` : ''}`;
    D.push(`\\addlegendimage{${img}}`, `\\addlegendentry{${texText(e.label)}}`);
  }
}
