# Notes from V3b: the Captures view

Step V3b of [feedback-2.md](feedback-2.md) (R31, "Where it lives", D503; BL626). The builder of V3a
([notes-V3a.md](notes-V3a.md)) in its second place, so the owner can try both (BL618). Ran beside V4 (the logger
editor's Values and row), which owned the shared docs this round: decisions D590–D594, module lines and backlog items
are in "For the coordinator to merge" below.

## What changed

- **The title bar's tabs are Monitor · Captures · Logs · Guide** (`serial-ws-captures`, words `serial.ws.captures`
  EN "Captures", NB "Fangster" on the first load). `SerialView` and `SERIAL_VIEWS` in lib/serial/page/layoutExtras.ts
  gain `captures`, so the tab is kept in `serial.layout` (`view`) and survives a reload; layoutExtras.test.ts checks it.
  The view lies over the Monitor as the Logs and Guide views do (D347); the Monitor's keys stay off there (D349).
- **`CapturesView.tsx`** (lazy part `CapturesView` in lazy.tsx, preloaded at idle with the other parts; its wait over
  the Monitor as the Logs view's): the list on the left (a head with "Captures", the count and "+", then V2b's
  `CaptureRows` element handed in by SerialTool and given the open capture, its own list id and the way to the
  Monitor through `cloneElement`), the builder in the rest with a head (the phone's "‹ Captures" and the open
  capture's name). Styles `styles/SerialCapView.module.css` (the Logs view's browser look).
- **One builder, one draft**: SerialTool.tsx makes the builder once (`capB(wide?)`): in Inspector › Capture as before,
  or `layout="wide"`, `frame={false}`, `open` in the view; while the view shows, Inspector › Capture renders nothing,
  so the ask becomes a draft, the lines are read and the terminal's marks are set by one builder only. An opening
  from the view selects the Inspector's Capture tab without opening the sidebar (`openCaptureTab`).
- **CaptureRows.tsx** takes `selected` (the row gets `data-selected` and its open button `aria-current`), `toMonitor`
  (called before a "Used by" link selects its tile or opens its logger) and `bodyId`.
- **The builder wide** (CaptureBuilder.tsx; `CaptureLines.tsx` new; styles in SerialCapture.module.css): several
  sample lines (`serial-cb-lines`, rows `serial-cb-line[data-line][data-ok][data-selected]` with
  `serial-cb-line-value` and `serial-cb-line-mark`): up to 12 of the shown port's last lines, the newest 6 the capture
  finds kept among them, each with what it gives (`31.25 °C`, or `name value unit · …` for several values) or "no
  value"; a press makes a line the sample (also one that gives nothing, so the step cards show where it fails); the
  single sample line shows only when it is not among them. The examples always show; Use on a capture of the list
  starts a new capture from the example. With no capture open (`serial-cb-intro`): a line on what a capture is and the
  examples, whose Use opens a new capture from the example. From 1280 px the builder's own two columns (steps and
  lines; value with Used by, Explain, examples) sit beside the list, so the view has three columns; 768–1279 px they
  stack (two columns); below 768 px one pane at a time.
- **Used by** links in the view's list and in the builder go to the Monitor first, then select the tile (Inspector ›
  Tile) or open the logger's editor (D347).
- **Phone** (< 768 px): the list first; an opening shows the builder (the focus to its heading) with "‹ Captures"
  back (the focus to the open row, else "+"); Cancel of a new capture goes back to the list.
- Words with the lazy part: `serialCapture.v.*` (intro, lines, lineTitle, noValue, back, backTitle, none) in
  serialCapture.ts and serialCaptureNb.ts.
- Harness: `ui-v3b.mjs` (`v3bValues` in area values, `v3bPhone` in area phone, wired in ui.mjs); ui-u1a.mjs's tab-keys
  row now walks Monitor · Captures · Logs · Guide.

## Verification

- `npm test`: 1441 pass, 3 skipped (layoutExtras.test.ts keeps the Captures tab).
- `npm run check` (scripts/harness/serial): 169 rows, 166 PASS, 0 FAIL, 3 SKIP.
- `UI_ONLY=start,loggers,values,phone,keys,guide,logs,bjs npm run ui`: 209 rows, 208 PASS, 1 FAIL; the FAIL is V4's own
  row in progress (its text logger template) in the same worktree; all 9 V3b rows pass (8 in values, 1 in phone), and
  so do U1a's tab keys over Monitor · Captures · Logs · Guide and its 390 px title bar (the four tabs and Start fit in the
  second row). The first phone run found the builder 450 px wide at 390 px: the wide split's `align-items: start` let
  its columns take their content's width; below 1280 px it is `stretch` now.
- `npm run verify`: typecheck, the unit tests and `build:export` pass (70 HTML routes); `check:repo` fails only on
  V4's untracked LoggerRow.tsx, whose comment `from "+"` reads to the licence check's import scan as a package "+".
- B-JS: 118.4 kB of 120 with V4's work in progress beside it (118.0 before both); this step's first-load part is the
  tab, its word, the lazy part's loader and SerialTool's few lines, an estimated 0.2–0.3 kB.
- Screenshots looked at: `v3b-1440-captures.png` (three columns: the list with temp marked, the lines with only the
  T1 line giving 25.05 °C, the steps; the value with Used by and the examples) and `v3b-390-builder.png` (the builder
  alone with "‹ Captures", the lines within the width).

## Open points

- BL618 stays the owner's: which of the two places to keep.

## For the coordinator to merge

### Decisions (decisions-build-7.md)

| # | Decision | Status | Why |
|---|---|---|---|
| D590 | **Captures is a title-bar view** after the Monitor (Monitor · Captures · Logs · Guide; `SERIAL_VIEWS`, kept in `serial.layout`), a lazy part over the Monitor as Logs (D347, D355): V2b's rows on the left, the builder wide in the rest, over the same draft as Inspector › Capture. The builder is mounted in one place at a time (Inspector › Capture renders nothing while the view shows), so the draft, the line reading and the terminal's marks are never doubled; an opening from the view selects the Inspector's Capture tab without opening the sidebar | Chosen 2026-12-11 (V3b) | R31, D503: both places to try (BL618); one draft so an edit in one shows in the other |
| D591 | **No capture open**: a line on what a capture is and the examples. Wide, the examples always show; Use on a new capture fills it (V3a, D588), on a capture of the list it opens a new capture from the example (the example waits in the builder until its opening arrives) | Chosen 2026-12-11 (V3b) | feedback-2.md "Examples": always in the Captures view; Use must not overwrite a capture in use |
| D592 | **Several sample lines** (BL626) in the wide builder: up to 12 of the shown port's last 200 lines (the newest 12, with the newest 6 the capture finds kept among them), each with its value or "no value", the sample's line marked; a press makes a line the sample, also one that gives nothing; the single sample line is shown only when not among them | Chosen 2026-12-11 (V3b) | "Clear at a glance where a capture fails"; a port that prints much else still shows where the values come from |
| D593 | **Used by in the view goes to the Monitor first** (list and builder), then selects the tile or opens the logger | Chosen 2026-12-11 (V3b) | D347's chips; the tile and the editor are on the Monitor |
| D594 | **Layout**: from 1280 px three columns (list 260–340 px; the builder's own two, 3fr and 2fr: one component lays them out), 768–1279 px two (the builder's sections stacked), below 768 px one pane at a time, the list first, "‹ Captures" back (as the Logs view, U3b) | Chosen 2026-12-11 (V3b) | The brief's widths; one component for both places (D585) |

### Module lines (modules-page-2.md, "The Captures view (V3b)")

- `components/Serial/CapturesView.tsx` (lazy part `CapturesView` in lazy.tsx, preloaded at idle):
  `serial-view-captures[data-pane]` (`#serial-ws-panel-captures`), the list `serial-capview-list` with
  `serial-capview-count`, `serial-capview-new` and the rows (V2b's `CaptureRows` element, cloned with `selected`,
  `toMonitor`, `bodyId="serial-capview-body"`), the builder `serial-capview-main` with `serial-capview-back` and
  `serial-capview-title`; Used by links go to the Monitor (D593). Styles `styles/SerialCapView.module.css`.
- `components/Serial/CaptureLines.tsx` (with the builder): `shownLines`, `marked`, `CaptureLines`
  (`serial-cb-lines`, `serial-cb-line[data-line][data-ok][data-selected]`, `serial-cb-line-value`,
  `serial-cb-line-mark`); CaptureBuilder.tsx wide: the lines, the examples always, Use on a listed capture starts a
  new one, the intro `serial-cb-intro` with no capture open; SerialCapture.module.css `.lines`, `.line`, `.lineText`,
  `.lineValue`, `.intro`, the stacked split below 1280 px.
- `CaptureRows.tsx`: `selected`, `toMonitor`, `bodyId`. SerialTool.tsx: `capB(wide?)`, the view in SerialShell's
  `view` slot, Inspector › Capture empty while the view shows, `openCaptureTab` leaves the sidebar alone there.
- lib `page/layoutExtras.ts`: `SerialView` and `SERIAL_VIEWS` with `captures`. Words: `serial.ws.captures` (first
  load), `serialCapture.v.*` (lazy).
- Harness: `ui-v3b.mjs` (`v3bValues` in area values, `v3bPhone` in area phone); ui-u1a.mjs's tab keys.

### Backlog

- BL626 done (several sample lines in the Captures view).
