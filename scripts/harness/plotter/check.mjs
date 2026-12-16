// The plotter harness's Node checks (`npm run check`): readers on every fixture, history and gesture properties,
// transforms, pyramid queries, the FFT handoff, the data model (uniform detection, lookup, precision; pyramid, draw-time transforms, digital and XY windows), export escaping, workspace validation, archive and size limits, the data worker's core (frames, queries, job slices)
// (docs/plotter/milestones.md "Harness", security.md §7). Prints one line per check, then a summary table.
// Exit 1 on any FAIL or XPASS (an expected failure that now passes: the step that fixed it flips the check).

import { runAlignChecks } from './check-align.mjs';
import { runAutosaveChecks } from './check-autosave.mjs';
import { runBodeChecks } from './check-bode.mjs';
import { runDataChecks } from './check-data.mjs';
import { runDefaultsChecks } from './check-defaults.mjs';
import { runDrawChecks } from './check-draw.mjs';
import { runEdgeChecks } from './check-edges.mjs';
import { runEngineChecks } from './check-engine.mjs';
import { runFormatChecks } from './check-formats.mjs';
import { runKeysightChecks } from './check-keysight.mjs';
import { runRigolWfmChecks } from './check-rigolwfm.mjs';
import { runTekIqChecks } from './check-tekiq.mjs';
import { runR3fChecks } from './check-r3f.mjs';
import { runTekChecks } from './check-tek.mjs';
import { runLecroyChecks } from './check-lecroy.mjs';
import { runMat5Checks } from './check-mat5.mjs';
import { runHdf5Checks } from './check-hdf5.mjs';
import { runTdmsChecks } from './check-tdms.mjs';
import { runParquetChecks } from './check-parquet.mjs';
import { runHmcLogChecks } from './check-hmclog.mjs';
import { runLimitChecks } from './check-limits.mjs';
import { runLoaderChecks } from './check-loaders.mjs';
import { runSecurityChecks } from './check-security.mjs';
import { runRtbChecks } from './check-rtb.mjs';
import { runSpectrogramChecks } from './check-spectrogram.mjs';
import { runSweepChecks } from './check-sweeps.mjs';
import { runStreamChecks } from './check-stream.mjs';
import { runTouchstoneChecks } from './check-touchstone.mjs';
import { runWorkerChecks } from './check-worker.mjs';
import { plotterCssTokenProblems } from './check-tokens.mjs';
import { expect, printSummary, section } from './lib.mjs';

const t0 = performance.now();
await runLoaderChecks();
await runEngineChecks();
await runDataChecks();
await runDrawChecks();
await runSecurityChecks();
await runAutosaveChecks();
await runLimitChecks();
await runWorkerChecks();
await runStreamChecks();
await runRtbChecks();
await runFormatChecks();
await runKeysightChecks();
await runRigolWfmChecks();
await runTekChecks();
await runLecroyChecks();
await runMat5Checks();
await runHdf5Checks();
await runTdmsChecks();
await runParquetChecks();
await runTouchstoneChecks();
await runTekIqChecks();
await runR3fChecks();
await runHmcLogChecks();
await runDefaultsChecks();
await runBodeChecks();
await runEdgeChecks();
await runAlignChecks();
await runSpectrogramChecks();
await runSweepChecks();
section('Tokens');
expect('studio CSS: no raw colours or --ds-* outside StudioTokens.module.css (U1a, FFT U1c-1)', plotterCssTokenProblems());

process.exit(printSummary(t0) ? 1 : 0);
