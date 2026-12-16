# X1b-2: open files from anywhere (page)

Step X1b-2 of X1 ([notes-X1-research.md](notes-X1-research.md) §8, ux.md §6 and §8; after X1b-1a §5 and X1b-1b §5).
The plotter's window paste (components/Plotter/usePlotterData.ts) and its start screen's clipboard read are the prior
art; nothing in components/Plotter or lib/plotter changed.

## 1. What was made

- **components/Fft/useOpenAnywhere.ts** (new, 4.3 kB): window `dragover`, `dragleave` and `drop`, `paste`, and
  Ctrl+O (Cmd+O) on `document`, all through useFftOpen's `onUploadFiles` and `onPasteText`, so every way in waits,
  cancels, shows read problems and is remembered as a recent file with no more code.
  - **Drop:** only drags with files. A drop zone that took the event itself (Data & Setup's box calls
    `preventDefault`, the start screen's zone `stopPropagation`; React's root listener runs before the window's) is
    left alone, so nothing opens twice; elsewhere (the body, the plot, the panels) the drop's default is prevented
    (never the browser's navigation to the file) and the files open. Under the Theory tab (`keysOff()`) a drop is
    prevented and opens nothing.
  - **Overlay:** `fft-drop-all` in FftTool's `overlays` (fixed, full screen, `pointer-events: none`, `aria-hidden`,
    styles `.dropAll` in Fft.module.css, words `fft.shell.dropAll` "Drop to open" / "Slipp for å åpne"). Its `hidden`
    is set by the hook directly (no React render). Shown on a dragover outside a drop zone; hidden on a dragleave
    with no `relatedTarget` (leaving the window), on drop, over a drop zone, and 1 s after the last dragover (the
    spec's dragover comes every 350 ± 200 ms; some browsers send no dragleave on leaving the window).
  - **Paste:** a file (`clipboardData.files`) or text of three lines or more with a digit (the plotter's rule; a word
    is left alone), not when the target is a text field or contenteditable (fftStore's `isTextEntry` through
    `keysOff(el)`), inside a dialog or menu (`dialog`, `[role=dialog|alertdialog|menu|listbox]`), or under the Theory
    tab. Ctrl+V is the paste event itself; the clipboard is never read on a key press.
  - **Ctrl+O:** `preventDefault` always (the browser's own Open would leave the page), then clicks the page's hidden
    input `fft-open-file` (`OPEN_ACCEPT`, `multiple`, `hidden`) unless the target is a field, menu or dialog, the
    keys are away, or the key repeats. Shift and Alt combinations are left alone.
- **Paste data** on the start screen (StartScreen.tsx, lazy) reads the clipboard with `navigator.clipboard.readText`
  first (the plotter's start screen); data of two lines or more with a digit opens through the new prop `onText`
  (`onPasteText`). Not allowed, no API, or no data: today's text box in Data & Setup, with no browser error shown.
- **Words:** the start screen's drop line now says "or anywhere on the page"; its hint names the clipboard read, the
  text box fallback, Ctrl+O and Ctrl+V (EN and NB, in the start chunk).

## 2. B-JS and B-START

| | B-JS (gzip, 14 scripts) |
|---|---|
| Before (X1b-1b) | 250.0 kB |
| After | 250.7 kB (+0.7; 0.8 kB of room under 251.5, the 250.3 target missed by 0.4) |

The hook's listeners as one object added in a loop (the minified code is about 1.1 kB), the overlay and the hidden
input in FftTool, one first-load word (`fft.shell.dropAll`). The clipboard read is in the start chunk. Moving the
listeners off the first load is not possible: dragover, drop, paste and Ctrl+O need their `preventDefault` at once.
Reusing Data & Setup's input for Ctrl+O would save little and tie the key to a panel that a phone may not have shown.
B-START: median 581 ms, p95 594 ms (5 runs; one run had one 55 ms task).

## 3. The harness

`scripts/harness/fft/ui-start-open.mjs` (new, run by area `start` after ui-start.mjs's flows; ui-start.mjs stays
26 kB): 15 checks, listed in modules-harness-ui-2.md. Synthetic `DragEvent`s with a `DataTransfer` and
`ClipboardEvent`s with `clipboardData`; Ctrl+O by `page.keyboard.press` with `page.waitForEvent('filechooser')`;
Paste data with `context.grantPermissions(['clipboard-read', 'clipboard-write'])`, and without (headless Chromium
rejects `readText`), and with `navigator.clipboard` removed.

## 4. Numbers

- `npm run typecheck` clean; `npm test` 1154 pass, 0 fail (in `npm run verify`).
- FFT `npm run check` 487 PASS, 0 FAIL, 1 XFAIL (E2).
- `npm run verify` passed (typecheck, test, check:repo, build:export: 68 HTML routes).
- Area `start` while working: the first run had 3 FAIL: Ctrl+O in a field found no visible input to focus (the check
  now focuses Data & Setup's paste text box), and both "Paste data not allowed / API missing" rows, which passed on the
  rerun with no code change (the detail now names `start` and any alert text, for a next time). Rerun: 41 PASS, 0 FAIL.
- The whole `npm run ui` once at the end: 558 PASS, 0 FAIL (569 rows, 758 s). `onehome` and `a11y` ran in it; the
  overlay and input add no controls (`hidden`, the overlay `aria-hidden`).

## 5. For X1c and X2

- **X2:** Ctrl+O lives in useOpenAnywhere.ts's `onKey`; the key table moves it to lib/fft/keys.ts (the "theirs"
  rule there: fields, menus, dialogs, away). Ctrl+V needs no key entry (it is the paste event), only a line in the
  shortcut sheet.
- **X1c:** a drop, paste or Ctrl+O that fails shows today's read problem in Data & Setup, like the start screen's Open;
  the error card should show for them too (they all end in `readUnits` / `readPasted`). Pasted text that is not data
  (fewer than three lines, no digit) is left alone today; the raw-samples form need not take it.
- Left: the start screen's zone over the work keeps the page overlay up to 1 s after a drag moves onto it (its
  `stopPropagation` hides the dragover from the window); harmless, the zone shows its own state under it.
