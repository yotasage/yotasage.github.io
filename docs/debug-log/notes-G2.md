# Step G2: Instrument control's worker (notes)

Built 2026-12-17 on `bench-ui`: the opt-in debug log wired into Instrument control's worker, engine side only. No
file under `components/`, `styles/` or `lib/ui/` changed. Module map and the protocol the page calls:
[modules.md](modules.md), "Instrument control's worker (G2)".

## What was built

- `lib/bench/worker/debuglog.ts`: `BenchDebug`, made with the tools (`BenchTools.debug`). Nothing until `debugStart`.
  One `DebugLog` per start with the worker's probes (`workerProbes({ source: 'worker' })`: lag heartbeat, clocks,
  other tabs, errors; plus an `EnvironmentProbe` for the worker with `protocol`), the bench probes, and the page's
  lines through `debugRelay`. The file: `InstrumentControl_debug_<date>_<time>.txt` (`-2`… when that second is taken),
  written by `PartsSink` (cap 200 MB, parts of 10 MB) as `bench/debug/<name>/<session>_part-<n>.txt`; the `debug/`
  folder and the file's folder are made at the first write (3 s after the start), never before. Listed in
  `Snapshot.files` (`kind: 'debug'`, id `debug:<name>`), downloaded (a Blob of the parts, file-backed) and deleted
  through the core's `download` and `remove`. Files of earlier workers are found on the first snapshot after boot
  (read only) and listed `ready` (their log wrote its `stop` line) or `interrupted`.
- `lib/bench/worker/debugprobes.ts`: `StorageProbe` (journal timing), `LinksProbe` and `ScpiProbe` (one `KeyTap` per
  instrument on its session, kept in `Taps`), `PortEventsProbe` (`navigator.serial` connect/disconnect), `faultLine`
  (the drivers' faults).
- Optional hooks in shared code, null by default, so nothing changes for anyone who does not set them:
  `Journal.timing: JournalTiming | null` (lib/serial/logger/journal.ts, shared with the serial monitor: every file
  write and flush and every manifest write and slot flush; the manifest is timed only while a hook is set) and
  `ScpiSession.tap: SessionTap | null` (lib/bench/scpi/session.ts: `sent`, `reply`, `timeout`, `data`).
- Protocol 6 → 7 (`debugStart`, `debugStop`, `debugRelay`, `Snapshot.debug: DebugLogView`, `StoredFile.kind`
  `debug`); `BenchClient.debugStart(categories, meta?)`, `debugStop()`, `debugRelay(batch)`.
- core.ts (37.7 kB of 40): `CoreConfig.debug?: DebugEnv`, the tools' host gets `pair` and `debugEnv`, one line each in
  `onBound`, both drivers' `onEvent`, `download`, `remove` and `snapshot`. tools.ts: three `case`s; `end()` stops the
  log first.
- Test fakes: `MemDir.onFlush` (and `MemFile.dir`, `MemDir.parent`) in lib/serial/logger/fakefs.ts, `FakeClock.move(ms)`
  in lib/bench/clock.ts; `makeRig({ debug })` in lib/bench/worker/testrig.ts.

## Decisions

1. **The debug file is not a journal entry.** The cap must drop old parts, which a journal entry cannot, and timing
   the journal from inside it would mix the log's own writes into what it measures. It has its own folder next to
   the session folders; `sessionDirs` and `tidy` look only at `s-…` folders, so recovery and pruning leave it alone,
   and a debug file stays until the visitor deletes it.
2. **Bytes in and the longest wait between reads come from the session's tap** (`ScpiSession.data` sees every chunk
   the transport hands over), so `Metered` and the transports are unchanged: one tap per instrument life covers the
   links minute and the SCPI trace. A tap is set only while links or scpi is ticked; `bound()` costs one boolean
   check while off.
3. **Storage counts:** every journal op is counted in the minute line; only those over 20 ms get a line and a tracked
   value, so the summary's `worst storage flush_ms: count=…` counts slow ones.
4. **The meter's `late` fault** (a held-up page, R3) is a `held-up` line under `lag`, next to the worker's own heartbeat
   lines; every other driver fault (timeout, lost reply) a `fault` line under `links`.
5. **`debugStart` while on changes the categories** (the core's `setCategories`, a `categories` line) instead of a
   refusal, so G3's ticks can follow the visitor while it records.
6. **Download and delete are refused while the file is written** ("still being written: stop the debug log first"), as
   for data files; the parts' sync handles are open then.
7. **Debug files do not go to the live-copy folder** (K2) and are not offered to Combine: `folderSave` on one is
   "unknown file". A later step may add it.
8. The snapshot's `debug` is made for every snapshot (the summary's lines are cheap); the log touches the core after
   each batch it writes, so the chip's size moves every 3 s while on.

## Tests

Node 22.24.0. `lib/bench/worker/debuglog.test.ts`, **9 of 9 pass**: off (no debug folder, no timer of the log, no
journal hook, no session tap, `debug` empty; the run's data and events files are byte for byte (the session name cut) those of the same run
with the log on); started (nothing stored before the first batch; header, categories, `# meta:` lines with a quoted
value, the start line, the quota line from a fake `navigator.storage`; the listed size is the chip's; an unknown
category refused); lag (a 4.3 s `clock.stall` is one `worker` `late` line within 100 ms of 4300, the meters'
`held-up` lines, `over1000=1` in the summary); storage (a journal flush of the data file held 300 ms through
`MemDir.onFlush` and `FakeClock.move` is one `slow-flush` line with the file's name, bytes and `ms=300`, the minute
line counts it as the worst, the summary tracks it); links (two `link-minute` lines per instrument in 125 s with
replies, latencies, bytes and the read gap; `port-added usb=0aad:0118` and `port-removed` from a fake
`navigator.serial`, no listener left after the stop); scpi (no trace while off, every instrument's `send` and
`reply` lines only within the 2 s it was ticked); relay (a `DebugRelay`'s page and lag lines in the worker's file, an
unticked category not sent); stop (summary written, file `ready` with its size, the download equal to the parts,
nothing written for 2 minutes after, a second start is a new file, download and delete refused while writing, delete
removes the folder, shutdown stops the log); restart (a crashed worker's file found by a new worker as
`interrupted` with its size and downloadable, the new file `-2` in the same second, a third visit sees one `ready`
and one `interrupted`).

Every bench, debuglog and serial-logger unit test (`lib/bench/**/*.test.ts`, `lib/debuglog/*.test.ts`,
`lib/serial/logger/*.test.ts` and the new file): **357 of 357 pass** (16 s). `npm run typecheck` and
`npm run check:repo` pass. Not run, as the brief asked: npm test, verify, build:export, the bench's perf checks and
any browser harness. "Off costs nothing measurable" rests on the code: while off, a journal op and a session event
cost one null check, `bound` and `event` one boolean check, and no timer, listener or allocation exists.

## For G3 (the page)

- Commands: `client.debugStart(categories, { page: location.pathname, commit, settings })` at the click (and after a
  reload of the same tab, from `sessionStorage`, after `client.start()`; the worker starts a new file); `client.debugStop()`;
  a `DebugRelay` with `post: (b) => client.debugRelay(b)`, started with the same categories after `debugStart`
  resolves, stopped before `debugStop`, `relay.flush()` on `pagehide`. A change of ticks while on: `debugStart` again
  with the new list, and `relay.setCategories(list)`.
- The chip and Settings' card read `snap.debug` (`on`, `bytes`, `dropped`, `capBytes`, `categories`, `since`,
  `file.name`, `error`); Copy debug adds `snap.debug.summary` (and may add the `file.name`).
- The Files view: `FileView.kind === 'debug'` needs its own label (FilesList.tsx now falls through to the stick
  words), no "Save to folder" and no Combine for it; `state` `writing` means "Debug log on" (no download, no delete),
  `interrupted` an earlier tab's that was not stopped. Download all takes it like any `ready` file.
- The page's probes: `pageProbes({ source: 'page', idle, extra: { commit } })`. The worker also writes its own
  `environment` line (`source=worker`); the page's adds the screen and the visible browser.
- The category texts for the card are `CATEGORIES` (lib/debuglog/categories.ts), English; Norwegian words go with the
  page.
