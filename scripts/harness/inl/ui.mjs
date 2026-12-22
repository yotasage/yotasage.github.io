// `npm run ui` of the INL & DNL analyser (L6a): the page in Edge (headless, through the plotter harness's
// playwright-core 1.65 loaded by path: nothing is installed here) against `next build` + `next start -p 3028` (or `INL_UI_PORT`), area by
// area. Every wait polls a condition and ends at a time limit; the server and the browser are stopped at the end.
//
//   shell: the page loads with no request outside the site; the example opens and shows two logs (two files each,
//          the second continuing the first), the suggested pair with its clock chip and the summary; accept, undo,
//          redo, a clock nudge and its undo; the owner's A0.CSV and B0.CSV dropped (read by exact path, skipped with a
//          note when absent) show logs A and B, the clock chip and the summary within B-OWNER (1.5 s); a synth A1.CSV
//          continuing A0 dropped later joins log A; at 390×844 nothing overflows sideways, also with the Logs sheet.
//
// Areas overview (L6b), settings (L7a) and tables (L7b) are in ui-overview.mjs, ui-settings.mjs and ui-tables.mjs.
// H2a: area headline (ui-headline.mjs) the headline strip: one home, collapse, its placeholder, D42's shares.
// H3: area headhome (ui-headhome.mjs) the one-home rule over every preset and source kind in EN and NB, D42 at every
// width with seven tiles, a limit and a reference, and BL449 (a reference dropped when its source goes away).
// V6d: area bjs (check-bjs.mjs) measures B-JS on the build just made (not with a base URL); area parts (ui-parts.mjs)
// the parts loaded on first use and their waits.
// P1: area contrast (ui-contrast.mjs) the toggles' and the headline's contrast in three themes, with the table.
// W2: area traceinsp (= plotlooks with ui-rowopen.mjs) a row's press in Logs opens the Inspector (D58).
// W5a: area remove (ui-remove.mjs) the left panel's tabs Data · Traces and the remove of a log or a file (D59, D60).
// W1: area toolbar (ui-toolbar.mjs) the view tools and the chart's export in one place on every tab (D57), with its shots.
// K13c: ui-k13c.mjs adds checks to the areas plotlooks (BL431), plotview, annotate, toolbar (BL454) and a11y.
// K26a: ui-k26a.mjs adds checks to the areas memory (BL589), tables (BL585), results (BL585, BL586) and compare (BL595).
// K25a: ui-k25a.mjs adds checks to the areas memory (BL284), annotate (BL433) and drift (BL298); BL497's lane count is
// checked by lib/inl/export/inputs.test.ts and the area exporttab's Sweep figures.
// K15: ui-k15.mjs adds checks to the areas results, tables, exports (BL264), headline (BL273), headhome and bjs.
// K13b: ui-k13b.mjs adds checks to the areas toolbar (BL469), headline (BL446, BL447), plotlooks (BL451), overview (BL453).
// K16: ui-k16.mjs adds checks to the areas shell (BL250), overview (BL254, BL259), tables (BL260), plotview (BL428),
// a11y (BL411) and bjs (BL441); `--drops N` times the owner's drop in area shell on N fresh pages (BL412, npm run bench).
// Usage: npm run ui [-- <base URL>] [-- --area shell|bjs|parts|headline|contrast|headhome|studio|toolbar|overview|settings|tables|results|compare|noise|exports|report|memory|arch|drift|codesel|adc|theory|exporttab|exportfiles|k19a|a11y|inventory|plotview|annotate|traceinsp|remove|shots] [-- --dir <folder of the owner's logs>] [-- --files] [-- --og] [-- --shots]
//   --dir: the areas read A0.CSV and B0.CSV there by exact path, never another file (owner-files.mjs, BL511); --files
//   prints those two files and stops.
//   --og writes public/og/inl-dnl.png (1200×630) from the example; --shots writes out/ui-*.png at about 1000 px wide.
//   --area shots (V6b, never in the default run) writes the contact sheets out/v6b-sheet-<n>.png (1–10; P7: 11–19, the Theory tab, trace inspector and Export tab (E6; the figure dialog until then); W6: 20–32,
//   phase 8's left and right panels and toolbar, ui-shots-w6.mjs; `--w6` makes only those; E7: 33–48, the Export tab,
//   ui-shots-e7.mjs; `--e7` makes only those).
// W6: area contrast also measures phase 8's layout (ui-contrast-w6.mjs).

import { spawn, spawnSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { areaOverview, waitOverview } from './ui-overview.mjs';
import { areaSettings } from './ui-settings.mjs';
import { areaTables } from './ui-tables.mjs';
import { areaResults } from './ui-results.mjs';
import { areaCompare } from './ui-compare.mjs';
import { areaNoise } from './ui-noise.mjs';
import { areaArch } from './ui-arch.mjs';
import { areaDrift } from './ui-drift.mjs';
import { areaCodesel } from './ui-codesel.mjs';
import { areaAdc } from './ui-adc.mjs';
import { areaExports } from './ui-exports.mjs';
import { areaReport } from './ui-report.mjs';
import { areaMemory } from './ui-memory.mjs';
import { areaTheory } from './ui-theory.mjs';
import { areaTheoryFig } from './ui-theoryfig.mjs';
import { areaExportTab } from './ui-exporttab.mjs';
import { exportFilesChecks } from './ui-exporttab-c.mjs';
import { exportSizeChecks } from './ui-exporttab-d.mjs';
import { exportK19aChecks } from './ui-exporttab-g.mjs';
import { areaA11y } from './ui-a11y.mjs';
import { areaStudio } from './ui-studio.mjs';
import { areaInventory } from './ui-inventory.mjs';
import { areaPlotview } from './ui-plotview.mjs';
import { areaAnnotate } from './ui-annotate.mjs';
import { k25aAnnotate, k25aDrift, k25aMemory } from './ui-k25a.mjs';
import { k26aCompare, k26aMemory, k26aResults, k26aTables } from './ui-k26a.mjs';
import { areaShots } from './ui-shots.mjs';
import { areaParts } from './ui-parts.mjs';
import { areaHeadline } from './ui-headline.mjs';
import { areaHeadHome } from './ui-headhome.mjs';
import { areaContrast } from './ui-contrast.mjs';
import { areaPlotLooks } from './ui-traceinsp.mjs';
import { areaRowOpen } from './ui-rowopen.mjs';
import { areaToolbar } from './ui-toolbar.mjs';
import { areaRemove } from './ui-remove.mjs';
import { checkBjs, measureBjs } from './check-bjs.mjs';
import { k15Bjs, k15Exports, k15HeadHome, k15Limits, k15Results, k15Tables } from './ui-k15.mjs';
import { k16A11y, k16Bjs, k16Logs, k16Overview, k16Tables, k16Touch } from './ui-k16.mjs';
import { ownerFiles, printOwnerFiles } from './owner-files.mjs';
import { areaK8 } from './ui-k8.mjs';
import { k20Print } from './ui-k20.mjs';
import { k27aCompare, k27aFree, k27aSettling, k27aTables, k27aTime } from './ui-k27a.mjs';
import { k26bDrift, k26bPoly, k26bPolyExports, k26bTheory } from './ui-k26b.mjs';
import { k27bAreas } from './ui-k27b.mjs';
import { k13bHeadline, k13bLooks, k13bOverview, k13bToolbar } from './ui-k13b.mjs';
import { k13cA11y, k13cExport, k13cLegend, k13cMenu, k13cNote } from './ui-k13c.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..', '..');
const OUT = join(here, 'out');
// E2a: INL_UI_PORT moves the server (the phase 10 worktree runs on 3029 beside phase 9's 3028).
const PORT = Number(process.env.INL_UI_PORT) || 3028;
const ROUTE = '/inl-dnl/main';
const B_OWNER_MS = 1500;
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const given = args.find((a) => /^https?:\/\//.test(a)) ?? null;
// `--area a,b` or `--only a,b`: only these areas (T2: a list; one name as before).
const onlyArea = opt('--area') ?? opt('--only');
const areas = onlyArea ? new Set(onlyArea.split(',').map((x) => x.trim()).filter(Boolean)) : null;
const want = (name) => !areas || areas.has(name);
// BL511: the areas read the owner's A0.CSV and B0.CSV of --dir by exact path (they check those files' own figures),
// never another file of the folder; --a and --b are for npm run check and bench.
const owner = ownerFiles(args);
if (!owner.defaults) {
  console.log('npm run ui reads only A0.CSV and B0.CSV of --dir: --a and --b are for npm run check and npm run bench.');
  process.exit(1);
}
printOwnerFiles(owner, args);
const ownerDir = owner.dir;
const require = createRequire(import.meta.url);
const pwPath = join(ROOT, 'scripts', 'harness', 'plotter', 'node_modules', 'playwright-core');
if (!existsSync(pwPath)) {
  console.log(`playwright-core not found at ${pwPath}: run npm install in scripts/harness/plotter first (the plotter harness's own dependency).`);
  process.exit(1);
}
const { chromium } = require(pwPath);
mkdirSync(OUT, { recursive: true });

let failures = 0;
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  if (!cond) failures++;
};

// ── Site and browser ─────────────────────────────────────────────────────────────────────────────────────────────
async function up(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function startSite() {
  if (given) return { base: given.replace(/\/$/, ''), stop: () => {} };
  const keep = ['next-env.d.ts', 'AGENTS.md'].map((f) => join(ROOT, f)).filter(existsSync).map((f) => [f, readFileSync(f, 'utf8')]);
  const build = () => spawnSync('npx next build', { cwd: ROOT, stdio: 'inherit', shell: true });
  console.log('=== next build');
  const tb = performance.now();
  let b = build();
  if (b.status !== 0) {
    console.log('=== next build failed once: retrying (Next.js stops the first build of an agent session on an advisory)');
    b = build();
  }
  for (const [f, text] of keep) if (readFileSync(f, 'utf8') !== text) writeFileSync(f, text);
  if (b.status !== 0) {
    console.log('FAILED next build');
    process.exit(1);
  }
  console.log(`=== built in ${((performance.now() - tb) / 1000).toFixed(0)} s`);
  const base = `http://localhost:${PORT}`;
  if (await up(base + ROUTE)) {
    console.log(`Port ${PORT} is taken: stop what serves it first.`);
    process.exit(1);
  }
  let server = spawn(`npx next start -p ${PORT}`, { cwd: ROOT, shell: true, stdio: 'ignore' });
  const stop = () => {
    if (!server) return;
    try {
      execSync(process.platform === 'win32' ? `taskkill /pid ${server.pid} /T /F` : `kill ${server.pid}`, { stdio: 'ignore' });
    } catch {
      /* gone */
    }
    server = null;
  };
  process.on('exit', stop);
  process.on('SIGINT', () => {
    stop();
    process.exit(130);
  });
  const until = Date.now() + 60000;
  while (!(await up(base + ROUTE))) {
    if (Date.now() > until) {
      console.log(`FAILED next start did not answer on ${PORT} within 60 s`);
      stop();
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return { base, stop };
}

async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return { browser: await chromium.launch({ channel, headless: true }), name: channel };
    } catch {
      /* next */
    }
  }
  throw new Error('neither Edge nor Chrome could be started');
}

/** A fresh context and page with recorders: requests outside the site, page errors, console errors. */
async function openPage(browser, base, ctxOpts = {}, query = '') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...ctxOpts });
  const page = await context.newPage();
  const rec = { outside: [], errors: [], console: [] };
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(base) && !/^(data|blob):/.test(u)) rec.outside.push(u);
  });
  page.on('pageerror', (e) => rec.errors.push(String(e.message).slice(0, 200)));
  page.on('console', (m) => {
    if (m.type() === 'error') rec.console.push(m.text().slice(0, 200));
  });
  await page.goto(base + ROUTE + query, { waitUntil: 'load' });
  await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  return { context, page, rec };
}

/** Waits until the summary shows `logs` log cards (and the pair or clock chip when asked), not busy; ms or null. */
async function waitSummary(page, { logs = 2, chip = true, pair = false, ms = 30000 } = {}) {
  try {
    const h = await page.waitForFunction(
      ({ logs, chip, pair }) => {
        const sum = document.querySelector('[data-testid=inl-summary]');
        if (!sum || sum.dataset.busy !== 'false') return null;
        if (document.querySelectorAll('[data-testid=inl-summary-log]').length < logs) return null;
        if (chip && !document.querySelector('[data-testid=inl-clock-chip]')) return null;
        if (pair && !document.querySelector('[data-testid=inl-summary-pair]')) return null;
        return performance.now() - (window.__inlT0 ?? 0);
      },
      { logs, chip, pair },
      { timeout: ms, polling: 'raf' },
    );
    return await h.jsonValue();
  } catch {
    return null;
  }
}

/** Drops files on the canvas region as a browser does (DataTransfer with File objects); the drop time is __inlT0. */
async function dropFiles(page, files) {
  await page.evaluate(async (list) => {
    const dt = new DataTransfer();
    for (const f of list) {
      const bin = atob(f.b64);
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      dt.items.add(new File([u], f.name, { lastModified: f.lastModified ?? Date.now() }));
    }
    const target = document.querySelector('[data-testid=inl-stage]');
    window.__inlT0 = performance.now();
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, files);
}

const readout = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid=inl-summary-pair], [data-testid=inl-summary-log]')].map((c) => {
      const rows = Object.fromEntries([...c.querySelectorAll('[data-k]')].map((r) => [r.dataset.k, r.querySelector('dd').textContent]));
      return { name: c.dataset.name, ...rows };
    }),
  );

const logsInfo = (page) =>
  page.evaluate(() => ({
    logs: [...document.querySelectorAll('[data-testid=inl-log]')].map((l) => ({
      name: l.dataset.name,
      parts: [...l.querySelectorAll('[data-testid=inl-part]')].map((p) => p.dataset.part),
      reasons: [...l.querySelectorAll('[data-testid=inl-reason]')].map((r) => r.dataset.kind),
    })),
    pair: document.querySelector('[data-testid=inl-pair]')?.dataset.state ?? null,
    chip: document.querySelector('[data-testid=inl-clock-chip]')?.textContent ?? null,
    aheadMs: Number(document.querySelector('[data-testid=inl-clock-chip]')?.dataset.aheadMs ?? NaN),
  }));

const noOverflow = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, w: window.innerWidth }));

// ── A synthetic A1.CSV that continues the owner's A0.CSV (HMC8012 text, the last readings again) ───────────────────
function continuation(a0, rows = 3000) {
  const lines = a0.split(/\r?\n/);
  const date = /"Date:";\s*(\d{4})-(\d{2})-(\d{2})/.exec(a0);
  const head = lines.findIndex((l) => /^"DCV\[V\];Flag;Timestamp";/.test(l));
  const data = lines.slice(head + 1).filter((l) => /;\d{2}:\d{2}:\d{2}:\d{3}$/.test(l));
  const tod = (l) => {
    const m = /(\d{2}):(\d{2}):(\d{2}):(\d{3})$/.exec(l);
    return ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4];
  };
  let days = 0;
  for (let k = 1; k < data.length; k++) if (tod(data[k]) < tod(data[k - 1])) days++;
  const day0 = new Date(+date[1], +date[2] - 1, +date[3] + days);
  const lastMs = day0.getTime() + tod(data[data.length - 1]);
  const p2 = (v) => String(v).padStart(2, '0');
  const clock = (ms, withMs) => {
    const d = new Date(ms);
    return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}${withMs ? `:${String(d.getMilliseconds()).padStart(3, '0')}` : ''}`;
  };
  const first = lastMs + 1000;
  const fd = new Date(first);
  const values = data.slice(-rows).map((l) => l.split(';')[0]);
  const body = values.map((v, k) => `${v};;${clock(first + k * 1000, true)}`);
  const text =
    '"Rohde&Schwarz HMC8012 -Log-File"\n' +
    `"Date:"; ${fd.getFullYear()}-${p2(fd.getMonth() + 1)}-${p2(fd.getDate())}\n` +
    `"Start Time:"; ${clock(first, false)}\n"Stop Time:"; ${clock(first + (rows - 1) * 1000, false)}\n` +
    '\n"Measurement Settings:"\n#ADC Rate;Slow\r\n#AC Filter;------\r\n#Input Imp.;10M\r\n' +
    '\n\n"Logging Settings:"\n#Mode;Unlimited\r\n#Logging Interval[s];1.000\r\n#Specified Logging Count;------\r\n#Specified Logging Time[s];------\r\n' +
    `\n"Actual Count:";${String(rows).padEnd(14)};\n\n\n"DCV[V];Flag;Timestamp";\n` +
    body.join('\n');
  return text;
}

// ── Area: shell ──────────────────────────────────────────────────────────────────────────────────────────────────
async function areaShell(browser, base, flags) {
  console.log('\n=== area shell');
  // 1. Start screen, no request outside the site.
  const { context, page, rec } = await openPage(browser, base);
  ok(await page.locator('[data-testid=inl-start]').isVisible(), 'start area shown with nothing open');
  ok(await page.locator('[data-testid=inl-status-note]').isVisible(), 'status note at the top');
  ok((await page.locator('[data-testid=inl-home]').getAttribute('href')) === '/', 'home link');
  // 2. The example.
  await page.evaluate(() => (window.__inlT0 = performance.now()));
  await page.click('[data-testid=inl-start-example]');
  const exMs = await waitSummary(page, { logs: 2 });
  ok(exMs !== null, 'example opens to the summary', exMs !== null ? `${Math.round(exMs)} ms` : 'timed out');
  let info = await logsInfo(page);
  ok(info.logs.length === 2 && info.logs.every((l) => l.parts.length === 2 && l.reasons[1] === 'continues'), 'example: two logs of two files each, the second continuing', JSON.stringify(info.logs.map((l) => `${l.name}: ${l.parts.join('+')}`)));
  ok(info.pair === 'suggested', 'example: the pair is suggested', String(info.pair));
  ok(/ahead/.test(info.chip ?? '') && Math.abs(info.aheadMs - 28_973_000) < 3000, 'example: clock chip near 8 h 02 min 53 s ahead', info.chip ?? '');
  await page.click('[data-testid=inl-pair-accept]');
  const accMs = await waitSummary(page, { logs: 2, pair: true });
  ok(accMs !== null, 'accepting the pair shows the differential');
  console.log(JSON.stringify(await readout(page), null, 1));
  await page.click('[data-testid=inl-undo]');
  ok(await page.waitForFunction(() => document.querySelector('[data-testid=inl-pair]')?.dataset.state === 'suggested', null, { timeout: 10000 }).then(() => true, () => false), 'undo: back to the suggestion');
  await page.click('[data-testid=inl-redo]');
  ok(await page.waitForFunction(() => document.querySelector('[data-testid=inl-pair]')?.dataset.state === 'accepted', null, { timeout: 10000 }).then(() => true, () => false), 'redo: paired again');
  await waitSummary(page, { pair: true });
  const before = (await logsInfo(page)).aheadMs;
  await page.click('[data-testid=inl-clock-later]');
  const moved = await page.waitForFunction((b) => {
    const v = Number(document.querySelector('[data-testid=inl-clock-chip]')?.dataset.aheadMs);
    return Math.abs(v - b) > 500 && document.querySelector('[data-testid=inl-clock-chip]')?.dataset.typed === 'true' ? v : null;
  }, before, { timeout: 10000 }).then((h) => h.jsonValue(), () => null);
  ok(moved !== null && Math.abs(moved - before - 1000) < 50, 'clock nudge +1 reading', `${before} → ${moved}`);
  await page.click('[data-testid=inl-undo]');
  const back = await page.waitForFunction(() => document.querySelector('[data-testid=inl-clock-chip]')?.dataset.typed === 'false' ? Number(document.querySelector('[data-testid=inl-clock-chip]').dataset.aheadMs) : null, null, { timeout: 10000 }).then((h) => h.jsonValue(), () => null);
  ok(back !== null && Math.abs(back - before) < 1, 'undo of the nudge: the fitted clock again', `${back} ${JSON.stringify(await page.evaluate(() => ({ chip: document.querySelector('[data-testid=inl-clock-chip]')?.dataset, undo: document.querySelector('[data-testid=inl-undo]')?.title })))}`);
  if (flags.shots) {
    await waitSummary(page, { pair: true });
    await page.screenshot({ path: join(OUT, 'ui-example.png') });
  }
  ok(rec.outside.length === 0, 'no request outside the site', rec.outside.slice(0, 3).join(' '));
  ok(rec.errors.length === 0, 'no page errors', rec.errors.join(' | '));
  await context.close();

  // 3. The owner's A0 and B0, then a synth A1.
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) console.log(`SKIP owner's logs: ${a0p} or ${b0p} not found`);
  else {
    const o = await openPage(browser, base, flags.shots ? { deviceScaleFactor: 0.69 } : {});
    const a0 = readFileSync(a0p);
    const b0 = readFileSync(b0p);
    // Timed from the drop on a fresh page, as a visitor's first drop: the worker is made then, inside the budget.
    await dropFiles(o.page, [
      { name: 'A0.CSV', b64: a0.toString('base64') },
      { name: 'B0.CSV', b64: b0.toString('base64') },
    ]);
    const ms = await waitSummary(o.page, { logs: 2 });
    ok(ms !== null && ms <= B_OWNER_MS, `owner's A0 + B0 dropped to logs, clock chip and summary within B-OWNER ${B_OWNER_MS} ms`, ms !== null ? `${Math.round(ms)} ms` : 'timed out');
    // K16 (BL412): `--drops N` (npm run bench --ui) times the drop on N fresh pages and prints their median.
    if (flags.drops > 1) {
      const all = [ms];
      for (let k = 1; k < flags.drops; k++) {
        const q = await openPage(browser, base);
        await dropFiles(q.page, [{ name: 'A0.CSV', b64: a0.toString('base64') }, { name: 'B0.CSV', b64: b0.toString('base64') }]);
        all.push(await waitSummary(q.page, { logs: 2 }));
        await q.context.close();
      }
      const got = all.filter((v) => v !== null).sort((x, y) => x - y);
      const med = got.length ? (got[(got.length - 1) >> 1] + got[got.length >> 1]) / 2 : NaN;
      console.log(`  owner's A0 + B0 dropped, median of ${all.length} page drops: ${Math.round(med)} ms (${all.map((v) => (v === null ? 'timed out' : Math.round(v))).join(', ')})`);
    }
    info = await logsInfo(o.page);
    ok(info.logs.map((l) => l.name).join() === 'A,B', "owner: logs A and B", info.logs.map((l) => l.name).join());
    ok(Math.abs(info.aheadMs - 28_973_002) < 1000, "owner: B's clock 8 h 02 min 53 s ahead", info.chip ?? '');
    console.log(JSON.stringify(await readout(o.page), null, 1));
    await o.page.click('[data-testid=inl-pair-accept]');
    const pms = await waitSummary(o.page, { pair: true });
    ok(pms !== null, 'owner: the pair accepted shows the differential', pms !== null ? `${Math.round(pms)} ms` : 'timed out');
    const pr = await readout(o.page);
    console.log(JSON.stringify(pr[0]));
    ok(/192\.36/.test(pr[0]?.lsb ?? ''), 'owner: differential LSB 192.366 mV (test-files.md)', pr[0]?.lsb ?? '');
    if (flags.shots) await o.page.screenshot({ path: join(OUT, 'ui-owner.png') });
    const a1 = continuation(a0.toString('latin1'));
    await dropFiles(o.page, [{ name: 'A1.CSV', b64: Buffer.from(a1, 'latin1').toString('base64') }]);
    const joined = await o.page.waitForFunction(() => {
      const a = [...document.querySelectorAll('[data-testid=inl-log]')].find((l) => l.dataset.name === 'A');
      return a && a.dataset.parts === '2' ? [...a.querySelectorAll('[data-testid=inl-reason]')].map((r) => r.dataset.kind).join() : null;
    }, null, { timeout: 15000 }).then((h) => h.jsonValue(), () => null);
    ok(joined === 'first,continues', 'a synth A1.CSV dropped later joins log A', String(joined));
    const ums = await waitSummary(o.page, { logs: 2, pair: true });
    ok(ums !== null && !(await o.page.locator('[data-testid=inl-error]').count()), 'the results update after A1');
    ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, 'owner: no outside request, no page error', [...o.rec.outside, ...o.rec.errors].slice(0, 3).join(' '));
    await o.context.close();
  }

  // 4. Phone width.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: flags.shots ? 1.6 : 1 });
  let w = await noOverflow(ph.page);
  ok(w.sw <= w.w && w.bw <= w.w, 'phone 390×844: start screen does not overflow sideways', JSON.stringify(w));
  await ph.page.evaluate(() => (window.__inlT0 = performance.now()));
  await ph.page.click('[data-testid=inl-start-example]');
  ok((await waitSummary(ph.page, { logs: 2, chip: false })) !== null, 'phone: the example opens');
  w = await noOverflow(ph.page);
  ok(w.sw <= w.w && w.bw <= w.w, 'phone: results do not overflow sideways', JSON.stringify(w));
  await ph.page.click('[data-testid=inl-sheet-left]');
  await ph.page.locator('[data-testid=inl-clock-chip]').waitFor({ timeout: 10000 }).catch(() => {});
  w = await noOverflow(ph.page);
  const sheet = await ph.page.locator('[data-testid=inl-logs]').boundingBox();
  ok(w.sw <= w.w && sheet && sheet.x >= 0 && sheet.x + sheet.width <= 390.5, 'phone: the Logs sheet fits the width', JSON.stringify({ ...w, sheet }));
  if (flags.shots) await ph.page.screenshot({ path: join(OUT, 'ui-phone.png') });
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
  // K8: the status line and notes (ui-k8.mjs).
  await areaK8(browser, base, { ok, openPage, waitSummary });
}

async function og(browser, base) {
  const { context, page } = await openPage(browser, base, { viewport: { width: 1200, height: 630 } });
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await page.click('[data-testid=inl-pair-accept]');
  await waitSummary(page, { pair: true });
  // L6b, V2b: the overview of the accepted pair (A − B with its bands), the status note closed so it has the room.
  await waitOverview(page, 1);
  await page.click('[data-testid=inl-status-note] button');
  // Off the canvas in steps, so it sees the pointer leave and draws no hover line.
  await page.mouse.move(100, 560, { steps: 8 });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await page.screenshot({ path: join(ROOT, 'public', 'og', 'inl-dnl.png') });
  console.log('wrote public/og/inl-dnl.png');
  await context.close();
}

// ── Run ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const site = await startSite();
let browser = null;
try {
  const b = await launch();
  browser = b.browser;
  console.log(`browser: ${b.name} ${browser.version()}, site ${site.base}`);
  const flags = { shots: args.includes('--shots'), verbose: args.includes('--verbose'), drops: Math.max(1, Number(opt('--drops') ?? 1) || 1) };
  if (want('shell')) await areaShell(browser, site.base, flags);
  // K16 (BL250): a file moved between logs by a drag and by keys; the Sweep's part (ui-k16.mjs).
  if (want('shell')) await k16Logs(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // V6d: B-JS on the build just made (a given URL has no build here to measure).
  if (!given && (want('bjs'))) checkBjs(ROOT, ok, {});
  if (want('bjs')) k16Bjs(ok);
  // K15: B-JS within the step's budget.
  if (!given && want('bjs')) k15Bjs(ok, measureBjs, ROOT);
  if (want('parts')) await areaParts(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('headline')) await areaHeadline(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('headline')) await k13bHeadline(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // K15 (BL273): datasheet limits in % FS, per code range, as a curve, the value alone (ui-k15.mjs).
  if (want('headline')) await k15Limits(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // H3: the one-home rule over every preset and source kind in EN and NB, D42 at every width, BL449.
  if (want('headhome')) await k15HeadHome(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('headhome')) await areaHeadHome(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync });
  // P1 (D50): the toggles' and the headline's contrast in Light, Dark and High Contrast, with the table.
  if (want('contrast')) await areaContrast(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('studio')) await areaStudio(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync });
  // W1 (D57): the view tools and the chart's export, one fixed group of the toolbar row on every tab.
  if (want('toolbar')) await areaToolbar(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('toolbar')) await k13bToolbar(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('toolbar')) await k13cExport(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('overview')) await areaOverview(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, readout, ownerDir, OUT, join, existsSync, readFileSync });
  // K16 (BL254, BL259): the Sweep's value axes and visit edits (ui-k16.mjs).
  if (want('overview')) await k16Overview(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('overview')) await k13bOverview(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('settings')) await areaSettings(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('tables')) await areaTables(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  // K16 (BL260): a log with an edge off the schedule and a non-monotonic code (ui-k16.mjs).
  if (want('tables')) await k16Tables(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles });
  if (want('tables')) await k15Tables(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('results')) await k15Results(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('results')) await areaResults(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('compare')) await areaCompare(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('noise')) await areaNoise(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('exports')) await k15Exports(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('exports')) await areaExports(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, ROOT, join, existsSync, readFileSync });
  if (want('report')) await areaReport(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, ROOT, join, existsSync, readFileSync });
  if (want('memory')) await areaMemory(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync });
  if (want('memory')) await k25aMemory(browser, site.base, flags, { ok, openPage, waitSummary });
  // K26a (BL589, BL585, BL586, BL595): ui-k26a.mjs.
  if (want('memory')) await k26aMemory(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('tables')) await k26aTables(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('results')) await k26aResults(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('compare')) await k26aCompare(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // K27a (BL701, BL700, BL581, BL591, BL463): ui-k27a.mjs; 'k27a' runs them alone.
  for (const [a, f] of [['tables', k27aTables], ['compare', k27aCompare], ['settings', k27aTime], ['settings', k27aSettling], ['settings', k27aFree]])
    if (want(a) || areas?.has('k27a')) await f(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('arch')) await areaArch(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('drift')) await areaDrift(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('drift')) await k25aDrift(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // K26b (BL597): the pair's Drift model with P and N as one Export tab figure (ui-k26b.mjs).
  if (want('drift')) await k26bDrift(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('codesel')) await areaCodesel(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('adc')) await areaAdc(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('inventory')) await areaInventory(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('theory')) await areaTheory(browser, site.base, flags, { ok, openPage, waitSummary, noOverflow, OUT, dropFiles, ownerDir, join, existsSync, readFileSync });
  // T2 (D72): the theory's figures: numbering, words against the engine, links, the slider, contrast, the part's size.
  if (want('theoryfig')) await areaTheoryFig(browser, site.base, flags, { ok, openPage, OUT, join });
  // K20 (BL477, BL482): printing the theory, every figure drawn first; BL421's paragraphs in Light and Dark.
  if (want('theoryfig')) await k20Print(browser, site.base, flags, { ok, openPage, OUT, join });
  // K26b (BL596): the theory's figures with no log, the look, Python and TikZ (ui-k26b.mjs).
  if (want('theoryfig')) await k26bTheory(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // K26b (BL592): the Inspector's weighted polynomial and K7p's results in the files (ui-k26b.mjs).
  const k26bH = { ok, openPage, waitSummary, dropFiles, ownerDir, existsSync, readFileSync, OUT, join, want };
  if (want('results')) await k26bPoly(browser, site.base, flags, k26bH);
  if (want('exports') || want('report')) await k26bPolyExports(browser, site.base, flags, k26bH);
  if (areas?.has('k26b')) {
    const hk = { ok, openPage, waitSummary, OUT, join, want: () => true };
    for (const f of [k26bDrift, k26bTheory, k26bPoly, k26bPolyExports]) await f(browser, site.base, flags, { ...hk, dropFiles, ownerDir, existsSync, readFileSync });
  }
  // K27b (BL599, BL702, BL703, BL593, BL594): ui-k27b.mjs in compare, drift, theoryfig and exporttab, or `k27b` alone.
  await k27bAreas(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join }, want, areas?.has('k27b'));
  // E5a (D80): the Export tab: its three ways in, every kind of every source drawn, independence, the title bar at 390 px.
  if (want('exporttab')) await areaExportTab(browser, site.base, flags, { ok, openPage, waitSummary, noOverflow, OUT, join });
  // E5c: the Export tab's files alone (part of `exporttab`; named only, never in a full run).
  if (areas?.has('exportfiles') && !areas.has('exporttab')) {
    await exportFilesChecks(browser, site.base, { ok, openPage, waitSummary, noOverflow, OUT, join });
    await exportSizeChecks(browser, site.base, { ok, openPage, waitSummary, noOverflow, OUT, join });
  }
  // K19a (BL488, BL495): INL over DNL and the contact sheet alone (part of `exporttab`; named only).
  if (areas?.has('k19a') && !areas.has('exporttab')) await exportK19aChecks(browser, site.base, { ok, openPage, waitSummary, noOverflow, OUT, join });
  if (want('plotview')) await areaPlotview(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  // K16 (BL428): pinch, double tap and the Pan and Zoom box tools by touch on a phone (ui-k16.mjs).
  if (want('plotview')) await k16Touch(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('plotview')) await k13cMenu(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // P5b (D52): the trace inspector, its four openings, every look on screen, in the exports and the report, kept and in a session.
  // W2 (D58): a row's press in Logs opens the Inspector (ui-rowopen.mjs); `--area traceinsp` runs both.
  if (want('plotlooks') || want('traceinsp')) {
    await areaPlotLooks(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
    await areaRowOpen(browser, site.base, { ok, openPage, waitSummary, OUT, join });
    await k13bLooks(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
    await k13cLegend(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  }
  // W5a (D59, D60): the left panel's tabs and the remove of a log or a file (ui-remove.mjs).
  if (want('remove')) await areaRemove(browser, site.base, { ok, openPage, waitSummary, OUT, join });
  if (want('annotate')) await areaAnnotate(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('annotate')) await k13cNote(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('annotate')) await k25aAnnotate(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('a11y')) await areaA11y(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join });
  // K16 (BL411): the key map and axe in Norwegian (ui-k16.mjs; the stricter focus check is in ui-a11y-keys.mjs).
  if (want('a11y')) await k16A11y(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('a11y')) await k13cA11y(browser, site.base, flags, { ok, openPage, waitSummary });
  // K26a: its checks alone (named only, never in a full run; each also runs in its own area).
  if (areas?.has('k26a')) {
    const hk = { ok, openPage, waitSummary, OUT, join };
    for (const f of [k26aMemory, k26aTables, k26aResults, k26aCompare]) await f(browser, site.base, flags, hk);
  }
  // K15: its checks alone (named only, never in a full run; each also runs in its own area).
  if (areas?.has('k15')) {
    const hk = { ok, openPage, waitSummary, OUT, join };
    for (const f of [k15Results, k15Tables, k15Exports, k15Limits, k15HeadHome]) await f(browser, site.base, flags, hk);
  }
  // K13c: its checks alone (named only, never in a full run; each also runs in its own area).
  if (areas?.has('k13c')) {
    const hk = { ok, openPage, waitSummary, OUT, join };
    for (const f of [k13cLegend, k13cMenu, k13cNote, k13cExport, k13cA11y]) await f(browser, site.base, flags, hk);
  }
  // V6b: the screenshots and contact sheets, only when asked for (`--area shots`).
  if (areas?.has('shots')) await areaShots(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync });
  if (args.includes('--og')) await og(browser, site.base);
} catch (e) {
  failures++;
  console.log(`FAIL ${e.stack ?? e}`);
} finally {
  await browser?.close().catch(() => {});
  site.stop();
}
console.log(failures ? `\nFAILED: ${failures} check(s)` : '\nPASS: every check');
process.exit(failures ? 1 : 0);
