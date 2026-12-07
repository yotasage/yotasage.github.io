// N6: Bode data of loops with known margins, as an ngspice-style ASCII `.raw` (complex AC sweep), which the plotter
// reads as v(out) [dB] and v(out) [deg] and opens in Bode lanes with log X (X4). The response is computed as a complex
// number (the reader takes 20·log10|L| and atan2), the analytic margins from closed forms and a bisection:
//   second order  L(s) = K / (s (s/ω1 + 1)):            no phase crossover (GM infinite), PM = 90° − atan(ωc/ω1)
//   third order   L(s) = K / (s (s/ω1 + 1)(s/ω2 + 1)):  ω180 = √(ω1 ω2), GM = −20·log10|L(jω180)|, PM = 180° + ∠L(jωc)
// Used by generate.mjs (gen-bode-2nd.raw, gen-bode-3rd.raw), check-bode.mjs and ui-bode.mjs (which open the text
// made here, so they do not need the generated files).

const TAU = 2 * Math.PI;

export const BODE_LOOPS = {
  'gen-bode-2nd': { K: TAU * 200, w1: TAU * 100, w2: Infinity, text: 'K = 2pi*200, w1 = 2pi*100' },
  'gen-bode-3rd': { K: TAU * 1000, w1: TAU * 1000, w2: TAU * 10_000, text: 'K = 2pi*1k, w1 = 2pi*1k, w2 = 2pi*10k' },
};

/** L(jω) as [re, im]. */
export function loopAt(L, w) {
  // Denominator jω (1 + jω/ω1)(1 + jω/ω2).
  let re = 0;
  let im = w;
  const mul = (a, b) => {
    const r = re * a - im * b;
    im = re * b + im * a;
    re = r;
  };
  mul(1, w / L.w1);
  if (L.w2 !== Infinity) mul(1, w / L.w2);
  const d = re * re + im * im;
  return [(L.K * re) / d, (-L.K * im) / d];
}

const magAt = (L, w) => Math.hypot(...loopAt(L, w));
const phaseAt = (L, w) => -90 - (Math.atan(w / L.w1) * 180) / Math.PI - (L.w2 === Infinity ? 0 : (Math.atan(w / L.w2) * 180) / Math.PI);

/** The analytic margins: { pm (deg), fc (Hz), gm (dB) | null, f180 (Hz) | null }. */
export function bodeAnalytic(L) {
  let lo = Math.log(1e-3);
  let hi = Math.log(1e9);
  for (let k = 0; k < 200; k++) {
    const mid = 0.5 * (lo + hi);
    if (magAt(L, Math.exp(mid)) > 1) lo = mid;
    else hi = mid;
  }
  const wc = Math.exp(0.5 * (lo + hi));
  const pm = 180 + phaseAt(L, wc);
  if (L.w2 === Infinity) return { pm, fc: wc / TAU, gm: null, f180: null };
  const w180 = Math.sqrt(L.w1 * L.w2);
  return { pm, fc: wc / TAU, gm: -20 * Math.log10(magAt(L, w180)), f180: w180 / TAU };
}

/** The frequencies: 10^d0 to 10^d1 Hz, `perDecade` points a decade. */
export function bodeFreqs(perDecade = 50, d0 = 0, d1 = 6) {
  const n = (d1 - d0) * perDecade + 1;
  return Float64Array.from({ length: n }, (_, i) => 10 ** (d0 + i / perDecade));
}

/** The ngspice ASCII `.raw` of loop `name` (one complex variable v(out) beside the frequency). */
export function bodeRawText(name, perDecade = 50) {
  const L = BODE_LOOPS[name];
  const f = bodeFreqs(perDecade);
  const out = [
    `Title: * ${name} (plotter harness, N6): ${L.w2 === Infinity ? 'L(s) = K/(s(s/w1+1))' : 'L(s) = K/(s(s/w1+1)(s/w2+1))'}, ${L.text}`,
    'Date: Mon Dec  7 12:00:00  2026',
    'Plotname: AC Analysis',
    'Flags: complex',
    'No. Variables: 2',
    `No. Points: ${f.length}`,
    'Variables:',
    '\t0\tfrequency\tfrequency\tgrid=3',
    '\t1\tv(out)\tvoltage',
    'Values:',
  ];
  for (let i = 0; i < f.length; i++) {
    const [re, im] = loopAt(L, TAU * f[i]);
    out.push(`${i}\t\t${f[i].toExponential(15)},0.000000000000000e+00`, `\t${re.toExponential(15)},${im.toExponential(15)}`);
  }
  return `${out.join('\n')}\n`;
}
