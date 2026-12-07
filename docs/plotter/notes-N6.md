# Plotter N6: notes (Bode gain and phase margins, BL222)

Run: Claude Code (Opus 5.5) on the workstation, worktree `wt-n6`, 2026-12-07; ui areas in Edge (ports 3046/3047).

## Done

- **Engine** `lib/plotter/bodeMargins.ts` (framework-free): gain crossover where the gain passes 0 dB (linear in dB
  against log f), phase crossover where the phase passes −180° + k·360° (linear in log f; each neighbour pair is
  unwrapped on its own, so wrapped, unwrapped or 720°-shifted phase give the same answer). GM = −gain at the phase
  crossover, PM = 180° + phase at the gain crossover wrapped to (−180°, 180°]. Several crossings: the smallest |margin|
  is the margin, up to 16 others are listed by frequency; none: `null`, shown as "no crossing (infinite)". Gain in dB
  or linear, phase in deg or rad; gain and phase on different grids (binary search, rising or falling sweeps). The
  data model has no complex trace (the readers turn complex AC into a dB and a deg channel), so the pair is two traces.
- **Data core**: analysis kind `bodeMargins` (gain trace, phase as `refTraceId`), the copies and both scans in steps.
  On 10M samples: 763 steps, longest 2.2–2.8 ms, about 100 ms in all (budget 6 ms a step).
- **Page**: dock › Measurements has a Bode margins block when a dB trace and a phase trace are shown (`findBodePair`:
  the active trace's pair, else the first dB trace with the phase of the same name, then file). Its Margins button
  sets `cursors.bodeMargins` (saved and validated with the cursors); the tiles say "Gain margin 20.8 dB at 3.162 kHz",
  "Phase margin 47.4° at 784.4 Hz", the other crossings below. The chips on the plot then show the two margins instead
  of the active trace's measurements (a click opens the tile). MeasureChips, always mounted on the plot, keeps two
  vertical extra cursors `bode-gm` (GM) and `bode-pm` (PM) at the crossovers, so they span both lanes, draw like the
  other extra cursors and go into every export that draws extra cursors; turning Margins off removes them. EN and NB
  words in `lib/ui/i18n/plotterBode.ts`.

## Numbers (analytic comparison)

| Loop | Computed | Analytic |
|---|---|---|
| 2nd: K = 2π·200, ω1 = 2π·100 | GM none; PM 38.670° at 124.96 Hz | GM ∞; PM 38.668° at 124.96 Hz |
| 3rd: K = 2π·1k, ω1 = 2π·1k, ω2 = 2π·10k | GM 20.828 dB at 3162.28 Hz; PM 47.404° at 784.35 Hz | 20.828 dB at 3162.28 Hz; 47.404° at 784.41 Hz |

Through the page's reader (ngspice ASCII complex `.raw`, 50 points a decade), defaults and the data core. Unit tests
use another third-order loop (K = 2π·2500, ω1 = 2π·100, ω2 = 2π·10k) and a second grid of 37 points a decade.

## Checks

- `npm run typecheck`, `npm test` (521 pass; `lib/plotter/bodeMargins.test.ts`, 7 tests), `npm run check:repo` pass.
- Harness `npm run check`: 205 PASS, 0 FAIL, 7 SKIP, 15 NOTE (new section "bode", `check-bode.mjs`: 3 PASS, 1 NOTE).
- `UI_ONLY=bode,bodenb,import,readouts npm run ui` (Edge): 24 PASS, 0 FAIL, 1 NOTE, 25 checks in 47 s. The tiles read
  "Gain margin 20.8 dB at 3.162 kHz | Phase margin 47.4° at 784.4 Hz" ("Forsterkningsmargin 20.8 dB ved 3.162 kHz |
  Fasemargin 47.4° ved 784.4 Hz"); the saved cursors are at 3162.28 Hz and 784.35 Hz.

## Choices and limits

- The margins are over the whole sweep, not the measurement window: they are a property of the loop.
- The GM/PM cursor tags stay "GM"/"PM" in Norwegian too (the tiles and chips use the Norwegian words).
- A cursor the visitor drags is put back at the crossover on the next answer; its colour, if changed, is kept.
- Linear-magnitude traces are not paired on the page (only `dB`); the engine reads them (`gainDb: false`).
