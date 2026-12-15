# Instrument control (`bench`): the page (step P1)

Part of the module map ([modules.md](modules.md)). The page calls only what [modules-worker.md](modules-worker.md)
describes. Decisions and what is open: [notes-P1.md](notes-P1.md). For visitors: [howto.md](howto.md).

| File | What it does |
| --- | --- |
| `pages/instruments/main.tsx` | The route: PageHead (default OG image, D54), ToolHeader, `BenchTool`. Accent `#0f766e` / `#2dd4bf`. |
| `components/Bench/BenchTool.tsx` | State and effects: support check, the tab lock `bench-page`, the client (after mount), `#sim`, the logging lock `bench-page-logging`, wake lock, hidden-time count, `beforeunload` and route-change question, Add instrument / Connect all / Disconnect all / simulated, alerts, port list, layout. |
| `components/Bench/InstrumentPanel.tsx` | One instrument (memo): identity, status in words, meter or supply reading and state, logging numbers ("Rows a second" from `rowsPerSecond` while it logs, else "Readings a second" from `perSecond`; `data-rate` says which), Start/Stop (enabled by `loggable`), front panel, Disconnect, Connect for one disconnected by hand (`connect(key)`), Forget, error queue. |
| `components/Bench/SessionBar.tsx` | Start all / Stop all, elapsed time (from `Snapshot.logSince`) and bytes, the line that instruments which connect join a "Start all" run (`bench-joins`), the note field, the long-run and was-hidden warnings. |
| `components/Bench/FilesList.tsx` | This session's and recovered files: size, state, Download (when released), Delete with a question in the row, links to the INL & DNL analyser and the plotter. |
| `components/Bench/Busy.tsx` | One `BusyView` as a line: what, done of total, seconds so far, about how long is left. |
| `components/Bench/BenchNote.tsx` | The honest note; `bench.note.real` is the sentence about the real run. |
| `components/Bench/live.ts` | `LiveBus` (the client's live map to listeners, plus a 1 s tick), `LiveWriter` (text into `data-live` elements, only when changed), `unitOf`, `fmtValue`, `fmtShort`, `fmtBytes`, `fmtDuration`, `fmtCount`. |
| `styles/Bench.module.css` | Everything, on `--ds-*` tokens; one column on a phone, two from 760 px, four from 1500 px. |
| `lib/ui/i18n/bench.ts`, `lib/ui/i18nRegister/bench.ts` | The words (`bench.*`), English and Bokmål in one file. The card's words are `home.tool.bench.*` in `home.ts`. |

## How the numbers reach the screen

`BenchClient.subscribe` calls back on every message. `BenchTool` sets React state only when `view.state` is a new
snapshot (the structure changed); `view.live` goes to `LiveBus.push`. Panels, the session bar and the file list
render empty `data-live` elements and fill them from a listener, so ten messages a second cost a few `textContent`
writes and no render. After every render `LiveWriter.collect` finds the elements again and paints at once.

Test ids: `bench-note`, `bench-connect`, `bench-sim`, `bench-panel` (`data-status`, `data-logging`), `bench-session`,
`bench-was-hidden`, `bench-files`, `bench-busy`, `bench-joins`.

## Browser check (step V1)

`scripts/harness/bench/ui/` (`check.mjs`, `cdp.mjs`, `files.mjs`, README): the page on the simulated bench in the
installed Edge over the DevTools protocol, nothing installed; results in [notes-V1.md](notes-V1.md) and, for the
checks of step G1 (m1–m3, n1–n5, s1), [notes-G1.md](notes-G1.md).
