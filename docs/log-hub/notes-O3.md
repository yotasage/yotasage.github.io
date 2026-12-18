# Step O3: dry run of the lab guide (2026-12-18)

Part 1 of [GUIDE.md](../../scripts/harness/log-hub/rehearsal/GUIDE.md) followed step by step from this PC, 08:36:53 to
08:52:00 UTC, over both public routes, before the owner's lab run today.

## What was done

- **Home side as written:** `funnel status` (`No serve config`), `funnel --bg 8787`, then the guide's rx command
  verbatim from the kit folder (`--dir data/lab --results results/lab --token-file secrets/lab.token --tokens 2
  --header-log --hosts <Funnel name> --origins https://<Funnel name>`), its stdin used for `summary` and `stop`.- **The phone check** with curl over the public addresses: both `/ping` answered `ok`.
- **Lab side:** headless Edge 159.0.4402.55, throwaway profile, `--disable-sync --disable-features=msImplicitSignin`
  (deleted after). Tab 1 `https://reachtest.yotasage.com/feed?binding=ws&context=page&to2=<Funnel name>`, tab 2
  `https://<Funnel name>/feed?binding=post&context=page&to2=reachtest.yotasage.com`, each in a new window; the tokens
  typed into the field in lower case with dashes (CDP `Input.insertText`), Start pressed by mouse events. This PC is the
  Funnel node, so Edge got the Funnel name's public address (`--host-resolver-rules`); the header log shows the Funnel
  route arrived through the public ingress (`tailscale-funnel-request`) and the named one through Cloudflare (`cf-*`).
- After 9 minutes, the guide's optional step 9: Stop and drain both, swap the bindings, start again. After 15 minutes:
  Stop and drain, Save results, `summary`, `stop`, Funnel off with the guide's commands, every feed file read back.

## Numbers

| Tab, binding, route | Bytes made | On disk, checked | Lost | Dup | Corrupt | Drops | Drain |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1, ws, named | 53,470,080 | 53,470,080 | 0 | 0 | 0 | 1 (the stop's 1000) | 1 s |
| 2, post, Funnel | 53,050,752 | 53,050,752 | 0 | 0 | 0 | 1 | 2 s |
| 1, post, named | 28,343,296 | 28,343,296 | 0 | 0 | 0 | 1 | 4 s |
| 2, ws, Funnel | 28,342,656 | 28,342,656 | 0 | 0 | 0 | 1 | 1 s |

rx's final line: verified 163,206,784 B, `corrupt 0`, `dup 0`, `gap 0`, 4 handshakes, nothing refused, closes
`1000` ×4, fsync at most 34 ms, `conns 2` all through. Results files 531 to 540 B each (the final record only: hourly
records). 55 strangers, all from the lab (129.241.3.0/24): the old
reach-test tab, still running there, knocks a few times a minute (45 preflights for `/upload`, 9 `GET /ws`, one
`POST /results`).

## Guide fixes

1. Funnel prints `https://<name>/`: write the name without the closing `/` too (in `--hosts` it makes Funnel 421).
2. rx's times are UTC; its window shows `preflight for /upload` lines until the old reach tab is closed (step 1 at the
   lab now says a few times a minute, not every 12 to 18 minutes).
3. What a started tab shows, exactly (`Running: ws in the page, 92.0 kB/s.`, `running, connection open`,
   `durable (acknowledged)`, about 5.5 MB a minute, `Web Lock held`), and that a typo shows `That is not a valid token`
   with the field kept.
4. Start stays greyed out after Start and after a run: the 4401 and "new consent needed" cases and step 9 now say
   reload (F5) or edit `binding=` in the address bar. A new run makes new files (`0003_`, `0004_`); "the files
   continue" was wrong.
5. Stopping: the `Ended (stopped). Durable X of X, 1 drops, ...` box is the pass (the two numbers equal, the one drop
   the stop's own close); read the box, not **Now**'s `made`. The second Funnel-off command answers `handler does not
   exist` after the first: harmless. The results file is `0002_results-...jsonl.000000.txt`.
6. Part 2 (read only): this PC has **Ethernet and Wi-Fi both up with a default route**, so switching off one adapter
   would cut nothing; the lines now switch off both and say not to touch `Tailscale` or `vEthernet`. `Write-FaultMark`
   lives in its window only. Sleep is real S3 (`powercfg /a`), so the network goes down; wake by key or power button.
   `Restart-Service cloudflared` is right in an administrator window.
## Not shown by this run

Hidden tabs: headless Edge never hides a page (reach/ui.mjs). Read in feed.js instead: with `context=page` only
painting, Start, Stop and Save need the page visible; the link, the records and the hidden time run from the worker's
messages, the Web Lock is the page's. No outages were made (Part 2 is the owner's).

## Proposals (not done: rx.mjs is another agent's at the moment)

- rx.mjs: drop a leading `https://` and a trailing `/` from `--hosts` and `--origins` entries, or refuse to start with
  one; mark its line times as UTC (`Z`).
- feed.js: enable Start again after `Ended (...)` and after rejected keys, so no reload is needed.

## State at the end

Funnel off (`No serve config`), nothing on 8787, Edge and its profile gone, cloudflared untouched and running. The dry
run's lines are in `results/o3-dryrun-20261218/` (git-ignored); `data/lab` and `secrets/` were deleted so the owner's
start makes new tokens. The run used the working tree as it was at 08:36, with another agent's uncommitted changes to
link-core.mjs and rx*.mjs in it.
