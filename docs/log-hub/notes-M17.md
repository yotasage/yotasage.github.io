# M17 and the rest of M8: meta policies across navigation, workers and document order

Measured 2026-12-13 with `scripts/harness/log-hub/measure/m17/`: headless Edge
159.0.4402.55, Chrome 158.0.8127.109 and Firefox 162.0. Scratch pages over
`http://127.0.0.1:8790` and `https://127.0.0.1:8795` (self-signed; Chromium with `--ignore-certificate-errors`,
Firefox with a `cert_override.txt` in the profile, which worked at once). The navigation part ran on one export
build of Next.js 16.4.6 (Turbopack) with six temporary pages, removed again. Everything below is **measured, and the
same in the three browsers and over http and https**, unless marked; every case ran at least twice per browser.

## 1. Client-side navigation

Pages with a policy through `next/head`: A (allows the other origins f1 f2), B (f2 f3), S (none); N has no policy.

| Path (`next/link`) | Policy metas in the DOM | In force (the policies that reported blocks) |
| --- | --- | --- |
| load A | A | A |
| → B | B only (A's element removed, B's is new, at the end of `<head>`) | A and B: only f2 passes |
| → N → A | none, then A (a third element) | A and B still |
| load S → A → N (strict → lenient) | A, then none | S and A: nothing passes, also on N |
| load A → S → A (lenient → strict → back) | S, then A | A and S from S on |
| load N → A → N | A, then none | none, then A, and A stays on N |

So the first page's policy stays for the life of the document, every `next/head` meta met later is enforced as one
more policy, and removing the element removes nothing: as expected. `next/head` never duplicates the meta: it
removes the old page's and appends the new page's after the scripts in `<head>`, where it still counts.

A policy meta that is **not** `next/head`'s (from `pages/_document.tsx`, or put into the HTML after the build) is left
alone: it stays in the DOM on every later page, and a page reached by `next/link` never gets its own (load A → D: no
D meta, only A in force).

## 2. Full page loads

load A → `<a href>` B → N → S → A: each a new document with exactly the target's policy (A; B; none; S; A).

## 3. The hub's check, and where the meta must be

Proposed check:

```js
window.__probe = 0;
const s = document.createElement('script');
s.textContent = 'window.__probe=1';
document.head.appendChild(s); s.remove();
const refused = window.__probe !== 1;          // known at once
// one task later: the securitypolicyviolation event with blockedURI "inline";
// strict = refused && event.originalPolicy === the hub's own meta's content
```

Measured with the planned site policy L on page N and the planned hub policy H (hashes for the page's two inline
scripts, no `'unsafe-inline'`) on page H, both put into the HTML after the charset meta:

| Path | In force | Check |
| --- | --- | --- |
| load N → `next/link` H | L only; no H meta in the DOM | inline ran: **not strict** |
| → `<a href>` H | H | refused by H: strict |
| → `next/link` N → `next/link` H | H (its meta stays in the DOM on N) | strict on both |

- **Not fooled by a client-side navigation into the hub page.** `new Function` cannot be the probe: L refuses it too.
- **Cost**: no network, under 1 ms, the event in the same millisecond. Each run makes one violation event and one
  console line, so the harness rule "fails on any violation" must except this probe.
- **Why not look for the meta**: no meta but policies in force (row "→ N → A" above); a meta appended to `<body>` is
  ignored; in Firefox a meta whose `content` was changed shows text that is not in force (section 5).
- Next.js hydrated and navigated client-side under H (its chunks come from `'self'`).
- **Where the meta is** (read from the export): a `next/head` meta is in the static HTML (after the viewport meta)
  and a `_document.tsx` meta too (after `next/head`'s tags); both come before the first script, Turbopack's inline
  chunk list in `<head>`, and both were in force at first load. The difference is section 1: only a meta outside
  `next/head` stays put, and neither kind reaches a page entered by `next/link`.

## 4. Rest of M8

| Case (policy in a meta) | Result |
| --- | --- |
| Core over https: page / URL worker / `blob:` worker, fetch to another origin and `new Function` | blocked / **allowed** / blocked, as over http |
| `blob:` worker started BEFORE a second meta (`connect-src 'self'`) | **not reached**: its fetch and WebSocket to the host the first policy allowed still work; the page and a `blob:` worker started afterwards are blocked |
| `data:` worker under `worker-src 'self' blob:` | refused (`worker-src` event, `error` on the worker) |
| `data:` worker where the policy lets it start | inherits the page's policy (allowed host passes, other host and `new Function` refused); its origin is `null`, yet `'self'` still means the page's origin |
| Inline and external script before the meta | both run; before the meta is read they may do anything (`new Function`, a fetch to another origin); their functions and a timer they set are bound by the policy afterwards |
| Inline script after a meta with `script-src 'self'` | does not run |
| `base-uri 'self'` | enforced: a `<base>` to another origin is ignored |
| `form-action 'self'` | enforced: no request; Firefox's `form.submit()` also throws |
| `img-src 'self' blob: data:`, `new Image().src` and a CSS background to another origin | both blocked, nothing reaches the other origin |
| `'self'` in `connect-src`, WebSocket to the page's own host and port | allowed: `ws:` from http, `wss:` from https; another port is blocked (Firefox's constructor throws, Chromium fires `error`) |

## 5. Surprises

- **The narrowing at consent does not reach a running `blob:` worker**: a worker keeps the policy it was started
  under, so one started before consent keeps `connect-src … wss:` for any host. The plan already keeps the
  connection on the page (R3, D33) and E1 scans worker code; start any `blob:` worker of the hub after the consent's
  meta is in, and never rely on that meta for a worker already running.
- **A changed `content` attribute**: Chromium enforces the new text as one more policy; Firefox ignores the change,
  as the specification says. Both only narrow. Rule: never edit a policy meta, add a new one.

## Not measured

Safari; back/forward-cache restores and `router.push` (only clicks on `next/link`); the hash policy on a real tool
page and violations during hydration (M21's open item); nested, shared and service workers under a narrowing.
Read, not measured: that the post-build meta behaves under `next/head` as the `_document.tsx` one (neither carries
`data-next-head`; the server-inserted L and H metas did stay put).

## For the coordinator to merge

**docs/log-hub/plan.md**
- D64, append: "M17 (2026-12-13): a page with this policy after the charset meta, with the hashes of its two inline
  scripts, hydrates and navigates in Edge 159, Chrome 158 and Firefox 162; the policy comes from the post-build
  step, never from `next/head`, whose metas are removed and re-added on navigation while their policies stay."
- D70, after "no dialog without the hub's strict policy in the document": "(asked with a probe, not by looking for
  the meta: an inline script element the strict policy must refuse, and the `originalPolicy` of its violation event
  equal to the hub's meta text; M17: not fooled by a `next/link` into the page, under 1 ms, no network)". And add:
  "The narrowing meta added at consent binds the page and workers started after it, not a `blob:` worker already
  running (M17)."

**docs/connections/policy.md**
- E2, replace "(a later meta policy narrows, and a `blob:` worker started after it inherits the narrowed policy:
  measured … over `http://127.0.0.1`)" with "(a later meta policy narrows the page and every `blob:` worker started
  after it, but not one already running: measured 2026-12-13 in Edge 159, Chrome 158 and Firefox 162 over
  `http://127.0.0.1` and `https://127.0.0.1`, M8 and M17)".
- E2, add: "From a meta, `form-action`, `base-uri` and `img-src` (CSS backgrounds too) are enforced, `'self'` covers
  a WebSocket to the page's own host and port, and `worker-src 'self' blob:` refuses a `data:` worker (M17). The
  meta is written by the post-build step, never through `next/head`, and is never edited: Chromium takes a changed
  `content` as one more policy, Firefox ignores it."
- "Limits of the guarantee", replace "not measured: Safari, an `https:` origin, a `blob:` worker started before a
  narrowing policy was added" with "the same over `https://127.0.0.1`; not measured: Safari", and add: "A `blob:`
  worker already running keeps the policy it was started under, so the narrowing added at consent does not bind
  it. A script that runs before the policy meta is read is not bound until then. After a client-side navigation
  the document keeps the policies of the page it was loaded as and never gets the new page's own: whether a strict
  policy is in force is asked with a probe (Log hub plan D70), not by looking for a meta."

**docs/log-hub/research-browser.md**
- M8, replace the sentence starting "Left:" with: "**The rest measured 2026-12-13**, see
  [notes-M17.md](notes-M17.md) (also over `https://127.0.0.1`): a `blob:` worker started before the narrowing is not
  reached; a `data:` worker is refused by `worker-src 'self' blob:` and inherits the page's policy where it may
  start; a script before the meta runs unbound until the meta is read; `form-action`, `base-uri` and `img-src` are
  enforced; `'self'` matches `ws:`/`wss:` to the own host and port. Left: Safari."
- M17, append: "**Measured 2026-12-13**, see [notes-M17.md](notes-M17.md): as expected in the three browsers;
  `next/head` replaces its meta element while the policy stays, and leaves other metas alone; the hub's check is an
  inline-script probe with the event's `originalPolicy`. Left: Safari, back/forward cache."
