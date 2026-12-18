# The DUT's outputs (DAC sawtooth, 64 codes of 1 s) against temperature over the overnight run (notes-R4.md).
# Steps: edges in A and B, a step's level the median of its inner conversions; codes by their place in the cycle.
# Per 64-step cycle: level = offset + lsb * code (least squares), its residuals (INL); and A + B per step.
# Then each against the socket's PT100, the room's PT100 and the board's T6 (minute means, interpolated).
import sys, datetime as dt, numpy as np
d, out = sys.argv[1], sys.argv[2]
# Another run's files as name=file arguments after the folders (A, B, socket, room, T6); the defaults are R4's.
F = {'A': 'HMC8012_029970603_3.CSV', 'B': 'HMC8012_029645241_3.CSV', 'socket': 'HMC8012_029677825_2.CSV', 'room': 'HMC8012_029781787_2.CSV', 'T6': 'T6-2026-12-17-012250.csv'}
F.update(a.split('=', 1) for a in sys.argv[3:] if '=' in a)

def hmc(name):
    t, v, day = [], [], None
    for line in open(f'{d}/{name}', encoding='utf-8', errors='replace'):
        if line.startswith('"Date:"'): day = dt.date.fromisoformat(line.split(';')[1].strip())
        p = line.strip().split(';')
        if len(p) >= 3 and p[2][:2].isdigit() and p[2].count(':') == 3:
            try: x = float(p[0])
            except ValueError: continue
            h, m, s, ms = map(int, p[2].split(':'))
            t.append(dt.datetime(day.year, day.month, day.day, h, m, s, ms * 1000).timestamp()); v.append(x)
    return np.array(t), np.array(v)

def t6(name):
    t, v = [], []
    for line in open(f'{d}/{name}', encoding='utf-8'):
        if line[:2] != '20': continue
        a, b = line.strip().split(',')
        t.append(dt.datetime.fromisoformat(a).timestamp()); v.append(float(b))
    return np.array(t), np.array(v)

def steps(t, v, edge=0.03):
    # Edges: a change above 30 mV between rows (a code is ~97 mV; a conversion inside a change gives one row between).
    e = np.flatnonzero(np.abs(np.diff(v)) > edge) + 1
    # Join edges one row apart (the in-between conversion).
    starts = [0]
    for i in e:
        if i - starts[-1] <= 1: starts[-1] = i
        else: starts.append(i)
    starts.append(len(v))
    st, lv, n = [], [], []
    for a, b in zip(starts[:-1], starts[1:]):
        if b - a < 3: continue
        inner = v[a + 1:b - 1] if b - a >= 4 else v[a:b]
        st.append(t[a:b].mean()); lv.append(np.median(inner)); n.append(b - a)
    return np.array(st), np.array(lv), np.array(n)

def cycles(st, lv):
    # A cycle starts at the wrap (a jump of over 3 V); code = place in the cycle. Only whole cycles of 64.
    wraps = np.flatnonzero(np.abs(np.diff(lv)) > 3) + 1
    rows = []
    for a, b in zip(wraps[:-1], wraps[1:]):
        if b - a == 64: rows.append((st[a:b].mean(), st[a:b], lv[a:b]))
    return rows

A, B = hmc(F['A']), hmc(F['B'])
temps = {'socket': hmc(F['socket']), 'room': hmc(F['room']), 'T6': t6(F['T6'])}
def minute(t, v):
    e = np.arange(np.floor(t[0] / 60) * 60, t[-1] + 60, 60)
    i = np.digitize(t, e)
    c = np.array([(e[j - 1] + 30, v[i == j].mean()) for j in range(1, len(e)) if np.any(i == j)])
    return c[:, 0], c[:, 1]
TM = {k: minute(*x) for k, x in temps.items()}
temp_at = lambda k, t: np.interp(t, *TM[k])

code = np.arange(64)
res = {}
for name, (t, v) in (('A', A), ('B', B)):
    st, lv, n = steps(t, v)
    cy = cycles(st, lv)
    tc = np.array([c[0] for c in cy]); L = np.array([c[2] for c in cy])  # cycles x 64
    fit = np.array([np.polyfit(code, row, 1) for row in L])               # lsb, offset per cycle
    inl = L - (fit[:, :1] * code + fit[:, 1:])
    res[name] = dict(tc=tc, L=L, lsb=fit[:, 0], off=fit[:, 1], inl=inl, n=len(st))
    print(f'{name}: {len(st)} steps, {len(cy)} whole cycles; LSB {np.median(fit[:, 0]) * 1e3:.4f} mV, offset {np.median(fit[:, 1]) * 1e3:.3f} mV; full scale {np.median(L[:, 63] - L[:, 0]):.5f} V')

# A + B per cycle and code (matching cycles by time within 32 s).
ta, tb = res['A']['tc'], res['B']['tc']
j = np.searchsorted(tb, ta).clip(1, len(tb) - 1); j = np.where(np.abs(tb[j - 1] - ta) < np.abs(tb[j] - ta), j - 1, j)
ok = np.abs(tb[j] - ta) < 32
S = res['A']['L'][ok] + res['B']['L'][j[ok]]; tS = ta[ok]
print(f'A + B: {ok.sum()} cycles paired; mean over codes {np.median(S.mean(1)) * 1e3:.3f} mV, spread over codes (p95-p5 of a cycle) {np.median(np.percentile(S, 95, 1) - np.percentile(S, 5, 1)) * 1e3:.3f} mV')

def series(name, tc, y):
    return name, tc, y
SER = [series('A offset (mV)', res['A']['tc'], res['A']['off'] * 1e3), series('B offset (mV)', res['B']['tc'], res['B']['off'] * 1e3),
       series('A LSB (ppm of its median)', res['A']['tc'], (res['A']['lsb'] / np.median(res['A']['lsb']) - 1) * 1e6),
       series('B LSB (ppm of its median)', res['B']['tc'], (res['B']['lsb'] / np.median(res['B']['lsb']) - 1) * 1e6),
       series('A + B, mean of codes (mV)', tS, S.mean(1) * 1e3),
       series('A full scale c63-c0 (mV)', res['A']['tc'], (res['A']['L'][:, 63] - res['A']['L'][:, 0]) * 1e3),
       series('B full scale c63-c0 (mV)', res['B']['tc'], (res['B']['L'][:, 63] - res['B']['L'][:, 0]) * 1e3)]

loc = lambda x: dt.datetime.fromtimestamp(x).strftime('%H:%M')
def smooth(tc, y, w=900):
    # 15-minute means on a 15-minute grid.
    e = np.arange(np.floor(tc[0] / w) * w, tc[-1] + w, w); i = np.digitize(tc, e)
    c = np.array([(tc[i == k].mean(), np.median(y[i == k])) for k in range(1, len(e)) if np.sum(i == k) >= 5])
    return c[:, 0], c[:, 1]

print('\nhourly medians:')
hdr = ['time', 'socket', 'room', 'T6'] + [s[0].split(' (')[0] for s in SER]
print('  '.join(f'{h:>12s}' for h in hdr))
t0 = res['A']['tc'][0]
for h in np.arange(t0, res['A']['tc'][-1], 3600):
    row = [loc(h + 1800)] + [f'{temp_at(k, h + 1800):12.3f}' for k in ('socket', 'room', 'T6')]
    for _, tc, y in SER:
        m = (tc >= h) & (tc < h + 3600)
        row.append(f'{np.median(y[m]):12.4f}' if m.any() else ' ' * 12)
    print('  '.join(f'{x:>12s}' for x in row))

print('\nagainst temperature (15-minute medians; slope per °C, r; and with time as a second regressor):')
for nm, tc, y in SER:
    ts, ys = smooth(tc, y)
    line = f'  {nm:28s}'
    for k in ('socket', 'room', 'T6'):
        x = temp_at(k, ts)
        a, b = np.polyfit(x, ys, 1); r = np.corrcoef(x, ys)[0, 1]
        line += f'  {k}: {a:+9.3f}/°C r={r:+.2f}'
    x = temp_at('socket', ts); X = np.vstack([x, (ts - ts[0]) / 3600, np.ones_like(x)]).T
    c, *_ = np.linalg.lstsq(X, ys, rcond=None)
    line += f'   | socket {c[0]:+.3f}/°C with time {c[1]:+.4f}/h'
    print(line)

# INL: does the shape change with temperature? Mean INL in the coldest and warmest quarters of cycles (socket).
for name in ('A', 'B'):
    r = res[name]; x = temp_at('socket', r['tc'])
    lo, hi = x <= np.percentile(x, 25), x >= np.percentile(x, 75)
    dI = (r['inl'][hi].mean(0) - r['inl'][lo].mean(0)) * 1e6
    print(f'{name}: socket {x[lo].mean():.2f} vs {x[hi].mean():.2f} °C; INL change warm - cold per code: max |{np.abs(dI).max():.1f}| µV, rms {np.sqrt((dI ** 2).mean()):.1f} µV; INL itself p-p {np.ptp(r["inl"].mean(0)) * 1e6:.0f} µV; cycle-to-cycle INL noise rms {r["inl"].std(0).mean() * 1e6:.1f} µV')
    np.save(f'{out}/{name}_dI.npy', dI)

# Figure.
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
import matplotlib.dates as mdates
f, ax = plt.subplots(5, 1, figsize=(11, 13), sharex=True)
tt = lambda a: [dt.datetime.fromtimestamp(x) for x in a]
for k, c in (('socket', 'C3'), ('T6', 'C1')):
    ax[0].plot(tt(TM[k][0]), TM[k][1] - np.median(TM[k][1]), c, lw=1, label=f'{k} − {np.median(TM[k][1]):.2f} °C')
ax[0].plot(tt(TM['room'][0]), TM['room'][1] - np.median(TM['room'][1]), 'C0', lw=1, label=f'room − {np.median(TM["room"][1]):.2f} °C')
ax[0].set_ylabel('°C (from median)'); ax[0].legend(loc='upper left', fontsize=8)
for i, (nm, tc, y) in enumerate((SER[0], SER[1])):
    ts, ys = smooth(tc, y); ax[1].plot(tt(tc), y - np.median(y), '.', ms=1, alpha=0.25, color=f'C{i}'); ax[1].plot(tt(ts), ys - np.median(y), '-', color=f'C{i}', label=nm + f' − {np.median(y):.3f}')
ax[1].set_ylabel('offset, mV'); ax[1].legend(loc='upper left', fontsize=8); ax[1].set_ylim(-0.6, 0.6)
for i, (nm, tc, y) in enumerate((SER[2], SER[3])):
    ts, ys = smooth(tc, y); ax[2].plot(tt(tc), y, '.', ms=1, alpha=0.25, color=f'C{i}'); ax[2].plot(tt(ts), ys, '-', color=f'C{i}', label=nm)
ax[2].set_ylabel('LSB, ppm'); ax[2].legend(loc='upper left', fontsize=8); ax[2].set_ylim(-100, 100)
nm, tc, y = SER[4]; ts, ys = smooth(tc, y)
ax[3].plot(tt(tc), y, '.', ms=1, alpha=0.25, color='C2'); ax[3].plot(tt(ts), ys, '-', color='C2', label=nm)
ax[3].set_ylabel('A + B, mV'); ax[3].legend(loc='upper left', fontsize=8)
for i, (nm, tc, y) in enumerate((SER[5], SER[6])):
    ts, ys = smooth(tc, y); ax[4].plot(tt(ts), ys - np.median(y), '-', color=f'C{i}', label=nm + f' − {np.median(y):.2f}')
ax[4].set_ylabel('full scale, mV'); ax[4].legend(loc='upper left', fontsize=8)
ax[4].xaxis.set_major_formatter(mdates.DateFormatter('%H:%M'))
for a in ax: a.grid(alpha=0.3)
f.suptitle('DUT outputs against temperature, overnight 2026-12-17 (15-min medians over per-cycle points)')
f.tight_layout(); f.savefig(f'{out}/dut-vs-temp.png', dpi=110)
print(f'figure: {out}/dut-vs-temp.png')
