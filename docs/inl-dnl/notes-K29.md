# K29: page and report leftovers (BL723, BL725, BL727–BL729)

Step K29 of the backlog sweep, 2026-12-23, on `inl-dnl-3`, beside K30 in the same working tree.

| Item | Commit | What |
|---|---|---|
| BL727 | ae9f9923 | `Y` fits the same range with a code picked as without |
| BL728 | 2fb3ddb4 | the legends of the report's DAC charts are off the data and every word |
| BL729 | 6dbf2a93 | an ADC test's input log is named in the report's settings, not in its summary |
| BL725 | 32733eac | "Reference for every log" in the Linked logs section |
| BL723 | 5a1bf49f | a session opened on other logs asks which log takes each place |

## Decisions

- **`Y`**: what runs exactly from the plot's top edge to its foot (the line of a picked or hovered code, a carry's, a
  shaded code) has no value and is left out. Data that passes both edges still counts. The fit's maths load on first use.
- **Report legend**: a free corner first; else the line of the chart's title, at its right, which costs the plot no
  height; else above the plot. Only above the plot made the DAC charts about 40 % lower.
- **ADC input log**: left out of the summary only beside an ADC test's result. A log without levels in a report with no ADC
  test stays as it was.
- **Reference for every log**: kept in the edit as `links['*']`, sent to the core as `defaults.reference`. A log's own
  reference goes first; `noRef` marks a log that takes none. The control shows with three logs or more. Settings changed on
  a log that follows it hold for all that do. An earlier build that reads such a session ignores the key.
- **Session on other logs**: when only linked logs are missing, the session opens without those links and asks. When a
  measured or paired log is missing it waits for its files as before, with a button to use it on the open logs.
  A chosen log keeps how the link was used (ratio or difference, match, gap, a fitted clock); a typed clock offset
  starts from 0, since it was the other log's. The session's own log, once open, is offered in its place.
- What was set for a log that is not open (range, visit edits, own settings, ADC test) is left out, not moved to the log
  chosen in its place: those edits are about its own readings.

## For the owner

- Should a log chosen in the place of a measured log also take over that log's own Steps and Levels settings? Now it takes
  only the links.

## Files

In K30's area, one line: `lib/inl/removed.ts` keeps `noRef` when a linked log is taken out.

## Checks

The runs were on this step's five commits, with K30's uncommitted files in the tree (no copy of the repo was allowed).

| Check | Result |
|---|---|
| typecheck, check:repo (9 checks) | pass, at 5a1bf49f |
| INL unit tests, Node 22 | 782 of 784, at 5a1bf49f; the two failures are from 351ae6b0 (below) |
| check-tex | pass |
| check-py | pass at 0f9102e0; the first run did not compile (below) |
| ui: studio, plotview, report, exports, exporttab, drift, memory, settings, a11y, bjs | 1 178 checks pass, 3 parts did not run (below); B-JS 112.6 kB of 113.5 |
| ui: report, exports, k23, k28, k29 again, at 0f9102e0 | 238 checks, all pass, the three parts among them |

- **Two unit tests fail since K30's 351ae6b0**: "BL255: a pair with different ranges…" (k24cRange.test.ts) and "a pair's
  differential: paired readings…" (k7.test.ts). With only pairs, pairRate and pairTypes swapped for the versions before
  that commit, in a compiled copy of the two tests, all 11 of their tests pass. Not mended here; K30's to decide.
- check-py and three parts of the browser run (K23 files, K23 report, K28 report) stopped on a compile error in K30's
  uncommitted `worker/linkTicks.ts`. They passed once it compiled again.

Pictures looked at: the report's DAC and ADC pages, the question on a desktop (links; places first, in Norwegian) and on a
phone, the Linked logs section on a desktop and a phone.

One `tsc --noEmit` of this step ran without taking the harness lock while another run held it, between 22:07 and 22:15; a
timing taken then may be off.

## Left

- With one reference for every log, a log it does not cover in time stops the whole analysis, and the message names the
  reference but not the log. The log can be set to None once found. The message comes from `core.ts` `referenced`.
- The legends of the report's ADC charts still stand above the plots and make them low (seen on the ADC page; from K28).

## For the coordinator to merge

**Module map**

- modules.md: `plot/fitView.ts` (`fitY`, `itemsYExtent`, `padExtent`, `FIT_PAD`, out of `plot/view.ts`; loaded by
  `plotViews.ts` on the first `Y`).
- modules-export.md: `export/reportLegend.ts` (`reportFigure`, `TITLE_LINE`); `export/sessionLinks.ts`
  (`sessionLinksLost`, `linksChosen`, `hostNow`, `linkKey`); tests k29Report, sessionLinks, `lib/inl/k29Links.test.ts`.
- modules-page.md: `links.ts` (`EVERY`, `ownLinks`; `linksOf` now gives the links in effect, use `ownLinks` to edit),
  `reportWords.ts` `reportSources`, `sessionApply.ts` (lazy: applies a session or a settings link, out of
  `useSessionFile.ts`), `SessionAsk.tsx` with `styles/InlAsk.module.css` (test ids `inl-session-ask`, `inl-ask-*`),
  `InspectorLinks.tsx` (`link-reference-all`).
- modules-harness-ui-3.md: ui-k29.mjs, parts fit (plotview), report (report), every (drift, settings; ui-k29-links.mjs),
  asks (memory, exports; ui-k29-session.mjs), all by `--area k29`.

**Words**: `inl.rep2.notDac` (inlReport); `inl.link.all*`, `asAll`, `follows`, `apart`, `notOpen`, `usedAs.all` and
`inl.ask.*` (inlLater4), English and Norwegian.

**Backlog**: BL723, BL725, BL727, BL728 and BL729 to done. New items, without ids: the two of "Left".
