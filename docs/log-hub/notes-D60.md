# D60: the reach test from the lab (2026-12-14)

The owner ran the kit `scripts/harness/log-hub/reach/` on a lab PC (Windows; Edge 159, Chrome 158, Firefox 162)
against a receiver on the owner's own PC, started with `live.mjs 8787 --named reachtest.yotasage.com --funnel` and one
Cloudflare quick tunnel beside it. The raw files (the server's `reach-20261214-151556.jsonl`, 25 `page-*.json`) stay
in the kit's git-ignored `results/` on the owner's PC.

## Result

Every route worked from the lab network, in all three browsers, with WebSocket and with POST, same origin and
cross-origin, and with no browser prompt. The only failure was Edge freezing a hidden tab that held no Web Lock.

## Quick tests

One browser at a time; 10 pings, 20 POSTs of 64 KiB, 50 WebSocket round trips and a throughput run per row. The
ranges are over the three browsers and over same-origin and cross-origin runs.

| Receiver | Ping median | POST | POST median | POST rate | WebSocket | Round trip median | WebSocket rate |
|---|---|---|---|---|---|---|---|
| Named Cloudflare tunnel (`reachtest.yotasage.com`) | 31–64 ms | 20/20 | 35–78 ms | 6.4–13.8 Mbit/s | 50/50 | 26–27 ms | 18.7–19.8 Mbit/s |
| Tailscale Funnel (`*.ts.net`) | 68–124 ms | 20/20 | 129–307 ms | 1.6–4.1 Mbit/s | 50/50 | 70–170 ms | 2.9–7.1 Mbit/s |
| Cloudflare quick tunnel (`*.trycloudflare.com`) | 39–98 ms | 20/20 | 36–46 ms | 10.5–13.9 Mbit/s | 50/50 | 24 ms | 15.3–21.7 Mbit/s |

- **Cross-origin costs POST, not WebSocket.** To the named tunnel a cross-origin POST took 63–78 ms against 35–42 ms
  same origin (6.4–8.3 against 11.8–13.8 Mbit/s): every POST carries custom headers, so the browser sends a
  preflight (cached 600 s per URL by the kit; the 20 POSTs of a run still showed the cost). A cross-origin WebSocket
  measured the same as a same-origin one (27 ms, about 19 Mbit/s).
- **WebSocket was faster than POST on every route**: about 19 against 6–14 Mbit/s through Cloudflare, 3–7 against
  1.6–4.1 through Funnel.
- **Funnel is the slow route**: three to five times the round trip of the Cloudflare routes and a fifth of the rate.
  Enough for live logs, and its first request after a pause took up to 2 s.
- **`trycloudflare.com` is not blocked at the lab.** The first run from the quick tunnel's page had failures (POSTs
  12–19 of 20, one WebSocket closed with 1006) because the three browsers ran it in the same seconds and met the kit
  server's own rate limit (one count for the whole server; 33 `rate-limit` lines in its log, all at 16:09 UTC); its
  429 answer to a cross-origin request reads as "Failed to fetch" in the page. A rerun in Edge alone passed every
  row. For the receiver: a limit cannot be counted per remote address behind a tunnel (every request arrives from
  `127.0.0.1`), and a refusal must carry the CORS headers or the page cannot tell it from a dead route.

## Long test (hidden for 32 minutes)

Two tabs per browser, page at `reachtest.yotasage.com`, receiver at the Funnel address (cross-origin), windows
minimised; the lock is `navigator.locks` held by the page. Each tab keeps one WebSocket in the page and one in a
worker (server Ping every 20 s) and sends a POST from the worker every minute.

| Browser | Lock | Sockets | Largest Pong gap | POSTs while hidden | Page timer (1 s) | Worker timer (1 s) | Freeze |
|---|---|---|---|---|---|---|---|
| Edge 159 | yes | open 1973 s | 20.4 s | 33, none failed | 60 s | 1.3 s | none |
| Edge 159 | no | **closed** | 20.1 s until the freeze | 23, none failed | 606 s | **605 s** | **after 900 s hidden** |
| Chrome 158 | yes | open 1968 s | 20.1 s | 32, none failed | 60 s | 1.4 s | none |
| Chrome 158 | no | open 1967 s | 20.2 s | 32, none failed | 60 s | 1.1 s | none |
| Firefox 162 | yes | open 1967 s | 21.4 s | 33, none failed | 1.9 s | 2.4 s | none |
| Firefox 162 | no | open 1965 s | 20.4 s | 33, none failed | 1.3 s | 1.0 s | none |

- **Edge without the lock froze exactly 900 s after it was hidden** (`freeze` event at 16:27:03 UTC, hidden since
  16:12:03) and stayed frozen until the window was shown again 604 s later. The worker froze with the page, and both
  sockets were found dead at the resume (close code 1006 in the page; the server saw them go at that moment, not
  before: a frozen tab's sockets look alive to the server until the tab wakes). This is M2's sleeping-tab finding,
  now seen on a second PC over a real route.
- **The page's lock prevented it** in Edge, as in M2. Chrome and Firefox froze nothing in 32 minutes either way.
- **Chrome and Edge slow a hidden page's timer to once a minute**; the worker's timer and both sockets are not
  slowed. Anything that must run on time while hidden belongs in the worker or is driven by socket messages.
- **No POST failed while hidden** (186 over the six tabs), and no Pong was later than 21.4 s against the limit of 60 s.

## What it means

- **D17's routes are confirmed from the lab**: a named Cloudflare tunnel on the owner's domain, Tailscale Funnel and
  a quick tunnel all connect from a page at another origin with no prompt. Funnel and the own domain were "expected
  the same, not measured" in M11; they are measured now.
- **O11**: both transports work through every route and survive 32 hidden minutes, so reachability does not force
  the choice. The measurements favour WebSocket: three times the rate of cross-origin POST through Cloudflare, no
  preflight, and the same round trip cross-origin as same origin. POST stays a working fallback.
- **The Web Lock on the hub's page (`loghub-alive`, D38) is required**, not optional: without it Edge stops the link after 15 minutes
  hidden, worker included.

## Not tested

- Safari, phones, and any network but the lab's wired one.
- A long test through the named Cloudflare tunnel as the receiver (the long tests used Funnel as the receiver and
  Cloudflare for the page); Cloudflare's idle timeout for a WebSocket was not reached in the quick tests.
- Longer than 32 minutes, and a discard under memory pressure (M2, M3).
