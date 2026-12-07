# FFT tool: module map, harness (`scripts/harness/fft/`)

Its own `package.json` (`tsx`, `playwright-core` 1.65.0 as the plotter's, `axe-core`; Q2), `node_modules/`, `out/`
and `fixtures/out/` git-ignored. The site's TypeScript is loaded by `tsx` with relative imports
(`../../../lib/fft/…`), each module through `unwrap` (`m.default ?? m`, the files being CommonJS under `node16`); the
site's own packages (`fflate` for `exporters.ts`) come from the repository root, so a fresh clone needs `npm ci` at the
root and `npm install` in this folder. Python and MATLAB are needed only for `npm run refs`.
Fixtures and signals: [test-files.md](test-files.md). Budgets: [accuracy.md](accuracy.md) §4.

| File | What |
|---|---|
| `package.json` | scripts `check` (`tsx check.mjs`; `--all` adds the slow tier, `--summary` prints only FAIL/XPASS and the counts, `--only=dsp,tone,dens,misc`, `--verbose`), `fixtures`, `refs`, `ui` (`node ui.mjs`); `perf` (S1c) and `shots`, `bench`, `recheck` (S2) print where they come |
| `lib.mjs` | the A-table (`row`, `guard`, `printTable`: budget, fixture, value, truth/reference, difference, PASS / FAIL / XFAIL / XPASS / SKIP / NOTE; exit 1 only on FAIL or a budget without a row), `loadRef`, the counter-based random numbers `h32`, `u01`, `gauss`, `ksum` (Neumaier), `db10`, `db20`, `rel` |
| `check.mjs` | entry: runs the three groups and prints the table |
| `check-dsp.mjs` | A-WIN (every window and parameter set against scipy, max \|Δ\| over samples and projections), A-FACTS (`windowFacts.ts` against numpy's dense DTFT and Harris's printed digits; E2's two implementations), A-FFT (`fftReal`, `fftComplex` against numpy by projections) |
| `check-tone.mjs` | `analyse(fixture, overrides)` (`createDefaultSetup` + `runAnalysis`, the worker's entry), `mv(result, id)`; A-SNR-C, A-SNR-NC, A-SNR-W, A-F0, A-SINE, A-HARM, A-ILV*, A-NOSPUR (peak-bin SFDR outside the true leakage), A-LEVEL, A-IMD, A-MATLAB, A-PLOTTER (`lib/plotter/harmonics.ts` `harmonicsSl` on the same records), the REF rows (numpy against the truth, fixture stamps); `XF`, today's expected failures by budget and fixture or window |
| `check-misc.mjs` | A-DENS (Welch NSD, integrated noise, the Y units), A-RESAMPLE, A-READ (the tool's `parsers.ts` against `lib/waveforms/loaders.ts`; decimal commas, an LTspice UTF-16 `.raw`), A-EXPORT, HOSTILE (no crash), SEC (hostile presets through `loadSavedPresets`, hostile `#s=` links through `decodeSettingsHash`, escapes in `exporters.ts` and `results.ts`) |
| `fixtures/families.mjs` | every fixture family (accuracy.md §3) with its truth; `FIXTURES`, `fixture(name)` (made once, cached), `forget`, `stamp`; constants `NC`, `HARM`, `TWO`, `ILV`, `NONUNI`, `FS_PP`, `FS_HZ` |
| `fixtures/generate.mjs` | writes the fixtures to `fixtures/out/` with sidecars and `index.json` (`--all`, `--only=`) |
| `ui.mjs` | `npm run ui [base URL] [-- --area=window,coherent,waits,today] [--verbose]`: without a base URL `next build` in the worktree (retried once; `next-env.d.ts`, `AGENTS.md` written back) and `next start -p 3029`, stopped at the end; with one (e.g. `next dev -p 3030`) no build. Areas in `AREAS`, then the session rows (no request leaves the origin, no page or console error, the storage keys as a NOTE); one table area / check / PASS, FAIL, XFAIL [finding], XPASS, SKIP, NOTE; exit 1 only on FAIL |
| `ui-lib.mjs` | the UI table (`check(area, name, ok, detail, xfail)`, `skip`, `note`, `guard`, `retry`: one retry for a wait-based check, `printUiTable`), `startSite`, `launchBrowser` (Edge, Chrome, Playwright's Chromium; the plotter's ui-lib is not imported, as it fixes the plotter's port and route and loads playwright-core from the plotter harness's install), `session`, `record`, `openArea(browser, base, area, { viewport, init, route, downloads })`, `stored(key, value)` (an init entry for localStorage, e.g. `site.theme`, `site.lang`), `closeArea`, `shell`, `plot` (the `data-*` of `fft-shell` and `fft-plot`), `waitFor`, `idle`, `shot` (only with `UI_SHOTS=<folder>`, ≤ 1000 px), `npyFloat64` |
| `ui-window.mjs` | area `window` (moved from the plotter's `ui-fftwindow.mjs`, FW2): the window view, figure strip, exports, Time tab's Windowed, Window at f0, Welch's line, phone width, Norwegian; 23 checks |
| `ui-coherent.mjs` | area `coherent` (moved from the plotter's `ui-fftcoherent.mjs`, BL227): the Coherent setup panel against a copy of `coherent.ts`'s rules; 8 checks |
| `ui-waits.mjs` | area `waits` (`waits`, `waits-nb` rows; the FFT part of the plotter's `ui-waits3.mjs`): a small file shows nothing, a 40 MB WAV's read (reads slowed 40 ms/MiB), a long Welch analysis with its segments and time left; a flow with a failing row runs once more |
| `ui-today.mjs` | area `today`: today's page failures written as the wanted behaviour, XFAIL with their finding (P8 wheel, P29 "50e6", P30 N retyped, P22 window kept on a file, P25 reload, P39 info dialog, P11 High Contrast), and the plotter's Quick send to FFT into a new tab (PASS). A fix shows as XPASS: remove the finding from its `check` |
| `fixtures/wav.mjs` | `wavFixture(name)`: a families.mjs fixture as a mono float32 WAV in `fixtures/out/` (made once), e.g. the 1 M-sample `tone-coh-ideal` |
| `refs.mjs` | `npm run refs`: fixtures, then the Python references, then MATLAB when found |
| `refcommon.py` | the Python side of `h32`/`u01`, exact sums, projections, fixture reading, JSON writing |
| `ref-windows.py`, `ref-fft.py`, `ref-metrics.py`, `ref-matlab.m` | the references → `ref/windows.json`, `ref/fft.json`, `ref/metrics.json`, `ref/matlab.json` (committed) |
