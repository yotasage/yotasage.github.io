# X2b-2 notes: the shortcut sheet and the palette

Step X2b-2 of the FFT & Spectrum Analyzer (ux.md §8, research [notes-X2-research.md](notes-X2-research.md) §1.2, §2.3,
§6, §7). Both are made from the one key table (lib/fft/keys.ts, keySheet.ts; [notes-X2a.md](notes-X2a.md) §1).

## 1. The sheet (components/Fft/KeySheet.tsx, styles/FftKeySheet.module.css)

- A chunk of its own (lazy.tsx `KeySheet`), mounted by FftShell while open. FftShell holds the state and registers
  `help.shortcuts` (`?`) with `useKeyActions` on the first load, so `?` answers before the chunk is there.
- `KEY_GROUPS` with `rowsOf(group)`: 44 rows in 8 groups (30 key rows, 14 listed only, the mouse among them), each
  `data-key-id`, `keyLabel` words (EN, NB through lib/ui/i18nRegister/fftKeys) and `keyText(key, mac)` per key.
- The plotter's ShortcutsModal look written from the studio tokens (its Plotter.module.css is 28 kB and not loaded
  here): centred dialog, two columns, one from 960 px down; at 390 px it is inside the screen and its body scrolls.
  The FFT's own useDialogFocus: focus in, Tab wraps, Escape, the close button or a press outside close it and the
  focus goes back. `?` inside it does nothing (the guard's OWN_KEYS: a dialog).
- The button `fft-open-shortcuts` (the plotter's IconHelpCircle, tooltip "Keyboard shortcuts (?)", `aria-keyshortcuts`
  from `keyAttrs`): at the toolbar row's end after Undo and Redo, as the plotter's. **The row had 32 px to spare at
  1280 px**, so the button wrapped the Spectrum toolbar to two rows (area `dock`); Undo, Redo and the button are now one
  `.endGroup` 1 px apart (the plotter's end group's gap) and the button is 26 px (`.helpBtn`): 11 px to spare in
  English, 16 in Norwegian. On a phone the same button is last in More's panel (PhoneTopBar's `help`), so area
  `phone`'s inventory reaches it.

## 2. The palette (components/Fft/fftCommands.ts)

- FftTool calls `usePageCommands(() => fftCommands()?.fftCommandGroup({...}))`; lazy.tsx `preloadFftCommands` fetches
  the builder when the page is idle; until then the getter gives null and the palette shows no FFT group (it re-reads
  on every query, so a late load still shows).
- Group label `fft.title` ("FFT & Spectrum Analyzer"). Rows: every `paletteRows()` row (the 30 key rows; Space, Mod+V,
  Esc and Mod+K are left out) with `keyHint` as its keys, running `runKey(id)` (useFftKeys.ts: the router's registered
  action with an empty KeyboardEvent), so a row does exactly what its key does. Not while the Theory shows (the keys
  are off there); the plot's rows not under the meter view.
- Then: Start screen, Open the example: … (six, `onStartExample`), Show the Theory / Show the Analyzer (`onTab`), and
  with a result Copy settings link (`onCopySettingsLink`), Customize headline… (clicks the strip's own button, as its
  panel anchors there; only while that button is shown) and on the Spectrum the other Y units, the other scale (not for
  NSD/ASD) and the other X-axis (a `plot` action each, as slots.tsx's `set`). Plot themes were left out (not asked).
- **B-JS:** the builder and the sheet import no module of components/Fft: everything they run or need comes in
  `FftCommandPage` (`run`, `yUnits`) or as a prop (`mac`). With fftCommands importing PlotToolbar and useFftKeys,
  Turbopack split the page's first load into one more chunk and B-JS grew 2.0 kB; without, 1.1 kB.

## 3. Counts

- Area `keys`: 7 new checks (sheet rows, words and keys against the sources; Escape and close give the focus back and
  the button's tooltip and keys; NB; 390 px; Escape at 390; the palette's group with every key row and the page's
  commands; Fit, view 3 and Undo from the palette equal R, 3 and Ctrl+Z). Area `a11y`: the extra axe state `key-sheet`.
- npm test 1182 pass, 0 fail; FFT check 488 PASS, 0 FAIL, 1 XFAIL; the whole `npm run ui` 592 PASS, 0 FAIL (584 before);
  `npm run verify` passes; B-JS 246.453 kB before, **247.586 kB** after (perf 247.6, budget 251.475). Three area runs:
  the second found the toolbar's second row at 1280 px (`dock`) and the button missing on a phone (`phone`).

## 4. What X2c and X2d need from the palette

- Add commands at the end of `fftCommandGroup` (fftCommands.ts), with what they run passed in `FftCommandPage` from
  FftTool (never an import of a components/Fft module: see §2's B-JS note). Words in lib/ui/i18n/fftKeys.ts /
  fftKeysNb.ts (`fft.keys.cmd.*`), registered with the chunk.
- X2c: the link's commands (e.g. "Open the linked file…" while a link waits) next to Copy settings link.
- X2d: for each automatic choice "Keep …" or "Back to Auto" (autoChoices.ts `keepAction`/`autoAction`, dispatched
  through a `dispatch` passed in `FftCommandPage`; `c.store` is there already).
