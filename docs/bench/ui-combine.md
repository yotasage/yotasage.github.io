# Instrument control: the combined UI (branch `bench-ui`)

The owner compared three redesigns of the page (2026-12-16) and asked for one design combined from their parts. The
branch starts from Fable's (`ui-fable`, 10 commits) with `bench` merged in. Module map of Fable's frame:
[modules-redesign.md](modules-redesign.md). **Merged into `main` as `88fbea22` on 2026-12-17** (with the debug log, G1–G3);
C8 was done after it on `bench-ui-c7`.

## The three designs (read-only; never stop their dev servers 3071–3073)

| Name | Repo (a local clone, branch) | Its own words |
| --- | --- | --- |
| Fable | `C:\Users\jonathse\Downloads\UI\Fable 5.5\repo` (`ui-fable`) = this branch's base | `..\DESIGN.md`, `..\REPORT.md`, `..\shots\` |
| Gemini | `C:\Users\jonathse\Downloads\UI\Gemini 4 Neon\repo` (`ui-gemini`); three variants by `?design=a\|b\|c`; tokens in `styles/BenchTokens.module.css` | same |
| Opus | `C:\Users\jonathse\Downloads\UI\Opus 5.5\repo` (`ui-opus`) | same |

Read a designer's file with `git -C "<repo>" show ui-<name>:<path>` or from its working tree. **Port, don't paste:**
restyle every part taken from Gemini or Opus into Fable's `--bn-*` tokens (`styles/BenchFrame.module.css`) and visual
language, so the page reads as one design. Keep Fable's harness ids and `data-*` hooks where a part is replaced.

## The owner's picks

- **Layout ("Try"):** Fable's top bar across the top with the views moved out of it; Gemini variant B's rail at the
  left (the five views, under them the live list of instruments with their state, "Bench roster"; theme and language
  at its foot; it folds to a 60 px icon rail at 1366 px); Gemini's run bar along the top of the main area; the view
  under it. The phone keeps Fable's views bar at the bottom.
- **Top bar:** Fable's, with the search button (magnifier and "Ctrl K") styled as Opus's (`components/Bench/AppBar.tsx`,
  `styles/BenchShell.module.css` in Opus's repo): "the outline is the cause of that".
- **Run bar:** Gemini's (`SessionBar.tsx`, `styles/BenchRun.module.css`, class `runBar`), with Fable's count "4 of 4
  connected".
- **Diagnostics:** Fable's view, with warnings shown as Opus does unless Fable already does it: a "N new warnings" chip
  in the run bar, a count badge on the Diagnostics tab, new rows tinted and marked "new" (Opus:
  `shots/lost-diagnostics-1366-light.png`, `SessionBar.tsx`, `DiagnosticsDialog.tsx`, `BenchDiag.module.css`; Fable:
  `shots/console-states-held-lost-warnings-paused-*.png`).
- **Settings:** Fable's.
- **Instruments:** Fable's bench view, cards in the Screen look, the Standard look for the HMC8012; the Standard look
  for the HMC8042 with the channels as rows (CH1 above CH2, volts and amps side by side, as in the Screen look).
- **Files:** Gemini's (`FilesList.tsx`, `BenchViews.module.css`, with FolderBar, CombineFiles and the meter-files list).
- **Clocks:** Opus's (`Clocks.tsx`, `BenchViews.module.css`): offsets in large figures on a scale centred on this
  computer's time.

## The owner's answers to the designers' questions

1. No "Show details on all cards": one inspector at a time.
2. Four cards in a row even at 1366 px (42 px digits); the harness's u1 asks 42 px, not 44.
3. The readings do not grow to fill tall windows (for now).
4. At 1366×768 with the inspector open, the cards go two and two and the card area scrolls (Fable's way); the
   inspector may lie over the cards only if it hides no instrument.
5. A card is led by its nickname when it has one.
6. Footer: Fable's way (the site's footer in sight at the window's bottom, the frame takes the rest).
7. Fine: the READ-ONLY tag, Details on a front not switching to one at a time. Remake the OG image (`check.mjs --og`)
   and the harness README's tables.

## Steps

| Step | Scope | Status |
| --- | --- | --- |
| C1 | The frame: rail (views, roster, theme and language, 60 px fold), top bar without views, Opus's search button | Done ([notes-C1.md](notes-C1.md)) |
| C2 | Run bar (Gemini's, with "n of m connected") and the warnings (chip, tab badge, new rows) | Done ([notes-C2.md](notes-C2.md)) |
| C3 | Files view (Gemini's) | Done ([notes-C3.md](notes-C3.md)) |
| C4 | Clocks view (Opus's) | Done ([notes-C4.md](notes-C4.md)) |
| C5 | HMC8042 Standard look as rows; harness u1 at 42 px; OG image; harness README tables | Done, the README's tables in C8 ([notes-C5.md](notes-C5.md)) |
| C6a | Remove's engine: hide, show, forget completely, the port's `forget()`, `Snapshot.hidden` (lib/bench only) | Done ([notes-C6a.md](notes-C6a.md)) |
| C6b | Remove on the page (card menu, inspector, roster; the dialog's forget-the-port option) and the hidden list in Settings | Done ([notes-C6b.md](notes-C6b.md)) |
| C7a | Card experiments, part 1: the trend core, the switcher, options Fold and Flip (see "C7: the card experiments") | Done ([notes-C7a.md](notes-C7a.md)) |
| C7b | Card experiments, part 2: option Sizes (compact, standard, detailed), Fold and Flip as one option Trends (the owner's answer), a supply's volts in a lane of their own, harness checks and the cost of each option | Done ([notes-C7b.md](notes-C7b.md)) |
| C7c | How much a trend holds (the owner's request): 1, 5, 15, 30 or 60 minutes or a custom length up to 24 hours, the tool's in Settings and per instrument (inspector and the label's menu); compact growing rings, min–max per pixel column for long spans, Detailed's figures over the length | Done ([notes-C7c.md](notes-C7c.md)) |
| C7d | The top bar (the owner's answer): the site's theme switch and EN/NB button back in the top bar (ToolHeader's own, exported), the rail's foot only its fold button, the settings button the site's gear | Done ([notes-C7d.md](notes-C7d.md)) |
| C8 | Docs: module map, howto, plan status; the harness README's tables; the OG image with an open inspector; BL551 | Done ([notes-C8.md](notes-C8.md)). Left: C7e (drag to reorder, two orders) and the owner's pick among the card experiments |
| C7e | Arranging the instruments (the owner's answers of 2026-12-16 and 2026-12-17): the cards and the bench view's fronts moved by dragging (a long press by touch), with Alt+arrow keys and from a menu, two orders kept by instrument key, the roster following the cards; BL550: Connect and Disconnect, and Pause reading and Resume reading, in one place each | Done ([notes-C7e.md](notes-C7e.md)) |
| C7f | BL547's page part: Connect on a lost or not-answering card, front and Compact ⋯ menu, in BL550's link slot, with Disconnect in Pause reading's; "Next try 00:20" counting down from `nextTry`; one press at a time, the wait shown | Done ([notes-C7f.md](notes-C7f.md)) |
| C9 | BL548: the Files view sorts (the newest first by default; date and time, name, size, model or instrument, both ways; the sort kept in the settings), filters (kind, model or instrument, date and time) and searches, "3 of 12" in the list's head and Show all | Done ([notes-C9.md](notes-C9.md)) |

## C7: the card experiments (the owner's ideas, 2026-12-16)

The owner liked Opus's live trend line in its Standard card (Opus's repo: `components/Bench/trend.ts`, its use in
`InstrumentPanel.tsx`, `styles/BenchCard.module.css`: the last minute's readings), **but not there all the time**.
Their own ideas: an alternative view of the cards for meters and/or supplies that shows such plots; plots that can be
folded away on any card; a button that flips one instrument's card to a "page / side" that shows them. They also want
a compact card view and a view with more details and information, and worry about things growing too large: "We have
to experiment a bit more." So build the options side by side, easy to toggle (as Gemini's `?design=a|b|c` with a
floating switcher did), for the owner to judge in Chrome. Not a fixed requirement: nothing here is final.

- **Trend core** (shared by every option): the last minute's readings per instrument (a meter's reading; a supply's
  volts and amps per channel), drawn on a canvas from the live values on `LiveBus`/`LiveWriter`
  (`components/Bench/live.ts`), with **no React render per reading**; themed by the `--bn-*` tokens; stale, paused and
  lost drawn as Opus's does.
- **Option Fold:** every card (both looks) has a trend strip under its display that folds away; folded by default,
  per card, remembered.
- **Option Flip:** a button on the card turns its display to a second side that shows the trends (the card keeps its
  size), and back.
- **Option Sizes:** a card size beside Look in the Instruments bar: Compact (the reading and a small trend line, no
  display chrome; more cards in a row), Standard (as now), Detailed (the display, the trend and the last minute's
  figures: min, max, mean, rate).
- **The switcher:** `?cards=fold|flip|sizes` (none: the page as it is) and a small floating switcher in the corner that
  says it is an experiment; the choice kept in `sessionStorage`. The harness runs on the page without it.
- **Owner, 2026-12-16: both Fold and Flip.** They are not two options to choose between: every card gets the strip
  that folds away and the flip button at once. The switcher is As now, Trends (`?cards=trends`: Fold and Flip together;
  `?cards=fold` and `?cards=flip` are its old links) and Sizes (`?cards=sizes`: Trends and the size switch; Standard and
  Detailed keep Fold and Flip, Detailed with its strip always open, Compact its small line).
- **Owner, 2026-12-16: a supply's voltage must be plotted.** A low-resistance load can pull a CV output's voltage down,
  and that drop must show: volts and amperes each have a lane of their own, with a least span for the scale, in the
  strip and on the turned side (C7b; notes-C7b.md).
- **Owner, 2026-12-16: how much a trend holds.** 1, 5, 15, 30 or 60 minutes or a custom length (1 minute to 24
  hours), as a tool-wide setting (Settings' Display card) and per instrument (its inspector, and a menu on the trend's
  label); the label says which ("Last 15 min"). Built in C7c (notes-C7c.md).

## Rules for every step

- Only the page changes. `lib/bench` outside `view/` stays untouched (C6 may touch what Remove needs).
  `REAL_ACTIONS_ALLOWED` stays empty. Simulated instruments only; nothing is sent to a real instrument.
- Done means, on Node 22 (on this machine
  `"C:/Users/jonathse/AppData/Local/Author Software/nvm/installs/v22.24.0/node.exe"`; the default `node` is 26): `npm run typecheck`, `npm run check:repo`, the bench unit tests,
  `npm run build:export`, the full browser harness (`scripts/harness/bench/ui/check.mjs`) and its `--serial` run
  pass, with any failure explained.
- Each step leaves `docs/bench/notes-C<n>.md` (what changed, harness results, anything for later steps) and one
  commit on `bench-ui` (from C7 on, `bench-ui-c7` in the worktree `C:\repos\yotasage-bench-ui`, while another session tests on `bench-ui`) (CLAUDE.md's tagged format). No push, no merge.
