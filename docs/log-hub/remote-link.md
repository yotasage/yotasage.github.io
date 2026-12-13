# Remote link: first draft

> **Superseded in part (2026-12-11).** This draft was written before the owner chose the Log hub ([plan.md](plan.md)).
> Where they differ, the plan's decisions win: the remote link lives only in the Log hub (D1); the serial monitor and
> the bench feed it tab to tab and never connect out (D3, D5); push only, pull in the backlog (D54); no WebDAV or plain HTTPS
> upload now (D15, BL501); end-to-end encryption (D16); the guide lists the tunnels without recommending one (D17);
> the receiver in Rust and Python, under MIT OR Apache-2.0 (D6, D24–D28); peer mode was cut
> (D62). The link's messages, token and handshake are now in [protocol.md](protocol.md) (D75), which replaces this
> draft's protocol section. The sections "Serial monitor" and "Lab bench" below are kept for the record.

The owner's case (2026-12-11): tests and logging run in a lab on shared computers where nothing can be installed and
nobody signs in to their own account (anyone can use the lab). The tool runs there in a browser tab; the logs should
reach a computer of the owner's own while the test runs. The owner wants the same for the lab bench tool. Every
connection follows [policy.md](../connections/policy.md) (C1–C11): this file only says how the link works.

| | |
|---|---|
| Status | Design, not scheduled. Open questions Q1–Q6 below. Backlog BL635 (serial monitor), BL500 (shared link module and enforcement) |
| Tools | Serial monitor first (its loggers and journals are built); the lab bench uses the same module once it has loggers |
| Ruled out by the owner | Remote desktop. Synced folders (OneDrive, network drives) need a sign-in on the lab machine |

## The one fact that shapes it

A browser tab cannot accept connections, so the computer at home cannot reach into the lab's tab. **The tab always
connects out**, to an address the visitor types. After that, either side may drive the exchange. The data the tab
shares comes from what the tool already keeps in the browser (the serial monitor's journals in OPFS), so a lost
connection loses nothing: the next connection carries on from where the receiver's copy ends.

**The home computer does not need to be online all the time** in any mode. The receiver tells the tab, when it
connects, how many bytes of each file it already has; the tab sends the rest. While the receiver is offline, the tab
retries with a growing pause (up to a few minutes) and the data waits in the browser's storage. What must hold: the
tab stays open, the browser's storage has room, and the receiver is reachable when it should catch up.

## Modes

| Mode | Who drives | Receiver | Needs |
| --- | --- | --- | --- |
| **Pull** | The receiver asks: list files, read a file from byte N, tail live | A small program on the visitor's computer | An `https`/`wss` address with a real certificate (below) |
| **Push** | The tab sends new data as it arrives (or every N seconds); the receiver acknowledges up to a byte | Same program; or any HTTPS endpoint that takes `PUT`/`POST` (Q4) | Same |
| **Peer (WebRTC)** | Either, over a data channel straight between the two browsers | A tab of the same tool on the visitor's own computer or phone: **nothing to install** on either side | A way to exchange the connection offer and answer, and a network that lets the two peers reach each other (below) |

Pull and push share one protocol over one WebSocket; the only difference is whether the tab waits for `read`
requests or sends on its own. Push is the default for logging (fewer round trips, works when the receiver only
listens), pull for looking around and fetching older files on demand.

## Protocol (pull and push)

**Unsafe, replaced (research 2026-12-11, plan R1–R2, D32):** the first message after the WebSocket opens carries the token (never the URL). Then a closed list of messages;
anything else ends the link (policy C4).

- Tab → receiver: `hello` (tool, protocol version, link id, the files in scope with name, format, size and whether
  still growing); `chunk` (file, offset, bytes as a binary frame); `event` (file added by rotation, file closed,
  logger stopped, link ending); `pong`.
- Receiver → tab: `have` (bytes it already holds per file: the tab starts from there); `read` (file, from, max bytes;
  pull only, inside the scope); `ack` (file, up to byte; push); `ping`.
- Limits: at most one `read` in flight per file, a maximum chunk size (e.g. 256 kB), a maximum rate the visitor sees
  in the dialog. The receiver writes each file under a folder per link id and never trusts names for paths.

The receiver program is a small open script the visitor runs: Python with the standard library only, or Node with no
packages (Q2; ideally the same program as the bench's local helper, with the remote receiver as one of its parts).
It listens on `127.0.0.1` only; the outside address comes from a tunnel the visitor runs on that computer.

## Reaching the receiver from the lab

The site is `https:`, so the browser only allows `wss:`/`https:` to anything but the lab machine itself, and the
certificate must be one the lab browser already trusts (a self-signed one cannot be installed there).

- **A tunnel on the home computer** (installed by the visitor on their own machine): Cloudflare Tunnel or Tailscale
  Funnel give a public `https:` name that forwards to `127.0.0.1`. The dialog names the host, so the visitor sees
  where the data goes; with Cloudflare Tunnel, Cloudflare's servers see the traffic decrypted, with Tailscale Funnel
  TLS ends on the home computer (to confirm, Q3).
- **An own domain** with a Let's Encrypt certificate and a forwarded port, for those who have one.
- **The same network**: if the receiver sits on the lab's network, Chrome and Edge ask once for Local Network Access;
  it still needs a trusted certificate.
- The lab's firewall must allow outgoing `443`; universities usually do.

## Peer mode (WebRTC)

No program and no server of the visitor's are needed for the data, but two things are:

- **Exchanging offer and answer** (signalling): both directions, a few hundred characters each. Options: copy and
  paste through anything the visitor has at hand; a QR code on the lab screen read by the visitor's phone, which
  then needs a way back (a lab webcam, or typing); or the receiver program of pull/push used only as the signalling
  channel. None is good for unattended logging (Q5).
- **Finding a path:** browsers hide their local addresses, so across networks the peers need a STUN server, and a
  university firewall that blocks UDP needs a TURN relay, which is a server again. A public STUN server is a third
  party and must be named in the dialog (policy C3, C8).

Peer mode is therefore offered for those who want it, after pull and push, and is not the recommended route from a
lab network.

## Serial monitor

- The scope is chosen per logger in the link dialog (default: the loggers running now); the shared files are their
  journals and rotated parts. The terminal's scrollback, captures, settings and sessions are never shared.
- The link panel sits with the loggers; the banner (policy C5) is above the studio layout. Words in
  `lib/ui/i18n/serial*.ts`, English and Norwegian.
- The serial monitor's macros, repeats, triggers and Python devices can never start, stop or change a link
  (policy C2); the remote end can never send to a port (C4).

## Lab bench

- **Sharing readings out** (logs, the latest readings, screen pictures) fits this design unchanged: the bench's logs
  become files in scope like the serial monitor's.
- **Controlling instruments from afar** is a different thing: policy C4 forbids the other end to send anything to a
  device. If the owner wants it, it needs its own decision and stricter rules (Q6): a second, separate consent in the
  dialog per instrument; the page's own output limits (bench ground rules) checked for every remote command exactly as
  for a local one; outputs never turned on from afar unless the dialog allowed it; losing the link never changes an
  output; and Stop on the lab machine ends remote control at once.
- The bench's local helper (`127.0.0.1`, bench D2/D5) and the remote receiver could be one program (Q2).

## Open questions

- **Q1** The module's name and where its words live (`lib/link/`, `components/Link/`?).
- **Q2** The receiver's language (Python standard library or Node with no packages), and whether it is the same
  program as the bench's local helper.
- **Q3** Which tunnel to recommend in `howto.md`, after measuring both from a network like the lab's.
- **Q4** Push to a plain HTTPS endpoint (`PUT` per chunk, for example a WebDAV folder) besides the WebSocket.
- **Q5** Peer mode's signalling: which option(s) to offer, and whether a public STUN server may be offered (named in
  the dialog) or only one the visitor runs.
- **Q6** For the bench: sharing readings only, or remote control too.

## Steps (when scheduled)

1. Enforcement E1 and E3 of [policy.md](../connections/policy.md) with a test receiver, before any link exists.
2. The link module: dialog, banner, protocol, push and pull, reconnect and resume; the receiver program.
3. The serial monitor's link panel, words, `howto.md`, status note.
4. E2 (the Content Security Policy on every page) and E4 (audit of the Python playground and the bench helper).
5. Peer mode.
6. The lab bench, when its loggers exist.
