# T6 (board sensor near regulators) against the two PT100 meters: 1-minute means, hourly table, noise, correlation and lag.
import sys, datetime as dt, numpy as np
d = sys.argv[1]
# Another run's files as name=file arguments after the folder (socket, room, T6); the defaults are R4's.
F = {'socket': 'HMC8012_029677825_2.CSV', 'room': 'HMC8012_029781787_2.CSV', 'T6': 'T6-2026-12-17-012250.csv'}
F.update(a.split('=', 1) for a in sys.argv[2:] if '=' in a)
def pt(name):
    t, v = [], []
    day = None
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
S = {'T6 board': t6(F['T6']), f"socket {F['socket'].split('_')[1] if F['socket'].count('_') >= 2 else F['socket']}": pt(F['socket']), f"room {F['room'].split('_')[1] if F['room'].count('_') >= 2 else F['room']}": pt(F['room'])}
t0 = max(s[0][0] for s in S.values()); t1 = min(s[0][-1] for s in S.values())
edges = np.arange(np.ceil(t0 / 60) * 60, t1, 60)
M = {}
for k, (t, v) in S.items():
    i = np.digitize(t, edges)
    M[k] = np.array([v[i == j].mean() if np.any(i == j) else np.nan for j in range(1, len(edges))])
    dv = np.diff(v)
    print(f'{k:18s} rows {len(v):6d}  every {np.median(np.diff(t)):.2f} s  min {v.min():.2f}  max {v.max():.2f}  mean {v.mean():.3f}  step noise (sd of diffs) {dv.std():.4f}  resolution {np.min(np.abs(dv[dv != 0])) if np.any(dv != 0) else 0:.4f}')
loc = lambda x: dt.datetime.fromtimestamp(x).strftime('%H:%M')
print(f'\nspan {loc(edges[0])} to {loc(edges[-1])}; hourly means of the minute means:')
print('hour  ' + '  '.join(f'{k:>18s}' for k in M))
for h0 in range(0, len(edges) - 1, 60):
    print(loc(edges[h0]) + ' ' + '  '.join(f'{np.nanmean(M[k][h0:h0 + 60]):18.3f}' for k in M))
keys = list(M)
print('\nminute means: correlation of levels, and of their minute-to-minute changes; best lag of the changes (minutes, + = second follows first)')
for a in range(3):
    for b in range(a + 1, 3):
        x, y = M[keys[a]], M[keys[b]]
        ok = ~np.isnan(x) & ~np.isnan(y)
        r = np.corrcoef(x[ok], y[ok])[0, 1]
        dx, dy = np.diff(np.where(ok, x, np.nan)), np.diff(np.where(ok, y, np.nan))
        best = None
        for lag in range(-30, 31):
            u, w = (dx[:len(dx) - lag], dy[lag:]) if lag >= 0 else (dx[-lag:], dy[:len(dy) + lag])
            g = ~np.isnan(u) & ~np.isnan(w)
            c = np.corrcoef(u[g], w[g])[0, 1]
            if best is None or c > best[1]: best = (lag, c)
        g = ~np.isnan(dx) & ~np.isnan(dy)
        print(f'  {keys[a]} vs {keys[b]}: levels r={r:.3f}; changes r={np.corrcoef(dx[g], dy[g])[0, 1]:.3f}, best at lag {best[0]} min r={best[1]:.3f}; mean difference {np.nanmean(y - x):+.3f} °C')
print('\nlinear fits of the minute means (smoothed over 15 min):')
sm = lambda x: np.convolve(np.nan_to_num(x, nan=np.nanmean(x)), np.ones(15) / 15, mode='valid')
T, P, R = sm(M[keys[0]]), sm(M[keys[1]]), sm(M[keys[2]])
for name, y, x in (('socket on T6', P, T), ('socket on room', P, R), ('T6 on room', T, R)):
    a, b = np.polyfit(x, y, 1); res = y - (a * x + b)
    print(f'  {name}: slope {a:.2f}, residual sd {res.std():.3f} °C')
A = np.vstack([T, R, np.ones_like(T)]).T
c, *_ = np.linalg.lstsq(A, P, rcond=None)
print(f'  socket on T6 and room together: {c[0]:.2f}·T6 + {c[1]:.2f}·room + {c[2]:.2f}, residual sd {(P - A @ c).std():.3f} °C')
