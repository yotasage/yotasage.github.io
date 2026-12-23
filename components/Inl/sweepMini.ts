// K24c (out of Overview.tsx): the Sweep's minimap while zoomed (V1a, D29): each lane's whole span and the view's window.
import type { OverviewLayout } from '../../lib/inl/chart/overview';
import type { OverviewLane } from '../../lib/inl/overview';

/** V1a (D29): the minimap's height and the view's share of the span below which it shows. */
export const MINI_H = 28;
export const MINI_ZOOMED = 0.98;

/** K8: where the view's middle is in the span, 0–100 (the minimap slider's value). */
export const miniNow = (v: [number, number] | null, span: [number, number] | null): number =>
  v && span && span[1] > span[0] ? Math.round(Math.max(0, Math.min(100, (100 * ((v[0] + v[1]) / 2 - span[0])) / (span[1] - span[0])))) : 50;

/** V1a: the minimap: each lane's whole-span envelope in its own strip, and the view's window over the plot's width. */
export function drawMinimap(canvas: HTMLCanvasElement, L: OverviewLayout, span: [number, number], view: [number, number], lanes: readonly { lane: OverviewLane | undefined; colour: string }[], ink: { accent: string; line: string }) {
  const w = canvas.clientWidth;
  if (w < 10) return;
  const dpr = window.devicePixelRatio || 1;
  const W = Math.round(w * dpr);
  const H = Math.round(MINI_H * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, MINI_H);
  const sw = span[1] - span[0];
  const xOf = (t: number) => L.plotX + ((t - span[0]) / sw) * L.plotW;
  const n = Math.max(1, lanes.length);
  const lh = (MINI_H - 4) / n;
  lanes.forEach(({ lane, colour }, k) => {
    if (!lane || !(lane.hi >= lane.lo)) return;
    const y0 = 2 + k * lh;
    const yOf = (v: number) => y0 + lh - 1 - ((v - lane.lo) / (lane.hi - lane.lo || 1)) * (lh - 2);
    ctx.fillStyle = colour;
    if (lane.kind === 'envelope') {
      const cw = (lane.toMs - lane.fromMs) / lane.width;
      for (let i = 0; i < lane.width; i++) {
        const a = lane.min[i];
        const b = lane.max[i];
        if (!(b >= a)) continue;
        const x = xOf(lane.fromMs + i * cw);
        const top = yOf(b);
        ctx.fillRect(x, top, Math.max(1, xOf(lane.fromMs + (i + 1) * cw) - x), Math.max(1, yOf(a) - top));
      }
    } else {
      for (let i = 0; i < lane.t.length; i++) ctx.fillRect(xOf(lane.t[i]), yOf(lane.v[i]), 1, 1);
    }
  });
  const a = Math.max(L.plotX, xOf(view[0]));
  const b = Math.min(L.plotX + L.plotW, xOf(view[1]));
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = ink.accent;
  ctx.fillRect(a, 0, Math.max(2, b - a), MINI_H);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ink.accent;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(a + 0.75, 0.75, Math.max(2, b - a) - 1.5, MINI_H - 1.5);
  ctx.strokeStyle = ink.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0.5);
  ctx.lineTo(w, 0.5);
  ctx.stroke();
}
