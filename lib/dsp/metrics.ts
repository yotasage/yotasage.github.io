// Tone metrics of a one-sided power spectrum (docs/fft/notes-A2a.md §2–§5; D7–D11): each component's bins from the
// window's exact response, the noise floor (median ÷ c(ν)), noise fill, harmonics with their overlaps, spurs by a
// false-alarm threshold on a local floor, SNR, SINAD, THD, SFDR and the leakage left in the noise bins. Framework-free
// and on plain arrays, so the FFT tool and the plotter (A2b-2) measure with one core (D4). In two-tone mode (D45, the
// FFT tool only) the signal is both tones and the distortion every product m·f1 + n·f2 of orders 2…H.
//
// The spectrum is P[k] = 2|X[k]|²/(N·S2) (1× at DC and Nyquist): the noise-correct scale, where a tone of power P_c
// puts P_c·|W(k − f)|²/(N·S2) into bin k per image.

import { fftInPlace, fftPlanOnce, fftReal } from './fft';
import { medianFactor, medianInPlace, spurThreshold, SPUR_WINDOW } from './noise';
import { cosineSumTerms } from './windows';

/** Floor clamp: the floor is never under P_s·1e−30 per bin (float64's reach, notes-A2a §2). */
export const FLOOR_REL = 1e-30;
/** SNR above this is shown as "> 250 dB (no noise in the record)". */
export const SNR_MAX_DB = 250;
/** A component's bins reach out to where its leakage falls under floor × this (D8). */
export const REGION_BELOW_FLOOR = 0.1;
/** The leakage-limited check fires when the leakage left in the noise bins is this share of the noise (0.2 dB). */
export const LEAKAGE_LIMITED_SHARE = 0.047;

/** What each bin is (ToneMetrics.label). */
export const BIN_NOISE = 0;
export const BIN_OUT = 1;
export const BIN_DC = 2;
export const BIN_TONE = 3;
export const BIN_HARMONIC = 4;
export const BIN_TONE2 = 5;
/** A harmonic's bins left out of THD (overlap, DC, Nyquist): claimed and filled. */
export const BIN_LEFT_OUT = 6;
export const BIN_SPUR = 7;

// --- the window's exact response ---------------------------------------------------------------------------------

/** W(j − frac) of a window of length N for every integer j (index j mod N), from one FFT of the modulated window. */
export interface WindowResponse {
  n: number;
  frac: number;
  /** Real and imaginary parts; null for the rectangular window at frac 0 (W(j) = N·δ_j). */
  re: Float64Array | null;
  im: Float64Array | null;
  /** N·S2: P_c·|W|²/(N·S2) is a component's power in one one-sided bin per image. */
  norm: number;
  s1: number;
}

const responseCache: { w: Float64Array; frac: number; r: WindowResponse }[] = [];

/**
 * F2 (B-MEM): the bytes of responses kept for the next measurement with the same window and offset (a 2^17-point
 * window's pair). A larger response is made again when asked for: its two arrays of N doubles stayed beside the record
 * (9.8 MB for a 307 200-point Welch segment's pair, 33.5 MB at 2^20), and a change that keeps the window costs one
 * transform more.
 */
export const RESPONSE_KEEP_BYTES = 4 << 20;

function responseBytes(r: WindowResponse): number {
  return (r.re?.byteLength ?? 0) + (r.im?.byteLength ?? 0);
}

/** The bytes of the window responses kept (the unit tests of what is held). */
export function keptResponseBytes(): number {
  return responseCache.reduce((s, c) => s + responseBytes(c.r), 0);
}

/**
 * The window's response at every bin offset from a component frac bins off the bin grid: for frac = 0 the window's
 * own FFT, else one complex FFT of w·e^{2πi·frac·n/N} (notes-A2a §4: all bins in O(N log N)). The last two are kept
 * while they hold at most RESPONSE_KEEP_BYTES (F2).
 */
export function windowResponse(w: Float64Array, frac: number, s1: number, s2: number, rect: boolean): WindowResponse {
  const n = w.length;
  const hit = responseCache.find((c) => c.w === w && c.frac === frac);
  if (hit) return hit.r;
  let re: Float64Array | null = null;
  let im: Float64Array | null = null;
  if (!(rect && frac === 0)) {
    re = new Float64Array(n);
    im = new Float64Array(n);
    const terms = frac === 0 ? cosineSumTerms(w) : null;
    if (terms && 2 * terms.length < n) {
      // P1b: a periodic cosine-sum window's DFT in closed form (N·a₀ at 0, (−1)^k N·a_k/2 at ±k), the exact values
      // its FFT rounds to, without the FFT (25–30 ms at 2^20).
      re[0] = n * terms[0];
      for (let k = 1; k < terms.length; k++) re[k] = re[n - k] = ((k & 1 ? -1 : 1) * n * terms[k]) / 2;
    } else if (frac === 0) {
      const f = fftReal(w);
      const half = f.re.length;
      re.set(f.re);
      im.set(f.im);
      for (let j = 1; j < half; j++) {
        if (n - j >= half) {
          re[n - j] = f.re[j];
          im[n - j] = -f.im[j];
        }
      }
    } else {
      const d = (2 * Math.PI * frac) / n;
      const cd = Math.cos(d);
      const sd = Math.sin(d);
      for (let b0 = 0; b0 < n; b0 += 1024) {
        let c = Math.cos(d * b0);
        let s = Math.sin(d * b0);
        const end = Math.min(n, b0 + 1024);
        for (let i = b0; i < end; i++) {
          re[i] = w[i] * c;
          im[i] = w[i] * s;
          const nc = c * cd - s * sd;
          s = s * cd + c * sd;
          c = nc;
        }
      }
      fftInPlace(fftPlanOnce(n), re, im);
    }
  }
  const r: WindowResponse = { n, frac, re, im, norm: n * s2, s1 };
  if (responseBytes(r) > RESPONSE_KEEP_BYTES) return r;
  responseCache.unshift({ w, frac, r });
  if (responseCache.length > 2) responseCache.pop();
  if (keptResponseBytes() > RESPONSE_KEEP_BYTES) responseCache.pop();
  return r;
}

/** |W(j − frac)|²/(N·S2) at the integer offset j (any sign). */
export function responseAt(r: WindowResponse, j: number): number {
  const n = r.n;
  const i = ((j % n) + n) % n;
  if (!r.re || !r.im) return i === 0 ? (r.s1 * r.s1) / r.norm : 0;
  return (r.re[i] * r.re[i] + r.im[i] * r.im[i]) / r.norm;
}

/**
 * The bins a component needs on each side of its peak bin (D8): out to the last bin within `cap` where its leakage,
 * scaled to the peak bin's power, is over the threshold, never fewer than the main lobe. Built once per response from
 * the outer envelope of |W|², then each component's extent is a binary search.
 */
export class RegionRule {
  readonly lobe: number;
  readonly cap: number;
  private envR: Float64Array;
  private envL: Float64Array;

  constructor(r: WindowResponse, lobe: number, cap: number) {
    this.lobe = lobe;
    this.cap = cap;
    this.envR = new Float64Array(cap + 2);
    this.envL = new Float64Array(cap + 2);
    const p0 = Math.max(1e-300, responseAt(r, 0));
    for (let d = cap; d >= 0; d--) {
      this.envR[d] = Math.max(this.envR[d + 1], responseAt(r, d) / p0);
      this.envL[d] = Math.max(this.envL[d + 1], responseAt(r, -d) / p0);
    }
  }

  /** Bins on one side (+1 right, −1 left) of a component whose peak bin holds `peak`, above `threshold`. */
  extent(peak: number, threshold: number, side: 1 | -1): number {
    const env = side > 0 ? this.envR : this.envL;
    const level = threshold / Math.max(1e-300, peak);
    if (!(env[this.lobe + 1] > level)) return this.lobe;
    let lo = this.lobe + 1;
    let hi = this.cap;
    if (env[hi] > level) return hi;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (env[mid] > level) lo = mid;
      else hi = mid;
    }
    return lo;
  }
}

// --- the measurement ------------------------------------------------------------------------------------------------

export interface ToneMetricsInput {
  /** One-sided P[k] (noise-correct scale), floor(N/2) + 1 bins. */
  power: Float64Array;
  /** The window (length N, the transform's length; a Welch segment's). */
  window: Float64Array;
  s1: number;
  s2: number;
  enbwBins: number;
  /** Distance to the window's first null (bins): the main lobe is ⌈first null⌉ − 1 bins each side. */
  firstNullBins: number;
  /** Degrees of freedom of a bin: 2 for one periodogram, 2·K_eff for Welch. */
  nu: number;
  /** Band, first and last bin (inclusive). */
  band: [number, number];
  /** The tone's centre in bins. */
  f0Bins: number;
  /** D7: the tone is coherent, so it sits on its integer bin. */
  coherent: boolean;
  rect: boolean;
  /** Harmonics H2 … H. */
  harmonics: number;
  /** Floor per bin for the region rule (the first pass's, free of leakage). */
  regionFloor: number;
  /** Noise fill of the claimed bins (D9). */
  fill: boolean;
  /** Fixed DC and tone half widths (conventions), else null. */
  dcBins?: number | null;
  toneBins?: number | null;
  twoTone?: boolean;
  /** Two-tone mode: the second tone's centre (bins) from its peak bin, and whether it sits on that bin (D7 on its own);
   * without it the centre is the peak bin and its coherence the first tone's. */
  refineBin?: ((peakBin: number) => { centre: number; coherent: boolean }) | null;
  /** The fitted sine at the record's first sample (one DFT): the leakage model's amplitude and phase; else the
   * leakage left is summed in power (Welch). */
  fit?: { a: number; b: number } | null;
}

export interface BinRegion {
  start: number;
  end: number;
  peakBin: number;
  /** Σ P over the region. */
  power: number;
}

export interface HarmonicMeasure extends BinRegion {
  order: number;
  /** Folded centre in bins and Nyquist zone (1-based). */
  centreBins: number;
  zone: number;
  /** Summed into THD and SINAD. */
  counted: boolean;
  /** Its region power is under floor·m·(1 + 3√(ENBW/m)): shown as "≤", still summed. */
  underNoise: boolean;
  /** "the fundamental", "DC", "H2", "tone 2" when it shares bins with an earlier component. */
  overlappedWith: string | null;
  leftOut: 'overlap' | 'dc' | 'nyquist' | 'band' | null;
  /** Two tones (D45): the product m·f1 + n·f2, f1 the lower tone and f2 the higher (order = |m| + |n|; m or n negative
   * for a difference). Absent on one tone, where the component is the harmonic `order`·f0. */
  m?: number;
  n?: number;
}

/** The second tone of a two-tone record: its region, its centre in bins and whether it sits on its bin. */
export interface SecondToneRegion extends BinRegion {
  centreBins: number;
  coherent: boolean;
}

export interface ToneMetrics {
  label: Uint8Array;
  floor: number;
  /** Fewer unclaimed bins than 64·ENBW: the floor's ±1 dB is not met. */
  fewBins: boolean;
  spurFactor: number;
  dc: BinRegion;
  tone: BinRegion;
  tone2: SecondToneRegion | null;
  /** H2 … H of the tone, or on two tones (D45) the products of orders 2 … H in the order productCoefficients gives. */
  harmonics: HarmonicMeasure[];
  spurs: BinRegion[];
  /** The tone's power, or both tones' on two tones (D45). */
  signalPower: number;
  harmonicPower: number;
  noisePower: number;
  /** Noise and distortion, SINAD's and THD+N's denominator: the unclaimed bins, the counted harmonics (or products,
   * D45) and the noise fill only in the bins of DC, the tone or tones and the components left out. A counted
   * component's bins hold their own noise, so this is noisePower + harmonicPower less the fill of those bins: no noise
   * is counted twice (D48, BL330). */
  nadPower: number;
  fillDensity: number;
  bandBins: number;
  unclaimedBins: number;
  claimedBins: number;
  snrDb: number;
  sinadDb: number;
  thdDb: number;
  thdIncludesNoise: boolean;
  /** SFDR in dBc over the largest detected component's region; `bound`: none detected, a lower bound from the largest
   * unclaimed bin. `peakBinDbc` compares peak bins. */
  sfdr: { dbc: number; peakBinDbc: number; bound: boolean; harmonic: number | null; peakBin: number; power: number };
  /** Leakage left in the unclaimed bins and the SNR limit it sets (fires at 0.047·P_n). */
  leakage: { power: number; limitDb: number; fires: boolean };
  /** Region power at a predicted frequency (IMD products, interleaving spurs), DC and tone bins left out. */
  measureAt(centreBins: number): BinRegion;
}

/** Shared state of one measurement. */
interface Ctx {
  inp: ToneMetricsInput;
  p: Float64Array;
  m: number;
  n: number;
  label: Uint8Array;
  owner: Int16Array;
  rule: RegionRule;
  resp: WindowResponse;
  thr: number;
  /** Centres (peak bins) of the components claimed so far, with their owners. */
  centres: { centre: number; owner: number }[];
  /** Power per owner after the harmonics took their bins. */
  ownerPower: Map<number, number> | null;
  /** Two tones: the products' names by owner. */
  names: Map<number, string> | null;
}

const OWNER_DC = 0;
const OWNER_TONE = 1;
/** Harmonics own as their order (2…50), two-tone products from 2 up in list order (at most 2548 of orders 2…50): tone 2
 * is out of both ranges. */
const OWNER_TONE2 = 0x7fff;

function ownerName(c: Ctx, o: number): string {
  if (o === OWNER_DC) return 'DC';
  if (o === OWNER_TONE) return 'the fundamental';
  if (o === OWNER_TONE2) return 'tone 2';
  return c.names?.get(o) ?? `H${o}`;
}

/**
 * The intermodulation products of two tones (D45) of orders 2 … maxOrder as [m, n] of m·f1 + n·f2: per order k the k + 1
 * sums (k·f1 first, k·f2 last, the tones' own harmonics among them), then the k − 1 differences m·f1 − n·f2 from
 * (k − 1)·f1 − f2 on, their sign still to be set by the frequencies (claimProducts makes every one positive).
 */
export function productCoefficients(maxOrder: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let k = 2; k <= maxOrder; k++) {
    for (let a = k; a >= 0; a--) out.push([a, k - a]);
    for (let a = k - 1; a >= 1; a--) out.push([a, a - k]);
  }
  return out;
}

/** A product's name: "2f1 − f2", "f1 + f2", "3f2" (f1 the lower tone). */
export function productName(m: number, n: number): string {
  const term = (c: number, f: string) => `${Math.abs(c) === 1 ? '' : Math.abs(c)}${f}`;
  if (n === 0) return term(m, 'f1');
  if (m === 0) return term(n, 'f2');
  if (m > 0 && n > 0) return `${term(m, 'f1')} + ${term(n, 'f2')}`;
  return m > 0 ? `${term(m, 'f1')} − ${term(n, 'f2')}` : `${term(n, 'f2')} − ${term(m, 'f1')}`;
}

function sumRange(p: Float64Array, a: number, b: number): number {
  let s = 0;
  for (let k = a; k <= b; k++) s += p[k];
  return s;
}

/** The region of a component whose peak is at bin k, clipped to the spectrum. */
function regionAt(c: Ctx, k: number, half: number | null | undefined): [number, number] {
  if (half !== null && half !== undefined) return [Math.max(0, k - half), Math.min(c.m - 1, k + half)];
  const pk = c.p[k];
  return [Math.max(0, k - c.rule.extent(pk, c.thr, -1)), Math.min(c.m - 1, k + c.rule.extent(pk, c.thr, 1))];
}

function claim(c: Ctx, a: number, b: number, lab: number, own: number): void {
  for (let k = a; k <= b; k++) {
    if (c.label[k] === BIN_NOISE || c.label[k] === BIN_OUT) {
      c.label[k] = c.label[k] === BIN_OUT && lab !== BIN_DC ? BIN_OUT : lab;
      c.owner[k] = own;
    }
  }
}

/** DC from bin 0 (one image, P_c = P[0]·N·S2/S1²) and the tone with both images (D8). */
function claimDcAndTone(c: Ctx, dcResp: WindowResponse): { dc: BinRegion; tone: BinRegion } {
  const { inp, p, m, n } = c;
  // DC: L[k] = 2·P[0]·|W(k)|²/|W(0)|².
  let dcEnd: number;
  if (inp.dcBins !== null && inp.dcBins !== undefined) dcEnd = Math.min(m - 1, Math.max(0, inp.dcBins));
  else {
    const w0 = Math.max(1e-300, responseAt(dcResp, 0));
    dcEnd = c.rule.lobe;
    for (let k = Math.min(m - 1, c.rule.cap); k > c.rule.lobe; k--) {
      if ((2 * p[0] * responseAt(dcResp, k)) / w0 > c.thr) {
        dcEnd = k;
        break;
      }
    }
    dcEnd = Math.min(m - 1, dcEnd);
  }
  claim(c, 0, dcEnd, BIN_DC, OWNER_DC);
  // The tone: L[k] = P_c (|W(k − f)|² + |W(k + f)|²)/(N·S2), P_c from the peak bin.
  const kc = Math.min(m - 1, Math.max(1, Math.round(inp.f0Bins)));
  let lo: number;
  let hi: number;
  if (inp.toneBins !== null && inp.toneBins !== undefined) {
    lo = Math.max(0, kc - inp.toneBins);
    hi = Math.min(m - 1, kc + inp.toneBins);
  } else {
    const both = (k: number) => responseAt(c.resp, k - kc) + responseAt(c.resp, -k - kc);
    const pc = p[kc] / Math.max(1e-300, both(kc));
    const far = (side: 1 | -1) => {
      for (let d = c.rule.cap; d > c.rule.lobe; d--) {
        const k = kc + side * d;
        if (k < 0 || k >= m) continue;
        if (pc * both(k) > c.thr) return d;
      }
      return c.rule.lobe;
    };
    lo = Math.max(0, kc - far(-1));
    hi = Math.min(m - 1, kc + far(1));
  }
  claim(c, lo, hi, BIN_TONE, OWNER_TONE);
  void n;
  return {
    dc: { start: 0, end: dcEnd, peakBin: 0, power: sumRange(p, 0, dcEnd) },
    tone: { start: lo, end: hi, peakBin: kc, power: sumRange(p, lo, hi) },
  };
}

/**
 * The second tone of a two-tone record: the band bin that stands highest over the first tone's leakage (an unclaimed
 * bin, or one only in the first tone's skirt: a window that leaks far, as Blackman-Harris at a high SNR, spreads the
 * first tone's region over the second), its region and its centre (refineBin). Like a harmonic it takes the bins of its
 * region that are unclaimed or only the first tone's or DC's skirt.
 */
function claimSecondTone(c: Ctx, tone: BinRegion): SecondToneRegion | null {
  const { p, label } = c;
  const kc = tone.peakBin;
  const both = (k: number) => responseAt(c.resp, k - kc) + responseAt(c.resp, -k - kc);
  const pc = p[kc] / Math.max(1e-300, both(kc));
  let k2 = -1;
  let best = -1;
  for (let k = c.inp.band[0]; k <= c.inp.band[1]; k++) {
    const l = label[k];
    let v = -1;
    if (l === BIN_NOISE) v = p[k];
    else if (l === BIN_TONE && mainLobeOwner(c, k) < 0) v = p[k] - pc * both(k);
    if (v > best) {
      best = v;
      k2 = k;
    }
  }
  if (k2 < 0) return null;
  const [a, b] = regionAt(c, k2, c.inp.toneBins);
  let power = 0;
  for (let k = a; k <= b; k++) {
    const l = label[k];
    if (l === BIN_NOISE || ((l === BIN_DC || l === BIN_TONE) && mainLobeOwner(c, k) < 0)) {
      label[k] = BIN_TONE2;
      c.owner[k] = OWNER_TONE2;
      power += p[k];
    }
  }
  const r = c.inp.refineBin ? c.inp.refineBin(k2) : null;
  return { start: a, end: b, peakBin: k2, power, centreBins: r ? r.centre : k2, coherent: r ? r.coherent : c.inp.coherent };
}

/** The owner of bin k's main lobe, or −1 when k is only a skirt bin (or unclaimed). */
function mainLobeOwner(c: Ctx, k: number): number {
  for (const cc of c.centres) if (Math.abs(k - cc.centre) <= c.rule.lobe) return cc.owner;
  return -1;
}

/** A component to claim: its order, its frequency in bins before folding, its owner and, on two tones, m and n. */
interface Wanted {
  order: number;
  raw: number;
  own: number;
  m?: number;
  n?: number;
}

/**
 * H2 … H (or two tones' products) from their folded centres, each region scaled to its peak bin (D8). One whose main
 * lobe meets an earlier component's (DC, the fundamental, tone 2, an earlier harmonic: centres within twice the lobe) is
 * left out of THD and SINAD, its bins claimed (E15); at DC or Nyquist it is left out too. Otherwise it takes every bin
 * of its region that is unclaimed or only another component's skirt (a leaking window's skirt is not an overlap).
 */
function claimComponents(c: Ctx, wanted: Wanted[]): HarmonicMeasure[] {
  const { inp, p, m, n } = c;
  const out: HarmonicMeasure[] = [];
  const owners: number[] = [];
  const half = n / 2;
  const lobe = c.rule.lobe;
  for (const w of wanted) {
    const h = w.own;
    const raw = w.raw;
    const r = raw % n;
    const centre = r <= half ? r : n - r;
    const zone = Math.floor(raw / half) + 1;
    const kh = Math.min(m - 1, Math.max(0, Math.round(centre)));
    const base: Omit<HarmonicMeasure, 'start' | 'end' | 'power' | 'leftOut'> = { order: w.order, centreBins: centre, zone, peakBin: kh, counted: false, underNoise: false, overlappedWith: null as string | null };
    if (w.m !== undefined && w.n !== undefined) {
      base.m = w.m;
      base.n = w.n;
    }
    owners.push(h);
    if (kh === 0 || (n % 2 === 0 && kh === m - 1)) {
      const [a, b] = regionAt(c, kh, inp.toneBins);
      claim(c, a, b, BIN_LEFT_OUT, h);
      out.push({ ...base, start: a, end: b, power: sumRange(p, a, b), leftOut: kh === 0 ? 'dc' : 'nyquist' });
      continue;
    }
    if (kh < inp.band[0] || kh > inp.band[1]) {
      out.push({ ...base, start: kh, end: kh, power: p[kh], leftOut: 'band' });
      continue;
    }
    const [a, b] = regionAt(c, kh, inp.toneBins);
    let overlap = -1;
    for (const cc of c.centres) {
      if (Math.abs(kh - cc.centre) <= 2 * lobe) {
        overlap = cc.owner;
        break;
      }
    }
    if (overlap >= 0) {
      claim(c, a, b, BIN_LEFT_OUT, h);
      out.push({ ...base, start: a, end: b, power: sumRange(p, a, b), overlappedWith: ownerName(c, overlap), leftOut: 'overlap' });
      continue;
    }
    for (let k = a; k <= b; k++) {
      const l = c.label[k];
      if (l === BIN_NOISE || ((l === BIN_DC || l === BIN_TONE || l === BIN_TONE2 || l === BIN_HARMONIC) && mainLobeOwner(c, k) < 0)) {
        c.label[k] = BIN_HARMONIC;
        c.owner[k] = h;
      }
    }
    c.centres.push({ centre: kh, owner: h });
    out.push({ ...base, start: a, end: b, power: 0, counted: true, leftOut: null });
  }
  // Powers once every bin has its owner: the tone and DC lose the skirt bins a harmonic took.
  const sums = new Map<number, number>();
  for (let k = 0; k < m; k++) {
    const o = c.owner[k];
    if (o >= 0 && c.label[k] !== BIN_LEFT_OUT) sums.set(o, (sums.get(o) ?? 0) + p[k]);
  }
  for (let i = 0; i < out.length; i++) if (out[i].counted) out[i].power = sums.get(owners[i]) ?? 0;
  c.ownerPower = sums;
  return out;
}

/** H2 … H of the tone. */
function claimHarmonics(c: Ctx): HarmonicMeasure[] {
  const wanted: Wanted[] = [];
  for (let h = 2; h <= c.inp.harmonics; h++) wanted.push({ order: h, raw: h * c.inp.f0Bins, own: h });
  return claimComponents(c, wanted);
}

/**
 * Two tones (D45): every product m·f1 + n·f2 of orders 2 … H (productCoefficients' order, each at a positive frequency),
 * f1 the lower tone's centre and f2 the higher's, claimed like harmonics (folded, E15's overlaps).
 */
function claimProducts(c: Ctx, f1: number, f2: number): HarmonicMeasure[] {
  const wanted: Wanted[] = [];
  const names = new Map<number, string>();
  let own = 2;
  for (const [a0, b0] of productCoefficients(c.inp.harmonics)) {
    let a = a0;
    let b = b0;
    let raw = a * f1 + b * f2;
    if (raw < 0) {
      a = -a;
      b = -b;
      raw = -raw;
    }
    names.set(own, productName(a, b));
    wanted.push({ order: Math.abs(a) + Math.abs(b), raw, own, m: a, n: b });
    own++;
  }
  c.names = names;
  return claimComponents(c, wanted);
}

/** Median of the unclaimed band bins ÷ c(ν) (notes-A2a §2), every band bin when fewer than 8 are unclaimed. */
function noiseFloor(c: Ctx, ps: number): { floor: number; unclaimed: number; few: boolean } {
  const { inp, p, label } = c;
  const [b0, b1] = inp.band;
  const vals = new Float64Array(b1 - b0 + 1);
  let u = 0;
  for (let k = b0; k <= b1; k++) if (label[k] === BIN_NOISE) vals[u++] = p[k];
  let med: number;
  if (u >= 8) med = medianInPlace(vals, u);
  else {
    let all = 0;
    for (let k = b0; k <= b1; k++) vals[all++] = p[k];
    med = medianInPlace(vals, all);
  }
  const floor = Math.max(ps * FLOOR_REL, med / medianFactor(inp.nu), 1e-300);
  return { floor, unclaimed: u, few: u < 64 * inp.enbwBins };
}

/**
 * The local floor of D11: the median of 513 unclaimed band bins around a bin (the window shifted inside the band at
 * its edges) ÷ c(ν), never under P_s·1e−30. Built on the bins unclaimed before the spurs are found.
 */
class LocalFloor {
  readonly idx: Int32Array;
  readonly count: number;
  private win: number;
  private scratch: Float64Array;
  private p: Float64Array;
  private cnu: number;
  private min: number;

  constructor(c: Ctx, ps: number) {
    const [b0, b1] = c.inp.band;
    this.p = c.p;
    this.idx = new Int32Array(b1 - b0 + 1);
    let mu = 0;
    for (let k = b0; k <= b1; k++) if (c.label[k] === BIN_NOISE) this.idx[mu++] = k;
    this.count = mu;
    this.win = Math.max(1, Math.min(SPUR_WINDOW, mu));
    this.scratch = new Float64Array(this.win);
    this.cnu = medianFactor(c.inp.nu);
    this.min = ps * FLOOR_REL;
  }

  /** Median of the window at position `pos` of the unclaimed bins (raw, before ÷ c(ν)). */
  medianAt(pos: number): number {
    const lo = Math.max(0, Math.min(this.count - this.win, pos - (this.win >> 1)));
    for (let i = 0; i < this.win; i++) this.scratch[i] = this.p[this.idx[lo + i]];
    return medianInPlace(this.scratch, this.win);
  }

  /** floor_loc at position `pos`. */
  at(pos: number): number {
    return Math.max(this.min, this.medianAt(pos) / this.cnu);
  }

  /**
   * `v > q · floor_loc(pos)`, decided without the median (P1b): q·max(min, w/c(ν)) is monotone in w, so it is below v
   * at the window's median exactly when it is below v for more than half of the window: one counting pass instead of
   * a selection. Equal to `v > q * this.at(pos)` bit for bit; even windows (fewer than 513 unclaimed bins) select.
   */
  exceeds(pos: number, v: number, q: number): boolean {
    const win = this.win;
    if (!(win & 1)) return v > q * this.at(pos);
    const lo = Math.max(0, Math.min(this.count - win, pos - (win >> 1)));
    const need = (win >> 1) + 1;
    const p = this.p;
    const idx = this.idx;
    const min = this.min;
    const cnu = this.cnu;
    // Well clear of the threshold w·q/c(ν) = v a plain comparison decides; only near it the exact expression.
    const t = (v * cnu) / q;
    const tLo = t * (1 - 1e-9);
    const tHi = t * (1 + 1e-9);
    let below = 0;
    for (let i = lo, e = lo + win; i < e; i++) {
      const w = p[idx[i]];
      if (w < tLo ? q * min < v : w <= tHi && q * Math.max(min, w / cnu) < v) {
        if (++below >= need) return true;
      }
    }
    return false;
  }

  /** floor_loc at bin k (the nearest unclaimed position). */
  atBin(k: number): number {
    if (this.count === 0) return this.min;
    let lo = 0;
    let hi = this.count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.idx[mid] < k) lo = mid + 1;
      else hi = mid;
    }
    return this.at(lo);
  }

  get factor(): number {
    return this.cnu;
  }

  get minimum(): number {
    return this.min;
  }
}

/**
 * Spurs (D11): unclaimed bins over q·floor_loc. The local medians are taken exactly at the bins that pass half
 * of the threshold against a grid of medians every 256 unclaimed bins; each spur's region by D8 at its own level.
 */
function findSpurs(c: Ctx, lf: LocalFloor, q: number): BinRegion[] {
  const { inp, p, label } = c;
  const [b0, b1] = inp.band;
  const mu = lf.count;
  if (mu === 0) return [];
  // Grid medians every 256 positions (half a window); a bin is compared with the least of the three nearest.
  const step = 256;
  const grid = new Float64Array(Math.ceil(mu / step) + 2);
  for (let g = 0; g < grid.length; g++) grid[g] = lf.medianAt(Math.min(mu - 1, g * step));
  const cand: number[] = [];
  for (let pos = 0; pos < mu; pos++) {
    const v = p[lf.idx[pos]];
    const g = Math.floor(pos / step);
    const lower = Math.min(grid[Math.max(0, g - 1)], grid[g], grid[g + 1]);
    if (!(v > (0.5 * q * lower) / lf.factor) || !(v > q * lf.minimum)) continue;
    if (lf.exceeds(pos, v, q)) cand.push(lf.idx[pos]);
  }
  cand.sort((x, y) => p[y] - p[x]);
  const spurs: BinRegion[] = [];
  for (const k of cand) {
    if (label[k] !== BIN_NOISE) continue;
    const [a, b] = regionAt(c, k, inp.toneBins);
    let power = 0;
    let s = k;
    let e = k;
    for (let j = a; j <= b; j++) {
      if (label[j] !== BIN_NOISE || j < b0 || j > b1) continue;
      label[j] = BIN_SPUR;
      power += p[j];
      if (j < s) s = j;
      if (j > e) e = j;
    }
    spurs.push({ start: s, end: e, peakBin: k, power });
  }
  return spurs;
}

/**
 * Harmonics under the noise (notes-A2a §5): region power < floor·m·(1 + 3√(ENBW/m)), with D11's local floor at the
 * harmonic, so a harmonic in a window's leakage skirt is not taken for a detected one (E13).
 */
function markUnderNoise(c: Ctx, lf: LocalFloor, harmonics: HarmonicMeasure[]): void {
  for (const h of harmonics) {
    if (!h.counted && h.leftOut !== 'overlap') continue;
    const mBins = h.end - h.start + 1;
    h.underNoise = h.power < lf.atBin(h.peakBin) * mBins * (1 + 3 * Math.sqrt(c.inp.enbwBins / mBins));
  }
}

const LEAK_CHUNK = 4096;

/**
 * `total` plus the fitted tone's leakage (X = c·W1 + c*·W2, its two images) in the noise and spur bins k0…k1; the
 * images' indices (k − kc) mod N and (−k − kc) mod N walk up and down by one from k0.
 */
function leakFitChunk(label: Uint8Array, re: Float64Array, im: Float64Array, norm: number, n: number, nyq: number, kc: number, k0: number, k1: number, cr: number, ci: number, total: number): number {
  let i1 = (((k0 - kc) % n) + n) % n;
  let i2 = (((-k0 - kc) % n) + n) % n;
  for (let k = k0; k <= k1; k++) {
    const l = label[k];
    if (l === BIN_NOISE || l === BIN_SPUR) {
      const w1r = re[i1], w1i = im[i1];
      const w2r = re[i2], w2i = -im[i2];
      const xr = cr * w1r - ci * w1i + (cr * w2r + ci * w2i);
      const xi = cr * w1i + ci * w1r + (cr * w2i - ci * w2r);
      const f = k === 0 || k === nyq ? 1 : 2;
      total += (f * (xr * xr + xi * xi)) / norm;
    }
    if (++i1 === n) i1 = 0;
    if (--i2 < 0) i2 = n - 1;
  }
  return total;
}

/** `total` plus P_s·(|W(k − kc)|² + |W(−k − kc)|²)/(N·S2) over the noise and spur bins k0…k1 (Welch: a power sum). */
function leakPowerChunk(label: Uint8Array, re: Float64Array, im: Float64Array, norm: number, n: number, kc: number, k0: number, k1: number, ps: number, total: number): number {
  let i1 = (((k0 - kc) % n) + n) % n;
  let i2 = (((-k0 - kc) % n) + n) % n;
  for (let k = k0; k <= k1; k++) {
    const l = label[k];
    if (l === BIN_NOISE || l === BIN_SPUR) total += ps * ((re[i1] * re[i1] + im[i1] * im[i1]) / norm + (re[i2] * re[i2] + im[i2] * im[i2]) / norm);
    if (++i1 === n) i1 = 0;
    if (--i2 < 0) i2 = n - 1;
  }
  return total;
}

/** Σ over the unclaimed bins of the leakage the fitted tone leaves there (notes-A2a §4: the complex two-image model
 * for one DFT, a power sum for Welch). */
function leakageLeft(c: Ctx, ps: number): number {
  const { inp, label, resp, n } = c;
  if (!resp.re || !resp.im) return 0;
  const kc = Math.round(inp.f0Bins);
  const [b0, b1] = inp.band;
  // F1 (BL346): in chunks of LEAK_CHUNK bins, each from its own indices, so the loop is a small function the worker
  // calls often and optimises early (one long loop often ran unoptimised); the same terms summed in the same order.
  const re = resp.re;
  const im = resp.im;
  const nyq = n % 2 === 0 ? n / 2 : -1;
  const cr = inp.fit ? inp.fit.a / 2 : 0;
  const ci = inp.fit ? -inp.fit.b / 2 : 0;
  let total = 0;
  for (let k0 = b0; k0 <= b1; k0 += LEAK_CHUNK) {
    const k1 = Math.min(b1, k0 + LEAK_CHUNK - 1);
    total = inp.fit ? leakFitChunk(label, re, im, resp.norm, n, nyq, kc, k0, k1, cr, ci, total) : leakPowerChunk(label, re, im, resp.norm, n, kc, k0, k1, ps, total);
  }
  return total;
}

function db(x: number): number {
  return 10 * Math.log10(x);
}

/** Noise with fill (D9), SNR, SINAD (no noise counted twice, D45 and D48), THD, SFDR and the leakage limit, once every bin is labelled. */
function account(c: Ctx, tone: BinRegion, tone2: BinRegion | null, harmonics: HarmonicMeasure[], spurs: BinRegion[]) {
  const { inp, p, label } = c;
  const [b0, b1] = inp.band;
  // ps: the stronger tone (SFDR, the leakage); pSig: the signal, both tones on two (D45).
  const ps = Math.max(1e-300, tone.power);
  const pSig = tone2 ? Math.max(1e-300, tone.power + tone2.power) : ps;
  let sumU = 0, fillSum = 0, fillCount = 0, unclaimed = 0, claimed = 0, maxU = 0, distortionBins = 0;
  for (let k = b0; k <= b1; k++) {
    const l = label[k];
    if (l === BIN_NOISE || l === BIN_SPUR) {
      sumU += p[k];
      unclaimed++;
      if (p[k] > maxU) maxU = p[k];
      if (l === BIN_NOISE) {
        fillSum += p[k];
        fillCount++;
      }
    } else if (l !== BIN_OUT) {
      claimed++;
      if (l === BIN_HARMONIC) distortionBins++;
    }
  }
  const fillDensity = fillCount > 0 ? fillSum / fillCount : unclaimed > 0 ? sumU / unclaimed : 0;
  const noisePower = Math.max(pSig * FLOOR_REL, sumU + (inp.fill ? fillDensity * claimed : 0));
  let harmonicPower = 0;
  let includesNoise = false;
  for (const h of harmonics) {
    if (!h.counted) continue;
    harmonicPower += h.power;
    if (h.underNoise) includesNoise = true;
  }
  // D45, D48: a counted harmonic's or product's region carries its own noise, so SINAD's fill goes only to the other
  // claimed bins (DC, the tone or tones, the components left out); P_n keeps D9's fill of every claimed bin.
  const nadPower = Math.max(pSig * FLOOR_REL, sumU + harmonicPower + (inp.fill ? fillDensity * (claimed - distortionBins) : 0));
  // SFDR over the largest detected component (harmonics above the noise and spurs).
  let worst: { power: number; peakBin: number; harmonic: number | null } | null = null;
  for (const h of harmonics) if (h.counted && !h.underNoise && (!worst || h.power > worst.power)) worst = { power: h.power, peakBin: h.peakBin, harmonic: h.order };
  for (const s of spurs) if (!worst || s.power > worst.power) worst = { power: s.power, peakBin: s.peakBin, harmonic: null };
  const tonePeak = Math.max(1e-300, p[tone.peakBin]);
  const sfdr = worst
    ? { dbc: db(ps / Math.max(1e-300, worst.power)), peakBinDbc: db(tonePeak / Math.max(1e-300, p[worst.peakBin])), bound: false, harmonic: worst.harmonic, peakBin: worst.peakBin, power: worst.power }
    : { dbc: db(tonePeak / Math.max(1e-300, maxU)), peakBinDbc: db(tonePeak / Math.max(1e-300, maxU)), bound: true, harmonic: null, peakBin: -1, power: maxU };
  const lu = leakageLeft(c, ps);
  const bandBins = unclaimed + claimed;
  const leakage = {
    power: lu,
    limitDb: lu > 0 ? db((ps * unclaimed) / (lu * Math.max(1, bandBins))) : Infinity,
    fires: lu >= LEAKAGE_LIMITED_SHARE * noisePower,
  };
  return {
    signalPower: pSig,
    harmonicPower,
    noisePower,
    nadPower,
    fillDensity,
    bandBins,
    unclaimedBins: unclaimed,
    claimedBins: claimed,
    snrDb: db(pSig / noisePower),
    sinadDb: db(pSig / nadPower),
    thdDb: db(Math.max(1e-300, harmonicPower) / pSig),
    thdIncludesNoise: includesNoise,
    sfdr,
    leakage,
  };
}

/**
 * Measures a tone record's spectrum (notes-A2a §2–§5). `dcResponse` is the window's own response (frac 0) and
 * `toneResponse` the response at the tone's offset (the same object when the tone sits on its bin).
 */
export function measureTone(inp: ToneMetricsInput, toneResponse: WindowResponse, dcResponse: WindowResponse): ToneMetrics {
  const p = inp.power;
  const m = p.length;
  const n = toneResponse.n;
  const label = new Uint8Array(m).fill(BIN_OUT);
  for (let k = inp.band[0]; k <= inp.band[1]; k++) label[k] = BIN_NOISE;
  const owner = new Int16Array(m).fill(-1);
  const lobe = Math.max(0, Math.ceil(inp.firstNullBins - 1e-9) - 1);
  const cap = Math.max(lobe, Math.floor(n / 64));
  const rule = new RegionRule(toneResponse, lobe, Math.min(cap, m));
  const c: Ctx = { inp, p, m, n, label, owner, rule, resp: toneResponse, thr: inp.regionFloor * REGION_BELOW_FLOOR, centres: [], ownerPower: null, names: null };
  // The DC region's rule uses the frac-0 response; the tone's offset only moves the others.
  const dcRule = dcResponse === toneResponse ? rule : new RegionRule(dcResponse, lobe, Math.min(cap, m));
  const { dc, tone } = claimDcAndTone({ ...c, rule: dcRule }, dcResponse);
  c.centres.push({ centre: 0, owner: OWNER_DC }, { centre: tone.peakBin, owner: OWNER_TONE });
  const tone2 = inp.twoTone ? claimSecondTone(c, tone) : null;
  if (tone2) c.centres.push({ centre: tone2.peakBin, owner: OWNER_TONE2 });
  // Two tones (D45): the products of the lower and the higher tone's centres; else the tone's harmonics.
  const harmonics = tone2
    ? claimProducts(c, Math.min(inp.f0Bins, tone2.centreBins), Math.max(inp.f0Bins, tone2.centreBins))
    : claimHarmonics(c);
  const owned = c.ownerPower as Map<number, number> | null;
  if (owned) {
    tone.power = owned.get(OWNER_TONE) ?? tone.power;
    dc.power = owned.get(OWNER_DC) ?? dc.power;
    if (tone2) tone2.power = owned.get(OWNER_TONE2) ?? tone2.power;
  }
  const ps = Math.max(1e-300, tone.power);
  const fl = noiseFloor(c, ps);
  const q = spurThreshold(inp.nu, fl.unclaimed, inp.enbwBins, Math.min(SPUR_WINDOW, Math.max(1, fl.unclaimed)));
  const lf = new LocalFloor(c, ps);
  markUnderNoise(c, lf, harmonics);
  const spurs = findSpurs(c, lf, q);
  const acc = account(c, tone, tone2, harmonics, spurs);
  const measureAt = (centreBins: number): BinRegion => {
    const k = Math.min(m - 1, Math.max(0, Math.round(centreBins)));
    const [a, b] = regionAt(c, k, inp.toneBins);
    let power = 0;
    for (let j = a; j <= b; j++) if (label[j] !== BIN_DC && label[j] !== BIN_TONE && label[j] !== BIN_TONE2) power += p[j];
    return { start: a, end: b, peakBin: k, power };
  };
  return { label, floor: fl.floor, fewBins: fl.few, spurFactor: q, dc, tone, tone2, harmonics, spurs, ...acc, measureAt };
}
