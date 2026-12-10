# Notes from step W1: the view tools in one place (R25, D57)

Step W1 of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10. During the step the owner said yes to W0's
five defaults and asked for the INL toolbar **equal to the plotter's** (CLAUDE.md, "The studio tools look and work as
one"); the FFT coordinator and the owner agreed to BL450's fix in the shared `PlotterToolbar.module.css`.

## What moved

- **The toolbar row is the plotter's.** InlTool.tsx draws it with PlotterToolbar.module.css's `wrap`, `bar`, `group`,
  `end`, `btn`, `on` and `wideText`, as PlotStageToolbar.tsx does: `[◧] | File ▾ Export ▾ | Fit ← → | Select Pan
  Zoom Notes ▾ | Traces ▾ Export chart ▾ | Showing [source ▾] ······ Undo Redo · ? · headline · [◨]`. The Logs toggle
  moved to the row's start (as the plotter's left drawer), Undo and Redo to the end group with their words from 1240 px
  (the plotter's `wideText`). InlShell.module.css's `.toolbarRow` is PlotterShell's (padding 4 × 8 px, the bar
  scrolling inside); `.toolSep` and `.toolSpacer` are gone.
- **The view tools** (ViewTools.tsx) are rendered once, in that row, in the plotter's groups and order: View (Fit,
  Back, Forward), Tools (Select, Pan, Zoom box as a radio group, Notes ▾), then Traces ▾ and the chart's export.
  `inl-view-tools` is `display: contents`, so the groups are the bar's own items. The export's slot and name follow the
  tab shown: `overview` / `inl-sweep-export` on the Sweep, `adc` / `inl-adc-export` on the ADC box, `chart` /
  `inl-chart-export` on every other chart. Every test id is kept.
- **Nothing hides.** FigureButton.tsx and TracesMenu.tsx draw OffMenu.tsx (ToolbarMenu's classes and caret, disabled)
  with the reason as tooltip while their slot has no figure (`inl.view.noFigure`) or no chart with traces shows
  (`inl.view.noTraces`), e.g. on the empty page; a marker note on a chart without codes was already a disabled item
  with its reason.
- **The strips** (ResultCharts' two, AdcBox's, InlTool's no-DAC strip) keep tabs, More ▾, Show ▾ and the note; the
  note is the strip's `aria-describedby` (`role=group`). Below 768 px the strip is one line that scrolls sideways, the
  note hidden; the view tools are a second toolbar line (`inl-toolbar-view`, role toolbar, "Chart tools").
- **Pressed looks:** every pressed toolbar button (the panel and headline toggles, the Sweep's fullscreen, the pointer
  tools, Notes ▾ and Traces ▾ when on) uses the plotter's `.on`; INL's P1 `.toggle` (D50) is gone. BL450
  fixed in `PlotterToolbar.module.css`: `.on` and `.moreBtn.on` draw `--pl-accent` as ink (and `.on` as border) on
  `--pl-accent-soft`. No other plotter file changed.
- **Not imported:** PlotStageToolbar.tsx's `Btn` and `Group` (the group is not exported, and the module would bring the
  plotter's keys, scales, FitYMenu and palette into B-JS) are copied as the same markup in ViewTools.tsx; the icons
  stay InlIcons.tsx's copies of PlotterIcons.tsx (V6d), now at their 16 px default. Area `toolbar` checks both equal.

## Measured (area `toolbar`, scripts/harness/inl/ui-toolbar.mjs)

- Every tool's rectangle on 30 measured tabs (empty page, the example before its first result, the accepted pair with
  every strip tab and More ▾ chart, the ADC box's Sweep, Code histogram and Transition levels): **0.00 px** apart at
  1440, 1280, 1024 and 390 in EN and NB. x of Fit … export at 1440 EN: 187 218 249 292 323 354 385 431 465 (NB 10 px
  further right: "Fil"/"Eksporter" are wider than "File"/"Export"); y 83 (99 at 1024, where the status note takes two
  lines). At 390 the group is its own line (x 4 … 282, y 122), the page never wider than the screen.
- Against `/plotter/main` with its first example at 1440, 69 rows over Light, Dark and HC all equal: button 28 px high,
  padding 0 6 px, radius 12 px, 1 px border, 28 px min width, 600 11 px; 1 px between buttons and 13 px across a
  group's hairline (1 px solid `--pl-line`, margin 5, padding 6, gap 1); pressed `--pl-accent-soft` with `--pl-accent`
  ink and border; disabled opacity 0.4; the SVG of Select, Pan, Zoom box, Back, Forward, Fit, Undo, Redo and the left
  panel toggle identical (viewBox 0 0 24 24, 16 px, stroke 2.25, same paths).
- A pressed tool button's icon on its tint: INL 3.86 / 7.86 / 12.93 :1 (Light / Dark / HC), the plotter 3.35 / 10.06
  / 12.93 :1, before BL450's fix 1.64 / 1.03 / 1.28 :1.
- B-JS 116.6 kB (unchanged).
- The whole `npm run ui`: 1525 PASS, every check. The headline toggle and the Sweep's fullscreen moved from INL's
  `.toggle` to the plotter's `.on` after that run's build; areas `contrast`, `headline`, `overview`, `a11y` and
  `toolbar` were run again on a new build and pass (5, 82, 44, 49, 25 PASS).
- The plotter's own harness (UI_ONLY=toolbar,toolbarnb,a11y,axe,shell): 77 PASS, 0 FAIL.

## Shots

`scripts/harness/inl/out/w1-toolbar-<light|dark|hc>-1440.png`, `w1-toolbar-390.png` and `w1-vs-plotter-1440.png`
(INL's row over the plotter's): the same button size, spacing, hairlines and pressed look; on a phone File, Export,
the source, Undo, Redo, ?, headline on the first line and the view tools on the second.

## Choices

- The brief's order (Select … Notes ▾ | Back · Forward · Fit | Traces · export) gave way to the plotter's (View before
  Tools, Fit first in View) at the owner's word "equal to the plotter's toolbar"; the Logs toggle moved to the row's
  start for the same reason. D57's status in decisions-2.md says so.
- Area `toolbar` (milestones-5.md named area `strip`; the brief named `toolbar`) compares rectangles across every state
  as well as every tab, so it also holds the group still when a file opens or the pair is accepted.

## Left for later

- W4b and W5b move the panels; the toolbar needs nothing more from them. The headline toggle and the right panel
  toggle stay in the end group.
- The ADC export's disabled state before the box's first figure is rarely seen (the fixture computes fast); the empty
  page checks the same component.
