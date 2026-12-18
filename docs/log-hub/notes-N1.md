# Log hub N1: the reach kit's own security (P2)

Step N1 of the unattended night (D93), 2026-12-18. Proposal P2 of [review-o11-opus.md](review-o11-opus.md) §3.3 and
the kit points of [review-o11-gemini.md](review-o11-gemini.md), as D92 adapted them (the name stays
`reachtest.yotasage.com`). Harness only: `scripts/harness/log-hub/reach/` (`server.mjs`, the new `guards.mjs` with the
guards' helpers, `live.mjs`, `test.mjs`, `ui.mjs`, `extra.js`, README, GUIDE). No public route was started.

## What changed

- **No token over the network.** `/hint` is gone (404) and so is the page code that read it (`extra.js`). The token
  is printed on the local console only; `REACH_TOKEN_FILE=<path>` writes it to a file instead and prints nothing
  (for the night's headless feeder). `--show-token` now prints ready links on the console. `hasToken` normalises like
  the token check (spaces, O/I/L), so more spellings are kept out of logs and results.
- **Limits per sender.** Sender = `cf-connecting-ip`, else the first `x-forwarded-for`, believed only from
  `127.0.0.1`/`::1`, else the peer. Per sender and second: 40 requests without the token, 100 with it (a count of
  its own), 20 upgrades. Sockets: 24 authenticated (strangers cannot touch that share); sockets without the token
  16 in all and 8 per sender, the oldest closed (4429) when full, 2 s to authenticate (4401, was 10 s).
- **Host and Origin.** Host must be a route's host, `reachtest.yotasage.com`, `localhost:<port>` or
  `127.0.0.1:<port>` (421 otherwise). Origin, when sent, must be a route's origin, `https://reachtest.yotasage.com`,
  `https://yotasage.github.io`, `http://localhost:3000` or this PC's two (403 without CORS otherwise, also `null`,
  also with the token). CORS headers are set before any refusal, so 401/404/429/507 can be read by allowed pages
  (the Gemini review's "CORS missing on 429/400"). Same checks on upgrades; an upgrade with a body is refused (400).
- **Caps.** `results/` at most 500 MB and 1,000 files: `/results` refused with 507 before reading, checked again
  before writing. `/results` now has the `Content-Length` pre-check `/upload` had; bodies time out after 30 s (408),
  headers after 10 s.
- **Strangers' traces.** Everything without a valid token goes to `strangers-<run>.jsonl`, the address cut to /24 or
  /48, at most 100 lines a minute; the main log gets a socket only once it has the token. At the start the server
  deletes strangers' logs older than 30 days, and in main logs older than 30 days (pre-N1 logs mixed everyone) cuts
  the address and drops browser details of every `client`/`connect` line not marked `authed` (cut, not deleted:
  `live.mjs status` reads those lines). At the stop: a `STRANGERS` line (counts) and `paths-<run>.json`, every method
  and path asked without the token with its count, for the receivers' guard tests.
- **Funnel never left on.** `live.mjs` reads `tailscale funnel status` at the start (on for the port already:
  switched off first, or the session does not start) and at the stop (off, read again, up to three tries with
  `funnel --https=443 off` and `serve --https=443 off`, then a loud warning), each in `results/funnel.log`;
  `live.mjs stop` (leftover session) does the same, `live.mjs status` shows it. Tried with `live.mjs 8797
  --no-quick` (no public route): "off for port 8797" at start and stop.

## What the checks show

`test.mjs`: 72 of 72 in every run after the last change (seven). Second server, the flood: the stranger (`cf-connecting-ip` 203.0.113.7)
sent 513 to 529 requests in 2.6 s (197 to 199 a second), 120 to 160 answered 404 and the rest 429 (with the CORS
header); its 16 sockets all got 101, 8 were evicted (4429), 8 closed at 2 s (4401). Meanwhile the owner's tab (another
sender) authenticated, got 10 of 10 acks and 10 of 10 POSTs 200; a POST with the token from the stranger's own
sender answered 200, the owner's `/ping` without the token 200, and the owner's socket stayed open. Wrong Host 421
(HTTP and upgrade), foreign Origin 403 (HTTP and upgrade), `null` 403, five allowed origins 200 with their header.
`/results` saved two files and refused the third with 507 at a cap of the folder's count plus four. The token (both
servers', one from the file) is in none of about 700 answers and socket reads (headers and bodies) and none of the
files written; the strangers' log holds `203.0.113.0/24` and `2001:db8:1234::/48`, never the full addresses; the main
log has the stranger's address once, on its one request with the token.

`ui.mjs` (headless Edge, `--disable-sync --disable-features=msImplicitSignin`): 43 of 43 in seven of nine runs. The two
failures were the same row ("emulated hidden, no lock, cross-origin receiver": still "not yet"), with nothing refused
or rate-limited in those runs (`STRANGERS ... 0 rate-limited, 0 wrong Host, 0 wrong Origin, 0 token refusals, 0
sockets evicted`). The kit
as it was before N1 (from `HEAD`, in a scratch folder) failed the same row in two of four runs (the first two
overlapped a `test.mjs` run): a flaky row of `ui.mjs`, older than N1, not chased here (it is a timing row of the
emulated hidden tab; BL candidate if it bothers the rehearsal).

## Skipped, and why

- Closing silent authenticated sockets at 75 s (Gemini): the kit measures how long such sockets stay open.
- `extra.js` timers driven by the worker, the `X.clock` filter, `autoSend` to `T.url`: page behaviour, not the kit's
  security; for the rehearsal kit (P1).
- Compact JSON results files: size only.
- Random subdomain: dropped by D92. Cloudflare WAF rule: dashboard, the owner's.
- **Open:** whether Tailscale Funnel sends `X-Forwarded-For`. If not, every Funnel visitor is one sender
  (`127.0.0.1`): strangers through Funnel then share the 40 a second with the owner's requests without the token
  there (page loads, `/ping`); requests and sockets with the token keep their own share. The first public run's
  strangers' log (`from`) shows it.

## Review round (Gemini 4 Neon, [review-N1-gemini.md](review-N1-gemini.md))

Every finding was checked against the code and held; all are fixed. `test.mjs` now has 91 checks (a check per fix,
and `live.mjs` against a Tailscale stand-in): 91 of 91 in four runs in a row after the last change; `ui.mjs` 43 of 43.

1. **Fixed.** Before its token a socket may send only its auth message (one text frame of at most 4 KiB, checked
   at the frame header; more waiting is 1009) and a close; a Ping or Pong is 1008; Pings start with the token; its
   protocol errors and closes go to the strangers' log. Preflights (never with a token) go there too, their asked-for
   headers cut to 200 characters. Check: 2,000 Pongs, a Ping, an 8 kB frame and 60 preflights with 8 kB headers add
   0 bytes to the main log.
2. **Fixed.** `cf-connecting-ip` is ignored on Tailscale requests (Funnel header, login header or `*.ts.net` Host);
   then the rightmost `x-forwarded-for`; `net.isIP`, IPv6 lower case; a map per kind of count, only this second kept.
   Funnel's real headers are still to be seen on a public run (none was started in this round).
3. **Fixed.** A full waiting pool evicts the oldest socket of the sender holding the most. Check: two senders with
   8 + 8 waiting, an owner whose token comes 300 ms late, 16 more from them: the owner is authenticated, 17 of
   theirs evicted.
4. **Fixed.** An unreadable status counts as maybe on; `live.mjs stop [port]` checks Funnel also without
   `live.json`, does not wait for a dead session, and exits non-zero with a warning unless Funnel is confirmed off;
   the session's own stop exits 3 then; `live.json` and the stop watch come before any route; `--bg` that fails is
   still switched off; a session does not start while the state is unreadable. Six checks with the stand-in.
5. **Fixed.** 408 and 413 while reading pause the request and answer (status, CORS) before closing.
6. **Fixed.** Closing a socket takes it out of the waiting pool and stops its timer (one AUTH FAIL per socket); a
   socket counts as a stranger's only when it closes without the token.
7. **Fixed.** Separate `seen` sets; Tailscale headers before `CF-Ray` for the door; Cloudflare's country and ray
   are not believed on Tailscale requests.
8. **Fixed** as listed above; `got101 === 16` and 413 with CORS are now required.
9. **Fixed.** Cut addresses are not cut again; `::FFFF:` lower-cased; the token check also on the JSON as written
   (escapes); replacing a 0-byte automatic file is no new file; the standalone banner says the tunnel's address
   must be in `REACH_ROUTES`.

The test client loses one or two flood requests to a reused keep-alive socket the server had closed (status 0);
the path count check allows for them.
