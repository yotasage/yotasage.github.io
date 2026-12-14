# Link protocol crypto checks (Log hub, M16)

The handshake and sealed messages of [docs/log-hub/protocol.md](../../../../docs/log-hub/protocol.md) in each
language the Log hub will use, checked byte for byte against one Node reference. Results: `docs/log-hub/notes-M16.md`.

| File | What |
| --- | --- |
| `ref.mjs` | The Node reference (built-ins only). `node ref.mjs` checks the published Noise vector. |
| `gen-vectors.mjs` | Writes `vectors.json` from `ref.mjs`: the token rows of protocol.md §10, RFC 7748 / RFC 4231 / GCM-spec primitives, the published Noise vector, two own transcripts (key types 1 and 2: both messages, hash, keys, 3 sealed messages each way), negatives and low-order points. Refuses to write if any known answer differs. |
| `wc.mjs` | Web Crypto in a real browser (headless) on `127.0.0.1:39421`: the published vector, the token and resume keys, low-order points, and throughput on the page and in a dedicated worker (5 runs of 2 s, seal and open, 32 KiB). |
| `py/loghub_crypto.py` | The Python receiver's crypto, two backends: `cryptography` and pure Python (RFC 7748 X25519, AES-256-GCM; SHA-256/HMAC from the standard library). |
| `py/check.py`, `py/bench.py` | Run `vectors.json` against a backend; measure 32 KiB seal/open. |
| `rust/` | The same in Rust (x25519-dalek, aes-gcm, sha2, hmac); throwaway crate, `target/` ignored. |

## Run

```sh
node gen-vectors.mjs                         # (re)writes vectors.json
python py/check.py both                      # or: cryptography | pure   (pip install cryptography for the first)
python py/bench.py cryptography 2 5          # seconds per run, runs
python py/bench.py pure 2 1                  # pure Python is about 1 MB/s: one short run
cd rust && cargo run --release -- check
cd rust && cargo run --release -- bench 2 5
node wc.mjs "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" chromium
node wc.mjs "C:\Program Files\Google\Chrome\Application\chrome.exe" chromium
node wc.mjs "C:\Program Files\Mozilla Firefox\firefox.exe" firefox
```

`check.py` must not run with `python -I` when the `cryptography` backend is wanted from a `pip install --user`
(isolated mode leaves out the user site). Each check prints `N/N checks pass` and exits 1 on any failure.
