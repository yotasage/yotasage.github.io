# Link rehearsal: guide for the owner (the lab run, and the fault tests at home)

## What this tests and why

The Log hub's tab at the lab will send a busy log to a receiver on your PC at home. The rehearsal does that with a
made-up feed whose every byte the receiver checks, over the real protocol: encrypted, with resume after any outage.
It has run at home for hours over both public routes (docs/log-hub/notes-N3c.md and notes-N4.md) with nothing lost.
What it cannot show from home is the one thing that matters most: **two tabs hidden at the lab for days**, on the
lab's network, in a browser that may throttle or throw away hidden tabs. That is this run (P1 in
docs/log-hub/review-o11-opus.md §3.2). The protocol is frozen only after it.

- **Part 1, the lab run:** two tabs at the lab, one over your own Cloudflare name `reachtest.yotasage.com` and one
  over Tailscale Funnel, one sending over WebSocket and one over POST, hidden for 24 to 72 hours.
- **Part 2, the fault tests at home:** while the lab tabs run, you switch your PC's network off, put it to sleep and
  restart cloudflared, and the tabs must carry on without losing anything. Claude cannot do these: they cut its
  session. Do them sitting at the PC, **never over AnyDesk**.

Nothing is installed on the lab PC. The tokens never travel over the network: you type them.

## Before you leave home

All commands are in PowerShell. The kit is on the branch `log-hub`, in the worktree `E:\repos\yotasage-log-hub`.

1. **Keep this PC awake**: Settings, System, Power, Screen and sleep: sleep **Never** on mains power.
2. **The named route.** Open an **administrator** PowerShell and check the cloudflared service:
   `Get-Service cloudflared`
   If it says Stopped: `Start-Service cloudflared`. (It stopped on the night of 2026-12-18 at about 00:21,
   most likely at your update of it then: a clean stop, which the service's recovery does not restart, and stayed down
   until you started it at 06:10. Look into it only if it happens again.)
   Close the administrator window afterwards.
3. Open a normal terminal and go to the kit:
   `cd E:\repos\yotasage-log-hub\scripts\harness\log-hub\rehearsal`
4. **Check that Funnel is off** before you start:
   `& "C:\Program Files\Tailscale\tailscale.exe" funnel status`
   It must say `No serve config`. If it shows anything else, switch it off first (step 3 of "Stopping").
5. **Switch Funnel on** for port 8787:
   `& "C:\Program Files\Tailscale\tailscale.exe" funnel --bg 8787`
   It prints the public address, `https://<this PC>.<tailnet>.ts.net/`. Write down the name without `https://` and
   without the closing `/` (for example `holo.tail1fe6e6.ts.net`): it is called **the Funnel name** below. With the
   `/` left on, the receiver refuses every request that comes over Funnel (421).
6. **Start the receiver** (one line; put your Funnel name in both places):
   `node rx.mjs --public --port 8787 --dir data/lab --results results/lab --token-file secrets/lab.token --tokens 2 --header-log --hosts <Funnel name> --origins https://<Funnel name>`
   The first time it makes two tokens, `secrets\lab.token` and `secrets\lab.token.2.token`, and says so without
   showing them. It keeps at most 2 GB in `data\lab` (old parts are dropped as new ones arrive; every byte is checked
   as it comes in). Leave this window open: it prints a line a minute. Its times are UTC (one hour behind Norway in
   winter). Until the old reach-test tab at the lab is closed (step 1 at the lab), it also prints
   `preflight for /upload (counted)` a few times a minute: that is the old tab knocking, not the run.
7. **Check both routes** from your phone on mobile data, with Tailscale **off** on the phone (with it on, the phone
   takes the private tailnet path, not the public one):
   `https://reachtest.yotasage.com/ping` and `https://<Funnel name>/ping` must both show `ok`.
   If the first shows error 1033 or 530, cloudflared is not running (step 2).
8. **The tokens.** In a second terminal in the same folder:
   `Get-Content secrets\lab.token` and `Get-Content secrets\lab.token.2.token`
   Put both on your phone (a note is fine), each with its number. Each tab needs its own token: one token holds one
   session at a time.
9. Leave the PC on, both windows open, the lid open.

## At the lab

1. **First close the old reach-test tab** if it is still open on the lab PC (from the long reach run). It still sends
   to your PC a few times a minute (its `/upload`, `/ws` and `/results`, seen in the dry run on 2026-12-18); the
   receiver refuses them, but they show up as strangers and as `preflight` lines in the receiver's window.
2. In Edge, open a **new window** (Ctrl+N) and this address (put in your Funnel name):
   `https://reachtest.yotasage.com/feed?binding=ws&context=page&to2=<Funnel name>`
   This is **tab 1**: WebSocket over your Cloudflare name, with Funnel as its second address.
3. Type **token 1** in the Token field (it shows dots; dashes and lower case are fine), check that Binding says `ws`
   and Context `page`, and press **Start**. If a box above the form says `That is not a valid token`, a character is
   wrong: the field keeps what you typed, so correct it and press Start again.
4. Open a **second new window** (Ctrl+N) and this address:
   `https://<Funnel name>/feed?binding=post&context=page&to2=reachtest.yotasage.com`
   This is **tab 2**: POST over Funnel, with your Cloudflare name as its second address. Type **token 2**, press
   **Start**.
5. Type the tokens; do not put them in the address. (`#token=...` works but stays in the lab browser's history; a
   token in `?token=` reaches the server, and the page then refuses to start: make new tokens at home.)
6. **Check each tab** before you go on: the box under the buttons says `Running: ws in the page, 92.0 kB/s.` (or
   `post`), and in the table **Now** `state` says `running, connection open`, `durable (acknowledged)` grows every few
   seconds (about 5.5 MB a minute), `drops` is 0 and `Web Lock` says `held`. A box above the form shows anything
   refused.
7. **Hide both:** minimise both windows. Do not close them. Using other programs meanwhile is fine.
8. Write down: the time you started, Edge's version (`edge://version`), and whether the lab PC locks or sleeps when
   idle and after how long. If you are allowed to, set it not to sleep: a sleeping PC stops the run.
9. **Optional, after a day or more:** to have each binding on each route, bring both windows up, press **Stop and
   drain** in both and wait for `Ended (stopped)`. Start stays greyed out after a run, so in each window's address bar
   change `binding=ws` to `binding=post` (tab 1) or `binding=post` to `binding=ws` (tab 2) and press Enter: the page
   loads again with the new binding. Type the same token, press **Start**, and minimise the window again. At home
   each tab's new run goes into new files (`0003_...`, `0004_...`) in the same folder as its first.

Why `context=page`: the Log hub keeps its connection on the page, clocked by a worker (decision D33), so this is the
case that must work hidden.

## Checking from your phone

- `https://reachtest.yotasage.com/ping` and `https://<Funnel name>/ping` (Tailscale off on the phone) show whether
  each route is up at this moment.
- With AnyDesk to the home PC you can read the receiver's window: a line a minute with `durable ... B (+...)` growing,
  `corrupt 0`, `gap 0` and `conns 2`. `dup` is resent bytes the receiver skipped after an outage: normal. A line that
  says `CORRUPT` is not: leave everything running and tell Claude. Typing `summary` in that window prints the whole
  state as one line. Only look over AnyDesk: start nothing from Part 2 that way.
- The tabs themselves keep one record an hour; they show in the table **Records** when you bring a window up, and the
  same records arrive at home.

## Stopping

1. **At the lab:** bring each window up and press **Stop and drain**. Within a minute (seconds in the dry run) the box
   says `Ended (stopped). Durable 28.34 MB of 28.34 MB, 1 drops, 0 B sent twice, results file 540 B at the receiver.`
   The two durable numbers must be equal: everything acknowledged, the files closed at home. The last drop is the
   stop's own close (`1000`). Read the box, not the table **Now**, whose `made` counts on for a moment after the stop.
   If you like, press **Save results** too (`feed-<binding>-page-<tab>.json` in the lab PC's Downloads); the records
   are at home anyway.
2. **At home:** type `stop` and Enter in the receiver's window (Ctrl+C also works).
3. **Switch Funnel off** and check it:
   `& "C:\Program Files\Tailscale\tailscale.exe" funnel --https=443 off`
   `& "C:\Program Files\Tailscale\tailscale.exe" serve --https=443 off`
   `& "C:\Program Files\Tailscale\tailscale.exe" funnel status` must say `No serve config`.
   The second line may answer `failed to remove web serve: handler does not exist`: the first had already removed it,
   which is fine; only the third line's answer counts.
   Funnel set with `--bg` stays on across restarts, and anything that listens on port 8787 is then public.
4. Leave cloudflared running (it publishes `reachtest.yotasage.com` to port 8787 only; nothing else may use that port,
   decisions-2.md).
5. Ask Claude to read the lab run. The results are in the kit folder (git-ignored, never committed):
   - `results\lab\rx-<time>-p8787.jsonl`: the receiver's line a minute and its summary at the stop;
   - `results\lab\strangers-<time>-p8787.jsonl` and `headers-<time>-p8787.jsonl`: who else knocked, and which
     headers each route added;
   - `data\lab\<run>\0002_results-<binding>-page-<tab>.jsonl.000000.txt`: each tab's records, one an hour, sent
     over the link (one `<run>` folder per token; the feed itself is `0001_feed-...`, and a second run of the same
     tab, step 9 at the lab, adds `0003_` and `0004_`);
   - your notes, and `results\lab\faults.txt` from Part 2.
   `data\lab` may be deleted after Claude has read it.

## What counts as a pass

Judged for each tab on its own, from the records and the receiver's lines (P1's criteria):

- **Nothing lost, duplicated or corrupt** (the hard one): the receiver's `corrupt 0` and `gap 0` all through, and
  after Stop and drain every byte the tab made is acknowledged and the files are closed.
- **Every drop resumed within 10 s of the path coming back.** Expect drops: the reach run saw 9 to 12 lost WebSockets
  per tab a day, each replaced within seconds.
- **`ACK` stalls over 30 s while connected: fewer than one a day.**
- **Catch-up at least 3 times the feed rate** (92 kB/s, so 276 kB/s) after each outage, on each route.
- **Hidden:** the records' `hidden` column shows the tab hidden most of the time, the tab was not thrown away or
  reloaded by the browser, and its Web Lock was held.

Also read from it, for the decision on a second receiver address (D90): whether the two routes were ever down at the
same time.

## If something goes wrong

- **A page does not load at the lab:** try the other route's address; write down the error text. Error 1033 or 530
  on `reachtest.yotasage.com` means cloudflared is not running at home; no answer from the Funnel name means Funnel
  is off or Tailscale is down at home.
- **`drops` keeps growing with `(last: 4401 ...)` right after Start:** the token is a valid-looking one the receiver
  does not know (the other tab's, an old one, or the receiver was started with other token files). Start is greyed out
  once pressed, so reload the page (F5; the address keeps the options), type the right token and press Start.
- **The tab says "new consent needed"** (only after 10 minutes of nothing but refused keys): reload the page (F5),
  type the token again and press Start. Nothing already acknowledged is lost; the new run goes into new files at home.
- **The browser threw a tab away or reloaded it:** that is a finding. Write down when, then start it again with its
  token.
- **The receiver's window is gone** (closed, crashed, or the PC restarted): start the same command again (step 6 of
  "Before you leave home"). The tabs reconnect on their own and send what they missed. After a restart of the PC,
  check that cloudflared runs and that `funnel status` shows Funnel on for 8787.
- **A `CORRUPT` or `ALERT` line, or the tabs stop by themselves** (for example `Ended (loop guard: ...)`: the
  receiver refused the same bytes three times in a row, so the tab stopped rather than loop for days): leave
  everything as it is and tell Claude.
- **You forgot to switch Funnel off:** do step 3 of "Stopping" as soon as you can.

## Part 2: fault tests at home (P3)

Do these while the lab tabs run: they are the feed. Sit at the home PC, in an **administrator** PowerShell; never
over AnyDesk (the network tests cut it, and sleep ends it). Wait at least 10 minutes between tests, until the
receiver's lines show `conns 2` and growing bytes again.

1. Write each step's time into a file, so Claude can line the records up with what you did. Paste this once into the
   administrator window:
   `function Write-FaultMark($t) { Add-Content 'E:\repos\yotasage-log-hub\scripts\harness\log-hub\rehearsal\results\lab\faults.txt' "$((Get-Date).ToString('o')) $t" }`
   It lives only in that window: in a new administrator window, paste it again.
2. **Restart cloudflared under load** (tab 1 drops; it must resume, over the same route or over Funnel):
   `Write-FaultMark 'cloudflared restart'; Restart-Service cloudflared; Write-FaultMark 'cloudflared started'`
3. **Network off.** This PC has **two** connections to the router, `Ethernet` and `Wi-Fi`, both up with a default
   route (read on 2026-12-18): switching off only one leaves the other carrying everything, and nothing is cut. So each
   line switches both off. Check first with `Get-NetRoute -DestinationPrefix 0.0.0.0/0` that the names it lists are
   still just `Ethernet` and `Wi-Fi`; never switch off `Tailscale` or the `vEthernet` adapters. Each test is one
   line, so the network comes back even if you walk away:
   - 30 s: `Write-FaultMark 'adapter off 30 s'; Disable-NetAdapter -Name 'Ethernet','Wi-Fi' -Confirm:$false; Start-Sleep 30; Enable-NetAdapter -Name 'Ethernet','Wi-Fi' -Confirm:$false; Write-FaultMark 'adapter on'`
   - 5 minutes: the same with `'adapter off 5 min'` and `Start-Sleep 300`.
   - 30 minutes: the same with `'adapter off 30 min'` and `Start-Sleep 1800`.
   Both routes go down together here, so the tabs wait and retry; after 10 minutes down their retries slow down
   (16 s, then 32 s apart), so after the 30-minute test a resume within about 40 s is a pass.
4. **PC asleep.** `Write-FaultMark 'sleep 2 min'`, then Start, Power, **Sleep**. Wake it after 2 minutes with a key (or a short press of the power button),
   log in, and type `Write-FaultMark 'woke'` in the administrator window (it stays open). Then the same for
   20 minutes. Sleep must be allowed for this (step 1 of "Before you leave home" only stops it from sleeping by
   itself).

**Pass:** nothing lost, duplicated or corrupt; each tab resumes within 10 s of the path coming back (after 10 minutes
down, within one retry step), without a new token; neither tab gives up by itself. "The path coming back" is when
both `/ping` addresses answer again: the tunnels need a few seconds after the adapter or the PC is back, and Claude
reads that from the receiver's lines.

Afterwards close the administrator window and stop the lab run as above.
