"""The link protocol's crypto (docs/log-hub/protocol.md §2, §4, §5) for the Python receiver, measurement copy (M16).

Two backends with one interface:
  - "cryptography": X25519 and AES-256-GCM from the `cryptography` package (OpenSSL).
  - "pure": X25519 per RFC 7748 and AES-256-GCM (FIPS 197 + SP 800-38D) in plain Python, standard library only.
SHA-256 and HMAC come from hashlib/hmac in both. Python 3.11 or later.
"""
from __future__ import annotations

import hashlib
import hmac as _hmac

NAME = b"Noise_NNpsk0_25519_AESGCM_SHA256"  # exactly 32 bytes
ALPHA = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


class Rejected(Exception):
    """Any failed check: wrong key, bad tag, low-order point, bad length. Never named further (§10.4)."""


def sha256(*parts: bytes) -> bytes:
    h = hashlib.sha256()
    for p in parts:
        h.update(p)
    return h.digest()


def hmac256(key: bytes, *parts: bytes) -> bytes:
    m = _hmac.new(key, digestmod=hashlib.sha256)
    for p in parts:
        m.update(p)
    return m.digest()


def hkdf(ck: bytes, ikm: bytes, n: int):
    t = hmac256(ck, ikm)
    o1 = hmac256(t, b"\x01")
    o2 = hmac256(t, o1, b"\x02")
    if n == 2:
        return o1, o2
    return o1, o2, hmac256(t, o2, b"\x03")


def nonce(n: int) -> bytes:
    return b"\x00\x00\x00\x00" + n.to_bytes(8, "big")


# ---------------------------------------------------------------- tokens (§2)

def check_char(body: str) -> str:
    factor, total = 2, 0
    for c in reversed(body):
        a = factor * ALPHA.index(c)
        factor = 1 if factor == 2 else 2
        total += a // 32 + a % 32
    return ALPHA[(32 - total % 32) % 32]


def parse_token(typed: str) -> str | None:
    s = "".join(typed.upper().split()).replace("-", "").replace("O", "0").replace("I", "1").replace("L", "1")
    if len(s) != 26 or any(c not in ALPHA for c in s) or s[0] not in "ABC" or check_char(s[:25]) != s[25]:
        return None
    return s[:25]


def token_key(canonical: str) -> bytes:
    return sha256(b"loghub-link/1 psk token\x00", canonical.encode("ascii"))


def resume_key(s: bytes) -> bytes:
    return sha256(b"loghub-link/1 psk resume\x00", s)


# ---------------------------------------------------------------- pure X25519 (RFC 7748 §5)

_P = 2**255 - 19
_A24 = 121665


def _x25519_pure(k: bytes, u: bytes) -> bytes:
    if len(k) != 32 or len(u) != 32:
        raise Rejected("length")
    kn = int.from_bytes(k, "little")
    kn &= ~7
    kn &= ~(128 << 8 * 31)
    kn |= 64 << 8 * 31
    x1 = (int.from_bytes(u, "little") & ((1 << 255) - 1)) % _P  # top bit masked; non-canonical u reduced
    x2, z2, x3, z3, swap = 1, 0, x1, 1, 0
    p = _P
    for t in range(254, -1, -1):
        kt = (kn >> t) & 1
        swap ^= kt
        if swap:
            x2, x3, z2, z3 = x3, x2, z3, z2
        swap = kt
        a = x2 + z2
        aa = a * a % p
        b = x2 - z2
        bb = b * b % p
        e = aa - bb
        c = x3 + z3
        d = x3 - z3
        da = d * a % p
        cb = c * b % p
        x3 = (da + cb) ** 2 % p
        z3 = x1 * (da - cb) ** 2 % p
        x2 = aa * bb % p
        z2 = e * (aa + _A24 * e) % p
    if swap:
        x2, z2 = x3, z3
    return (x2 * pow(z2, p - 2, p) % p).to_bytes(32, "little")


# ---------------------------------------------------------------- pure AES-256 (T-tables) and GCM

def _xt(a):
    a <<= 1
    return a ^ 0x11B if a & 0x100 else a


def _build_tables():
    sbox = [0] * 256
    p = q = 1
    while True:  # standard generation: p walks the multiplicative group, q its inverse
        p = p ^ ((p << 1) & 0xFF) ^ (0x1B if p & 0x80 else 0)
        q ^= q << 1
        q ^= q << 2
        q ^= q << 4
        q &= 0xFF
        if q & 0x80:
            q ^= 0x09
        x = q ^ ((q << 1 | q >> 7) & 0xFF) ^ ((q << 2 | q >> 6) & 0xFF) ^ ((q << 3 | q >> 5) & 0xFF) ^ ((q << 4 | q >> 4) & 0xFF)
        sbox[p] = x ^ 0x63
        if p == 1:
            break
    sbox[0] = 0x63
    te0, te1, te2, te3 = [], [], [], []
    for x in range(256):
        s = sbox[x]
        s2 = _xt(s)
        s3 = s2 ^ s
        w = (s2 << 24) | (s << 16) | (s << 8) | s3
        te0.append(w)
        te1.append(((w >> 8) | (w << 24)) & 0xFFFFFFFF)
        te2.append(((w >> 16) | (w << 16)) & 0xFFFFFFFF)
        te3.append(((w >> 24) | (w << 8)) & 0xFFFFFFFF)
    return sbox, te0, te1, te2, te3


_SBOX, _TE0, _TE1, _TE2, _TE3 = _build_tables()


def _expand_key(key: bytes):
    sb = _SBOX
    w = [int.from_bytes(key[i:i + 4], "big") for i in range(0, 32, 4)]
    rcon = 1
    for i in range(8, 60):
        t = w[i - 1]
        if i % 8 == 0:
            t = ((t << 8) | (t >> 24)) & 0xFFFFFFFF
            t = (sb[t >> 24] << 24) | (sb[(t >> 16) & 255] << 16) | (sb[(t >> 8) & 255] << 8) | sb[t & 255]
            t ^= rcon << 24
            rcon = _xt(rcon)
        elif i % 8 == 4:
            t = (sb[t >> 24] << 24) | (sb[(t >> 16) & 255] << 16) | (sb[(t >> 8) & 255] << 8) | sb[t & 255]
        w.append(w[i - 8] ^ t)
    return w


def _aes_block(rk, b: int) -> int:
    """Encrypt one block given as a 128-bit big-endian int."""
    T0, T1, T2, T3, sb = _TE0, _TE1, _TE2, _TE3, _SBOX
    s0 = (b >> 96) ^ rk[0]
    s1 = ((b >> 64) & 0xFFFFFFFF) ^ rk[1]
    s2 = ((b >> 32) & 0xFFFFFFFF) ^ rk[2]
    s3 = (b & 0xFFFFFFFF) ^ rk[3]
    i = 4
    for _ in range(13):
        t0 = T0[s0 >> 24] ^ T1[(s1 >> 16) & 255] ^ T2[(s2 >> 8) & 255] ^ T3[s3 & 255] ^ rk[i]
        t1 = T0[s1 >> 24] ^ T1[(s2 >> 16) & 255] ^ T2[(s3 >> 8) & 255] ^ T3[s0 & 255] ^ rk[i + 1]
        t2 = T0[s2 >> 24] ^ T1[(s3 >> 16) & 255] ^ T2[(s0 >> 8) & 255] ^ T3[s1 & 255] ^ rk[i + 2]
        t3 = T0[s3 >> 24] ^ T1[(s0 >> 16) & 255] ^ T2[(s1 >> 8) & 255] ^ T3[s2 & 255] ^ rk[i + 3]
        s0, s1, s2, s3 = t0, t1, t2, t3
        i += 4
    r0 = ((sb[s0 >> 24] << 24) | (sb[(s1 >> 16) & 255] << 16) | (sb[(s2 >> 8) & 255] << 8) | sb[s3 & 255]) ^ rk[56]
    r1 = ((sb[s1 >> 24] << 24) | (sb[(s2 >> 16) & 255] << 16) | (sb[(s3 >> 8) & 255] << 8) | sb[s0 & 255]) ^ rk[57]
    r2 = ((sb[s2 >> 24] << 24) | (sb[(s3 >> 16) & 255] << 16) | (sb[(s0 >> 8) & 255] << 8) | sb[s1 & 255]) ^ rk[58]
    r3 = ((sb[s3 >> 24] << 24) | (sb[(s0 >> 16) & 255] << 16) | (sb[(s1 >> 8) & 255] << 8) | sb[s2 & 255]) ^ rk[59]
    return (r0 << 96) | (r1 << 64) | (r2 << 32) | r3


_R = 0xE1 << 120


class _PureGcm:
    """AES-256-GCM with a 96-bit nonce and 128-bit tag. GHASH by 16 tables of 256 multiples of H, made once per key."""

    def __init__(self, key: bytes):
        if len(key) != 32:
            raise Rejected("key length")
        self.rk = _expand_key(key)
        h = _aes_block(self.rk, 0)
        powers = []  # H * x^j, j = 0..127 (bit j counted from the most significant bit of the block)
        v = h
        for _ in range(128):
            powers.append(v)
            v = (v >> 1) ^ _R if v & 1 else v >> 1
        self.tables = []
        for i in range(16):
            t = [0] * 256
            for k in range(8):  # bit k of byte i (0x80 >> k) is x^(8i+k)
                bit, val = 0x80 >> k, powers[8 * i + k]
                for b in range(bit, 256, 2 * bit):
                    for c in range(b, b + bit):
                        t[c] ^= val
            self.tables.append(t)

    def _ghash(self, ad: bytes, ct: bytes) -> int:
        tb = self.tables
        t0, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12, t13, t14, t15 = tb
        y = 0
        for data in (ad, ct):
            n = len(data)
            if n % 16:
                data = data + bytes(16 - n % 16)
            for off in range(0, len(data), 16):
                x = y ^ int.from_bytes(data[off:off + 16], "big")
                y = (t0[x >> 120] ^ t1[(x >> 112) & 255] ^ t2[(x >> 104) & 255] ^ t3[(x >> 96) & 255]
                     ^ t4[(x >> 88) & 255] ^ t5[(x >> 80) & 255] ^ t6[(x >> 72) & 255] ^ t7[(x >> 64) & 255]
                     ^ t8[(x >> 56) & 255] ^ t9[(x >> 48) & 255] ^ t10[(x >> 40) & 255] ^ t11[(x >> 32) & 255]
                     ^ t12[(x >> 24) & 255] ^ t13[(x >> 16) & 255] ^ t14[(x >> 8) & 255] ^ t15[x & 255])
        x = y ^ ((len(ad) * 8) << 64 | len(ct) * 8)
        return (t0[x >> 120] ^ t1[(x >> 112) & 255] ^ t2[(x >> 104) & 255] ^ t3[(x >> 96) & 255]
                ^ t4[(x >> 88) & 255] ^ t5[(x >> 80) & 255] ^ t6[(x >> 72) & 255] ^ t7[(x >> 64) & 255]
                ^ t8[(x >> 56) & 255] ^ t9[(x >> 48) & 255] ^ t10[(x >> 40) & 255] ^ t11[(x >> 32) & 255]
                ^ t12[(x >> 24) & 255] ^ t13[(x >> 16) & 255] ^ t14[(x >> 8) & 255] ^ t15[x & 255])

    def _ctr(self, iv: bytes, data: bytes) -> bytes:
        n = len(data)
        if not n:
            return b""
        rk = self.rk
        base = int.from_bytes(iv, "big") << 32
        blocks = (n + 15) // 16
        ks = b"".join(_aes_block(rk, base | ((2 + i) & 0xFFFFFFFF)).to_bytes(16, "big") for i in range(blocks))
        return (int.from_bytes(data, "big") ^ int.from_bytes(ks[:n], "big")).to_bytes(n, "big")

    def encrypt(self, iv: bytes, pt: bytes, ad: bytes) -> bytes:
        ct = self._ctr(iv, pt)
        tag = self._ghash(ad, ct) ^ _aes_block(self.rk, int.from_bytes(iv, "big") << 32 | 1)
        return ct + tag.to_bytes(16, "big")

    def decrypt(self, iv: bytes, data: bytes, ad: bytes) -> bytes:
        if len(data) < 16:
            raise Rejected("short")
        ct, tag = data[:-16], data[-16:]
        want = self._ghash(ad, ct) ^ _aes_block(self.rk, int.from_bytes(iv, "big") << 32 | 1)
        if not _hmac.compare_digest(want.to_bytes(16, "big"), tag):
            raise Rejected("tag")
        return self._ctr(iv, ct)


# ---------------------------------------------------------------- backends

class PureBackend:
    name = "pure"

    @staticmethod
    def x25519(k: bytes, u: bytes) -> bytes:
        out = _x25519_pure(k, u)
        if not any(out):
            raise Rejected("all-zero X25519 result")
        return out

    @staticmethod
    def public(k: bytes) -> bytes:
        return _x25519_pure(k, b"\x09" + bytes(31))

    aead = _PureGcm


class CryptographyBackend:
    name = "cryptography"

    def __init__(self):
        from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        from cryptography.hazmat.primitives import serialization
        from cryptography.exceptions import InvalidTag
        self._priv, self._pub, self._gcm, self._tag = X25519PrivateKey, X25519PublicKey, AESGCM, InvalidTag
        self._raw = (serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        tagerr = InvalidTag

        class Aead:
            def __init__(self, key: bytes):
                self.g = AESGCM(key)

            def encrypt(self, iv, pt, ad):
                return self.g.encrypt(iv, pt, ad)

            def decrypt(self, iv, data, ad):
                try:
                    return self.g.decrypt(iv, data, ad)
                except tagerr:
                    raise Rejected("tag") from None
        self.aead = Aead

    def x25519(self, k: bytes, u: bytes) -> bytes:
        try:
            out = self._priv.from_private_bytes(k).exchange(self._pub.from_public_bytes(u))
        except ValueError:  # OpenSSL refuses the all-zero result of a low-order point
            raise Rejected("X25519 failed") from None
        if not any(out):
            raise Rejected("all-zero X25519 result")
        return out

    def public(self, k: bytes) -> bytes:
        return self._priv.from_private_bytes(k).public_key().public_bytes(*self._raw)


def backend(name: str = "auto"):
    if name in ("auto", "cryptography"):
        try:
            return CryptographyBackend()
        except ImportError:
            if name == "cryptography":
                raise
    return PureBackend()


# ---------------------------------------------------------------- Noise_NNpsk0 (§4)

class Sym:
    def __init__(self, be, prologue: bytes):
        self.be, self.h, self.ck, self.k, self.aead, self.n = be, NAME, NAME, None, None, 0
        self.mix_hash(prologue)

    def mix_hash(self, d: bytes):
        self.h = sha256(self.h, d)

    def _set_k(self, k):
        self.k, self.aead, self.n = k, self.be.aead(k), 0

    def mix_key(self, ikm: bytes):
        self.ck, k = hkdf(self.ck, ikm, 2)
        self._set_k(k)

    def mix_key_and_hash(self, ikm: bytes):
        self.ck, th, k = hkdf(self.ck, ikm, 3)
        self.mix_hash(th)
        self._set_k(k)

    def encrypt_and_hash(self, pt: bytes) -> bytes:
        ct = self.aead.encrypt(nonce(self.n), pt, self.h)
        self.n += 1
        self.mix_hash(ct)
        return ct

    def decrypt_and_hash(self, ct: bytes) -> bytes:
        pt = self.aead.decrypt(nonce(self.n), ct, self.h)
        self.n += 1
        self.mix_hash(ct)
        return pt

    def split(self):
        return hkdf(self.ck, b"", 2)


def tab_message1(be, header: bytes, psk: bytes, e_priv: bytes, payload: bytes = b""):
    s = Sym(be, header)
    s.mix_key_and_hash(psk)
    e = be.public(e_priv)
    s.mix_hash(e)
    s.mix_key(e)
    return s, header + e + s.encrypt_and_hash(payload)


def receiver_read1(be, msg1: bytes, psk: bytes):
    """Verifies message 1 under one candidate key before any X25519 (§4). The header checks of §3 come first in the
    receiver; here only the length is checked. Returns (state, tab's e)."""
    if len(msg1) != 64:
        raise Rejected("message 1 length")
    s = Sym(be, msg1[:16])
    s.mix_key_and_hash(psk)
    re = msg1[16:48]
    s.mix_hash(re)
    s.mix_key(re)
    s.decrypt_and_hash(msg1[48:])
    return s, re


def receiver_message2(be, s: Sym, re: bytes, e_priv: bytes, payload: bytes = b""):
    e = be.public(e_priv)
    s.mix_hash(e)
    s.mix_key(e)
    s.mix_key(be.x25519(e_priv, re))
    msg = e + s.encrypt_and_hash(payload)
    k1, k2 = s.split()
    return msg, k1, k2


def tab_read2(be, s: Sym, e_priv: bytes, msg2: bytes):
    if len(msg2) != 48:
        raise Rejected("message 2 length")
    re = msg2[:32]
    s.mix_hash(re)
    s.mix_key(re)
    s.mix_key(be.x25519(e_priv, re))
    s.decrypt_and_hash(msg2[32:])
    k1, k2 = s.split()
    return k1, k2
