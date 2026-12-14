"""Checks loghub_crypto.py against ../vectors.json (written by ../gen-vectors.mjs from ref.mjs).
Run: python check.py [cryptography|pure|both]   (default both). Exit code 1 on any failure."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import loghub_crypto as L  # noqa: E402

V = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "vectors.json"), encoding="utf-8"))
hx = bytes.fromhex


def run(be):
    fails, count = [], 0

    def ck(name, got, want):
        nonlocal count
        count += 1
        if got != want:
            fails.append(f"{name}: got {got!r} want {want!r}")

    def rejected(name, fn):
        nonlocal count
        count += 1
        try:
            fn()
            fails.append(name + ": accepted")
        except L.Rejected:
            pass

    for t in V["tokens"]:
        c = L.parse_token(t["typed"])
        ck("token " + t["typed"], c, t["canonical"])
        ck("token key " + t["typed"], L.token_key(c).hex() if c else None, t["key"])
    for t in V["token_rejects"]:
        ck("token reject " + t, L.parse_token(t), None)
    ck("resume key", L.resume_key(hx(V["resume"]["s"])).hex(), V["resume"]["key"])
    for v in V["sha256"]:
        ck("sha256", L.sha256(hx(v["data"])).hex(), v["out"])
    for v in V["hmac_sha256"]:
        ck("hmac", L.hmac256(hx(v["key"]), hx(v["data"])).hex(), v["out"])
    for v in V["x25519"]:
        ck("x25519", be.x25519(hx(v["scalar"]), hx(v["u"])).hex(), v["out"])
    tb = V["x25519_top_bit"]
    ck("x25519 top bit ignored", be.x25519(hx(tb["scalar"]), hx(tb["u"])).hex(), tb["out"])
    for u in V["x25519_low_order"]:
        rejected("low-order " + u[:8], lambda: be.x25519(hx(tb["scalar"]), hx(u)))
    for v in V["aes256gcm"]:
        g = be.aead(hx(v["key"]))
        ck("gcm seal %d B" % (len(v["pt"]) // 2), g.encrypt(hx(v["iv"]), hx(v["pt"]), hx(v["ad"])).hex(), v["ct"])
        ck("gcm open", g.decrypt(hx(v["iv"]), hx(v["ct"]), hx(v["ad"])).hex(), v["pt"])
        bad = bytearray(hx(v["ct"]))
        bad[-1] ^= 1
        rejected("gcm flipped tag", lambda: g.decrypt(hx(v["iv"]), bytes(bad), hx(v["ad"])))

    # the published Noise vector: the prologue is not a 16-byte header here, so drive Sym directly
    P = V["noise_published"]
    m = P["messages"]
    a = L.Sym(be, hx(P["prologue"]))
    a.mix_key_and_hash(hx(P["psk"]))
    ie = be.public(hx(P["init_e"]))
    a.mix_hash(ie)
    a.mix_key(ie)
    m1 = ie + a.encrypt_and_hash(hx(m[0]["payload"]))
    ck("noise msg1", m1.hex(), m[0]["ciphertext"])
    b = L.Sym(be, hx(P["prologue"]))
    b.mix_key_and_hash(hx(P["psk"]))
    b.mix_hash(m1[:32])
    b.mix_key(m1[:32])
    ck("noise msg1 opens", b.decrypt_and_hash(m1[32:]).hex(), m[0]["payload"])
    m2, rk1, rk2 = L.receiver_message2(be, b, m1[:32], hx(P["resp_e"]), hx(m[1]["payload"]))
    ck("noise msg2", m2.hex(), m[1]["ciphertext"])
    a.mix_hash(m2[:32])
    a.mix_key(m2[:32])
    a.mix_key(be.x25519(hx(P["init_e"]), m2[:32]))
    ck("noise msg2 opens", a.decrypt_and_hash(m2[32:]).hex(), m[1]["payload"])
    ck("noise handshake hash", a.h.hex(), P["handshake_hash"])
    k1, k2 = a.split()
    ck("noise keys agree", (k1, k2), (rk1, rk2))
    for i, (k, n) in enumerate([(k1, 0), (k2, 0), (k1, 1), (k2, 1)]):
        ck("noise transport %d" % (i + 1), be.aead(k).encrypt(L.nonce(n), hx(m[2 + i]["payload"]), b"").hex(), m[2 + i]["ciphertext"])

    # own transcripts: full handshake both sides plus three sealed messages each way, sealed and opened
    for t in V["transcripts"]:
        nm = t["name"]
        s1, msg1 = L.tab_message1(be, hx(t["header"]), hx(t["psk"]), hx(t["tab_e"]))
        ck(nm + " msg1", msg1.hex(), t["msg1"])
        s2, re = L.receiver_read1(be, msg1, hx(t["psk"]))
        msg2, r1, r2 = L.receiver_message2(be, s2, re, hx(t["receiver_e"]))
        ck(nm + " msg2", msg2.hex(), t["msg2"])
        k1, k2 = L.tab_read2(be, s1, hx(t["tab_e"]), msg2)
        ck(nm + " hash", s1.h.hex(), t["handshake_hash"])
        ck(nm + " key tab->rx", k1.hex(), t["key_tab_to_receiver"])
        ck(nm + " key rx->tab", k2.hex(), t["key_receiver_to_tab"])
        ck(nm + " keys agree", (r1, r2), (k1, k2))
        for key, msgs in ((k1, t["tab_to_receiver"]), (k2, t["receiver_to_tab"])):
            g = be.aead(key)
            for mm in msgs:
                ck(nm + " seal n=%d" % mm["n"], g.encrypt(L.nonce(mm["n"]), hx(mm["pt"]), b"").hex(), mm["ct"])
                ck(nm + " open n=%d" % mm["n"], g.decrypt(L.nonce(mm["n"]), hx(mm["ct"]), b"").hex(), mm["pt"])
            rejected(nm + " replay at n+1", lambda: g.decrypt(L.nonce(1), hx(msgs[0]["ct"]), b""))
    t0 = V["transcripts"][0]
    for neg in V["negatives"]["msg1"]:
        rejected("msg1 " + neg["why"], lambda: L.receiver_read1(be, hx(neg["msg1"]), hx(neg["psk"])))
    for neg in V["negatives"]["msg2"]:
        def tab_side():
            s, _ = L.tab_message1(be, hx(t0["header"]), hx(t0["psk"]), hx(t0["tab_e"]))
            L.tab_read2(be, s, hx(t0["tab_e"]), hx(neg["msg2"]))
        rejected("msg2 " + neg["why"], tab_side)
    for lm in V["low_order_msg1"]:
        def rx_side():
            s, re = L.receiver_read1(be, hx(lm), hx(t0["psk"]))  # tag is valid: passes
            L.receiver_message2(be, s, re, hx(t0["receiver_e"]))  # must refuse at ee
        rejected("msg1 with low-order e " + lm[32:40], rx_side)
    return count, fails


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "both"
    names = ["cryptography", "pure"] if which == "both" else [which]
    bad = 0
    for n in names:
        be = L.backend(n)
        count, fails = run(be)
        print(f"{be.name}: {count - len(fails)}/{count} checks pass")
        for f in fails:
            print("  FAIL " + f)
        bad += len(fails)
    sys.exit(1 if bad else 0)
