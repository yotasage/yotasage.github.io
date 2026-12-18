// The tab's side of Noise_NNpsk0_25519_AESGCM_SHA256 (protocol.md §4) on Web Crypto. Plain ES module: `subtle` is
// injected (globalThis.crypto.subtle in Node 22+ and in browsers), so N3b's worker uses this file unchanged. The
// receiver stand-in (rx.mjs) uses protocol/ref.mjs on node:crypto instead: two implementations meet on the wire.

const NAME = new TextEncoder().encode('Noise_NNpsk0_25519_AESGCM_SHA256'); // exactly 32 bytes, so h = ck = NAME
const EMPTY = new Uint8Array(0);
const PKCS8_X25519 = Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20]);

export function cat(...parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function makeNoise(subtle) {
  const sha = async (...parts) => new Uint8Array(await subtle.digest('SHA-256', cat(...parts)));
  const hmac = async (key, ...parts) => {
    const k = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await subtle.sign('HMAC', k, cat(...parts)));
  };
  async function hkdf(ck, ikm, n) {
    const t = await hmac(ck, ikm);
    const o1 = await hmac(t, Uint8Array.of(1));
    const o2 = await hmac(t, o1, Uint8Array.of(2));
    if (n === 2) return [o1, o2];
    return [o1, o2, await hmac(t, o2, Uint8Array.of(3))];
  }
  const nonce = (n) => {
    const b = new Uint8Array(12);
    new DataView(b.buffer).setBigUint64(4, BigInt(n));
    return b;
  };
  const aesKey = (raw) => subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  const seal = async (key, n, ad, pt) =>
    new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce(n), additionalData: ad, tagLength: 128 }, key, pt));
  const open = async (key, n, ad, ct) =>
    new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce(n), additionalData: ad, tagLength: 128 }, key, ct));

  // Ephemeral key pair; `fixedPriv` (32 raw bytes) only for checks against known vectors.
  async function ephemeral(fixedPriv) {
    if (!fixedPriv) {
      const kp = await subtle.generateKey({ name: 'X25519' }, false, ['deriveBits']); // the public half stays exportable
      return { priv: kp.privateKey, pub: new Uint8Array(await subtle.exportKey('raw', kp.publicKey)) };
    }
    const priv = await subtle.importKey('pkcs8', cat(PKCS8_X25519, fixedPriv), { name: 'X25519' }, true, ['deriveBits']);
    const jwk = await subtle.exportKey('jwk', priv);
    const b64 = jwk.x.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return { priv, pub: Uint8Array.from(bin, (c) => c.charCodeAt(0)) };
  }

  // -> psk, e (with a payload, empty in this protocol). Returns the bytes after the header and the state for msg 2.
  async function initiatorMsg1(prologue, psk, payload = EMPTY, fixedPriv = null) {
    let h = await sha(NAME, prologue);
    let ck = NAME;
    let k;
    let th;
    [ck, th, k] = await hkdf(ck, psk, 3);
    h = await sha(h, th);
    const e = await ephemeral(fixedPriv);
    h = await sha(h, e.pub);
    [ck, k] = await hkdf(ck, e.pub, 2);
    const c = await seal(await aesKey(k), 0, h, payload);
    h = await sha(h, c);
    return { msg: cat(e.pub, c), st: { h, ck, e } };
  }

  // <- e, ee. Throws on any failure (wrong key, low-order point, an all-zero result, a tag that does not verify).
  async function initiatorMsg2(st, msg) {
    if (msg.length < 48) throw new Error('message 2 too short');
    let { h, ck } = st;
    let k;
    const re = msg.subarray(0, 32);
    h = await sha(h, re);
    [ck, k] = await hkdf(ck, re, 2);
    const peer = await subtle.importKey('raw', re, { name: 'X25519' }, false, []);
    const shared = new Uint8Array(await subtle.deriveBits({ name: 'X25519', public: peer }, st.e.priv, 256));
    if (shared.every((x) => x === 0)) throw new Error('all-zero X25519 result');
    [ck, k] = await hkdf(ck, shared, 2);
    const c = msg.subarray(32);
    const payload = await open(await aesKey(k), 0, h, c);
    h = await sha(h, c);
    const [k1, k2] = await hkdf(ck, EMPTY, 2);
    return { payload, h, kI2R: k1, kR2I: k2, send: await aesKey(k1), recv: await aesKey(k2) };
  }

  return { sha, hmac, hkdf, seal, open, aesKey, initiatorMsg1, initiatorMsg2, EMPTY };
}
