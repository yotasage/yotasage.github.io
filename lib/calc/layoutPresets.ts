// Built-in Equation Layout presets for the Smart Calculator (`BUILTIN_LAYOUTS`), re-exported by `./layouts`.
// Each preset has an explicit solver per variable; the harness (`scripts/harness/calc/check-layouts*.mjs`) solves every
// one for every variable. Framework-free; zero external dependencies; no node:* imports.

import type { SmartCalcLayoutV1 } from './layouts';


const preset = (l: Omit<SmartCalcLayoutV1, 'schemaVersion' | 'builtIn'>): SmartCalcLayoutV1 => ({
  schemaVersion: 1,
  builtIn: true,
  ...l,
});

export const BUILTIN_LAYOUTS: readonly SmartCalcLayoutV1[] = [
  // RC & RLC
  preset({
    id: 'rc-time-constant',
    name: 'RC Time Constant',
    category: 'rc-rlc',
    description: 'Time constant of a first-order RC circuit.',
    equation: 'tau = R * C',
    latex: '\\tau = R \\cdot C',
    variables: [
      { symbol: 'tau', label: 'Time constant (τ)', defaultUnit: 's', example: '1 us' },
      { symbol: 'R', label: 'Resistance (R)', defaultUnit: 'ohm', example: '10 kOhm' },
      { symbol: 'C', label: 'Capacitance (C)', defaultUnit: 'F', example: '100 pF' },
    ],
    solvers: {
      tau: { expr: 'R * C', latex: '\\tau = R \\cdot C' },
      R: { expr: 'tau / C', latex: 'R = \\frac{\\tau}{C}' },
      C: { expr: 'tau / R', latex: 'C = \\frac{\\tau}{R}' },
    },
  }),
  preset({
    id: 'rc-cutoff',
    name: 'RC Cutoff Frequency',
    category: 'rc-rlc',
    description: '−3 dB corner frequency of a first-order RC filter.',
    equation: 'f_c = 1 / (2 * pi * R * C)',
    latex: 'f_c = \\frac{1}{2\\pi R C}',
    variables: [
      { symbol: 'f_c', label: 'Cutoff frequency (f_c)', defaultUnit: 'Hz', example: '159.15 kHz' },
      { symbol: 'R', label: 'Resistance (R)', defaultUnit: 'ohm', example: '10 kOhm' },
      { symbol: 'C', label: 'Capacitance (C)', defaultUnit: 'F', example: '100 pF' },
    ],
    solvers: {
      f_c: { expr: '1 / (2 * pi * R * C)', latex: 'f_c = \\frac{1}{2\\pi R C}' },
      R: { expr: '1 / (2 * pi * f_c * C)', latex: 'R = \\frac{1}{2\\pi f_c C}' },
      C: { expr: '1 / (2 * pi * f_c * R)', latex: 'C = \\frac{1}{2\\pi f_c R}' },
    },
  }),
  preset({
    id: 'rl-time-constant',
    name: 'RL Time Constant',
    category: 'rc-rlc',
    description: 'Time constant of a first-order RL circuit.',
    equation: 'tau = L / R',
    latex: '\\tau = \\frac{L}{R}',
    variables: [
      { symbol: 'tau', label: 'Time constant (τ)', defaultUnit: 's', example: '200 ns' },
      { symbol: 'L', label: 'Inductance (L)', defaultUnit: 'H', example: '10 uH' },
      { symbol: 'R', label: 'Resistance (R)', defaultUnit: 'ohm', example: '50 ohm' },
    ],
    solvers: {
      tau: { expr: 'L / R', latex: '\\tau = \\frac{L}{R}' },
      L: { expr: 'tau * R', latex: 'L = \\tau \\cdot R' },
      R: { expr: 'L / tau', latex: 'R = \\frac{L}{\\tau}' },
    },
  }),
  preset({
    id: 'lc-resonance',
    name: 'LC Resonant Frequency',
    category: 'rc-rlc',
    description: 'Resonant frequency of an ideal series or parallel LC tank.',
    equation: 'f_0 = 1 / (2 * pi * sqrt(L * C))',
    latex: 'f_0 = \\frac{1}{2\\pi\\sqrt{LC}}',
    variables: [
      { symbol: 'f_0', label: 'Resonant frequency (f₀)', defaultUnit: 'Hz', example: '15.915 MHz' },
      { symbol: 'L', label: 'Inductance (L)', defaultUnit: 'H', example: '1 uH' },
      { symbol: 'C', label: 'Capacitance (C)', defaultUnit: 'F', example: '100 pF' },
    ],
    solvers: {
      f_0: { expr: '1 / (2 * pi * sqrt(L * C))', latex: 'f_0 = \\frac{1}{2\\pi\\sqrt{LC}}' },
      L: { expr: '1 / ((2 * pi * f_0)^2 * C)', latex: 'L = \\frac{1}{(2\\pi f_0)^2 C}' },
      C: { expr: '1 / ((2 * pi * f_0)^2 * L)', latex: 'C = \\frac{1}{(2\\pi f_0)^2 L}' },
    },
  }),
  preset({
    id: 'capacitive-reactance',
    name: 'Capacitive Reactance',
    category: 'rc-rlc',
    description: 'Magnitude of capacitive reactance X_C at frequency f.',
    equation: 'X_C = 1 / (2 * pi * f * C)',
    latex: 'X_C = \\frac{1}{2\\pi f C}',
    variables: [
      { symbol: 'X_C', label: 'Reactance (X_C)', defaultUnit: 'ohm', example: '1.592 kOhm' },
      { symbol: 'f', label: 'Frequency (f)', defaultUnit: 'Hz', example: '1 MHz' },
      { symbol: 'C', label: 'Capacitance (C)', defaultUnit: 'F', example: '100 pF' },
    ],
    solvers: {
      X_C: { expr: '1 / (2 * pi * f * C)', latex: 'X_C = \\frac{1}{2\\pi f C}' },
      f: { expr: '1 / (2 * pi * X_C * C)', latex: 'f = \\frac{1}{2\\pi X_C C}' },
      C: { expr: '1 / (2 * pi * f * X_C)', latex: 'C = \\frac{1}{2\\pi f X_C}' },
    },
  }),
  preset({
    id: 'inductive-reactance',
    name: 'Inductive Reactance',
    category: 'rc-rlc',
    description: 'Magnitude of inductive reactance X_L at frequency f.',
    equation: 'X_L = 2 * pi * f * L',
    latex: 'X_L = 2\\pi f L',
    variables: [
      { symbol: 'X_L', label: 'Reactance (X_L)', defaultUnit: 'ohm', example: '62.83 ohm' },
      { symbol: 'f', label: 'Frequency (f)', defaultUnit: 'Hz', example: '10 MHz' },
      { symbol: 'L', label: 'Inductance (L)', defaultUnit: 'H', example: '1 uH' },
    ],
    solvers: {
      X_L: { expr: '2 * pi * f * L', latex: 'X_L = 2\\pi f L' },
      f: { expr: 'X_L / (2 * pi * L)', latex: 'f = \\frac{X_L}{2\\pi L}' },
      L: { expr: 'X_L / (2 * pi * f)', latex: 'L = \\frac{X_L}{2\\pi f}' },
    },
  }),

  // RF & Waves
  preset({
    id: 'period-frequency',
    name: 'Period & Frequency',
    category: 'rf-waves',
    description: 'Reciprocal relationship between period T and frequency f.',
    equation: 'T = 1 / f',
    latex: 'T = \\frac{1}{f}',
    variables: [
      { symbol: 'T', label: 'Period (T)', defaultUnit: 's', example: '10 ns' },
      { symbol: 'f', label: 'Frequency (f)', defaultUnit: 'Hz', example: '100 MHz' },
    ],
    solvers: {
      T: { expr: '1 / f', latex: 'T = \\frac{1}{f}' },
      f: { expr: '1 / T', latex: 'f = \\frac{1}{T}' },
    },
  }),
  preset({
    id: 'angular-frequency',
    name: 'Angular Frequency',
    category: 'rf-waves',
    description: 'Convert between linear frequency f and angular frequency ω.',
    equation: 'omega = 2 * pi * f',
    latex: '\\omega = 2\\pi f',
    variables: [
      { symbol: 'omega', label: 'Angular frequency (ω)', defaultUnit: 'rad/s', example: '6.283e6 rad/s' },
      { symbol: 'f', label: 'Frequency (f)', defaultUnit: 'Hz', example: '1 MHz' },
    ],
    solvers: {
      omega: { expr: 'f to rad/s', latex: '\\omega = 2\\pi f' },
      f: { expr: 'omega to Hz', latex: 'f = \\frac{\\omega}{2\\pi}' },
    },
  }),
  preset({
    id: 'wavelength-freespace',
    name: 'Wavelength (Free Space)',
    category: 'rf-waves',
    description: 'Electromagnetic wavelength in vacuum λ = c / f.',
    equation: 'lambda = c / f',
    latex: '\\lambda = \\frac{c}{f}',
    variables: [
      { symbol: 'lambda', label: 'Wavelength (λ)', defaultUnit: 'm', example: '124.9 mm' },
      { symbol: 'f', label: 'Frequency (f)', defaultUnit: 'Hz', example: '2.4 GHz' },
    ],
    solvers: {
      lambda: { expr: 'c / f', latex: '\\lambda = \\frac{c}{f}' },
      f: { expr: 'c / lambda', latex: 'f = \\frac{c}{\\lambda}' },
    },
  }),

  preset({
    // kTB: 1.380649e−23 J/K · 290 K · 1 MHz = 4.00388 fW = −113.975 dBm (−173.975 dBm in 1 Hz).
    id: 'thermal-noise-floor',
    name: 'Thermal Noise Floor (kTB)',
    category: 'rf-waves',
    description: 'Available thermal noise power P_n = k_B·T·B in a bandwidth B (−174 dBm/Hz at 290 K).',
    equation: 'P_n = k_B * T * B',
    latex: 'P_n = k_B \\, T \\, B',
    variables: [
      { symbol: 'P_n', label: 'Noise power (P_n)', defaultUnit: 'dBm', example: '-113.975187 dBm' },
      { symbol: 'T', label: 'Noise temperature (T)', defaultUnit: 'K', example: '290 K' },
      { symbol: 'B', label: 'Bandwidth (B)', defaultUnit: 'Hz', example: '1 MHz' },
    ],
    solvers: {
      // `P_n in W` takes a level in dBm or a power in W alike.
      P_n: { expr: 'k_B * T * B in dBm', latex: 'P_n = k_B \\, T \\, B' },
      T: { expr: '(P_n in W) / (k_B * B)', latex: 'T = \\frac{P_n}{k_B \\, B}' },
      B: { expr: '(P_n in W) / (k_B * T)', latex: 'B = \\frac{P_n}{k_B \\, T}' },
    },
  }),
  preset({
    // Copper at 1 MHz: 1/√(π · 1e6 Hz · 4π·1e−7 H/m · 5.8e7 S/m) = 1/√(2.28975e8 m⁻²) = 66.0855 µm.
    id: 'skin-depth',
    name: 'Skin Depth',
    category: 'rf-waves',
    description: 'Depth at which AC current density falls to 1/e in a good conductor (copper: σ = 58 MS/m, µᵣ = 1).',
    equation: 'delta = 1 / sqrt(pi * f * mu0 * mu_r * sigma)',
    latex: '\\delta = \\frac{1}{\\sqrt{\\pi f \\mu_0 \\mu_r \\sigma}}',
    variables: [
      { symbol: 'delta', label: 'Skin depth (δ)', defaultUnit: 'm', example: '66.08549 um' },
      { symbol: 'f', label: 'Frequency (f)', defaultUnit: 'Hz', example: '1 MHz' },
      { symbol: 'sigma', label: 'Conductivity (σ)', defaultUnit: 'S/m', example: '58 MS/m' },
      { symbol: 'mu_r', label: 'Relative permeability (µᵣ)', example: '1' },
    ],
    solvers: {
      delta: {
        expr: '1 / sqrt(pi * f * mu0 * mu_r * sigma)',
        latex: '\\delta = \\frac{1}{\\sqrt{\\pi f \\mu_0 \\mu_r \\sigma}}',
      },
      f: { expr: '1 / (pi * mu0 * mu_r * sigma * delta^2)', latex: 'f = \\frac{1}{\\pi \\mu_0 \\mu_r \\sigma \\delta^2}' },
      sigma: {
        expr: '1 / (pi * f * mu0 * mu_r * delta^2)',
        latex: '\\sigma = \\frac{1}{\\pi f \\mu_0 \\mu_r \\delta^2}',
      },
      mu_r: { expr: '1 / (pi * f * mu0 * sigma * delta^2)', latex: '\\mu_r = \\frac{1}{\\pi f \\mu_0 \\sigma \\delta^2}' },
    },
  }),
  preset({
    // 1 km at 2.4 GHz: 20·log₁₀(4π · 1000 m · 2.4e9 Hz / 299792458 m/s) = 20·log₁₀(100600.47) = 100.052 dB.
    id: 'free-space-path-loss',
    name: 'Free-Space Path Loss',
    category: 'rf-waves',
    description: 'Loss between isotropic antennas a distance d apart in free space, FSPL = 20·log₁₀(4πdf/c).',
    equation: 'FSPL = db(4 * pi * d * f / c)',
    latex: '\\text{FSPL} = 20\\log_{10}\\!\\left(\\frac{4\\pi d f}{c}\\right)',
    variables: [
      { symbol: 'FSPL', label: 'Path loss (FSPL)', defaultUnit: 'dB', example: '100.05201 dB' },
      { symbol: 'd', label: 'Distance (d)', defaultUnit: 'm', example: '1 km' },
      { symbol: 'f', label: 'Frequency (f)', defaultUnit: 'Hz', example: '2.4 GHz' },
    ],
    solvers: {
      FSPL: {
        expr: 'db(4 * pi * d * f / c)',
        latex: '\\text{FSPL} = 20\\log_{10}\\!\\left(\\frac{4\\pi d f}{c}\\right)',
      },
      d: { expr: 'fromDb(FSPL) * c / (4 * pi * f)', latex: 'd = \\frac{c}{4\\pi f} \\cdot 10^{\\text{FSPL}/20}' },
      f: { expr: 'fromDb(FSPL) * c / (4 * pi * d)', latex: 'f = \\frac{c}{4\\pi d} \\cdot 10^{\\text{FSPL}/20}' },
    },
  }),

  // Power & DC
  preset({
    id: 'ohms-law',
    name: "Ohm's Law",
    category: 'power-dc',
    description: 'Voltage, current, and resistance relationship.',
    equation: 'V = I * R',
    latex: 'V = I \\cdot R',
    variables: [
      { symbol: 'V', label: 'Voltage (V)', defaultUnit: 'V', example: '3.3 V' },
      { symbol: 'I', label: 'Current (I)', defaultUnit: 'A', example: '10 mA' },
      { symbol: 'R', label: 'Resistance (R)', defaultUnit: 'ohm', example: '330 ohm' },
    ],
    solvers: {
      V: { expr: 'I * R', latex: 'V = I \\cdot R' },
      I: { expr: 'V / R', latex: 'I = \\frac{V}{R}' },
      R: { expr: 'V / I', latex: 'R = \\frac{V}{I}' },
    },
  }),
  preset({
    id: 'dc-power-vi',
    name: 'Electrical Power (V · I)',
    category: 'power-dc',
    description: 'Power dissipated from voltage and current.',
    equation: 'P = V * I',
    latex: 'P = V \\cdot I',
    variables: [
      { symbol: 'P', label: 'Power (P)', defaultUnit: 'W', example: '1.25 W' },
      { symbol: 'V', label: 'Voltage (V)', defaultUnit: 'V', example: '5 V' },
      { symbol: 'I', label: 'Current (I)', defaultUnit: 'A', example: '250 mA' },
    ],
    solvers: {
      P: { expr: 'V * I', latex: 'P = V \\cdot I' },
      V: { expr: 'P / I', latex: 'V = \\frac{P}{I}' },
      I: { expr: 'P / V', latex: 'I = \\frac{P}{V}' },
    },
  }),
  preset({
    id: 'power-v2-r',
    name: 'Power from Voltage & Resistance',
    category: 'power-dc',
    description: 'Resistor power dissipation P = V² / R.',
    equation: 'P = V^2 / R',
    latex: 'P = \\frac{V^2}{R}',
    variables: [
      { symbol: 'P', label: 'Power (P)', defaultUnit: 'W', example: '20 mW' },
      { symbol: 'V', label: 'Voltage (V)', defaultUnit: 'V', example: '1 V' },
      { symbol: 'R', label: 'Resistance (R)', defaultUnit: 'ohm', example: '50 ohm' },
    ],
    solvers: {
      P: { expr: 'V^2 / R', latex: 'P = \\frac{V^2}{R}' },
      V: { expr: 'sqrt(P * R)', latex: 'V = \\sqrt{P \\cdot R}' },
      R: { expr: 'V^2 / P', latex: 'R = \\frac{V^2}{P}' },
    },
  }),
  preset({
    id: 'voltage-divider',
    name: 'Voltage Divider',
    category: 'power-dc',
    description: 'Unloaded resistive voltage divider V_out = V_in · R₂ / (R₁ + R₂).',
    equation: 'V_out = V_in * R_2 / (R_1 + R_2)',
    latex: 'V_{\\text{out}} = V_{\\text{in}} \\cdot \\frac{R_2}{R_1 + R_2}',
    variables: [
      { symbol: 'V_out', label: 'Output voltage (V_out)', defaultUnit: 'V', example: '3.3 V' },
      { symbol: 'V_in', label: 'Input voltage (V_in)', defaultUnit: 'V', example: '5 V' },
      { symbol: 'R_1', label: 'Top resistor (R₁)', defaultUnit: 'ohm', example: '5.1 kOhm' },
      { symbol: 'R_2', label: 'Bottom resistor (R₂)', defaultUnit: 'ohm', example: '10 kOhm' },
    ],
    solvers: {
      V_out: { expr: 'V_in * R_2 / (R_1 + R_2)', latex: 'V_{\\text{out}} = V_{\\text{in}} \\cdot \\frac{R_2}{R_1 + R_2}' },
      V_in: { expr: 'V_out * (R_1 + R_2) / R_2', latex: 'V_{\\text{in}} = V_{\\text{out}} \\cdot \\frac{R_1 + R_2}{R_2}' },
      R_1: { expr: 'R_2 * (V_in - V_out) / V_out', latex: 'R_1 = R_2 \\cdot \\frac{V_{\\text{in}} - V_{\\text{out}}}{V_{\\text{out}}}' },
      R_2: { expr: 'R_1 * V_out / (V_in - V_out)', latex: 'R_2 = R_1 \\cdot \\frac{V_{\\text{out}}}{V_{\\text{in}} - V_{\\text{out}}}' },
    },
  }),
  preset({
    id: 'parallel-resistors',
    name: 'Parallel Resistors',
    category: 'power-dc',
    description: 'Equivalent resistance of two resistors in parallel.',
    equation: 'R_eq = (R_1 * R_2) / (R_1 + R_2)',
    latex: 'R_{\\text{eq}} = \\frac{R_1 R_2}{R_1 + R_2}',
    variables: [
      { symbol: 'R_eq', label: 'Equivalent (R_eq)', defaultUnit: 'ohm', example: '3.333 kOhm' },
      { symbol: 'R_1', label: 'Resistor 1 (R₁)', defaultUnit: 'ohm', example: '10 kOhm' },
      { symbol: 'R_2', label: 'Resistor 2 (R₂)', defaultUnit: 'ohm', example: '5 kOhm' },
    ],
    solvers: {
      R_eq: { expr: '(R_1 * R_2) / (R_1 + R_2)', latex: 'R_{\\text{eq}} = \\frac{R_1 R_2}{R_1 + R_2}' },
      R_1: { expr: '(R_eq * R_2) / (R_2 - R_eq)', latex: 'R_1 = \\frac{R_{\\text{eq}} R_2}{R_2 - R_{\\text{eq}}}' },
      R_2: { expr: '(R_eq * R_1) / (R_1 - R_eq)', latex: 'R_2 = \\frac{R_{\\text{eq}} R_1}{R_1 - R_{\\text{eq}}}' },
    },
  }),

  preset({
    // 25 °C + 2 W · 10 K/W = 25 °C + 20 K = 45 °C.
    id: 'junction-temperature',
    name: 'Junction Temperature',
    category: 'power-dc',
    description: 'Steady-state junction temperature from ambient, dissipated power and thermal resistance.',
    equation: 'T_j = T_a + P * R_th',
    latex: 'T_j = T_a + P \\cdot R_{\\text{th}}',
    variables: [
      { symbol: 'T_j', label: 'Junction temperature (T_j)', defaultUnit: 'degC', example: '45 degC' },
      { symbol: 'T_a', label: 'Ambient temperature (T_a)', defaultUnit: 'degC', example: '25 degC' },
      { symbol: 'P', label: 'Dissipated power (P)', defaultUnit: 'W', example: '2 W' },
      { symbol: 'R_th', label: 'Thermal resistance (R_th)', defaultUnit: 'K/W', example: '10 K/W' },
    ],
    solvers: {
      T_j: { expr: 'T_a + P * R_th', latex: 'T_j = T_a + P \\cdot R_{\\text{th}}' },
      T_a: { expr: 'T_j - P * R_th', latex: 'T_a = T_j - P \\cdot R_{\\text{th}}' },
      P: { expr: '(T_j - T_a) / R_th', latex: 'P = \\frac{T_j - T_a}{R_{\\text{th}}}' },
      R_th: { expr: '(T_j - T_a) / P', latex: 'R_{\\text{th}} = \\frac{T_j - T_a}{P}' },
    },
  }),

  // Decibels
  preset({
    id: 'dbm-watts',
    name: 'dBm ↔ Power (W)',
    category: 'decibels',
    description: 'Convert between RF power level in dBm and linear power in Watts.',
    equation: 'P_dBm = dbm(P_W)',
    latex: 'P_{\\text{dBm}} = 10\\log_{10}\\!\\left(\\frac{P_W}{1\\,\\text{mW}}\\right)',
    variables: [
      { symbol: 'P_dBm', label: 'Power level (dBm)', defaultUnit: 'dBm', example: '20 dBm' },
      { symbol: 'P_W', label: 'Linear power (W)', defaultUnit: 'W', example: '100 mW' },
    ],
    solvers: {
      P_dBm: { expr: 'P_W to dBm', latex: 'P_{\\text{dBm}} = 10\\log_{10}\\!\\left(\\frac{P_W}{1\\,\\text{mW}}\\right)' },
      P_W: { expr: 'fromDbm(P_dBm)', latex: 'P_W = 10^{(P_{\\text{dBm}} - 30)/10}\\,\\text{W}' },
    },
  }),
  preset({
    id: 'db-voltage-ratio',
    name: 'dB ↔ Voltage Ratio',
    category: 'decibels',
    description: 'Voltage gain or attenuation in dB (20·log₁₀(V_out / V_in)).',
    equation: 'G_dB = db(V_out / V_in)',
    latex: 'G_{\\text{dB}} = 20\\log_{10}\\!\\left(\\frac{V_{\\text{out}}}{V_{\\text{in}}}\\right)',
    variables: [
      { symbol: 'G_dB', label: 'Gain (dB)', defaultUnit: 'dB', example: '6.02 dB' },
      { symbol: 'V_out', label: 'Output voltage (V_out)', defaultUnit: 'V', example: '2 V' },
      { symbol: 'V_in', label: 'Input voltage (V_in)', defaultUnit: 'V', example: '1 V' },
    ],
    solvers: {
      G_dB: { expr: 'db(V_out / V_in)', latex: 'G_{\\text{dB}} = 20\\log_{10}\\!\\left(\\frac{V_{\\text{out}}}{V_{\\text{in}}}\\right)' },
      V_out: { expr: 'V_in * fromDb(G_dB)', latex: 'V_{\\text{out}} = V_{\\text{in}} \\cdot 10^{G_{\\text{dB}}/20}' },
      V_in: { expr: 'V_out / fromDb(G_dB)', latex: 'V_{\\text{in}} = \\frac{V_{\\text{out}}}{10^{G_{\\text{dB}}/20}}' },
    },
  }),

  preset({
    // 1 V rms in 50 Ω: 1 V² / 50 Ω = 20 mW = 10·log₁₀(20) dBm = 13.0103 dBm; 0 dBm is √(1 mW · 50 Ω) = 223.607 mV.
    id: 'dbm-vrms',
    name: 'dBm ↔ RMS Voltage',
    category: 'decibels',
    description: 'Power level in dBm of an RMS voltage across a load resistance (50 Ω: 0 dBm = 223.607 mV).',
    equation: 'P_dBm = dbm(V_rms^2 / R)',
    latex: 'P_{\\text{dBm}} = 10\\log_{10}\\!\\left(\\frac{V_{\\text{rms}}^2 / R}{1\\,\\text{mW}}\\right)',
    variables: [
      { symbol: 'P_dBm', label: 'Power level (dBm)', defaultUnit: 'dBm', example: '13.0103 dBm' },
      { symbol: 'V_rms', label: 'RMS voltage (V_rms)', defaultUnit: 'V', example: '1 V' },
      { symbol: 'R', label: 'Load resistance (R)', defaultUnit: 'ohm', example: '50 Ohm' },
    ],
    solvers: {
      P_dBm: {
        expr: 'dbm(V_rms^2 / R)',
        latex: 'P_{\\text{dBm}} = 10\\log_{10}\\!\\left(\\frac{V_{\\text{rms}}^2 / R}{1\\,\\text{mW}}\\right)',
      },
      V_rms: {
        expr: 'sqrt(fromDbm(P_dBm) * R)',
        latex: 'V_{\\text{rms}} = \\sqrt{R \\cdot 10^{(P_{\\text{dBm}} - 30)/10}\\,\\text{W}}',
      },
      R: {
        expr: 'V_rms^2 / fromDbm(P_dBm)',
        latex: 'R = \\frac{V_{\\text{rms}}^2}{10^{(P_{\\text{dBm}} - 30)/10}\\,\\text{W}}',
      },
    },
  }),

  // Mechanics (torque and power do not fit Power & DC, which is electrical)
  preset({
    // 10 N · 0.5 m = 5 N·m.
    id: 'torque',
    name: 'Torque',
    category: 'mechanics',
    description: 'Torque of a force F acting at right angles on a lever arm r.',
    equation: 'tau = F * r',
    latex: '\\tau = F \\cdot r',
    variables: [
      { symbol: 'tau', label: 'Torque (τ)', defaultUnit: 'N*m', example: '5 N*m' },
      { symbol: 'F', label: 'Force (F)', defaultUnit: 'N', example: '10 N' },
      { symbol: 'r', label: 'Lever arm (r)', defaultUnit: 'm', example: '0.5 m' },
    ],
    solvers: {
      // `in N*m` shows a force times a length as a torque, not as an energy in J.
      tau: { expr: 'F * r in N*m', latex: '\\tau = F \\cdot r' },
      F: { expr: 'tau / r', latex: 'F = \\frac{\\tau}{r}' },
      r: { expr: 'tau / F', latex: 'r = \\frac{\\tau}{F}' },
    },
  }),
  preset({
    // 1 N·m at 1000 rpm: ω = 1000 · 2π / 60 s = 104.71976 rad/s, so P = 104.71976 W.
    id: 'mechanical-power',
    name: 'Mechanical Power',
    category: 'mechanics',
    description: 'Power of a shaft turning at angular speed ω with torque τ (ω may be given in rpm or Hz).',
    equation: 'P = tau * omega',
    latex: 'P = \\tau \\cdot \\omega',
    variables: [
      { symbol: 'P', label: 'Power (P)', defaultUnit: 'W', example: '104.71976 W' },
      { symbol: 'tau', label: 'Torque (τ)', defaultUnit: 'N*m', example: '1 N*m' },
      { symbol: 'omega', label: 'Angular speed (ω)', defaultUnit: 'rad/s', example: '1000 rpm' },
    ],
    solvers: {
      // `omega in rad/s` turns a speed in rpm or Hz into rad/s (× 2π); a speed already in rad/s stays as it is.
      P: { expr: 'tau * (omega in rad/s)', latex: 'P = \\tau \\cdot \\omega' },
      tau: { expr: 'P / (omega in rad/s) in N*m', latex: '\\tau = \\frac{P}{\\omega}' },
      // P/τ has the unit 1/s, which the calculator reads as Hz (cycles). P/(2πτ) is the speed in revolutions per
      // second, and 2π times a frequency is an angular frequency, so the result is ω = P/τ in rad/s.
      omega: { expr: '2 * pi * (P / (2 * pi * tau))', latex: '\\omega = \\frac{P}{\\tau}' },
    },
  }),

  // Geometry
  preset({
    id: 'rect-area',
    name: 'Rectangle Area',
    category: 'geometry',
    description: 'Area of a rectangle (e.g. IC die, PCB pad, trace cross-section).',
    equation: 'A = w * h',
    latex: 'A = w \\cdot h',
    variables: [
      { symbol: 'A', label: 'Area (A)', defaultUnit: 'mm^2', example: '1000 um^2' },
      { symbol: 'w', label: 'Width (w)', defaultUnit: 'mm', example: '25 um' },
      { symbol: 'h', label: 'Height (h)', defaultUnit: 'mm', example: '40 um' },
    ],
    solvers: {
      A: { expr: 'w * h', latex: 'A = w \\cdot h' },
      w: { expr: 'A / h', latex: 'w = \\frac{A}{h}' },
      h: { expr: 'A / w', latex: 'h = \\frac{A}{w}' },
    },
  }),
  preset({
    id: 'circle-area',
    name: 'Circle Area',
    category: 'geometry',
    description: 'Area of a circle from radius r (e.g. via pad or wire cross-section).',
    equation: 'A = pi * r^2',
    latex: 'A = \\pi r^2',
    variables: [
      { symbol: 'A', label: 'Area (A)', defaultUnit: 'mm^2', example: '0.7854 mm^2' },
      { symbol: 'r', label: 'Radius (r)', defaultUnit: 'mm', example: '0.5 mm' },
    ],
    solvers: {
      A: { expr: 'pi * r^2', latex: 'A = \\pi r^2' },
      r: { expr: 'sqrt(A / pi)', latex: 'r = \\sqrt{\\frac{A}{\\pi}}' },
    },
  }),
  preset({
    id: 'box-volume',
    name: 'Box Volume',
    category: 'geometry',
    description: 'Volume of a rectangular prism V = w · h · d.',
    equation: 'V = w * h * d',
    latex: 'V = w \\cdot h \\cdot d',
    variables: [
      { symbol: 'V', label: 'Volume (V)', defaultUnit: 'cm^3', example: '24 cm^3' },
      { symbol: 'w', label: 'Width (w)', defaultUnit: 'cm', example: '4 cm' },
      { symbol: 'h', label: 'Height (h)', defaultUnit: 'cm', example: '3 cm' },
      { symbol: 'd', label: 'Depth (d)', defaultUnit: 'cm', example: '2 cm' },
    ],
    solvers: {
      V: { expr: 'w * h * d', latex: 'V = w \\cdot h \\cdot d' },
      w: { expr: 'V / (h * d)', latex: 'w = \\frac{V}{h \\cdot d}' },
      h: { expr: 'V / (w * d)', latex: 'h = \\frac{V}{w \\cdot d}' },
      d: { expr: 'V / (w * h)', latex: 'd = \\frac{V}{w \\cdot h}' },
    },
  }),
];
