# Step C8: the docs of the combined UI

Plan: [ui-combine.md](ui-combine.md). Done on `bench-ui-c7` after the combined UI was merged into `main` as `88fbea22`
(2026-12-17, with the debug log).

## What changed

- **Module map** ([modules-redesign.md](modules-redesign.md)): its head says what the page is (Fable's frame with the
  parts of the other designs, Remove, the card experiments, the top bar of C7d) and where it was merged; the route's row
  (ToolHeader's exported controls), the trend core's length and Settings' trend length were brought up to date. The
  rest already matched the code. 21 kB.
- **For visitors** ([howto.md](howto.md)): "Finding your way" describes the top bar (theme, EN/NB, search, share, the
  site's gear), the rail (views, the list of instruments with its menu, folding) and the run bar; new sections
  "Removing an instrument" (Remove, the port's permission, Settings' Hidden instruments) and "Trying other cards"
  (`?cards=trends`, `?cards=sizes`, trend lengths); "Reconnect after a reload" under Connecting and a pointer to the
  debug log's guide.
- **Plan**: [plan.md](plan.md) was 40.6 kB, so its status table moved to [status.md](status.md) (with B1b and B2 now
  in `main`, rows for the debug log and the combined UI, and "Where things stood (2026-12-14)" as written then);
  plan.md keeps a short status table with the combined UI's row and what is open, and the meters' safety rule. 35.9 kB.
- **Harness tables**: `checks.md` and `checks-2.md` name the redesigned page (inspector, rail, run bar, views) and
  mark the checks whose behaviour changed; the new `checks-3.md` holds rm1–rm8, cx1–cx12 and g1–g12; the README's
  stale note is gone and its `--c7` and `--og` lines are current.
- **OG image**: `writeOg` presses meter 1's Details and waits for its inspector with the cards two and two beside it,
  so the picture is filled: the rail, the run bar logging, four Screen-look cards and the inspector's counters.
- **BL551**: the `--serial` check w8's 3 s gap floor, met at about 3.0 s.

## Checks

`npm run check:repo` (9 checks) and `npm run typecheck` pass; `node --check` on check.mjs; every relative link in the
docs touched resolves. `npm run build:export` (71 routes), then `check.mjs --og` once against the export served on
3066: og passes, 1200 × 630. No other browser run, by the brief.

## Left

C7e (drag the cards and the bench view's fronts into place; two orders) and the owner's pick among the card
experiments.
