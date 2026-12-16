# FFT tool: notes from S2a (the screenshot matrix, `npm run shots`)

S2 is split into S2a (this step: pictures of today's page, the baseline every later UI step is compared with) and S2b
(the benchmark of [research.md](research.md) §6). Script in [modules-harness.md](modules-harness.md). Commit on `fft`.

## 1. The set

- `npm run shots` in `scripts/harness/fft/` (or `npm run shots -- --step=U1b` for a later step's own set, `npm run
  shots http://localhost:3030` against a dev server without a build): next build, `next start -p 3029`, Edge 158
  headless, stopped at the end. 130 shots in about 52 s plus the build; exit 1 when a shot is missing.
- **Where:** `scripts/harness/fft/out/shots/S2/` (git-ignored, about 34 MB): `<state>-<width>-<theme>[-nb].png`,
  `index.html` (states as rows, 390 / 1024 / 1440 × Light / Dark / High Contrast and 1440 Light NB as columns; each
  thumbnail shows the page's top and links to the whole picture) and `index.json`.
- **Count:** 13 states × 3 widths × 3 themes = 117 in English, plus 13 in Norwegian at 1440 Light = **130**.
  Full-page pictures at device scale 1 (e.g. arrival: 1440×1912, 1024×3010, 390×3867; Theory 1440×1730); the
  Coherent setup panel is a viewport shot, since a full-page shot dims only the first screen behind the dialog.
- **States on today's page:** arrival (the 12-bit example), coherent-16 (`tone-coh-16.wav`, DFT, N 65 536, 16 bits),
  noncoherent-auto (`tone-nc-0.25-96.wav`, window Auto, which picks Blackman-Harris), welch-1M (`noise-white-1M.wav`,
  Welch), harmonics, window-shape, window-response, time, intnoise (the example's plot tabs), coherent-setup (the
  panel open, f₀ fitted), compare-3 (the example plus two presets), error (`shots-broken.wav`), theory.
  **Not built**, listed in the index with their step: start screen (X1), cursors placed (U3), Export dialog (E1).
  Each state's `how` is in `index.json`; a later step that changes how a state is reached edits `STATES`.

## 2. What looks wrong (8 pictures looked at, each downscaled)

| Picture | What | Finding |
|---|---|---|
| `arrival-1440-dark.png` | White matplotlib plot in the dark page; "Record length N" squeezed onto three lines by "Coherent setup…"; the Window select cut ("Auto (rectangular"); the plot is about 40 % of the window | P11, P42, P10 (the cut select is minor, no row) |
| `coherent-16-1440-light.png` | HD2 / HD3 "−2996.5 / −141.7 dBc"; ENOB deficit "−0.00 bits" | **P52** new |
| `noncoherent-auto-1024-hc.png` | White plot in High Contrast; one column at 1024, the plot about 1300 px down; header title cut and the Theory tab gone; C10 advises Blackman-Harris while it is in use | P11, **P56**, **P55**, **P54** new |
| `welch-1M-1440-light.png` | White noise gets a fundamental at a noise peak, SNDR −34.5 dB, THD 262 %; title "blackman-harris (N = 1,048,576)" without the word Welch | **P53** new, P7 |
| `window-response-390-light.png` | The plot starts about 1900 px down; the Response title wraps and its "−3 dB" label runs into the legend | P34, **P58** new |
| `compare-3-1440-dark.png` | Three rates on one 0–50 MHz axis: the 48 kHz audio cannot be seen; white plot; half the window empty | **P57** new, P11, P45 |
| `error-1440-light-nb.png` | The read error is English on the Norwegian page ("Unsupported WAV format (only uncompressed PCM and IEEE float are supported)"), with no fix; "Koherent oppsett…" runs out of its card; the axis and readout words stay English | P23, P42, P41 |
| `coherent-setup-1024-light.png` | The panel sits over the left part of the header; it is fine otherwise (focus, table, Cancel / Done) | none |

New rows P52–P58 are in [findings-page.md](findings-page.md) §10, label Measured, each with its picture.

## 3. For later steps

- A UI step runs `npm run shots -- --step=<step>` and compares its set with S2's in the two `index.html` files.
- When a step builds a "not built" state (X1, U3, E1), it replaces the `later` entry in `STATES` with a `run`; when the
  shell changes (U1b), the tab and button lookups (`tab()` by visible words in `WORDS`, `jsClick` by `data-testid`,
  the Compare "+ preset" buttons by their "+ " text, the error by `[class*=errorBanner]`) are the places to update.
- The run is quick (four lanes side by side, each shot in a fresh context), so more states or widths fit the 5-minute
  budget easily.
