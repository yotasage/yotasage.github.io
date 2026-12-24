# INL & DNL analyser – how to use it

The tool is at [/inl-dnl/main](https://yotasage.github.io/inl-dnl/main). It runs in your browser; the files you open
never leave your device. This page is for a visitor: what the tool does, how to do the main tasks, and where its limits
are. The plan and the build notes are in [plan.md](plan.md); the theory with its sources is on the page itself, in the
**Theory** tab (the tabs **Analyser · Theory** in the middle of the title bar, also on a phone), and every claim it
makes is listed in [claims.md](claims.md). The theory has twenty-one numbered figures beside its text (each drawn as it
comes near the view; a "Figure n" link in a paragraph jumps to it). Two can be moved: in Figure 4 a slider moves one
level of a 3-bit DAC and shows its DNL, INL and whether it stays monotonic; in Figure 17 (the ramp histogram) a slider
sets the number of samples (10³ … 10⁶) and shows how close the measured DNL comes to the true one.

## What it does

You log a DAC's output with a multimeter while the DAC steps through its codes (a staircase). The tool finds the
steps, the level of every code and the runs, and works out the INL and DNL with honest error bars. It can also pair the
P and N outputs of a differential DAC, follow drift between runs, show the DAC's bit weights, and run ADC histogram and
stepped tests.

## Quick start

1. Open the page and choose **Try an example**, or open your own logs: **File → Open files** (Ctrl+O), drop them on the
   page, or paste the text (Ctrl+V). Rohde & Schwarz HMC8012 logs are read as they are; files that continue one
   another are joined into one log.
2. When two logs look like the P and N sides of one DAC, the tool suggests the pair. Accept it to see the differential
   P − N; the meters' clocks are lined up for you. That also works when they
   run at rates up to 2 % apart; if the edges still do not match, INL and DNL say "edges do not match". The Sweep tab then shows A − B reading by reading over the whole
   time; click A, B or (A + B)/2 in its legend, or show them in the **Traces** tab, to see them too. With the logs of
   more DACs open, the next likely pair among the logs left over is suggested once you accept one; **Pair with** in a log's
   ⋯ menu pairs any two by hand. Choose the pair to look at under **Showing**.
3. Read the result in the **Results** rail on the right (largest |INL| and |DNL| with their codes and error bars,
   missing codes, monotonic or not, offset and gain error, LSB) and on the charts in the middle: the strip above them
   has Transfer, INL, DNL, the DNL histogram and, under **More ▾**, the rest.
4. Click a code on a chart or on the Sweep to pick it; it is marked everywhere, and its row shows in the rail.
5. A figure's name in the Results rail, and the small "i" beside it, open the **Theory** tab at the topic that explains
   it. Escape, **← Back to the analyser**, the **Analyser** tab or the browser's Back brings you back to the analyser
   exactly as you left it. A link to `#theory` (or to a topic, such as `#inl-theory-bits`) opens the tab.
6. The **headline** above the chart shows the shown source's main figures in large type (DAC static: max |INL|, max
   |DNL|, monotonic, missing codes, offset and gain error; an ADC log ADC static). Each is a pointer to its row in the
   Results rail: click it to open the rail there, with the row flashed. A "—" says why that figure is not computed.
   The headline button in the toolbar hides it and brings it back; on a phone, swipe the row for more.
   **Customize…** at its end picks a preset or any figures, their order (drag or ↑ ↓) and units; the pin beside a
   Results row adds or removes that figure; each tile's ⋮ changes its unit, moves or removes it, or sets a limit, and
   the tile then says Pass or Fail (INL and DNL use the Inspector's limits; a value that only rounds onto its limit is
   shown with the digits that decide it, as "0.4771 > 0.477 LSB"). Undo takes back each change, and the
   headline is kept for your next visit and saved in a session file.
   The **meter view** button (above Customize…) shows the figures across the whole stage in very large type, to read
   from across the room; press it again or Escape for the chart. **Compare with** (in Customize… or a tile's ⋮) picks
   another source of the same kind, and each figure then shows its difference to it ("Δ +0.012 LSB"; for max |INL|
   and |DNL| the difference of the magnitudes). The "Δ B ✕" chip stops comparing; the comparison is saved in a session
   file, not kept between visits.

## Zooming and panning

Every chart zooms and pans, the Sweep included (zooming in there shows finer data, down to single readings). Hold
**Ctrl** and turn the wheel to zoom X about the pointer (Ctrl+Shift: Y); **Shift**+wheel pans X, **Alt**+wheel pans Y.
A plain wheel leaves the chart alone. **Drag a box** to zoom to it: with the right button on every chart and with any
tool, or with the left button in Select on every chart but the Sweep (there the plain drag chooses the range). Start
the drag on an axis to zoom only that axis, drag across the transfer's two panels to zoom only X, and hold **Alt** to
zoom out. A click still picks its code, and a left drag on an axis pans it. The tools at the right of the chart strip:
Select (V), Pan (H) and Zoom box (Z; Alt+drag zooms out); Space held or the middle button pans from any tool. Fit (R or a double-click) shows everything,
Y fits Y to what is in view, and the arrows (B, Shift+B) step back and forward through the views; + and - zoom about
the middle. On the Sweep, Fit is the way back to the whole time. On a phone, two fingers pan and pinch, and the
strip's buttons sit in a row under its tabs. A chart's export button takes the chart as you see it to the Export tab; the report always shows the whole chart.

To show certain codes on Transfer, INL, DNL, Runs, Up/down, Logs and Pair, type them under **Codes** in the chart's strip,
as on the ADC charts: the values fit the codes shown, Back and Fit go back, and **All codes** shows them all.

Every chart has a legend in a corner with little data. Click a name to hide or show that trace (a hidden one stays in
the legend, faded), click its colour to pick another, and drag the legend where you like it. The **Traces** tab (the
layers button in the toolbar opens it) does the same with an eye per trace, and puts the defaults back. Ctrl+Z undoes each change.
A legend with many traces (many runs, say) keeps to half the chart and ends in "+ n more in Traces", which opens
the Traces tab with all of them. The readout under the pointer steps below the legend rather than covering it.
Hidden traces, colours and the legend's place are kept in this browser for each kind of chart, saved in a session file
(with the zoom), and the settings link carries the hidden traces and colours.

To change more than the colour, open the trace's properties: press a log's row in the **Data** tab, double-click a
name in a legend, choose **More…** under a legend's colour picker, or the pen on a row of the **Traces** tab. The
**Trace** section at the top of the **Inspector** then shows what that trace draws: its colour (a swatch, the colour
picker or a typed hex code such as #ff00ff), line width and style, markers and their size, opacity, the name in the
legend, whether this chart shows it, and **Reset this trace**. A log's trace is the log's look in every chart that draws
it (the Sweep, the Logs comparison and Noise); opened from one of those charts you can choose **Only in this chart**
instead. Each change is one step of Ctrl+Z; the looks are kept in this browser and saved in a session file (the
settings link keeps only hidden traces and colours). On a phone the section opens in the Inspector sheet.

You can write on the INL, DNL and Transfer charts, the Sweep, the More ▾ charts and the ADC charts. **Notes ▾** in the toolbar holds three tools, also on keys. **T** (text) and a click place a note,
**A** and a drag draw an arrow from its tail to its tip, and **M** and a click pin a marker to a point of a trace: it shows the
point and its value and follows it when a setting changes the values. What it holds on to is the chart's own X: a code
on the charts over codes and on Noise, a visit on Drift and Auxiliary, a time on the Drift model, a bit on Bits and an
averaging time on Averaging (not on the Sweep and the DNL histogram, which have no such points). A marker's label sits beside it on a
dashed line; drag the label anywhere and the line turns solid, so you can tell a placed label from one put there
for you. Click a note to select it: drag it, double-click
to change its text, or use the small box under it for colour, size and Delete (or press Delete). Ctrl+Z undoes each
step. A note's text can be written as in the plotter: `V_{out}` gives a subscript, `x^2` a superscript and `\mu`, `\Omega`,
`\Delta` their symbols, drawn the same way on the chart and in every export; Shift+Enter starts a new line. By keyboard:
with the chart focused, Tab steps through its notes, the arrow keys move the selected one (Shift: 10 px; a marker
moves to the next point with Left and Right and its label with Up and Down), Enter edits it. Notes are saved in a
session file and drawn in exported figures and in the report.

## The panels and the toolbar

The analyser is laid out like the site's plotter and FFT tool: data on the left, the chart in the middle, results and
settings on the right, tables at the bottom.

- **Toolbar** (the row under the title bar): File ▾ (session file, settings link) and Export, then the view tools of the chart that shows, always in
  the same place (Back and Forward, Select, Pan, Zoom box, Notes ▾, Fit, Traces and the chart's own export), then
  "Showing" with the source, and at the right end Undo, Redo, help and the buttons that show or hide the two panels. On
  a phone the view tools have a second line of their own.
- **Left panel, tab Data**: Open files, Paste text and Try an example; each pair, and a suggested one, with its clock chip; each log
  with its files. With nothing open it also lists the logs you opened before ("Continue where you left off").
  **Removing**: the trash button on a log, "Remove log" or "Remove file" in a ⋯ menu, or Delete on a selected row takes
  a log or one file away. One Ctrl+Z (or Undo) brings it back exactly as it was, and the status line says so. Files
  you open after removing every log are grouped as if the removed ones had never been open.
- **Left panel, tab Traces**: the traces of the chart that shows. The eye hides or shows a trace (Alt-click shows only
  that one, again shows them all); the pen opens its look in the Inspector. The toolbar's Traces button and the
  legend's "+ n more" open this tab.
- **Right panel, tab Results**: the rail of figures for the shown source and "What stands out".
- **Right panel, tab Inspector**: the settings of what you pressed. A press on a log, the pair or a trace row opens
  it here ("Log · A", "Pair · A − B", "Trace · INL"); its colour, line and markers, then the steps, levels and codes,
  the line, the drift model and Advanced. The settling chart under Steps shows what **Settling of** says: every visit, a
  band of visit lengths, or one step. × goes back to the analysis-wide settings.
- **Phone**: the bar at the bottom opens Data, Results, Inspector and the tables as sheets.

## Changing what the tool found

Everything the tool picks on its own is a default you can change, with undo (Ctrl+Z) and a way back to "Automatic".

- **Sweep tab**: choose the time range, leave out stretches, or let flagged readings back in. The range is for every log;
  Ctrl+drag (⌘ on a Mac) on a log's lane, or **Own range…** above the lanes, gives that log a range of its own, and **Use
  the shared range** takes it back. When the two logs of a pair have different ranges, the pair's box says what is used.
- **Inspector** (right; a press on a log or the pair opens it): the settings of each stage (steps, settling, levels,
  runs, codes, the line), the ideal line (bits and full scale), INL and DNL limits, the drift model and linked logs, and
  for an ADC log the test it holds (below).
- **Settings for** (at the top of Steps and of Levels and codes, with a log selected): "Only A" gives that log settings of
  its own, the others keep the shared ones; **Use the shared settings** goes back. The log's card says so while it has them.
- **Times**: when you know the real timing better than the time stamps, type **Time × factor** and **Time offset** for the
  log in the Inspector. Every time, dwell, rate, drift and pairing then uses the corrected times; an empty field is as stamped.
- **Linked logs** (a log's Inspector): another open log can be the **reference** (this log becomes its ratio to it, in V/V,
  or its difference from it), the **code log** (clock time and the code set: its codes replace the inferred ones, visit by
  visit) or the **auxiliary log** (a temperature, say: how much each level moves per °C). If their clocks differ, type the
  offset or set **Clock** to *fitted from the readings*: it uses steps both logs show, else small movements they share.
  When that is not safe, as with a steady reference, it says so and uses the typed offset. The logs of whole numbers are
  marked in the lists.
  With three logs or more, **Reference for every log** gives one reference to all of them; a log can still take another
  one or none under its own Reference log, and *Default* there puts it back with the others.
  A log that its reference does not cover in time is left without results, alone; the Results tab names the stretch and
  what to do about it.
- **Units**: the choice above the chart shows INL, DNL and their tables in LSB, volts or % of full scale.
- **Dock** (bottom): the tables of visits, runs and codes, where you can leave out, split or merge a visit and choose
  the runs that count, and the Notes tab with the warnings; "What stands out" in plain sentences is in the rail.

## The numbers, in short

- **Lines.** INL and DNL are measured against a straight line. The end-point line (through the first and last code) is
  shown first, as datasheets do; the best-fit line is always in the table too. Offset and gain errors need the ideal
  line: type the bits and full scale, or let the tool assume them from the data (it says so, and why).
- **Error bars.** Each code's level pools every visit. The bars carry both the noise within a visit and how much the
  levels moved between runs, which is usually the larger part. Another run makes them narrower.
- **Drift.** Results are shown per run as well. If the runs disagree, try "normalised per run" or the drift model in
  the Inspector, and look at the bit weights' change between runs. For levels that jump from run to run rather than
  drift, the drift model's **Change per run** is *Automatic* by default: it also fits how much the offset and each bit
  moved in each run, if that explains the visits better, and the Drift model chart shows it. *None* leaves it out.
  With only two runs, both the same way through the codes, a drift that bends can look like INL; a note then says how
  much of the INL could be drift. More runs, or runs the other way, tell them apart.
- **One code at a time.** Drift, Averaging and Auxiliary show one code; the line above the chart says which and why
  (picked, the largest run-to-run spread, mid-scale). Change it there with ◀ ▶, by typing a code, or with Page Up and
  Page Down on the chart; the button beside it goes back to the suggested code, and INL and DNL pick the same code.

## Saving your work

- **The Export tab** (beside Analyser and Theory at the top, or Ctrl+E) holds the figures you want to save. The
  Export button, or a chart's own export button, opens it; a chart's button adds that chart as you see it (zoom, trace
  looks, legend and notes). Add figure ▾ adds any chart of any log, the pair or an ADC test. The list on the left has
  a box per figure for Save all; the middle shows the chosen one at its printed size, and what you see is the file.
- **Figure** (on the right): the chart, its source, ranges, traces, title, legend, notes and an own size if it needs
  one; the settling chart has **Settling of** here too, and one step stays the same step when the log is split anew. **Look**: one look for every figure: a page setup (IEEE one or two columns, ACS, Elsevier, Nature, a thesis, a
  slide or your own size, text size, line width and DPI), a style (publication, greyscale, slides, poster, screen),
  grid, frame, ticks, markers, background and a palette checked for colour blindness; your own styles
  can be saved. **Files**: the formats (PDF, SVG, PNG, JPG, a Python matplotlib script, a TikZ/pgfplots file, the plotted data as CSV), DPI, JPG quality and the file names.
- **Two charts in one figure**: Add figure ▾ has INL over DNL, Transfer over INL, Runs over Up/down and, for an ADC,
  the histogram over the transitions; **Combine these figures…** in the list puts two of your own figures over each other.
  An ADC's charts combined this way follow the codes shown in the Analyser too (**Codes**: "All codes" for all of them).
- **Notes** can be placed on the preview itself: a click, or on a touch screen a tap or a hold; hold a note to drag it.
  A marker on a visit or a time stays on it when you type a time correction later.
- **Save** (Ctrl+S) saves the chosen figure; **Save all ▾** saves the checked ones in a ZIP or as one PDF of a page
  each; **Copy ▾** puts the image, SVG, Python, TikZ or the data on the clipboard. The preview's menu shows the Python,
  TikZ or CSV as text. A long save shows its progress and can be cancelled. Undo and Redo in the tab are its own.
- **Data and documents** (under the list): the codes and ADC tables as CSV or TSV, visits, runs, the levels over time
  as a CSV the Plotter opens, a report of one page (its charts on a second when the first is full) or, as the longer report, with every chart, the runs, the drift model and the codes after it (PDF or HTML), with each file's SHA-256, and a Python script that
  recomputes the table, each from a source you choose.
- A figure whose log was closed says so and offers another source. The figures and their look are kept in this
  browser and in a session file.
- **Session file** and **settings link** (File ▾): save everything to open later, or share the settings without the data.
  A session opened without some of its linked logs asks which open log takes each place, and links nothing you did not
  choose. When other files are missing it says which, and can also be used on the logs that are open.
  The log you choose also takes over the missing log's own Steps and Levels settings; untick a line to leave that part out.
- The settings are kept in this browser, and "Continue where you left off" opens the last files again.

## ADC tests

A log of whole numbers is read as an ADC's codes and tested by their histogram. For a stepped test, choose **ADC stepped** in
the Inspector's **Test** section: the input and the codes are two linked logs, or two columns of one file.

- **What you know about the input** goes in the Test section, and only the fields of the chosen test show: the bits and the
  lowest code, the step size that starts a new step, the full scale and where the range starts, and for a histogram the
  sine's amplitude and centre or the ramp's ends, with their uncertainty. Each is empty or automatic until you type it.
- **What you get for it**: the full scale and the range's start give the gain and offset errors; a histogram's typed input
  gives its levels and LSB in the unit you chose. An input stepped up and down gives the hysteresis. A figure that cannot be had says why.
- **A file with an input and a code column**: press **Test as ADC stepped** in the Inspector's Test section.
- **A histogram's typed input** can be in volts, amperes or a unit of your own: choose the unit first, then type the numbers.
  A limit in volts is converted when the input is in mV or µV; for another quantity, type the limit in LSB or % FS.
- **Fit the sine in time** also fits a sine to the readings in their order (they must be evenly spaced).
- **Advanced** (stepped tests): the level as the fitted ½ crossing instead of the mean of the transition, for skewed noise,
  and uncertainties that count the readings neighbouring levels share. The ½ crossing is off until you
  choose it; the shared readings are counted unless you turn them off.
- **Limits** on INL and DNL give an ADC log a verdict in the Results, on the tiles and in the Production headline. A
  headline limit on the LSB follows the input's unit (mV, mA).
  The DNL and INL charts draw them as red dash-dot lines, and the Codes tab and its CSV say for each code whether it passed.
- **Codes** above the chart shows only the codes you type; dragging on the chart does the same, and Fit shows them all.
- **In the Export tab**, a figure of the code histogram or the transition levels shows the codes the Analyser shows, and
  follows it; **Codes** in the Figure settings has "All codes", and a range typed under Axes goes first.
- **Files of an ADC test**: the codes, the results in full with the settings you typed, a stepped test's readings per input
  step, and a **Python script** that works the test out again with numpy from the file saved beside it (the samples per code,
  or the readings per step).
- The "i" beside a result opens its paragraph in the Theory tab, with the formula and how to read it.
- The test's notes (missing codes, an end not reached) are warnings at the bottom of the page; press one to go there.

## Limits

- The tool reads the static levels a meter sees: a 1 s reading averages the DAC's noise, so glitches and settling are
  not measured.
- An ADC histogram test assumes the ADC is monotonic and has no hysteresis, as the standard does.
- An ADC's gain error is against the full scale you type, else 2^bits × the LSB snapped to a common full scale within 0.5 %
  (as for a DAC); a histogram has one only when its input is typed, as it scales its levels by its own end transitions.
- The DAC standard (IEEE 1658) could not be read for this tool; its words follow IEEE 1241 and TI's application note.
- A log is in one P/N pair at a time, up to eight pairs. A settings link does not hold the pairs; the session file does.
- An ADC's offset error needs the start of its range typed (and a sine's centre).
- The numbers are checked against an independent numpy computation and against synthetic logs with a known INL and
  DNL. If something looks wrong, the **Report an issue** link at the bottom of the page is very welcome.
