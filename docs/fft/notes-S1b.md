# FFT tool: notes from S1b (browser checks, `npm run ui`)

S1 is split into S1a (engine checks, [notes-S1a.md](notes-S1a.md)), S1b (this step: `npm run ui`) and S1c
(`npm run perf` and its baseline). Files in [modules-harness.md](modules-harness.md). Commit on `fft`.

## 1. What was built

- `scripts/harness/fft/ui.mjs` with `ui-lib.mjs`: `npm run ui` runs `next build` in the worktree (retried once;
  `next-env.d.ts` and `AGENTS.md` written back), `next start -p 3029`, the areas in Edge headless (else Chrome, else
  Playwright's Chromium), the session rows, one table, and stops the server. `npm run ui http://localhost:3030` skips
  the build; `npm run ui -- --area=today` (comma list) runs some areas; `--verbose` prints every row as it comes.
  Exit 1 only on FAIL. A wait-based check gets one retry (`retry` in ui-lib, the `waits` flows as a whole).
- The plotter's `ui-lib.mjs` is **not imported**: it fixes the plotter's port and route and loads `playwright-core`
  from the plotter harness's own `node_modules`, so importing it would make this harness need the plotter's install.
  The generic lines (`startSite`, `launchBrowser`, the recorders) are kept in the FFT ui-lib instead.
- `fixtures/wav.mjs`: a families.mjs fixture as a float32 WAV in `fixtures/out/` (the 1 M-sample `tone-coh-ideal`
  for the `today` area); no new fixture family.

## 2. What moved (notes-S0 §8)

| From `scripts/harness/plotter/` | To `scripts/harness/fft/` | How |
|---|---|---|
| `ui-fftwindow.mjs` (standalone) | `ui-window.mjs`, area `window` | `git mv`, then wrapped as `runWindow`; its files go to `fixtures/out/`, screenshots only with `UI_SHOTS` |
| `ui-fftcoherent.mjs` (standalone) | `ui-coherent.mjs`, area `coherent` | the same |
| `ui-waits3.mjs`, FFT part (small file, 40 MB WAV read, Welch) | `ui-waits.mjs`, area `waits` (rows `waits`, `waits-nb`) | copied; removed from `ui-waits3.mjs` with its helpers (`slowReads`, `wav40`, `smallCsv`, `leftSeconds`); the send waits stay there |

The plotter's module map has one line per moved script pointing here. Its `UI_ONLY=waits3,waits3nb` still runs:
PASS 9, FAIL 0 (run against this step's server on 3029, with the plotter's `gen-10M-4ch` fixture generated).

## 3. The table as printed (full run, production build, Edge 158)

```
window    23 checks (setup, Shape, strip figures, Response markers, Compare, hover, 5 exports, Windowed,
          Window at f0, Blackman-Harris, Welch line, phone, Norwegian)                   PASS ×23
coherent  fitted f0, Lock M = 41, ◀, Prime M only, Lock bin width, Cancel, Done, Escape  PASS ×8
waits     small file shows no wait; 40 MB read words and MB rising; Welch words and
          segments rising; first time left within ×2                                    PASS ×4, NOTE ×1
waits-nb  the same words in Norwegian (no time-left row)                                 PASS ×3
today     a plain wheel over the plot leaves X alone; Ctrl+wheel zooms X in        XFAIL [P8]  X 0,50000000 → plain wheel 0,50000000 → Ctrl+wheel 0,50000000
today     typing "50e6" into fs gives 50 MHz with one analysis                     XFAIL [P29]  fs in use 506.000 Hz, field "506", 6 analyses
today     selecting N and typing 1024 gives N = 1024                               XFAIL [P30]  N 8192 → 8192, field "8192"
today     opening a file (1 M-sample WAV) keeps the chosen window (Blackman-Harris) XFAIL [P22]  window after the file: auto
today     the window (Blackman-Harris) and the plot tab (Window) survive a reload  XFAIL [P25]  after the reload: window auto, tab spectrum
today     the metric info dialog takes the focus, closes on Escape and gives the focus back  XFAIL [P39]  open true, focus inside false, closed by Escape false
today     High Contrast draws a dark plot                                          XFAIL [P11]  theme hc; canvas corner rgb(255,255,255), middle rgb(255,255,255)
today     the plotter's Quick send to FFT opens a new tab that shows the received dataset   PASS
session   no request leaves the origin; no uncaught page error; no console error  PASS ×3
session   storage keys left                                                        NOTE

PASS 42  FAIL 0  XFAIL 7  XPASS 0  SKIP 0  NOTE 2   (51 rows in 48 s, plus next build)
```

Each XFAIL states the wanted behaviour (ux.md §2–3, D18, D19, §11), so the step that fixes it sees XPASS and removes
the finding id from its `check(…)` call in `ui-today.mjs`. P29 measures fs from the tone's frequency (it scales with
fs) rather than the field's text, so a field that shows "50 M" passes too; P8 accepts any narrowing of X by Ctrl+wheel.

## 4. Surprising

- Edge opens its own downloads hub (`edge://downloads-hub/…`) as a page of the context when a download starts; the
  request check ignores the browser's own schemes (`edge:`, `chrome:`, `about:`) besides `data:` and `blob:`.
- An init script that writes localStorage throws on the context's first `about:blank` ("Access is denied"), an
  uncaught page error: `stored(key, value)` in ui-lib wraps it.
- The example's X range is 0–50 MHz in data-xlim (the example's own rate), and "50e6" typed key by key ends at 506 Hz
  after 3 analyses (6 when typed again on 506), as findings-page.md says.
- The worktree's plotter harness has no `node_modules` (installing it was not allowed in this session). Its area was
  run with `NODE_PATH` and a resolve hook (scratch only) taking `playwright-core` and `axe-core` from this harness's
  install; a fresh `npm install` in `scripts/harness/plotter/` makes that unnecessary.
- Generating only the plotter's `gen-10M-4ch` (`--only`) leaves a `manifest.json` that makes the site's unit test
  "every generated harness fixture loads through `load`" (`lib/plotter/worker/worker.test.ts`, at least 5 `gen-` files)
  fail `npm run verify`; the partial `fixtures/out/` was removed again. Generate all of them or none.

## 5. For S1c and later

- `npm run perf` (S1c) can reuse `startSite`, `launchBrowser`, `openArea`, `idle` and `wavFixture`.
- The `receive` and `realfiles` mirrors of notes-S0 §8 are not built yet: `today`'s send row covers a send arriving;
  the pair as Diff and the owner's C3/C4 pair come with the page steps that touch them (A4, U1b).
