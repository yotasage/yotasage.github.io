// P6 of the Log hub's transport reviews: what do fsync and the atomic rename of a small state file cost on this PC
// (Windows, Defender real-time protection as it is)? Node built-ins only; writes only in throwaway folders it deletes:
// <repo>/.local/p6-<time> and <os temp>/p6-<time> (never OneDrive, never elsewhere in the home folder).
// Usage: node run.mjs [--where repo,temp] [--quick] [--json file.json]
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../..');
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const QUICK = args.includes('--quick');
const S = (s) => (QUICK ? Math.max(2, Math.round(s / 10)) : s) * 1000; // seconds → ms, a tenth with --quick
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Number(process.hrtime.bigint()) / 1e6; // ms

function stats(a) {
  if (!a.length) return { n: 0 };
  const s = Float64Array.from(a).sort();
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, p50: +q(0.5).toFixed(3), p99: +q(0.99).toFixed(3), p999: +q(0.999).toFixed(3), max: +s[s.length - 1].toFixed(3), over100: a.filter((x) => x > 100).length, over1000: a.filter((x) => x > 1000).length };
}
const fmt = (st) => (st.n ? `n ${st.n}, p50 ${st.p50} ms, p99 ${st.p99} ms, p99.9 ${st.p999} ms, max ${st.max} ms, >100 ms ${st.over100}, >1 s ${st.over1000}` : 'n 0');

// ---- A: append chunks, then make them durable ----
async function appendFlat(dir, chunk, method, ms, capBytes) {
  const buf = Buffer.alloc(chunk, 0x5a);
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
async function appendPaced(dir, ms) {
  const buf = Buffer.alloc(32768, 0x33);
  const file = path.join(dir, 'paced.bin');
  const fd = fs.openSync(file, 'a');
  const t = [];
  const start = now(); let next = start, lastSync = start, sent = 0;
  while (now() - start < ms) {
    fs.writeSync(fd, buf); sent += buf.length;
    if (now() - lastSync >= 1000) { const a = now(); fs.fsyncSync(fd); t.push(now() - a); lastSync = now(); }
    next += (buf.length / 92000) * 1000;
    const wait = next - now(); if (wait > 0) await sleep(wait);
  }
  fs.closeSync(fd); fs.rmSync(file, { force: true });
  return { kbPerS: +(sent / (now() - start)).toFixed(1), sync: stats(t) };
}

// ---- B: the state file: temporary file, write, fsync, close, rename over the old one ----
const RETRY = { tries: 20, firstMs: 5 }; // waits 5, 10, 20, ... capped at 200 ms
async function renameRetry(from, to, counts) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return i; } catch (e) {
      counts[e.code] = (counts[e.code] || 0) + 1;
      if (i + 1 >= RETRY.tries) { counts.gaveUp = (counts.gaveUp || 0) + 1; return -1; }
      await sleep(Math.min(200, RETRY.firstMs * 2 ** i));
    }
  }
}
async function stateRenames(dir, size, max, ms) {
  const state = path.join(dir, 'state.json'), tmp = path.join(dir, 'state.json.tmp');
  fs.writeFileSync(state, Buffer.alloc(size, 0x41));
  const tWrite = [], tRename = [], tAll = [], retried = [];
  const counts = {};
  const end = now() + ms;
  let i = 0;
  for (; i < max && now() < end; i++) {
    const body = Buffer.alloc(size, 0x30 + (i % 10));
    const a = now();
    const fd = fs.openSync(tmp, 'w'); fs.writeSync(fd, body); fs.fsyncSync(fd); fs.closeSync(fd);
    const b = now();
    const r = await renameRetry(tmp, state, counts);
    const c = now();
    tWrite.push(b - a); tRename.push(c - b); tAll.push(c - a);
    if (r > 0) retried.push(r);
    if (r < 0) break;
  }
  const ok = fs.readFileSync(state).length === size;
  return { size, renames: i, write: stats(tWrite), rename: stats(tRename), total: stats(tAll), errors: counts, retriedRenames: retried.length, maxRetries: Math.max(0, ...retried), contentOk: ok };
}

// A reader beside the writer. node-poll: open, read, close in a loop (libuv shares delete). ps-poll: .NET File.Open
// with FileShare.ReadWrite (no Delete), as many Windows programs do. Each runs until killed.
function startReader(kind, file) {
  if (kind === 'node-poll') {
    const code = `const fs=require('fs');let n=0;for(;;){try{const fd=fs.openSync(${JSON.stringify(file)},'r');fs.readSync(fd,Buffer.alloc(8192),0,8192,0);fs.closeSync(fd);n++}catch(e){}}`;
    return spawn(process.execPath, ['-e', code], { stdio: 'ignore' });
  }
  const ps = `$p=${JSON.stringify(file).replace(/"/g, "'")};$b=New-Object byte[] 8192;while($true){try{$f=[System.IO.File]::Open($p,'Open','Read','ReadWrite');[void]$f.Read($b,0,8192);$f.Close()}catch{}}`;
  return spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'ignore' });
}
// A holder without FileShare.Delete keeps the file open for holdMs: how long does the writer's retry wait?
async function holderCase(dir, holdMs) {
  const state = path.join(dir, 'state.json'), tmp = path.join(dir, 'state.json.tmp');
  fs.writeFileSync(state, '{}');
  const ps = `$f=[System.IO.File]::Open('${state}','Open','Read','ReadWrite');[Console]::Out.WriteLine('held');[Console]::Out.Flush();Start-Sleep -Milliseconds ${holdMs};$f.Close()`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((r) => { const t = setTimeout(r, 15000); child.stdout.on('data', (d) => { if (String(d).includes('held')) { clearTimeout(t); r(); } }); });
  fs.writeFileSync(tmp, '{"a":1}');
  const counts = {};
  const a = now();
  let tries = 0;
  for (; now() - a < holdMs + 5000; tries++) { try { fs.renameSync(tmp, state); break; } catch (e) { counts[e.code] = (counts[e.code] || 0) + 1; await sleep(10); } }
  const waited = now() - a;
  await new Promise((r) => { const t = setTimeout(r, 5000); child.on('exit', () => { clearTimeout(t); r(); }); });
  try { child.kill(); } catch { /* gone */ }
  return { holdMs, waitedMs: +waited.toFixed(1), tries, errors: counts, succeeded: fs.readFileSync(state, 'utf8') === '{"a":1}' };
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
const cleanup = () => { for (const c of children) { try { c.kill(); } catch { /* gone */ } if (c.pid) spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); } };
process.on('exit', cleanup);
for (const key of (flag('--where') || 'repo,temp').split(',')) {
  fs.mkdirSync(places[key], { recursive: true });
  const dir = fs.mkdtempSync(path.join(places[key], 'p6-'));
  const R = (out.places[key] = { dir, append: [], state: [], readers: [] });
  console.log(`\n== ${key}: ${dir}`);
  try {
    R.dirFsync = dirFsync(dir); console.log(`  directory fsync: ${R.dirFsync}`);
    R.paced = await appendPaced(dir, S(60));
    console.log(`  paced 32 KiB at ${R.paced.kbPerS} kB/s, fsync every 1 s: ${fmt(R.paced.sync)}`);
    for (const chunk of [65536, 1048576]) for (const m of ['fsyncSync', 'fdatasyncSync', 'filehandle.sync']) {
      const r = await appendFlat(dir, chunk, m, S(15), 1024 * 1048576);
      R.append.push(r);
      console.log(`  flat out ${chunk / 1024} KiB + ${m}: ${r.mbPerS} MB/s; sync ${fmt(r.sync)}`);
    }
    for (const size of [100, 1024, 4096]) {
      const r = await stateRenames(dir, size, 10000, S(90));
      R.state.push(r);
      console.log(`  state ${size} B x ${r.renames}: write+fsync+close ${fmt(r.write)}\n      rename ${fmt(r.rename)}\n      errors ${JSON.stringify(r.errors)}, renames retried ${r.retriedRenames} (most retries ${r.maxRetries}), content ok ${r.contentOk}`);
    }
    for (const kind of ['node-poll', 'ps-poll']) {
      fs.writeFileSync(path.join(dir, 'state.json'), '{}');
      const c = startReader(kind, path.join(dir, 'state.json')); children.push(c);
      await sleep(kind === 'ps-poll' ? 3000 : 500);
      const r = await stateRenames(dir, 1024, 10000, S(45));
      try { c.kill(); } catch { /* gone */ } spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
      R.readers.push({ kind, ...r });
      console.log(`  with reader ${kind}, 1 KiB x ${r.renames}: rename ${fmt(r.rename)}\n      errors ${JSON.stringify(r.errors)}, renames retried ${r.retriedRenames} (most retries ${r.maxRetries}), content ok ${r.contentOk}`);
    }
    R.holder = await holderCase(dir, 2000);
    console.log(`  holder without FileShare.Delete for 2 s: rename waited ${R.holder.waitedMs} ms over ${R.holder.tries} tries, errors ${JSON.stringify(R.holder.errors)}, succeeded ${R.holder.succeeded}`);
  } finally {
    cleanup();
    await sleep(300);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
    R.removed = !fs.existsSync(dir);
    console.log(`  folder removed: ${R.removed}`);
  }
}
if (flag('--json')) fs.writeFileSync(flag('--json'), JSON.stringify(out, null, 1));
