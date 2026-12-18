# P5: does CSP `connect-src wss:` admit `https:`? (2026-12-18, step N2, D93)

**No, in Edge 159, Chrome 159 and Firefox 162**: `wss:` admits WebSockets only, `https:` fetches only. The literal
specs say otherwise both ways: CSP3 §6.7.2.9 "scheme-part matching" lets a `wss` source match `https` (and `ws` match
`wss`, `http`, `https`), and the WebSockets standard's opening handshake (§2.2 step 1, "set to `https`") hands Fetch an
`https:` URL, so a literal Fetch + CSP3 also has `https:` admit `wss`. These browsers do neither. WebKit took the
CSP3 rules in 2022 (bug 235873, r292266, "CSP: Improve compatibility of source matching": the scheme-part rules and
`'self'` for `ws`/`wss`); Safari is **unmeasured** (P7).

## How

Kit `scripts/harness/log-hub/measure/p5/run.mjs` (`node run.mjs [--browsers ..] [--sites https,http] [--json f]`;
exits 1 on any skipped browser, missing openssl, unfinished run or probe that is neither allowed nor refused with a
violation). Servers on 127.0.0.1: the page over https and http, other origins F1, F2 (https) and F1h (http), each
answering fetch (CORS) and a WebSocket upgrade; a self-signed certificate made by Git's openssl and deleted. Headless,
throwaway profiles, deleted. 16 policies, by `<meta>` and by header, each in the page, a URL worker and a `blob:`
worker, 10 probes (https/wss to F1 and F2, http/ws to F1h, fetch and ws(s) to the page's own origin, `fetch` of a
`blob:` and a `data:` URL). "Refused" means failed + a `securitypolicyviolation` + the server never saw it.

## Results (all three browsers, both page schemes, the page and `blob:` workers alike)

| `connect-src` | https fetch | wss | http fetch | ws |
| --- | --- | --- | --- | --- |
| `wss:` | refused | allowed | refused | refused |
| `https:` | allowed | **refused** | refused | refused |
| `ws:` | refused | allowed | refused | allowed |
| `http:` | allowed | refused | allowed | refused |
| `wss://h:F1` / `https://h:F1` | refused / F1 only | F1 only / refused | refused | refused |
| `ws://h:F1` | refused | refused; **Firefox: F1 allowed** | refused | refused |
| `ws://h:*` | refused | any port | refused | any port |
| `wss://h` (no port) / `wss://h:*` | refused | none (443 only) / any port | refused | refused |

`'self'`: from an https page a fetch and a `wss` to its own host and port; from an http page a fetch and a `ws`. The
second (consent) meta narrows the page and later `blob:` workers (both policies must allow): `'self' blob: data:
wss://h:F1` leaves `wss` to F1, `blob:`/`data:` fetches and `'self'`; without `blob: data:` it also refuses
`fetch(blob:)` and `fetch(data:)`; `'self' blob: data: https://h:F1` refuses every WebSocket and, because the first
policy has no `https:`, the fetch to F1 too. A URL worker follows only its own header, never a meta (as M17 found).

## What it means

- **policy.md E2** ("adds `wss:` only") holds for these browsers: before consent, page code cannot `fetch` an `https:`
  host. In Safari it probably can; E1's ban on absolute-URL `fetch`/`XHR` stays the guard there.
- **The consent meta** must repeat everything else the page needs (`'self' blob: data:`) and name the address exactly
  (`wss://host:port`; no port means 443; Chromium does not let `ws://host:port` admit `wss://host:port`).
- An `https:` fetch to the receiver needs `https:` in the pre-consent policy **and** `https://host:port` in the meta.

## Corrections for the freeze (for N5; protocol.md and policy.md are not edited here)

1. **D87's diagnosis** ("three failed opens within 60 s while the receiver answers over HTTPS") cannot be a page
   `fetch` under E2. Recommended: no automatic HTTPS probe; after three failed opens in 60 s the hub shows a link to
   `https://host:port/reach` that the visitor clicks (a navigation in a new tab, which `connect-src` does not govern,
   and visible); the receiver answers it with a plain page "the receiver is reachable over HTTPS, so this network
   refuses WebSockets", rate-limited, no token, no CORS. Rejected: adding `https:` before consent (lets page code fetch
   any https host in Chromium and Firefox) plus `https://host` at consent and an E1 exception.
2. **The consent meta's text**: `connect-src 'self' blob: data: wss://host:port` (not `'self' wss://host`).
3. **Appendix B (POST binding)**, if ever built: needs `https:` before consent, `https://host:port` in the meta and an
   E1 exception; reserving it costs nothing now.

## Not measured

Safari; redirects; `connect-src` paths; Edge/Chrome before 159, Firefox before 162.

## Review round (Gemini 4 Neon, review-N2-gemini.md)

1. D87 vs CSP: right. Fixed as correction 1 above (and the earlier "no CSP change now" removed).
3. (P6.)
4. Narrowing meta drops `blob: data:`: right. The kit now probes `fetch(blob:)`/`fetch(data:)` and has both metas;
   measured, correction 2.
5. Spec citation: partly right. The Fetch rewrite is now cited. On bug 235873 its comments show both the scheme-part
   rules (comment 19) and `'self'` for WebSockets (comments 3, 5; bug 201591 a duplicate), so the citation was not
   wrong; reworded, Safari marked unmeasured.
9. Nits: fixed: non-zero exit on unclean runs, `ws://h:F1` and `ws://h:*` cases (the bench's `ws://127.0.0.1:*`
   admits `ws` and `wss` on any port), the `'self'` row reworded.
