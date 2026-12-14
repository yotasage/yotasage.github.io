# Reach test: guide for the owner

## What this tests and why

The planned Log hub needs a lab PC's browser to reach a program on your own PC through a Cloudflare tunnel.
This test checks that before any Log hub code exists.
It shows whether the lab network and browser can reach the tunnel, and how normal requests and WebSockets behave.
It also shows what happens in a minimised or hidden tab: to a WebSocket, to small uploads, and to the tab itself.
The Log hub plans to hold a "Web Lock" so the browser does not freeze its tab. Two tabs, one with the lock and one
without, show whether that lock matters.
Nothing is installed on the lab PC.

There are two ways to run it:

- **Live session** (the next section): you are at the lab and see this PC over AnyDesk, with Claude at this PC
  starting, watching and stopping things. Every route is tested at once.
- **On your own** ("Before you leave home" and on): one quick tunnel, started before you leave.

## Live session: you at the lab, Claude at this PC

### The routes we want to test

Each route is another way from the lab's browser to the same test server on this PC. A lab network may let one
through and block another, so the answer for each is a finding.

| Route | What it tells | Set up | Afterwards |
| --- | --- | --- | --- |
| **Cloudflare quick tunnel** (`https://...trycloudflare.com`) | The easiest route: no account, a new address each time | Nothing: the session starts it | Stops with the session |
| **Your own hostname** on a named Cloudflare tunnel (`https://reachtest.yotasage.com`) | Whether a name of your own gets through where `trycloudflare.com` might be blocked, and the fixed address the Log hub would use | "Your own Cloudflare hostname" below, once, in the dashboard | Delete the route |
| **Tailscale Funnel** (`https://<this PC>.<tailnet>.ts.net`) | A second company's route, for a lab that blocks Cloudflare tunnels | Say yes when Claude asks; the first time, Tailscale shows a link to allow Funnel for your tailnet | The session switches it off |
| **Cross-origin** (the page from one address, the receiver at another) | The real case: the Log hub's page comes from `yotasage.github.io` and connects to the receiver elsewhere, which adds a permission request (CORS preflight) before each kind of POST | Nothing: the page does it with any two routes above | Nothing |

On every route the page tests both ways of sending: a **WebSocket** and one **HTTPS POST** per chunk. Which of them
works, and how fast, decides how the Log hub will send (open question O11).

Not tested today:

- **Tailscale on the lab PC**, and a receiver on the **same network**: both need something installed or plugged in
  at the lab. Earlier measurements show that the browser then always asks for a permission first.
- **A port opened in your router** with your own domain: needs router changes. `--named` tests it later.

### Getting ready

1. **AnyDesk on this PC.** Its service is set to start with Windows but was stopped on 2026-12-14. Open AnyDesk, or
   start the service in an administrator PowerShell: `Start-Service AnyDesk`. Write down this PC's AnyDesk address
   and make sure unattended access has a password. AnyDesk only lets you see this PC and talk to Claude; the test
   itself runs in the lab PC's own browser.
2. **Keep this PC awake**: Settings, System, Power, Screen and sleep: sleep **Never** on mains power.
3. **Your own hostname**, if you want that route: do "Your own Cloudflare hostname" below.
4. Ask Claude to start the reach session, or start it yourself in `E:\repos\yotasage.github.io`:
   `node scripts/harness/log-hub/reach/live.mjs --named reachtest.yotasage.com --funnel`
   Leave out `--named ...` or `--funnel` for a route you do not want. It starts the server and the routes, checks
   each route from this PC, and prints the **token** and the addresses.

### At the lab

1. Connect to this PC with AnyDesk and read the token and the addresses in the terminal (or ask Claude).
2. In the lab PC's **own** Edge, open the first address. If it does not load, try the next one and write down which
   failed and the error text.
3. Type the token and press **Run quick tests on every route**. It takes a minute or two. The table **Routes
   compared** gets a row per address: the first from the page's own address, the others cross-origin.
4. Do the same in Chrome and Firefox if they are installed.
5. For the long test, open the cross-origin address the session printed (it ends in `?to=https://...`) in two tabs
   and follow steps 7 to 13 of "At the lab" below.
6. Tell Claude what you see as you go. Claude reads the server's side with
   `node scripts/harness/log-hub/reach/live.mjs status` and can restart a route while you wait.

### Afterwards

1. Stop the session: Ctrl+C in its terminal, or `node scripts/harness/log-hub/reach/live.mjs stop`. It prints the
   summary, stops the quick tunnel and switches Funnel off.
2. Delete the route in the Cloudflare dashboard.
3. Stop AnyDesk again if you do not want it running.

## Before you leave home

1. Open a terminal in `E:\repos\yotasage.github.io`.
2. Start the server:
   `node scripts/harness/log-hub/reach/server.mjs`
   It prints a local address, a **test token** (like `K7QM3-XTA9B-...`) and the tunnel command.
   If the port is busy, add another port number at the end, for example `... server.mjs 8788`.
3. Open a second terminal and start the quick tunnel (use the port the server printed):
   `"C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:8787`
4. Wait for a line with `https://something-something.trycloudflare.com`. Copy that address.
5. Send the address **and** the token to your phone (a note is fine). A new address and token appear every time you restart.
6. Open the address on your own PC once. You should see the dark "Log hub reach test" page. If you do, the tunnel works.
7. Keep the PC awake and online while you are away:
   Settings, System, Power, Screen and sleep: set sleep to **Never**, while on mains power.
8. Leave both terminals open. Do not close the lids.

The PC that runs the server can also be a laptop you take along.
It only needs to stay awake and online on any network, because the tunnel connects outward.

## Optional: your own Cloudflare hostname

Only if you have a domain on Cloudflare. A named tunnel gives a fixed address.
The menu names are those of Cloudflare's documentation in late 2026 ("Create a tunnel (dashboard)", "Published
applications"); older pages call the same thing Zero Trust, Networks, Tunnels, Public hostname.

1. In the Cloudflare dashboard open Networking, Tunnels.
2. Pick your tunnel. A `cloudflared` service is already running on this PC, so the tunnel's connector is here
   already; check that the tunnel shows as healthy.
3. Open the Routes tab, press Add route and choose Published application.
4. Fill in: Subdomain `reachtest`, Domain `yotasage.com`, no path, Service URL `http://localhost:8787` (the
   protocol is part of the URL). Save with Add route.
5. Put no Cloudflare Access policy in front of it: the test page must load without a login.
6. Afterwards, **delete the route** again, and look in DNS, Records whether the `reachtest` record is gone too.

## At the lab

1. Open the address in Edge. Later also try Chrome and Firefox if they are installed.
2. You should see the dark page with a token field and buttons. Nothing happens until you type the token.
3. Type the token (dashes and lower case are fine). If it says the token looks mistyped, type it again.
4. Press **Run quick tests**. It takes under a minute. Every row ends in OK, note or FAIL.
5. Write down anything that fails: the exact error text. A phone photo is fine.
6. Open the same address in a second tab. Two separate windows are fine too.
7. In the first tab leave **Hold a Web Lock (as the Log hub will)** ticked. In the second tab untick it.
8. Type the token in both tabs and press **Start long test** in both.
9. Check each tab before you go on. Under "Long test" the first says "Web Lock: held since ...", the second
   "Web Lock: not asked for". After a few seconds the line "POSTs from the worker" says "1 sent, 0 failed" in both.
10. Minimise the browser for at least 20 minutes (with two windows, minimise both). Do not close it.
    Using other programs meanwhile is fine.
11. Come back and read the list **What counts as a pass** in each tab. Every line says PASS, FAIL, "not yet" or
    info, and the line under the list gives the tab's overall result.
    "Not yet" means the times are not reached: that line says how much is missing. Minimise again and wait.
    If a tab says the browser threw it away, its test is gone. Write down which tab it was; that is a finding too.
12. Press **Send results to my PC** in BOTH tabs. If that fails, press **Download results** and keep the file.
13. Optional: leave the long test running while you work, and press **Send results to my PC** in both tabs again
    before you leave. A longer run tells more.

Also write down (or type into the notes box on the page):

- The browser names and versions.
- Whether the PC locks or sleeps when idle, and after how long.
- Whether you can pin a tab.

## What counts as a pass

The page shows this list before the test starts, so the result cannot bend it. It is judged for each tab on its own.

1. **Both connections are still open** after at least 20 minutes of test, with at least 15 of them hidden.
   A fail means a hidden tab loses its connection: the Log hub would have to reconnect and send again, every time.
2. **No silence over 60 s on either connection.** The server asks every 20 s and counts the answers (Pongs).
   The server judges this; the page shows the server's numbers and the server prints the final word when it stops.
   A fail means a connection can look open and still be dead: the Log hub would need its own heartbeat and timeout.
3. **The worker's 1 s timer never paused for 5 s or more.**
   A fail means the browser pauses the background worker of a hidden tab: logs would arrive late or in bursts.
4. **The page's own timer: information only, never a fail.**
   Browsers slow this timer in a hidden tab on purpose. That is why the Log hub will do its work in a worker.
5. **Every POST sent while the tab was hidden succeeded.** The worker sends one small upload a minute.
   A fail means plain uploads, the fallback when a WebSocket cannot be used, do not work from a hidden tab.
6. **No freeze while the Web Lock was held.**
   A fail means the lock does not stop the browser from freezing the tab: the Log hub needs another way to stay awake.
   In the tab without the lock a freeze is information only. A freeze there, and none in the tab with the lock,
   means the lock works and matters. No freeze in either tab means this run says nothing about the lock yet.

A FAIL in the tab without the lock next to a PASS in the tab with the lock is a good result: the lock does its job.

## If the page does not open

1. Write down the error text and which browser you used.
2. Try `https://yotasage.github.io`.
   - If that opens but the tunnel address does not, the tunnel is probably blocked by the lab network.
   - If neither opens, the lab PC has no internet.
3. Check at home that both terminals are still running.

## Back home

1. Press Ctrl+C in both terminals. The server then prints a summary: one line per connection and one per tab,
   each with PASS or FAIL for the 60 s rule. The same lines are in its log file.
2. If you added a Cloudflare hostname, remove it.
3. Tell Claude: "the reach test results are in scripts/harness/log-hub/reach/results".

## Safety

- The server listens on this PC only (`127.0.0.1`).
- The tunnel makes it reachable from the internet while it runs.
- The token keeps strangers out of everything except the test page and a time check.
- A page at any address may call the server (that is what the cross-origin test needs), but without the token it
  gets nothing more than a stranger does.
- Nothing on the PC is shared except what the page sends.
- Stop it when you are done.
