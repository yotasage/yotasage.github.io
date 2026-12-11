# Notes from step A4b: the last page bugs of phase 1

**Done**: P39, E27, P16, P42, P35 and E47. With A4a this ends A4 and phase 1 (**Checkpoint 1**, plan.md).

## What changed

- **P39**: `components/Fft/useDialogFocus.ts` is the Coherent setup panel's focus code moved out of
  `CoherentSetup.tsx`: the dialog takes the focus on mount, Tab and Shift+Tab wrap inside it, Escape calls `onClose`,
  and the focus goes back on unmount. The metric info dialog is now `MetricInfoDialog` in `ResultsAndChecks.tsx`
  (mounted only while open, so the hook's mount and unmount are the dialog's), with `role="dialog"` on the card,
  labelled by its heading; the backdrop still closes it. The default focusable set adds `select`, `textarea`,
  `a[href]` and any `[tabindex="0"]` (the panel's table rows) to the panel's old list.
- **E27**: already right since A2b-2: the overlays go through `spectrumY`, one accessor for every unit and scale.
  A4b adds a unit test (`spectrumY.test.ts`: five units × both scales, the overlay equals `spectrumY` of its own
  result, and ASD is not its dBFS) and a look at a Compare in ASD on the page (the 48 kHz audio near
  −88 dB V/√Hz beside the ADC's floor near −150, both on the density axis).
- **P16**: the f₀ sub-line wraps at its word breaks (`.kpiSubWrap`) and has its full text in `title` and
  `aria-label` ("Coherent · M=1753 — Choose a coherent setup").
- **P42**: `NumField` takes `beside`; the N field puts "Coherent setup…" there (`.fieldWithBtn`, `.fieldBtn`). In the
  Setup card's half column at 1440 px (about 145 px) the button drops under the field rather than squeezing it.
  Measured at 1440 EN and NB and 390 EN: the label is one line and the button inside the card.
- **P35**: below 600 px the Figures of Merit table (`.metricTable`) is stacked rows: name with its i, value with its
  second line, note; the header stays for screen readers. 390 px: 14 rows, none cut, no sideways scroll.
- **E47**: `lib/fft/export/results.ts` uses the plotter's escapes (import only): CSV cells through `csvCell`
  (which also leaves a negative value a number, where `sanitizeCsvCell` gave `'-80.1`), with two new first rows
  `Record,Dataset,…` and `Record,Signal,…`; LaTeX names through `texText`; Markdown through the new `mdText`
  (`xmlText`, `\|`, line breaks as spaces) for names and every table cell. The harness's SEC "names" row adds `|`
  and checks the Markdown heading and the LaTeX caption.

## Checks

- `npm run check` (FFT harness): PASS 312, FAIL 0, XFAIL 1 (A-EXPORT, step E2); SEC "names" PASS (was XFAIL E47).
- `npm run ui` (all areas): PASS 48, FAIL 1, XFAIL 3 (P8, P25, P11); `today` turns P39 to PASS. The one FAIL is
  `waits`' "first time left within a factor of two" (said 2 min, took 6.6 s, ratio 18) and is not A4b's: it fails the
  same way on ed5b435 without these changes (A4a ran only today, window, coherent and files).
- `npm test`: 832 pass, 0 fail. Typecheck (both configs) clean. `npm run verify`: passes (68 HTML routes).

## For later steps

- **The waits FAIL** above: the first estimate of a 25 M-sample Welch analysis at 75 % overlap says about 2 min at
  2 % and the analysis ends in 6.6 s; it needs a look before Checkpoint 2 (O3c's estimate from the worker's progress,
  `lib/fft/waits.ts`), most likely the first progress share is too small for the time it took.

- Compare's plot gets the analyzer's Y unit but not its scale or its words (`CompareWorkspace` passes no `scale`
  or `words` to `buildPlotSpec`): with "Power per bin" chosen, Compare still draws the tone scale, and its axis
  words stay English. N2 (Compare with a shared setup) or U6 (words) should pass both.
- The metric "i" buttons' `aria-label` is still English ("Formula and convention for …"); U6.
- At 1440 the Setup card's two columns are narrow enough that most number fields with − + are tight; U1b's
  Inspector replaces the card.
