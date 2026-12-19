// Round 2 (step D4, decision R9) built-in Equation Layouts: junction temperature, thermal noise floor, skin depth,
// free-space path loss, dBm ↔ RMS voltage, torque and mechanical power. Every layout is solved for every variable and
// compared with values worked out here by hand from the SI constants (written beside each check), not by the engine;
// Send to Calculator must give the same value in the Notebook, and every built-in layout has its words in English and
// Bokmål. The generic round trips of every built-in layout (examples, `2 + 3`, `4.7k`) are in check-layouts.mjs.

import assert from 'node:assert/strict';

import { evaluateNotebook } from '../../../lib/calc/eval.ts';
import { BUILTIN_LAYOUTS, LAYOUT_CATEGORIES, solveLayout } from '../../../lib/calc/layouts.ts';
import { dimEqual, parseUnitExpr } from '../../../lib/calc/units.ts';
import { formatValueText, vConvert } from '../../../lib/calc/value.ts';
import { en, nb } from '../../../lib/ui/i18n/calculator.ts';

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error('     ', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

function approx(actual, expected, relTol = 1e-9, absTol = 0) {
  const diff = Math.abs(actual - expected);
  const bound = Math.max(absTol, relTol * Math.abs(expected));
  assert.ok(diff <= bound, `Expected ${expected} ± ${bound}, got ${actual} (diff=${diff})`);
}

// Constants as the SI defines them (k_B, c exact) and CODATA 2022 µ0, typed here rather than read from the engine.
const K_B = 1.380649e-23;
const C = 299792458;
const MU0 = 1.25663706127e-6;

const layout = (id) => {
  const l = BUILTIN_LAYOUTS.find((x) => x.id === id);
  assert.ok(l, `missing built-in layout ${id}`);
  return l;
};

/** Solve, check the SI value (re), and that Send to Calculator gives the same value and dimension in the Notebook. */
function solve(id, target, inputs, expectedSi, relTol = 1e-9) {
  const l = layout(id);
  const res = solveLayout(l, target, inputs);
  approx(res.value.re, expectedSi, relTol);
  assert.equal(res.value.im, 0, `${id}/${target}: imaginary part`);
  const nbRes = evaluateNotebook(res.calculatorExpr);
  const errors = nbRes.lines.filter((line) => line.kind === 'error');
  assert.equal(errors.length, 0, `${id}/${target}: ${errors.map((e) => e.error).join('; ')}\n${res.calculatorExpr}`);
  const last = nbRes.vars[target];
  assert.ok(last, `${id}/${target}: Notebook did not assign ${target}\n${res.calculatorExpr}`);
  approx(last.re, res.value.re, 1e-9);
  assert.ok(dimEqual(last.dim, res.value.dim), `${id}/${target}: Notebook dimension differs`);
  return res;
}

const NEW_IDS = [
  'junction-temperature',
  'thermal-noise-floor',
  'skin-depth',
  'free-space-path-loss',
  'dbm-vrms',
  'torque',
  'mechanical-power',
];

check('the seven R9 layouts exist in their categories, with Mechanics as a category of its own', () => {
  const expected = {
    'junction-temperature': 'power-dc',
    'thermal-noise-floor': 'rf-waves',
    'skin-depth': 'rf-waves',
    'free-space-path-loss': 'rf-waves',
    'dbm-vrms': 'decibels',
    torque: 'mechanics',
    'mechanical-power': 'mechanics',
  };
  for (const id of NEW_IDS) assert.equal(layout(id).category, expected[id], id);
  assert.ok(LAYOUT_CATEGORIES.includes('mechanics'));
  assert.equal(BUILTIN_LAYOUTS.length, 26);
  assert.equal(new Set(BUILTIN_LAYOUTS.map((l) => l.id)).size, BUILTIN_LAYOUTS.length, 'duplicate ids');
  for (const l of BUILTIN_LAYOUTS) {
    assert.ok(LAYOUT_CATEGORIES.includes(l.category), `${l.id}: category ${l.category}`);
    for (const v of l.variables) assert.ok(l.solvers?.[v.symbol], `${l.id}: no preset solver for ${v.symbol}`);
  }
});

check('junction temperature: 25 °C + 2 W · 10 K/W = 45 °C, and each other quantity back with its own unit', () => {
  // T_j = 25 °C + 20 K = 45 °C = 318.15 K.
  const tj = solve('junction-temperature', 'T_j', { T_a: '25 degC', P: '2 W', R_th: '10 K/W' }, 318.15);
  assert.equal(tj.text, '45 °C');
  assert.equal(tj.value.tempKind, 'C');
  // T_a = 45 °C − 20 K = 25 °C.
  const ta = solve('junction-temperature', 'T_a', { T_j: '45 degC', P: '2 W', R_th: '10 K/W' }, 298.15);
  assert.equal(ta.text, '25 °C');
  // P = (45 °C − 25 °C) / 10 K/W = 20 K / 10 K/W = 2 W (a difference of temperatures, not 318.15 − 298.15 by luck).
  assert.equal(solve('junction-temperature', 'P', { T_j: '45 degC', T_a: '25 degC', R_th: '10 K/W' }, 2).text, '2 W');
  // R_th = 20 K / 2 W = 10 K/W.
  assert.equal(solve('junction-temperature', 'R_th', { T_j: '45 degC', T_a: '25 degC', P: '2 W' }, 10).text, '10 K/W');
  // Bare numbers take the default units (°C, W, K/W); °C/W and kelvin inputs mix: 300 K + 0.5 W · 40 °C/W = 320 K = 46.85 °C.
  assert.equal(solve('junction-temperature', 'T_j', { T_a: '25', P: '2', R_th: '10' }, 318.15).text, '45 °C');
  assert.equal(solve('junction-temperature', 'T_j', { T_a: '300 K', P: '0.5 W', R_th: '40 degC/W' }, 320).text, '46.85 °C');
  // °F ambient: 77 °F = 25 °C = 298.15 K, + 20 K.
  approx(solve('junction-temperature', 'T_j', { T_a: '77 degF', P: '2 W', R_th: '10 K/W' }, 318.15, 1e-12).value.re, 318.15, 1e-12);
});

check('thermal noise floor: kTB at 290 K is −173.975 dBm in 1 Hz and −113.975 dBm in 1 MHz; T and B back', () => {
  // 1.380649e−23 · 290 · 1e6 = 4.0038821e−15 W; in dBm: 10·log10(4.0038821e−15 / 1e−3) = −113.97518719.
  const pW = K_B * 290 * 1e6;
  const dBm = 10 * Math.log10(pW / 1e-3);
  approx(dBm, -113.97518719, 1e-9);
  const pn = solve('thermal-noise-floor', 'P_n', { T: '290 K', B: '1 MHz' }, dBm);
  assert.equal(pn.value.logKind, 'dBm');
  assert.equal(pn.text, '−113.975 dBm');
  // 1 Hz: 10·log10(1.380649e−23 · 290 / 1e−3) = −173.97518719 dBm.
  assert.equal(solve('thermal-noise-floor', 'P_n', { T: '290', B: '1' }, dBm - 60).text, '−173.975 dBm');
  // Back from a level in dBm and from a power in W alike.
  approx(solve('thermal-noise-floor', 'T', { P_n: `${dBm} dBm`, B: '1 MHz' }, 290).value.re, 290, 1e-9);
  approx(solve('thermal-noise-floor', 'T', { P_n: `${pW} W`, B: '1 MHz' }, 290).value.re, 290, 1e-9);
  const b = solve('thermal-noise-floor', 'B', { P_n: `${dBm}`, T: '290 K' }, 1e6);
  assert.equal(b.text, '1 MHz');
  // 300 K in 10 kHz: 1.380649e−23 · 300 · 1e4 = 4.141947e−17 W = −133.8277 dBm.
  solve('thermal-noise-floor', 'P_n', { T: '300 K', B: '10 kHz' }, 10 * Math.log10((K_B * 300 * 1e4) / 1e-3));
});

check('skin depth: copper (58 MS/m) at 1 MHz is 66.0855 µm; f, σ and µr back', () => {
  // 1/√(π · 1e6 · 1.25663706127e−6 · 1 · 5.8e7) = 1/√(2.2897482e8) = 6.6085493e−5 m.
  const delta = 1 / Math.sqrt(Math.PI * 1e6 * MU0 * 1 * 5.8e7);
  approx(delta, 6.6085493e-5, 1e-7);
  const d = solve('skin-depth', 'delta', { f: '1 MHz', sigma: '58 MS/m', mu_r: '1' }, delta);
  assert.equal(d.text, '66.0855 µm');
  assert.equal(solve('skin-depth', 'f', { delta: `${delta} m`, sigma: '58 MS/m', mu_r: '1' }, 1e6).text, '1 MHz');
  assert.equal(solve('skin-depth', 'sigma', { delta: `${delta} m`, f: '1 MHz', mu_r: '1' }, 5.8e7).text, '58 MS/m');
  approx(solve('skin-depth', 'mu_r', { delta: `${delta} m`, f: '1 MHz', sigma: '58 MS/m' }, 1).value.re, 1, 1e-9);
  // Aluminium (σ = 1/26.5 nΩ·m) at 50 Hz with µr = 1: 1/√(π · 50 · µ0 · 3.7736e7) = 11.585 mm.
  const al = 1 / Math.sqrt(Math.PI * 50 * MU0 * (1 / 26.5e-9));
  solve('skin-depth', 'delta', { f: '50 Hz', sigma: '1/(26.5 nOhm*m)', mu_r: '1' }, al);
  // µr = 100 shrinks δ tenfold; bare numbers take Hz and S/m.
  solve('skin-depth', 'delta', { f: '1e6', sigma: '5.8e7', mu_r: '100' }, delta / 10);
});

check('free-space path loss: 1 km at 2.4 GHz is 100.052 dB; d and f back', () => {
  // 4π · 1000 · 2.4e9 / 299792458 = 100600.47; 20·log10(100600.47) = 100.0520081 dB.
  const ratio = (4 * Math.PI * 1000 * 2.4e9) / C;
  const fspl = 20 * Math.log10(ratio);
  approx(fspl, 100.0520081, 1e-8);
  const r = solve('free-space-path-loss', 'FSPL', { d: '1 km', f: '2.4 GHz' }, fspl);
  assert.equal(r.value.logKind, 'dB');
  assert.equal(r.text, '100.052 dB');
  assert.equal(solve('free-space-path-loss', 'd', { FSPL: `${fspl} dB`, f: '2.4 GHz' }, 1000).text, '1 km');
  assert.equal(solve('free-space-path-loss', 'f', { FSPL: `${fspl}`, d: '1 km' }, 2.4e9).text, '2.4 GHz');
  // 10 m at 433 MHz: 20·log10(4π · 10 · 433e6 / c) = 45.1798 dB.
  solve('free-space-path-loss', 'FSPL', { d: '10 m', f: '433 MHz' }, 20 * Math.log10((4 * Math.PI * 10 * 433e6) / C));
});

check('dBm ↔ RMS voltage: 0 dBm in 50 Ω is 223.607 mV, 1 V is 13.0103 dBm; R back', () => {
  // √(1e−3 W · 50 Ω) = 0.2236068 V.
  const v = solve('dbm-vrms', 'V_rms', { P_dBm: '0 dBm', R: '50 Ohm' }, Math.sqrt(1e-3 * 50));
  assert.equal(v.text, '223.607 mV');
  // 1 V² / 50 Ω = 20 mW = 10·log10(20) dBm = 13.0103 dBm.
  const p = solve('dbm-vrms', 'P_dBm', { V_rms: '1 V', R: '50 Ohm' }, 10 * Math.log10(20));
  assert.equal(p.value.logKind, 'dBm');
  assert.equal(p.text, '13.0103 dBm');
  // 1 V at 13.0103 dBm (exact) → 50 Ω; 0 dBm in 75 Ω: √(1e−3 W · 75 Ω) = √0.075 V = 273.861 mV.
  assert.equal(solve('dbm-vrms', 'R', { P_dBm: `${10 * Math.log10(20)}`, V_rms: '1 V' }, 50).text, '50 Ω');
  assert.equal(solve('dbm-vrms', 'V_rms', { P_dBm: '0', R: '75' }, Math.sqrt(0.075)).text, '273.861 mV');
  // −10 dBm in 50 Ω: √(1e−4 · 50) = 70.7107 mV.
  assert.equal(solve('dbm-vrms', 'V_rms', { P_dBm: '-10 dBm', R: '50 Ohm' }, Math.sqrt(5e-3)).text, '70.7107 mV');
});

check('torque: 10 N on 0.5 m is 5 N·m (a torque, not 5 J); F and r back', () => {
  const t = solve('torque', 'tau', { F: '10 N', r: '0.5 m' }, 5);
  assert.equal(t.text, '5 N·m');
  assert.equal(t.value.torque, true);
  // 5 N·m / 0.5 m = 10 N; 5 N·m / 10 N = 0.5 m.
  assert.equal(solve('torque', 'F', { tau: '5 N*m', r: '0.5 m' }, 10).text, '10 N');
  assert.equal(solve('torque', 'r', { tau: '5 N*m', F: '10 N' }, 0.5).text, '500 mm');
  // Inch-pounds in: 10 in·lbf = 10 · 0.0254 m · 4.4482216152605 N = 1.12984829 N·m; on 0.1 m that is 11.2984829 N.
  solve('torque', 'F', { tau: '10 in*lbf', r: '0.1 m' }, (10 * 0.0254 * 4.4482216152605) / 0.1);
});

check('mechanical power: 1 N·m at 1000 rpm is 104.72 W; ω comes back in rad/s and τ as a torque', () => {
  // ω = 1000 rev/min · 2π rad/rev / 60 s/min = 104.7197551 rad/s; P = 1 N·m · ω = 104.7197551 W.
  const w = (1000 * 2 * Math.PI) / 60;
  approx(w, 104.7197551, 1e-9);
  assert.equal(solve('mechanical-power', 'P', { tau: '1 N*m', omega: '1000 rpm' }, w).text, '104.72 W');
  // The same speed typed in rad/s, as a bare number (default rad/s), and in Hz (16.6667 rev/s).
  solve('mechanical-power', 'P', { tau: '1 N*m', omega: `${w} rad/s` }, w);
  solve('mechanical-power', 'P', { tau: '1', omega: `${w}` }, w);
  solve('mechanical-power', 'P', { tau: '1 N*m', omega: `${1000 / 60} Hz` }, w);
  // ω = P / τ in rad/s (not Hz): 104.7197551 W / 1 N·m; shown in rpm it is 1000 rpm.
  const om = solve('mechanical-power', 'omega', { P: `${w} W`, tau: '1 N*m' }, w);
  assert.equal(om.value.angularFreq, true);
  assert.equal(om.text, '104.72 rad/s');
  assert.equal(formatValueText(vConvert(om.value, parseUnitExpr('rpm'))), '1000 rpm');
  // τ = P / ω with ω in rpm: 104.7197551 W / 104.7197551 rad/s = 1 N·m.
  const tq = solve('mechanical-power', 'tau', { P: `${w} W`, omega: '1000 rpm' }, 1);
  assert.equal(tq.text, '1 N·m');
  assert.equal(tq.value.torque, true);
  // 5 kW at 3000 rpm: τ = 5000 / (3000 · 2π / 60) = 15.9155 N·m.
  solve('mechanical-power', 'tau', { P: '5 kW', omega: '3000 rpm' }, 5000 / ((3000 * 2 * Math.PI) / 60));
});

check('the examples of the R9 layouts give round results for every variable', () => {
  const shown = {
    'junction-temperature': { T_j: '45 °C', T_a: '25 °C', P: '2 W', R_th: '10 K/W' },
    'thermal-noise-floor': { P_n: '−113.975 dBm', T: '290 K', B: '1 MHz' },
    'skin-depth': { delta: '66.0855 µm', f: '1 MHz', sigma: '58 MS/m', mu_r: '1' },
    'free-space-path-loss': { FSPL: '100.052 dB', d: '1 km', f: '2.4 GHz' },
    'dbm-vrms': { P_dBm: '13.0103 dBm', V_rms: '1 V', R: '50 Ω' },
    torque: { tau: '5 N·m', F: '10 N', r: '500 mm' },
    'mechanical-power': { P: '104.72 W', tau: '1 N·m', omega: '104.72 rad/s' },
  };
  for (const id of NEW_IDS) {
    const l = layout(id);
    const inputs = Object.fromEntries(l.variables.map((v) => [v.symbol, v.example]));
    for (const v of l.variables) {
      assert.equal(solveLayout(l, v.symbol, inputs).text, shown[id][v.symbol], `${id}/${v.symbol}`);
    }
  }
});

check('every built-in layout has its name, description and variable labels in English and Bokmål', () => {
  for (const dict of [en, nb]) {
    assert.ok(dict['calc.layouts.cat.mechanics']);
    for (const l of BUILTIN_LAYOUTS) {
      assert.ok(dict[`calc.preset.${l.id}.name`], `${l.id}: name`);
      assert.ok(dict[`calc.preset.${l.id}.desc`], `${l.id}: desc`);
      for (const v of l.variables) {
        // The page's lookup: the layout's own label, the two special cases, then the symbol's shared label.
        const special = { 'box-volume.V': 'V_vol', 'voltage-divider.R_1': 'R_1_top', 'voltage-divider.R_2': 'R_2_bot' };
        const own = dict[`calc.varLabel.${l.id}.${v.symbol}`];
        const shared = dict[`calc.varLabel.${special[`${l.id}.${v.symbol}`] ?? v.symbol}`];
        assert.ok(own || shared, `${l.id}: no label for ${v.symbol}`);
      }
    }
  }
  // The English label shown is the layout's own fallback label (same words), for the new layouts.
  for (const id of NEW_IDS) {
    for (const v of layout(id).variables) {
      const label = en[`calc.varLabel.${id}.${v.symbol}`] ?? en[`calc.varLabel.${v.symbol}`];
      assert.equal(label, v.label, `${id}/${v.symbol}`);
    }
    assert.equal(en[`calc.preset.${id}.name`], layout(id).name);
    assert.equal(en[`calc.preset.${id}.desc`], layout(id).description);
  }
});

console.log(`check-layouts-2: ${passed} checks passed.`);
