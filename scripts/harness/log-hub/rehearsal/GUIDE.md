# Link rehearsal: guide for the owner (the lab run, and the fault tests at home)

## What this tests and why

The Log hub's tab at the lab will send a busy log to a receiver on your PC at home. The rehearsal does that with a
made-up feed whose every byte the receiver checks, over the real protocol: encrypted, with resume after any outage.
It has run at home for hours over both public routes (docs/log-hub/notes-N3c.md and notes-N4.md) with nothing lost.
What it cannot show from home is the one thing that matters most: **tabs hidden at the lab for weeks**, on the
lab's network, in browsers that may throttle or throw away hidden tabs. That is this run (P1 in
docs/log-hub/review-o11-opus.md §3.2). The protocol is frozen only after it.

- **Part 1, the lab run:** four tabs at the lab, set up once and left alone until you are back in January (nothing
  on the lab PC needs changing in between). Edge and Chrome each run one WebSocket tab and one POST tab, and each tab
  has one route as its first address and the other as its second:

  | Tab | Browser | Binding | First address | Second address | Full rate (lab PC's time) |
  |---|---|---|---|---|---|
  | 1 | Edge | ws | `reachtest.yotasage.com` | Funnel | 10:00 to 12:00 |
  | 2 | Edge | post | Funnel | `reachtest.yotasage.com` | 14:00 to 16:00 |
  | 3 | Chrome | ws | Funnel | `reachtest.yotasage.com` | 22:00 to 00:00 |
  | 4 | Chrome | post | `reachtest.yotasage.com` | Funnel | 02:00 to 04:00 |

  Each tab sends the full 92 kB/s (a 921,600-baud serial line flat out, the busiest log the hub must carry) for two
  hours a day, one tab at a time, and a trickle of one 128-byte line a minute the rest of the day (about what the
  old reach test sent). That is about **2.7 GB a day** in all, instead of 32 GB at the full rate all day. Two hours
  is enough: the throttling of hidden tabs starts within 5 to 15 minutes of hiding, and Cloudflare's own proxy
  restarts came every few hours in the reach run, so each window sees the tab hidden and throttled under load, most
  see a drop and a resume under load, and three weeks give about twenty windows a tab. The days of trickle test the
  rest: a quiet tab kept alive (and not thrown away) for weeks. The windows and rates are set in each tab's address
  and shown on its page, so they can be changed there before Start.
- **Part 2, the fault tests at home:** while the lab tabs run, you switch your PC's network off, put it to sleep and
  restart cloudflared, and the tabs must carry on without losing anything. Claude cannot do these: they cut its
  session. Do them sitting at the PC, **never over AnyDesk**.

Nothing is installed on the lab PC. The tokens never travel over the network: you type them.

## Before you leave home

All commands are in PowerShell. The kit is on the branch `log-hub`, in the worktree `E:\repos\yotasage-log-hub`.

1. **Keep this PC awake**: Settings, System, Power, Screen and sleep: sleep **Never** on mains power. And **pause
   Windows Update** for the longest it offers (Settings, Windows Update, Pause updates: up to 5 weeks): an update's
   restart would stop the receiver until someone starts it again.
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
   It prints the public address, `https://<this PC>.<tailnet>.ts.net/`. Write down the name (for example
   `holo.tail1fe6e6.ts.net`; the receiver also takes it with `https://` and the closing `/`): it is called **the
   Funnel name** below.
6. **Start the receiver** (one line; put your Funnel name in both places):
   `node rx.mjs --public --port 8787 --dir data/lab2 --results results/lab2 --token-file secrets/lab2.token --tokens 4 --cap 8e9 --header-log --hosts <Funnel name> --origins https://<Funnel name>`
   The first time it makes four tokens, `secrets\lab2.token`, `secrets\lab2.token.2.token`, `.3.token` and
   `.4.token`, and says so without showing them (new folders and tokens: the dry run's `lab` ones stay apart). Every
   byte is checked as it comes in, against the feed it must be, and the verdict is counted then; what is kept on disk
   is only for reading back afterwards. It keeps at most 8 GB in `data\lab2` (about three days of the run; older parts
   are dropped as new ones arrive, each tab's hourly records file is never dropped). Leave this window open: it prints a line a minute. Its times are UTC (one hour behind Norway in
   winter). Until the old reach-test tab at the lab is closed (step 1 at the lab), it also prints
   `preflight for /upload (counted)` a few times a minute: that is the old tab knocking, not the run.
7. **Check both routes** from your phone on mobile data, with Tailscale **off** on the phone (with it on, the phone
   takes the private tailnet path, not the public one):
   `https://reachtest.yotasage.com/ping` and `https://<Funnel name>/ping` must both show `ok`.
   If the first shows error 1033 or 530, cloudflared is not running (step 2).
8. **The tokens.** In a second terminal in the same folder:
   `Get-Content secrets\lab2.token`, `Get-Content secrets\lab2.token.2.token`, `Get-Content secrets\lab2.token.3.token`
   and `Get-Content secrets\lab2.token.4.token`
   Put all four on your phone (a note is fine), each with its number. Each tab needs its own token: one token holds
   one session at a time.
9. Leave the PC on, both terminal windows open, the lid open.

## At the lab

1. **First close the old reach-test tab** if it is still open on the lab PC (from the long reach run). It still sends
   to your PC a few times a minute (its `/upload`, `/ws` and `/results`, seen in the dry run on 2026-12-18); the
   receiver refuses them, but they show up as strangers and as `preflight` lines in the receiver's window.
2. Open each tab in a **new window of its own** (Ctrl+N), never as a second tab of a window: Edge throws hidden
   background tabs away, a minimised window of its own it keeps (D85). Put your Funnel name where it says. The four
   addresses (each one line):
   - **Tab 1, in Edge:**
     `https://reachtest.yotasage.com/feed?binding=ws&context=page&from=10:00&until=12:00&light=2&to2=<Funnel name>`
   - **Tab 2, in Edge:**
     `https://<Funnel name>/feed?binding=post&context=page&from=14:00&until=16:00&light=2&to2=reachtest.yotasage.com`
   - **Tab 3, in Chrome:**
     `https://<Funnel name>/feed?binding=ws&context=page&from=22:00&until=00:00&light=2&to2=reachtest.yotasage.com`
   - **Tab 4, in Chrome:**
     `https://reachtest.yotasage.com/feed?binding=post&context=page&from=02:00&until=04:00&light=2&to2=<Funnel name>`
3. In each: check the line above the buttons, for tab 1
   `Plan: 92.0 kB/s from 10:00 to 12:00 (this computer's time), 2 B/s otherwise (about 0.66 GB a day).`
   (the times as in its address), and that Binding and Context say what its address says. Then type **its token**
   (tab 1 token 1, and so on) in the Token field (it shows dots; dashes and lower case are fine) and press **Start**.
   If a box above the form says `That is not a valid token`, a character is wrong: the field keeps what you typed, so
   correct it and press Start again.
4. Type the tokens; do not put them in the address. (`#token=...` works but stays in the lab browser's history; a
   token in `?token=` reaches the server, and the page then refuses to start: make new tokens at home.)
5. **Check each tab** before you go on: the box under the buttons says
   `Running: ws in the page, 92.0 kB/s from 10:00 to 12:00 (this computer's time), 2 B/s otherwise (...).` (or
   `post`, with its times), and in the table **Now** `state` says `running, connection open`, `rate now` says
   `2 B/s` (or `92.0 kB/s` inside its window), `durable (acknowledged)` grows (a line, 128 B, about once a minute;
   inside the window about 5.5 MB a minute), `drops` is 0 and `Web Lock` says `held`. A box above the form shows
   anything refused. At home the receiver's lines show `conns 4`.
6. **Hide all four:** minimise the four windows. Do not close them. Using other programs meanwhile is fine.
7. Write down: the time you started, Edge's and Chrome's versions (`edge://version`, `chrome://version`), and whether
   the lab PC locks, sleeps or restarts for updates when idle, and after how long. If you are allowed to, set it not
   to sleep: a sleeping PC stops the run. If the lab PC's clock is not on Norwegian time, the windows fall at other
   hours: harmless, but write it down.

Nothing more is done at the lab until you are back: each tab tests both its routes (the second address is used
whenever the first is down), and the two bindings run side by side all the time, so nothing needs switching.

Why `context=page`: the Log hub keeps its connection on the page, clocked by a worker (decision D33), so this is the
case that must work hidden.

## Checking from your phone

- `https://reachtest.yotasage.com/ping` and `https://<Funnel name>/ping` (Tailscale off on the phone) show whether
  each route is up at this moment.
- With AnyDesk to the home PC you can read the receiver's window: a line a minute with `durable ... B (+...)` growing
  (by a few hundred bytes a minute outside the windows, by about 5.5 MB a minute inside one), `corrupt 0`, `gap 0` and
  `conns 4`. `dup` is resent bytes the receiver skipped after an outage: normal. A line that
  says `CORRUPT` is not: leave everything running and tell Claude. Typing `summary` in that window prints the whole
  state as one line. Only look over AnyDesk: start nothing from Part 2 that way.
- The tabs themselves keep one record an hour; they show in the table **Records** when you bring a window up, and the
  same records arrive at home.

## Stopping

1. **At the lab:** bring each of the four windows up and press **Stop and drain**. Within a minute (seconds in the dry run) the box
   says `Ended (stopped). Durable 28.34 MB of 28.34 MB, 1 drops, 0 B sent twice, results file 540 B at the receiver.`
   (A tab stopped outside its window shows small numbers.) The two durable numbers must be equal: everything
   acknowledged, the files closed at home. The last drop is the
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
   - `results\lab2\rx-<time>-p8787.jsonl`: the receiver's line a minute and its summary at the stop;
   - `results\lab2\strangers-<time>-p8787.jsonl` and `headers-<time>-p8787.jsonl`: who else knocked, and which
     headers each route added;
   - `data\lab2\<run>\0002_results-<binding>-page-<tab>.jsonl.000000.txt`: each tab's records, one an hour, sent
     over the link (one `<run>` folder per token; the feed itself is `0001_feed-...`, of which the last 8 GB are
     kept; a tab started again adds `0003_` and `0004_`);
   - your notes, and `results\lab2\faults.txt` from Part 2.
   `data\lab2` may be deleted after Claude has read it.

## What counts as a pass

Judged for each tab on its own, from the records and the receiver's lines (P1's criteria):

- **Nothing lost, duplicated or corrupt** (the hard one): the receiver's `corrupt 0` and `gap 0` all through, and
  after Stop and drain every byte the tab made is acknowledged and the files are closed.
- **Every drop resumed within 10 s of the path coming back.** (The tab counts a resume when its first `ACK` comes
  back, so outside the windows a resume can read up to a minute longer, while it waits for its next line; Claude
  reads those from the receiver's connection times.) Expect drops: the reach run saw 9 to 12 lost WebSockets
  per tab a day, each replaced within seconds.
- **`ACK` stalls over 30 s while connected: fewer than one a day.** (A stall is unacknowledged data waiting; outside
  the windows the gaps between `ACK`s are the trickle's own minute between lines, so the records' `ACK interval`
  columns are read from the hours inside the windows only.)
- **Catch-up at least 3 times the feed rate** (92 kB/s, so 276 kB/s) after each outage inside a window, on each
  route (outside the windows there is hardly anything to catch up).
- **Hidden:** the records' `hidden` column shows the tab hidden most of the time, the tab was not thrown away or
  reloaded by the browser, and its Web Lock was held.

Also read from it, for the decision on a second receiver address (D90): whether the two routes were ever down at the
same time.

## If something goes wrong

- **A page does not load at the lab:** try the other route's address; write down the error text. Error 1033 or 530
  on `reachtest.yotasage.com` means cloudflared is not running at home; no answer from the Funnel name means Funnel
  is off or Tailscale is down at home.
- **`drops` keeps growing with `(last: 4401 ...)` right after Start:** the token is a valid-looking one the receiver
  does not know (the other tab's, an old one, or the receiver was started with other token files). Press **Stop and
  drain**, wait for `Ended (...)` (up to a minute), type the right token and press Start again.
- **The tab says "new consent needed"** (only after 10 minutes of nothing but refused keys): type the token again and press Start. Nothing already acknowledged is lost; the new run goes into new files at home.
- **The browser threw a tab away or reloaded it, or the lab PC restarted:** that is a finding, and that tab's run
  ends there (the page says so when it is shown again). At home it shows as a tab that stopped sending: the receiver's
  `conns` falls and that tab's records stop. The other tabs carry on; there is nothing to do until you are back at
  the lab, where you note when it happened and may start it again with its token.
- **The receiver's window is gone** (closed, crashed, or the PC restarted): start the same command again (step 6 of
  "Before you leave home"). The tabs reconnect on their own and send what they missed. After a restart of the PC,
  check that cloudflared runs and that `funnel status` shows Funnel on for 8787.
- **A `CORRUPT` or `ALERT` line, or the tabs stop by themselves** (for example `Ended (loop guard: ...)`: the
  receiver refused the same bytes three times in a row, so the tab stopped rather than loop for days): leave
  everything as it is and tell Claude.
- **You forgot to switch Funnel off:** do step 3 of "Stopping" as soon as you can.

## Part 2: fault tests at home (P3)

Do these while the lab tabs run: they are the feed. Do them **inside a window** (10:00 to 12:00 or 14:00 to 16:00,
the Edge tabs' hours), so one tab is under full load and the other three trickle: both kinds of resume in one test.
Sit at the home PC, in an **administrator** PowerShell; never over AnyDesk (the network tests cut it, and sleep ends
it). Wait at least 10 minutes between tests, until the receiver's lines show `conns 4` and growing bytes again.

1. Write each step's time into a file, so Claude can line the records up with what you did. Paste this once into the
   administrator window:
   `function Write-FaultMark($t) { Add-Content 'E:\repos\yotasage-log-hub\scripts\harness\log-hub\rehearsal\results\lab2\faults.txt' "$((Get-Date).ToString('o')) $t" }`
   It lives only in that window: in a new administrator window, paste it again.
2. **Restart cloudflared under load** (tabs 1 and 4, and any tab that had switched to it, drop; they must resume,
   over the same route or over Funnel):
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
down, within one retry step), without a new token; no tab gives up by itself. "The path coming back" is when
both `/ping` addresses answer again: the tunnels need a few seconds after the adapter or the PC is back, and Claude
reads that from the receiver's lines.

Afterwards close the administrator window and stop the lab run as above.
