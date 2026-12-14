# Connections outside the site: policy

The site's rule is that **files the visitor gives a tool never leave the device** (CLAUDE.md). On 2026-12-11 the owner
set the direction for exceptions: a few named tools may connect to an address or program **the visitor chose**,
but only when the person at the keyboard and mouse has clearly agreed, only while it is plainly visible, and in a
way nothing else can start. It is not an exception to "no server": the site stays a static export and no feature of
the site needs any server to work.

| | |
|---|---|
| Owner's direction | 2026-12-11: allowed only if extremely safe, clearly visible while in use, and impossible to start without explicit approval from the person at the machine; remote sending only from the Log hub ([../log-hub/plan.md](../log-hub/plan.md) D1) |
| Status | **Approved by the owner 2026-12-11** (Log hub plan D14–D23), **extended 2026-12-13** after three review rounds (D52, D59, D69–D76: C2, C5, C7, C10, C11, E1, E2 and the limits). Nothing is built |

## Which tools may connect, and to what

A tool is added to this table only by the owner. Anything not in the table makes no connection beyond the site's
own origin.

| Tool | Connects to | Why | Plan |
| --- | --- | --- | --- |
| Python playground (at its own origin `https://python.yotasage.com` since 2026-12-14, built from this repository) | Hosts the visitor allows for one page load (network modes Package index, Selected hosts, Everything; off by default) | Installing packages, code that fetches data | [../python/security.md](../python/security.md), D13 |
| Lab bench (planned) | A helper program on the same computer, `127.0.0.1` only | Instruments a browser cannot reach | [../bench/plan.md](../bench/plan.md) D2, D5 |
| Log hub (planned) | A receiver the visitor runs on a computer of their own, at an `https:`/`wss:` address they type. Sends only (peer mode by WebRTC was cut, Log hub plan D62) | Collecting logs from a machine the visitor cannot install on or sign in to | [../log-hub/plan.md](../log-hub/plan.md), [../log-hub/remote-link.md](../log-hub/remote-link.md) |

The serial monitor and the lab bench feed the Log hub tab to tab on the same site; neither connects to a remote end
itself (Log hub plan D1, D3, D5).

## The rules

**C1. Off by default, every time.** A connection starts only from a click (or key press) on the tool's own button,
in that tab, on that machine, followed by a confirmation dialog. Each page load starts with every connection off.

**C2. Nothing else can start one.** Not a link or its parameters or `#hash`, not stored settings, a session file or
anything imported, not another tab (`postMessage`, `BroadcastChannel`, storage events), not the other end of a
connection, not a script, macro, trigger or Python code the tool runs, not crash recovery after a reload. Stored
settings may at most *fill in* the address field (never the token, and nothing from a link), and the dialog still has
to be read and confirmed; the host name is shown in its ASCII form, so look-alike letters show. Synthetic clicks are
refused (`event.isTrusted`), and a page inside a frame does not show the tool or the dialog at all
(`window.top !== window.self`), since GitHub Pages cannot send `frame-ancestors` and a framed page could be
clickjacked. A stored address is harmless only because the tab verifies the receiver in the handshake before
sending anything.

**C3. The dialog says exactly what happens.** It names, in plain words: the full address (host name in large
type), whether data goes out or comes in (the Log hub only sends; the receiver can only acknowledge), which files or data
are shared, how long the link may last and what kind of token it is, that it can be stopped at any time, and any third
party the link passes through (the tunnel the address belongs to, for example). The confirm button is not the default button and is enabled only after a short delay
(about 1 s), so a stray Enter or a double click cannot confirm it.

**C4. The scope is fixed at consent.** The other end can only receive what the visitor chose. It can
never widen the scope, start or stop anything, send to a device, change a setting, or read anything else.
Messages form a closed list; anything unknown or malformed ends the link. Adding something to the scope asks again.

**C5. Plainly visible while on.** A banner fixed at the top of the tool that cannot be folded, hidden or covered by
the tool's own panels or dialogs, with the address, the mode, what is shared, bytes sent and received, the last
contact, and a **Stop** button. The tab title starts with a marker (for example `● Sharing ·`) and the tab icon
changes, so it shows from other tabs. System notifications say when a link starts and ends; the permission is asked
only on the click that starts a link, and without it the link works the same, with one line in the banner saying
notifications are off and where to turn them on. A log of what was sent and when is one click away, kept in memory
only, so it leaves nothing on a shared computer.

**C6. Stop is one click and final.** Stop closes every connection at once, with no question asked,
and forgets the credentials. Anyone at the machine may press it. Closing or reloading the tab is also a stop: the link
never resumes by itself after a reload, even when the tool's loggers do. A stop does not lift the narrowing policy
added at consent (E2): sending to a different receiver needs a reload of the tab.

**C7. Credentials stay in memory and are never sent.** A token made by the receiver is typed or pasted into the dialog
and never stored. How long it lives is chosen at home (one consent by default, or one run, or until changed, 30 days
at most; Log hub plan D63, D73) and its kind is shown in the dialog. It is **never sent**, not even inside TLS: a
tunnel that ends TLS would see it and could derive the end-to-end key. It only proves itself in a handshake with a
fresh key exchange per connection (Log hub plan D32, D59: `Noise_NNpsk0_25519_AESGCM_SHA256`; its form is D72). After the first handshake the receiver
hands the tab a random resume secret, kept in the tab's memory only, and reconnects after a network drop use that
secret; once the receiver has confirmed it, the tab wipes the typed token from its memory too (D69, D71). A reload
loses the secret, so the link needs a fresh consent.
Nothing secret goes in a URL, which servers and proxies log. The token field turns off spell check and autofill
(`spellcheck="false"`, `autocomplete="off"`; Edge's Microsoft Editor otherwise sends typed text to Microsoft), is not
a form, and is cleared the moment the visitor confirms (before the handshake, so a failed one leaves nothing); the guide recommends typing it from a phone, since a paste stays in
Windows' clipboard history. The address may be
remembered on this browser only when the visitor ticks a box (next to it: "Leaves your receiver's address on this
browser: do not tick on a shared computer"), and is shown again in the next dialog for review.

**C8. Encrypted, and only where the visitor said.** `https:` and `wss:` only (plain `ws:` only to `127.0.0.1` for a
helper on the same computer). Data to a remote receiver is also encrypted end to end inside a Noise handshake
(`Noise_NNpsk0_25519_AESGCM_SHA256`, keys fresh for each connection, the token only as the pre-shared key), so a
tunnel that ends TLS on its own servers cannot read it. Any HTTP request a link makes refuses redirects to another
host. No third party is contacted unless the dialog named it.

**C9. Limits.** A link has an end the visitor picks in the dialog (default: when the shared loggers stop), a
maximum rate, and a maximum message size; the page shows the time left.

**C10. Honest words.** The tool's status note and `howto.md` explain what the link does and what the other end sees;
that someone with the address and token can *send* to the receiver, and to *read* the data must also sit on the path,
as a tunnel operator does, who sees sizes, timing and both addresses and can drop data; that browser extensions on a
shared computer can see the page, the token included; and that sleep, logout or a discarded tab stop the logging and
the link until someone at the machine clicks again.

**C11. Leaving this computer.** A tool with a link has a "Leaving this computer" action that stops any link and clears
its logs and the remembered address from this browser, and says which permissions (notifications, persistent storage)
to remove by hand.

## Enforcement

The rules are only as good as the guarantee that no other code path opens a connection. Steps, in order:

- **E1. One module opens every connection.** `lib/link/` (name to confirm) is the only place in the code allowed to
  call `new WebSocket`, `WebSocketStream`, `WebTransport`, `EventSource`, `navigator.sendBeacon` or `fetchLater`;
  `RTCPeerConnection` is banned everywhere (peer mode was cut, Log hub plan D62). `SharedWorker` is banned everywhere too (D38). `BroadcastChannel` is
  allowed in one tab-to-tab bus module only, `navigator.locks` there and in the shared logging engine (`lib/logging/`,
  whose journals hold a lock per session), and `importScripts` and `serviceWorker.register` only where listed by path. The site's own code (`pages/`, `components/`, `lib/`) calls `fetch` and
  `XMLHttpRequest` only through one helper that checks at run time that the address is the site's own, `blob:` or
  `data:` (Log hub plan D66), `lib/link/` included (a `POST` transport for the link, should O11 ever choose one, would be
  the one named exception, under C8's rule on redirects); the check parses the code with the TypeScript compiler and bans the
  names wherever they appear (identifier, property or string). Vendor code is handled in tiers (D76): on the page it is
  confined by E2's `connect-src`, so vendor folders are exempt from the ban by path, each with its reason; a vendor
  worker is started from a `blob:` URL where it can be, since such a worker inherits the page's policy (not
  occt-import-js or the EM simulation's FDTD worker, which make code with `Function`: occt's worker is a `blob:`
  worker today and moves to a URL worker with the site's entry file; pdf.js 6.5's worker shows no `Function` and is
  checked in E2's step; measured in M21, Log hub notes-M21.md); a worker that stays a URL worker gets an entry file of
  the site's own whose first lines wrap or remove `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
  `importScripts` and `Worker`, on the prototype too (a wrapper on `self` alone is bypassed through
  `WorkerGlobalScope.prototype`). Libraries that fetch inside their
  own code are configured with root-relative paths (`locateFile`, `workerSrc`, `workerPath`, `corePath`, `langPath`, ...)
  so none falls back to a CDN, and a post-build scan of `out/` and `public/` (workers included) for these names and for
  absolute `http(s)://` and `ws(s)://` addresses works as a ratchet with a committed allow-list per vendor folder, so a
  library update that adds an address fails the build (the scan also meets the workers' TypeScript sources, which the
  export publishes as `.ts` files under `_next/static/media`). It opens a connection only with a consent object that its own dialog creates inside a trusted
  event handler. `scripts/check-repo.mjs` fails the build on any of those calls elsewhere (the Python playground's
  worker and the bench helper's transport are registered exceptions with their own gates, listed by path).
- **E2. A Content Security Policy on every page.** A `<meta http-equiv="Content-Security-Policy">` on every page with
  `connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' data:;
  frame-src 'none'; object-src 'none'; form-action 'self'; base-uri 'self'; worker-src 'self' blob:` plus `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`
  (blocks scripts from other sites; styles untouched, so Next.js, KaTeX and WebAssembly work as today). The 3D viewer's reader
  and the EM simulation's FDTD worker make code with `Function`; they run in URL workers (the reader is moved there)
  or their pages name `'unsafe-eval'` as their exception (D64). The Log hub
  page has the strict policy with build-time hashes for its inline scripts from the start (Log hub plan D64); the
  theme script keeps one fixed hash and stays inline (M21). The Log hub's `connect-src` adds `wss:` only, and at consent a second meta policy
  naming the one approved host is added (a later meta policy narrows the page and every `blob:` worker started
  after it, but not one already running: measured 2026-12-13 in Edge 159, Chrome 158 and Firefox 162 over
  `http://127.0.0.1` and `https://127.0.0.1`, M8 and M17). From a meta, `form-action`, `base-uri` and `img-src` (CSS
  backgrounds too) are enforced, `'self'` covers a WebSocket to the page's own host and port, and `worker-src 'self'
  blob:` refuses a `data:` worker (M17). The meta is written by the post-build step, never through `next/head`, and is
  never edited: Chromium takes a changed `content` as one more policy, Firefox ignores it; the bench's adds `ws://127.0.0.1:*`. The Python playground runs at its own origin
  since 2026-12-14 (Log hub plan D52) and its standalone build gets no such meta: its service worker already sets a
  policy per network mode, and the browser applies every policy at once, so a `'self'` would break its Package index,
  Selected hosts and Everything modes. On this site `/python/main` is a hand-over page and gets the meta like any
  page; `/python/harness`, the harness's engine page, registers that service worker here and is removed first (BL507). No browser enforces the `webrtc` directive. This needs a check of every tool that fetches its own assets, workers and wasm (pdf.js, OCR, Ghostscript,
  h5wasm, zxing-wasm, the 3D readers), so it is a step of its own with a full `npm run ui` run of every harness.
- **E3. Harness checks, both ways.** Every harness keeps its L1 check (every request stays on the site). A shared
  check for a tool with a link starts a local test receiver and verifies that a link opens only after the real click
  and confirmation, and that **none** opens from: a link with parameters, edited `localStorage`, an imported session,
  `postMessage` and `BroadcastChannel` from another tab, `button.click()` from script, the page inside an `<iframe>`,
  a reload while a link was on, and a message from the receiver asking for more scope; and a test in which another
  same-origin context forges tab-to-tab messages to the Log hub.
- **E4. Audit the existing exceptions** (Python playground network modes, the bench plan's helper) against C1–C11 and
  record the gaps as backlog rows; any change to how the Python playground works goes to the owner first.

## Limits of the guarantee

E1, the `isTrusted` check and the consent object stop the site's own mistakes; they do not stop code that has
already been injected into the page.

A `blob:` worker cannot resolve addresses from `/`; the start helper's wrapper does it for `fetch`, `importScripts`
and `XMLHttpRequest`, not for a native `import()` (M21).

A page's meta CSP does not apply to workers started from a URL, and GitHub Pages sends no headers, so E2 does not
stop a worker from connecting; E1's checks (including a scan of the built worker files) are the guard there, and the
Log hub keeps its connection on the page, never in a worker (Log hub plan R3, D33). No browser enforces the CSP
`webrtc` directive, so E1 is also the only guard against `RTCPeerConnection`. A worker made from a `blob:` URL
inherits the page's policy (measured 2026-12-13 in Edge 159, Chrome 158 and Firefox 162: the page and `blob:` workers
are blocked, a URL worker is not; the same over `https://127.0.0.1`; not measured: Safari). A meta policy cannot stop navigation
(`location.href`) or `dns-prefetch`.

A `blob:` worker already running keeps the policy it was started under, so the narrowing added at consent does not
bind it. A script that runs before the policy meta is read is not bound until then. After a client-side navigation
the document keeps the policies of the page it was loaded as and never gets the new page's own: whether a strict
policy is in force is asked with a probe (Log hub plan D70), not by looking for a meta (M17).

The Python playground runs at `https://python.yotasage.com` since 2026-12-14 (Log hub plan D52 and D82,
[../python/move.md](../python/move.md)): another origin and, with this site on `github.io`, another site, so a
visitor's Python code there shares none of this site's storage, `BroadcastChannel` or Web Locks. Left on this
site's origin: `/python/main`, a hand-over page that unregisters the old `/python/` service worker and forwards to
the new address, and, until BL507 removes them, the playground's files (`/python/`, `/pyodide/`) and
`/python/harness`, the harness's engine page. That page has no editor (Python starts there only from a script in
the page's own console) and is not linked or indexed, but it does run the engine with this site's storage in
reach, so it goes before the Log hub ships.

Browser extensions on a shared computer can read and change the page, the token field included; nothing on the page
can stop them, so C10's words say so.

Code already running inside the page (a cross-site scripting bug) could open its own connection; E2's policy narrows
what it could reach, and the tools' rule that received bytes never become markup keeps that door shut. A person
with the machine in front of them while a link is on can see the banner, press Stop, or read the page's memory with
the browser's developer tools: a token's life is chosen on the receiver, one consent by default (Log hub plan D63), only one connection per
session is accepted at a time, and the receiver can revoke the token and the session.
