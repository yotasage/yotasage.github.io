# FFT tool: module map, harness (`scripts/harness/fft/`)

Its own `package.json` (`tsx`, `playwright-core` 1.65.0 as the plotter's, `axe-core`; Q2), `node_modules/`, `out/`
and `fixtures/out/` git-ignored. The site's TypeScript is loaded by `tsx` with relative imports
(`../../../lib/fft/…`), each module through `unwrap` (`m.default ?? m`, the files being CommonJS under `node16`); the
site's own packages (`fflate` for `exporters.ts`) come from the repository root, so a fresh clone needs `npm ci` at the
root and `npm install` in this folder. Python and MATLAB are needed only for `npm run refs`.
Fixtures and signals: [test-files.md](test-files.md). Budgets: [accuracy.md](accuracy.md) §4.

| File | What |
|---|---|
| `package.json` | scripts `check` (`tsx check.mjs`; `--all` adds the slow tier, `--summary` prints only FAIL/XPASS and the counts, `--only=dsp,tone,dens,misc`, `--verbose`), `fixtures`, `refs`; `ui`, `perf` (S1b) and `shots`, `bench`, `recheck` (S2) print where they come |
| `lib.mjs` | the A-table (`row`, `guard`, `printTable`: budget, fixture, value, truth/reference, difference, PASS / FAIL / XFAIL / XPASS / SKIP / NOTE; exit 1 only on FAIL or a budget without a row), `loadRef`, the counter-based random numbers `h32`, `u01`, `gauss`, `ksum` (Neumaier), `db10`, `db20`, `rel` |
| `check.mjs` | entry: runs the three groups and prints the table |
| `check-dsp.mjs` | A-WIN (every window and parameter set against scipy, max \|Δ\| over samples and projections), A-FACTS (`windowFacts.ts` against numpy's dense DTFT and Harris's printed digits; E2's two implementations), A-FFT (`fftReal`, `fftComplex` against numpy by projections) |
| `check-tone.mjs` | `analyse(fixture, overrides)` (`createDefaultSetup` + `runAnalysis`, the worker's entry), `mv(result, id)`; A-SNR-C, A-SNR-NC, A-SNR-W, A-F0, A-SINE, A-HARM, A-ILV*, A-NOSPUR (peak-bin SFDR outside the true leakage), A-LEVEL, A-IMD, A-MATLAB, A-PLOTTER (`lib/plotter/harmonics.ts` `harmonicsSl` on the same records), the REF rows (numpy against the truth, fixture stamps); `XF`, today's expected failures by budget and fixture or window |
| `check-misc.mjs` | A-DENS (Welch NSD, integrated noise, the Y units), A-RESAMPLE, A-READ (the tool's `parsers.ts` against `lib/waveforms/loaders.ts`; decimal commas, an LTspice UTF-16 `.raw`), A-EXPORT, HOSTILE (no crash), SEC (hostile presets through `loadSavedPresets`, hostile `#s=` links through `decodeSettingsHash`, escapes in `exporters.ts` and `results.ts`) |
| `fixtures/families.mjs` | every fixture family (accuracy.md §3) with its truth; `FIXTURES`, `fixture(name)` (made once, cached), `forget`, `stamp`; constants `NC`, `HARM`, `TWO`, `ILV`, `NONUNI`, `FS_PP`, `FS_HZ` |
| `fixtures/generate.mjs` | writes the fixtures to `fixtures/out/` with sidecars and `index.json` (`--all`, `--only=`) |
| `refs.mjs` | `npm run refs`: fixtures, then the Python references, then MATLAB when found |
| `refcommon.py` | the Python side of `h32`/`u01`, exact sums, projections, fixture reading, JSON writing |
| `ref-windows.py`, `ref-fft.py`, `ref-metrics.py`, `ref-matlab.m` | the references → `ref/windows.json`, `ref/fft.json`, `ref/metrics.json`, `ref/matlab.json` (committed) |
