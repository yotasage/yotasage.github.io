# FFT tool: interaction rules

The plotter's [ux.md](../plotter/ux.md) applies (D17): §1 principles, §2 tools, §3 keys, §4 undo, §5 opening data,
§6 start screen, §10 touch, §11 accessibility. This file adds what a spectrum needs and where this tool differs.

## 1. Principles

1. **No forced modes** (R7): Auto window, Welch for long records, fs from the file, N fitted to the record and the
   unit chosen by the data are defaults shown as chips with the reason and a one-click way back, remembered once the
   visitor chooses; each is an undo entry. X2d-1: the Auto window, Welch on a long record and an assumed fs (1 MHz)
   are chips at the plot's lower right (at most three, more as "+n"), each opening a menu with the reason, Keep …
   (the pick as the visitor's own), Back to Auto (while the choice is the visitor's own) and Show in Setup (D35: the
   chip is a pointer, Setup stays the home); the palette has "Keep …" for each automatic choice and "… back to Auto"
   for each one the visitor owns. X2d-2: each of the window, the estimator, fs and N has a mark under its Setup field,
   "Auto" while the tool picks it (its menu: the pick, the reason, Keep …) and "Own" while the visitor holds it (its
   menu: what Auto would pick and Back to Auto), each action one undo entry in the chips' words; on a phone the chips
   are one "Auto · n" chip whose menu lists every choice.
2. **The visitor's settings survive** opening files, switching datasets, reloads (D18, D21).
3. **A wheel never pans or zooms without a modifier** (R8): plain wheel scrolls the panels, or shows the hint over
   the plot as the plotter does.
4. **Nothing is computed while typing** (D19).

## 2. Fields

- Number fields keep a draft; Enter, Tab, blur or a step button commit; Escape restores the last value.
- They take SI prefixes and exponents: `50M`, `50e6`, `1.25 GS/s`, `12.5k`, `-3 dBFS` where the unit allows.
- A value out of range shows an inline message with the limit and keeps the last good value; a value the engine cuts
  (segments, overlap, CZT points) says so beside the field (E39).
- Every commit is one undo entry with a label ("fs: 50 MHz → 125 MHz").

## 3. Undo

The plotter's §4 with these entries: setup, signal, plot choices, markers, cursors placed or moved (a drag is one
entry), datasets added or removed (their samples kept until no entry refers to them). The view (zoom, pan, Fit, Zoom
to tone) is in the zoom history (Back, Forward). Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, the toolbar's buttons with the label
in the tooltip, no toasts.

## 4. The plot

- **Tools** (the plotter's §2): Pointer (hover, click a marker), Zoom box, Pan (also Space-drag), Cursor; V, H and Z
  pick Pointer, Pan and Zoom box (U8b). Text and Arrow (U8d-2a, D43) add notes: A picks Arrow, Text has no key (T is
  Zoom to tone); Escape goes back to Pointer.
- **Wheel** (U8b, D41: the plotter's rule): Ctrl+wheel zooms X about the pointer, Ctrl+Shift+wheel zooms Y, Shift+wheel
  pans X, Alt+wheel pans Y; a plain wheel scrolls the page and hints; two fingers pan and pinch on touch (§7).
- **Drag zoom** (U8b, D41 = the INL & DNL analyser's D51, the plotter's): a right drag zooms to its box with every
  tool: started in the plot area both axes, on the X axis strip (24 px under the area) X only, on the Y axis strip
  (48 px beside it; on the right on Integrated noise) Y only; a side under 5 px keeps its axis; Alt held on the release
  zooms out (the view now shown fits into the box). With Pointer a plain left drag on the plot area zooms too (mouse
  and pen); under 5 px it stays a click (pin a badge, select a marker), and a press on a cursor's line drags the line
  first. A middle drag pans; a drag on an axis strip pans that axis (Pointer, Pan, Space, middle). Each box is one
  zoom-history entry (B, Shift+B); the first drag zoom of a visit shows "Drag zooms · right-drag anywhere ·
  double-click fits · B goes back" for 2 s. The browser's context menu is kept off over the plot area and the strips
  and once after a right drag; elsewhere it shows.
- **Hover** snaps to the highest bin in the pointer's pixel column (E28), shows the frequency and level as badges on
  the axes, and names the nearest marked component ("H3 at 37.5 kHz, −94.1 dBc").
- **Fit** (R key) shows the whole span; **Zoom to tone** (T) ±32 bins around f₀; **Zoom to band** fits the analysis
  band.
- Double click on the plot is Fit; a double click on an axis types its limits.
- **Callouts** (U8c, D42): every marker's caption box (f₀, f₁, f₂, the harmonics and products, the spur, the pinned
  markers) moves by a drag with the Pointer tool (mouse, pen, one finger); the hand shows over it. Order of a press: a
  cursor's line, then a callout, then an axis strip, then the box. A move is one undo entry "Move label H3" on the
  release (none under 1 px); Escape or a cancelled pointer leaves none. A moved callout stays where it was put relative
  to its pin, 4 px inside the plot, with a solid leader; the automatic ones keep clear of it with dashed leaders. A
  double click on a moved callout puts it back (elsewhere it still fits), as do Show ▾ "Reset label places" (all of
  them, shown only while one is moved) and the Markers tab's ↺ on its row, each one entry. Kept in the session and the
  exports, never in the link. Moving one by the keyboard and showing the hidden ones are BL332.
- **Notes** (U8d-2a, D43, the plotter's annotations): with Text a click on the plot area places "Note" and opens the
  plotter's inline editor over it (Enter keeps it, Shift+Enter is a new line, Escape keeps it as placed, a press
  elsewhere commits); with Arrow a drag draws from the tip (the press) to the tail (the release, where the label goes;
  a click draws a short one) and opens the editor on its label. Placing and typing are one undo entry ("Add note",
  "Add arrow"); a new note left empty leaves none. Order of a press: a cursor's line, a callout, a note, an axis strip,
  the box; with Pointer, Text or Arrow a press on a note's body, an arrow's tip or its tail drags that part (one entry
  "Move note"/"Move arrow", none under 1 px or on Escape); a click selects it (a dashed box; no marker pinned), Delete
  removes it, a double click, Enter or F2 edits it. The pointer shows "move" over a note and a crosshair with Text and
  Arrow. A spectrum note shows only in the unit and scale it was placed in. The part loads on a Text or Arrow press, for
  a document with notes, or when the page is idle ("Loading the notes" after 150 ms). U8d-2b: the **Notes list** under
  the Markers tab's table lists every note by its tab (this tab first, the others under their names): its text in a
  field (one entry "Edit note"/"Edit arrow" when kept; a text box is not emptied there, Delete removes it), Show for a
  note the plot does not show now (switches the plot to its tab and unit, scale or view), Delete (one entry) and Delete
  all (one entry "Delete all notes"); a line counts this tab's notes kept for another unit or view and offers a switch
  to each of those places. U8d-3: each row's **Style** opens the note's style popover under the row (one at a time; a
  chunk of its own, "Loading…" after 150 ms; the focus goes to its first control; Escape, unless one of its lists is
  open, and × close it with the focus back on Style; a press outside closes it). Fields as the plotter's annotations:
  text and border colour, box fill (the plotter's swatch picker; "Theme" clears a colour back to the theme's ink),
  text size, weight; a text box also alignment, fill opacity, border and padding (the plotter's selects, the default
  marked). Each change is one entry "Style note"/"Style arrow"; a value equal to the default is not stored; Reset style
  is one entry. The text's contrast on its box in Light, Dark and High Contrast is shown, each below 4.5:1 marked low:
  any colour stays allowed (No forced modes), the line says when it is hard to read.

## 5. Cursors and markers (U3)

- **Cursors A and B** (C places A, Shift+C places B, at the pointer; drag to move; arrows step one bin, Shift ten).
  The dock's Cursors tab and the status line show f, level, Δf, ΔdB, and between them: band power, integrated noise
  (V rms), mean density, and the SNR over that band.
- **Peak search:** P jumps the active cursor to the highest peak in view, N to the next lower peak, Shift+N to the
  next higher; harmonics and spurs are reachable with the same keys in their table order.
- **Markers:** f₀, harmonics and the largest spur are automatic; any peak can be pinned (click a hover badge or press
  M), named, and removed; pinned markers are saved with the session and exported.
- **Measurement chips** along the plot's bottom for the shown metrics and the cursors' band; a chip opens its row in
  the results or the dock (the plotter's U4b).

## 6. Opening data (X1)

The plotter's §5–§6: drop anywhere on the page, Ctrl+O, Ctrl+V (pasted text or a file), the start screen with Continue,
recent files with spectrum thumbnails, the examples; RTB pairs by dropping both files or picking the missing one from
the error card. Errors name the file, line and column and offer the fixes the plotter's readers offer.

As built in X1b-1a ([notes-X1b-1a.md](notes-X1b-1a.md)): a first visit (no session) shows the start screen in the stage
and analyses nothing; a returning visitor's session opens as before. Its order: Continue (only over the work), the drop
zone (a drop on the screen itself; anywhere on the page is X1b-2) with **Open files…** and **Paste data** (which opens
Data & Setup's paste text box; reading the clipboard and Ctrl+V are X1b-2), the recent files' place (X1b-1b), the six
examples as cards with their spectra's thumbnails (12-bit ADC first, one click analyses one), the formats in one line,
"Files stay on this device". The title bar's **Start** shows it over the work; Continue or Escape goes back unchanged.
An open from an empty page is the page's start, not an undo entry (Undo has no empty page to go back to; Start does).

As built in X1b-2 ([notes-X1b-2.md](notes-X1b-2.md)): files dropped anywhere on the page open through the same opener;
while files are dragged over a place that does not take them itself, an overlay says "Drop to open" (the start screen's
zone and Data & Setup's box show their own state and keep their drops, so nothing opens twice). Ctrl+V (Cmd+V) outside
text fields, menus and dialogs opens a pasted file, or pasted text of three lines or more with a digit (the plotter's
rule; anything else is left alone). Ctrl+O (Cmd+O) opens the page's file chooser; its browser default is always
prevented, and in a field, menu or dialog, or under the Theory tab, it does nothing. Paste data on the start screen
reads the clipboard first and opens data of two lines or more with a digit; denied, missing or anything else opens the
text box, with no browser error shown.

**A settings link with its file** (X2c-1, [notes-X2c-1.md](notes-X2c-1.md)): Copy settings link writes the active
file's name, rows, size, fingerprint and read options. A link opened where its file is not shown waits for it: its
setup and plot apply at once (one entry, "Settings link"), its signal, Start, fs, N, marks and strip wait, and the note
names the file; a reload keeps it waiting. When the session already has that file, it is selected and the whole link
applied at once. The file opened any way (Open, drop, Ctrl+O, paste, a recent file) that is the link's (`linkMatches`
'same') opens with every part of the link, read with the link's read options, as one entry "Open X with the link's
settings": the link's fs, N and Start win with no followed chip, and an automatic choice stays automatic. A file of the
link's name that differs opens as usual; the note says what differs and offers **Use the link's settings anyway** (one
entry). Another file leaves the link waiting, with no note. A link made with pasted text or sent data says the page
cannot match it with a file and offers the same button. A link is never applied to another dataset on its own.

**The link's card on the start screen** (X2c-2, [notes-X2c-2.md](notes-X2c-2.md)): while a link waits, the start screen
shows a card above the drop zone: "This link was made with **name** (rows, size). Open it to see the same numbers."
with **Open…** (the screen's file picker) and, when a kept recent file has the link's name and size, **Open from recent
files** first: one click opens it with the link as one entry. For pasted or sent data the card says it was not a file
and that the settings apply to the data opened next with the note's button. Its × forgets the link (the note and the
kept copy go, so a reload has none) and puts the focus on Open files…. An example's link opens the example as before.

## 7. Touch (U5)

The plotter's §10: two fingers pan and pinch (axis-locked within 20°), one finger the active tool, long press places
cursor A, double tap Fit; the readout as badges on the axes as with a mouse.

U5b-1 ([notes-U5b-1.md](notes-U5b-1.md)): a pinch zooms the axis its fingers' line is within 20° of (both outside the
cones), a pan moves the axis its centre's path is within 20° of (both outside), each gesture one zoom-history entry.
One finger with the Pointer tool (the default, so one finger never pans by accident, the plotter's R7; U8b: nor zooms,
the Pointer's drag zoom is for a mouse and a pen only) taps for the readout and moves it when dragged; with Pan it pans, with Zoom box it draws the box (both once the finger leaves the
10 px slop), and on a cursor's line it drags the line. A long press (500 ms) places A with the peak snap, shows a ring
(no vibration), and neither pans nor opens the readout. The canvas keeps `touch-action: none`, so the page neither
scrolls nor zooms under the plot.

U8c-2: with the Pointer tool one finger on a callout drags it (from the first touch on), a long press there keeps
dragging it and places no A, and a double tap on a moved one puts it back. Touch's own gestures are loaded on the
first touch; the first finger works meanwhile and its long press still counts from its start.

U8d-2b (D43, the plotter's §10 for notes): with Text a tap on the plot area places "Note" and opens its editor on the
release; with Arrow one finger draws from the press (the tip) to the release (the tail) and opens the label's editor;
with Pointer, Text or Arrow one finger on a note moves it (held in the 10 px slop first, so a tap only selects it), and
a long press on a note opens its editor (the ring; no A, no entry) as a double tap does; the Pointer never places a
note. Two fingers still pinch: a note or callout the first finger had taken (or a note it had just placed) is let go
with no entry. A callout's press comes before a note's, so a note under a callout's box or leader is reached where it
is clear of it. On a phone the Text and Arrow tools are in More's view bar at 40 px.

## 8. Keys (X2)

One key table (`lib/fft/keys.ts` for the keys a press runs, `lib/fft/keySheet.ts` for the rows only listed; the
plotter's `keys.ts` shape; X2a, [notes-X2a.md](notes-X2a.md)) that the one router (X2b-1), the tooltips and
`aria-keyshortcuts`, the shortcut sheet and the site palette (X2b-2, [notes-X2b-2.md](notes-X2b-2.md)) all read, so
none of them can drift from the others. Mod is Ctrl, or ⌘ on a Mac (the sheet and the tooltips write ⌘, ⇧ and ⌥ there).
Every key the plotter binds means the same here where the FFT has that action; the exceptions are marked ⚠.

| Key | Action |
|---|---|
| Mod+O, Mod+V | open, paste |
| Mod+E | Export: opens the Export dialog with the focus in it, as the toolbar's Export button and the palette's Export do (E1d-1; the plotter's key; was E here, then the Export menu) |
| Mod+Z, Mod+Shift+Z / Mod+Y | undo, redo (held: repeats) |
| Delete, Backspace | remove the selected note, then the selected marker, then the active cursor |
| R / B, Shift+B | Fit / zoom Back, Forward |
| T, Shift+T | ⚠ Zoom to tone, Zoom to band (the plotter's T is its Text tool; the FFT's Text has no key) |
| Y | Fit Y to the data in the X range shown (padded 7 % on a linear axis, as the plotter's Fit Y to view); one zoom history entry, B goes back |
| +, - | zoom X in, out about the centre by one wheel notch (held: repeats; a run of presses is one zoom history entry, as a wheel run) |
| V / H / Z / A | Pointer / Pan / Zoom box / Arrow tool (U8b, U8d-2a); Escape back to Pointer |
| Space held | pan over the plot |
| 1–5 | ⚠ Spectrum, Time, Harmonics, Window, Integrated noise (the plotter's digits repeat its tool letters); also under the meter view |
| 6 | ⚠ the meter view on or off |
| C, Shift+C | ⚠ cursor A, cursor B (the plotter's C turns its cursors on or off); with Alt held (Alt+C, Shift+Alt+C) at the exact bin under the pointer |
| P, N, Shift+N | highest peak, next lower, next higher (N held: repeats) |
| M, Shift+M | ⚠ pin a marker at the active cursor or the hovered peak (the plotter's M is its Marker tool; Shift+M, its "marker at the pointer", does it in both); Alt+M at the exact bin |
| ←, → (Shift: ten) | ⚠ on the focused plot, the active cursor one bin (the plotter pans) |
| Enter / F2 | edit the selected note (U8d-2a) |
| Tab, Enter, Shift+Enter, Escape | in the Markers tab's Notes list (U8d-2b): a note's text field and its Show and Delete; Enter keeps the text, Shift+Enter is a new line, Escape puts it back |
| Mod+K | the site palette, with the group "FFT & Spectrum Analyzer" first |
| ? | the shortcut sheet (also the toolbar's Keyboard shortcuts button) |
| the wheel and drags | as the plotter's (D41): Mod+wheel zooms X, Mod+Shift+wheel Y, Shift+wheel pans X, Alt+wheel Y, middle drag pans, right drag zooms a box, a double click fits |

Off: in a field the keyboard types into, while the Theory tab shows; plain keys inside an open menu (also a toolbar
menu such as Export ▾ or Show ▾, with the focus on its button or in it), list, dialog or phone sheet; the plot's keys
(all but the views, 6, Mod keys and ?) under the meter view. X2b-1a: the page's existing keys run through this table's
one router (components/Fft/useFftKeys.ts), which fixed R in an open toolbar menu, V in the Coherent setup dialog and the
plot's keys under the meter view (they used to act), and made ⌘ work as Mod on a Mac; Mod+O never opens the browser's
own Open file, also in a field. X2b-1b: Y, + and −, 1–6 and Mod+E; every button that has a key (the view bar's tools
and zoom buttons, the view tabs, the meter toggle, Export, Undo and Redo) takes its tooltip's key and its
`aria-keyshortcuts` from the table (⌘ and Meta on a Mac); Undo and Redo name the step in their tooltips, as the
plotter's, and their keys in `aria-keyshortcuts` only. F, G, S, Q, Mod+S, Mod+Shift+C
and `[` `]` stay free.

**The shortcut sheet** (X2b-2, components/Fft/KeySheet.tsx, a chunk of its own): `?` (registered on the first load, so
it answers before the chunk is there), the Keyboard shortcuts button at the toolbar row's end (after Undo and Redo, as
the plotter's; on a phone in More's panel) and the palette's row open it. It is the table by group (Tools, View, Views,
Cursors, peaks and markers, Edit, File and help, The plot with the focus, Mouse and wheel), every row with its words
and keys, the rows only listed (Space, Mod+V, Esc, Mod+K, Enter/F2, the focused plot's arrows, Shift+Enter, the mouse)
included. A modal dialog as the plotter's: the focus goes into it, Tab stays in it, Escape, its close button or a press
outside closes it and the focus goes back to where it was; two columns, one from 960 px down, scrolling inside at 390 px.

**The palette** (X2b-2, components/Fft/fftCommands.ts, loaded when the page is idle): Ctrl+K lists the group "FFT &
Spectrum Analyzer" first with every key row but Space, Mod+V, Esc and Mod+K, each with its keys, and each runs the
very action its key runs (the router's registry), so a row and its key cannot differ; the rows the key would leave
alone now are left out (all while the Theory shows, the plot's under the meter view). Then the page's own: Start
screen, the six examples, Show the Theory (or the Analyzer), and with a result Copy settings link, Customize headline…
(while the strip shows) and on the Spectrum the other Y-axis units, the other scale and the other X-axis.

## 9. Accessibility (U6)

The plotter's §11: visible focus on every stop, the tab order (title bar →) toolbar → Data & Setup → headline strip → plot → Results →
dock → status line (U6b-1: the strip, the stage's first row, reads between Data & Setup and the plot); the plot is a tab stop whose arrows move the active cursor; a text alternative listing the tone, the metrics and
the harmonics; a polite live region for the cursor readout at most once a second; dialogs take and give back focus and
close on Escape (P39); axe-core with no serious or critical issue in every state of the screenshot matrix.
