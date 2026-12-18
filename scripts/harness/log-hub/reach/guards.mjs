// The reach kit's own guards (step N1, proposal P2 of docs/log-hub/review-o11-opus.md §3.3): the token's form, the
// sender of a request, the counts per sender, the strangers' log with cut addresses, the disk use of results/ and
// the clean-up of old logs at the start. Used by server.mjs; node built-ins only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

// ---------------------------------------------------------------- token

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32

// Luhn mod 32: catches every single wrong character and every swap of two
// neighbours except the pair 0 and Z (the two ends of the alphabet).
function checkValue(values) {
  let factor = 2;
  let sum = 0;
  for (let i = values.length - 1; i >= 0; i--) {
    let a = factor * values[i];
    factor = factor === 2 ? 1 : 2;
    a = Math.floor(a / 32) + (a % 32);
    sum += a;
  }
  return (32 - (sum % 32)) % 32;
}

export function makeToken() {
  const values = [];
  for (let i = 0; i < 25; i++) values.push(crypto.randomInt(32));
  values.push(checkValue(values));
  return values.map((v) => ALPHABET[v]).join('');
}

export function normalizeToken(s) {
  return String(s).toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

export function checksumOk(t) {
  if (t.length !== 26) return false;
  const values = [];
  for (const c of t) {
    const v = ALPHABET.indexOf(c);
    if (v < 0) return false;
    values.push(v);
  }
  return checkValue(values.slice(0, 25)) === values[25];
}

export function groupToken(t) {
  const sizes = [5, 5, 4, 4, 4, 4];
  const out = [];
  let p = 0;
  for (const n of sizes) {
    out.push(t.slice(p, p + n));
    p += n;
  }
  return out.join('-');
}

// ---------------------------------------------------------------- senders and their counts

// An address cut to its network: /24 for IPv4, /48 for IPv6. Enough to tell one network from another, not a person.
export function cutIp(ip) {
  if (typeof ip !== 'string') return '?';
  const low = ip.toLowerCase();
  const v = low.startsWith('::ffff:') && net.isIPv4(low.slice(7)) ? low.slice(7) : low;
  if (net.isIPv4(v)) return v.split('.').slice(0, 3).join('.') + '.0/24';
  if (net.isIPv6(v)) {
    const [head, tail = ''] = v.split('::');
    const a = head ? head.split(':') : [];
    const b = tail ? tail.split(':') : [];
    const groups = v.includes('::') ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a;
    return groups.slice(0, 3).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':') + '::/48';
  }
  return '?';
}

// The sender: the visitor's public address as the route's proxy names it, believed only when the request came from
// this PC itself (the tunnel clients); else the TCP peer. Cloudflare sets cf-connecting-ip itself (a visitor cannot
// forge it through Cloudflare). Tailscale Funnel does not touch that header, so on a Funnel request (its
// Tailscale-Funnel-Request header, a Tailscale serve login header, or a *.ts.net Host) it is ignored, and the
// rightmost x-forwarded-for is used: the address the last proxy (Funnel, Go's reverse proxy) appended itself, where
// the leftmost is whatever the visitor sent. Only real IP addresses count (net.isIP), IPv6 in lower case.
const one = (v) => (Array.isArray(v) ? v[0] : v);
const ipOf = (v) => {
  const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return t.length <= 45 && net.isIP(t) ? t : null;
};
export function isTailscale(req) {
  const h = req.headers;
  const host = String(one(h.host) || '').toLowerCase().replace(/:\d+$/, '');
  return h['tailscale-funnel-request'] !== undefined || h['tailscale-user-login'] !== undefined || host.endsWith('.ts.net');
}
export function senderOf(req) {
  const peer = req.socket && req.socket.remoteAddress ? String(req.socket.remoteAddress).toLowerCase() : '?';
  if (peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1') {
    if (!isTailscale(req)) {
      const cf = ipOf(one(req.headers['cf-connecting-ip']));
      if (cf) return cf;
    }
    const xff = req.headers['x-forwarded-for'];
    const all = (Array.isArray(xff) ? xff.join(',') : typeof xff === 'string' ? xff : '').split(',');
    const last = ipOf(all[all.length - 1]);
    if (last) return last;
  }
  return peer;
}

// allow(sender, kind, max): one count a second per sender and kind (open, auth, upgrade), each kind in a map of its
// own, so a flood of senders of one kind (requests without the token) cannot crowd out another (the owner's, with it).
// Only the current second is kept; a map full of this second's senders refuses new senders of that kind only.
export function makeLimiter(maxKeys = 20000) {
  const maps = new Map();
  const prune = (m, sec) => {
    for (const [k, v] of m) if (v.sec < sec) m.delete(k);
  };
  setInterval(() => {
    const sec = Math.floor(Date.now() / 1000);
    for (const m of maps.values()) prune(m, sec);
  }, 10000).unref();
  return function allow(sender, kind, max) {
    const sec = Math.floor(Date.now() / 1000);
    let m = maps.get(kind);
    if (!m) maps.set(kind, (m = new Map()));
    let b = m.get(sender);
    if (!b || b.sec !== sec) {
      if (!b && m.size >= maxKeys) {
        prune(m, sec);
        if (m.size >= maxKeys) return false;
      }
      b = { sec, n: 0 };
      m.set(sender, b);
    }
    if (b.n >= max) return false;
    b.n++;
    return true;
  };
}

// ---------------------------------------------------------------- strangers (no valid token)

// strange(obj, line): a line in the strangers' log and (unless line is null) on the console, at most perMin a
// minute; countAsked(method, path) counts what they asked for (written at the stop: scanners' paths become inputs
// for the receivers' guard tests); totals for the stop's summary line.
export function makeStrangers(file, perMin) {
  const askedPaths = new Map();
  const totals = { requests: 0, sockets: 0, rateLimited: 0, misdirected: 0, badOrigin: 0, authFail: 0, evicted: 0, linesNotWritten: 0, senders: new Set() };
  let minute = 0;
  let lines = 0;
  let droppedNow = 0;
  function strange(obj, line) {
    const m = Math.floor(Date.now() / 60000);
    if (m !== minute) {
      minute = m;
      lines = 0;
      if (droppedNow) {
        const n = droppedNow;
        droppedNow = 0;
        strange({ ev: 'strangers-dropped', lines: n }, `(${n} more lines about strangers in the last minute not written)`);
      }
    }
    if (lines >= perMin) {
      droppedNow++;
      totals.linesNotWritten++;
      return;
    }
    lines++;
    const rec = { t: new Date().toISOString(), ...obj };
    try {
      fs.appendFileSync(file, JSON.stringify(rec) + '\n');
    } catch (e) {
      console.error('cannot write the strangers log:', e.message);
    }
    if (line !== null) console.log(`${rec.t.slice(11, 19)}  ${line ?? obj.ev}`);
  }
  function countAsked(method, p) {
    const key = `${String(method).slice(0, 10)} ${String(p).replace(/[^\x21-\x7e]/g, '?').slice(0, 120)}`;
    if (askedPaths.has(key) || askedPaths.size < 2000) askedPaths.set(key, (askedPaths.get(key) || 0) + 1);
    else askedPaths.set('(other paths)', (askedPaths.get('(other paths)') || 0) + 1);
  }
  return { strange, countAsked, askedPaths, totals };
}

// ---------------------------------------------------------------- results/

// What the folder holds now: every file counts toward the disk caps.
export function folderUse(dir) {
  let files = 0;
  let bytes = 0;
  for (const f of fs.readdirSync(dir)) {
    try {
      const st = fs.statSync(path.join(dir, f));
      if (!st.isFile()) continue;
      files++;
      bytes += st.size;
    } catch {
      /* gone meanwhile */
    }
  }
  return { files, bytes };
}

// At the start: strangers' logs older than `days` are deleted; in main logs older than that (the kit's logs before
// N1 kept every visitor in full), every visitor and socket line not marked as having the token keeps only its
// address cut short, without the browser's details. Returns the files deleted and the files cut.
export function cleanOldLogs(dir, days) {
  const done = { strangers: [], cut: [] };
  const limit = Date.now() - days * 86400000;
  const dayOf = (m) => new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  for (const f of fs.readdirSync(dir)) {
    const file = path.join(dir, f);
    const r = /^reach-(\d{4})(\d{2})(\d{2})-\d{6}\.jsonl$/.exec(f);
    if (r && dayOf(r) < limit) {
      try {
        let changed = false;
        const out = fs.readFileSync(file, 'utf8').split('\n').map((l) => {
          if (!l.includes('"ev":"client"') && !l.includes('"ev":"connect"')) return l;
          let e;
          try {
            e = JSON.parse(l);
          } catch {
            return l;
          }
          if (e.authed === true || (e.ev !== 'client' && e.ev !== 'connect')) return l;
          const keep = { t: e.t, ev: e.ev, id: e.id, host: e.host, via: e.via, cross: e.cross, country: e.country };
          for (const k of ['ip', 'cfIp']) if (typeof e[k] === 'string') keep[k] = /\/(24|48)$/.test(e[k]) ? e[k] : cutIp(e[k]);
          if (typeof e.remote === 'string' && e.remote !== '127.0.0.1') keep.remote = /\/(24|48)$/.test(e.remote) ? e.remote : cutIp(e.remote);
          const again = JSON.stringify(keep);
          if (again !== l) changed = true;
          return again;
        });
        if (changed) {
          fs.writeFileSync(file + '.tmp', out.join('\n'));
          fs.renameSync(file + '.tmp', file);
          done.cut.push(f);
        }
      } catch {
        /* unreadable: left as it is */
      }
      continue;
    }
    const m = /^strangers-(\d{4})(\d{2})(\d{2})-\d{6}\.jsonl$/.exec(f);
    if (!m) continue;
    try {
      if (dayOf(m) < limit || fs.statSync(file).mtimeMs < limit) {
        fs.unlinkSync(file);
        done.strangers.push(f);
      }
    } catch {
      /* gone already */
    }
  }
  return done;
}
