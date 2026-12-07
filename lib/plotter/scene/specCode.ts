/**
 * N7a: the spectrogram in the code exports. TikZ (tikz.ts) draws the kept raster as at most 120 × 72 coloured cells
 * (`specCellFreq`, `specStops`); matplotlib (`spectrogramPy`) computes the same STFT from the samples in the CSV over
 * the view (the same periodic window, segment, hop, mean removed per segment and scaling) at full resolution, with at
 * most 4000 segments (the hop raised beyond, as the plotter raises it past 32 segments per pixel column), and draws it
 * with `pcolormesh` in the same map and colour range, its colour bar where the plotter draws it.
 */

import { pyNum, pyStr } from '../escape';
import { spectrogramColour } from '../specImage';
import type { SpectrogramPalette } from '../specConfig';
import type { SpectrogramResult } from '../spectrogram';
import type { SpecMade } from '../worker/specCache';

/** The map's nine stops as `#rrggbb`. */
export function specStops(palette: SpectrogramPalette): string[] {
  return Array.from({ length: 9 }, (_, i) => spectrogramColour(palette, i / 8));
}

/** The centre frequency of raster rows [r0, r1). */
export function specCellFreq(r: Pick<SpectrogramResult, 'fMin' | 'fMax' | 'rows' | 'yLog'>, r0: number, r1: number): number {
  const edge = (k: number) => (r.yLog ? r.fMin * Math.pow(r.fMax / r.fMin, k / r.rows) : r.fMin + ((r.fMax - r.fMin) * k) / r.rows);
  return r.yLog ? Math.sqrt(edge(r0) * edge(r1)) : (edge(r0) + edge(r1)) / 2;
}

/** The window of N samples in numpy (scipy's periodic `get_window` for the ones numpy has no formula for). */
function windowPy(kind: SpectrogramResult['window']): string {
  const n = 'np.arange(N) / N';
  switch (kind) {
    case 'rectangular':
      return 'np.ones(N)';
    case 'hann':
      return `0.5 - 0.5 * np.cos(2 * np.pi * ${n})`;
    case 'hamming':
      return `0.54 - 0.46 * np.cos(2 * np.pi * ${n})`;
    case 'blackman':
      return `0.42 - 0.5 * np.cos(2 * np.pi * ${n}) + 0.08 * np.cos(4 * np.pi * ${n})`;
    case 'welch':
      return '1 - ((np.arange(N) - N / 2) / (N / 2)) ** 2';
    case 'blackman-harris':
      return '__import__("scipy.signal", fromlist=["get_window"]).get_window("blackmanharris", N)';
    case 'kaiser':
      return '__import__("scipy.signal", fromlist=["get_window"]).get_window(("kaiser", 14), N)';
    case 'chebyshev':
      return '__import__("scipy.signal", fromlist=["get_window"]).get_window(("chebwin", 100), N)';
    case 'gaussian':
      return '__import__("scipy.signal", fromlist=["get_window"]).get_window(("gaussian", 0.4 * N / 2), N)';
    case 'tukey':
      return '__import__("scipy.signal", fromlist=["get_window"]).get_window(("tukey", 0.5), N)';
    default:
      return `__import__("scipy.signal", fromlist=["get_window"]).get_window(${pyStr(kind)}, N)`;
  }
}

/** The script lines that compute and draw the spectrogram of column `y` on axes `ax`, its bar at `bar` (figure units). */
export function spectrogramPy(ax: string, y: string, m: SpecMade, unitLabel: string, bar: { x: number; y: number; w: number; h: number }): string[] {
  const r = m.result;
  const num = (v: number) => pyNum(v, 0);
  const scale = r.scale === 'psd' ? '2 / (fs * (w ** 2).sum())' : '2 / w.sum() ** 2';
  const offset = r.scale === 'dBFS' ? `-10 * np.log10(${r.fullScale !== null ? num(r.fullScale) : 'np.ptp(ys)'} ** 2 / 8)` : '0';
  const cmap = m.palette === 'gray' ? 'gray' : m.palette;
  return [
    `# Spectrogram: the plotter's STFT of the samples in view (${r.window} window of ${r.segment} samples, overlap ${num(1 - r.hop / r.segment)}, mean removed per segment, ${r.scale})`,
    `inside = (x >= X0) & (x <= X1)`,
    `xs, ys = x[inside], np.nan_to_num(${y}[inside])`,
    `fs = (len(xs) - 1) / (xs[-1] - xs[0])`,
    `N, HOP = ${r.segment}, ${r.hop}`,
    `HOP = max(HOP, int(np.ceil((len(ys) - N) / 3999)))`,
    `w = ${windowPy(r.window)}`,
    `segs = np.lib.stride_tricks.sliding_window_view(ys, N)[::HOP]`,
    `segs = segs - segs.mean(axis=1, keepdims=True)`,
    `P = np.abs(np.fft.rfft(segs * w, axis=1)) ** 2 * (${scale})`,
    `P[:, 0] /= 2`,
    `if N % 2 == 0:`,
    `    P[:, -1] /= 2`,
    `db = 10 * np.log10(np.maximum(P, 1e-30)) + ${offset}`,
    `ts = xs[0] + (np.arange(len(segs)) * HOP + (N - 1) / 2) / fs`,
    `fq = np.arange(P.shape[1]) * fs / N`,
    r.yLog ? `keep = fq > 0` : `keep = np.ones_like(fq, dtype=bool)`,
    `mesh = ${ax}.pcolormesh(ts, fq[keep], db[:, keep].T, shading="nearest", cmap=${pyStr(cmap)}, vmin=${num(m.lo)}, vmax=${num(m.hi)}, rasterized=True)`,
    `${ax}.set_xlim(X0, X1)`,
    `cbar = fig.colorbar(mesh, cax=fig.add_axes(place(${num(bar.x)}, ${num(bar.y)}, ${num(bar.w)}, ${num(bar.h)})))`,
    `cbar.set_label(${pyStr(unitLabel)})`,
  ];
}
