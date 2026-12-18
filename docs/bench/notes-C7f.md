# Step C7f: Connect on a lost card, and the next try (BL547's page part, done 2026-12-17)

Built on `bench-ui-c7` in `C:\repos\yotasage-bench-ui` from fe487729, while the owner slept (choices below, with reasons).

## What is built

- **Before:** lost and not answering were "live" states, so a card and a front showed **Disconnect** in the link slot
  and nothing to try again with; the next try (`InstrumentView.nextTry`, PROTOCOL 9) was not shown.
- **Now** (`lib/bench/view/linkSlot.ts`, tested; `components/Bench/LinkRetry.tsx`): lost or not answering, the link
  slot holds **Connect** (`client.connect(key)`, which in the worker sets the port's tries back and opens it at once)
  and **Disconnect** stands in the read slot, Pause reading's place. Under the row, **Next try 00:20** counts down each
  second (hh:mm:ss past an hour; "Neste forsøk"); on a front it is on the display's plate, under the reason.
- **One press at a time:** `useConnect` ignores a press until the last is answered; Connect is disabled with
  `aria-busy` and "Trying to connect…" shown while the own press runs, or while its port is being tried (lost or not
  answering, no `nextTry`, and a `connecting` wait in the snapshot).
- Compact ⋯ menu: still three rows (Start; Disconnect where Pause reading was; Connect).
- `FrontActions.tsx`: a front's action row, moved out of `FrontPanel.tsx` (38.6 → 36.0 kB).
- At a phone's width a front's link words (the amber band) now stand **under** its actions, as a card's do since C7e,
  and the band grows with wrapped words (before, its second line was cut off at 26 px).

## Choices

- **Disconnect kept while lost**, in the read slot: it ends the log and stops the tries (they never give up while the
  port is there), which only Disconnect does. In Pause's place, whose slot now also holds Disconnect's words (as wide
  either way), the row keeps all its boxes when the link ends or comes back, at every width (the front's wraps at
  390 px; checked).
- **"Being tried" from the snapshot:** the page cannot tell which port a `connecting` wait is about (its key is null);
  "no `nextTry` while any port is tried" is close enough: Connect waits a few seconds at most, and a press then would
  find its port busy and say "did not answer".
- **Countdown not a live region:** read out every second otherwise; the status paragraph beside it still says the
  state.
- **The browser check fakes the state:** the simulated bench cannot lose a link on the page's command, so meter 2 is
  made not answering in the worker's messages (`hook.mjs`, as x8 does); the worker's side (tries set back, `connect`
  trying at once, the spacing) is `reconnect.test.ts`'s. No worker change; no protocol change.

## Checks (Node 22.24.0)

- Typecheck (cache removed) and check:repo pass. Bench unit tests: 276 of 276 (270 + `linkSlot.test.ts`'s 6).
- Static export (71 routes) on 3066: `--c7f` 11 of 11 (rc1–rc8); `--c7e --c7f` 25 of 25; `--deck --c7e --c7f --g3`:
  89 of 89 (rc1–rc8, dr1–dr14, g1–g12 among them).
- Screenshots looked at (≤ 1000 px): the lost card at 1366 px, a phone card light and dark, the front at 390 px.
