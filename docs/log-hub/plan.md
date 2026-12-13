# Log hub: plan (index)

**Log hub** (`/log-hub/main`) is a dedicated logging tool that other tools of the site feed, and the **only** tool
that may send logs to a computer outside the visitor's own. Owner's direction 2026-12-11, from a discussion about
logging on shared lab computers that allow no installs and no own sign-in.

**Status: planning only.** Decisions D1–D50 answered by the owner on 2026-12-11, D51–D81 after four review rounds on
2026-12-13, D82–D84 the same evening. The step-1 measurements run on the branch `log-hub` (owner, 2026-12-13). **No work beyond docs starts until the owner says so** (D29); code will be on the branch `log-hub`.

| File | What it holds |
| --- | --- |
| [plan.md](plan.md) | This index: goal, decisions, open questions, steps |
| [protocol.md](protocol.md) | The link protocol, version 1 (D75, D81): token, handshake, messages, flows, the receiver's state, shared test vectors. Checked by both reviewers and corrected; frozen in step 0 |
| [reviews.md](reviews.md) | The four review rounds (Gemini 4 Neon, Fable 5.2): what they found and what came of it |
| [remote-link.md](remote-link.md) | First draft of the remote link: push, pull and peer modes, protocol, reaching the receiver (written before the Log hub was chosen; where it differs, the decisions here win) |
| [../connections/policy.md](../connections/policy.md) | The site's rules for any connection beyond the site (C1–C11) and their enforcement (E1–E4) |
| [research-browser.md](research-browser.md) | Research 2026-12-11: tab to tab (BroadcastChannel, SharedWorker), background tabs and discards, CSP and workers, notifications, Local Network Access, WebRTC without STUN, storage on a shared PC, Web Crypto; measurements M1–M16 for step 1 |
| [research-network.md](research-network.md) | Research 2026-12-11: Cloudflare Tunnel, Tailscale Funnel, own domain, the Python and Rust receivers, signing and trust, protocol details, comparable local helpers; checks for later |
| [research-engine.md](research-engine.md) | Research 2026-12-11, revised 2026-12-13: the serial monitor's logging engine mapped, the seam, storage compatibility, the tests that guard it |
| [engine-steps.md](engine-steps.md) | The engine move in steps L0–L10 (plan step 2, BL635), revised 2026-12-13 for D37, D55, D70 and the serial monitor's third feedback: scope, files, "done when" and budgets per step, what the link needs from the journal (L8), the order, what to agree with the serial monitor's coordinator, open questions |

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
| D14 | *(Amended by D54: push only.)* **Push and pull** over one `wss:` protocol that resumes from the receiver's byte counts. **Rule:** no message from the receiver changes anything on the lab side except which byte to send next; anything unknown or too large ends the link. (Pull adds one kind of message to check; it reads only what is in scope, which push would send anyway.) |
| D15 | **Only the receiver program receives.** No upload to a plain WebDAV or HTTPS endpoint now (BL501 records its risks for later). |
| D16 | *(How: amended by D32 and D59.)* **End-to-end encryption on top of TLS:** every chunk is encrypted with a key derived from the session token (Web Crypto, AES-GCM), so a tunnel that ends TLS at its own servers (Cloudflare Tunnel) cannot read the data. |
| D17 | **Reaching the receiver:** the visitor guide describes Cloudflare Tunnel, Tailscale Funnel and an own domain with a Let's Encrypt certificate and a forwarded port, and says plainly that being listed is not a recommendation. |

### Consent and visibility (the policy's rules, approved)

| # | Decision |
| --- | --- |
| D18 | **Fresh consent every page load.** A link never resumes by itself after a reload or crash; logging goes on locally and catches up after the next click. |
| D19 | **A link has an end** the visitor picks in the dialog; by default, when the shared loggers stop. |
| D20 | *(Refined by D63.)* **A new token per link session**, made by the receiver program and typed or pasted at the lab machine; never stored, never in a URL. |
| D21 | **The receiver's address** is remembered on the lab browser only if the visitor ticks a box. |
| D22 | **Visible while on:** a banner that cannot be hidden, a marker at the start of the tab title, a changed tab icon, and system notifications when the link starts and ends. Permission is asked only on the click that starts a link. Without it (refused, blocked or unsupported) the link works the same with banner, title and icon, and the banner says in one line that notifications are off and where to turn them on. |
| D23 | *(The Python playground's part amended by D52: it moves to its own origin.)* **Enforcement E1 and E2 both** ([policy](../connections/policy.md)): one link module and a build check banning connections elsewhere; a Content Security Policy on every page, the Log hub's allowing `wss:`. The Python playground (`/python/`) keeps its own policy from its service worker and is left out of E2, so its network modes work as today; E4 audits it against C1–C10 and brings any change to the owner. |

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
| D8 | *(Cut by D62.)* **Peer mode with codes swapped by hand**, for any visitor who wants it; low priority. Every dropped connection needs a new swap. |
| D30 | *(Cut by D62.)* **No STUN server** for now: peer mode works only when both machines are on one network that lets them see each other. |
| D31 | *(Cut by D62.)* **The codes:** a text code to copy, plus save to a file and open from a file (for a USB stick). |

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
- **R11. Plan step 2 becomes L0–L7** (research-engine §7; now L0–L10 in [engine-steps.md](engine-steps.md)). The serial monitor's test assertions stay unchanged; its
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
| D32 | *(Amended by D59: X25519 only, the Noise pattern replaces R2's key schedule; Python by D57; the token by D69 and D71.)* **Handshake (O2): the token plus a fresh key exchange per connection** (X25519 or P-256, authenticated by the token), so a token that leaks later cannot open recorded data. The token is never sent (R1); the key schedule of R2. Python uses `cryptography` when installed, else a short pure-Python key exchange. |
| D33 | **Workers and the security policy (R3): the Log hub's connection lives on the page, never in a worker**; E1's build check also scans the built worker files; E2 covers the page. No site-wide service worker for policies. *(Reason restated after the reviews: the hub's worker listens on the tab-to-tab bus, so the socket is kept apart from it, and the consent, banner and socket live in one context; timed actions on the page are driven by worker ticks.)* |
| D34 | **What the serial monitor feeds the hub (O3): text lines and captured values, chosen per feed**, built lines first. |
| D35 | **What is shared remotely (O4): the files the hub writes itself** from what it received. Sharing other tools' closed files is backlog BL502, not planned. |
| D36 | **Storage (O5): one folder per tool** (`serial/` as today, `bench/`, `log-hub/`), each with its own size and "Clear logs" in the storage manager. |
| D37 | *(Amended by D55.)* **The first Log hub's editor matches the serial monitor's (O6)**, captures (regex and steps) and the raw format included. So the steps builder and suggestions move into shared code too (research-engine §7 kept them in the serial monitor: L2 changes, and the first steps grow). |
| D38 | **`BroadcastChannel` only, no `SharedWorker` (R5)**, with sequence numbers, a heartbeat and the hub's `loghub-alive` Web Lock. |
| D39 | **One quiet `persist()` request** at the first log write, the answer shown on the page (R7). |
| D40 | *(Amended by D57.)* **Python encryption (R12):** `cryptography` when installed, a slower pure-Python fallback otherwise. |
| D41 | **Windows (R13):** unsigned; the guide leads with the Python script on Windows and explains Smart App Control. |
| D42 | **Own domain (R14):** kept in the guide with Caddy in front, so the receiver stays on `127.0.0.1`, once Caddy's licence is checked. |
| D43 | *(Receiver half amended by D57.)* **Bench helper (bench plan Q2):** the receiver stays standard-library-only in Python; the bench helper's Python part may use packages such as `pyvisa-py`. |
| D44 | *(Cut by D62.)* **Peer mode (R18):** kept, low priority, with a path test that says clearly why a connection failed. |
| D46 | **The hub logs any connection a tool has open, whether or not that tool logs it.** A port open in the serial monitor, or an instrument connected in the bench, can be logged in the hub with no logger set up in the tool. The hub never opens a connection to a device itself, and never sends anything to a device. How a connection is offered and asked for: D47–D49. A source's Web Lock is held while its own loggers run **or** while it feeds the hub (R6). |
| D47 | *(Reversed by D53.)* **Offering (O7): a tool offers its open connections automatically while a Log hub tab is open.** Each connection the hub logs shows a visible "Logged in Log hub" marker in the tool, with a switch to stop offering it. |
| D48 | *(Narrowed by D53.)* **Requests (O8): the hub may send a closed list of read-only requests** (list connections, start and stop a feed, catch up from sequence number N). A source never takes a request that changes anything; anything else is ignored. |
| D49 | **The bench (O9): the hub logs only what the bench already reads.** If the bench is not reading an instrument, the hub says so and the visitor starts it in the bench; the hub never causes a query to an instrument. |
| D50 | *(Amended by D72: 120 random bits and a kind letter.)* **Token form (O1): a random token of about 128 bits** (26 characters, shown in groups like a product key, from an alphabet without look-alike characters, with a check character so a typo is caught), pasted or typed. No short code and no PAKE; one could be added later without breaking anything. |
| D45 | **Reviews:** the docs go to other LLMs for review before work starts; the docs are committed to `main` once the owner's questions are settled (D29). |

## Decisions after the reviews (owner, 2026-12-13)

Two reviews (Gemini 4 Neon, with a follow-up; Fable 5.2): what they found and what came of it is in [reviews.md](reviews.md).

| # | Decision |
| --- | --- |
| D51 | **The Log hub stays a tab of its own** (D1, D3 confirmed); the tab-to-tab traffic is locked down by D52 and D53. |
| D52 | **The Python playground moves to an origin of its own** before the Log hub ships, so a visitor's Python code cannot reach the site's storage, `BroadcastChannel` or Web Locks. How: D82 (a custom domain). Until it moves, its warning says what its code can reach. The serial monitor's planned Python devices (T5) need the same isolation. |
| D53 | **A feed starts only by a click in the source tool** ("Send to Log hub" on that connection; reverses D47). The hub may only ask a source to catch up or to stop a feed (narrows D48). |
| D54 | **Push only** in the first version; pull goes to the backlog (BL503; amends D14). |
| D55 | **The hub's editor keeps the captures builder, without the raw format** (amends D37): the serial monitor already logs raw bytes where those bytes exist. |
| D56 | **The Python receiver first, Rust after the protocol is frozen** (keeps D6, D24): both must pass the same Noise test vectors (also the browser's), one black-box conformance suite run against both, and fuzzing of the receivers' own parsers. |
| D57 | **Python receiver libraries** (amends D40, D43's receiver half): `websockets` always (it runs without its compiled speed-up); `cryptography` when it loads, otherwise a pure-Python fallback tested as primary code against the same vectors (Smart App Control may block the unsigned `.pyd` inside `cryptography`; it has no Intel macOS wheel). |
| D58 | *(Form: D74.)* **Alerts:** the receiver alerts at home after N minutes of silence; the hub reports each source's health; the guide leads with pinning both tabs. |
| D59 | **The reviews' agreed points are accepted** as listed in [reviews.md](reviews.md) "Accepted as a block": the handshake `Noise_NNpsk0_25519_AESGCM_SHA256` (X25519 only, empty first message, every later message sealed; replaces R2's key schedule), keep-alive by the receiver's protocol Pings and no main-thread timers, the resume rules, two guard profiles, tab-to-tab rules, the minimal security policy with narrowing at consent, the build check's additions, shared-PC hygiene and the smaller fixes. |
| D60 | **Reachability is tested from the lab before any code** with the kit in `scripts/harness/log-hub/reach/` (its `GUIDE.md`): quick tunnel and, if wanted, a named tunnel; WebSocket and POST; a hidden-tab long test. |
| D62 | **Peer mode is cut** (O13; reverses D8, D30, D31, D44): no WebRTC anywhere on the site, and the build check bans `RTCPeerConnection` everywhere. |
| D63 | *(Reconnects amended by D69: with the resume secret, not the token.)* **The token's lifetime is chosen on the receiver** (O12; refines D20): one consent by default (a network drop or tunnel restart reconnects without a new consent; a reload or discard of the lab tab needs a new consent and a new token); or, if the visitor chooses at home, one run of up to N days, or until changed. The lab tab cannot loosen it, and its dialog shows which kind the token is. No choice lets a link resume after a reload without a click at the machine (C1). |
| D64 | **Script policy in two parts** (O14): `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'` on every page (blocks scripts from other sites, needs no hashes; every tool's browser checks must pass with it, a library that needs `eval` gets its exception named), and the strict policy with build-time hashes on the Log hub page from the start (hashes cannot be mixed with free inline scripts on one page, but the policy is per page; other tools may follow when they are next worked on). |
| D65 | *(Numbers: D73.)* **Limits for the longer-lived token kinds** (second review round): an absolute expiry and an idle expiry, a byte and file quota per token, the last use shown at home, a fresh consent ends the previous session and alerts at home, and "until changed" capped at 30 days; the guide says plainly that a leaked long token plus a party on the path can read every later session. |
| D66 | *(Vendor code: amended by D76.)* **`fetch` and `XMLHttpRequest` go through one site helper** that checks at run time that the address is the site's own, `blob:` or `data:`; E1 bans them everywhere else (Fable's design; every tool's loaders move to it). |
| D67 | **The two live Python playground fixes are made now** (BL504, BL505), on branch `python-fixes` in its own worktree, before the playground moves (D52). |
| D68 | **A third review round** with both reviewers; Gemini gets only the new or changed files. |
| D69 | *(Completed by D71: two-step commit, the secret's life.)* **After the first handshake: a resume secret, nothing else** (second review round, Fable's design): in the first sealed message the receiver gives the lab tab a random 256-bit resume secret, kept in the tab's memory only; the typed token is then spent for this consent, and reconnects after a network drop run the same Noise pattern with the resume secret as the pre-shared key. A reload loses the secret, so a fresh consent is needed (with a new token, unless the receiver operator chose a longer-lived kind, D63). Gemini's `consent_id` binding is not built, and the receiver operator gets no choice between the two: they behave the same for the operator and the person at the lab, and the resume secret ends a one-consent token's exposure at the first handshake (a longer-lived token stays usable for a fresh consent, D63). |
| D61 | **Follow-up questions** go to both reviewers with the files they asked for (T5's design, `lib/python/workerClient.ts`, `scripts/check-repo.mjs`, the journal and recovery code). |

## Decisions after the third review round (2026-12-13)

Both reviewers answered `ROUND-3.md`; what they checked and found is in [reviews.md](reviews.md) "Third round". D71–D75
are the owner's answers to Claude's five recommendations, D77–D80 the answers to the questions after the round; D70
and D76 record points both sides agreed on and stand unless the owner objects.

| # | Decision |
| --- | --- |
| D70 | **The second round's agreed points are accepted** as listed in [reviews.md](reviews.md) "Agreed by both, or checked" (as D59 did for round one): timed actions on worker ticks; full page loads into and out of a page with its own policy, and no dialog without the hub's strict policy in the document; where the meta policies are placed and when the hashes are computed; the libraries under D64's script rule; what the journal needs for resume (a flushed watermark, a file id, an "awaiting link" flag, keeping sessions without a manifest: added to step 2); the restored items; the token's canonical form and kind; the playground's move and T5's frame; E1's implementation. |
| D71 | **The token is committed in two steps, and the resume secret's life is defined** (completes D69; Fable's third-round list): the receiver issues the resume secret S in `WELCOME`, the tab answers `CONFIRM`, the receiver saves the commit and answers `COMMITTED`, and only then does the tab wipe the typed token from its memory; until then the receiver accepts the token or the pending S, so a drop in between strands nobody. The receiver saves the session state to disk before it sends S, so a reboot at home does not end a run. A new connection takes over from an old one only after its first sealed message decrypts. A 16-byte cleartext header (`"LHL1"`, version, key type, kind, 0, session id) doubles as the Noise prologue. S lasts until the earliest of: the link's end, Stop, the kind's expiry, a newer commit, or revocation at home; it is never rotated. After about 10 minutes of rejected resumes the tab stops retrying, shows "new consent needed" and keeps logging. |
| D72 | **The token has 26 characters** (amends D50): one kind letter (`A` one consent, `B` one run, `C` until changed, 30 days at most), 24 random Crockford base32 characters (120 bits) and one Luhn mod 32 check character over the first 25. Canonical bytes: the first 25 characters as ASCII. The length, grouping and check are the reach kit's. |
| D73 | *(Idle limit amended by D83: 96 h.)* **Default limits for the token kinds** (D65's numbers; changed only at home): a run lasts 7 days from when its token was made; a token expires after 48 h without use, counted only while none of its connections is open; each token may write 10 GiB and 10,000 files; "until changed" ends after 30 days at most. |
| D74 | **The home alert** (the form of D58's and D65's alerts): a desktop notification and a line in the receiver's window, plus an optional hook the operator sets at home ("run this command"). |
| D75 | **The link protocol is written down in [protocol.md](protocol.md):** both reviewers' third-round specifications merged, Fable's as the base, with D71–D73; then one last check by both reviewers (Gemini again gets only the new and changed files) before it is frozen in step 0. |
| D76 | **Vendor code in tiers** (amends D66; Fable's design, measured in Edge 159, Chrome 158 and Firefox 162): on the page, vendor code is confined by `connect-src`, so vendor folders are exempt from D66's ban by path, each with its reason; vendor workers start from a `blob:` URL where they can, since such a worker inherits the page's policy (not occt-import-js or the pdf.js worker, which need `Function`, which a `blob:` worker loses); the workers that stay URL workers get an entry file of the site's own whose first lines wrap or remove the network APIs; the post-build ratchet and the harness check that no request leaves the site stay. |
| D77 | **The step-1 measurement list is rewritten** (answers O16) in [research-browser.md](research-browser.md): M7, M9, M13 and M14 dropped (SharedWorker, `webrtc`, peer mode); M8 cut to what is not yet measured; M16 on X25519 and protocol.md's vectors; M17–M21 added (client-side navigation keeping the policy, Edge's spell-check upload, clocks after sleep, Smart App Control with `cryptography`, what the build emits). |
| D78 | **D66's move stays in step 4, after the engine move** (answers O17). Its size, counted 2026-12-13: five `fetch` calls in the site's own code (the PCB and 3D viewers' examples, the plotter's fonts, two in the Python playground's package index), a few places where the name appears without a network call (a local function named `fetch` in the serial monitor's copy code, comments, example and translation strings: renamed, or exempted by path), and 24 worker starts in 21 files. The helper is small; D76's entry files for the URL workers are the larger part and wait for O15. |
| D79 | **Fable's two scripts are kept in the repo, unchanged:** `scripts/harness/log-hub/protocol/ref.mjs` (the handshake against the published vector) and `scripts/harness/log-hub/csp/run.mjs` (the meta-policy measurement). protocol.md's vectors are generated from an updated copy of the first at the freeze. |
| D80 | **The build stays on Turbopack** (answers O15), which Next.js 16 uses by default for the dev server, the local build and CI, and on which every tool's budgets and harness runs are measured. Its one inline chunk-list script per page is hashed by the post-build step on the pages with the strict policy (D64, D70). Webpack is looked at again only if M21 shows that a worker started from a `blob:` URL cannot load Turbopack's chunks (D76). |
| D81 | **The last check's corrections are taken into [protocol.md](protocol.md)** (fourth round, both reviewers; listed in its section 11 and in [reviews.md](reviews.md) "Fourth round"): `CONFIRM` only as the second sealed message; a pending session expires after 15 minutes and its connection is closed when replaced; a rejected pending resume falls back to the token; dead tokens are tried so that "spent" can be told from "unknown"; a run id in `WELCOME`; durations on the wire instead of wall-clock times; `expires_in` may be `null` for kind `A`; `BYE expired`; the liveness rule on `ACK` progress; `name` limited in bytes; the `format` list (`text`, `csv`, `json`) and the `health` states (`ok`, `silent`, `gap`, `ended`) closed; at most 4 connections that have not finished the handshake; durable counts in an append-only log; an alert at home at every commit; strict header checks and exact message lengths. The specification is frozen in step 0, after the reach test has settled O11, with the vectors generated then. |

## Decisions after the fourth round (owner, 2026-12-13)

| # | Decision |
| --- | --- |
| D82 | **The Python playground gets a custom domain** (answers O10): the owner bought `yotasage.com` on 2026-12-13, and the playground is served at `python.yotasage.com` by the repository `yotasage/python-playground`, at the root of that origin. This site stays at `yotasage.github.io`. How it is set up and what to keep in mind: "The playground's own domain" below. |
| D83 | **A token expires after 96 h without use** (amends D73's 48 h; Fable's suggestion): a one-run token then survives a weekend with the link down (Friday evening to Monday morning is 64 h). As before it counts only while none of the token's connections is open, and it is changed only at home. |
| D84 | **The engine move's five questions are answered as recommended** ([engine-steps.md](engine-steps.md) section 9): the hub gets one captures list of its own with the same builder; the serial monitor's own logs get L8's two safety fixes (sessions without a manifest kept and listed, a failed flush retried), as a change its coordinator agrees to; "Clear logs" while files wait for the link deletes them and leaves a list of abandoned ids for the hub to report; value frames (L4) come after the first hub; the move runs on a branch of its own in the serial monitor's worktree, with the freeze of that file's section 7. |

## The playground's own domain (D52, D82)

A repository under the same account is served at `yotasage.github.io/<repo>`, the same origin as this site (an
origin is scheme, host and port), so `yotasage/python-playground` separates nothing until it has a domain of its own.
Started 2026-12-13 by the owner with another session, at Cloudflare, where the domain was bought (the `CNAME` record
as DNS only, not proxied, so GitHub issues the certificate and nothing stands between the visitor and the files).
The steps, from GitHub's Pages documentation (to be checked again as they are done):

1. Verify `yotasage.com` for the GitHub account (account settings, Pages, "Add a domain": a TXT record), so nobody
   else can claim a subdomain of it on GitHub Pages. No wildcard record (`*.yotasage.com`) pointing at GitHub.
2. A `CNAME` record for the subdomain to `yotasage.github.io`.
3. The subdomain as the custom domain in the repository's Pages settings, then "Enforce HTTPS" once the
   certificate is issued.
4. The playground's export is built from this public repository by a workflow in `yotasage/python-playground`, with
   no push key stored here (the reviewers' advice); the old path `/python/` then links or redirects to the new address.

Why **this site stays at `yotasage.github.io`** (owner, 2026-12-13): two subdomains of
`yotasage.com` are two origins (storage, `BroadcastChannel` and Web Locks are kept apart, which is what D52 asks
for) but one *site*: browsers isolate processes by site, and a page can set a cookie for the whole domain. With
this site on `github.io` (on the Public Suffix List) the two are separate sites too. Moving this site under
`yotasage.com` would give that up. What moves with the playground (its card's link, the
Scratchpad and settings starting empty, the Pyodide files, T5's frame) is in [reviews.md](reviews.md) under "O10".

## Open questions (2026-12-13)

- **O11 WebSocket or one HTTPS `POST` per chunk** (reviews.md has the trade-offs; the reach test measures both).

## Notes

- Catch-up for a feed with no logger behind it comes from the source's memory (its short buffer, and for the serial
  monitor its line store), so a hub tab closed longer than that loses data; the hub says so when it happens.

## Steps (a sketch; none starts before the owner says so; step 2 is L0–L10 in [engine-steps.md](engine-steps.md))

0. Before any code: the reach test from the lab (D60), which settles O11; the link protocol ([protocol.md](protocol.md), D75) checked by both reviewers and frozen, with shared test vectors; BL504 and BL505 (D67). Before the Log hub ships: the Python playground on its own origin (D52).
1. Measurements: D10 and the rest of M1–M21 in Chrome, Edge and Firefox (the list as rewritten by D77; started 2026-12-13 with M21 on the branch `log-hub`; the engine map is done: research-engine.md).
2. Move the logging engine into shared code; the serial monitor's checks pass unchanged (BL635). The journal's needs for resume (D70) are step L8.
3. The Log hub on the shared engine, with sources from the serial monitor and simulated sources.
4. Enforcement of the connection policy (BL500), before any remote code; D66's helper and D76's worker entry files are part of it (D78).
5. The remote link (push, Noise, resume) and the receiver in Python, then Rust (`helper/`, D56).
6. The bench as a source, once it logs (bench plan).
