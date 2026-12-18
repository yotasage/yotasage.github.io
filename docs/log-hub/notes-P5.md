# P5: does CSP `connect-src wss:` admit `https:`? (2026-12-18, step N2 of the unattended night, D93)

**Answer: no, in Edge 159, Chrome 159 and Firefox 162.** `wss:` admits WebSocket connections only, `https:` admits
fetches only. The review's reading of CSP3 (a `wss` source also matches `https` URLs; review-o11-opus.md, the
browser-policy row) is what the spec's text says, but not what these three browsers do. Safari was not measured; WebKit
adopted the spec's rule in 2022 (bug 235873, r292266), so there `wss:` very likely does admit `https:` fetches.

## How

Kit: `scripts/harness/log-hub/measure/p5/run.mjs` (Node built-ins; `node run.mjs [--browsers ..] [--sites https,http]
[--json f]`). Servers on 127.0.0.1 only: the page's origin over https (39441) and http (39451), two other https
origins F1 (39442) and F2 (39443), one other http origin F1h (39452), each answering fetch (with CORS) and a
WebSocket upgrade. Self-signed certificate made for the run by Git's openssl, deleted afterwards; Chromium got
`--ignore-certificate-errors`, Firefox a `cert_override.txt` in its profile. Headless, throwaway profiles in the
system temp folder (Edge with `--disable-sync --disable-features=msImplicitSignin`), all deleted; no process left.
Each of 13 policies is tested delivered by `<meta>` and by header, in the page, a URL worker and a `blob:` worker, with
8 probes each. A probe counts as refused by CSP only when it failed, a `securitypolicyviolation` event fired and the
server never saw the request (it never did: no "failed but seen" case occurred).

## Results (identical in all three browsers, both page schemes, unless noted)

| `connect-src` | https fetch | wss | http fetch | ws |
| --- | --- | --- | --- | --- |
| `wss:` | refused | allowed | refused | refused |
| `https:` | allowed | **refused** | refused | refused |
| `ws:` | refused | allowed | refused | allowed |
| `http:` | allowed | refused | allowed | refused |
| `wss://127.0.0.1:F1` | refused (F1 too) | F1 only | refused | refused |
| `https://127.0.0.1:F1` | F1 only | refused (F1 too) | refused | refused |
| `wss://127.0.0.1` (no port) | refused | refused (only port 443 would match) | refused | refused |
| `wss://127.0.0.1:*` | refused | any port | refused | refused |
| `'self'` | own origin only | own host and port (`wss` from an https page, `ws` from an http page) | refused | refused |

So the browsers apply only the "upgrade" half of CSP3's scheme-part matching (`http` → `https`, `ws` → `wss`) and
not the cross-family half (`ws` → `http`/`https`, `wss` → `https`) that CSP3 §6.7.2.9 "scheme-part matching" lists
(`A is "ws" and B is "wss", "http", or "https"`; `A is "wss" and B is "https"`; text read through a summary of the
editor's draft, not verbatim).

The hub's own case: pre-consent `connect-src 'self' blob: data: wss:` refuses `fetch` to any other https origin; the
consent meta `'self' wss://127.0.0.1:F1` added later narrows the page and later `blob:` workers to a WebSocket to F1
alone (F2 refused, https fetch to F1 refused); the meta `'self' https://127.0.0.1:F1` instead leaves only `'self'`:
every WebSocket is refused by the meta and the https fetch to F1 by the first policy (both policies must allow). A URL worker follows only its own response header (the meta does nothing there, as M17 found);
with a header, a URL worker gets the header's policy but never the page's later meta. `blob:` workers follow the page,
meta or header.

## What it means

- **policy.md E2** ("the Log hub's `connect-src` adds `wss:` only") holds as written for Edge, Chrome and Firefox:
  the pre-consent policy does not let page code `fetch` an arbitrary `https:` host. Add one sentence that Safari
  (WebKit, which follows CSP3's text) probably does let `wss:` cover `https:`, so E1's ban on absolute-URL
  `fetch`/`XHR` stays the guard there; and that this was measured 2026-12-18 (P5).
- **The narrowing meta** names exactly what the link uses: `wss://host[:port]` for the WebSocket. It does **not**
  cover `https://host`: if `lib/link/` ever needs a fetch to the receiver (a `/ping`, the POST binding), the meta
  must name `https://host[:port]` as well. Name the port whenever it is not 443; a source without a port matches the
  default port only.
- **Appendix B (the reserved POST binding)**: it would need `https:` (or the host) in the hub's pre-consent policy and
  `https://host` in the narrowing meta, since `wss:` does not carry over in these browsers. Reserving it costs no CSP
  change now; building it would.
- `'self'` already covers a WebSocket to the page's own host and port (as M17 found), so nothing extra is needed for
  same-origin checks.

## Not measured

Safari (no Mac or iPhone in the night's reach); redirects (a 3xx from an allowed source to another; WebSockets do not
follow them); `connect-src` paths (`wss://host/path`); `report-to`; Chrome/Edge older than 159 or Firefox older than
162.
