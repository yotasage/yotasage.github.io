// The plotter's browser checks (`npm run ui [base URL]`, docs/plotter/milestones.md "Harness"). Without a base URL:
// `next build` at the repo root (retried once: Next.js may stop the first build of an agent session when the installed
// version has an advisory), next-env.d.ts and AGENTS.md written back if the build changed them, then `next start` on
// port 3026, stopped at the end. The areas run in Edge headless (else Chrome, else Playwright's Chromium), each in
// its own context; then the session's network requests, storage keys, page errors and console errors are judged.
// Prints one table; exit 1 on FAIL or XPASS. Later steps add areas: a `ui-<area>.mjs` exporting `run…(browser, base)`.

import { spawn, spawnSync, execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, expect, guard, note, printSummary, section } from './lib.mjs';
import { PORT, ROUTE, launchBrowser, session } from './ui-lib.mjs';
import { runOpen } from './ui-open.mjs';
import { runLegend } from './ui-legend.mjs';
import { runUndo } from './ui-undo.mjs';
import { runKeys } from './ui-keys.mjs';
import { runExport } from './ui-export.mjs';
import { runHostile, hostileErrorAreas } from './ui-hostile.mjs';

const ALL = [runOpen, runLegend, runUndo, runKeys, runExport, runHostile];
// UI_ONLY=keys,undo runs only those areas (the name after `run`, lower case); the session checks still run.
const only = process.env.UI_ONLY?.split(',').map((s) => s.trim().toLowerCase());
const AREAS = only ? ALL.filter((f) => only.includes(f.name.replace(/^run/, '').toLowerCase())) : ALL;

// Console errors that are not the plotter's fault, each with the reason it is allowed. None so far.
const CONSOLE_ALLOW = [];
// Storage the plotter may leave (security.md L3), found in the code: localStorage `ys.plotter.autosave.v1`,
// `ys.plotter.stylePresets.v1` (lib/plotter/workspace.ts) and the legacy `ys_plotter_autosave_v1`
// (lib/plotter/idbAutosave.ts); IndexedDB `yotasage_plotter_studio_v1` (idbAutosave.ts); sessionStorage
// `yotasage:fft-handoff:v1` (lib/waveforms/handoff.ts). The site's own keys start `site.` (theme, language, mode,
// recent and pinned tools) or `ds.` (wide view, math scale).
const LOCAL_OK = /^(ys\.plotter\.|ys_plotter_|site\.|ds\.)/;
const SESSION_OK = /^yotasage:fft-handoff:/;
const IDB_OK = /^yotasage_plotter_studio_v1$/;

const t0 = performance.now();
let base = process.argv[2];
let server = null;
const stopServer = () => {
  if (!server) return;
  try { execSync(process.platform === 'win32' ? `taskkill /pid ${server.pid} /T /F` : `kill ${server.pid}`, { stdio: 'ignore' }); } catch { /* gone */ }
  server = null;
};
process.on('exit', stopServer);
process.on('SIGINT', () => { stopServer(); process.exit(130); });

const up = async (url) => { try { return (await fetch(url, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; } };

if (!base) {
  const keep = ['next-env.d.ts', 'AGENTS.md'].map((f) => join(ROOT, f)).filter(existsSync).map((f) => [f, readFileSync(f, 'utf8')]);
  const build = () => spawnSync('npx next build', { cwd: ROOT, stdio: 'inherit', shell: true });
  const tb = performance.now();
  console.log('=== next build');
  let b = build();
  if (b.status !== 0) { console.log('=== next build failed once: retrying (Next.js stops the first build of an agent session on an advisory)'); b = build(); }
  for (const [f, text] of keep) if (readFileSync(f, 'utf8') !== text) writeFileSync(f, text);
  if (b.status !== 0) { console.log('FAILED next build'); process.exit(1); }
  console.log(`=== built in ${((performance.now() - tb) / 1000).toFixed(0)} s`);
  base = `http://localhost:${PORT}`;
  if (await up(base + ROUTE)) { console.log(`Port ${PORT} is taken: stop what serves it first.`); process.exit(1); }
  server = spawn(`npx next start -p ${PORT}`, { cwd: ROOT, shell: true, stdio: 'ignore' });
  const until = Date.now() + 60000;
  while (!(await up(base + ROUTE))) {
    if (Date.now() > until) { console.log(`FAILED next start did not answer on ${PORT} within 60 s`); stopServer(); process.exit(1); }
    await new Promise((r) => setTimeout(r, 250));
  }
}
base = base.replace(/\/$/, '');
const tr = performance.now();
const { browser, name, version } = await launchBrowser();
console.log(`=== ${name} ${version} against ${base}${ROUTE}`);
try {
  for (const run of AREAS) await guard(run.name, () => run(browser, base));
} finally {
  await browser.close().catch(() => {});
}

section('session');
const origin = new URL(base).origin;
const foreign = session.requests.filter((r) => !r.url.startsWith(origin + '/') && !/^(data|blob):/.test(r.url));
expect('L1 every request is same-origin', foreign.map((r) => `${r.area}: ${r.url}`), `${session.requests.length} requests, all to ${origin} (or data:/blob:)`);
const keys = { local: new Set(), session: new Set(), idb: new Set() };
for (const s of session.storage) { s.local.forEach((k) => keys.local.add(k)); s.session.forEach((k) => keys.session.add(k)); s.idb.forEach((k) => keys.idb.add(k)); }
expect('L3 storage keys carry the plotter\'s or the site\'s prefixes', [
  ...[...keys.local].filter((k) => !LOCAL_OK.test(k)).map((k) => `localStorage ${k}`),
  ...[...keys.session].filter((k) => !SESSION_OK.test(k)).map((k) => `sessionStorage ${k}`),
  ...[...keys.idb].filter((k) => !IDB_OK.test(k)).map((k) => `IndexedDB ${k}`),
], `localStorage ${[...keys.local].join(', ') || 'none'}; sessionStorage ${[...keys.session].join(', ') || 'none'}; IndexedDB ${[...keys.idb].join(', ') || 'none'}`);
// Page errors of a hostile workspace that is an expected failure (F30) are judged by that check, not here.
const errs = session.pageErrors.filter((e) => !hostileErrorAreas.has(e.area));
expect('no uncaught page error', errs.map((e) => `${e.area}: ${e.text}`), `${session.pageErrors.length - errs.length} judged by hostile checks`);
const cons = session.consoleErrors.filter((e) => !hostileErrorAreas.has(e.area) && !CONSOLE_ALLOW.some((re) => re.test(e.text)));
expect('no console error', cons.map((e) => `${e.area}: ${e.text}`));
note('downloads', `${session.downloads.length}: ${session.downloads.map((d) => d.name).join(', ')}`);
console.log(`=== browser checks took ${((performance.now() - tr) / 1000).toFixed(0)} s`);

stopServer();
process.exit(printSummary(t0) ? 1 : 0);
