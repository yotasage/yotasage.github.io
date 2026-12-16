# Instrument control: step X9 (review 4's findings 1–3, w8, backlog), 2026-12-16

Fixes what [review-4.md](review-4.md) found in B1b and B2 before the owner looks at a merge. Nothing was sent to a
real instrument: the unit tests use the simulators, the browser harness the in-page simulators and the fake Web
Serial.

## Finding 1: the lock on the real instruments (D81, proposed for the owner to confirm)

- `lib/bench/scpi/policy.ts`: `REAL_ACTIONS_ALLOWED: readonly ActionName[] = []`, `NOT_TRIED` ("Not tried on the
  real instruments yet: this waits for the owner's first test."), `realRefusal(name, simulated, allowed)`.
- The worker refuses, before anything is sent, on every instrument or port that is not simulated
  (`PortHandle.simulated`, `Inst.simulated`: only the in-page simulators of `#sim` are; the rig's "test" ports and the
  harness's fake Web Serial are real links): Set clocks (`worker/clocks.ts`: a `refused` result per instrument with
  its `clock-set` line; an unticked supply still gets nothing at all), List and Read of the files on the meter
  (`worker/stick.ts`), and Stop the stream (`worker/stream.ts`). Measuring the clocks (queries only) stays.
- The page: a real instrument cannot be ticked in Set clocks (`view/clocks.ts` `setChoice`, note `bench.untried`),
  Files on the meter has its List (and Read) buttons off with the sentence (`data-said="untried"`), and a real
  streaming meter's port shows **Stop the stream** off with the sentence. `whyOf` maps `NOT_TRIED` to
  `bench.untried` (EN and NB, in the site's own words: "Not tried on real instruments yet: this waits for a first
  test on the bench. It works with the simulated instruments.").
- **Allowing one after the owner's first real run** (notes-M4 and notes-M5 "Before first real use", D67): add its
  name to `REAL_ACTIONS_ALLOWED` (`stick-list` and `stick-read` together for Files on the meter). The page, the
  worker and the harness all read that one list; the harness's positive checks (w10, mf9) run again by themselves.
- Tests: `lib/bench/worker/lock.test.ts` (each action refused on a real link with no locked line sent and the
  streaming meter given not a single line, measuring still works; all allowed on simulated instruments with
  nothing listed; a real link gets exactly the listed actions). The rig (`testrig.ts`) gives `realAllowed` every
  action by default (`ALL_ACTIONS`), so the earlier tests of these actions are the "real link once listed" case.

## Finding 2: no part of a dropped stick or combined file in the folder

Cause, as the review said: the file was created with `dest: 'folder'`, so `DiskCopy` copied parts of it every 10 s;
on a cancel or failure `store.close` queued the join while `stick.ts` removed the journal file, and the two raced
("j000002 not found", or a truncated file under the meter's name). Fix (the review's first option):
`BenchStore.create(…, whole = true)` keeps a stick or combined file in the browser while it is written; once whole,
`FolderCopy.whole(id)` saves it to the folder through the folder's queue, as "Save to the folder" does, when a folder
was set at its creation and still is. A dropped one never touches the folder. A failed save is the folder's state
and problem (the file stays in the browser; Save to the folder tries again).

Tests: `stick.test.ts` "X9 (review 4 finding 2)" is the review's probe (A1.CSV cancelled after 4.5 s with a MemDir
folder): nothing of A1 in the folder 25 s later, the folder `copying` with no problem; then A2.CSV read whole lands
in the folder byte for byte and is marked saved. It failed before the fix (a part of A1 in the folder) and passes
after. `combine.test.ts` "X9": a combined file made while a folder is set is in the folder whole, byte for byte, never
in parts.

## Finding 3: Stop the stream only for a meter

`worker/stream.ts` refuses a port whose USB id is not the HMC8012's (`HMC8012_USB`, `0aad:00ff`) before anything is
sent ("… is not known to be an HMC8012 meter, so nothing was sent: switch the instrument off and on, then connect
again."); the page offers the button only for such a port and otherwise says to switch it off and on
(`bench.stream.notMeter`). A simulated port now gives the USB id of the instrument it emulates (`sim/bench.ts`
`SimPort.usb`), so `#sim`'s streaming meter keeps its button. Test: `stream.test.ts` "X9": a supply whose `*IDN?`
reply is a late `5.000` is listed as streaming and gets not a single line on Stop the stream.

## The `--serial` check w8

The old check counted meter 1's `gap` and `connect` lines in file order. In this step's four `--serial` runs it never
failed, so the failing run's lines are not known; what the runs show is that meter 1's lines around a loss come in
varying order (`disconnect fault gap` or `fault gap disconnect`; `file` before or after the first `clock`), as K5
saw. Two kinds of line are written later than their stamp: `disconnect` (scan.ts `settle`, after the port list has
said whether the port is gone, up to 1 s) and `clock` (stamped at the reading, written when the measurement ends,
up to 2.5 s after a connect), so file order is not event order. w8 is now exact by the stamps: meter 1's lines,
sorted by stamp, fall into three lives at its three `connect` lines; the first two hold exactly one `disconnect` and
one `gap` (reason=fault), the last neither; one `file` line, in the first life. A missing gap, disconnect or connect
fails it, as does an extra one. Its detail lists the lives and any line out of stamp order in the file, so a next
failure names its cause.

## Checks

- Bench unit tests: 233 of 233 on Node 26.8.1 and on Node 22.24.0 (225 before, 8 new); none failed in any run.
- `npm run typecheck`, `npm run check:repo` (9 of 9), `npm run build:export` (71 routes).
- On the export served on 3061: `--serial` three times in a row, 14 of 14 each (w10 and mf9 as their locked
  checks); the full `check.mjs` 160 of 160 (its K3, M6a and M6b checks run on `#sim`, which keeps every action).

## Backlog

Review 4's findings 4–8 are BL529–BL533 in [../backlog/bench.md](../backlog/bench.md). The serial monitor's
load-sensitive unit tests (`colorRules.test.ts`, `captureMigrate.test.ts`: each failed once in a full Node 22 run and
passes alone) are BL534 and BL535 in [../backlog/other.md](../backlog/other.md).
