# The CSS and script of each page's first load (BL755, 2026-12-24)

Until this step more than half of the CSS every page loaded was of tools it has nothing to do with.

## Cause

Next.js packs CSS modules into files with Turbopack's "loose" grouping (`style_groups_loose/mod.rs`, read at v16.4.6).
It starts a file with one CSS module and then adds, over and over, the next stylesheet of any page or lazy part that
has something in the file already, until the file is about 100 kB. A module that many pages import is therefore a
bridge: through it the sheets of unrelated tools end up in one file, and every one of those pages loads all of it.

Five sheets of ours were such bridges: `DesignSystem.module.css` (every page), `Fields.module.css` (16 tools),
`PdfTools.module.css` (two small shared parts took one class each from its 62 kB and brought it to four tools),
`Bibliography.module.css` (7 tools) and `Equations.module.css` (the Smith chart and the EM simulation).

A global stylesheet is never put with sheets of other pages. The Pages Router allows one only in `pages/_app.tsx`.

## What was done

- What tools share is in two global sheets that `pages/_app.tsx` loads: `styles/ui-kit.css` (`ds-ui-…`) and
  `styles/ui-fields.css` (`ds-field-…`, named in `components/UI/fieldClasses.ts`, and `ds-bib-…`). About 6 kB gzip on
  every page, kept by the browser between pages.
- The equation dialog's rules come with its lazy code (`components/Equations/dialogStyles.tsx`).
- The file picker's shared part has no stylesheet; its two users give it their classes.
- `scripts/check-shared-css.mjs`, part of `npm run check:repo`, fails when a CSS module becomes shared by two tools
  that is not in its list. The old code fails it with exactly the five sheets above.

## Numbers

kB gzip of the exported files that a page's HTML names, before anything is pressed. "Of others": stylesheets the
page's own code never imports. `node scripts/harness/site/firstcss.mjs` prints the list. The script of the EM
simulation, the Smith chart and the resistor lookup is smaller because the words of their headers, one file until now,
were split by tool in the same build (BL732).

| Page | CSS before | of others | CSS after | of others | script before | script after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `/plotter/main` | 77.2 | 54.1 | 55.1 | 30.9 | 274.8 | 274.1 |
| `/inl-dnl/main` | 77.2 | 48.7 | 53.0 | 27.9 | 245.4 | 244.6 |
| `/smith-chart/main` | 64.3 | 42.0 | 22.1 | 0.0 | 432.5 | 426.1 |
| `/serial-monitor/main` | 58.7 | 34.5 | 34.0 | 7.5 | 247.2 | 246.5 |
| `/resistor/main` | 53.4 | 34.0 | 20.0 | 0.0 | 330.6 | 326.1 |
| `/scratchpad/main` | 48.2 | 32.8 | 14.8 | 0.0 | 287.6 | 286.9 |
| `/paint/main` | 47.5 | 32.8 | 14.1 | 0.0 | 190.3 | 189.6 |
| `/calculator/main` | 47.2 | 32.8 | 13.8 | 0.0 | 279.5 | 278.8 |
| `/instruments/main` | 46.7 | 14.8 | 32.7 | 0.0 | 329.1 | 328.4 |
| `/hash/main` | 46.5 | 32.8 | 13.1 | 0.0 | 189.2 | 188.4 |
| `/simsetup/main` | 46.5 | 34.0 | 13.1 | 0.0 | 233.4 | 232.6 |
| `/color/main` | 46.4 | 32.8 | 13.0 | 0.0 | 183.9 | 183.2 |
| `/timestamp/main` | 45.1 | 32.8 | 11.7 | 0.0 | 174.5 | 173.7 |
| `/stimulus/main` | 45.0 | 32.8 | 11.6 | 0.0 | 251.1 | 250.3 |
| `/qrcode/main` | 45.0 | 32.8 | 11.6 | 0.0 | 199.7 | 198.9 |
| `/pdf/compare` | 44.8 | 23.6 | 24.3 | 3.8 | 217.8 | 217.1 |
| `/number-formats/main` | 44.8 | 32.8 | 11.4 | 0.0 | 170.2 | 169.5 |
| `/pdf/reader` | 44.6 | 23.6 | 24.3 | 3.9 | 218.7 | 217.8 |
| `/references` | 44.4 | 34.0 | 11.0 | 0.0 | 158.6 | 157.8 |
| `/pdf/redact` | 44.4 | 23.6 | 24.3 | 4.3 | 464.3 | 463.6 |
| `/text-case/main` | 44.1 | 23.6 | 10.7 | 0.0 | 179.5 | 175.6 |
| `/em-sim/main` | 43.9 | 26.3 | 18.5 | 0.0 | 216.7 | 210.4 |
| `/pdf/sign` | 43.8 | 23.6 | 24.3 | 4.6 | 504.3 | 503.4 |
| `/pdf/ocr` | 43.5 | 23.6 | 24.3 | 4.9 | 456.7 | 455.7 |
| `/boolean/main` | 42.4 | 25.4 | 16.9 | 0.0 | 323.6 | 322.9 |
| `/base64-image/main` | 42.4 | 22.2 | 11.3 | 0.0 | 188.7 | 184.9 |
| `/fft/main` | 40.9 | 18.9 | 33.4 | 10.8 | 243.3 | 242.6 |
| `/404` | 33.7 | 24.4 | 18.8 | 8.5 | 165.3 | 164.6 |
| `/python/harness` | 33.7 | 24.4 | 18.8 | 8.5 | 204.2 | 203.5 |
| `/python/main` | 33.7 | 15.9 | 18.8 | 0.0 | 261.3 | 260.6 |
| `/pcb-viewer/main` | 28.7 | 6.7 | 13.8 | 0.0 | 183.3 | 179.4 |
| `/regex/main` | 28.0 | 15.9 | 13.2 | 0.0 | 172.6 | 171.8 |
| `/qr-reader/main` | 27.6 | 15.9 | 12.7 | 0.0 | 223.1 | 222.4 |
| `/derivative/main` | 27.4 | 15.9 | 12.5 | 0.0 | 269.6 | 268.9 |
| `/integral/main` | 27.4 | 15.9 | 12.5 | 0.0 | 280.9 | 280.2 |
| `/base-converter/main` | 27.1 | 15.9 | 12.2 | 0.0 | 169.0 | 168.3 |
| `/` | 27.0 | 15.9 | 12.1 | 0.0 | 167.4 | 166.7 |
| `/chmod/main` | 26.9 | 15.9 | 12.1 | 0.0 | 150.6 | 149.9 |
| `/3d-viewer/main` | 26.9 | 6.7 | 12.0 | 0.0 | 171.7 | 168.2 |
| `/time-date/main` | 26.7 | 15.9 | 11.8 | 0.0 | 145.1 | 144.5 |
| `/lorem-ipsum/main` | 26.4 | 15.9 | 11.5 | 0.0 | 164.2 | 163.5 |
| `/licenses` | 25.0 | 15.9 | 10.1 | 0.0 | 245.6 | 244.9 |
| `/pdf/main` | 23.9 | 6.7 | 24.3 | 5.4 | 197.0 | 196.2 |
| 28 other `/pdf/` tools, each | 42.4 | 23.6 | 24.3 | 5.4 | 213.9 to 511.9 | 213.2 to 511.1 |
| **mean of 71 pages** | **41.6** | **24.4** | **20.8** | **3.8** | **334.2** | **333.1** |

## The order of the sheets decides more than it should

When the bundler packs the sheets anew, it also changes the order they load in. Two rules of equal weight in two
sheets, on one element, for the same property, are settled by that order alone, and nothing says so. The order is no
one's choice: it follows from sizes and names, and not from the order of the imports. It can turn with any change to
any stylesheet of the studio tools.

Two tools look for it; run both after a change to stylesheets, to shared parts or to the version of Next.js, with a
copy of the old export:

- `scripts/harness/site/cssorder.mjs` reads the sources and names each pair of classes whose winner is another one now
  (1.5 s; also for dialogs and lazy parts);
- `scripts/harness/site/stylediff.mjs` opens every page from both exports and compares the computed style of every
  element in light, dark, high contrast, print, at 900 and 390 px, with hover, focus and active, in each workspace, in
  Teaching mode and after each opener of `openers.mjs` (8 to 10 minutes; one tool with `--openers <file>` for its own states).
  A rule changed on purpose was found in 27 of 28 comparisons. What it still names although nothing changed is a page
  at two moments: a file's pages being drawn (`/pdf/reader`), the Smith chart's size (below). Run such a page again, or
  compare the old export with itself.

The cure for a pair is to give the rule that should win more weight (`.bad.bad`) in the tool's own sheet.

**The colour picker's sheet stays a CSS module on purpose.** `ColorSwatchPicker.module.css` is shared by the four
studio tools and looks like a sixth bridge. As a global sheet it saved the INL & DNL analyser another 15 kB and the FFT
tool 3 kB. But the packing that followed loaded `InlExportTab.module.css` before the sheets it overrides: on a phone
the Export tab's settings had no height, the rows of its figure list had other columns, and a warning turned grey; the
plotter's Send to FFT and Align dialogs became 560 px wide instead of 440. Do not move it before those rules win by
weight (`cssorder.mjs` names them), which is for the analyser's own session.

### What does look different after this step

- **INL & DNL analyser, not settled:** two placeholder sentences in the left panel ("No logs open yet." and "No chart
  with traces is shown yet…") have a margin of 12 px on all sides instead of 4 px above and below. They carry `.muted`
  (`styles/InlPanels.module.css`, `margin: var(--pl-space-1) 0`) and `.railEmpty` (`styles/InlShell.module.css`,
  `margin: var(--pl-space-3)`). The line that settles it is `.railEmpty`'s `margin`: take it out for the old look, or
  write `.railEmpty.railEmpty` to keep the new one. The analyser's files were off limits here.
- **Serial monitor:** error lines in the logger editor and the port's settings are red, as their class says; the grey
  of the Inspector's hint used to win. The check boxes of a tile's settings have the 12 px between them that their
  sheet asks for. Both rules now win by weight.
- **Plotter:** nothing. The busy note over an eye lane and the widths of the Send to FFT and Align dialogs also hung on
  the order; they win by weight since 2026-12-24.
- **Resistor lookup:** nothing. Its own focus ring would have won over the header's round buttons, so that rule has no
  weight now (`:where`).

## What is left

- The studio tools share the plotter's sheets, so each of them carries some of the others' (the studio kit, BL464).
- Each PDF page has 5.4 kB of the sheets of five PDF tools that have one of their own.
- `NotFound.module.css` ties the page for a missing address to the Python playground's hand-over page.
- The Smith chart draws its chart at one of two sizes, 1 % apart, from one load to the next. It does so in the old
  build compared with itself too.
