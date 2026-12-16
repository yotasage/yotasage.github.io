# FFT tool: steps, part 2 (phases 4 to 6 and the release)

Part 1, with the harness and phases 0 to 3, is [milestones.md](milestones.md); status lives in [status.md](status.md).
Split from milestones.md in U7c, when it reached the 40 kB file budget.

## Phase 4: the first minute

### X1: Start screen and opening files (page)

ux.md §6: the start screen (Continue, drop zone, Open, Paste, recent files with thumbnails, examples with thumbnails,
formats in one line, "Files stay on this device"), drop anywhere, Ctrl+O and Ctrl+V (P20, P21, P46); error cards
(P23).

**Done when:** a scripted first visit opens a file in two actions; the examples and recent files open in one.

### X2: Keys, link and automatic choices (page)

The key table (ux.md §8; P43), the commands in the site palette, the shortcut sheet; the settings link reproducing
the analysis (P27); automatic choices as chips remembered once chosen (P28, R7).

**Done when:** every key in the table works from anywhere on the page; a link opened in a new tab with the same file
shows the same numbers.

## Phase 5: export

### E1: Figures through the plotter's exporters

SVG, PDF with embedded fonts, PNG, TikZ and matplotlib from the scene (E29–E32), the publication presets with the 8 pt
rule, one Export dialog with a live preview (P4), the conditions caption (P17, D24); `lib/fft/plot/exporters.ts`
removed; a parity matrix as the plotter's E2d.

**Done when:** the parity matrix has no "none" row for a view this tool draws; B-EXPORT passes; an IEEE one-column PDF
has no text under 8 pt and every Greek letter and unit right.

### E2: Results and the report

Results exports and a one-page measurement report (figure, metrics with conditions, checks, harmonics, spurs) from one
model; escaping through the plotter's (security.md §2).

**Done when:** A-EXPORT passes; the report opens as PDF and HTML.

**Checkpoint 3.** Benchmark; the owner uses the tool. The work does not wait.

## Phase 6: new features (Q4: all approved, in this order)

| Step | What | Why |
|---|---|---|
| N1 | Integer decimation with an anti-alias filter in the setup and the Coherent setup panel, coherent setups counted at fs/D, the filter's passband ripple and stopband said (BL228, R4) | at 1.25 GS/s a 50 kHz tone has 25 000 samples a period |
| N2 | Compare as overlays in the same plot with one shared setup (or per-row setups said plainly), a difference trace, a remove button, the compare table in the dock (P44) | today's rows are not comparable |
| N3 | Complex input (I/Q from two columns, Tek IQ, `.npz` complex) and a two-sided spectrum (E25) | SDR and RF captures |
| N4 | Averaging modes over Welch segments and captures: RMS, peak hold, min hold, exponential; spur table over averages | noise and intermittent spurs |
| N5 | ADC sweeps across files: the same setup over many captures, SNR/SINAD/SFDR against input level or frequency as a table and a plot | ADC characterisation |
| N6 | Phase noise from a tone (dBc/Hz against offset, log-spaced) and integrated jitter over a band | clocks and ADC aperture |
| N7 | Multitone and two-tone details: NPR, IMD across tone pairs, OIP3 against level | RF linearity |
| N8 | Spur hunting: a spur table with harmonic relations named (k·f0 ± m·fs, interleaving, clock mixing) | finding where a spur comes from |
| N9 | Theory linked from each number's "i", a teaching mode (the plotter's TeachingCallout), Theory sections per metric (P47) | learning |
| N10 | Links between tools: Open in Plotter (the time record), a sine capture to the INL & DNL analyser's histogram test (its L11), the Simulation setup calculator's coherent setup as the same core | one workbench (BL207) |

## Release

### R1: Release

The page's status note (what works, what is checked and how; CLAUDE.md's friendly words), `docs/fft/howto.md` for
visitors, the README entry, a CLAUDE.md section like the plotter's (where code lives: the module map), the Open Graph
image remade, the final benchmark.

**Done when:** `npm run recheck` is green; the benchmark meets research.md §6's bar.
