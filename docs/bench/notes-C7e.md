# Step C7e: drag to reorder, and BL550 (done 2026-12-17)

Built on branch `bench-ui-c7` in `C:\repos\yotasage-bench-ui`, on top of 487b4f25. The owner stopped for the night
during browser run 2; a second step agent finished the step from this note while the owner slept (its choices below,
"Run 2 and the fix").

## What is written

- **Two orders** (the owner's answer): `lib/bench/view/order.ts` with `order.test.ts`; the settings' `cardOrder` and
  `frontOrder` (older settings load). `BenchTool` sorts the cards by `cardOrder` and hands that order to the rail's
  roster, and the fronts by `frontOrder`. New instruments go last; a hidden one keeps its place; Forget completely
  drops its key.
- **Moving:** `components/Bench/reorder.ts`: drag from the head (a 400 ms long press on touch), the others slide
  (FLIP, none under reduced motion), Escape puts it back, the area scrolls near its edge, an aria-live line ("… moved
  to place N of M"); Alt+arrow keys on a focused item; Move earlier / Move later in the card's ⋯ menu, two arrow
  buttons on a front (`OrderButtons.tsx`).
- **BL550:** `ActionSlot.tsx` on cards and fronts: Pause/Resume and Disconnect/Connect each share one slot at the
  row's right end, the same width in both states; all four fold to icons on narrow cards.
- Words (EN/NB), modules-redesign.md, the harness README, checks-3.md, howto.md, BL550 marked done, the C7e row in
  ui-combine.md.

## Run 2 and the fix

Run 2 (`check.mjs http://127.0.0.1:3066 --deck --m6b --c7e --g3`, static export) passed 86 of 89: dr11–dr13 failed.
Each slot kept its width, but the boxes moved, for three reasons, all flaws of the page, not of the check (the owner
asked that the mouse need not move between the two buttons of a pair):

- **The link's words pushed the row down.** Paused or disconnected, a card shows its link's words ("Reading paused:
  the tool asks it nothing until you resume", "Disconnected. Connect brings it back.") as a box in the status line
  above the actions, so the row moved down by the box: 44.4 px on a card of 308 px (three lines), 27.6 px at 446 px.
  Now the status line keeps only "Not logging"/"Logging" and the file, always one line, and the link's words (the same
  `role="status"` paragraph, still read out, still a box only while they need a look) stand **under** the action row.
  The row also lost `margin-top: auto`, which held it to the card's foot: with it, a card shorter than its row's
  tallest would have moved its row up when its own words appeared under it. A row of cards with the same content
  still has its action rows in line; a card with more pins has its row lower, and the spare room is at the foot.
- **The labelled row did not fit at 400–519 px** (two cards in a row at 1000 px: a card of 446 px): Start logging,
  its size an hour (≈ 75 px), Pause reading and Disconnect stuck out 28.5 px past the card's edge (53.8 px in Bokmål),
  so the slots sat 28.5 px further right than on a disconnected card, whose row has no Start. Between the folded icons
  (under 400 px) and the long size line (520 px up), a card now leaves out Start's size an hour (the session bar still
  says the size of them all). Measured in English and Bokmål, idle and logging, at 390–1366 px: nothing sticks out.
- **The Compact ⋯ menu** stays open on a press (checked: after Pause reading the menu is still open with Resume reading
  in its place), so its rows must keep their places too: a menu that closed on a press could reorder its rows, this one
  cannot. Disconnected, the menu lost Start and Pause and gained a second Remove…, and Connect jumped from 94 px to
  36 px. Now its first three rows are always Start (Stop while logging; dimmed when it cannot log; its size at the right
  end of its own row instead of a row of its own), Pause or Resume (a dimmed Pause reading when not connected), and
  Disconnect or Connect; Remove… is only the menu's own, at its foot. No new words.

dr12 now also checks that nothing of the action row sticks out of the card. Light and dark themes use the same
variables as before (the box's warn and bad backgrounds are unchanged).

## Checks

- Typecheck and check:repo pass. Bench unit tests on Node 22: 268 of 268 in the 39 test files of `lib/bench`
  (`run-unit-tests.mjs` takes file paths, not a folder; the 276 of run 1 was counted over another set of files).
- Browser run 1 (`--c7e`, static export): dr1–dr3 passed (drag screenshots right); dr4–dr6 failed on flaws of the
  new check script, since fixed in `scripts/harness/bench/ui/check-c7e.mjs`.
- Browser run 2 (`--deck --m6b --c7e --g3`): 86 of 89, dr11–dr13 failed (above).
- After the fix, run 3 (`--c7e`): 17 of 17 (dr1–dr14). Run 4 (`--deck --m6b --c7e --g3`, with dr12's new edge check): 89 of 89.
- check-late and check-looks run only in the full pass, skipped by the owner's narrow-checks rule.

## After C7e (waiting for the owner's "continue"; the coordinator handles it)

- Merge `bench-ui` (now main at fbd7c972: BL547's try-count fix and retry schedule, PROTOCOL 9, `InstrumentView.nextTry`)
  into bench-ui-c7; unit tests and typecheck.
- Add BL552 (compress log and debug files: gzip, in batches?) and BL553 (log a row only on a new or different value)
  to docs/backlog/bench.md; next free then BL554.
- Then, on the owner's go: a Connect button on a lost or not-answering card and front, in ActionSlot's place, with
  "Next try 00:20" from `nextTry`, and howto.md; then C9 (BL548, the Files view's sort, filter and search).
- Browser runs are coordinated with the session working in C:\repos\yotasage-bench (no two harnesses at once).
