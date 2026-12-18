# The harness after the redesign of the page

What was changed in `scripts/harness/bench/ui/` so the checks run against the redesigned page (five views as tabs,
the run bar with chips, one inspector at a time), and what they still find wrong. Ids and order are unchanged; no
check was turned into a `skip`: where the old behaviour is gone by design, the check asserts its counterpart.
`README.md`, `checks.md`, `checks-2.md` and `checks-3.md` describe the redesigned page since step C8. `--og`
(`writeOg`) was redrawn in C5 (the cards view at 1600 × 840, three quarters' scale, the four instruments logging) and
in C8 with meter 1's inspector open and the cards two and two beside it.

## Checks changed

| Check | What changed | Why |
| --- | --- | --- |
| all | `dom.mjs`: `TAB(id)`, a view's tab | views are tabs |
| b3 | reads "No output on: nothing to write" | the file line's new words |
| d1 (note), u3, u5, t4 | the note field is found in the run bar's Note panel; the stop question is `[role="group"][aria-labelledby]` | `#bench-session-more` is gone; the chips' panels are `role="group"` too |
| v2 (C1) | the card beside the inspector must be at least its least width, 300 px, instead of as high as before | the rail takes 60 px: at 1280 px four cards are two and two before the inspector opens, so the card gets narrower and shorter when it opens |
| v2, v6 | the button stays "Details"; the focus goes to it | "Back to reading" is gone |
| v3 | **new behaviour**: the front stays shown, not inert, and is written to beside its inspector | was: hidden, inert, not written |
| v5 | **new behaviour**: no `all-faces`; a second card's Details closes the first | one inspector at a time |
| v7 | waits 0.6 s before measuring the reading's box | the cards go back to one row after the inspector closes |
| v9, o1, o2, u4, l1 | Settings opened again after a press on a card or the look switch; explanations read with `textContent`; the range read from the Screen display; the question looked for on the front only | Settings is a view; `<details>`; default look |
| o1, o2, l6 | a meter's own look is Standard, the default Screen (`screen+` for every stored `panel`); the look selects counted in any order | default look; the cards come before the settings in the page |
| v10 | leaves the Settings view before its reloads | the view shown is kept in `sessionStorage` |
| j6, j7 | the hint's link is `[data-bench-view="files"] a` | moved to the Files view's bar |
| k1 | words read view by view, with the Note panel and each card's inspector open in turn; "Back to reading" / "Tilbake til målingen" dropped | views, one inspector |
| n1 | **new behaviour**: a disconnected card offers Connect and no (disabled) Start logging | one main action on a card |
| r10 | "Not logging", no size "written" | the run bar's words |
| r9 | **new behaviour**: no Manage or advice toggle; the strip is fixed on the views' bar; scroll padding 128 px | the phone's bars are not folded |
| r5 | "more" is pressed only when the Stats answer is longer than two lines; when it fits, that it fits is checked | at 1280 px two per row the answer fits a front of the redesign |
| r12 | the bench view's bar is read from `bench-connect` (its label is upper case) | its controls moved there |
| r13 | the scroll is the bench view's own (`bench-deck`), not the window's | the document does not scroll |
| d6 | every front has Details at every density and none is open (was: a closed panel under the single front) | `deck-details` is gone |
| d7, q3, mf6 | the details are opened with the front's Details (d7 closes them again) | `deck-details` is gone |
| d10, d11 | the bar's texts and the density, legend and "All outputs off" buttons are read from `bench-connect` | moved |
| x6 | **new behaviour**: Details opens the inspector beside the fronts, the density stays, pressed again it closes | no switch to one at a time |
| x5 | the mark opens the details; the check then chooses one at a time itself to read the tabs' marks | same |
| x9 | after Acknowledge the focus is in the card's inspector; HOLD's tag and the mode badge also found in the Screen look | no "Back to reading"; default look |
| x10 | its message gives the contrast with two decimals | evidence |
| y1 | **new behaviour**: the tab shows a `role="region"`, Escape leaves it open, another tab closes it | not a modal dialog |
| y2, y5b, y7, y11–y14 | the view is left by the Instruments tab; no focus given back to an opener; the tab's count read from the tab | same |
| y8, y11 | Copy debug is opened from Settings (About) | the bar's `debug` button is gone |
| y13 | no Manage button; meter 1's inspector closed first | gone; a sheet on a phone |
| y14 | also asserts that the tab opens the view on all instruments (the old bar button did; the check relied on it) | see faults |
| q1, q2 | the meter is asked and read before the supply's details open; meter 1's opened again for q2 | one inspector |
| q5 | meter 1's inspector closed before the 390 px step | a sheet on a phone |
| t8 (C1) | the run's Stop time panel is closed by its own button before meter 2's Details is pressed | the rail moves the run bar 60 px right, and the open panel then lies over that button |
| z1 (C4) | a clock row's text may hold more around its words: `HMC8012 SIM0001 …15.716 s ahead of this computer, ± n ms · measured just now…` (the name first, the words as before) | Opus's row adds the state, the offset in large figures, the scale's ends and the row's own Check clock |
| u1 (C5) | measured at 1366 × 768 (the window is set to it for the check and back to 1280 × 900 after), with the four cards in a row asserted, and asks 42 px digits instead of 44 | the owner's answer 2: four cards in a row at 1366 px with 42 px digits; at 1280 px the cards are two and two since the rail (C1), so it no longer measured four in a row |
| t2 | Settings left by the Instruments tab | `settings-close` is gone |
| z1–z8 | clocks are `li[data-key]`; the Clocks view is shown before its words are read; sizes and contrast measured in the Files and the Clocks view in turn | header row; two views |
| mf2 | a card's own waits are under its front | moved |
| mf7 | the note's text is read from the panel of the "Read-only" button | folded |
| mf8 | the meter's section, then the supply's (`flip` does nothing on an open inspector) | one inspector |
| w3 | ports are `li[data-port]` anywhere | the list is under the bar |

## Suspected faults of the page (checks left as they were, failing)

- **r1** "All outputs off" has a dashed border and an icon; the check wants a solid border and none (owner's call).
- **r5** two per row at 1280 px: a front grows from 824.7 to 860.2 px when its reading is paused (the status line wraps).
- **r7** "Skip the instruments" is 12 px high when focused (30 wanted), and Enter leaves the focus on it: its
  target `#bench-files` is in the Files view, which is not shown.
- **d11** at 390 px the three density buttons are 44 × 40 px (44 wanted).
- **d12** two per row at 1280 px costs 14–67 % of a core while four log (style recalculation; one per row 1 %).
- **x10** dark theme: contrast 4.47 (4.5 wanted) of "No rows are written while it is held" on a card and "·" on a front.
- **y14** the Diagnostics tab opens on the instrument last opened with "Show the history", not on all instruments.
- **mf8** at 390 px with meter 1's inspector open and its files listed: document 484 px wide, the section 4 px too wide.
- Not seen by a check (390 px is emulated as a phone, which widens the window): in the bench view the document is
  668 px wide at 390 px (the density buttons' hidden words stand outside the bar); x10 measured 425 px for the cards
  with an inspector and its warnings open.
- Seen once each while other runs loaded the machine, not again alone or in the last full run: **f4** (a recovered file with two rows of
  the same time), **l8** (Screen look 4.5 % of a core), **p7** (a new wait shown at 60 ms).
