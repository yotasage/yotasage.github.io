// Step E1 of docs/inl-dnl/milestones-7.md (D87): the Export tab's palettes against their published values, the
// colour-blind simulation against Machado et al.'s matrices and numpy's values (cvd-reference.json, made by
// scripts/harness/inl/cvd_ref.py), CIEDE2000 against Sharma, Wu and Dalal's 34 test pairs, and closePairs.
import assert from 'node:assert/strict';
import test from 'node:test';
import ref from './cvd-reference.json';
import {
  closePairs, deltaE00, GREYS, hexOf, labOf, MACHADO_1, OKABE_ITO_COLOURS, PALETTE_IDS, paletteOf, parseColour, simulate, TOL_BRIGHT, TOL_MUTED, type Lab, type Rgb, type Vision,
} from './palettes';

const rgb255 = (r: number, g: number, b: number): string => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

test('palettes: Okabe & Ito as published (jfly.uni-koeln.de/color, Fig. 16, RGB 0-255), in the site order with black last', () => {
  const published: Record<string, string> = {
    black: rgb255(0, 0, 0), orange: rgb255(230, 159, 0), skyBlue: rgb255(86, 180, 233), bluishGreen: rgb255(0, 158, 115),
    yellow: rgb255(240, 228, 66), blue: rgb255(0, 114, 178), vermilion: rgb255(213, 94, 0), reddishPurple: rgb255(204, 121, 167),
  };
  const p = published;
  assert.deepEqual([...OKABE_ITO_COLOURS], [p.blue, p.vermilion, p.bluishGreen, p.reddishPurple, p.orange, p.skyBlue, p.yellow, p.black]);
});

test('palettes: Paul Tol bright and muted as published (sronpersonalpages.nl/~pault), in his order', () => {
  assert.deepEqual([...TOL_BRIGHT], ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377', '#BBBBBB']);
  assert.deepEqual([...TOL_MUTED], ['#CC6677', '#332288', '#DDCC77', '#117733', '#88CCEE', '#882255', '#44AA99', '#999933', '#AA4499']);
});

test('palettes: paletteOf gives n entries; colours cycle with the next dash; grey and black tell every trace apart', () => {
  for (const id of PALETTE_IDS) for (const n of [0, 1, 7, 40]) assert.equal(paletteOf(id, n).length, n, `${id} ${n}`);
  assert.ok(paletteOf('analyser', 5).every((e) => e.colour === null && !e.dash && !e.marker));
  const oi = paletteOf('okabe-ito', 17);
  assert.equal(oi[0].colour, '#0072B2');
  assert.equal(oi[0].dash, undefined);
  assert.equal(oi[8].colour, '#0072B2');
  assert.equal(oi[8].dash, 'dashed');
  assert.equal(oi[16].dash, 'dotted');
  const tb = paletteOf('tol-bright', 28);
  assert.equal(new Set(tb.map((e) => `${e.colour}|${e.dash ?? 'solid'}`)).size, 28, 'unique over 4 rounds');
  const g = paletteOf('grey', 20);
  assert.ok(g.slice(0, 4).every((e, i) => e.colour === GREYS[i]));
  assert.equal(new Set(g.slice(0, 16).map((e) => `${e.colour}|${e.dash}`)).size, 16);
  assert.equal(new Set(g.map((e) => `${e.colour}|${e.dash}|${e.marker}`)).size, 20);
  assert.ok(g.every((e) => e.dash && e.marker && e.marker !== 'none'));
  const b = paletteOf('black', 20);
  assert.ok(b.every((e) => e.colour === '#000000'));
  assert.equal(new Set(b.map((e) => `${e.dash}|${e.marker}`)).size, 20);
  assert.deepEqual(paletteOf('okabe-ito', -3), []);
  assert.deepEqual(paletteOf('okabe-ito', Number.NaN), []);
});

test('palettes: parseColour and hexOf', () => {
  assert.deepEqual(parseColour('#fff'), [1, 1, 1]);
  assert.deepEqual(parseColour('#00000080'), [0, 0, 0]);
  assert.deepEqual(parseColour('rgb(255, 0, 0)'), [1, 0, 0]);
  assert.deepEqual(parseColour('rgba(0 255 0 / 0.5)'), [0, 1, 0]);
  assert.deepEqual(parseColour('rgb(100%, 50%, 0%)'), [1, 0.5, 0]);
  for (const bad of ['', 'red', '#12', '#12345', 'rgb(1,2)', 'url(x)']) assert.equal(parseColour(bad), null, bad);
  assert.equal(hexOf([1, 0.5, 0]), '#ff8000');
  assert.equal(hexOf([2, -1, 0]), '#ff0000');
});

test('palettes: the Machado matrices are the paper\'s Table 1 at severity 1.0 (row-major, as numpy\'s fixture)', () => {
  // Machado, Oliveira and Fernandes (2009), Table 1, the row "1.0" (their page CVD_Simulation.html).
  const paper = {
    protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881],
    tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900],
  };
  for (const k of ['protan', 'deutan', 'tritan'] as const) {
    assert.deepEqual([...MACHADO_1[k]], paper[k], k);
    assert.deepEqual(ref.machado[k].flat(), paper[k], `fixture ${k}`);
    // Each row sums to about 1, so white stays white (the paper's normalisation).
    for (let r = 0; r < 3; r++) assert.ok(Math.abs(paper[k][3 * r] + paper[k][3 * r + 1] + paper[k][3 * r + 2] - 1) < 1e-5, `${k} row ${r}`);
  }
});

test('palettes: simulate and labOf agree with numpy on every reference colour (1e-9)', () => {
  assert.ok(ref.colours.length >= 30);
  for (const row of ref.colours) {
    const c = parseColour(row.hex)!;
    for (const v of ['protan', 'deutan', 'tritan'] as const) {
      const s = simulate(c, v);
      const want = row[v] as number[];
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(s[i] - want[i]) < 1e-9, `${row.hex} ${v}[${i}] ${s[i]} vs ${want[i]}`);
    }
    const g = simulate(c, 'grey');
    assert.ok(Math.abs(g[0] - row.grey) < 1e-9 && g[0] === g[1] && g[1] === g[2], `${row.hex} grey`);
    const L = labOf(c);
    assert.ok(Math.abs(L.L - row.lab[0]) < 1e-9 && Math.abs(L.a - row.lab[1]) < 1e-9 && Math.abs(L.b - row.lab[2]) < 1e-9, `${row.hex} lab`);
  }
  assert.deepEqual(simulate([0.2, 0.4, 0.6], 'normal'), [0.2, 0.4, 0.6]);
  const w = labOf([1, 1, 1]);
  assert.ok(Math.abs(w.L - 100) < 1e-9 && Math.abs(w.a) < 1e-9 && Math.abs(w.b) < 1e-9, 'white is L* 100, a* = b* = 0');
  // Red and green, far apart to a trichromat, fall close together with protanopia and deuteranopia.
  const red: Rgb = [0.8, 0.2, 0.1], green: Rgb = [0.3, 0.6, 0.1];
  const d = (v: Vision) => deltaE00(labOf(simulate(red, v)), labOf(simulate(green, v)));
  assert.ok(d('normal') > 40 && d('deutan') < d('normal') / 2, `${d('normal')} ${d('deutan')}`);
});

// Sharma, Wu and Dalal (2005), the 34 pairs of their test data (ciede2000testdata.txt): L1 a1 b1 L2 a2 b2 ΔE00.
const SHARMA: readonly (readonly number[])[] = [
  [50.0, 2.6772, -79.7751, 50.0, 0.0, -82.7485, 2.0425],
  [50.0, 3.1571, -77.2803, 50.0, 0.0, -82.7485, 2.8615],
  [50.0, 2.8361, -74.02, 50.0, 0.0, -82.7485, 3.4412],
  [50.0, -1.3802, -84.2814, 50.0, 0.0, -82.7485, 1.0],
  [50.0, -1.1848, -84.8006, 50.0, 0.0, -82.7485, 1.0],
  [50.0, -0.9009, -85.5211, 50.0, 0.0, -82.7485, 1.0],
  [50.0, 0.0, 0.0, 50.0, -1.0, 2.0, 2.3669],
  [50.0, -1.0, 2.0, 50.0, 0.0, 0.0, 2.3669],
  [50.0, 2.49, -0.001, 50.0, -2.49, 0.0009, 7.1792],
  [50.0, 2.49, -0.001, 50.0, -2.49, 0.001, 7.1792],
  [50.0, 2.49, -0.001, 50.0, -2.49, 0.0011, 7.2195],
  [50.0, 2.49, -0.001, 50.0, -2.49, 0.0012, 7.2195],
  [50.0, -0.001, 2.49, 50.0, 0.0009, -2.49, 4.8045],
  [50.0, -0.001, 2.49, 50.0, 0.001, -2.49, 4.8045],
  [50.0, -0.001, 2.49, 50.0, 0.0011, -2.49, 4.7461],
  [50.0, 2.5, 0.0, 50.0, 0.0, -2.5, 4.3065],
  [50.0, 2.5, 0.0, 73.0, 25.0, -18.0, 27.1492],
  [50.0, 2.5, 0.0, 61.0, -5.0, 29.0, 22.8977],
  [50.0, 2.5, 0.0, 56.0, -27.0, -3.0, 31.903],
  [50.0, 2.5, 0.0, 58.0, 24.0, 15.0, 19.4535],
  [50.0, 2.5, 0.0, 50.0, 3.1736, 0.5854, 1.0],
  [50.0, 2.5, 0.0, 50.0, 3.2972, 0.0, 1.0],
  [50.0, 2.5, 0.0, 50.0, 1.8634, 0.5757, 1.0],
  [50.0, 2.5, 0.0, 50.0, 3.2592, 0.335, 1.0],
  [60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387, 1.2644],
  [63.0109, -31.0961, -5.8663, 62.8187, -29.7946, -4.0864, 1.263],
  [61.2901, 3.7196, -5.3901, 61.4292, 2.248, -4.962, 1.8731],
  [35.0831, -44.1164, 3.7933, 35.0232, -40.0716, 1.5901, 1.8645],
  [22.7233, 20.0904, -46.694, 23.0331, 14.973, -42.5619, 2.0373],
  [36.4612, 47.858, 18.3852, 36.2715, 50.5065, 21.2231, 1.4146],
  [90.8027, -2.0831, 1.441, 91.1528, -1.6435, 0.0447, 1.4441],
  [90.9257, -0.5406, -0.9208, 88.6381, -0.8985, -0.7239, 1.5381],
  [6.7747, -0.2908, -2.4247, 5.8714, -0.0985, -2.2286, 0.6377],
  [2.0776, 0.0795, -1.135, 0.9033, -0.0636, -0.5514, 0.9082],
];

test('palettes: deltaE00 gives Sharma, Wu and Dalal\'s 34 test pairs to 1e-4, both ways round', () => {
  assert.equal(SHARMA.length, 34);
  for (let i = 0; i < SHARMA.length; i++) {
    const [L1, a1, b1, L2, a2, b2, want] = SHARMA[i];
    const p: Lab = { L: L1, a: a1, b: b1 }, q: Lab = { L: L2, a: a2, b: b2 };
    const got = deltaE00(p, q);
    // The published values are rounded to 4 decimals: within half a unit of the last place, plus 1e-4's margin.
    assert.ok(Math.abs(got - want) <= 0.5e-4 + 1e-12, `pair ${i + 1}: ${got} vs ${want}`);
    assert.ok(Math.abs(deltaE00(q, p) - got) < 1e-12, `pair ${i + 1} symmetric`);
  }
  assert.equal(deltaE00({ L: 40, a: 10, b: -5 }, { L: 40, a: 10, b: -5 }), 0);
});

test('palettes: closePairs names close pairs per vision, closest first, and skips pairs a dash or marker tells apart', () => {
  // Okabe-Ito's first seven never come closer than ΔE00 10 for a trichromat.
  assert.deepEqual(closePairs(OKABE_ITO_COLOURS.slice(0, 7), 10, ['normal']), []);
  // The same colour twice: close in every vision, at 0.
  const same = closePairs(['#336699', '#336699']);
  assert.equal(same.length, 5);
  assert.ok(same.every((p) => p.a === 0 && p.b === 1 && p.dE < 1e-9));
  // Red and green: apart for a trichromat, together for a deuteranope.
  const rg = closePairs(['#D62728', '#2CA02C'], 10);
  assert.ok(!rg.some((p) => p.vision === 'normal'));
  assert.ok(rg.some((p) => p.vision === 'deutan' || p.vision === 'protan'), JSON.stringify(rg));
  for (let i = 1; i < rg.length; i++) assert.ok(rg[i - 1].dE <= rg[i].dE);
  // Black twice, told apart by dash or marker: not named.
  assert.deepEqual(closePairs([{ colour: '#000', dash: 'solid' }, { colour: '#000', dash: 'dashed' }]), []);
  assert.deepEqual(closePairs([{ colour: '#000', marker: 'circle' }, { colour: '#000', marker: 'square' }]), []);
  assert.equal(closePairs([{ colour: '#000' }, '#000000']).length, 5);
  // The black palette's traces are all told apart; the greyscale palette's greys never come within 10.
  assert.deepEqual(closePairs(paletteOf('black', 20).map((e) => ({ colour: e.colour!, dash: e.dash, marker: e.marker }))), []);
  assert.deepEqual(closePairs([...GREYS]), []);
  // Unreadable colours are left out.
  assert.deepEqual(closePairs(['nope', '#000', 'url(x)']), []);
  // A larger limit names more.
  assert.ok(closePairs(TOL_MUTED.slice(), 30).length > closePairs(TOL_MUTED.slice(), 10).length);
});
