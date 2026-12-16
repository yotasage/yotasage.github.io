// Reference for Noise_NNpsk0_25519_AESGCM_SHA256 as written in the link specification.
// Node built-ins only. Run: node ref.mjs
import crypto from 'node:crypto';

const hx = (s) => Buffer.from(s, 'hex');
const sha256 = (...b) => crypto.createHash('sha256').update(Buffer.concat(b)).digest();
const hmac = (k, ...b) => crypto.createHmac('sha256', k).update(Buffer.concat(b)).digest();

// Noise HKDF(ck, ikm, n)
function hkdf(ck, ikm, n) {
  const t = hmac(ck, ikm);
  const o1 = hmac(t, Buffer.from([1]));
  const o2 = hmac(t, o1, Buffer.from([2]));
  if (n === 2) return [o1, o2];
  const o3 = hmac(t, o2, Buffer.from([3]));
  return [o1, o2, o3];
}
function nonce(n) {
  const b = Buffer.alloc(12);
  b.writeBigUInt64BE(BigInt(n), 4);
  return b;
}
function seal(k, n, ad, pt) {
  const c = crypto.createCipheriv('aes-256-gcm', k, nonce(n));
  c.setAAD(ad);
  return Buffer.concat([c.update(pt), c.final(), c.getAuthTag()]);
}
function open(k, n, ad, ct) {
  const d = crypto.createDecipheriv('aes-256-gcm', k, nonce(n));
  d.setAAD(ad);
  d.setAuthTag(ct.subarray(ct.length - 16));
  return Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
}
// X25519 with raw 32-byte keys
const PKCS8 = hx('302e020100300506032b656e04220420');
const SPKI = hx('302a300506032b656e032100');
function pub(priv) {
  const k = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, priv]), format: 'der', type: 'pkcs8' });
  return crypto.createPublicKey(k).export({ format: 'der', type: 'spki' }).subarray(12);
}
function dh(priv, peerPub) {
  const k = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, priv]), format: 'der', type: 'pkcs8' });
  const p = crypto.createPublicKey({ key: Buffer.concat([SPKI, peerPub]), format: 'der', type: 'spki' });
  const out = crypto.diffieHellman({ privateKey: k, publicKey: p });
  if (out.every((x) => x === 0)) throw new Error('all-zero DH output');
  return out;
}

const NAME = Buffer.from('Noise_NNpsk0_25519_AESGCM_SHA256'); // exactly 32 bytes, so h = NAME

class Sym {
  constructor(prologue) {
    this.h = Buffer.from(NAME);
    this.ck = Buffer.from(NAME);
    this.k = null;
    this.n = 0;
    this.mixHash(prologue);
  }
  mixHash(d) { this.h = sha256(this.h, d); }
  mixKey(ikm) { const [ck, k] = hkdf(this.ck, ikm, 2); this.ck = ck; this.k = k; this.n = 0; }
  mixKeyAndHash(ikm) { const [ck, th, k] = hkdf(this.ck, ikm, 3); this.ck = ck; this.mixHash(th); this.k = k; this.n = 0; }
  encryptAndHash(pt) { const ct = this.k ? seal(this.k, this.n++, this.h, pt) : pt; this.mixHash(ct); return ct; }
  decryptAndHash(ct) { const pt = this.k ? open(this.k, this.n++, this.h, ct) : ct; this.mixHash(ct); return pt; }
  split() { return hkdf(this.ck, Buffer.alloc(0), 2); }
}

// initiator: -> psk, e      responder: <- e, ee
export function initiatorMsg1(prologue, psk, ePriv, payload) {
  const s = new Sym(prologue);
  s.mixKeyAndHash(psk);            // psk token
  const e = pub(ePriv);
  s.mixHash(e); s.mixKey(e);       // e token (psk handshakes also MixKey the public key)
  const ct = s.encryptAndHash(payload);
  return { s, msg: Buffer.concat([e, ct]) };
}
export function responderMsg1(prologue, psk, msg) {
  const s = new Sym(prologue);
  s.mixKeyAndHash(psk);
  const re = msg.subarray(0, 32);
  s.mixHash(re); s.mixKey(re);
  const payload = s.decryptAndHash(msg.subarray(32)); // throws on a wrong psk, before any DH
  return { s, re, payload };
}
export function responderMsg2(s, re, ePriv, payload) {
  const e = pub(ePriv);
  s.mixHash(e); s.mixKey(e);
  s.mixKey(dh(ePriv, re));         // ee
  const ct = s.encryptAndHash(payload);
  const [k1, k2] = s.split();
  return { msg: Buffer.concat([e, ct]), h: s.h, kI2R: k1, kR2I: k2 };
}
export function initiatorMsg2(s, ePriv, msg) {
  const re = msg.subarray(0, 32);
  s.mixHash(re); s.mixKey(re);
  s.mixKey(dh(ePriv, re));
  const payload = s.decryptAndHash(msg.subarray(32));
  const [k1, k2] = s.split();
  return { payload, h: s.h, kI2R: k1, kR2I: k2 };
}

// ---- 1. the published cacophony vector
const V = {
  prologue: hx('4a6f686e2047616c74'),
  psk: hx('54686973206973206d7920417573747269616e20706572737065637469766521'),
  ie: hx('893e28b9dc6ca8d611ab664754b8ceb7bac5117349a4439a6b0569da977c464a'),
  re: hx('bbdb4cdbd309f1a1f2e1456967fe288cadd6f712d65dc7b7793d5e63da6b375b'),
  hh: '9f3b1f9afd7767767b5b9d1069844a6154fdbdcc36dfb3e31c0fffc5c973d530',
  m: [
    ['4c756477696720766f6e204d69736573', 'ca35def5ae56cec33dc2036731ab14896bc4c75dbb07a61f879f8e3afa4c79447c37a89fc17813788d30df2d59501d6066f5f8aecc3406bbd9829f2d24a531b1'],
    ['4d757272617920526f746862617264', '95ebc60d2b1fa672c1f46a8aa265ef51bfe38e7ccb39ec5be34069f1448088432f29d79368ef9de4e1ae7a362fb05bf0ad668e026bf5714554497b3a720461'],
    ['462e20412e20486179656b', '7c01e898a6201f36aecee532e29cd0b7f8ffa29d3366ad0dce39a6'],
    ['4361726c204d656e676572', 'a9ff535aace3db6a1da1a7fb00fe2de2622bb373abad9fb42c00e0'],
    ['4a65616e2d426170746973746520536179', '6cfc49a3e65472edc2d0152abe5ce950170a8a47c959f30bd48b5f0aacf29adbfd'],
    ['457567656e2042f6686d20766f6e2042617765726b', '9bc86e6d974ed21ba04604a94aa68de21677eb409ead070c0cd569b069ee19ba142aa4c1a9'],
  ],
};
let ok = true;
const check = (name, got, want) => { const g = Buffer.isBuffer(got) ? got.toString('hex') : got; const pass = g === want; ok &&= pass; console.log((pass ? 'PASS ' : 'FAIL ') + name); if (!pass) console.log('  got  ' + g + '\n  want ' + want); };
{
  const a = initiatorMsg1(V.prologue, V.psk, V.ie, hx(V.m[0][0]));
  check('cacophony msg1', a.msg, V.m[0][1]);
  const b = responderMsg1(V.prologue, V.psk, a.msg);
  check('cacophony msg1 payload', b.payload, V.m[0][0]);
  const r = responderMsg2(b.s, b.re, V.re, hx(V.m[1][0]));
  check('cacophony msg2', r.msg, V.m[1][1]);
  const i = initiatorMsg2(a.s, V.ie, r.msg);
  check('cacophony handshake hash', i.h, V.hh);
  check('keys agree', Buffer.concat([i.kI2R, i.kR2I]), Buffer.concat([r.kI2R, r.kR2I]).toString('hex'));
  const E = Buffer.alloc(0);
  check('cacophony transport 1 (I->R n=0)', seal(i.kI2R, 0, E, hx(V.m[2][0])), V.m[2][1]);
  check('cacophony transport 2 (R->I n=0)', seal(r.kR2I, 0, E, hx(V.m[3][0])), V.m[3][1]);
  check('cacophony transport 3 (I->R n=1)', seal(i.kI2R, 1, E, hx(V.m[4][0])), V.m[4][1]);
  check('cacophony transport 4 (R->I n=1)', seal(r.kR2I, 1, E, hx(V.m[5][0])), V.m[5][1]);
  let threw = false;
  try { responderMsg1(V.prologue, Buffer.alloc(32, 7), a.msg); } catch { threw = true; }
  check('wrong psk rejected at msg1 before any DH', String(threw), 'true');
  threw = false;
  try { responderMsg1(Buffer.from('other'), V.psk, a.msg); } catch { threw = true; }
  check('changed prologue rejected at msg1', String(threw), 'true');
}

// ---- 2. token -> canonical bytes -> psk, and one handshake in this protocol's own framing
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function normalize(s) { return String(s).toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); }
function checkChar(body) { // Luhn mod 32 over the body, as in the reach kit
  let factor = 2, sum = 0;
  for (let i = body.length - 1; i >= 0; i--) { let a = factor * ALPHA.indexOf(body[i]); factor = factor === 2 ? 1 : 2; sum += Math.floor(a / 32) + (a % 32); }
  return ALPHA[(32 - (sum % 32)) % 32];
}
const body = 'A' + '0123456789ABCDEFGHJKMNPQR'; // kind 'A' + 25 characters (fixed here, random in real use)
const token = body + checkChar(body);
const typed = 'a0123-45678-9abcd-efghj-kmnpq-r' + checkChar(body).toLowerCase();
const canon = Buffer.from(normalize(typed).slice(0, 26), 'ascii');
const pskToken = sha256(Buffer.from('loghub-link/1 psk token\0', 'ascii'), canon);
const resumeSecret = Buffer.alloc(32); for (let i = 0; i < 32; i++) resumeSecret[i] = i;
const pskResume = sha256(Buffer.from('loghub-link/1 psk resume\0', 'ascii'), resumeSecret);
const sessionId = hx('0102030405060708');
const headerToken = Buffer.concat([Buffer.from('LHL1'), Buffer.from([1, 1, 0x41, 0]), Buffer.alloc(8)]);
const headerResume = Buffer.concat([Buffer.from('LHL1'), Buffer.from([1, 2, 0, 0]), sessionId]);
console.log('\ntoken (27 chars)      ' + token);
console.log('typed form            ' + typed);
console.log('canonical (26 ASCII)  ' + canon.toString('ascii'));
console.log('psk (token)           ' + pskToken.toString('hex'));
console.log('psk (resume, 00..1f)  ' + pskResume.toString('hex'));
console.log('header (token, A)     ' + headerToken.toString('hex'));
console.log('header (resume)       ' + headerResume.toString('hex'));
{
  const a = initiatorMsg1(headerToken, pskToken, V.ie, Buffer.alloc(0));
  const b = responderMsg1(headerToken, pskToken, a.msg);
  const r = responderMsg2(b.s, b.re, V.re, Buffer.alloc(0));
  const i = initiatorMsg2(a.s, V.ie, r.msg);
  console.log('msg1 (48 bytes)       ' + a.msg.toString('hex'));
  console.log('msg2 (48 bytes)       ' + r.msg.toString('hex'));
  console.log('handshake hash        ' + i.h.toString('hex'));
  console.log('key tab->receiver     ' + i.kI2R.toString('hex'));
  console.log('key receiver->tab     ' + i.kR2I.toString('hex'));
  const first = seal(i.kI2R, 0, Buffer.alloc(0), Buffer.from([0x03]));
  console.log('sealed CONFIRM (n=0)  ' + first.toString('hex'));
}
console.log('\n' + (ok ? 'ALL PUBLISHED-VECTOR CHECKS PASS' : 'SOME CHECKS FAILED'));

// Primitives for gen-vectors.mjs (which writes vectors.json for the Python and Rust checks).
export { Sym, seal, open, dh, pub, hkdf, sha256, hmac, checkChar, normalize };
