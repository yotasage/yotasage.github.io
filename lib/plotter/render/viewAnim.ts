/**
 * The view animation of design.md §8 (D19, U4b): fit, zoom-box release, bookmark jumps and zoom back/forward move the
 * axes from the frame on screen (`a`) to the frame of the new view (`b`) over `--pl-dur`. Each animation frame moves
 * one of the two frames with `movedFrames` (the moved-frame path of a pan, no new core frame per tick) to the domains
 * between them, then the final frame is shown as drawn (crisp). The domains move linearly in each axis's own space
 * (log10 on log axes) with an ease-out.
 */
import type { AxisView, FrameAxes } from './present';

type Lim = [number, number];

/** The view limits the moved-frame path reads (`FigureView`'s shape), naming every analog axis. */
export interface AnimLimits {
  xLim: Lim;
  yLeftLim: Lim | null;
  yRightLim: Lim | null;
  subplotYLimits: Record<number, Lim>;
  subplotYRightLimits: Record<number, Lim>;
}

export interface FrameDomains {
  x: AxisView;
  ys: Array<{ index: number; kind: string; left: AxisView; right: AxisView | null }>;
}

/** Ease-out cubic: fast at first, settling at the end. */
export function easeOut(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return 1 - (1 - u) ** 3;
}

/** True when both frames have the same subplots (index, kind, rectangle within 0.5 px) and the same log axes. */
export function framesMatch(a: FrameAxes, b: FrameAxes): boolean {
  if (a.subplots.length !== b.subplots.length || a.xDomain.log !== b.xDomain.log) return false;
  return a.subplots.every((s, i) => {
    const t = b.subplots[i];
    return (
      s.index === t.index &&
      s.kind === t.kind &&
      Math.abs(s.x - t.x) < 0.5 &&
      Math.abs(s.y - t.y) < 0.5 &&
      Math.abs(s.width - t.width) < 0.5 &&
      Math.abs(s.height - t.height) < 0.5 &&
      s.yLeft.log === t.yLeft.log &&
      !!s.yRight === !!t.yRight &&
      (!s.yRight || !t.yRight || s.yRight.log === t.yRight.log)
    );
  });
}

export function domainsOf(f: FrameAxes): FrameDomains {
  return { x: f.xDomain, ys: f.subplots.map((s) => ({ index: s.index, kind: s.kind, left: s.yLeft, right: s.yRight })) };
}

const lin = (v: number, log: boolean) => (log ? Math.log10(v) : v);
const unlin = (v: number, log: boolean) => (log ? 10 ** v : v);

function lerpAxis(a: AxisView, b: AxisView, t: number): AxisView {
  const log = a.log;
  const lo = lin(a.min, log) + (lin(b.min, log) - lin(a.min, log)) * t;
  const hi = lin(a.max, log) + (lin(b.max, log) - lin(a.max, log)) * t;
  return { min: unlin(lo, log), max: unlin(hi, log), log };
}

/** The domains a fraction `t` of the way from `a` to `b` (frames that `framesMatch`). */
export function lerpDomains(a: FrameDomains, b: FrameDomains, t: number): FrameDomains {
  return {
    x: lerpAxis(a.x, b.x, t),
    ys: a.ys.map((s, i) => {
      const o = b.ys[i];
      return { index: s.index, kind: s.kind, left: lerpAxis(s.left, o.left, t), right: s.right && o.right ? lerpAxis(s.right, o.right, t) : s.right };
    }),
  };
}

/** Limits naming every analog lane's axes (lane 0 by the figure's limits, every lane by the subplot limits, left and right). */
export function limitsOf(d: FrameDomains): AnimLimits {
  const sub: Record<number, Lim> = {};
  const subR: Record<number, Lim> = {};
  let yLeftLim: Lim | null = null;
  let yRightLim: Lim | null = null;
  for (const s of d.ys) {
    if (s.kind !== 'analog') continue;
    sub[s.index] = [s.left.min, s.left.max];
    if (s.right) subR[s.index] = [s.right.min, s.right.max];
    if (s.index === 0) {
      yLeftLim = [s.left.min, s.left.max];
      if (s.right) yRightLim = [s.right.min, s.right.max];
    }
  }
  return { xLim: [d.x.min, d.x.max], yLeftLim, yRightLim, subplotYLimits: sub, subplotYRightLimits: subR };
}

/** Width of an axis in its own space (log10 on log axes). */
const span = (v: AxisView) => Math.abs(lin(v.max, v.log) - lin(v.min, v.log));

/**
 * Which frame to move: the one that shows more (zooming out, the new frame `b`; zooming in, the old frame `a`), so
 * its moved picture fills the plot instead of leaving empty margins. Judged on X and the first analog lane's Y.
 */
export function animSource(a: FrameDomains, b: FrameDomains): 'a' | 'b' {
  let score = Math.log(span(b.x) / span(a.x));
  const ia = a.ys.findIndex((s) => s.kind === 'analog');
  if (ia >= 0 && b.ys[ia]) score += Math.log(span(b.ys[ia].left) / span(a.ys[ia].left));
  return Number.isFinite(score) && score >= 0 ? 'b' : 'a';
}
