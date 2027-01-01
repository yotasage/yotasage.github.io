# Log hub: the engine move in steps (L0–L10)

| | |
| --- | --- |
| Written by | Documentation agent (Claude), read only; no code changed, no build, test, browser or harness run |
| Date | 2026-12-13; brought up to date 2026-12-30 against `main` at `8ae9f6a0` (section 1.1; L0–L2, sections 5 and 7) |
| Replaces | The step list and risks of [research-engine.md](research-engine.md) section 7 (2026-12-11) |
| Code read | The serial monitor at `1e2d669b` (after its third feedback, W1–W7), in the worktree `E:\repos\yotasage-serial` |
| Read | [plan.md](plan.md) (decisions), [reviews.md](reviews.md) "Second round", [protocol.md](protocol.md) §5–§8; `journal.ts`, `recover.ts`, `download.ts`, `files.ts`, `sink.ts` whole; outlines and ranges of `logger.ts`, `copy.ts`, `fakefs.ts`, `worker/core.ts`, `protocol.ts`, `client.ts`, the page logic's heads, the harness's `lib.mjs` |

**The owner's go: 2026-12-30** (D103). This is plan step 2 (BL635), on the branch `logging-engine` in the worktree
`E:\repos\yotasage-serial`. Paths without a folder are in
`lib/serial/logger/` (since L1 and L2 most are in `lib/logging/`: [its map](../logging/modules.md)). Sizes are bytes from `wc -c`; the budget is 40,960 B a file (`scripts/check-repo.mjs:15`).
Labels as in research-engine.md: **Unsure** marks what was not checked. Line numbers in L3–L10 and in sections 2 and 4 are
those of `1e2d669b`: find the place by its name.

## 1. What changed since 2026-12-11

- **D37, D55:** the hub's editor has the captures builder (regex and steps), not the raw format. So `steps.ts`,
  `stepsCompile.ts`, `stepsRun.ts` and `suggest.ts` move with the engine (L2), and the builder's page logic and
  components become shared too (new steps L9, L10). The engine keeps the raw format: the serial monitor uses it.
- **D70, [protocol.md](protocol.md):** the journal must serve the link's resume (new step L8, section 4).
- **D36:** one storage folder per tool: `LogRoot` (L0) is per tool; the storage manager's entries are made per root (L6).
- **D46, D53, D34, R10:** the hub logs any open connection, started by a click in the source tool; lines first, values
  later. That is the feed (L7, hub step 3), not the move. Value frames (L4) are not needed for the hub's first version.
- **The serial monitor moved on** (W1–W7). The editor's values now come from one captures list that tiles share
  (`lib/serial/page/captureList.ts`). B-JS is at 119.4 kB of 120 (`docs/serial-monitor/notes-W7.md:37`).
- **Found while checking:** nine of the thirteen engine tests run the engine through the serial line pipeline
  (`testkit.ts`'s `Rig`, a simulated device, `../lines`, `../store`). They stay in `lib/serial/logger/` as the serial
  monitor's tests of the shared engine; only `copy`, `recover`, `mods` and `steps` `.test.ts` can move.

### 1.1 What changed since 2026-12-13 (checked 2026-12-30)

- **The engine has three users now, all live:** the serial monitor, Instrument control (`lib/bench/`) and the debug log
  (`lib/debuglog/`). 27 non-test files of the bench, 4 of the debug log and 4 in `components/Bench/` name
  `lib/serial/logger/`, with 39 test files. They use the storage half (`journal`, `files`, `recover`, `download`, `copy`,
  `sink`, `format`) and `pcclock`, never `logger.ts`: L1 touches them, L2 only their tests.
- **The bench writes to its own OPFS root `bench/` with the lock prefix `serial-journal:`** (`lib/bench/log/store.ts`), and
  its folder has its own database and picker (`components/Bench/folder.ts`: `yotasage_bench_v1`, `bench-logs`). Its prefix
  must stay: an old tab and a new one side by side must see each other's live sessions, or recovery takes a file that is
  being written. Only a new root (`log-hub/`) gets a prefix of its own.
- **New in the journal** (bench steps L1–L3, other steps than these): `JournalEntry` has optional `packed`, `members`, `plain`
  (a file compressed while it is written, `Journal.cut`), `plainName`, and `prune` knows `<id>.gz` and `<id>.<k>.gz`. A read
  before `base` throws. For L8: `cut` flushes what it moves, so the watermark is `o.size` after it, and a file that waits
  for the link is never cut past what the receiver has acknowledged.
- **New files:** `pcclock.ts` (a session's rows follow the computer's clock; the bench's worker uses it too) goes with the
  storage half; `deviceTime.ts` and `valueSpans.ts` (split off for B-JS) go with the logger.
- **Section 2's points 1, 2, 5, 6 and 7 still hold** in today's code; a failed flush of a manifest slot forgets it the same
  way (`slotDirty`).
- **Test helpers cross the line:** the bench's tests take `euZone` from `testkit.ts`, and `fakefs.ts` takes `BASE` from it,
  while `testkit.ts` needs the serial line pipeline. L0 splits the two.
- **Baseline** at `8ae9f6a0`: `npm run verify` passes with 3,095 unit tests (3 skipped); B-JS 119.4 kB.

## 2. Checked 2026-12-13: the reviews' journal claims against the code

1. **`readable()` counts unflushed bytes: holds.** It returns `o.size` (`journal.ts:443-446`), which `write` raises at
   once (`:280`); `flush()` runs from a timer at most every 100 ms (`:306-313`).
2. **A failed flush clears the dirty flag: holds.** The `catch` only emits an event and `o.dirty = false` runs either
   way (`journal.ts:321-330`). The entry gets no `error`, so writing goes on and nothing remembers the failure.
3. **`entry.bytes` is up to a second old: holds for the manifest on disk** (written at most every `manifestMs` = 1000,
   `journal.ts:84`, `:334-335`). In the live worker it is current (`:281`), but then it counts unflushed bytes and
   writes still waiting for their handle (`:277-281`). After `settle` it is `keep` (`recover.ts:126`). Wrong as a
   watermark in every case.
4. **One record-boundary rule: partly.** The rule is written twice today: `keptLength` (`download.ts:25-34`: after the
   last LF; the whole file for raw) and the disk copy's part cut (`copy.ts:216-219`). A CSV field with a line break is
   quoted, not escaped (`format.ts:104-114`), so "the last LF" can be inside a record. **Unsure** whether a serial line
   can carry one. The engine hands the sink whole records, one write per logger per batch (`logger.ts:385-395`,
   `sink.ts:3-4`), so a watermark that moves only to `o.size` after a flush that returned is a record end with no scan.
5. **No "awaiting link" flag: holds.** `prune` (`recover.ts:141-170`), `Journal.forget` (`journal.ts:501-508`) and
   `settle(…, 'discard')` (`recover.ts:118-120`) delete without asking. **A fourth path the review did not name:**
   "Clear logs" in the storage manager, `clearKept` (`lib/serial/page/keptLogs.ts:73-103`), removes whole session
   folders (`:90`), on any page, with no hub tab open.
6. **Sessions without a readable manifest are lost: holds.** `prune` removes them (`recover.ts:156-158`) and
   `scanLogs` skips them without a word (`recover.ts:81-82`).
7. **No file id: holds.** `JournalEntry.id` is `j000001`, unique in its session only (`journal.ts:245`); the session
   name has six `Math.random` characters (`journal.ts:65`).
8. **Recovery never rewrites journal bytes: holds.** `settle` edits the manifest only (`recover.ts:113-134`).
   Truncating on disk needs `truncate` on `WritableLike` (`files.ts:16-20` has none).
9. **The journal only appends: holds** (`journal.ts:270` writes at `o.size`; only the manifest slots are rewritten,
   `:381-382`).
10. **Not in the review.** `close()` sets the final `entry.bytes` before the last flush, and the handle is released on
    the next flush (`journal.ts:288-302`, `:331`, `:357-367`): `EVENT closed` with its `size` must wait for the
    `released` event. `fakefs.ts` has no failing flush and keeps unflushed bytes after `crash()` (`:94-97`, `:159`):
    L8 adds both, or the watermark cannot be tested.

## 3. The steps

**For every step.** Assertions of existing tests do not change; only import paths may. A test moves when everything
it imports has moved; otherwise it stays in `lib/serial/` (`npm test` finds tests anywhere, and `check.mjs` keys its
rows by test name). The base "done when" is `npm run verify` (3,095 unit tests on 2026-12-30, plus the step's new ones) and,
in `scripts/harness/serial`, `npm run check` with the same row names as before. Each step updates the module maps and
leaves `docs/log-hub/notes-L<n>.md`. Imports are rewritten by a script, never by re-export stubs (they hide the
dependency's direction). Context guesses follow `docs/agent-workflow.md` "Plan": under about 200k tokens, page steps
given less than seems to fit.

| Step | What | Since 2026-12-11 | Lines | Context |
| --- | --- | --- | --- | --- |
| L0 | Seams, nothing leaves `lib/serial` | Added: test-rig cuts, old-data fixture | 200–350 changed, 150 new | 90k |
| L1 | Move the storage half | Counts and harness lines updated | renames, 150–250 changed | 110k |
| L2 | Move the logger and the text-line layer | **Changed** (D37, D55): `steps*`, `suggest` move too | renames, 100–200 changed | 100k |
| L3 | `LogHost`, logging protocol and client (L3a, L3b) | Added: `openRead.ts` (BL612) | 600–900 | 150k |
| L4 | Value frames | `logger.ts` split first; not before the first hub | 400–700, new tests | 120k |
| L5 | Shared editor components (L5a, L5b) | **Narrowed:** its page logic is L9 | 1,500–2,500 touched | 2 × 150k |
| L6 | Logs page logic, storage manager per root (done) | After L8 (`keptLogs.ts`) | 500–900 | 110k |
| L7 | The hub's feed (hub step 3, not the move) | Notes for D46, D53, D34 | new code | hub's |
| L8 | **New:** the journal for resume (D70) | | 300–500 changed, 400 new | 120k |
| L9 | **New:** page logic of loggers and captures (L9a, L9b) | | about 3,000 moved, 300–500 changed | 2 × 130k |
| L10 | **New:** capture builder components | | about 1,050 moved, 200–400 changed | 150k |

### L0. Seams (no move)

- **New files** in `lib/serial/logger/`: `lineFlags.ts` (`CLEAR`, `NOTE`, `SENT`; `lib/serial/store.ts` re-exports
  them), `text.ts` (`escapeRegExp`, `NUMBER`, `JSON_NUMBER`), `source.ts` (`LineSource`: the `LineStore` members the
  logger uses: `first`, `end`, `text`, `textRange`, `time`, `flags`, `deviceTime`, `setDeviceTime`; the `Capture` shape `throttle.ts:7` needs), `root.ts` (`LogRoot { opfs, lockPrefix, idbName, pickerId }`
  with the serial monitor's values as the default; the bench keeps its own root and folder, section 1.1), `testbase.ts`
  (`BASE`, `euZone`, `csvRows` out of `testkit.ts`; no imports but `format.ts`'s types).
- **Changed:** `logger.ts:10`, `:101`, `:713`, `:733`, `:779` (a `LineSource`, not a `LineStore`); `rule.ts:6`, `suggest.ts:10`,
  `format.ts:6`, `valueSpans.ts:5`, `throttle.ts:7` (the tiny modules); `files.ts:43-48`, `journal.ts:72` and `create`,
  `recover.ts` `heldSessions` (a `LogRoot`); `lib/serial/page/folder.ts:7-11`, `keptLogs.ts`, `keptStore.ts` (pass the serial root); `fakefs.ts:7`,
  `:11` (no fire hose, no `testkit.ts`; `lines()` must give the same bytes, `journal.test.ts` counts them); the tests that take
  `BASE`, `euZone` or `csvRows`, the bench's too.
- **New test** `oldData.test.ts`: manifests and journal files as released code wrote them are listed by `scanLogs` with
  today's statuses and kept lengths, then settled and pruned as today. Two fixtures, generated once and never again (as
  `lib/serial/page/oldFormsFixture.ts` is for stored loggers): the serial monitor's by the code at `1e2d669b`, and by the
  code at `8ae9f6a0` a session with a file cut into members, as the bench keeps them. Every later step keeps it.
- **Out:** any move, any harness change. **Done when:** the base; B-RATE-LOG within its budget (`bench-loggers.mjs`,
  a row of `check`); B-JS (`check-bjs.mjs`) not above 119.4 kB. **Built 2026-12-30:** [notes-L0.md](notes-L0.md).

### L1. Move the storage half to `lib/logging/`

- **Moves** (`git mv`): `sink.ts`, `format.ts`, `rotate.ts`, `throttle.ts`, `files.ts`, `journal.ts`, `copy.ts`,
  `recover.ts`, `download.ts`, `fakefs.ts`, `pcclock.ts`, L0's five files, and `copy.test.ts`, `recover.test.ts`,
  `oldData.test.ts`, `pcclock.test.ts`. `journal.test.ts`, `format.test.ts` and `drift.test.ts` stay (they use the `Rig`).
- **Importers** (grep 2026-12-30): 75 non-test files outside the folder (27 in `lib/serial/`, 27 in `lib/bench/`, 12 in
  `components/Serial/`, 4 each in `lib/debuglog/` and `components/Bench/`, 1 in `lib/ui/`, a comment) and 69 test files name
  `logger/*`; of the references, `format` 32, `fakefs` 28, `sink` 22, `journal` 21, `files` 18, `recover` 10, `download` 8,
  `copy` 6, `pcclock` 2, `rotate` 1 are this step's. Comments that name a moved path follow it. The script must also rewrite
  `import('…')` and `typeof import('…')` (`components/Serial/useLogs.ts:20-25` loads `recover` and `copy` that way).
- **Harness:** `scripts/harness/serial/lib.mjs:39`, `:83` (`rootDir` becomes `lib`), `:98` (`loggerTests` from both
  folders), `bundleSerial` (`:129`: module ids get a folder prefix), `check-worker.mjs:32`, `check-s4c.mjs:27`,
  `page/storage-page.js:8-9`, `page/storage-worker.js:6-11`; and `scripts/harness/bench/analysis/fixture.mjs:26`, `:36`.
- **New:** a rule in `scripts/check-repo.mjs` that nothing in `lib/logging/` imports `lib/serial/`, `lib/bench/` or `lib/debuglog/`, with a fixture
  that must fail; `docs/logging/modules.md` (the shared engine's module map: the storage lines leave
  `docs/serial-monitor/modules.md`, which is at 37,137 B; `docs/bench/modules.md:6` names the old folder and has 600 B left).
- **Done when:** the base; `node check.mjs --storage`; `npm run ui` (every area: the worker's chunk must load the moved
  files); B-JS; Instrument control's page check (`scripts/harness/bench/ui/check.mjs`): its worker loads the moved files too.
  **Built 2026-12-30:** [notes-L1.md](notes-L1.md).

### L2. Move the logger and the text-line layer (changed 2026-12-13: D37, D55)

- **Moves:** `logger.ts`, `gate.ts`, `rule.ts`, `capture.ts`, `mods.ts`, `modsCheck.ts`, `template.ts`, and now also
  `steps.ts`, `stepsCompile.ts`, `stepsRun.ts`, `suggest.ts`, `deviceTime.ts`, `valueSpans.ts`; tests `mods.test.ts`,
  `steps.test.ts`.
- **Stay:** `preset.ts` (a simulated device's preset), `testkit.ts` (the `Rig`) and the tests `captures`, `drift`, `format`,
  `gate`, `history`, `journal`, `logger`, `logger.timing`, `rule`, `slow`, `suggest`, `template`. `logger.ts` re-exports
  `fromPreset`: the line goes and its users import `preset.ts`.
- **New test** (in `lib/serial/logger/`): the same lines through the `Rig` and through an array-backed `LineSource`
  give byte-equal text, CSV and JSON files: the engine no longer needs the line store.
- **Keep** the lazy boundaries: `mods.ts` is loaded by the worker (`lib/serial/worker/core.ts:13`) and by
  `lib/logging/page/captureBuild.ts`, never by the page's first load (B-JS). **Done when:** as L1.
  **Built 2026-12-30:** [notes-L2.md](notes-L2.md).

### L3. `LogHost`, the logging protocol and client

**Split on 2026-12-30, both parts built the same day:** L3a is the host and the protocol ([notes-L3a.md](notes-L3a.md)), L3b the
page's client and the read of an open log ([notes-L3b.md](notes-L3b.md)). **L3 is done.**

- `lib/logging/worker/host.ts` takes from `lib/serial/worker/core.ts`: the fields at `:91-99`, `:108-109`, `:117-118`;
  the journal's start (`:171-181`); `armLoggers` (`:595-608`); `loggerOp`, `loggerDest`, `entryOp`, `storageEvent`,
  `folder` (`:612-703`); `folderResume` and `dest` (`:334-338`); the logging part of `dispose` (`:708-711`);
  `loggerInfos` and `values` (`:855-875`). `SerialCore` keeps its calls at `:466`, `:531`, `:559`.
- `lib/logging/worker/protocol.ts` takes `lib/serial/worker/protocol.ts:171-229` (types) and `:237`, `:278-291`
  (commands); the serial protocol re-exports them, so the page's imports stay.
- `lib/logging/worker/client.ts` takes `lib/serial/client.ts:124-125`, `:391`, `:551-582`.
- `lib/serial/worker/openRead.ts` (5,451 B) moves beside the host: it needs only a `Journal` (closes BL612).
- **New test** `host.test.ts`: a host on `fakefs` fed from an array-backed `LineSource`, without `SerialCore`: add,
  start, lines, rotate, stop, destination, folder, forget, dispose.
- **Done when:** the base with `core`, `dest`, `move`, `pause`, `trial` `.test.ts` untouched; `node check.mjs --worker`,
  `--storage`, `--s4c`; `npm run ui`; `npm run perf` (the host adds a call on the hot path). The largest engine step:
  if the brief looks too large, cut it into L3a (host, protocol) and L3b (client, `openRead.ts`).

### L4. Value frames (R10)

- **First** split `logger.ts` (29,044 B): the row writer (`:256-275`, `:509-580`) to `lib/logging/row.ts`.
- Then `ValueFrame`, `LoggerSet.values(frame)`, `Logger.processValues`. CR and LF in a frame's texts become a space
  before the row is written (point 4 of section 2).
- **New tests:** a fake bench source through text, CSV and JSON, rotation, throttle, the time gate; a rate row.
- **Done when:** the base; B-RATE-LOG not lower than before the split. May wait until after the hub's first version.

### L5. The shared editor's components

**Done 2026-12-31.** L5a: [notes-L5a.md](notes-L5a.md); L5b: [notes-L5b.md](notes-L5b.md), with the host whole and what L10, L6 and the hub's page
meet. The serial monitor's side is `loggerHost.tsx` and `SerialLoggerEditor.tsx`.

- **Moves** to `components/Logging/`: `LoggerRow.tsx`, `LoggerCaptures.tsx`, `LogsFolder.tsx`, `DestSection.tsx` (L5a: they take props or
  a few `lo.*` members), then `LoggerEditor.tsx`, `LoggersPanel.tsx` with `LoggerEditorHost` (L5b; research-engine.md
  section 4). The port choice becomes the `sourcePicker` slot; `capabilities.raw` is false in the hub (D55).
- The serial monitor's side of the host goes in a new `components/Serial/loggerHost.ts`, not into `useLoggers.ts`
  (31,537 B). Test ids, word keys and `window.__serialLoggers` (`useLoggers.ts:605`, read by 20 harness scripts) stay.
- **Out:** `LogsView.tsx`, `LogDetails.tsx`, `LogSelection.tsx`, `useLogs.ts`: the hub lists its files from `logTree`.
- **Done when:** the base; `npm run ui`; B-JS ≤ 120 kB; screenshots in Light, Dark and at phone width looked at.

### L6. Logs page logic and the storage manager

**Done 2027-01-01:** [notes-L6.md](notes-L6.md), with what the hub's page can use and what it must make itself. With it the move is done; L4 and L8b wait.

- **Moves** to `lib/logging/page/`: `logs.ts`, `logTree.ts`, `keptLogs.ts`, `keptHook.ts`, `recoverOffer.ts`,
  `folder.ts`, and `keptStore.ts` as a factory per `LogRoot` (all from `lib/serial/page/`), with `keptLogs.test.ts`,
  `logTree.test.ts`, `logs.test.ts`; `lib/ui/storageExtras.ts:33-38` loads one store per root (D36).
- **Done when:** the base; the `ui` areas `ui-logs.mjs`, `ui-recover.mjs`, `ui-folder.mjs`, `ui-files.mjs`.

### L7. The hub's feed (hub plan step 3; listed for the seam only)

- D46, D53: the source side is a tap in the serial worker where new lines reach the loggers (`core.ts:555-565`), fed
  whether or not a logger exists; catch-up reads the line store. D34: `ValueInfo` (`protocol.ts:188`) is the latest
  value per logger and batch, not every row, so a values feed needs frames of its own (after L4).

### L8. The journal for resume (new: D70)

**Split on 2026-12-30:** L8a is the file id (**built the same day:** [notes-L8a.md](notes-L8a.md)), all the hub's first version
needs; L8b is the rest, before the remote link.

Section 4. Every change is behind a `LogRoot` option or an optional field, so `serial/` reads and writes as today.
**Done when:** the base; `node check.mjs --storage`; `oldData.test.ts` untouched; the new tests of section 4.

### L9. Page logic of loggers and captures (new: D37, D55)

- **L9a, the model** (built 2026-12-30: [notes-L9a.md](notes-L9a.md), with what L9b meets): `loggers.ts` (14,645 B; the storage key and the simulated ports stay behind), `loggerCheck.ts`,
  `captureList.ts`, `captureCheck.ts`, `capturePlan.ts`, `captureEdit.ts`. `captureList.ts:13` and `capturePlan.ts`
  import `./tiles`: the tile and watch parts stay in `lib/serial/page/`, and the brief starts with a short research
  note on that cut (**Unsure**: 21 and 18 lines mention tiles or watches). They are in `lib/logging/page/` now.
- **L9b, builder and row** (built 2026-12-30: [notes-L9b.md](notes-L9b.md), with what L5 and L10 meet): `captureBuild.ts`, `captureExamples.ts`, `explain.ts`, `loggerRow.ts`, `loggerValues.ts`,
  `loggerPreview.ts` (it imports `../store`: a `LineSource`). They are in `lib/logging/page/` now.
- **Stay:** `captureMigrate.ts`, `oldFormsFixture.ts`, `tiles.ts`. All paths are in `lib/serial/page/`; tests move by
  the rule above. Framework-free, tests only. **Done when:** the base; `bench-loggers.mjs` (it requires
  `page/capturePlan.js`, `:154`, so `lib.mjs:69` follows the move; since L9a `page/modelPlan.js`).

### L10. Capture builder components (new)

**Done 2026-12-31:** [notes-L10.md](notes-L10.md). The serial monitor's side is `SerialCaptureBuilder.tsx`; the regex trial is in `lib/logging/worker/` now,
and `InspectorFrame.tsx` and `useCaptureEdit.ts` came along.

- **Moves** to `components/Logging/`: `CaptureBuilder.tsx` (23,376 B), `CaptureSteps.tsx`, `CaptureValue.tsx`,
  `CaptureRegex.tsx`, `CaptureLines.tsx`, behind a host for what is serial today: the sample lines (`SourceMirror`,
  `terminalView`; `CaptureBuilder.tsx:49`, `:108`), the worker it starts through `lib/serial/worker/spawn`
  (`:214`), undo and settings. `onTile` becomes optional.
- **Stay:** `CaptureRows.tsx`, `CapturesPanel.tsx`, `CapturesView.tsx` (the list with its tiles). The lazy load at
  `components/Serial/lazy.tsx:73` and the word keys of `lib/ui/i18n/serialCapture.ts` stay.
- **Done when:** the base; `npm run ui` (the builder's areas `ui-v3a`, `ui-v3b`, `ui-v4`, `ui-v6a`, `ui-w5` first); B-JS.

## 4. What the link needs from the journal (L8)

| Need | Code today | Change | Why the link needs it |
| --- | --- | --- | --- |
| A flushed watermark | `journal.ts:317-332`, `:443-446` | `Open.flushed` set to `o.size` only after `flush()` returned; a failed flush keeps `dirty` and reports once; `Journal.flushed(entry)` beside `readable()`, which the copy (`copy.ts:208`) and `openRead.ts:39` keep | `DATA` carries flushed bytes only (protocol §6); else a power loss leaves the receiver ahead of the lab file |
| Never `entry.bytes` | `journal.ts:281`, `:296`; `recover.ts:126` | The sender reads `flushed()` for an open file and the file's size after `released` for a closed one; said in the API, held by a test | The manifest's count is old and the live one unflushed (section 2, point 3) |
| One boundary rule | `download.ts:25-34`, `copy.ts:216-219` | `recordEnd` in a new `records.ts`, used by `keptLength`, the copy's cut and the sender's cap | If sender and recovery disagree, a recovered file looks shorter than `held` and is `replaced` |
| "Awaiting link" | `recover.ts:150`, `:118-120`; `journal.ts:501-508`; `lib/serial/page/keptLogs.ts:73-103` | Optional `JournalEntry.link { awaiting, acked }`; `prune` skips awaiting entries; `forget`, discard and "Clear logs" go through and report the file as abandoned; `noteAcked` beside `noteCopied` (`journal.ts:471`) | Nothing in scope is pruned before it is acknowledged; a visitor's delete sends `EVENT abandoned` |
| Sessions without a manifest | `recover.ts:81-82`, `:156-158` | `LogRoot.keepUnreadable`: `prune` leaves them, `scanLogs` lists their files with sizes | A full disk can break both slots; the bytes may be half sent |
| A file id (**built, L8a**) | `journal.ts:17-47`, `:229-235` | Optional `JournalEntry.fid`: 16 bytes from `crypto.getRandomValues`, set in `open()` when the root asks; the manifest stays `v: 1` | `FILE`'s `id` must survive reloads and sessions; `j000001` repeats in each |
| Torn tail cut on disk | `recover.ts:122-127` | `LogRoot.truncateTorn`: settling an interrupted log cuts the file to `keep` (`truncate` added to `WritableLike`, `files.ts:16-20`, and to `fakefs.ts`); the sender caps reads at the watermark anyway | `HAVE`'s hash of the last min(held, 4096) bytes must meet the same bytes after a crash |
| Reads while writing | `journal.ts:449-468` | None in the engine; a test that `read` up to `flushed()` is stable while writes go on | The page (D33) reads chunks and the tail hash through the worker, as `openRead.ts` does |

New tests (`resume.test.ts`): the watermark lags writes until a flush and never passes a failed one; it is a record
end for text, CSV and JSON; `recordEnd` equals today's `keptLength` at 10,000 random cuts; `prune` keeps awaiting
entries; `forget` reports; an unreadable session is kept with the option and removed without; a torn file is cut to
`keep`; a manifest without `fid` and `link` reads as before.

## 5. Budgets

| File or budget | Today | Touched by | What to do |
| --- | --- | --- | --- |
| B-JS (the serial page's first load) | 116.2 of 120 kB (119.4 before L0) | L2, L5, L10 | **Tight.** 4 kB of room: `format.ts` and `rule.ts` must not import `capture.ts` or `find.ts` again; the sheets a lazy part loads decide the order of every studio tool's styles ([notes-L5b.md](notes-L5b.md)); one file more of the same code costs 1.1 kB ([notes-L9b.md](notes-L9b.md)) |
| `docs/serial-monitor/modules.md` | 30,693 B | every step | L1 and L2 moved the engine's part to `docs/logging/modules.md` |
| `docs/bench/modules.md` | 40,342 B | L1 | 600 B left: a line on the storage gets shorter, never longer |
| `docs/serial-monitor/modules-page.md` | 35,455 B | L5, L6, L9, L10 | The moved parts' lines go to the shared map, never added here |
| `lib/serial/worker/core.ts` | 26,467 B | L3a | Was 33,453 B before L3a |
| `components/Serial/useLoggers.ts` | 31,537 B | L5, L9 | Must not grow: the host's serial side in a new file. 31,123 B since L5a, 30,729 B since L5b, 30,408 B since L10 |
| `lib/logging/logger.ts` | 31,733 B | L0, L2, L4 | **Split before L4** (`row.ts`); L4 adds 3–5 kB (**Unsure**) |
| `lib/serial/client.ts` | 24,615 B | L3b | Was 26,145 B before L3b |
| `components/Logging/LoggerEditor.tsx` | 22,900 B | L5 | Was 24,780 B in `components/Serial/` |
| `components/Logging/CaptureBuilder.tsx` | 22,064 B | L10 | Was 24,070 B in `components/Serial/` |
| `lib/logging/journal.ts` | 24,252 B | L8 | Adds 3–4 kB: fits |

## 6. Order and parallel work

```
L0 → L1 → L2 → L3 ──────────→ L5a → L5b → L10
      │     ├──→ L9a → L9b ──↗
      │     └──→ L4 (any time after L2; not needed before the hub's first version)
      └──→ L8 ──→ L6 (also after L3)                       L7 is the hub's step 3
```

- L0, L1 and L2 run alone: each rewrites imports across the same files.
- After L2, up to three lanes with disjoint files: L3 (`lib/serial/worker/`, `client.ts`), L8 (the storage half, by
  then in `lib/logging/`), L9a then L9b (`lib/serial/page/`). L8 may start right after L1, beside L2.
- L5 needs L3 and L9b. L6 may run beside L5 or L10. L10 runs alone after L5 (both touch `components/Serial/lazy.tsx`
  and B-JS).
- All lanes share one harness lock (`docs/agent-workflow.md`, rules for parallel agents), so `npm test`, builds and
  `ui` runs queue up. Three lanes fit only while all three are engine steps; page steps (L5, L10) go one at a time.
- For the hub's first version (lines, D34): L0–L3, L8's file id, L9, L5, L10, L6. The rest of L8 before the remote
  link (hub step 5); L4 before the bench or a values feed moves onto the shared logger (the bench's first version
  writes its own rows through the storage in place and changes no serial file: bench plan D32, 2026-12-14).

## 7. To agree with the serial monitor's coordinator

- **Answered 2026-12-17 and 2026-12-30** (D86, D103): the steps run without asking other sessions; conflicts are resolved at
  the merge. The branch takes in `main` before each step and is merged when a group of steps is done and checked, so it
  never lives long beside work on Instrument control, which changes these files too (`70eec891`).
- **A freeze:** no serial monitor or Instrument control step touches `lib/logging/`, `lib/serial/logger/`, `lib/serial/worker/core.ts`, `protocol.ts`,
  `client.ts`, the logger and capture files of `lib/serial/page/` and `components/Serial/` while L-steps run; and where
  they run (a branch and worktree of their own, or the serial monitor's).
- **Shared files:** the two module maps (section 5), CLAUDE.md's serial bullet, `scripts/harness/serial/lib.mjs` and
  its page scripts, `scripts/check-repo.mjs`, `lib/ui/storageExtras.ts`, the `lib/ui/i18n/serial*.ts` word files (keys
  stay).
- **Its harness** stays the move's proof: port 3050 and one lock; `pico`, `soak` and `background` once at the end, not
  per step (`pico` needs the owner's click).
- **Storage** (research-engine.md section 6): every key, the OPFS root `serial/`, the lock `serial-journal:`, the
  IndexedDB name and the manifest `v: 1` stay. New manifest fields are optional and never written under `serial/`
  unless the owner chooses so (question 2). L0's `oldData.test.ts` and `oldFormsFixture.ts` are the proof that logs and
  setups kept today still open.
- **B-JS:** who wins back room before L5, or a new number.
- **Decision numbers:** the L-steps take theirs from the Log hub's series (the next free number in decisions-2.md; D101 and D102 are on the branches `log-hub` and `log-hub-lab3`), recorded in their notes.

## 8. Risks

1. **B-JS** (section 5): a lazy boundary moved by accident fails the serial monitor's budget at once.
2. **Harness plumbing** (L1): a wrong module id fails every storage row; run `node check.mjs --storage` first.
3. **The tile cut** (L9a, done): the captures list names tiles; a careless cut changes what `serial.captures` stores.
4. **The hub pulls serial code:** guarded by L1's `check-repo` rule and by the hub's own first-load check.
5. **A serial-visible journal change** (L8): keeping `dirty` after a failed flush retries every 100 ms; the error is
   reported once, and `journal.test.ts` must stay as it is.
6. **Words:** the editor and builder say "port" and "line"; keys stay, a `vocab` picks the few that differ.
7. **Three live tools on one engine** (since 2026-12-14): a fault in a moved file stops Instrument control's logging as well.
   The bench's unit tests and page check are part of L1's bar, and the owner's long runs stay on the published version.

## 9. Questions for the owner (answered 2026-12-13)

**The owner chose the recommended answer to all five (plan D84).**

1. **The hub's captures.** One captures list per tool (the hub gets its own, with the same builder), or captures kept
   inside each logger in the hub? **Recommended: one list per tool**, so the editor is the same code (D13).
2. **Do the serial monitor's own logs get L8's two safety fixes** (sessions without a manifest are kept and listed; a
   failed flush is retried)? **Recommended: yes**, as a serial monitor change its coordinator agrees to: both fix real
   losses, and at most one test's assertion changes.
3. **"Clear logs" while files wait for the link:** delete and leave a short list of abandoned ids for the hub to
   report, or refuse those files? **Recommended: delete and report**: the disk is the visitor's.
4. **Value frames (L4) before the first hub?** **Recommended: after** (D34 builds lines first).
5. **Where the move runs.** **Recommended:** its own branch in the serial monitor's worktree while that tool's phase 2
   waits, with the freeze of section 7.

For the protocol's last check (D75), not the owner: a record longer than 32,768 bytes cannot fit one `DATA`. Say that
the end of what has been sent is always a record end, while a chunk may end anywhere.
