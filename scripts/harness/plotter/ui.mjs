// The plotter's browser checks (`npm run ui [base URL]`, docs/plotter/milestones.md "Harness"). Without a base URL:
// `next build` at the repo root (retried once: Next.js may stop the first build of an agent session when the installed
// version has an advisory), next-env.d.ts and AGENTS.md written back if the build changed them, then `next start` on
// port 3026, stopped at the end. The areas run in Edge headless (else Chrome, else Playwright's Chromium), each in
// its own context; then the session's network requests, storage keys, page errors and console errors are judged.
// Prints one table; exit 1 on FAIL or XPASS. Later steps add areas: a `ui-<area>.mjs` exporting `run…(browser, base)`.

import { expect, guard, note, printSummary, section } from './lib.mjs';
import { ROUTE, launchBrowser, session, startSite } from './ui-lib.mjs';
import { runOpen } from './ui-open.mjs';
import { runLegend } from './ui-legend.mjs';
import { runPanels } from './ui-panels.mjs';
import { runUndo, runUndoItems } from './ui-undo.mjs';
import { runUndoFields } from './ui-undo-fields.mjs';
import { runUndoRemove } from './ui-undo-remove.mjs';
import { runKeyBurst } from './ui-key-burst.mjs';
import { runInline } from './ui-inline.mjs';
import { runKeys, runKeysNb } from './ui-keys.mjs';
import { runExport } from './ui-export.mjs';
import { runHostile, hostileErrorAreas } from './ui-hostile.mjs';
import { runAutosave } from './ui-autosave.mjs';
import { runPrecision } from './ui-fft.mjs';
import { runLoad, runLoadNb } from './ui-load.mjs';
import { runImport, runImportNb } from './ui-import.mjs';
import { runLazy } from './ui-lazy.mjs';
import { runRtb, runRtbNb } from './ui-rtb.mjs';
import { runFormats, runFormatsNb } from './ui-formats.mjs';
import { runShell, runShellNb } from './ui-shell.mjs';
import { runInspector, runInspectorNb } from './ui-inspector.mjs';
import { runOneHome, runRace } from './ui-onehome.mjs';
import { runToolbar, runToolbarNb } from './ui-toolbar.mjs';
import { runStatus, runStatusNb } from './ui-status.mjs';
import { runReadouts, runReadoutsNb } from './ui-readouts.mjs';
import { runPhone, runPhoneNb } from './ui-phone.mjs';
import { runTouch } from './ui-touch.mjs';
import { runA11y, runAxe } from './ui-a11y.mjs';
import { runStart, runStartNb } from './ui-start.mjs';
import { runPackets, runPacketsBig, runPacketsNb } from './ui-packets.mjs';
import { runFity, runFityNb } from './ui-fity.mjs';
import { runSendfft, runSendfftNb } from './ui-sendfft.mjs';
import { runInfo, runInfoNb } from './ui-info.mjs';
import { runBode, runBodeNb } from './ui-bode.mjs';
import { runEdges, runEdgesNb } from './ui-edges.mjs';
import { runEyeui, runEyeuiNb } from './ui-eye.mjs';
import { runProgress, runProgressNb } from './ui-progress.mjs';
import { runRealfiles, runRealfilesNb } from './ui-realfiles.mjs';
import { runWaits2, runWaits2Nb } from './ui-waits2.mjs';
import { runWaits3, runWaits3Nb } from './ui-waits3.mjs';
import { runClock, runClockNb } from './ui-clock.mjs';
import { runDayMarks, runDayMarksNb } from './ui-daymarks.mjs';
import { runAlign, runAlignNb } from './ui-align.mjs';
import { runMulti, runMultiNb } from './ui-multi.mjs';
import { runSpec, runSpecNb } from './ui-spec.mjs';
import { runEyeLanes, runSpecScale } from './ui-f1.mjs';
import { runCurrent } from './ui-current.mjs';
import { runLinked, runLinkedNb } from './ui-linked.mjs';
import { runPubfont } from './ui-pubfont.mjs';
import { runSweep, runSweepNb } from './ui-sweep.mjs';
import { runPresets, runPresetsNb } from './ui-presets.mjs';



const ALL = [runOpen, runLegend, runPanels, runUndo, runUndoItems, runUndoFields, runUndoRemove, runKeyBurst, runInline, runKeys, runKeysNb, runExport, runHostile, runAutosave, runPrecision, runLoad, runLoadNb, runImport, runImportNb, runLazy, runRtb, runRtbNb, runFormats, runFormatsNb, runShell, runShellNb, runInspector, runInspectorNb, runOneHome, runRace, runToolbar, runToolbarNb, runStatus, runStatusNb, runReadouts, runReadoutsNb, runPhone, runPhoneNb, runTouch, runA11y, runAxe, runStart, runStartNb, runPackets, runPacketsNb, runPacketsBig, runFity, runFityNb, runSendfft, runSendfftNb, runInfo, runInfoNb, runBode, runBodeNb, runEdges, runEdgesNb, runEyeui, runEyeuiNb, runProgress, runProgressNb, runRealfiles, runRealfilesNb, runWaits2, runWaits2Nb, runWaits3, runWaits3Nb, runClock, runClockNb, runDayMarks, runDayMarksNb, runAlign, runAlignNb, runMulti, runMultiNb, runSpec, runSpecNb, runSpecScale, runEyeLanes, runCurrent, runPubfont, runSweep, runSweepNb, runLinked, runLinkedNb, runPresets, runPresetsNb];
// UI_ONLY=keys,undo runs only those areas (the name after `run`, lower case); the session checks still run.
const only = process.env.UI_ONLY?.split(',').map((s) => s.trim().toLowerCase());
const AREAS = only ? ALL.filter((f) => only.includes(f.name.replace(/^run/, '').toLowerCase())) : ALL;

// Console errors that are not the plotter's fault, each with the reason it is allowed. None so far.
const CONSOLE_ALLOW = [];
// Storage the plotter may leave (security.md L3), found in the code: localStorage `ys.plotter.autosave.v1` (only
// without IndexedDB), `ys.plotter.stylePresets.v1` (lib/plotter/workspace.ts) and the legacy `ys_plotter_autosave_v1`
// (read, then removed); IndexedDB `yotasage_plotter_studio_v1` (lib/plotter/idbAutosave.ts) and `ys_fft_handoff_v1`
// (O1d-1: Send to FFT's samples for a new tab, lib/waveforms/handoffStore.ts); sessionStorage `ys.plotter.sendFft.v1`
// (O1b: Send to FFT's range). The site's own keys start `site.` (theme, language, mode,
// recent and pinned tools) or `ds.` (wide view, math scale).
// The FFT tool's own keys (docs/fft/security.md: `ys.fft.*` in localStorage, IndexedDB `ys-fft`) appear when Send to
// FFT opens its page in the same browser context (FFT U1b's session, U1c-1's layout).
const LOCAL_OK = /^(ys\.plotter\.|ys_plotter_|ys\.fft\.|site\.|ds\.)/;
const SESSION_OK = /^ys\.plotter\./;
const IDB_OK = /^(yotasage_plotter_studio_v1|ys_fft_handoff_v1|ys-fft)$/;

const t0 = performance.now();
const site = await startSite(process.argv[2]);
const base = site.base;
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

site.stop();
process.exit(printSummary(t0) ? 1 : 0);
