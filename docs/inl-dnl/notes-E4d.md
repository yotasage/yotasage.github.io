# INL & DNL analyser: notes of step E4d (legend and text placement in the exports)

Step E4d of [milestones-7.md](milestones-7.md), fixing what E4c found ([notes-E4c.md](notes-E4c.md), "Found, not
fixed"). Module map: [modules-export-tab.md](modules-export-tab.md), [modules-export.md](modules-export.md). No
plotter file changed.

## What was fixed

- **The automatic legend, drawn** (`frameLook.ts`: `freeSpot`, `textBoxes`, `textBox`, `meets`, `shiftLegend`): a
  place must cover no text (tick and axis labels, panel headers, notes, the builders' texts, in clips too) and no data;
  the corners of the room are tried, then those of each panel, else the legend goes above the plots. The figure
  without look fields tries today's corner first, and keeps it when nothing is free but it covers no text. The plain chart is
  built once when the look leaves no room around it. A legend the visitor placed or dragged stays, moved only as far as
  it takes to be whole inside the figure.
- **Python** (`pyparts.ts`): `text_boxes()` (tick labels in view, axis labels, titles, `ax.texts`, notes, the figure
  title); `place_legend` tries the chart's place, then its panel's four corners, against data and texts, else above;
  under a figure title the above legend hangs over the top panel (`fig.legend` outside shared the title's place: the
  pub look at IEEE and thesis); a kept place is moved into the figure when it would be cut off.
- **TikZ** (`tikzLayout.ts` `textFracs`): the corner search also avoids the panel's own texts and notes.
- **Corner ticks** (`frameLook.ts` `parted`): an x tick label meeting the lowest y tick label at a panel's lower
  left corner leaves the y one out (hist-owner-all). pgfplots and matplotlib did not show it.
- **Builders' texts** (`fitText.ts`: `freeCorner`, `pastLines`, `segmentMeets`): the common mode's note
  (`compare.ts` `cmNoteCorner`) goes to the first corner the levels leave free (top right, top left, bottom right,
  bottom left), decided in the chart's own pixels so the Python and TikZ specs put it in the same corner; with none
  free (a narrow drawn figure) it gets a backing of the plot's colour. Python (`fit_corner`) and tikz.ts check it again
  with their own text sizes: a spec text in a panel corner (`fitText.ts` `cornerText`) moves to the first corner free
  of data, else is backed. The carries' bit names (`results.ts`
  `carryLabelPlace`) hang from the guide line they would sit on, 3 px or pt clear of it.

## Goldens

The 29 golden hashes: 4 changed on purpose, `dnl-owner-carries` (bit names off the ±1 lines) and
`compare-pair-over`/`-side`/`-narrow` (the note top left, off the levels). `look.test.ts`: five golden charts drawn
without look fields now differ from `listWithLegend`, listed with the reason (`E4D_MOVED`: hist-owner-all's corner
tick; adc-hist-narrow, adc-trans-narrow, driftfit-model and driftfit-aux over texts; inl-owner-all and bits-error over
data with a free corner). look-golden.json: 10 of 48 changed, all the DNL's (bit names).

## Checks

`lib/inl/export/legendFit.test.ts`: the rules; the eight cases at IEEE and thesis with the Default look, a looked
auto and a dragged legend (legend box against every other text, inside the figure); corner ticks; the note's corner
and backing; bit names against the guide lines. check-py: goldens also at the thesis page (155 cases), the JSON's
`textBoxes`, every automatic legend over none of them, the sheet three columns. check-tex: goldens also at the thesis
page; its sheets draw a golden case as the Export tab does at the preset (Default look), not the page's own size.

## Left as it is

The figure without look fields keeps a legend over data where no corner is free and it covers no text (today's
figure); a looked figure goes above instead. "end-point line" (DNL/INL) and Allan's "minimum …" text in TikZ and Python still sit on data where the
chart put them (not in E4c's list).
