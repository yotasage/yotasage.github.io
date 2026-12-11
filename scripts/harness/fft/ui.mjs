// The FFT tool's browser checks: `npm run ui [base URL] [-- --area=a,b] [--verbose]` (docs/fft/milestones.md
// "Harness", step S1b). Without a base URL: `next build` in the worktree (retried once; next-env.d.ts and AGENTS.md
// written back), then `next start` on 3029, stopped at the end; with one (e.g. a dev server on 3030) the build is
// skipped. The areas run in Edge headless (else Chrome, else Playwright's Chromium), each flow in its own context;
// then the session's requests, page errors and console errors are judged. Prints one table (area, check, PASS / FAIL
// / XFAIL [finding] / XPASS / SKIP / NOTE); exit 1 only on FAIL.
//
// Areas: `window` and `coherent` (moved from the plotter harness), `waits` (the FFT tool's read and Welch waits, from
// the plotter's ui-waits3.mjs), `today` (today's known failures as XFAIL with their finding, and the plotter's Send
// to FFT), `files`, `undo` (U1b: undo, redo and the session restored on reload), `shell` (U1c-1: the studio shell, its splitters and layout), `setup` (U1c-2a: Data & Setup's sections, their collapse, their fit at 240 px in EN and NB), `dock` (U1c-2b: the dock's tabs, the Results list at ≤ 220 px in EN and NB, the one-row toolbar, the Export dialog's formats), `onehome` (U1c-2c: the inventory, every setting and metric in one place with the known duplicates as XFAIL, every setting reachable with at most one opening click), `compare` (U1c-3a: the Compare dock tab, its overlays on the one plot, undo, reload, the old Compare workspace mapped), `theory` (U1c-3b: the examples in the Datasets list, the old Examples and Theory workspaces mapped; U7, D40: the Theory tab from each "i", the tabs, `#theory` and a part's anchor, Escape, Back and the focus, the analyzer kept and inert with nothing sent or redrawn, the session, EN and NB at 390, 1024 and 1440, phone; `dock` checks the stacked dock's height at 390 px). `zoom` (U2b-1: the wheel rules, box, pan, Space, Fit, the zoom history, pinch, reload and a settings change keep the view), `hover` (U2b-2: the peak snap on a 2^20-point DFT, Alt for the exact bin, the badges, no React commit on a move, Zoom to tone and to band, the legend's drag, reload and hide, a Compare overlay through its one home, the tap readout), `cursors` (U3b: C and Shift+C at the tone and H2, the Cursors tab's numbers against the worker's and noise-white's truth, drag, arrows, Delete, undo and redo, the peak walk, reload, the re-bin note, CZT, no React commit on a drag), `markers` (U3c: M and a hover badge's click pin with one undo entry each, the Markers tab, rename, remove, select and Delete, reload, a new fs, the pinned markers and A and B in the SVG and PDF exports, the chips' numbers, their rows' flash and their place above the X axis), `numbers` (U4a: the page's text in the states above read for P19's padded zeros and P7's old words, the floor's one name in switch and plot, the Welch title; U4b-1: no developer code in the text or tooltips, the conditions in words; U4c-1: no check id), `fixes` (U4c-1: each check's fix button clears its check, changes its setting and is one worded undo entry; Snap in the coherence home), `band` (U7e: a band of 0–100.77 kHz typed on one example, then the six examples: each takes its own setup and f₀; a file with the band kept shows C16 and both its fixes clear it and undo), `phone` (U5a: the phone layout at 390×844: the plot first, the top bar and More, the sheets, every inventory control reached, nothing sideways, the Shape legend), `touch` (U5b-1: real touches at 390×844: the two-finger pinch and pan locked within 20°, the long press for A, the double tap's Fit, the tap readout's badges, one finger's tools, no page scroll or zoom, the sheet's handle swipe), `strip` (U4d-1, D38: the headline strip: each preset's figures and values against their homes on the fixtures, a tile's click and flash, Customize, the rail's pins, a tile's menu, undo, reload, the session and the strip's own key, the band tiles, NB, the phone row; U4d-2a's limits and collapse in ui-strip-limits.mjs; U4d-2b's meter view and differences to a reference in ui-strip-meter.mjs), `a11y` (U6b-1: axe-core in every state of the screenshot matrix and the popovers', the keyboard-only walk with its order and focus rings in three themes and the inventory reached by keys, the plot's tab stop, text alternative, arrow keys and live region, the dialogs' focus and Escape), `layout` (U6b-2b: every state of the screenshot matrix in NB and EN at 390, 1024 and 1440 with nothing cut off, overlapping or sideways, the Theory's window table at 390, the Compare show column's header words). `notes` (U8d-2a, D43: the Text and Arrow tools, a note's place, editor, drags, Escape, Delete, double click, the unit rule, reload, the link, a hostile session, the escaped exports, the part's wait and its chunk off the first load). `start` (X1b-1a, ux.md §6: the start screen on a first visit with no analysis run, an example in one click, Open and a pick in two actions, a reload restoring the session, the Start button with Continue and Escape, Paste data, NB, 390 px). `keys` (X2b-1a: the page's one key router on lib/fft/keys.ts: every moved key with the focus on the body and on a toolbar button, Backspace, ⌘Z, nothing in a text field, an open toolbar menu, the Coherent setup dialog, the Theory tab or under the meter view, Delete's order note → marker → cursor, Space-pan and the focused plot's arrows). `link` (X2c-1: a settings link reproduces the analysis when the same file is opened after it, with no session and in a new tab with the session, the Results list, the strip and the Cursors tab equal to the last digit shown; the open with the link one undo entry; a file of the same name with other data and "Use the link's settings anyway"; a raw read's options carried; the pending link kept over a reload; X2c-2: the start screen's link card, its Open…, a recent file in one click, a pasted link's words, its × over a reload, NB at 390 px, axe). `auto` (X2d-1: the automatic choices' chips at the plot's lower right: each on its record, the reason, Keep as one owned undo entry with the numbers unchanged, Back to Auto and its undo from the palette, a kept choice over a dataset switch and a reload, the palette's rows, the menu's keys, Show in Setup, clear of the band chips, legend and badges at 1440 and 1024 px, NB, axe on an open menu; X2d-2: the Setup marks on the window, estimator, fs and N with their reason, Keep, Back to Auto and undo, the phone's one "Auto · n" chip at 390 px in EN and NB). `export` (E1d-1: the Export dialog off the first load, opened by the toolbar's Export…, Ctrl+E and the palette with the focus in and back, the IEEE preset's preview, PNG, PDF and SVG at 252 pt, the setup over a reload, every format's file name, the wait when slow and Cancel). `report` (E2c-1: the Export dialog's Data group on the results model's writers: every results and Compare file equal to the writers' text on the page's result in EN and NB, and holding the page's shown strings (the Results rail, the dock's Harmonics, Spurs and Compare rows, the checks) on tone-harm and the Two-Tone example; the Compare formats' reasons). `statusnote` (R1a: the status note under the title bar in the served HTML and with JavaScript off, its What is checked opening and closing in EN and NB at 1440 and 1024 px). Later steps add areas: a `ui-<area>.mjs` exporting `run<Area>(browser, base)`, listed in AREAS.

import { check, launchBrowser, note, printUiTable, ROUTE, session, startSite } from './ui-lib.mjs';
import { runWindow } from './ui-window.mjs';
import { runCoherent } from './ui-coherent.mjs';
import { runWaits } from './ui-waits.mjs';
import { runToday } from './ui-today.mjs';
import { runFiles } from './ui-files.mjs';
import { runUndo } from './ui-undo.mjs';
import { runShell } from './ui-shell.mjs';
import { runSetup } from './ui-setup.mjs';
import { runDock } from './ui-dock.mjs';
import { runOneHome } from './ui-onehome.mjs';
import { runCompare } from './ui-compare.mjs';
import { runTheory } from './ui-theory.mjs';
import { runScene } from './ui-scene.mjs';
import { runZoom } from './ui-zoom.mjs';
import { runHover } from './ui-hover.mjs';
import { runCursors } from './ui-cursors.mjs';
import { runMarkers } from './ui-markers.mjs';
import { runNumbers } from './ui-numbers.mjs';
import { runFixes } from './ui-fixes.mjs';
import { runBand } from './ui-band.mjs';
import { runPhone } from './ui-phone.mjs';
import { runTouch } from './ui-touch.mjs';
import { runStrip } from './ui-strip.mjs';
import { runA11y } from './ui-a11y.mjs';
import { runLayout } from './ui-layout.mjs';
import { runLabels } from './ui-labels.mjs';
import { runNotes } from './ui-notes.mjs';
import { runStart } from './ui-start.mjs';
import { runKeys } from './ui-keys.mjs';
import { runLink } from './ui-link.mjs';
import { runAuto } from './ui-auto.mjs';
import { runExport } from './ui-export.mjs';
import { runReport } from './ui-report.mjs';
import { runStatusNote } from './ui-statusnote.mjs';

const AREAS = { window: runWindow, coherent: runCoherent, waits: runWaits, today: runToday, files: runFiles, start: runStart, statusnote: runStatusNote, undo: runUndo, shell: runShell, setup: runSetup, dock: runDock, onehome: runOneHome, phone: runPhone, touch: runTouch, compare: runCompare, theory: runTheory, scene: runScene, zoom: runZoom, hover: runHover, cursors: runCursors, markers: runMarkers, labels: runLabels, notes: runNotes, numbers: runNumbers, fixes: runFixes, band: runBand, strip: runStrip, a11y: runA11y, layout: runLayout, keys: runKeys, link: runLink, auto: runAuto, export: runExport, report: runReport };

const args = process.argv.slice(2);
const given = args.find((a) => !a.startsWith('--'));
const only = args.find((a) => a.startsWith('--area='))?.slice(7).split(',').map((s) => s.trim().toLowerCase());
const unknown = (only ?? []).filter((a) => !AREAS[a]);
if (unknown.length) { console.log(`unknown area ${unknown.join(', ')}; areas: ${Object.keys(AREAS).join(', ')}`); process.exit(1); }
const run = only ? only : Object.keys(AREAS);

// Console errors that are not the page's fault, each with the reason it is allowed. None so far.
const CONSOLE_ALLOW = [];

const t0 = performance.now();
const site = await startSite(given);
const { browser, name, version } = await launchBrowser();
console.log(`=== ${name} ${version} against ${site.base}${ROUTE}; areas ${run.join(', ')}`);
try {
  for (const area of run) {
    const ta = performance.now();
    console.log(`--- ${area}`);
    try {
      await AREAS[area](browser, site.base);
    } catch (e) {
      check(area, 'ran to the end', false, `threw ${String(e?.message ?? e).split('\n')[0]}`);
    }
    console.log(`    ${((performance.now() - ta) / 1000).toFixed(0)} s`);
  }
} finally {
  await browser.close().catch(() => {});
}

// The session, over every area that ran.
const origin = new URL(site.base).origin;
// Edge opens its own downloads hub (edge://downloads-hub/…) in the context when a download starts: the browser's page, not
// a request of the site's.
const foreign = session.requests.filter((r) => !r.url.startsWith(origin + '/') && !/^(data|blob|edge|chrome|about):/.test(r.url));
check('session', 'no request leaves the origin (security.md)', foreign.length === 0,
  foreign.length ? foreign.slice(0, 5).map((r) => `${r.area}: ${r.url}`).join('; ') : `${session.requests.length} requests, all to ${origin} (or data:, blob:, the browser's own pages)`);
check('session', 'no uncaught page error', session.pageErrors.length === 0, session.pageErrors.slice(0, 3).map((e) => `${e.area}: ${e.text}`).join('; '));
const cons = session.consoleErrors.filter((e) => !CONSOLE_ALLOW.some((re) => re.test(e.text)));
check('session', 'no console error', cons.length === 0, cons.slice(0, 3).map((e) => `${e.area}: ${e.text}`).join('; '));
const keys = { local: new Set(), session: new Set(), idb: new Set() };
for (const s of session.storage) { s.local.forEach((k) => keys.local.add(k)); s.session.forEach((k) => keys.session.add(k)); s.idb.forEach((k) => keys.idb.add(k)); }
note('session', 'storage keys left', `localStorage ${[...keys.local].join(', ') || 'none'}; sessionStorage ${[...keys.session].join(', ') || 'none'}; IndexedDB ${[...keys.idb].join(', ') || 'none'}`);

site.stop();
process.exit(printUiTable(t0) ? 1 : 0);
