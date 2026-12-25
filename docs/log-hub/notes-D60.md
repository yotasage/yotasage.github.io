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

## Later the same day: more devices and longer runs

Second and third sessions (2026-12-14, 17:55 to after 20:30 UTC), the page at the Funnel address and the named
Cloudflare tunnel as the receiver, the Web Lock held in every run. From the third session on the page collects more
(`extra.js`: environment, events, probes after a lost socket, a replacement page socket, automatic sending).

- **Cloudflare as the receiver, lab PC, 45 minutes hidden**: Edge 159, Chrome 158 and Firefox 162 held both sockets
  with every Ping answered and 45 POSTs each, none failed. Browsers reach both routes over HTTP/2.
- **Cloudflare closes WebSockets itself.** In a run of 1 h 46 min the lab PC got five closes with code 1001 and the
  reason "CloudFlare WebSocket proxy restarting" (Edge three, Firefox two; the sockets had lived 21 to 98 minutes), and
  Chrome lost two with code 1006 and no close frame, which the receiver noticed only 30 s later through its unanswered
  Pings. After each loss the receiver answered a ping in 33 to 81 ms and a new socket opened in 64 to 125 ms, at 0, 5,
  30 and 120 s. The worker’s POSTs (104 or 105 per tab) never failed.
- **A laptop on the university Wi-Fi (Chrome 159)** lost the page’s socket silently (code 1006, page not frozen, lock
  held, on mains power or not made no difference) while the worker’s socket and all 31 POSTs went on. The receiver
  saw nothing for 17 minutes, until a write failed. In a later run it lost both sockets after 70 minutes.
- **Android (Chrome 158, Galaxy S23 Ultra), university Wi-Fi and 5G**: both routes connect. The sockets close 5 to
  12 s after the page leaves the screen (app switch, screen off, or the screen timeout after 600 s), with the Web Lock
  held, and Chrome freezes the page 60 s after it is hidden. With a Screen Wake Lock the screen stayed on untouched
  and the link held for 36 minutes, until a touch took the page off the screen.

What it adds to the above:

- **O11**: a WebSocket through Cloudflare breaks a few times an hour and has to be reopened; a POST per chunk never
  saw those breaks. The hub needs reconnecting with resume either way, and this weighs
  against the rate advantage of the WebSocket. The choice still waits for the owner.
- **The receiver judges liveness by its own clock** (Pings with a deadline): a lost socket is often not announced.
- **A phone cannot feed the receiver from the background.** Only a page on the screen keeps its link; a Screen Wake
  Lock is the one way to hold it.
- **A page that sends with `keepalive`** must read every answer to its end and keep those bodies small: Chromium
  refuses a keepalive request once the unread ones add up to 64 KiB (it stopped the kit’s automatic sending).
- **A receiver’s refusals and rate limit need CORS headers**, and a rate limit should be counted per sender: three tabs
  loading at once tripped the kit’s single count.

## The first night of the long run (2026-12-14 19:46 to 2026-12-15 11:18, local time)

The lab PC’s three tabs (page at the Funnel address, receiver the named Cloudflare tunnel, hidden, Web Lock held)
after 15.5 hours:

| Tab | POSTs, failed | WebSocket losses | Page socket at the reading |
|---|---|---|---|
| Edge 159 | 925, none | 5 | open for 7 h 44 min |
| Firefox 162 | 932, none | 6 | open for 7 h 44 min |
| Chrome 158 | 925, none | 4 | open for 8 h 06 min |

- **No gap over 90 s between a tab’s POSTs all night**, through every event below.
- **Cloudflare’s own closes** (code 1001, "CloudFlare WebSocket proxy restarting") all came between 20:44 and 00:03,
  six of them; after that sockets lived two to three and a half hours.
- **The receiver PC’s wired network card was dead from 00:05:11 to 10:44:25** (an Intel I225-V that reset by itself;
  Windows went on showing it as up with its default route, and the PC stayed online over Wi-Fi; found by another
  session, F53 in the owner’s router investigation, outside this repository). What the reach test saw of it:
  - every open WebSocket through Cloudflare, from the lab and from a home connection alike, dropped at 00:05:15 to
    00:05:49 with no close frame, and new ones were open within about 20 s; the POSTs went on without a gap;
  - **nothing arrived through Tailscale Funnel for the whole time**, about 10 h 40 min, and it worked again by itself
    within minutes of the adapter being disabled and enabled. Suspected, not shown: Tailscale stays bound to the
    interface Windows calls the default route. Tailscale’s own log was not read.
  - So from 00:05 to 10:44 the receiver was reached over the PC’s Wi-Fi. The single losses in that time (Chrome
    03:12, Edge and Firefox 03:34, the home tab 00:37, 02:51 and 06:43) say more about that Wi-Fi than about
    Cloudflare or the university’s network; 06:43 coincides with a logged event on the owner’s router.
- **A Chrome 159 tab on a home connection** ran from 23:05 to 06:43: 453 POSTs, none failed.
- **The kit’s automatic sending goes only to the page’s own address**, here Funnel, so each lab tab failed 21 sends in
  a row and caught up when Funnel was back (nothing lost: each file carries the whole run). A fallback to the
  receiver’s address is not built.

What it adds:

- **The named Cloudflare tunnel recovered from a dead network path in seconds, Funnel not in over ten hours.** For a
  receiver left unattended that is a real difference between the two routes, as far as the suspicion above holds.
- **O11**: over 15.5 hours and about 2,800 POSTs none failed, while each tab lost 4 to 6 WebSockets. Reopening took
  well under a second each time the path was up.

## Second day, reading at 16:02 (2026-12-15, local time)

20 h 16 min into the run, the lab PC’s three tabs: Edge 1,207 POSTs, Firefox 1,216, Chrome 1,206, none failed and no gap
over 90 s since the last reading. Page sockets open for 2 h 19 min, every Ping answered.

- **13:43:3x: all three lab tabs lost their page sockets at the same moment** (code 1006) and had new ones open at
  13:43:38. The receiver noticed 23 to 35 s later, when its writes failed. Chrome also lost one at 13:30. Both ends
  of this PC’s network were up (the wired card has worked since 10:44), so the cause is between them; not found.
- **Strangers found the Funnel address**: a scanner posing as an Android phone (13:40), "CMS-Checker" (13:41) and
  ClaudeBot (15:07) each fetched it once, as a public HTTPS name is listed in certificate transparency logs. The token
  was no longer shown on the page; none of them tried one. A receiver on a public name gets visitors like these from
  the first day.
- The phone’s old tab (Chrome on Android) woke at 13:05 and 13:17 when its screen was opened, sent its results and
  stopped again.

## Second day, reading at 20:06 (2026-12-15, local time)

24 h 20 min into the run: Edge 1,449 POSTs, Firefox 1,460, Chrome 1,449, none failed and no gap over 90 s. Page
sockets open for 3.4 to 3.9 hours. Four single losses since 16:02 (Edge 16:10 and 16:30, Firefox 16:14, Chrome
16:45), each with no close frame and a new socket within seconds. Automatic sends every 30 minutes from every tab.

- **A secrets scanner tried the Funnel address** at 17:04 to 17:53: 272 requests for `/.git/config`, `/.env` in
  about forty spellings and folders, and the like, all answered 404 (the kit serves a fixed list of files). Three other
  unknown visitors loaded the page once each (one through the Cloudflare name, from the United States). The kit logs
  a 404 without the sender’s address; the Log hub’s receiver should log it, and should serve nothing but its own
  fixed paths, as the kit does.

## Second day, reading at 00:11 (2026-12-16, local time)

28 h 25 min into the run: Edge 1,692 POSTs, Firefox 1,705, Chrome 1,692, none failed and no gap over 90 s. The quietest
four hours yet: one lost socket (Chrome at 00:03, after 7 h 19 min open, no close frame, replaced at once); Edge’s
and Firefox’s page sockets have been open for 7.7 and 8.0 hours. No unknown visitors.

## Third day, reading at 01:29 (2026-12-17, local time)

53 h 43 min into the run: Edge 3,197 POSTs, Firefox 3,222, Chrome 3,196, none failed and not one gap over 90 s since
the start. Every tab’s automatic send arrives every 30 minutes (50 each in the last 25 hours).

- **Lost WebSockets in the 25 hours since 00:38 on 2026-12-16**: Chrome 12, Edge 9, Firefox 9. Most closed with no
  close frame; four were Cloudflare’s own "proxy restarting" (Firefox 15:08, Edge 18:03, Edge 01:10, Chrome 01:18).
  Sockets lived from 3 minutes to 9 h 6 min, typically two to four hours. Every one was replaced within seconds.
- **00:44 to 00:46 on 2026-12-16 all three tabs lost theirs twice within two minutes**, the receiver noticing each
  after 60 s of no Pong; the cause is on the path, not found.
- **Unknown visitors to the Funnel address, about ten a day**: page loads by "InternetMeasurement" and "CMS-Checker"
  bots and plain browsers, and from 10:08 to 14:55 on 2026-12-16 316 requests for WordPress paths
  (`xmlrpc.php`, `wp-includes/wlwmanifest.xml` under many folders), all answered 404. The Cloudflare name, never
  linked anywhere, got one bot from the United States a day.

## The end of the run (2026-12-18 00:05, local time)

Stopped after 76 hours (D88): Edge 4,514 POSTs, Firefox 4,568, Chrome 4,531, none failed and no gap over 90 s in the whole run; 27 to 34 replacement page sockets per tab. In the last 22 hours six more unknown visitors and 179 refused requests on the Funnel address. Funnel was switched off at the stop.

## Not tested

- Safari and an iPhone (planned for late December 2026).
- Longer than two hours (a run of days on the lab PC started 2026-12-14), and a discard under memory pressure (M2, M3).
