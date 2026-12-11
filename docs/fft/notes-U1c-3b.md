# Notes from step U1c-3b: Examples and Theory (closes U1c)

**Done**: the Examples workspace is gone (the Datasets section's list is the examples' one home, P3 fixed), Theory is a
panel over the Results pane opened from the title bar and from each metric's "i" (P47 in part), the title bar's
workspace tabs are gone (D22 complete), and the stacked dock on a phone is readable again. **U1c is done.**

## 1. What changed

- **Examples**: the six starter waveforms in the Datasets section are the only place the presets live (each with
  `fft-example-<id>` and its description as the tooltip, as before). `ExamplesGallery` is no longer used by the FFT
  tool. No thumbnails: their pictures are X1's (P46).
- **Theory panel**: `TheoryDrawer.tsx` (the frame, in the main chunk) and `TheoryPanel.tsx` (was
  `TheoryWorkspace.tsx`, lazy as P2 made it; B-JS 248.2 kB). The panel is drawn in the stage row over the Results pane
  (at least 480 px), "Full width" covers the row, and on a phone it covers the screen. Citations still come through
  `Bibliography` from `getStaticProps`. The words are today's (U6 translates; N9 links every number).
- **The "i"**: it now opens the Theory panel at that metric's part (heading, description, formula, convention, source
  cited by number when it is in references.bib). The separate metric info dialog is gone. Why this one rather than a
  short dialog with "Read more": the dialog held exactly the formula and convention the panel now holds, so keeping
  both would put the same text in two places (design.md §1, nothing twice); the panel shows it with the theory around
  it and keeps the plot in view. The panel is a non-modal `role=dialog`: the focus goes in at once (its title, then
  the metric's heading once the lazy content is drawn), Escape inside it or × closes it, and the focus goes back to
  the "i" or the title bar's Theory button. No focus trap, since it is not modal (P39's `useDialogFocus` stays for the
  modal Coherent setup).
- **Workspaces**: `FftWorkspace` is `'analyzer'` only. `legacyWorkspace()` in `lib/fft/state/doc.ts` maps the old
  names: a session or a v2 link naming `compare` opens the Compare tab with the overlays (U1c-3a), `theory` opens the
  Theory panel (`openTheory` on `CheckedSession`, `Restored` and `DecodedLink`), and `examples` opens the Analyzer. None
  of them counts as a problem. Unit tests are in `autosave.test.ts` and `link.test.ts`. The shell has no
  `data-workspace` or `page` any more, and `pages/fft/main.tsx` holds no workspace state.
- **Phone dock**: in the stacked phone layout `.dockPanel` had `flex: 1 1 0` in an auto-height column, so it got no
  height. It now takes its content's height, at least 120 px (`FftShell.module.css`). The bottom sheets are U5's.
- **A CSS order fix**: when the title bar stopped importing `PillTabs`, the CSS chunks loaded in a different order,
  and PlSelect's `.wrap { width: 100% }` beat the toolbar's `.compact { width: auto }`, so the toolbar's lists took
  the whole row (area `dock` failed). `.compact` now uses two classes. Look for this whenever an import is dropped.

## 2. Numbers

- `npm run verify` passes. `npm run check`: PASS 312, FAIL 0, XFAIL 1.
- `npm run ui` whole: PASS 133, FAIL 0, XFAIL 13, NOTE 4 (was 121 / 0 / 14). P3's onehome row is a plain PASS (one home,
  no title bar tabs). New area `theory` has 10 checks (an example from the Datasets list; each of the 14 "i"s opens its
  part focused and in view, Escape closes it and the focus returns; the panel's place; the title bar button with
  citations and references; Full width and ×; old sessions and links for `examples` and `theory`; phone). `dock` has
  `phoneDock` (each tab ≥ 120 px and visible at 390×844: Harmonics, Spurs, Window figures and Compare all pass).
  `onehome` walks the Theory panel (`PLACES` `fft-theory`, 143 controls), and the `today` P39 row checks the panel.
- `npm run perf -- --budget=B-SETTING,B-HOVER,B-JS --runs=5`: B-SETTING median 222 ms (p95 232), B-HOVER p95 1.6 ms,
  B-JS 248.2 kB gzip (≤ 251.5).
- **U1c's "Done when"**: the plot takes 61.0 % of 1440×900 with both panels open and 88.1 % with both closed. Every
  setting is reachable (onehome). The shots (`npm run shots -- --step=U1c-3b`, 130) were looked at downscaled: 1440 in
  Light, Dark, HC and NB, 1024 in Light, 390 in Light and HC. The theory state now opens the panel from the "i" of
  SNDR, and it reads well in Light and HC at 1440 and 1024 and over the whole screen at 390.

## 3. Seen in the shots, for later steps (not fixed here)

- **U2a**: the plot stays white in Dark and HC (P11). On a phone the legend covers f₀'s marker.
- **U4**: below 1280 px the toolbar wraps to two rows (1024: Show on a second line). The duplicates in onehome's XFAIL
  rows (P1, P2, P59, P60).
- **U5**: on a phone the sticky status line covers part of the Datasets drop zone in a full-page shot, the dock's tab
  strip is cut at the right ("Compar…", it scrolls), and the page is long (about 3970 px).
- **U6**: the chosen starter waveform's label is white on light blue in Light and dim in Dark and HC. The "Check at
  Coherent Sampling →" link under Conventions is white on white in Light at 390. The Theory prose and the metric
  descriptions are English only (P41, P47).
