# M16: the link protocol's crypto in Python, Rust and a browser worker

Measured 2026-12-14 (Opus 5.5) with `scripts/harness/log-hub/protocol/` ([README](../../scripts/harness/log-hub/protocol/README.md)),
on the owner's PC (AMD Ryzen 9 7950X, 16 cores, Windows 11), while another agent ran the M1 browser kit on the same PC.
The first part of M16 (the published vector in Web Crypto in three browsers, Fable 5.2, 2026-12-13) is in
[measurements.md](measurements.md). Everything below is **measured** unless marked.

## 1. One set of vectors for every implementation

`gen-vectors.mjs` writes `vectors.json` from the Node reference `ref.mjs` (which now exports its primitives; its own
checks are unchanged). Before writing it checks every known answer and refuses to write on any difference:

- protocol.md §10.1: all seven token rows (typed form, normalisation, Luhn mod 32 check, canonical bytes, token key),
  the five rejects (wrong check, 25 and 27 characters, a `U`, kind `D` with a valid check) and the resume key:
  **all match the table in protocol.md**;
- §10.2: the published Noise vector (snow's cacophony `Noise_NNpsk0_25519_AESGCM_SHA256`): both messages, the
  handshake hash and four transport messages;
- §10.3 (a first form; the frozen file is made at the freeze): two own transcripts, key type 1 (token kind `A`, row 1)
  and key type 2 (resume, `S` = 00..1f, session 0102030405060708), with fixed ephemeral keys: message 1 as sent
  (header ‖ e ‖ tag, 64 bytes), message 2 (48 bytes), handshake hash, both keys, and three sealed messages each way at
  n = 0, 1, 2 (`HELLO`, `CONFIRM`, a `DATA` with an offset above 2^32; `WELCOME`, `COMMITTED`, `ACK`);
- §10.4 (handshake part): message 1 under a wrong key, kind `A` changed to `B`, byte 7 non-zero, a bit flipped in e or
  in the tag, 63 and 65 bytes; message 2 with a bit flipped in the tag or in e; a replayed sealed message;
- low-order X25519 points: the seven of the usual list (0, 1, the two of order 8, p − 1, p, p + 1) and the same with
  the top bit set (14), each refused by X25519; three messages 1 that carry such a point as e **with a valid tag**
  (the psk is right), which the receiver must refuse at `ee`; and the top-bit positive (a public key with bit 255 set
  gives the same result as with it cleared);
- §10.6: RFC 7748 §5.2 vector 1 and the §6.1 key pairs and shared secret both ways, RFC 4231 cases 1, 2 and the
  131-byte key, SHA-256 of "", "abc" and 1000 × "a", AES-256-GCM of the GCM spec's test cases 13 and 14 (empty and one
  zero block) plus Node-made cases with associated data and an empty plaintext, odd lengths, and a 1,000-byte message.

## 2. Results

| Implementation | Checks of vectors.json | Low-order points |
| --- | --- | --- |
| Python 3.14.4 with `cryptography` 51.0.1 (OpenSSL 4.1.1) | **123/123 pass** | `exchange()` raises `ValueError("Error computing shared key.")` for all 14 (OpenSSL refuses the all-zero result); mapped to "rejected"; an all-zero check stays behind it |
| Python 3.14.4 pure (standard library only) | **123/123 pass** | the ladder returns all zeros; the code refuses it (RFC 7748 §6.1) |
| Rust 1.99.1, x25519-dalek 3.0.0, aes-gcm 0.11.1, sha2 0.11.3, hmac 0.13.0 | **123/123 pass** | `diffie_hellman` returns zeros; `SharedSecret::was_contributory()` is false and the code refuses it |
| Web Crypto, headless Edge 159, Chrome 158, Firefox 162 (`wc.mjs`, new part) | **53/53 pass** in each (7 token rows, both transcripts byte for byte, all 14 low-order points throw) | `OperationError` (Chromium), `DataError` (Firefox), as on 2026-12-13 |

So every path makes the same bytes as `ref.mjs` on every vector, on both full handshakes and on the three sealed
messages each way, and opens what the others sealed. Every path ignores the top bit of a public key. In all
three new paths the receiver checks message 1's tag under the key before any X25519, as §4 asks; a message 1 with a
low-order e and a valid tag gets through that check and is refused at `ee` (one X25519 spent, nothing changed).

The pure path is about 180 lines in [loghub_crypto.py](../../scripts/harness/log-hub/protocol/py/loghub_crypto.py):
X25519 by the RFC 7748 ladder on Python integers (u masked to 255 bits, reduced mod p), AES-256 by T-tables built at
import, GCM with GHASH by 16 tables of 256 multiples of H built per key, CTR by one big-integer XOR per message. It is
**not constant-time** (table lookups depend on key and data; Python integers are not constant-time). For a receiver on
the visitor's own PC that reads only its own connection this is a known, small risk; the note shown when the pure path
runs should say "slower fallback" and suggest `pip install cryptography`.

## 3. Throughput, 32 KiB messages (one `DATA` payload), one key, nonce counting

Medians of 5 runs of 2 s (pure Python: one run of 2 s each way). MB/s = 10^6 bytes per second of plaintext.
"Load" is `(Get-CimInstance Win32_Processor).LoadPercentage` sampled before and during the run (whole PC, 32
threads; the other agent's browsers kept it low).

| Path | Seal MB/s (median; runs) | Open MB/s (median; runs) | Load % |
| --- | --- | --- | --- |
| Python + `cryptography` (OpenSSL 4.1.1) | **9,830** (9,577–10,065) | **9,961** (9,779–10,168) | 5 / 0 |
| Python pure | **1.10** (68 messages in 2 s) | **1.14** (70 messages) | 2 / 6 |
| Rust release (aes-gcm 0.11.1, AES-NI + CLMUL picked at run time) | **3,021** (2,884–3,058) | **2,984** (2,917–3,079) | 4 / 0 |
| Edge 159, dedicated worker | **1,431** (1,334–1,470) | **1,560** (1,506–1,588) | 6; 0–10 during |
| Chrome 158, dedicated worker | **1,473** (1,243–1,509) | **1,500** (1,459–1,551) | 7; 1–12 during |
| Firefox 162, dedicated worker | **1,035** (905–1,058) | **964** (861–977) | 2 / 12 |
| for comparison: on the page, one 0.5 s run (seal) | Edge 941–1,104, Chrome 971–1,233, Firefox 901–957 | | |

The worker awaits each `encrypt`/`decrypt` before the next (one in flight, as a hub sending in order would). A first
Edge/Chrome round read 29 % and 26 % load right around the runs (the headless browser's own start-up); both were rerun
and the table holds the reruns (the first round gave 1,349/1,567 and 1,435/1,568: the same).

**Firefox on the page now runs at about 900–960 MB/s**, not 85 MB/s as on 2026-12-13 (same Firefox 162, same 0.5 s
loop, three runs today). The cause of the low figure then is not known (Unsure: load on the PC at the time, or a
first-call cost in a short run); today's worker figures agree with today's page figures.

Other costs measured with the same code (mean of 200–3,000 calls):

| | `cryptography` | pure |
| --- | --- | --- |
| one X25519 | 0.049 ms | 0.75 ms |
| receiver side of a handshake (check message 1, make message 2) | 0.12 ms | 5.8 ms |
| message 1 tried under one wrong key (the §4 search over live and dead tokens) | 0.018 ms | 2.1 ms (of which 1.1 ms is the per-key GHASH tables) |

**What it means.** The receiver's crypto is never the limit with `cryptography` or in Rust, and in the browser the
worker seals at 1–1.5 GB/s, a thousand times any logging rate. The pure fallback carries about **1.1 MB/s** of `DATA`
on this PC (6× the 180 kB/s found for `zerodep`'s fallback in research-network.md §4, which used a slower GHASH); a
slow laptop may give a third of that. That is enough for serial logs and the bench but not for a burst catching up
megabytes after a long outage (about 1 s per MB). The worst §4 key search (16 live + 16 dead tokens, every try failing)
costs about 70 ms in pure Python; per unfinished handshake that is acceptable with §8's limit on them.

## 4. Licences

- Python: `cryptography` 51.0.1 Apache-2.0 OR BSD-3-Clause; its dependencies `cffi` 2.1.1 MIT-0 and `pycparser` 3.0
  BSD-3-Clause; its wheel bundles OpenSSL 4.1.1 (Apache-2.0). Installed with `pip install --user cryptography` (owner's
  approval 2026-12-14). The pure path uses only the standard library.
- Rust (every crate in the build, from `cargo metadata`): MIT OR Apache-2.0 for aead, aes, aes-gcm, block-buffer,
  cfg-if, cipher, cmov, const-oid, cpubits, cpufeatures, crypto-common, ctr, ctutils, digest, getrandom, ghash, hex,
  hmac, hybrid-array, inout, itoa, libc, polyval, proc-macro2, quote, rand_core, rustc_version, semver, serde(_core,
  _derive), serde_json, sha2, syn, typenum, universal-hash, zeroize, curve25519-dalek-derive; **BSD-3-Clause** for
  x25519-dalek 3.0.0, curve25519-dalek 5.1.0 and subtle 2.6.1; fiat-crypto MIT OR Apache-2.0 OR BSD-1-Clause; memchr
  Unlicense OR MIT; zmij MIT; r-efi MIT OR Apache-2.0 OR LGPL-2.1-or-later (UEFI only, not built on Windows);
  unicode-ident (MIT OR Apache-2.0) AND Unicode-3.0 (a build-time dependency of the proc macros, not in the binary).
  All fit CLAUDE.md's list; Unicode-3.0 is a permissive data licence not on the list, worth one line to the owner if
  the receiver ships with `serde_derive` (the real receiver may not need serde at all). serde_json and hex are only for
  reading the vectors here. The release binary (check and bench, with serde_json) is 450 kB unstripped.
- Newest versions were taken (`cargo search`, 2026-12-14): x25519-dalek 3 (needs the `static_secrets` feature for a
  fixed key), aes-gcm 0.11, sha2 0.11, hmac 0.13 (the `hybrid-array` generation of RustCrypto).

## 5. Changes to the kit

- `ref.mjs`: one `export { … }` line at the end; nothing else.
- `wc.mjs`: runs `vectors.json` (token rows, both transcripts, low-order points), measures in a dedicated worker
  (`/w.js`, 5 × 2 s seal and open), starts Chromium with `--disable-sync --disable-features=msImplicitSignin`, waits up
  to 120 s, and deletes its temporary profile afterwards.
- New: `gen-vectors.mjs`, `vectors.json`, `py/` (`loghub_crypto.py`, `check.py`, `bench.py`), `rust/` (Cargo.toml,
  Cargo.lock, src/main.rs; `target/` ignored), README.md.

## 6. What is left

- The frozen `helper/spec/vectors.json` (§10) with all ten groups: codecs, tail hash, file names, sealed-message
  order negatives (`CONFIRM` not second) and the black-box scenarios belong to the receiver's code, not to M16.
- Safari / WebKit (no Windows build): the X25519 and AES-GCM paths are untested there.
- The pure path on a slow machine (a lab laptop or a Raspberry Pi) and on Python 3.11, the minimum: only 3.14.4 here.
- Pipelining in the worker (several `encrypt` calls in flight) was not measured; not needed at these rates.

## For the coordinator to merge

**measurements.md, M16** (replace "Left: the Python receiver's two paths, Rust, and a worker." with):

> **Rest measured 2026-12-14** (Opus 5.5, [notes-M16.md](notes-M16.md)): one `vectors.json` made from `ref.mjs`
> (all §10.1 token rows and rejects, the published vector, two own transcripts with 3 sealed messages each way,
> handshake negatives, 14 low-order points, RFC 7748/4231 and GCM-spec primitives) passes byte for byte in Python 3.14
> with `cryptography` 51.0.1 and in pure Python (123/123 each), in Rust with x25519-dalek 3 and aes-gcm 0.11
> (123/123), and in Web Crypto in Edge, Chrome and Firefox (53/53). Low-order points are refused on every path
> (`cryptography` raises, pure Python and Rust see an all-zero result). 32 KiB seal/open: `cryptography` about 9.9
> GB/s, Rust 3.0 GB/s, a dedicated worker 1.4–1.5 GB/s in Edge and Chrome and 1.0 GB/s in Firefox, pure Python
> 1.1 MB/s. Firefox on the page also runs at about 0.9 GB/s now. Left: Safari, the pure path on a slow machine and on
> Python 3.11.

**findings.md** (one item, where the receiver's languages are discussed):

> The pure-Python fallback carries about 1.1 MB/s of `DATA` on a fast PC (a slow laptop maybe a third), costs 5.8 ms
> per handshake and about 2 ms per key tried in the §4 search, and is not constant-time: enough for live logs, slow for
> catching up megabytes after an outage. The receiver should say when it runs on the fallback and suggest
> `pip install cryptography` (9.9 GB/s). With `cryptography`, in Rust and in a worker the crypto is never the limit.
> `cryptography`'s X25519 raises `ValueError` on a low-order point rather than returning zeros; the receiver maps any
> X25519 error to "rejected", as the tab does.
