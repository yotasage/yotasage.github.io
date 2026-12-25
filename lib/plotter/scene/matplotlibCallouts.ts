/**
 * The matplotlib writer's markers with their callouts, text boxes and arrows (BL715, split from matplotlib.ts; the
 * lines they write are unchanged).
 */
import { pyColour, pyStr } from '../escape';
import { analogLane, markerCaption } from './code';
import { markerCallout } from './displayOverlay';
import { type Script, mk, num, pt, rgba, str } from './matplotlibBase';

/** A callout's padding in its font's size: the box is 20 units high. */
const BOX_PAD = 0.476;

export function markers(S: Script): void {
  const f = S.fig;
  if (f.markers.length > 0) S.push('', '# Markers');
  for (const m of f.markers) {
    const lane = analogLane(f, m.subplot);
    if (!lane) continue;
    const ax = S.axOf(lane, m.axis === 'right');
    const col = pyColour(m.color, '#dc2626');
    S.push(`${ax}.plot([${num(m.x)}], [${num(m.y)}], ls="none", marker=${mk(m.shape)}, ms=${pt(11)}, color=${col}, mec=${pyColour(f.theme.bg, '#ffffff')}, mew=${pt(1.5)}, zorder=6)`);
    if (!m.showLabel) continue;
    const cap = markerCaption(f, m);
    const text = m.label ? `${str(cap.label)} + ${str(cap.coords)}` : str(cap.coords);
    // BL329, BL714: the display list's box, as tikz.ts: the text starts the box's padding right of its left edge, or
    // ends as far left of its right edge where the label is flipped to the pin's left.
    const box = markerCallout(f, m);
    if (!box) continue;
    const pad = BOX_PAD * 10.5;
    S.push(`${ax}.annotate(${text}, xy=(${num(m.x)}, ${num(m.y)}), xytext=(${pt(box.right ? box.dx - pad : box.dx + pad)}, ${pt(-(box.dy + 10))}), textcoords="offset points", ha="${box.right ? 'right' : 'left'}", va="center", fontsize=${pt(10.5)}, color=${pyColour(f.theme.fg, '#0f172a')}, bbox=dict(boxstyle="round,pad=${BOX_PAD}", fc=${pyColour(f.theme.legendBg, '#ffffff')}, ec=${col}, lw=${pt(1)}), arrowprops=dict(arrowstyle="-", color=${col}, lw=${pt(1)}${box.dashed ? ', ls=(0, (3, 2))' : ''}), zorder=7)`);
  }
}

export function annotations(S: Script): void {
  const f = S.fig;
  const th = f.theme;
  if (f.annotations.length > 0) S.push('', '# Text boxes and arrows');
  for (const a of f.annotations) {
    const lane = f.subplots.find((s) => s.index === a.subplot) ?? f.subplots[0];
    if (!lane || lane.kind !== 'analog') continue;
    const ax = S.axOf(lane, a.yAxis === 'right');
    const weight = a.fontWeight === 'normal' ? 'normal' : 'semibold';
    if (a.kind === 'textbox') {
      const size = a.fontSize ?? 11.5;
      const pad = a.padding ?? 8;
      const bw = a.borderWidth ?? 1.25;
      const bgOp = a.bgOpacity ?? 0.94;
      const align = a.textAlign === 'center' || a.textAlign === 'right' ? a.textAlign : 'left';
      S.push(
        `${ax}.annotate(${str(a.text || 'Note')}, xy=(${num(a.x)}, ${num(a.y)}), xytext=(${pt(pad)}, 0), textcoords="offset points", ha="left", va="center", multialignment=${pyStr(align)}, fontsize=${pt(size)}, fontweight=${pyStr(weight)}, color=${pyColour(a.color || th.fg, '#0f172a')}, linespacing=1.35, bbox=dict(boxstyle="round,pad=${num(Math.round((pad / size) * 100) / 100)}", fc=${bgOp > 0.01 ? rgba(a.bgColor || th.bg, '#ffffff', bgOp) : '"none"'}, ec=${bw > 0 ? pyColour(a.color || th.legendBorder, '#cbd5e1') : '"none"'}, lw=${pt(bw)}), zorder=8)`
      );
    } else {
      const col = pyColour(a.color || th.fg, '#0f172a');
      const box = a.text ? `, bbox=dict(boxstyle="round,pad=0.3", fc=${pyColour(a.bgColor || th.legendBg, '#ffffff')}, ec=${col}, lw=${pt(1)})` : '';
      S.push(
        `${ax}.annotate(${str(a.text)}, xy=(${num(a.x)}, ${num(a.y)}), xytext=(${num(a.x2 ?? a.x)}, ${num(a.y2 ?? a.y)}), ha="center", va="bottom", fontsize=${pt(a.fontSize ?? 11)}, fontweight=${pyStr(weight)}, color=${col}${box}, arrowprops=dict(arrowstyle="-|>", color=${col}, lw=${pt(1.8)}, mutation_scale=${pt(14)}, shrinkA=0, shrinkB=0), zorder=8)`
      );
    }
  }
}
