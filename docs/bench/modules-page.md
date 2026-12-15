# Instrument control (`bench`): the page (step P1)

Part of the module map ([modules.md](modules.md)). The page calls only what [modules-worker.md](modules-worker.md)
describes. Decisions and what is open: [notes-P1.md](notes-P1.md); the review of its look and use, with the reasons
for what it changed: [notes-U1.md](notes-U1.md); the owner's first feedback (a card's two faces, pins, units, the
settings panel): [notes-U2.md](notes-U2.md). For visitors: [howto.md](howto.md).

| File | What it does |
| --- | --- |
| `pages/instruments/main.tsx` | The route: PageHead (default OG image, D54), ToolHeader, `BenchTool`. Accent `#0f766e` / `#2dd4bf`. |
| `components/Bench/BenchTool.tsx` | State and effects: support check, the tab lock `bench-page`, the client (after mount), `#sim`, the logging lock `bench-page-logging`, wake lock, hidden-time count, `beforeunload` and route-change question, Add instrument / Connect all / Disconnect all / simulated, alerts, port list, layout, and `guard` (the time a run has logged for once it is longer than the setting's minutes, `stopAfterMs`), handed to everything that would end a log. Holds the view settings (`lib/bench/view/settings.ts`: read from `localStorage` after mount, `update(change)` stores and applies at once), the "Show/Hide details on all cards" button (`data-act="all-faces"`) and the Settings button (`data-act="settings"`). |
| `components/Bench/InstrumentPanel.tsx` | One instrument (memo), a card with two faces (`data-face` front or back on the panel). Always there: model, serial, simulated badge, the logging pill (`data-state` on, hold, off), the trouble mark (`data-act="trouble"`, shown on the front while `troubleCount` > 0; leads to the back), the flip button (`data-act="flip"`, "Details" / "Back to reading", `aria-expanded`, `aria-controls`), status in words, busy lines, the hints (own log, no live output, front panel given back), Start/Stop, front panel, Disconnect / Connect / Forget, the error queue. Front (`StandardFront`, of type `FrontFaceProps`: the extension point for other card looks): the reading in large (`ReadingFormat`; a supply's channels through `FixedFormat`) with its age (`data-stale`), the settings line (function, range, rate, null), the file with its rows, the pinned items (`bench-pins`, each with its × to unpin). Back (`id` = the button's `aria-controls`): every item of `items.ts` with a pin (`data-pin`, `aria-pressed`), the card's pins with "As <level>" and "Use these on every <model>", this instrument's units with what it inherits. Both faces are in one grid cell: the hidden back is `display: none`, the hidden front `visibility: hidden` and `inert`, so a card never gets shorter when turned. `paint` writes only the face that shows. |
| `components/Bench/items.ts` | The table of everything a card can say beyond its reading (`ITEMS`: id, kind, `live`, label, help, text from an `ItemCtx`): rows, rate, size, per hour, file, file rows and size, age, held, missed, faults, connection lost, latency and its maximum, a meter's range choice, null value, trigger and own log, a supply's master, set values, armed and mode per channel, selected channel, firmware, port. `itemsFor(inst)`, `pinnedItems(pins, inst)`, `itemLabel`, `ageOf`, `troubleCount` (missed + faults + connection lost). The back, the pins and later card faces render from it. |
| `components/Bench/SettingsPanel.tsx` | The settings as a section of the Instruments card (`bench-settings`; no dialog): units for the tool and per model, what is pinned per model with "Unpin all", the stop question (on/off, minutes), the sentence that log files stay in base units. Escape or Close closes it. |
| `components/Bench/SessionBar.tsx` | The run's state in large, Start all and at the row's end Stop all (`data-act="stop-all"`, a `Confirm`), elapsed time (from `Snapshot.logSince`) and bytes, the line that instruments which connect join a "Start all" run (`bench-joins`), the note field ("✓ Note written." on its label's line), the long-run advice (always shown, so nothing moves when a run starts) and the was-hidden warning. |
| `components/Bench/FilesList.tsx` | This session's and recovered files: size, state, Download (when released), Delete (quiet, apart from Download) with a question in the row, links to the INL & DNL analyser and the plotter. |
| `components/Bench/Confirm.tsx` | A button that would end a log: acts at once on a short run; when `guard()` gives a time it asks in its own place (`<act>-yes`, `<act>-no`, the keeping answer focused, Escape keeps). Used by Stop all, a panel's Stop logging and Disconnect, Disconnect all and Remove the simulated instruments. |
| `components/Bench/Busy.tsx` | One `BusyView` as a line: what, done of total, seconds so far, about how long is left. |
| `components/Bench/BenchNote.tsx` | The honest note; `bench.note.real` is the sentence about the real run. "Got it, hide this" folds it to one line (`localStorage` `bench.note.hidden`). |
| `components/Bench/live.ts` | `LiveBus` (the client's live map to listeners, plus a 1 s tick), `LiveWriter` (text into `data-live` elements and `flag`, an attribute on the root, each only when changed), `fmtBytes`, `fmtDuration`, `fmtCount`; re-exports the number formats of `lib/bench/view/format.ts`. |
| `styles/Bench.module.css` | Everything, on `--ds-*` tokens; one column on a phone, two from 760 px, four from 1500 px. A panel is a size container: the reading's size is in `cqw`. |
| `lib/ui/i18n/bench.ts`, `lib/ui/i18n/benchView.ts`, `lib/ui/i18nRegister/bench.ts` | The words (`bench.*`), English and Bokmål in one file each; `benchView.ts` has step U2's (`bench.view.*`, `bench.item.*`, `bench.guard.stopOne`). The card's words are `home.tool.bench.*` in `home.ts`. |

## How the numbers reach the screen

`BenchClient.subscribe` calls back on every message. `BenchTool` sets React state only when `view.state` is a new
snapshot (the structure changed); `view.live` goes to `LiveBus.push`. Panels, the session bar and the file list
render empty `data-live` elements and fill them from a listener, so ten messages a second cost a few `textContent`
writes and no render. After every render `LiveWriter.collect` finds the elements again and paints at once.

Test ids: `bench-settings`, `bench-pins`, `bench-file-line`, `bench-note`, `bench-connect`, `bench-sim`, `bench-panel` (`data-status`, `data-logging`), `bench-session`,
`bench-was-hidden`, `bench-files`, `bench-busy`, `bench-joins`.

## Live names

`data-live` on the front: `value`, `unit`, `u1`, `i1`, `u2`, `i2`, `age`, `frows`, and `p:<item id>` for a pinned
live item; in the head `trouble`; on the back `b:<item id>`. Items that are not `live` are rendered by React.

## Browser check (step V1)

`scripts/harness/bench/ui/` (`check.mjs`, `cdp.mjs`, `files.mjs`, README): the page on the simulated bench in the
installed Edge over the DevTools protocol, nothing installed; results in [notes-V1.md](notes-V1.md) and, for the
checks of step G1 (m1–m3, n1–n5, s1), [notes-G1.md](notes-G1.md).
