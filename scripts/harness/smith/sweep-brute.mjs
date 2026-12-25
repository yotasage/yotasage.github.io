// The brute force of the sweep checks (check-sweep.mjs; BL704, docs/smith-chart/notes-BL704.md): the band's figures
// of lib/smith/sweep.ts (`bandFigures`) against 10⁶ points of the band, swept by network.ts's `sweep`, with every
// edge bisected here. What can be known only to the rounding of |Γ|² is measured, not allowed for by a wider tolerance
// on everything: an edge to the noise over the slope there (edgeTol), a shallow minimum as a stretch (againstBrute).

import * as importedSweep from '../../../lib/smith/sweep.ts';
import * as importedNetwork from '../../../lib/smith/network.ts';

const S = importedSweep.default ?? importedSweep;
const N = importedNetwork.default ?? importedNetwork;
const { bandFrequencies, sweepCircuit, Trace, runSweep, bandFigures, mag2At } = S;
const { inputGamma, sweep } = N;
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);

// The brute force: 10⁶ points of the band (32 MB, made once).
const NB = 1_000_000;
let bf = null, bg = null, bm = null;
const g2 = new Float64Array(2);
const m2 = (sc, f) => { inputGamma(g2, 0, sc.parts, sc.count, sc.loadR, sc.loadX, sc.z0, f, sc.f0); return g2[0] * g2[0] + g2[1] * g2[1]; };
// The harness's own bisection, to the last bit.
const bisect = (sc, a, b, level, aBelow) => {
  for (let i = 0; i < 200; i++) { const m = 0.5 * (a + b); if (m <= a || m >= b) break; if ((m2(sc, m) < level) === aBelow) a = m; else b = m; }
  return 0.5 * (a + b);
};
/** The lowest (sign −1) or highest (1) |Γ|² between a and b, narrowed by thirds: [f, |Γ|²]. */
export const thirds = (sc, a, b, sign) => {
  for (let i = 0; i < 60; i++) { const u = a + (b - a) / 3, v = b - (b - a) / 3; if (sign * m2(sc, u) >= sign * m2(sc, v)) b = v; else a = u; }
  const f = 0.5 * (a + b);
  return [f, m2(sc, f)];
};
/**
 * The rounding noise of the computed |Γ|² at f: its largest second difference over 17 frequencies 1e-11·f apart, a
 * stretch over which the function itself is straight (measured on the circuits of BL704: 0.3e-15 to 1.7e-15, the same
 * for spacings from 1e-13 to 1e-8).
 */
const noiseAt = (sc, f) => {
  let d = 0, p = m2(sc, f * (1 - 8e-11)), q = m2(sc, f * (1 - 7e-11));
  for (let k = -6; k <= 8; k++) { const r = m2(sc, f * (1 + k * 1e-11)); d = Math.max(d, Math.abs(p - 2 * q + r)); p = q; q = r; }
  return d;
};
/**
 * How well an edge at f can be known, relative: an edge is where |Γ|² crosses a level, so it is placed only to the
 * noise of |Γ|² over its slope there. Where the trace crosses steeply that is far below the 1e-9 asked of every edge;
 * where it runs almost level through the threshold (|Γ| within 1e-8 of 1 from one end of the band to the other: seed 6,
 * circuit 82, whose two bisections ended 9e-9 apart) it is what separates two correct answers. Never wider than `cap`,
 * the brute force's own step: past that the brute force would itself see the level crossed more than once.
 */
const edgeTol = (sc, f, cap) => {
  const h = 1e-7, slope = Math.abs(m2(sc, f * (1 + h)) - m2(sc, f * (1 - h))) / (2 * h);
  return slope > 0 ? Math.min(cap, 1e-9 + (4 * noiseAt(sc, f)) / slope) : cap;
};

/**
 * The comparison for one pass: `againstBrute` counts its checks with `ok` and adds to `tally`.
 */
export function bruteForce(ok) {
  if (!bf) { bf = new Float64Array(NB); bg = new Float64Array(2 * NB); bm = new Float64Array(NB); }
  const bruteTrace = new Trace();
  const tally = { intervals: 0, edges: 0, finer: 0, worstEdge: 0, wideEdges: 0, widestEdge: 0, qs: 0, worstHalf: 0, flat: 0, widestFlat: 0, either: 0, figTime: 0 };
  /**
   * The figures of one circuit over one band against the brute force. `f0` is the frequency the figures are about
   * (the circuit's own but in the cases of BL704), `threshold(lo, hi)` the |Γ| limit given the band's best and worst.
   */
  function againstBrute(name, c, band, f0, threshold) {
    const sc = sweepCircuit(c), trace = bruteTrace;
    runSweep(trace, band, sc);
    bandFrequencies(bf, band.start, band.stop, NB, band.log);
    sweep(bg, bf, NB, sc.parts, sc.count, sc.loadR, sc.loadX, sc.z0, sc.f0);
    let iMax = 0, iMin = 0;
    for (let i = 0; i < NB; i++) {
      bm[i] = bg[2 * i] * bg[2 * i] + bg[2 * i + 1] * bg[2 * i + 1];
      if (bm[i] > bm[iMax]) iMax = i;
      if (bm[i] < bm[iMin]) iMin = i;
    }
    const thr = threshold(Math.sqrt(bm[iMin]), Math.sqrt(bm[iMax]));
    const tf = performance.now();
    const fig = bandFigures(trace, sc, thr, f0);
    tally.figTime += performance.now() - tf;
    const inBand = f0 >= band.start && f0 <= band.stop;
    /** The brute force's sample nearest f. */
    const index = (f) => Math.min(NB - 1, Math.max(0, Math.round(band.log ? Math.log(f / band.start) / Math.log(band.stop / band.start) * (NB - 1) : (f - band.start) / (band.stop - band.start) * (NB - 1))));
    const step = (f) => (band.log ? f * Math.log(band.stop / band.start) / (NB - 1) : (band.stop - band.start) / (NB - 1));
    // Resolution of the brute force around a frequency: the largest change of |Γ|² over two samples either side.
    const res = (f) => {
      const i = index(f);
      let d = 0;
      for (let k = Math.max(1, i - 2); k <= Math.min(NB - 1, i + 2); k++) d = Math.max(d, Math.abs(bm[k] - bm[k - 1]));
      return d;
    };
    const W = fig.worst.mag ** 2, B = fig.best.mag ** 2;
    ok(W >= bm[iMax] - 1e-14 && W - bm[iMax] <= res(fig.worst.f) + 1e-14, `${name}: worst |Γ|² ${W} vs brute force ${bm[iMax]}`);
    ok(B <= bm[iMin] + 1e-14 && bm[iMin] - B <= res(fig.best.f) + 1e-14, `${name}: best |Γ|² ${B} vs brute force ${bm[iMin]}`);
    ok(Math.abs(mag2At(sc, fig.worst.f) - W) <= 1e-15 && fig.worst.f >= band.start && fig.worst.f <= band.stop, `${name}: the worst point is in the band and evaluated`);
    const wm = fig.worst.mag, wv = wm >= 1 ? Infinity : (1 + wm) / (1 - wm);
    ok((fig.maxVswr === wv || rel(fig.maxVswr, wv) < 1e-12) && Math.abs(fig.worstRL + 20 * Math.log10(wm)) <= 1e-12 * Math.max(1, fig.worstRL), `${name}: VSWR ${fig.maxVswr} and return loss ${fig.worstRL} of the worst ${wm}`);

    // Intervals below thr from the brute force, edges bisected here, each with how well it can be known (edgeTol).
    const level = thr * thr, brute = [];
    const tolAt = (f) => edgeTol(sc, f, step(f) / f);
    let below = bm[0] < level, from = band.start, openLo = below, fromTol = 0;
    for (let i = 1; i < NB; i++) {
      const b = bm[i] < level;
      if (b !== below) {
        const e = bisect(sc, bf[i - 1], bf[i], level, below);
        if (b) { from = e; fromTol = tolAt(e); openLo = false; } else brute.push({ lo: from, hi: e, openLo, openHi: false, tLo: fromTol, tHi: tolAt(e) });
        below = b;
      }
    }
    if (below) brute.push({ lo: from, hi: band.stop, openLo, openHi: true, tLo: fromTol, tHi: 0 });
    const same = (a, b) => rel(a.lo, b.lo) <= b.tLo && rel(a.hi, b.hi) <= b.tHi && a.openLo === b.openLo && a.openHi === b.openHi;
    let missing = 0, extra = 0;
    for (const b of brute) {
      const o = fig.intervals.find((x) => same(x, b));
      if (!o) missing++;
      else tally.worstEdge = Math.max(tally.worstEdge, rel(o.lo, b.lo), rel(o.hi, b.hi));
      for (const t of [b.tLo, b.tHi]) if (t > 2e-9) { tally.wideEdges++; tally.widestEdge = Math.max(tally.widestEdge, t); }
    }
    for (const o of fig.intervals) {
      if (brute.some((b) => same(o, b))) continue;
      // Narrower than the brute force's step: it can only see it by luck.
      if (o.hi - o.lo < 2 * step(o.hi)) tally.finer++; else extra++;
    }
    tally.intervals += brute.length;
    tally.edges += 2 * brute.length;
    ok(missing === 0 && extra === 0, `${name}: intervals below ${thr}: ${missing} of ${brute.length} missed, ${extra} not in the brute force: ${JSON.stringify(fig.intervals)} vs ${JSON.stringify(brute)}`);
    let asc = true;
    for (let k = 0; k < fig.intervals.length; k++) {
      const iv = fig.intervals[k];
      if (!(iv.lo < iv.hi) || (k > 0 && !(fig.intervals[k - 1].hi < iv.lo))) asc = false;
    }
    ok(asc, `${name}: intervals ascending and apart`);

    // The interval around f0 (its edges as above) and its fractional bandwidth, which is those edges over f0.
    const b0 = inBand ? brute.find((b) => b.lo <= f0 && f0 <= b.hi) ?? null : null;
    ok((b0 === null) === (fig.atF0 === null) && (!b0 || (same(fig.atF0, b0) && rel(fig.fractional, (fig.atF0.hi - fig.atF0.lo) / f0) <= 1e-12)),
      `${name}: the interval around f0 ${JSON.stringify(fig.atF0)}, fractional ${fig.fractional}, vs ${JSON.stringify(b0)}`);

    // Loaded Q: the minimum of |Γ|² downhill of f0 on the brute force's samples (the band's lowest sample when f0 is
    // outside the band). Two things make that minimum less than a point, and both are measured here, not allowed for
    // by a wider tolerance on everything:
    // - Near a shallow minimum |Γ|² changes by less than its own rounding noise from sample to sample, so a walk that
    //   stops at the first rise stops on noise, short of the minimum (seed 2, circuits 132 and 184: |Γ| above 0.9999,
    //   the walk stopped 2e-4 of f early, 9e-14 above the minimum the tool had found). The walk therefore goes on
    //   while a sample is within `noise` of the lowest so far, and every frequency whose |Γ|² is within the noise of
    //   the minimum is as good an answer: the minimum is the stretch `lo…hi`, not a point.
    // - f0 within the noise or a brute-force step of a top of |Γ|²: both ways down are then right (counted: either).
    let noise = 0, m0 = NaN;
    const s0 = Math.min(NB - 2, Math.max(0, index(f0)));
    let s = s0; while (s < NB - 2 && bf[s + 1] <= f0) s++; while (s > 0 && bf[s] > f0) s--;
    /** The lowest samples reached from f0: one each way that goes down by more than the noise, else the lowest of all (−1: f0's own step). */
    const walk = () => {
      const side = (dir) => {
        let low = m0, at = -1;
        for (let i = dir < 0 ? s : s + 1; i >= 0 && i < NB; i += dir) {
          if (bm[i] > low + noise) break;
          if (bm[i] < low) { low = bm[i]; at = i; }
        }
        return { low, at };
      };
      const l = side(-1), r = side(1), out = [];
      if (l.low < m0 - noise) out.push(l.at);
      if (r.low < m0 - noise) out.push(r.at);
      if (out.length === 0) out.push(l.low < r.low ? l.at : r.at);
      return out;
    };
    let lowest = [iMin];
    if (inBand) {
      m0 = m2(sc, f0);
      noise = 4 * noiseAt(sc, f0);
      lowest = walk();
      // The noise where the walk ended, when it is larger there.
      const there = Math.max(...lowest.map((at) => 4 * noiseAt(sc, at < 0 ? f0 : bf[at])));
      if (there > noise) { noise = there; lowest = walk(); }
    } else noise = 4 * noiseAt(sc, bf[iMin]);
    if (lowest.length > 1) tally.either++;
    const minima = lowest.map((at) => {
      // Between the samples either side of the lowest one (f0's own step when no sample is lower), narrowed by thirds:
      // the brute force's sample is up to a step from the minimum, which matters for a very narrow resonance.
      let [f, m] = at < 0 ? [f0, m0] : [bf[at], bm[at]];
      const [tf3, tm] = thirds(sc, at < 0 ? bf[s] : bf[Math.max(0, at - 1)], at < 0 ? bf[s + 1] : bf[Math.min(NB - 1, at + 1)], -1);
      if (tm < m) { f = tf3; m = tm; }
      // The stretch of samples within the noise of it, and one sample more each way.
      let i0 = at < 0 ? s + 1 : at, i1 = at < 0 ? s : at;
      while (i0 > 0 && bm[i0 - 1] <= m + noise) i0--;
      while (i1 < NB - 1 && bm[i1 + 1] <= m + noise) i1++;
      return { f, m, lo: bf[Math.max(0, i0 - 1)], hi: bf[Math.min(NB - 1, i1 + 1)] };
    });
    const q = fig.q;
    tally.qs++;
    if (!q) {
      // No power delivered at the minimum: the brute force's minimum is at the limit too, to the noise.
      ok(trace.n < 2 || minima.some((b) => !(b.m < 1 - 1e-12 - noise)), `${name}: no loaded Q, but the brute force's minimum is ${JSON.stringify(minima)}`);
    } else {
      // The tool's minimum is a point it evaluated, in the stretch of one of the brute force's minima and as low to
      // the noise; it is f0 itself where f0 is as low as the minimum (1e-12 relative, and clear of the noise here).
      const T = m2(sc, q.f);
      const evaluated = Math.abs(q.mag * q.mag - T) <= 4e-16 && T < 1 - 1e-12;
      const b = minima.find((x) => q.f >= x.lo && q.f <= x.hi && T <= x.m + noise);
      const atF0 = !(inBand && b && m0 - b.m <= 1e-12 * b.m + 1e-15 - noise) || q.f === f0;
      // The half-power band from that point: the brute force's first samples at or above the level each way, the
      // edges bisected here and known as well as edgeTol says; Q is f over their distance.
      const lv = 0.5 * (1 + T), k = index(q.f);
      let lo = band.start, hi = band.stop, oL = true, oH = true;
      for (let i = Math.min(NB - 1, k + 1); i >= 0; i--) if (bf[i] < q.f && bm[i] >= lv) { lo = bisect(sc, bf[i], Math.min(bf[i + 1], q.f), lv, false); oL = false; break; }
      for (let i = Math.max(0, k - 1); i < NB; i++) if (bf[i] > q.f && bm[i] >= lv) { hi = bisect(sc, Math.max(bf[i - 1], q.f), bf[i], lv, true); oH = false; break; }
      const tL = oL ? 0 : tolAt(lo), tH = oH ? 0 : tolAt(hi);
      if (b) {
        tally.worstHalf = Math.max(tally.worstHalf, rel(q.lo, lo), rel(q.hi, hi));
        const width = (b.hi - b.lo) / b.f;
        if (b.hi - b.lo > 8 * step(b.f)) { tally.flat++; tally.widestFlat = Math.max(tally.widestFlat, width); }
      }
      ok(evaluated && !!b && atF0 && q.openLo === oL && q.openHi === oH && rel(q.lo, lo) <= tL && rel(q.hi, hi) <= tH && rel(q.q, q.f / (q.hi - q.lo)) <= 1e-12,
        `${name}: loaded Q ${JSON.stringify(q)} (|Γ|² there ${T}; f0 ${f0}, |Γ(f0)|² ${m0}) vs the brute force's ${JSON.stringify(minima)} (noise ${noise.toExponential(2)}), half-power edges ${lo} (${oL ? 'open' : tL.toExponential(2)}) and ${hi} (${oH ? 'open' : tH.toExponential(2)})`);
    }
    return fig;
  }
  return { tally, againstBrute };
}
