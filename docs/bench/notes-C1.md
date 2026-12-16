# Step C1: the frame (rail, top bar, search)

Plan: [ui-combine.md](ui-combine.md). Module map: [modules-redesign.md](modules-redesign.md) ("The frame", "Styles").

## What changed

- **The rail** (`components/Bench/frame/Rail.tsx`, `styles/BenchRail.module.css`), ported from Gemini's variant B
  into Fable's tokens and icons: the five views as tabs (the tablist moved here from the top bar with every hook:
  `role="tablist"`, `#bench-tab-<id>`, `data-tab`, `data-act="diagnostics"`/`"settings"`, `data-unseen` and the
  count, the Files dot; arrow keys up/down as well as left/right, Home, End), under them "Bench roster" (each
  instrument's state mark as on the fronts, its nickname or model, serial and state word; green ring and green word
  while it logs; a press opens its inspector in the Instruments view, `aria-current` on the open one), and theme and
  language at its foot with the fold button (`data-act="rail-fold"`).
- **Folding** as Gemini's: 200 px open, 60 px of icons. `data-rail="auto"` folds at ≤ 1366 px by a media query (no
  flash before hydration); the button stores `open`/`folded` in `localStorage` `bench.rail`, and choosing what the
  window would choose goes back to `auto` (no forced mode). The folded look is one container query on the rail's
  width. No width transition: it moved the cards under the harness's clicks (and would under a visitor's).
- **The top bar** (`AppBar.tsx`) keeps home, mark, name, Read-only, search, share, settings; the tabs, theme and
  language left it. The search button is outlined as Opus's (`.search`: line-strong border, surface, its keys on a
  well). On a phone the top bar is as Fable's (theme and language were hidden there before too).
- **Layout** (`BenchTool.tsx`, `BenchFrame.module.css`): `.shell` is the bar over `.body`; `.body` is the rail and
  `.main` (run bar, messages, view). `toInstrument(key)` opens an inspector from the roster. On a phone the rail is
  `display: contents`, only its tablist stays, fixed at the bottom as Fable's views' bar; `.body`/`.main` are flex
  columns. Words: `bench.rail.*` in `lib/ui/i18n/benchFrame.ts` (English, Bokmål). Icon `rail` added.

## Measured (Node 22, dev server on 3061, `#sim`)

- 1366×768: rail 60 px, four cards in a row, 310 px each, the Screen look's reading **40.1 px** (not 42: see below);
  footer in sight at 718–767, document 1366×768 (nothing scrolls). 1920×1080: rail 200 px, cards 413 px, 54.7 px.
  390×844: no rail, the views' bar at 788–844, document 390 px wide.
- At 1280 px (the harness's width) four cards no longer fit at `CARD_MIN` 300 px (room 1188 px of 1236 needed):
  they are two and two. Four in a row needs a window of at least 1328 px.

## Harness

- `check.mjs`: **160 of 160** (Fable's base 158 of 160; its two failures do not come back here). `--serial`: **14 of 14**.
  `--deck` alone 55 of 55, `--m2` alone 11 of 11. u1 now passes only because at 1280 px the cards are two and two
  (79 px digits): it no longer measures four in a row.
- Changed (rows in `scripts/harness/bench/ui/notes-redesign.md`): **v2** asserted the card is never shorter after Details; with the rail the cards are two and two at
  1280 px before the inspector opens, so it now asserts the card beside the inspector keeps its least width (300 px).
  **t8** closes the run's Stop time panel by its own button before pressing meter 2's Details: with the run bar 60 px
  further right the open panel lay over that button. Nothing else needed changing: `TAB(id)`, `[role="tablist"]`
  (the rail's is the first in the document), `THEME_GROUP` and `LANGUAGE` (the flag `img` is kept, hidden) find the
  rail's controls.
- typecheck and check:repo pass; the bench unit tests (34 files) pass 233 of 233 on Node 22.24.0; build:export writes
  and verifies 71 HTML routes.

## For later steps

- **42 px at 1366 (C5), the owner's answer 2 is not met yet:** with the folded rail the cards are 310 px and the Screen look's reading 40.1 px
  (`min(16.2cqw, 94cqw / --rc)` in `BenchLooks.module.css`). The frame cannot give the 13 px more a card needs
  (rail fixed at 60 px, stage padding 16 px, gaps 12 px); C5 should size the reading (or the card's padding), and move u1 to 1366 px with four in a row.
- C2 puts Gemini's run bar in `.main`'s first row (where `SessionBar` is now); the rail needs nothing from it. The
  Diagnostics badge on the rail is the tab's `tabCount` (amber pill; Opus-style tinted rows are C2's).
- C6 (Remove) can add a menu to the roster's items (`button[data-roster]`).
- The OG image (`check.mjs --og`, C5) will show the rail.
