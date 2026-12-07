"""The numpy reference for the tone metrics: docs/fft/accuracy.md 1 exactly as written, on every fixture whose sidecar
names a reference window (generate.mjs writes them to fixtures/out/), plus the IEEE 1057 3- and 4-parameter sine fits.

- Power per bin, noise-correct: P[k] = 2|X[k]|^2 / (N * sum(w^2)) (1 at DC and Nyquist), so a tone's bins sum to A^2/2.
- The noise floor: the mean of P over the bins no component claims (first guess: median / ln 2), two passes.
- A component's bins (D8): every bin where its leakage, from the window's exact DTFT at its measured offset scaled to its
  peak bin, is above the floor - 10 dB; never fewer than its main lobe's bins. DC the same from bin 0.
- Harmonics 2..H folded into the first Nyquist zone; one sharing bins with DC, the tone or an earlier harmonic is
  marked as overlapping and left out (D11).
- Noise (D9): the mean noise per bin times N/2 (the excluded bins filled). SNR = Ps/Pn, SINAD = Ps/(Pn + sum Ph),
  THD = sum Ph / Ps, ENOB with the full-scale correction, SFDR by peak bin.
Writes ref/metrics.json. Run: python -E -P ref-metrics.py"""

import math
import os
import sys

import numpy as np
from scipy.signal import get_window

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -P leaves the script's folder off the path
from refcommon import fixture_names, load_fixture, num, versions, write_json

LN2 = math.log(2.0)


def window(name, n):
    if name == 'boxcar':
        return np.ones(n)
    if name == 'kaiser38':
        return np.asarray(get_window(('kaiser', 38.0), n, fftbins=True), dtype=np.float64)
    raise ValueError(name)


def dtft_mag(w, v):
    """|W(v)| for offsets v (bins, array), by direct sums."""
    n = np.arange(len(w))
    v = np.atleast_1d(np.asarray(v, dtype=np.float64))
    out = np.empty(len(v))
    for i, vi in enumerate(v):
        out[i] = abs(np.dot(w, np.exp(-2j * np.pi * vi * n / len(w))))
    return out


def first_null(w):
    u = np.arange(1, 4000) / 200.0
    m = dtft_mag(w, u[u < 20])
    j = 1
    while j + 1 < len(m) and not (m[j] <= m[j - 1] and m[j] <= m[j + 1]):
        j += 1
    return u[j]


class Spectrum:
    def __init__(self, x, wname, coherent):
        self.n = n = len(x)
        self.w = w = window(wname, n)
        self.coherent = coherent and wname == 'boxcar'
        X = np.fft.rfft(x * w)
        f = np.full(len(X), 2.0)
        f[0] = 1.0
        if n % 2 == 0:
            f[-1] = 1.0
        self.P = f * np.abs(X) ** 2 / (n * float(np.dot(w, w)))
        self.null = 1.0 if self.coherent else first_null(w)
        self.w0 = float(w.sum())

    def region(self, centre, thr):
        """Bins of a component centred at `centre` (fractional bin) whose leakage is above thr."""
        P, last = self.P, len(self.P) - 1
        k0 = int(round(centre))
        k0 = min(max(k0, 0), last)
        if self.coherent and abs(centre - round(centre)) < 1e-9:
            return {k0}
        peak = P[k0]
        ref = dtft_mag(self.w, [k0 - centre])[0]
        lobe = max(1, int(math.ceil(self.null - 1e-9)) - 1)
        out = set()
        for direction in (-1, 1):
            k = k0
            while 0 <= k <= last:
                d = abs(k - centre)
                lk = peak * (dtft_mag(self.w, [k - centre])[0] / ref) ** 2
                if lk > thr or d < lobe:
                    out.add(k)
                    k += direction
                else:
                    break
        return out


def fold_bins(b, n):
    r = b % n
    return n - r if r > n / 2 else r


def sine_fit(x, f0_bins, four):
    """IEEE 1057: 3-parameter at f0 (cycles in the record), or 4-parameter (Gauss-Newton on f0) from there."""
    n = len(x)
    t = np.arange(n) / n
    w = 2 * np.pi * f0_bins

    def linear(w):
        D = np.stack([np.cos(w * t), np.sin(w * t), np.ones(n)], axis=1)
        return np.linalg.lstsq(D, x, rcond=None)[0], D

    sol, D = linear(w)
    if four:
        for _ in range(60):
            a, b = sol[0], sol[1]
            D4 = np.concatenate([D, (-a * t * np.sin(w * t) + b * t * np.cos(w * t))[:, None]], axis=1)
            dw = np.linalg.lstsq(D4, x, rcond=None)[0][3]
            w += dw
            sol, D = linear(w)
            if abs(dw) < 1e-14 * w:
                break
    res = x - D @ sol
    amp = math.hypot(sol[0], sol[1])
    return {'A': num(amp), 'offset': num(sol[2]), 'f0Bins': num(w / (2 * np.pi)),
            'sinadDb': num(10 * math.log10(amp * amp / 2 / float(np.mean(res * res))))}


def tone_metrics(x, meta, H=10):
    ref = meta['ref']
    sp = Spectrum(x, ref['window'], ref.get('coherent', False))
    n, P = sp.n, sp.P
    fs_pp = ref.get('fullScale', 2.0)
    # The tone: the 4-parameter fit's frequency from the peak bin's neighbourhood.
    k_peak = int(np.argmax(P[2:])) + 2
    if sp.coherent:
        f0 = float(k_peak)
    else:
        l0, l1, l2 = np.log(P[k_peak - 1 : k_peak + 2])
        f0 = sine_fit(x, k_peak + 0.5 * (l0 - l2) / (l0 - 2 * l1 + l2), True)['f0Bins']
    floor = float(np.median(P[1:])) / LN2
    for _ in range(2):
        thr = floor / 10.0
        dc = sp.region(0.0, thr)
        tone = sp.region(f0, thr)
        claimed = set(dc) | set(tone)
        harm = []
        for k in range(2, H + 1):
            hb = fold_bins(k * f0, n)
            if hb <= 0.5 or hb >= n / 2 - 0.5:
                harm.append({'order': k, 'overlap': 'edge', 'bins': set()})
                continue
            bins = sp.region(hb, thr)
            ov = 'dc' if bins & set(dc) else 'fundamental' if bins & set(tone) else 'harmonic' if bins & claimed else None
            harm.append({'order': k, 'overlap': ov, 'bins': bins, 'centre': hb})
            claimed |= bins
        noise_bins = [k for k in range(1, len(P)) if k not in claimed]
        floor = float(np.mean(P[noise_bins]))
    ps = float(sum(P[k] for k in tone))
    rows = []
    ph = {6: 0.0, 10: 0.0}
    for h in harm:
        p = float(sum(P[k] for k in h['bins'])) if h['bins'] else 0.0
        counted = h['overlap'] is None
        if counted:
            for lim in ph:
                if h['order'] <= lim:
                    ph[lim] += p
        rows.append({'order': h['order'], 'dbc': num(10 * math.log10(p / ps)) if p > 0 else None, 'overlap': h['overlap'], 'bins': len(h['bins'])})
    pn = floor * (n / 2)
    sinad = 10 * math.log10(ps / (pn + ph[10]))
    amp = math.sqrt(2 * ps)
    outside = [k for k in range(1, len(P)) if k not in tone and k not in dc]
    k_spur = max(outside, key=lambda k: P[k])
    return {
        'window': ref['window'], 'f0Bins': num(f0), 'toneBins': [min(tone), max(tone)], 'floorPerBin': num(floor),
        'signalPower': num(ps), 'snrDb': num(10 * math.log10(ps / pn)), 'sinadDb': num(sinad),
        'thdDb': num(10 * math.log10(max(ph[10], 1e-300) / ps)), 'thd6Db': num(10 * math.log10(max(ph[6], 1e-300) / ps)),
        'enob': num((sinad - 1.7609125905568124 + 20 * math.log10(fs_pp / (2 * amp))) / 6.020599913279624),
        'sfdrPeakBinDbc': num(10 * math.log10(max(P[k] for k in tone) / P[k_spur])), 'sfdrBin': k_spur,
        'harmonics': rows,
    }


def main():
    out = {}
    for name in fixture_names():
        meta, x = load_fixture(name)
        if not meta.get('ref'):
            continue
        r = {'stamp': {'sum': num(math.fsum(x)), 'sumsq': num(math.fsum(x * x))}}
        fam = meta['family']
        if fam == 'two-tone':
            sp = Spectrum(x, 'boxcar', True)
            pt = min(sp.P[int(round(meta['truth']['f1Hz'] * meta['n'] / meta['fs']))], sp.P[int(round(meta['truth']['f2Hz'] * meta['n'] / meta['fs']))])
            prods = [{'label': p['label'], 'bin': p['bin'], 'dbc': num(10 * math.log10(sp.P[p['bin']] / pt))} for p in meta['truth']['products']]
            imd3 = max(p['dbc'] for p in prods if '2f' in p['label'])
            tone_dbm = 10 * math.log10(pt / 50) + 30
            r.update({'products': prods, 'imd3Dbc': num(imd3), 'imd2Dbc': num(max(p['dbc'] for p in prods if '2f' not in p['label'])), 'oip3Dbm': num(tone_dbm - imd3 / 2)})
        elif fam == 'interleave-4':
            sp = Spectrum(x, 'boxcar', True)
            ps = sp.P[meta['truth']['f0Bins']]
            r['spurs'] = [{'bin': s['bin'], 'dbc': num(10 * math.log10(sp.P[int(s['bin'])] / ps))} for s in meta['truth']['spurs']]
        else:
            r.update(tone_metrics(x, meta))
            if fam in ('tone-coh', 'tone-nc', 'adc-codes'):
                r['fit3'] = sine_fit(x, meta['truth']['f0Bins'], False)
                r['fit4'] = sine_fit(x, r['f0Bins'] if fam == 'tone-nc' else float(meta['truth']['f0Bins']) + 0.01, True)
        out[name] = r
        print(f"{name}: " + ', '.join(f"{k} {v:.3f}" for k, v in r.items() if isinstance(v, float) and k.endswith('Db')))
    write_json('metrics.json', {'made': versions(), 'fixtures': out})


if __name__ == '__main__':
    main()
