// node conc.mjs <ip>: (1) FETC? for 4 s, count distinct values; (2) hold connection A, start B, close A after 2 s, see when B connects/answers.
import net from 'node:net';
const ip = process.argv[2];
const conn = (label) => { const s = net.createConnection({ host: ip, port: 5025 }); s.setNoDelay(true); s.t0 = performance.now(); s.on('error', (e) => console.log(label, 'error', e.message)); return s; };
const ask = (s, c, ms = 3000) => new Promise((res, rej) => { let b = ''; const on = (d) => { b += d; if (b.endsWith('\n')) { s.off('data', on); clearTimeout(t); res(b.trim()); } }; const t = setTimeout(() => { s.off('data', on); rej(new Error('timeout')); }, ms); s.on('data', on); s.write(c + '\n'); });
const a = conn('A'); await new Promise((r) => a.once('connect', r));
const vals = []; const end = performance.now() + 4000;
while (performance.now() < end) vals.push(await ask(a, 'FETC?'));
const changes = vals.filter((v, i) => i && v !== vals[i - 1]).length;
console.log(`FETC?: ${vals.length} polls in 4 s, ${new Set(vals).size} distinct, ${changes} changes -> ~${(changes / 4).toFixed(1)} new readings/s`);
const b = conn('B');
b.once('connect', () => { console.log(`B connected after ${(performance.now() - b.t0).toFixed(0)} ms`); ask(b, '*IDN?', 8000).then((r) => { console.log(`B answered after ${(performance.now() - b.t0).toFixed(0)} ms: ${r}`); b.destroy(); process.exit(0); }, (e) => { console.log('B', e.message); process.exit(0); }); });
setTimeout(() => { console.log('closing A at 2000 ms'); a.end(); }, 2000);
setTimeout(() => { console.log('B never connected within 15 s'); process.exit(0); }, 15000);
