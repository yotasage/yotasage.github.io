# Plotter: research and session record

Gathered 2026-12-04 in one planning chat. Labels as in [plan.md](plan.md): **Verified** (read in the code), **Reported** (from a review), **General knowledge** (confirm in the named step). Notes files written by later steps override this file where they disagree.

## 1. The request

The owner had two AIs review the "Plotter & waveform viewer" (`.local/November_Review/Gemini_4_Neon.md`, then `Claude_Sonnet_5.5.md`, which checked the first against the code) and asked for the coordinator's view. After that answer, the owner asked what else would improve performance, UI and UX, with this aim: *a tool people want to use and choose over other common plotting methods, that feels polished and high-end and could easily be mistaken for a program made by a large company such as Adobe.* The owner agreed with the recommendations and asked for everything to be documented as recommended, split into several documents rather than one plan, taking a notes-tool plan set (plan, architecture, milestones, research, security) as inspiration. The owner then answered the open questions (plan.md "Owner answers"), said the work will run on the workstation rather than the laptop the plan was written on, and that a Gemini 4 Neon cloud session will build the same plan in parallel for comparison (plan.md "Two runs side by side"). Two lasting rules came out of the session and are in CLAUDE.md: never search the home or OneDrive folders, and ask before installing software.

## 2. What was read

- **Verified (read 2026-12-04):** the two reviews; `CLAUDE.md`; `docs/agent-workflow.md`; `docs/BACKLOG.md`; `docs/ui-redesign/plan.md` (direction section); `docs/python/` (structure only); in the code: `PlotterTool.tsx` (autosave, history, trace resolution), `usePlotterStudioHelpers.ts` (`resolveTracesFromDatasets`), `layout.ts` (transforms, `decimateSeries`, zoomed Y bounds), `pyramid.ts` (cache), `history.ts`, `usePlotCanvasPointer.ts` (pointer-up), `StyleAndAxesPanel.tsx` (legend list), `types.ts`, `workspace.ts` (deserialise), `idbAutosave.ts`, `worker.ts`, `exportCode.ts` (escaping), `exportSvg.ts` (escaping), `lib/waveforms/loaders.ts` (NPZ), `PlotCanvasStage.tsx` (keys), `lib/ui/toolCatalog.ts`, and file sizes and exports of every plotter file.
- **Not read:** `AnalysisPanel.tsx` beyond its mount of `StyleAndAxesPanel`, `engine.ts` and `engineExtras.ts` beyond the lines named in findings, the CSS, the running page. S0 reads what each Reported finding needs.

## 3. The two reviews, in short

**Gemini 4 Neon** (broad review; findings with ids in [findings.md](findings.md)):

- *UI:* a full-viewport studio shell instead of a scrolling page (measured 1719 px tall at 1440×900, canvas 714×520, seven bars); three competing Inspectors that drifted apart; duplicated figure, limit, trace, snap and Y1/Y2 controls ("about 140 px of canvas height" to reclaim); a single-row toolbar; custom controls instead of native ones; duplicate icon; two hint strips; scrub glyph; mobile order; dark minimap shade; the legend value bug.
- *UX:* the drag-undo bug; cursors and datasets in undo with labels; Space-drag pan; resizable panels; inline text editing; draggable reference lines; marquee selection, group move, align and distribute; contextual power features; the Ctrl+K clash; consistent V/H; formula chips at the caret, autocomplete, live checks and reactive derived traces.
- *Performance:* the autosave freeze; gesture frames through React; caches busted by transforms; zoomed Y scan; `Array.from` per draw; uncached decoders; ungated analysis; untransferred worker replies; digital and XY scaling; minimap resize.
- *Features:* export parity (fits, insets, fills, decoders, cursors, heatmaps, PDF legends, text boxes, arrowheads); custom export sizes, preview, bundles; per-lane legends; multi-trace histogram and eye; layer search, groups, lock, drag between lanes, palette themes; protocol packet table; Bode layout, spectrogram, harmonic table, error bands, cross-correlation, transfer function; rich text everywhere; multi-tab figures; CSV import dialog; saved indicator.
- *Roadmap:* fixes, then UI unification, then rendering and worker performance, then features and export parity.

**Claude Sonnet 5.5** (check of Gemini against the code, without running it):

- Confirmed: legend values, drag undo, main-thread autosave (and double serialisation), legend over the first subplot only, histogram and eye on `traces[0]`, `StyleAndAxesPanel` twice, duplicate icon, chips at the end, polynomial regression in all three exporters and the PDF outside-top legend, untransferred worker replies, no minimap `ResizeObserver`, decoders per paint, dark minimap shade, Ctrl+K with `stopPropagation`.
- Bigger than said: the memo dependency on the whole `figure` makes every Analysis memo recompute per pan frame, with a full copy and sort for statistics; fixing it is "probably the single best performance change".
- Overstated: cache busting (only transformed traces), zoomed Y scan (only near-full-range views of big data), the freeze (it hits when you pause, not mid-drag).
- Corrections to its own earlier reply: the CSV import dialog already exists; there are 37 tests in three files, including SVG and Python export checks (the coordinator confirmed the count); Parquet is absent.
- Order: four small fixes; memo dependency, tab gating, native autosave; UI consolidation; Parquet and sweep/corner features, then a shared render layer for exports.

## 4. The coordinator's view (from the chat)

- Both reviews missed the root cause: the plotter has no plan, module map, harness or CLAUDE.md entry (F36), so features got new places instead of one home. Fix that first.
- Sonnet's "overstated" on cache busting is wrong for waterfall mode: every visible trace after the first is transformed, so their arrays and pyramids are rebuilt per pan frame (F6). The lasting fix is transforms at draw time, not only the memo.
- Pan and zoom belong out of undo; then only real edits need the gesture snapshot. The bug is worse than both said: the pre-drag state is unreachable (F2). Cursor moves should not be undoable.
- On autosave, Gemini's severity is right in practice: on big files one pauses after nearly every gesture.
- `Array.from` in `decimateSeries` is cheap (F8); Ctrl+K should join the site palette, not move to another key.
- Move the shared figure description before new features, and trim Gemini's feature list to what the owner will use.
- For a "large company" feel: speed, consistency and the first minute matter more than features. Concretely: one data worker drawing on `OffscreenCanvas`; time axes as start and step; 32-bit option; streaming load; GPU only for density views; lazy chunks; measured budgets; a design spec and screenshot matrix; SI axes; axis badges and measurement chips; short animations; app theme separate from figure theme; a start screen; an installable app with file handling; smart defaults; publication export presets; compare captures; linked cursors; helpful errors; touch; accessibility; a benchmark against the alternatives.
- Security (found while writing these docs): unvalidated workspace settings flow into the Python, TikZ and SVG exporters without full escaping (F30–F33), and NPZ has no ZIP limits (F34).

## 5. Options considered

| Question | Options | Chosen | Why |
|---|---|---|---|
| Line rendering | Canvas 2D; WebGL2 for everything; a library (uPlot, MIT) | Canvas 2D, WebGL2 for density only (D11) | Lines are reduced to about the canvas width, so Canvas 2D is fast enough; WebGL text and export parity cost more; a library would replace a working engine and its export paths |
| Where to draw | Main thread with rAF coalescing; worker with `OffscreenCanvas` | Worker, with a main-thread fallback (D7) | React work can never stall a frame; heavy analysis moves with it |
| Storage | IndexedDB; OPFS | IndexedDB with structured clone of typed arrays | Already in use; stores typed arrays without conversion; OPFS adds little for whole-array writes |
| Undo | Command pattern; snapshots with gestures | Snapshots with gestures and labels | Snapshots are cheap once arrays are out of the document; the existing stack stays |
| Export | Fix four exporters; one shared description | Shared description (D26) | Parity by construction; every new feature is added once |
| "Simple mode" | A plotter-only simple mode; Design System v2's Quick/Standard/Teaching | Design System v2 modes (D34) | Already a site concept with a header control |
| Keys for zoom back | Alt+arrows; brackets; `B` | `B` / `Shift+B` | Alt+arrows are browser navigation; brackets need AltGr on Norwegian keyboards |

## 6. Benchmark tasks (D36)

Run by the coordinator, not the owner (Q3), at S2 and again at Checkpoint 3 and R1 (`npm run bench`). Each task goes from "file on disk" to "done":

| Task | Plotter | Alternatives |
|---|---|---|
| T1: Open a 50 MB LTspice `.raw`, show V(out), measure its 10–90 % rise time | scripted session | LTspice's viewer; Python + matplotlib with a raw reader; MATLAB |
| T2: From a CSV with two channels, make a figure for an IEEE single column (3.5 in, 8 pt text, both axes labelled with units) as PDF | scripted session | Python + matplotlib; MATLAB; Excel |
| T3: Compare two captures of the same signal: align them on the rising edge and show the difference | scripted session | Python + matplotlib; MATLAB; Excel |

**How each side is measured (D36):**

- **Plotter:** a harness script performs the task through the UI as a person would (clicks, keys, drags), counting user actions and measuring wall time with the page's own work only (no waiting for the script itself).
- **Python + matplotlib and MATLAB:** the shortest clear script a competent user would write (written once, kept in `scripts/harness/plotter/bench/`), counted in lines and run on the workstation with its run time measured (`matlab -batch` for MATLAB). Whether the output meets the task (size, font size, labels, correct rise time) is checked, not assumed.
- **Excel and LTspice's viewer:** the steps a person takes, written down from the program's own menus and counted as clicks and key presses, labelled **counted, not timed**. Excel is not automated.
- Each result records the machine and the versions. The cloud run (plan.md "Two runs side by side") records only the plotter's side and matplotlib if its sandbox has Python.

The plotter should need clearly fewer actions than every alternative on all three tasks, and finish T1 and T3 faster than the scripts, by R1. A task where it does not becomes the next thing to fix.

## 7. General knowledge to confirm

| Claim | Confirm in |
|---|---|
| `OffscreenCanvas` with 2D context and `transferControlToOffscreen` in Chrome 69+, Firefox 105+, Safari 16.4+ | S0, P3a |
| Fonts can be loaded in a worker (`FontFace`, `self.fonts`) for `measureText` and `fillText` | P3a |
| IndexedDB stores typed arrays by structured clone without converting to JSON | P1 |
| `PerformanceObserver` `longtask` entries in Chromium only | S1 |
| `measureUserAgentSpecificMemory` needs cross-origin isolation | S1 |
| A service worker intercepts all requests from pages it controls, including URLs outside its scope path such as `/_next/static/` | X2 |
| File Handling API (`file_handlers`, `launchQueue`) in Chromium desktop only | X2 |
| `File.stream()` and `TextDecoderStream` in current major browsers | P4 |
| Latin Modern fonts use the GUST Font License | not needed: D40 chose OFL fonts |
| CMU Serif (Computer Modern Unicode) and STIX Two are released under the SIL OFL 1.1 | E3 reads each font's licence file |

## 7a. The GUST Font License and this project (owner's question, 2026-12-04)

*General knowledge, not legal advice; E3 reads the actual licence texts.*

- **What it is.** The GUST Font License (used by Latin Modern and the TeX Gyre fonts) is the LaTeX Project Public License 1.3c, plus a *request* (not a condition) that modified versions get a new name. LPPL lets anyone use and share the files; changed versions must be clearly marked as changed (in practice: renamed) and keep the licence.
- **With the site's AGPL-3.0-or-later.** The FSF counts the LPPL 1.3 as a free licence that is *not* compatible with the GPL family. That matters only when LPPL material and AGPL code are combined into one work. A font file served unchanged next to the site's code is a separate work (an aggregate), the same way the site already serves Inter and JetBrains Mono under the OFL next to AGPL code. So serving Latin Modern unchanged would not affect the project's licence, and the project would not have to change its own.
- **Where it gets unclear.** Making a web subset of the font (to keep it small) or embedding a subset in exported PDFs and SVGs could count as a modified version under the LPPL, with the marking and renaming duties that brings. The OFL says plainly that fonts may be embedded in documents and subset; the LPPL does not. CLAUDE.md also does not list the GUST licence among the approved ones, so it would need the owner's decision.
- **Decision (D40, approved by the owner 2026-12-04):** avoid the question. CMU Serif (Computer Modern Unicode) gives the LaTeX look and STIX Two gives the Times look of IEEE papers, both under the SIL OFL 1.1, which CLAUDE.md already approves and which allows subsetting and embedding in documents.

## 8. Sources

- `.local/November_Review/Gemini_4_Neon.md` and `Claude_Sonnet_5.5.md` (local to the owner's machine, not in git; summarised in §3).
- The notes-tool plan set used as a model (on the owner's laptop only, not in git).
- The code at commit `1fa5977` and the repo docs named in §2.
- No web search was run; browser facts are General knowledge until confirmed.
