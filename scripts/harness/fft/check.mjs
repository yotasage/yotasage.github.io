// npm run check: the FFT tool's accuracy table (docs/fft/accuracy.md §4) against fixtures with known answers and the
// numpy, scipy and MATLAB references in ref/, plus the engine-only security checks (docs/fft/security.md §3).
// Options: --all (adds the slow tier: 10 M samples), --summary (only FAIL and XPASS rows and the counts),
// --only=dsp,tone,welch,dens,misc,fig,cur,style,words,exp,report (groups; welch: U7d's A-WELCH-TONE, A-WELCH-COH, A-LEVEL-LOW, also run with tone; style: U4c-2's static read of components/Fft and the FFT style modules, P50;
// words: U6a-1's read for English literal text in components/Fft and lib/fft/plot, P41; exp: E1c's figure files:
// no none cell but look-only ones, TikZ compiled and scripts run, E31's lowest decade, the IEEE PDF read by pdf.js; report: E2a's
// A-EXPORT, the results and Compare files read back on every fixture in English and Norwegian, their LaTeX compiled),
// --verbose (rows as they come).
// Exit code 1 only on FAIL (an XFAIL is today's known failure; an XPASS is printed but does not fail the run).

import { runDspChecks } from './check-dsp.mjs';
import { runToneChecks } from './check-tone.mjs';
import { runWelchChecks } from './check-welch.mjs';
import { runMiscChecks } from './check-misc.mjs';
import { runFigChecks } from './check-fig.mjs';
import { runCurChecks } from './check-cur.mjs';
import { runStyleChecks } from './check-style.mjs';
import { runWordsChecks } from './check-words.mjs';
import { runExpChecks } from './check-exp.mjs';
import { runReportChecks } from './check-report.mjs';
import { ARGS, printTable, row } from './lib.mjs';

const t0 = performance.now();
const only = [...ARGS].find((a) => a.startsWith('--only='))?.slice(7).split(',') ?? null;
const on = (g) => !only || only.includes(g);

if (on('dsp')) await runDspChecks();
if (on('tone')) await runToneChecks();
if (on('tone') || on('welch')) await runWelchChecks();
if (on('misc') || on('dens')) await runMiscChecks({ dens: on('dens'), misc: on('misc') });
if (on('fig')) await runFigChecks();
if (on('cur')) await runCurChecks();
if (on('style')) await runStyleChecks(row);
if (on('words')) await runWordsChecks(row);
if (on('exp')) await runExpChecks();
if (on('report')) await runReportChecks();

const fails = printTable(t0);
process.exitCode = fails > 0 ? 1 : 0;
