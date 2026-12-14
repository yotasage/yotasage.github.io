// Writes vectors.json from ref.mjs (Node built-ins only): the shared vectors that py/check.py and rust/ must reproduce
// byte for byte. Checks the token rows against protocol.md §10 and the primitives against RFC 7748, RFC 4231 and the
// GCM spec before writing. Run: node gen-vectors.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { Sym, seal, open, dh, pub, hkdf, sha256, hmac, checkChar, normalize } from './ref.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const hx = (s) => Buffer.from(s, 'hex');
const H = (b) => Buffer.from(b).toString('hex');
let bad = 0;
const expect = (name, got, want) => { if (got !== want) { bad++; console.error('MISMATCH ' + name + '\n  got  ' + got + '\n  want ' + want); } };

// ---- tokens (§2): normalise, length, alphabet, kind, Luhn mod 32 over the first 25 characters
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function parseToken(typed) {
  const s = normalize(typed);
  if (s.length !== 26) return null;
  for (const c of s) if (!ALPHA.includes(c)) return null;
  if (!'ABC'.includes(s[0])) return null;
  if (checkChar(s.slice(0, 25)) !== s[25]) return null;
  return s.slice(0, 25);
}
const tokenKey = (canon) => sha256(Buffer.from('loghub-link/1 psk token\0', 'ascii'), Buffer.from(canon, 'ascii'));
const resumeKey = (S) => sha256(Buffer.from('loghub-link/1 psk resume\0', 'ascii'), S);
const TOKEN_ROWS = [ // protocol.md §10.1
  ['a0123-45678-9abc-defg-hjkm-npq4', 'A0123456789ABCDEFGHJKMNPQ', '7701ba3c6e2f6d96f7333c45cef515b506c71588ca95559bd913d7740961dc6c'],
  ['a o123-4567 8-9abc defg-hjkm npq4', 'A0123456789ABCDEFGHJKMNPQ', '7701ba3c6e2f6d96f7333c45cef515b506c71588ca95559bd913d7740961dc6c'],
  ['B0123-45678-9ABC-DEFG-HJKM-NPQ2', 'B0123456789ABCDEFGHJKMNPQ', 'ef4891c2cbe3db0c046d679dadc25d8cf2066c6b15582eab3d9c14c9f74e6e08'],
  ['CZYXW-VTSRQ-PNMK-JHGF-EDCB-A988', 'CZYXWVTSRQPNMKJHGFEDCBA98', '3e589f68f1046d01fba5d2a2b3bf8d245f4abe53f505ac86a2c42025e5f88dcc'],
  ['A0000-00000-0000-0000-0000-000C', 'A000000000000000000000000', '4146eb2e31fa8b514fa687a5cece21d6de7760ab5e9443682c1a518e3286b74c'],
  ['A0Z23-45678-9ABC-DEFG-HJKM-NPQ7', 'A0Z23456789ABCDEFGHJKMNPQ', '4840b1a4dcc5aa5e91599052e423f71ae4da1ef8b34a027975aaf338c57dabef'],
  ['AZ023-45678-9ABC-DEFG-HJKM-NPQ7', 'AZ023456789ABCDEFGHJKMNPQ', 'b0ebbb7f7159f190a14c63a8ac4733d86b117c859334493ffe82cad6ac52e701'],
];
const TOKEN_REJECTS = ['A0123-45678-9ABC-DEFG-HJKM-NPQ5', 'A0123-45678-9ABC-DEFG-HJKM-NPQ', 'A0123-45678-9ABC-DEFG-HJKM-NPQ44',
  'A0123-45678-9ABC-DEFG-HJKM-NPU4', 'D0123-45678-9ABC-DEFG-HJKM-NPQY'];
const tokens = TOKEN_ROWS.map(([typed, canon, key]) => {
  const c = parseToken(typed);
  expect('token canonical ' + typed, c, canon);
  expect('token key ' + typed, H(tokenKey(canon)), key);
  return { typed, canonical: canon, key };
});
for (const t of TOKEN_REJECTS) expect('token reject ' + t, parseToken(t), null);
const S32 = Buffer.from([...Array(32).keys()]);
expect('resume key', H(resumeKey(S32)), 'cefe0ff661ca6192ad1b4603a46bff9ea0a4e35ec2bad747d2acc175db333ae5');

// ---- primitives (§10.6)
const x25519 = [
  // RFC 7748 §5.2, first vector
  { scalar: 'a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4', u: 'e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c', out: 'c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552' },
];
expect('RFC 7748 5.2 #1', H(dh(hx(x25519[0].scalar), hx(x25519[0].u))), x25519[0].out);
// RFC 7748 §6.1 keys (public keys from scalar * 9, shared secret both ways)
const alice = hx('77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a');
const bob = hx('5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb');
const base9 = Buffer.alloc(32); base9[0] = 9;
for (const [n, k] of [['alice', alice], ['bob', bob]]) x25519.push({ scalar: H(k), u: H(base9), out: H(pub(k)) });
x25519.push({ scalar: H(alice), u: H(pub(bob)), out: H(dh(alice, pub(bob))) });
x25519.push({ scalar: H(bob), u: H(pub(alice)), out: H(dh(bob, pub(alice))) });
expect('RFC 7748 6.1 alice pub', x25519[1].out, '8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a');
expect('RFC 7748 6.1 bob pub', x25519[2].out, 'de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f');
expect('RFC 7748 6.1 shared both ways', x25519[3].out, x25519[4].out);

const hmacs = [
  { key: '0b'.repeat(20), data: H(Buffer.from('Hi There')), out: 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7' },
  { key: H(Buffer.from('Jefe')), data: H(Buffer.from('what do ya want for nothing?')), out: '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843' },
  { key: 'aa'.repeat(131), data: H(Buffer.from('Test Using Larger Than Block-Size Key - Hash Key First')), out: '' },
];
for (const v of hmacs) { const o = H(hmac(hx(v.key), hx(v.data))); if (v.out) expect('RFC 4231 ' + v.key.slice(0, 8), o, v.out); v.out = o; }
const shas = [Buffer.alloc(0), Buffer.from('abc'), Buffer.alloc(1000, 0x61)].map((d) => ({ data: H(d), out: H(sha256(d)) }));
expect('sha256 empty', shas[0].out, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
expect('sha256 abc', shas[1].out, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

const gcm = [];
const gcmCase = (key, iv, ad, pt) => {
  const c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(ad);
  const ct = Buffer.concat([c.update(pt), c.final(), c.getAuthTag()]);
  gcm.push({ key: H(key), iv: H(iv), ad: H(ad), pt: H(pt), ct: H(ct) });
  return H(ct);
};
expect('GCM spec TC13', gcmCase(Buffer.alloc(32), Buffer.alloc(12), Buffer.alloc(0), Buffer.alloc(0)), '530f8afbc74536b9a963b4f1c4cb738b');
expect('GCM spec TC14', gcmCase(Buffer.alloc(32), Buffer.alloc(12), Buffer.alloc(0), Buffer.alloc(16)), 'cea7403d4d606b6e074ec5d3baf39d18d0d1c8a799996bf0265b98b5d48ab919');
const det = (n, seed) => { const b = Buffer.alloc(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; b[i] = x >>> 24; } return b; };
gcmCase(det(32, 1), Buffer.concat([Buffer.alloc(4), hx('0000000100000002')]), det(13, 2), Buffer.alloc(0)); // empty pt, with ad
gcmCase(det(32, 3), Buffer.concat([Buffer.alloc(4), hx('ffffffffffffffff')]), det(20, 4), det(100, 5));  // odd lengths
gcmCase(det(32, 6), Buffer.concat([Buffer.alloc(4), hx('0000000000000007')]), Buffer.alloc(0), det(1000, 7)); // several blocks, odd length

// ---- the published Noise vector (cacophony)
const V = {
  prologue: '4a6f686e2047616c74', psk: '54686973206973206d7920417573747269616e20706572737065637469766521',
  init_e: '893e28b9dc6ca8d611ab664754b8ceb7bac5117349a4439a6b0569da977c464a', resp_e: 'bbdb4cdbd309f1a1f2e1456967fe288cadd6f712d65dc7b7793d5e63da6b375b',
  handshake_hash: '9f3b1f9afd7767767b5b9d1069844a6154fdbdcc36dfb3e31c0fffc5c973d530',
  messages: [
    ['4c756477696720766f6e204d69736573', 'ca35def5ae56cec33dc2036731ab14896bc4c75dbb07a61f879f8e3afa4c79447c37a89fc17813788d30df2d59501d6066f5f8aecc3406bbd9829f2d24a531b1'],
    ['4d757272617920526f746862617264', '95ebc60d2b1fa672c1f46a8aa265ef51bfe38e7ccb39ec5be34069f1448088432f29d79368ef9de4e1ae7a362fb05bf0ad668e026bf5714554497b3a720461'],
    ['462e20412e20486179656b', '7c01e898a6201f36aecee532e29cd0b7f8ffa29d3366ad0dce39a6'],
    ['4361726c204d656e676572', 'a9ff535aace3db6a1da1a7fb00fe2de2622bb373abad9fb42c00e0'],
    ['4a65616e2d426170746973746520536179', '6cfc49a3e65472edc2d0152abe5ce950170a8a47c959f30bd48b5f0aacf29adbfd'],
    ['457567656e2042f6686d20766f6e2042617765726b', '9bc86e6d974ed21ba04604a94aa68de21677eb409ead070c0cd569b069ee19ba142aa4c1a9'],
  ].map(([payload, ciphertext]) => ({ payload, ciphertext })),
};

// ---- own transcripts (§10.3) in this protocol's framing: message 1 = header || e || tag (64), message 2 = e || tag (48)
const header = (keyType, kind, sid) => Buffer.concat([Buffer.from('LHL1'), Buffer.from([1, keyType, kind, 0]), sid]);
function transcript(name, hdr, psk, ie, re, tabMsgs, rxMsgs) {
  const s1 = new Sym(hdr); s1.mixKeyAndHash(psk); const E = pub(ie); s1.mixHash(E); s1.mixKey(E);
  const m1 = Buffer.concat([hdr, E, s1.encryptAndHash(Buffer.alloc(0))]);
  const s2 = new Sym(m1.subarray(0, 16)); s2.mixKeyAndHash(psk); const rE = m1.subarray(16, 48); s2.mixHash(rE); s2.mixKey(rE);
  s2.decryptAndHash(m1.subarray(48));
  const R = pub(re); s2.mixHash(R); s2.mixKey(R); s2.mixKey(dh(re, rE));
  const m2 = Buffer.concat([R, s2.encryptAndHash(Buffer.alloc(0))]);
  const [a1, a2] = s2.split();
  s1.mixHash(m2.subarray(0, 32)); s1.mixKey(m2.subarray(0, 32)); s1.mixKey(dh(ie, m2.subarray(0, 32))); s1.decryptAndHash(m2.subarray(32));
  const [k1, k2] = s1.split();
  expect(name + ' keys agree', H(Buffer.concat([k1, k2])), H(Buffer.concat([a1, a2])));
  expect(name + ' h agrees', H(s1.h), H(s2.h));
  const E0 = Buffer.alloc(0);
  const tab = tabMsgs.map((p, n) => ({ n, pt: H(p), ct: H(seal(k1, n, E0, p)) }));
  const rx = rxMsgs.map((p, n) => ({ n, pt: H(p), ct: H(seal(k2, n, E0, p)) }));
  for (const m of tab) expect(name + ' open tab ' + m.n, H(open(k1, m.n, E0, hx(m.ct))), m.pt);
  return { name, header: H(hdr), psk: H(psk), tab_e: H(ie), receiver_e: H(re), msg1: H(m1), msg2: H(m2), handshake_hash: H(s1.h),
    key_tab_to_receiver: H(k1), key_receiver_to_tab: H(k2), tab_to_receiver: tab, receiver_to_tab: rx };
}
const J = (type, o) => Buffer.concat([Buffer.from([type]), Buffer.from(JSON.stringify(o), 'utf8')]);
const fileId = det(16, 9);
const offset8 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const tabMsgs = [J(0x01, { build: 'm16-test', end_in: null }), Buffer.from([0x03]), Buffer.concat([Buffer.from([0x12]), fileId, offset8(2 ** 32 + 5), Buffer.from('t,v\n1,2\n')])];
const rxMsgs1 = [J(0x02, { session: '0102030405060708', run: '1112131415161718', s: H(S32), kind: 'A', expires_in: null, window: 2097152 }), Buffer.from([0x04]), Buffer.concat([Buffer.from([0x13]), fileId, offset8(8)])];
const rxMsgs2 = [J(0x02, { session: '0102030405060708', run: '1112131415161718', kind: 'A', expires_in: 3600000, window: 2097152 }), Buffer.from([0x04]), Buffer.concat([Buffer.from([0x13]), fileId, offset8(8)])];
const tIE = det(32, 11), tRE = det(32, 12);
const transcripts = [
  transcript('key type 1, token kind A (row 1)', header(1, 0x41, Buffer.alloc(8)), tokenKey(TOKEN_ROWS[0][1]), tIE, tRE, tabMsgs, rxMsgs1),
  transcript('key type 2, resume, S = 00..1f', header(2, 0, hx('0102030405060708')), resumeKey(S32), tIE, tRE, tabMsgs, rxMsgs2),
];

// ---- negatives (§10.4) and low-order points
const t0 = transcripts[0];
const setByte = (h, i, v) => { const b = hx(h); b[i] = v; return H(b); };
const flip = (h, i) => { const b = hx(h); b[i] ^= 1; return H(b); };
const negatives = {
  // message 1 as the receiver gets it, with the psk it tries: each must be rejected
  msg1: [
    { why: 'wrong key (token row 3)', msg1: t0.msg1, psk: H(tokenKey(TOKEN_ROWS[2][1])) },
    { why: 'header kind A changed to B', msg1: setByte(t0.msg1, 6, 0x42), psk: t0.psk },
    { why: 'header byte 7 non-zero', msg1: flip(t0.msg1, 7), psk: t0.psk },
    { why: 'one bit flipped in e', msg1: flip(t0.msg1, 20), psk: t0.psk },
    { why: 'one bit flipped in the tag', msg1: flip(t0.msg1, 63), psk: t0.psk },
    { why: 'too short (63 bytes)', msg1: t0.msg1.slice(0, 126), psk: t0.psk },
    { why: 'too long (65 bytes, non-empty payload)', msg1: t0.msg1 + '00', psk: t0.psk },
  ],
  // message 2 as the tab gets it after the transcript's message 1
  msg2: [{ why: 'one bit flipped in the tag', msg2: flip(t0.msg2, 47) }, { why: 'one bit flipped in e', msg2: flip(t0.msg2, 3) }],
};
// low-order points (and their top-bit-set forms): X25519 with any scalar must be refused (all-zero result)
const LOW = ['0000000000000000000000000000000000000000000000000000000000000000', '0100000000000000000000000000000000000000000000000000000000000000',
  'e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800', '5f9c95bca3508c24b1d0b1559c83ef5b04445cc4581c8e86d8224eddd09f1157',
  'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f', 'edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  'eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f'];
const lowOrder = [...LOW, ...LOW.map((h) => { const b = hx(h); b[31] |= 0x80; return H(b); })];
for (const u of lowOrder) { let threw = false; try { dh(tRE, hx(u)); } catch { threw = true; } expect('low-order refused ' + u.slice(0, 8), String(threw), 'true'); }
// a message 1 that carries a low-order e and a valid tag (the psk is right): the receiver must refuse it at ee
const lowMsg1 = lowOrder.slice(0, 3).map((u) => {
  const hdr = hx(t0.header); const s = new Sym(hdr); s.mixKeyAndHash(hx(t0.psk)); s.mixHash(hx(u)); s.mixKey(hx(u));
  return H(Buffer.concat([hdr, hx(u), s.encryptAndHash(Buffer.alloc(0))]));
});
// top bit of a public key is ignored
const ieP = pub(tIE); const ieTop = Buffer.from(ieP); ieTop[31] |= 0x80;
expect('top bit ignored', H(dh(tRE, ieTop)), H(dh(tRE, ieP)));
const topBit = { scalar: H(tRE), u: H(ieTop), out: H(dh(tRE, ieP)) };

const out = { about: 'Generated by gen-vectors.mjs from ref.mjs; protocol.md §10 items 1, 2, 3, 4 (handshake part) and 6.',
  tokens, token_rejects: TOKEN_REJECTS, resume: { s: H(S32), key: H(resumeKey(S32)) },
  x25519, x25519_top_bit: topBit, x25519_low_order: lowOrder, hmac_sha256: hmacs, sha256: shas, aes256gcm: gcm,
  noise_published: V, transcripts, negatives, low_order_msg1: lowMsg1 };
if (bad) { console.error(bad + ' mismatches: vectors.json not written'); process.exit(1); }
fs.writeFileSync(path.join(HERE, 'vectors.json'), JSON.stringify(out, null, 1) + '\n');
console.log('vectors.json written: ' + tokens.length + ' token rows, ' + transcripts.length + ' transcripts, ' + lowOrder.length + ' low-order points');
