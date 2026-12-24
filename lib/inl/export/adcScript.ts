/**
 * K23 (BL407): a standalone Python script that recomputes an ADC test from its exported CSV with numpy alone, as
 * script.ts does for a DAC. A histogram test starts from the samples per code (`<log>_code_histogram.csv` or
 * `<log>_adc_codes.csv`), a stepped test from the readings per input step (`<log>_adc_steps.csv`, adcTables.ts
 * `adcStepsText`: the Codes table holds the finished levels, which would leave nothing to recompute). The script gives
 * the transition levels, DNL and INL on either line, the gain and offset errors against the range, the hysteresis, and
 * prints the page's tiles. Only the parts the test uses are written into it (its Python is in adcScriptParts.ts). The
 * settings typed on the page are its defaults at the top.
 *
 * A text from the visitor (names, units) goes in only as a Python string literal (`pyStr`).
 */
import { pyStr } from '../../plotter/escape';
import type { AdcResult } from '../adc/types';
import { P } from './adcScriptParts';

export interface AdcScriptInput {
  /** The log's shown name, and the levels' unit (the input column's; the one a histogram's input is typed in). */
  name: string;
  unit: string;
  result: AdcResult;
  /** The line shown and the bars' factor (1.96 or 1). */
  line: 'terminal' | 'best-fit';
  k: number;
  /** The CSV the script reads when it is given none (its name, beside the script). */
  file: string;
  /** ISO date and time of writing, the page's commit (hex) and its address. */
  written: string;
  commit: string;
  url: string;
}

const clean = (s: string, re: RegExp): string => (re.test(s) ? s : '');
const num = (v: number | null | undefined): string => (typeof v === 'number' && Number.isFinite(v) ? String(v) : 'None');

/** The script's text. */
export function adcScriptText(s: AdcScriptInput): string {
  const r = s.result;
  const st = r.settings;
  const h = r.histogram;
  const g = r.transitions.gain;
  const fs = g.kind === 'gain' ? g.fullScale : st.fullScale;
  const from = g.kind === 'gain' && g.from === 'assumed' ? 'assumed by the analyser: the common full scale within 0.5 % of the levels\' own' : fs === null ? 'None: not typed' : 'as typed';
  const half = !h && st.level === 'half';
  const head = `#!/usr/bin/env python3
# An ADC's ${h ? `code density test with a ${h.input} input` : 'test with a stepped input'}, recomputed from the CSV of the INL & DNL analyser (written ${clean(s.written, /^[0-9T:.Z -]{1,40}$/)}, page
# commit ${clean(s.commit, /^[0-9a-f]{1,40}$/) || 'unknown'}). Needs Python 3 and numpy only. Usage:
#     python this_script.py [${h ? 'code_histogram.csv or adc_codes.csv' : 'adc_steps.csv'}] [--line terminal|best-fit] [--out codes.csv] [--json]
`;
  const settings = `
# The test as the analyser had it when this script was written (change it here).
NAME = ${pyStr(s.name)}
CSV_FILE = ${pyStr(s.file)}
PAGE = ${pyStr(s.url)}
BITS = ${r.transitions.bits}
CODE_MIN = ${r.transitions.codeMin}  # the lowest code
LINE = ${pyStr(s.line)}  # what DNL and INL are against: "terminal" (the end-point line) or "best-fit"
K = ${s.k === 1 ? '1.0' : '1.96'}  # the bars: 1.96 standard uncertainties (95 %) or 1
UNIT = ${pyStr(s.unit)}  # of the input, the full scale and the range
FULL_SCALE = ${num(fs)}  # the width of all codes; ${from}
RANGE_LOW = ${num(st.rangeLow)}  # where the lowest code begins; None: not typed, so no offset error
`;
  let own: string;
  if (h?.input === 'sine') {
    const q = st.sine;
    own = `SINE = ${q ? `{"amplitude": ${num(q.amplitude)}, "centre": ${num(q.centre)}, "u": ${num(q.u ?? 0)}}` : 'None'}  # the input as typed (peak amplitude, its uncertainty); None: not typed\n`;
  } else if (h) {
    const q = st.ramp;
    own = `RAMP = ${q ? `{"from": ${num(q.from)}, "to": ${num(q.to)}, "u": ${num(q.u ?? 0)}}` : 'None'}  # the input's ends as typed, the span's uncertainty; None: not typed\n`;
  } else own = `CORRELATED = ${st.correlated ? 'True' : 'False'}  # count the readings that neighbouring levels share\n`;
  const parts = h
    ? [P.readCsv, P.readCounts, P.spreadHist, P.lines, h.input === 'sine' ? P.sine : P.ramp, P.runHist]
    : [P.readCsv, P.readSteps, half ? P.half : P.mean, P.spreadSteps, P.lines, P.runSteps];
  const doc = h ? (h.input === 'sine' ? P.docSine : P.docRamp) : P.docSteps + (half ? P.docHalf : P.docMean) + P.docHysteresis;
  return `${head}"""${doc}${P.docLines}"""
${P.imports}${settings}${own}
M = 2 ** BITS  # codes; arrays are indexed by code - CODE_MIN, and level T[k] is where code k begins
${parts.join('')}${P.show}${P.main}`;
}
