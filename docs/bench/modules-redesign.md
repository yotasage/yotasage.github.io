# Instrument control (`bench`): the redesigned page (branch `ui-fable`)

Part of the module map ([modules.md](modules.md)); it says what the UI redesign of 2026-12-16 changed in
[modules-page.md](modules-page.md), which still describes each component's hooks. The design, with its reasons, is
`DESIGN.md` beside the branch's `REPORT.md`. For visitors: [howto.md](howto.md) ("Finding your way").

## The frame

| File | What it does |
| --- | --- |
| `pages/instruments/main.tsx` | The route. The site's `ToolHeader` is no longer used here (it is not changed); the page's root class is `BenchFrame.module.css`'s `.page`. On a phone the body gets a bottom padding for the views' bar. |
| `components/Bench/BenchTool.tsx` | State and effects as before, and the frame: `AppBar`, the run bar (`SessionBar`), the messages (`frame.notices`), and five views as `section[role="tabpanel"][data-bench-view]` (`hidden` unless shown). Instruments, Files and Clocks stay mounted; Diagnostics and Settings are mounted while shown. The view shown is kept in `sessionStorage` `bench.tab`. It measures the site's footer into `--bn-footer` on the page's root, so the shell is the window less the footer and the document does not scroll (a phone's scrolls). `DiagOpenContext.diagnostics(key)` goes to the Diagnostics view on that instrument; `toMeterFiles(key)` opens a meter's inspector at its files. The waits that were at the top of the page are a tray at the view's lower left (`frame.tray`). |
| `components/Bench/frame/AppBar.tsx` | The page's own top bar: home, the tool's mark and name, the honest note folded (`BenchNote`), the tabs (`role="tablist"`, `data-tab`, arrow keys, Home, End; Diagnostics and Settings keep `data-act="diagnostics"` / `"settings"`; the count of new warnings on Diagnostics, a dot on Files while files are written), and the site's theme, language, search (Ctrl K), share and settings on the site's hooks. `BenchTab`, `BENCH_TABS`, `tabId`, `viewId`. |
| `components/Bench/frame/Popover.tsx` | A button that opens a small panel under itself (a sheet on a phone): `kind` chip, icon, text or tag; `keep` leaves the panel in the page while closed (`hidden`); Escape, a press outside or the button closes it. |
| `components/Bench/frame/HelpNote.tsx` | An explanation behind an `i` at the end of its part's title line (a native `<details>`). |
| `components/Bench/frame/icons.tsx` | The page's icons as inline SVG (`Icon`, `IconName`). |
| `components/Bench/SessionBar.tsx` | The run bar (`bench-session`): state, elapsed time, size, "n of m logging", the chips `run-stop` (the run's `StopField`), `run-note` (the note form), `run-about` (the advice, `bench-joins`), `run-hidden` (`bench-was-hidden`), `run-dropped` (`bench-stop-dropped`), `run-warnings` (to Diagnostics), Start all with its size tag and Stop all. `LogStrip` is a phone's strip above the views' bar. |
| `components/Bench/BenchNote.tsx` | `BenchNote`: the "Read-only" tag that opens the note; `NoteText` (the note in full, or `short`) for Settings and the first visit. |

## The Instruments view

| File | What it does |
| --- | --- |
| `components/Bench/InstrumentsView.tsx` | The view's bar (`bench-connect`: Add instrument, Connect all, Disconnect all, the simulated instruments behind the "Simulated" tag `sim-note` while they are on, `bench-col-done`; at the right a place for the bench view's controls, the look switch and Cards or Bench), the ports that need a word, and the stage: the cards in rows of equal length (`useColumns`: as many as fit at 300 px, evened out over the rows), or `BenchDeck`, or the first visit's panel. `onInspect(key, open)` keeps one inspector open at a time (the settings' `backs` holds at most one key). It measures the stage's edges into `--bn-stage-top` and `--bn-stage-bottom` for the inspector. |
| `components/Bench/InstrumentPanel.tsx` | A card: one skeleton for both looks (head of two lines with the state's mark, the display, one status line, pins, one row of actions). `data-tone` (go, warn, bad, away) draws its top edge; `data-face` is `back` while its inspector is open. `StandardFront` is the tool's own readout in the display's 5 : 3 shape. The front is always written (it is in sight beside the inspector). |
| `components/Bench/Inspector.tsx` | One instrument's details (what a card's back and the bench view's details held), used by the cards and the bench view: `aside[data-face="back"]` inside the card's article (`bench-deck-details` in the bench view), fixed to the window at the stage's right; under 1100 px over the view, on a phone a sheet. The items' list is always in the page; the heavier parts are mounted while open. `inspector-close`, Escape. |
| `components/Bench/BenchDeck.tsx` | The bench view. Its controls are portalled into the view's bar (`slot`); the legend is behind `deck-legend`; `front-details` toggles the shared inspector at any density (`deck-details` and single mode's own details are gone). |

## The other views

| File | What it does |
| --- | --- |
| `components/Bench/FilesList.tsx` | The Files view: the log files (the folder's line at their head; this session's and the recovered ones as two groups of one list that scrolls inside its panel), `CombineFiles` as a panel beside it, and "Files on a meter" with a button per HMC8012 (`meter-files`) to its inspector. |
| `components/Bench/Clocks.tsx` | The Clocks view: a row per instrument with its offset in words and as a mark on one axis round this computer's clock (`axisScale`), Check clocks and Set clocks in the view's bar. `ClockLine` is unchanged. |
| `components/Bench/DiagnosticsDialog.tsx` | The Diagnostics view (a `div[role="region"]`, no dialog): the instruments as a column, the windowed table filling the rest, an opened entry under it, Acknowledge and Copy debug in the view's bar. |
| `components/Bench/SettingsPanel.tsx` | The Settings view: cards for Display, Logging, Connection and pins, Instruments that differ, About this tool (`NoteText`, Copy debug, the guide). |

## Styles

| File | What it holds |
| --- | --- |
| `styles/BenchFrame.module.css` | The page's tokens (`--bn-*`: light, dark, high contrast) and their hand-over to the older parts through the site's `--ds-*` names inside the page; the shell, the top bar, the tabs, chips, tags, popovers, the run bar, messages, a view's bar, a panel, the help note; the middle widths and the phone. |
| `styles/Bench.module.css` | The shared controls (buttons, fields, the in-place question, waits, marks), the warnings block, pins and items, the files list, the settings cards, a phone's log strip. |
| `styles/BenchCard.module.css` | The stage, the cards' grid, a card, the Standard look, the first visit, the ports' lines, the inspector. |
| `styles/BenchViews.module.css` | The Files and Clocks views. |
| `styles/BenchLooks.module.css` | The Screen look (one 5 : 3 shape on a card, every size in the card's width) and the bar's switches. |
| `styles/BenchDeck.module.css`, `BenchDiag.module.css`, `BenchTools.module.css` | As before, on the new tokens: the bench view (a front's line in the cards' language), the Diagnostics view and the page's dialogs, the inspector's small parts. |

A rule worth knowing: every scrolling box of the page is positioned (`position: relative`), because words placed out
of flow for a screen reader would otherwise escape its clipping and make the document scroll.

Words: `lib/ui/i18n/benchFrame.ts` (English and Bokmål), registered in `lib/ui/i18nRegister/bench.ts` and
`lib/ui/translations.ts`. The default card look is `screen` (`lib/bench/view/settings.ts`).
