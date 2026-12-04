// The plotter harness's Node checks (`npm run check`): readers on every fixture, history and gesture properties,
// transforms, pyramid queries, the FFT handoff, export escaping, workspace validation, archive and size limits
// (docs/plotter/milestones.md "Harness", security.md §7). Prints one line per check, then a summary table.
// Exit 1 on any FAIL or XPASS (an expected failure that now passes: the step that fixed it flips the check).

import { runEngineChecks } from './check-engine.mjs';
import { runLimitChecks } from './check-limits.mjs';
import { runLoaderChecks } from './check-loaders.mjs';
import { runSecurityChecks } from './check-security.mjs';
import { printSummary } from './lib.mjs';

const t0 = performance.now();
await runLoaderChecks();
await runEngineChecks();
await runSecurityChecks();
await runLimitChecks();

process.exit(printSummary(t0) ? 1 : 0);
