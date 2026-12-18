# Review of N5 (`6454766b`, protocol split & 2026-12-18 corrections)

Reviewed `6454766b` (`protocol.md`, `protocol-ws.md`, `protocol-post.md`, `plan.md`, `CLAUDE.md`) vs `decisions-2.md` (D87-D93), `notes-N1/N3a/N3b/P5/P6.md`, `review-N2/N3a-gemini.md`, `review-o11-opus/gemini.md`, `policy.md`, and `rehearsal/` (`README.md`, `rx*.mjs`, `link-core.mjs`, `../reach/guards.mjs`).

**Counts:** 4 must-fix, 6 should-fix, 4 nit.

## Findings

### Must-fix

1. **Missing `senderOf` anti-spoofing lets Funnel strangers bypass limits/eviction** (`protocol.md` §8:279-280).
   Says only *"the tunnel's `cf-connecting-ip` or its `x-forwarded-for`, believed only from loopback"*, omitting `notes-N1.md` fix #2 (`guards.mjs:78-107`, `rehearsal/README.md:68`): ignore `cf-connecting-ip` on Tailscale (`Tailscale-Funnel-Request`, `Tailscale-User-Login`, `*.ts.net` `Host`; Funnel does not strip it), take the **rightmost** valid `x-forwarded-for` IP (not client leftmost), validate IP syntax, lower-case IPv6. Otherwise Funnel strangers rotate forged `CF-Connecting-IP` per open to bypass limits and evict the owner. *Fix:* Loopback trust (`127.0.0.1`/`::1`/`::ffff:127.0.0.1`), `cf-connecting-ip` only off Tailscale, else rightmost valid `x-forwarded-for` IP (validated, lower-cased).

2. **Key-type-2 limit ("per sender, and ... also per session id") lets a same-NAT/Funnel stranger starve resumes** (`protocol.md` §8:280-283).
   *"and ... also"* reads as AND, contradicting its rationale and `review-o11-opus.md` §2.6 (*"per session id for key type 2 ..., per sender for key type 1"*). Under shared NAT (or Funnel without `X-Forwarded-For`, Open #5), a key-type-1 flood exhausts per-sender 10/s and blocks resumes; keying per-session buckets on *unknown* ids lets strangers bypass limits and grow memory. *Fix:* Key type 2 with a **known** live session id counts only against its session budget and reserved global share (independent of per-sender); key type 1 and unknown ids count against per-sender and the unreserved ceiling.

3. **No tab pre-open timeouts; blackholed handshake wedges tab and rehearsal's `4408` violates §9/A.2** (`protocol.md` §4:98-100, §6:172-179, §9:305,309; `protocol-ws.md` §A.2:23-24).
   §4 gives only receiver timeouts (10 s msg 1, 10 s `HELLO`); §6 "Liveness" runs only after commit (`PING` forbidden before `COMMITTED`, §5). No tab timeout covers open-wait, msg 2, `WELCOME`, or `COMMITTED`, wedging the tab on a silent proxy. Rehearsal invented `15/10/15 s` (`link-core.mjs:637-638`) with `4408`, violating §9 (`4408 | receiver`) and A.2 (tab sends only `1000`, `4400`, `4000`). *Fix:* Define tab pre-open timeouts on worker ticks (close `4000`, back-off retry, e.g. 15 s WS open, 10 s msg 2, 15 s `WELCOME`/`COMMITTED`; failed open, never rejection) and add to §9 `4000`.

4. **Token creation/revocation omitted from fsynced log, risking resurrection of a revoked token** (`protocol.md` §8:247-266).
   §8 omits token creation, revocation, and expiry/quota changes from the log, yet calls `state.json` *"a snapshot of the log"* where *"a snapshot that gives up loses nothing"*. If Defender blocks `state.json`'s rename during revocation and the receiver restarts, log replay resurrects the revoked token. Line 265 ("Compaction") also still says *"only from counts already durable"*. *Fix:* Log token creation, revocation (fail-closed), and expiry/quota changes; change line 265 to *"state and counts already durable and in memory"*.

### Should-fix

5. **"Failed open" includes `4401`/`4403`/`4426`/`4429`, falsely triggering A.5 and contradicting B.6** (`protocol.md` §7:225-229; `protocol-ws.md` §A.5:53; `protocol-post.md` §B.6:68-71).
   §7 counts any end before `WELCOME` as a failed open and triggers A.5 after 3/60 s, so three `4429`s (flood) or `4401`/`4403`s (wrong/revoked key) - which reached the receiver - trigger A.5 (*"refuses WebSocket"*) and contradict B.6 (*"never because ... a 4429"*, `review-o11-opus.md` §2.1). B.6:68-69 also assumes an automatic HTTPS probe instead of A.5's click. *Fix:* Limit A.5/B.6 to pre-`101` failure or `1006` before any unit (excluding `4401`/`4403`/`4426`/`4429`/`1013`); reconcile B.6 with A.5.

6. **`protocol-ws.md` A.2 inverts `notes-N3a.md` fix 3 (receiver vs tab async decryption queue)** (`protocol-ws.md` §A.2:27-28; `protocol.md` §6:169).
   A.2 says *"the receiver runs its close in the same queue as its sealed messages ... (notes-N3a.md, review fix 3)."* Fix 3 (`review-N3a-gemini.md` #3, `link-core.mjs:306-310`) was on the **tab**: sync `onclose` overtook `BYE` awaiting `subtle.decrypt`, dropping `BYE stop/expired/quota/disk` so the tab retried forever. *Fix:* In `protocol.md` §6 (`BYE`, all bindings), require sender to drain outbound units before closing and recipient to serialize close behind pending decryption; fix A.2.

7. **Transport leakage in §4/§7/§8 and §8 CORS contradiction with A** (`protocol.md` §1:29, §4:99-100, §7:227-229, §8:283-286; `protocol-ws.md` §A.1, §A.5:57).
   §1 claims *"Nothing in §2-§8 depends on which binding carries the units"*, yet §7 hardcodes WS (3/60 s, 3 in a row) vs POST (1, 7.5 s), §4 adds a POST note, and §8 mandates HTTP `421`/`403`, *"CORS headers ... on every answer including refusals"*, and *"Request bodies ... capped"*. That contradicts A.5 (*"`/reach`: ... no CORS"*) and A.1 (WS upgrades send no CORS, `rx.mjs:584`, and reject bodies `400`). *Fix:* Move binding thresholds/diagnosis from §7 to A/B (or qualify §1:29); scope §8 CORS and body caps to B `/link` only.

8. **"Verified rejection" contradicts §1/§7's "the path can forge it"; non-listed codes & first-consent UX ambiguous** (`protocol.md` §1:34-35, §7:217-223,233,239, §9:307-308).
   Calling bad msg 2 and pre-`WELCOME` `4401`/`4403` *"verified"* contradicts §1 and §7:218 (*"the path can forge it"*): D91 defeats *off-path* floods, not on-path forgery. §7:219-220 omits `4400`/`4409`/`4426`/`1002`/`1008`/`1009` from run-resetting codes. §7:233,239 imply immediate `"spent"` feedback at fresh consent, while §7/§9 apply 10-min retry to all pre-`WELCOME` `4401`/`4403` (`link-core.mjs:579-593`). *Fix:* Use *"explicit key rejection"*, state *"any other close/loss resets the run"*, clarify key-type-1 dialog vs key-type-2 resume.

9. **Missing HTTP/close codes, RFC 9112 smuggling guard, and eviction tie-breaking** (`protocol.md` §6:152, §8:276-278; `protocol-ws.md` §A.1; `protocol-post.md` §B.1-B.2, §B.4).
   A.1 omits upgrade `429`/`503` (`rx.mjs:587,591`), nests `1002` masking/RSV under *"Before message 1"* (applies always), and leaves >64 fragments' `1009` implicit (`rx-ws.mjs:68`). B omits `411`, `413`, `429`, `400` on bad/excess units, `4400` on `seq` 0 with `units.length !== 1`, reply `no-store` (`rx-post.mjs:7`), `403`/`404`/`421`->`1006`, and RFC 9112 §6.3 `400` on **both** `CL`+`TE` (`review-o11-opus.md` §2.4). §8 omits eviction tie-breaking (oldest existing, never newcomer) and 8-active refusal code; §6:152 omits `4400` on `HAVE`<`ACK` (§9 `4400`; `link-core.mjs:483` `4000`). *Fix:* Specify these codes, `CL`+`TE` `400`, `no-store`, tie-breaking, and `4400` in §6:152; lift `1002` out of "Before message 1".

10. **Unapproved `/reach` & unset caps missing from "Open at the freeze"; two Changes rows overstate rehearsal** (`protocol.md` §11:409-441; `protocol-ws.md` §A.5).
    A.5 presents `notes-P5.md`'s unattended recommendation (`GET /reach`) as settled without owner sign-off and omits hardening (`text/plain`, `nosniff`, `no-store`, `Host`, bodyless `GET`). "Open at the freeze" omits production per-session/global handshake caps and whether untested changes (`PING`/`PONG`, log commits) enter rehearsal before freeze. Row 9 claims `yes`, yet `link-core.mjs:449-496` never sets `f.eventSent=true` on closed `FILE` with `HAVE`==`closedSize` (`drainStep` sends duplicate `EVENT closed`); row 14 says `retry yes` for 3 s, while `rx-store.mjs:37` retries 5 s. *Fix:* Add `/reach` sign-off (`text/plain`) and production caps to "Open at the freeze"; qualify rows 9 and 14.

### Nit

11. **Broken `checkValue` path** (`protocol.md` §2:44): cites `reach/server.mjs`; N1 moved it to `reach/guards.mjs`.
12. **Minor §6 wording** (`protocol.md` §6:150-154,159,174): `ACK`-stall starts `0->positive`, resets on advancing `ACK`, clears at `0`; `HAVE`>`acked` updates `ACK`; `EVENT closed` needs `size==next` (else `4400`; `rx.mjs:454` checks `>=`).
13. **Rename flag & POST drain** (`protocol.md` §8:258; `protocol-post.md` §B.3:47): `MoveFileExW` needs `MOVEFILE_REPLACE_EXISTING|MOVEFILE_WRITE_THROUGH` (`0x9`); scope B.3:47 to *"closes after `BYE`"*.
14. **Headings & POST bits** (`protocol.md`:18,409,422; `protocol-post.md` §B.1:20): demote `Open at the freeze`/`Changes` to `###` under §11; zero reserved `flags` bits 1-7/`code` when open (`4400` on <3 B or bad bits).

## Checked and found correct

- **Crypto & sizes (§2-§5):** Crockford base32 token (26 ch, 120-bit, Luhn mod 32, `0`/`Z`, 25 B ASCII, domain-separated PSKs), 16 B header/prologue, `Noise_NNpsk0_25519_AESGCM_SHA256` (32 B name, BE nonces, 64 B msg 1, 48 B msg 2, tag before keygen/X25519, zero X25519 rejected, non-extractable key), sealed caps (65,519+16=65,535 B; `HAVE` 57 B; `DATA` 26-32,793 B; `ACK` 25 B; JSON <=4,096 B pre-parse), rekey (`2^31`/24 h; `2^32` stop).
- **Commit, `S`, durability (§6-§8):** Durable pending/commit before `WELCOME`/`COMMITTED`, fail-closed `1013`, token wiped at `COMMITTED`, `CONFIRM` only 2nd msg, pending-`S` fallback, `durable`/`next`, closed `FILE`<`held` -> `HAVE`, last 4,096 B kept, Win32 rename retry & raw codes 5/32 (`notes-P6.md`), torn-record cut.
- **Back-off, CSP, POST, links (§7, A.4, B.1-B.2, B.5):** Back-off (`1,2,4,8 s`, `10 s`/10 min, doubling/10 min to 5 min, +/-10%), meta `connect-src 'self' blob: data: wss://host:port` & `blob:` inheritance (`notes-P5.md`), simple POST, one-entry cache, uncached refused `seq` 0, all links (except #11) resolve.
