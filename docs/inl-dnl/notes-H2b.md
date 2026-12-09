# Notes from step H2b: Customize…, pins, a tile's menu, limits

Step H2b of [milestones-3.md](milestones-3.md) (D41, D43, D44, D46). Files and test ids:
[modules-headline.md](modules-headline.md) "The page (H2b)"; the checks: area `headline` (its H2b part is
`scripts/harness/inl/ui-headedit.mjs`) and area `a11y` ([modules-harness.md](modules-harness.md)).

## What was built

- **Customize…** at the strip's end (a 28 px button outside the scrolling row, its name saying the preset), a dialog
  in the part `headEdit` (HeadlineEdit.tsx): presets as radios, the figures of the shown kind with tick boxes, the
  strip's own first with a drag handle (pointer drag; ArrowUp/Down on the handle) and ↑ ↓ that keep the focus on the
  moved figure, a unit switch where two, "(not in this source)" where the tile would be "—", Reset.
- **By source** is a preset of its own (`auto`, the default): DAC static on a DAC source, ADC static on an ADC log.
  Choosing DAC static (or any edit that ends on it) sets `HeadDoc.chosen`, so it shows as it is on an ADC log, with
  monotonic and gain "—" and their reasons, instead of being swapped silently (notes-H2a's open point).
- **Pins** on every row of the open rail group whose key maps to a figure (`figOf`), folded rows included.
- **A tile's ⋮** (also the tile's context menu): units, Move left/right, Remove, Limit…, Customize…. Limit… types
  lo/hi in the unit shown (kept in that unit), "must be monotonic", or for INL and DNL the Inspector's limit itself.
- **Pass and Fail** in words before the limit in the sub-line, coloured good/bad mixed with the ink: 5.9 and 6.6 : 1
  in Light, 11.2 and 8.1 in Dark, 13.8 and 9.2 in High Contrast (area a11y).
- **H2a's carry-overs:** the tiles are `InlEditState.head` (one undo entry per change with `headUndoLabel`'s words;
  collapse and the meter view are headState.ts's flags, no entry); the session file carries `headline` (old files
  unchanged; `sessionText` leaves `head` out of `edit`); `withSources` runs when a session opens (`sessionHead`);
  dropped parts of the kept record are named once in the toolbar's message, a file's in its "applied" message.

## For H2c

- Edits go through `headEdit(x, t, edit, kind)` in HeadlineStrip.tsx (the chunk); `meter` already sets the flag in
  headState.ts (`useHeadFlags().meter`), kept and written to the session by `headOf`. The meter view only needs
  drawing and its toggle.
- The reference: `editHead`'s `reference` edit already makes an undo entry through `headEdit`; `sessionHead` drops a
  reference to a source that did not open. When a source goes away later, drop it the same way with a note.
- The tile menu and Customize… are in HeadlineEdit.tsx; "Compare with" belongs in both (the part is loaded there
  already). The tile's sub-line is `limit ?? sub` after the verdict word; add the Δ after it.
- B-JS: 118.9 kB of 120 (117.9 at H2a). The pins and every edit live in the strip's chunk; the first load
  gained headState.ts, `setBaseHead` and the session glue.
- The rail's pins come from the strip's chunk (`usePart(HEAD, false)`): with `?inlSlowParts` and the strip collapsed
  they are absent until the chunk loads.

- Area `studio`'s Sweep keys now wait until the view tools name the Sweep (`inl-view-tools` `data-key`): the chart
  shown becomes active a task after it is drawn, and with this step's extra rendering the old check's `+` landed on
  the More ▾ chart left before (6 ms later the Sweep is active; nobody types that fast).

## Left for later

BL447 (the preset's name under Customize… where there is room), BL448 (Limit… for INL/DNL on an ADC log).
