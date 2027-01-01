# Log hub: the page (plan step 3)

Part of the [Log hub plan](plan.md). Written by the coordinator 2027-01-01, after the engine move
([engine-steps.md](engine-steps.md)) was published. The owner said yes to building it the same day, **and that it is not
published without asking**. Everything here is local: no connection leaves the computer. The remote link is step 5.

**Done when** a visitor opens the serial monitor and the Log hub in two tabs, presses "Send to Log hub" on a port, and
the hub writes that port's lines to files of its own, loses none while either tab is hidden, busy or (the hub) reloaded,
says so when it did lose some, and gives the files back after a crash.

## Decisions (coordinator; the owner may change any)

| # | Decision |
| --- | --- |
| D154 | **Branch `hub-page` in a worktree of its own**, `E:\repos\yotasage-hub-page`, from `logging-engine`. Fixes to what is published are made on `logging-engine` and merged in, so they can go out without the hub. |
| D155 | **The modules:** `lib/loghub/bus/` (the only user of `BroadcastChannel` on the site, policy E1, held by `check:repo` from H1 on), `lib/loghub/` (the rest), `components/LogHub/`, `styles/LogHub*.module.css`, words in `lib/ui/i18n/loghub*.ts`. `lib/loghub/` and `components/LogHub/` import nothing from a source tool; a source tool imports only `lib/loghub/bus/`. |
| D156 | **Two kinds of channel:** one for finding each other (the hub's heartbeat, a source's "here I am") and one per source tab for its data and the hub's answers. Otherwise every source tab would receive every other one's lines. |
| D157 | **The hub acknowledges, and a source has a window.** A source keeps at most a fixed number of bytes on the way that the hub has not acknowledged; then it waits. M4 showed that a hub that hangs costs gigabytes otherwise, and that the source cannot see it. The lines that wait are in the source's own line store, so nothing is kept twice. |
| D158 | **Catching up is the same thing as sending:** the hub says which line it has up to, the source goes on from there. A line no longer in the store is a gap, counted, and written into the log as the engine's own gap mark is. |
| D159 | **What the hub counts as received is what its files hold.** The place it tells a source to go on from after a reload comes from what was flushed to disk, not from what arrived. A line may then come twice across a crash only if that is stated in the file's numbers; the step that builds it says which way it errs and tests it. |
| D160 | **A click on "Send to Log hub" is the consent, and it is enough** (D53 came after D3's "switched on in it"): the source shows up in the hub and its lines are received. The hub can stop a feed; only the source can start one. After the source tab is reloaded the feed has ended, and the hub says what to press. |
| D161 | **A new source that no logger covers gets one that saves every line as text**, shown as a default with Undo and Remove, since somebody who sends a port to a log hub expects it to be logged. A source that comes back is known by its port key and gets the loggers it had. Remove it and it stays removed. |
| D162 | **If no hub is open, the click says so** and offers to open one in a new tab. The feed then waits for it. |
| D163 | **One hub at a time:** a second hub tab says that another is open and does nothing else, and takes over if that one closes and the visitor presses for it. |
| D164 | **Times:** each batch carries the source's clock pair; the hub shifts the source's stamps onto its own clock, and never orders by arrival (M1). A source whose clock jumps is reported. |
| D165 | **Simulated sources live in the hub** and go in through the same receiving code as a real one, so the page can be tried, and checked, without a device. |
| D166 | **The view stays simple** (D11): per source its state, lines per second, how far behind it is, the newest lines and the latest captured values. No terminal. |
| D167 | **Not in this step:** values from a source (D34's second half, needs L4), the bench as a source, raw bytes (D55), anything remote. |

## Steps

One agent at a time, one commit per step at least, `notes-<step>.md` each, the coordinator reads the diff and runs the
checks again. The serial monitor's checks must go on passing in every step that touches it.

| Step | What | Done when | Status |
| --- | --- | --- | --- |
| H1 | **The feed, without a page.** `lib/loghub/bus/`: the messages (a version, source id, epoch, sequence), the sending side over any `LineSource`, the receiving side, window and acknowledgement, heartbeat, catch-up, gaps, clock shift, checks on every field that comes in. The `check:repo` rule. | Unit tests, among them a seeded run with lost hubs, stalls, reloads, pauses and dropped lines in which every line is received once and in order, or is in a counted gap; the same over Node's own `BroadcastChannel`; memory bounded with a hub that hangs. | |
| H2 | **The serial monitor sends.** The tap where lines reach the loggers, the button on a port, the "Sent to Log hub" marker with Stop, the lock while it feeds, the offer to open a hub, what Clear, Pause, a changed port and a closed port do to a feed. | Browser checks with a test page as the hub; the page's first load within budget; a feed at full speed does not slow the monitor's own budgets. | |
| H3 | **The hub's worker.** Sources into line buffers, the shared `LogHost` with the hub's own storage root (`log-hub/`, `fileIds` on), the place to go on from (D159), simulated sources, the client with its guard. | Unit tests, and a run in Edge: two sources, files equal to what was sent, a hub killed at random moments. | |
| H4 | **Move the saved logs' page parts** out of the serial monitor: `useLogs`, the offer on load, `logPick`, the list, its details and selection. Nothing visible changes. | The serial monitor's checks pass as they are. | |
| H5 | **The page: shell, sources, live view**, in the studio look; simulated source; empty, waiting, hung and lost states; phone. | Browser checks, both themes, 390 px. | |
| H6 | **The page: loggers and captures** with the shared editor and builder; the default logger (D161); undo; kept between visits. | Browser checks; a file made through the page equals the lines sent. | |
| H7 | **The page: saved logs**, folder, recovery after a crash, the storage manager's second entry, "Clear logs". | Browser checks with a killed tab. | |
| H8 | **Staying open:** the page's lock, the notification permission asked at the first feed (D85), `persist()` (D39), private windows, the lag shown, the unload warning; the home card, status note, `howto.md`, preview picture, Norwegian, `check:pages` task. | `check:pages`; a hidden hub for an hour in a plain window. | |
| H9 | **The page's own strict policy** (D64, M17), written after the build, with full page loads in and out. | Nothing on the page is refused; a script that should be is. | |
| H10 | **The whole again:** an independent review of the diff, speed budgets, every harness, two real tabs over hours, what is left into the backlog. | The coordinator's table of results; then the owner is asked about publishing. | |

## Notes for the steps

- Never use the serial monitor's names: `heldSessions()`, `sessionLock()` and `Journal.start()` always with the hub's own root
  (notes-L6.md, "For the hub's page").
- A pattern from a file, a link or the browser's storage goes through the trial worker first (BL852 on).
- `loghub-alive` is taken on the **page**; taken in a worker, Edge froze the tab all the same (findings.md).
- Worker timers only for anything timed; a hidden page's timers run once a minute.
- The engine's `blob:` worker question of decisions-2.md ("Before the hub") matters only once the page allows `wss:`; step 4 or 5 takes it.
