# Reach test: guide for the owner

## What this tests and why

The planned Log hub needs a lab PC's browser to reach a program on your own PC through a Cloudflare tunnel.
This test checks that before any Log hub code exists.
It shows whether the lab network and browser can reach the tunnel, and how normal requests and WebSockets behave.
It also shows what happens in a minimised or hidden tab: to a WebSocket, to small uploads, and to the tab itself.
The Log hub plans to hold a "Web Lock" so the browser does not freeze its tab. Two tabs, one with the lock and one
without, show whether that lock matters.
Nothing is installed on the lab PC.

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
This part was written from Cloudflare's documentation and its menu names may differ.

1. In the Cloudflare dashboard open Zero Trust, Networks, Tunnels.
2. Pick your tunnel (or create one and install its connector on this PC).
   A `cloudflared` service is already running on this PC, so your existing tunnel's connector is probably here
   already; check that the tunnel shows as healthy in the dashboard.
3. Open Public hostname and add one: subdomain `reachtest`, your domain, service `http://localhost:8787`.
4. The tunnel's connector must be running on this PC for the address to work.
5. Afterwards, **remove the hostname** again.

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
- Nothing on the PC is shared except what the page sends.
- Stop it when you are done.
