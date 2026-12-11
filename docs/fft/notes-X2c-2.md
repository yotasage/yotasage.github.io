# X2c-2 notes: the settings link's card on the start screen

Research: [notes-X2-research.md](notes-X2-research.md) §3.3 "Opened without the file", §6 `link` (d). Before:
[notes-X2c-1.md](notes-X2c-1.md) §4.

## 1. The card

- components/Fft/start/LinkCard.tsx, in the start screen's lazy chunk with its words (lib/ui/i18n/fftStart.ts,
  fftStartNb.ts) and styles (styles/FftStart.module.css `.link*`, the Continue card's accent). FftTool passes only
  useFftSession's `pendingLink` (`name`, `rows`, `bytes`, `fp`, `fix`, `src`; null without a waiting link) and
  `forgetLink`; the first load gains two props and the four-line `forgetLink`.
- Above the drop zone: "This link was made with **name** (16 384 rows, 650 kB). Open it to see the same numbers."
  (rows with `fft.start.rows`/`fmtCount`, size with `fmtBytes`, either left out when the link lacks it).
- **Open from recent files** (primary, first) when `recentMatch` finds a kept entry: name equal and `size` equal to the
  link's `bytes` when given; never for `src` links. The card reads the recent list itself (`loadRecentFiles`) and opens
  through `loadRecentFile` → `StartRecent.onOpen` (= useFftOpen `onOpenRecent`), so X2c-1's `linkOpen` applies the link
  with the open as one entry "Open X with the link's settings". A record that cannot be read shows
  `fft-start-link-problem` and the button goes (the recent list below forgets it on its own next open).
- **Open…** (primary when there is no match) clicks the screen's own file input.
- **×** (`fft-start-link-forget`): `forgetLink()` = `hold(null)` (the state, the ref and `ys.fft.link.v1`) and the link's
  note cleared; the focus goes to Open files… (`fft-start-open`). A reload has no card or note.
- `src` 'pasted' / 'received': `fft.start.link.src` says the data was pasted text / sent from another tool, not a file,
  and that the settings apply to the data opened next with the note's "Use the link's settings anyway" (X2c-1's offer).
- An example's link never waits (`pendingLink` stays null): it opens the example as before.

## 2. Checks

Area `link` (scripts/harness/fft/ui-link.mjs) +8 checks (20): (a)'s card words and the file through the card's Open…
(the file chooser); the pasted link's words; × and a reload; (d) `fromRecent`: a tab of the context that opened the
file, its session removed by a page init script, one click on "Open from recent files" gives the sender's Results list,
strip and Cursors tab to the last character; `nbPhone`: NB words at 390 px, nothing outside the card or sideways, 40 px
buttons; axe (ui-a11y.mjs now exports `axeScan`) at 1440 with a recent match and at 390 in NB: no serious or critical
violation.

Counts: npm test 1190 pass, 0 fail (2 skipped); FFT check 488 PASS, 0 FAIL, 1 XFAIL; FFT ui (whole) 612 PASS, 0 FAIL
(604 rows before, + 8); npm run verify's typecheck, check:repo and build:export pass (its unit tests flaked on plotter
worker timings under other sessions' load; npm test alone passes); B-JS 249.2 kB of 251.475 (unchanged).

## 3. For X2d

- The card is the start screen's only link UI; the chips are outside it. `shots-states` does not yet shoot the card
  (research §6 asks for it with the chips' shots): add a state with a hand-made link (`nbPhone`'s is one).
- The card and the stage's note both speak while a link waits; the note is the one with the "anyway" button.
