// A TCP proxy in front of the receiver for test.mjs (h) (step N4): one per address, so a test can take a route away
// the ways a real one goes away. Modes:
//   pass       forward both ways
//   blackhole  what Funnel switched off did in N3c: open connections go silent (nothing forwarded, nothing closed)
//              and new ones are accepted and never answered; a connection made silent stays silent after `pass`
//   http530    a dead route behind a proxy (Cloudflare's 1033): every new connection gets an HTTP 530 at once
//   reset      nothing listening behind it (the receiver stopped): every new connection is reset at once
import net from 'node:net';

export function routeProxy(listenPort, targetPort) {
  let mode = 'pass';
  const live = new Set(); // forwarding pairs
  const held = new Set(); // sockets held silent
  const server = net.createServer((s) => {
    s.on('error', () => {});
    if (mode === 'reset') return s.resetAndDestroy();
    if (mode === 'http530') {
      s.once('data', () => s.end('HTTP/1.1 530 Origin Unreachable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'));
      return;
    }
    if (mode === 'blackhole') {
      held.add(s);
      s.on('data', () => {});
      s.on('close', () => held.delete(s));
      return;
    }
    const t = net.connect(targetPort, '127.0.0.1');
    t.on('error', () => s.destroy());
    const pair = { s, t };
    live.add(pair);
    s.pipe(t);
    t.pipe(s);
    const end = () => {
      live.delete(pair);
      s.destroy();
      t.destroy();
    };
    s.on('close', end);
    t.on('close', end);
  });
  return {
    listen: () => new Promise((r) => server.listen(listenPort, '127.0.0.1', r)),
    get mode() { return mode; },
    set(m) {
      mode = m;
      if (m === 'pass') return;
      if (m === 'reset') {
        // the receiver gone: its connections close
        for (const p of live) { p.s.destroy(); p.t.destroy(); }
        live.clear();
        return;
      }
      // Open connections go silent: nothing more is forwarded either way, and nothing is closed.
      for (const p of live) {
        p.s.unpipe(p.t);
        p.t.unpipe(p.s);
        p.s.removeAllListeners('data');
        p.t.removeAllListeners('data');
        p.s.on('data', () => {});
        p.t.on('data', () => {});
        held.add(p.s);
        held.add(p.t);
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
