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

## Results (`results/ui-20261218-015517.json`, 6.4 min, all PASS)

Edge 159.0.4402.55, Firefox 162.0.1, headless, 92 kB/s, 180 s (`to2` 60 s). Lost / dup / corrupt 0 / 0 / 0 in
every run (the receiver's files read back against the feed). Drops include the final close; resume is drop to first
`ACK` on the tab; the receiver was back 82–106 ms after each kill.

| Browser | Run | Bytes | Drops | Resume ms | Sent twice | `ACK` p50 / p99 | Made→`ACK` p50 / p99 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Edge | ws/page | 16,560,000 | 1 | | 0 | 1094 / 1107 | 49 / 848 |
| Edge | ws/worker, cross-origin, kill | 16,568,192 | 2 | 2,048 | 55,680 | 986 / 1005 | 65 / 462 |
| Edge | post/page, cross-origin, kill | 16,562,560 | 2 | 4,055 | 230,912 | 987 / 2078 | 1035 / 1559 |
| Edge | post/worker | 16,562,560 | 1 | | 0 | 986 / 999 | 987 / 1835 |
| Edge | to2 ws/worker (fails 3) | 5,520,256 | 4 | 8,041 | 0 | 986 / 994 | 52 / 394 |
| Edge | to2 post/page (fails 1) | 5,526,400 | 2 | 4,178 | 0 | 985 / 994 | 1033 / 1143 |
| Firefox | ws/page | 16,560,768 | 1 | | 0 | 1099 / 1159 | 7 / 550 |
| Firefox | ws/worker, cross-origin, kill | 16,563,712 | 2 | 1,988 | 64,512 | 1003 / 1061 | 7 / 560 |
| Firefox | post/page, cross-origin, kill | 16,568,320 | 2 | 4,064 | 203,008 | 986 / 1979 | 1037 / 1508 |
| Firefox | post/worker | 16,565,504 | 1 | | 0 | 986 / 995 | 986 / 1880 |
| Firefox | to2 ws/worker (fails 3) | 5,525,760 | 4 | 11,237 | 0 | 1003 / 1043 | 16 / 2072 |
| Firefox | to2 post/page (fails 1) | 5,520,896 | 2 | 3,055 | 0 | 985 / 1093 | 1040 / 1930 |

Every run: the results file whole at home (2 period records + final in 180 s), an `EVENT health` per record,
`EVENT closed` for both files, the session gone after `BYE stop`, no preflight at rx, the Web Lock granted, pages
`visible`.

## Browser-specific findings

- Both: a `blob:` module worker importing `/feed-worker.mjs` by absolute address works under `script-src 'self' blob:`
  and `worker-src 'self' blob:`; `connect-src 'self'` admits the page's own `ws:` address, the exact
  `ws://host:port` / `http://host:port` of `to`/`to2` the others.
- A page at `http://localhost:p` POSTing an `ArrayBuffer` to `http://127.0.0.1:p`: no preflight in either browser
  (Private Network Access included: both loopback).
- Made→`ACK` on WS: p50 about 7 ms in Firefox, 50–65 ms in Edge; ws/page has an `ACK` interval p50 of about 1.1 s in
  both (0.99 s elsewhere), probably the phase of the 100 ms ticks against rx's flush check. Not investigated; harmless.
- Catch-up was not measurable: after 2–11 s outages the backlog was within 256 KiB (link-core's threshold) at the
  first `ACK`, so it counts as immediate. Needs N3c's longer outages.
- Windows refuses a connect to a closed local port only after about 2 s: with `fails=3` the switch took 8–11 s.

## Corrections for the freeze (adding to notes-N3a.md's)

1. **P4's "failed open"** needs a definition: built as a connection closed before `WELCOME` (`open-wait`, handshake,
   `HELLO`), counted in a row, reset by `WELCOME` or any later close.
2. **On POST a failed open costs 7.5 s or more** (the retries at 0.5, 1, 2, 4 s), so 3 would take about 25 s: POST
   switches after 1 (as tested), or `seq` 0 is not retried.
3. **`EVENT health`'s 64-byte `source`** fits a one-line period summary; full records travel as a file of their own.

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
