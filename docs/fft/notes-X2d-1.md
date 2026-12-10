# X2d-1 notes: automatic choices as chips on the plot

Step X2d-1 of the FFT plan (research [notes-X2-research.md](notes-X2-research.md) §4, §6, §7; the engine in
[notes-X2a.md](notes-X2a.md) §3). R7: what the tool picks on its own is a chip with the reason and a way to keep it or
go back to Auto.

## 1. The chips (components/Fft/AutoChips.tsx)

- Lazy (lazy.tsx `AutoChips`, no loading line): the chunk holds AutoChips, lib/fft/autoChoices.ts, lib/fft/autoText.ts
  and the words (lib/ui/i18nRegister/fftAuto). PlotStage draws it with the scene, after PlotChips.
- `autoChoices(doc, activeMeta, shownResult)` filtered to `chip: true` (the Auto window, Welch on a record over 65 536
  samples, fs when the data gives none, so 1 MHz is assumed), in its order; at most three, a fourth and more as "+n"
  (`fft-auto-more`, a menu of the rest). Today at most three can be chips, so "+n" never shows yet.
- Each chip: the choice's muted name and its value (`autoText`: hertz by `fmtSi` at six figures, β as
  `windowShortName` writes it, dB at one decimal, counts by `fmtNumber`); its tooltip says the pick and the reason.
- Look: the plotter's ClockChip (styles/PlotterClock.module.css imported unchanged: `wrap`, `chip`, `menu`, `menuHead`,
  `menuItem`), as the brief asked; no rule copied. styles/FftAuto.module.css adds only the chips' row, the muted name,
  the reason's wrapping width, `.place` (left and top from `--auto-x`/`--auto-y`: check-style's P50 wants custom
  properties, not inline `left`/`top` as the plotter's chip has) and `[data-mode='phone'] .place { display: none }`.

## 2. Where they sit

At the plot area's lower right, 6 px in from the right edge and 4 px above the bottom, as the plotter's chip
(the wrap's `translate(-100%, -100%)`). The other overlays: the legend is at the upper right (z 2), the band chips
(PlotChips) at the lower left (z 4), the cursors' X badges on the axis below the area. When the band chips' row would
reach within 8 px of the auto chips (a narrow plot), the auto row is lifted by the band row's height plus 4 px
(`data-lift`); it is measured in a layout effect on every render, and AutoChips subscribes to the band signal so it
re-measures when the band chips come or go. Area `auto` checks the chips against all three at 1440 and 1024 px.

## 3. The menu

Head "Window: Kaiser β 18.3, picked by Auto", the reason (`fft-auto-reason`, the menu's `aria-describedby`), then
- **Keep …** (`keepAction`): one undo entry; the chip goes and the focus moves to the next chip or the plot canvas.
  The numbers stay (the kept Kaiser β gives the same spectrum, X2a's test; area `auto` compares the Results list and
  the strip).
- **Back to Auto** (`autoAction`): only while `autoDoc(doc, fields) !== doc`, so for a chip (an automatic choice)
  it shows only if a value differs from the defaults without being owned; in practice Back to Auto is the palette's
  and Undo's.
- **Show in Setup**: `hosts.showSetup` (new optional `PlotHosts.showSetup`; the shell's hosts already had it),
  `expandSetupSection`, the field's row flashed (`flashWhen`) and the field focused (`SETUP_HOME`: the Window list,
  the Estimator list, `#fft-fs`).
- Keys: the focus goes to the first item when the menu opens; ↑ ↓ Home End move round; Escape closes and gives the
  focus back to the chip (stopping the page's key router); Tab or a press outside closes. The plotter's menu has no
  arrow keys; they were added here only.

## 4. The palette (components/Fft/fftCommands.ts)

At the end of `fftCommandGroup`, with a result: `auto-keep-<id>` "Keep the window: Kaiser β 18.3" for each automatic
choice with something to keep, then `auto-back-<id>` "Window back to Auto" for each choice `backChoices(doc)` lists
(lib/fft/autoText.ts: the fields' Back to Auto would change their value or ownership). Dispatched through the new
`FftCommandPage.dispatch`; the window's pick reads the new `shown` (the analysis shown). The builder still imports no
components/Fft module.

## 5. Counts

- Area `auto`: 20 checks (example 13, files 4, Norwegian and phone 3). `ui-phone.mjs` leaves `fft-auto-chip-*` and
  `fft-auto-more` out of the 1440 inventory the phone must reach (they are hidden there until X2d-2).
- Area runs found: the focus falling to the page for a frame after Escape (now moved to the chip first);
  tone-coh-ideal.wav gets Kaiser β 22 under its default Welch (the segments are not coherent), so the area picks one
  FFT of the record before checking Rectangular, then puts the estimator back to Auto from the palette.
- check-style's P50 asked for custom properties instead of inline left/top and the 12 px reason as `--pl-text-head`.
- npm test 1192 pass, 0 fail (1190 before, + autoText.test.ts's 2); FFT check 488 PASS, 0 FAIL, 1 XFAIL; the whole
  `npm run ui` 631 PASS, 1 FAIL (compare's wait row under load; area compare alone 17 PASS, 0 FAIL); B-JS 249.2 kB
  before, 250.4 kB after (budget 251.475): AutoChips, autoChoices.ts, autoText.ts and the words are in chunks off the
  first load (checked in .next/server/pages/fft/main.html's scripts); the growth is the dynamic part's loader and
  Turbopack's split of the modules the new chunk shares.
- `npm run verify`: only the plotter worker's timing test failed (CPU at 82 % from other sessions); typecheck,
  check:repo, build:export and `npm test` each pass alone.

## 6. What X2d-2 needs

- **Setup marks:** `autoChoices(doc, meta, result)` gives each automatic field's choice (`fields`), and
  `keepAction`/`autoAction` work as they are; `autoText` formats the value and the reason. WindowSection,
  EstimatorSection and RecordSection would import lib/fft/autoText.ts and the words lazily (their chunk is the first
  load: keep autoChoices off it, e.g. a small lazy mark component).
- **Phone:** AutoChips is hidden by CSS on `[data-mode='phone']` (it still loads); the "Auto · n" chip can reuse `menuOf`.
- **Inventory and shots:** `onehome` has no rows for the chips yet (they are pointers, D35: `fft-auto-chip-*`,
  `fft-auto-keep|back|show`); `shots-states` has no state with an open chip menu.
