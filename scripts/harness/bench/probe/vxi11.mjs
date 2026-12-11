// Minimal VXI-11 client test: node vxi11.mjs <ip> [hold5025 0|1] "*IDN?"
// Optionally holds a raw-socket session on 5025 open at the same time to see whether both work concurrently.
import net from 'node:net';
const [ip, hold = '0', cmd = '*IDN?'] = process.argv.slice(2);
let xid = 1;
function rpcCall(sock, prog, vers, proc, body) {
  return new Promise((res, rej) => {
    const h = Buffer.alloc(40); let o = 0; const w = (v) => { h.writeUInt32BE(v >>> 0, o); o += 4; };
    w(xid++); w(0); w(2); w(prog); w(vers); w(proc); w(0); w(0); w(0); w(0);
    const msg = Buffer.concat([h, body]);
    const rm = Buffer.alloc(4); rm.writeUInt32BE((0x80000000 | msg.length) >>> 0);
    let buf = Buffer.alloc(0);
    const on = (d) => { buf = Buffer.concat([buf, d]); if (buf.length >= 4) { const len = buf.readUInt32BE(0) & 0x7fffffff; if (buf.length >= 4 + len) { sock.off('data', on); clearTimeout(t); res(buf.subarray(4 + 24, 4 + len)); } } };
    const t = setTimeout(() => { sock.off('data', on); rej(new Error('rpc timeout')); }, 5000);
    sock.on('data', on); sock.write(Buffer.concat([rm, msg]));
  });
}
const u = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
const xstr = (s) => { const d = Buffer.from(s); const pad = (4 - (d.length % 4)) % 4; return Buffer.concat([u(d.length), d, Buffer.alloc(pad)]); };
const connect = (port) => new Promise((res, rej) => { const s = net.createConnection({ host: ip, port }); s.once('connect', () => res(s)); s.once('error', rej); setTimeout(() => rej(new Error('connect timeout ' + port)), 4000); });

let raw;
if (hold === '1') { raw = await connect(5025); console.log('holding raw socket 5025 open'); }
const v = await connect(1024);
const cl = await rpcCall(v, 0x0607af, 1, 10, Buffer.concat([u(1234, 0, 0), xstr('inst0')]));
const err = cl.readUInt32BE(0), lid = cl.readUInt32BE(4), maxRecv = cl.readUInt32BE(12);
console.log(`create_link error=${err} lid=${lid} maxRecvSize=${maxRecv}`);
const t0 = performance.now();
const wr = await rpcCall(v, 0x0607af, 1, 11, Buffer.concat([u(lid, 3000, 0, 8), xstr(cmd + '\n')]));
const rd = await rpcCall(v, 0x0607af, 1, 12, u(lid, 0x10000, 3000, 0, 0, 0));
const rerr = rd.readUInt32BE(0), len = rd.readUInt32BE(8);
console.log(`VXI-11 ${cmd} write err=${wr.readUInt32BE(0)} read err=${rerr} -> ${JSON.stringify(rd.subarray(12, 12 + len).toString().trimEnd())} (${(performance.now() - t0).toFixed(0)} ms)`);
if (raw) { raw.write('*IDN?\n'); raw.once('data', (d) => { console.log('raw 5025 still answers:', d.toString().trim()); done(); }); setTimeout(() => { console.log('raw 5025 no answer'); done(); }, 3000); } else done();
async function done() { await rpcCall(v, 0x0607af, 1, 23, u(lid)).catch(() => {}); v.destroy(); raw?.destroy(); process.exit(0); }
