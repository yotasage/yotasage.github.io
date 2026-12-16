# INL & DNL analyser: notes of step E2b (chart inputs from the session: comparisons, architecture, drift, the Sweep)

Step E2b of [milestones-7.md](milestones-7.md) (D83). Module map: [modules-export-tab.md](modules-export-tab.md).

## What was built

`components/Inl/export/inputs/`: `compare.ts` (CompareBox's data with compareMore.ts, now removed), `arch.ts`, `drift.ts`
(with `spreadWords` from InspectorDrift.tsx), `choice.ts` (`codeChoice` from CodeSelector.tsx), `settling.ts`, `sweep.ts`.
Each family has a data function of the session and the code chosen by the caller (`compareData`, `archView`,
`driftView`; never the Analyser's pick) and an input builder (`compareInput`, `archInput`, `driftInput`,
`settlingInput`, `sweepInput`) that draws at any theme and size without pick and hover. `useCompare`, `useArch` and
`useDriftView` are `useMemo`s over the data functions; CompareBox, ArchBox and DriftBox keep one `useMemo` of the
builder and spread their pick and hover over it for the screen; the figure slot and the Python input call it as it is.
The code was moved, not rewritten.

The Sweep's lane code (the padded span, the lanes' inputs, the chart's input) moved from Overview.tsx into
overviewLanes.ts, so Overview and the Export tab share it without a new first-load module; overviewLanes.ts and
compare.ts take the log names from logLook.ts instead of LogsPanel.tsx, so Node can load them. `sweep.ts` adds
`SweepRequests` for the Export tab only (not imported by the page yet).

## Check

`lib/inl/export/inputsE2b.test.ts` with the cases of `inputsCases.ts`: 88 Default SVGs (every comparison kind of every
source, plain and with every option, Pair overlaid, side by side and stacked at 315 units; Bits, Bits change, Averaging
with and without a code; Drift model; Auxiliary on the linked fixture; the Sweep from core requests with A − B alone
and with P, N and the common mode, at 315 and 760 units; the settling chart of A and B) equal the SHA-256 in
`inputs-svg-e2b.json`, recorded first by a scratch test over copies of the hooks taken from the base commit (their
React wrappers removed by a script) and of the effects' figure inputs. The pair has no Averaging chart (4 cases
`none`). Also: the Sweep's progress (0/3 … 3/3), and an older or cancelled ask gives null. Node 26 and Node 22.

## What E3 and E5 use

- **Fixture**: `sessionFixture({ linked: true })` is the core's linked-logs fixture (`D`, with `T` linked as its
  auxiliary log; the Auxiliary chart's auxName is `'T'`); every fixture's `x.overview` is answered by the core.
- **Metas**: `compareData` needs `laneMetas(x)` (Drift's visits on the overview's clock).
- **Screen vs figure words**: Averaging and Auxiliary name their code above the plot in a figure; `screen: true`
  leaves it to the code selector. The figure titles stay in the components.
- **Defaults**: the builders take `style` and `names` optional (`{ traces: {} }`, `{}` when left out) and `view`
  optional; the Export tab passes its own looks (E3).
- **Sweep**: one `SweepRequests` per figure (or per preview); `lanes()` resolves null when replaced, so the latest ask
  wins; progress is in requests (three), each answered at once by the worker between analysis slices.
- **Words**: inputs.test.ts (E2a) registers no `inlLater`, so its ADC hashes were recorded with some ADC words as raw
  keys (AdcBox registers inlLater on the page). The output was the same before and after the move, so E2a's check
  holds; a test that wants the page's words registers `inlLater` (as inputsE2b.test.ts does).

## B-JS

116.208 → 116.302 kB (+0.094): the Sweep's moved code now crosses a module boundary (Overview.tsx calls
overviewLanes.ts). The comparison, architecture and drift builders are in the lazy `more` part, settling.ts in
`setup`. Overview.tsx 34.8 → 33.3 kB; InlTool.tsx unchanged (39.6 kB).

## Left for later

- `facts.ts`' Sweep lanes count is still the stand-in (logs + the pair); `SweepRequests` knows the lanes once asked.
- `settling.ts` takes a log's steps result (`stepsOf`); "a chosen step" is the log's profile over all its steps, as the
  Inspector draws it.
