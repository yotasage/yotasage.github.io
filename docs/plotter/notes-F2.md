# Plotter fix F2: one current trace (2026-12-07)

A bug fix on branch `wt-fixb` (from `plotter`), not a milestone step; "F2" here names the fix, not finding F2 of
[findings.md](findings.md) (the drag-undo bug, fixed in B2).

## The bug

N5 left a note ([notes-N5.md](notes-N5.md) "Left"): with a fresh two-column CSV and no trace chosen, the Inspector
named one trace while the plot drew another. The cause was that every part that names "the trace" had its own
fallback rule when the chosen trace (`selectedTraceId`) was missing:

- `useResolvedTraces` (`activeTrace`: status line, dock, chips, Fit Y, Send to FFT): chosen, else first visible, else first;
- the trace list's highlighted row (`TracesPanel`): chosen, else the **first** trace, hidden or not;
- the Inspector (`resolveTarget`): only the chosen trace, else the Figure;
- `PlotCanvasStage` (cursor query), `drawCursorSnapDots`: chosen, else first visible, else none;
- the pointer's snap (`hoverAt`) got the raw id, so a removed choice snapped to the hovered lane's first trace;
- Histogram / Eye (`pickModeTrace`, Inspector list and layout alike): chosen there, else first visible.

So after the chosen trace was removed (the id stays in the session) or with the first trace hidden, the list, the
Inspector, the status line and the dots could each name a different trace. The exact N5 sequence (Histogram's list `a`,
plot `b`) did not reproduce on today's `plotter` in five probes (fresh CSV with and without a time column, opened over
the example or the start screen, ui-multi's square waves): both sides already call `pickModeTrace` over the same
document order. The disagreements above did reproduce by reading the code and are what the fix closes.

## The fix

`lib/plotter/currentTrace.ts`: one rule, `currentTrace` / `currentTraceConfig`: the chosen trace while it exists
(hidden or not: hiding never moves the visitor's choice, and the eye in the trace list brings it back), else the first
visible in the document's order (the order the data core lays out and the list shows), else the first, else none.
`firstVisibleTrace` is the same module's "first visible", now `pickModeTrace`'s default. Every consumer above now reads
it: `useResolvedTraces`, `TracesPanel` (rows carry `data-testid=plotter-trace-row`, `data-trace-id`, `data-current`),
`inspector/types.ts` (`resolveTarget`: with a trace inspected, the current trace), `inspector/SpanParts.tsx` (Y unit),
`PlotCanvasStage` (its `selectedTraceId` prop is gone: overlay, cursor query and pointer snap use `activeTrace`'s id),
`overlayRenderer.drawCursorSnapDots`. Undo restores the document and so the same answer. Nothing is forced: the default
shows in the list's highlight and every part, and a click on another row (or the Histogram/Eye list) changes it.

Behaviour otherwise unchanged: with a choice that exists, every part already named it. Changes only where they
disagreed: the list highlights the first visible (not the first) trace when nothing is chosen; the Inspector, after its
trace is removed, shows the trace the list and status line now name instead of the Figure.

## Left

- Histogram and Eye with no trace chosen draw the first visible trace, not the current one: the data core does not
  know the selection and the layout (and exports) would depend on it. Their Inspector list names what is drawn.

## Checks

- `npm run typecheck`, `npm test` (749 pass, 4 new in `currentTrace.test.ts`), `npm run check:repo` (9 PASS).
- `scripts/harness/plotter/ui-current.mjs`, area `current` (4 PASS): a fresh `time,a,b` CSV from the start screen;
  the list's row, the status line, "Histogram of" and the histogram drawn (its X range) name `a`; the Inspector opened
  from that row names `a`; after hiding `a` the list, status line and Inspector still name `a` and "Histogram of" names
  the trace drawn (`b`); after removing `a` from the Inspector every part names `b` (before the fix the Inspector fell
  back to the Figure while the list and status line named `b`), and after Ctrl+Z every part names `a`.
- `UI_ONLY=current,inspector,status,multi,panels`: 44 PASS, 1 FAIL (status "Saving…/Saved" timing), which passed
  alone on a rerun (12 PASS): a timing flake, unrelated.
- Full `npm run ui` (port 3056): 617 PASS, 0 FAIL, 0 XFAIL, 18 NOTE (635 checks, 1169 s).
