# Review of N3c (`ab128422`, public Funnel run & kit)

Reviewed `ab128422` (`notes-N3c.md`, `protocol.md`, `public.mjs`, `rx-headers.mjs`, `rx.mjs`, `README.md`) vs P1 (`review-o11-opus.md` §3.2), `protocol.md` §7-§8, `guards.mjs`, `results/public-20261218-030213/`. Ran `test.mjs --quick` (PASS, 243 s; tree had unrelated edits; citations match `ab128422`).

## Findings

### Must-fix

1. **Funnel-off gaps & always `exit(0)`** (`public.mjs:43-45,115-140,156-158,246-247,318-325`).
   `SIGTERM`/`SIGHUP` are unhandled, leaving persistent `tailscale funnel --bg` ON (+ Edge/profile/`rx`). `run()` omits its child from `children` and `cleanUp()` does not kill/await in-flight `funnelOn()` (`L157,246`), so `SIGINT`/`hard` mid-`funnelOn()` can see `No serve config` and exit before orphaned `funnel --bg` re-enables Funnel. `L325` hardcodes `exit(0)` on errors/`!c.funnelOff`/data loss; `L136-140` lacks `.finally()` (fs error loops `uncaughtException`). *Fix:* Handle `SIGTERM`/`SIGHUP`; kill `run()` children before `funnelOff()`; guard fs writes; use `.finally()`; exit non-zero on error/`!c.funnelOff`/tab fail.

### Should-fix

2. **`notes-N3c.md` misattributes WS Funnel resume, single-route floor, `post/page` 404, and outage length** (`notes-N3c.md:23,49,52-58,88`; `public.mjs:242-246`).
   (a) `L52-54` blames all >10 s resumes on dead `to2` ("three fails at 10 s"). At `funnel-back` (`03:29:38.255Z`), WS tabs (`13.9/13.3 s`) were in their 3rd 15 s black-holed `open-wait` on Funnel (`route=0`), timing out (`4408`) `+5.4/+5.2 s` *after* return; the 1st switch to `to2` reset back-off (`3.1+4=7.1 s`, < route 0's `8 s`). (b) Single-route back-off + connect-to-`ACK` already topped 10 s (`10.1-11.1 s` WS; `13.1-15.1 s` POST: `3.6-4.7 s` RTTs + two 512 KiB POSTs), plus <=15 s black-hole open (~27 s). (c) `post/page` dropped at `+0.09 s` (`1006`, `POST answered 404`, 0 `4000` stalls, `downMs:86.3 s`), not 29.8 s `ACK`-stall (`L55-56`). (d) `L244` awaits `ping(FUN)` (`16.6 s`) before `sleep(60000)`, so Funnel was off **76.8 s** (`78.4 s` to `200`), not 60 s. *Fix:* Correct `notes-N3c.md`; time `OUT_MS` from `funnel-off-start`.

3. **Switch proposals miss POST and fail P1's 10 s goal on WS** (`notes-N3c.md:96-100`; `protocol.md:438-439`; `feed-run.mjs:133,156-166`; `link-core.mjs:212,232-257,744`).
   Proposal 3 (alternate 1 try each) is a no-op for POST (`fails=1` already alternated: `25.2-26.8 s` = `7.5 s` `seq=0` retries + `10 s` back-off + `~4 s` to `ACK`). On WS, one shared `10 s` back-off doubles per-route period to `~20 s` (`~23 s` to `ACK`; `~37 s` if `to2` black-holes). Proposal 2 (3 opens or 30 s) omits 30 s start (from fail #1's end, fail #2 is `17 s`, never firing; from drop, two 15 s timeouts = `~63 s`). `feed-run.mjs:156` also switches on receiver codes (`4401/4403/4426/4429/1013`), vs `protocol.md:238-239`. *Fix:* Skip POST `seq===0` retries; switch on **1st timeout (`4408`)** (3 tries for fast refusals; exclude receiver codes); once both fail, **probe pair then back off once** (<=1 dial/10 s/route) or Happy-Eyeballs (dial B after 2-3 s, close loser before `HELLO`); trim flat back-off to ~7-8 s.

4. **`public.mjs` falls back to tailnet on DoH failure** (`public.mjs:187-190`).
   If `dohA(FUN)` fails or Funnel is `AAAA`-only, Edge omits `--host-resolver-rules` and hits local Tailscale serve (`Tailscale-User-Login`). *Fix:* Reuse `pingUntil(FUN)`'s IP (or throw if `funnelUp && !funIp`); allow `AAAA`.

5. **`rx-headers.mjs` key hides XFF changes; strangers fill `max=200`** (`rx-headers.mjs:13,20-23,31-38`; `rx.mjs:568,598`).
   `key` (`L20`) omits `addr` counts/`rightmostIsCf`/`peerLoopback`/`httpVersion`, folding changed XFF counts into `count++`. Pre-`guard()` global `max=200` lets 200 scanner hits blind later routes. *Fix:* Key on `addr`+`peerLoopback`+`httpVersion`; cap per route (or post-`guard()`).

6. **`public.mjs` check & start-guard gaps** (`public.mjs:148-149,153,279-304,313`; `notes-N3c.md:36`).
   `L302` checks `feedState` only (not `location`/`hash` or disk `results`); `L313` silently masks tokens. A 5-tab 70-min run (`1.93 GB > 1.5e9`) raises `firstSeg>0`, yet `L290` ignores `rf.corrupt`/`corruptEv`/`DATA at` closes and `rr.held!==res.size` (N3c had `firstSeg===0`, `corruptEv===0`). `L149` checks port 8787 not `st0.noConfig`, risking wiping another serve rule. *Fix:* Check `location`/`hash`, flag `L313` hits, fold `rf.corrupt`/`corruptEv` & `resultsHeld===resultsSize`, require `st0.noConfig`.

### Nit

7. **`--tokens n` validation, loop `saveState()`, tests** (`rx.mjs:131-147`; `test.mjs`).
   `--tokens 0`/NaN becomes `1`; uncapped `n` saves per token; no tests for `--tokens`/`--header-log`. *Fix:* Require int `1..32`, save once, add test.

8. **Manual probe & `protocol.md` placement** (`protocol.md:437-439`; `notes-N3c.md:64-68`; `public.mjs:151,199`).
   Sent probe headers are prose-only (corroborated by `headers` L8-9 & `strangers`). `protocol.md:438-439` puts §7 proposals under item 5 not item 1; `L151` masks `FUN` while `L199`/`rx-headers.mjs` log it in `results/`. *Fix:* Script probe; move pointer to item 1.

## Checked and found correct

- **Data integrity:** 4 tabs `stopped` (`EVENT closed`=8, `sessions:[]`), `firstSeg===0`, `verifyDisk()` read `4x358.8 MB` (`0/0/0`, `corruptEv:0`), 4 `results` whole (65 recs), `0` preflights/stray drops.
- **Metrics:** Table, catch-up (`5.3-20.6x`, `c.openAt` to <=256 KiB post-`HAVE`), resume deltas, CPU (`~1.0%` avg, `7.5%` max/5 s), fsync (`69 ms`), disk (`1.44 GB`), strangers (9, 3 `/24`s) match logs.
- **Headers & §8:** `headers` L8-9 & `strangers` L1 confirm 1-entry `X-Forwarded-For` (replacing client-sent) and forged `CF-Connecting-IP` passthrough (`rightmostIsCf:false`), matching `guards.mjs`/§8.
- **Privacy & tokens:** `rx-headers.mjs` stores no tokens/cookies/`tailscale-user-*`/raw IPs; `--tokens n` writes `0600` `wx` git-ignored `*.token`, never prints tokens; `public.mjs` strips `#token=` from `timeline.jsonl`.
