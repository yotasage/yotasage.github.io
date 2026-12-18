# N3b: the link rehearsal, browser feed (2026-12-18, unattended night, D93)

P1 of [review-o11-opus.md](review-o11-opus.md) §3.2, browser part, on N3a's Node side ([notes-N3a.md](notes-N3a.md)).
Code and use: [rehearsal/README.md](../../scripts/harness/log-hub/rehearsal/README.md). Local only.

## What was built

- `feed.html` + `feed.js` at `/feed` on `rx.mjs`: options from the form or the query; the token typed, or in the
  fragment for headless runs (removed at once; `?token=` refused); a Web Lock for the run.
- `feed-run.mjs`: the link driver of both contexts (`link-core.mjs` with the feed and a results file; `to2` after
  `fails` failed opens; a record an hour, a minute with `test=1`, on fixed boundaries, plus a final one; each appended
  to the results file on the same link and sent as an `EVENT health`).
- `feed-worker.mjs` from a `blob:` URL: the whole link (context=worker, D33's B; nothing for the page while hidden) or
  the generator whose 100 ms messages also clock the page's link (context=page, D33's A).
- `rx.mjs`: the static routes, `/feed`'s CSP naming the query's `to`/`to2` exactly (notes-P5.md), a `preflights`
  count. `link-core.mjs`: `health()` only added. `rx-child.mjs`: test.mjs's receiver helpers, shared.
- `ui.mjs`: headless Edge and Firefox over CDP / WebDriver BiDi (`../measure/m1/browsers.mjs`), 6 tabs at once against
  6 receivers per browser, throwaway profiles removed. `test.mjs` still passes (Node 26 all, 341 s; Node 22 (a), (f)).

## Results (after the review round: `results/ui-20261218-023408.json`, 6.4 min, all PASS)

Edge 159.0.4402.55, Firefox 162.0.1, headless, 92 kB/s, 180 s (`to2`, `https` 60 s). Lost / dup / corrupt 0 / 0 / 0 in
every run (the receiver's files read back against the feed). Drops include the final close; resume is drop to first
`ACK` on the tab; the receiver was back 89–103 ms after each kill. Made→`ACK`: the newest byte an `ACK` covers / the
oldest (the longest any byte waited).

| Browser | Run | Bytes | Resume ms | Sent twice | Catch-up B/s | `ACK` p50 / p99 | Made→`ACK` p50 newest / oldest |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Edge | ws/page | 16,568,448 | | 0 | | 1095 / 1106 | 48 / 1128 |
| Edge | ws/worker, cross-origin, kill | 16,561,408 | 2,049 | 37,120 | 207,181 | 986 / 1006 | 65 / 1049 |
| Edge | post/page, cross-origin, kill | 16,567,296 | 4,100 | 203,392 | 162,852 | 986 / 996 | 1034 / 2019 |
| Edge | post/worker | 16,560,768 | | 0 | | 986 / 998 | 987 / 1972 |
| Edge | to2 ws/worker (fails 3) | 5,520,256 | 4,379 | 0 | 371,068 | 985 / 993 | 65 / 1049 |
| Edge | to2 post/page (fails 1) | 5,520,512 | 3,103 | 0 | 313,032 | 986 / 992 | 1026 / 2012 |
| Edge | https ws/worker | 5,521,408 | | 0 | | 986 / 992 | 64 / 1047 |
| Edge | https post/page | 5,520,384 | | 0 | | 986 / 1965 | 1031 / 2018 |
| Firefox | ws/page | 16,560,384 | | 0 | | 1089 / 1153 | 8 / 1107 |
| Firefox | ws/worker, cross-origin, kill | 16,562,176 | 2,057 | 64,512 | 252,625 | 1003 / 1106 | 7 / 1006 |
| Firefox | post/page, cross-origin, kill | 16,560,640 | 4,047 | 138,496 | 140,724 | 985 / 1005 | 1038 / 2022 |
| Firefox | post/worker | 16,565,888 | | 0 | | 985 / 1097 | 985 / 1970 |
| Firefox | to2 ws/worker (fails 3) | 5,525,248 | 8,312 | 0 | 940,737 | 1003 / 1060 | 6 / 1005 |
| Firefox | to2 post/page (fails 1) | 5,522,560 | 2,054 | 0 | 517,832 | 986 / 2074 | 1026 / 2020 |

Every run: the results file whole at home (2 period records + final in 180 s), an `EVENT health` per record,
`EVENT closed` for both files, the session gone after `BYE stop`, no preflight in any receiver process, no token in
the address, the page's state or the results file, no page error, the Web Lock granted, pages `visible`.
`test.mjs` all PASS (Node 26, 344 s; Node 22 (a), (f), (g)).

## Browser-specific findings

- Both: a `blob:` module worker importing `/feed-worker.mjs` by absolute address works under `script-src 'self' blob:`
  and `worker-src 'self' blob:`; `connect-src 'self'` admits the page's own `ws:`/`wss:` address, the exact
  `ws(s)://host:port` / `http(s)://host:port` of `to`/`to2` the others (`https` tested in Edge only: Firefox's BiDi
  session here does not accept the self-signed certificate).
- A page POSTing an `ArrayBuffer` to another loopback origin (http and https): no preflight in either browser.
- Made→`ACK` newest p50 is 7 ms in Firefox and 50–65 ms in Edge on WS; the oldest byte's wait is about 1.0–1.1 s on
  WS and 2.0 s on POST in both (the 1 s commit plus, on POST, the held poll). The newest-byte figure mostly measures
  when the tab sent relative to rx's flush; the oldest is the one to judge.
- ws/page's `ACK` interval p50 is about 1.1 s in both (0.99 s elsewhere), probably the phase of the 100 ms ticks
  against rx's flush check. Not investigated; harmless.
- Catch-up after outages of 2–11 s is bounded by the 1 s `ACK` cadence (backlog done in one or two `ACK`s): 141–941
  kB/s here says little; N3c's minute-long outages are the measure of "3× the feed rate".
- Windows refuses a connect to a closed local port only after about 2 s.

## Corrections for the freeze (adding to notes-N3a.md's)

1. **P4's "failed open"** (now in protocol.md): built as a connection closed before `WELCOME` (`open-wait`,
   handshake, `HELLO`), counted in a row, reset by `WELCOME` or any later close.
2. **On POST a failed open costs 7.5 s or more** (the retries at 0.5, 1, 2, 4 s): POST switches after 1 (protocol.md
   now says so; the feed's default).
3. **`EVENT health`'s 64-byte `source`** fits a one-line period summary; full records travel as a file of their own.
4. **New: the first switch of an outage dials the new address at once** with the back-off from its start; a switch
   back keeps the back-off (both addresses failing). Without it the switch waited the old back-off (Firefox 11.2 s, over
   P1's 10 s; now 8.3 s, Edge 4.4 s).
5. **New: an address without a scheme takes the page's** (https behind a tunnel), and the consent meta names the
   scheme the binding dials (`wss://` for WS, `https://` for POST) and nothing else (protocol-ws.md's meta, and
   protocol-post.md's if ever built).
6. **New: the tab's timers and statistics** for unattended days: every deadline (stall, handshake, POST timeout and
   retries, drain) on a monotonic clock driven from an unthrottled source; a closed POST connection aborts its request
   and retries no more; bounded samples (no unbounded arrays).

## Not tested here

Hidden tabs (headless pages stay visible: lock and worker clock built, not yet measured hidden), real routes,
hours-long runs, catch-up after long outages, receiver CPU (in `rx.mjs`'s minute lines).

## For N3c (public runs over reachtest.yotasage.com and Tailscale Funnel)

- `rx.mjs --public --port 8787 --hosts <funnel>.ts.net --origins https://<funnel>.ts.net`; open
  `https://reachtest.yotasage.com/feed?binding=ws&context=worker` and `?binding=post&context=page` (over time both
  contexts on both bindings) and type the token there; `to2=<funnel>.ts.net` rehearses P4 (the CSP takes it from the
  query). Funnel off after each run (D93).
- Hide the tabs (minimised, plain windows, not Playwright; BL506) and compare each record's `hiddenMs` with its drops
  and made→`ACK`.
- Outages of a minute or more (stop the tunnel or the network) for catch-up (at least 3× the feed rate), resume
  within 10 s of the path returning, `ACK` stalls over 30 s.
- Each hour's records from the receiver's `results-*.jsonl`; lost, duplicated, corrupt and CPU from rx's minute lines.

## Review round (Gemini 4 Neon on `5e28a267`, [review-N3b-gemini.md](review-N3b-gemini.md))

Every finding was checked against the code; all were right. Fixed:

1. CSP with scheme-less `to`/`to2` behind https: rx gives the address the page's scheme (`X-Forwarded-Proto: https`
   from this PC, or a non-loopback `Host`) and names only the binding's schemes; a form change reloads with the new
   query; CSP violations show on the page and from the worker. Tested: `https ws/worker`, `https post/page` (TLS front).
2. `Math.max(...arr)` and `since()` over spliced arrays: link-core's `sampler` (p50/p99 of the last 65,536, max and
   count over all), capped lists with counts, per-period samplers in feed-run via `onSample`. Tested in (g): 300,000
   values, a guard against spreads, 72 fake hours.
3. Token kept: link-core clears `o.token` and zeroes the parsed bytes on `COMMITTED` and at the end; `cfg.base` is the
   origin; `?token=` is stripped and Start stays off; `#token=` is documented as throwaway-only (the navigation
   timing entry keeps it, ui.mjs notes it). Tested: no token in address, page state or results file.
4. Preflights hidden by a restart: rx prints `{"ev":"preflight"}` and counts them in its minute lines; ui.mjs counts
   them over all processes.
5. Measures: link-core's `measure: false` for the results file (no mixed `ACK`s), catch-up timed from the connection's
   opening, and `genToAckOldest` beside the newest byte.
6. Hidden `post/page` timers and leaked retries: link-core's `tickClock` runs every deadline of the link and its
   transports from `tick()`; a non-1000 close aborts the request and wakes the retry wait. Tested in (g).
7. `pageBuffer` and `startGen`: chunks of at most 4 MiB, a skip to the newest 32 MiB after a long sleep, `push()`
   clamped (skip, overlap, oversize), `onWorker` caught; moved to feed-run.mjs and tested in (g).
8. `to2` back-off: `retryNow()` on the first switch of an outage; default `fails` 1 on POST. Tested in (g) and ui.mjs.
9. Wall clock: `performance.timeOrigin + performance.now()` for every duration and the schedule; ISO times only for
   labels; the worker's run takes `t0` on its own clock.
10. ui.mjs: a browser that cannot start fails the run; Firefox missing is reported skipped; page errors, the token and
    the `to2` failed opens (exactly `fails`) are asserted.
11. `resentPerDrop` divides by drops of open connections; the final record carries `why`.
12. Nits: `autocomplete="new-password"`, `replaceState` before decoding the fragment, the lock released on a failed
    start, `per.from` the real start of a period (boundaries kept by number).
