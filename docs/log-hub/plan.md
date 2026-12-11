# Log hub: plan (index)

**Log hub** (`/log-hub/main`) is a dedicated logging tool that other tools of the site feed, and the **only** tool
that may send logs to a computer outside the visitor's own. Owner's direction 2026-12-11, from a discussion about
logging on shared lab computers that allow no installs and no own sign-in.

**Status: planning only.** Decisions D1–D29 answered by the owner on 2026-12-11. **No work beyond docs starts until
the owner says so** (D29); code will be on the branch `log-hub`.

| File | What it holds |
| --- | --- |
| [plan.md](plan.md) | This index: goal, decisions, open questions, steps |
| [remote-link.md](remote-link.md) | First draft of the remote link: push, pull and peer modes, protocol, reaching the receiver (written before the Log hub was chosen; where it differs, the decisions here win) |
| [../connections/policy.md](../connections/policy.md) | The site's rules for any connection beyond the site (C1–C10) and their enforcement (E1–E4) |
| [research-browser.md](research-browser.md) | Research 2026-12-11: tab to tab (BroadcastChannel, SharedWorker), background tabs and discards, CSP and workers, notifications, Local Network Access, WebRTC without STUN, storage on a shared PC, Web Crypto; measurements M1–M16 for step 1 |
| [research-network.md](research-network.md) | Research 2026-12-11: Cloudflare Tunnel, Tailscale Funnel, own domain, the Python and Rust receivers, signing and trust, protocol details, comparable local helpers; checks for later |
| [research-engine.md](research-engine.md) | Research 2026-12-11: the serial monitor's logging engine mapped, the seam, steps L0–L7 for the move, storage compatibility, the tests that guard it |

## Goal

- Log from the site's tools (first the serial monitor and the lab bench) into one place, on one time axis.
- Send those logs to a receiver on a computer of the visitor's own, from a machine where nothing can be installed,
  only with explicit consent at that machine and visibly while it runs.
- Keep every other tool unable to connect beyond the site.

## Decisions

All by the owner, 2026-12-11. Where the owner picked one of several options, the options are in the session's record
of this plan (questions 1–23); the chosen one is stated here.

### The tool

| # | Decision |
| --- | --- |
| D1 | **A dedicated tool, the Log hub**, the only tool allowed to send data to a remote receiver. Neither the serial monitor nor the bench ever connects to one. |
| D2 | **Built on the serial monitor's logging engine, moved into shared code** (journals in OPFS, rotation, formats, disk copy, recovery). The serial monitor keeps its own loggers on the shared engine; nothing it does today is lost (BL635). |
| D3 | **Tools feed the Log hub tab to tab** on the same site; no connection leaves the machine. Data flows one way: a tool sends readings or lines and never takes a request that changes anything (only D48's read-only requests), and the Log hub never passes anything back. The Log hub accepts only sources the visitor switched on in it. |
| D4 | **The bench logs by itself too**, on the shared engine, so a visitor who does not go remote needs one tab. Feeding the Log hub is optional. |
| D5 | **The bench never connects beyond its instruments and its local helper.** Had it ever been allowed to reach a remote end, it would only send, never receive. |
| D9 | **Name and route:** "Log hub", `/log-hub/main`. |
| D10 | **Tab to tab by `BroadcastChannel`**, the engine running in the Log hub's own worker. Each source keeps a short buffer, and the Log hub asks for what it missed after its tab was closed. Measured first against a `SharedWorker` (background tabs, Edge sleeping tabs, discarded tabs) before it is built. |
| D11 | **What the Log hub shows:** the logging, plus a simple live view per source (latest values, line rate, file sizes, link state). |
| D12 | **What is shared remotely:** each source's own files, as they are. |
| D13 | **One engine and one logger editor** shared by the serial monitor, the bench and the Log hub, so the three never drift apart. |

### The remote link

| # | Decision |
| --- | --- |
| D14 | **Push and pull** over one `wss:` protocol that resumes from the receiver's byte counts. **Rule:** no message from the receiver changes anything on the lab side except which byte to send next; anything unknown or too large ends the link. (Pull adds one kind of message to check; it reads only what is in scope, which push would send anyway.) |
| D15 | **Only the receiver program receives.** No upload to a plain WebDAV or HTTPS endpoint now (BL501 records its risks for later). |
| D16 | **End-to-end encryption on top of TLS:** every chunk is encrypted with a key derived from the session token (Web Crypto, AES-GCM), so a tunnel that ends TLS at its own servers (Cloudflare Tunnel) cannot read the data. |
| D17 | **Reaching the receiver:** the visitor guide describes Cloudflare Tunnel, Tailscale Funnel and an own domain with a Let's Encrypt certificate and a forwarded port, and says plainly that being listed is not a recommendation. |

### Consent and visibility (the policy's rules, approved)

| # | Decision |
| --- | --- |
| D18 | **Fresh consent every page load.** A link never resumes by itself after a reload or crash; logging goes on locally and catches up after the next click. |
| D19 | **A link has an end** the visitor picks in the dialog; by default, when the shared loggers stop. |
| D20 | **A new token per link session**, made by the receiver program and typed or pasted at the lab machine; never stored, never in a URL. |
| D21 | **The receiver's address** is remembered on the lab browser only if the visitor ticks a box. |
| D22 | **Visible while on:** a banner that cannot be hidden, a marker at the start of the tab title, a changed tab icon, and system notifications when the link starts and ends. Permission is asked only on the click that starts a link. Without it (refused, blocked or unsupported) the link works the same with banner, title and icon, and the banner says in one line that notifications are off and where to turn them on. |
| D23 | **Enforcement E1 and E2 both** ([policy](../connections/policy.md)): one link module and a build check banning connections elsewhere; a Content Security Policy on every page, the Log hub's allowing `wss:`. The Python playground (`/python/`) keeps its own policy from its service worker and is left out of E2, so its network modes work as today; E4 audits it against C1–C10 and brings any change to the owner. |

### The helper program

| # | Decision |
| --- | --- |
| D6 | **The receiver comes in Rust and in Python**; the visitor uses whichever they are comfortable with. Both speak the same protocol. |
| D7 | **A site-wide helper program, grown along the way**; the bench's local helper and the Log hub's receiver are parts of it. |
| D24 | **Every part in both languages**, with one shared test suite both must pass. Order: the receiver in both, then the bench parts. |
| D25 | **Builds:** one full Rust build, and one Python script per part. Rust users who want fewer parts build their own with cargo features (`cargo build --features …`), as the guide explains. |
| D26 | **Unsigned to start:** open source, built publicly by GitHub Actions with build attestations, checksums on the site, and the guide explains the Windows SmartScreen and macOS Gatekeeper warnings. |
| D27 | **The code lives in this repo under `helper/`**, with a release workflow. |
| D28 | **Licence MIT OR Apache-2.0** (dual, the Rust norm), in its own licence files in `helper/`; the site stays AGPL-3.0-or-later. Chosen so the helper is easy to allow on lab and company computers; the owner may change it later (see below). |

### Peer mode (WebRTC)

| # | Decision |
| --- | --- |
| D8 | **Peer mode with codes swapped by hand**, for any visitor who wants it; low priority. Every dropped connection needs a new swap. |
| D30 | **No STUN server** for now: peer mode works only when both machines are on one network that lets them see each other. |
| D31 | **The codes:** a text code to copy, plus save to a file and open from a file (for a USB stick). |

### Work

| # | Decision |
| --- | --- |
| D29 | **The plan docs go to `main`** when the owner says so; code on the branch `log-hub`. **No work beyond docs starts until the owner says so.** |

## Changing the helper's licence later (D28)

While all of the helper's code is the owner's own, the owner can release later versions under another licence at any
time; versions already released stay under MIT/Apache-2.0 for those who have them. Moving to a stricter licence
(MPL-2.0, GPL-3.0, AGPL) stays possible even with outside contributions, since MIT/Apache code may be included in a
copyleft program. Moving the other way, from a copyleft licence to a permissive one, would need every contributor's
consent. Starting permissive keeps the most room. A dependency added later must fit the helper's licence (the
licence check in CLAUDE.md applies to the helper too).

## After the research (2026-12-11): proposals R1–R18

Desk research only (no measurement, no code); details and sources in the three research files. **The owner accepted
every proposal on 2026-12-11** (R1–R18, with the choices recorded in D32–D50 below); where a proposal offered options,
the decision says which. No question is open.

### Security (the draft had faults)

- **R1. The token is never sent** (D16, D20, C7, C8). The draft's "first message carries the token" is unsafe: a tunnel
  that ends TLS (Cloudflare Tunnel) would see the token and could derive the end-to-end key. The token only proves
  itself in a handshake (research-network §7, research-browser Q9). Choice O1, O2.
- **R2. A key schedule** (D16): a fresh key per connection from a salt the lab side chooses, one key per direction,
  counter nonces (never derived from file and offset, which a resend can cut differently), additional data with
  version, file id, offset and counter; the receiver's messages sealed too; known-answer tests shared by Python, Rust
  and the browser (D24).
- **R3. E2 does not reach workers** (D23, E2). A page's meta CSP does not apply to a worker started from a URL, and
  GitHub Pages sends no headers; no browser enforces the CSP `webrtc` directive. The real guards: E1 (also scanning
  the built worker files), the Log hub's socket on the main thread, and E2 for the page itself (adding `img-src`,
  `form-action`, `object-src`, `base-uri`). The policy's "Limits of the guarantee" says so.
- **R4. The "sources switched on" filter is not a security boundary** (D3): any page of the site can post to a
  `BroadcastChannel`; the filter stops mistakes, not attacks. What the hub sends out is still only what the visitor put
  in scope.

### Tab to tab and keeping tabs alive

- **R5. `BroadcastChannel` only, no `SharedWorker`** (D10): a `MessagePort` cannot be sent over a `BroadcastChannel`, so
  the "private channel" idea is out; sequence numbers, a heartbeat and a Web Lock (`loghub-alive`) held by the hub
  instead. Measure loss and order (M1–M6) rather than comparing with a SharedWorker.
- **R6. Staying alive:** a held Web Lock keeps a Chromium tab from freezing; the notification permission of D22 also
  blocks freezing and proactive discards. Nothing stops an urgent discard under memory pressure.
- **R7. Storage on a shared PC** (D2, D12): the browser's storage is a working area that a lab profile may wipe at logout;
  one quiet `persist()` request and a free-space check; the status note says so.
- **R8. Timestamps** (D10, D11): sources stamp with the machine's clock (`timeOrigin + now`); step 1 measures how closely
  two tabs agree.

### The engine move (D2, D13)

- **R9. The seam:** the generic engine goes to `lib/logging/` (journal, disk copy, recovery, formats, rotation, throttle,
  gate, rule, capture); the serial monitor keeps ports, store, devices, steps and suggestions; the dependency runs one
  way, checked by E1's build check. One logger editor behind a host interface (`LoggerEditorHost`).
- **R10. A record shape:** a source feeds text lines or value frames (names, units, numbers, stamps); the engine logs
  both with the same formats, rotation, throttle and gate.
- **R11. Plan step 2 becomes L0–L7** (research-engine §7). The serial monitor's test assertions stay unchanged; its
  harness changes module paths in the same steps. Risk: the 40 kB budget (`core.ts` 33 kB, `useLoggers.ts` 31 kB,
  `logger.ts` 29 kB, `LoggerEditor.tsx` 24 kB).

### The helper and the link

- **R12. Python:** one standard-library-only file per part, Python 3.11 or later, using `cryptography` for AES-GCM when
  it is installed and a slower pure-Python fallback otherwise (about 180 kB/s, a third party's measurement), with a
  PEP 723 block so `uv run` can fetch dependencies. **Rust:** one crate with features, blocking `tungstenite` and
  RustCrypto; every licence fits D28.
- **R13. Windows:** an unsigned `.exe` can be blocked outright by Smart App Control (no "Run anyway"), so the guide leads
  with the Python script on Windows; `SHA256SUMS` on the release and the site. Azure Artifact Signing is open to
  organisations in Norway, to individuals only in the US and Canada (from $9.99/month).
- **R14. Own domain:** the receiver stays on `127.0.0.1` with Caddy in front (its licence to confirm); CGNAT may rule
  the route out. Cloudflare Access is out (it is a sign-in on the lab PC). Tailscale Funnel ends TLS on the visitor's
  PC but is beta with unpublished bandwidth limits.
- **R15. Link details** (D14, C4, C9): the receiver pings every 20–25 s and closes after 60–75 s of silence (Cloudflare's
  idle timeout is unclear); chunks of 16–64 kB; a window of unacknowledged chunks; the tab pauses on a high
  `bufferedAmount`; a maximum message size on both sides; the receiver names files itself, appends only, accepts a
  chunk only at `offset == held`, and keeps a quota per link.
- **R16. One local-server guard** (Host, Origin, token checks) shared by the receiver and the bench helper, with one test.
- **R17. Dialogs:** a browser Local Network Access prompt may follow the Log hub's own dialog (receiver on the lab's
  network) and is separate; the bench's `ws://127.0.0.1` gets Chrome's loopback prompt.
- **R18. Peer mode** (D8, D31): rarely works across campus VLANs or Wi-Fi without STUN; a path test with a named failure;
  16 KiB chunks.

## Decisions after the research (owner, 2026-12-11)

| # | Decision |
| --- | --- |
| D32 | **Handshake (O2): the token plus a fresh key exchange per connection** (X25519 or P-256, authenticated by the token), so a token that leaks later cannot open recorded data. The token is never sent (R1); the key schedule of R2. Python uses `cryptography` when installed, else a short pure-Python key exchange. |
| D33 | **Workers and the security policy (R3): the Log hub's connection lives on the page, never in a worker**; E1's build check also scans the built worker files; E2 covers the page. No site-wide service worker for policies. |
| D34 | **What the serial monitor feeds the hub (O3): text lines and captured values, chosen per feed**, built lines first. |
| D35 | **What is shared remotely (O4): the files the hub writes itself** from what it received. Sharing other tools' closed files is backlog BL502, not planned. |
| D36 | **Storage (O5): one folder per tool** (`serial/` as today, `bench/`, `log-hub/`), each with its own size and "Clear logs" in the storage manager. |
| D37 | **The first Log hub's editor matches the serial monitor's (O6)**, captures (regex and steps) and the raw format included. So the steps builder and suggestions move into shared code too (research-engine §7 kept them in the serial monitor: L2 changes, and the first steps grow). |
| D38 | **`BroadcastChannel` only, no `SharedWorker` (R5)**, with sequence numbers, a heartbeat and the hub's `loghub-alive` Web Lock. |
| D39 | **One quiet `persist()` request** at the first log write, the answer shown on the page (R7). |
| D40 | **Python encryption (R12):** `cryptography` when installed, a slower pure-Python fallback otherwise. |
| D41 | **Windows (R13):** unsigned; the guide leads with the Python script on Windows and explains Smart App Control. |
| D42 | **Own domain (R14):** kept in the guide with Caddy in front, so the receiver stays on `127.0.0.1`, once Caddy's licence is checked. |
| D43 | **Bench helper (bench plan Q2):** the receiver stays standard-library-only in Python; the bench helper's Python part may use packages such as `pyvisa-py`. |
| D44 | **Peer mode (R18):** kept, low priority, with a path test that says clearly why a connection failed. |
| D46 | **The hub logs any connection a tool has open, whether or not that tool logs it.** A port open in the serial monitor, or an instrument connected in the bench, can be logged in the hub with no logger set up in the tool. The hub never opens a connection to a device itself, and never sends anything to a device. How a connection is offered and asked for: D47–D49. A source's Web Lock is held while its own loggers run **or** while it feeds the hub (R6). |
| D47 | **Offering (O7): a tool offers its open connections automatically while a Log hub tab is open.** Each connection the hub logs shows a visible "Logged in Log hub" marker in the tool, with a switch to stop offering it. |
| D48 | **Requests (O8): the hub may send a closed list of read-only requests** (list connections, start and stop a feed, catch up from sequence number N). A source never takes a request that changes anything; anything else is ignored. |
| D49 | **The bench (O9): the hub logs only what the bench already reads.** If the bench is not reading an instrument, the hub says so and the visitor starts it in the bench; the hub never causes a query to an instrument. |
| D50 | **Token form (O1): a random token of about 128 bits** (26 characters, shown in groups like a product key, from an alphabet without look-alike characters, with a check character so a typo is caught), pasted or typed. No short code and no PAKE; one could be added later without breaking anything. |
| D45 | **Reviews:** the docs go to other LLMs for review before work starts; the docs are committed to `main` once the owner's questions are settled (D29). |

## Notes

- Catch-up for a feed with no logger behind it comes from the source's memory (its short buffer, and for the serial
  monitor its line store), so a hub tab closed longer than that loses data; the hub says so when it happens.

## Steps (a sketch; none starts before the owner says so; step 2 is L0–L7, with D37's additions)

1. Research: D10 measured in Chrome, Edge and Firefox; the serial monitor's logging engine mapped for the move.
2. Move the logging engine into shared code; the serial monitor's checks pass unchanged (BL635).
3. The Log hub on the shared engine, with sources from the serial monitor and simulated sources.
4. Enforcement of the connection policy (BL500), before any remote code.
5. The remote link (push, pull, end-to-end encryption) and the receiver in Python and Rust (`helper/`).
6. The bench as a source, once it logs (bench plan).
7. Peer mode (D8, D30, D31).
