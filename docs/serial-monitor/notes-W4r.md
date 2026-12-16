# Notes from step W4r: research for R41, the tiles' meter view

**Done**: feedback-3.md W4r. Research only, no code. R41: the owner wants the values strip's tiles shown in a
**meter view**, as in the FFT tool and the INL & DNL analyser (CLAUDE.md: the studio tools look and work as one).
This note says what the two meter views are, how the serial monitor's tiles work today, a design for W4, the plan of
the code step and the open questions with a recommended answer each. Decisions for W4 take D680–D689.

## 1. The meter look in the two studio tools

Both tools have a **headline strip** of tiles above their chart, and a toggle at the strip's end that **lifts the strip
over the whole stage** (absolute, `inset: 0`, the chart mounted and untouched underneath) and lays the same tiles out in
a grid in the largest type that lets the longest value fit. Again, "Back to …" or Escape give the chart back as it was.

### FFT (U4d-2b, D38; docs/fft/notes-U4d-2b.md, docs/fft/modules-page-panels.md lines 112–141)

- **Component** `components/Fft/HeadlineStrip.tsx` (19.8 kB), a lazy part (`components/Fft/lazy.tsx`, fetched at start by
  `preloadHeadlineStrip`, a `.hold` band of the strip's height until then). Styles `styles/FftStrip.module.css` (13.1 kB,
  meter rules at lines 433–575), loaded with the chunk only.
- **Toggle** ▣ `fft-strip-meter` (`aria-pressed`) between Customize… and ▴ collapse. **One undo entry each way**
  ("Headline strip: meter view", "…: back to the plot"); `StripDoc.meter` kept in `ys.fft.strip.v1` and the session, a
  reload opens in the meter view. Meter and collapse exclude each other (`setMeter` clears `collapsed`). No key of its
  own (U6 later gave it key 6); Escape closes it unless a dialog, menu, listbox or sheet has the focus; the focus stays
  on ▣ in its new place. The plot's keys are left out under the meter view.
- **Meter view**: a head line `fft-meter-name` ("Meter view of <file>", "· vs …" with a reference), Customize…, ▣
  pressed and "← Back to plot" (`.back`: 1 px `--pl-line-strong` border, `--pl-panel-raised`, weight 600); then the
  grid `fft-meter` (`grid-template-columns: repeat(var(--cols), minmax(0, 1fr))`, `grid-auto-rows: minmax(0, 1fr)`,
  gap 8 px, padding `--pl-space-2`) of the **same tiles** without their ⋮ menu; the stage's other children `inert`.
- **A card**: label (`max(13px, 0.3 × --mf)`, ellipsis), value in JetBrains Mono weight 600 at `--mf` line height 1.1,
  unit at 0.42 em after 0.3 em (a unit of more than four characters on its own line under the number), sub-line and
  difference at `max(13px, 0.26 × --mf)`. A limit's verdict: `li[data-verdict]` pass|fail|na, the status colour as the
  border with a 3 px stripe and a tint, "✓ Pass"/"✗ Fail" with only the symbol coloured.
- **Type**: `meterLayout(w, h, tiles, lines)` in `lib/fft/stripView.ts` lines 499–546 (with `METER` = `{ unit: 0.42,
  label: 0.3, sub: 0.26, min: 13, padX: 16, padY: 10, max: 240, gap: 8 }` and `unitBelow`): every column count is
  tried, a value is 0.6 em a character (monospace, no canvas measuring), the largest value size that fits every tile
  wins, times 0.97. `--cols`/`--mf` set outside React on resize. Measured: 96 px type at 1440×900 (2 × 3, six tiles),
  79 px at 1280×800, **32 px at 390×844** (2 × 3; width-bound). Unit tests `lib/fft/stripMeter.test.ts`.
- **Cost of importing `meterLayout` unchanged**: `stripView.ts` imports `./format` (which imports
  `lib/dsp/windows`' `WINDOW_CATALOGUE`), `./resultsWords`, `./tonePair`, `./strip` (together ≈ 60 kB of source). Only
  four pure exports are needed; whether the bundler drops the rest from a serial chunk is not known without a build.

### INL & DNL analyser (phase 6, H2a–H2c, D40–D46; components/Inl/HeadlineStrip.tsx header lines 1–22)

- **Component** `components/Inl/HeadlineStrip.tsx` (25.5 kB), a `lazyPart` held by `HeadlineSlot.tsx`; styles
  `styles/InlHeadline.module.css` (7.4 kB) and **`styles/InlHeadMeter.module.css`** (4.4 kB: tools column, meter view,
  "only the strip's chunk loads this file, so the first load's class map does not grow", D46).
- **Toggle** `inl-headline-meter` (the icon four boxes `M2 4h5v4H2zM9 4h5v4H9zM2 10h5v3H2zM9 10h5v3H9z`, an ✕ while
  pressed; title `inl.head.meter`/`meterOff`) stacked above Customize… at the strip's end. The meter flag is **a view
  without an undo entry** (`setHeadFlags`, kept in `inl.headline.v1`, D43, D45) — unlike FFT.
- **Meter view** (lines 356–404 and 411–470): the section gets `m.meter` (`position: absolute; inset: 0; z-index: 20`,
  grid `'head tools' auto 'row row' 1fr`, background `--pl-canvas`), a head `inl-head-meter-name` (source name 15 px
  600, the reference in `--pl-ink-2`), the row turned into a grid of near-square cells. A spacer of the strip's height
  keeps the chart in place; the stage's scroll is saved, set to 0 and `overflow: hidden` while it shows; Escape in the
  capture phase, not while typing or with a menu open, not on the Theory tab.
- **Type**: `meterFit(w, h, values, family)` (lines 83–139) measures with a canvas in the value's own font, tries the
  rest (unit, uncertainty) beside the number and under it, prefers squarer cells on a tie; label `--lf` =
  clamp(13, 0.24 fs, 26), sub-line `--sf` = clamp(12, 0.2 fs, 22). The meter CSS restyles the strip's tiles **by
  `data-testid` selectors with `!important`** (`[data-testid='inl-head-tile']`, `inl-head-value`, `inl-head-sub`), so
  the strip's own module is untouched.
- At 390 px: `data-phone` gives the strip 73 px and snaps tiles one per swipe; the meter view uses the same fit.

### What is generic

Neither component can be imported unchanged: both are tied to their tool's data (figures, presets, limits, references,
rail homes) and their CSS selects their own class names and test ids. BL309 (one shared strip for FFT and INL) and
BL464 (a studio kit) are not built; there is no `lib/studio/` yet. What is generic: **FFT's `meterLayout` + `METER` +
`unitBelow`** (pure, monospace-based, suits the serial tiles whose values are JetBrains Mono `--pl-mono`), the **look**
(head line, Back button, grid, value 600 mono at the fitted size, unit at 0.42 em, label 0.3, lines 0.26 never under
13 px, tile border and stripe colours from `--pl-*` tokens, which already switch for Light, Dark and High Contrast) and
INL's **technique** of restyling the strip's own tile DOM from a lazily loaded CSS module by attribute selectors.

## 2. The serial monitor's tiles today

- **Spec** (`lib/serial/page/tiles.ts` lines 22–84): `PortTileSpec` = `TileLook` (`id`, `label`, `unit`, `decimals`,
  `si`, `staleMs`, `windowMs?`, `hide?: ('min'|'max'|'mean'|'spark')[]`) + `port` (D130 key), `portName`, `value` (a
  name in `serial.captures`); `CounterTileSpec` (`source`, `counts: 'lines'|'bytes'`, `label`). The strip holds
  `StripTileSpec` = the two.
- **View** (`tileView`, lines 431–470): `state` none|number|text, the formatted value with its SI prefix, `age` (ms since
  the last match), `stale` (after `staleMs` or 3 × the median interval), window stats (min/max/mean over `windowMs`,
  default 60 s or the last 100) and `total` (since start; computed by `TileStats` but **not painted** today).
- **Drawing** (`components/Serial/tileBoard.ts`, D167): React draws each tile's frame once per change of the list;
  `TileBoard` paints at 4 Hz outside React into the frame's `[data-f=value|unit|min|max|mean|spark|age|note]` parts and
  sets `data-state`/`data-stale` on the frame. `bind(id, el)` (lines 86–95) is the ref callback: **one element per tile
  id**, rebinding resets what was shown. W1 (D651): `put()` (lines 181–205) keeps `Rt.wide` (most characters the value
  and unit showed) as their `min-width` in `ch` (capped at 20), a text over 20 characters gets its whole text as title.
  Waiting: value "–" in `--pl-ink-3`, the `note` part "Waits for COM11" / no such value / no match yet (`noteOf`).
  Stale: value and spark at opacity 0.55, the age line "12 s ago · stale" in `--pl-warn`.
- **Strip** (`components/Serial/ValuesStrip.tsx`, 8.1 kB, **in the first load**, rendered in `SerialTool.tsx` line 465
  as the stage's third child, before FindBar, FilterBar, Terminal, SendBar, MacroRow, StartScreen): the offer, then a
  row `[▾ fold] [tiles, one row scrolling sideways at any width] [+ Tile] [+ Lines/s]`. A tile is a `<button
  data-testid=serial-tile data-id data-kind aria-pressed>` with label, value (`b` 600 22/26 px mono) + unit, spark
  (80 × 24), stats line and age/note; a click selects it and opens Inspector › Tile. Folded (`collapsed`): one line of
  chips (label and value). Colour: `--se-tile-c` from a logger of the port that picks the value, as the 3 px left
  border and the spark. Styles `styles/SerialValues.module.css` (6.1 kB), tokens only.
- **Kept**: the hub part `tiles` = `TilesSettings { list, collapsed }` (`lib/serial/settings.ts` lines 118–122, default
  line 139), localStorage `serial.tiles` through `TILES_CODEC` (`lib/serial/page/tilesCodec.ts`, read in
  `lib/serial/page/model.ts` `keptParts` line 45–49). Session files and links carry **the list only**
  (`session.ts` line 75, `sessionApply.ts` line 47): `collapsed` is a kept view, not setup.
- **Undo** (`components/Serial/useValues.ts` lines 128–175): `commit(patch, label)` → `hub.set('tiles', patch, label)`
  then `history.seal()`: every change is one entry with words from `serialValues.undo.*`; `setCollapsed` (line 175)
  is the model for a meter toggle.
- **Budget**: B-JS 119.2–119.4 kB of 120 (notes-W3.md line 29). The toggle may go in the first load (a button and a flag,
  ≈ 0.2 kB); the meter view's code, CSS and words must be a lazy part (`components/Serial/lazy.tsx`, `dynamic(…,
  { ssr: false, loading: <Loading part=…> })`, words registered by the part as `lib/ui/i18nRegister/serialTile.ts`
  does, S6e D332).
- The stage (`styles/PlotterShell.module.css` lines 270–276) is `position: relative`, so an absolute meter covers it.

## 3. Design for W4

**Per strip** (both studio tools are per strip; a per-tile choice has no meaning when the meter shows every tile).

### The switch, its keeping and undo

- **▣ Meter view** `serial-values-meter` (`aria-pressed`, INL's four-box icon, an ✕ while pressed as INL) at the
  **row's end**, after "+ Tile" and "+ Lines/s", shown whenever the strip has a tile. Title "Show the values as
  meters" / "Back to the terminal". Not in the toolbar and not in Inspector › Tile (one home per control, design.md;
  FFT and INL have it on the strip only).
- **Kept** as `meter?: true` in `TilesSettings` beside `collapsed` (optional, so the other places that build a
  `TilesSettings` need no change); `writeTiles` writes it only when on, `readAnyTiles`/`readTiles`/`keptParts` read it.
  A reload opens in the meter view (as FFT). **Not** in session files or links (like `collapsed`).
- **Undo**: one entry each way, as FFT (R41 asks for undo; INL's no-entry view is the exception):
  `serialValues.undo.meterOn` "Showed the values as meters", `meterOff` "Back to the values strip".
- **Independent of folding**: the meter shows the full tiles whatever `collapsed` is; leaving it returns to the strip as
  it was (FFT excludes the two because its collapse hides the strip to a 6 px bar; the serial fold keeps the tiles).
- Removing the **last tile** while the meter shows turns the meter off in the same undo entry (else a later first tile
  would open straight into a meter).

### What shows

- The section `serial-values[data-meter]` lifted over the stage: `position: absolute; inset: 0; z-index` above the
  terminal's overlays but under the Inspector sheet and dialogs; background `--pl-panel` (the strip's), tiles
  `--pl-panel-raised`. The terminal, find/filter bars, send bar and macro row stay mounted under it, `inert` (set on the
  stage's other children by the part, removed on leave): data keeps flowing, loggers keep writing, the terminal's
  scroll and selection are as they were. The offer bar is not shown in the meter view.
- **Head line** `serial-meter-head`: "Meter view · COM11" (the shown port names, by `shownPort`; with tiles of several
  ports "Meter view · 3 ports"), then ▣ (pressed) and **"← Back to terminal"** `serial-meter-back` (FFT's `.back`).
- **Grid** `serial-meter` of the **same `Tile` buttons** (the board binds one element per id: rendering the tiles a
  second time would steal the binding); `--cols` and `--mf` from FFT's `meterLayout` (§5 Q1), the value at `--mf`.
- **A card** top to bottom: the **name** (label, else the value's name; `max(13px, 0.3 × --mf)`, ellipsis, whole in
  the title), the **value** (600 mono at `--mf`, `tabular-nums`) with its **unit** after it at 0.42 em (`°C`, `kΩ`,
  `/s`; not in square brackets: R36 brackets a *name* with its unit, `temp [°C]`, and a value with its unit reads as
  FFT's "−72.3 dBFS"); a unit of more than four characters under the number (`unitBelow`); the **stats line** "min …
  max … mean …" of the tile's window when not hidden (the tile's own `hide`); the **age** "3 s ago" (with the port
  name first when the tiles span several ports: "COM11 · 3 s ago"); the **sparkline** across the card's width at
  0.5 × `--mf` high when not hidden (the board's path, `viewBox 0 0 80 20`, `preserveAspectRatio none`, the stroke not
  scaled). Lines and spark at `max(13px, 0.26 × --mf)`. The 3 px left border in the tile's colour becomes 4 px.
  Counter tiles: "12.0 /s" and "1 234 lines" as on the strip.
- **Waiting** ("Waits for COM11", no such value, no match yet): the value "–" in `--pl-ink-3` and the note in
  `--pl-ink-2` at the lines' size; the card keeps its place and size.
- **Stale**: as the strip (value and spark at 0.55, the age line "… · stale" in `--pl-warn`). **High Contrast**: no
  opacity (`:global(html[data-ds-theme='hc'])`): the value keeps full ink and the card's border turns dashed in
  `--pl-warn`, so stale reads without faded text. A selected tile keeps `aria-pressed`'s accent ring.
- **Click** on a card: as on the strip (select, Inspector › Tile; on a phone its sheet over the meter).
- **Escape** leaves the meter view (capture phase) unless the focus is in an input, textarea, select, contenteditable,
  a dialog, menu or sheet (INL's rule, `components/Inl/HeadlineStrip.tsx` lines 380–404). The page's reading keys
  (Ctrl+F find, filter, Type in terminal) do nothing while the meter shows (they would open bars under it). No new key.
- **Focus** stays on ▣ in its new place in the head line; leaving puts it on ▣ in the strip.

### Layout

| Window | Stage (est.) | Three tiles (temp, sample, `25000000`) |
|---|---|---|
| 1440×900, both panels open | ≈ 860 × 740 | one column, ≈ 100 px type (8 digits at 0.6 em ≈ 480 px wide) |
| 1440×900, panels closed | ≈ 1440 × 740 | three columns, ≈ 85 px, or one column height-bound ≈ 100 px: `meterLayout` takes the larger |
| 390×844 (phone) | ≈ 390 × 600 | one column, ≈ 74 px, width-bound (`(390 − 34) / 4.8`) |

`meterLayout`'s inputs come from the board, not from the shown text: each tile's **widest** value and unit so far
(`Rt.wide`, capped at 20 characters) as `{ main: '0'.repeat(n), unit }`, so a value flickering in length never moves the
grid (W1's rule); the board calls the part back when a width grows; the part re-fits on a `ResizeObserver` of the grid.
`lines` = 1 (age/note) + 1 if any tile shows stats + 2 if any tile shows a spark.

## 4. The code step W4

**One step** (estimate 110–150k tokens: about 450 new lines, 80 changed; it reads module maps and line ranges, not
whole files). If the agent nears its budget, the split is **W4a** (state, toggle, part, CSS, unit tests) and **W4b**
(harness at three themes and 390 px, docs).

| File | Change |
|---|---|
| `lib/serial/settings.ts` | `TilesSettings.meter?: true` |
| `lib/serial/page/tilesCodec.ts`, `lib/serial/page/model.ts` (`keptParts` line 48) | read and write `meter` |
| `components/Serial/useValues.ts` | `setMeter(on)` (one undo entry), `remove` clears it with the last tile, on the API |
| `components/Serial/tileBoard.ts` | `widths(): { id, main: number, unit: string }[]` from `Rt.wide`/`shown`, and `onWiden?: () => void` called from `put()` when a width grows |
| `components/Serial/ValuesStrip.tsx` | ▣ at the row's end; with `meter` on, render the lazy `TileMeter` with the tile `<li>`s as children (`folded={false}`), the row while it loads (Loading after 150 ms) |
| `components/Serial/TileMeter.tsx` (new, lazy) | the section, head line, Back, grid; `meterLayout`; ResizeObserver; `inert` on the stage's other children; Escape; registers its words |
| `components/Serial/lazy.tsx` | `TileMeter` dynamic part (`part="meter"`) |
| `styles/SerialMeter.module.css` (new) | the meter view; restyles the tiles by `[data-testid=serial-tile]` and `[data-f=…]` (INL's way), so `SerialValues.module.css` does not grow; HC block |
| `lib/ui/i18n/serialValues.ts` + `serialValuesNb.ts` | the toggle's two titles and two undo words (first load) |
| `lib/ui/i18n/serialMeter.ts` + `serialMeterNb.ts`, `lib/ui/i18nRegister/serialMeter.ts` (new) | "Meter view · {port}", "{n} ports", "Back to terminal", the port-and-age line |
| `components/Serial/useReading.ts` | page keys skip while the meter shows (one check of `values.tiles.meter`) |
| `lib/serial/page/values.test.ts` (or a new `tilesCodec.test.ts`) | `meter` round trip, absent reads as off, undo words EN/NB |
| `scripts/harness/serial/ui-w4.mjs` (new, area `values`) | toggle and undo/redo, reload keeps it, Escape, Back, the `25000000` tile whole at 1440 and 390 px with `--mf` ≥ 60 / ≥ 40 px, no card overflow, waiting and stale cards, Light/Dark/HC contrast of value, lines and the stale age, the terminal still receiving underneath, B-JS ≤ 120 kB |
| `docs/serial-monitor/modules-page-2.md` (W4 section), `howto.md` (a paragraph), `decisions-build-8.md` (D680–), `feedback-3.md` (W4 row) | |

Reads first: this note; `modules-page.md` lines 49–56; `modules-page-2.md` lines 95–112; `tileBoard.ts` lines 60–100 and
160–250; `ValuesStrip.tsx` whole (8 kB); `useValues.ts` lines 120–180; `lib/fft/stripView.ts` lines 499–546;
`styles/FftStrip.module.css` lines 433–575; `styles/InlHeadMeter.module.css` whole; `components/Inl/HeadlineStrip.tsx`
lines 356–470.

## 5. Open questions, with a recommended answer

1. **Import FFT's `meterLayout` unchanged, or move it?** Recommended: import `meterLayout`, `METER` and `unitBelow`
   from `lib/fft/stripView.ts` unchanged and measure the `TileMeter` chunk after the build. If it carries FFT's format,
   words or windows (the chunk over about 15 kB), move those four pure exports unchanged to a new
   `lib/studio/meterLayout.ts` with `stripView.ts` re-exporting them (FFT's behaviour and `stripMeter.test.ts`
   unchanged), recorded as a first piece of BL309/BL464 for the FFT coordinator. Never copy it.
2. **Per strip or per tile?** Per strip: both studio tools; every tile shows in the meter.
3. **Undo or a plain view?** One undo entry each way (R41 says undoable; FFT does it; INL's view without an entry is
   the odd one).
4. **Kept where?** `serial.tiles` with `collapsed` (a reload keeps it); not in session files or links.
5. **Does the meter cover the send bar and macros?** Yes, the whole stage, as FFT and INL; Back or Escape is one press.
   A meter with the send bar left visible is a backlog row (BL from 635 on), for the owner to ask for after trying it.
6. **Min/max since start?** No: the card shows the tile's own window stats, as the strip (the window is set in
   Inspector › Tile); two kinds of min/max on one card would confuse. `TileView.total` is there if the owner asks.
7. **Sparkline in the meter?** Yes, when the tile shows one: the serial tool's own part (allowed as its
   specialisation), and it costs nothing (the board's path stretched).
8. **Meter and fold?** Independent: the meter ignores `collapsed`, leaving it returns the strip as it was.
9. **A key?** None (letters type into the terminal); Escape closes; the key sheet lists Escape.
10. **Port on a card?** Only when the tiles span several ports (in the age line); with one port, in the head line.
