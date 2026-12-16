# T3 (research.md §6): a 1.25 GS/s capture of a 50 kHz tone (WAV): find a coherent setup by hand (f0 by a sine fit, M
# cycles in N samples with gcd(M, N) = 1), measure its SNR with a rectangular window, and compare with a non-coherent
# 2^20-sample record with a Hann window. No decimation, as the tool today.
# Run: python -E -P t3.py <file.wav> <out dir>. Lines marked "# bench" are not counted.
import time; T0 = time.perf_counter()  # bench
import sys
import json  # bench
from math import gcd
import numpy as np
from scipy.io import wavfile
from scipy.optimize import curve_fit
T1 = time.perf_counter()  # bench

fs, x = wavfile.read(sys.argv[1]); x = x.astype(float)
X = np.fft.rfft(x); k = np.argmax(abs(X[1:])) + 1                       # coarse f0 from the whole record's peak
t = np.arange(0, len(x), 50) / fs                                       # every 50th sample is plenty for the fit
sine = lambda t, a, f, p, c: a * np.sin(2 * np.pi * f * t + p) + c
(a, f0, p, c), _ = curve_fit(sine, t, x[::50], p0=[abs(X[k]) * 2 / len(x), k * fs / len(x), np.angle(X[k]) + np.pi / 2, 0])
M = int(2**20 * f0 / fs)                                                # most cycles in at most 2^20 samples
while gcd(M, round(M * fs / f0)) != 1: M -= 1
N = round(M * fs / f0)

def snr(y, lobe):                                                       # tone bins over the rest (DC out)
    P = abs(np.fft.rfft(y)) ** 2; m = np.argmax(P[lobe + 1:]) + lobe + 1
    return 10 * np.log10(P[m - lobe:m + lobe + 1].sum() / (P[lobe + 1:].sum() - P[m - lobe:m + lobe + 1].sum()))
snr_coh = snr(x[:N] - x[:N].mean(), 0)                                  # coherent: rectangular, one bin
snr_nc = snr((x[:2**20] - x[:2**20].mean()) * np.hanning(2**20), 3)     # non-coherent: Hann, ±3 bins
print(f'f0 {f0:.2f} Hz; coherent M = {M}, N = {N}: SNR {snr_coh:.2f} dB; non-coherent N = 2^20 (Hann): SNR {snr_nc:.2f} dB')
print('BENCH ' + json.dumps({'f0': f0, 'm': M, 'n': N, 'snr_coh': snr_coh, 'snr_nc': snr_nc, 'work_s': time.perf_counter() - T1, 'start_s': T1 - T0}))  # bench
