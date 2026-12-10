# Serial monitor: notes from S5d1 (phone layout, no Web Serial, text on the accent, B-JS; 2026-12-09)

Part of milestones.md §S5d, split by the coordinator into S5d1 (this), S5d2 (home card, OG, howto, status note,
Norwegian review; done) and S5d3 (settings in a link, storage manager, open a saved log). Decisions D230–D238.

## What changed

- **Phone sheets (D230, D231).** Below 768 px the shell keeps `data-mode="phone"` (S5a1 mapped it to `narrow`, whose
  overlay rules then beat the sheet rules) and sets `data-sheet` / `data-sheet-size`, so PlotterShell.module.css's
  phone rules (made for the plotter, U5a) turn the left column and the Inspector into bottom sheets. New
  [components/Serial/PhoneSheets.tsx](../../components/Serial/PhoneSheets.tsx): `useSerialSheets` (one sheet at a
  time, half height on opening, the focus to the sheet's title and back to what opened it — or the bar's button —,
  Escape closes when nothing inside took the key), `SheetHead` (drag handle with `sheetAfterSwipe` from
  lib/plotter/shellLayout.ts, size and close buttons) and `PhoneNav` (Ports, Loggers, Inspector). It is the plotter's
  PhoneSheet.tsx in the serial monitor's ids and words; the plotter's file is under its feature freeze and tied to its
  controller, so it was copied, not generalised. SerialShell wraps the left slot in `.sheetBody`
  ([styles/SerialPhone.module.css](../../styles/SerialPhone.module.css)): `display: contents` above 768 px (nothing
  remounts when the width crosses), below it the column fills the sheet, Ports over Loggers and Logs, each scrolling.
  Ports and Loggers open the same left sheet (Loggers scrolls its section into view); Inspector is disabled with its
  reason until a port, a logger being edited or a tile has one. Every opener of the Inspector (Log this value, a tile,
  the status line's port, a logger's edit) opens its sheet through `L.setOpen('right')` as before.
- **Parts on first use (D234).** [components/Serial/lazy.tsx](../../components/Serial/lazy.tsx) loads with
  `next/dynamic`: PortInspector, LoggerEditor, TileInspector (a "Loading the …" note in the Inspector's place after
  150 ms), TermMenu (mounted only while open), SessionReview (new file, out of SessionUi.tsx; mounted only while a file
  is under review), MacroEditor (new file, out of MacroRow.tsx) and Colours ▾ / Marks ▾ (new ReadingPops.tsx, out of
  ReadingTools.tsx; each mounted with its Popover only while open, so the Popover's focus and placing run once the
  content is there). `usePreloadParts` (called by SerialShell) fetches all of them once the page is idle.
- **No Web Serial (D235).** The start screen's note (`serial-no-serial`, now `role="note"`) names Edge, Chrome, Opera,
  Firefox from 151, and that Safari and phone browsers lack it; Port ▾ keeps Connect disabled with a short note under
  it (`serial-menu-no-serial`; the item's title keeps S5d2's `serial.start.noSerial`); the empty Ports panel says it
  in Connect's place (`serial-ports-no-serial`). The examples run as anywhere. S5a1's start screen already hid
  Connect; the menu and the panel said nothing.
- **Text on the accent (D208 finished, D237).** SerialSelect, SerialSend and SerialTerminal now write
  `--pl-accent-ink` on the accent fill (Log this value, Send, typing on, the new-lines pill). Measuring the rest
  showed `--pl-accent-ink` also used as if it were the accent's colour on the panel or the soft accent: the pressed
  `\n` and Echo toggles read 1.0 : 1 in Light, 1.1 in Dark, 1.3 in High Contrast. `.on` (SerialSend, SerialLoggers)
  and the pressed tile pin (SerialValues) now use `--pl-ink`; links, the send prompt, the history label and sent
  lines (`--se-sent`) use `--pl-accent`.
- **Words** in [lib/ui/i18n/serialPhone.ts](../../lib/ui/i18n/serialPhone.ts) (English) and serialPhoneNb.ts
  (Norwegian, loaded only when Norwegian is chosen: `registerI18nNbLoader` in lib/ui/i18nRegister/serial.ts, D236).
- **Harness:** areas `phone` (ui-phone.mjs, 23 rows), `offline` (ui-offline.mjs, 7 rows) and `bjs`
  ([check-bjs.mjs](../../scripts/harness/serial/check-bjs.mjs), the INL & DNL analyser's method: the gzip (level 9)
  of the chunks `/serial-monitor/main` loads that `/text-case/main` does not; alone `node check-bjs.mjs [--out]`).

## B-JS

| Build | B-JS |
|---|---|
| Before S5d1 (the `out/` export of 21:06, without S5d2/S5d3) | 128.2 kB |
| Same tree as S5d1 started, by the moved chunks (editor 5.4, port 4.1, tile 2.0, Colours/Marks 2.8, macro editor 1.6, review 1.6, menu 1.1) | ≈ 146 kB with S5d2's and S5d3's additions |
| Mid-step, with S5d3's work in progress (serialFiles words alone 3.7 kB) | 128.2 kB |
| S5d1's final run, S5d3's work beside it | **123.0 kB** (FAIL, budget 120) |
| Measured share of the Norwegian words in those chunks | **11.8 kB** → ≈ 111 kB with D236 applied |

The last step to the budget is D236 for every serial word file. The brief forbade S5d1 to edit the existing
`lib/ui/i18n/serial*.ts` (S5d2's Norwegian review), so it is left to the coordinator, ready as a script:

```
SKIP=serialFiles node .local/s5d1-split-nb.mjs     # from the worktree root; leave out SKIP once S5d3 is done
```

It moves each file's `nb` into `<stem>Nb.ts` (typed `Record<keyof typeof en, string>`), rewrites translations.ts's
imports and lib/ui/i18nRegister/serial.ts (English registered at once, Norwegian by the loader; a skipped file is
registered with both). Tried on a copy: 9 files split, the output compiles under `tsc --strict`. After it, the
Norwegian arrives a moment after the first paint (as in the plotter and the INL & DNL analyser); area `start`'s
Norwegian row and area `offline`'s wait up to 4 s for it. Also `lib/serial/page/keptStore.ts` (S5d3) imports
serialFiles.ts whole: keep that file together, or have it import only `en`.

## Measured

(`UI_ONLY=… npm run ui`, Edge 158 headless, next start on 3050; screenshots in `.local/serial-shots`.)

| Row | Result |
|---|---|
| phone: 390 px start screen, terminal, Ports/Loggers/Inspector sheets, focus in and back, Escape, following behind | PASS (sheet 464 px high from y 356 above the 48 px bar; focus on "Ports and loggers", back to `serial-nav-ports`) |
| phone: Log this value by the long press's menu (Chromium fires `contextmenu` at a long press) → editor in the Inspector's sheet, Start | PASS (`temp=(?<temp>…)`, editor 390 px wide, no overflow; menu 175–355 px) |
| phone: the Loggers sheet stops and starts the logger; a tile opens its settings; size button full (788 px), drag half, drag closed | PASS |
| phone: Save ▾ (7 items, 161–386 px), find bar, send bar, values strip, status line within 390 and 360 px, page scroll width = viewport | PASS |
| phone: every visible control ≥ 40 × 40 px (page, sheets, Save ▾) | PASS |
| phone: text on the accent (Send, typing on, Log this value, the pill) | Light 6.3, Dark 6.3, High Contrast 16.6 |
| phone: pressed toggles on the soft accent | before 1.0 / 1.1 / 1.3; after 17.9 / 17.0 / 16.4 |
| phone: 360×740, every sheet within the width; back at 1440 px no bar and no sheet | PASS |
| offline: the note (Firefox 151, Safari), Port ▾ note, Ports panel note, examples stream, 390 px, Norwegian | 7 of 7 PASS |
| start, terminal, loggers, values at 1440 px | see "Final run" |

Screenshots: `phone-390-start-light`, `phone-390-terminal-light`, `phone-390-ports-light`, `phone-390-editor-light`,
`phone-390-loggers-light`, `phone-390-tile-light`, `phone-390-inspector-light`, `phone-390-save-light`,
`phone-390-find-light`, `phone-390-accent-hc`, `phone-390-terminal-dark`, `phone-390-ports-dark`,
`phone-360-terminal-light`, `offline-1440-start-light`, `offline-390-start-light`.

## Final run

`UI_ONLY=bjs,start,terminal,loggers,values,phone,offline npm run ui` (241 s): **81 of 82 PASS** — start 9, terminal 13,
loggers 15, values 14 (all at 1440 px), phone 19, offline 7, the session rows — and B-JS **123.0 kB** FAIL (S5d3's
work in progress beside it; 11.8 kB of Norwegian words → about 111 kB once D236's split is run). `npm run verify`
passes (typecheck, 1037 tests, check:repo 9 checks, static export).

## For S6

- **Long lines on a phone (D233):** the terminal neither wraps nor pans sideways (`.scroller` is `overflow-x: hidden`),
  so the end of a line past the width cannot be seen or picked on a phone (the lab board's `T1 … C` sits at about
  x 768). The harness uses the weather station, whose values are in sight. A wrap setting or a sideways pan of the
  layer is a change to terminalView.ts (39.8 kB: split it first).
- The values offer ("Values in these lines … Show them as tiles / Not now") takes two rows at 390 px; the status note
  of S5d2 and the two-row title bar leave the terminal about 340 px at 844 px with no sheet open.
- `serial.start.noSerial` is now only the Port ▾ item's title; the start screen uses `serialPhone.noSerial`.
- B-JS will grow with S5d3's parts: their words (serialFiles, 3.7 kB with Norwegian) and the open-log and storage
  code are candidates for first use as well.

## For the coordinator to merge

### modules.md (the page part, after SerialShell.tsx's line)

- [PhoneSheets.tsx](../../components/Serial/PhoneSheets.tsx) (8 kB, S5d1): below 768 px, `useSerialSheets({ phone,
  leftOpen, rightOpen, setOpen })` → `{ open, size, part, setSize, close, toggle(id, part?) }` (one sheet at a time,
  focus to `[data-sheet-title]` and back, Escape), `SheetHead` (`serial-sheet-head|size|close-<left|right>`,
  `sheetAfterSwipe`), `PhoneNav` (`serial-phone-nav`, `serial-nav-ports|loggers|inspector`); SerialShell sets
  `data-sheet`, `data-sheet-size` and `data-mode="phone"` and wraps the left slot in `.sheetBody`
  ([SerialPhone.module.css](../../styles/SerialPhone.module.css), also the lazy parts' note).
- [lazy.tsx](../../components/Serial/lazy.tsx) (5 kB, S5d1, D234): `next/dynamic` parts — `PortInspector`,
  `LoggerEditor`, `TileInspector` (note `serial-lazy-loading[data-part]` after 150 ms), `TermMenu`, `SessionReview`,
  `MacroEditor`, `ColoursPop`, `MarksPop` — and `usePreloadParts()` (idle fetch). New files split out for it:
  [SessionReview.tsx](../../components/Serial/SessionReview.tsx) (from SessionUi.tsx; mounted while `ss.review`),
  [MacroEditor.tsx](../../components/Serial/MacroEditor.tsx) (from MacroRow.tsx),
  [ReadingPops.tsx](../../components/Serial/ReadingPops.tsx) (`ColoursPop`, `MarksPop`, from ReadingTools.tsx).
- Words: lib/ui/i18n/serialPhone.ts + serialPhoneNb.ts (`serialPhone.*`), the Norwegian by `registerI18nNbLoader`.
- Harness: [ui-phone.mjs](../../scripts/harness/serial/ui-phone.mjs) (area `phone`),
  [ui-offline.mjs](../../scripts/harness/serial/ui-offline.mjs) (area `offline`),
  [check-bjs.mjs](../../scripts/harness/serial/check-bjs.mjs) (area `bjs`, `measureBjs`, `checkBjs`, `B_JS_KB`).

### decisions-build-2.md

| D230 | **Phone sheets:** below 768 px the left column (Ports over Loggers and Logs) and the Inspector are bottom sheets over the terminal, one at a time, on the plotter's pattern (half on opening, full by the size button or a swipe up, a swipe down makes it half or closes it, focus to the title and back, Escape); the shell keeps `data-mode="phone"` so the plotter shell's phone rules apply, and the left slot's wrapper is `display: contents` above 768 px so nothing remounts | Chosen 2026-12-09 (S5d1) | design.md "Phone layout", plotter design.md §9 |
| D231 | **The bottom bar:** Ports, Loggers, Inspector; Ports and Loggers open the same left sheet (as the wide layout's column), Loggers bringing its section into view; Inspector is disabled with its reason until a port, a logger being edited or a tile has one | Chosen 2026-12-09 (S5d1) | design.md names Ports, Loggers and the Inspector; one column keeps one home per control |
| D232 | **Sideways scroll at 390 px:** the page never scrolls sideways; the toolbar row and the values strip scroll inside themselves (design.md "one row swiped sideways"); send bar, find bar and status line fit at 360 px | Chosen 2026-12-09 (S5d1) | Measured in area phone |
| D233 | **Long lines on a phone** are cut at the width (no wrap, no pan) for now; S6 or a backlog item decides | Chosen 2026-12-09 (S5d1) | terminalView.ts is at its 40 kB budget |
| D234 | **Parts on first use:** the port Inspector, logger editor, tile settings, the terminal's menu, the session review, a macro's editor, Colours ▾ and Marks ▾ load with `next/dynamic`, fetched on idle after the first paint; a "Loading the …" note shows in the Inspector's place after 150 ms; menus, popovers and the review mount only while open, so their own focus and placing run with the content there | Chosen 2026-12-09 (S5d1) | B-JS; every wait is shown |
| D235 | **Without Web Serial:** the start screen names Edge, Chrome, Opera, Firefox from 151, and that Safari and phone browsers lack it; Port ▾ keeps Connect disabled with a short note; the empty Ports panel says it in Connect's place; the examples work | Chosen 2026-12-09 (S5d1) | D12, D224 |
| D236 | **Norwegian on first use:** each serial word file's Norwegian moves to `<stem>Nb.ts`, loaded by `registerI18nNbLoader` when Norwegian is chosen (English until it arrives); done for serialPhone, the rest by `.local/s5d1-split-nb.mjs` once the coordinator runs it (−11.8 kB measured) | Chosen 2026-12-09 (S5d1) | As the plotter (P5) and the INL & DNL analyser (V6d) |
| D237 | **Accent colours:** `--pl-accent-ink` only on the accent fill; text on the soft accent (pressed toggles, the tile pin) uses `--pl-ink`; links, the send prompt, the history label and sent lines use `--pl-accent` (the pressed toggles read 1.0 : 1 in Light before) | Chosen 2026-12-09 (S5d1) | D208; measured in area phone |
| D238 | **B-JS's method:** the INL & DNL analyser's — the gzip (level 9) of the chunks `/serial-monitor/main` loads that `/text-case/main` does not — in check-bjs.mjs, area `bjs` of `npm run ui` | Chosen 2026-12-09 (S5d1) | performance.md "As the INL & DNL analyser's budget" |

### plan.md

| S5d1 | Page: phone sheets and bottom bar, the browser without Web Serial, text on the accent, parts on first use and B-JS (D230–D238) | **Done** 2026-12-09 except B-JS ≤ 120 kB (123.0 kB), which needs D236's split (`.local/s5d1-split-nb.mjs`, −11.8 kB) ([notes-S5d1.md](notes-S5d1.md)) |
