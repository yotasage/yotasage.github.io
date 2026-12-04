# T3 (research.md §6): compare two captures of the same signal: align them on the rising edge, show the difference.
# Run: py -3.14 t3.py <a.csv> <b.csv> <out dir>. Lines marked "# bench" are not counted.
import time; T0 = time.perf_counter()  # bench
import sys, json
import numpy as np
import matplotlib.pyplot as plt
T1 = time.perf_counter()  # bench

ta, a = np.loadtxt(sys.argv[1], delimiter=',', skiprows=1, unpack=True)
tb, b = np.loadtxt(sys.argv[2], delimiter=',', skiprows=1, unpack=True)

def edge(t, v):  # time of the first rising crossing of the 50 % level, interpolated
    level = (np.median(v[:200]) + np.median(v[-200:])) / 2
    i = np.flatnonzero((v[:-1] < level) & (v[1:] >= level))[0]
    return t[i] + (level - v[i]) * (t[i + 1] - t[i]) / (v[i + 1] - v[i])

dt = edge(tb, b) - edge(ta, a)
print(f'B is {dt * 1e9:.2f} ns later than A')
b_aligned = np.interp(ta, tb - dt, b)

fig, (ax1, ax2) = plt.subplots(2, sharex=True)
ax1.plot(ta * 1e6, a, label='A')
ax1.plot(ta * 1e6, b_aligned, label='B, aligned')
ax1.set_ylabel('v (V)')
ax1.legend()
ax2.plot(ta * 1e6, b_aligned - a)
ax2.set_ylabel('B - A (V)')
ax2.set_xlabel('Time (µs)')
fig.savefig(sys.argv[3] + '/t3-python.png')
diff = b_aligned - a  # bench
print('BENCH ' + json.dumps({'offset_s': dt, 'diff_rms': float(np.sqrt(np.mean(diff ** 2))), 'work_s': time.perf_counter() - T1, 'start_s': T1 - T0}))  # bench
