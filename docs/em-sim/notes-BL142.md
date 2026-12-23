# EM simulation – notes of BL142: the pair preset's feeds, and a feed over a return via (2026-12-23)

## What was wrong
`presetVia('pair')` (C45, the Via section's "LVDS pair 0.5/0.22") had its feeds at 270° on L1 and 90° on L6. A pair's
barrels are at (0, 0) and (0, 0.7), and a feed that points at the other barrel leaves mirrored, so the four feeds ran
along −y from A and +y from B: straight over return vias 3 and 6 at (0, −0.81) and (0, 1.51). A return via's barrel
runs through all the copper, so the drawings and the 3D view drew the traces through them, and in a full-wave run
the L1 and L6 feeds were joined to the planes. Only the Waves section said so (`feed-over-return`, M7.1a).

## What changed
- **The preset** (`lib/emsim/via.ts`): feeds at **180° on L1 and 0° on L6**, as the single preset and as the openEMS
  fixture `via-c45` (notes-M6.4a.md). The two traces of each layer now run side by side at the pitch, between return
  vias 2 and 5 (L1) and 1 and 4 (L6), 0.37 mm from the feeds' centre lines to each return's drill. Nothing else of the
  preset changed. The examples' two links to it (`lib/emsim/examples.ts`, docs/em-sim/examples.md) end in
  `fd:!(!(L1,2,180),!(L6,2,0))` and `fd:!(!(L1,25,180),!(L6,25,0))`.
- **The warning** (`via.ts`): `feedsOverReturns(v, traceW)` takes each feed as the drawings put it (a trace `traceW`
  wide from its barrel's centre to pad radius + length along its angle, a pair's feed that points at the other via
  mirrored) against every return via's drill, and `viaIssues(s, v, traceW)` warns of each hit with the code
  `feed-over-return`: "The entry A feed runs over return via 3, which joins it to the planes: turn the feed (its
  direction) or move the return via. The results here do not see where a feed points; a full-wave run does."
  The Via section passes the trace's width and says it in the page's language (`em.via.feedOverReturn`, English and
  Norwegian in `lib/ui/i18n/emVia.ts`; the English is the engine's sentence). The Waves section's own note before a
  run is unchanged (it judges the run's mesh, whose feeds have the mesh's length; English only, as every engine note).

## Every number that quotes the preset
The quasi-static via model does not read a feed's angle (`viamodel.ts` uses a feed's layer and length only; its run
over the antipad is `antipad/2 − pad radius`, and for a pair it already took the two traces as side by side at the
pitch). `check-viamodel.mjs` now holds that: the preset against the same via with its feeds at 270°/90° (the old
preset), 90°/270°, 0°/180° and 37.5°/−112°, with no feed line, the default microstrip and the 0.11/0.2 pair: 12 of 12
equal bit for bit (S on 401 points, mixed mode, TDR, every other field); C44 turned to 90°/270° the same.

| Where | Number | Before | After |
|---|---|---|---|
| Example "The LVDS pair's via" (claims 219–225; `lib/emsim/examples.ts`, `lib/ui/i18n/emExamples.ts`) | barrel Zdiff 92.23 / 97.16 Ω; section 89.08 Ω, 48.09 Ω, 13.43 ps, 54.0 fF; target 100 Ω at Ø1.687 mm (123.64 Ω at 3.27 mm), 85 Ω at Ø1.033 mm; pads 31.5 fF; TDR 93.64 Ω, 25 mm feeds 103.36 / 93.69 Ω; 15 ps 90.74 Ω, 100 ps 99.30 Ω | as quoted | the same (`check-teach.mjs`: every quoted number equals the engine to the decimals shown, 9 979 checks before and after; `ui-viafeeds.mjs` reads 89.08, 48.09, 13.43 on the page opened by the example's link) |
| The example's two links | `fd:…270…90` | 270°, 90° | 180°, 0° (`check-teach.mjs`: each link is `encodeLink` of its recipe) |
| Theory §7–§13, VP (claims 145, 153, 196, 197, 200, 220–224, 226) | the via model's VP numbers | as quoted | the same (the model's results bit for bit) |
| Via page, pair preset with the default trace (`ui-via.mjs`'s C45 rows) | barrel Zdiff 92.23 Ω, section Zdiff 95.75 Ω | as quoted | the same (`ui-viafeeds.mjs`: the page shows barrel 92.2316 Ω, Zdiff 95.7474 Ω, Zcm 46.6551 Ω, 14.4398 ps before and after its L1 feeds are turned; `ui-via.mjs` does not reach its C45 rows, see below) |
| Theory §14 and its claims (242 on), C45 | full-wave numbers of the pair | made with the feeds turned to 180°/0° | the same case, now the preset itself (theory-waves.md and claims.md say so) |
| Waves section, pair preset before a run | `feed-over-return` notes | 4 | 0 (`check-drive.mjs`, `ui-waves.mjs`) |
| Full-wave mesh of the preset, default trace (`check-fdtd-mesh.mjs`) | cells, steps | 956 760, 7 952 (35 ps) | 939 400, 7 852 (the fixture's mesh; 956 480 cells at 30 ps as compare.json) |
| facts-cases.md C45 | the board's footprint and the model's values | – | unchanged (no feed direction in it) |

The status note does not mention the preset; nothing to change there.

## The full-wave run of the new preset against openEMS `via-c45`
`scripts/harness/emsim/compare-preset.mjs` (new): `defaultSetup()` with `presetVia('pair')`, our FDTD on **WebGPU in
headless Edge** (webgpu/compare-gpu.mts, tr_min 30 ps, 956 480 cells, 4 excitations of 7 465 steps), brought to the
fixture's planes (3 mm from the axis, 50 Ω) by compare-lib.mjs as compare-openems.mjs does, against the stored
fixture (openEMS was not run). The limits are compare-openems.mjs's frozen ones for a via.

| | this run | compare.json's via-c45 row | limit |
|---|---|---|---|
| TDR \|Δz\| over 0–100 ps (Sdd, 100 Ω, 35 ps) | 1.0523 Ω | 1.0523 Ω | 2.5 Ω |
| \|ΔSdd11\| to 10 GHz | 0.0082 | 0.0082 | 0.10 |
| \|ΔSdd21\| to 10 GHz | 0.0347 | 0.0347 | 0.10 |
| \|ΔSdd11\| to 20 GHz | 0.0208 | 0.0208 | 0.15 |
| \|ΔSdd21\| to 20 GHz | 0.0658 | 0.0658 | 0.15 |
| TDR window | 102.65–108.18 Ω (openEMS 101.90–107.31) | 102.65–108.19 Ω | – |
| \|Sdd11\| dB at 1, 5, 10, 20 GHz | −34.63 −24.65 −32.10 −11.55 (openEMS −35.67 −25.85 −30.84 −11.93) | the same | – |
| \|Sdd21\| dB at 10, 20, 30 GHz | 0.00 −0.32 −1.06 (openEMS 0.00 −0.29 −0.93) | the same | – |
| largest \|Sdc21\| | 0.0279 | 0.0279 | – |

The preset is `sameVia` to the structure the stored row was run on (`check-compare.mjs` holds it), so the frozen
verdicts of that row are the preset's.

**It no longer reflects everything.** At the run's own ports, every port at 50 Ω, over 1–20 GHz:

| | \|S11\| | \|Sdd11\| | \|Sdd21\| |
|---|---|---|---|
| the preset (180°, 0°) | 0.032–0.227 | 0.000–0.140 | 0.986–1.001 |
| as it was (270°, 90°; 971 040 cells) | 0.961–1.000 | 0.957–1.000 | 0.000–0.010 |

## Checks
- `check-via.mjs` (78 → 194 checks): no preset's feed over a return via on any preset stackup for traces 0, 0.11,
  0.1377 and 0.6 mm wide, by `feedsOverReturns` and by sampled copper (**seen failing on the old angles: 53 of 194**);
  the pair turned to 270°/90° has entry A, entry B, exit A, exit B over returns 3, 6, 3, 6 and `viaIssues` warns of
  each as a warning (**seen failing without the warning: 4**); the width (0.72 mm clear, 0.76 mm touches returns 2, 5,
  1, 4), the length (a feed ending 0.01 mm short of a return is clear, 0.02 mm longer is over it), a pair's mirrored
  feed; `feedsOverReturns` against copper sampled every 4 µm on 400 random vias (272 crossings on 379 vias equal; 21
  with an edge within 10 µm of touching left out).
- `check-drive.mjs` (26 → 32): the run's own mesh (`fullwave.ts overReturns`) names the same feeds and returns as
  `feedsOverReturns` for the pair along ±y, and none for the presets.
- `check-viamodel.mjs` (53 → 66), `check-compare.mjs` (86 → 87): above.
- `check-fdtd-mesh.mjs`: the case "via C45 pair" is the new preset; the old geometry stays as "via C45 pair, feeds
  along y". See the next section.
- `ui-viafeeds.mjs` (new, in `npm run ui`): the preset's button, the typed 270°, the warning in English and
  Norwegian, the model's numbers before and after, undo, the single preset, the example's link.
- `ui-waves.mjs`: the pair along ±y gets four notes, the preset none.

Runs (2026-12-23, three agents on the PC): `npm run check` 55 367 checks (54 212 before), 2 failed, both time rows
that failed before the change too (the 2D solver's 15 ms budget at 19.8 ms, the via model's budget); `ui-waves.mjs`
(with the pair's run on WebGPU), `ui-viaplots.mjs` and `ui-viafeeds.mjs` (18 checks) passed against `next start`.

## Found on the way
- **A pair's feeds along x are meshed off barrel B by a fraction of a cell.** The barrel block's y lines run from
  barrel A in cells that divide the trace's half width (model.ts: `hy = min(fit(w/2, 2), fit(pitch, 1))`), so barrel
  B, one pitch away, is on a line only when the pitch is a whole number of those cells (`pitch-off-grid`, an info
  note). With the default trace (0.1377 mm, cell 0.03442 mm) both edges of B's feeds on L1 and L6 are moved 11.5 µm
  to the lines beside them (four `moved` warnings; the trace keeps its width and its four cells), and the block's last
  line is 11.5 µm short of its end. This is the mesh of the openEMS comparison (compare.json's via-c45 and the run
  above, within the limits), and it is where the pair's mode conversion comes from (\|Sdc21\| up to 0.028,
  fullwave-verify.md §2); the old preset's feeds along y did not have it, since both barrels' feeds share their x
  lines. `check-fdtd-mesh.mjs` now holds the preset's mesh as it is (exactly four moved lines, all edges of B's
  feeds, each under HMIN and by the same step) and looks for moved copper where it is meshed. Proposed for the
  backlog: lines through both barrels' feed edges.
- **The page scripts are behind the page.** Since the page's tabs (1d9f5878, 2026-11-21) `ui-via.mjs`,
  `ui-examples.mjs`, `ui-theory.mjs` and `ui-equations.mjs` stop at their first rows: they look for the section nav's
  links (`nav a[href="#via"]`) or wait for the Trace results while another tab is shown. `ui-waves.mjs` and
  `ui-viaplots.mjs` pass; `ui-viafields.mjs` fails only its time rows on a loaded PC. So BL142's page rows are in a
  script of their own, written for the tabs. Proposed for the backlog: bring the page scripts up to the tabs.
- **Every Edge the EM harness starts is signed out and without sync** (`edge.mjs`, docs/agent-workflow.md): the page
  scripts and the WebGPU runner did not pass `msImplicitSignin` before.
- The 2D top view still draws a pair's mirrored feed through the other via (BL143); with the preset's new angles no
  feed is mirrored.
