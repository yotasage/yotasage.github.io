// BL558: how much memory unpacking a large gzip file from OPFS into a Blob takes in Edge, four ways: A chunks gathered
// into one Blob (BL552's download), B chunks folded into Blob parts of 4 MB, C `new Response(stream).blob()` (what
// lib/bench/log/gzip.ts does since BL558), D a temporary OPFS file. Prints for each the time, the longest gap of a 5 ms
// timer, the JS heap (V8's used size and ArrayBuffer backing stores, polled every 20 ms, garbage included) before, at
// its peak and after a collection, and the private bytes of the renderers and the browser process (Windows only).
// Run against any page of the site (a secure origin for OPFS):
//   SIZE=200e6 node scripts/harness/bench/ui/measure-unpack.mjs http://127.0.0.1:3066 C B A D
// Results: docs/bench/notes-BL552.md, "Streamed downloads (BL558)".
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { launch, sleep } from './cdp.mjs';
const base = process.argv[2];
const variants = process.argv.slice(3);
const work = path.join(os.tmpdir(), 'bench-measure-unpack');
const b = await launch(work);
const priv = (pid) => {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).PrivateMemorySize64`], { encoding: 'utf8' });
  return Number(r.stdout.trim()) / 1e6;
};
try {
  const page = await b.newPage(base + '/');
  await sleep(1500);
  const procs = async () => (await page.conn.send('SystemInfo.getProcessInfo', {})).processInfo;
  const setup = `(async () => { const SIZE = ${Number(process.env.SIZE ?? 50e6)};
    const root = await navigator.storage.getDirectory();
    const w = await (await root.getFileHandle('measure.gz', { create: true })).createWritable();
    const cs = new CompressionStream('gzip');
    const done = cs.readable.pipeTo(w);
    const wr = cs.writable.getWriter();
    let x = 12345, n = 0; const enc = new TextEncoder();
    while (n < SIZE) { let s = ''; for (let i = 0; i < 2000; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; s += '2026-12-17T01:02:03.' + (x % 1000) + 'Z RX ' + (x >>> 8).toString(16) + ' value ' + ((x % 100000) / 7).toFixed(5) + '\\n'; }
      const b = enc.encode(s); n += b.length; await wr.write(b); }
    await wr.close(); await done;
    const f = await (await root.getFileHandle('measure.gz')).getFile();
    return { plain: n, gz: f.size };
  })()`;
  console.log('setup', JSON.stringify(await page.eval(setup)));
  const code = {
    A: `const parts = []; const r = s.getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); if ((k += value.length) >= 262144) { k = 0; await tick(); } } out = new Blob(parts);`,
    B: `const parts = []; let held = [], heldBytes = 0; const r = s.getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; held.push(value); heldBytes += value.length; if (heldBytes >= 4194304) { parts.push(new Blob(held)); held = []; heldBytes = 0; } if ((k += value.length) >= 262144) { k = 0; await tick(); } } parts.push(new Blob(held)); out = new Blob(parts);`,
    C: `out = await new Response(s).blob();`,
    D: `const h = await root.getFileHandle('measure.out', { create: true }); const w = await h.createWritable(); const r = s.getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; await w.write(value); if ((k += value.length) >= 262144) { k = 0; await tick(); } } await w.close(); out = await h.getFile();`,
  };
  for (const v of variants) {
    await page.send('HeapProfiler.collectGarbage', {}).catch(() => {});
    await page.send('HeapProfiler.enable', {}).catch(() => {});
    await page.send('HeapProfiler.collectGarbage', {});
    const ps = await procs();
    const rend = ps.filter((p) => p.type === 'renderer').map((p) => p.id);
    const brow = ps.filter((p) => p.type === 'browser').map((p) => p.id);
    const h0 = await page.send('Runtime.getHeapUsage', {});
    const base0 = { r: rend.map(priv), b: brow.map(priv) };
    let peak = 0; let polling = true;
    const poll = (async () => { while (polling) { const h = await page.send('Runtime.getHeapUsage', {}).catch(() => null); if (h) peak = Math.max(peak, h.usedSize + (h.backingStorageSize ?? 0)); await sleep(20); } })();
    let peakR = 0; const pollR = (async () => { while (polling) { for (const id of rend) peakR = Math.max(peakR, priv(id)); await sleep(50); } })();
    const t0 = Date.now();
    const res = await page.eval(`(async () => { const root = await navigator.storage.getDirectory(); const tick = () => new Promise((r) => setTimeout(r, 0)); let k = 0, out; let last = performance.now(), gap = 0; const iv = setInterval(() => { const t = performance.now(); gap = Math.max(gap, t - last); last = t; }, 5);
      const s = (await (await root.getFileHandle('measure.gz')).getFile()).stream().pipeThrough(new DecompressionStream('gzip'));
      ${code[v]} window.__held = out; clearInterval(iv); return out.size + ' (longest 5 ms timer gap ' + gap.toFixed(0) + ' ms)'; })()`);
    const ms = Date.now() - t0;
    polling = false; await poll; await pollR;
    await page.send('HeapProfiler.collectGarbage', {});
    await sleep(500);
    const h1 = await page.send('Runtime.getHeapUsage', {});
    const held = { r: rend.map(priv), b: brow.map(priv) };
    const keys = Object.keys(h0).join(',');
    console.log(`${v}: ${res} B in ${ms} ms; JS heap (used+backing) before ${((h0.usedSize + (h0.backingStorageSize ?? 0)) / 1e6).toFixed(1)} MB, peak ${(peak / 1e6).toFixed(1)} MB, after GC with the Blob held ${((h1.usedSize + (h1.backingStorageSize ?? 0)) / 1e6).toFixed(1)} MB [${keys}]; renderer private ${base0.r.map((x) => x.toFixed(0))} -> peak ${peakR.toFixed(0)} -> held ${held.r.map((x) => x.toFixed(0))} MB; browser ${base0.b.map((x) => x.toFixed(0))} -> held ${held.b.map((x) => x.toFixed(0))} MB`);
    await page.eval(`(async () => { window.__held = null; try { await (await navigator.storage.getDirectory()).removeEntry('measure.out'); } catch {} return 1; })()`);
    await page.send('HeapProfiler.collectGarbage', {});
    await sleep(1500);
  }
} finally {
  await b.close();
}
