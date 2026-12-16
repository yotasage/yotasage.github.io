# Instrument control: the combined UI (branch `bench-ui`)

The owner compared three redesigns of the page (2026-12-16) and asked for one design combined from their parts. The
branch starts from Fable's (`ui-fable`, 10 commits) with `bench` merged in. Module map of Fable's frame:
[modules-redesign.md](modules-redesign.md).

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
| C5 | HMC8042 Standard look as rows; harness u1 at 42 px; OG image; harness README tables | Done but the README's tables, left to C8 ([notes-C5.md](notes-C5.md)) |
| C6a | Remove's engine: hide, show, forget completely, the port's `forget()`, `Snapshot.hidden` (lib/bench only) | Done ([notes-C6a.md](notes-C6a.md)) |
| C6b | Remove on the page (card menu, inspector, roster; the dialog's forget-the-port option) and the hidden list in Settings | Done ([notes-C6b.md](notes-C6b.md)) |
| C7 | Experiments for the cards (live trend lines, compact and detailed views), toggled side by side | |
| C8 | Docs: module map, howto, plan status | |

## Rules for every step

- Only the page changes. `lib/bench` outside `view/` stays untouched (C6 may touch what Remove needs).
  `REAL_ACTIONS_ALLOWED` stays empty. Simulated instruments only; nothing is sent to a real instrument.
- Done means, on Node 22 (on this machine
  `"C:/Users/jonathse/AppData/Local/Author Software/nvm/installs/v22.24.0/node.exe"`; the default `node` is 26): `npm run typecheck`, `npm run check:repo`, the bench unit tests,
  `npm run build:export`, the full browser harness (`scripts/harness/bench/ui/check.mjs`) and its `--serial` run
  pass, with any failure explained.
- Each step leaves `docs/bench/notes-C<n>.md` (what changed, harness results, anything for later steps) and one
  commit on `bench-ui` (CLAUDE.md's tagged format). No push, no merge.
