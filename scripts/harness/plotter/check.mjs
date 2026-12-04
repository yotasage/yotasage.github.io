// The plotter harness's Node checks (`npm run check`): readers on every fixture, history and gesture properties,
// transforms, pyramid queries, the FFT handoff, export escaping, workspace validation and archive limits
// (docs/plotter/milestones.md "Harness", security.md §7). Prints one line per check, then a summary table.
// Exit 1 on any FAIL or XPASS (an expected failure that now passes: the step that fixed it flips the check).

import { runEngineChecks } from './check-engine.mjs';
import { runLoaderChecks } from './check-loaders.mjs';
import { runSecurityChecks } from './check-security.mjs';
import { results } from './lib.mjs';

const t0 = performance.now();
await runLoaderChecks();
await runEngineChecks();
await runSecurityChecks();

const STATUSES = ['PASS', 'FAIL', 'XFAIL', 'XPASS', 'SKIP', 'NOTE'];
const groups = [...new Set(results.map((r) => r.group))];
const w = Math.max(5, ...groups.map((g) => g.length));
console.log(`\n${'group'.padEnd(w)}  ${STATUSES.map((s) => s.padStart(5)).join(' ')}`);
for (const g of [...groups, 'total']) {
  const rs = g === 'total' ? results : results.filter((r) => r.group === g);
  console.log(`${g.padEnd(w)}  ${STATUSES.map((s) => String(rs.filter((r) => r.status === s).length).padStart(5)).join(' ')}`);
}
const byFinding = {};
for (const r of results.filter((x) => x.status === 'XFAIL' || x.status === 'XPASS')) byFinding[r.finding] = (byFinding[r.finding] ?? 0) + 1;
console.log(`expected failures by finding: ${Object.entries(byFinding).map(([f, n]) => `${f} ×${n}`).join(', ') || 'none'}`);
const bad = results.filter((r) => r.status === 'FAIL' || r.status === 'XPASS');
for (const r of bad) console.log(`!! ${r.status} ${r.group} / ${r.name}${r.finding ? ` [${r.finding}]` : ''}: ${r.detail}`);
console.log(`${results.length} checks in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
process.exit(bad.length ? 1 : 0);
