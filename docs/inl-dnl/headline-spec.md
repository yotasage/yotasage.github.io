# INL & DNL analyser: the headline strip (phase 6, spec as relayed)

**Working spec**: [notes-H0.md](notes-H0.md) (the tiles, presets, config, layout and differences from the FFT, step H0) and
[milestones-3.md](milestones-3.md) (steps H1–H3), with D40–D46 in [decisions.md](decisions.md). This file keeps the request as relayed.

Relayed 2026-12-09 by the FFT plan's coordinator (session `yotasage-github-io-49`, branch `fft`): the owner decided a
configurable headline strip of large figures for the FFT tool and wants the INL & DNL analyser to work the same way.
The FFT side is step U4d, with its decision row in `docs/fft/decisions.md` on `fft`. Each branch builds the strip to
the same spec under its own paths; one shared component replaces both after both merges (a backlog item from fft's
range: **BL309**, in `docs/backlog/fft.md` on `fft`). The FFT's spec is D38 in `docs/fft/decisions.md` and steps
U4d-1/U4d-2 in `docs/fft/milestones.md`, at fft commit `9bcfa9c1` (`git -C E:/repos/yotasage-fft show
9bcfa9c1:docs/fft/decisions.md`); H0 compares the two line by line (docs only, never code). Phase 6 starts after phase 5's V6b. **The owner confirmed it on 2026-12-09: "yes, go ahead
with phase 6 after V6b".**

## The owner's decision (as relayed; mirrored here)

1. A headline strip of the most common figures, above the chart at full width, in large type, readable from a
   distance. Each tile: label, value in large type, one short sub-line in words (never developer codes).
2. One home: every figure lives in the Results rail as today. A tile is a pointer to its rail row: it shows exactly
   the row's value, and a click opens the rail and flashes that row. A one-home check accepts a tile only on those two
   conditions.
3. User-configurable: "Customize…" at the strip's end (every figure with a tick box, drag to reorder), a pin on each
   rail row ("show in headline"), remove from a tile's own menu, a unit per tile where a figure has two. Kept in
   localStorage and in workspace (session) files; every change is one undo entry.
4. Presets by application, only from figures the engine already computes; editing one makes it "Custom".
5. In the first version: limits per tile with pass/fail in colour and the limit in the sub-line; a meter view (one
   toggle makes the tiles fill the stage in very large type; toggling again gives the chart back); compare (with
   several datasets the strip follows the active one, and each tile can show its difference to a reference dataset);
   collapsible (one click hides the strip, and that is kept).
6. Phone: one row of tiles, swiped for more; the chart keeps ≥ 60 % of 390×844.

## INL & DNL defaults (taken by the coordinator, to confirm with the owner)

- The strip replaces V1d's headline strip (below 1024 px: max |INL|, max |DNL|, missing codes, monotonic) at every
  width.
- Presets: **DAC static** (default: max |INL|, max |DNL|, monotonic, missing codes, offset, gain error), **ADC static**
  (max |DNL|, max |INL|, missing codes, RMS DNL, offset, gain), **Production** (the limits verdict and the figures
  with limits).
- Limits: the typed INL/DNL limits of the Inspector (L8c) feed the tiles' pass/fail; other figures get a limit per
  tile.
- Units where a figure has two: LSB or V (INL, DNL, offset), LSB or % FS (offset, gain).
- Compare: the datasets are the sources of the toolbar's switch (A, B, A − B, ADC logs); the strip follows the shown
  source, and a tile can show its difference to a chosen reference source.

## Steps (to be written into plan.md and milestones after V6b)

- **H0** research and decisions: map every rail row (`components/Inl/resultsRail.ts`) to a tile, the D-rows, the
  forms (session, kept settings, undo), the meter view and phone layout.
- **H1** engine: strip config, presets, units, limits, compare-to-reference, the session/kept/undo forms; unit tests.
- **H2** page (split if large): the strip, Customize…, pins, tile menu, pass/fail, meter view, collapse, phone.
- **H3** checks: a one-home area (every tile equals its rail row; a click opens and flashes it), every preset, the
  phone ≥ 60 % rule, the whole `npm run ui`.

## From the FFT's build (relayed 2026-12-09 by -49; fft commit `25b7d3c8`, notes-U4d-1.md there)

- **D39 (owner, 2026-12-09), layout:** with the strip shown, the chart keeps at least 55 % of 1440×900 with both side
  panels open, and at least 60 % with the strip collapsed; the strip keeps its full size (large figures readable from
  a distance win over chart area). Phone: ≥ 60 % of 390×844, unchanged. The FFT's strip is a 76 px row at 1440 px.
- The strip's code went into a chunk fetched at page start and drawn with the first result, with a placeholder of its
  height so the chart does not move; that kept the first-load JS budget (INL: B-JS, V6d).
- A tile whose figure is not computed shows "—" with the reason, rather than hiding.
- H0 reads `notes-U4d-1.md` at fft `25b7d3c8` for the tile and config model (docs only).
