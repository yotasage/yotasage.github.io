# T4 (research.md §6): two captures (before and after a change, CSV time,v): their spectra overlaid with the same setup
# and the difference in the largest spur's level.
# Run: python -E -P t4.py <before.csv> <after.csv> <out dir>. Lines marked "# bench" are not counted.
import time; T0 = time.perf_counter()  # bench
import sys
import json  # bench
import os
import numpy as np
from scipy.signal import periodogram
import matplotlib.pyplot as plt
T1 = time.perf_counter()  # bench

fig, ax = plt.subplots(figsize=(6, 3.5))
level = []
for name in sys.argv[1:3]:
    t, v = np.loadtxt(name, delimiter=',', skiprows=1, unpack=True)
    f, P = periodogram(v, 1 / (t[1] - t[0]), window=('kaiser', 38))  # the same setup for both
    P = P * (f[1] - f[0])                                             # power per bin
    k0 = np.argmax(P); lobe = lambda k: P[max(k - 13, 0):k + 14].sum()
    rest = P.copy(); rest[:k0 + 14] = 0                               # DC, the tone and below out
    ks = np.argmax(rest)                                              # the largest spur above the tone
    level.append(10 * np.log10(lobe(ks) / lobe(k0)))                  # dBc
    ax.plot(f / 1e3, 10 * np.log10(P / lobe(k0) + 1e-30), lw=0.6, label=os.path.basename(name))
print(f'spur at {f[ks]:.1f} Hz: {level[0]:.2f} dBc before, {level[1]:.2f} dBc after, difference {level[0] - level[1]:.2f} dB')
ax.set_xlabel('Frequency (kHz)'); ax.set_ylabel('Power (dBc)'); ax.legend(); fig.tight_layout()
fig.savefig(sys.argv[3] + '/t4-python.png', dpi=150)
print('BENCH ' + json.dumps({'before': level[0], 'after': level[1], 'delta': level[0] - level[1], 'spur_hz': f[ks], 'work_s': time.perf_counter() - T1, 'start_s': T1 - T0}))  # bench
