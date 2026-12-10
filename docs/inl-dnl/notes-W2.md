# Notes from step W2: a row's press opens the Inspector (R23, D58)

Step W2 of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10.

## What changed

- **LogsPanel.tsx.** A press on a log's card (`inl-log`: its name, its empty space, its colour mark, its facts and
  parts; not its ⋯ menus, the P/N badge or the rename field: `SKIP` in the file) selects the log and opens its trace
  in the Inspector's section Trace through `onLook` → InlTool's `openTrace(null, '*', 'log:<id>', name)`. The whole
  card is the target, as the plotter's trace row is (milestones-5 named the head, its Done when the box; the box
  serves both). The focus is put on the name first, so the section's × (plotLooks' `closeTrace`) gives it back there;
  the section's heading takes the focus (no longer the colour field). Opening makes no undo entry.
- **The colour mark** `inl-log-swatch` is a plain `span` (`aria-hidden`), dimmed (`data-hidden`, opacity 0.35, as the
  plotter's trace row) while the log's trace is hidden in every chart (`edit.plots.looks['*']`). Colour is edited in
  the Inspector only. The words `inl.log.colourTip` are gone; `inl.log.selectTip` now says "Open in the Inspector".
- **The name** `inl-log-name` (new test id) is the card's button: Enter and Space open; a double-click renames. The
  second click of a double-click (`detail ≥ 2`) does not open again, and TraceInspector's focus never leaves a text
  field outside the section, so the rename field keeps the focus even when the section mounts after it.
- **The pair's box** `inl-pair` (its heading is now the button `inl-pair-open`, words `inl.pair.openTip`) opens,
  through LogsPanel's `onPair`, the Inspector's Pair section (InlInspector's new `reveal` prop, `{ id, seq }`) and the
  Sweep's `diff` look (`openTrace(SWEEP_KEY, 'sweep', 'diff', 'P − N')`). Its buttons and the clock chip do not open.
- Harness: six areas selected a log with `querySelectorAll('button')[1]` (the name after the old swatch button); they
  now click `[data-testid=inl-log-name]` (ui-adc, ui-codesel, ui-drift, ui-headhome, ui-inventory, ui-plotview).

## Checks

- Area `plotlooks` (also `--area traceinsp`) runs the new ui-rowopen.mjs after ui-traceinsp.mjs: the mark a span;
  a press on the name, the empty space and the mark; × giving the focus back; the ⋯ menu opening nothing; Tab to the
  name and Enter, Space; the pair's box opening `diff` and the Pair section, × back to `inl-pair-open`; Undo's label
  and state unchanged; a double-click renaming (one entry); a phone's Setup sheet. 45 PASS.
- The whole `npm run ui`: **1538 PASS**, every check (W1 left 1525). B-JS **116.7 kB** (budget for the step 116.9).
  `npm run verify` passes.

## Shot

`scripts/harness/inl/out/w2-row-open-1440.png` (Dark, 1000 px): log A opened by its name, the Inspector showing
"Trace · A" with its colour, width, style, markers, opacity and name, the Data section under it.

## For W4b and W5b

- In the left column the section Trace sits under Logs, so opening it scrolls the column and the logs leave the
  screen (as in W0's shot). W4b moves the Inspector to the right panel; then the opener only shows that panel
  (`setTraceOpener` in InlTool) and the scroll stays inside it. A double-click whose first click scrolls the column
  could miss the name for a slow hand until then.
- `SKIP` and `pressed` in LogsPanel.tsx are the rule W5b's Traces rows can share (a press on a row, not on its eye,
  ⋯ or remove).
