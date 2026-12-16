# U7: the Theory as a tab in the title bar (owner's D40)

milestones.md U7, decisions.md D40 (amends D22). **Done.**

## What the visitor sees

- **Tabs:** "Analyzer · Theory" (NB "Analysator · Teori"), the site's `components/UI/PillTabs.tsx` imported unchanged
  (`size="sm"` to fit the studio's 36 px title bar, `idPrefix="fft-ws"`), centred in the title bar: the left group
  (home, name, dataset) and the right group (theme, EN/NB, palette, settings) share the room beside the tabs equally, so
  the dataset's name gives way first. Below 768 px they lead the phone's top bar (the well without its padding there,
  so the bar stays one 40 px row of 48 px); the title bar then has none. The old Theory button is gone.
- **The view:** a full-width panel over the shell's rows under the title bar (under the top bar on a phone, whose
  tabs stay while its other parts are hidden and inert): "← Back to the analyzer" (the arrow drawn by CSS, not read),
  the title, then TheoryPanel in a column of at most 880 px. The drawer, Full width and × are gone (TheoryDrawer.tsx
  deleted, with `fft.theory.wide|narrow|close`).
- **Ways in:** the Theory tab (click, or ArrowRight/End on the Analyzer tab), each metric's "i" (at its part, heading
  focused), `#theory` and `#fft-theory-m-<id>` on load or on a hash change, a session saved on the tab, an old
  session or v2 link naming `theory`. **Ways out:** the Analyzer tab, Escape (not inside a dialog, menu or list) and
  Back. The focus goes back to the "i" that opened it, else to the Analyzer tab.
- **Address and session:** while Theory shows, the address names it (`#theory` or the part, by replaceState, so a
  reload opens the right section) and the session's `ui.workspace` is `'theory'`; leaving clears both.

## How it is built

- **Shell (FftShell.tsx, FftShell.module.css):** the shell is now a CSS grid of one column and six rows (title bar,
  notes, toolbar row, body, status line, phone bar), each part `grid-column: 1`. The view spans rows 2 to the end (4 to
  the end on a phone) over them, so the analyzer keeps its size: its parts get `inert` and `data-away`
  (`visibility: hidden`), never `display: none`. They sit in `fft-ws-panel-analyzer` (`role=tabpanel`,
  `display: contents`). An open phone sheet is hidden too (its own `visibility: visible` overridden). Without the
  explicit column, the rows whose cells the view takes were auto-placed in a second column (seen in the first run).
- **theoryTab.tsx (first load):** `useTheoryTab(store)` holds the state, the address, the store's `ui.workspace` (a
  store subscription puts it right after a restored session's `load` replaced the ui), the focus return (a layout
  effect, after the shell's `inert` is gone in the same commit), Escape and the hash. `onOpenTheory` (session, old link)
  acts only before the address or the visitor chose, so a session read late (IndexedDB) does not reopen a Theory the
  visitor just left. `WorkspaceTabs`, `theoryPartId`, `theoryAt`.
- **Keys off:** `keysOff(el)` / `setKeysAway` in fftStore.tsx gate undo, the plot's keys, cursors, markers, the meter's
  Escape and the sheets' Escape while Theory shows. Nothing in the analyzer changes, so the worker is sent nothing.
- **State:** `FftWorkspace` is `'analyzer' | 'theory'`; `WORKSPACES` stays `['analyzer']`, so a saved `'theory'` is
  read as the Analyzer with `openTheory` as before (no new problem names); a unit test checks the round trip.
- **Skip link:** while Theory shows it goes to the Theory's text.

## B-JS

PillTabs and its `DesignSystem.module.css` class map cost about 2.1 kB gzip: 252.9 kB, OVER. Moved off the first load
(lazy.tsx): the phone's PhoneTopBar, PhoneNav and SheetHead (notes-U5c §3's candidate; only below 768 px;
`useFftSheets` moved to fftSheets.ts and stays), the Theory view itself (now one chunk with TheoryPanel), and the
worker-lost notice (LostNotice.tsx). **251.2 kB, 15 scripts, PASS** (0.3 kB left; the skip link's new target is
the last 0.1 kB). B-SETTING median 207 ms, B-START 224 ms (5 runs each, PASS).

## Checks

- Area `theory` rewritten (12 checks; the drawer's "over the Results pane, ≥ 480 px" and "Full width and ×" rows
  replaced by: the view over the page with the analyzer inert and laid out; the tab at the top with the address and
  session; Back with the focus; nothing sent or rendered there and back; reload; every way by mouse and keys in EN and
  NB at 390, 1024 and 1440; `#theory` and a part's anchor). The first round there loads the Theory's chunk, whose words
  render the page's word users once (as the drawer's did); the check measures the next round (BL316).
- `onehome`, `a11y`, `numbers`, `phone`, `today`, `shots-states.mjs` open the Theory by its tab; `onehome` wants the
  title bar's tabs to be Analyzer and Theory, `phone` six items in the top bar.
- axe on the Theory view (EN, NB × Light, Dark, High Contrast × 1440, 390): no serious or critical issue, colour
  contrast 0; moderate landmark-one-main remains (the page's `main` is the inert analyzer's, BL315).
- `npm run check` (harness): 461 PASS, 0 FAIL, 1 XFAIL (E2), the `words` rows included. `npm run ui` whole, once:
  **378 PASS, 0 FAIL** (U6b-2b: 373 PASS and the hover flake; `theory` went from 10 to 12 checks, the drawer's
  two rows replaced by six).
  `npm test` 1038 pass (two of the plotter's worker timing tests failed once while a build ran beside them, passed
  idle). `tsc --noEmit` and `check:repo` clean.

## Differs from D40

Nothing in what the visitor sees. Two choices D40 left open: the tabs are PillTabs' small size (the studio title bar),
and on a phone the view starts under the top bar (whose tabs it keeps) rather than under the title bar.
