# Serial monitor: notes from S5d2 (publishing: home card, Open Graph image, howto, status note, Norwegian, 2026-12-09)

The publishing half of milestones.md §S5d, split by the coordinator (S5d1 does the phone sheets, settings in a link and
the storage manager). Decisions D220–D226 (below, for decisions-build-2.md).

## What changed

- **Home card** (D221). `lib/ui/toolCatalog.ts`: `serial` in Electronics after EM simulation (`/serial-monitor/main`,
  icon `serial`, accent `#4f46e5` / `#818cf8` as the page's `useDesignSystemPage`, aliases and search keywords such as
  uart, com, putty, arduino, pico, seriell). Words `home.tool.serial.{title,category,desc,tags}` in
  `lib/ui/i18n/home.ts` (EN and NB). `lib/ui/uiModules.test.ts` counts 31 tools, 9 in Electronics (the catalogue's
  comment said 7 but held 8). `scripts/check-repo.mjs`: D88's `CARD_LATER` skip is gone, so the card check covers the
  route again.
- **Open Graph image** (D222). `public/og/serial-monitor.png`, 1200 × 630, 160 kB, in the Python playground card's
  style: the site pill, "Serial Monitor" in the page's indigo, the tagline, three chips, and a window of the tool (the
  lab board's title, three tiles with sparklines, timestamped lines with the captured `31.25` marked, the send bar).
  Made as an HTML page with the self-hosted Inter and JetBrains Mono and shot by headless Edge through the serial
  harness's `playwright-core` (no new software); the HTML is not kept in the repo (the other cards' sources are not
  either). `pages/serial-monitor/main.tsx` points PageHead at it.
- **Status note** (D220). `components/Serial/SerialNote.tsx` with `styles/SerialNote.module.css` and its words in
  `lib/ui/i18n/serialNote.ts` (registered in `translations.ts` and `i18nRegister/serial.ts`): one slim line under the
  title bar ("New." and what it does, cut with an ellipsis when narrow) and a "What is checked" button that opens two
  short paragraphs (how it is checked; what is not done yet) and closes with "Less". `SerialTool.tsx` passes it beside
  the title bar in the shell's `titleBar` slot (one line, plus the import). Rendered on the server too.
  **Its "Not yet" line names S5d1's work (phone layout, settings in a link, the size of the browser's logs):
  S5d1 or S6 must shorten it when those land.**
- **howto.md** (`docs/serial-monitor/howto.md`, after `docs/inl-dnl/howto.md`): what it does, the first minute with the
  lab board, connecting a real port (Edge/Chrome/Opera, Firefox 151+ and its add-on), logging (Log this value, Record,
  the editor, Saves to, Reconnect folder, Firefox's downloads, Logs, keep awake, recovery), the values strip, find,
  filters, colour rules, bookmarks, macros and the send bar, saving and opening sessions and the terminal, keys,
  limits. Facts from the notes and the page's own words.
- **The browser without Web Serial** (D224): `serial.start.noSerial` (EN and NB) named Edge, Chrome and Opera only;
  it now adds Firefox from version 151 (D12). S5d1 owns the rest of that message.
- **Norwegian review** (D223) of `serial.ts`, `serialPorts.ts`, `serialSend.ts`, `serialSelect.ts`,
  `serialLoggers.ts`, `serialValues.ts`, `serialLogs.ts`: 95 Norwegian strings changed (no key added or removed; English
  unchanged except D224). The harness's one Norwegian check ("Prøv et eksempel") is unchanged.

### Howto lines that describe S5e2

S5e2 was committed (9c2c4e48) while this step ran, so these lines were checked against `notes-S5e2.md` and
`serialSession.ts` rather than its brief: "If a tab is closed or crashes while logging…" (Logging, last bullet; D195,
D196) and the whole "Saving and opening" section (D198, D200, D202–D204). The coordinator may check them again.

## Norwegian glossary (D223)

| English | Bokmål | Note |
|---|---|---|
| serial port | serieport | the hardware; "en seriell USB-enhet / USB-adapter" for the device |
| Serial monitor, serial engine | Seriellmonitor, seriellmotoren | the tool's own names keep "seriell-" |
| logger (the thing) | logger, loggeren, loggere, loggerne | |
| log (what it writes) | logg, loggen; **loggfil, loggfiler** in the plural | "Logs" (the section) is **Loggfiler**: "Logger" read as "loggers" beside "Loggere" |
| Record | Ta opp, opptak | |
| capture | fangst, fangster | |
| tile, values strip | flis, verdistripen | |
| timestamps, time column | tidsstempler, tidskolonnen | "Kopier med tidsstempler" |
| line end | linjeslutt | |
| escapes | escape-koder | |
| send pacing | sendetempo | |
| break | break-signal | |
| clear codes | skjermtømming | was "tømmekoder" |
| lines kept, scrollback | linjer som beholdes, historikk | |
| match / matches | passer / treff | |
| start / stop rule | startvilkåret / stoppvilkåret | |
| rotation | rotasjon | |
| fold / unfold | fell sammen / fold ut | was "brett" |
| stale | utdatert | was "gammel" |
| worker | bakgrunnstråd | no English left |
| Space, Escape (keys) | mellomromstasten, Esc | |
| bytes | byte (plural unchanged) | "Rå byte" |
| Inspector | inspektøren (lower case in running text) | |
| example | eksempelet | not "eksemplet" |
| auto | auto | kept: "Auto (CRLF)" reads as Norwegian too |

Endings: the -en forms throughout (filen, linjen; "fila", "linja" are gone). Ellipses keep the space before "…" as
the files already did.

**For S5e2's words (not reviewed here, `serialSession.ts`):** `serialSession.part.loggers` is "Logger" (should be
"Loggere"), `serialSession.rec.title` "Logger fra et tidligere besøk" (should be "Loggfiler fra …"), and
`serialSession.rec.dismissTitle` says "i Logger" (should be "i Loggfiler", the section's new name).

## Checks

- `npm run check:repo`: 9 of 9 pass with D88's skip gone (routes, cards and OG; EN/NB parity).
- `npm run typecheck`: passes (inside `npm run verify`).
- `npm test`: 1025 of 1027 in the second run; the failures are not this step's: run 1 had only the plotter's timing
  test `sliced.test` (slice 11.2 ms > 10 ms under load), run 2 `serial/logger/history.test` (6699 ≠ 49999) and
  `serial/port.test` (a pacing piece at 10.6 ms) while S5d1 was editing `lib/serial/view/time.ts` and the page beside
  it; run 1 passed both. Nothing in `lib/serial/` was touched here.
- `npm run build:export`: 69 routes, static export verified (twice).
- Seen in headless Edge on `out/` (a static server on 3051, stopped): the home card (Electronics, icon, words, five
  tags) at 1440 and 390 in Light and Dark; the note is one line of 25 px at 1440 (85 px open) and 41 px at 390 (the
  shell's 40 px touch target; 185 px open), no page errors; `og:image` is `/og/serial-monitor.png`.

## For the coordinator to merge

### modules.md (the page part)

- S5d2, publishing: `components/Serial/SerialNote.tsx` (the status note under the title bar, `data-testid`
  `serial-note`, `serial-note-more`; D220), `styles/SerialNote.module.css`, `lib/ui/i18n/serialNote.ts`;
  `public/og/serial-monitor.png` (D222); the home card in `lib/ui/toolCatalog.ts` and `home.tool.serial.*` in
  `lib/ui/i18n/home.ts` (D221); the visitors' guide `docs/serial-monitor/howto.md`. In the route's line, replace
  "PageHead (`/og/home.png` until S5d)" with "PageHead (`/og/serial-monitor.png`)".

### decisions-build-2.md

| D220 | **The status note:** one slim line in the shell's title-bar slot under the title bar ("New." and what the tool does, an ellipsis when narrow) with "What is checked" opening how it is checked and what is not done yet; not dismissable, its open state not kept; words in `serialNote.ts`, rendered on the server | Chosen 2026-12-09 (S5d2) | CLAUDE.md's honest note; a studio tool fills the window, so the note takes one line and nothing hides it for good |
| D221 | **The home card:** Electronics, after EM simulation; accent `#4f46e5` / `#818cf8`, the page's own `useDesignSystemPage` colours as every other card; tags Web Serial, regex loggers · CSV, value tiles, filters · colour rules, macros · simulated devices | Chosen 2026-12-09 (S5d2) | Each card's accent matches its page |
| D222 | **The Open Graph image:** a designed card in the Python playground's style (title, tagline, chips, a window of the tool with tiles and timestamped lines), made from HTML with the self-hosted fonts and shot at 1200 × 630 by headless Edge through the harness's playwright-core; 160 kB | Chosen 2026-12-09 (S5d2) | docs/sharing/plan.md S2: legible at 400 px, the visual as the hero, ≤ 200 kB; a live screenshot shows small terminal text |
| D223 | **Norwegian terms:** serieport for the port, "seriell-" in the tool's own names, logger/loggere for the thing and logg/loggfiler for what it writes, the Logs section "Loggfiler", -en endings, tidsstempler, skjermtømming, start-/stoppvilkåret, fell sammen/fold ut, utdatert, bakgrunnstråd, Esc and mellomromstasten; the glossary in notes-S5d2.md | Chosen 2026-12-09 (S5d2) | One term for one thing; "Logger" beside "Loggere" read as the same word |
| D224 | **The browser without Web Serial** names Firefox from version 151 beside Edge, Chrome and Opera (EN and NB) | Chosen 2026-12-09 (S5d2) | D12; the text left Firefox out |
| D225 | **The home page's counts:** `uiModules.test.ts` expects 31 tools and 9 in Electronics; the catalogue's comment says 9 | Chosen 2026-12-09 (S5d2) | The card added; the comment had said 7 for 8 |
| D226 | **howto.md** follows docs/inl-dnl/howto.md (what it does, a first minute with the lab board, then a section per task, keys, limits), from the notes and the page's words, not the code | Chosen 2026-12-09 (S5d2) | The brief; a visitor's page |

### plan.md

| S5d2 | Page: home card, Open Graph image, howto.md, status note, Norwegian review (D220–D226) | **Done** 2026-12-09 ([notes-S5d2.md](notes-S5d2.md)) |

Also: the "Files" table in plan.md can list `howto.md` ("For visitors: what the tool does and how to use it").
CLAUDE.md's first line lists the site's tools; "serial monitor" joins it when the branch is merged.
