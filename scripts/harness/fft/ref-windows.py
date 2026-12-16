"""Reference windows for A-WIN and A-FACTS (docs/fft/accuracy.md 4): scipy's get_window(..., fftbins=True) for every
window and parameter set of the tool at N = 7, 8, 1025, 4096, 65535, stored compactly (whole vectors for N <= 8;
else six sampled values, two random projections and the sum), and each window's figures (coherent gain, ENBW,
-3/-6 dB widths, scalloping, first null, highest sidelobe) from a dense DTFT of the 4096-point window.
Writes ref/windows.json. Run: python -E -P ref-windows.py"""

import math
import os
import sys

import numpy as np
from scipy.signal import get_window

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -P leaves the script's folder off the path
from refcommon import num, projections, versions, write_json

NS = [7, 8, 1025, 4096, 65535]

# (tool kind, tool params, label); the scipy spec is made from them in scipy_window.
CONFIGS = [
    ('rectangular', {}, 'rectangular'),
    ('hann', {}, 'hann'),
    ('hamming', {}, 'hamming'),
    ('blackman', {}, 'blackman'),
    ('blackman-harris', {}, 'blackman-harris'),
    ('nuttall', {}, 'nuttall'),
    ('flattop', {}, 'flattop'),
    ('bartlett', {}, 'bartlett'),
    ('welch', {}, 'welch'),
] + [('kaiser', {'kaiserBeta': b}, f'kaiser b={b:.4g}') for b in (2 * math.pi, 3 * math.pi, 6, 14, 24, 30)] \
  + [('chebyshev', {'chebyshevDb': a}, f'chebyshev {a} dB') for a in (50, 60, 100, 150)] \
  + [('gaussian', {'gaussianSigma': s}, f'gaussian s={s:.4g}') for s in (0.4, 1 / 3, 0.2, 1.0)] \
  + [('tukey', {'tukeyAlpha': a}, f'tukey a={a}') for a in (0.0, 0.25, 0.5, 1.0)]


def scipy_window(kind, p, n):
    if kind == 'welch':
        # scipy has no Welch (parabolic) window: the periodic one, as the symmetric one of n + 1 points truncated.
        k = np.arange(n)
        return 1.0 - ((k - n / 2) / (n / 2)) ** 2
    spec = {
        'rectangular': 'boxcar', 'hann': 'hann', 'hamming': 'hamming', 'blackman': 'blackman',
        'blackman-harris': 'blackmanharris', 'nuttall': 'nuttall', 'flattop': 'flattop', 'bartlett': 'bartlett',
    }.get(kind)
    if spec is None:
        spec = {
            'kaiser': lambda: ('kaiser', p['kaiserBeta']),
            'chebyshev': lambda: ('chebwin', p['chebyshevDb']),
            'gaussian': lambda: ('gaussian', p['gaussianSigma'] * n / 2),
            'tukey': lambda: ('tukey', p['tukeyAlpha']),
        }[kind]()
    return np.asarray(get_window(spec, n, fftbins=True), dtype=np.float64)


def figures(w):
    """Harris's figures from the DTFT of w sampled every 1/R bin out to 40 bins (exact sums for CG and ENBW)."""
    n = len(w)
    R = 512
    W = np.abs(np.fft.rfft(w, n * R))[: 40 * R + 1]
    db = 20 * np.log10(np.maximum(W / W[0], 1e-300))
    u = np.arange(len(W)) / R

    def width(level):
        j = int(np.argmax(db < level))
        f = (level - db[j - 1]) / (db[j] - db[j - 1])
        return 2 * (u[j - 1] + f / R)

    # First null: the first local minimum of |W| past the -6 dB point.
    j6 = int(np.argmax(db < -6.0))
    j = j6
    while j + 1 < len(W) and W[j + 1] < W[j]:
        j += 1
    # Refine the minimum with a parabola through its neighbours.
    a, b, c = W[j - 1], W[j], W[j + 1]
    den = a - 2 * b + c
    first_null = u[j] + (0.5 * (a - c) / den / R if den != 0 else 0.0)
    side = db[j:]
    k = int(np.argmax(side))
    s = float(w.sum())
    return {
        'cg': s / n,
        'enbw': n * float(np.dot(w, w)) / (s * s),
        'bw3': width(-3.0),
        'bw6': width(-6.0),
        'scallop': -float(db[R // 2]),
        'firstNull': float(first_null),
        'hsl': float(side[k]),
        'hslAt': float(u[j + k]),
    }


def main():
    entries = []
    for c, (kind, p, label) in enumerate(CONFIGS):
        for n in NS:
            w = scipy_window(kind, p, n)
            e = {'c': c, 'n': n, 'sum': num(math.fsum(w))}
            if n <= 8:
                e['full'] = [num(v) for v in w]
            else:
                # Sampled at 0, 1, n//4, n//2 - 1, n//2, n - 1 (check-dsp.mjs uses the same indices).
                e['val'] = [num(w[i]) for i in (0, 1, n // 4, n // 2 - 1, n // 2, n - 1)]
                e['proj'] = [pr[0] for pr in projections(w, (9000, 9001))]
            entries.append(e)
    facts = []
    for kind, p, label in CONFIGS:
        if kind == 'tukey' and p['tukeyAlpha'] == 0.0:
            continue
        f = figures(scipy_window(kind, p, 4096))
        facts.append({'c': CONFIGS.index((kind, p, label)), 'n': 4096, **{k: num(v) for k, v in f.items()}})
    write_json('windows.json', {'made': versions(), 'ns': NS, 'configs': [{'kind': k, 'params': p, 'label': l} for k, p, l in CONFIGS], 'projSeeds': [9000, 9001], 'entries': entries, 'facts': facts})


if __name__ == '__main__':
    main()
