# X1b-1a: the start screen and an empty first visit (page)

Step X1b-1a of X1 ([notes-X1-research.md](notes-X1-research.md) §8 "X1b-1", split by the coordinator into X1b-1a, this
step, and X1b-1b, the recent files on the page). Owner defaults taken 2026-12-10: a first visit shows the start screen
with the 12-bit example's card first, one click analyses it; a returning visitor's session opens as before.

## 1. What was made

- **The generators off the first load.** `lib/fft/data/presets.ts` keeps the ids and meta (1.7 kB); the generators are
  `lib/fft/data/presetGen.ts`. `components/Fft/session.ts` `loadPresetGen()` fetches it by `await import`; its callers
  are async: the restore and the link (`useFftSession`, only when the session or link names an example; `restoredDoc`
  and `linkDoc` take the `gen`), the Datasets section's example buttons and the start screen's cards (`onLoadPreset`,
  a failed fetch said by `fft.data.exampleFailed`). The worker-lost fallback no longer opens the example. Tests and
  `check-tone.mjs`/`check-welch.mjs` import the generator from presetGen.ts.
- **An empty first visit.** The store starts with no dataset (`initialState()`); nothing is generated or analysed until
  the visitor opens something. `restoredDoc` with nothing usable leaves the page empty (the session note still names
  what was lost). `fft-first` shows "Analysing…" (was "Analysing the example…") only while a listed dataset waits.
- **The start screen** (`components/Fft/start/StartScreen.tsx`, a `dynamic` entry in lazy.tsx, fetched at mount by
  `preloadStartScreen` when localStorage holds no session): shown in the stage when `ready` and no dataset, or after the
  title bar's Start button; the work under it stays laid out in a `display: contents` box made `inert`. ux.md §6 order:
  Continue (only over the work, with its name), the drop zone (drop on it; Open through its own hidden input, read by
  the page's opener with its wait, Cancel and fixes; Paste data shows Data & Setup, opens the Datasets section and sends
  `PASTE_OPEN`, which opens and focuses its text box), the marked place for X1b-1b's recent files (prop `recent`), the
  six examples as cards (`thumbPath(exampleThumb(id), 120, 48)` as a line over its fill in the accent, name and tip),
  the formats in one line (`OPEN_ACCEPT`), "Files stay on this device". Words `lib/ui/i18n/fftStart.ts`/`fftStartNb.ts`
  (English registered by `i18nRegister/fftStart.ts` from the chunk, Norwegian in the tool's loader, both in
  translations.ts); styles `styles/FftStart.module.css` (the plotter's design, `--pl-*` tokens only, 40 px controls).
- **The Start button** `fft-start-button` in the title bar's left group (`fft.shell.start`, title
  `fft.shell.startTitle`). Continue or Escape (the screen's heading takes the focus over the work) ends it; so does any
  open (the active dataset changes, or an example's press resolves). Nothing is lost: the plot, its view and the
  history stay. The shell's `data-start` is `1` while the screen shows (for the harness).
- **An open on an empty page is the page's start** (`dispatchOpen` in session.ts: a `load` with the opened document, no
  undo entry), for files, examples and the plotter's sends alike, so the history after the first open is what it was
  when the page opened on the example; Undo has no empty page to go back to, and Start shows the start screen.
  Settings are kept (D18): the open is `applyDocAction(openDataset)` on the page's document.

## 2. B-JS

| | B-JS (gzip, 15 scripts) |
|---|---|
| Before (X1a, `8b58597c`) | 251.0 kB |
| After the presets split and the empty start alone | 249.6 kB (−1.4) |
| After the step (start screen lazy; Start button, `data-start`, the decision, `dispatchOpen`, the paste event, 3 first-load words) | 249.8 kB (14 scripts), 1.7 kB of room |

The start screen, its words, styles, the example thumbs and `thumbPath` are one lazy chunk; no first-load CSS module is
imported by it.

## 3. The harness

- `ui-lib.mjs`: `openArea(..., { start = 'example' })` calls `startExample(page)` after `idle` when the shell's
  `data-start` is `1` (not after a restored session); `start: 'none'` leaves the screen. `startExample(page, id)` clicks
  `fft-start-example-<id>`, waits for the analysis and for the session's autosave (500 ms after the open), so an area's
  reload right after restores it; it throws when the Theory tab hides the start screen.
- `perf.mjs`: `newPage({ start })` the same; **B-START** is the plotter's: cold start → the 12-bit card shown (polled
  every frame) → clicked → the result settled and painted (page time from navigation), ≤ 1.0 s and no task over 50 ms.
- `shots-states.mjs`: `start` is built (a first visit's start screen); `arrival` is the example after one click; every
  other state's `run` starts with `startExample` (ui-a11y.mjs's extra states too), so axe (`a11y`, three themes) and
  `layout` (EN and NB at 390, 1024, 1440) scan the start screen.
- New area `start` (`ui-start.mjs`, 12 checks): a first visit with no analysis, the parts and lines, the cards with
  thumbnails, Paste data, one click, a reload, Start with Continue and with Escape, Open and a pick in two actions
  (`filechooser`), NB, 390 px.
- `openArea` also clicks the example on the FFT page with a hash or a query (`?fftSlowParts=600` of `notes`, a
  Compare link), as the page opened on the example there too.
- Rewired to the new start: `ui-theory.mjs` (the Two-Tone press waited for by name; the saved session the one naming
  `two-tone`, since the start screen's example already wrote one; `#theory` and the old v2 links with `start: 'none'`;
  `#fft-theory-m-M-SNDR` loaded after the example's session, as a part is made from the analysis), `ui-scene.mjs`
  `firstDraw` (the example clicked on the first visit; the reloads restore it).

## 4. Numbers and two fixes found by the areas

- npm test 1154 pass, 0 fail, 2 skipped (no new unit tests; the plotter's random `sliced.test.ts` case failed once
  under load and passed rerun); FFT `npm run check` 487 PASS, 0 FAIL, 1 XFAIL (E2); B-JS 249.8 kB; B-START median
  669 ms (card shown 221 ms, no long task; one run of five once had a 78 ms task, gone on the rerun). The whole
  `npm run ui` 531 PASS, 0 FAIL, 11 NOTE (no flaky row this time); `npm run verify` passes.
- The headline strip's meter view made the stage's other children inert; the work is now one level down, so it looks
  for FftTool's `data-stage-work` box first (HeadlineStrip.tsx).
- Data & Setup's Window list said "Auto (Rectangular / BH4)" before a result, 4 px too wide at 1024 and 1440 px now that
  the empty page lasts: plain "Auto" until there is a result (WindowSection.tsx).
- A link that opens an example on an empty page is also the page's start (`load`, no undo entry).

## 5. What X1b-1b and X1b-2 need

- **X1b-1b (recent files on the page and their restore, notes-X1a.md §4):** pass the recent list as StartScreen's
  `recent` prop (or render it inside, from a lazy `recent.ts` reader); remember every file with `rememberFile` (stop
  `rememberDataset`), set thumbs after the first result, re-read from `files` on restore, Remove and Clear all, then
  delete storage.ts's v1 recent code (B-JS room). `fft-start-recent-*` test ids; rows in `ui-start.mjs`. The start
  screen's chunk is fetched only without a session: with one, the Start button's first press fetches it (≈ 150 ms
  `FftLazyLoading` at most on a cold cache).
- **X1b-2 (open from anywhere):** the window `drop`/`dragover` with an overlay (the start screen's drop zone and the
  Datasets box stop their own propagation; the start screen's handler calls `stopPropagation`), paste with files or
  text outside text fields, Ctrl+O and Ctrl+V; then Paste data on the start screen can read the clipboard first
  (the plotter's), falling back to today's text box. The start screen has no keys of its own but Escape over the work.
