# Notes from step V6b: the final check of phase 5

Step V6b of [milestones-2.md](milestones-2.md) (the coordinator's split of V6). The new area is in
[modules-harness.md](modules-harness.md) (ui-shots.mjs, and V6b's checks in ui-studio-narrow.mjs).

## The contact sheets

`npm run ui -- --area shots` (never in the default run) opens the owner's A0/B0 paired, as area studio does, in a fresh
context per shot with `site.theme` and `site.lang` set before the page's scripts, and writes nine sheets to
`scripts/harness/inl/out/` (git-ignored):

| Sheet | What |
|---|---|
| `v6b-sheet-1.png` … `-4.png` | the INL tab at 1440×900, 1280×800, 1024×768 and 390×844, Light, Dark and High Contrast, EN and NB (24 shots) |
| `v6b-sheet-5.png` | 1440 Light EN: Sweep, DNL, Transfer, Runs (the first More ▾ chart), the Theory panel, INL with a text note, an arrow and the band hidden |
| `v6b-sheet-6.png` | 1:1 crops of the title bar, toolbar and strip at 1440 and 1280 and of the six extra shots |
| `v6b-sheet-7.png` | 1:1 crops of the same at 1024 and the phone's top |
| `v6b-sheet-8.png` | 1:1 crops of every status line and the phone's headline strip |
| `v6b-sheet-9.png` | the six extra shots' charts |

Each shot is also measured (110 checks): no sideways overflow, every strip control inside the strip and the screen,
the chart on screen without scrolling at 1280 and up (R14), and text cut without a titled ellipsis printed as a NOTE.

## What the sheets showed

- **1440 and 1280**: the strip is one 32 px row in every theme and language; the rail's common rows, the Logs and the
  chart fit; nothing overflows. The Sweep's row has its room (V6a's 20 px to spare at 1280 held).
- **1024**: the strip is still one 32 px row (no lone item on a second row); the chart is 758×594.
- **Phone** (fixed): the chart was 315 px with about 140 px of empty stage under the headline strip, because the strip
  became two rows in V6a while the chart's height still counted one; the chart now fills the stage down to the headline
  (427 px EN, 445 px NB), its least height counting both rows. The headline's "Largest distance from the line (INL)"
  ended in an ellipsis (4 px short); a long label now takes two lines and each row's values sit on one line.
- **Status line** (fixed in part): the info chips were cut mid-word at the line's end ("B's cloc", "pai") and the
  fourth (the line kind) was never seen; a chip longer than 12 characters now gives way first and ends in an ellipsis
  with its text in its title, so all four show. The warnings after them are a scroller with a hidden scrollbar and
  still end mid-word below 1440 px: BL437.
- **More ▾ and Traces ▾ when on** (fixed): the plotter's `.on` writes the white accent ink on the light accent tint,
  so "More" with a More ▾ chart shown (and Traces ▾'s icon with a look changed, Notes ▾ with a note tool) could not be
  read in Light; INL's strip menus now write in the accent there (5.3:1).
- **The status note's ×** (fixed): thin and grey on the accent tint; now in the ink (13.9:1 in Light).
- **DNL chart**: the named major carry ("major carry 31→32 (bit 5)") is written over the neighbouring codes' small
  positive bars just above the zero line: BL436 (a chart builder change with new goldens).
- Theory, Transfer, Runs and the notes looked right; the strip's note is an ellipsis by design (its text in the title).

The checks for the fixes are in area studio (ui-studio-narrow.mjs at 390×844): the chart fills the stage down to the
headline (≥ 330 px, no gap), the labels whole and the values in line, no chip cut mid-word, More ▾ on and the × at
≥ 4.5:1.

## Budgets

- **B-JS fails: 200.7 kB** gzip (level 9) of 120 kB: the six chunks `out/inl-dnl/main.html` loads that
  `out/text-case/main.html` does not (333.3 kB with the shared ones), on `npm run verify`'s static export. The page
  chunk alone is 123.1 kB; one of 34.3 kB holds the analyser's words. Last measured at L10 (112.8 kB); L11–L14 and
  phase 5 grew it unmeasured. Not fixed here (it needs code split out to load on first use): BL438.
- **B-OWNER**: 419 ms in the browser (area shell, budget 1500); the engine alone 244, 611 and 254 ms in the three
  `npm run check` runs.
- **B-SETTING** (`npm run check`, line → best, budget 100 ms): run 1 **73.4 ms**, all checks passed; run 2 **242.7 ms**,
  failed together with B-1M (2053 ms) while another session's harness ran a dozen headless Chrome processes (CPU at
  about 90 %, every timing in that run 2–3× run 1's); run 3, with the load gone, **75.3 ms**, but one B-TASK reading of
  52.8 ms (≤ 50) while an unrelated node process took 1.5 cores. Nothing in V6b touches the engine; B-SETTING holds on a
  quiet machine.
- **B-PAN**: draw p95 1.20 ms at 10 M (area overview, budget 16 ms). **B-SWEEP**: as last measured at V2a, 142 ms (300).

## Final checks

- The whole `npm run ui`: **888 PASS, 0 FAIL** in 19 areas (886 at V6a; the 2 new are V6b's in area studio), with area
  studio's R14 checks (INL chart, tabs and the rail's common rows on screen without scrolling at 1440×900 and 1280×800)
  and area inventory (all 189 of R1's test ids placed).
- `npm run ui -- --area shots`: 110 PASS.
- `npm test` (1000 pass in `npm run verify`'s run; a standalone run under the other session's load failed two timing
  tests, `levels.test` 16 bits at 2005 ms and the plotter's `sliced.test` slice 25 ms, neither touched here),
  `npm run typecheck`, `npm run check:repo` and `npm run verify` pass.
