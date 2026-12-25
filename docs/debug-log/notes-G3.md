# Step G3: Instrument control's page (notes)

Built 2026-12-17 on `bench-ui`: the page side of the opt-in debug log, and "Reconnect after a reload" (owner,
plan.md). Module map: [modules.md](modules.md), "The page (G3)"; for visitors: [howto.md](howto.md).

## What was built

- **Settings' "Debug log" card** (`components/Bench/DebugLogCard.tsx`): what it is (a local record, never sent; to
  download from Files and attach yourself), that it is off in every new tab and kept on across a reload of the tab;
  a tick per category with its line in plain words (`lib/ui/i18n/benchDebug.ts`, English and Bokmål), the defaults of
  G1 (all but idle and the SCPI trace), the SCPI trace tagged Large, idle tagged Asks the browser; Start, Stop, the
  file, size, lines, what the cap removed, the summary so far (folded), Show in Files and the guide.
- **The chip** in the run bar while on (`DebugChip`, "Debug log on · 2.71 kB", the size as the run bar's
  `fmtBytes`): its panel has the file, "Kept on across a reload of this tab" when so, Open its settings and Stop.
- **The page's probes**: `pageProbes({ source: 'page' })` but idle, into a `DebugRelay` whose `post` is
  `client.debugRelay`, started after `debugStart` resolves and stopped before `debugStop`; idle's `IdleProbe` is added
  with the detector the visitor allowed. The hook (`components/Bench/debugLog.ts`, `useDebugLog`) lives in BenchTool,
  so the log runs whichever view shows.
- **Files**: a debug file has the tag "Debug log" (`data-kind="debug"`, dotted), "being written (Debug log on)" and
  the reason Download and Delete are off while written; no Save to the folder; Combine lists data files only, as
  before.
- **Copy debug**: one more part, "The debug log's state and summary" (`DebugParts.debugLog`, ticked by default):
  the file's name, state, size, lines, categories and the summary lines, never a line of the log.
- **On across a reload** (answer 2): `sessionStorage` `bench.debugLog` (`{ v, on, categories, since }`), written at
  Start and on a tick while on, removed at Stop and when the page is left inside the site. After a reload of the tab,
  `resume` sends `debugStart` again after `client.start()` (and the simulated bench), before any connect, so the
  reconnect is in the new file. The old file stays listed (`interrupted`: the reload's shutdown does not finish its
  stop).
- **Reconnect after a reload**: `BenchSettings.reconnect` (on by default, `true` for settings stored before it),
  Settings' connection card beside Connect on load (`#bench-set-reconnect`), `sessionStorage` `bench.connected`
  (`{ v, keys }`: the instruments starting, connected, paused, lost, not answering or frozen), and a new worker
  command `reconnect { keys }` (protocol 8, `client.reconnect`).

## Decisions

1. **Kept state is read only after a reload of the tool's own page** (`carriesOver` in `lib/bench/view/session.ts`):
   the navigation entry's type is `reload` (or the tab was discarded and brought back) and its URL is this page. A
   page reached by a link, the back button or a duplicated tab (which copies `sessionStorage`) starts as a new visit
   and clears what it found; so does a reload of another page of the site followed by a move to this one.
2. **The worker connects only the keys asked for.** After a reload the worker knows no instrument yet, so
   `connect(key)` would refuse; and a scan opens every port nobody is known on, so a key filter alone would connect
   all of them. `reconnect` sets `PortScan.want`: a port whose instrument is not wanted is given `SYST:LOC` and
   closed, as a hidden one is (`LinkRouter.adopt`'s `skip`, `Adopted` `skipped`), and its port is `released` (as
   after a Disconnect), which automatic looks leave alone. `want` holds for the automatic looks after it (a wanted
   instrument plugged in later comes back) until Connect all, Add instrument or the simulated bench clear it. Only
   the sources that can hold a key are armed: a remembered key (every real instrument bound is remembered, D14) arms
   the real ports, any other the simulated bench, so no real port is opened to bring back simulated instruments.
3. **Never both connects:** with Connect on load on, its "Connect all" runs and `reconnect` does not.
4. **The keys are written only once the reload's own reconnect is done** (or at once when there is none), so the
   snapshots of a page still connecting do not overwrite them with fewer keys. With the setting off nothing is kept.
5. **The wait** of a reconnect is the scan's own `connecting` wait in the page's tray (from 150 ms), as every
   connect's; the note "Reconnected after the reload (setting)." with Change leads to the setting.
6. **Idle after a reload:** started again only if `navigator.permissions` says `idle-detection` is still granted
   (no click is needed then); otherwise it is dropped from the categories and the tick says why.
7. **Download all** does not exist on this page (the plan's line assumed one); every file, the debug files with
   them, is downloaded from its own row.

## Checks

Node 22.24.0.

- Unit tests: `lib/bench/view/session.test.ts` (3: the on-state, the keys, `carriesOver`),
  `lib/bench/worker/reconnect.test.ts` (2: after a new worker on the same storage, `reconnect([M1, S1])` binds those
  two only; M2 got only `*IDN?` and `SYST:LOC`, and the ports of M2 and S2 are `released`; 65 s of automatic looks keep
  to the two; Connect all brings all four; an empty list or a key not remembered opens no port; every line allowed),
  a settings test for `reconnect`, a format test for Copy debug's part. Every bench, debuglog and trend unit test:
  **289 of 289 pass** (15 s).
- `npm run typecheck` and `npm run check:repo` pass (EN/NB parity, 40 kB budget).
- Browser: `npm run build:export`, `out/` served on 127.0.0.1:3061, `check.mjs --c6 --g3`: **21 of 21 pass**
  (a1, a2, rm1–rm6, g1–g12, a4 no console errors): the card and nothing in OPFS, `sessionStorage` or the worker before
  Start; idle refused and allowed; the chip whole with the rail folded; the file in Files with Download refused while
  written, then downloaded with the page's relayed lines and the summary; Copy debug's part; a reload keeps it on with
  a new file; 390 × 844 without sideways scroll; a new tab starts off; reconnect brings back exactly the two of four
  that were connected; with Connect on load, one Connect all; the setting off reconnects nothing.
- Not run, as asked: the full `check.mjs`, `--serial`, npm test, verify and the perf checks (the coordinator's run).

## Open points

- A crash of the whole browser that restores its tabs may give a navigation type other than `reload` (not checked),
  so the debug log and the instruments may not come back by themselves then; F5, the browser's reload, a crashed tab's
  Reload and a discarded tab do.
- The reconnect's wait is not asserted by the harness (the simulated bench connects in under 150 ms).
