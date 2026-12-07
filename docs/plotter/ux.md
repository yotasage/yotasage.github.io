# Plotter: interaction rules

How the plotter behaves. The look is in [design.md](design.md); the code behind undo and storage is in [architecture.md](architecture.md). Rules marked **Proposed** wait for the owner; the rest follow approved decisions in [plan.md](plan.md).

## 1. Principles

1. **Direct manipulation first.** Drag what you see: traces between lanes, cursors, markers, legend, annotations, axis ranges (reference lines from N13). Forms are the second way, never the only one.
2. **Edits are undoable, the view is not** (D3). The zoom history gives back and forward for the view.
3. **Nothing blocks.** No dialog where an inline control works; no action freezes the page (performance.md); long work shows progress and can be cancelled.
4. **Show more as the user asks for it** (D34): Quick mode shows data, plot, cursors and export; Standard shows everything; Teaching adds short "why" notes to measurements and modes.
5. **No forced modes** (owner, 2026-12-07: "Do not force a mode without a chance for the user to get out of it in a reasonable way"). Whatever the plotter picks on its own (a layout such as the digital lanes, clock time on X, an alignment, the eye's unit interval, Bode lanes, a log axis) is a default, never a lock: the way back is a visible control where the change shows (a chip, a toggle on the axis or lane, a note with an action), in the menus and palette as well, and one undo step; the choice is remembered, and the plotter never switches back on its own after the visitor has chosen.
6. **Friendly, short text** in EN and NB; numbers with units and SI prefixes everywhere.

## 2. Tools

| Tool | Does | Pointer |
|---|---|---|
| Cursor (default) | Selects items, places and drags cursors, shows the crosshair | arrow / crosshair over the plot |
| Pan | Drag to pan; also **Space held** from any tool (D28), and middle-drag | grab / grabbing |
| Zoom box | Drag a box; Alt-drag zooms out | zoom-in |
| Marker | Click to pin a marker to the nearest sample | crosshair |
| Text, Arrow | Click or drag to place; typing starts at once in an inline editor (X3) | text / crosshair |
| Span | Drag to measure between two X values | col-resize |

**Wheel (D38, R7): every wheel action needs a modifier**, so nothing pans or zooms by accident:

| Input | Over the plot | Over an axis |
|---|---|---|
| Plain wheel | nothing changes; the status line shows "Ctrl+wheel to zoom, Shift+wheel to pan" for 2 s | nothing changes; same hint |
| Ctrl+wheel (also a touchpad pinch, which browsers send as Ctrl+wheel) | zoom X around the pointer | zoom that axis |
| Ctrl+Shift+wheel | zoom Y around the pointer | — |
| Shift+wheel | pan X | pan that axis |
| Alt+wheel | pan Y | — |

The plot's wheel listener is not passive and always calls `preventDefault` when a modifier is held, so the browser's own Ctrl+wheel page zoom and Alt+wheel history never fire over the plot. Plain wheel is left alone. Over panels it scrolls the panel; over the toolbar and status line it scrolls the page to the site footer below the shell.

## 3. Keys

Rule (D28): **a key does the same thing wherever the pointer is.** Keys that place something at the pointer use Shift and fall back to the centre of the view when the pointer is outside the plot. The owner approved this map on 2026-12-04 (Q6); today `V` and `H` switch tools or place cursors depending on the pointer (F29).

| Key | Action |
|---|---|
| `V` / `H` / `Z` / `M` / `T` / `A` / `X` | Tool: Cursor / Pan (hand) / Zoom box / Marker / Text / Arrow / Span. `1`–`7` stay as aliases |
| Space (held) | Pan from any tool; the tool returns on release |
| `Shift+V` / `Shift+H` | Place a vertical / horizontal cursor at the pointer |
| `Shift+M` | Place a marker at the pointer |
| `C` / `G` / `S` | Cursors on or off / grid / cycle snap |
| `R` | Fit the view to the data |
| `Y` / `Shift+Y` | Fit Y to the selected trace / to all traces over the X range in view (O1a; a view change in the zoom history) |
| `Alt+Y` / `Shift+Alt+Y` | The same over the whole X axis |
| `B` / `Shift+B` | Zoom back / forward (not Alt+arrows, which the browser uses; not brackets, which need AltGr on Norwegian keyboards) |
| `+` / `-` | Zoom in / out around the centre |
| Arrow keys | Move the selection 1 px (Shift: 10 px); with nothing selected, pan by 10 % |
| `F` | Fullscreen; `Esc` leaves |
| `Delete` / `Backspace` | Delete the selection |
| `Esc` | Cancel the running gesture (restores the state from pointer-down), else clear the selection |
| `Ctrl+Z` / `Ctrl+Shift+Z`, `Ctrl+Y` | Undo / Redo |
| `Ctrl+O` / `Ctrl+S` / `Ctrl+E` | Open / save workspace / export |
| `Ctrl+V` | Paste data (tab- or comma-separated text); anything else gets a plain message |
| `Ctrl+Shift+C` | Copy the figure as PNG (as now) |
| `Q` / `Shift+Q` | Quick send to FFT (the active trace, the last range, every sample) / Advanced send to FFT (the dialog) (O1d-2) |
| `Ctrl+K` | The site's command palette, with the plotter's commands while on `/plotter/main` (D27, F21) |
| `?` | Shortcut sheet |

Keys never act while focus is in a text field. The shortcut sheet and every tooltip are generated from one key table (`lib/plotter/keys.ts`, X3), so they cannot drift.

## 4. Undo and redo

| Undoable (one entry each, labelled, D4) | Not undoable |
|---|---|
| Trace style, axis, lane, transforms, formula; adding, removing, reordering traces | Pan, zoom, fit (zoom history instead) |
| Adding and removing datasets | Cursor positions (use "Clear cursors") |
| Annotations, markers, spans, reference lines: add, edit, move, delete | Hover, selection, active tool |
| Figure style, legend, titles, axis settings, typed limits | Panel sizes, dock tab, theme |
| Mode settings (Eye, Histogram, decoders, fits) | Opening a file into a new workspace (asks first if the current one has unsaved edits; the old one stays in recent files) |

A drag is one entry; a text field is one entry per commit (blur or Enter); a slider is one entry per release. Undo and Redo tooltips read "Undo Move marker M1".

**Feedback after Undo and Redo (D37, approved):** the status line says "Undone: Move marker M1" (or "Redone: …") for 2 s, and the item flashes its selection outline once (150 ms; none with reduced motion). **No toasts** for Undo and Redo (owner, 2026-12-04). The view does not move by itself.

## 5. Opening data

- **Ways in:** drop anywhere on the page (an overlay names what will happen), Open (Ctrl+O), paste (Ctrl+V), recent files, the File Handling API when installed (X2), and the examples on the start screen.
- **No dialog when the file is clear.** The CSV mapping dialog (`CsvImportModal`, already there) opens only when the reader is unsure (delimiter, decimal comma, header, time column), and opens with its guess filled in.
- **Progress:** file name, bytes read, rows, Cancel; the overview appears when ready (D10).
- **Errors (D29):** where (file, line, column), what was expected, what was found, and a fix button where one exists: "Line 1042, column 3: `1,5e-3` looks like a decimal comma. [Read decimal commas]". Lines that cannot be read can be skipped with a count shown ("12 lines skipped").
- **Good defaults (D24):** channels with different units get their own Y axis or lane; complex AC data opens as magnitude (dB) and phase lanes; digital signals open in digital lanes; colours from the colour-blind-safe palette; line width by point density; the view fits the data.

## 6. The start screen (X1, D22)

Shown when there is no data. In this order: a large drop zone ("Drop a file, paste data or open one"), **recent files** with name, size, date and a small thumbnail (opened from IndexedDB in one click; "Remove" per item), the **examples** from `PLOTTER_PRESETS` as thumbnail cards, the supported formats in one line, and the note that files stay on the device. With an autosaved session, a bar on top offers "Continue where you left off".

## 7. Cursors and measurements

- Two vertical (A, B) and two horizontal (Y1, Y2) cursors as now; deltas (ΔX, 1/ΔX, ΔY, slope) in the status line and the Measurements tab.
- Linked cursors across lanes (N3): a vertical cursor spans every lane and shows each lane's value.
- Measurement chips (design.md §7): per trace, chosen from a short list (Vpp, Vrms, mean, frequency, period, duty, rise, fall, overshoot); they measure between cursors when cursors are on, else the visible range, and say which.
- Teaching mode adds one line per measurement on how it is defined, with the source from `references.bib` where one exists.

## 8. Compare captures (N4, D35)

Load a second capture into the same lane, choose "Align" (on a trigger edge with level and slope, or by cross-correlation over the visible range), and show the difference as a third trace. The alignment is a transform (X offset), so it is undoable and exported.

## 9. Export (E3)

- One dialog with a **live preview** at the final size, presets (IEEE single column 3.5 in, IEEE double column 7.16 in, thesis A4 text width, 16:9 slide, custom in mm, in or px), font size in points that stays correct when placed in a document, an optional LaTeX-matching font, and the format (PNG, SVG, PDF, TikZ, Python, CSV, bundle).
- The preview is the export: what the preview shows is what the file holds (E2 parity).
- The last used preset is remembered per workspace.

## 10. Touch (U5, D30)

| Gesture | Action |
|---|---|
| One finger drag | The active tool; the default tool is Cursor, so one finger never pans or zooms by accident (R7). The Pan tool can still be chosen |
| Two-finger drag / pinch | Pan / zoom (pinch along one axis zooms that axis when the fingers are aligned with it); two fingers are a deliberate gesture |
| Long press | Place a vertical cursor (with a short vibration where supported) |
| Double tap | Fit |
| Tap on an item | Select; the Inspector sheet offers its settings |

## 11. Accessibility (U6, D31)

- Visible focus on every control (`--pl-focus`); logical tab order: toolbar, Data & Layers, canvas, Inspector, dock, status line.
- The canvas has a text alternative: the figure title, the traces with their ranges, and the cursor readouts in a live region (polite, at most once per second).
- Every action reachable by keyboard, including selecting canvas items (Tab cycles through them when the canvas has focus).
- Contrast: 4.5:1 for text and 3:1 for trace lines against the canvas in Light and Dark; 7:1 in High Contrast (F40).
- Nothing depends on colour alone: line styles or markers tell traces apart when more than eight are shown.

## 12. Installable app (X2, D23: deferred until the owner says go)

When built: an "Install" entry in the File menu where the browser supports it. Installed, the plotter opens in its own window, works offline, opens files from the operating system, and asks for persistent storage so recent files survive. The page says plainly that data stays in this browser and how to save a workspace file.
