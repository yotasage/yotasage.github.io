# T2 (research.md §6): from a CSV with two channels, a figure for an IEEE single column (3.5 in, 8 pt text, both axes
# labelled with units) as PDF. Run: py -3.14 t2.py <file.csv> <out dir>. Lines marked "# bench" are not counted.
import time; T0 = time.perf_counter()  # bench
import sys, json
import pandas as pd
import matplotlib.pyplot as plt
T1 = time.perf_counter()  # bench

df = pd.read_csv(sys.argv[1])
plt.rcParams.update({'font.size': 8, 'pdf.fonttype': 42})  # 8 pt everywhere; TrueType fonts, as IEEE asks
fig, ax = plt.subplots(figsize=(3.5, 2.4))
ax.plot(df['t [ms]'], df['v_in [V]'], label='v_in')
ax.plot(df['t [ms]'], df['v_out [V]'], label='v_out')
ax.set_xlabel('Time (ms)')
ax.set_ylabel('Voltage (V)')
ax.legend()
fig.tight_layout()
fig.savefig(sys.argv[2] + '/t2-python.pdf')
print('BENCH ' + json.dumps({'pdf': sys.argv[2] + '/t2-python.pdf', 'work_s': time.perf_counter() - T1, 'start_s': T1 - T0}))  # bench
