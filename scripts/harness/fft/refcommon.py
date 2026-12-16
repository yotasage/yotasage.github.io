"""Helpers shared by the FFT harness's Python references: the counter-based random numbers of lib.mjs (lowbias32 over
a counter, bit for bit), exact sums, the fixture files and compact JSON output. Run the references with
`python -E -P` from this folder (numpy and scipy live in the user site, which `-I` hides)."""

import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'fixtures', 'out')
REF = os.path.join(HERE, 'ref')
M32 = np.uint64(0xFFFFFFFF)


def h32(i, seed):
    """lowbias32 of counter i (array of ints) in stream seed, as lib.mjs h32."""
    i = np.asarray(i, dtype=np.uint64)
    x = (i * np.uint64(0x9E3779B1) + np.uint64((seed * 0x85EBCA77) & 0xFFFFFFFF)) & M32
    x ^= x >> np.uint64(16)
    x = (x * np.uint64(0x21F0AAAD)) & M32
    x ^= x >> np.uint64(15)
    x = (x * np.uint64(0x735A2D97)) & M32
    x ^= x >> np.uint64(15)
    return x


def u01(n, seed):
    """Values 0..n-1 of stream seed, uniform in (0, 1): (h + 0.5) / 2^32."""
    return (h32(np.arange(n, dtype=np.uint64), seed).astype(np.float64) + 0.5) / 4294967296.0


def fsum_c(z):
    """Exactly rounded sum of a complex array."""
    return complex(math.fsum(np.real(z)), math.fsum(np.imag(z)))


def projections(v, seeds):
    """Random projections sum_k c_k v_k with c_k = u01(k, seed) - 0.5: the compact stand-in for a whole vector."""
    out = []
    for s in seeds:
        c = u01(len(v), s) - 0.5
        p = fsum_c(c * v) if np.iscomplexobj(v) else complex(math.fsum(c * v), 0.0)
        out.append([p.real, p.imag])
    return out


def num(x):
    """A float for JSON: shortest round-trip repr; None for NaN and infinities."""
    x = float(x)
    return x if math.isfinite(x) else None


def write_json(name, obj):
    os.makedirs(REF, exist_ok=True)
    path = os.path.join(REF, name)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(obj, f, separators=(',', ':'), allow_nan=False)
        f.write('\n')
    print(f'{name}: {os.path.getsize(path)} bytes')


def load_fixture(name):
    """The fixture's sidecar (dict) and samples (float64), as generate.mjs wrote them."""
    with open(os.path.join(OUT, name + '.json'), encoding='utf-8') as f:
        meta = json.load(f)
    x = np.fromfile(os.path.join(OUT, meta['files']['samples']), dtype='<f8')
    return meta, x


def fixture_names():
    with open(os.path.join(OUT, 'index.json'), encoding='utf-8') as f:
        return json.load(f)['fixtures']


def versions():
    import scipy
    return {'python': sys.version.split()[0], 'numpy': np.__version__, 'scipy': scipy.__version__}
