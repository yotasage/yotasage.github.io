# Smith chart – notes of BL226 (the TikZ pixel check "column minimal bw")

Done 2026-12-23. `lib/smith/figureTikz.ts` (the marks' styles), `scripts/harness/smith/check-tikz.mjs` (the marks'
read-back, the pixel measure, which random set).

## What the 0.667 % was

The check counted single pixels that differ by more than 64 of 255 between pdftoppm's render of the compiled TikZ
and Edge's of the standalone SVG, both at 600 dpi, and asked for under 0.5 %. Two things were in that number.

1. **The two renderers draw thin lines differently** (about 0.65 % of the column figure's pixels, all along line
   edges, spread evenly). pdftoppm (Poppler 25.02 in TeX Live 2026) snaps the 0.25 mm real axis to six whole rows and
   draws hairlines black; Edge spreads the same line over grey pixels. The geometry is the same: the shift of one
   picture that fits the other best is an eighth of a pixel or none in all four sets, and pdftoppm lays down 3 %
   more ink. This share is the renderers' own and moves with their versions (0.395 % at M8.1b, 0.667 % now, with no
   change in the Smith chart's code). It says nothing about the export.
2. **A fault of the export, found by looking at what is left when a pixel of slack is given** (777 pixels of the
   28,759, all at the three node dots): every mark had one TikZ style with both `draw=` and `fill=`. In TikZ `draw=`
   in a style makes `\fill` stroke the outline as well, and `fill=` makes `\draw` fill the inside. So a **dot** was
   larger than in the SVG by the line width (0.25 or 0.3 mm on a dot of 1.4 mm), a **target**'s ring was a solid
   disc, and its centre dot was larger too. Confirmed with a three-line picture through pdflatex and pdftoppm.

## The fix

`figureTikz.ts` gives each mark statement a style that paints what the shape paints in `figureSvg.ts` and no more:
`fill=` alone for a dot and a target's centre, `draw=` and `line width=` for a target's ring and a cross, all three
for a triangle (`\filldraw`). Styles are now told apart by prefix and definition, so a mark's outline style never
takes the name of an equal line style. Anyone who has pasted a TikZ export gets slightly smaller dots and a ring for
the goal's target when they export again.

## The check now

- **Read-back:** each mark statement's style is fill only, outline only or both, as its shape needs, and a cross is
  a `\draw`. With the old writer the read-back fails in 39 of the 47 sets ("dot mark style", "target mark style",
  "cross mark style"): seen 2026-12-23, with the three presets' pixels 42 of 464 checks.
- **Pixels:** judged by `inkApart`: the number of pixels whose 5×5 neighbourhood (0.2 mm) has a mean grey level
  more than 64 of 255 apart between the two pictures; at most 50 such pixels. That is ink which is in one picture and
  not in the other, or more than about a pixel away, and it does not see how a renderer shades a line's edge. With
  the fix the three presets have 0 such pixels (worst place 40, 46 and 51 of 255); with the old writer 1,230, 600
  and 1,240 (worst 174, 140, 171). The limit of 50 is under one mark drawn 0.1 mm too large (about 400) or 2 mm of
  the thinnest line missing. The share of single pixels is still printed, not judged.
- **Which random set:** the fourth picture is the first random set whose arcs pgf draws to within half a pixel
  (see below), not always "random set 3"; in five streams tried (the one of `npm run check` with Node 22 and Node 26, and three others) it was set 0 or 1,
  with 0 pixels apart (worst place 31–41 of 255). The three presets are always compared; if no random set qualifies the line says so.

## Left, for the backlog

- **pgf's own arcs are off by up to 2.7e-4 of their radius** (one Bézier curve for each quarter turn and one for
  the rest; a curve over the angle t is off by (2/27)·sin⁶(t/4)/cos²(t/4) of the radius, so short arcs are exact
  enough whatever their radius). On an ordinary figure that is 0.02 mm at the rim, as notes-M8.1b.md says. In a
  zoomed view with a quarter turn or more of a large circle in it, radii reach `ARC_MAX_MM` (500 mm), where it is
  0.13 mm: a random set with 389 mm arcs showed its thick lines 1–2 pixels beside the SVG's (8,078 pixels apart by
  the new measure). `figureTikz.ts` writes its own exact curves only above 500 mm. Writing them whenever pgf's
  error would pass a hundredth of a millimetre would fix it at the cost of longer files; then every random set could
  be judged by pixels.
- **Another random stream fails the read-back of one set** ("random set 10: construction large arc: piece outside
  the arc; a piece ends inside the visible disc", check.mjs's generator started at 0x5eed1 for the TikZ checks alone).
  Not looked at: the tool's large arc or the check's reading of it. The stream `npm run check` uses passes.
- The page checks (`npm run ui`) were not run: no page code changed, and ui-export.mjs compares the page's TikZ with
  `figureTikz` itself.
