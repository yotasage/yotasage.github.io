# X2d-2 notes: Auto marks in Setup, the phone's chip and the inventory

Step X2d-2 of the FFT plan ([notes-X2d-1.md](notes-X2d-1.md) §6; research [notes-X2-research.md](notes-X2-research.md)
§4, §6, §7). R7 and ux.md §1: what the tool picks on its own shows where the setting lives, with the reason and the
way back, and the phone gets the plot's chips folded into one.

## 1. The Setup marks (components/Fft/setup/AutoMark.tsx)

- Under the window (WindowSection), the estimator (EstimatorSection), fs and N (RecordSection, after the D18 "Use own"
  chips, which stay as they were): a line of the section's grid with the mark at its right end, as the D18 chips
  (styles/FftAuto.module.css `.markLine`, `.mark`). Not inside the label: NumField's label is a `<label>`, which may
  not hold a button, so the line under the field is the one place all four fields share.
- `markState(doc, meta, result, id)` (lib/fft/autoText.ts) says what it shows: "Auto" (`data-state` auto) while
  `autoChoices` lists the field's choice, "Own" (`data-state` own) while the visitor holds it and Back to Auto would
  change something (`autoDoc(doc, fields) !== doc`); no mark without a dataset.
- Its menu (`fft-auto-mark-menu`, the plotter's ClockChip menu look under the mark): for "Auto" the chips' head
  ("Window: Kaiser β 18.3, picked by Auto"), the reason and **Keep …** (keepAction); for "Own" the head "Window: your
  own choice", what Auto would pick ("Auto would pick One FFT of the record. The record has …"; for the window, whose
  pick needs an analysis, its own reason) and **… back to Auto** (autoAction). The items have the chips' test ids
  (`fft-auto-keep`, `fft-auto-back`) and words, and each is one undo entry with the chips' label. The focus stays on
  the mark (its word changes). While the window waits for its analysis there is nothing to keep: the popup is a
  dialog (head and reason) instead of an empty menu.
- Keys: the chips' (`menuKey` and `menuItems`, moved to lib/fft/autoText.ts: both chunks hold that module, so neither
  copies the other's component, which Turbopack did while AutoChips imported them from AutoMark.tsx).
- First load: the sections are in it, so the mark is a lazy part (`AutoMark` declared with next/dynamic in
  WindowSection.tsx, which the two other sections import; lazy.tsx was outside the step's files). The chunk holds
  AutoMark, autoChoices.ts, autoText.ts and the words; Turbopack copies those modules into each chunk that uses them
  (the chips', the marks', the palette's), as it did in X2d-1.

## 2. The phone (components/Fft/AutoChips.tsx)

- The CSS that hid the chips on `[data-mode='phone']` went. AutoChips draws its row and one `fft-auto-phone` chip
  "Auto · n"; FftAuto.module.css shows the row on wider layouts and the one chip on a phone. Its menu
  (`fft-auto-menu` `data-id` all) lists every choice as the chips themselves (`fft-auto-chip-<id>`, name and value,
  the chip's tooltip), each opening that choice's menu (`menuOf`, unchanged: reason, Keep, Back to Auto, Show in
  Setup). The targets are 40 px through the shell's phone rule; the menu is at most the plot's width less 12 px.
- Escape gives the focus to the chip shown (a desktop chip, "+n" or the phone's chip; a chip hidden by CSS or inside
  the menu is skipped); after Keep it goes to the next chip shown, else the plot. The lift over the band chips is
  measured from the phone's chip when the row is hidden.

## 3. Harness

- Area `auto`: 20 → 40 checks. `marks` (the example at 1440 px): each of the four marks with its reason and Keep, axe
  with the window mark's menu open, Keep ("Own", one entry, the focus on the mark, the Results and the strip
  unchanged), Back to Auto from "Own" (one entry), one Ctrl+Z each; then `phoneChip` at 390 px in English with Keep
  from it; `norwegian` does the phone in Norwegian and dark with axe on the open menu (it said "no chip" before).
- `ui-onehome.mjs` `autoPointers` (D35): two rows, the chips in Plot only and each mark in its section; Keep in Plot
  and Setup: estimator, Back to Auto in Setup: window, Show in Setup in Plot. The chips and marks are pointers (left
  out of the duplicate count); the menus' items are not put into the walk's inventory, so the a11y keyboard walk and
  the phone's reach do not ask for them.
- `ui-phone.mjs`: the exclusion of `fft-auto-chip-*` and `fft-auto-more` went; `reach` opens the "Auto · n" chip and a
  choice in its list, where the 1440 inventory's chips are found by their test ids.
- `shots-states.mjs`: `auto-menu` (the window chip's menu; on a phone through the one chip) and `link-card` (`bare`:
  a hand-made link, ui-link.mjs `handLink()`, opened after about:blank: the start screen's link card). The a11y
  matrix scans both with the rest (no list changed).

## 4. Counts

- npm test 1193 pass, 0 fail (1192 before, + autoText.test.ts's mark test) on a quiet machine; later, with the CPU at
  87-99 % from other sessions, only the plotter worker's timing tests failed (`npm run verify` stopped there;
  `check:repo` 9 checks and `build:export` 68 routes pass alone).
- FFT `npm run check` 488 PASS, 0 FAIL, 1 XFAIL.
- Area `auto` 40 checks (20 before). The area runs found the phone's chip shown at 1440 px too (the plotter's `.chip`
  sets `display: inline-flex` and its sheet loaded after FftAuto's): the rules are now under `.place`, and the
  example's first check wants no "Auto · n" chip above the phone layout.
- The whole `npm run ui`: 659 PASS, 1 FAIL (notes' "reload: the four notes come back where they were", under load;
  area notes alone 59 PASS, 0 FAIL); onehome's two pointer rows, the phone's inventory (194 controls reached, the
  chips through the one chip), axe `auto-menu` and `link-card` (10 scans each) pass.
- B-JS 250.4 kB gzip of 251.475 (unchanged to the tenth: the lazy `AutoMark` declaration and four uses); AutoMark,
  markState and the new words are only in lazy chunks (none of `.next/server/pages/fft/main.html`'s 15 scripts holds
  `fft-auto-mark`, `wouldPick` or `fft-auto-phone`).
- `npm run shots -- --step=X2d-2`: 160 of 160 shots (16 states); looked at `auto-menu` at 1440 and 390, `link-card` at
  1440 and the fs mark in `noncoherent-auto` at 1440.

## 5. Decisions taken and left

- The mark sits on a line under its field, not beside the control: the same place for the two lists and the two
  number fields, and the place the D18 chips already use. A field held by the visitor shows "Own" with Back to Auto,
  so a way back is in Setup for the estimator, fs and N too (the estimator's list has no Auto entry).
- `fft-auto-more` cannot show today (at most three chips); on a phone it would fold into the one chip's list too.
- scripts/harness/fft/ui.mjs's area list described area `auto` as X2d-1 left it ("none at 390 px"); the coordinator
  brought it up to date after the step.

## 6. Coordinator's check (after 2ffa8aa8)

- npm test 1193 pass; FFT check 488 PASS, 0 FAIL, 1 XFAIL; areas notes, auto and phone: notes and auto pass (notes'
  reload failure in the step's whole run was load), **phone failed in three runs of four, also at 4 % CPU**: the
  reach walk's press on the Window field (Data & Setup, 390 px) left its list closed. The Setup marks moved the field
  below the sheet's fold, Playwright scrolled the sheet before the press, and PlSelect closes on any scroll, so the
  scroll's event arriving after the press closed the list it had just opened. ui-phone.mjs now scrolls the field into
  view and waits 250 ms before the press: phone 17 PASS, 0 FAIL in three runs (two at 100 % CPU). A visitor's tap
  comes after the sheet stops moving; the page is unchanged.
