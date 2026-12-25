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
// K26a: ui-k26a.mjs adds checks to the areas memory (BL889), tables (BL885), results (BL885, BL886) and compare (BL895).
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

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, ROOT, dropFiles, launch, noOverflow, openPage, readout, startSite, waitSummary } from './ui-site.mjs';
import { areaShell, og } from './ui-shell.mjs';
import { areaOverview } from './ui-overview.mjs';
import { areaSettings } from './ui-settings.mjs';
import { areaTables } from './ui-tables.mjs';
import { areaResults } from './ui-results.mjs';
import { areaCompare } from './ui-compare.mjs';
import { areaNoise } from './ui-noise.mjs';
import { areaArch } from './ui-arch.mjs';
import { areaDrift } from './ui-drift.mjs';
import { areaCodesel } from './ui-codesel.mjs';
import { areaAdc } from './ui-adc.mjs';
import { areaAdcK22 } from './ui-k22.mjs';
import { k23Areas } from './ui-k23.mjs';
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
import { k20Print } from './ui-k20.mjs';
import { k27aCompare, k27aFree, k27aSettling, k27aTables, k27aTime } from './ui-k27a.mjs';
import { k26bDrift, k26bPoly, k26bPolyExports, k26bTheory } from './ui-k26b.mjs';
import { k27bAreas } from './ui-k27b.mjs';
import { k27dClock } from './ui-k27d.mjs';
import { k27cAreas } from './ui-k27c.mjs';
import { k28Areas } from './ui-k28.mjs';
import { k29Areas } from './ui-k29.mjs';
import { k32Areas } from './ui-k32.mjs';
import { k30Areas } from './ui-k30.mjs';
import { k24cAreas } from './ui-k24c.mjs';
import { k13bHeadline, k13bLooks, k13bOverview, k13bToolbar } from './ui-k13b.mjs';
import { k13cA11y, k13cExport, k13cLegend, k13cMenu, k13cNote } from './ui-k13c.mjs';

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

let failures = 0;
const ok = (cond, what, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  if (!cond) failures++;
};

// ── Run ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const site = await startSite(given);
let browser = null;
try {
  const b = await launch();
  browser = b.browser;
  console.log(`browser: ${b.name} ${browser.version()}, site ${site.base}`);
  const flags = { shots: args.includes('--shots'), verbose: args.includes('--verbose'), drops: Math.max(1, Number(opt('--drops') ?? 1) || 1) };
  if (want('shell')) await areaShell(browser, site.base, flags, { ok, ownerDir });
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
  // K26a (BL889, BL885, BL886, BL895): ui-k26a.mjs.
  if (want('memory')) await k26aMemory(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('tables')) await k26aTables(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('results')) await k26aResults(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('compare')) await k26aCompare(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // K27a (BL801, BL800, BL881, BL891, BL463): ui-k27a.mjs; 'k27a' runs them alone.
  for (const [a, f] of [['tables', k27aTables], ['compare', k27aCompare], ['settings', k27aTime], ['settings', k27aSettling], ['settings', k27aFree]])
    if (want(a) || areas?.has('k27a')) await f(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('arch')) await areaArch(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('drift')) await areaDrift(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('drift')) await k25aDrift(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // K26b (BL897): the pair's Drift model with P and N as one Export tab figure (ui-k26b.mjs).
  if (want('drift')) await k26bDrift(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  if (want('codesel')) await areaCodesel(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  if (want('adc')) await areaAdc(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, ownerDir, OUT, join, existsSync, readFileSync });
  // K22's part of the area adc on its own (`--area k22`).
  else if (areas?.has('k22')) await areaAdcK22(browser, site.base, flags, { ok, openPage, dropFiles, noOverflow, OUT, join });
  if (want('inventory')) await areaInventory(browser, site.base, flags, { ok, openPage, waitSummary });
  if (want('theory')) await areaTheory(browser, site.base, flags, { ok, openPage, waitSummary, noOverflow, OUT, dropFiles, ownerDir, join, existsSync, readFileSync });
  // T2 (D72): the theory's figures: numbering, words against the engine, links, the slider, contrast, the part's size.
  if (want('theoryfig')) await areaTheoryFig(browser, site.base, flags, { ok, openPage, OUT, join });
  // K20 (BL477, BL482): printing the theory, every figure drawn first; BL421's paragraphs in Light and Dark.
  if (want('theoryfig')) await k20Print(browser, site.base, flags, { ok, openPage, OUT, join });
  // K26b (BL896): the theory's figures with no log, the look, Python and TikZ (ui-k26b.mjs).
  if (want('theoryfig')) await k26bTheory(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join });
  // K26b (BL892): the Inspector's weighted polynomial and K7p's results in the files (ui-k26b.mjs).
  const k26bH = { ok, openPage, waitSummary, dropFiles, ownerDir, existsSync, readFileSync, OUT, join, want };
  if (want('results')) await k26bPoly(browser, site.base, flags, k26bH);
  if (want('exports') || want('report')) await k26bPolyExports(browser, site.base, flags, k26bH);
  if (areas?.has('k26b')) {
    const hk = { ok, openPage, waitSummary, OUT, join, want: () => true };
    for (const f of [k26bDrift, k26bTheory, k26bPoly, k26bPolyExports]) await f(browser, site.base, flags, { ...hk, dropFiles, ownerDir, existsSync, readFileSync });
  }
  // K24c (BL251, BL255, BL256): two pairs, a log's own range and settings: ui-k24c.mjs in the areas it touches, or `k24c` alone.
  await k24cAreas(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, OUT, join }, want, areas?.has('k24c'));
  // K27b (BL899, BL802, BL803, BL893, BL894): ui-k27b.mjs in compare, drift, theoryfig and exporttab, or `k27b` alone.
  await k27bAreas(browser, site.base, flags, { ok, openPage, waitSummary, OUT, join }, want, areas?.has('k27b'));
  // K27c (BL898, BL891, BL805–BL809): ui-k27c.mjs in the areas it touches, or `k27c` alone.
  await k27cAreas(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, ownerDir, existsSync, readFileSync, OUT, join }, want, areas?.has('k27c'));
  // K23 (BL407 and K22's leftovers): ui-k23.mjs in adc, exports, report, exporttab and theory, or `k23` alone.
  await k23Areas(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, OUT, join }, want, areas?.has('k23'));
  // K28 (BL810, BL811, BL815, BL820–BL822): ui-k28.mjs in the areas it touches, or `k28` alone.
  await k28Areas(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, OUT, join }, want, areas?.has('k28'));
  // K29 (BL823, BL825, BL827–BL829): ui-k29.mjs in the areas it touches, or `k29` alone.
  await k29Areas(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, OUT, join }, want, areas?.has('k29'));
  // K30 (BL816, BL824): ui-k30.mjs in the areas it touches, or `k30` alone.
  await k30Areas(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, OUT, join }, want, areas?.has('k30'));
  // K32 (BL826, the owner's answers of 2026-12-24): ui-k32.mjs in the areas it touches, or `k32` alone.
  await k32Areas(browser, site.base, flags, { ok, openPage, waitSummary, dropFiles, noOverflow, OUT, join }, want, areas?.has('k32'));
  // K27d (BL804): the pair's clock at a large rate difference: ui-k27d.mjs in compare, or `k27d` alone.
  if (want('compare') || areas?.has('k27d')) await k27dClock(browser, site.base, { ok, openPage, waitSummary, OUT, join });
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
