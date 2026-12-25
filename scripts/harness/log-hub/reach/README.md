# Log hub reach test kit

A throwaway probe to learn, before any Log hub code exists, whether a lab network and browser can reach a Cloudflare quick
tunnel, and how HTTPS POST and WebSocket behave through it in a hidden tab, with and without a Web Lock.
Zero dependencies: Node built-ins only. Owner's steps: [GUIDE.md](GUIDE.md). Context:
[docs/log-hub/plan.md](../../../../docs/log-hub/plan.md) and [research-network.md](../../../../docs/log-hub/research-network.md).

## Files

- `server.mjs`: HTTP and hand-written RFC 6455 WebSocket server on 127.0.0.1 (about 47 kB since N1: read it by its
  outline, `grep -n '^// ----\|^function\|^class' server.mjs`).
- `guards.mjs`: the server's guards since N1: the token's form, the sender of a request and the counts per sender,
  the strangers' log, the disk use of `results/`, the clean-up of old logs at the start.
- `reach.html`: the test page, served at `/`: markup, styles and the worker's source in
  `<script type="text/js-worker" id="workerSrc">`, which the page starts from a Blob.
- `target.js`: the receiver's address, served at `/target.js` and loaded before `reach.js`: the field "Receiver
  address", `?to=<address>`, "Run quick tests on every route" and the table "Routes compared".
- `live.mjs`: one command for a session: the server, the routes to it, a check of each route, `status`, `stop`.
- `reach.js`: the page script, served at `/reach.js`. It was moved out of `reach.html` to keep both files under the
  repo's 40 kB budget (`reach.js` is at about 39 kB of the 40 KiB: new page code goes into `target.js`).
- `test.mjs`, `ui.mjs`: the checks (below). `results/`: logs and posted results, git-ignored (`results/.gitignore`).

## Run

`node scripts/harness/log-hub/reach/server.mjs [port]` (default 8787). It prints the address, a fresh token and the
`cloudflared tunnel --url` command. Exits if the port is busy. Ctrl+C stops it and prints the summary.
`REACH_TOKEN_FILE=<path>` writes the token to that file on this PC instead of printing it (for a headless browser
that feeds the server; keep the file out of git).

## A session with every route

`node scripts/harness/log-hub/reach/live.mjs [port] [--named <address>]... [--funnel] [--no-quick]` starts a Cloudflare
quick tunnel, switches Tailscale Funnel on for the port (`--funnel`; off again at the stop), takes hostnames that
already point at the port (`--named`: a named Cloudflare tunnel, a port forward), starts the server with those
addresses in `REACH_ROUTES`, and asks each for `/ping` from this PC. It reads `tailscale funnel status` at the start
(on for the port already: switched off first) and at the stop (switched off, read again, tried again; a loud warning
if it is still on), with a line each in `results/funnel.log`; `live.mjs status` shows it too. It waits for the quick tunnel to register and
looks names up at 1.1.1.1 over HTTPS: the PC's own resolver, asked a moment too early, keeps "no such name" for
minutes. `live.mjs status` reads the newest log (addresses used, each tab's sockets, Pong gaps and POSTs);
`live.mjs stop [port]` stops a session in another terminal through `results/live.stop` (written, like
`results/live.json`, before any route opens), stops what a closed session left running by the process ids in
`results/live.json`, and then checks Funnel for the session's port (or `port`, default 8787) itself, also when no
session is recorded: it exits non-zero with a loud warning unless Funnel is confirmed off (a status that cannot be
read counts as maybe on). A session also refuses to start while Funnel's state for its port cannot be read.
`REACH_CLOUDFLARED` and `REACH_TAILSCALE` name the programs (`REACH_TAILSCALE` may be a `.mjs` stand-in, as in the
checks); `REACH_RESULTS_DIR` moves `live.json`, `live.stop` and `funnel.log` elsewhere.

## Another address as the receiver (cross-origin)

The Log hub's page will come from `yotasage.github.io` and connect to a receiver elsewhere. The page tests that with
two addresses of the one server: loaded from one, it talks to the other (`?to=`, the field, or every address of
`GET /routes` in turn). The server answers an allowed `Origin` (see "Guards") with `Access-Control-Allow-Origin` on
every answer, refusals included (no credentials; the token is still needed), preflights with the `x-reach-*` headers allowed and `Access-Control-Max-Age` 600
(`REACH_CORS_MAX_AGE`), and `Access-Control-Allow-Private-Network` when asked. It notes the address each request
came in through (the `Host` header) and whether the page was from another one: `via=<host>` and `cross-origin` in
the `SUMMARY` lines, `host` and `cross` in the log, and at the stop one
`DOOR <host> (<direct|cloudflare|tailscale funnel|...>): ...` line per address. The results carry `target`
(quick tests), `long.target` and `quickRuns` (the rows of "Routes compared"); the results file is always sent to the
page's own address.

## Routes

- Public: `GET /` (page), `GET /target.js`, `GET /reach.js` and `GET /extra.js` (its scripts), `GET /ping` (server
  time and `door`: the address the request came in through, how, and whether from a page at another address).
  Nothing else is served (`/hint` is gone since N1: the token never goes over the network).
- Token (header `x-reach-token`, or the first WebSocket message): `GET /routes` (the addresses of `REACH_ROUTES`), `POST /upload` (up to 1 MiB, answers bytes and
  time), `POST /results` (JSON up to 16 MiB, saved as `page-<time>.json`), `GET /ws`.
- The first WebSocket message is the token alone or `{"token":..,"role":..,"tab":..,"lock":true|false,"scale":n}`:
  `role` is `main` (the page's socket), `worker` or `test` (quick test); `tab` the page's random id (6 characters);
  `lock` whether that tab asked for a Web Lock; `scale` the test mode's divisor.
- `POST /upload` with the headers `x-reach-tab`, `x-reach-seq` and `x-reach-hidden` (`1`, `0`) is a POST of the long
  test's worker: it is counted for that tab, and the answer adds `sockets`, the tab's long-test sockets as the server
  sees them (`role`, `lock`, `open`, `openMs`, `pongs`, `maxPongGapMs`, `limitMs`, `pass`). `POST /results` answers
  the same list for the `tab` in the JSON. That is how the page shows the server's Pong gaps without extra traffic on
  the sockets.
- Token: 25 Crockford base32 characters plus one Luhn mod 32 check character. Input is normalised (case, spaces,
  hyphens, O/I/L). The check catches every single wrong character and every neighbour swap except the pair `0`/`Z`.
  The token is in no answer, header, URL, log line or results file: it is printed on this PC's console only (or
  written to `REACH_TOKEN_FILE`), and a results body or a text message that holds it is not written.

## WebSocket behaviour

Text and binary frames, masking, close frames. Fragmentation is refused (close 1003), frames over 1 MiB too (1009).
Binary frames are acked with `{"ack":n,"bytes":..,"t":..}`. A protocol Ping goes out on every open socket every 20 s and
each Pong is logged with its delay. The server never closes an authenticated idle socket; a socket without a token is
closed after 2 s (4401).

**Pong gap.** Per socket the server keeps the largest time between two Pongs (the first gap runs from the open, the
last one to the close or to now). Over three ping intervals (60 s) is a FAIL. When a socket closes, and for every open
socket when the server stops, it prints and logs
`SUMMARY ws#<n> tab=<id> role=<role> lock=yes|no open <s> s, <n> pongs, largest Pong gap <s> s (limit 60.0 s): PASS|FAIL`,
and at the stop one `TAB <id> lock=...` line per tab: its sockets, the worker's POSTs (and how many while hidden),
how often results arrived, and PASS or FAIL for the Pong gaps of its long test.

## The long test (page)

- **Two sockets**, one on the page (`main`) and one in the worker, idle but for the server's Pings and the worker's
  status message every 60 s. 1 s timers on the page and in the worker; their largest gaps per minute are tabled.
- **Web Lock.** With "Hold a Web Lock (as the Log hub will)" ticked (the default), the page holds an exclusive lock
  named `reach-long-<tab id>` from start to stop, so two tabs never wait for each other. `long.lock` in the results:
  `asked`, `supported` (is `navigator.locks` there), `granted`, `held`, `grantedAt`, `grantedAfterMs`, `releasedAt`,
  `error`.
- **POSTs.** The worker sends 1 KiB to `/upload` by `fetch` 3 s after the start and then every 60 s, apart from the
  sockets, with a 30 s time limit and one retry after a 429. Each is kept in `long.posts`: `n`, `t`, `ok`, `status`,
  `error`, `ms`, `tries`, `hidden` (the page's visibility as the worker last heard it; the page tells it on every
  change) and `hiddenAtEnd`. `long.postSummary` has the counts and latency min/median/max.
- **Page life.** `visibilitychange`, `freeze`, `resume`, `pagehide`, `pageshow`, `online`, `offline` go to `events`
  (the last 500 of everything) and, during the long test, to `long.life` (never cut short). `long.hiddenMs` is summed
  from `long.life` (a test started hidden counts from the start). A `freeze` carries `lockAsked` and `lockHeld`;
  `long.freezes` and `long.freezesHeld` count them.
- **Discarded tab.** If Chromium discards the hidden tab and loads it again (`document.wasDiscarded`), the page says
  so in the overall line and the results carry `wasDiscarded`; the server's log has the closes of its sockets.
- **Verdicts.** The six criteria are fixed in the page's markup ("What counts as a pass", also in GUIDE.md) and judged
  every second by `judge()` in `reach.js`: PASS, FAIL, "not yet" or info, plus an overall line. A FAIL shows at once;
  a PASS only after 20 minutes of test with 15 of them hidden. They are frozen when the test is stopped (before its
  sockets are closed) and are in the results as `long.verdicts`. Criterion 2 uses the server's numbers from the last
  POST's answer; the server's summary is the final word.

## Extra data, automatic sending and a session that shows its token

`extra.js` (loaded after `reach.js`, which hands it the results through `window.reachPage`) adds an `extra` part to
every result file and one line on the page under the list of criteria:

- `env`: the browser and device (user agent and its client hints with the phone's model, languages, time zone, screen,
  cores, memory), what the browser has (Web Locks, Screen Wake Lock, `navigator.connection`, battery, service worker,
  WebTransport and more), the notification and storage permissions, the storage estimate, and `door`: how the page's
  own address saw this browser, with the public address the route's proxy names (`cf-connecting-ip` or
  `x-forwarded-for`), the country and the HTTP version. The public address tells Wi-Fi from mobile data.
- `log`: every change with the time and the state around it: network (`navigator.connection`, where the browser has
  it: Chrome on Android names `wifi` or `cellular`), online and offline, battery (charging, level), focus,
  visibility, freeze, resume, page hide and show, script errors.
- `clock`: every tick of a 10 s timer that came more than 2 s late, and every jump between the wall clock and the
  page's own clock (a suspended device).
- `timing`: the browser's Resource Timing of each request to a receiver, per address and path: the protocol (`h2`,
  `h3`), how many needed a new connection, and the medians for DNS, connect, TLS, wait and total. The server sends
  `Timing-Allow-Origin: *` so a page at another address can read them.
- `probes`: when a socket of the long test is lost, right away and 5 s, 30 s and 120 s later: could the receiver be
  pinged, could the page's own address, and could a new socket be opened, each with its time and the network state.
- `relinks`: after the page's socket is lost a new one is opened in its place (5 s later, then with a doubling wait up
  to 5 minutes after failures) and kept; each has its open and close time and close code. The first socket's verdict
  is not changed by it; the server lists them as further `main` sockets of the tab. The worker's socket is not
  replaced.
- `wake`: the "Keep the screen on" box takes a Screen Wake Lock for the long test (asked again when the page is shown
  again); grants, releases and a refusal are counted.

**Automatic sending.** During a long test the page sends its results on its own: every 5 minutes in the first hour,
then every 30 minutes, when the page is hidden, when a socket is lost and at the stop. Such a send carries
`x-reach-auto: 1` and is saved as `results/auto-<tab>.json`, replacing that tab's last one, so a run of days leaves one
file per tab (`results-auto` in the log). "Send results to my PC" still makes a `page-*.json` of its own. Results may
be 16 MiB.

**`live.mjs --show-token`** (`REACH_SHOW_TOKEN=1`) prints a block of ready links on this PC's console, one per route
for the quick tests and one per pair of page and receiver for the long test; the token is typed on each page. Until
N1 it also gave the token at `GET /hint` for two hours, to anyone who found an address (D88); that route is gone.

The server also says `SILENT` once when a socket has not answered two Pings and `ANSWERS AGAIN` when it does, logs each
new visitor once (`client`: public address, country, browser; one without the token in the strangers' log, its address
cut short), and `live.mjs status` shows each socket's last Pong.

Checked by `test.mjs` (the script, the timing header, no `/hint`) and `ui.mjs` (the extra part in the results,
cross-origin timing). **Not covered by a check**: the probes and the replacement socket (they need a lost
connection), the wake lock.

## Log

`results/reach-<YYYYMMDD-HHMMSS>.jsonl`: one JSON object per line with an ISO time and `ev` (`start`, `connect`, `auth`
(with `tab`, `lock`, `test`), `pong`, `acks`, `text` (the worker's 60 s status), `close-frame`, `close` (code, reason,
who closed, open time, pongs), `summary` (one per socket), `tab-summary` (one per tab, at the stop), `error`, `upload`
(with `tab`, `seq`, `hidden` for the worker's POSTs), `results`, `rate-limit`, `bad-path`, `not-found`,
`protocol-error`, `door-summary`, `strangers`, `stop`). A short line per event goes to the console too. Sockets appear
in it (`connect`, `auth`) once they have the token; nothing a client without the token does writes to it.

`results/strangers-<YYYYMMDD-HHMMSS>.jsonl` (same time as the run's log): everything without a valid token (page
loads before the token is typed, `/ping`, preflights, 404s, refusals, `upgrade-refused`, a socket that never had the
token in one line at its close, with its protocol errors), each with
`from`, the sender's address cut to /24 (IPv4) or /48 (IPv6), at most 100 lines a minute (the rest counted in the
`strangers` line at the stop). At the start the server deletes strangers' logs older than 30 days and, in main logs
older than 30 days (the kit's logs before N1 kept every visitor in full), cuts the address and drops the browser
details of every `client` and `connect` line not marked `authed`. At the stop, `results/paths-<time>.json` counts
every method and path asked without the token (`WS /ws` for sockets): scanners' paths, inputs for the receivers'
guard tests.

## Guards and limits (N1, proposal P2)

- **Sender.** Every count is per sender, never one for the whole server: the visitor's address as the route's proxy
  names it, believed only when the TCP peer is this PC (`127.0.0.1`, `::1`: the tunnel clients), else the peer's
  address. `cf-connecting-ip` (set by Cloudflare itself), except on a Tailscale request (`Tailscale-Funnel-Request`
  or a Tailscale login header, or a `*.ts.net` Host), where a visitor could send it; then, and without it, the
  rightmost `x-forwarded-for` (the one the last proxy appended; the leftmost is the visitor's own text). Only real
  addresses (`net.isIP`), IPv6 in lower case. Each kind of count (without the token, with it, upgrades) has a map
  of its own, so a flood of senders of one kind cannot crowd out another.
- **Requests.** 40 a second per sender without the token, 100 a second per sender with it (a count of its own, so a
  stranger on the owner's own network cannot use it up), 20 WebSocket upgrades a second per sender. Over: 429 with
  `retry-after: 1`, logged once a second per sender.
- **Sockets.** 24 authenticated sockets (a share strangers cannot touch; one more is closed with 1013). Sockets
  without the token: 16 in all, 8 per sender; a sender's full share closes its own oldest, a full pool the oldest
  of the sender holding the most (never a sender with one socket while another has more) (4429); each has 2 s to
  send the token (4401). Before its token a socket may send only its auth message (one text frame of at most 4 KiB)
  and a close: a Ping or Pong is refused (1008), anything larger (1009); Pings start with the token.
- **Host** must be one of the server's names: a host of `REACH_ROUTES`, `reachtest.yotasage.com` (D92),
  `localhost:<port>`, `127.0.0.1:<port>`; anything else gets 421 (HTTP and upgrades).
- **Origin**, when sent, must be one of the routes' origins, `https://reachtest.yotasage.com`,
  `https://yotasage.github.io`, `http://localhost:3000`, `http://localhost:<port>`, `http://127.0.0.1:<port>`;
  anything else (also `null`) gets 403 without a CORS header, even with the token. CORS headers are set first, so
  every answer to an allowed origin carries them, 4xx and 5xx included.
- **Bodies.** `/upload` 1 MiB, `/results` 16 MiB, both refused on their `Content-Length` before reading (413) and
  while reading; a body that takes over 30 s gets 408; both are answered (status and CORS) before the connection is
  closed; headers within 10 s. Frames 1 MiB. Upgrades that
  say they have a body (`Content-Length`, `Transfer-Encoding`) are refused (400). Paths with `..` rejected.
- **Disk.** `results/` (every file in it) at most 500 MB and 1,000 files (`REACH_RESULTS_MAX_BYTES`,
  `REACH_RESULTS_MAX_FILES`): a `/results` that would pass either is refused with 507 before its body is read, and
  checked again before writing.

## Test hooks (off by default; not for a real run)

- `http://127.0.0.1:8787/?test=60`: divides the long test's times by 60 (20 s of test, 15 s hidden, a POST and a
  status message every second; never under 1 s). The page then shows a red "TEST MODE" box, title and overall line,
  the results carry `testMode`, and the server's lines end in `[TEST MODE /60]`. The 5 s worker limit is not scaled.
- `REACH_PING_MS=1000`: the server's ping interval (default 20000). The Pong gap limit follows it (three intervals).
- `REACH_STDIN_STOP=1`: the server also stops when `stop` arrives on stdin (a child process on Windows cannot be
  sent Ctrl+C) or stdin ends (the program that started it is gone). `live.mjs` uses it too.
- `window.reachPure` (`hiddenMsOf`, `judge`): the page's two pure functions, for `ui.mjs`.
- `REACH_BODY_TIMEOUT_MS`, `REACH_STRANGER_LINES_PER_MIN` (server), `REACH_RESULTS_DIR`, `REACH_FUNNEL_RETRY_MS`
  and a `.mjs` `REACH_TAILSCALE` (live.mjs): used by `test.mjs`.

## Checks

- `node scripts/harness/log-hub/reach/test.mjs` (about 30 s, zero dependencies): starts the server on a free port of
  8790-8799, opens sockets with a minimal client (one answers Pings, one stays silent), posts `/upload` and
  `/results`, a preflight and cross-origin requests, `/routes`, stops the server and checks its summary lines, the
  log and that the token is in no file. Then a second server for the guards: a stranger at 200 requests a second
  and 16 silent sockets from one sender beside an authenticated tab (its socket must open and get every ack, its
  POSTs 200), wrong `Host` (421), foreign and `null` `Origin` (403), CORS on 401/404/429/507, the `results/` file
  cap, the strangers' log (cut addresses, 100 lines a minute, old logs deleted or cut) and the path counts, and the
  token in none of the answers (headers and bodies), socket reads or files of either server. The review round's
  checks: the sender rules, the limiter's maps, Pings, Pongs and large frames before the token, preflights kept out
  of the main log, one AUTH FAIL per wrong token, two senders churning the pool around an owner's socket that sends
  its token 300 ms late, 408 and 413 answered with CORS while reading, the byte cap, the token in other spellings
  and JSON-escaped. Last, `live.mjs` against a Tailscale stand-in in a folder of its own: Funnel switched off with
  no `live.json`, stuck on (exit non-zero, warning), status unreadable (the same), already off (nothing done), a dead
  session's `live.json`, and a session that will not start while the state cannot be read.
- `node scripts/harness/log-hub/reach/ui.mjs` (about 1 minute): the page in headless Edge. It needs `playwright-core`
  from the Smith chart harness (`scripts/harness/smith/node_modules`, after `npm install` there; in a worktree
  without it, `REACH_PLAYWRIGHT=<path to playwright-core/index.mjs>`); nothing is installed here. Quick tests, every
  route with `localhost` as the second address (a real preflight and cross-origin sockets), the long test in test
  mode with the lock on and off and one tab with a cross-origin receiver, the results files, the server's summary.
- Both delete the files they made in `results/`. `live.mjs` has no check of its own: it was tried by hand with a quick
  tunnel (start, the route's check, `status`, `stop`); `--funnel` and `--named` are first used in the lab session.
- **Not checked by a browser:** headless Edge never reports a page as hidden and never freezes one (tried: another tab
  in front, a minimised window, `Page.setWebLifecycleState`). So `ui.mjs` runs two real tabs, whose timed criteria
  stay "not yet", and two with an emulated visibility (`document.visibilityState` overridden, `visibilitychange` and
  `freeze` dispatched by hand). That checks the page's and the worker's code from the event on (hidden time, the
  POSTs' hidden flag, the lock at a freeze, the verdicts), not what a browser does to a hidden tab: only a real,
  minimised browser shows that, which is what the lab run is for.
