// Reads a record of `node run.mjs long` and prints what M2 and M3 ask for, per hub and minute; with a second path it
// also writes a trimmed record (rows, per-minute series, lifecycle events; without the raw snapshots).
//   node summary.mjs <record.json> [trimmed.json]
import fs from 'node:fs';

const rec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const r0 = (x) => (x == null ? '-' : x >= 100 ? String(Math.round(x)) : x >= 10 ? x.toFixed(0) : x.toFixed(1));
const series = (mins, f) => (mins ?? []).map((b) => r0(f(b))).join(' ');
const trimmed = { cmd: rec.cmd, browser: rec.browser, started: rec.started, ended: rec.ended, versions: rec.versions, profile: rec.profile, rows: rec.rows, waiters: rec.waiters, tabStats: rec.tabStats, pinned: rec.pinned,
  sources: (rec.sources ?? []).map((s) => ({ label: s?.label, sent: s?.sent, gapMax: s?.gapMax, over50: s?.over50, over1000: s?.over1000, vis: s?.page?.vis, events: s?.page?.events, minGap: (s?.mins ?? []).map((m) => m.gap) })), hubs: [] };
console.log(`${rec.cmd} ${rec.versions?.join(', ')}  ${rec.started} to ${rec.ended}  profile ${JSON.stringify(rec.profile ?? null)}`);
for (const s of trimmed.sources) console.log(`source ${s.label}: sent ${s.sent}, timer gap max ${s.gapMax} ms (over 50 ms: ${s.over50}, over 1 s: ${s.over1000}), page ${s.vis}; gap max per minute: ${s.minGap.map(r0).join(' ')}`);
for (const d of rec.detail ?? []) {
  const post = (from) => d.posts.filter((p) => p.from === from).sort((a, b) => b.last - a.last)[0];
  const pg = d.final?.page ?? post('page')?.body, wk = d.final?.worker ?? post('worker')?.body, t0 = d.t0;
  const one = (snap) => { const s = Object.values(snap?.recv?.src ?? {})[0]; return s ? { got: s.distinct, missing: s.missing, dup: s.dup, late: s.late, jumps: s.jumpLog?.map((j) => [Math.round((j[0] - t0) / 1000), j[2] - j[1] - 1]), p50: s.mins.map((b) => b.p50), p99: s.mins.map((b) => b.p99), max: s.mins.map((b) => b.max), n: s.mins.map((b) => b.n), gap: s.mins.map((b) => b.gap) } : null; };
  const tick = (snap) => ({ max: (snap?.timer?.mins ?? []).map((b) => b.max), n: (snap?.timer?.mins ?? []).map((b) => b.n), late: snap?.timer?.lateLog });
  const events = (pg?.events ?? []).filter((e) => e.e !== 'load' && e.e !== 'pageshow').map((e) => `${e.e}${e.e === 'visibilitychange' ? `:${e.vis}` : ''}@${Math.round((e.t - t0) / 1000)}s`);
  const silences = (from) => d.posts.filter((p) => p.from === from).flatMap((p) => [...p.silences.map(([a, b]) => [Math.round((a - t0) / 1000), Math.round((b - t0) / 1000)]), ...(d.stopped - p.last > 15000 ? [[Math.round((p.last - t0) / 1000), 'end']] : [])]);
  const h = { hub: d.hub, state: d.state, lock: d.lock, notif: d.notif, reached: d.reached, cover: d.cover, visAtEnd: d.visAtEnd, answered: !!d.final, secondTry: !!d.secondTry, shownAt_s: Math.round((d.shownAt - t0) / 1000), stopped_s: Math.round((d.stopped - t0) / 1000),
    wasDiscarded: !!pg?.wasDiscarded, loads: new Set(d.posts.map((p) => p.gen)).size, events, page: one(pg), worker: one(wk), pageTimer: tick(pg), workerTimer: tick(wk), pageSilences: silences('page'), workerSilences: silences('worker') };
  trimmed.hubs.push(h);
  console.log(`\n${h.hub}  hidden ${h.reached}${h.cover ? `, ${h.cover}` : ''}; end: ${h.answered ? '' : 'NO ANSWER, '}${h.visAtEnd}${h.secondTry ? ' (second try)' : ''}; loads ${h.loads}${h.wasDiscarded ? ', wasDiscarded' : ''}`);
  console.log(`  events: ${events.join(' ') || 'none'}   (shown at ${h.shownAt_s}s, sources stopped at ${h.stopped_s}s)`);
  for (const [n, x] of [['page  ', h.page], ['worker', h.worker]]) {
    if (!x) { console.log(`  ${n} nothing received`); continue; }
    console.log(`  ${n} got ${x.got} missing ${x.missing} dup ${x.dup} late ${x.late}${x.jumps?.length ? ` jumps [s, missing] ${JSON.stringify(x.jumps)}` : ''}`);
    console.log(`    per minute  p50 ms: ${x.p50.map(r0).join(' ')}\n                p99 ms: ${x.p99.map(r0).join(' ')}\n                max ms: ${x.max.map(r0).join(' ')}\n                 count: ${x.n.join(' ')}`);
  }
  console.log(`  1 s timer, longest period per minute (ms)  page: ${series(pg?.timer?.mins, (b) => b.max)}   ticks: ${h.pageTimer.n.join(' ')}`);
  console.log(`                                           worker: ${series(wk?.timer?.mins, (b) => b.max)}   ticks: ${h.workerTimer.n.join(' ')}`);
  console.log(`  POST silences over 15 s [from s, to s]  page: ${JSON.stringify(h.pageSilences)}  worker: ${JSON.stringify(h.workerSilences)}`);
}
if (process.argv[3]) { fs.writeFileSync(process.argv[3], JSON.stringify(trimmed)); console.log(`\ntrimmed record: ${process.argv[3]} (${fs.statSync(process.argv[3]).size} bytes)`); }
