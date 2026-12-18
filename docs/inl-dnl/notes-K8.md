# Notes K8: status line and notes (BL437, BL261, BL416, BL417, BL410), 2026-12-18

Step K8 of [backlog-sweep.md](backlog-sweep.md). All five items are built; none needed a plotter or studio file.

## What changed

- **Moved first:** the status note (top) and the status line (bottom) left `InlTool.tsx` for the new
  [StatusLine.tsx](../../components/Inl/StatusLine.tsx) (`StatusNote`, `statusChips`, `rangeText`, `StatusLine`).
  `InlTool.tsx` went from 39 631 to about 37 300 bytes.
- **BL437:** the warnings box no longer scrolls sideways. `StatusLine` measures the chips (a ResizeObserver on the box)
  and hides (`data-over`, `visibility: hidden`) every chip that does not end inside the box; after the box a
  "+n more" chip (`inl-warn-more`, `data-n`) opens the dock's Notes tab. With no room at all it reads "n warnings".
  The example at 1024×768: 3 chips shown whole, "+1 more"; at 1440 all 4 fit and there is no extra chip.
- **BL261:** the dock's Notes tab lists the warnings first (`inl-note-warns`, buttons `inl-note-warn`), each leading
  to its place as its chip does (`go` in InlTool.tsx is handed to the dock as `onWarn`). On a phone the status line
  has only the one chip "n warnings" (the box is `hidden`; `.status[data-warns] .chips` leaves it 8em).
- **BL416:** a range chip (`inl-range-chip`, a button styled as a long chip) on the status line when a range or a
  left-out stretch is chosen: "range 19:15:41.908 – 23:40:30.04", "· n left out", or "n left out" alone; a press opens
  the Sweep tab. The times are the first log with a range, on the shown clock (`refTime`). The Sweep tab's minimap
  is a `slider` (`aria-valuenow` the view's middle in % of the span, written with each frame): when focused, ←/→ move
  the view a tenth of its width, Shift+←/→ a whole width, Home and End go to the ends; the width is kept and the view
  stays inside the span. Its words say so (`inl.ov.minimap`).
- **BL417:** the chart's note (and the ADC box's) is `ChartNote` in ChartStrip.tsx: a button with an "i" and the text
  cut by an ellipsis; a press opens the whole text in a popover (the browser's `popover="auto"`: top layer, Escape and
  a press elsewhere close it), placed under the note and kept on screen. On a phone the button is the "i" alone at
  the strip's end (the text kept for screen readers), where before the note was hidden.
- **BL410:** the note and the toolbar rows are in a named `section` (`inl-top`, "Note and toolbar"). axe's `region`
  then still found one node: each workspace tab panel (`role=tabpanel` named by its tab) counts as content of its
  own (axe-core 4.14 `hasContent` counts an accessible name), and the panels were outside every landmark. So each
  workspace's `main` is now the outer element with the tab panel inside it: the analyser
  (`main#main-content.work` > `div.workPanel#inl-ws-panel-analyser`; the stage's old `main.body` is a `div`), the
  Theory tab (`main[data-testid=inl-theory-view]` > `div#inl-ws-panel-theory`) and the Export tab
  (`main.xtView` > `div.xtMain#inl-ws-panel-export`). The headline's popups (HeadlineEdit.tsx `PopFrame`) are portalled
  into that `main` instead of the shell. Test ids, ids and classes stayed where the harness reads them; ui-exporttab's
  `main` check accepts the view itself.

## Checks

`npm run ui -- --area shell,tables,a11y,studio,headline,theory,exporttab --verbose`: every check passes (338). axe
in Light, Dark and High Contrast: 0 serious or critical, 6 moderate, all `heading-order` (the Traces tab's
sub-heading, not this step's); no `region` (earlier in this step: 21 moderate, `region` on every state at `.below`,
`#inl-ws-panel-export` and the headline's tile menu). D42 at 390×844 on arrival: the chart keeps 60.8 % (strip 73 px,
note 32 px). Light, Dark and High Contrast were looked at once each at 1024×768 (the note's popover, the dock's Notes
with the warnings, "+1 more" on the status line) and the phone at 390×844 (the "i" popover, "4 warnings").

`npm run check:repo` passes (40 kB budgets, EN/NB parity). `npm test` (in `npm run verify`, so build:export did not
run after it): 2210 of 2220 pass; the 7 failures are not this step's: 4 timing budgets under the parallel agents' load
(the plotter's F52, exports and analysis jobs on 10M samples, the spectrogram; levels.test.ts' 16-bit case at
2.2 s), and 2 serial-monitor captures tests (lib/serial, untouched here). B-JS: 119.9 kB of 120 (`check-bjs.mjs`
after the step's build): close to the budget, so the next page step should look for room before it adds to the first
load.

New checks: `scripts/harness/inl/ui-k8.mjs`, run at the end of area `shell` (landmark, the note's popover at 1440 and
390, the range chip, the minimap's keys, no cut warning at 1024, the phone's one chip and the Notes list); area
`tables` now checks that no warning chip is cut, that "+ n" counts the hidden ones, and that Notes lists every warning
as a link, and it reaches a hidden warning through Notes.

## For the owner to look at

- The range chip shows only when a range or a left-out stretch is chosen (nothing for the whole log), so the line
  stays short by default. If it should always show ("whole log"), it is one line in `rangeText`.
- The "+n more" chip opens the dock's Notes; a small menu of the hidden warnings would be the other way.
- The chart note's popover is plain text under the strip; the phone's "i" sits at the end of the strip, which scrolls
  sideways (reached by scrolling, as Show ▾).

## For the coordinator to merge

- modules-page.md, after the ShellParts.tsx line: "- [StatusLine.tsx](../../components/Inl/StatusLine.tsx) (K8, out of
  InlTool.tsx): `StatusNote` (the note, `inl-status-note`, What works), `statusChips`, `rangeText` (BL416: the chosen
  range on the shown clock, `inl.chip.range`/`left`), `StatusLine` (waits, chips with the range chip
  `inl-range-chip` opening the Sweep tab, the pick, the warnings box `inl-warnings` with `data-fit`: chips past its
  end `data-over` and hidden, the rest on `inl-warn-more` (`data-n`; "n warnings" on a phone, where the box is
  hidden) opening the dock's Notes; ViewHint, RemoveNote, undo label, Tables; `data-warns` on the line)."
- modules-page.md InlTool.tsx line: the analyser is `main#main-content.work` (`inl-analyser`, inert and `data-off`
  under Theory/Export) holding `div.workPanel` (`#inl-ws-panel-analyser`, the tab panel), whose children are
  `section.top` (`inl-top`, the note and toolbar rows), `div.body`, StatusLine and the phone bar. Theory and Export:
  `main` outside, the tab panel inside (TheoryTab.tsx, ExportTab.tsx).
- modules-page-dock.md InlDock.tsx: "K8 (BL261): `warns`, `onWarn`; Notes lists the warnings first (`inl-note-warns`,
  `inl-note-warn` with `data-kind`)."
- modules-page-results.md ChartStrip.tsx: "K8 (BL417): `ChartNote` (`inl-chart-note`, `inl-adc-note`: a button with
  the "i" and the text, the popover `<testid>-full`), used by ResultCharts and AdcBox." Overview.tsx: the minimap is a
  slider with keys (BL416).
- modules-headline.md HeadlineEdit.tsx: popups portalled into the nearest `main`.
- modules-harness-ui*.md: `ui-k8.mjs` (part of area shell) and the new checks in `ui-tables.mjs`.
- Backlog: BL437, BL261, BL416, BL417, BL410 done (move to done.md); backlog-sweep.md: K8 done.
