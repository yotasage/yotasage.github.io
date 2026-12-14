//! The link protocol's crypto (docs/log-hub/protocol.md §2, §4, §5) in Rust with RustCrypto and x25519-dalek, for M16.
//! `cargo run --release -- check` runs ../vectors.json; `cargo run --release -- bench [seconds] [runs]` measures sealing
//! and opening 32 KiB messages.
use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit};
use hmac::{Hmac, Mac};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::time::Instant;
use x25519_dalek::{PublicKey, StaticSecret};

const NAME: &[u8; 32] = b"Noise_NNpsk0_25519_AESGCM_SHA256";
const ALPHA: &str = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

#[derive(Debug)]
struct Rejected;

fn sha256(parts: &[&[u8]]) -> [u8; 32] {
    let mut h = Sha256::new();
    for p in parts {
        h.update(p);
    }
    h.finalize().into()
}
fn hmac(key: &[u8], parts: &[&[u8]]) -> [u8; 32] {
    let mut m = <Hmac<Sha256> as KeyInit>::new_from_slice(key).unwrap();
    for p in parts {
        m.update(p);
    }
    m.finalize().into_bytes().into()
}
fn hkdf2(ck: &[u8], ikm: &[u8]) -> ([u8; 32], [u8; 32]) {
    let t = hmac(ck, &[ikm]);
    let o1 = hmac(&t, &[&[1]]);
    let o2 = hmac(&t, &[&o1, &[2]]);
    (o1, o2)
}
fn hkdf3(ck: &[u8], ikm: &[u8]) -> ([u8; 32], [u8; 32], [u8; 32]) {
    let t = hmac(ck, &[ikm]);
    let o1 = hmac(&t, &[&[1]]);
    let o2 = hmac(&t, &[&o1, &[2]]);
    let o3 = hmac(&t, &[&o2, &[3]]);
    (o1, o2, o3)
}
fn nonce(n: u64) -> aes_gcm::Nonce<aes_gcm::aead::consts::U12> {
    let mut b = [0u8; 12];
    b[4..].copy_from_slice(&n.to_be_bytes());
    b.into()
}
fn seal(c: &Aes256Gcm, n: u64, ad: &[u8], pt: &[u8]) -> Vec<u8> {
    c.encrypt(&nonce(n), Payload { msg: pt, aad: ad }).unwrap()
}
fn open(c: &Aes256Gcm, n: u64, ad: &[u8], ct: &[u8]) -> Result<Vec<u8>, Rejected> {
    c.decrypt(&nonce(n), Payload { msg: ct, aad: ad }).map_err(|_| Rejected)
}
fn aead(k: &[u8]) -> Aes256Gcm {
    Aes256Gcm::new_from_slice(k).unwrap()
}
fn arr32(b: &[u8]) -> Result<[u8; 32], Rejected> {
    b.try_into().map_err(|_| Rejected)
}
/// X25519; refuses a non-contributory (all-zero) result, as RFC 7748 §6.1 and protocol.md §4 ask.
fn x25519(k: &[u8], u: &[u8]) -> Result<[u8; 32], Rejected> {
    let s = StaticSecret::from(arr32(k)?).diffie_hellman(&PublicKey::from(arr32(u)?));
    if !s.was_contributory() {
        return Err(Rejected);
    }
    Ok(*s.as_bytes())
}
fn public(k: &[u8]) -> [u8; 32] {
    *PublicKey::from(&StaticSecret::from(arr32(k).unwrap())).as_bytes()
}

// ---- tokens (§2)
fn check_char(body: &str) -> char {
    let (mut factor, mut sum) = (2u32, 0u32);
    for c in body.chars().rev() {
        let a = factor * ALPHA.find(c).unwrap() as u32;
        factor = if factor == 2 { 1 } else { 2 };
        sum += a / 32 + a % 32;
    }
    ALPHA.as_bytes()[((32 - sum % 32) % 32) as usize] as char
}
fn parse_token(typed: &str) -> Option<String> {
    let s: String = typed
        .to_uppercase()
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| match c { 'O' => '0', 'I' | 'L' => '1', c => c })
        .collect();
    if s.len() != 26 || !s.chars().all(|c| ALPHA.contains(c)) || !"ABC".contains(&s[..1]) {
        return None;
    }
    if check_char(&s[..25]) != s.as_bytes()[25] as char {
        return None;
    }
    Some(s[..25].to_string())
}
fn token_key(canon: &str) -> [u8; 32] {
    sha256(&[b"loghub-link/1 psk token\0", canon.as_bytes()])
}
fn resume_key(s: &[u8]) -> [u8; 32] {
    sha256(&[b"loghub-link/1 psk resume\0", s])
}

// ---- Noise_NNpsk0 (§4)
struct Sym {
    h: [u8; 32],
    ck: [u8; 32],
    c: Option<Aes256Gcm>,
    n: u64,
}
impl Sym {
    fn new(prologue: &[u8]) -> Sym {
        let mut s = Sym { h: *NAME, ck: *NAME, c: None, n: 0 };
        s.mix_hash(prologue);
        s
    }
    fn mix_hash(&mut self, d: &[u8]) {
        self.h = sha256(&[&self.h, d]);
    }
    fn mix_key(&mut self, ikm: &[u8]) {
        let (ck, k) = hkdf2(&self.ck, ikm);
        self.ck = ck;
        self.c = Some(aead(&k));
        self.n = 0;
    }
    fn mix_key_and_hash(&mut self, ikm: &[u8]) {
        let (ck, th, k) = hkdf3(&self.ck, ikm);
        self.ck = ck;
        self.mix_hash(&th);
        self.c = Some(aead(&k));
        self.n = 0;
    }
    fn enc(&mut self, pt: &[u8]) -> Vec<u8> {
        let ct = seal(self.c.as_ref().unwrap(), self.n, &self.h, pt);
        self.n += 1;
        self.mix_hash(&ct);
        ct
    }
    fn dec(&mut self, ct: &[u8]) -> Result<Vec<u8>, Rejected> {
        let pt = open(self.c.as_ref().unwrap(), self.n, &self.h, ct)?;
        self.n += 1;
        self.mix_hash(ct);
        Ok(pt)
    }
    fn split(&self) -> ([u8; 32], [u8; 32]) {
        hkdf2(&self.ck, &[])
    }
}
fn tab_message1(header: &[u8], psk: &[u8], e_priv: &[u8]) -> (Sym, Vec<u8>) {
    let mut s = Sym::new(header);
    s.mix_key_and_hash(psk);
    let e = public(e_priv);
    s.mix_hash(&e);
    s.mix_key(&e);
    let mut m = header.to_vec();
    m.extend_from_slice(&e);
    m.extend(s.enc(&[]));
    (s, m)
}
/// Verifies message 1 under one candidate key before any X25519.
fn receiver_read1(msg1: &[u8], psk: &[u8]) -> Result<(Sym, [u8; 32]), Rejected> {
    if msg1.len() != 64 {
        return Err(Rejected);
    }
    let mut s = Sym::new(&msg1[..16]);
    s.mix_key_and_hash(psk);
    let re = arr32(&msg1[16..48])?;
    s.mix_hash(&re);
    s.mix_key(&re);
    s.dec(&msg1[48..])?;
    Ok((s, re))
}
fn receiver_message2(s: &mut Sym, re: &[u8], e_priv: &[u8], payload: &[u8]) -> Result<(Vec<u8>, [u8; 32], [u8; 32]), Rejected> {
    let e = public(e_priv);
    s.mix_hash(&e);
    s.mix_key(&e);
    s.mix_key(&x25519(e_priv, re)?);
    let mut m = e.to_vec();
    m.extend(s.enc(payload));
    let (k1, k2) = s.split();
    Ok((m, k1, k2))
}
fn tab_read2(s: &mut Sym, e_priv: &[u8], msg2: &[u8]) -> Result<([u8; 32], [u8; 32]), Rejected> {
    if msg2.len() != 48 {
        return Err(Rejected);
    }
    let re = &msg2[..32];
    s.mix_hash(re);
    s.mix_key(re);
    s.mix_key(&x25519(e_priv, re)?);
    s.dec(&msg2[32..])?;
    Ok(s.split())
}

// ---- checks
struct Ck {
    count: usize,
    fails: Vec<String>,
}
impl Ck {
    fn eq(&mut self, name: &str, got: &str, want: &str) {
        self.count += 1;
        if got != want {
            self.fails.push(format!("{name}: got {got} want {want}"));
        }
    }
    fn rejected<T>(&mut self, name: &str, r: Result<T, Rejected>) {
        self.count += 1;
        if r.is_ok() {
            self.fails.push(format!("{name}: accepted"));
        }
    }
}
fn h(v: &Value) -> Vec<u8> {
    hex::decode(v.as_str().unwrap()).unwrap()
}
fn s(v: &Value) -> &str {
    v.as_str().unwrap()
}
fn x(b: &[u8]) -> String {
    hex::encode(b)
}

fn check() -> bool {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../vectors.json");
    let v: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let mut c = Ck { count: 0, fails: vec![] };
    for t in v["tokens"].as_array().unwrap() {
        let canon = parse_token(s(&t["typed"]));
        c.eq(&format!("token {}", s(&t["typed"])), canon.as_deref().unwrap_or("None"), s(&t["canonical"]));
        c.eq("token key", &canon.map(|k| x(&token_key(&k))).unwrap_or_default(), s(&t["key"]));
    }
    for t in v["token_rejects"].as_array().unwrap() {
        c.eq(&format!("token reject {}", s(t)), &format!("{:?}", parse_token(s(t))), "None");
    }
    c.eq("resume key", &x(&resume_key(&h(&v["resume"]["s"]))), s(&v["resume"]["key"]));
    for t in v["sha256"].as_array().unwrap() {
        c.eq("sha256", &x(&sha256(&[&h(&t["data"])])), s(&t["out"]));
    }
    for t in v["hmac_sha256"].as_array().unwrap() {
        c.eq("hmac", &x(&hmac(&h(&t["key"]), &[&h(&t["data"])])), s(&t["out"]));
    }
    for t in v["x25519"].as_array().unwrap() {
        c.eq("x25519", &x(&x25519(&h(&t["scalar"]), &h(&t["u"])).unwrap()), s(&t["out"]));
    }
    let tb = &v["x25519_top_bit"];
    c.eq("x25519 top bit ignored", &x(&x25519(&h(&tb["scalar"]), &h(&tb["u"])).unwrap()), s(&tb["out"]));
    for u in v["x25519_low_order"].as_array().unwrap() {
        c.rejected(&format!("low-order {}", &s(u)[..8]), x25519(&h(&tb["scalar"]), &h(u)));
    }
    for t in v["aes256gcm"].as_array().unwrap() {
        let g = aead(&h(&t["key"]));
        let iv: [u8; 12] = h(&t["iv"]).try_into().unwrap();
        let n = u64::from_be_bytes(iv[4..].try_into().unwrap());
        assert_eq!(&iv[..4], &[0, 0, 0, 0]);
        c.eq("gcm seal", &x(&seal(&g, n, &h(&t["ad"]), &h(&t["pt"]))), s(&t["ct"]));
        c.eq("gcm open", &x(&open(&g, n, &h(&t["ad"]), &h(&t["ct"])).unwrap()), s(&t["pt"]));
        let mut bad = h(&t["ct"]);
        *bad.last_mut().unwrap() ^= 1;
        c.rejected("gcm flipped tag", open(&g, n, &h(&t["ad"]), &bad));
    }
    // published Noise vector
    let p = &v["noise_published"];
    let m = p["messages"].as_array().unwrap();
    let mut a = Sym::new(&h(&p["prologue"]));
    a.mix_key_and_hash(&h(&p["psk"]));
    let ie = public(&h(&p["init_e"]));
    a.mix_hash(&ie);
    a.mix_key(&ie);
    let mut m1 = ie.to_vec();
    m1.extend(a.enc(&h(&m[0]["payload"])));
    c.eq("noise msg1", &x(&m1), s(&m[0]["ciphertext"]));
    let mut b = Sym::new(&h(&p["prologue"]));
    b.mix_key_and_hash(&h(&p["psk"]));
    b.mix_hash(&m1[..32]);
    b.mix_key(&m1[..32]);
    c.eq("noise msg1 opens", &x(&b.dec(&m1[32..]).unwrap()), s(&m[0]["payload"]));
    let (m2, rk1, rk2) = receiver_message2(&mut b, &m1[..32], &h(&p["resp_e"]), &h(&m[1]["payload"])).unwrap();
    c.eq("noise msg2", &x(&m2), s(&m[1]["ciphertext"]));
    a.mix_hash(&m2[..32]);
    a.mix_key(&m2[..32]);
    a.mix_key(&x25519(&h(&p["init_e"]), &m2[..32]).unwrap());
    c.eq("noise msg2 opens", &x(&a.dec(&m2[32..]).unwrap()), s(&m[1]["payload"]));
    c.eq("noise handshake hash", &x(&a.h), s(&p["handshake_hash"]));
    let (k1, k2) = a.split();
    c.eq("noise keys agree", &x(&[k1, k2].concat()), &x(&[rk1, rk2].concat()));
    for (i, (k, n)) in [(k1, 0), (k2, 0), (k1, 1), (k2, 1)].iter().enumerate() {
        c.eq(&format!("noise transport {}", i + 1), &x(&seal(&aead(k), *n, &[], &h(&m[2 + i]["payload"]))), s(&m[2 + i]["ciphertext"]));
    }
    // own transcripts
    for t in v["transcripts"].as_array().unwrap() {
        let nm = s(&t["name"]);
        let (mut s1, msg1) = tab_message1(&h(&t["header"]), &h(&t["psk"]), &h(&t["tab_e"]));
        c.eq(&format!("{nm} msg1"), &x(&msg1), s(&t["msg1"]));
        let (mut s2, re) = receiver_read1(&msg1, &h(&t["psk"])).unwrap();
        let (msg2, r1, r2) = receiver_message2(&mut s2, &re, &h(&t["receiver_e"]), &[]).unwrap();
        c.eq(&format!("{nm} msg2"), &x(&msg2), s(&t["msg2"]));
        let (k1, k2) = tab_read2(&mut s1, &h(&t["tab_e"]), &msg2).unwrap();
        c.eq(&format!("{nm} hash"), &x(&s1.h), s(&t["handshake_hash"]));
        c.eq(&format!("{nm} key tab->rx"), &x(&k1), s(&t["key_tab_to_receiver"]));
        c.eq(&format!("{nm} key rx->tab"), &x(&k2), s(&t["key_receiver_to_tab"]));
        c.eq(&format!("{nm} keys agree"), &x(&[r1, r2].concat()), &x(&[k1, k2].concat()));
        for (k, msgs) in [(k1, &t["tab_to_receiver"]), (k2, &t["receiver_to_tab"])] {
            let g = aead(&k);
            let msgs = msgs.as_array().unwrap();
            for mm in msgs {
                let n = mm["n"].as_u64().unwrap();
                c.eq(&format!("{nm} seal n={n}"), &x(&seal(&g, n, &[], &h(&mm["pt"]))), s(&mm["ct"]));
                c.eq(&format!("{nm} open n={n}"), &x(&open(&g, n, &[], &h(&mm["ct"])).unwrap()), s(&mm["pt"]));
            }
            c.rejected(&format!("{nm} replay at n+1"), open(&g, 1, &[], &h(&msgs[0]["ct"])));
        }
    }
    let t0 = &v["transcripts"][0];
    for neg in v["negatives"]["msg1"].as_array().unwrap() {
        c.rejected(&format!("msg1 {}", s(&neg["why"])), receiver_read1(&h(&neg["msg1"]), &h(&neg["psk"])));
    }
    for neg in v["negatives"]["msg2"].as_array().unwrap() {
        let (mut st, _) = tab_message1(&h(&t0["header"]), &h(&t0["psk"]), &h(&t0["tab_e"]));
        c.rejected(&format!("msg2 {}", s(&neg["why"])), tab_read2(&mut st, &h(&t0["tab_e"]), &h(&neg["msg2"])));
    }
    for lm in v["low_order_msg1"].as_array().unwrap() {
        let (mut st, re) = receiver_read1(&h(lm), &h(&t0["psk"])).expect("valid tag");
        c.rejected(&format!("msg1 with low-order e {}", &s(lm)[32..40]), receiver_message2(&mut st, &re, &h(&t0["receiver_e"]), &[]));
    }
    println!("rust: {}/{} checks pass", c.count - c.fails.len(), c.count);
    for f in &c.fails {
        println!("  FAIL {f}");
    }
    c.fails.is_empty()
}

fn bench(seconds: f64, runs: usize) {
    const SIZE: usize = 32768;
    let g = aead(&(0u8..32).collect::<Vec<_>>());
    let pt: Vec<u8> = (0..SIZE).map(|i| (i * 7 + 3) as u8).collect();
    let ct0 = seal(&g, 0, &[], &pt);
    let mut out = vec![];
    for op in ["seal", "open"] {
        let mut rs = vec![];
        for _ in 0..runs {
            let (t0, mut n, mut sink) = (Instant::now(), 0u64, 0u8);
            loop {
                let r = if op == "seal" { seal(&g, n, &[], &pt) } else { open(&g, 0, &[], &ct0).unwrap() };
                sink ^= r[n as usize % r.len()];
                n += 1;
                let dt = t0.elapsed().as_secs_f64();
                if dt >= seconds {
                    std::hint::black_box(sink);
                    rs.push(n as f64 * SIZE as f64 / dt / 1e6);
                    break;
                }
            }
        }
        let mut sorted = rs.clone();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
        out.push(format!("\"{op}\": {{\"mb_s\": {:?}, \"median_mb_s\": {:.1}}}", rs.iter().map(|r| (r * 10.0).round() / 10.0).collect::<Vec<_>>(), sorted[runs / 2]));
    }
    println!("{{\"backend\": \"rust\", \"seconds\": {seconds}, \"message\": {SIZE}, {}}}", out.join(", "));
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    match a.get(1).map(|s| s.as_str()) {
        Some("bench") => bench(a.get(2).map_or(2.0, |s| s.parse().unwrap()), a.get(3).map_or(5, |s| s.parse().unwrap())),
        _ => std::process::exit(if check() { 0 } else { 1 }),
    }
}
