// What each route's proxy adds to a request (step N3c): rx.mjs --header-log. One line per new combination of route,
// kind and header names, with a count kept in memory and written again at the stop. No values that could name a
// person: no token (never in a header anyway), no cookies, no addresses. Address headers are described only: how many
// entries, whether each is an IP, whether the rightmost one equals cf-connecting-ip. A few proxy headers with fixed
// values (x-forwarded-proto, tailscale-funnel-request, cf-visitor, via, x-forwarded-host) are kept, cut to 60 chars.

import fs from 'node:fs';
import net from 'node:net';

const KEEP = new Set(['x-forwarded-proto', 'tailscale-funnel-request', 'cf-visitor', 'via', 'x-forwarded-host', 'cdn-loop', 'cf-warp-tag-id']);
const ADDR = ['x-forwarded-for', 'cf-connecting-ip', 'true-client-ip', 'x-real-ip', 'forwarded', 'cf-connecting-ipv6', 'cf-pseudo-ipv4'];

export function makeHeaderLog(file, max = 100) {
  const seen = new Map();
  const perRoute = new Map();
  const note = (req, kind) => {
    const h = req.headers;
    const host = String(h.host || '').toLowerCase().replace(/:\d+$/, '');
    const route = host.endsWith('.ts.net') ? 'funnel' : host === 'reachtest.yotasage.com' ? 'named' : /^(127\.0\.0\.1|localhost|\[::1\])$/.test(host) ? 'local' : 'other';
    const names = Object.keys(h).sort();
    const peer = String(req.socket && req.socket.remoteAddress || '');
    const peerLoopback = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(peer);
    const addr = {};
    for (const a of ADDR) {
      if (h[a] === undefined) continue;
      const parts = String(h[a]).split(',').map((x) => x.trim());
      addr[a] = { entries: parts.length, ips: parts.map((x) => (net.isIP(x) ? 'ip' : x ? 'not-ip' : 'empty')).join(' ') };
    }
    if (addr['x-forwarded-for'] && h['cf-connecting-ip']) {
      const parts = String(h['x-forwarded-for']).split(',').map((x) => x.trim().toLowerCase());
      addr['x-forwarded-for'].rightmostIsCf = parts[parts.length - 1] === String(h['cf-connecting-ip']).trim().toLowerCase();
      addr['x-forwarded-for'].leftmostIsCf = parts[0] === String(h['cf-connecting-ip']).trim().toLowerCase();
    }
    // The key holds the address shape too (a changed X-Forwarded-For count is a new line), and the cap is per route,
    // so scanners on one route cannot use up another's lines (review-N3c-gemini.md #5).
    const key = `${route}|${kind}|${names.join(',')}|${JSON.stringify(addr)}|${peerLoopback}|${req.httpVersion}`;
    const had = seen.get(key);
    if (had) return void had.count++;
    if ((perRoute.get(route) || 0) >= max) return;
    perRoute.set(route, (perRoute.get(route) || 0) + 1);
    const kept = {};
    for (const k of KEEP) if (h[k] !== undefined) kept[k] = String(h[k]).slice(0, 60);
    const rec = { t: new Date().toISOString(), route, kind, peerLoopback, httpVersion: req.httpVersion, names, addr, kept, count: 1 };
    seen.set(key, rec);
    try {
      fs.appendFileSync(file, JSON.stringify(rec) + '\n');
    } catch {
      /* best effort */
    }
  };
  const flush = () => {
    try {
      fs.appendFileSync(file, JSON.stringify({ t: new Date().toISOString(), counts: [...seen.values()].map((r) => ({ route: r.route, kind: r.kind, names: r.names.length, count: r.count })) }) + '\n');
    } catch {
      /* best effort */
    }
  };
  return { note, flush };
}
