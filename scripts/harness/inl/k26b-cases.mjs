// K26b (BL892): K7p's results on their golden inputs, for check-py.mjs and check-tex.mjs (moved here by K27b): the
// weighted polynomial on the INL (trace wpoly, dash-dot), the Averaging chart's 95 % bounds (trace ci, a fill under the
// curve), Up/down's bars on up − down (a band) and the pair's Noise as its differential and common mode.
// [name, input, trace, legend label (null: the spec's own)].
export function k26bInputs(G) {
  const gc = (name) => G.goldenCases().find((g) => g.name === name);
  const inl = gc('inl-owner-all');
  const ov = inl.input().input.poly ?? [];
  const w3 = ov.find((q) => q.degree === 3) ?? ov[0];
  const WPOLY = 'Weighted polynomial, order 3 (F-test), reduced χ² 205';
  const al = gc('allan-mid');
  const ad = al.input().input.data;
  const c0 = ad.curves[0];
  const bounds = { ...ad, bounds: true, curves: [{ ...c0, ci: { alpha: 0, edf: Float64Array.from(c0.adev, () => 10), lo: Float64Array.from(c0.adev, (v) => v * 0.8), hi: Float64Array.from(c0.adev, (v) => v * 1.25), level: 0.95, beyond: 0, clipped: false, clipSigma: 5 } }, ...ad.curves.slice(1)] };
  const ud = gc('compare-updown-both');
  const lines = ud.input().input.lines.map((l) => (l.id === 'diff' ? { ...l, bars: Float64Array.from(l.values, (_, i) => 0.02 + 0.001 * (i % 7)) } : l));
  const nz = gc('compare-noise-two');
  const noise = { series: nz.input().input.noise.series.map((s, i) => ({ ...s, id: i ? 'cm' : 'diff', name: i ? 'Common mode' : 'A − B' })) };
  return [
    ['k26b-inl-wpoly', inl.input({ poly: [...ov, { ...w3, id: 'wpoly', label: WPOLY }] }), 'wpoly', WPOLY],
    ['k26b-allan-ci', al.input({ data: bounds }), 'ci', null],
    ['k26b-updown-bars', ud.input({ lines }), 'diff', null],
    ['k26b-noise-pair', nz.input({ noise }), 'cm', 'Common mode'],
  ];
}
