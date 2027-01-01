# Log hub: plan (index)

**Log hub** (`/log-hub/main`) is a dedicated logging tool that other tools of the site feed, and the **only** tool
that may send logs to a computer outside the visitor's own. Owner's direction 2026-12-11, from a discussion about
logging on shared lab computers that allow no installs and no own sign-in.

**Status: the engine move (step 2) started 2026-12-30** (D103), on the branch `logging-engine`; L0 to L2 were merged into `main` and published the same day, L3 (the worker's and the page's half of the logging), L8a (an id for each file) and L9 (the page's logic of loggers and captures) on 2026-12-31 (`f1dba33a`); L5 and L10 (the shared page parts: the loggers' list and editor, [notes-L5a.md](notes-L5a.md), [notes-L5b.md](notes-L5b.md), and the capture builder, [notes-L10.md](notes-L10.md)) and L6 (the saved logs, a store per tool, [notes-L6.md](notes-L6.md)) on 2027-01-01 (`d7ca750f`). Step 2 is done; step 3, the hub's page, has the owner's go (2027-01-01) and is not published before the owner says so; no page yet. Decisions D1–D50 answered by the owner on 2026-12-11, D51–D81 after four review rounds on
2026-12-13, D82–D84 the same evening. The step-1 measurements run on the branch `log-hub` (owner, 2026-12-13). The remote link waits for the frozen protocol (D89).

| File | What it holds |
| --- | --- |
| [plan.md](plan.md) | This index: goal, decisions, open questions, steps |
| [proposals.md](proposals.md) | The proposals R1–R18 that came out of the research of 2026-12-11 (security, tab to tab, the engine move, the helper and the link), all accepted; answered by D32–D50 |
| `notes-M<n>.md` | The notes each measurement step left (on the branch `log-hub`): [M1](notes-M1.md) (M1, M4, M5), [M2](notes-M2.md) (M2, M3, M5, M6), [M10](notes-M10.md) (M10, M15, M18), [M17](notes-M17.md) (M8, M17), [M21](notes-M21.md); what each measured is in measurements.md |
| [protocol.md](protocol.md) | The link protocol, version 1 (D75, D81): token, handshake, messages, flows, the receiver's state, shared test vectors. Checked by both reviewers and corrected; frozen in step 0 |
| [reviews.md](reviews.md) | The four review rounds (Gemini 4 Neon, Fable 5.2): what they found and what came of it |
| [remote-link.md](remote-link.md) | First draft of the remote link: push, pull and peer modes, protocol, reaching the receiver (written before the Log hub was chosen; where it differs, the decisions here win) |
| [../connections/policy.md](../connections/policy.md) | The site's rules for any connection beyond the site (C1–C11) and their enforcement (E1–E4) |
| [findings.md](findings.md) | What the step-1 measurements mean for the design, by decision (tab to tab, staying loaded, visible while on, storage, the token field, the security policy) |
| [measurements.md](measurements.md) | Step 1: the measurements M1–M21, what each asks, what is measured (with its notes file) and what is left |
| [research-browser.md](research-browser.md) | Research 2026-12-11: tab to tab (BroadcastChannel, SharedWorker), background tabs and discards, CSP and workers, notifications, Local Network Access, WebRTC without STUN, storage on a shared PC, Web Crypto |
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

## Decisions after the research (owner, 2026-12-11)

The proposals R1–R18 these answer are in [proposals.md](proposals.md).

| # | Decision |
| --- | --- |
| D32 | *(Amended by D59: X25519 only, the Noise pattern replaces R2's key schedule; Python by D57; the token by D69 and D71.)* **Handshake (O2): the token plus a fresh key exchange per connection** (X25519 or P-256, authenticated by the token), so a token that leaks later cannot open recorded data. The token is never sent (R1); the key schedule of R2. Python uses `cryptography` when installed, else a short pure-Python key exchange. |
| D33 | **Workers and the security policy (R3): the Log hub's connection lives on the page, never in a worker**; E1's build check also scans the built worker files; E2 covers the page. No site-wide service worker for policies. *(Reason restated after the reviews: the hub's worker listens on the tab-to-tab bus, so the socket is kept apart from it, and the consent, banner and socket live in one context; timed actions on the page are driven by worker ticks.)* |
| D34 | **What the serial monitor feeds the hub (O3): text lines and captured values, chosen per feed**, built lines first. |
| D35 | **What is shared remotely (O4): the files the hub writes itself** from what it received. Sharing other tools' closed files is backlog BL502, not planned. |
| D36 | **Storage (O5): one folder per tool** (`serial/` as today, `bench/`, `log-hub/`), each with its own size and "Clear logs" in the storage manager. |
| D37 | *(Amended by D55.)* **The first Log hub's editor matches the serial monitor's (O6)**, captures (regex and steps) and the raw format included. So the steps builder and suggestions move into shared code too (research-engine §7 kept them in the serial monitor: L2 changes, and the first steps grow). |
| D38 | **`BroadcastChannel` only, no `SharedWorker` (R5)**, with sequence numbers, a heartbeat and the hub's `loghub-alive` Web Lock. *(Measured 2026-12-13, stands; the lock does not keep the hub loaded: [findings.md](findings.md), O18.)* |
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
| D52 | **The Python playground moves to an origin of its own** before the Log hub ships, so a visitor's Python code cannot reach the site's storage, `BroadcastChannel` or Web Locks. How: D82 (a custom domain). Until it moves, its warning says what its code can reach. The serial monitor's planned Python devices (T5) need the same isolation. *(Met 2026-12-14: the playground runs at `python.yotasage.com`, and since step PM5 (`366f7107`) no page on this site starts Python or registers its service worker: `/python/main` and `/python/harness` here are hand-over pages. BL507 is left, only for size: the unused playground files this site still serves.)* |
| D53 | **A feed starts only by a click in the source tool** ("Send to Log hub" on that connection; reverses D47). The hub may only ask a source to catch up or to stop a feed (narrows D48). |
| D54 | **Push only** in the first version; pull goes to the backlog (BL503; amends D14). |
| D55 | **The hub's editor keeps the captures builder, without the raw format** (amends D37): the serial monitor already logs raw bytes where those bytes exist. |
| D56 | **The Python receiver first, Rust after the protocol is frozen** (keeps D6, D24): both must pass the same Noise test vectors (also the browser's), one black-box conformance suite run against both, and fuzzing of the receivers' own parsers. |
| D57 | **Python receiver libraries** (amends D40, D43's receiver half): `websockets` always (it runs without its compiled speed-up); `cryptography` when it loads, otherwise a pure-Python fallback tested as primary code against the same vectors (Smart App Control may block the unsigned `.pyd` inside `cryptography`; it has no Intel macOS wheel). |
| D58 | *(Form: D74.)* **Alerts:** the receiver alerts at home after N minutes of silence; the hub reports each source's health; the guide leads with pinning both tabs. |
| D59 | **The reviews' agreed points are accepted** as listed in [reviews.md](reviews.md) "Accepted as a block": the handshake `Noise_NNpsk0_25519_AESGCM_SHA256` (X25519 only, empty first message, every later message sealed; replaces R2's key schedule), keep-alive by the receiver's protocol Pings and no main-thread timers, the resume rules, two guard profiles, tab-to-tab rules, the minimal security policy with narrowing at consent, the build check's additions, shared-PC hygiene and the smaller fixes. |
| D60 | **Reachability is tested from the lab before any code** with the kit in `scripts/harness/log-hub/reach/` (its `GUIDE.md`): quick tunnel, a named tunnel on the owner's domain and Tailscale Funnel, each also as a cross-origin receiver (the page from one address, the receiver at another, as the hub's page at `yotasage.github.io` will work: CORS preflight, WebSocket to another host); WebSocket and POST; a hidden-tab long test. `live.mjs` runs a session with every route, for the owner at the lab with Claude at the PC (2026-12-14). **Run 2026-12-14: every route worked in Edge, Chrome and Firefox, WebSocket and POST, cross-origin too; only Edge without the page's Web Lock froze a hidden tab after 15 minutes ([notes-D60.md](notes-D60.md)).** |
| D62 | **Peer mode is cut** (O13; reverses D8, D30, D31, D44): no WebRTC anywhere on the site, and the build check bans `RTCPeerConnection` everywhere. |
| D63 | *(Reconnects amended by D69: with the resume secret, not the token.)* **The token's lifetime is chosen on the receiver** (O12; refines D20): one consent by default (a network drop or tunnel restart reconnects without a new consent; a reload or discard of the lab tab needs a new consent and a new token); or, if the visitor chooses at home, one run of up to N days, or until changed. The lab tab cannot loosen it, and its dialog shows which kind the token is. No choice lets a link resume after a reload without a click at the machine (C1). |
| D64 | **Script policy in two parts** (O14): `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'` on every page (blocks scripts from other sites, needs no hashes; every tool's browser checks must pass with it, a library that needs `eval` gets its exception named), and the strict policy with build-time hashes on the Log hub page from the start (hashes cannot be mixed with free inline scripts on one page, but the policy is per page; other tools may follow when they are next worked on). M17 (2026-12-13, [notes-M17.md](notes-M17.md)): a page with this policy after the charset meta, with the hashes of its two inline scripts, hydrates and navigates in Edge 159, Chrome 158 and Firefox 162; the policy comes from the post-build step, never from `next/head`, whose metas are removed and re-added on navigation while their policies stay. |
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
| D70 | **The second round's agreed points are accepted** as listed in [reviews.md](reviews.md) "Agreed by both, or checked" (as D59 did for round one): timed actions on worker ticks; full page loads into and out of a page with its own policy, and no dialog without the hub's strict policy in the document (asked with a probe, not by looking for the meta: an inline script element the strict policy must refuse, and the `originalPolicy` of its violation event equal to the hub's meta text; M17: not fooled by a `next/link` into the page, under 1 ms, no network); the narrowing meta added at consent binds the page and workers started after it, not a `blob:` worker already running (M17), so the hub starts any `blob:` worker of its own after that meta is in; where the meta policies are placed and when the hashes are computed; the libraries under D64's script rule; what the journal needs for resume (a flushed watermark, a file id, an "awaiting link" flag, keeping sessions without a manifest: added to step 2); the restored items; the token's canonical form and kind; the playground's move and T5's frame; E1's implementation. |
| D71 | **The token is committed in two steps, and the resume secret's life is defined** (completes D69; Fable's third-round list): the receiver issues the resume secret S in `WELCOME`, the tab answers `CONFIRM`, the receiver saves the commit and answers `COMMITTED`, and only then does the tab wipe the typed token from its memory; until then the receiver accepts the token or the pending S, so a drop in between strands nobody. The receiver saves the session state to disk before it sends S, so a reboot at home does not end a run. A new connection takes over from an old one only after its first sealed message decrypts. A 16-byte cleartext header (`"LHL1"`, version, key type, kind, 0, session id) doubles as the Noise prologue. S lasts until the earliest of: the link's end, Stop, the kind's expiry, a newer commit, or revocation at home; it is never rotated. After about 10 minutes of rejected resumes the tab stops retrying, shows "new consent needed" and keeps logging. |
| D72 | **The token has 26 characters** (amends D50): one kind letter (`A` one consent, `B` one run, `C` until changed, 30 days at most), 24 random Crockford base32 characters (120 bits) and one Luhn mod 32 check character over the first 25. Canonical bytes: the first 25 characters as ASCII. The length, grouping and check are the reach kit's. |
| D73 | *(Idle limit amended by D83: 96 h.)* **Default limits for the token kinds** (D65's numbers; changed only at home): a run lasts 7 days from when its token was made; a token expires after 48 h without use, counted only while none of its connections is open; each token may write 10 GiB and 10,000 files; "until changed" ends after 30 days at most. |
| D74 | **The home alert** (the form of D58's and D65's alerts): a desktop notification and a line in the receiver's window, plus an optional hook the operator sets at home ("run this command"). |
| D75 | **The link protocol is written down in [protocol.md](protocol.md):** both reviewers' third-round specifications merged, Fable's as the base, with D71–D73; then one last check by both reviewers (Gemini again gets only the new and changed files) before it is frozen in step 0. |
| D76 | **Vendor code in tiers** (amends D66; Fable's design, measured in Edge 159, Chrome 158 and Firefox 162): on the page, vendor code is confined by `connect-src`, so vendor folders are exempt from D66's ban by path, each with its reason; vendor workers start from a `blob:` URL where they can, since such a worker inherits the page's policy (not occt-import-js or the EM simulation's FDTD worker, which make code with `Function`; occt's worker is a `blob:` worker today and moves to a URL worker with the site's entry file; pdf.js 6.5's worker shows no `Function` and is checked in E2's step); the workers that stay URL workers get an entry file of the site's own whose first lines wrap or remove the network APIs; the post-build ratchet and the harness check that no request leaves the site stay. The site's own workers can start from `blob:` too (M21, [notes-M21.md](notes-M21.md)): one start helper takes the address Turbopack's loader hands to `Worker` and starts a `Blob` that wraps root-relative addresses and imports Turbopack's entry file. |
| D77 | **The step-1 measurement list is rewritten** (answers O16), since 2026-12-13 in [measurements.md](measurements.md): M7, M9, M13 and M14 dropped (SharedWorker, `webrtc`, peer mode); M8 cut to what is not yet measured; M16 on X25519 and protocol.md's vectors; M17–M21 added (client-side navigation keeping the policy, Edge's spell-check upload, clocks after sleep, Smart App Control with `cryptography`, what the build emits). |
| D78 | **D66's move stays in step 4, after the engine move** (answers O17). Its size, counted 2026-12-13: five `fetch` calls in the site's own code (the PCB and 3D viewers' examples, the plotter's fonts, two in the Python playground's package index), a few places where the name appears without a network call (a local function named `fetch` in the serial monitor's copy code, comments, example and translation strings: renamed, or exempted by path), and 24 worker starts in 21 files. The helper is small; D76's entry files for the URL workers are the larger part and wait for O15. |
| D79 | **Fable's two scripts are kept in the repo, unchanged:** `scripts/harness/log-hub/protocol/ref.mjs` (the handshake against the published vector) and `scripts/harness/log-hub/csp/run.mjs` (the meta-policy measurement). protocol.md's vectors are generated from an updated copy of the first at the freeze. |
| D80 | **The build stays on Turbopack** (answers O15), which Next.js 16 uses by default for the dev server, the local build and CI, and on which every tool's budgets and harness runs are measured. Its one inline chunk-list script per page is hashed by the post-build step on the pages with the strict policy (D64, D70). M21 (2026-12-13) showed that a worker started from a `blob:` URL loads Turbopack's chunks with a five-line wrapper, so Webpack is not looked at; the hashes were the same over three builds, and the theme script keeps one fixed hash, so it stays inline. |
| D81 | **The last check's corrections are taken into [protocol.md](protocol.md)** (fourth round, both reviewers; listed in its section 11 and in [reviews.md](reviews.md) "Fourth round"): `CONFIRM` only as the second sealed message; a pending session expires after 15 minutes and its connection is closed when replaced; a rejected pending resume falls back to the token; dead tokens are tried so that "spent" can be told from "unknown"; a run id in `WELCOME`; durations on the wire instead of wall-clock times; `expires_in` may be `null` for kind `A`; `BYE expired`; the liveness rule on `ACK` progress; `name` limited in bytes; the `format` list (`text`, `csv`, `json`) and the `health` states (`ok`, `silent`, `gap`, `ended`) closed; at most 4 connections that have not finished the handshake; durable counts in an append-only log; an alert at home at every commit; strict header checks and exact message lengths. The specification is frozen in step 0, after the reach test has settled O11, with the vectors generated then. |

## Decisions after the fourth round (owner, 2026-12-13)

| # | Decision |
| --- | --- |
| D82 | **The Python playground gets a custom domain** (answers O10): the owner bought `yotasage.com` on 2026-12-13, and the playground is served at `python.yotasage.com` by the repository `yotasage/python-playground`, at the root of that origin. This site stays at `yotasage.github.io`. How it is set up and what to keep in mind: "The playground's own domain" below. |
| D83 | **A token expires after 96 h without use** (amends D73's 48 h; Fable's suggestion): a one-run token then survives a weekend with the link down (Friday evening to Monday morning is 64 h). As before it counts only while none of the token's connections is open, and it is changed only at home. |
| D84 | **The engine move's five questions are answered as recommended** ([engine-steps.md](engine-steps.md) section 9): the hub gets one captures list of its own with the same builder; the serial monitor's own logs get L8's two safety fixes (sessions without a manifest kept and listed, a failed flush retried), as a change its coordinator agrees to; "Clear logs" while files wait for the link deletes them and leaves a list of abandoned ids for the hub to report; value frames (L4) come after the first hub; the move runs on a branch of its own in the serial monitor's worktree, with the freeze of that file's section 7. |
| D85 | **How the hub stays loaded** (answers O18; owner, 2026-12-17, as recommended): the hub asks for the notification permission when its first feed starts; the guide tells Edge users to keep the hub in a window of its own, never a background tab, and to allow notifications from the address bar (Edge shows no prompt), and says these are Edge’s needs, since Chrome and Firefox kept background hubs in M2; it names what is not verified as **risks with their likely outcome for the visitor** (owner, 2026-12-17), e.g. "a browser short of memory may unload the hub: nothing is logged or sent until you show its tab again, and what the sources no longer hold is lost", and likewise for Safari and a phone off screen; phones keep a link only while the page is on the screen (D60); the sources’ buffers (D10) are sized so a reloaded hub catches up. |
| D86 | **The engine move goes ahead without asking** (owner, 2026-12-17): when a step of the move (L0 on) needs to change files under `lib/serial/` or the serial monitor’s pages, it changes them without first checking with the sessions working on other branches (the bench); conflicts are resolved at the merge. |

## The playground's own domain (D52, D82)

A repository under the same account is served at `yotasage.github.io/<repo>`, the same origin as this site (an
origin is scheme, host and port), so `yotasage/python-playground` separates nothing until it has a domain of its own.
**State 2026-12-13 (evening), checked from this PC:** the domain is verified for the GitHub account (a TXT record at
Cloudflare, where the domain was bought); `python` is a `CNAME` to `yotasage.github.io`, DNS only (not proxied, so
GitHub issues the certificate and nothing stands between the visitor and the files), with no wildcard, apex or `www`
record; `yotasage/python-playground` has a placeholder page, `python.yotasage.com` as its custom domain, an approved
certificate and "Enforce HTTPS" on. The first Pages deploys that evening failed on GitHub's side (a GitHub Webhooks
incident; two of the runs stay listed as "queued", which GitHub refuses to cancel and which block nothing).
**Since 2026-12-14 `https://python.yotasage.com/python/main` serves the playground** (`/` forwards there): a
workflow in `yotasage/python-playground` builds the standalone export from this repository once a day (03:23 UTC,
only when `main` has moved and its Pages build passed), on a push there and on demand, and writes the site commit
it built from to `built-from.txt`; no token for it is stored here. **The playground left this site's origin the same day** (step PM4 of
[../python/move.md](../python/move.md), decisions M1–M6): `/python/main` here is a hand-over page that unregisters
the `/python/` service worker and forwards to the new address, where files and settings start empty; the home card,
the command palette and the 404 suggestions link there. Since step PM5 (`366f7107`, the same day) `/python/harness` here is the same hand-over page,
so no page on this site starts Python or registers its service worker; the engine checks run on the standalone
build, and `python.yotasage.com` does not serve that test page. The playground's files
are off this site since BL507 (2026-12-24). DNSSEC waits for its DS record at `.com`. The steps:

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

- *O11 is answered by D87 (2026-12-18): WebSocket only, POST reserved; decisions D87–D100 and the order of work before the freeze are in [decisions-2.md](decisions-2.md).*
- *O18 is answered by D85 (2026-12-17); the measurements are in [notes-M2.md](notes-M2.md) and [findings.md](findings.md). Still to measure: a quiet PC, pinned tabs and Edge’s "never put these sites to sleep" list, and discards under memory pressure in every browser.*

## Notes

- Catch-up for a feed with no logger behind it comes from the source's memory (its short buffer, and for the serial
  monitor its line store), so a hub tab closed longer than that loses data; the hub says so when it happens.

## Steps (a sketch; the owner's go for the local hub, steps 2 and 3: D103; step 2 is L0–L10 in [engine-steps.md](engine-steps.md))

0. Before any code: the reach test from the lab (D60), which settles O11; the link protocol ([protocol.md](protocol.md), D75; split on 2026-12-18 into the core, the WebSocket binding `protocol-ws.md` and the reserved POST binding `protocol-post.md`) checked by both reviewers and frozen, with shared test vectors (the unattended night of 2026-12-18 built the link rehearsal and its public runs; summary and decisions for the owner in [night-2026-12-18.md](night-2026-12-18.md); the lab run that comes before the freeze: `scripts/harness/log-hub/rehearsal/GUIDE.md`); BL504 and BL505 (D67). Before the Log hub ships: the Python playground on its own origin (D52; met 2026-12-14, BL507 left for size only).
1. Measurements: D10 and the rest of M1–M21 in Chrome, Edge and Firefox (the list as rewritten by D77; on the branch `log-hub`; the list and its state are in [measurements.md](measurements.md): M1–M6, M8, M17 and M21 measured 2026-12-13, M10, M15 and M18 on 2026-12-14, and on 2026-12-14 also M11, M12, M16 and the points M2–M6 left (all but what needs memory pressure); M19 skipped, M20 not measurable on the owner's PC, Safari nowhere; what they mean for the design is in [findings.md](findings.md); the engine map is done: research-engine.md).
2. Move the logging engine into shared code; the serial monitor's checks pass unchanged (BL635). **Done 2027-01-01** with L6 ([notes-L6.md](notes-L6.md)), but for two parts that wait: value frames (L4, after the first hub) and the journal for the remote link's resume (L8b, before step 5). The journal's needs for resume (D70) are step L8. The bench's first version uses the serial monitor's storage where it is and changes no serial file; L0 and L1 follow after it, as D84 says (owner, 2026-12-14; bench plan D32).
3. The Log hub on the shared engine, with sources from the serial monitor and simulated ones: [hub-page.md](hub-page.md).
4. Enforcement of the connection policy (BL500), before any remote code; D66's helper and D76's worker entry files are part of it (D78).
5. The remote link (push, Noise, resume) and the receiver in Python, then Rust (`helper/`, D56).
6. The bench as a source, once it logs (bench plan).
