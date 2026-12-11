// Minimal raw-socket SCPI probe: node scpi.mjs <ip> [port] "CMD1" "CMD2?" ...
// Queries (ending in ?) wait for a newline-terminated reply or an IEEE 488.2 definite block.
import net from 'node:net';
import fs from 'node:fs';

const [ip, portArg, ...cmds] = process.argv.slice(2);
const port = Number(portArg) || 5025;
const sock = net.createConnection({ host: ip, port, timeout: 8000 });
let buf = Buffer.alloc(0);
let waiter = null;
sock.on('data', (d) => { buf = Buffer.concat([buf, d]); waiter?.(); });
sock.on('timeout', () => { console.log('socket timeout'); sock.destroy(); process.exit(2); });
sock.on('error', (e) => { console.log('error', e.message); process.exit(1); });

function complete() {
  if (buf.length && buf[0] === 0x23) { // '#'
    const n = buf[1] - 48; if (buf.length < 2 + n) return -1;
    const len = Number(buf.subarray(2, 2 + n).toString());
    const end = 2 + n + len; return buf.length >= end ? end + (buf[end] === 10 ? 1 : 0) : -1;
  }
  const i = buf.indexOf(10); return i < 0 ? -1 : i + 1;
}
const reply = (ms = 6000) => new Promise((res, rej) => {
  const t = setTimeout(() => { waiter = null; rej(new Error('timeout')); }, ms);
  const check = () => { const e = complete(); if (e >= 0) { clearTimeout(t); waiter = null; const r = buf.subarray(0, e); buf = buf.subarray(e); res(r); } };
  waiter = check; check();
});

sock.on('connect', async () => {
  for (const c of cmds) {
    const t0 = performance.now();
    sock.write(c + '\n');
    if (!c.includes('?')) { console.log(`> ${c}`); continue; }
    try {
      const r = await reply(c.startsWith("HCOP") ? 15000 : Number(process.env.QT || 6000));
      const ms = (performance.now() - t0).toFixed(0);
      if (r[0] === 0x23) {
        const f = `${ip.replace(/\./g, '_')}_${Date.now()}.bin`; fs.writeFileSync(f, r); // written to the current folder: run from a scratch folder, never commit instrument output
        console.log(`> ${c}  <- block ${r.length} bytes in ${ms} ms, head ${JSON.stringify(r.subarray(0, 16).toString('latin1'))} saved ${f}`);
      } else console.log(`> ${c}  <- ${JSON.stringify(r.toString().trimEnd())} (${ms} ms)`);
    } catch (e) { console.log(`> ${c}  <- ${e.message}`); }
  }
  sock.end(); setTimeout(() => process.exit(0), 200);
});
