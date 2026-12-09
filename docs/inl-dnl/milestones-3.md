# INL & DNL analyser: milestones, part 3 (phase 6)

Part 3 of [milestones.md](milestones.md) (L0–L15 and R1; the rules for every step at its top hold here too) and
[milestones-2.md](milestones-2.md) (phase 5).

## Phase 6: the headline strip (owner, 2026-12-09)

The owner decided a configurable headline strip of large figures for the FFT tool and wants this tool to work the
same way (R17, relayed in [headline-spec.md](headline-spec.md), confirmed "yes, go ahead with phase 6 after V6b").
The research and the reasons are in [notes-H0.md](notes-H0.md) and D40–D46 in [decisions.md](decisions.md).

Agreed with the FFT plan: each branch builds the strip to the same spec under its own paths and never imports or
copies the `fft` branch's code; one shared component replaces both after both merges (BL309 on `fft`). Each step is
sized under about 150k tokens; page steps get less than seems to fit. Every page step updates the `npm run ui` areas
whose selectors it moves (today `studio`'s narrow part and `shots` read `inl-headline`) and keeps the whole of `npm run
ui` passing, B-JS (area `bjs`) included.

### H0 Research and decisions (done 2026-12-09)
Mapped every rail row of every source kind to a tile, the presets, the config and its homes, compare, meter view,
collapse, the layout at 1440×900, 1280×800, 1024×768 and 390×844 against D39, the chunk, the one-home check and the
differences from the FFT's spec ([notes-H0.md](notes-H0.md)); D40–D46.

### H1 The strip's model (engine; about 90k tokens)
`lib/inl/headline/` (framework-free): `config.ts` (the 23 figures of notes-H0.md §1 with their homes per source kind,
units and whether a limit or a difference applies; the three presets; `presetOf`; the edits add, remove, move, unit,
preset, limit, reference, collapse, meter with their undo words in EN and NB; `sanitize` with the caps of §3),
`view.ts` (`tileView(rows, tile, ref?)`: from the shown source's rail tiles (`summaryTiles` + `missingTile`, or
`adcTiles`) the label, the value split into its large part and rest, the sub-line as a words key and values, the home
key and how the value is found there, "—" with its reason, the pass/fail of a limit on `data-value`, the Δ to a
reference's tiles), the kept record `inl.headline.v1` (memory/prefs.ts) and the session field `headline` (written only
when not plain DAC static, read by `readHeadline`). The volt forms of notes-H0.md §1 ¹ as functions the rows will call.
Unit tests in `lib/inl/headline/*.test.ts`.
**Done when** each preset holds exactly D41's figures and `presetOf` names it (an edit gives Custom, an edit back the
preset again); every edit is one undo step with its label (none when nothing changes); a bad stored record or session
field loses only its bad parts (named), a wrong version is removed, an old session reads without it and writes byte for
byte as before; on the example pair, A, B and the three ADC fixtures every figure's value equals its row's value (or
the named part of its sub-line) or is "—" with a reason in words, the large part and rest read as the value, each
limit flips pass/fail exactly at its value (INL/DNL: exactly with the verdict row's fails), each Δ equals the two rows'
`data-value` difference; every label, sub-line and reason in EN and NB without a code; `npm test`, `npm run
typecheck`, `npm run check:repo` pass.

### H1b ADC gain error (engine and rail row; about 100k tokens; D47, owner 2026-12-09)
The owner chose to add a gain error for ADC logs (H0's Q1). `lib/inl/adc/`: the gain error from the transition
levels (the line as the DAC side's end-point and best-fit lines, in LSB and % FS) with its uncertainty from the
levels' covariance or as the DAC side does; the numpy reference in `scripts/harness/inl/ref.py adc` and
`check-adc.mjs`; the ADC group's rail row (`adcTiles`) with the words in EN and NB; the figure `gain` homed on ADC logs
in `lib/inl/headline/config.ts` and **ADC static** with six tiles.
**Done when** the gain error on the synth ADC fixtures (ramp, sine, stepped) recovers the fixtures' known gain within
its uncertainty and equals numpy within 1e-9 relative; the rail row shows it on each ADC log; the H1 tests hold with
the new figure (ADC static resolves to six tiles; the tile equals the row); `npm test`, `npm run typecheck`, `npm run
check:repo`, the harness `npm run check` (goldens unchanged) pass; `npm run ui -- --area adc` passes.

### H2a The strip on the page (page; about 140k tokens)
`components/Inl/HeadlineStrip.tsx` (a `lazyPart` fetched at page start, a placeholder of 76 px, 73 on a phone, 0
collapsed), `styles/InlHeadline.module.css`: the stage's first row above the tab strip on every tab and at every
width, replacing V1d's `Headline` (`inl-headline` keeps its id on the new strip, `data-preset`, `data-source`); tiles
(`inl-head-tile`, `data-fig`) as pointers that open the rail (overlay or phone sheet when closed), unfold More
figures, scroll to and flash the row (a `data-flash` the replay of `lib/useReplayHighlight.ts` or its like); "—"
tiles with their reason, not buttons; the row sideways with a fade when it does not fit, values never cut; one swiped
row on a phone; the collapse toggle in the toolbar (`inl-headline-toggle`, kept); the rows' sub-lines gain the volt
forms; on a phone the status note clamped to two lines (D42); the DAC static preset only (no Customize… yet).
**Done when** at 1440×900, 1280×800, 1024×768 and 390×844 on the example pair the six DAC static tiles show their
rows' values (ADC fixture: its tiles and "—"s), a click on each flashes its own row and nothing else, the canvas's
share meets D42 (≥ 45 % shown, ≥ 50 % collapsed at 1440×900 with both panels and the note closed; ≥ 60 % of 390×844 on
arrival) and is reported at each size, the chart does not move when the strip's chunk arrives (`?inlSlowParts=1500`
shows the wait), collapse survives a reload, B-JS ≤ 120 kB, areas `studio` and `shots` moved to the new strip, and the
whole `npm run ui` passes.

### H2b Customize…, pins, tile menu, limits (page; about 140k tokens)
Customize… at the strip's end (a popover on first use, the preset's name or "Custom" under it): presets as radios,
every figure of the shown source's kind with a tick box, the strip's own first with a drag handle and ↑ ↓ with the
focus kept, a unit switch where two, "(not in this source)" where the tile would be "—". A pin on each rail row beside
its "i" (`inl-pin-<fig>`, pressed while on the strip), on DAC and ADC groups and folded rows. A tile's ⋮: unit, Move
left, Move right, Remove, Limit… (lo/hi in the unit shown; INL and DNL edit the Inspector's limits; monotonic "must be
monotonic"). Pass and fail in the studio's good/bad colours (contrast ≥ 4.5:1 in Light, Dark and High Contrast) with
the limit in the sub-line. Every change one undo entry; the strip in kept settings and the session file.
**Done when** each preset chosen in Customize… shows exactly its tiles, a tick, a drag, ↑ ↓, a pin, Remove and a unit
change each make one undo entry that undo and redo restore, a custom strip with limits survives a reload and a session
file's round trip, pass/fail flips exactly at the limit on the fixtures (INL/DNL with the verdict row), a typed INL
limit in a tile shows in the Inspector and the reverse, keyboard and axe pass in the three themes, B-JS ≤ 120 kB
(Customize… and the menu on first use), and the whole `npm run ui` passes.

### H2c Meter view and compare (page; about 110k tokens)
The meter view (`inl-headline-meter`, kept): the tiles fill the stage in near-square cells in very large type, still
pointers; again or Escape gives the chart back. Compare: "Compare with" in Customize… and each tile's ⋮ lists the
other sources of the shown kind; tiles add "Δ to B: …" to the sub-line; the strip follows the toolbar's source; the
reference in undo and the session, dropped with a note when its source is gone.
**Done when** the meter view's value size is reported at 1440×900 (≥ 64 px) and 390×844 (≥ 32 px) with no value cut,
it survives a reload and gives the chart back at the same view; each Δ equals the two rows' values' difference on the
example pair against A and B and between two ADC fixtures, states and pick show none, switching the source moves every
tile; B-JS ≤ 120 kB; the whole `npm run ui` passes.

### H3 Checks (harness; about 90k tokens)
A new area `headline` (`scripts/harness/inl/ui-headline.mjs`): the one-home rule of notes-H0.md §7 for every figure of
every preset on the example pair, A, B and the three ADC fixtures (value equal to the row, a click flashing exactly
that row with the rail closed and open, "—" with words), every preset's tiles, pass/fail at the limit, Δ, collapse and
meter kept across reload, D42's shares at 1440×900, 1280×800, 1024×768 and 390×844 in EN and NB, contact-sheet shots in
Light, Dark and High Contrast; the docs (module maps, ux.md, design.md, howto.md, the status note, plan.md's state).
**Done when** area `headline` passes, the whole `npm run ui` passes with its count, B-JS ≤ 120 kB, `npm run verify`
passes, and the shots are looked at.
