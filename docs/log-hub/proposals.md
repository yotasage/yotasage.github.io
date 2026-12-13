# Log hub: the proposals after the research (R1–R18)

Part of the [Log hub plan](plan.md), moved out of its index on 2026-12-13 to keep that file under 40 kB. The
decisions that answer these proposals are D32–D50 there; later decisions (D51 on) amend some of them, and where
they differ the decisions win.

Desk research only (no measurement, no code); details and sources in the three research files. **The owner accepted
every proposal on 2026-12-11** (R1–R18, with the choices recorded in D32–D50 of the plan); where a proposal offered options,
the decision says which. No question is open.

## Security (the draft had faults)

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

## Tab to tab and keeping tabs alive

- **R5. `BroadcastChannel` only, no `SharedWorker`** (D10): a `MessagePort` cannot be sent over a `BroadcastChannel`, so
  the "private channel" idea is out; sequence numbers, a heartbeat and a Web Lock (`loghub-alive`) held by the hub
  instead. Measure loss and order (M1–M6) rather than comparing with a SharedWorker.
- **R6. Staying alive** *(measured 2026-12-13, M2 and M3, [notes-M2.md](notes-M2.md): the lock and the permission each stopped Edge's sleeping-tab freeze; the lock did not stop Edge from discarding a background tab within minutes, the permission did, in one run; for Chrome only read on its discards page)*: a held Web Lock keeps a Chromium tab from freezing; the notification permission of D22 also
  blocks freezing and proactive discards. Nothing stops an urgent discard under memory pressure.
- **R7. Storage on a shared PC** *(measured 2026-12-14, M15: [findings.md](findings.md) "Storage")* (D2, D12): the browser's storage is a working area that a lab profile may wipe at logout;
  one quiet `persist()` request and a free-space check; the status note says so.
- **R8. Timestamps** (D10, D11): sources stamp with the machine's clock (`timeOrigin + now`); step 1 measures how closely
  two tabs agree.

## The engine move (D2, D13)

- **R9. The seam:** the generic engine goes to `lib/logging/` (journal, disk copy, recovery, formats, rotation, throttle,
  gate, rule, capture); the serial monitor keeps ports, store, devices, steps and suggestions; the dependency runs one
  way, checked by E1's build check. One logger editor behind a host interface (`LoggerEditorHost`).
- **R10. A record shape:** a source feeds text lines or value frames (names, units, numbers, stamps); the engine logs
  both with the same formats, rotation, throttle and gate.
- **R11. Plan step 2 becomes L0–L7** (research-engine §7; now L0–L10 in [engine-steps.md](engine-steps.md)). The serial monitor's test assertions stay unchanged; its
  harness changes module paths in the same steps. Risk: the 40 kB budget (`core.ts` 33 kB, `useLoggers.ts` 31 kB,
  `logger.ts` 29 kB, `LoggerEditor.tsx` 24 kB).

## The helper and the link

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
