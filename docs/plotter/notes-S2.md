# Plotter: notes from S2

## Screenshot baseline (S2a)

**Run.** Claude Code on the owner's workstation, 2026-12-04, Edge 158.0.4370.45 headless through `playwright-core` 1.65.0, against a production build (`next build`, `next start -p 3026`). Plotter code as at `1fa5977`; no product code was changed.

**Command.** `npm run shots [step] [base URL]` in `scripts/harness/plotter/` (default step `S2`). 81 shots (9 states × 3 widths × 3 themes) plus 6 full-page shots in about 72 s after a 5 s warm build; ran end to end twice (once building, once against a running server), all 81 both times.

**Set.** `scripts/harness/plotter/out/shots/S2/` (git-ignored): `<state>-<width>-<theme>.png`, `example-{390,1440}-<theme>-full.png`, the contact sheets `sheet-light.png`, `sheet-dark.png`, `sheet-hc.png` (states as rows, widths as columns, 1840 px wide) and `index.json` (how each state was reached, the time of each shot). Widths 390×844 (with `isMobile` and touch), 1024×768, 1440×900; theme through `localStorage` `site.theme` (`light`, `dark`, `hc`) set by an init script before load. Each shot is a viewport screenshot of a fresh context, downscaled in the browser (drawn onto a 1000 px canvas, read with `toDataURL`), so the page is always laid out at its real width.

**How each state is reached today.**
- `empty`: **stand-in** (no start screen, F43): every "Remove run" of the Data tab clicked; the preset's traces go, the run stays.
- `example`: the page as it opens (first preset, four traces).
- `selected`: the second row of the Traces tab clicked (the first trace is selected when the page opens).
- `stacked`: traces 2 and 3 moved to lanes 2 and 3 with the right Inspector's lane list, then Stacked.
- `eye`: the SerDes example (`serdes-eye`, opens in Eye mode) from the Data tab's Quick example list.
- `analysis`: **stand-in** (no Analysis dock): the Analysis card under the plot scrolled to the top.
- `export`: the toolbar's Export button: the export dialog.
- `loading`: `gen-csv-100MB.csv` given to the file input; shot while the open button is busy (no CPU throttling needed).
- `error`: a 24-byte text file named `broken.npy` (`gen-csv-messy` shows no error today, F44).

**Not there yet:** the start screen (X1) and the Analysis dock (U1); both captured as the stand-ins above.

**What looks wrong.**
- No start screen; an empty page keeps empty 0–1 axes and the old title (F43).
- 1440: the canvas sits between two sidebars that stop early; with the Analysis card in view both side columns are empty gutters (F25).
- 1024: the site header is cut ("Plotter & wavefor…", the Guide pill cut to "Gu"); the layout is one column with the Traces panel first, so the plot is cut off at the bottom of the screen; the header is see-through over scrolled content (**F47**, new, U1).
- 390: the plot starts below the first screen (the Data or Traces panel and a toolbar of five rows come first); the loading and error shots show no plot at all; the page is 3212 px tall (F26).
- High Contrast: the plot keeps the dark navy scope theme with low-contrast grid and mid-tone traces inside a black/yellow shell (F40).
- Dark: the plot's navy background does not match the near-black shell (part of F40's theme question, U6).
- Stacked: the legend lists only lane 1's traces (F14).
- Loading: the Open files button reads "Exporting…" and nothing shows the file, bytes or progress (**F46**, new, B1; progress F41, P4).
- Error: a one-line banner with the reader's own words, no file name, no fix (**F48**, new, P4).
- Duplicate controls in view at once: the Figure & code tab and the right Figure tab (F16); axis limits in the footer bar and the style panel, two hint strips (F23, F24).

## Benchmark baseline (S2b)

Filled by S2b.
