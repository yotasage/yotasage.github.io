# Notes from step U4c-1: coherence and checks

Step U4c-1 of [milestones.md](milestones.md) (U4: one home per control): one coherence home (finding P2) and the
checks in words with a button that applies the setting that fixes them (P18). Decision D37.

## 1. The decision (D37)

- **The coherence home** is a box under N in the Record section (`components/Fft/setup/CoherenceBox.tsx`,
  `fft-coherence`): "Coherence" with the state ("Coherent" / "Non-coherent"), "Snap to integer cycles", "Coherent
  setup…" and the link to FFT & coherent sampling (`/simsetup/main`, moved from the foot of Data & Setup). N, the
  thing all four change, is right above it.
- **The f₀ row's coherence line** in Results stays (the glance where the figures are read) but is a D35 pointer: it
  shows exactly the home's words (`coherenceKey`, shared) and a click opens Data & Setup, expands Record and flashes the
  home (`FftTool.showCoherence`, `hosts.showSetup`, `expandSetupSection`, `flashWhen`). It no longer opens the Coherent
  setup panel itself. M stays out of both (D36).
- **Every change of N the tool makes is a worded undo entry**, said where it was clicked: `fft.undo.what`
  ("Snap to integer cycles: N 8192 → 7919"; `fft.undo.whatMore` adds "and k more"), built by `whatLabel` from the
  change (N first, then fs). The store words a pending label (`{ key: 'fft.undo.what', params: { what } }`) on an edit
  and on a gesture's commit, so Coherent setup's Done reads "Coherent setup: N … → 1 024 999" (with "and k more" when it also set the estimator or window). The
  line under the home or the Checks' header ("Changed: … Undo takes it back.", `AppliedNote`) shows while that entry
  is the last one: Undo or any other edit takes it away. No toast (ux.md §3).
- **Snap** now takes the record length nearest N, from N/2 up to the samples there are, whose cycles are whole within
  D7's coherence rule (`lib/fft/checkFixes.ts` `coherentN`: the tolerance is half of the larger of D7's leakage and 3σ
  limits, the SNR taken back from the analysis's σ, at most 1e-3; coprime when it can, through
  `lib/fft/dsp/coherent.ts`'s `nearestCoherent`). When no such length exists (the Non-coherent Audio example) it rounds
  the cycles at N as before, and the home's state says the record is still non-coherent.
- **Checks in words**: the header counts ("All clear", "1 to look at", "3 to look at"), each check shows its level in
  words (Note, Warning, Error) and its finding; the id is only in `data-check` (and the results exports, unchanged).
  C1, C8 and C10 lost their advice tails (the button or the look line says it) and C1 its cycles (M is the Cycles
  row's). A check gets a button only where one setting clears it by the check's own rule; the button is worded as its
  undo entry. Every other check says what to look at (`fft.look.<id>`). Nothing a check measures or its thresholds
  changed.

| Check | Fix button (one undo entry) | Setting | Cleared because |
|---|---|---|---|
| C1 not coherent | "Make the record coherent: N 8192 → 7919" (DFT, CZT; uses the home's Snap) | N | the new N holds whole cycles within D7's rule |
| C10 leakage-limited, typed window | "Let Auto choose the window: Window Rectangular → Auto" | window | Auto keeps the leakage under the noise (D8) |
| C10 leakage-limited, Auto window | as C1 | N | coherent: no leakage |
| C5 harmonic overlap | "Count fewer harmonics: Harmonics 10 → 3" | conventions.harmonicsCount | H2 up to the one before the first overlap overlap nothing |
| C6 large DC | "Take the DC offset off: Offset 0 → -1" | signal.offset | the mean is then ~0 |
| C8 two tones (not a weak tone) | "Measure as two tones: Two-tone mode off → on" | twoToneMode | C8 fires only without it |
| C13 zoom past fs/2 (only its upper end) | "Keep the zoom under fs/2: Zoom to 60 MHz → 50 MHz" | cztF2 | the range no longer reaches past fs/2 |
| C1 without a coherent N near N, C2, C3, C4, C7, C9, C11, C12, C14, C15 | none: what to look at | — | no single setting clears them honestly (C9: the converter's range cannot be guessed; C4 always reports a resampling; C14's rate has no field, BL306) |

- Undo labels name a frequency in hertz ("Zoom to: 60 MHz → 50 MHz", fs likewise), and the zoom fields read "Zoom
  from" / "Zoom to" (NB "Zoom fra" / "Zoom til") as their fields do.
- Fixed on the way: the Simulation setup link was drawn in `--pl-accent-ink`, the ink *on* the accent (white), so it
  was nearly invisible; it is now the ink colour with an accent underline.

## 2. Files

- New: `lib/fft/checkFixes.ts` (+ test), `components/Fft/ChecksList.tsx`, `components/Fft/AppliedNote.tsx`,
  `components/Fft/setup/CoherenceBox.tsx`, `lib/ui/i18n/fftChecks.ts` / `fftChecksNb.ts`,
  `scripts/harness/fft/ui-fixes.mjs`.
- Changed: `lib/fft/state/history.ts` (`whatLabel`, `isPendingWhat`, `resolveLabel`), `store.ts` (uses them),
  `fftStore.tsx` (`undoText` for the new keys, Hz values), `useCoherent.tsx` (`onSnap(what)` → boolean, the gesture's
  pending label), `ResultsAndChecks.tsx`, `ResultsList.tsx`, `FftTool.tsx`, `FftShell.tsx` (`showSetup`),
  `setup/RecordSection.tsx`, `setup/SetupPanel.tsx`, `setup/Section.tsx` (`expandSetupSection`), the styles, the words.

## 3. Checks

- `npm test`: 986 pass of 988, 2 skipped, 0 fail (new `lib/fft/checkFixes.test.ts`: each fix analysed again clears its check, no fix for
  C3, C4, C9 and the Non-coherent Audio's C1, the coherent N, the named labels).
- `npm run check` (harness): 453 PASS, 0 FAIL, 1 XFAIL (E2).
- `npm run ui` whole: 219 PASS, 0 FAIL, 0 XFAIL (was 208 PASS, 1 XFAIL P2). Area changes, each as strict as before:
  - `onehome`: P2 left `KNOWN` (now empty) for a `HOMES` row (`fft-snap`, `fft-open-coherent`, `fft-simsetup-link`
    in `Setup: record` only) and `coherencePointer` (the line's words equal the home's; with Data & Setup closed and
    Record collapsed, a click opens both and flashes the home). The old key `button "Snap to integer cycles"` became
    the test id `fft-snap`, and `link /simsetup/main` the test id `fft-simsetup-link`.
  - `coherent`: "Done keeps" now opens the panel from the coherence home the f₀ line flashes (before: the line opened
    the panel), and also wants the undo entry "Coherent setup: N … → 1 024 999".
  - `numbers`: `CHECK_IDS` (C1–C15, `C-…` codes, "N item(s)") in every state the area reads, examples included.
  - new `fixes` (8 checks): see modules-harness.md.
- `npm run perf`: B-SETTING median 209 ms (p95 250 ms; page 12.1 ms), B-HOVER p95 median 1.6 ms, every row PASS.
- `npm run build:export` passes; `npm run typecheck`, `npm run check:repo` pass.
- Screenshots looked at (scratchpad only): the coherence home after Snap, the f₀ line, the Checks with their buttons
  before and after "Let Auto choose the window".

## 4. For U4c-2

- New inline-style-free components; the fix buttons use `styles.btn btnSmall checkFix` (Fft.module.css), the home
  `FftSetup.module.css`'s `.coherence`, `.coh*`. No native `<select>` was added.
- The checks' messages C2–C7, C9, C11–C15 are as before (only C1, C8, C10 were reworded); U6 may smooth them.
- The coherence home at 390 px is U5's (it wraps; not measured here).
