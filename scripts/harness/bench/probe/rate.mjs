// node rate.mjs <ip> <n> <nodelay 0|1> "QUERY?"  -> per-query round-trip statistics; also tries a 2nd concurrent connection.
import net from 'node:net';
const [ip, nArg, nd, q = 'FETC?'] = process.argv.slice(2);
const n = Number(nArg) || 50;
const open = () => new Promise((res, rej) => { const s = net.createConnection({ host: ip, port: 5025 }); s.setNoDelay(nd === '1'); s.once('connect', () => res(s)); s.once('error', rej); setTimeout(() => rej(new Error('connect timeout')), 4000); });
const ask = (s, c) => new Promise((res, rej) => { let b = ''; const on = (d) => { b += d; if (b.endsWith('\n')) { s.off('data', on); clearTimeout(t); res(b.trim()); } }; const t = setTimeout(() => { s.off('data', on); rej(new Error('timeout')); }, 4000); s.on('data', on); s.write(c + '\n'); });
const s = await open();
const times = []; let last = '';
const t0 = performance.now();
for (let i = 0; i < n; i++) { const a = performance.now(); last = await ask(s, q); times.push(performance.now() - a); }
const tot = performance.now() - t0;
times.sort((a, b) => a - b);
console.log(`${ip} ${q} nodelay=${nd}: ${n} in ${tot.toFixed(0)} ms -> ${(n / tot * 1000).toFixed(1)}/s, median ${times[n >> 1].toFixed(1)} ms, max ${times[n - 1].toFixed(1)} ms, last ${last}`);
try { const s2 = await open(); const r = await ask(s2, '*IDN?').catch((e) => e.message); console.log('second concurrent connection:', r); s2.destroy(); } catch (e) { console.log('second concurrent connection failed:', e.message); }
s.destroy();
