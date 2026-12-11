# Notes from step W4b-2: the Inspector as a part, its sections in the plotter's look, one head (D64, BL466)

Step W4b-2 of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10.

## The part `inspector`

- [inspectorPart.tsx](../../components/Inl/inspectorPart.tsx) declares the parts `inspector` (InlInspector.tsx) and
  `setup` (InspectorParts.ts, moved here from InlInspector.tsx so the idle prefetch knows it before the Inspector is
  loaded), and `InspectorPart`, which stands in the Inspector tab's panel: nothing while the tab is hidden and the part
  not there; the Inspector once loaded; meanwhile the plotter's InspectorFrame with the head "Inspector" and the part's
  wait (`PartLoading`, "Loading the Inspector…" after 150 ms, also on the status line).
- Asked for while the Inspector tab shows (`rtab === 'inspector' && L.rightShown`), at once by InlTool's trace opener
  (a row's press, the pair's box, the legend, Traces ▾: `INSPECTOR` and `LOOK` both loaded side by side), and with the
  other parts by `prefetchParts` once the first files are open. Once loaded it stays mounted in the hidden panel.
- The Inspector's words moved from inlPage.ts, inlSettings.ts, inlAdc.ts and inlDrift.ts (and their NB twins) to the end
  of inlLater2.ts / inlLater2Nb.ts (InlInspector imports lib/ui/i18nRegister/inlLater); `inl.insp.title` and
  `inl.shell.hideRight` stay in the first load (the tab and the waiting frame). `chartName` moved from plotLooks.ts to
  [chartName.ts](../../components/Inl/chartName.ts), used by the parts `inspector` and `look` only.

## B-JS: 116.9 → 115.4 kB

| Build | B-JS | Chunks |
|---|---|---|
| HEAD (W4b-1) | 116.9 kB | 6 |
| InlInspector lazy, as a first cut | 117.1 kB | 7 |
| + its words and `chartName` out of the first load | 116.8 kB | 7 |
| + `sweepKey` as a prop (no import of Overview.tsx) | **115.4 kB** | 6 |

The lesson, for every later part: Turbopack groups the first load's modules into chunks by which chunk groups reach
them, so an eager module imported by a lazy part goes into a chunk of its own with the other modules of that pattern.
InlInspector importing `SWEEP_KEY` from Overview.tsx put Overview.tsx, OverviewBar.tsx, lib/inl/chart/overview.ts and
prefs.ts in a seventh first-load chunk: about 4.8 kB less raw code gave 0.1 kB less gzip. Passing the key as a prop
brought the chunks back to six. `next analyze -o` then `next analyze export` (JSON Lines: `output`, `part` with sizes,
`group`) shows which module is in which chunk; its chunks match `next build`'s.

## Sections (BL466)

Every section is the plotter's `Section` (components/Plotter/inspector/Field.tsx, imported unchanged) with the prefix
`inl-inspector`:

| Was | Now |
|---|---|
| `details[data-section=<id>]`, `.open` | `[data-testid=inl-inspector-section-<id>]`; its body is not in the DOM while closed |
| `[data-section=<id>] > summary` | `[data-testid=inl-inspector-toggle-<id>]` with `aria-expanded` |
| `inl-trace-inspector` (a boxed sub-inspector with heading `inl-look-title` and × `inl-look-close`) | `inl-trace-inspector` (a div with `data-trace`, `data-kind`, `data-scope`) around `inl-inspector-section-trace`, titled "Trace"; the heading's focus is now on `inl-inspector-toggle-trace`; × is the Inspector head's `inl-inspector-back` |

Ids `data`, `test`, `links`, `pair`, `steps`, `levels`, `linearity`, `drift`, `advanced` keep their open state in the
view prefs as before; `trace` opens on each opening (TraceInspector is keyed by it). Because a closed body is no longer
drawn, the settling chart's export figure (Export menu) is registered by `SettlingFigure` (InspectorSteps.tsx), drawn by
InlInspector whatever Steps' state. The heading words `inl.look.title`, `inl.look.titleChart` and `inl.look.close` are
gone (EN, NB); the CSS `.inspSection`, `.inspSummary`, `.inspBody`, `.traceHead`, `.traceTitle`, `.traceClose` too.

Harness: scripts/harness/inl/ui-insp.mjs has `sectionSel(id)`, `toggleSel(id)` and `openAllInPage` (for
`page.evaluate`); the areas a11y-keys, inventory, parts, rowopen, rtabs, studio, traceinsp and shots use them.

## Checks

- Areas run alone on the build: parts 37 PASS (new: the Inspector's code in none of the page's scripts while Results
  shows, the wait in the tab, the log's Inspector at once on a row's press, at once with no wait unslowed), settings 32,
  traceinsp (with plotlooks and rowopen) 45, studio (with studio-narrow and rtabs: the one-head checks at 1440 and 390)
  66, a11y 53, contrast 6, inventory 6, memory 13, bjs: all PASS. The whole `npm run ui`: **1562 PASS, 0 FAIL**
  (W4b-1: 1552). `npm run verify` passes (`npm test` 1075 pass).
- Shots (Dark, 1000 px wide): `scripts/harness/inl/out/w4b2-1440.png` (log A in the Inspector), `w4b2-1024.png`,
  `w4b2-390.png` (the Inspector sheet) and `w4b2-plotter-1440.png` (the plotter with V(in) inspected). The heads match:
  the colour dot, "Log · A" / "Trace · V(in)" and one button; the sections match (the › chevron, the head's size and
  weight, the rule between sections). What still differs: INL's fields put the label above a full-width control, the
  plotter's put it left with the control right (BL467); the plotter's head button is a chevron that collapses the
  panel, INL's is × back to Analysis (W4b-1's choice, D61).

## For W5a and W5b

- A new lazy part must not import first-load modules it can be handed as props (above). `InlInspector` receives
  `sweepKey`; W5b's Traces tab (its own part) should take what it needs from InlTool the same way, and B-JS should be
  measured with `npm run ui -- --area bjs` after each change, watching the chunk count.
- W5a's Data tab and remove: the Inspector's targets follow `useTraceTarget()`; a removed log's opened trace is closed
  by TraceInspector's effect (`kind === ALL_KINDS && !log`). Selectors W5a/W5b can rely on: `inl-inspector`
  (`data-target`), `inl-inspector-title`, `inl-inspector-back`, `inl-inspector-section-<id>`,
  `inl-inspector-toggle-<id>`, `inl-trace-inspector` (`data-trace`, `data-kind`, `data-scope`), `inl-part-loading`
  with `data-part=inspector`.
