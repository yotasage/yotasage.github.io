# M17 and the rest of M8: meta policies across navigation, workers and document order

Measurement steps M17 and M8 of the Log hub plan ([docs/log-hub/notes-M17.md](../../../../../docs/log-hub/notes-M17.md)
has the results). Nothing here is Log hub code or site code. Node built-ins only; the servers listen on `127.0.0.1`
(ports 8790–8793 over http, 8795–8798 over https) and the browsers are the installed Edge, Chrome and Firefox,
headless, each with a throwaway profile folder in the system's temp folder that the script deletes. The https
certificate is self-signed, made for each run by the `openssl` that comes with Git (or the one `OPENSSL` names) in a
temp folder, and deleted with it; Chromium gets `--ignore-certificate-errors`, Firefox a `cert_override.txt` in its
throwaway profile. Nothing is installed and no certificate store is touched.

## Run it again

```
node scripts/harness/log-hub/measure/m17/run.mjs
```

prints where the policy meta sits in the exported HTML, then per browser one table of the scratch cases (over http
and https) and one of the navigation scenarios, then the rows on which the browsers differ. About 30 seconds per
browser. It exits 1 when a run did not finish or a profile folder could not be removed.

| Option | What it does |
| --- | --- |
| `--browsers edge,firefox` | Only these browsers (`edge`, `chrome`, `firefox`; one that is not installed is skipped) |
| `--cases misc,dom` | Only these scratch cases, and no navigation part |
| `--no-next` | No navigation part (needs no export) |
| `--no-https` | No https servers and runs |
| `--out dir` | The export with the temporary pages, if it is neither `out/` nor `node_modules/.cache/m17-out` |
| `--json file.json` | Every browser's full answers |

The scratch cases need nothing but this folder. The navigation part needs an export that holds the temporary pages;
`setup.mjs remove` leaves it in `node_modules/.cache/m17-out` (git-ignored, about 180 MB, safe to delete). To build
it again (one export build, several minutes; never commit anything under `pages/`):

```
node scripts/harness/log-hub/measure/m17/setup.mjs install
npm run build:export
node scripts/harness/log-hub/measure/m17/setup.mjs remove
```

`install` writes `pages/m17-{a,b,s,n,d,h}.tsx` from `page.tsx.txt`, rewrites `pages/_document.tsx` as a class that adds
one policy meta on `/m17-d` only (it stops if that file no longer has the lines it expects), and parks an existing
`out/` in `node_modules/.cache/m17-out-before`. `remove` deletes the pages, restores `pages/_document.tsx` and
`next-env.d.ts` from git, moves the experiment's `out/` aside, puts the parked `out/` back, writes the generated
sitemap and page list again, and says whether `pages/` is as in git.

## Files

| File | What it is |
| --- | --- |
| `run.mjs` | The one command: certificate, servers, browsers, tables |
| `server.mjs` | The servers; the policies of the temporary pages (`PAGE_POLICY`, the planned site policy and hub policy), the navigation scenarios (`SCENARIOS`) and the scratch cases' documents (`caseTable`) |
| `lib.js` | What every test document shares: the list of `securitypolicyviolation` events, fetch, WebSocket and worker helpers |
| `cases.js` | What each scratch case does |
| `worker.js` | The probe worker, started from its URL, a `blob:` URL or a `data:` URL |
| `driver.js` | Runs inside the temporary pages: measures at every arrival, then clicks the link the server names |
| `page.tsx.txt` | The source of the temporary pages (`__NAME__`, `__HEAD__` filled in by `setup.mjs`) |
| `setup.mjs` | Puts the temporary pages in and takes them away |

## The scratch cases

`f1`, `f2`, `f3` are the other origins. `core` repeats the earlier measurement (`../../csp/run.mjs`). `narrow`: a
`blob:` worker started before a second meta. `data-a/b/c`: a `data:` worker under three policies. `early`: scripts
before the meta. `misc` and `misc-control`: `form-action`, `base-uri`, `img-src`, with and without them. `ws-self`:
`'self'` against a WebSocket to the page's own host and port. `dom`: a meta in `<body>`, a changed `content`, a
removed meta.

## The navigation scenarios

Pages `m17-a`, `m17-b`, `m17-s` carry a policy through `next/head` (A allows f1 f2, B f2 f3, S none), `m17-d` through
`pages/_document.tsx` (D allows f1 f3), `m17-n` and `m17-h` none in their source. In the last scenario the server puts
the planned site policy (L) into `m17-n`'s HTML and the planned hub policy (H, with the hashes of the page's inline
scripts) into `m17-h`'s, after the charset meta, as the plan's post-build step will. At every arrival the driver
lists the policy metas in the DOM, fetches f1 f2 f3, reads which policies reported a block (`originalPolicy` of the
events), and runs the check proposed for the hub: an inline script element that H must refuse.
