# N10: protocol packet table (notes)

Run: Claude (Opus 5.5) on the workstation, 2026-12-06, in the worktree `wt-n10` beside the X4 and E1 steps.
Where the code lives: [modules-page-packets.md](modules-page-packets.md).

## What was built

- **The Packets tab** of the Analysis dock (design.md §5: the decoders' settings keep their one home in the
  Inspector's Figure › Mode; the table shows and finds frames). Columns: number, time, protocol (the decoder's label
  as its tooltip), address/ID, data in hex, ASCII, flags. A search field (every word must appear in the row; 150 ms
  pause) and a toggle button per protocol (none pressed: all); the count "{shown} of {all} frames"; a message when no
  decoder is on, when the decoders found nothing, or when nothing matches. EN and NB.
- **Decoding stays in the data core.** The core answers a new `packets` request (`{ offset, limit, text, protocols,
  find?, row? }`, checked like every request) from one `PacketTable` (lib/plotter/packets.ts) over the document's
  enabled decoders: frames decoded once per decoder settings and source arrays, rows merged by start time, the last
  filter kept. The page asks for pages of 200 rows as they scroll into view, at most two at a time; nothing else of
  the table crosses to the page.
- **Virtualised list**: one `role=grid`, 24 px rows placed absolutely in a spacer as tall as every row, only the
  visible rows and 6 either side in the DOM (22–28 rows with 100 000 frames).
- **Both ways**: a row click or Enter zooms the plot to the frame with the animated view jump of U4b
  (`sess.setView({ xLim })`, the frame in the middle of five frame lengths); a click on a frame of the decoder ribbon
  on the plot (step 8b of a press: after cursors, items and span edges, before the trace hit; not with the zoom and pan
  tools) opens the dock on Packets, selects the frame's row and centres it. A frame the filter hides clears the filter
  first. On a phone the dock is a sheet (U5a), so the click opens the sheet.
- **Keyboard** (U6): the list is one tab stop with `aria-activedescendant`; arrows, Page Up/Down, Home and End move
  the selection and scroll it into view, Enter zooms.
- **Decoder fields**: every `DecodedFrame` now carries its fields (byte, I2C address, direction and ACK, CAN ID,
  data, flags), so the table never parses labels. `decodeCan` used to read only the 11-bit identifier and stop 12 bits
  in; it now reads whole CAN 2.0A and 2.0B data and remote frames (hard sync on SOF, stuff bits removed, DLC, data,
  CRC-15 checked, CRC and ACK delimiters, ACK slot) and flags CRC, STUFF, FORM and NOACK. Its pill on the plot is
  `ID 0x123 [3] 11 22 33` and as long as the frame; UART, SPI and I2C pills are unchanged.

## Checks

- `packets.test.ts` (5 tests): CAN frames from the test's own encoder (stuffing and CRC-15 written there), a flipped
  bit as a CRC error and a missing ACK; UART + I2C rows, order, kept rows, filters, pages, `find`, `row`, a filtered-out
  hit; 100 000 frames built in about 130 ms and filtered in a few ms (Node); the ribbon hit test; the request check.
- `ui-packets.mjs`, areas `packets`, `packetsnb` and `packetsbig`, against captures made in memory by
  `fixtures/protocols.mjs` (its own UART, SPI, I2C and CAN encoders; nothing written to `fixtures/out`, which is
  shared with the main checkout): all 16 frames of the four-protocol CSV with every field; row click → the view holds
  the frame, its middle 0.0 % off centre; ribbon click → row selected and in view; filters 3/2/1 rows; hidden frame →
  filter cleared; keys; Norwegian. 100 000 UART frames: listed 68 ms after the tab opened; a scroll of 1200 px per
  animation frame over 300 frames (15 000 rows) under a Chromium trace: main-thread work per frame p50 4.1 ms, p95
  5.7 ms, max 21.7 ms, longest task 14.1 ms, rAF p95 17.4 ms; the rows all filled after.
- `ui-status` now expects six dock tabs on the status line.

## Notes for later steps

- **Two decode caches.** The renderer decodes in render/extras.ts (`runDecoder`, its own cache) and the table in
  packets.ts (its own); each figure's frames are decoded twice, once per cache. render/* was left alone because E1
  rewrites it; once E1 is in, `drawProtocolDecodersOverlay` can read the frames from the core's `PacketTable`
  (`decoderChannels` there is the same channel choice as `runDecoder`).
- The ribbon geometry (6 px top, 18 px pills, 4 px gaps, 8 px least width) is copied in `packetView.ts`
  (`packetRibbonAt`); if E1 or a later step moves the ribbon, change both or make the renderer export it.
- A new decoder starts at 115200 Bd whatever its protocol (`inspector/FigureMode.tsx`); a CAN decoder needs its
  baud typed in (the harness types 500000). Choosing CAN could set 500 kBd; left for a step that touches the Inspector.
- The SPI decoder has no chip-select field in the Inspector (`channels.cs` is read when present); no CS column.
- The table selects one frame; it does not highlight it on the plot (render/* untouched). The zoom centres it.
