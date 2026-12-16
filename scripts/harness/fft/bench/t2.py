# T2 (research.md §6): a 10 M-sample noise capture (WAV): the noise density in nV/√Hz by Welch, the integrated noise
# from 10 Hz to 100 kHz, and the frequency and level of the largest spur.
# Run: python -E -P t2.py <file.wav> <out dir>. Lines marked "# bench" are not counted.
import time; T0 = time.perf_counter()  # bench
import sys
import json  # bench
import numpy as np
from scipy.io import wavfile
from scipy.signal import welch
T1 = time.perf_counter()  # bench

fs, x = wavfile.read(sys.argv[1])
f, P = welch(x.astype(float), fs, nperseg=2**18)            # Hann, 50 % overlap, 3.8 Hz bins (10 Hz needs < 10 Hz)
df = f[1] - f[0]
band = (f >= 10) & (f <= 100e3)
asd = np.sqrt(P[band].mean())                               # white: the mean density over the band
vint = np.sqrt(P[band].sum() * df)
k = np.argmax(P[1:]) + 1                                    # the largest spur
vspur = np.sqrt(P[k - 3:k + 4].sum() * df)                  # its bins (Hann: ±2 bins) summed, V rms
print(f'{asd * 1e9:.1f} nV/rtHz, {vint * 1e6:.2f} uV rms in 10 Hz-100 kHz, spur {f[k]:.1f} Hz at {20 * np.log10(vspur):.2f} dBV')
print('BENCH ' + json.dumps({'asd': asd, 'vint': vint, 'spur_hz': f[k], 'spur_dbv': 20 * np.log10(vspur), 'work_s': time.perf_counter() - T1, 'start_s': T1 - T0}))  # bench
