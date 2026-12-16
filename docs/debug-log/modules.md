# Debug log: module map

The shared, framework-free core of the opt-in debug log ([plan.md](plan.md)), in `lib/debuglog/`. No React, no
page words (G3), no tool code (G2). Nothing in it does anything on import or construction: a `DebugLog` or
`DebugRelay` installs no listener, sets no timer and touches no storage before `start`. It has no network access of
any kind.

## Files

| File | Main exports | What |
| --- | --- | --- |
| `index.ts` | everything below | One import for a tool. |
| `categories.ts` | `CATEGORY_IDS`, `CategoryId`, `CATEGORIES` (`id`, `text`, `byDefault`, `permission`, `large`), `DEFAULT_CATEGORIES`, `SELF` (`'log'`), `LineCategory`, `isCategory` | The eleven categories with one English line each; defaults all but `idle` and `scpi`. `log` is the recorder's own, on whenever the log is on, never offered. |
| `clock.ts` | `DebugClock` (`now`, `wall`, `timer`), `realDebugClock()` | Monotonic ms on `performance.timeOrigin + performance.now()`, `Date.now()`, `setTimeout`. |
| `format.ts` | `detailsText`, `valueText`, `numText`, `field`, `headerText`, `commentText`, `Details`, `DetailValue`, `FORMAT_VERSION` | The events file's shape: `time<TAB>source<TAB>kind<TAB>details`, `key=value; …`, quoting of values with `;` or `"`. Times and the clock pair come from `lib/serial/logger/format.ts` (`TimeWriter`, `clockLine`). |
| `host.ts` | `DebugRecorder`, `DebugProbe`, `ProbeHost`, `unavailable`, `errorText` | What probes record into; starting and stopping probes by category. |
| `record.ts` | `DebugLog`, `DebugLogOptions`, `DebugStats`, `DebugMeta` | The recorder that writes the file: header, batches every 3 s, own writes and flushes timed, the cap's drops said, summary at stop. |
| `relay.ts` | `DebugRelay`, `RelayBatch`, `RelayOp` | A recorder without the file, for the page: hands lines to the worker's `DebugLog.take`. |
| `sink.ts` | `DebugSink`, `RingSink`, `PartsSink`, `PartDir`, `PartFile`, `PartInfo`, `DEFAULT_CAP_BYTES` | Memory ring; numbered parts with a total cap (oldest but the first removed). |
| `summary.ts` | `SummaryState`, `summaryLines`, `DebugSummary`, `LagStats`, `PeakStats` | Lines per category, worst lags (over 50/250/1000 ms), worst tracked values. |
| `fakes.ts` | `FakeDebugClock` (`advance`, `stall`, `move`, `shiftWall`, `live`), `FakeTarget`, `MemoryDir` (`slowMs`, `calls`, `all()`), `settle`, `T0` | For tests only (the core's and G2's). |
| `probes/types.ts` | `ListenerTarget`, `Listener`, `listen`, `clip` | The small shapes probes observe. |
| `probes/lag.ts` | `LagProbe({ source, periodMs?, lateMs?, minuteMs?, hidden?, hiddenLateMs? })` | 100 ms heartbeat; `late` lines, `lag-minute` lines. |
| `probes/clocks.ts` | `ClocksProbe({ source, periodMs?, jumpMs?, minuteMs? })` | `clock-jump` lines with a new clock pair; `clocks` each minute. |
| `probes/page.ts` | `PageProbe({ source?, doc, win })` | `page-start`, visibilitychange, freeze, resume, focus, blur, pagehide, pageshow. |
| `probes/computer.ts` | `ComputerProbe({ source, pressure?, getBattery?, memory?, minuteMs? })` | `cpu-pressure` on change, `battery`, `heap` each minute. |
| `probes/otherTabs.ts` | `OtherTabsProbe({ source, locks, everyMs? })`, `lockNames` | `locks` (held, pending names) at start and each minute. |
| `probes/environment.ts` | `EnvironmentProbe({ source, navigator, timeZone?, screen?, pixelRatio?, extra? })`, `windowsName` | `environment`, then `environment-ua` from Client Hints. |
| `probes/errors.ts` | `ErrorsProbe({ source, target, maxPerMinute? })` | `error`, `rejection`, `errors-suppressed`. |
| `probes/idle.ts` | `IdleProbe({ source?, detector, thresholdMs?, abort? })` | `idle-start`, `idle` on change; the detector is one the visitor allowed at a click. |
| `probes/index.ts` | `pageProbes({ source?, idle?, extra? })`, `workerProbes({ source? })`, every probe class | The probes made from the browser's globals (feature-detected). |
| `record.test.ts`, `probes.test.ts` | | Unit tests on the fake clock. |

## The API G2 and G3 call

`DebugLog` (one session, one sink; after `stop` make a new one):

- `new DebugLog({ tool, clock, sink, zone?, flushMs? = 3000, slowMs? = 20, pairMs? = 3 600 000, maxPendingChars? = 1 MB })`
- `add(...probes)`: registers; a probe starts only while on and its category ticked.
- `start(categories, meta?) → boolean`: the click. Writes the header (`# <tool> debug log, format 1`, columns, clock
  pair, categories, one `# meta: k=v` line per meta key) and a `start` line; starts the timers and probes.
- `isOn(category)`: cheap; check it before building a line. `line(t, source, category, kind, details?)`: `t` is
  monotonic (`clock.now()`), details a `{ key: value }` object or free text.
- `track(category, key, value, t)`: a measured value for the summary's worst (G2: `storage`, `flush_ms`). `lag(source,
  lateMs, t)`: used by the lag probe.
- `setCategories(categories)`: change while on; probes follow and a `categories` line says so.
- `take(batch)`: lines from a `DebugRelay` in another thread.
- `flush() → Promise`: write what waits now (pagehide; tests). `stop() → Promise`: probes stop (lag writes its part
  minute), `stop` line, the summary as `# ` lines, the last batch, `sink.close()`.
- `summary()`, `summaryLines()` (Copy debug and the page), `stats()` (`on`, `bytes`, `storedBytes`, `droppedBytes`:
  the chip), `time(t)` (local ISO text).

`DebugRelay` (the page): `new DebugRelay({ clock, post, everyMs? = 1000 })`, `add`, `start(categories)`, `stop()`,
`flush()`; `post(batch)` gets plain arrays fit for `postMessage`; `page` and `errors` lines go at once.

Sinks: `new PartsSink(dir, { capBytes? = 200 MB, partBytes? = cap / 20, prefix? = 'part-', suffix? })` over a
`PartDir` (`create(name) → PartFile`, `remove(name)`; `PartFile`: `write`, `flush`, `close`; sync or async), with
`parts()` (names and sizes, oldest first: join them in order to read the file), `storedBytes`, `droppedBytes`,
`droppedParts`. `new RingSink(capBytes? = 16 MB)` with `bytes()` and `text()`.

## Examples

In the worker (G2), which owns the file:

```ts
import { DebugLog, PartsSink, realDebugClock, workerProbes } from '../debuglog';

const log = new DebugLog({ tool: 'Instrument control', clock: realDebugClock(), sink: new PartsSink(opfsPartDir, { prefix: 'debug-<session>-part-', suffix: '.txt' }) });
log.add(...workerProbes({ source: 'worker' }));
// On the page's message after the click:
log.start(categories, { commit, page: '/instruments/main', settings });
// In the journal's flush, behind the flag:
if (log.isOn('storage')) { const ms = after - before; if (ms > 20) log.line(before, 'worker', 'storage', 'slow-flush', { file, bytes, ms }); log.track('storage', 'flush_ms', ms, before); }
// Lines from the page:
onmessage = (e) => { if (e.data.type === 'debug-lines') log.take(e.data.batch); };
// The visitor's Stop:
await log.stop();
```

In the page (G3):

```ts
import { DebugRelay, pageProbes, realDebugClock } from '../../lib/debuglog';

const relay = new DebugRelay({ clock: realDebugClock(), post: (batch) => worker.postMessage({ type: 'debug-lines', batch }) });
relay.add(...pageProbes({ source: 'page', idle: allowedDetector, extra: { commit } }));
relay.start(categories); // the same categories as the worker's log
addEventListener('pagehide', () => relay.flush());
relay.stop(); // when the visitor stops it
```
