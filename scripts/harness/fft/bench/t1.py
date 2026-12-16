# T1 (research.md §6): a 16-bit ADC capture (one column of codes, 10 MS/s): SNR, SINAD, ENOB, SFDR and THD (H2-H6), and
# a spectrum for an IEEE single column (3.5 in, 8 pt) with the harmonics marked, as PDF.
# Run: python -E -P t1.py <file.csv> <out dir>. Lines marked "# bench" are not counted.
import time; T0 = time.perf_counter()  # bench
import sys
import json  # bench
import numpy as np
from scipy.signal import periodogram
import matplotlib.pyplot as plt
T1 = time.perf_counter()  # bench

fs, FS, H = 10e6, 65536, 6                                  # sample rate, full scale (codes p-p), harmonics
x = np.loadtxt(sys.argv[1], skiprows=1)
f, P = periodogram(x, fs, window=('kaiser', 38))            # power density; Kaiser 38 for a non-coherent tone
P = P * (f[1] - f[0])                                       # power per bin: a tone's bins sum to its power
k0 = np.argmax(P[20:]) + 20
lobe = lambda k: slice(max(k - 13, 0), k + 14)             # Kaiser 38's main lobe is about ±12 bins
power = lambda k: P[lobe(k)].sum()
harm = [abs((h * k0 + len(x) // 2) % len(x) - len(x) // 2) for h in range(2, H + 1)]  # folded harmonic bins
noise = np.ones(len(P), bool); noise[:14] = False           # DC out
for k in [k0] + harm: noise[lobe(k)] = False
Ps, Ph = power(k0), np.array([power(k) for k in harm])
Pn = P[noise].mean() * len(P)                               # noise, excluded bins filled with the mean
snr, sinad = 10 * np.log10(Ps / Pn), 10 * np.log10(Ps / (Pn + Ph.sum()))
thd, sfdr = 10 * np.log10(Ph.sum() / Ps), 10 * np.log10(Ps / Ph.max())
enob = (sinad - 1.76 + 20 * np.log10(FS / (2 * np.sqrt(2 * Ps)))) / 6.02
print(f'SNR {snr:.2f} dB, SINAD {sinad:.2f} dB, ENOB {enob:.2f}, SFDR {sfdr:.2f} dBc, THD {thd:.2f} dBc')

plt.rcParams.update({'font.size': 8, 'pdf.fonttype': 42})
fig, ax = plt.subplots(figsize=(3.5, 2.4))
dbfs = 10 * np.log10(P / (FS / 2) ** 2 * 2 + 1e-30)
ax.plot(f / 1e3, dbfs, lw=0.5)
for h, k in zip(range(2, H + 1), harm): ax.annotate(f'H{h}', (f[k] / 1e3, dbfs[lobe(k)].max()), ha='center', va='bottom')
ax.set_xlabel('Frequency (kHz)'); ax.set_ylabel('Power (dBFS)'); ax.set_ylim(-160, 5)
fig.tight_layout(); fig.savefig(sys.argv[2] + '/t1-python.pdf')
print('BENCH ' + json.dumps({'snr': snr, 'sinad': sinad, 'enob': enob, 'sfdr': sfdr, 'thd': thd, 'pdf': sys.argv[2] + '/t1-python.pdf', 'work_s': time.perf_counter() - T1, 'start_s': T1 - T0}))  # bench
