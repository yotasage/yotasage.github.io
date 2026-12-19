import { type CalcWorkflowTab, DEFAULT_NOTEBOOK_TEXT, type StoredVariable } from './storage';

/** The groups of the Examples tab, in the order they are shown. */
export type CalcExampleSection = 'units' | 'electronics' | 'rf' | 'complex' | 'calculus' | 'bases' | 'notebook';

export const CALC_EXAMPLE_SECTIONS: readonly CalcExampleSection[] = [
  'units',
  'electronics',
  'rf',
  'complex',
  'calculus',
  'bases',
  'notebook',
];

export interface CalcExamplePreset {
  readonly id: string;
  readonly section: CalcExampleSection;
  /** The section's name (`ex.calc.sec.<section>`). */
  readonly tagKey: string;
  readonly titleKey: string;
  readonly descKey: string;
  /** The workflow the example opens in. */
  readonly workflow: CalcWorkflowTab;
  /** The expression put in the Hybrid or Quick Bar input (unused by a Notebook example). */
  readonly expr: string;
  /** Variables merged into the Variables table on load (Hybrid examples) and shown above the expression. */
  readonly variables: readonly StoredVariable[];
  /** The sheet a Notebook example puts in the Notebook. */
  readonly notebookText?: string;
  /** Show the result's companion hints in the example's readout. */
  readonly showHints?: boolean;
}

interface ExampleSpec {
  readonly id: string;
  readonly section: CalcExampleSection;
  readonly workflow: CalcWorkflowTab;
  readonly expr?: string;
  readonly variables?: readonly StoredVariable[];
  readonly notebookText?: string;
  readonly showHints?: boolean;
}

const preset = (spec: ExampleSpec): CalcExamplePreset => ({
  id: spec.id,
  section: spec.section,
  tagKey: `ex.calc.sec.${spec.section}`,
  titleKey: `ex.calc.${spec.id}.title`,
  descKey: `ex.calc.${spec.id}.desc`,
  workflow: spec.workflow,
  expr: spec.expr ?? '',
  variables: spec.variables ?? [],
  notebookText: spec.notebookText,
  showHints: spec.showHints,
});

/** The Notebook's former "Phasors & dBm" sample sheet. */
export const NOTEBOOK_PHASOR_TEXT = `# Complex Impedance & RF Power
R_s = 50 Ohm
X_L = j * 2 * pi * 10 MHz * 470 nH
Z_load = R_s + X_L
Z_par = Z_load || 100 Ohm

# dBm to Watts and Back
P_tx = 30 dBm in W
P_rx = 50 mW in dBm`;

/** The Notebook's former "Calculus" sample sheet. */
export const NOTEBOOK_CALCULUS_TEXT = `# Symbolic Derivatives & Integrals
diff(x^3 + 2*sin(x), x)
d/dx(exp(-2*x) * cos(3*x))
int(3*x^2 + 1/x, x)

# Definite Integrals (FTC + Gauss-Kronrod)
int(sin(x), x, 0, pi)
int(exp(-x^2), x, 0, 1)`;

const NOTEBOOK_RF_LINK_TEXT = `# 2.4 GHz Free-Space Link Budget
Ptx = 20
Gtx = 3
Grx = 2.15
d_km = 0.5
f_MHz = 2440
FSPL = 20 * log10(d_km) + 20 * log10(f_MHz) + 32.44
Prx_dBm = Ptx + Gtx + Grx - FSPL
Prx_dBm`;

const NOTEBOOK_BUCK_TEXT = `# Buck Regulator Thermal & Efficiency Check
Vin = 24 V
Vout = 5 V
Iout = 2.5 A
eta = 0.91
Pout = Vout * Iout
Pin = Pout / eta
Ploss = Pin - Pout
Iin = Pin / Vin`;

const NOTEBOOK_NOISE_TEXT = `# Op-Amp Noise at the ADC Input
e_n = 4 nV/rtHz   # amplifier voltage noise
i_n = 2 pA/rtHz   # amplifier current noise
R_s = 1 kOhm
e_R = sqrt(4 * k_B * 300 K * R_s)
e_i = i_n * R_s
e_tot = sqrt(e_n^2 + e_R^2 + e_i^2)
B = 10 kHz
V_noise = e_tot * sqrt(B)
V_noise in dBV

# Thermal Noise Floor in 1 MHz
k_B * 290 K * 1 MHz in dBm`;

/** Every example of the Examples tab, in section order; the tab evaluates each one live. */
export const CALC_EXAMPLES: readonly CalcExamplePreset[] = [
  // Units & conversions
  preset({
    id: 'kinematics',
    section: 'units',
    workflow: 'hybrid',
    expr: '0.5 * m * v^2 to kJ',
    variables: [
      { name: 'm', expr: '1450 kg' },
      { name: 'v', expr: '90 km/h' },
    ],
  }),
  preset({ id: 'speed', section: 'units', workflow: 'quick', expr: '100 km/h in m/s' }),
  preset({ id: 'mph', section: 'units', workflow: 'quick', expr: '100 km/h in mph' }),
  preset({ id: 'atto', section: 'units', workflow: 'quick', expr: '100 nA * 1 ns' }),
  preset({ id: 'brackets', section: 'units', workflow: 'quick', expr: '(1 inch in mm) * 2' }),
  preset({ id: 'kwh', section: 'units', workflow: 'quick', expr: '10.8 MJ in kWh' }),
  preset({ id: 'datarate', section: 'units', workflow: 'quick', expr: '1 GB / 8 s in Mbps' }),
  preset({ id: 'torque', section: 'units', workflow: 'quick', expr: '10 N * 0.5 m in N*m', showHints: true }),
  preset({ id: 'angular', section: 'units', workflow: 'quick', expr: '1000 rpm in rad/s', showHints: true }),

  // Electronics
  preset({
    id: 'rc-cutoff',
    section: 'electronics',
    workflow: 'hybrid',
    expr: '1 / (2 * pi * R * C) to kHz',
    variables: [
      { name: 'R', expr: '10 kOhm' },
      { name: 'C', expr: '10 nF' },
    ],
  }),
  preset({ id: 'tau', section: 'electronics', workflow: 'quick', expr: '10 kOhm * 100 pF', showHints: true }),
  preset({
    id: 'cutoff',
    section: 'electronics',
    workflow: 'quick',
    expr: '1 / (2 * pi * 10 kOhm * 100 pF)',
    showHints: true,
  }),
  preset({ id: 'junction', section: 'electronics', workflow: 'quick', expr: '25 degC + 2 W * 10 K/W', showHints: true }),
  preset({ id: 'johnson', section: 'electronics', workflow: 'quick', expr: 'sqrt(4 * k_B * 300 K * 1 kOhm)' }),
  preset({ id: 'noise-bw', section: 'electronics', workflow: 'quick', expr: '4 nV/rtHz * sqrt(10 kHz)' }),

  // RF & decibels
  preset({ id: 'wavelength', section: 'rf', workflow: 'quick', expr: 'c / 2.4 GHz in mm' }),
  preset({ id: 'dbm-w', section: 'rf', workflow: 'quick', expr: '30 dBm in W', showHints: true }),
  preset({ id: 'dbm-sum', section: 'rf', workflow: 'quick', expr: '(30 dBm in W) + (20 dBm in W) in dBm' }),
  preset({ id: 'dbi-dbc', section: 'rf', workflow: 'quick', expr: '20 dBm + 3 dBi - 30 dBc' }),
  preset({ id: 'vswr', section: 'rf', workflow: 'quick', expr: 'vswr(gamma(75 Ohm))' }),
  preset({ id: 'return-loss', section: 'rf', workflow: 'quick', expr: 'rl(gamma(100 Ohm))' }),
  preset({ id: 'mismatch', section: 'rf', workflow: 'quick', expr: 'ml(vswr2gamma(2))' }),
  preset({ id: 'noise-floor', section: 'rf', workflow: 'quick', expr: 'k_B * 290 K * 1 MHz in dBm' }),

  // Complex numbers & phasors
  preset({
    id: 'phasor-impedance',
    section: 'complex',
    workflow: 'hybrid',
    expr: 'abs(R + j * 2 * pi * f * L)',
    variables: [
      { name: 'R', expr: '50 Ohm' },
      { name: 'f', expr: '1 MHz' },
      { name: 'L', expr: '10 uH' },
    ],
  }),
  preset({ id: 'complex-z', section: 'complex', workflow: 'quick', expr: '50 + j*30 Ohm', showHints: true }),
  preset({ id: 'complex-par', section: 'complex', workflow: 'quick', expr: '(50 + j*30 Ohm) || 100 Ohm', showHints: true }),
  preset({ id: 'gamma-complex', section: 'complex', workflow: 'quick', expr: 'gamma(50 + j*50 Ohm)', showHints: true }),

  // Calculus
  preset({ id: 'calculus-eval', section: 'calculus', workflow: 'hybrid', expr: 'integrate(sin(x)^2, x, 0, pi)' }),
  preset({ id: 'diff', section: 'calculus', workflow: 'quick', expr: 'diff(x^3 + sin(2*x), x)' }),
  preset({ id: 'int', section: 'calculus', workflow: 'quick', expr: 'int(sin(x), x, 0, pi)' }),

  // Number bases & resistor code
  preset({ id: 'hex', section: 'bases', workflow: 'quick', expr: '0xFF + 1 in hex' }),
  preset({ id: 'bin', section: 'bases', workflow: 'quick', expr: '0b1010_1010 + 85 to bin' }),
  preset({ id: 'rkm', section: 'bases', workflow: 'quick', expr: '4k7 Ohm || 4k7 Ohm' }),
  preset({ id: 'rkm-r', section: 'bases', workflow: 'quick', expr: '4R7 + 10R' }),

  // Notebook sheets
  preset({ id: 'nb-rc', section: 'notebook', workflow: 'notebook', notebookText: DEFAULT_NOTEBOOK_TEXT }),
  preset({ id: 'nb-phasor', section: 'notebook', workflow: 'notebook', notebookText: NOTEBOOK_PHASOR_TEXT }),
  preset({ id: 'nb-calculus', section: 'notebook', workflow: 'notebook', notebookText: NOTEBOOK_CALCULUS_TEXT }),
  preset({ id: 'rf-link', section: 'notebook', workflow: 'notebook', notebookText: NOTEBOOK_RF_LINK_TEXT }),
  preset({ id: 'buck-power', section: 'notebook', workflow: 'notebook', notebookText: NOTEBOOK_BUCK_TEXT }),
  preset({ id: 'nb-noise', section: 'notebook', workflow: 'notebook', notebookText: NOTEBOOK_NOISE_TEXT }),
];
