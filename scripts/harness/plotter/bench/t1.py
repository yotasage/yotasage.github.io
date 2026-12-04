# T1 (research.md §6): open an LTspice .raw, show V(out), measure its 10-90 % rise time.
# Run: py -3.14 t1.py <file.raw> <out dir>. Lines marked "# bench" only report to bench.mjs and are not counted.
import time; T0 = time.perf_counter()  # bench
import sys, re, json
import numpy as np
import matplotlib.pyplot as plt
T1 = time.perf_counter()  # bench

# reader: LTspice binary .raw (UTF-16LE header, float64 time, float32 values); a real user might install one instead
data = open(sys.argv[1], 'rb').read()
end = data.index('Binary:\n'.encode('utf-16-le')) + 16
head = data[:end].decode('utf-16-le')
names = re.findall(r'^\t\d+\t(\S+)', head, re.M)
n = int(re.search(r'No. Points:\s*(\d+)', head).group(1))
rec = np.frombuffer(data, np.dtype([('t', '<f8'), ('v', '<f4', len(names) - 1)]), n, end)
t, v = np.abs(rec['t']), rec['v'][:, names.index('V(out)') - 1].astype(float)
# task

lo, hi = v.min(), v.max()
l10, l90 = lo + 0.1 * (hi - lo), lo + 0.9 * (hi - lo)

def cross(level):  # times of the rising crossings of level, interpolated
    i = np.flatnonzero((v[:-1] < level) & (v[1:] >= level))
    return t[i] + (level - v[i]) * (t[i + 1] - t[i]) / (v[i + 1] - v[i])

c10, c90 = cross(l10), cross(l90)
c90 = c90[c90 > c10[0]]
k = min(len(c10), len(c90))
rise = np.median(c90[:k] - c10[:k])
print(f'rise time 10-90 %: {rise * 1e6:.3f} us')

plt.plot(t, v)
plt.xlabel('Time (s)')
plt.ylabel('V(out) (V)')
plt.savefig(sys.argv[2] + '/t1-python.png')
print('BENCH ' + json.dumps({'rise_s': rise, 'ref10': l10, 'ref90': l90, 'work_s': time.perf_counter() - T1, 'start_s': T1 - T0}))  # bench
