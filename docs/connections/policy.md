# Connections outside the site: policy

The site's rule is that **files the visitor gives a tool never leave the device** (CLAUDE.md). On 2026-12-11 the owner
set the direction for exceptions: a few named tools may connect to an address or program **the visitor chose**,
but only when the person at the keyboard and mouse has clearly agreed, only while it is plainly visible, and in a
way nothing else can start. It is not an exception to "no server": the site stays a static export and no feature of
the site needs any server to work.

| | |
|---|---|
| Owner's direction | 2026-12-11: allowed only if extremely safe, clearly visible while in use, and impossible to start without explicit approval from the person at the machine; remote sending only from the Log hub ([../log-hub/plan.md](../log-hub/plan.md) D1) |
| Status | **Approved by the owner 2026-12-11** (Log hub plan D14–D23), as written below. Nothing is built |

## Which tools may connect, and to what

A tool is added to this table only by the owner. Anything not in the table makes no connection beyond the site's
own origin.

| Tool | Connects to | Why | Plan |
| --- | --- | --- | --- |
| Python playground | Hosts the visitor allows for one page load (network modes Package index, Selected hosts, Everything; off by default) | Installing packages, code that fetches data | [../python/security.md](../python/security.md), D13 |
| Lab bench (planned) | A helper program on the same computer, `127.0.0.1` only | Instruments a browser cannot reach | [../bench/plan.md](../bench/plan.md) D2, D5 |
| Log hub (planned) | A receiver the visitor runs on a computer of their own, at an `https:`/`wss:` address they type; or a peer by WebRTC with codes swapped by hand. Sends only | Collecting logs from a machine the visitor cannot install on or sign in to | [../log-hub/plan.md](../log-hub/plan.md), [../log-hub/remote-link.md](../log-hub/remote-link.md) |

The serial monitor and the lab bench feed the Log hub tab to tab on the same site; neither connects to a remote end
itself (Log hub plan D1, D3, D5).

## The rules

**C1. Off by default, every time.** A connection starts only from a click (or key press) on the tool's own button,
in that tab, on that machine, followed by a confirmation dialog. Each page load starts with every connection off.

**C2. Nothing else can start one.** Not a link or its parameters or `#hash`, not stored settings, a session file or
anything imported, not another tab (`postMessage`, `BroadcastChannel`, storage events), not the other end of a
connection, not a script, macro, trigger or Python code the tool runs, not crash recovery after a reload. These may
at most *fill in* the dialog's fields; the dialog still has to be read and confirmed. Synthetic clicks are refused
(`event.isTrusted`), and a page inside a frame refuses to connect at all (`window.top !== window.self`), since
GitHub Pages cannot send `frame-ancestors` and a framed page could be clickjacked.

**C3. The dialog says exactly what happens.** It names, in plain words: the full address (host name in large
type), whether data goes out, in (and what the other end may ask for or do), which files or data are shared, how
long the link may last, that it can be stopped at any time, and any third party the link passes through (a public
STUN server, for example). The confirm button is not the default button and is enabled only after a short delay
(about 1 s), so a stray Enter or a double click cannot confirm it.

**C4. The scope is fixed at consent.** The other end can only receive or ask for what the visitor chose. It can
never widen the scope, start or stop anything, send to a device, change a setting, or read anything else.
Messages form a closed list; anything unknown or malformed ends the link. Adding something to the scope asks again.

**C5. Plainly visible while on.** A banner fixed at the top of the tool that cannot be folded, hidden or covered by
the tool's own panels or dialogs, with the address, the mode, what is shared, bytes sent and received, the last
contact, and a **Stop** button. The tab title starts with a marker (for example `● Sharing ·`) and the tab icon
changes, so it shows from other tabs. System notifications say when a link starts and ends; the permission is asked
only on the click that starts a link, and without it the link works the same, with one line in the banner saying
notifications are off and where to turn them on. A log of what was sent and when is one click away.

**C6. Stop is one click and final.** Stop closes every socket and peer connection at once, with no question asked,
and forgets the credentials. Anyone at the machine may press it. Closing or reloading the tab is also a stop: the link
never resumes by itself after a reload, even when the tool's loggers do.

**C7. Credentials stay in memory and are never sent.** A token, new for each link session and made by the receiver,
or a pairing code is typed or pasted into the dialog and never stored. It is **never sent**, not even inside TLS: a
tunnel that ends TLS would see it and could derive the end-to-end key. It only proves itself in a handshake with a
fresh key exchange per connection (Log hub plan R1, R2, D32; its form is D50). Nothing secret goes in a URL, which
servers and proxies log. The address may be
remembered on this browser only when the visitor ticks a box, and is shown again in the next dialog for review.

**C8. Encrypted, and only where the visitor said.** `https:` and `wss:` only (plain `ws:` only to `127.0.0.1` for a
helper on the same computer). Data to a remote receiver is also encrypted end to end with a key derived from the
session token (AES-GCM by Web Crypto), so a tunnel that ends TLS on its own servers cannot read it. Redirects to
another host are refused (`redirect: 'error'`). No third party is contacted unless the dialog named it.

**C9. Limits.** A link has an end the visitor picks in the dialog (default: when the shared loggers stop), a
maximum rate, and a maximum message size; the page shows the time left.

**C10. Honest words.** The tool's status note and `howto.md` explain what the link does, what the other end sees,
and that anyone with the address and token can receive the data while the link is on.

## Enforcement

The rules are only as good as the guarantee that no other code path opens a connection. Steps, in order:

- **E1. One module opens every connection.** `lib/link/` (name to confirm) is the only place in the code allowed to
  call `new WebSocket`, `new RTCPeerConnection`, `EventSource`, `navigator.sendBeacon`, or `fetch`/`XMLHttpRequest`
  with an absolute URL. It opens a connection only with a consent object that its own dialog creates inside a trusted
  event handler. `scripts/check-repo.mjs` fails the build on any of those calls elsewhere (the Python playground's
  worker and the bench helper's transport are registered exceptions with their own gates, listed by path).
- **E2. A Content Security Policy on every page.** A `<meta http-equiv="Content-Security-Policy">` with
  `connect-src 'self' blob: data:` on every page except the tools in the table above, whose policy allows `https:` and
  `wss:` (and `ws://127.0.0.1:*` for the bench). The Python playground (`/python/`) is left out: its service worker
  already sets its own policy per network mode, and the browser applies every policy at once, so a site-wide
  `'self'` would break its Package index, Selected hosts and Everything modes. The `webrtc 'block'` directive where browsers support it (to be
  measured). This needs a check of every tool that fetches its own assets, workers and wasm (pdf.js, OCR, Ghostscript,
  h5wasm, zxing-wasm, the 3D readers), so it is a step of its own with a full `npm run ui` run of every harness.
- **E3. Harness checks, both ways.** Every harness keeps its L1 check (every request stays on the site). A shared
  check for a tool with a link starts a local test receiver and verifies that a link opens only after the real click
  and confirmation, and that **none** opens from: a link with parameters, edited `localStorage`, an imported session,
  `postMessage` and `BroadcastChannel` from another tab, `button.click()` from script, the page inside an `<iframe>`,
  a reload while a link was on, and a message from the receiver asking for more scope.
- **E4. Audit the existing exceptions** (Python playground network modes, the bench plan's helper) against C1–C10 and
  record the gaps as backlog rows; any change to how the Python playground works goes to the owner first.

## Limits of the guarantee

A page's meta CSP does not apply to workers started from a URL, and GitHub Pages sends no headers, so E2 does not
stop a worker from connecting; E1's checks (including a scan of the built worker files) are the guard there, and the
Log hub keeps its connection on the page, never in a worker (Log hub plan R3, D33). No browser enforces the CSP
`webrtc` directive, so E1 is also the only guard against `RTCPeerConnection`.

Code already running inside the page (a cross-site scripting bug) could open its own connection; E2's policy narrows
what it could reach, and the tools' rule that received bytes never become markup keeps that door shut. A person
with the machine in front of them while a link is on can see the banner, press Stop, or read the page's memory with
the browser's developer tools: a token is therefore valid for one link session, and the receiver can revoke it.
