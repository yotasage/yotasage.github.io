# FFT & Spectrum Analyzer: how to

How to use the tool's parts, in the visitor's words. The whole guide comes with the release step (R1); this page
starts with the notes on the plot (U8d-2b).

## Starting

The first time you open the tool it shows the start screen. **Open files…** picks files, **Paste data** opens the numbers you
copied from a spreadsheet or a text file (if the browser does not let the page read the clipboard, it opens a box in
Data & Setup to paste them into), and each example
card opens a synthetic signal with a known answer and analyses it at once. The line under the cards lists the files the
tool reads. Your files are read in this browser and never leave your device.

You can also open files from anywhere on the page, start screen or not: drop them anywhere (the page says "Drop to
open"), press **Ctrl+O** (Cmd+O on a Mac) to pick them, or press **Ctrl+V** to paste copied numbers or a copied file.
In a text field Ctrl+V pastes into the field as usual.

When you come back, your last session opens as you left it, large files too (they are read again, with the wait shown).
**Start** in the title bar shows the start screen again over your work: **Continue where you left off** (or Escape)
takes you back to it as it was, and opening something from the start screen keeps your settings.

**Recent files** on the start screen lists the files you opened, newest first, each with a small picture of its
spectrum, its size, its rows (and channels) and when you opened it. One click opens a file again, without picking it,
with the settings it was read with (a decimal comma, a delimiter). The files are kept in this browser, 12 files and
256 MiB at most (the oldest go first); pasted data is kept too, the examples are not. **×** removes one and **Clear
all** removes every one with its copy. If a kept copy cannot be read back, the list says so and takes it off.

**When a file will not open**, a card over the start screen or the plot says which file, and for a text file the line
and column where reading stopped, with what was found there. Where a setting may help (skip unreadable lines, read
commas as decimal marks, split at another delimiter), it is a button that reads the file again with it. For a binary
file the tool does not recognise, **Read as raw samples** lets you say how the samples are stored (type, byte order,
bytes to skip, channels, the time between samples and a scale) and shows how many samples that gives; the file then
opens as recent files do, with those settings. For one half of a header and data pair (an oscilloscope's header and
data files), **Choose …** picks the other half and opens the two together. **×** or Escape closes the card; nothing
behind it changes.

## Notes on the plot

You can write on the plot: a text note, or an arrow pointing at something with a label at its other end.

- **Add a note.** Choose **Text** among the plot's tools (on a phone, under **More**), then click or tap the plot where
  the note should go. "Note" appears with its text selected: type yours and press **Enter**. **Shift+Enter** starts a
  new line. Undo removes the note again in one step.
- **Add an arrow.** Choose **Arrow** (or press **A**), then drag from the point you want to show to where the label
  should go (on a touch screen, with one finger), and type the label. A click without a drag draws a short arrow.
- **Edit a note.** Double click it (double tap or long press on a touch screen), or select it and press **Enter** or
  **F2**. You can also change its text in the **Notes** list under the Markers tab: Enter keeps it, Escape puts it back.
- **Move a note.** Drag it. With an arrow, drag its tip or its label end to move only that end, or the line to move
  both. On a touch screen one finger moves a note and two fingers still zoom the plot.
- **Delete a note.** Click it and press **Delete**, or use × in the Notes list. **Delete all notes** in the list removes
  every one at once. Every change is one step of Undo.
- **Back to the pointer.** Press **Escape** (or **V**) to leave the Text or Arrow tool.
- **Style a note.** Press **Style** on its row in the Notes list. A text note can have its own text and border colour,
  box fill, text size, bold or normal text, alignment, fill opacity, border width and padding; an arrow its own colour,
  label fill, text size and weight. **Theme** by a colour gives it back the theme's colour, which follows Light, Dark and
  High Contrast. The line under the fields gives the text's contrast on its box in each theme and marks it when it is
  low. **Reset style** puts every field back. Each change is one step of Undo, and the style goes into every export.

**Where a note shows.** A note belongs to the view it was placed on. On the Spectrum it also belongs to the Y unit and
scale it was placed in: a note written at a level in dBFS would point at the wrong place in dBV, so it hides when you
switch the unit and comes back when you switch back. On the Window view it belongs to Shape or Response. The Notes list
names every note with its view, says how many notes of this view are kept for another unit, and has a button that
switches the plot to where they show; **Show** on a row takes you to that note's view.

Notes are kept with your session in this browser and drawn in every export (PNG, SVG, PDF, TikZ, matplotlib). They are
not part of the settings link.

## Exporting

**Export…** on the toolbar (Ctrl+E) opens one dialog with two groups. **Figure** saves the plot as you see it: PNG, SVG,
a vector PDF, a publication bundle, TikZ or a Matplotlib script, at the size, text and font of the setup, with the
conditions caption under it if you like. **Data** saves the analysis as a file, in the language the page is in:

- **Report (PDF)** and **Report (HTML)**: one page with the spectrum as the page shows it, the conditions it was
  measured with, the figures of merit, the checks, the harmonics (or the two-tone products) and the spurs. Choose the
  paper, A4 or Letter; the choice is remembered. The preview is the page itself. When a long table does not fit, the
  last rows are left out with a line saying how many, and they are in the CSV and JSON files. The HTML file holds every
  row, fetches and runs nothing, and prints from the browser on the same one page as the PDF.
- **Results CSV, JSON, LaTeX, Markdown**: every figure, harmonic, spur and check as the page shows it (CSV and JSON
  also carry the raw numbers for scripts).
- **Compare CSV, LaTeX**: the dock's Compare table, when it has two or more datasets.

A file that takes a moment shows its progress and the time left, with **Cancel**; after a cancel, **Download** makes
it again. Nothing you export leaves your device.
