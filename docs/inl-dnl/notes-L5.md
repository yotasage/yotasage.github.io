# Notes from step L5 (worker, engine)

## Built

- `lib/inl/worker/protocol.ts`: version 1, requests `open` (File/Blob objects cloned, or bytes transferred), `group`
  (the whole list of grouping edits), `close`, `analyse` (`InlSettingsV1`), `cancel`; replies `ready`, `progress`,
  `result`, `error`, `cancelled`. `checkRequest` and `checkReply` are strict (an unknown field, a wrong type, NaN, a value
  out of range refuses the message; own fields only, so `constructor` or `__proto__` keys are refused too);
  `checkSettings` is the settings check alone for L7's session files and links (S3).
- `core.ts` `InlCore`: `open` (read, then group), `addParts` (tests, harness), `group`, `close`, `analyse`; `stageKey`,
  `stableJson`, `defaultPause`, `InlCancelled`, `InlError`. `serve.ts` serves a core on a port (the worker's `self`, the
  page's fallback, a Node worker in the harness) with a queue, cancel and `dedupe`. `inl.worker.ts` is the entry,
  `local.ts` the page's fallback, `spawn.ts` `openInlClient({ forceLocal, waits })` (worker, `ready` within 10 s, else
  the fallback by `await import`), `client.ts` `InlClient`.
- `lib/inl/waits.ts` `inlWaits` (a `WaitRegistry`, lib/waits unchanged) and `lib/ui/i18n/inl.ts` (`inl.wait.*`, EN/NB).
- To keep slices short, `settling.ts` gains `settlingJob` (the profile as a generator; `settlingProfile` runs it to the
  end, same arithmetic) and the steps job yields while it places edges and while it makes the settling profile. At 10M
  the longest steps step fell from 250 ms to 23–31 ms; results are unchanged (the unit tests and every harness number).

## Cache keys

`stageKey(stage, inputs, settings)` = stage name + 28 hex digits of two cyrb53 hashes of the input keys and the stage's
own settings with every default filled in (`stableJson`: sorted keys, ±Infinity spelled out). Keys depend on settings
only, so the core knows before it runs what is kept: group (the log's part ids) → select (the normalised selection) →
steps → levels → linearity (line, combine, weights, runs, ideal + bit-weight settings); pairs (both logs' levels keys +
the pair settings with the clock defaults filled in) → the pair's linearity (all linearity settings + bit weights).
One result per log (or pair) and stage is kept; results of logs that are gone are dropped at regrouping. Parts are kept
by id (name, size, last modified) for the session, so opening the same files again reads nothing.

## Timings (workstation, Node 26, `npm run check -- --only core`)

| What | Result |
|---|---|
| Owner A0 + B0, both files to the full result with the pair | 0.34 s (B-OWNER ≤ 1.5 s, engine only) |
| B-SETTING (line → best) / B-REDETECT (k → 9), owner | 42 ms, reruns linearity ×3 / 124 ms, reruns steps ×2, levels ×2, pairs, linearity ×3 |
| synth-1M files (23 MB) to the result, in this thread / in a worker | 0.55 s / 0.64 s (B-1M ≤ 2 s) |
| synth-10M from the part, in this thread / in a worker | 2.3 s / 2.4 s (B-10M ≤ 20 s), 43 progress reports |
| Max event-loop delay on the main thread while the worker reads 1M / analyses 10M | 15.7 / 16.1 ms (B-TASK ≤ 50 ms; includes taking in the results) |
| Cancel at 10M during the steps | 5–8 ms (≤ 200 ms) |
| Longest step per stage at 10M | read 9 ms, steps 23–31, select 44 (once 194), levels 36, linearity 158–205 ms |

Misses: the one-call stages are one step each, so at 10M a slice reaches 200 ms in linearity (4096 codes) and 44 ms in
the selection mask; in the worker this does not touch the page (16 ms above), but a cancel landing in the linearity
stage waits for it and the page's fallback has tasks that long. BL248. The 10M fixture has no text, so reading a
250 MB file is not timed (BL249); 1M is read through the core (0.23 s for 23 MB).

The harness runs the core in a worker_threads worker through `core-worker.mjs`, which serves the compiled `serve.js` on
`parentPort`: `inl.worker.ts` itself needs a browser's `self` and the bundler, so it is not loaded in Node.

## What L6 needs

- Make the client once: `const client = await openInlClient({ waits: inlWaits, forceLocal: query.inlHost === 'local' })`
  (spawn.ts, loaded with `await import` on first drop so the core stays out of the first load); `client.kind` says
  worker or page (`inl.wait.noWorker` for the note).
- `client.open(files)` → `LogsPayload { parts: PartInfo[], failed, logs: LogInfo[], stats }`; `client.group(edits)` and
  `client.close(ids | null)` answer the same. `client.analyse(settings, { onProgress })` → `InlJob { id, result, cancel }`;
  `result` resolves to `AnalysePayload { logs: LogAnalysis[], pairs: PairAnalysis[], stats }` with every `Keyed.value`
  filled in (`mask` SampleMask, `steps` StepsResult, `levels` LevelsResult, `linearity { linearity, bitWeights }`; a
  pair's `pair` PairResult and `linearity { linearity: PairLinearity, bitWeights | null }`), or rejects with
  `InlCancelledError` or `InlRequestError { code }`. Keys change exactly when a result changes, so the page can memoise
  its drawings by `Keyed.key`. Cancel a running analysis before sending the next (the core runs requests in order).
- Settings: `InlSettingsV1 { v: 1, only?, defaults?: LogSettings, logs?: { [logId]: LogSettings }, pairs?: [{ p, n,
  settings? }], linearity?, bitWeights? }`; `LogSettings { selection?, steps?, levels? }`, each field over the defaults,
  then the stage defaults. Typed clocks go in a pair's `settings.useClock`.
- Waits: the client registers the running stage in `inlWaits` (kinds `read`, `group`, `select`, `steps`, `levels`,
  `pairs`, `linearity`; a pair's wait has `name` P and `ref` N: use `inl.wait.linearityPair` when `ref` is set), with
  the request's share and the stage's count (`samples` = readings); L6 draws them with a status line like the FFT tool's.
- Not here yet: the overview envelope (`overview` request, L6, Float32Array min/max per pixel, transferred), exports.
