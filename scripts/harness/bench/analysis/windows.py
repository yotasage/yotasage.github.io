# Cold window (02:00-05:30, socket ~29.5 °C) against warm (08:30-10:30, ~30.5 °C, before the 10:45 event): each parameter's
# change with its standard error (cycles averaged), and the change per °C of the socket; plus the 10:40-11:20 event.
# Another run: dut.py's name=file arguments, and date=YYYY-MM-DD cold=HH:MM-HH:MM warm=… event=… (defaults R4's).
import sys, datetime as dt, numpy as np
import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dut.py'), encoding='utf-8').read().split('# Figure.')[0].split("print('\\nhourly medians:')")[0])
O = {'date': '2026-12-17', 'cold': '02:00-05:30', 'warm': '08:30-10:30', 'event': '10:40-11:20'}
O.update(a.split('=', 1) for a in sys.argv[3:] if '=' in a)
day = dt.date.fromisoformat(O['date'])
ts = lambda hm: dt.datetime(day.year, day.month, day.day, *map(int, hm.split(':'))).timestamp()
W = {w: tuple(ts(x) for x in O[w].split('-')) for w in ('cold', 'warm', 'event')}
def win(tc, y, w): m = (tc >= W[w][0]) & (tc < W[w][1]); return y[m]
Ts = {w: np.mean(win(TM['socket'][0], TM['socket'][1], w)) for w in W}
Tr = {w: np.mean(win(TM['room'][0], TM['room'][1], w)) for w in W}
print(f"socket: cold {Ts['cold']:.2f}, warm {Ts['warm']:.2f}, event {Ts['event']:.2f} °C; room {Tr['cold']:.2f}, {Tr['warm']:.2f}, {Tr['event']:.2f} °C")
dT = Ts['warm'] - Ts['cold']
for nm, tc, y in SER:
    c, w, e = win(tc, y, 'cold'), win(tc, y, 'warm'), win(tc, y, 'event')
    d = w.mean() - c.mean(); se = np.hypot(c.std() / np.sqrt(len(c)), w.std() / np.sqrt(len(w)))
    print(f'  {nm:28s} warm - cold {d:+8.4f} ± {se:.4f} (1 sigma)  = {d / dT:+8.4f} ± {se / dT:.4f} per °C;  event - cold {e.mean() - c.mean():+8.4f}')
