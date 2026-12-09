# Notes from step H2c: meter view and compare

Step H2c of [milestones-3.md](milestones-3.md) (D45). Files and test ids: [modules-headline.md](modules-headline.md)
"The page (H2c)"; the checks: area `headline` (its H2c part is `scripts/harness/inl/ui-headmeter.mjs`) and area `a11y`.

## What was built

- **Meter view**: the button `inl-headline-meter` (above Customize… in one 28 px column, so DAC static's six still fit
  868 px at 1440) lifts the strip over the stage (`data-meter`, a spacer keeps the chart still and mounted); tiles in
  the grid that gives the largest value size (`meterFit`, measured with canvas in the value's font; the ± part under
  the number when that gains a tenth); the header names the source and "Δ to B". Again or Escape gives the chart back
  with the same pixels. Kept as a view (headState.ts), never an undo entry.
- **Compare**: "Compare with" in Customize… (select) and each tile's ⋮ (radios), the other sources of the shown kind;
  Δ after the limit; the chip "Δ B ✕" clears it; one undo entry naming the source; in the session file, not kept;
  dropped with a toolbar note when its source goes away (BL449: no browser check yet).
- **Nothing cut**: the strip's sub-line shows short forms (`limitShort`, `deltaShort`: "Pass · ± 0.5 LSB · Δ −0.002
  LSB") and tiles grow to their label and sub-line (no width 0, no ellipsis); with seven tiles the row scrolls. The
  whole words are in the title and in a screen-reader span inside the button (its name comes from its content, so axe's
  label-content rule holds).

## Measured (area `headline`, owner's A0/B0)

Meter view values: 76 px at 1440×900 (3.7× the strip's 20.8), 64 at 1280×800, 60 at 1024×768, 39 at 390×844; none
cut. Seven tiles with two limits and six Δs: no label, value or sub-line cut at 1440×900 and 1280×800. B-JS 118.9 kB
(unchanged: the reference's rows come through props, see modules-headline.md).

## For H3

- Area `headline` now runs ui-headedit.mjs and ui-headmeter.mjs after its own checks (81 checks in all); H3's
  contact-sheet shots may add the meter view and a compared strip in the three themes (`h2c-*.png` are 1440 Light).
- The one-home check reads `data-number` / `data-delta` on tiles; the meter view's `data-fs` is the value size.
- With a reference, sub-lines are longer: H3's D42 shares are unaffected (height fixed), but the "six fit 868 px"
  check holds only without a reference or limits.
- BL449 (the reference dropped when its source goes away) is for a check where a single log can be closed.
