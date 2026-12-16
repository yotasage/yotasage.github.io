// Shared by the hub page and the hub worker: a BroadcastChannel receiver that counts per source, and a 1 s ticker.
(function (g) {
  'use strict';
  const now = () => performance.timeOrigin + performance.now();
  const HB = 256, HOFF = 56; // latency histogram: 8 buckets per octave from 0.008 ms up
  const bucket = (ms) => { const i = Math.round(Math.log2(ms > 0.008 ? ms : 0.008) * 8) + HOFF; return i < 0 ? 0 : i >= HB ? HB - 1 : i; };
  const hpct = (h, n, p) => {
    if (!n) return null;
    const want = Math.ceil(n * p);
    for (let i = 0, acc = 0; i < HB; i++) { acc += h[i]; if (acc >= want) return +Math.pow(2, (i - HOFF) / 8).toFixed(2); }
    return null;
  };
  const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);

  class Receiver {
    constructor(chan, where) {
      this.where = where; this.chan = chan; this.t0 = now(); this.src = new Map(); this.ends = {};
      this.maxTs = 0; this.maxTsSrc = null; this.cross = 0; this.crossMax = 0; this.win = null; this.errors = 0;
      this.bc = new BroadcastChannel(chan);
      this.bc.onmessage = (e) => this.on(e.data);
      this.bc.onmessageerror = () => { this.errors++; };
    }
    /** Count the messages SENT in the next `ms` (by their own stamp): what queued while this thread was busy. */
    window(ms) { const a = now(); this.win = { a, b: a + ms, n: 0, bytes: 0, firstAt: 0, lastAt: 0 }; }
    on(d) {
      if (!d) return;
      if (d.t === 'end') { this.ends[d.src] = d.sent; return; }
      if (d.t !== 'd') return;
      const t = now(), seq = d.seq, len = d.pad ? d.pad.length : 0;
      let s = this.src.get(d.src);
      if (!s) {
        s = { n: 0, distinct: 0, max: -1, dup: 0, late: 0, jumps: 0, jumpMissing: 0, jumpLog: [], seen: new Uint8Array(4096), bytes: 0,
          firstAt: t, lastAt: t, latMin: Infinity, latMax: -Infinity, gapMax: 0, h: new Uint32Array(HB), mins: [], m: -1, mh: null, mn: 0, mmax: 0, mgap: 0 };
        this.src.set(d.src, s);
      }
      const lat = t - d.ts, gap = t - s.lastAt, m = Math.floor((t - this.t0) / 60000);
      if (m !== s.m) { const b = this.bin(s); if (b) s.mins.push(b); s.m = m; s.mh = new Uint32Array(HB); s.mn = 0; s.mmax = -Infinity; s.mgap = 0; }
      s.n++; s.bytes += len; s.lastAt = t;
      const hb = bucket(lat);
      s.h[hb]++; s.mh[hb]++; s.mn++;
      if (lat > s.latMax) s.latMax = lat;
      if (lat < s.latMin) s.latMin = lat;
      if (lat > s.mmax) s.mmax = lat;
      if (gap > s.gapMax) s.gapMax = gap;
      if (gap > s.mgap) s.mgap = gap;
      const byte = seq >> 3, bit = 1 << (seq & 7);
      if (byte >= s.seen.length) { const n = new Uint8Array(Math.max(s.seen.length * 2, byte + 4096)); n.set(s.seen); s.seen = n; }
      if (s.seen[byte] & bit) s.dup++;
      else {
        s.seen[byte] |= bit; s.distinct++;
        if (seq < s.max) s.late++; // arrived after a higher number of the same source: an order break
        else {
          if (seq > s.max + 1) { s.jumps++; s.jumpMissing += seq - s.max - 1; if (s.jumpLog.length < 20) s.jumpLog.push([Math.round(t), s.max, seq]); }
          s.max = seq;
        }
      }
      // Between sources: a message sent before one already received from another source.
      if (d.ts < this.maxTs && this.maxTsSrc !== d.src) { this.cross++; if (this.maxTs - d.ts > this.crossMax) this.crossMax = this.maxTs - d.ts; }
      if (d.ts > this.maxTs) { this.maxTs = d.ts; this.maxTsSrc = d.src; }
      const w = this.win;
      if (w && d.ts >= w.a && d.ts < w.b) { w.n++; w.bytes += len; if (!w.firstAt) w.firstAt = t; w.lastAt = t; }
    }
    bin(s) { return s.mh && s.mn ? { m: s.m, n: s.mn, p50: hpct(s.mh, s.mn, 0.5), p99: hpct(s.mh, s.mn, 0.99), max: r1(s.mmax), gap: r1(s.mgap) } : null; }
    counts() { const o = {}; for (const [k, s] of this.src) o[k] = s.distinct; return o; }
    snapshot() {
      const src = {};
      for (const [k, s] of this.src) {
        const cur = this.bin(s);
        src[k] = { n: s.n, distinct: s.distinct, max: s.max, missing: s.max + 1 - s.distinct, dup: s.dup, late: s.late, jumps: s.jumps, jumpMissing: s.jumpMissing,
          jumpLog: s.jumpLog, bytes: s.bytes, firstAt: r1(s.firstAt), lastAt: r1(s.lastAt), latMin: r1(s.latMin), latMax: r1(s.latMax),
          p50: hpct(s.h, s.n, 0.5), p99: hpct(s.h, s.n, 0.99), gapMax: r1(s.gapMax), end: this.ends[k] ?? null, mins: cur ? [...s.mins, cur] : s.mins };
      }
      const w = this.win;
      return { where: this.where, chan: this.chan, t0: r1(this.t0), src, cross: this.cross, crossMax: r1(this.crossMax), errors: this.errors,
        win: w ? { a: r1(w.a), b: r1(w.b), n: w.n, bytes: w.bytes, firstAt: r1(w.firstAt), lastAt: r1(w.lastAt) } : null };
    }
  }

  /** A 1 s interval and the real period it gets: per minute, the longest, and the first 40 over 1.5 s. */
  class Ticker {
    constructor() {
      this.t0 = now(); this.last = this.t0; this.n = 0; this.max = 0; this.over = 0; this.lateLog = []; this.mins = []; this.m = 0; this.mn = 0; this.mmax = 0; this.mmin = Infinity;
      setInterval(() => {
        const t = now(), p = t - this.last, m = Math.floor((t - this.t0) / 60000);
        this.last = t;
        if (m !== this.m) { if (this.mn) this.mins.push(this.bin()); this.m = m; this.mn = 0; this.mmax = 0; this.mmin = Infinity; }
        this.n++; this.mn++;
        if (p > this.max) this.max = p;
        if (p > this.mmax) this.mmax = p;
        if (p < this.mmin) this.mmin = p;
        if (p > 1500) { this.over++; if (this.lateLog.length < 40) this.lateLog.push([Math.round((t - this.t0) / 1000), Math.round(p)]); }
      }, 1000);
    }
    bin() { return { m: this.m, n: this.mn, min: r1(this.mmin), max: r1(this.mmax) }; }
    snapshot() { return { n: this.n, max: r1(this.max), over1500: this.over, sinceLast: r1(now() - this.last), lateLog: this.lateLog, mins: this.mn ? [...this.mins, this.bin()] : this.mins }; }
  }

  g.M1 = { Receiver, Ticker, now };
})(self);
