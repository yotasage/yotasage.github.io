// P6 of the Log hub's transport reviews: what do fsync and the atomic rename of a small state file cost on this PC
// (Windows, Defender real-time protection as it is)? Node built-ins only; writes only in throwaway folders it deletes:
// <repo>/.local/p6-<time> and <os temp>/p6-<time> (never OneDrive, never elsewhere in the home folder).
// The Python receiver's side of the rename: rename.py beside this file.
// Usage: node run.mjs [--where repo,temp] [--parts paced,paced2,flat,state,readers,holder] [--paced2 <s>] [--quick] [--json f]
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../..');
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const QUICK = args.includes('--quick');
const S = (s) => (QUICK ? Math.max(2, Math.round(s / 10)) : s) * 1000; // seconds → ms, a tenth with --quick
const PARTS = new Set((flag('--parts') || 'paced,paced2,flat,state,readers,holder').split(','));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Number(process.hrtime.bigint()) / 1e6; // ms

// p99 only from 100 samples, p99.9 only from 1,000: below that they would just be the maximum.
function stats(a) {
  if (!a.length) return { n: 0 };
  const s = Float64Array.from(a).sort();
  const q = (p) => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(3);
  return { n: s.length, p50: q(0.5), p99: s.length >= 100 ? q(0.99) : null, p999: s.length >= 1000 ? q(0.999) : null, max: +s[s.length - 1].toFixed(3), over100: a.filter((x) => x > 100).length, over1000: a.filter((x) => x > 1000).length };
}
const fmt = (st) => (st.n ? `n ${st.n}, p50 ${st.p50} ms${st.p99 != null ? `, p99 ${st.p99} ms` : ''}${st.p999 != null ? `, p99.9 ${st.p999} ms` : ''}, max ${st.max} ms, >100 ms ${st.over100}, >1 s ${st.over1000}` : 'n 0');

// ---- A: append chunks, then make them durable ----
async function appendFlat(dir, chunk, method, ms, capBytes) {
  const buf = crypto.randomBytes(chunk);
  const file = path.join(dir, `append-${chunk}-${method}.bin`);
  const t = [], tw = [];
  let written = 0;
  if (method === 'filehandle.sync') {
    const fh = await fsp.open(file, 'a');
    const end = now() + ms;
    while (now() < end && written < capBytes) { const a = now(); await fh.write(buf); const b = now(); await fh.sync(); const c = now(); tw.push(b - a); t.push(c - b); written += chunk; }
    await fh.close();
  } else {
    const fd = fs.openSync(file, 'a');
    const end = now() + ms;
    while (now() < end && written < capBytes) {
      const a = now(); fs.writeSync(fd, buf); const b = now();
      if (method === 'fsyncSync') fs.fsyncSync(fd); else fs.fdatasyncSync(fd);
      const c = now(); tw.push(b - a); t.push(c - b); written += chunk;
    }
    fs.closeSync(fd);
  }
  fs.rmSync(file, { force: true });
  return { chunk, method, mbPerS: +(written / 1e6 / (t.reduce((x, y) => x + y, 0) + tw.reduce((x, y) => x + y, 0)) * 1000).toFixed(1), write: stats(tw), sync: stats(t) };
}

// The protocol's cadence: 32 KiB DATA at ~92 kB/s, durable at least every second (or every 1 MiB).
// paced: one data file, fsync each second. paced2: §8's order per ACK: data file fsync, then a 24-byte count record
// appended to the log and fsynced (two fsyncs per ACK).
async function appendPaced(dir, ms, twoFiles) {
  const buf = crypto.randomBytes(32768);
  const file = path.join(dir, 'paced.bin'), log = path.join(dir, 'counts.log');
  const fd = fs.openSync(file, 'a'), lfd = twoFiles ? fs.openSync(log, 'a') : null;
  const tData = [], tLog = [], tPair = [];
  const start = now(); let next = start, lastSync = start, sent = 0;
  while (now() - start < ms) {
    fs.writeSync(fd, buf); sent += buf.length;
    if (now() - lastSync >= 1000) {
      const a = now(); fs.fsyncSync(fd); const b = now();
      if (twoFiles) { const rec = Buffer.alloc(24); crypto.randomFillSync(rec, 0, 16); rec.writeBigUInt64LE(BigInt(sent), 16); fs.writeSync(lfd, rec); fs.fsyncSync(lfd); }
      const c = now();
      tData.push(b - a); if (twoFiles) { tLog.push(c - b); tPair.push(c - a); }
      lastSync = now();
    }
    next += (buf.length / 92000) * 1000;
    const wait = next - now(); if (wait > 0) await sleep(wait);
  }
  fs.closeSync(fd); if (lfd != null) fs.closeSync(lfd);
  fs.rmSync(file, { force: true }); fs.rmSync(log, { force: true });
  return { kbPerS: +(sent / (now() - start)).toFixed(1), seconds: +((now() - start) / 1000).toFixed(0), dataSync: stats(tData), ...(twoFiles ? { logSync: stats(tLog), pair: stats(tPair) } : {}) };
}

// What else the PC was doing: CPU and per-disk busy time, and the browsers/runtimes running, every 15 s.
function startLoadSampler(ms) {
  const n = Math.max(1, Math.round(ms / 15000));
  const ps = `for($i=0;$i -lt ${n};$i++){$c=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime;`
    + `$d=(Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk | Where-Object {$_.Name -ne '_Total'} | ForEach-Object { $_.Name + ' busy ' + (100-$_.PercentIdleTime) + '%' }) -join ', ';`
    + `$p=(Get-Process node,python,msedge,firefox,chrome -ErrorAction SilentlyContinue | Group-Object Name | ForEach-Object { $_.Name + ' ' + $_.Count }) -join ', ';`
    + `[Console]::Out.WriteLine("cpu $c%; $d; processes: $p");[Console]::Out.Flush();Start-Sleep -Seconds 15}`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: ['ignore', 'pipe', 'ignore'] });
  const lines = [];
  child.stdout.on('data', (d) => lines.push(...String(d).split(/\r?\n/).filter(Boolean)));
  children.push(child);
  return { lines, stop: () => { try { child.kill(); } catch { /* gone */ } spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } };
}

// ---- B: the state file: temporary file, write, fsync, close, rename over the old one ----
// Retry on a refused rename: wait 5 ms, doubling, at most 200 ms apart, for at most BUDGET ms in all.
const BUDGET = 3000;
async function renameRetry(from, to, counts) {
  const start = now();
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return i; } catch (e) {
      counts[e.code] = (counts[e.code] || 0) + 1;
      const wait = Math.min(200, 5 * 2 ** i);
      if (now() - start + wait > BUDGET) { counts.gaveUp = (counts.gaveUp || 0) + 1; return -1; }
      await sleep(wait);
    }
  }
}
// Times include the retries. renamesRetried: renames that needed at least one retry; refusals: every refused try.
async function stateRenames(dir, size, max, ms) {
  const state = path.join(dir, 'state.json'), tmp = path.join(dir, 'state.json.tmp');
  fs.writeFileSync(state, Buffer.alloc(size, 0x41));
  const tWrite = [], tRename = [], retried = [];
  const counts = {};
  const end = now() + ms;
  let i = 0, last = null, mismatches = 0;
  for (; i < max && now() < end; i++) {
    const body = crypto.randomBytes(size);
    const a = now();
    const fd = fs.openSync(tmp, 'w'); fs.writeSync(fd, body); fs.fsyncSync(fd); fs.closeSync(fd);
    const b = now();
    const r = await renameRetry(tmp, state, counts);
    tWrite.push(b - a); tRename.push(now() - b);
    if (r > 0) retried.push(r);
    if (r < 0) break;
    last = body;
    if (i % 500 === 0 && !fs.readFileSync(state).equals(body)) mismatches++;
  }
  const contentOk = last != null && fs.readFileSync(state).equals(last) && mismatches === 0;
  const refusals = Object.entries(counts).filter(([k]) => k !== 'gaveUp').reduce((x, [, v]) => x + v, 0);
  return { size, renames: i, write: stats(tWrite), rename: stats(tRename), errors: counts, refusals, renamesRetried: retried.length, maxRetries: Math.max(0, ...retried), contentOk };
}

// A reader beside the writer. node-poll: open, read, close in a loop (libuv shares delete). ps-poll: .NET File.Open
// with FileShare.ReadWrite (no Delete), as many Windows programs do. Each runs until killed.
function startReader(kind, file) {
  if (kind === 'node-poll') {
    const code = `const fs=require('fs');for(;;){try{const fd=fs.openSync(${JSON.stringify(file)},'r');fs.readSync(fd,Buffer.alloc(8192),0,8192,0);fs.closeSync(fd)}catch(e){}}`;
    return spawn(process.execPath, ['-e', code], { stdio: 'ignore' });
  }
  const ps = `$p='${file}';$b=New-Object byte[] 8192;while($true){try{$f=[System.IO.File]::Open($p,'Open','Read','ReadWrite');[void]$f.Read($b,0,8192);$f.Close()}catch{}}`;
  return spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'ignore' });
}
// A holder without FileShare.Delete keeps the file open for holdMs, with the writer's own retry (budget BUDGET ms).
async function holderCase(dir, holdMs) {
  const state = path.join(dir, 'state.json'), tmp = path.join(dir, 'state.json.tmp');
  fs.writeFileSync(state, '{}');
  const ps = `$f=[System.IO.File]::Open('${state}','Open','Read','ReadWrite');[Console]::Out.WriteLine('held');[Console]::Out.Flush();Start-Sleep -Milliseconds ${holdMs};$f.Close()`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: ['ignore', 'pipe', 'ignore'] });
  children.push(child);
  await new Promise((r) => { const t = setTimeout(r, 15000); child.stdout.on('data', (d) => { if (String(d).includes('held')) { clearTimeout(t); r(); } }); });
  fs.writeFileSync(tmp, '{"a":1}');
  const counts = {};
  const a = now();
  const r = await renameRetry(tmp, state, counts);
  const waited = now() - a;
  await new Promise((res) => { const t = setTimeout(res, holdMs + 8000); child.on('exit', () => { clearTimeout(t); res(); }); });
  // After a give-up: the next change (here: at once after the holder let go) succeeds.
  let later = null;
  if (r < 0) later = (await renameRetry(tmp, state, {})) >= 0;
  return { holdMs, budgetMs: BUDGET, waitedMs: +waited.toFixed(1), retries: r, errors: counts, gaveUp: r < 0, laterRenameOk: later, content: fs.readFileSync(state, 'utf8') };
}

function dirFsync(dir) {
  try { const fd = fs.openSync(dir, 'r'); try { fs.fsyncSync(fd); return 'opened and fsynced'; } catch (e) { return `opened; fsync: ${e.code}`; } finally { fs.closeSync(fd); } }
  catch (e) { return `open: ${e.code}`; }
}

const defender = (() => {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-MpComputerStatus | Select-Object RealTimeProtectionEnabled,OnAccessProtectionEnabled,AMRunningMode | ConvertTo-Json -Compress'], { encoding: 'utf8', timeout: 30000 });
  try { return JSON.parse(r.stdout); } catch { return `error: ${(r.stderr || r.stdout || '').trim().slice(0, 200)}`; }
})();

const out = { node: process.version, os: `${os.type()} ${os.release()}`, defender, places: {} };
console.log(`P6: ${out.os}, Node ${out.node}, Defender: ${JSON.stringify(defender)}${QUICK ? ' (--quick)' : ''}`);
const places = { repo: path.join(ROOT, '.local'), temp: os.tmpdir() };
const children = [];
const dirs = [];
const cleanup = () => {
  for (const c of children) { try { c.kill(); } catch { /* gone */ } if (c.pid && c.exitCode == null) spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); }
  for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); } catch { /* reported */ } }
};
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => { cleanup(); process.exit(130); });
const fmtState = (r) => `rename (with retries) ${fmt(r.rename)}\n      renames retried ${r.renamesRetried} of ${r.renames}, refused tries ${r.refusals} ${JSON.stringify(r.errors)}, most retries ${r.maxRetries}, content ok ${r.contentOk}`;
for (const key of (flag('--where') || 'repo,temp').split(',')) {
  fs.mkdirSync(places[key], { recursive: true });
  const dir = fs.mkdtempSync(path.join(places[key], 'p6-'));
  dirs.push(dir);
  const R = (out.places[key] = { dir, append: [], state: [], readers: [], holder: [] });
  console.log(`\n== ${key}: ${dir}`);
  try {
    R.dirFsync = dirFsync(dir); console.log(`  directory fsync: ${R.dirFsync}`);
    if (PARTS.has('paced')) {
      R.paced = await appendPaced(dir, S(60), false);
      console.log(`  paced 32 KiB at ${R.paced.kbPerS} kB/s, fsync every 1 s: ${fmt(R.paced.dataSync)}`);
    }
    if (PARTS.has('paced2')) {
      const ms = (Number(flag('--paced2')) || 150) * 1000 / (QUICK ? 10 : 1);
      const load = startLoadSampler(ms);
      R.paced2 = await appendPaced(dir, ms, true);
      load.stop(); R.paced2.load = load.lines;
      console.log(`  paced2 ${R.paced2.seconds} s, 32 KiB at ${R.paced2.kbPerS} kB/s, per ACK data fsync then count log fsync:\n      data ${fmt(R.paced2.dataSync)}\n      log  ${fmt(R.paced2.logSync)}\n      pair ${fmt(R.paced2.pair)}`);
      console.log(`      load meanwhile:\n        ${load.lines.join('\n        ')}`);
    }
    if (PARTS.has('flat')) for (const chunk of [65536, 1048576]) for (const m of ['fsyncSync', 'fdatasyncSync', 'filehandle.sync']) {
      const r = await appendFlat(dir, chunk, m, S(15), 1024 * 1048576);
      R.append.push(r);
      console.log(`  flat out ${chunk / 1024} KiB + ${m}: ${r.mbPerS} MB/s; sync ${fmt(r.sync)}`);
    }
    if (PARTS.has('state')) for (const size of [100, 1024, 4096]) {
      const r = await stateRenames(dir, size, 10000, S(90));
      R.state.push(r);
      console.log(`  state ${size} B: write+fsync+close ${fmt(r.write)}\n      ${fmtState(r)}`);
    }
    if (PARTS.has('readers')) for (const kind of ['node-poll', 'ps-poll']) {
      fs.writeFileSync(path.join(dir, 'state.json'), '{}');
      const c = startReader(kind, path.join(dir, 'state.json')); children.push(c);
      await sleep(kind === 'ps-poll' ? 3000 : 500);
      const r = await stateRenames(dir, 1024, 10000, S(30));
      try { c.kill(); } catch { /* gone */ } spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
      R.readers.push({ kind, ...r });
      console.log(`  with reader ${kind}, 1 KiB: ${fmtState(r)}`);
    }
    if (PARTS.has('holder')) for (const hold of [2000, 5000]) {
      const h = await holderCase(dir, hold);
      R.holder.push(h);
      console.log(`  holder without FileShare.Delete for ${hold} ms, budget ${BUDGET} ms: waited ${h.waitedMs} ms, retries ${h.retries}, errors ${JSON.stringify(h.errors)}, gave up ${h.gaveUp}${h.gaveUp ? `, next rename after release ok ${h.laterRenameOk}` : ''}, content ${h.content}`);
    }
  } finally {
    cleanup();
    await sleep(300);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
    R.removed = !fs.existsSync(dir);
    console.log(`  folder removed: ${R.removed}`);
  }
}
if (flag('--json')) fs.writeFileSync(flag('--json'), JSON.stringify(out, null, 1));
