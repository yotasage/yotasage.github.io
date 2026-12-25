# Step C3: the Files view

Plan: [ui-combine.md](ui-combine.md). Module map: [modules-redesign.md](modules-redesign.md) ("The other views", "Styles").

## What changed

- **Arranged as Gemini's** (`components/Bench/FilesList.tsx`, `styles/BenchViews.module.css`), in Fable's tokens,
  icons and panels; Gemini's Files view is the same in its three variants (its shots `a-`, `b-`, `c-files-*`):
  - Under the view's bar (kept, as every view of the page has one: "Files" and "Kept in this browser…"), the copy to
    a folder (`FolderBar`, unchanged) is a card across the top. Its strip is drawn as the card (no well, no line).
  - At the left, "Log files" with the icon and the count of files. Two groups in one list that scrolls inside its
    panel: "This session" and "Recovered from earlier sessions", each with its count. The recovered group's
    explanation is text under its head, as Gemini's (it was only a tooltip).
  - Each file's line starts with its kind as a tag: Events, the model of a data file (then its serial), Combined
    file, the stick file's words. The tag *is* those words (small capitals, not upper case), so the line's text
    is the same as before and no model is said twice (Gemini's said it twice).
  - At the right, scrolling inside itself: Combine files (unchanged), "Analyse logs" (new card: the INL & DNL analyser
    and the plotter as two tiles; the links left the view's bar, where on a phone they ran off the screen), and
    "Files on a meter": a row per HMC8012 with its state's mark (as the rail's roster), its name and serial, and
    "Browse files" (`meter-files`, `data-key`, labelled "Browse the files on …") to its inspector.
- **Kept:** Download (with "Preparing…"), Save to the folder, Delete with its question in the row, the folder's line
  per file, the live sizes, Delete off while Combine files reads a file, the empty list's words, the Files dot in the
  rail, and every hook: `#bench-files` (`data-testid`, the skip link's target), `li` with the name first and the line
  second, the list's only `h3` before the recovered files, `bench-folder`, `bench-combine`, `data-act`s.
- **Words** (`lib/ui/i18n/benchFrame.ts`, English and Bokmål): `bench.files.list`, `analyse`, `analyseHelp`, `browse`,
  `browseOf`; `bench.files.openIn` is gone.
- **Widths:** below 1100 px one column that scrolls as a whole (as before); on a phone the view scrolls with the
  page, the tiles stack and the buttons are 44 px.

## Measured (dev server on 3061, `#sim`, a run, a reload while logging, a second run)

| Window | What | Document |
| --- | --- | --- |
| 1366×768 | folder card, list (8 files, two groups) and Combine files in sight; Analyse logs and the meters under it in the right column's own scroll | 1366×768, nothing scrolls |
| 1920×1080 | everything in sight | 1920×1080 |
| 390×844 | one column, the list then Combine files, Analyse logs, the meters | 390 px wide |

Looked at in light, dark and high contrast at 1366 and 1920, dark at 390.

## Checks (Node 22.24.0)

- `check.mjs`: **160 of 160**. `--serial`: **14 of 14**. No check needed changing (the hooks are where they were),
  so no rows in `scripts/harness/bench/ui/notes-redesign.md`.
- typecheck passes; check:repo passes (9 checks); bench unit tests 34 files, **233 of 233**; build:export verifies
  71 HTML routes.

## For the owner / later steps

- At 1366×768 the right column shows Combine files first; "Analyse logs" and "Files on a meter" are under it in the
  column's own scroll (Gemini's page scrolled as a whole instead).
- The view keeps Fable's bar with its title, which Gemini's view had not, so it reads as the other views do.
