# Notes of step W4: the tiles' meter view (R41)

Step W4 of [feedback-3.md](feedback-3.md), from the research in [notes-W4r.md](notes-W4r.md). Decisions D680–D689
([decisions-build-8.md](decisions-build-8.md)), backlog BL660–BL664 ([../backlog/other.md](../backlog/other.md)),
module map "The meter view (W4)" in [modules-page-2.md](modules-page-2.md).

## What was built

- **▣ at the values strip's end** (after "+ Lines/s", INL's four-box icon, tooltip "Show the values as meters") lifts
  the strip's tiles over the stage as meters, as in the FFT tool and the INL & DNL analyser: a head line "Meter view ·
  SCOM1" (or "· 2 ports") with ▣ pressed (✕) and "← Back to terminal", then the same tiles in a grid in the largest
  type that lets every tile's widest value fit (FFT's `meterLayout`). A card: its name (W5's own name when it has
  one), the value with its unit after it (`25.14 °C`), the window's min/max/mean (wrapping to a second line when wider
  than the card), the age or what it waits for (with several ports, "SCOM1 · just now"), the sparkline across the card.
- **Per strip, one undo entry each way, kept in `serial.tiles`** (a reload keeps it; strips kept before read as off);
  not in session files or links (a view, as the fold). Removing the last tile ends it in the same entry. The fold is
  untouched by it.
- **Leaving:** Escape (from the stage or the page, not from the Inspector, a sheet, a dialog or a field), the head's ▣,
  "Back to terminal", or undo. Ctrl+F, Ctrl+Shift+F, Ctrl+B and Alt+↑/↓ do nothing while it shows; undo, macros' F-keys
  and the text size work. The key map lists Esc for it.
- **Under it** the find and filter bars, terminal, send bar, macro row and start page stay mounted and laid out but
  hidden, so ports read, loggers write and the terminal's scroll is as it was. A session's recover note or review above
  the strip stays in view. With no port or log open (a fresh reload) the start page shows and the meter waits for the
  first port; with ports open and the terminal closed (W6), the meter lifts over the start page and leaving returns there.
- **Waiting and stale:** "–" with "Waits for SCOM2" in the lines' ink; stale faded as on the strip with "· stale" in the
  warning colour; in High Contrast full ink and a dashed warning border.
- `lib/studio/meterLayout.ts`: FFT's `METER`, `unitBelow`, `meterLayout` moved unchanged (D684); `lib/fft/stripView.ts`
  re-exports them, so the FFT tool behaves as before.
- B-JS: the switch took the first load to 120.0 kB; 57 words of `serialSend.ts` that only lazy parts read moved to
  `serialReadParts.ts` (+ Nb), registered by those parts (D688): **119.3 kB**.

## Checks

- `lib/serial/page/tileMeter.test.ts` (5 tests, pass alone): the switch is one sealed undo entry each way (undo, undo,
  redo), kept and read by a new hub, off writes no field, a no-change switch is no entry; independent of the fold; the
  last tile removed ends it with one undo bringing both back; shown only with a tile and a port; old forms, the array
  form and `meter: "yes"/1/null/false/{}` read as off; a session file carries no meter. With keyMap, stripMeter (FFT's
  meter tests, through the re-export) and values tests: 27 of 27.
- `UI_ONLY=values,phone,keys,bjs npm run ui`: **136 rows, 136 PASS** (200 s; a first run had 4 FAIL, all the harness's
  own: the undo title ends in "(Ctrl+Z)", a live loop that stopped at its first read, and the stats line of the
  25000000 card overflowing at 390 px, a real fault fixed by D686's wrap). ui-w4.mjs's 13 rows: the switch (2 of 2
  cards, head "Meter view · SCOM1", focus on ▣, terminal hidden, undo word, kept); live (T1 25.05 → 25.10, values 1 →
  2, lines 22 → 23); 1440 px: 113 px type, 25000000 whole, no card overflowing; Ctrl+F/B do nothing; Escape (focus back
  on the strip's ▣); undo/redo flip; ▣ and Back; waiting, stale, "2 ports", "SCOM1 ·"; contrasts (Light value 17.9,
  name 7.6, age 6.4, waits 7.6, stale age 3.2; Dark 17.0/6.9/6.0/6.9/10.6; HC 21.0/19.3/14.2/19.3/15.9, HC stale
  opacity 1 and dashed); a reload keeps it (start page first, meter once the lab board opens); 390 px: 58 px type,
  fits, head in view, a tap opens Inspector › Tile in its sheet over the meter; the key map lists Esc. B-JS 119.3 kB.
- Screenshots looked at: `.local/serial-shots/w4-meter-1440-{light,dark,hc}.png`, `w4-meter-390-{light,dark,tile}.png`.
- Meter chunk: 2.7 kB gzip (6.1 kB) and its CSS; imported from `lib/fft/stripView.ts` it was 2.2 + 14.0 kB.
- `npm run verify`: passed (typecheck both configs; unit tests 2046, 2043 pass, 3 skipped; check:repo; build:export, 70
  routes). Serial `npm run check`: 172 rows, 169 PASS, 0 FAIL, 3 SKIP. The FFT tool's `npm run check` (for the moved
  helpers; this worktree's FFT harness has no node_modules, so its `check.mjs` ran with the FFT worktree's tsx, nothing
  installed): 825 rows, PASS 792, FAIL 0, XFAIL 1 (BL347, as before), NOTE 32.

## Left

BL660 (the send bar in view under the meter), BL661 (a key), BL662 (min/max since start), BL663 (which tiles, a
spotlight card), BL664 (+ Tile and the tile settings from the meter's head).

## For W7

- **Guide** (the values chapter), English: "**Meter view.** ▣ at the end of the values strip shows every tile as a
  large meter over the terminal: the name, the value with its unit, the window's min, max and mean, how long ago it
  came, and the sparkline. The type grows to fill the space. Ports and loggers go on running underneath. Escape, ▣ or
  Back to terminal returns; undo works too, and the page remembers the choice." Norwegian: "**Målervisning.** ▣ i enden
  av verdistripen viser hver flis som en stor måler over terminalen: navnet, verdien med enhet, min, maks og snitt i
  vinduet, hvor lenge siden den kom, og kurven. Skriften vokser til å fylle plassen. Portene og loggerne går videre
  under. Escape, ▣ eller Tilbake til terminalen går tilbake; angre virker også, og siden husker valget."
- **howto.md** (the values part): "Press ▣ at the strip's end to see the values as big meters, for a bench across the
  room; Escape brings the terminal back."
- The status note may name the meter view among what is checked (ui-w4.mjs).
