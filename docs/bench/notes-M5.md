# Instrument control, step M5: the files on a meter (engine)

Step M5 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3 (D76, D77, D78, D79, D80), built on branch `bench` on
2026-12-16. Engine only: no page change. **The file queries (`DATA:LIST?`, `DATA:POIN?`, `DATA:DATA?`) are built and
checked on the simulators only: nothing was sent to a real instrument and no real port was opened.** The API is in
[modules-files.md](modules-files.md); `modules.md` and `modules-worker.md` point to it.

## What was built

- **A simulated stick and internal memory** (`lib/bench/sim/files.ts`, `SimHmc8012.files`): files in the meter's own
  log format (hmc8012.md's sample: title, `"Date:"`, the settings as `#` lines, `"Actual Count:"` padded, the column
  line, rows `0.071741;;15:29:57:006`, CR LF), made on first use. The simulated bench's first meter holds a day's log
  of 126 000 rows (3.0 MB), one of 300 kB and a small one on its stick and a 400-row log of three functions (about
  18 kB) in internal memory; the second meter 100 kB. As measured: `DATA:LIST? EXT` after 200 ms, `INT` after 4.5 s,
  `DATA:LIST?` alone never; `DATA:POIN?` the rows; `DATA:DATA?` as plain text at 30.6 kB/s (internal 15 kB/s) with no
  terminator; a line sent into a reply cuts it short and queues `-410`; an unknown name `-256`; the third `DATA:DEL`
  on a memory makes it stuck (`-257`) until a power cycle (the tool never sends it; the simulator does it so a test
  that let one through would see the damage).
- **`ScpiSession.readUntilQuiet`** (`scpi/session.ts`, a new request kind): an action's query through the gate whose
  reply is raw bytes, handed on chunk by chunk (no LF cut), whole after `quietMs` of quiet after the first byte; no
  first byte in `firstMs` is a timeout recovered as any other; at `maxMs` it ends with `quiet` false. Nothing else
  goes out while it runs (the session's one request in flight).
- **`lib/bench/drivers/hmc8012files.ts`**: `listFiles` and `readFile` on one session, each opening its action
  (`stick-list`, `stick-read`) with `grant` for its own lines and asking `DATA:LOG:STAT?` right before; estimates of
  size and read time; `SizeGuess` refines the size from the rows as they come; a read still coming at its limit is
  drained until quiet before it returns. `HMC8012_POLICY.actions` now allows `stick-list` and `stick-read`; the
  supply's policy allows neither, so a supply's link refuses every file line in the gate itself (D77).
- **The `stick` command** (`lib/bench/worker/stick.ts`, `PROTOCOL` stays 4, additive): `list` (EXT or INT), `read`
  (a name the meter listed on this link), `cancel`. The meter's polling pauses (`Hmc8012.pause('stick')`: a gap,
  without `SYST:LOC`) and resumes after; the file is saved byte for byte under the meter's own name (`-2` on a
  clash) as a stored file of kind `stick` (logger `stick:<model>:<serial>`), downloadable and copied to the folder
  like any file; busy `stick-list` (files counted) and `stick` (bytes, of an estimate refined as rows come); `stick`
  lines in the events file. The console and the clocks refuse that meter while it runs. Client: `stickList`,
  `stickRead`, `stickCancel`. Words `bench.busy.stick-list`, `bench.busy.stick` (EN, NB) in `benchB2.ts`.

## Choices made (proposed, for the owner to confirm)

1. **A list is refused in the same cases as a read** (a supply, the tool logging that meter, its own log running,
   paused for its panel) **and pauses polling too**: `DATA:LIST? INT` may take more than 4 s, and the polls would
   wait behind it.
2. **Its own log is asked right before each list and each read** (D58); '1', another answer or none: refused, no file
   line sent. The refusal after the question is a `stick` line (`result=refused`); a refusal before anything is sent
   writes nothing (as the console, K1).
3. **Nothing half is kept** (D61): a cancelled read, a failed one and one still coming at its time limit are deleted;
   the file is created at its first byte, so a read that never starts leaves nothing.
4. **The polling pause sends nothing** (no `SYST:LOC`: the panel is not taken over), and its gap is written
   `gap reason=stick` / `resume reason=stick`, not as the panel's pause. After the read the state is read again (as
   after the panel's pause); 3 tries 1 s apart, then a problem on the page. A meter the visitor paused for its panel
   during the read stays paused.
5. **Estimates:** 24 bytes a row (the owner's one-function logs) and 420 for the head; the time at 30 kB/s from the
   stick and 15 kB/s internal, plus the quiet wait. While reading, after 64 rows, the size is the head and the rows
   at their mean size (within 1 % of the 3 MB file from 1 % in), never below what came.
6. **Time limits:** 5 s to the first byte (then the error queue says why: `-256` for a name gone); the read ends at one
   minute plus twice the time of 64-byte rows (2 h when the rows are unknown), and the line is then drained until
   quiet (at most as long again) before anything else is sent.
7. **A list is tied to its link**: after a reconnect the files are listed again before a read. Names the gate would not
   ask for (`MY LOG.CSV`) are listed with rows unknown and cannot be read.
8. **The saved name:** the meter's own, `-2`, `-3`… on a clash with this session's files or files found on load (case
   ignored); `StickRead.rows` counts the file's lines (head included).
9. **One list or read at a time per meter**; the two meters can be read at once (separate links). A read refuses a
   clock set running; a clock measurement on the meter is waited for.
10. **The simulator answers no file query while its own log runs** (a guess from the HMC8042, hmc8042.md rule 12): not
    measured on the HMC8012; the tool never asks then.

## Tests (10 new; bench unit tests 206 → 216)

- `lib/bench/drivers/hmc8012files.test.ts` (6, bare sessions with the measured latency and 3 % split replies): both
  lists with rows and estimates (A0's within 2 % of its 3.0 MB, about 100 s), INT after 4.5 s inside its 6 s
  timeout and a 7 s one timing out (its late reply cut by the recovery's `SYST:ERR?`, `-410` read); the exact lines;
  the small, the internal (1.0–1.4 s for 18 kB) and the 3 MB file byte for byte at 30.0–31.2 kB/s, read by
  `parseHmcLog` (126 000 rows, the last at 125 999 × 0.686 s), bytes rising, the size within 1 % from 1 % in, the time
  left falling; no `-410`, no cut; the simulator's own `-410` cut; a read past its limit drained until the meter
  stopped; `-256` for a name gone; refusals (its own log, a meter that does not answer, a supply with nothing sent);
  the gate refusing six `DATA:DEL` forms and thirteen other `DATA` lines by every path, and the stick lines without
  their grant.
- `lib/bench/worker/stick.test.ts` (4, through the client on the simulated bench): lists and a 300 kB read in about
  10 s, byte for byte in the store and the download, `kind` `stick` with model and serial, read by `parseHmcLog`, its
  wait in bytes, the exact file lines, nothing sent for 3 s after the last byte, a gap and a resume per list or read,
  polling going on, `-2` on a clash; refusals (a supply, not listed, the other memory, the tool logging, the panel, its
  own log started 50 ms before while the tool's view still said off) with no file line; Cancel 3 s in: the console
  and clocks refused meanwhile, the other meter listed at the same time, the next line only once the line was quiet,
  nothing kept, no `-410`, polling and the console back; every `DATA` line of every simulator in the file on the
  gate's lists, none to a supply, no delete.
- `scpi/action.test.ts` and `log/store.test.ts` follow the meter's new actions and the new events kind.

## Results

- Bench unit tests: 216 of 216 on Node 26.8.1 and on Node 22.24.0, no failure in any run.
- `npm run typecheck` passes; `npm run check:repo` 9 of 9; `npm run build:export` passes (71 routes). The browser
  harness was not run (M6b does the page).
- `core.ts` is unchanged (31 890 bytes); `session.ts` 27 060, `protocol.ts` 27 061, `drivers/hmc8012.ts` 31 673.

## For M6b (the page)

- Client: `stickList(key, 'EXT' | 'INT')` → `StickReply.files` (name, rows, estimated bytes and seconds, all may be
  null: show only what is known, D61) and `t`; `stickRead(key, where, name)` → `read` (`saved` with `file { session,
  id, name }`, `cancelled`, `failed` with `reason`, plus bytes, ms and rate); `stickCancel(key)`. Refusals reject with
  an English reason: show it as it is, nothing was sent.
- Waits: `stick-list` (`key` the meter; `done`/`total` files once listed, 0 while `DATA:LIST?` runs, INT can take
  4.5 s) and `stick` (`done` bytes, `total` the estimate, refined while reading: compute the rate and time left from
  `done` over time since `since`; after Cancel `done` still rises until the meter is quiet, so say "Waiting for the
  meter to finish sending" then).
- While a meter's `stick` or `stick-list` wait shows, disable its Start, Pause reading and Disconnect (the worker does
  not refuse those, BL527), and say why; its console and clock lines are refused by the worker.
- The result is a `FileView` of `kind` `stick` (`model`, `serial` set; `n` 0): FilesList shows it as `model serial`
  (it is not `events`); offer Download, Save to folder and "Open in the INL & DNL analyser". Combine does not take it.
- A supply's back should not offer the files at all (D77) but say "Read its stick on a computer, or put it in a
  meter" (howto.md).
- The `--serial` fake devices compile `sim/hmc8012.ts`, which now imports `sim/files.ts`; the adapter gives its meters
  no files (an empty stick: "No Logging Files found"). For the M6b harness's 100 kB read, give one meter
  `files: [{ name: 'B0.CSV', where: 'EXT', rows: 4200 }]` (the `emit` path already carries `DATA:STREAM`).
- The honest note: the files on a meter are checked on simulated instruments only; howto.md's section (what is read,
  how long, why logging and the meter's own log stop it, Cancel waits for the meter).

## Before first real use (waits for the owner's go-ahead)

Nothing below has been tried; no file query has been sent from a browser.

1. **`DATA:DATA?` over Web Serial** on a stick file the owner does not need, with the meter's own log off and the
   tool's polling paused: the rate (30 kB/s measured with the probe scripts), the chunks, the longest gap inside a
   transfer against the 3 s quiet wait, the time to the first byte of a large file against 5 s, and the file compared
   byte for byte with the stick read on a PC.
2. **Stick write caching** (hmc8012.md rule 0: the meter may hold stick writes in memory): read a file right after the
   meter's own log stopped and again a minute later, and compare both with the stick on a PC; until known, the
   howto should say to read a file a while after its log stopped.
3. **`DATA:LIST? INT`** timing over Web Serial (more than 4 s seen) and what a reply later than 6 s does.
4. **Remote and the keys:** whether file queries over VCP put the meter in Remote (rule 5: queries alone do not).
5. **The state read after a long read:** that polling resumes cleanly after 100 s of silence, with an empty error
   queue.
6. **Never on a log the owner needs:** a file query while the meter's own log runs (the tool never sends one; the
   HMC8042's USB froze in that case, rule 12), and `DATA:DEL` (never sent).
7. Cutting a reply short on purpose for a quick Cancel (BL526).

## What this does not cover

- The page (M6b). Supply sticks (D77, Q-B2-1). The core's own commands during a read (BL527); a quick Cancel (BL526).
