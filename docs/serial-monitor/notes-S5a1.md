# Serial monitor: notes from S5a1 (the page: shell, start screen, terminal, 2026-12-09)

What S5a2–S5e need. Rules D80–D89 ([decisions-build.md](decisions-build.md)); files in [modules.md](modules.md),
"The page".

## The shell's slots

`SerialShell` takes plain nodes: `titleBar`, `toolbar`, `left` (S5a1's short `PortsPanel`: S5a2 replaces it with the
whole Ports panel, S5c adds Loggers under it), `stage` (the `Terminal`, with the start screen over it; S5b adds the
send bar and macro row under the terminal, S5c the values strip above it), `right` (`null` = no column; S5a2's
Inspector port section turns it on: pass a node and the right splitter and rail appear, `useSerialLayout` keeps its
width and open state in `serial.layout`), `status`. Below 1024 px the side panels overlay; phone sheets are S5d's.

## How the view is driven

- `SerialTool` owns the client (opened on the first example or port, D84), the sources (`SourceEntry`: id `dev-<id>`
  or `port-<n>`), their states (from the client's `state` events), their mirrors and the active one.
  `window.__serial` gives the harness `client`, `view`, `sources()` and `hub`.
- `TerminalView` (components/Serial/terminalView.ts) draws one mirror at a time: `setSource(mirror)` keeps a
  `ViewWindow` and a `Selection` per source id (`forget(id)` on close). Batches call `schedule()`; nothing else is
  needed per batch. Settings: `setFont(px)`, `setTime({ form, decimals, date, start })`, `setWords`, `setFrozen`.
- **For S5b's find:** `setFind(matcher, currentLine)` paints the occurrences in the drawn rows (highlights
  `serial-find`, `serial-cur`) and the current line's row; scroll to a match with the window (add a `scrollToLine`
  beside `follow()`; the window's `scrollToRow(line, 'center')` plus `invalidate`). Filters need `buildRows`'s
  `lineOf` and the filtered list as the window's rows: the view assumes rows = line numbers today (`frame()` syncs
  `first … end`); give it a row list in `setSource`.
- **For S5c's selection menu:** `onSelect` fires after a click, drag or Shift+key changes the selection;
  `hit(x, y)` gives (line, column); `copy()` copies from the mirror (lines not held are counted in `missing`: long
  selections and copies with times go through the worker, D85). Ctrl+A selects all, Escape clears.
- The open line (`mirror.partial`, a prompt) is drawn as the last row; the store's lines are `first … end − 1`.
- Rows longer than the view are clipped (no horizontal scroll): Wrap (design.md's toolbar) needs rows of varying
  height (notes-S2b "Left for later").

## The settings hub

`hub.set('view', patch, label)` for every change (the toolbar's `setView(hub, t, patch)` makes the words with
`viewLabel`). S5c: set `hub.onCommit = (c) => history.push(c)` and undo with `hub.restore(c.part, c.before)`. Add a
part to `Settings` for the next settings (send bar, macros, colour rules) and keep it in `apply`.

## Words

`lib/ui/i18n/serial.ts` (EN and NB together, `serial.*`), registered by `lib/ui/i18nRegister/serial.ts` and listed in
`lib/ui/translations.ts`. Device names are `serial.dev.<id>` and `serial.dev.<id>.blurb`. Later parts should add
files of their own (`serialPorts.ts`, `serialSend.ts`, …) to keep each under 40 kB.

## Measured (`npm run ui`, Edge 158 headless, next start on 3050)

| Row | Result |
|---|---|
| B-LATENCY at 1 line/s (lab board) | p50 5.5, max 6.7 ms |
| B-LATENCY at B-RATE (fire hose, 10 s) | p50 12.5, p95 19.3, max 23.9 ms (p95 ≤ 20; close to the line: under load it can pass 20) |
| Frames while following at B-RATE | p95 17.0, max 17.1 ms |
| B-SCROLL, 150 wheel steps through 1 M lines (spacer at the 15 M px cap) | p95 17.0, max 17.2 ms |
| B-SCROLL, a thumb drag top to bottom and 60 jumps | p95 16.9, max 17.0 ms; rows in the middle in order after the fetch |

## Screenshots

Not kept in the repo (the 40 kB budget of `check:repo` covers docs; no PNGs live there). `npm run ui` writes them to
`.local/serial-shots` (or `SERIAL_SHOTS`): `start-1440-light`, `terminal-1440-{light,dark,hc}`, `terminal-1024-light`.
Seen in S5a1: the start screen (two lines, Connect a port, seven cards with a "simulated" tag, the privacy line); the
lab board's help text and status lines with the time column in all three themes (white, near-black and black terminal,
the Ports list with a green dot, the status line with port, settings, lines, lines/s and "CRLF (auto)"); at 1024×768
the Ports panel beside the terminal, long lines clipped, and the "1 new line ↓" pill after a selection.

## For S5a2

- The `Port ▾` menu and the start screen call `connectPort` in `SerialTool` (`requestPort`, then 115200 8N1 with DTR
  and RTS on); the profiles (`serial.ports`), the 1200-baud confirmation and the "ask" state are not wired yet.
- The fake serial's GPS slot (2) opens through the worker in area `start`; area `connect` can build on it.
- Another agent's `lib/serial/page/` (history, keys, link, session, tiles, macros) appeared during this step; it was
  not used here. D80's hub and that history should meet in S5c.
