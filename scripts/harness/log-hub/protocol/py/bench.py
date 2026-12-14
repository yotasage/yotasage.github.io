"""Throughput of sealing and opening 32 KiB messages (one DATA message's payload) under one key, nonce counting up.
Run: python bench.py <cryptography|pure> [seconds per run = 2] [runs = 5]
Prints one JSON line: MB/s (10^6 bytes) per run and the median, for seal and open."""
import json
import os
import statistics
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import loghub_crypto as L  # noqa: E402

SIZE = 32768


def measure(fn, seconds):
    n, t0 = 0, time.perf_counter()
    while True:
        fn(n)
        n += 1
        dt = time.perf_counter() - t0
        if dt >= seconds:
            return n * SIZE / dt / 1e6, n, dt


def main():
    be = L.backend(sys.argv[1])
    seconds = float(sys.argv[2]) if len(sys.argv) > 2 else 2.0
    runs = int(sys.argv[3]) if len(sys.argv) > 3 else 5
    g = be.aead(bytes(range(32)))
    pt = os.urandom(SIZE)
    ct0 = g.encrypt(L.nonce(0), pt, b"")
    out = {"backend": be.name, "seconds": seconds, "message": SIZE}
    for op, fn in (("seal", lambda n: g.encrypt(L.nonce(n), pt, b"")),
                   ("open", lambda n: g.decrypt(L.nonce(0), ct0, b""))):
        rs = [measure(fn, seconds) for _ in range(runs)]
        out[op] = {"mb_s": [round(r[0], 3) for r in rs], "messages": [r[1] for r in rs], "median_mb_s": round(statistics.median(r[0] for r in rs), 3)}
    print(json.dumps(out))


if __name__ == "__main__":
    main()
