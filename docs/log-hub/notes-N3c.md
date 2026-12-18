# N3c: the public run (2026-12-18, 04:02–05:09 local)

Step N3c of the unattended night (D93): the link rehearsal's receiver public on port 8787, fed from a headless Edge on
the owner's PC. **Funnel was switched off after every run and checked: "No serve config".** cloudflared was not touched.

## The named route was down all night

`https://reachtest.yotasage.com/ping` answered **530, Cloudflare error 1033** (no connector) at 03:47, 04:03 and
05:09. The Windows service `cloudflared` (the named tunnel, `tunnel run --token-file C:\ProgramData\cloudflared\token`)
was **Stopped**; the one cloudflared process running belongs to another program (its own tunnel, not this hostname).
Starting the service needs admin rights (its ACL gives interactive users no start right) and the token file is not
readable by the user, so D93's "restart only without admin rights" left the named route out. **So this run is
Funnel only**; the Cloudflare half (its headers, its outages, `to2` between two live routes, the cross-route tab)
waits for the owner: start the service (`sc start cloudflared` as admin) and run `node public.mjs`.

## Setup

`scripts/harness/log-hub/rehearsal/public.mjs --minutes 65` (new, README): `rx.mjs --public --port 8787 --header-log
--tokens 5` with fresh tokens in its git-ignored results folder (never printed), Funnel on for 8787, `/ping` through
both names (looked up at 1.1.1.1), headless Edge 159 (throwaway profile, `--disable-sync
--disable-features=msImplicitSignin`, removed after). Four tabs, all page and `to` on the Funnel name, `to2` the dead
named route, 92 kB/s, `test=1` (a record a minute): ws/worker, ws/page, post/worker, post/page. Outages: rx killed
for 60 s at 11 min and 39 min (restarted on the same state), Funnel off for 60 s at 25 min. Two 4-minute rehearsals found
the kit's gaps below.

## Results per tab (65 min, 0 drops outside the outages)

| Tab | Durable = read back | Lost/dup/corrupt | Drops | Sent twice | `ACK` interval p50/p99/max | Made→`ACK` p50/p99/max (oldest byte p99) | Switches |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ws/worker | 358,800,384 B | 0/0/0 | 34 | 2.21 MB | 1.06/1.11/90.9 s | 0.13/28.2/86.3 s (31.9 s) | 10 |
| ws/page | 358,800,512 B | 0/0/0 | 34 | 2.21 MB | 1.06/1.11/90.3 s | 0.13/17.2/89.3 s (22.9 s) | 10 |
| post/worker | 358,801,408 B | 0/0/0 | 20 | 3.72 MB | 1.06/1.11/87.7 s | 0.57/26.1/82.9 s (31.5 s) | 16 |
| post/page | 358,800,384 B | 0/0/0 | 22 | 1.73 MB | 1.06/1.11/86.7 s | 0.58/37.0/82.1 s (41.7 s) | 18 |

Every tab ended `stopped` (drained, `EVENT closed` for both files, session gone); each feed was read back from the
receiver's disk against the feed; each results file arrived whole with 65 records; no preflight,
no token in the page's state, address or results. Drops are failed opens during the outages plus the final `BYE`. Maxima
are the outages. Receiver CPU: **1.0 % of one core** on average
for 368 kB/s, at most 8 % over 5 s; fsync at most 69 ms; 1.44 GB on disk at the end.

## Outages and catch-up

Seconds after the path returned until the first `ACK`; catch-up = bytes acknowledged after reopening over the time from
the connection's opening until the backlog was under 256 KiB.

| Outage | ws/worker | ws/page | post/worker | post/page | Catch-up (× 92 kB/s) |
| --- | --- | --- | --- | --- | --- |
| rx killed 60 s (11 min) | 14.9 s | 14.6 s | 26.4 s | 26.0 s | ws 17.5×, 18.5×; post 5.4×, 5.3× |
| Funnel off 60 s (25 min) | 13.9 s | 13.3 s | 6.6 s | 9.7 s | ws 11.9×, 12.4×; post 5.5×, 6.0× |
| rx killed 60 s (39 min) | 14.6 s | 16.0 s | 26.8 s | 25.2 s | ws 11.2×, 20.6×; post 6.7×, 6.5× |

- **Why over 10 s: the dead `to2`.** In every case the tab was dialling the dead second address when the path came
  back (WS: three fails there at 10 s back-off; POST: one fail, 7.5 s of retries plus the back-off), then switched back
  with the back-off kept. Without a second address the next dial would come within the 10 s flat back-off.
- **Funnel off is a black hole, not a refusal.** Open connections did not close: they went silent and the tab's 30 s
  `ACK`-stall rule ended them (29.8 s after `funnel off`). New opens then hung until the 15 s open limit (4408), so on
  WS three failed opens took about 50 s before the switch. Funnel came back with the first `/ping` 1.6 s after
  `funnel --bg`.
- A receiver kill is a refusal: opens fail at once (1006); POST notices the loss only after its 7.5 s of retries.
- `to2` switched as built: the first switch of an outage dials at once, after 3 failed opens on WS and 1 on POST.

## Headers (`rx.mjs --header-log`: names, address headers only described)

- **Funnel** (requests carrying `Tailscale-Funnel-Request: ?1`): `X-Forwarded-For` with **one entry, the visitor's
  address**; a visitor's own `X-Forwarded-For: 192.0.2.7, 198.51.100.9` was **replaced**, not appended (probe;
  the guard's sender was the real network, not the forged ones), `X-Forwarded-Host` (the Funnel name),
  `X-Forwarded-Proto: https`; no `cf-*`, no `Via`; HTTP/1.1 to rx, upgrades the same. A forged `CF-Connecting-IP`
  passes through Funnel untouched: ignoring it on Funnel (the guards, protocol.md §8) is needed.
- **The tailnet path:** this PC is the Funnel node, so Edge resolving the name through MagicDNS reached rx over
  Tailscale serve on the tailnet, with `Tailscale-User-Login`, `-Name`, `-Profile-Pic` and `Tailscale-Headers-Info`
  and no Funnel header (seen in a rehearsal). public.mjs gives Edge the public address instead. Any visitor on the
  receiver's own tailnet takes this path and sends their tailnet identity to the receiver.
- **Cloudflare:** not measured (the route was down).

## Strangers during the run (addresses cut, never in this file)

Nine requests, three networks: one probe of mine; **7 × `POST /results` with the reach kit's `x-reach-token` header
from the lab's network, singly or in pairs every 12–18 min**, an old reach-kit page still open at the lab PC since the long run (D88's
retired token; also 2 in the rehearsals); one `POST /` from another network (a scanner). Nothing reached `/link`
or `/feed` from outside.

## Against P1's criteria (Funnel only, visible tabs)

| Criterion | Result |
| --- | --- |
| lost, duplicated, corrupt = 0 | **Pass**: 4 × 358.8 MB, read back from disk |
| catch-up ≥ 3× the feed rate | **Pass**: WS 11–21×, POST 5.3–6.7× |
| resume within 10 s of the path returning | **Fail as configured** (13–27 s), caused by the dead `to2` (above); 6.6 and 9.7 s for POST after Funnel |
| `ACK` stalls over 30 s | Only inside the three outages |
| hidden tabs | **Not measurable headless** (every tab `visible`; BL506): the lab run |

## Corrections for the freeze

1. **Open item 5 is answered:** Funnel sends `X-Forwarded-For` with one entry, replacing the visitor's; the rightmost
   (the only) entry is the sender, so per-sender limits work on Funnel. `CF-Connecting-IP` must stay ignored there.
2. **§7's switch rule counts opens, but a black-holed route makes each open last its 15 s limit** (plus the 30 s
   stall first): about 80 s from the cut to the switch on WS. Proposal: switch after 3 failed opens *or* 30 s of
   failed opens, whichever comes first.
3. **A dead second address delays the return to a live first one** by up to a full leg (three fails at 10 s on WS,
   about 17 s on POST). Proposal: once both addresses have failed in one outage, alternate one try each.
4. Kit fact for the hub: one token holds one session at a time (a newer commit ends the older; seen as 4409 then
   4401 loops when four tabs shared a token), so each feed tab needs a token of its own.

## Kit changes (after them: test.mjs ALL PASS in 348 s, ui.mjs 14 of 14 in 6.4 min)

- `rx.mjs --tokens n` (one token per tab, files `<token-file>.<i>.token`) and `--header-log` (`rx-headers.mjs`).
- `public.mjs`: the run and its outages; Funnel off at every end, loudly flagged if not.

## Left for the owner

The named route (start the service, then `node public.mjs` for Cloudflare's headers, two live routes, the cross-route
tab); hidden tabs for days at the lab (P1's lab part); close the old reach-kit tab at the lab PC.

## Review round (Gemini 4 Neon, [review-N3c-gemini.md](review-N3c-gemini.md); corrections from step N4)

- **Causes corrected (#2).** Not every slow resume was the dead `to2`: after Funnel came back the WS tabs were in
  their third 15 s black-holed open on the Funnel address itself and timed out 5.2–5.4 s after the return; with one
  address the 10 s back-off plus the time from open to first `ACK` (WS about 1 s, POST 3.6–4.7 s over Funnel, two
  512 KiB requests) already passed 10 s. `post/page` dropped at once at the switch-off (`POST answered 404`, 1006), not
  by the 30 s `ACK` stall. Funnel was off 76.8 s, not 60 s (the 60 s began after a 16.6 s `/ping`).
- **Proposals 2 and 3 were not enough (#3):** both are replaced by N4's rules (notes-N4.md): a hung open switches at
  once and an address that failed gets a 4 s open limit, the gaps count from each dial's start, POST's first request
  is not retried, and closes the receiver chose never count toward a switch.
- **Kit (#1, #4–#7), fixed in N4:** public.mjs handles SIGTERM, SIGHUP and SIGBREAK, kills tailscale calls in flight
  before switching Funnel off, exits non-zero on a failed run (2 when Funnel may still be on), refuses to start over
  any serve config and to run without the Funnel name's public address, and folds rx's own corrupt counts and the
  results file into its verdict; rx-headers.mjs keys on the address shape and caps per route; `--tokens` takes 1–32.
