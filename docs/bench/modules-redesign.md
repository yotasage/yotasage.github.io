# Instrument control (`bench`): the redesigned page (branch `ui-fable`)

Part of the module map ([modules.md](modules.md)); it says what the UI redesign of 2026-12-16 changed in
[modules-page.md](modules-page.md), which still describes each component's hooks. The design, with its reasons, is
`DESIGN.md` beside the branch's `REPORT.md`. For visitors: [howto.md](howto.md) ("Finding your way").

## The frame

| File | What it does |
| --- | --- |
| `pages/instruments/main.tsx` | The route. The site's `ToolHeader` is no longer used here (it is not changed); the page's root class is `BenchFrame.module.css`'s `.page`. On a phone the body gets a bottom padding for the views' bar. |
| `components/Bench/BenchTool.tsx` | State and effects as before, and the frame: `AppBar` across the top, under it `.body`: the `Rail` at the left and `.main` with the run bar (`SessionBar`), the messages (`frame.notices`), and five views as `section[role="tabpanel"][data-bench-view]` (`hidden` unless shown). Instruments, Files and Clocks stay mounted; Diagnostics and Settings are mounted while shown. The view shown is kept in `sessionStorage` `bench.tab`. It measures the site's footer into `--bn-footer` on the page's root, so the shell is the window less the footer and the document does not scroll (a phone's scrolls). `DiagOpenContext.diagnostics(key)` goes to the Diagnostics view on that instrument; `toMeterFiles(key)` opens a meter's inspector at its files; `toInstrument(key)` (the rail's roster) opens an instrument's inspector in the Instruments view. The waits that were at the top of the page are a tray at the view's lower left (`frame.tray`). |
| `components/Bench/frame/AppBar.tsx` | The page's own top bar: home, the tool's mark and name, the honest note folded (`BenchNote`), and the site's search (Ctrl K; outlined, `.search`, from the Opus redesign), share and settings on the site's hooks. `BenchTab`, `BENCH_TABS`, `tabId`, `viewId`. The views, theme and language moved to the rail (C1). |
| `components/Bench/frame/Rail.tsx` | C1, from Gemini's variant B: the left rail. The tabs (`role="tablist"`, `data-tab`, arrow keys up/down and left/right, Home, End; Diagnostics and Settings keep `data-act="diagnostics"` / `"settings"`; the count of new warnings on Diagnostics, a dot on Files while files are written), the roster (`button[data-roster][data-status]`, `data-logging`, `aria-current` on the inspected one; a press calls `onInstrument`), the site's theme and language at its foot, and the fold button (`data-act="rail-fold"`, `aria-expanded`). `data-rail` is `auto` (folds at ≤ 1366 px), `open` or `folded`, kept in `localStorage` `bench.rail`; choosing what the window would choose goes back to `auto`. On a phone the rail is `display: contents` and only its tabs are left, the views' bar at the bottom. |
| `components/Bench/frame/Popover.tsx` | A button that opens a small panel under itself (a sheet on a phone): `kind` chip, icon, text or tag; `keep` leaves the panel in the page while closed (`hidden`); Escape, a press outside or the button closes it. |
| `components/Bench/frame/HelpNote.tsx` | An explanation behind an `i` at the end of its part's title line (a native `<details>`). |
| `components/Bench/frame/icons.tsx` | The page's icons as inline SVG (`Icon`, `IconName`). |
| `components/Bench/SessionBar.tsx` | The run bar (`bench-session`), arranged as Gemini's (C2): at the left the state ("Logging for" and the time, or "Not logging"), after a rule the size written and "n of m logging" ("n of m connected" while nothing logs, Fable's), then what needs a look: `run-warnings` ("N new warnings", to Diagnostics), `run-hidden` (`bench-was-hidden`), `run-dropped` (`bench-stop-dropped`); pushed right the run's tools `run-stop` (the run's `StopField`), `run-note` (the note form), `run-about` (the advice, `bench-joins`), their panels lined up with their right edge; after a rule Start all with its size tag and Stop all, whose long-run question takes the bar. While logging the bar's left is tinted green over the green line. On a phone: the state and the button that can be pressed, under them the warnings and the tools as a row that scrolls sideways. `LogStrip` is a phone's strip above the views' bar. |
| `components/Bench/BenchNote.tsx` | `BenchNote`: the "Read-only" tag that opens the note; `NoteText` (the note in full, or `short`) for Settings and the first visit. |

## The Instruments view

| File | What it does |
| --- | --- |
| `components/Bench/InstrumentsView.tsx` | The view's bar (`bench-connect`: Add instrument, Connect all, Disconnect all, the simulated instruments behind the "Simulated" tag `sim-note` while they are on, `bench-col-done`; at the right a place for the bench view's controls, the look switch and Cards or Bench), the ports that need a word, and the stage: the cards in rows of equal length (`useColumns`: as many as fit at 300 px, evened out over the rows), or `BenchDeck`, or the first visit's panel. `onInspect(key, open)` keeps one inspector open at a time (the settings' `backs` holds at most one key). It measures the stage's edges into `--bn-stage-top` and `--bn-stage-bottom` for the inspector. |
| `components/Bench/InstrumentPanel.tsx` | A card: one skeleton for both looks (head of two lines with the state's mark, the display, one status line, pins, one row of actions). `data-tone` (go, warn, bad, away) draws its top edge; `data-face` is `back` while its inspector is open. `StandardFront` is the tool's own readout in the display's 5 : 3 shape; a supply's channels are rows as on its Screen look (C5: CH1 above CH2, each its name with CV or CC and a trip, volts and amperes side by side, the set values under them). The front is always written (it is in sight beside the inspector). |
| `components/Bench/Inspector.tsx` | One instrument's details (what a card's back and the bench view's details held), used by the cards and the bench view: `aside[data-face="back"]` inside the card's article (`bench-deck-details` in the bench view), fixed to the window at the stage's right; under 1100 px over the view, on a phone a sheet. The items' list is always in the page; the heavier parts are mounted while open. `inspector-close`, Escape. |
| `components/Bench/BenchDeck.tsx` | The bench view. Its controls are portalled into the view's bar (`slot`); the legend is behind `deck-legend`; `front-details` toggles the shared inspector at any density (`deck-details` and single mode's own details are gone). |

## The other views

| File | What it does |
| --- | --- |
| `components/Bench/FilesList.tsx` | The Files view, arranged as Gemini's (C3): under the view's bar the copy to a folder (`FolderBar`) as a card across the top; under it at the left "Log files" with their count, this session's and the recovered ones as two groups of one list (`#bench-files`, the only `h3` heads the recovered group, with its explanation as text) that scrolls inside its panel, each line led by its kind as a tag that is also the line's first words (a data file's model, then its serial); at the right `CombineFiles`, "Analyse logs" (the INL & DNL analyser and the plotter as two tiles; they left the view's bar) and "Files on a meter", a row per HMC8012 with its state's mark, name and `meter-files` (Browse files) to its inspector. |
| `components/Bench/Clocks.tsx` | The Clocks view, arranged as Opus's (C4): Check clocks and Set clocks in the view's bar (on a phone the bar wraps, the two buttons on a line under the title), the `clocks` wait right under it; a row per instrument (`ClockRow`, `li[data-key][data-status]`): name and serial with its state as the rail says it, the offset in large tabular figures ("+15.716 s", `−` behind) over `ClockText`, a mark and a bar on a scale round this computer's time (`axisScale`, one scale for every row; ends "20 s behind" and "20 s ahead", "This computer" in the middle), its own Check clock and its refusal; "What the offsets mean" as a panel under the rows. `ClockLine` is unchanged. |
| `components/Bench/DiagnosticsDialog.tsx` | The Diagnostics view (a `div[role="region"]`, no dialog): the instruments as a column, the windowed table filling the rest, an opened entry under it, Acknowledge and Copy debug in the view's bar. |
| `components/Bench/SettingsPanel.tsx` | The Settings view: cards for Display, Logging, Connection and pins, Instruments that differ, About this tool (`NoteText`, Copy debug, the guide). |

## Styles

| File | What it holds |
| --- | --- |
| `styles/BenchFrame.module.css` | The page's tokens (`--bn-*`: light, dark, high contrast) and their hand-over to the older parts through the site's `--ds-*` names inside the page; the shell (`.body`, `.main`), the top bar, the outlined search, chips, tags, popovers, the run bar (`.run`: `.runLeft`, `.runFacts`, `.runAlerts`, `.runTools`, `.runEnd`; `--bn-run` 52 px), messages, a view's bar, a panel, the help note; the middle widths and the phone. |
| `styles/BenchRail.module.css` | The rail (C1): 200 px, 60 px folded (a container query on the rail's own width, so the folded look is written once), the tabs, the roster's marks, the foot; on a phone the views' bar at the bottom. |
| `styles/Bench.module.css` | The shared controls (buttons, fields, the in-place question, waits, marks), the warnings block, pins and items, the files list, the settings cards, a phone's log strip. |
| `styles/BenchCard.module.css` | The stage, the cards' grid, a card (8 px at its sides, C5), the Standard look (the supply's rows: `.channels`, `.channel`, `.pair`), the first visit, the ports' lines, the inspector. |
| `styles/BenchViews.module.css` | The Files view (C3: the folder's card, the list's panel and group heads, the kind tags, the tool tiles, the meters' rows) and the Clocks view (C4: `.clockPage` up to 1180 px wide, `.clockList`, `.clockRow`, `.clockBig`, the `.scale` parts; in high contrast the bar to the mark is solid, C5). |
| `styles/BenchLooks.module.css` | The Screen look (one 5 : 3 shape on a card, every size in the card's width; the reading is `min(16.2cqw, 96cqw / --rc)` and may reach 1.5cqw into the display's side margins, in both looks, C5) and the bar's switches. |
| `styles/BenchDeck.module.css`, `BenchDiag.module.css`, `BenchTools.module.css` | As before, on the new tokens: the bench view (a front's line in the cards' language), the Diagnostics view and the page's dialogs, the inspector's small parts. |

A rule worth knowing: every scrolling box of the page is positioned (`position: relative`), because words placed out
of flow for a screen reader would otherwise escape its clipping and make the document scroll.

Words: `lib/ui/i18n/benchFrame.ts` (English and Bokmål), registered in `lib/ui/i18nRegister/bench.ts` and
`lib/ui/translations.ts`. The default card look is `screen` (`lib/bench/view/settings.ts`).
