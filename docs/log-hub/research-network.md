# Log hub: network and receiver research

| | |
|---|---|
| Written by | Research agent (Claude), desk research |
| Date | 2026-12-11 |
| Scope | How a tab on a shared lab PC reaches the receiver on the visitor's own PC: Cloudflare Tunnel, Tailscale Funnel, an own domain; the receiver in Python and Rust; distribution and trust; protocol details; lessons from comparable local helpers (brief questions 1-8) |
| Not done | Nothing installed, built or run; no tunnel tested; no code written. Browser topics are in `research-browser.md`. Cloudflare's and Tailscale's full terms were not read. Sizes and speeds are estimates unless a source is given |

**Labels.** **Web** = page read on 2026-12-11 (URL given). **Docs** = vendor documentation read on 2026-12-11.
**Unsure** = not confirmed; the entry says what would settle it. **Own knowledge** = background knowledge, not checked
today; treat as Unsure until tested. "(search result)" = only the search snippet was read. Sources older than 2024 are marked "(old)".

## Short answer

- **A flaw in the draft:** remote-link.md sends the token in the first message. Through Cloudflare Tunnel the operator sees
  it in plaintext, and the end-to-end key comes from the same token, so the operator could read everything. Use a
  challenge-response instead (F1).
- Python can be one stdlib-only script (hand-written WebSocket; pure-Python AES-GCM at about 180 kB/s, measured by others),
  using `cryptography` when installed. Rust is simple with blocking `tungstenite` and RustCrypto; all licences fit.
- An unsigned Windows `.exe` can be **blocked without a "Run anyway"** by Smart App Control. Azure Artifact Signing is not
  open to individuals in Norway. A Python script avoids both.

## 1. Cloudflare Tunnel

- **Publishing.** Install `cloudflared`. A config file has an `ingress` list mapping a hostname to a service (for example
  `service: http://127.0.0.1:3000`) ending in a catch-all rule. **Docs**
  <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/local-management/configuration-file/>
  Dashboard: Networking > Tunnels > create, then Routes > Add route > Published application (subdomain, domain, Service URL).
  **A website must already be on Cloudflare.** **Docs**
  <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/>
- **WebSocket.** Proxied WebSockets work on all plans with no extra setup. **Docs** <https://developers.cloudflare.com/network/websockets/>
- **Idle timeout.** That page says idle connections close, gives no length, and recommends a heartbeat. The connection-limits
  page lists 400 s client idle, 900 s proxy idle, 125 s proxy read, and does not mention WebSockets. **Docs**
  <https://developers.cloudflare.com/fundamentals/reference/connection-limits/> A search result (community and third-party
  guides, some old) says **100 s** on Free/Pro, ping about every 50 s. **Unsure**: hold an idle WebSocket open through the
  owner's tunnel and time the close. **Plan for 100 s**; a ping every 20-25 s is cheap.
- **Message size.** No tunnel limit found; the only figure (32 MiB since 2025-10-31, before 1 MiB) is for Workers. **Docs**
  <https://developers.cloudflare.com/changelog/post/2025-10-31-increased-websocket-message-size-limit/> **Unsure**: send
  16 kB to 8 MB messages through the tunnel. Chunks of 16-64 kB should be safe.
- **TLS.** No tunnel page read says where it ends. Cloudflare's regional-services page says it terminates TLS in its data
  centres by default for proxied traffic (search result), and a third-party guide says the same for Tunnel. **Web**
  <https://developers.cloudflare.com/data-localization/regional-services/http-requests/> Treat Cloudflare as able to read
  everything outside the E2E layer (D16 premise). **Unsure** only because no page says it for Tunnel in one sentence.
- **Quick tunnels** (`trycloudflare.com`): no account or domain, `cloudflared tunnel --url http://localhost:8080`. Limits: no
  uptime guarantee, 200 in-flight requests (more get 429), **no SSE**, a new hostname each run, dies with the process. **Docs**
  <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/>
  WebSockets are neither promised nor excluded: **Unsure**, test. A new address per run fits "new token per session" (D20).
- **Access.** Access checks a `CF_Authorization` cookie on the HTTP upgrade; a browser WebSocket cannot set headers, so service
  tokens are out. **Docs/search result** <https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie>
  The cookie comes from an Access login (email PIN or identity provider) in that browser, which is **an own sign-in on the lab
  PC**: ruled out. The tab is on another site than the tunnel host, so SameSite rules may stop the cookie anyway (**Unsure**).
  Bypass policies switch Access off. **Docs** <https://developers.cloudflare.com/cloudflare-one/policies/access/>
  **Do not use Access.** The token and E2E layer are the protection.
- **Terms and price.** The service terms read cover only the CDN clause (video or a disproportionate share of large files on
  Free/Pro/Business) and say nothing on Tunnel; log traffic is not CDN content, but **Unsure**: read the subscription agreement
  before the guide says "free". **Web** <https://www.cloudflare.com/service-specific-terms-application-services/>
  Zero Trust Free: $0, up to 50 users, Tunnel included. **Web (search result)** <https://www.cloudflare.com/plans/sase-zero-trust.md>

## 2. Tailscale Funnel

- **For a newcomer.** Tailscale links your own devices into one private network (a "tailnet") over WireGuard after a sign-in on
  each, with no router settings. **Funnel** lets people **without** Tailscale reach one service of yours by a public `https://`
  address. (Own knowledge for the first sentence.)
- **Setup.** Needs Tailscale 1.38.3+, MagicDNS, HTTPS certificates enabled, and a `funnel` node attribute (the CLI adds it).
  `tailscale funnel 3000` asks for approval once, then prints the URL. Ports **443, 8443, 10000** only; name
  `<device>.<tailnet>.ts.net`. **Docs** <https://tailscale.com/kb/1223/funnel>
- **TLS ends on the visitor's PC.** Relays use an encrypted TCP proxy and cannot decrypt; the client on your device terminates
  TLS and hands plain HTTP to your service. The certificate is Let's Encrypt for the node's `ts.net` name; the key never leaves
  the node. **Docs** <https://tailscale.com/kb/1223/funnel>, <https://tailscale.com/kb/1153/enabling-https> Metadata seen by
  relays is not described. Funnel proxies to `http://127.0.0.1:PORT` only, which fits the receiver. (search result)
  <https://tailscale.com/docs/reference/tailscale-cli/funnel>
- **Public log.** Certificates go into Certificate Transparency logs, so the machine name is public. The guide should say: use
  a neutral name. **Docs** <https://tailscale.com/kb/1153/enabling-https>
- **Limits.** Still **beta**; "non-configurable bandwidth limits", no figures; a forum report saw video unreliable above about
  1 Mbit/s (undated). **Docs/Web** <https://tailscale.com/kb/1223/funnel>, <https://forum.tailscale.com/t/funnel-with-a-tagged-device/4668>
  A log at 100 kB/s is 0.8 Mbit/s: **Unsure**, measure a sustained 100 kB/s.
- **Plan.** Funnel on all plans. Personal plan: free for non-commercial use, up to 6 users, unlimited user devices. **Web**
  <https://tailscale.com/pricing> (its Funnel row was not readable; the Funnel page says all plans).
- **WebSocket.** Not mentioned in the docs; a TCP-level proxy should pass an upgrade. **Unsure**, test. Serve/funnel can alter
  sub-paths (<https://github.com/tailscale/tailscale/issues/6571>, search result): use the root path.

## 3. Own domain

- **Certificate.** Let's Encrypt: HTTP-01 (port 80 only), TLS-ALPN-01 (port 443 only), DNS-01 (no open port, needs a DNS API,
  the only one for wildcards). **Docs** <https://letsencrypt.org/docs/challenge-types/>
- **Port forwarding and DDNS.** The router forwards a port to the PC; a changing home address needs a dynamic DNS update. A
  non-443 port is more likely blocked by a lab firewall. (Own knowledge.)
- **CGNAT.** The ISP shares one IPv4 address, so forwarding cannot work. Test: the router's WAN address is in 100.64.0.0/10.
  **Web** <https://natchecker.com/nb/blog/how-to-check-cgnat> **Unsure for Norway**: no Norwegian source found for Telenor,
  Telia or Altibox (one Swedish forum post, not authoritative, says one operator has no CGNAT). Settle by reading the router
  or asking the ISP. IPv6 can avoid CGNAT if the lab network has IPv6 and the router allows inbound (**Unsure**).
- **Conflict with the plan.** A public port needs TLS in front of the receiver. If the receiver does it, it **no longer listens
  on 127.0.0.1 only**. Proposal: keep the receiver on 127.0.0.1 and put **Caddy** in front. Caddy gets and renews certificates
  itself (HTTP/TLS-ALPN, or DNS challenge), needs ports 80 and 443, proxies to `127.0.0.1`. **Docs**
  <https://caddyserver.com/docs/automatic-https> The pages read do not state its licence or WebSocket support; both are
  Apache-2.0 and yes, **Own knowledge, Unsure**: check its repository.

## 4. Python receiver

**Minimum Python 3.11.** 3.9 ended 2025-10-31, 3.10 ended 2026-10-01, 3.11 ends 2027-10. **Docs**
<https://devguide.python.org/versions/> `websockets` 17.4 needs 3.11+. **Web** <https://pypi.org/pypi/websockets/json>
Windows 11 and macOS do not ship a ready 3.11 (**Own knowledge, Unsure**): the guide must say how to get one.

| Option | Licence | Footprint and notes |
|---|---|---|
| `websockets` 17.4 | BSD-3-Clause | No dependencies; CPython 3.11 wheels about 220 kB; ping every 20 s by default; Origin hook. <https://pypi.org/pypi/websockets/17.4/json> |
| Own RFC 6455 server on `asyncio` | ours | stdlib only; see below |
| `cryptography` 51.0.1 | Apache-2.0 OR BSD-3-Clause | Wheels about 4-5 MB (win x64 4.0, win arm64 3.5, manylinux x64 4.9, macOS arm64 4.0 MB); needs `cffi`; **no macOS Intel or universal2 wheel listed**. <https://pypi.org/pypi/cryptography/51.0.1/json> |
| PyCryptodome 4.7.0 | BSD-2-Clause AND Unlicense AND MIT | Wheels 2.0 MB (win x64), 3.5 MB (manylinux x64), 2.1 MB (macOS universal2); `abi3` for 3.9+. <https://pypi.org/pypi/pycryptodome/4.7.0/json> |
| Pure-Python AES-GCM | ours | none |

**Own WebSocket server.** Server side only, no extensions. Needed: HTTP upgrade parse with header size limit and timeout;
`Sec-WebSocket-Accept` (SHA-1 plus GUID); check `Origin`, `Host`, version 13; refuse `permessage-deflate`; frames with 7/16/64-bit
lengths, mandatory client masking, fragmentation, control frames at most 125 bytes; ping, pong, close; a message size cap
(about 128 kB); unmasking by big-integer XOR, not a Python loop; binary frames only, close on text. Estimate 200-300
lines (**Own knowledge**). Pitfalls: partial reads, top bit of the 64-bit length, control frames inside fragments, a peer that
never completes close. The shared test suite (D24) needs a frame fuzz test in both languages.

**Pure-Python AES-GCM.** One measured figure: `zerodep`'s fallback takes about 5.6 ms per 1 kB and 350 ms per 64 kB
(Python 3.12, x86_64 Linux), about **180 kB/s**. **Web (search result)** <https://zerodep.readthedocs.io/en/latest/benchmarks/aes/>
`pyaes` claims about 80 kB/s, self-reported, no GCM (search result). The licence of `tlslite-ng`'s pure-Python GCM was not
checked (**Unsure**, possibly LGPL: do not copy). Verdict: **enough for live 10-100 kB/s** (about half a core at 100 kB/s),
**slow for a backlog** (1 GB at 180 kB/s is about 1.5 hours). AES and GHASH are public algorithms, so writing our own raises no
licence issue, but it must pass NIST vectors and match `cryptography` in the suite. **Flag for the owner:** an own cipher
implementation in a security tool; the safe form is "use `cryptography` if present, ours as a fallback".

**Recommended combination (D25).**
1. One `.py` file, **standard library only**: WebSocket server, HKDF and HMAC (`hmac`, `hashlib`), file store, protocol.
   `python3 receiver.py` works with no install.
2. AES-GCM through `cryptography` when it imports, else the pure fallback; print which one is in use.
3. A **PEP 723** block (`# /// script`, `requires-python = ">=3.11"`, `dependencies = ["cryptography"]`) so `uv run receiver.py`
   makes an environment and downloads a Python if none fits. **Docs** <https://docs.astral.sh/uv/guides/scripts/> (uv's licence
   not on that page; MIT/Apache-2.0 per **Own knowledge**). `pipx run` support: its docs page returned 404, **Unsure**.
4. Do not depend on `websockets`; keep it as the fallback if the own server is judged too risky (BSD-3, fine for the site's rules).

A `.py` file run by the interpreter is not an executable launch, so SmartScreen and Gatekeeper do not apply (**Own knowledge**;
**Unsure** under Smart App Control until tested).

## 5. Rust receiver

| Crate | Version | Licence |
|---|---|---|
| tungstenite | 0.30.0 | MIT OR Apache-2.0 |
| tokio-tungstenite | 0.30.0 | MIT |
| fastwebsockets | 0.10.0 | Apache-2.0 |
| tokio | 1.54.1 | MIT |
| aes-gcm | 0.11.1 | Apache-2.0 OR MIT |
| hkdf | 0.13.0 | MIT OR Apache-2.0 |
| sha2 | 0.11.3 | MIT OR Apache-2.0 |
| ring | 0.17.14 (2025-03) | Apache-2.0 AND ISC |
| aws-lc-rs | 1.19.0 | ISC AND (Apache-2.0 OR ISC) |

**Web** crates.io API, for example <https://crates.io/api/v1/crates/tungstenite>; all fit MIT OR Apache-2.0. `axum`'s `ws` was
not looked up (**Unsure**).

- **Recommendation.** Blocking, thread-per-connection on `tungstenite` (no async runtime): the receiver has one or a few
  links, the tree stays small, and `accept_hdr` exposes `Origin` and `Host`. Crypto from RustCrypto (`aes-gcm`, `hkdf`, `sha2`):
  pure Rust, no C compiler, AES-NI chosen at run time. `ring` and `aws-lc-rs` need C or assembly builds, which makes musl and
  arm64 cross builds harder (**Own knowledge, Unsure**). `tungstenite` has no automatic ping: send one every 20 s in our code.
- **Binary size.** No measurement for this set; min-sized-rust gives no hello-world number for release profiles.
  **Web** <https://github.com/johnthagen/min-sized-rust> **Estimate, Unsure:** about 0.5-1.5 MB stripped with `opt-level = "s"`,
  LTO, `panic = "abort"`; over 2 MB with tokio and axum. Build it to know.
- **Features (D25).** One crate, features `receiver`, `bench-serial`, `bench-lan`, each pulling only its modules and crates;
  `--no-default-features --features receiver` for the minimal build. (Design suggestion.)
- **Targets on free runners.** Standard runners are free and unlimited on public repos; the table includes arm64 Linux
  (`ubuntu-24.04-arm`), arm64 Windows (`windows-11-arm`), Intel macOS (`macos-15-intel`, `macos-26-intel`). **Docs**
  <https://docs.github.com/en/actions/reference/runners/github-hosted-runners> No end date for Intel macOS is given
  (**Unsure**: `actions/runner-images`; fall back to cross-building on arm64). Plan: Windows x64 and arm64 MSVC with a static CRT;
  macOS two targets joined with `lipo` (universal); Linux x64 and arm64 musl. **Own knowledge, Unsure** until a workflow runs.

## 6. Distribution and trust (D26)

- **Attestations.** Signed claims linking a file to its workflow, repo, commit and trigger (SLSA v1.0 Build L2; L3 with a
  reusable workflow). Public repos use Sigstore's public instance and transparency log. They show origin, not safety. Verify
  with `gh attestation verify FILE -R OWNER/REPO`. **Docs**
  <https://docs.github.com/en/actions/concepts/security/artifact-attestations>
- **Cost and action.** Free for public repos on all plans; private repos need Enterprise Cloud. **Web (search result)**
  <https://github.com/actions/attest-build-provenance> Use `actions/attest` (`id-token: write`, `contents: read`,
  `attestations: write`); `attest-build-provenance` is a wrapper from v4. **Docs**
  <https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations>
  Verifying needs the `gh` CLI, so also publish `SHA256SUMS` on the release and on the site (two places).
- **Windows SmartScreen.** Unsigned: "Windows protected your PC", More info > Run anyway (policy can remove it). Reputation is
  per file hash; **unsigned files start from zero with every version** and need "several weeks and hundreds of clean installs".
  **Docs** <https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation>
- **Smart App Control (Windows 11).** Same page: it may supersede SmartScreen and "will block execution of unsigned files unless
  the file has a positive reputation": no Run anyway. That it starts on in evaluation mode on some clean installs and cannot be
  switched back on is **Own knowledge, Unsure**.
- **Zip.** A downloaded zip has a Mark of the Web; Explorer copies it to extracted files, some extractors do not; fix with
  Properties > Unblock. A zip does not avoid the warning. **Web (search result, old)** <https://textslashplain.com/2016/04/04/downloads-and-the-mark-of-the-web/>
- **macOS 15+.** Control-click Open is gone. Try to open, then System Settings > Privacy & Security > **Open Anyway**, a second
  warning, then authentication. **Web** <https://eclecticlight.co/2024/10/01/living-without-notarization/> One forum report says
  the button does not appear for a fully **unsigned** app on 15.1 (**Unsure**: test on a Mac). `xattr -d com.apple.quarantine FILE`
  skips the check (the article calls it risky). Locally built tools are not quarantined; files fetched with `curl` normally
  are not either (**Own knowledge**). Apple silicon needs at least an ad-hoc signature, which the Rust linker adds (**Own
  knowledge, Unsure**). Terminal-launched binaries: not covered, **Unsure**.
- **Linux.** No gatekeeper: `chmod +x`, `sha256sum -c`; musl builds are static. (Own knowledge.)
- **Azure Artifact Signing** (was Trusted Signing). Public Trust: organisations in the US, Canada, EU, UK, Australia, New Zealand,
  Japan, South Korea, Singapore, Switzerland, **Norway**, Israel; **individuals only in the US or Canada**. So the owner as a
  private person in Norway is **not eligible**; a registered organisation is. Needs a **paid** Azure subscription, validation
  taking 1-30 business days, from **$9.99/month** (Basic, 5 000 signatures; the pricing page showed no number). No instant
  SmartScreen reputation, and EV no longer bypasses it. **Docs**
  <https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart>, <https://learn.microsoft.com/en-us/azure/artifact-signing/faq>
  Whether a Norwegian sole proprietorship (ENK) counts as an organisation: **Unsure**, ask Microsoft support.

## 7. Protocol details for the draft

- **Heartbeat.** The browser API cannot send ping frames but answers server pings with pongs automatically. So **the receiver
  pings every 20-25 s**, the tab sends an application `ping` every 30 s, and the receiver closes after 60-75 s of silence.
  (RFC 6455 section 5.5.2, **Own knowledge**; browser timers: `research-browser.md`.)
- **Frames.** Chunks and `have`/`ack` as binary frames with a fixed header (type, file id, offset); a closed list of types;
  unknown type closes the link.
- **Backpressure, tab.** `bufferedAmount` counts bytes queued but not sent, and keeps rising after a close if `send()` is
  called. The classic API cannot slow incoming data; WebSocketStream has backpressure but was Chrome-only. **Web**
  <https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/bufferedAmount>, <https://developer.chrome.com/docs/capabilities/web-apis/websocketstream>
  Pause above about 256 kB, resume below 64 kB, and keep a window of about 8 unacknowledged chunks.
- **Backpressure, receiver.** Read one frame, write, acknowledge; never read ahead; accept only the announced window.
- **Resume.** On connect the receiver sends `have` (durable bytes per file id). The tab sends `chunk(file id, offset, ciphertext)`.
  `offset == held`: append. `offset > held`: a gap, end the link. `offset < held`: keep only the part beyond `held`.
- **Nonce and AAD (design proposal, no source).** A resend can cut the same bytes into **different chunks**, so a nonce from
  `(file, offset)` would be reused with different plaintext, which breaks GCM. Use a **random salt per WebSocket connection**
  from each side, key `HKDF-SHA256(token, saltTab || saltRx, "loghub v1 chunks")`, **nonce = per-connection counter** (4 zero
  bytes plus a 64-bit counter), and put **version, file id, offset and counter in the additional data**. The receiver rejects a
  counter that is not strictly higher. Have it reviewed before release.
- **Storing files (design proposal).**
  - **Names made by the receiver:** `<store>/<link folder>/f0001.bin` plus an `index.json` with the display names, which are
    shown and never used as paths (no `..`, absolute paths, CON/NUL/COM1, trailing dots, `:` streams, 260-character limit).
  - **Per-link folder** named by the receiver (date plus random id); never reuse an existing one.
  - **Append-only:** append mode, no seek or truncate.
  - **Quota:** maximum per file and per link and a free-disk floor, set on the command line; exceeding one ends the link with a reason.
  - **fsync** every second or 1 MiB and at close; **`have` and `ack` report only the durable count**, kept in a state file
    written by temp-then-rename, so a power cut cannot claim bytes the file system zero-filled.
  - Behind a tunnel every peer address is 127.0.0.1: log and rate-limit by link, not address.

## 8. One helper with parts: lessons from comparable local helpers

- **Arduino Cloud Agent:** one tray binary that lets a website use USB boards over WebSocket and REST; **AGPL-3.0** (not a model
  for D28); universal macOS binary. Its README does not describe Origin or rebinding handling. **Web**
  <https://github.com/arduino/arduino-create-agent> **Unsure**: read its source or wiki.
- **Common practice (search results):** allow-list the `Host` header (a rebound page sends its own name); check `Origin` on every
  upgrade, since the Host check does not stop a cross-site page connecting; Origin is no authentication, so also require a token;
  bind `127.0.0.1`. Cases: Vite added `server.allowedHosts` and a token for its HMR socket; Jenkins had a CLI WebSocket origin flaw
  (2.442-2.554). <https://github.com/nccgroup/singularity/wiki/Preventing-DNS-Rebinding-Attacks>
- **Jupyter:** token on by default, a cookie after the first visit. Its page did not cover Host/Origin. **Docs**
  <https://jupyter-server.readthedocs.io/en/latest/operators/security.html> The cookie idea does not fit D18/C7.
- **Chrome Local Network Access:** a public https page contacting loopback needs permission (prompt in Chrome 142). WebSocket,
  WebTransport and WebRTC were **not yet gated** in 138. **Docs** <https://developer.chrome.com/blog/local-network-access>
  A bench concern; its helper should expect the prompt for WebSockets too.
- **For both helpers:** reject any `Host` that is not the loopback name or IP with the chosen port; reject any `Origin` other than
  `https://yotasage.github.io` (a dev origin only behind a flag); a pairing token even on loopback, since other programs and
  users on the same PC can connect; whether `Origin` passes unchanged through each tunnel is **Unsure** (test).

## What this means for the Log hub

- **F1 (flag; touches D16, D20, C7, C8).** The first message must not carry the token (reason above). Proposal: receiver sends a
  nonce; the tab answers `HMAC(authKey, nonce || salts || transcript)`; the receiver proves itself the same way; `authKey` and the
  encryption key come from the token by HKDF with different labels. The token needs about **128 bits** (26 base32 characters),
  because a tunnel operator can guess offline against the transcript; a shorter code needs a PAKE (SPAKE2), more code in two
  languages. The guide says "paste, do not type". An operator who is an active attacker can still drop data and see sizes and
  timing; C10's words should say so.
- **F2 (confirms D6, D24, D25).** Both languages are practical, as in sections 4-5.
- **F3 (flag; D26).** Unsigned `.exe` may be blocked outright; lead with the Python script for Windows. Signing is open to
  organisations in Norway, not to individuals.
- **F4 (flag; D17, C8, "127.0.0.1 only").** Own domain: keep the receiver on 127.0.0.1 and put Caddy in front. CGNAT may rule it out.
- **F5 (confirms D17).** Facts for the guide: Cloudflare needs a domain for a named tunnel (a quick tunnel needs none), reads all
  non-E2E traffic, Access does not help; Funnel ends TLS on the visitor's PC, is beta, has unstated bandwidth limits and a public
  certificate entry for the machine name.
- **F6 (confirms D14, C4, C9).** "The receiver only says which byte next" is simple to check; `offset == held`, receiver-made names
  and quotas give C4 a concrete form.
- **F7 (D7, bench D5).** One shared "local server guard" (Host, Origin, token) for the receiver and the bench helper.

## Open items

1. Cloudflare WebSocket idle timeout (100 s?) and message limit; quick tunnels and Funnel with WebSockets; Funnel at 100 kB/s.
2. Cloudflare terms for non-HTML traffic on free plans (Tunnel).
3. Norwegian ISPs and CGNAT; IPv6 from the lab network.
4. Whether an ENK qualifies for Azure Artifact Signing, or the owner wants an organisation.
5. macOS Open Anyway for an unsigned binary; Smart App Control with an unsigned `.exe` and with the `.py`.
6. Caddy's licence and WebSocket pass-through; the Arduino agent's Origin handling; `Origin` through each tunnel.
7. Token form (128-bit paste, or a PAKE): the owner decides, since it trades typing effort against security.

## Proposed changes to the plan

1. **D16, D20 (and C7, C8):** the token is never sent; authentication by HMAC challenge-response over a nonce and both salts;
   key by HKDF with a fresh salt per connection; token of about 128 bits and "paste". Rewrite the "first message carries the
   token" line in remote-link.md.
2. **D16:** GCM use as in section 7 (counter nonce, additional data = version, file id, offset, counter, increasing counter
   enforced); known-answer tests in the shared suite (D24) for both languages and against `cryptography`/RustCrypto.
3. **D25:** Python part = one stdlib-only file, optional `cryptography`, PEP 723 block, minimum Python 3.11. Rust part = one crate
   with features, blocking `tungstenite`, RustCrypto, no async runtime.
4. **D26:** `SHA256SUMS` on the release and the site; `actions/attest` pinned by SHA; the guide names SmartScreen, Smart App Control
   and Gatekeeper and leads with the Python script for Windows. Record Artifact Signing (organisations only in Norway) as a later option.
5. **D17:** one comparison table of the three routes (who can read data, what is needed, limits) in the guide; quick tunnels need no
   account; Caddy for the own-domain route so the receiver stays on 127.0.0.1.
6. **D14, C4, C9:** add the heartbeat (receiver pings every 20-25 s, closes after 60-75 s of silence), chunk size 16-64 kB, a window of
   unacknowledged chunks, tab pause on high `bufferedAmount`, and a maximum message size on both sides.
7. **D12, D14:** the storage rules of section 7 as the receiver's contract.
8. **D7, bench D5:** a shared local-server guard with one shared test.
9. **Bench Q2:** the earlier answer (Python with `pyvisa-py` and `websockets`) is a dependency install, unlike the stdlib-only
   receiver; D25's one script per part allows both, but the owner should know.

## Checks for later steps

Only when the owner allows work; none was done here.

1. **Cloudflare (owner's account):** named tunnel to a tiny echo on `127.0.0.1`; idle 150 s with and without 25 s pings; binary
   messages of 16 kB, 64 kB, 256 kB, 1 MB, 8 MB; the `Origin` at the origin; the same on a quick tunnel.
2. **Funnel:** the same echo test and sustained 100 kB/s for 30 minutes.
3. **Python:** stdlib server and pure AES-GCM speed on the owner's PC (3.11 and 3.13, with and without `cryptography`); frame fuzz.
4. **Rust:** build all six targets; record stripped sizes and build times; run the shared suite.
5. **Windows:** download the `.exe` and zip with Edge, record SmartScreen text; try a PC with Smart App Control on, with the `.exe` and the `.py`.
6. **macOS:** download by browser and by `curl`; record the steps and whether Open Anyway appears (macOS 15 and later).
7. **Attestation:** a test workflow that attests a file and `gh attestation verify` on another PC.
8. **Norway:** the router's WAN address and IPv6 on the owner's connection; ask the ISP about public IPv4.
