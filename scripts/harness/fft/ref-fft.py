"""Reference FFTs for A-FFT (docs/fft/accuracy.md 4): numpy's rfft (real input) and fft (complex input) of the
harness's counter-based inputs at N = 2^k, 3*2^k, 5*2^k, 15*2^k and primes up to 2^20 + 7, stored as the spectrum's
energy, three bins and four random projections (not whole spectra). Writes ref/fft.json. Run: python -E -P ref-fft.py"""

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -P leaves the script's folder off the path
from refcommon import num, projections, u01, versions, write_json

REAL_NS = [8, 1024, 65536, 1 << 20, 3 * 1024, 3 * 65536, 5 * 4096, 15 * 1024, 15 * 65536, 7, 1021, 65537, (1 << 20) + 7]
COMPLEX_NS = [1024, 3 * 1024, 15 * 1024, 1021, 65537]
SEED_RE, SEED_IM = 5000, 5001
PROJ = (7000, 7001, 7002, 7003)


def is_prime(n):
    return n > 1 and all(n % d for d in range(2, int(math.isqrt(n)) + 1))


def entry(kind, n, X):
    picks = sorted({0, 1, len(X) // 3, len(X) - 1})
    return {
        'kind': kind, 'n': n, 'len': len(X), 'prime': is_prime(n),
        'energy': num(math.fsum(np.abs(X) ** 2)),
        'idx': picks, 're': [num(X[i].real) for i in picks], 'im': [num(X[i].imag) for i in picks],
        'proj': projections(X, PROJ),
    }


def main():
    out = []
    for n in REAL_NS:
        x = u01(n, SEED_RE) - 0.5
        out.append(entry('real', n, np.fft.rfft(x)))
    for n in COMPLEX_NS:
        z = (u01(n, SEED_RE) - 0.5) + 1j * (u01(n, SEED_IM) - 0.5)
        out.append(entry('complex', n, np.fft.fft(z)))
    write_json('fft.json', {'made': versions(), 'seeds': [SEED_RE, SEED_IM], 'projSeeds': list(PROJ), 'entries': out})


if __name__ == '__main__':
    main()
