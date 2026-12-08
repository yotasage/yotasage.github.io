"""INL and DNL of an HMC8012 DAC staircase log, written as a quick engineer's script (L15 benchmark).

Usage: python inl_numpy.py A0.CSV [B0.CSV]   (two files: also the differential A - B, B mirrored onto A's codes)
"""
import sys
import numpy as np

JUMP = 0.02    # V: a first difference above this is a step (the smallest step is about 76 mV)
MIN_LEN = 5    # readings left after the trim for a visit to count
GAP = 0.02     # V: visit means further apart than this are different codes


def levels(path):
    data = np.genfromtxt(path, delimiter=';', skip_header=21, usecols=(0, 1), dtype=None, encoding='latin-1')
    v = np.array([r[0] for r in data], dtype=float)
    flagged = np.array([str(r[1]).strip() != '' for r in data])
    v = v[~flagged]                                    # drop Overrange / Clipped readings
    means, counts = [], []
    for seg in np.split(v, np.flatnonzero(np.abs(np.diff(v)) > JUMP) + 1):
        seg = seg[1:-1]                                # first and last reading may span the edge
        if len(seg) >= MIN_LEN:
            means.append(seg.mean())
            counts.append(len(seg))
    m, n = np.array(means), np.array(counts)
    order = np.argsort(m)
    m, n = m[order], n[order]
    code = np.concatenate([[0], np.cumsum(np.diff(m) > GAP)])
    return np.array([np.average(m[code == k], weights=n[code == k]) for k in range(code[-1] + 1)])


def report(name, lv):
    lsb = (lv[-1] - lv[0]) / (len(lv) - 1)             # terminal (end-point) line
    inl = (lv - lv[0]) / lsb - np.arange(len(lv))
    dnl = np.diff(lv) / lsb - 1
    k, j = np.argmax(np.abs(dnl)), np.argmax(np.abs(inl))
    print(f'== {name}')
    print(f'{len(lv)} codes, LSB {lsb * 1e3:.4f} mV')
    print(f'max |DNL| {dnl[k]:+.4f} LSB at code {k + 1} (step {k} -> {k + 1})')
    print(f'max |INL| {inl[j]:+.4f} LSB at code {j}')
    print('code INL DNL')
    for c in range(len(lv)):
        print(f'{c} {inl[c]:.6f} {dnl[c - 1] if c else float("nan"):.6f}')


a = levels(sys.argv[1])
report('A', a)
if len(sys.argv) > 2:
    b = levels(sys.argv[2])
    report('B', b)
    if len(a) == len(b):
        report('A-B', a - b[::-1])                     # A at code k while B is at code N-1-k
