# Plotter: design spec

The visual rules every U-step builds to and every screenshot is checked against. **The plotter has its own design language** (D14): the owner decided on 2026-12-04 that it does not have to match the rest of the site, and that whatever improves the tool is done (Q5, R8). It does not use Design System v2's look ([docs/ui-redesign/plan.md](../ui-redesign/plan.md)). It still follows the site's **theme choice** (Light, Dark, High Contrast, as the starting value of its own theme setting), its **language choice** (EN/NB) and the site rules of plan.md "Ground rules" (PageHead, home link, footer, phone width).

The aim is the qualities of a large-company tool (calm, dense, consistent, fast), not the look of any particular product (D32).

## 1. Principles

1. **The plot is the hero.** The canvas gets every pixel the panels do not need. Chrome is quiet: neutral surfaces, hairline borders, the accent only for the active state.
2. **One home per control.** A setting appears in exactly one panel. Shortcuts to it (context menu, command palette, axis popover) open that home or act directly; they never copy its form (§5).
3. **Context over menus.** The Inspector shows what the selection or the plot mode needs, nothing else.
4. **Same size, same place, same behaviour.** A control looks and behaves the same in every panel.
5. **Nothing jumps.** Numbers use tabular figures, panels keep their size when content changes, and loading never shifts the layout.

## 2. Tokens

All plotter styles use the plotter's own tokens (`--pl-*`), defined once in a token file scoped to the plotter's root element (U1); no `--ds-*` and no raw colour values elsewhere in the plotter's CSS.

**Colour and surface tokens** (values set in U1 and judged in the screenshot matrix; one set per theme: Light, Dark, High Contrast): `--pl-bg` (shell background), `--pl-panel`, `--pl-panel-raised` (popovers, menus), `--pl-well` (fields), `--pl-line` (hairlines), `--pl-line-strong`, `--pl-ink`, `--pl-ink-2`, `--pl-ink-3`, `--pl-accent` (the plotter's green, `#059669` light / `#34d399` dark, from the home card; U6a: `#047857` in Light on the page, so white on it is 5.5:1), `--pl-accent-soft`, `--pl-focus`, `--pl-good`, `--pl-warn`, `--pl-bad`, `--pl-canvas` and `--pl-canvas-grid` (the plot's own surface, which the figure theme can override, D20), `--pl-shadow-pop`. Dark is the studio's showcase theme: near-neutral greys with a slight cool cast, hairlines rather than boxes, the accent used only for the active and focused state.

**Density, type and motion tokens:**

| Token | Value | Use |
|---|---|---|
| `--pl-ctrl-h` | 28 px (24 px compact) | inputs, selects, buttons, segmented controls in panels |
| `--pl-space-1…4` | 4 / 8 / 12 / 16 px | every gap and padding; nothing in between |
| `--pl-text-s` | 11 px / 16 px line | labels, units, hints |
| `--pl-text-m` | 12.5 px / 18 px line | values, panel content |
| `--pl-text-head` | 12 px, weight 600, letter-spacing 0.02em | panel and section headers |
| `--pl-font` / `--pl-mono` | the self-hosted Inter / JetBrains Mono (already in `public/fonts/`), mono with `tabular-nums` | text / every number that can change |
| `--pl-panel-head-h` | 32 px | panel headers |
| `--pl-toolbar-h` | 40 px | the single toolbar |
| `--pl-status-h` | 24 px | the status line |
| `--pl-icon` | 16 px on a 16 px grid, 1.5 px stroke | every icon |
| `--pl-radius-ctrl` / `--pl-radius-pop` | 6 px / 10 px | controls / popovers, menus, dialogs, start-screen cards |
| `--pl-dur-fast` / `--pl-dur` / `--pl-dur-slow` | 80 / 150 / 220 ms, `cubic-bezier(0.2, 0, 0, 1)` | hover / view jumps and popovers / panels and sheets |

**High Contrast** keeps the site's rules for that theme (black canvas, white ink, 2 px borders, `#ffe600` focus), because it is an accessibility setting, not a style (U6).

## 3. The studio shell (U1)

```
+--------------------------------------------------------------------------------+
| title bar 36: home · "Plotter" · workspace name · ... · theme · EN/NB · help   |
+--------------------------------------------------------------------------------+
| toolbar 40: [file] [view·presets] [tools] [cursors·grid] [scale] ...  [export] |
+------------+-----------------------------------------------+-------------------+
| Data &     |                                               | Inspector         |
| Layers     |              canvas (fills the rest)          | (contextual)      |
| 240–360    |                                               | 280–400           |
| resizable  +-----------------------------------------------+ resizable         |
|            | minimap 28                                    |                   |
+------------+-----------------------------------------------+-------------------+
| dock: Analysis · Measurements · Data table · Code   (0–50 %, collapsible)      |
+--------------------------------------------------------------------------------+
| status line 24: tool hint · cursor deltas · points shown · saved state         |
+--------------------------------------------------------------------------------+
```

- The plotter's own slim **title bar** replaces the site's large header inside the studio; it keeps the home link (home icon, CLAUDE.md), the site's theme and language controls and the command palette button, in the plotter's style. S0 checks how `components/UI/ToolHeader.tsx` is shared, so the plotter can drop it without changing other tools.
- The shell fills `100dvh`; nothing in it scrolls except the panels, each on its own. The site footer (`components/SiteFooter.tsx`, added by `_app.tsx`) stays in the page below the shell.
- Splitters are 6 px hit areas with a 1 px line; double-click collapses or restores; sizes are kept in `localStorage` (`ys.plotter.layout.v1`).
- Breakpoints: ≥ 1280 px all regions; 1024–1279 the Inspector overlays the canvas when opened; 768–1023 both side panels overlay; < 768 the phone layout (§9).
- Fullscreen hides the title bar and the dock; `Esc` returns.

## 4. Toolbar (U3)

One row, groups separated by 12 px and a hairline:

| Group | Contents |
|---|---|
| File | Open, Paste, Save workspace (in a menu: recent files, examples, import options) |
| View | Plot mode (Time, XY, Stacked, Histogram, Eye, FFT …) as a segmented control with overflow menu; Fit; zoom back and forward; bookmarks popover |
| Tools | Select, Pan, Zoom box, Cursor, Annotate, Measure span (each with its key in the tooltip) |
| Cursors and grid | Cursor kind, snap, grid toggle |
| Scale | Linear/log for X and Y |
| Right end | Undo, Redo (with labels), Export, Fullscreen, Shortcuts (`?`) |

Rare items go into the group's overflow menu, never into a second row. Reset view and Fullscreen get different icons (F17).

## 5. One home per control (U2, U3)

The consolidation map. A U-step that removes a copy deletes its code and strings, not only hides it.

| Control | Its one home | Removed from |
|---|---|---|
| Trace colour, width, style, opacity, markers | Inspector › Trace | left Inspector tab, floating bar (keeps a colour swatch that opens the Inspector), footer bar |
| Trace axis (Y1/Y2), lane | Inspector › Trace; drag in Data & Layers | toolbar row 2, Analysis panel |
| Deskew, gain, offset, slice to digital, fill-between | Inspector › Trace › Transform | right-only today |
| Formula (derived trace) | Inspector › Trace › Formula, editor in the dock's Calc tab | left Inspector tab |
| Annotation text and style | Inline on the canvas (X3) and Inspector › Annotation | footer bar |
| Axis limits | Inspector › Axes (no selection); axis popover on double-click edits the same fields | footer, style panel copy, toolbar |
| Figure style, legend, title, fonts | Inspector › Figure (no selection) | the second `StyleAndAxesPanel` in the dock (F16) |
| Mode settings (Eye, Histogram, FFT, waterfall, decoders) | Inspector › Mode, shown only in that mode | bottom of the style panel |
| Active trace | Selection in Data & Layers | footer, Analysis panel |
| Snap | Toolbar | left tool rail |
| View bookmarks | Toolbar popover next to zoom back and forward | style panel |
| Hints | Status line | the two hint strips (F24) |

Native `<select>` and `<input type="color">` are replaced by the shared select and `ColorSwatchPicker` (F27).

## 6. Inspector anatomy

- Header: what is selected ("Trace · V(out)", "2 items", "Figure"), with the item's colour dot.
- Sections in a fixed order, each collapsible with its state kept: **Appearance**, **Data / Transform**, **Axes**, **Mode**, **Advanced**. Quick mode (D34) shows only Appearance and Axes.
- Every field: label left (`--pl-text-s`, `--pl-ink-2`), control right, unit inside the field; `SiNumberInput` shows the scrub glyph only on hover or focus (F28).
- Several selected items: fields they share show "Mixed" until edited.

## 7. The plot

- **Axes (D17):** SI prefix in the label ("Time (µs)", "V(out) (mV)"); tick labels short, with the fewest decimals that tell adjacent ticks apart; minor ticks between majors; labels that would overlap are thinned, never drawn on top of each other; absolute timestamps when the data has them (date on the first tick and at day changes).
- **Lines:** grid and axis lines on half-pixel positions so 1 px lines are sharp at DPR 1 and 2; DPR capped at 2 (as now) but at 3 for phones whose DPR is 3 if B-PHONE holds (**SPIKE U5**).
- **Palette (D24):** the default trace colours are a colour-blind-safe set (Okabe–Ito order; `ColorSwatchPicker` already offers safe colours), with matching dark-canvas variants of equal contrast. High Contrast uses its own set checked at 7:1 against the canvas (U6). Done in U6b: black is the last slot (it is the axes' ink); dark slots are at least as far from their canvas as the light ones, the dark blue leans to violet to stay apart from sky blue; HC has grey for the yellow slot (yellow marks selections there); more than eight visible traces add dashes where colours repeat (ux.md §11).
- **Fonts on the canvas:** Inter for labels, JetBrains Mono with tabular figures for readouts and tick labels.
- **Readouts (D18):** the crosshair shows its X value in a badge on the X axis and each trace's value in a badge on its Y axis, in the trace's colour; measurement results sit as chips in a row along the bottom of the plot (Vpp, frequency, rise time, …), one chip group per trace, clickable to open the measurement in the dock; chips that do not fit the plot's width go onto a row above, never cut off (BL739).
- **Minimap:** a distinct scrim in dark themes (F20) and handles 8 px wide with a visible grip.

## 8. Motion (D19)

| What | Duration | Note |
|---|---|---|
| Fit, zoom-box release, bookmark jump, zoom back/forward | `--pl-dur` (150 ms) | animate the limits, render the final frame crisp |
| Panels, sheets, dock | `--pl-dur-slow` (220 ms) | |
| Hover states, tooltips (after a 400 ms delay) | `--pl-dur-fast` (80 ms) | |
| Toasts | 150 ms in, 3 s stay, 150 ms out | at most two at a time |

With `prefers-reduced-motion: reduce`, every duration is 0. Animation never delays input: a new gesture cancels an animation at once.

## 9. Phone layout (U5)

- Plot first, full width, at least 60 % of the viewport height.
- A compact top bar: Open, mode, Fit, cursors, a "more" menu.
- Data & Layers, Inspector and the dock open as bottom sheets (half and full height, swipe to close).
- Touch targets at least 40 × 40 px; no hover-only controls.

## 10. States

- **Empty:** the start screen (X1), never a blank canvas.
- **Loading:** a progress bar with file name, bytes and Cancel; the overview appears as soon as it is ready; no spinner without a number.
- **Error:** a panel that says what is wrong, where (line and column), and offers a fix (ux.md §5).
- **Saved:** the status line shows "Saved" or "Saving…" quietly; never a dialog.

## 11. Icons

One icon module (merge `PlotterIcons.tsx` and `StudioIcons.tsx`, F35), one stroke weight, no icon used for two actions, every icon button has a tooltip with its name and key (D21). Each tool has its own pointer (crosshair for cursors, grab and grabbing for pan, zoom-in for the zoom box).

## 12. Screenshot matrix (S2, then every U-step)

`npm run shots` in `scripts/harness/plotter/` captures, downscaled to at most 1000 px wide:

| States | Widths | Themes |
|---|---|---|
| empty (start screen), example loaded, trace selected, stacked 3 lanes, Eye mode, Analysis dock open, export dialog, loading in progress, import error | 390, 1024, 1440 | Light, Dark, High Contrast |

The coordinator compares each step's set with the previous one and reports differences; the owner looks at the sets at each checkpoint.
