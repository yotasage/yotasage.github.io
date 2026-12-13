# Log hub: the reviews and what came of them

Two other LLMs reviewed the plan on 2026-12-11/12 and answered three follow-up rounds on 2026-12-13, given the folder `docs/log-hub/`, `docs/connections/policy.md`,
the site's hard rules and background docs of the serial monitor, the bench and the Python playground. Their answers
are kept by the owner (`Downloads\Reviewers\`), not in the repo; this file records what they found and what the owner
decided (plan D51–D81, open O10 and O11).

| Reviewer | Checked primary sources | Main point |
| --- | --- | --- |
| Gemini 4 Neon (review and a follow-up) | No (first answer); the follow-up cites Chromium source, the HTML spec and the Noise spec | 20 findings; the shared origin with the Python playground, the handshake, enforcement gaps, tunnels' `Host`, timers in a hidden tab |
| Fable 5.2 | Yes, named per finding | 25 findings; the tab-to-tab traffic is open to the Python playground's code; token leaks through Edge's cloud spell check; unattended runs and the token's lifetime |

## Accepted as a block (D59)

Both reviewers agreed on these, and so did Claude; the owner accepted them as a whole on 2026-12-13.

- **Handshake:** exactly `Noise_NNpsk0_25519_AESGCM_SHA256`: X25519 only (Web Crypto X25519 in Chrome and Edge 133,
  Firefox 130, Safari 17), a version in the prologue, the pre-shared key from the token by a labelled hash, an empty
  first payload, the receiver acting on nothing before the first transport message decrypts, and every later message
  (data, `have`, `ack`, events) sent as a Noise transport message. A browser without X25519 gets a clear "too old"
  message. Python builds it on `cryptography` (or the tested fallback, D57); Rust may use `snow` (≥ 0.10.2,
  RUSTSEC-2026-0626) to cross-test. NNpsk0 lets the receiver drop a scanner's first message without doing any key
  exchange.
- **Keep-alive in a hidden tab:** the receiver sends WebSocket protocol Pings every 20–25 s, which Chromium's network
  service answers without the page (Gemini cited `net/websockets/websocket_channel.cc`); no timers on the hub page's
  main thread (a hidden page's chained timers run once a minute, from 60 s after hiding in current Chromium); flow
  control by a window of unacknowledged chunks, not by polling `bufferedAmount`; the receiver's silence limit well
  above a minute. Dedicated-worker throttling is an experiment in Chromium (`kDedicatedWorkerThrottling`): measure.
- **Resume:** a random 128-bit id per file; `have` carries a hash of the receiver's last few kB, checked before
  sending; only flushed, whole-record bytes are sent; one rule, `offset == held`; at start-up the receiver trims an
  unsaved tail back to its saved count and fails loudly if a file is shorter; one output folder per token
  *(superseded in the second round: the folder belongs to the run, and files continue by id across consents)*; a new
  authenticated connection takes over from the old one *(only after its first sealed message decrypts, D71)*; if a receiver reports less than it already acknowledged, the
  tab stops and asks; files in scope are never pruned before they are acknowledged, and a full storage is reported.
- **Guards:** two profiles, the bench helper (loopback `Host` only) and the receiver (the public host name the visitor
  configures, since tunnels pass it on); a connection cap, a pre-authentication timeout, a handshake rate limit;
  control characters stripped from names before they are printed.
- **Tab to tab:** one Log hub tab at a time (`loghub-alive` with `ifAvailable`); messages carry
  `(sourceId, epoch, seq)` so a reloaded source is recognised; batches (50–100 ms or 32 KiB) sent from the source's
  worker, since the page's per-frame batching stops in a hidden tab; a clock pair with each batch, and the hub measures
  each source's clock offset (tabs drift about 22 ppm against the wall clock); bus messages carry a version, and the
  link's code is loaded at consent so a site update during a run does not break it.
- **Security policy** (minimal, without touching scripts): `connect-src 'self' blob: data:`, `img-src`, `media-src`,
  `font-src` limited to the site, `frame-src 'none'`, `object-src 'none'`, `form-action 'self'`, `base-uri 'self'`,
  `worker-src 'self' blob:`; the Log hub's `connect-src` adds `wss:` only, and at consent a second, narrower policy
  naming the one approved host is added (browsers enforce a later meta policy too; measure). The remaining gaps are
  written down: a meta policy cannot stop navigation, `dns-prefetch` or `RTCPeerConnection`, and does not reach a
  worker loaded from a URL (a `blob:` worker inherits the page's policy by the HTML spec's policy-container rules,
  which Claude's research had read wrongly; measure).
- **Build check:** also bans `WebTransport` and `fetchLater`; scans the built files, workers included; flags any
  `fetch` or `XMLHttpRequest` whose address is not written out in the code, outside a short list of the site's asset
  loaders *(this `fetch` rule is superseded by D66 and D76: one helper that checks the address at run time, vendor code
  in tiers)*.
- **Shared-PC hygiene:** the token field has `spellcheck="false"` and `autocomplete="off"`, no form, and is cleared
  after the handshake *(now: the moment the visitor confirms, policy C7)* (Edge's Microsoft Editor otherwise sends typed text to Microsoft; to measure); typing the token
  from a phone is recommended, since a paste stays in Windows' clipboard history; a "Leaving this computer" action
  clears the logs and the remembered address, and says which permissions to remove by hand; warnings about browser
  extensions and next to "Remember address"; the log of what was sent is kept in memory only.
- **Smaller fixes:** C10's sentence (someone with the address and token can *send* to the receiver; to *read* the data
  they must also be on the path, as a tunnel operator is, who sees sizes, timing and addresses and can drop data);
  nothing from a link fills the dialog and the token is never filled; host names shown in ASCII; receiver file names
  readable (`0001_<slug>.<ext>`, a fixed list of extensions); the token as 25 random Crockford base32 characters plus a
  check character that catches swaps (125 bits) *(now a kind letter, 24 random characters and the check: 120 bits, D72)*; a rule for how many protocol versions the hub keeps speaking; the
  research notes' errors corrected when they are next edited (Caddy is Apache-2.0 and needs only port 443 or none with
  DNS-01; Cloudflare's tunnel ends TLS at its edge; its "100 s" idle limit is not in its docs; the guide's "paste, do
  not type" goes).

## Decided with options (D51–D58)

Keep the hub tab (D51); move the Python playground to its own origin (D52); a feed starts by a click in the source
tool (D53); push only (D54); captures builder without raw (D55); Python receiver first (D56); `websockets` always and
`cryptography` with a tested fallback (D57); alerts at home (D58). Where the reviewers disagreed: Gemini wanted the
pure-Python fallback deleted; Fable showed it may be the only path on PCs with Smart App Control, so it stays and is
tested as primary code.

## For the open questions

### O10: an origin of its own for the Python playground

A separate repository works when it has **its own custom domain** (a different host); served at
`yotasage.github.io/<repo>` it does not.

An origin is scheme, host and port. Every GitHub Pages site of the account, including project repositories
(`yotasage.github.io/<repo>`), has the origin `https://yotasage.github.io`, so another repository alone changes
nothing. Ways to a separate origin:

- **A GitHub organisation** (free, owned by the same account): its Pages site is `https://<org>.github.io`. Because
  `github.io` is on the Public Suffix List, it is a separate *site*, not only a separate origin. The site's build
  would publish the playground's export there (a workflow in this repo pushing to the organisation's repository with a
  deploy key, or that repository building from this one).
- **A custom domain** for the playground (for example `python.<domain>`, if the owner has a domain, as a named
  Cloudflare tunnel needs).

Either way: the playground's card links to the other address; its Scratchpad and settings start empty there (an
export and import, or a note); the self-hosted Pyodide files move with it; the serial monitor's Python devices (T5)
would run in a frame from that origin and talk to the serial monitor by `postMessage`.

### O11: WebSocket or HTTPS `POST` per chunk

| | WebSocket | `POST` per chunk |
| --- | --- | --- |
| Fit with the encrypted session | Natural: one handshake, then numbered messages both ways | The session must span requests: a session id and counters in each request, sent one at a time |
| Receiver to tab | Can answer at once (`ack`, alarm, stop) | Only in replies to the tab's requests |
| Hidden tab | Kept alive by the receiver's protocol Pings, answered by the browser | Nothing to keep alive; each request stands alone |
| Tunnels and proxies | Idle limits and edge restarts drop it; reconnecting is the normal path | Plain HTTPS, which every proxy and filter passes |
| Receiver code | A WebSocket library (`websockets`, `tokio-tungstenite`) | Any HTTP server, plus CORS: the browser sends a preflight `OPTIONS` before each kind of request |
| Cost | Low overhead per chunk | A request per chunk, about a second of latency through a tunnel (unmeasured) |

Choose the WebSocket if the reach test shows it survives the lab network and a hidden tab; choose `POST` if tunnels
or the university's network drop WebSockets. The reach test (D60) measures both.

### O12: the token's lifetime, as the visitor sees it (decided: D63, chosen on the receiver, one consent by default)

At home the receiver shows a token; at the lab the visitor opens the Log hub, clicks to send, and types the token.
Suppose the lab tab is reloaded or discarded during the night and someone has to click it the next morning:

- **One receiver session (one run, ending when stopped at home or after, say, 7 days):** the next morning the visitor
  clicks to send again and types the same token. Works from the lab.
- **One consent:** the old token no longer works, and a new one is only shown at home: the visitor cannot restart
  from the lab (unless several tokens were noted in advance).
- **One long-lived token per receiver:** like the first, and it never runs out; it can be kept in a note.

Security: the token only proves the lab tab to the receiver and keys the handshake; each connection gets fresh keys,
so a token leaked later does not open data sent earlier. Someone who learns the token *and* the address can send to
the receiver (limited by its quota) and, if they also sit on the path as a tunnel operator does, pose as the receiver
to the lab tab. A token typed on a shared PC may leak (extensions, a camera, Edge's spell check), so the shorter it
lives the smaller that window: a run-long token limits a leak to one run and ends with it; a per-consent token is the
safest but unusable after a discard; a long-lived token stays dangerous until the visitor notices and changes it.

### O13: peer mode (decided: cut, D62)

A direct connection between two browsers (WebRTC): the lab tab would talk straight to a tab of the site on the
visitor's own PC or phone, with no receiver program and no tunnel. Setting it up means typing two long codes by hand,
one each way; without a public helper server (STUN) it works only when both machines are on one network that lets
them see each other, which campus networks rarely allow; and every dropped connection needs a new exchange. It is
also the one kind of connection no security policy can block, so as long as it exists the build check cannot ban
`RTCPeerConnection` everywhere. Both reviewers would cut it.

### O14: a strict default policy with hashes, besides the work (decided: D64, in two parts)

Adding `default-src 'self'` and a `script-src` with build-time hashes of the inline scripts would stop injected code
from loading or running scripts, the strongest step against a cross-site scripting bug. Its costs besides the work:

- **Fragility:** every new inline script, and every library that uses `eval` or `new Function`, breaks its tool on
  the live site until it is hashed or allowed; the build must compute the hashes after `next build`, also in the
  GitHub Actions workflow, and a check must fail on any policy violation in every tool's browser run.
- **Exceptions that weaken it:** WebAssembly needs `'wasm-unsafe-eval'`; pdf.js must run with `isEvalSupported: false`;
  some Emscripten builds (Ghostscript) or other libraries may need `'unsafe-eval'`, which removes much of the gain on
  their pages; styles need `'unsafe-inline'` anyway (React's server-rendered `style` attributes, KaTeX).
- **Testing:** every tool's harness must run its pages with the policy and treat a violation as a failure.

## Second round (2026-12-13)

Both reviewers answered `FOLLOW-UP.md` with the code they had asked for (`workerClient.ts`, `origin.ts`, `coi-sw.js`,
`check-repo.mjs`, `journal.ts`, `recover.ts`). Fable built a Next.js 16.5 Pages Router export and searched today's
releases of the site's libraries; Gemini checked Chromium and pdf.js history live and answered Claude's questions.
Claude checked the site's own files where a claim depended on them.

### Agreed by both, or checked, and taken into the plan unless the owner objects

- **Wording fixed** where the docs contradicted decisions (Fable's list): plan steps 5 and 7, D33's reason, O10; policy
  C3, C4, C6, C7, C8 and E1; the link draft's header.
- **Timers:** "no timers on the page" means timed actions (back-off, C9's end time, banner clocks) are driven by
  worker ticks. Current Chromium throttles a *loaded* hidden page's timers after **60 s**, not 5 minutes
  (both reviewers; the flag `kQuickIntensiveWakeUpThrottlingAfterLoading` and "M109" are Gemini's); Edge measured 5 minutes in 2026-12; the reach
  test measures the lab's browser.
- **Navigation:** Next's client-side `<Link>` keeps the first page's document and its meta policies, and policies only
  add up. So links into and out of a page with its own policy (Log hub, bench, Python playground) are full page loads
  (`<a href>`), and the hub refuses to open its dialog unless its own strict policy is in the document. The narrowing
  policy added at consent cannot be removed: choosing another receiver means reloading the tab.
- **Policy placement:** the meta policies are inserted after the build into every `.html` in `out/` (`404.html`
  included), after the charset meta and before the first script, and the build fails on a page without one. Hashes are
  computed last, per page and per build: a default (Turbopack) build has one inline chunk-list script per page; the
  site's `_document.tsx` adds a theme script on every page (Claude checked), best moved to a file. No
  `'strict-dynamic'`. The harness runs on the export and fails on any `securitypolicyviolation`.
- **Libraries under the cheap script rule (D64):** pdf.js 6.x needs no `eval` on the page (its worker has one
  `new Function`, exempt as a worker loaded by URL; Claude checked `public/pdfjs/`); Ghostscript's glue has none
  (Claude checked `public/pdf-wasm/gs/`); occt-import-js builds its bindings with `Function` but runs in a URL worker;
  Tesseract.js starts a `blob:` worker, which inherits the page policy, and already loads from `/ocr/`; h5wasm
  (0.10.3, past its fix), zxing-wasm, three.js and KaTeX need none.
  *Corrected by M21 (2026-12-13, [notes-M21.md](notes-M21.md)):* occt-import-js is started from a `blob:` today
  (`lib/viewer3d/occt.ts`), and that start fails under the policy (measured), so it moves to a URL worker;
  pdf.js 6.5.438's worker shows no `Function` (read, not run); the EM simulation's FDTD worker uses `new Function`
  (read, not run); the theme script keeps one hash over every page and build and need not move to a file.
- **Resume, from the journal code:** the journal only appends and recovery never rewrites bytes, but the Log hub needs:
  a flushed watermark (`readable()` counts unflushed bytes, and a failed flush clears the dirty flag); never
  `entry.bytes` (up to a second old); one record-boundary rule shared with recovery's `keptLength`; an "awaiting link"
  flag that `prune`, `forget` and discard respect (a visitor's delete sends an "abandoned" event); keeping sessions
  whose manifest cannot be read (a full disk can break both slots); a random 128-bit file id as an optional field;
  recovery of the hub's own journals truncating the torn tail on disk (Gemini's; fine, says Fable, as long as nothing
  beyond the kept length was ever sent), and the sender capping reads anyway. On the
  receiver: the output folder belongs to the run at home and files continue by id across consents; a lab file shorter
  than the receiver's copy, or a tail-hash mismatch, starts a new file id with a visible marker; an `ack` never deletes
  anything.
- **Restored items** Claude had dropped from the first round: an E3 test in which another same-origin context forges
  hub messages; a 48–72 h soak on a lab-like PC before unattended runs are called supported (the reach kit's long test
  is 20 minutes); Edge's default discard of a tab left in the background across three browsing sessions; a line in the
  policy's limits that E1, `isTrusted` and the consent object stop the site's own mistakes, not injected code;
  measuring the bus's memory growth (M4).
- **Token details:** a canonical form (the decoded bytes, not the typed text) with a test vector; the token's kind as
  its first character, covered by the check character and bound into the Noise prologue
  (`protocol_version || token_kind`), so the receiver and the lab tab must agree on it. A thief with the token before
  the visitor confirms can block the link and write junk into the output folder (within the token's quota); to read
  anything they must also sit on the path.
- **O11:** both now choose the WebSocket unless the reach test shows the lab drops it; the framing stays
  transport-neutral (handshake, then ordered sealed frames) so `POST` can be added later; with `POST`, any failed
  request would need a new handshake.
- **O10 and T5:** publish the playground at the root of the new origin (every path in `origin.ts` and `coi-sw.js` is
  absolute); carry every asset (the service worker's `ALLOWED_PREFIXES` is the inventory) and the licences page; leave
  a stub at the old `/python/main` that unregisters the old service worker, offers an export and links on; move data by
  export and import, never a live bridge between the origins; let the new origin's repository build from this public
  one, so no push key is stored here. T5 in a frame from that origin is sound with: a constant `src`,
  `sandbox="allow-scripts allow-same-origin"`, no delegated permissions, `event.origin` and `event.source` checked,
  a `MessageChannel` after the first checked message, the frame's output treated as data, `frame-src` for that one
  origin on the serial page; no `SharedArrayBuffer` there (JSPI or async, Stop kills the worker). A service worker in a
  third-party frame is partitioned and fragile; a host page with a strict meta policy starting a `blob:` worker
  (which inherits it) may be the sturdier design: measure. Either way a framed T5 host needs a path of its own:
  `public/python/coi-sw.js` (line 105) sends `frame-ancestors 'none'` on every `/python/` navigation, and BL505 covers
  only `?net=`.
- **E1's implementation:** parse with the TypeScript compiler rather than today's comment stripper (it does not know
  regex literals); ban the names wherever they appear (identifier, property, string), and add `BroadcastChannel`,
  `SharedWorker` and `navigator.locks` (allowed in one bus module), `WebSocketStream`, `importScripts` and
  `serviceWorker.register`; scan `public/` and the build output in a post-build script in the deploy workflow, as a
  ratchet with a committed allow-list per vendor folder; fixture files that must fail, so the gate cannot rot.

### Found in the Python playground as it is today

- The gate in `lib/python/workerClient.ts` (around line 278) blocks only when a status arrived and says "unconfirmed";
  a missing status leaves it open. Treat a missing status as unconfirmed (BL504).
- `public/python/coi-sw.js` (around line 121) honours `?net=` from any window client, nested frames included; force
  Off unless the client is a top-level window (BL505).

### Where the reviewers differed (decided: D65, D66, D69)

- **After the first handshake:** Gemini binds a one-consent token to the first `consent_id` the tab sends; Fable has
  the receiver hand the tab a random 256-bit resume secret in the first sealed message, spends the token, and runs
  later reconnects with that secret as the pre-shared key (a reload loses it, so a new consent is needed). Fable's ends
  the typed token's exposure at the first handshake.
- **Limits for the longer token kinds** (Fable, Gemini similar): an absolute expiry, an idle expiry, a byte and file
  quota, the last use shown at home, a fresh consent ending the previous session with an alert, and "until changed"
  capped at about 30 days; say plainly that a leaked long token plus a party on the path can read every later session.
- **`fetch` in E1:** Gemini flags any `fetch` whose address is not a literal, outside an allow-list of asset loaders;
  Fable bans `fetch` and `XMLHttpRequest` outside one helper that checks same-origin, `blob:` or `data:` at run time,
  since the literal test would flag nearly every asset loader.

## Third round (2026-12-13)

Both reviewers answered `ROUND-3.md`: is the second round recorded rightly, what is still inconsistent, the holes in
D69, a compact specification of the link, vendor code under D66, and what still blocks the work.

### Checked live

- **Fable** wrote a reference implementation of the handshake from its own step list; it reproduces the published
  `Noise_NNpsk0_25519_AESGCM_SHA256` vector (snow's `tests/vectors/cacophony.txt`), handshake hash and four transport
  messages included.
- **Fable measured the meta policy** in headless Edge 159, Chrome 158 and Firefox 162 on the owner's PC, over
  `http://127.0.0.1`, the same in all three:

  | Context | Fetch to another origin | Fetch to own origin | `new Function` |
  | --- | --- | --- | --- |
  | Page | blocked | allowed | blocked |
  | Worker from a URL | **allowed** | allowed | **allowed** |
  | Worker from `blob:` (inline, `importScripts` or module) | blocked | allowed | blocked |

  A meta policy inserted later blocked `fetch` and `WebSocket` to a host the first policy allowed, and `blob:` workers
  started afterwards inherited the narrowed policy. Not measured: Safari, an `https:` origin, a `blob:` worker started
  before the narrowing. So the two "measure" notes in the first round's security-policy point above, and the two in the
  policy, are settled for these three browsers.
- **Gemini** checked the Noise specification (rev 34) for `NNpsk0`'s token order and the AES-GCM nonce format.

### Corrections to this file and the docs (made)

- This file: the thief sentence, whose the flag name and the tail truncation are, `frame-ancestors 'none'` in
  `coi-sw.js`, and the first round's points that later rounds superseded (marked in place).
- Plan: D63 against D69 (reconnects use the resume secret); "amended" notes on D14, D16, D32, D37, D40, D43, D50; the
  second round's agreed list accepted by number (D70); the steps (a step 0, D55 for D37, the engine map as done).
- Policy: E1 no longer lets the link module `fetch` an absolute address and names `BroadcastChannel`, `SharedWorker`,
  `navigator.locks`, `WebSocketStream`, `importScripts` and `serviceWorker.register`; C7 says how long a token lives,
  when the field and the memory are cleared, and names the resume secret; C6 says another receiver needs a reload; the
  limits say one connection per session.

### D69's holes (Fable) and what came of them: D71

A lost first message would strand the tab (so: a two-step commit; Gemini reached the same case and proposed a grace
window with its `consent_id`, which the two-step commit replaces); a receiver restart would end the link (so: the
session state is saved before the secret is sent; the same disk holds the logs in clear); a recorded first handshake
message could be replayed to take over (so: take-over waits for the first sealed message); the receiver must know which
key to try (so: a cleartext header that is also the prologue); the secret's lifetime was undefined (so: until the
link's end, Stop, the kind's expiry, a newer commit or revocation); no rotation; a rejected resume looks like a network
fault and can be forged by the path (so: stop retrying after about ten minutes of rejections and ask for a new
consent). "Ends a typed token's exposure at the first handshake" holds only for the one-consent kind (D69's wording
fixed).

### The specification: D75, [protocol.md](protocol.md)

Both wrote one. They agree on the pattern, the empty handshake payloads (48-byte Noise messages), verifying the first
message's tag before any key exchange, rejecting an all-zero X25519 result, nonces of four zero bytes and a 64-bit
big-endian counter, a hash of the receiver's last 4,096 bytes, `offset == held`, and reconnecting for new keys long
before a counter runs out. They differ in the token (Fable: 27 characters with a kind letter, ASCII canonical bytes;
Gemini: 26 characters with the kind packed into the first one, 16 canonical bytes), in whether the header is sent
(Fable sends it; Gemini's prologue is not on the wire, so the receiver could not tell a resume from a consent), in the
resume key (Fable hashes it with a label; Gemini uses the secret raw) and in the messages (Fable: a `FILE` and `HAVE`
per file, `CONFIRM` and `COMMITTED`; Gemini: every file listed in one `HELLO`, a `READY`). The owner chose 26
characters with a kind letter (D72) and Fable's as the base; protocol.md lists what it took from Gemini and what Claude
added in the merge, for the last check.

### Vendor code under D66: D76

Gemini: first-party code strictly through the helper; vendor adapters with root-relative paths; vendored code never
patched, guarded by the post-build ratchet, the page's policy and the harness's request check. Fable: the same ratchet
is necessary but nothing at run time stops a URL worker, so three tiers (the page's `connect-src`; `blob:` workers
that inherit it; an entry file that wraps the network APIs for the URL workers that remain, which catches mistakes and
default CDN paths, not hostile code).

### What still blocks the work (both lists, merged)

1. The reach kit's long test held no Web Lock and had no hidden-tab `POST` and no pass criteria written beforehand:
   fixed in the kit before the lab run.
2. The step-1 measurement list was out of date: rewritten (D77).
3. The bundler: the build stays on Turbopack (D80).
4. Before step 2: the journal's needs for resume in the L-steps (D70).
5. Before step 4: the size and order of D66's move: counted, and kept in step 4 (D78).
6. Before step 5: protocol.md frozen and the vectors generated; the receiver's state file (proposed in protocol.md);
   the Python playground's move (O10).

A 48–72 h soak gates the words "unattended runs are supported", not step 1.

Fable's two scripts (the handshake reference and the policy measurement) are kept unchanged in
`scripts/harness/log-hub/protocol/` and `scripts/harness/log-hub/csp/` (D79).

## Fourth round: the last check (2026-12-13)

Both reviewers answered `ROUND-4.md` on [protocol.md](protocol.md) as merged, the two-step commit, the token vectors
and whether their third-round answers were recorded rightly.

### Checked live

- **Fable** recomputed all token vectors in Python (the same values) and ran the handshake in Web Crypto in headless
  Edge 159, Chrome 158 and Firefox 162: all three reproduce the published Noise vector and the first token row
  (`scripts/harness/log-hub/protocol/wc.mjs`, kept unchanged). It ran the reach kit's `test.mjs`: 27 of 27.
- **Gemini** checked the check characters by hand (three rows); it could run no code, so it did not verify the SHA-256
  values.

### What they found, and what came of it: D81

Both: the handshake and the message set are right; the gaps were in states and limits. Both walked the two-step
commit (a drop and a receiver crash at each step, a `B` or `C` token with a pending session beside a committed one,
someone else holding the token) and found no stranded end and no wrongly accepted key once the corrections below were
in. One loss is accepted: a reload between the receiver's commit and `COMMITTED` spends a one-consent token the visitor
never saw working.

Taken into protocol.md (its section 11 says which came from whom): `CONFIRM` only as the second sealed message; a
pending session's expiry and its connection closed when replaced; the fallback to the token; dead tokens tried, since
as written "spent" (4403) could never be sent; a run id in `WELCOME`, because "held below an acknowledged count" would
misfire when a new run starts at home; durations on the wire, since a lab PC's clock may be far off; `null` for a
one-consent token's expiry; `BYE expired`; the liveness rule on `ACK` progress (as written, a slow uplink would have
reconnected forever); `name` in bytes; the `format` and `health` lists closed; a limit on unfinished handshakes;
per-connection order; strict header checks; exact lengths; durable counts in an append-only log; an alert at every
commit; more vector rows. The documentation agent that revised the engine steps added: a record longer than one `DATA`
is sent in several, and only the end of what has been sent must be a record's end.

Where they differed: the pending session's life (10 or 15 minutes: 15, longer than the tab's ten minutes of retries);
the connection cap (drop the oldest unfinished handshake, or a separate limit: both); `format` (`jsonl` or `json`: the
engine's own name, `json`); the receiver's state (Fable: counts out of the state file; Gemini: write order and the
rename on Windows: both).

Fixed in the other files: plan step 1 names M1–M21, D73 counts a run from when its token was made, D23 is marked as
amended; policy E1 lets `navigator.locks` be used by the logging engine too, bans `SharedWorker` everywhere, wraps
the worker's network APIs on the prototype too, and names the one case in which the link module could `fetch`.

### Still the owner's

- **The idle limit** (answered by D83: 96 h). D73's 48 h without use would end a one-run token over a weekend with the link down (Friday
  evening to Monday morning is 64 h), the very case that kind exists for. Fable would use 96 h. Both agree it must
  count only while no connection is open (taken in).

### For later (not blocking)

A rate limit on `health` events so a flapping source cannot flood the notifications at home; Safari and an `https:`
origin are still unmeasured.
