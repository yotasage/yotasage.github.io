// The Smart Calculator's Guide (components/Calculator/GuideView.tsx): its sections and try-it entries. Each entry's
// words are `noteKey` in lib/ui/i18n/calculator.ts or calculatorGuide.ts; every expression and Notebook sheet here
// evaluates without an error (scripts/harness/calc/check-guide.mjs). Framework-free.

/** Where an entry's Try button sends it: the calculator's bar (default), the Notebook, or the Examples tab. */
export type GuideTarget = 'bar' | 'notebook' | 'examples';

export interface GuideItem {
  /** The expression (a Notebook sheet's lines for `notebook`; empty for `examples`). */
  readonly expr: string;
  readonly noteKey: string;
  readonly target?: GuideTarget;
}

export interface GuideSection {
  readonly id: string;
  readonly titleKey: string;
  readonly items: readonly GuideItem[];
}

/** The Notebook sheet the Lines / Plain text entry opens. */
export const GUIDE_NOTEBOOK_SHEET = ['# RC low-pass', 'R = 4k7 Ohm', 'C = 10 nF', 'f_c = 1 / (2*pi*R*C)', 'f_c in Hz'].join('\n');

export const GUIDE_SECTIONS: readonly GuideSection[] = [
  {
    id: 'units',
    titleKey: 'calc.guide.unitsTitle',
    items: [
      { expr: '10 kOhm * 100 pF', noteKey: 'calc.guide.ex.siDim' },
      { expr: '1 / (2 * pi * 10 kOhm * 100 pF)', noteKey: 'calc.guide.ex.rcCutoff' },
      { expr: 'c / 2.4 GHz in mm', noteKey: 'calc.guide.ex.rfWave' },
      { expr: '100 km/h in m/s', noteKey: 'calc.guide.ex.velUnit' },
      { expr: '25 degC in degF', noteKey: 'calc.guide.ex.tempConv' },
      { expr: '120 in-lb in N*m', noteKey: 'calc.guide.ex.torque' },
      { expr: '4.7k || 4.7k', noteKey: 'calc.guide.ex.parallelOp' },
    ],
  },
  {
    id: 'notation',
    titleKey: 'calc.guide.notationTitle',
    items: [
      { expr: '3 aF', noteKey: 'calc.guide.ex.atto' },
      { expr: '10 as + 5 fs', noteKey: 'calc.guide.ex.attoSec' },
      { expr: '4k7 Ohm', noteKey: 'calc.guide.ex.rkm' },
      { expr: '4R7', noteKey: 'calc.guide.ex.rkmR' },
      { expr: '10R', noteKey: 'calc.guide.ex.rkmSpace' },
      { expr: '√2 * 230 V', noteKey: 'calc.guide.ex.sqrtSym' },
      { expr: 'sqrt(4*k_B*300 K*1 kOhm)', noteKey: 'calc.guide.ex.noiseDensity' },
      { expr: '10 nV/rtHz * sqrt(1 MHz)', noteKey: 'calc.guide.ex.noiseBand' },
    ],
  },
  {
    id: 'bases',
    titleKey: 'calc.guide.basesTitle',
    items: [
      { expr: '0xFF + 0b1010', noteKey: 'calc.guide.ex.baseLit' },
      { expr: '255 in hex', noteKey: 'calc.guide.ex.toHex' },
      { expr: '42 to bin', noteKey: 'calc.guide.ex.toBin' },
      { expr: '(30 dBm in W) + (20 dBm in W) in dBm', noteKey: 'calc.guide.ex.bracketConv' },
      { expr: '60 mph in km/h', noteKey: 'calc.guide.ex.mph' },
      { expr: '100 MB / 8 Mbps', noteKey: 'calc.guide.ex.bps' },
    ],
  },
  {
    id: 'phasor',
    titleKey: 'calc.guide.phasorTitle',
    items: [
      { expr: '50 + j*30 Ohm', noteKey: 'calc.guide.ex.complexZ' },
      { expr: '10 angle 30 deg', noteKey: 'calc.guide.ex.phasorMag' },
      { expr: '(50 + j*30 Ohm) || (100 - j*40 Ohm)', noteKey: 'calc.guide.ex.complexPar' },
      { expr: '30 dBm in W', noteKey: 'calc.guide.ex.dbmToW' },
      { expr: '50 mW in dBm', noteKey: 'calc.guide.ex.wToDbm' },
      { expr: 'db20(10)', noteKey: 'calc.guide.ex.db20' },
    ],
  },
  {
    id: 'rf',
    titleKey: 'calc.guide.rfTitle',
    items: [
      { expr: '0 dBm', noteKey: 'calc.guide.ex.hint50' },
      { expr: '20 dBm + 3 dBi', noteKey: 'calc.guide.ex.dbi' },
      { expr: 'gamma(75 Ohm)', noteKey: 'calc.guide.ex.gamma' },
      { expr: 'vswr(0.2)', noteKey: 'calc.guide.ex.vswr' },
      { expr: 'vswr2gamma(2)', noteKey: 'calc.guide.ex.vswr2gamma' },
      { expr: 'rl(0.2)', noteKey: 'calc.guide.ex.rl' },
      { expr: 'ml(0.2)', noteKey: 'calc.guide.ex.ml' },
    ],
  },
  {
    id: 'calculus',
    titleKey: 'calc.guide.calculusTitle',
    items: [
      { expr: 'diff(x^3 + 2*sin(x), x)', noteKey: 'calc.guide.ex.symDiff' },
      { expr: 'd/dx(exp(-2*x) * cos(3*x))', noteKey: 'calc.guide.ex.prodChain' },
      { expr: 'diff(x^4, x, 2)', noteKey: 'calc.guide.ex.highDiff' },
      { expr: 'int(3*x^2 + 1/x, x)', noteKey: 'calc.guide.ex.symInt' },
      { expr: 'int(sin(x), x, 0, pi)', noteKey: 'calc.guide.ex.defInt' },
      { expr: 'int(exp(-x^2), x, 0, 1)', noteKey: 'calc.guide.ex.quadInt' },
    ],
  },
  {
    id: 'shortcuts',
    titleKey: 'calc.guide.shortcutsTitle',
    items: [
      { expr: 'R = 10 kOhm', noteKey: 'calc.guide.ex.storeVar' },
      { expr: 'C = 100 pF', noteKey: 'calc.guide.ex.assignVar' },
      { expr: '1 / (2 * pi * R * C)', noteKey: 'calc.guide.ex.evalStored' },
      { expr: 'ans * 2', noteKey: 'calc.guide.ex.ansRef' },
    ],
  },
  {
    id: 'views',
    titleKey: 'calc.guide.viewsTitle',
    items: [
      { expr: '100 MHz + 10 Hz', noteKey: 'calc.guide.ex.display' },
      { expr: GUIDE_NOTEBOOK_SHEET, noteKey: 'calc.guide.ex.notebookMode', target: 'notebook' },
      { expr: '', noteKey: 'calc.guide.ex.examplesTab', target: 'examples' },
    ],
  },
];
