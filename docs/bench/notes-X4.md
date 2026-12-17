# Instrument control: step X4, the page after the first real run (F2, F3, F6's page part, F5's mark, W4–W7)

The page's part of R1's findings and wishes ([notes-R1.md](notes-R1.md)), on the engine of steps X1 and X2
([notes-X1.md](notes-X1.md), [notes-X2.md](notes-X2.md)). No engine or worker code changed; one `lib/` file did
(`lib/bench/view/fronts.ts`: the link soft key's labels, with its unit test).

## What changed

- **Never Remote (F2, D57).** The display's status line (Screen look and every front of the Bench view) says
  **Local** while the tool reads (`data-link="local"`, green) and while its reading is paused (`paused`, amber, the
  front greyed as before), and **No link** (`none`, kept as the owner wants) when the link is down. `bench.look.remote`
  is gone. The front-panel button is **Pause reading** / **Resume reading** (NB "Sett lesingen på pause" /
  "Fortsett lesingen"), its help says the instrument stays in Local and its keys work either way; the soft key is
  **Pause Read** / **Resume Read**; the paused status is "Reading paused: the tool asks it nothing until you resume";
  the strip's answers, the busy line and `bench.deck.say.link` say pause and resume. The limits note no longer says an
  instrument stays in remote after a crash: "The tool only asks questions, which leave an instrument in Local with its
  keys working, so a crashed tab leaves nothing to undo at the instrument." (the how-to likewise).
- **Log is the meter's own (F3, D58).** The Log annunciator is lit from `MeterState.logging` (read every 2 s by X1)
  with "The meter is writing a log of its own." on hover; a supply's Log stays dark (its own logging is not read).
  The tool's logging keeps its outline, its pill and the file name.
- **HOLD (F6, page part).** While `MeterState.held` and the meter is read: the HOLD key of its front is lit, Hold is
  lit (amber, filled) on the display's status line, the reading stays with a "Hold" tag that takes no room, the state
  says **Held on the instrument** / **Holdt på instrumentet** with "No rows are written while it is held; they go on
  when the reading changes.", the logging pill says "Logging paused", and the card's Standard look has a "Held" tag
  before the reading. The card and the front take `data-held` and the amber band of a state that needs a look.
- **A mode told from the readback (F5's mark).** `modeInferred`: the display's badge has a dashed edge and reads
  "CV≈" (read out "CV (told from the readback)", the reason on hover: the display can hold nothing focusable); in the
  card's Standard look a ≈ button after the mode shows the reason on hover and on keyboard focus (`InferredMark`); the
  back's mode item says "CV, told from the readback".
- **Warnings that can be acknowledged (W4).** The mark on a card (left of Details) and now on a front (beside the
  model's name, W5) shows `diag.unseen`: the warnings since the visitor acknowledged, not missed + faults + losses that
  never cleared. Its label is "3 new warnings since you last acknowledged. Show the details." The new `Warnings` block
  heads a card's back and the Bench view's details: new and in-all counts, the counts per kind asked of the worker
  (`diagnostics({ key, limit: 0 })` whenever `diag.last` moves), and **Acknowledge**, which posts
  `ackDiagnostics(diag.last, key)`; the worker's next state takes the mark away until a new warning comes. Busy (the
  meter missing a question while its own log starts or stops) and HOLD are listed apart as "Not warnings", never in
  the mark. A frozen (stuck) port is a warning and shows as such. The single mode's tab mark (`tabn:`) follows the same
  count.
- **From a front to its details (W6).** In two and one per row every front's line has **Details**: it shows that
  instrument one at a time with its details open and the focus in them; the density buttons and **Fit the window**
  (offered as soon as the density differs from the window's) go back (no forced mode). One at a time keeps its own
  Details toggle; a front's warning mark opens the details in every density.
- **The supply's total power (W7).** The supply's display has "Total 64.2 mW" on its last line (the channels' V × I
  summed, as the HMC8042's own status line shows it), hidden while no output is live (so an off supply never shows
  0 W). In the card's Screen look and on every supply front.
- **Link messages (X2).** The status word once, the reason in the site's words after it (`bench.reason.*`) on a card;
  on a front the state above says the status word and the display carries the reason across it (the plate, which no
  longer repeats the status word; a front that is disconnected has no plate, its display says "No link"). The raw text
  (`InstrumentView.raw`, e.g. Chrome's "An unknown system error has occurred.") is only in the details, as the new
  item **Last text from the link**.

## Decisions

- **The checks fake the worker's messages, not the simulator.** The simulator (X1, X2) can hold a meter, mute an
  instrument and pull a cable, but it runs inside the worker and the page has no way to tell it to; the browser check
  installs `hook.mjs` before the page's scripts and makes the worker's state say held, own log, inferred, lost and new
  warnings, then delivers the last state again (as the worker does on a change). The acknowledge round trip is real:
  the page posts `ackDiagnostics`, the worker answers with a new state, and the hook computes `unseen` from the
  acknowledgements the page posted. A harness-only way to drive the simulator from the page would test the engine and
  the page together (for X5 or later; it needs a worker command).
- **The plate says why, the state says what.** Before, a lost front said "Lost…" in the state and again on its
  display; now each says one thing.
- **Details from a front changes the density** (to one at a time), visibly and with the way back offered, rather
  than opening a panel inside a two-per-row grid that would make one row taller than the other.
- New words are in `lib/ui/i18n/benchWarn.ts` (EN and NB), registered with the others.

## Checks

- Browser, static export on 3061 (`npm run build:export`, a plain static server), headless Edge: **107 passed, 0 failed** (97 before), one full run on the export built after the last code change; `--deck` alone (a1, a2, d, r and x checks) passed 40 of 40 before the last two style changes (Acknowledge 44 px on a phone, the not-warnings on one line).
  New: x1–x10 in `check-x4.mjs` (called by `check-deck.mjs` between d10 and d8, so `--deck` runs them too) and
  `hook.mjs` (the message filter, also used by v6 now). Changed to the new words or behaviour: v6 (the mark is new
  warnings), e1, e2, u2, l3 (both meters say Local, the paused one `paused`), n5, k1, d4, d5, r6, r12.
- `npm run typecheck`, `npm run check:repo` (EN/NB parity among them) and the bench unit tests on Node 26 and Node
  22.24.0: all pass (134 bench tests on 26.8.1 and on 22.24.0; check:repo 9 of 9). `npm run verify` was not run whole.

## Left for X5

- The diagnostics view and Copy debug: `Warnings.tsx` has `data-hook="diagnostics"` where its button goes; the counts
  per kind are already fetched there. Entry messages are English (translate by `kind` if wanted).
- The page's "Missed" item counts the session's timeouts, the warnings count the drivers' `missed` entries (X2 says
  why they differ); the diagnostics view should say which is which.
- A way for the browser check to drive the simulator (hold, mute, pull) through the worker, instead of faking its
  messages.
- `bench.note.real` still says the tool has not been run on the real instruments; R1 has run (the coordinator's call
  when to change it, with D59's rerun).
