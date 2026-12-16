# X1c: the read error card

Step X1c of the FFT plan ([status.md](status.md), research [notes-X1-research.md](notes-X1-research.md) §1 and §8).
Finding P23 is fixed.

## What was made

- **One card for every failed read** ([components/Fft/start/ReadErrorCard.tsx](../../components/Fft/start/ReadErrorCard.tsx),
  lazy through `lazy.tsx` `ReadErrorCard`, its own chunk): the plotter's error card design, imported unchanged
  (styles/PlotterLoad.module.css `.dock`, `.card`, `.error`, `.excerpt`, `.btn`, `.primary`, `.hint`), drawn in the stage
  after the start screen, so it shows over the start screen or the plot whichever way the file came: the start screen's
  Open, a recent file, a drop, a paste, Ctrl+O and the Datasets box all end in `useFftOpen`'s `readProblems`. Its title
  names the file (or the count), then per file the message with file, line and column, the excerpt ("Found"), and its
  actions. The Datasets section's banner is gone (one home); `fft-read-error` keeps `data-key`, `data-line`,
  `data-column` and `button[data-fix]`, so `files` and the screenshot matrix's `broken` state read it as before.
- **Focus**: the card's heading takes the focus when it comes; × and Escape close it and give the focus back to what had
  it then (Open, the recent entry, the Datasets box). Escape is a window capture listener that marks the key used, so
  the start screen over the work does not also take it as Continue. Closing only clears the problems: nothing behind it
  changes.
- **Read as raw samples** when `problem.raw`: the plotter's `RawSamplesForm`, starting from `params.rawType`/`rawOrder`;
  Read sends `{...fix, raw}` through `readUnits` (the wait and Cancel as any read), and the kept source carries the fix,
  so the recent entry opens the file again the same way. **Shared code**: RawSamplesForm.tsx's props were narrowed, type
  only, to `Pick<FileLoader, 'readRaw'>` and `Pick<LoadFailure, 'file' | 'params'>` (the coordinator's agreement; the
  plotter's LoadPanel compiles and behaves as before).
- **Choose <file>…** for the `pair` problem: a file chooser (accept = the needed file's extension) whose pick is read with
  the first file through `pairFiles([source, picked])`, as the plotter's `plotter-load-pick`.
- While a fix, a raw read or a pick runs, the card's buttons are disabled until the read ends (`aria-busy`).
- **A cap's reason in Norwegian**: `readProblem` now gives a `WaveformLimitError`'s code as `params.why` with its values,
  and the card words it with `fft.start.limit.<why>` (the plotter's limit sentences) inside `fft.data.err.limit`. The
  readers' other `detail` texts (a damaged file's reason) have no key and stay English.
- `ReadProblemView` moved to useFftOpen.ts: `fix(id)`, `source`, `readRaw(raw)`, `pairWith(picked)`; `dismissProblems`.
- New words in lib/ui/i18n/fftStart.ts and fftStartNb.ts (title, close, found, choose, the hint and the 12 caps).

## Numbers

- B-JS 250.7 kB (unchanged: the card, the form and their words are off the first load; the banner left
  DatasetsSection), B-START median 624 ms.
- `npm test`: 1155 pass, 0 fail (1 new in lib/fft/data/open.test.ts). `npm run typecheck` clean.
- FFT `npm run check`: 487 PASS, 0 FAIL, 1 XFAIL. Plotter `npm run check`: 257 PASS; its ui areas `formats` and
  `formatsnb` (the plotter's own raw-samples form): 35 PASS, 0 FAIL.
- Whole FFT `npm run ui`: 573 PASS, 0 FAIL (558 before). `npm run verify`: typecheck, check:repo and build:export
  pass; `npm test` failed only the known timing tests sliced.test.ts and handoffProgress.test.ts under load, both
  passing when run alone.
- New ui rows (scripts/harness/fft/ui-start-error.mjs): 12 in area `start`, 3 in `a11y` (part `card`, axe in the three
  themes); `files` 7 PASS as before.

## Left

- Not checked: a file that fails when opened from the Data & Setup sheet on a phone (the card is in the stage, under
  the sheet while it is open); the start screen's opens are checked at 390 px.
- A retry replaces the whole list of problems (as the banner did); with several failed files, fixing one drops the
  others' cards. Opening them again shows them.
- The readers' free-text `detail` (damaged files, `other`) is still English.
