# Log hub: browser research

| | |
|---|---|
| Written by | Research agent (Claude), desk research for step 1 of [plan.md](plan.md) |
| Date | 2026-12-11 (**Web** = read on the named page on this date) |
| Scope | BroadcastChannel, SharedWorker, background tabs, CSP, notifications, Local Network Access, WebRTC peer mode, storage, Web Crypto; checked against D1–D31, C1–C10, E1–E4 |
| Not done | No measurement, no browser, build or install. caniuse.com was unreachable (support data from MDN, web-features data and search snippets, marked where weak). NIST SP 800-38D could not be read (password-protected PDF); its limits come from secondary sources, marked. Sources older than 2024 are marked "old" |

Labels: **Web** (read today), **Spec** (from a specification), **Unsure** (M-numbers are in the last section). Reused from
[../serial-monitor/research-platform.md](../serial-monitor/research-platform.md) §5: in Edge 158 a hidden tab with nothing
held froze at 900 s; a held Web Lock or open serial port kept it unfrozen for 17 min; page timers ran once a minute after
5 min; a hidden worker was sometimes unscheduled for up to 3.7 s but lost nothing.

**Most important.** (1) C7 sends the token "inside the encrypted connection", but a tunnel that ends TLS sees it and can
derive the end-to-end key (Q9). (2) A page's meta CSP does not reach workers on GitHub Pages (Q4). (3) A `MessagePort`
cannot go over a `BroadcastChannel` (Q1). (4) A held Web Lock keeps a Chromium tab from freezing; nothing stops an urgent
discard (Q3).

## Q1. BroadcastChannel

- **Support.** Baseline since March 2022 (**Web**, https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel).
  First versions: Chrome and Chrome Android 54, Firefox and Firefox Android 38, Safari and iOS 15.4 (**Web**, web-features
  data in a search result, https://web-platform-dx.github.io/web-features-explorer/features/broadcast-channel). Works in workers.
- **Fire and forget** (**Spec**, https://html.spec.whatwg.org/multipage/web-messaging.html#broadcasting-to-other-browsing-contexts).
  `postMessage` serialises once and queues one task per eligible destination with the same name and storage key. Eligible =
  a window with a fully active document, or a worker not closing and not suspendable. No acknowledgement, no history: a hub
  that is not listening gets nothing. Not eligible means dropped, not held.
- **Order.** One sender's messages reach one destination in call order (**Spec**, reading); across senders it is
  implementation-defined. Number messages per source anyway.
- **Frozen, discarded, bfcache.** The spec is silent on bfcache. Chrome lets pages with a channel into bfcache and evicts
  them on a message; Firefox evicts or drops (**Web**, https://bugzilla.mozilla.org/show_bug.cgi?id=2008615, citing
  https://github.com/whatwg/html/issues/7253). bfcache is about navigation, not background tabs (**Web**, https://web.dev/articles/bfcache). Whether a message to a *frozen* Chrome tab is queued or dropped: **Unsure** (M3).
- **Size and rate.** Cloned once on post and once per receiver; no limit in the spec. That bug quotes "Chrome seems to have
  a limit of 1 million messages", doubted by its assignee: not found, 1,050,000 queued messages all arrived (**Measured**, M4, [notes-M1.md](notes-M1.md)).
- **No port handover.** `postMessage(message)` has no transfer list and a `MessagePort` cannot be cloned (**Spec**, same
  algorithm), so the "port through BroadcastChannel" pattern throws `DataCloneError`.
- **Patterns that work** (suggestions): per-source `(sourceId, epoch, seq)` and a ring buffer in the source; the hub keeps
  the last `seq` per source and asks `need {source, fromSeq}` after start or a gap, writing a visible "gap of N" marker
  when the buffer no longer reaches back; a `hub-alive` heartbeat answering every `hello`; sources send `hello` at start and
  on `pageshow` with `persisted`, and only buffer while no hub answers.
- **Web Lock as liveness.** The hub holds an exclusive lock (say `loghub-alive`) while open. A source requests it with
  `{ifAvailable: true}`: `null` means the hub is alive (**Web**, https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API).
  A second, waiting request is granted when the hub goes away; the lock is released when the document unloads (**Spec**,
  https://w3c.github.io/web-locks/). Release on crash is not specified: released within milliseconds when the renderer is killed (**Measured**, M5, [notes-M1.md](notes-M1.md)). Locks never span origins (**Spec**).

**For the Log hub.** D10 is confirmed (the engine worker can listen on the channel itself, so it does not depend on the
page's main thread). D3's source filter is a convenience, not a boundary: any same-origin code can post. C2 holds if the hub
ignores every link-related message type.

## Q2. SharedWorker

- **Support.** Desktop Chrome, Edge, Firefox long; Safari from 16 (**Unsure**, from memory). Chrome Android was disabled for its
  unpredictable process lifecycle; origin trial in Chrome 140–144; Intent to Ship (2026-03-26) estimates **Chrome 148**
  (**Web**, https://groups.google.com/a/chromium.org/g/blink-dev/c/pS1PDOa69CU). MDN: Baseline "newly available" since May
  2026 (**Web**, https://developer.mozilla.org/en-US/docs/Web/API/SharedWorker). A caniuse snippet lists Chrome Android 151
  (**Unsure**, secondary).
- **Lifetime.** Alive while any page references it; `extendedLifetime` adds a short grace (**Web**, MDN). On Android the OS
  may end it, for example when the browser goes to the background (**Web**, Intent thread).
- **OPFS.** `createSyncAccessHandle()` works only in dedicated workers (**Web**,
  https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createSyncAccessHandle). A dedicated worker cannot
  create a shared one (**Web**, SharedWorker page); whether a shared worker may own a dedicated one that holds the
  handle: **Unsure** (M7). A default `readwrite` handle is exclusive per file (**Web**, same page).
- **Debugging.** `chrome://inspect/#workers`, `about:debugging#workers` (**Web**, MDN): clumsier than a page's worker.

**Recommendation: BroadcastChannel only, no SharedWorker.** A shared worker outliving the hub tab would let sources feed an
engine nobody sees, against D3, D18 and C6; the banner lives in the tab anyway. It does not help the journals (sync
handles need a dedicated worker), Android support is months old, and it has no exemption a tab lacks. Revisit only if
M3/M4 show losses a held lock does not cure.

## Q3. Background tabs, freezing, discards

**Chromium (Chrome, Edge) desktop.**
- *Freezing is blocked by* (**Web**, https://raw.githubusercontent.com/chromium/chromium/main/components/performance_manager/freezing/freezing_policy.cc
  and `public/freezing/cannot_freeze_reason.h`): visible, recently visible, audible, WebRTC in use, **a held Web Lock**, a
  blocking IndexedDB lock, a USB, Bluetooth, HID or **serial** connection, capture, mirroring, **notification permission
  granted**, loading, opted out. A WebSocket, a dedicated worker or a BroadcastChannel is not in the list.
- *Discarding is blocked by* (**Web**, https://raw.githubusercontent.com/chromium/chromium/main/chrome/browser/performance_manager/policies/discard_eligibility_policy.cc):
  visible, recently visible, audible, picture-in-picture, capture, mirroring, Bluetooth, USB, **pinned**, active tab,
  DevTools, PDF, installed web app, form input, enterprise list; for proactive and suggested discards also **notification
  permission** and **title or favicon changed in the background**. Not listed: Web Locks, serial, WebSocket, workers.
- *Intensive throttling* (once a minute after 5 min hidden) is skipped only within 30 s of audio or while WebRTC is in use
  (open data channel or live track); not for Web Locks or WebSocket (**Web**, https://developer.chrome.com/blog/timer-throttling-in-chrome-88;
  a test flag `AllowAggressiveThrottlingWithWebSocket` is named without explanation: **Unsure**).
- Discard fires no event; check `document.wasDiscarded` on load (**Web**, https://developer.chrome.com/docs/web-platform/page-lifecycle-api).
- *Memory Saver*: spares tabs with audio or video, a call, notifications, downloads, forms, pinned tabs, USB or Bluetooth;
  the visitor can add a site under "Always keep these sites active" (**Web**, https://support.google.com/chrome/answer/12929150).
- *Edge sleeping tabs* spare active, audible, capturing, mirrored, DevTools, **WebUSB**, intranet and listed sites; the list
  is Settings > System and performance > Performance > "Always keep these sites active" (**Web**,
  https://support.microsoft.com/en-US/edge/learn-about-performance-features-in-microsoft-edge). Policy `SleepingTabsBlockedForUrls`
  (admin only) also exempts from energy saver and tab discard (**Web**, https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies/sleepingtabsblockedforurls).

**Firefox.** Tab unloading is least recently used and skips tabs playing media, in Picture-in-Picture or using WebRTC
(**Web**, https://firefox-source-docs.mozilla.org/browser/tabunloader/index.html, via search result). Effect of a lock,
socket or notifications, and timer throttling: **Unsure**. **Mobile**: not researched, not a target.

**What the hub and a source can do.**
- Hub holds the Web Lock while open: no freezing (source and the earlier measurement agree). It does not stop timer
  throttling, so nothing timed lives on a page timer; the engine is a worker.
- The notification permission asked for D22 also blocks freezing and proactive discards in Chromium (side effect, not a reason to ask).
- Set title and icon once per state change: counts as background activity against proactive discards; do not animate.
- A source with an open serial port or WebUSB device is already protected. A bench tab talking only to a local helper
  socket is **not**: every source holds a Web Lock while its loggers run, and releases it on stop.
- `howto.md`: pin the tab, add the site to "Always keep these sites active", keep the window unminimised (whether a
  separate window helps is **Unsure**, M2).
- **Cannot be guaranteed:** urgent discard under memory pressure, browser restart, OS sleep, battery saver, enterprise
  policy, lab logout, crash. The sources' buffer (D10) and the journals (D2) are the answer; on start the hub shows
  "hub was discarded, N lines missing" when it finds a gap.

**For the Log hub.** D10's SharedWorker comparison shrinks to "measured for loss, order and discards" (M1–M6). A hub
WebSocket gives no exemption (one more reason for the lock). Peer mode (WebRTC) gets the WebRTC exemptions for free.

## Q4. Content Security Policy for E2

- **Meta tag.** `connect-src` works; `frame-ancestors`, `report-uri`, `sandbox` and report-only do not (**Spec**,
  https://w3c.github.io/webappsec-csp/ §3.3; **Web**, https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP). The
  policy governs only what comes after it, so it must be first in `<head>` (**Unsure**, not read; M8).
- **`connect-src` covers** `fetch()`, `fetchLater()`, XHR, `WebSocket`, `EventSource`, `sendBeacon()`, `<a ping>` (**Web**,
  https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src; **Spec** §6.1.2).
  `'self'` does not match `ws:`/`wss:` in all browsers (same MDN page): list `wss:` and `ws://127.0.0.1:*`. It does not cover
  images, forms, navigation or ICE traffic; `new Image().src='https://x/?d=..'` leaves. Consider `img-src 'self' data: blob:`,
  `form-action 'self'`, `object-src 'none'`, `base-uri 'self'` (**Unsure**, M8).
- **Workers are not covered by the page's meta policy.** "Initialize a worker global scope's policy container": a local,
  non-blob URL (`about:`, `data:`) clones the owner's policy; **otherwise the policy comes from the worker script's own
  response headers** (**Spec**, https://html.spec.whatwg.org/multipage/browsers.html#initialize-worker-policy-container).
  A worker script on GitHub Pages has no CSP header, so it has no `connect-src` and can open any socket. `blob:` workers inherit in Mozilla's tests (**Web**, https://bugzilla.mozilla.org/show_bug.cgi?id=1413492, via
  search result, old: **Unsure**, M8). Chromium and WebKit moved to header-based worker policy in 2016–2021 (search
  result, old). Applies to dedicated, shared and service workers.
- **The Python page** closes this with `public/python/coi-sw.js` (scope `/python/`), which adds a CSP header to responses for
  `worker` and `sharedworker` requests. It works only once the page is controlled (the first load's worker fetch does not
  pass the service worker) and only in its scope.
- **Ways to close the gap.** (1) Keep the link's socket on the Log hub page's main thread, where the meta policy applies;
  the engine worker posts chunks to it (message events are not timer tasks: **Unsure**, M2). (2) Make E1 the real
  barrier: scan the built worker files and `public/` for `WebSocket`, `EventSource`, `RTCPeerConnection`, `sendBeacon`
  and absolute `fetch`, and list the known hits (pdf.js, Ghostscript and OCR glue, Python). (3) `worker-src 'self'` in
  the page policy blocks blob and data workers the page starts; first check which tools use them (M8). (4) A site-wide service
  worker adding CSP to worker scripts: large, first-load gap; not recommended. (5) `self.WebSocket = undefined` in own workers: defence in depth only.
- **`webrtc` directive.** In CSP3 §6.2.1 (`'allow'`/`'block'`; blocked means the connection never reaches "connected")
  (**Spec**). I found no browser that enforces it: Chrome warns of an unknown directive, Mozilla bug 1783489 and WebKit bug
  255651 are open (**Web**, search results, trackers: **Unsure**, M9). So `RTCPeerConnection` is guarded by E1 only (plus
  a weak early `window.RTCPeerConnection = undefined`, defeated by an iframe's fresh realm).

**For the Log hub.** Risk in D23/E2: as written it does not stop a worker opening a socket. Reword E2 as "stops the page's own
code and anything it injects"; workers are covered by E1 and by keeping the socket on the main thread. Say so in
"Limits of the guarantee".

## Q5. Notifications, title and icon

- **Constructor vs service worker.** `new Notification()` needs a secure context and works on desktop; it throws a
  `TypeError` in nearly all mobile browsers (use `ServiceWorkerRegistration.showNotification()`) and in service workers
  (**Web**, https://developer.mozilla.org/en-US/docs/Web/API/Notification/Notification; crbug.com/481856 linked there).
- **Permission.** `requestPermission()` resolves `granted`, `denied` or `default`; the request should come from a user
  interaction; Chrome and Firefox refuse it from cross-origin iframes (**Web**,
  https://developer.mozilla.org/en-US/docs/Web/API/Notification/requestPermission_static). After `denied` a page cannot ask
  again; the visitor re-enables it in site settings (Chrome shows "Notifications blocked") (**Web**,
  https://support.google.com/chrome/answer/3220216, search result). Safari's gesture rule: **Unsure**.
- **Quieter UI.** Chrome shows only an address-bar bell for low-acceptance sites, visitors who often deny, and abusive
  sites (**Web**, https://blog.chromium.org/2020/01/introducing-quieter-permission-ui-for.html, old).
- **Windows.** Chrome and Edge use the system notification centre, which Focus Assist or Do Not Disturb can hold back;
  Firefox does not use native toasts (**Web**, https://www.ghacks.net/2018/08/09/control-native-notifications-in-chrome-for-windows-10/,
  old; Windows 11: **Unsure**, M10).
- **Title and icon hidden.** Timers still run, throttled (Q3); `requestAnimationFrame` does not (**Web**,
  https://developer.chrome.com/blog/background_tabs). A change made at a state change needs no timer.

**For the Log hub.** D22 is confirmed: banner, title marker and icon are the reliable parts. Use the constructor inside
`try`, no service worker (phones are not a target); ask only in the start click (C5); set title and icon on change only.

## Q6. Local Network Access (LNA)

- **Chrome.** The prompt launched in **Chrome 142** (update 2025-09-29, https://developer.chrome.com/blog/local-network-access)
  for public pages reaching private or loopback addresses, decided by the destination's address space. Two permissions:
  `local-network` (private ranges, link-local, `.local`) and `loopback-network` (`127.0.0.0/8`, `::1`, `localhost`)
  (**Web**, https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access).
- **WebSocket** was not gated at first. The Intent to Ship (Feb–Mar 2026) targets **Chrome 147**, desktop and Android, with a
  kill switch and enterprise policies (`LocalNetworkAccessAllowedForUrls`, `...BlockedForUrls`, a temporary opt-out); not
  WebView (**Web**, https://groups.google.com/a/chromium.org/g/Blink-dev/c/O6GMKt44Ups). On by default today: **Unsure** (M11).
- **What prompts for `wss://`.** The URL is judged before DNS: an IP literal, `localhost` or `.local` is local or loopback
  and prompts. For a custom hostname the guide says "connect over `wss://`"; WebSocket has no `targetAddressSpace`, and
  mixed-content checks also run before DNS (**Web**, guide and Intent). A post-DNS check for a name resolving to a LAN IP:
  **Unsure** (M11).
- **Tunnel hostnames** (Cloudflare Tunnel, Funnel) resolve to public IPs, so no prompt is expected (inference; no source
  names tunnels: **Unsure**, M11). A custom domain pointing at a LAN IP is local. Tailscale's 100.64.0.0/10: **Unsure**.
- **Mixed content.** `wss:` has none. `ws://` from https is blockable (**Web**, https://developer.mozilla.org/en-US/docs/Web/Security/Mixed_content,
  inferred). Loopback `ws://127.0.0.1` is allowed in Chrome and Firefox (**Unsure**: that MDN page does not say; M12). Safari
  blocks all mixed content by default (same MDN page), so the bench helper may fail there (M12).
- **Firefox** has a similar prompt, rolling out from Firefox 149 (pages disagree on versions) (**Web**,
  https://support.mozilla.org/en-US/kb/control-personal-device-local-network-permissions-firefox, search result: **Unsure**).

**For the Log hub.** The receiver is public by design, so no prompt is expected; `wss://192.168.1.5` gets a browser prompt on
top of C3's dialog, which should say so. The bench's `ws://127.0.0.1` link will show `loopback-network`: note it in the
bench plan. C8's rule (`ws:` only to 127.0.0.1) is consistent.

## Q7. WebRTC peer mode, hand-swapped codes, no STUN

- **mDNS.** Chrome replaces the private IP in host candidates by a random `.local` name for sites without `getUserMedia`
  permission, and advises against asking for camera access to avoid it; the peer resolves it by multicast DNS, which fails
  where mDNS is off or more than a hop away; breakage is mainly host-to-host connections that cannot fall back to STUN
  (**Web**, https://groups.google.com/g/discuss-webrtc/c/6stQXi72BEU, 2019, old). Firefox has
  `media.peerconnection.ice.obfuscate_host_addresses`; 2020 reports imply default on and that a local firewall blocking
  mDNS breaks LAN peers (**Web**, https://bugzilla.mozilla.org/show_bug.cgi?id=1698141, search result). Today's defaults in
  Chrome, Firefox, Safari: **Unsure** (M13).
- **Code size.** A stock data-channel offer is "slightly more than 400 bytes" plus candidates; a hand-built encoding fits
  about 106 characters (**Web**, https://webrtchacks.com/the-minimum-viable-sdp/, 2013, old; fragile across browsers).
  Deflate plus base64 packages exist (`sdp-compact`, `sdpmin`). Plan for 500–1000 characters, or a file (D31). Without trickle ICE each code carries all its candidates, so each side waits for gathering to end.
- **Both codes needed.** Offer to the answerer, answer back, applied before traffic (search results on manual signalling).
  The old article reports about 30 s for the answer to return in its setup: **Unsure** (M14).
- **Drops.** Recovery needs an ICE restart, i.e. a new offer, answer and swap (matches D8).
- **Message size.** 64 KiB is the interoperable size; Firefox takes up to 1 GiB; `send` throws `TypeError` past the peer's
  `a=max-message-size` (**Web**, https://blog.mozilla.org/webrtc/large-data-channel-messages, 2017, old). Chunk at 16 KiB.
- **Will it work in a university lab? (Unsure, judgement.)** It needs direct traffic between the machines and working
  multicast DNS. That mostly fails on campus Wi-Fi (client isolation) and between a lab VLAN and a laptop on another subnet. It
  can work for two wired machines on one VLAN, or on a phone hotspot that allows client traffic. Expect "rarely". The page
  should say so, test the path first and name the failure ("mDNS blocked") instead of a spinner.

**For the Log hub.** D8, D30, D31 stand. Add to D8 that it needs multicast DNS and direct traffic and says so before the
visitor starts. A peer link is outside `connect-src`, so E1 and the single link module must be the only place that calls
`new RTCPeerConnection`. No `getUserMedia` trick, no STUN without the owner (C3 would name it).

## Q8. Storage on a shared lab PC

- **Quota.** Chrome and Edge: up to 60% of disk per origin. Firefox best-effort: the smaller of 10% of disk or 10 GiB per
  group (persistent: 50%). Safari: about 60% per origin. OPFS counts; overflow throws `QuotaExceededError` (**Web**,
  https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).
- **Eviction.** Best-effort origins are evicted whole, least recently used first, under disk pressure; persistent ones are
  skipped.
- **`persist()`.** Chrome and Edge grant silently by engagement, bookmark or install, and notification permission; a refusal
  can be retried later. Firefox asks with a pop-up. Safari decides silently (**Web**, https://web.dev/articles/persistent-storage;
  MDN page). A lab visitor has no history, so expect a refusal unless notifications were granted (**Unsure**, M15).
- **Profile wiped at logout.** OPFS goes with it; the site cannot prevent it. Guest and private windows may have small or
  temporary quotas: **Unsure** (M15).

**For the Log hub.** OPFS is a working area, not the record; the status note says files stay only until the profile is
cleared, so save or send before leaving. Call `persist()` once at the first journal write and show the answer; show
`navigator.storage.estimate()` and refuse to start a journal near the limit, with a reason.

## Q9. Web Crypto for D16

- **Support.** AES-GCM, HKDF, P-256 ECDH and `deriveKey`: Baseline since January 2020 (**Web**,
  https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey). X25519: Chrome and Edge 133, Firefox 130, Safari 17
  (**Web**, https://caniuse.com/mdn-api_subtlecrypto_generatekey_x25519 and https://blogs.igalia.com/jfernandez/?p=1913, via
  search: **Unsure** on exact versions). A managed older browser lacks it: use P-256 as
  the baseline or detect and fall back.
- **HKDF from a token.** HKDF is for inputs that already have high entropy, not passwords (**Web**, deriveKey page). A random
  128-bit token is 26 base32 characters (130 bits). Shorter tokens let a recording tunnel guess offline (reasoning).
  Show it in groups with a check character; prefer paste.
- **Nonces (NIST SP 800-38D; **Spec** on the limits, wording not read today: https://csrc.nist.gov/pubs/sp/800/38/d/final).** The IV
  is 96 bits. Build it deterministically (fixed field plus counter, §8.2.1) or draw it randomly and then encrypt at most
  **2^32** times under one key, keeping a repeat below 2^-32 (§8.3; repeated in
  https://aws.amazon.com/blogs/security/how-aws-kms-and-aws-encryption-sdk-overcome-symmetric-encryption-bounds and NIST's draft
  revision, via search results). A repeated key and nonce pair breaks both secrecy and authentication.

**Suggested design.**
1. *Fresh key per connection*: HKDF(ikm, salt = 16 random bytes made by the **lab side**, info = `loghub/v1/c2s`); another key
   for `s2c`. The receiver must not pick the salt: a faulty one could repeat it and make the lab reuse a key.
2. *Nonce = 96-bit counter* from 0 per key, one per chunk, never derived from the byte offset (a resume may encrypt other
   bytes at an old offset). Reconnect before 2^32.
3. *Additional data*: version, salt, file id, byte offset, length, counter, `final` flag. A receiver that checks these
   rejects moved, reordered, truncated or cross-file chunks.
4. *Replay*: strictly increasing counter within a connection; another connection has another key. TLS keeps order, so any gap
   ends the link (C4).
5. *Resume* is a new connection: new salt, new key, counter 0; the receiver's byte counts say where to continue.
6. *Seal the receiver's messages* (byte counts, stop) under the `s2c` key. With TLS ended at a tunnel, a middle party could
   otherwise send a false count and make the lab skip data; D14's "only which byte next" needs this.

**The token must not cross the wire.** C7 says it is "sent only inside the encrypted connection". If a tunnel terminates
TLS it sees the token and derives the key. The token should only be *proven*:
- *Token only*: challenge-response (receiver sends a nonce; the lab returns an HMAC under a token-derived key), keys from
  HKDF(token). No forward secrecy: a token that leaks later opens recorded ciphertext.
- *Token plus ephemeral ECDH* (recommended): both sides send an ephemeral public key (X25519 or P-256); session keys =
  HKDF(ikm = DH secret, salt = token-derived value, info = transcript hash); then a key-confirmation MAC only a token holder
  can make (a Noise `NNpsk`-style pattern). A passive tunnel learns nothing, a later token leak does not open recordings, and a
  relaying tunnel fails the confirmation. Cost: one round trip.
- Python note (not sourced): the standard library has no AES-GCM, HKDF or X25519, so the Python receiver needs the
  `cryptography` package; D24 should say so.

## Proposed changes to the plan

1. **C7, D20** (with C8, D16): the token is never sent, not even in TLS; it is proven in the handshake. C7 becomes "typed or
   pasted into the dialog, used to authenticate the handshake and derive keys, never sent, never stored".
2. **D16, C8**: add the key schedule (per-connection key from a lab-made salt, per-direction keys, counter nonces, AAD with
   file id, offset and `final`), ephemeral ECDH with the token as authenticator, and sealed receiver messages.
3. **D23, E2**: the meta CSP governs the page, not workers. The socket lives on the main thread (or the header route is
   built); E1 gets a scan of built worker files; the policy adds `img-src`, `form-action`, `object-src`, `base-uri`;
   `worker-src 'self'` is tested.
4. **E2's `webrtc` line**: no browser enforces it that I could find; E1 is the only guard for `RTCPeerConnection`.
5. **D10**: add the sequence and heartbeat protocol, the `loghub-alive` Web Lock, "a `MessagePort` cannot go over a
   `BroadcastChannel`", and the decision "no SharedWorker" (Q2); measure loss and order (M1–M6) instead of comparing with a
   SharedWorker.
6. **D3**: the "switched-on sources" filter is not a security boundary.
7. **D18, C6**: sources hold a Web Lock only while loggers run; the hub holds `loghub-alive` while open.
8. **D22**: confirm; desktop constructor in `try`, title and icon on change only, a banner line for a quiet prompt.
9. **D8, D31**: add the honest limit (rarely works across VLANs and on campus Wi-Fi), a path test with a named failure,
   16 KiB chunks.
10. **D2, D12, status note**: OPFS is a working area; the profile may be wiped; one quiet `persist()`; free-space check.
11. **C3, D17**: the dialog says a browser Local Network Access prompt may follow and is separate. Bench plan: Chrome's
    `loopback-network` prompt for `ws://127.0.0.1`.
12. **Policy "Limits of the guarantee"**: record the worker gap (Q4) once the owner has seen it.

## Measurements for step 1

Rewritten 2026-12-13 (plan D77) after the three review rounds. Numbers are never reused. Dropped: **M7** (SharedWorker:
`BroadcastChannel` only, D38), **M9** (the `webrtc` directive) and **M13**, **M14** (peer mode, cut by D62). The reach
test at the lab (D60) answers part of M2 for the lab's own browser.

Edge started directly (research-platform.md's harness note), Chrome, Firefox; scratch pages only; record versions.

- **M1** One source posts 10 000 numbered messages (1 kB, 100 kB, 1 MB) to a hub in a worker and one on the page; then
  two sources: order breaks, losses, time.
  **Measured 2026-12-13** ([notes-M1.md](notes-M1.md); Edge 159, Chrome 158, Firefox 162, headed): 10,000 × 1 kB,
  2,000 × 100 kB, 200 × 1 MB from one source, and two sources at once: nothing lost, doubled or out of order within a
  source, in a worker and on the page alike; 10,000 × 1 kB arrive within 0.2 to 0.4 s. Between sources the order holds
  to a few milliseconds, the clocks' own uncertainty.
- **M2** Hub hidden, minimised, covered for 20 min, with and without the Web Lock and notification permission, sources at
  100 messages/s: loss, latency, `freeze`/`resume` events; main-thread against worker receipt; the worker's own timers
  in a hidden tab (Chromium's dedicated-worker throttling is an experiment).
- **M3** Edge sleeping at 900 s, lock released: messages to the frozen hub queued or dropped? Same in Chrome Memory Saver.
- **M4** Hub busy 30 s while a source posts: how many messages and bytes queue before loss, and how the memory grows?
  **Measured 2026-12-13** ([notes-M1.md](notes-M1.md)): a receiving thread busy for 30 s loses nothing and keeps the
  order, with 3,000 messages queued (100/s) and with 1,050,000 (no limit at a million). The cost is memory: about 2 kB
  per queued small message in Chromium, 6.5 kB in Firefox, partly in the browser's main process; the source notices
  nothing. The worker keeps receiving while the page is busy.
- **M5** Pending exclusive `loghub-alive` request in a source: granted on close, renderer kill, discard, freeze? Does it keep
  the source unfrozen?
  **Measured 2026-12-13** ([notes-M1.md](notes-M1.md)) for close, renderer kill and navigation in the three browsers,
  and an urgent discard in Edge and Chrome: the pending request is granted within 2 to 25 ms. `ifAvailable` returned
  `null` while the hub lived. Freeze: part B (notes-M2.md).
- **M6** Force a discard (`chrome://discards`, `edge://discards`) with the lock held; `document.wasDiscarded`.
- **M8** Meta policy and workers. **Measured 2026-12-13** in headless Edge 159, Chrome 158 and Firefox 162 over
  `http://127.0.0.1` (reviews.md "Third round"; `scripts/harness/log-hub/csp/run.mjs`): the page and `blob:` workers are
  blocked, a worker from a URL is not; a meta policy added later narrows, and `blob:` workers started after it inherit
  it. **The rest measured 2026-12-13**, see [notes-M17.md](notes-M17.md) (also over `https://127.0.0.1`): a `blob:`
  worker started before the narrowing is not reached; a `data:` worker is refused by `worker-src 'self' blob:` and
  inherits the page's policy where it may start; a script before the meta runs unbound until the meta is read;
  `form-action`, `base-uri` and `img-src` are enforced; `'self'` matches `ws:`/`wss:` to the own host and port.
  Left: Safari.
- **M10** Fresh-profile notification prompt, denied then re-asked, hidden-tab title and icon updates (repaint, delay),
  Windows 11 Focus Assist on and off.
- **M11** `wss://` from the live site to `127.0.0.1`, `localhost`, a LAN IP, a name at a LAN IP, a tunnel name, a Tailscale
  name, in Chrome 147+ and Firefox 149+: prompt or failure; does the bench's fetch to the helper prompt?
- **M12** `ws://127.0.0.1` and `ws://localhost` from https in Chrome, Edge, Firefox, Safari (untested if no Apple device).
- **M15** `persist()` and `estimate()` in a fresh Edge and Chrome profile with and without notification permission, and in
  guest and private windows.
- **M16** The handshake of [protocol.md](protocol.md) (X25519, AES-256-GCM, SHA-256; P-256 is out, D59) in all three
  browsers against the shared vectors, the Python receiver on `cryptography` and on its pure fallback, later Rust;
  encryption throughput at 32 KiB messages on the page and in a worker, and the pure fallback's.
  **Partly measured 2026-12-13** (Fable 5.2, `scripts/harness/log-hub/protocol/wc.mjs`, over `http://127.0.0.1`): the
  handshake in Web Crypto reproduces the published Noise vector and the first token row in headless Edge 159, Chrome
  158 and Firefox 162; sealing 32 KiB messages ran at about 700 MB/s in Edge and Chrome and 85 MB/s in Firefox. A
  low-order point makes X25519 throw (`OperationError` in Chromium, `DataError` in Firefox). Left: the Python
  receiver's two paths, Rust, and a worker.
- **M17** Client-side navigation: a `next/link` from a page with one meta policy to a page with another: which policies
  are in force afterwards (expected: the first page's stay and only add up); a full page load in and out; the hub's
  check that its own strict policy is in the document.
  **Measured 2026-12-13**, see [notes-M17.md](notes-M17.md): as expected in the three browsers; `next/head` replaces
  its meta element while the policy stays, and leaves other metas alone; the hub's check is an inline-script probe
  with the event's `originalPolicy`. Left: Safari, back/forward cache.
- **M18** Edge's spell check: with `spellcheck="false"` and `autocomplete="off"` on the token field and Microsoft Editor
  switched on, does typed text leave the machine? Read the browser's own network log.
- **M19** Clocks after sleep: two tabs' `timeOrigin + now()` against the wall clock before and after the PC sleeps and
  wakes; how far a source and the hub drift apart, and whether the hub's per-source offset recovers.
- **M20** Smart App Control with `cryptography`: on a PC that has it on, if one is at hand, does the Python receiver's
  `cryptography` load its unsigned `.pyd`, and how fast is the fallback there?
- **M21** The build (plan D76, D80): which inline scripts each exported page has under Turbopack, with
  `_document.tsx`'s theme script moved to a file; how it emits workers, and whether a worker started from a `blob:`
  URL can load its chunks. Webpack is measured only if that fails.
  **Measured 2026-12-13**, see [notes-M21.md](notes-M21.md) (headless Edge 159, Chrome 158, Firefox 162 over
  `http://127.0.0.1`): one chunk-list script per page (70 distinct hashes), the theme script one constant hash, one
  shared classic entry file with the chunk list in the address's fragment; a `blob:` start works with a five-line
  wrapper in the three browsers. Left: Safari, an `https:` origin, the other 11 Turbopack workers, vendor workers
  beyond occt's start, the strict hash policy on a real page.
