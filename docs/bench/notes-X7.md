# Instrument control: step X7, the ports out of `core.ts` and review 3's findings 9 and 10

Step X7 moves the bench worker's port handling out of `lib/bench/worker/core.ts`, which was at 40 037 bytes of the
40 960-byte file budget, and then fixes findings 9 and 10 of [review-3.md](review-3.md), which were left in X6 for
want of room ([notes-X6.md](notes-X6.md)). Nothing new is sent to any instrument; no real port was opened.

## What moved

- New `lib/bench/worker/scan.ts` (15 075 bytes): `PortScan`, the core's ports. It holds the port sources, the port
  records (`ports`, `byId`), the scan queue, the retries (`planRetry`, `retrySoon`), opening and identifying a port
  (`tryPort`), a port's status (`set`, was `setPort`), and how a link's end is settled (`unbound`, `gone`, `settle`).
  The core hands it a `ScanHost` (its clock, its instrument map, and closures over `note`, `setStatus`, `problem`,
  `touch`, `wall`, `begin`, `end`, the router and the events log). The constants `RETRY_MS`, `RETRY_MAX`,
  `PORT_TRIES`, `OPEN_TIMEOUT_MS` and the new `GONE_LIST_MS` (1000, the list's time in `gone`) live there and are
  re-exported from `core.ts`.
- `core.ts` is now 30 596 bytes (was 40 037). It keeps the commands, boot and recovery, the remembered list,
  `onBound` (the drivers and logs), `startDriver`, `dropLink`, `onUnbound` (lets go of the session and drivers, moves
  `i.gen` on, then calls `PortScan.unbound`), logging, pause, release, stop, files and the throttled messages.
- Behaviour is unchanged apart from the two fixes below: the 141 bench unit tests passed after the move alone. One
  difference was found and avoided on the way: the extra look after a frozen end (finding 9) first rewrote the port's
  message from "switch the instrument off and on" to "power-cycle the instrument"; a port record already marked
  frozen now keeps its message.

## Finding 9: frozen was decided once

A link that ends with a close that does not return is frozen when its port is still there (`linkEnd`). Whether it is
there is asked of the browser's `left` flag and then of the port list within 1 s; a list that hangs or fails counts as
"still there". Before, the scan then skipped the frozen port for the worker's life and `connectOne` refused the
instrument, so a hub pull during which `getPorts()` was slow left "USB stuck … switch the instrument off and on, then
reload the page" although plugging it in again would do.

Now:

- The scan no longer skips frozen port records. A record whose port has left the list is dropped; when its instrument
  is frozen on it, the instrument becomes `lost` with reason `unplugged`, a `portGone` diagnostic entry, `suspect`
  set (its state is compared on return, so a power cycle starts a new file as it does after any unplug) and one more
  loss. `planRetry` then looks for it as for any lost instrument, and the instrument's own Connect works again.
- A frozen end asks for one more look (`autoScan`) at once, so the port that left while the list hung or failed is
  found gone without waiting for the next port event. When the list says it is still there, nothing changes (D48's
  test passes as before).
- D48 is kept: every port object once marked frozen goes into a `WeakSet` (`stuck`), and a record made for it when it
  is listed again is marked frozen and never opened. (Before, the frozen record itself stayed in the map for ever.)

## Finding 10: `settle` read the instrument after an await

`onUnbound` settles at once only for a close by the visitor or a plain end; otherwise it first asks `gone` (up to 1 s).
`settle` then read `i.leaving` and `i.faulted` and wrote `i.reason`, `i.raw`, `i.message`, `i.suspect` and the status as
they were after the await; only the status was guarded (by `i.session === null`), and a frozen status not at all.

Now `PortScan.unbound` takes the visitor's close, the fault flag, the raw text and `i.gen` when the link ends, and
`settle` judges the end by those. It writes the reason, raw text, message, `suspect` and the status (frozen included)
only while `i.gen` is unchanged; every bind moves it on (`startDriver`), so a new life bound meanwhile keeps its own.
The events file's `disconnect` line, the diagnostic entry of the old end and the loss count are written either way:
the old link was lost and found again, which is what "Connection lost" counts.

## Tests (in `core.test.ts`; a new test file would take the runner's command line past Windows' limit, notes-U4.md)

- `X7 finding 9 … (the list hung once)` and `(the list failed once)`: meter 1's transport hangs and its port leaves
  the list while the browser has not said so (`left` false), and the list hangs (never answers) or rejects once when
  the link ends. It is first frozen, then `lost`/`unplugged` (diagnostic counts frozen 1, portGone 1, its port record
  gone); on a new port object its own Connect binds it (connected, reason null, raw empty, one loss); the stuck port
  object listed again is marked frozen and opened 0 more times.
- `X7 finding 10 …`: meter 1 stops answering (muted), its link is closed, and when the list is asked it hangs while
  the meter appears on a new port object and is bound. After the 1 s: connected, reason null, raw and message empty,
  one loss; the old end is `notAnswering` (not `lost`) with the driver's text as raw.
- **Fail before:** with `core.ts` of HEAD (and no `scan.ts`), all three fail: finding 9 at "unplugged, not frozen"
  (`['frozen', 'stuck']`), finding 10 at "the new life shows nothing of the old end"
  (`['connected', 'linkLost', 'The instrument stopped answering.', '']`). With the `stuck` check taken out of
  `eligible`, both finding-9 tests fail at "the stuck port object is never opened again".

## Checks

- Bench unit tests (`node scripts/run-unit-tests.mjs` with every `lib/bench/**/*.test.ts` found by `find`):
  **144 of 144** on Node 26.8.1 and on Node 22.24.0 (141 before, plus the three above).
- `npm run typecheck` passes; `npm run check:repo` passes 9 of 9 (the file budget included).
- `npm run build:export` (71 routes), then `scripts/harness/bench/ui/check.mjs http://127.0.0.1:3061 --deck` on a
  plain static server: **55 of 55**.
- Not run here: the full `npm run verify` and the full browser check (the coordinator's).

## Left

- Review 3's finding 5 (BL521) is the one left of review 3.
- A scan's own `list()` has no time limit: a `getPorts()` that never answers holds up every later scan (the queue is
  one after the other). `gone` has its 1 s; the scan never had one. Not seen on the instruments; worth a line in the
  backlog if a hung `getPorts()` is ever seen.
