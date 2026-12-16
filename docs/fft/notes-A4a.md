# FFT tool: notes from A4a (fields that commit, settings kept across datasets, checked presets, the scale switch)

The first half of A4, a page step. A4b has the rest: the info dialog's focus and Escape (P39), the compare overlay's
unit (E27), the f₀ sub-line (P16), the Coherent setup button's place (P42) and the results table on the phone (P35).

## What changed

- **D19 (P29, P30).** Every number field of the Setup panel is a `NumField` (in `SetupPanel.tsx`): a text field with
  `inputMode="decimal"` holding a draft; Enter, Tab or blur commits, the − + buttons (integer fields: N halves and
  doubles to powers of two, the others step by one) and ArrowUp/ArrowDown commit at once, Escape restores. A commit of
  the same value starts nothing, so one analysis per commit and none while typing. The parser is `parseSiNumber` in
  `lib/fft/state/settings.ts` (prefixes f to T and `meg`, exponents, the units Hz, S/s, Sa/s, sps, s, V, W, A, Ω,
  digit groups with spaces, a decimal comma when there is no point, U+2212). A value that does not parse, is out of
  range or crosses the other band edge keeps the typed text (marked, `aria-invalid`) with a message naming the limit
  and the value still used; the setup does not change. The plotter's `SiNumberInput` was not used: it clamps silently,
  scrubs on drag and has no message.
- **E39.** Under the field, in the warning colour: N cut by one FFT's 2^20 or by the record from Start
  (`plannedLength`), Welch segments that do not fit (`welchLayout`), a band edge or a CZT f1/f2 past fs/2. Typed band
  edges above fs/2 are refused; the note covers an fs lowered later. The window sliders use `lib/dsp/limits.ts`.
- **D18 (P22).** `FftTool.tsx` keeps `ownedRef`, the setup fields the visitor chose (from the panel's diffs in
  `changeSetup`, a `#s=` link, the `/simsetup` query, a saved setup, "Coherent setup…" and Snap). `carrySetup` makes
  the setup of a dataset being opened, chosen, received from the plotter, loaded as a starter or left after a removal:
  the dataset's defaults with every owned field kept; Start goes to 0; fs follows the data when it has one, N is the
  record. Where the visitor had their own fs or N, a chip says "fs from the file" or "N fitted to the record" with
  "Use 50 MHz", which commits the old value. Fields the visitor never touched still follow the data (a long file still
  gets Welch). A saved setup chosen explicitly restores all it holds and clears the chips.
- **E38.** `sanitizePreset` runs a stored entry through `sanitizeSetup` and the link's allow-lists, keeps only the
  fields the entry holds, and lists every unknown, reset or limited one in `dropped`; `loadSavedPresets` uses it for
  every entry (prototype keys stripped in the parse) and `saveUserPreset` writes the checked entries back without
  `dropped`. Loading one with dropped fields shows "Saved setup "x": window, n could not be used as stored and were
  reset or limited." at the top of the Setup panel with Dismiss.
- **D6.** `scale` is page state in `FftTool.tsx`, in the link and saved setups; PlotStage shows "Tone level / Power
  per bin" beside the Y unit (hidden for ASD and NSD) and passes `scale` and `words: t`, so the axis label is in
  Norwegian too.
- **E18.** `CoherentSetup.tsx` passes `bits: setup.bits` (memo deps and `optsKey`).
- Words: `fft.field.*`, `fft.chip.*`, `fft.preset.*`, `fft.plot.scale*` in `lib/ui/i18n/fftData.ts` (EN and NB;
  `fft.ts` is near 32 kB).

## Not done, for later

- No undo here: the page has no undo history yet (ux.md §3); "one undo entry" for a commit and for D18 waits for it.
- No f₀ hint field exists on the panel, so E39's f₀ check has nothing to show.
- E18's "none under the target" line in the Coherent panel when no setup reaches the bits-based leakage.
- `-3 dBFS` input (ux.md §2) is not taken: no field is in dB today.
- The perf harness's B-TYPE row is still `xfailOnly('P29')`: it needs a measurement written (P1's harness work).

## Checks

- FFT harness `npm run check`: PASS 311, FAIL 0, XFAIL 2 (step E2, E47), XPASS 0; SEC "hostile saved preset" now
  PASS (E38's expectation removed in check-misc.mjs).
- `npm run ui -- --area=today`: P29 ("50e6" into fs gives 50 MHz with one analysis), P30 (N retyped to 1024) and P22
  (a 1 M-sample WAV keeps Blackman-Harris) PASS with their finding ids removed; P8, P25, P39, P11 stay XFAIL (later
  steps). `--area=window,coherent,files`: every row PASS as before (34 + 4). The window and coherent areas typed with
  `fill()` and counted on a commit per keystroke; they now press Enter after it, as do `shots.mjs`, the perf
  harness's `setField` (a `focusout`) and the bench's `typeField`.
- Unit tests: `lib/fft/state/settings.test.ts` (5: the parser's 18 forms and 10 refusals; a hostile preset sanitised
  with its dropped fields; a clean one kept as it is; `loadSavedPresets` and `saveUserPreset` with a stub storage).
- Looked at: the Setup panel at 1440 px in English and Norwegian and at 390 px, with the fs chip after a WAV and N's
  message after "10".
  In Norwegian the "Koherent oppsett…" button runs past N's label in the side panel at 1440 px: P42's (A4b).
- `npm run verify` passes (831 unit tests, 0 fail; static export of 68 routes).
