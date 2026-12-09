# Serial monitor: notes from S2 (engine: lines, 2026-12-09)

What S3–S5 need. Files and exports: [modules.md](modules.md); rules: D35–D38 in [decisions.md](decisions.md).

## Using it (one per source, in the worker)

- `const store = new LineStore({ lines, bytes })` (default 1 M lines, 256 MB of text); `const sp = new LineSplitter(store,
  { encoding, lineEnd, pauseMs, ansi, overwrite, clearSeparator })`. Per read: `sp.push(chunk, t)` with
  `t = performance.timeOrigin + performance.now()` taken when the read resolved (D8). Closed lines are in the store at
  once: the batch to the page is `[endBefore, store.end)`.
- The pause (D15): after each push set one timer for `sp.pauseDue()` (Infinity = none) and call `sp.idle(now)` when it
  fires. On close or unplug call `sp.flush()`; on reconnect or an overrun `sp.markGap()`; on a framing or parity error
  or a break `sp.markError()`. `sp.detected` is the line-end chip (auto). Counters: `bytes`, `marks`, `badBytes`,
  `dropped` (escape sequences), `clears`.
- Sent lines and notes: `store.appendText(text, t, SENT | …)` (controls become marks; the text stays one line). They
  take the next line number, also while a received line is open.
- Loggers (S3) read new lines from the store after each push (text, time, flags, `deviceTime`); a logger's device-time
  rule writes `store.setDeviceTime(n, t)`. Lines dropped by the limits are gone for the view only if the loggers read
  every batch before the next push (a push adds at most a chunk's lines, far under any limit).

## Reading rows (S4 messages, S5 view)

- Line numbers are stable (from 0, never reused); kept lines are `[store.first, store.end)`; `store.first > 0` means
  lines were dropped and `oldestTime()` is the status line's "since" (D31).
- Per row: `text(n)` (a fresh string, one TextDecoder call), `runs(n)` → `{ at, style }` (UTF-16 offsets in the line and
  style ids, views into the store: copy before posting), `time(n)`, `endTime(n)`, `flags(n)`, `deviceTime(n)`.
  Styles: `store.styles.fg[id]`, `.bg[id]`, `.attrs[id]` (colour values in ansi.ts; 0–15 are the theme's; `MARK`
  marks D3 marks so the Marks button can dim or hide them). A line with no runs is all default style.
- The open line: `sp.partial()` → `{ text, runAt, runStyle, time, flags }` or null (built on demand; call once per frame).
- Selection copy: `textRange(from, to)` joins lines with `\n` (one decode per block); cut the first and last line by
  UTF-16 offsets. Bookmarks: `setFlags(n, BOOKMARK, on)`, `findFlag(from, BOOKMARK, ±1)`.
- `CLEAR` lines (D32) have empty text: draw them as the separator. `PAUSED`, `CUT`, `GAP`, `ERROR`, `SENT`, `NOTE`,
  `MARKS`, `WIDE` are in store.ts.

## Find and filter

- `compileQuery({ text, regex, caseSensitive })` → `{ matcher }` or `{ error }` (the regex field's live message).
- `new Search(store, m)`: call `step(deadline)` (or `runSliced(search, { onProgress })`) until `done`, then again after
  each batch so new lines are matched (growing). `matches` is a sorted `LineList` of line numbers; `nearest(from, ±1)`
  gives next/previous at once, scanning unscanned lines itself, so Enter works before the scan ends.
- `new FilterView(store, [{ matcher, mode: 'show' | 'hide' }, …])`: `visible` (sorted list; gaps between entries are the
  "N lines hidden" bars), `hidden`, the same `step` and `runSliced`. A new filter set is a new FilterView.
- Matches count lines (D37); the view finds the occurrences in the rows it draws with `matcher.line`/`global`.

## Measured (Node 26, the workstation; `npm run bench` in scripts/harness/serial)

| Row | Result | Budget |
|---|---|---|
| Ingest, fire hose lines | 207–237 MB/s, 3.1–3.5 M lines/s (64–4096 B chunks) | ≥ 10 MB/s |
| Ingest, ANSI boot log CRLF | 70–113 MB/s | ≥ 10 MB/s |
| Ingest, UTF-8 text | 85–151 MB/s | ≥ 10 MB/s |
| B-MEM, 1 M lines of 80 characters | 97.8 MB above the empty store after GC (typed arrays 103 MB) | ≤ 200 MB (worker share) |
| B-FIND, plain, one match at the oldest line | first 16–23 ms, all 13–20 ms | ≤ 100 ms, ≤ 1 s |
| B-FIND, regex 1 line in 15 / lookbehind | all 28–44 ms / 73–77 ms | ≤ 1 s |
| B-FIND, filter hide + show | first 8 ms, all 122–134 ms in 8 ms slices | ≤ 100 ms, ≤ 1 s |

The slowest ingest is about 70× the fire hose's 1.005 MB/s. The browser's worker is slower than Node on the same
machine and 4× slower again under B-RATE's throttle; S4 checks B-RATE there.

## Left for later steps

- S4: post row data as copies (runs are views); the store is per source and is not transferable.
- S5: tab stops are the view's (`tab-size: 8`); the text keeps `\t`. Bars closed by the pause (frames over 250 ms
  apart) become one line each; a flag to fold such redraws is not built.
