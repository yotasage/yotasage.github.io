# V1d Theory panel, narrow and phone, inventory (page): notes

Step V1d of phase 5 ([milestones-2.md](milestones-2.md)), on D28, D33 and [notes-V0.md](notes-V0.md) §1, §3 and §7.
Design after the FFT tool's U1c-3b (notes and outline read, no code copied).

## What changed

- **Theory panel** (`TheoryPanel.tsx`, frame in the main chunk; `useTheoryPanel.ts`, the state): a non-modal dialog
  (`inl-theory-panel`) drawn in the stage row over the Results rail, at least 480 px wide, with Full width
  (`inl-theory-full`) and × (`inl-theory-close`); on a phone it covers the screen. `Theory.tsx` is its content,
  loaded by `next/dynamic` on the first opening, so KaTeX and the bibliography are not in the first load.
- **Opened from** the title bar's Theory button (`inl-theory-open`), the phone bar's Theory (`inl-sheet-theory`),
  every TermLink and "i" (one document click listener for `a[href^="#inl-theory"]`; the links keep their hrefs), the
  theory's own contents, and `#inl-theory-<topic>` on load or on a hash change. The URL names the topic while the
  panel is open and drops it on close (`replaceState`, so Back still leaves the page).
- **Focus**: the title takes it at once, then the topic's summary once the content is drawn; the topic is scrolled to
  the top of the panel's body, never the page (the shell is 100dvh above the footer, so `scrollIntoView` would move
  the page). Escape inside or × closes the panel and gives the focus back to what opened it. Citations move the body
  to the reference and focus it (no `:target` highlight any more).
- **The `<details>` under the tool is gone**: `pages/inl-dnl/main.tsx` hands the cited references to `InlTool`.
- **Headline strip** (`inl-headline`, `Headline` in ResultsRail.tsx, rows by `headlineRows` in railRows.ts): below
  1024 px, under the chart: max |INL|, max |DNL|, missing codes, monotonic of the shown source (an ADC log has no
  monotonic row, so its RMS DNL is the fourth). One button; a tap opens the rail, on a phone its sheet.
- **Phone**: the chart and its strip get `clamp(300px, 40vh, 360px)` + 36 px, then the headline strip (2 × 2); the
  bottom bar has Setup, Results, Dock and Theory.

## Measured

- 1440×900 with the example paired and the panel open: the chart's canvas 868 px wide from x = 286, the panel from
  x = 960 (480 px), so 674 px of the chart (78 %) stays in view beside it, top to bottom.
- 390×844 with the owner's A0/B0 paired: the chart's canvas 390 × 341 at 198–539 px, the strip 539–633, the status
  line at 779; nothing scrolls.

## Inventory (area `inventory`, new)

`R1_IDS` holds the 189 test ids R1's components rendered (commit 0ddd8dfb). 158 are found on screen in their new
place by revealing them as a visitor would (title bar 2, toolbar 10, Logs & Setup 41, stage 37, rail 7, dock 22,
status line 4, menus 18, theory 3, shell 13, page 1); 31 that show only in a passing state (a wait, an error, a
failed file, the recent logs, a clock being set, …) are found in the components' source, each naming the area that
sees it on screen. The two merged away name their replacements (`inl-adc` → `inl-charts[data-adc]`, `inl-adc-log` →
the source switch's ADC options). All 15 DAC and 13 ADC tiles of R1 are rows in the rail.

## Checks

- Area `theory` rewritten for the panel: every "i" (13) and TermLink (19) of the example's shown group, the ADC
  fixture's 9 "i"s, the hash on load, the chart beside the panel, Full width, phone.
- Area `studio` part 2 (`ui-studio-narrow.mjs`): the headline strip at 1000×800 and none at 1440; at 390×844 the
  chart and the four figures without scrolling, the four sheets open.
- Areas a11y and a11y-keys: axe scans the opened panel in all three themes; the Tab walk runs with the panel open.

## Left for later

BL420 (a splitter for the panel's width, Full width kept), BL421 (an "i" opening a paragraph of its own per figure).
