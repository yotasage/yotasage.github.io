# Serial monitor: notes from S3a (engine: loggers, 2026-12-09)

What S3b, S4 and S5c need. Files: [modules.md](modules.md) (`lib/serial/logger/`); rules: D39–D46 in
[decisions.md](decisions.md).

## Using it (one LoggerSet per worker)

- `const set = new LoggerSet({ sink, zone?, clock?, cpu?, batchLimit?, shareLimit? })`; `set.add(spec)` → `Logger`
  (throws a SyntaxError for a bad regex or column: the editor shows it; `patternError` and `captureError` check
  without building). A logger is armed at once unless its start is `manual`. Device presets: `fromPreset(p)`; a
  device's `deviceTime` rule: `set.deviceTime(source, new DeviceTimeRule(p.deviceTime))`.
- Per read, in this order: `set.bytes(chunk, t, source)` (raw loggers), then `n0 = store.end; sp.push(chunk, t);
  set.lines(store, n0, store.end, source)`; also after `sp.idle()`, `sp.flush()` and `store.appendText` (sent lines with
  `SENT`, notes with `NOTE`); sent bytes: `set.bytes(bytes, t, source, true)`. Lines are decoded once per batch for all
  loggers.
- Timer: one `setTimeout` for `set.nextDue()` (line-clock ms) calling `set.tick(now)`: timed starts, stops and
  rotations happen without lines. `set.stopAll()` at close.
- `LoggerSpec`: `format` (raw, text, csv, json), `rule` (`steps`, `sources`), `capture` (`{ kind: 'regex', pattern,
  columns?, deviceTime? }` or `{ kind: 'values', names? }`), `columns` (`time`, `deviceTime`, `source`, `line`, capture
  names), `throttle` (`every` s, `onChange`, `nth`), `start`, `stop`, `rotate` (`size` bytes, `every` s, `midnight`),
  `time` (D9), `sent`, `clockLine`, `delimiter`, `guard`, `save: false` for a watch.
- `Logger`: `state` (stopped, armed, running, paused), `pause` (`{ kind: 'batch', ms, lines, limit }` or `{ kind:
  'share', ms, span, limit }`), `arm()`, `startNow()`, `stopNow()`, `resume()`, counters `lines`, `records`,
  `unmatched`, `bytes`, `files`, `cpu`, the open `file`, and for tiles `valueTexts`, `valueNums`, `valueTime` (also set
  by lines the throttle holds back), `columnNames`.

## The sink S3b implements (D44)

```ts
interface LogSink { open(file: LogFile): void; write(file: LogFile, data: Uint8Array): void; close(file: LogFile, reason: 'rotate' | 'stop'): void }
```

`LogFile`: `logger`, `loggerId`, `name` (D10, unique per logger and run; the journal still checks the folder),
`format`, `index`, `pair` (D8's clock pair: put it in the manifest, raw files carry none in their bytes), `stamp`,
`wall`, `bytes`, `records`. Calls are synchronous; `data` is a view into a reused buffer (write or copy it before
returning); at most one write per logger per batch, whole records only, so a journal file always ends on a record.
`MemorySink` is the reference (tests, S5c's preview).

## For S4 and S5c

- S4: run the set in the worker beside the splitter; post loggers' state, counters, pause reasons and values with the
  batched updates. D45: add a watchdog (the page restarts a worker that stops answering, with the logger that was
  running marked paused). The checks pause a logger after its first slow line; they cannot stop one exec.
- S5c: "Log this value": `suggestRule(lineText, selStart, selEnd)` → `{ pattern, name, value, columns }`; "Values in
  these lines": `suggestValues(lastLines)` → `{ names, labelled }` for a `values` capture. Try a new regex on the
  preview lines in a throwaway worker with a 1 s limit before saving (D45). The preview can use a `LoggerSet` with a
  `MemorySink` over the store's last 200 lines.
- Time zone: the page uses `LOCAL_ZONE`; tests use `euZone()` (testkit.ts) and one test sets `TZ=Europe/Oslo` at run
  time and compares (it skips where Node ignores that).

## Measured (Node 26, the workstation; harness rows)

| Row | Result | Budget |
|---|---|---|
| Lab board 24 h (86 421 lines) through four loggers | 388–404 ms (lines alone 56–70 ms; simulating the day 216–230 ms) | well under a few s |
| The temperature CSV against the board's record | 85 990 rows, every value equal, worst time error 0 ms | ≤ 1 ms |
| B-RATE-LOG in Node: fire hose through four loggers | 1.2–1.4 M lines/s (0.72–0.83 µs a line for all four) | ≥ 10× 15 000 lines/s |

At one line a second the cost per batch dominates (about 4 µs a line for four loggers: a flush, encode and sink call
each); the fire hose's batches of 150 lines bring it under 1 µs.

## Left for later steps

- S3b: the journal, the disk copy, downloads, recovery (milestones.md "S3b").
- Header units appear only in CSV (`temp (°C)`); JSON keys are bare names. A per-logger `;` delimiter for
  spreadsheets that expect it exists (`delimiter`) but the editor does not offer it yet.
