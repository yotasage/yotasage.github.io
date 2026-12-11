// Discovery on the Ethernet port only (bound to its address so nothing reaches the Wi-Fi/campus network).
// 1) VXI-11 portmapper GETPORT broadcast, 2) mDNS PTR queries for LXI/SCPI services, 3) passive DHCP listener.
import dgram from 'node:dgram';
import os from 'node:os';

// Usage: node discover.mjs [local IPv4 of the instrument-side adapter] [broadcast list] [seconds]
// Without an address it picks the first link-local (169.254.x.x) IPv4 adapter, which is what Windows gives a port
// on a switch with no DHCP server. Binding to it keeps every packet off the other networks (Wi-Fi, campus).
const auto = Object.values(os.networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && a.address.startsWith('169.254.'));
const LOCAL = process.argv[2] || auto?.address;
if (!LOCAL) { console.log('No link-local adapter found: pass the local address of the instrument network.'); process.exit(1); }
const BCASTS = (process.argv[3] || '255.255.255.255,169.254.255.255').split(',');
const SECONDS = Number(process.argv[4] || 12);
const seen = new Map();
const note = (k, v) => { if (!seen.has(k)) { seen.set(k, v); console.log(k, v); } };

// --- VXI-11 portmapper broadcast
const rpc = Buffer.alloc(56);
let o = 0; const u32 = (v) => { rpc.writeUInt32BE(v >>> 0, o); o += 4; };
u32(0x12345678); u32(0); u32(2); u32(100000); u32(2); u32(3); // xid, CALL, rpcvers, prog, vers, GETPORT
u32(0); u32(0); u32(0); u32(0); // cred, verf AUTH_NULL
u32(0x0607af); u32(1); u32(6); u32(0); // VXI-11 core, v1, TCP
const pm = dgram.createSocket('udp4');
pm.on('message', (m, r) => {
  const port = m.length >= 28 ? m.readUInt32BE(24) : -1;
  note(`VXI-11 reply from ${r.address}`, `core port ${port}`);
});
pm.bind(0, LOCAL, () => {
  pm.setBroadcast(true);
  const send = () => BCASTS.forEach((b) => pm.send(rpc, 111, b));
  send(); setTimeout(send, 3000); setTimeout(send, 7000);
});

// --- mDNS
const names = ['_lxi._tcp.local', '_scpi-raw._tcp.local', '_vxi-11._tcp.local', '_http._tcp.local', '_hislip._tcp.local'];
const q = [];
const hdr = Buffer.alloc(12); hdr.writeUInt16BE(names.length, 4); q.push(hdr);
for (const n of names) {
  for (const lab of n.split('.')) { q.push(Buffer.from([lab.length])); q.push(Buffer.from(lab)); }
  const t = Buffer.alloc(5); t.writeUInt16BE(12, 1); t.writeUInt16BE(1, 3); q.push(t);
}
const mq = Buffer.concat(q);
const md = dgram.createSocket({ type: 'udp4', reuseAddr: true });
md.on('message', (m, r) => {
  if (r.address === LOCAL) return;
  const txt = m.toString('latin1').replace(/[^\x20-\x7e]+/g, ' ').trim().slice(0, 200);
  note(`mDNS from ${r.address}`, txt);
});
md.bind(5353, () => {
  try { md.addMembership('224.0.0.251', LOCAL); md.setMulticastInterface(LOCAL); } catch (e) { console.log('mDNS join failed', e.message); }
  const send = () => md.send(mq, 5353, '224.0.0.251');
  send(); setTimeout(send, 4000);
});

// --- passive DHCP (instruments waiting for a DHCP server broadcast DISCOVER to port 67)
const dh = dgram.createSocket({ type: 'udp4', reuseAddr: true });
dh.on('message', (m) => {
  if (m.length < 240) return;
  const mac = [...m.subarray(28, 34)].map((b) => b.toString(16).padStart(2, '0')).join(':');
  let host = '';
  for (let i = 240; i < m.length && m[i] !== 255;) { const t = m[i], l = m[i + 1]; if (t === 12) host = m.subarray(i + 2, i + 2 + l).toString(); if (t === 0) { i++; continue; } i += 2 + l; }
  note(`DHCP request from MAC ${mac}`, `hostname "${host}"`);
});
dh.on('error', (e) => console.log('DHCP listener:', e.message));
dh.bind(67, () => dh.setBroadcast(true));

setTimeout(() => { console.log(`done after ${SECONDS} s, ${seen.size} findings`); process.exit(0); }, SECONDS * 1000);
