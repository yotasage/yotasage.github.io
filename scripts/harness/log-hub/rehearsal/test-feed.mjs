// test.mjs (g): the browser feed's pieces in Node, on fake time where it matters (review-N3b-gemini.md):
// sampler over 300,000 values; no spread of an array into a call in link-core.mjs or feed-run.mjs; pageBuffer under
// a frozen tab's catch-up, skips, overlap and oversize chunks; a POST transport closed with an error aborts its
// request and retries no more; and 72 fake hours of startRun against addresses that never open: 72 hourly records
// on fixed boundaries, bounded lists, N4's route rules (first switch within 3 failed opens, then one try each, each
// address dialled at least every 24 s on 1 s ticks (a full 15 s try one in four), at most 20 dials a minute, longer gaps after 10 minutes), and
// stop() ending by its own clock-driven drain timeout.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampler, tickClock, postTransport, makeToken } from './link-core.mjs';
import { startRun, pageBuffer } from './feed-run.mjs';
import { bytesAt, makeSchedule, dailyWindow, dayMs, hhmm, DAY, LINE } from './feed-gen.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

export async function testFeed({ log, expect, rows }) {
  const checks = [];
  const check = (what, ok) => {
    checks.push(ok);
    expect(ok, '(g) ' + what);
    log(`(g) ${what}: ${ok ? 'yes' : 'NO'}`);
  };

  // 1. sampler: 300,000 values (83 hours at one a second), no RangeError, max and count over all.
  const sm = sampler();
  let max = 0;
  for (let i = 0; i < 300000; i++) {
    const v = 900 + ((i * 7919) % 200) + (i === 123456 ? 50000 : 0);
    if (v > max) max = v;
    sm.add(v);
  }
  const sp = sm.spread();
  check(`sampler over 300,000 values: p50 ${sp.p50}, p99 ${sp.p99}, max ${sp.max} (want ${max}), n ${sp.n}`, sp.max === max && sp.n === 300000 && sp.p50 >= 900 && sp.p99 < 1100);

  // 2. No `fn(...array)` over a list that can grow (V8 throws RangeError past about 125,000 arguments).
  const spread = ['link-core.mjs', 'feed-run.mjs', 'feed.js', 'feed-worker.mjs'].filter((f) => /\(\.\.\.(?!a\))/.test(fs.readFileSync(path.join(HERE, f), 'utf8').replace(/\(\.\.\.a\) => fetch\(\.\.\.a\)/g, '')));
  check(`no array spread into a call in the feed's modules${spread.length ? ' (found in ' + spread.join(', ') + ')' : ''}`, spread.length === 0);

  // 3. pageBuffer: 200 MiB pushed in 4 MiB chunks with nothing acknowledged stays under its cap and reads right;
  // a skip, an overlap and a 40 MiB chunk do not throw and keep every read equal to the feed.
  const seed = 0x1234abcd;
  const pb = pageBuffer({ seed, rate: 92000, t0: 0, cap: 64 * 1024 * 1024 });
  const MiB = 1024 * 1024;
  let off = 0;
  let maxHeld = 0;
  for (let i = 0; i < 50; i++) {
    pb.push(off, bytesAt(seed, off, 4 * MiB));
    off += 4 * MiB;
    maxHeld = Math.max(maxHeld, pb.held());
  }
  const reads = [0, 100 * MiB + 17, off - 4096, off - 70 * MiB].every((o) => same(pb.src.read(o, 4096), bytesAt(seed, o, 4096)));
  check(`pageBuffer: 200 MiB pushed, at most ${(maxHeld / MiB).toFixed(0)} MiB held, reads right`, maxHeld <= 64 * MiB && reads && pb.src.available() === off);
  let threw = null;
  try {
    pb.push(off + 8 * MiB, bytesAt(seed, off + 8 * MiB, 1 * MiB)); // a skip
    off += 9 * MiB;
    pb.push(off - 512 * 1024, bytesAt(seed, off - 512 * 1024, MiB)); // an overlap
    off += 512 * 1024;
    pb.push(off, bytesAt(seed, off, 40 * MiB)); // oversize
    off += 40 * MiB;
  } catch (e) {
    threw = e.message;
  }
  const reads2 = [off - 4096, off - 41 * MiB, off - 45 * MiB].every((o) => same(pb.src.read(o, 4096), bytesAt(seed, o, 4096)));
  check(`pageBuffer: skip, overlap and a 40 MiB chunk${threw ? ' threw ' + threw : ''}; ${pb.skips} skips, ${(pb.held() / MiB).toFixed(0)} MiB held, reads right`, !threw && pb.skips >= 1 && pb.held() <= 64 * MiB && reads2 && pb.src.available() === off);

  // 4. A POST transport closed with an error code aborts the request in flight and sends nothing more.
  let calls = 0;
  let aborted = false;
  const hang = (url, init) =>
    new Promise((_, reject) => {
      calls++;
      init.signal.addEventListener('abort', () => {
        aborted = true;
        reject(new Error('aborted'));
      });
    });
  const pt = postTransport(hang, 'http://127.0.0.1:1/link', rand);
  pt.start({ onopen: () => {}, onunit: () => {}, onclose: () => {} });
  pt.send(new Uint8Array(64));
  await new Promise((r) => setTimeout(r, 50));
  pt.close(4000);
  await new Promise((r) => setTimeout(r, 2500));
  check(`POST closed with 4000: request aborted (${aborted}), ${calls} request(s) in 2.5 s`, aborted && calls === 1);

  // 5. 72 fake hours against two addresses that never open, ticked every second on a fake monotonic clock.
  let fake = 1e12;
  const clock = tickClock(() => fake);
  const opened = [];
  const dead = (url) => {
    opened.push({ t: fake, url });
    return { start() {}, send() {}, close() {}, buffered: () => 0, drain: () => Promise.resolve() };
  };
  let done = null;
  const run = startRun(
    { binding: 'ws', context: 'worker', to: '127.0.0.1:1', to2: '127.0.0.1:2', fails: 3, rate: 92000, runSec: 0, periodMs: 3600000, token: makeToken('B', rand), tab: 'test', seed: 7, base: 'http://127.0.0.1:3/feed', clock, makeTransport: dead },
    { done: (d) => (done = d) },
  );
  const H = 72 * 3600;
  for (let s = 0; s < H; s++) {
    fake += 1000;
    run.tick();
    if (s % 3600 === 0) await new Promise((r) => setImmediate(r)); // let the link's promise chains run
  }
  const periods = run.records.filter((r) => r.kind === 'period');
  const ns = periods.map((r) => r.n);
  const S = run.link.stats;
  check(`72 fake hours: ${periods.length} hourly records (n 1..${ns[ns.length - 1]}), each 3600 s apart`, periods.length === 72 && ns.every((n, i) => n === i + 1) && periods.every((r) => Math.abs(r.ms - 3600000) <= 1000));
  check(`72 fake hours: lists bounded (drops kept ${S.drops.length} of ${S.dropCount}, resumes ${S.resumes.length})`, S.drops.length === Math.min(1000, S.dropCount) && S.dropCount > 100 && periods.every((r) => r.dropList.length <= 50));
  // N4's route rules on two dead addresses (opens that hang; ticks of 1 s): the first switch within 3 failed opens,
  // then one try each; each address dialled at least every 24 s in the first 10 minutes (4 s open limits with every
  // fourth try 15 s, and a 4 s
  // gap, plus the ticks); never over 20 dials in any 60 s; after 10 minutes the gaps grow.
  const t00 = opened[0].t;
  const routeOf = (o) => (o.url.includes(':1/') ? 0 : 1);
  const firstSw = opened.findIndex((o) => routeOf(o) === 1);
  const early = opened.filter((o) => o.t - t00 < 600000);
  const alt = early.slice(firstSw).every((o, i, a) => i === 0 || routeOf(o) !== routeOf(a[i - 1]));
  let sameGap = 0;
  for (const r of [0, 1]) {
    const ts = early.filter((o, i) => i > firstSw + 1 && routeOf(o) === r).map((o) => o.t);
    for (let i = 1; i < ts.length; i++) sameGap = Math.max(sameGap, ts[i] - ts[i - 1]);
  }
  let perMin = 0;
  for (let i = 0, j = 0; i < opened.length; i++) {
    while (opened[i].t - opened[j].t >= 60000) j++;
    perMin = Math.max(perMin, i - j + 1);
  }
  const late = opened.filter((o) => o.t - t00 > 3600000);
  const lateGap = late.length > 1 ? Math.min(...late.slice(1).map((o, i) => o.t - late[i].t)) : 0;
  check(`to2: first switch after ${firstSw} failed opens, then one try each (${alt}), same address at most ${sameGap} ms apart in the first 10 min, at most ${perMin} dials in any 60 s, ${opened.length} dials in 72 h, gaps ≥ ${lateGap} ms after an hour`, firstSw >= 1 && firstSw <= 3 && alt && sameGap > 0 && sameGap <= 24000 && perMin <= 20 && lateGap >= 60000);
  run.stop('test over');
  for (let s = 0; s < 70 && !done; s++) {
    fake += 1000;
    run.tick();
    await new Promise((r) => setImmediate(r));
  }
  check(`stop() without a connection ends by its own drain timeout on the fake clock (${done ? done.report.stopReason : 'not ended'})`, !!done && done.report.stopReason === 'drain timed out');
  // The lab run's daily window (2026-12-18): full rate inside [from, until) of the local day, light otherwise.
  {
    const H = 3600000;
    const w1 = dailyWindow(22 * H, 2 * H); // across midnight
    const w2 = dailyWindow(10 * H, 12 * H);
    const cumOk = w1.len === 4 * H && w1.cum(DAY) === 4 * H && w1.cum(H) === H && w1.cum(23 * H) === 3 * H && w2.cum(11 * H) === H && w2.cum(DAY + 13 * H) === 4 * H && dailyWindow(5, 5) === null;
    check(`dailyWindow: lengths and shares, across midnight too (${cumOk})`, cumOk);
    check(`dayMs: "10:00" ${dayMs('10:00')}, "7:05" ${dayMs('7:05')}, "10:00:00" ${dayMs('10:00:00')}, "" ${dayMs('')}, "24:00" ${dayMs('24:00')}, "24:30" ${dayMs('24:30')}, "25:00" ${dayMs('25:00')}; hhmm ${hhmm(7 * H + 5 * 60000)}`,
      dayMs('10:00') === 10 * H && dayMs('7:05') === 7 * H + 5 * 60000 && dayMs('10:00:00') === 10 * H && dayMs('') === null && dayMs('24:00') === null && dayMs('24:30') === null && dayMs('25:00') === null && hhmm(7 * H + 5 * 60000) === '07:05');
    check(`dailyWindow: not a number gives no window (${dailyWindow(NaN, 1000)})`, dailyWindow(NaN, 1000) === null);
    // Started at 09:30 local; window 10:00-12:00 at 92,000 B/s, 2 B/s otherwise: three days of bytes.
    const rate = 92000;
    const light = 2;
    const local0 = 20000 * DAY + 9.5 * H;
    const sc = makeSchedule({ rate, win: { from: 10 * H, until: 12 * H, light, local0 } });
    const want = (ms) => {
      let b = 0;
      for (let t = 0; t < ms; t += 60000) {
        const r = ((local0 + t) % DAY) >= 10 * H && ((local0 + t) % DAY) < 12 * H ? rate : light;
        b += (r * Math.min(60000, ms - t)) / 1000;
      }
      return Math.floor(b / LINE) * LINE;
    };
    const pts = [0.25 * H, 0.5 * H, 1.5 * H, 2.5 * H, 3 * H, 24 * H, 26.5 * H, 72 * H];
    const near = pts.every((ms) => sc.bytesBy(ms) === want(ms));
    const perDay = sc.bytesBy(24.5 * H + 2 * H) - sc.bytesBy(2.5 * H); // one whole day from 12:00
    let mono = true;
    for (let ms = 0, prev = 0; ms < 30 * H; ms += 7777) {
      const b = sc.bytesBy(ms);
      if (b < prev) mono = false;
      prev = b;
    }
    const offs = [0, 128, 5000 * 128, 600e6, sc.bytesBy(30 * H) - 1];
    const inv = offs.every((o) => {
      const t = sc.timeOf(o);
      return sc.bytesBy(t) > o && sc.bytesBy(t - 1) <= o;
    });
    const rates = [sc.rateAt(0), sc.rateAt(0.5 * H + 1), sc.rateAt(2.5 * H), sc.rateAt(24.5 * H + 1)];
    check(`window schedule: bytes match a minute-by-minute sum (${near}), one day ${(perDay / 1e9).toFixed(3)} GB (want ${((rate * 2 * H + light * 22 * H) / 1e12).toFixed(3)}), never falls (${mono}), timeOf inverts it (${inv}), rates ${rates.join('/')}, perDay ${Math.round(sc.perDay)}`,
      near && Math.abs(perDay - (rate * 2 * H + light * 22 * H) / 1000) <= LINE && mono && inv && rates.join() === [light, rate, light, rate].join() && Math.round(sc.perDay) === (rate * 2 * H + light * 22 * H) / 1000);
    // Across midnight (22:00-02:00), three weeks: the minute-by-minute sum, never falling, timeOf at the far end,
    // and the rate exactly at the window's edges (fractional ms too, as the monotonic clock gives them).
    const local1 = 20000 * DAY + 21 * H; // started 21:00
    const sm = makeSchedule({ rate, win: { from: 22 * H, until: 2 * H, light, local0: local1 } });
    const wantM = (ms) => {
      let b = 0;
      for (let t = 0; t < ms; t += 60000) {
        const r = (local1 + t) % DAY;
        b += ((r >= 22 * H || r < 2 * H ? rate : light) * Math.min(60000, ms - t)) / 1000;
      }
      return Math.floor(b / LINE) * LINE;
    };
    const nearM = [0.5 * H, 1.5 * H, 4.75 * H, 5.25 * H, 29 * H, 21 * 24 * H + 3 * H].every((ms) => sm.bytesBy(ms) === wantM(ms));
    let monoM = true;
    for (let ms = 0, prev = 0; ms < 21 * DAY; ms += 61111) {
      const b = sm.bytesBy(ms);
      if (b < prev) monoM = false;
      prev = b;
    }
    const far = sm.bytesBy(21 * DAY) - 1;
    const tf = sm.timeOf(far);
    const invM = sm.bytesBy(tf) > far && sm.bytesBy(tf - 1) <= far;
    const edges = [sm.rateAt(1 * H - 0.25), sm.rateAt(1 * H), sm.rateAt(5 * H - 0.25), sm.rateAt(5 * H), sm.rateAt(DAY + 1 * H + 0.5)];
    check(`window across midnight over three weeks: sums (${nearM}), never falls (${monoM}), timeOf at 21 days (${invM}), edges ${edges.join('/')}`,
      nearM && monoM && invM && edges.join() === [light, rate, rate, light, rate].join());
    // startRun with a window on a fake clock (context=worker: it takes the local time itself): what it makes is the
    // schedule's, and status().rateNow follows the window.
    {
      let fk = 5e11;
      const ck = tickClock(() => fk);
      const nowLocal = Date.now() - new Date().getTimezoneOffset() * 60000;
      const msOfDay = ((nowLocal % DAY) + DAY) % DAY;
      const wf = (Math.floor(msOfDay / 60000) + 2) * 60000; // the window from two minutes from now, for one minute
      const deadT = () => ({ start() {}, send() {}, close() {}, buffered: () => 0, drain: () => Promise.resolve() });
      const rw = startRun({ binding: 'ws', context: 'worker', to: '127.0.0.1:1', rate, win: { from: wf % DAY, until: (wf + 60000) % DAY, light }, runSec: 0, periodMs: 3600000, token: makeToken('B', rand), tab: 'w', seed: 9, base: 'http://127.0.0.1:3/feed', clock: ck, makeTransport: deadT }, {});
      const seen = [];
      for (let k = 0; k < 300; k++) {
        fk += 1000;
        rw.tick();
        if (k % 30 === 29) seen.push(rw.status().rateNow);
      }
      const made = rw.status().made;
      rw.stop('test over');
      // 300 s from about (msOfDay - its seconds): roughly 60 s at the full rate, the rest at 2 B/s.
      check(`startRun with a window on a fake clock: made ${made} B (about a minute at ${rate} B/s), rates seen ${[...new Set(seen)].join('/')}`,
        made >= 58 * rate && made <= 62 * rate && seen.includes(rate) && seen.includes(light));
    }
    const flat = makeSchedule({ rate });
    check(`no window: the schedule is the flat rate as before (${flat.bytesBy(H)} B in an hour)`, flat.bytesBy(H) === Math.floor((rate * 3600) / LINE) * LINE && flat.rateAt(5) === rate);
    // A page buffer with a window reads the feed right and dates its bytes inside the window.
    const pbw = pageBuffer({ seed, rate, win: { from: 10 * H, until: 12 * H, light, local0 }, t0: 1000 });
    const tIn = pbw.src.timeOf(sc.bytesBy(H)) - 1000;
    check(`pageBuffer with a window: a byte made at 10:30 is dated ${(tIn / H).toFixed(3)} h after the start`, Math.abs(tIn - H) < 2000);
  }

  const passed = checks.filter(Boolean).length;
  rows.push({ test: 'g', binding: 'browser feed units', checks: checks.length, passed, verdict: passed === checks.length ? 'PASS' : 'FAIL' });
}
