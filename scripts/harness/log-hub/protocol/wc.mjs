// Runs the protocol.md handshake in Web Crypto inside real browsers against the published Noise vector.
// Usage: node wc.mjs "<browser exe>" <chromium|firefox>
// M16 (2026-12-14) added the throughput in a dedicated worker, Edge's --disable-sync --disable-features=msImplicitSignin
// (harmless in Chrome) and removal of the temporary profile.
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const exe = process.argv[2];
const kind = process.argv[3] || 'chromium';
const PORT = 39421;

const pageJs = String.raw`
(async function () {
  const R = { ua: navigator.userAgent, secure: isSecureContext, checks: {} };
  const hx = (s) => new Uint8Array(s.match(/../g).map((b) => parseInt(b, 16)));
  const hex = (b) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
  const cat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0); const o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  const S = crypto.subtle;
  const sha = async (...a) => new Uint8Array(await S.digest('SHA-256', cat(...a)));
  const hmac = async (k, ...a) => { const key = await S.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await S.sign('HMAC', key, cat(...a))); };
  const hkdf = async (ck, ikm, n) => { const t = await hmac(ck, ikm); const o1 = await hmac(t, new Uint8Array([1])); const o2 = await hmac(t, o1, new Uint8Array([2])); if (n === 2) return [o1, o2]; return [o1, o2, await hmac(t, o2, new Uint8Array([3]))]; };
  const nonce = (n) => { const b = new Uint8Array(12); new DataView(b.buffer).setBigUint64(4, BigInt(n)); return b; };
  const seal = async (k, n, ad, pt) => { const key = await S.importKey('raw', k, 'AES-GCM', false, ['encrypt']); return new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv: nonce(n), additionalData: ad, tagLength: 128 }, key, pt)); };
  const open = async (k, n, ad, ct) => { const key = await S.importKey('raw', k, 'AES-GCM', false, ['decrypt']); return new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: nonce(n), additionalData: ad, tagLength: 128 }, key, ct)); };
  const PKCS8 = hx('302e020100300506032b656e04220420');
  const dh = async (priv, pub) => {
    const sk = await S.importKey('pkcs8', cat(PKCS8, priv), { name: 'X25519' }, false, ['deriveBits']);
    const pk = await S.importKey('raw', pub, { name: 'X25519' }, true, []);
    return new Uint8Array(await S.deriveBits({ name: 'X25519', public: pk }, sk, 256));
  };
  const NAME = new TextEncoder().encode('Noise_NNpsk0_25519_AESGCM_SHA256');
  class Sym {
    static async make(prologue) { const s = new Sym(); s.h = NAME.slice(); s.ck = NAME.slice(); s.k = null; s.n = 0; await s.mixHash(prologue); return s; }
    async mixHash(d) { this.h = await sha(this.h, d); }
    async mixKey(ikm) { const [ck, k] = await hkdf(this.ck, ikm, 2); this.ck = ck; this.k = k; this.n = 0; }
    async mixKeyAndHash(ikm) { const [ck, th, k] = await hkdf(this.ck, ikm, 3); this.ck = ck; await this.mixHash(th); this.k = k; this.n = 0; }
    async enc(pt) { const ct = await seal(this.k, this.n++, this.h, pt); await this.mixHash(ct); return ct; }
    async dec(ct) { const pt = await open(this.k, this.n++, this.h, ct); await this.mixHash(ct); return pt; }
  }
  const V = {
    prologue: hx('4a6f686e2047616c74'), psk: hx('54686973206973206d7920417573747269616e20706572737065637469766521'),
    ie: hx('893e28b9dc6ca8d611ab664754b8ceb7bac5117349a4439a6b0569da977c464a'), re: hx('bbdb4cdbd309f1a1f2e1456967fe288cadd6f712d65dc7b7793d5e63da6b375b'),
    hh: '9f3b1f9afd7767767b5b9d1069844a6154fdbdcc36dfb3e31c0fffc5c973d530',
    m: [['4c756477696720766f6e204d69736573', 'ca35def5ae56cec33dc2036731ab14896bc4c75dbb07a61f879f8e3afa4c79447c37a89fc17813788d30df2d59501d6066f5f8aecc3406bbd9829f2d24a531b1'],
        ['4d757272617920526f746862617264', '95ebc60d2b1fa672c1f46a8aa265ef51bfe38e7ccb39ec5be34069f1448088432f29d79368ef9de4e1ae7a362fb05bf0ad668e026bf5714554497b3a720461'],
        ['462e20412e20486179656b', '7c01e898a6201f36aecee532e29cd0b7f8ffa29d3366ad0dce39a6'],
        ['4361726c204d656e676572', 'a9ff535aace3db6a1da1a7fb00fe2de2622bb373abad9fb42c00e0']],
  };
  const ck = (name, got, want) => { R.checks[name] = got === want ? 'PASS' : 'FAIL got ' + got; };
  try {
    const iePub = hx(V.m[0][1]).slice(0, 32), rePub = hx(V.m[1][1]).slice(0, 32);
    // initiator message 1
    const a = await Sym.make(V.prologue);
    await a.mixKeyAndHash(V.psk); await a.mixHash(iePub); await a.mixKey(iePub);
    const m1 = cat(iePub, await a.enc(hx(V.m[0][0])));
    ck('published vector: message 1', hex(m1), V.m[0][1]);
    // responder
    const b = await Sym.make(V.prologue);
    await b.mixKeyAndHash(V.psk); await b.mixHash(iePub); await b.mixKey(iePub);
    ck('published vector: message 1 opens', hex(await b.dec(m1.slice(32))), V.m[0][0]);
    await b.mixHash(rePub); await b.mixKey(rePub); await b.mixKey(await dh(V.re, iePub));
    const m2 = cat(rePub, await b.enc(hx(V.m[1][0])));
    ck('published vector: message 2', hex(m2), V.m[1][1]);
    // initiator reads message 2
    await a.mixHash(rePub); await a.mixKey(rePub); await a.mixKey(await dh(V.ie, rePub));
    ck('published vector: message 2 opens', hex(await a.dec(m2.slice(32))), V.m[1][0]);
    ck('published vector: handshake hash', hex(a.h), V.hh);
    const [k1, k2] = await hkdf(a.ck, new Uint8Array(0), 2);
    ck('published vector: first message tab to receiver', hex(await seal(k1, 0, new Uint8Array(0), hx(V.m[2][0]))), V.m[2][1]);
    ck('published vector: first message receiver to tab', hex(await seal(k2, 0, new Uint8Array(0), hx(V.m[3][0]))), V.m[3][1]);
    // empty plaintext with associated data (the handshake case)
    const e = await seal(k1, 5, a.h, new Uint8Array(0));
    ck('empty plaintext seals to a 16-byte tag and opens', String(e.length) + '/' + (await open(k1, 5, a.h, e)).length, '16/0');
  } catch (err) { R.checks['handshake'] = 'ERROR ' + err.name + ': ' + err.message; }
  try {
    const enc = new TextEncoder();
    const key = await sha(enc.encode('loghub-link/1 psk token'), new Uint8Array([0]), enc.encode('A0123456789ABCDEFGHJKMNPQ'));
    ck('protocol.md token key, row 1', hex(key), '7701ba3c6e2f6d96f7333c45cef515b506c71588ca95559bd913d7740961dc6c');
    const S32 = new Uint8Array(32).map((_, i) => i);
    ck('protocol.md resume key', hex(await sha(enc.encode('loghub-link/1 psk resume'), new Uint8Array([0]), S32)), 'cefe0ff661ca6192ad1b4603a46bff9ea0a4e35ec2bad747d2acc175db333ae5');
  } catch (err) { R.checks['token'] = 'ERROR ' + err.name + ': ' + err.message; }
  // M16: every token row and both own transcripts of vectors.json (from gen-vectors.mjs), byte for byte
  try {
    const VJ = await (await fetch('/vectors.json')).json();
    const enc = new TextEncoder();
    let pass = 0, total = 0; const fails = [];
    const eq = (name, got, want) => { total++; if (got === want) pass++; else fails.push(name); };
    for (const t of VJ.tokens) eq('token ' + t.typed, hex(await sha(enc.encode('loghub-link/1 psk token'), new Uint8Array([0]), enc.encode(t.canonical))), t.key);
    const pubOf = async (priv) => { const k = await S.importKey('pkcs8', cat(PKCS8, priv), { name: 'X25519' }, true, ['deriveBits']); const j = await S.exportKey('jwk', k); return new Uint8Array(await S.exportKey('raw', await S.importKey('jwk', { kty: 'OKP', crv: 'X25519', x: j.x }, { name: 'X25519' }, true, []))); };
    for (const t of VJ.transcripts) {
      const hdr = hx(t.header), psk = hx(t.psk), ie = hx(t.tab_e), re = hx(t.receiver_e);
      const a = await Sym.make(hdr); await a.mixKeyAndHash(psk); const E = await pubOf(ie); await a.mixHash(E); await a.mixKey(E);
      const m1 = cat(hdr, E, await a.enc(new Uint8Array(0)));
      eq(t.name + ' msg1', hex(m1), t.msg1);
      const b = await Sym.make(m1.slice(0, 16)); await b.mixKeyAndHash(psk); await b.mixHash(m1.slice(16, 48)); await b.mixKey(m1.slice(16, 48)); await b.dec(m1.slice(48));
      const R = await pubOf(re); await b.mixHash(R); await b.mixKey(R); await b.mixKey(await dh(re, m1.slice(16, 48)));
      const m2 = cat(R, await b.enc(new Uint8Array(0)));
      eq(t.name + ' msg2', hex(m2), t.msg2);
      await a.mixHash(R); await a.mixKey(R); await a.mixKey(await dh(ie, R)); await a.dec(m2.slice(32));
      eq(t.name + ' hash', hex(a.h), t.handshake_hash);
      const [k1, k2] = await hkdf(a.ck, new Uint8Array(0), 2);
      eq(t.name + ' keys', hex(k1) + hex(k2), t.key_tab_to_receiver + t.key_receiver_to_tab);
      for (const [k, msgs] of [[k1, t.tab_to_receiver], [k2, t.receiver_to_tab]]) for (const m of msgs) {
        eq(t.name + ' seal ' + m.n, hex(await seal(k, m.n, new Uint8Array(0), hx(m.pt))), m.ct);
        eq(t.name + ' open ' + m.n, hex(await open(k, m.n, new Uint8Array(0), hx(m.ct))), m.pt);
      }
    }
    for (const u of VJ.x25519_low_order) { total++; try { await dh(hx(VJ.transcripts[0].receiver_e), hx(u)); fails.push('low-order accepted ' + u.slice(0, 8)); } catch { pass++; } }
    R.checks['vectors.json (tokens, transcripts, 14 low-order points)'] = pass + '/' + total + (fails.length ? ' FAIL ' + fails.join('; ') : ' PASS');
  } catch (err) { R.checks['vectors.json'] = 'ERROR ' + err.name + ': ' + err.message; }
  // low-order points: what does deriveBits do?
  const low = { 'u = 0': '00'.repeat(32), 'u = 1': '01' + '00'.repeat(31), 'order 8 (e0eb7a...)': 'e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800' };
  for (const [name, u] of Object.entries(low)) {
    try { const out = await dh(V.ie, hx(u)); R.checks['low-order point ' + name] = 'RETURNED ' + (out.every((x) => x === 0) ? 'all zeros' : hex(out)); }
    catch (err) { R.checks['low-order point ' + name] = 'THROWS ' + err.name; }
  }
  // non-canonical u (top bit set): RFC 7748 says the bit is masked
  try {
    const p1 = hx(V.m[1][1]).slice(0, 32); const p2 = p1.slice(); p2[31] |= 0x80;
    R.checks['top bit of the public key is ignored'] = hex(await dh(V.ie, p1)) === hex(await dh(V.ie, p2)) ? 'YES (same result)' : 'NO (different result)';
  } catch (err) { R.checks['top bit of the public key is ignored'] = 'THROWS ' + err.name; }
  // throughput of sealing 32 KiB messages on the page
  try {
    const key = await S.importKey('raw', new Uint8Array(32), 'AES-GCM', false, ['encrypt']);
    const buf = new Uint8Array(32768); const t0 = performance.now(); let n = 0;
    while (performance.now() - t0 < 500) { await S.encrypt({ name: 'AES-GCM', iv: nonce(n++) }, key, buf); }
    R.checks['AES-GCM 32 KiB messages (key imported once)'] = Math.round(n * 32768 / ((performance.now() - t0) / 1000) / 1e6) + ' MB/s';
  } catch (err) { R.checks['throughput'] = 'ERROR ' + err.name; }
  // throughput in a dedicated worker (M16): 5 runs of 2 s each, sealing and opening 32 KiB messages
  try {
    const w = new Worker('/w.js');
    R.worker = await new Promise((res, rej) => { w.onmessage = (e) => res(e.data); w.onerror = (e) => rej(new Error(e.message)); setTimeout(() => rej(new Error('worker timeout')), 60000); });
    w.terminate();
  } catch (err) { R.worker = 'ERROR ' + err.name + ': ' + err.message; }
  await fetch('/report', { method: 'POST', body: JSON.stringify(R) });
})();
`;

const workerJs = String.raw`
(async function () {
  const S = crypto.subtle, SIZE = 32768, RUNS = 5, SECONDS = 2;
  const nonce = (n) => { const b = new Uint8Array(12); new DataView(b.buffer).setBigUint64(4, BigInt(n)); return b; };
  const key = await S.importKey('raw', new Uint8Array(32).map((_, i) => i), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const pt = new Uint8Array(SIZE); crypto.getRandomValues(pt);
  const ct0 = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv: nonce(0) }, key, pt));
  const out = { inWorker: typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope, message: SIZE, seconds: SECONDS };
  for (const op of ['seal', 'open']) {
    const rs = [];
    for (let r = 0; r < RUNS; r++) {
      let n = 0; const t0 = performance.now(); let dt = 0;
      do {
        if (op === 'seal') await S.encrypt({ name: 'AES-GCM', iv: nonce(n) }, key, pt);
        else await S.decrypt({ name: 'AES-GCM', iv: nonce(0) }, key, ct0);
        n++; dt = performance.now() - t0;
      } while (dt < SECONDS * 1000);
      rs.push(Math.round(n * SIZE / (dt / 1000) / 1e5) / 10);
    }
    const sorted = rs.slice().sort((a, b) => a - b);
    out[op] = { mb_s: rs, median_mb_s: sorted[RUNS >> 1] };
  }
  postMessage(out);
})();
`;

let report = null;
const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><meta charset="utf-8"><title>t</title><script src="/p.js"></script>'); }
  if (u === '/vectors.json') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(fs.readFileSync(path.join(HERE, 'vectors.json'))); }
  if (u === '/w.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(workerJs); }
  if (u === '/p.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(pageJs); }
  if (u === '/report') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { report = JSON.parse(b); res.writeHead(200); res.end('ok'); }); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => srv.listen(PORT, '127.0.0.1', r));
const prof = path.join(HERE, 'prof-' + kind + '-' + Date.now());
fs.mkdirSync(prof, { recursive: true });
const url = `http://127.0.0.1:${PORT}/`;
const args = kind === 'firefox' ? ['--headless', '--no-remote', '--profile', prof, url]
  : ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-features=msImplicitSignin', `--user-data-dir=${prof}`, url];
const child = spawn(exe, args, { stdio: 'ignore' });
const t0 = Date.now();
while (!report && Date.now() - t0 < 120000) await new Promise((r) => setTimeout(r, 200));
try { child.kill(); } catch {}
await new Promise((r) => setTimeout(r, 1200));
try { spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
await new Promise((r) => setTimeout(r, 1500));
try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch {}
console.log(JSON.stringify(report || { error: 'no report within 120 s' }, null, 1));
srv.close();
setTimeout(() => process.exit(0), 500);
