// A TCP proxy in front of the receiver for test.mjs (h) (step N4): one per address, so a test can take a route away
// the ways a real one goes away. Modes:
//   pass       forward both ways (after `delayMs` each way when set: a slow route that is alive)
//   blackhole  what Funnel switched off did in N3c: open connections go silent (nothing forwarded, nothing closed)
//              and new ones are accepted and never answered; a connection made silent stays silent after `pass`
//   http530    a dead route behind a proxy (Cloudflare's 1033): every new connection gets an HTTP 530 at once
//   reset      nothing listening behind it (the receiver stopped): open connections close, new ones are reset
// holdDown(ms): the receiver's bytes to the tab are held for ms, then sent in order (a pause on a live route).
// targetPort may be changed with retarget() (another receiver behind the same address).
import net from 'node:net';

export function routeProxy(listenPort, targetPort, { delayMs = 0 } = {}) {
  let mode = 'pass';
  let target = targetPort;
  let holdUntil = 0;
  const live = new Set(); // forwarding pairs
  const held = new Set(); // sockets held silent
  const hold = (s) => {
    held.add(s);
    s.on('close', () => held.delete(s));
  };
  // Forward a → b in order: after delayMs, and (down only) not before holdUntil.
  const forward = (a, b, down, pair) => {
    let chain = Promise.resolve();
    a.on('data', (d) => {
      if (!pair.on) return;
      const due = Date.now() + delayMs; // each chunk delayMs after it arrived (a latency, not a rate limit)
      chain = chain.then(async () => {
        const wait = Math.max(due, down ? holdUntil : 0) - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        if (pair.on && !b.destroyed) b.write(d);
      });
    });
  };
  const server = net.createServer((s) => {
    s.on('error', () => {});
    if (mode === 'reset') return s.resetAndDestroy();
    if (mode === 'http530') {
      s.once('data', () => s.end('HTTP/1.1 530 Origin Unreachable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'));
      return;
    }
    if (mode === 'blackhole') {
      hold(s);
      s.on('data', () => {});
      return;
    }
    const t = net.connect(target, '127.0.0.1');
    t.on('error', () => s.destroy());
    const pair = { s, t, on: true };
    live.add(pair);
    forward(s, t, false, pair);
    forward(t, s, true, pair);
    const end = () => {
      if (!pair.on && !live.has(pair)) return;
      live.delete(pair);
      if (pair.on) {
        pair.on = false;
        s.destroy();
        t.destroy();
      }
    };
    s.on('close', end);
    t.on('close', end);
  });
  return {
    listen: () => new Promise((r) => server.listen(listenPort, '127.0.0.1', r)),
    get mode() { return mode; },
    retarget(p) { target = p; },
    holdDown(ms) { holdUntil = Date.now() + ms; },
    set(m) {
      mode = m;
      if (m === 'pass') return;
      if (m === 'reset') {
        for (const p of live) { p.on = false; p.s.destroy(); p.t.destroy(); }
        live.clear();
        return;
      }
      // Open connections go silent: nothing more is forwarded either way, and nothing is closed.
      for (const p of live) {
        p.on = false;
        hold(p.s);
        hold(p.t);
      }
      live.clear();
    },
    close() {
      for (const p of live) { p.s.destroy(); p.t.destroy(); }
      for (const s of held) s.destroy();
      return new Promise((r) => server.close(r));
    },
  };
}
