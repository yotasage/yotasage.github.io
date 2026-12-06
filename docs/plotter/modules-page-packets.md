# Plotter: module map (protocol packet table)

The protocol packet table (N10, BL216, notes-N10.md): the frames of the figure's enabled decoders as a searchable,
virtualised list in the Analysis dock's Packets tab, split from [modules-page.md](modules-page.md) so that file stays
under 40 kB. The decoders' settings keep their one home in the Inspector (Figure › Mode, `inspector/FigureMode.tsx`,
design.md §5); the table only shows and finds frames.

## Engine

- [decoders.ts](../../lib/plotter/decoders.ts) (11 kB; N10): each `DecodedFrame` also carries its fields (`byte`;
  I2C `addr`, `rw`, `ack`, `addrFrame`; CAN `id`, `ext`, `rtr`, `dlc`, `data`; `flags`: FE, CRC, STUFF, FORM, NOACK).
  `decodeCan` reads whole CAN 2.0A/2.0B data and remote frames (hard sync on SOF, bits sampled at their middle, stuff
  bits removed through the CRC, `canCrc15`, CRC delimiter, ACK slot and delimiter; a frame cut off by the end of the
  record is left out) instead of the 11-bit identifier only; its pill label is `ID 0x123 [3] 11 22 33` plus `!CRC` etc.
- [packets.ts](../../lib/plotter/packets.ts) (10 kB, worker side): `packetRow(frame, decoder)` (address/ID, data hex,
  ASCII with `.`, flags ACK/NACK/EXT/RTR and the errors); `PacketTable`: `update(decoders, traces)` decodes each
  enabled decoder once per (protocol, baud, source arrays) with its own slice cache (the renderer's cache in
  render/extras.ts is separate: a figure's frames are decoded twice, once per cache), merges the rows by start time
  (`n` = position) and keeps them while nothing changed; `query(PacketQuery)` filters (every search term in
  protocol, decoder label, address, data, ASCII, flags; protocols, none = all; the last filter kept) and returns one
  page, with `find` (decoder and time ± tolerance: `findRow`) or `row` the page holding that row and its filtered
  position `at` (-1 when filtered out) and whole-table position `hit`.
- [packetView.ts](../../lib/plotter/packetView.ts) (4 kB, what the page imports, without the decoders):
  `PACKET_PROTOCOLS`, `PACKET_LIMITS` (1000 rows a query, 200 characters of search), the `PacketRow`, `PacketQuery`,
  `PacketPage` types, `packetRibbonAt(layout, decoders, px, py)` (the ribbon geometry of
  `drawProtocolDecodersOverlay`: pills 18 px from 6 px, 22 px apart, enabled decoders of that analog subplot in
  figure order; the time under the point and the 8 px least pill width as a tolerance) and `packetZoomRange(row)`
  (the frame in the middle of five frame lengths).
- The core (`worker/core.ts`): request `packets` (`protocol.ts`: `{ job } & PacketQuery`, checked in
  `checkRequest.ts`), answered at once by `result` with a `PacketPage` from the core's one `PacketTable` over the
  document's decoders and resolved traces.
- [packets.test.ts](../../lib/plotter/packets.test.ts) (5 tests): CAN standard, extended and remote frames from the
  test's own encoder (stuffing, CRC-15), a flipped bit as a CRC error, a missing ACK; UART + I2C rows (fields, order,
  the kept rows, filters, pages, `find` and `row`, a hidden row); 100 000 frames built and filtered in time; the
  ribbon hit test; the request check.

## Page

- [PacketTable.tsx](../../components/Plotter/PacketTable.tsx) (12 kB, in AnalysisPanel's lazy chunk): the Packets tab
  (`plotter-packets`): search field (`plotter-packets-search`, 150 ms pause), protocol toggle buttons (`aria-pressed`,
  `data-protocol`), the count "{shown} of {all} frames" (`plotter-packets-count`), a message when no decoder is on, none
  found anything or nothing matches, and the list: one `role=grid` (`plotter-packets-list`, focusable, sticky header
  row, `aria-rowcount`, `aria-activedescendant` on the selected row) whose rows are 24 px high, placed absolutely in a
  spacer as tall as every row; only the visible rows plus 6 either side are in the DOM. Rows come from `plotHost.packets`
  in pages of 200 as they scroll into view (at most two asks in flight; a reply renders again); the pages are dropped
  when the decoders, the data (`traces` identity), the filter or a plot click change. A row click or Enter calls
  `onZoom` with `packetZoomRange` (AnalysisPanel → `sess.setView({ xLim })`, an animated view jump); arrows, Page
  Up/Down, Home and End move the selection. A `focus` (a ribbon click) asks with `find`, selects the row and centres
  it; a frame the filter hides clears the filter and is asked for again by `row`. Rows carry `data-row`, `data-n`,
  `data-t0`, `data-t1`, `data-error`, `data-selected` for the harness.
- [styles/PlotterPackets.module.css](../../styles/PlotterPackets.module.css) (2.8 kB): the bar, the 24 px grid rows
  (columns #, time, protocol, address/ID, data, ASCII, flags; at least 660 px wide, the grid scrolls sideways at phone
  width), the selected and error rows, from the plotter's tokens only.
- Wiring: `dockTabs.tsx` (the Packets tab, `plotter-tab-packets`, and the status line's `plotter-status-tab-packets`);
  `useAnalysisResults.ts` (`AnalysisTab` has `packets`); `AnalysisPanel.tsx` (`packetFocus`, `onZoomPacket`);
  `usePlotterUi.ts` (`packetFocus`, a new object per click); `PlotterRegions.tsx`; `PlotterShell.tsx` (`openPacket`:
  sets the focus and opens the dock on Packets; on a phone the dock is a sheet); `PlotCanvasStage.tsx` and
  `usePlotCanvasPointer.ts` (step 8b of a press: after cursors, items and span edges, before the trace hit, a press on a
  ribbon row calls `onPacketHit`; the zoom and pan tools return earlier); `usePlotHost.ts` (`packets(query)`).
- Text: `plotter.tab.packets` and `plotter.packets.*` in `lib/ui/i18n/plotterStudio.ts` and `plotterStudioNb.ts`.

## Harness

- `fixtures/protocols.mjs`: captures made in memory (never in `fixtures/out`) by the harness's own encoders:
  `protocolCapture()` (a CSV of 0/1 levels: 7 UART bytes at 115200 Bd, 4 SPI bytes, an I2C write of 2 bytes to 0x50,
  a standard and an extended CAN frame at 500 kBd; 16 frames with their expected fields) and `uartFlood(n)` (a VCD of
  `n` UART bytes back to back).
- `ui-packets.mjs`: areas `packets`, `packetsnb` and `packetsbig` (see modules-harness-ui.md).
