// Measure and (optionally) set HMC8012 clocks against this PC's clock.
// node clock.mjs measure <ip> [ip ...]        -> offset of each meter's clock (meter - PC) to about +-25 ms
// node clock.mjs set <ip> [ip ...]            -> sets every meter at the same instant on a whole PC second, then measures
// The meter's clock has whole seconds only (SYST:TIME? -> "h,m,s"); its offset is found from when the seconds tick over.
import net from 'node:net';

const [mode, ...ips] = process.argv.slice(2);
const open = (ip) => new Promise((res, rej) => { const s = net.createConnection({ host: ip, port: 5025 }); s.setNoDelay(true); s.once('connect', () => res(s)); s.once('error', rej); setTimeout(() => rej(new Error('connect timeout ' + ip)), 5000); });
const ask = (s, c) => new Promise((res, rej) => { let b = ''; const on = (d) => { b += d; if (b.endsWith('\n')) { s.off('data', on); clearTimeout(t); res(b.trim()); } }; const t = setTimeout(() => { s.off('data', on); rej(new Error('timeout ' + c)); }, 3000); s.on('data', on); s.write(c + '\n'); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const secOfDay = (h, m, s) => h * 3600 + m * 60 + s;
const pcSecOfDay = (ms) => { const d = new Date(ms); return secOfDay(d.getHours(), d.getMinutes(), d.getSeconds()) + d.getMilliseconds() / 1000; };

// Poll SYST:TIME? for `ms`; every tick-over of the meter's seconds gives an estimate of its sub-second phase.
async function measure(s, ms = 4000) {
  const ticks = []; let prev = null; const end = Date.now() + ms;
  while (Date.now() < end) {
    const t0 = Date.now(); const r = await ask(s, 'SYST:TIME?'); const t1 = Date.now();
    const [h, m, sec] = r.replace(/"/g, '').split(',').map(Number);
    const cur = { v: secOfDay(h, m, sec), mid: (t0 + t1) / 2, rtt: t1 - t0 };
    if (prev && cur.v !== prev.v) {
      // the meter's second became cur.v somewhere between the two query midpoints
      const at = (prev.mid + cur.mid) / 2, unc = (cur.mid - prev.mid) / 2000;
      ticks.push({ offset: cur.v - pcSecOfDay(at), unc });
    }
    prev = cur;
  }
  if (!ticks.length) return null;
  const best = ticks.reduce((a, b) => (a.unc < b.unc ? a : b));
  const mean = ticks.reduce((a, b) => a + b.offset, 0) / ticks.length;
  return { offset: +mean.toFixed(3), bestUnc: +best.unc.toFixed(3), ticks: ticks.length };
}

const socks = await Promise.all(ips.map(open));
const idn = await Promise.all(socks.map((s) => ask(s, '*IDN?')));
const report = async (label) => {
  const res = await Promise.all(socks.map((s) => measure(s)));
  res.forEach((r, i) => console.log(`${label} ${ips[i]} (${idn[i].split(',')[2]}): meter - PC = ${r ? r.offset.toFixed(3) + ' s (+-' + r.bestUnc + ' s, ' + r.ticks + ' ticks)' : 'no tick seen'}`));
  if (res.length === 2 && res[0] && res[1]) console.log(`${label} difference between the meters: ${(res[0].offset - res[1].offset).toFixed(3)} s`);
  return res;
};

await report('before');
if (mode === 'set') {
  for (const s of socks) { const st = await ask(s, 'DATA:LOG:STAT?'); if (st.trim() !== '0') { console.log('a meter is logging: not setting its clock'); process.exit(2); } }
  // Wait until 30 ms before the next whole PC second (+1 s margin), then send the new time to all meters at once.
  const lead = 30; let target = Math.ceil((Date.now() + 1000) / 1000) * 1000;
  while (Date.now() < target - lead - 15) await sleep(5);
  while (Date.now() < target - lead) { /* spin the last few ms */ }
  const d = new Date(target);
  const cmd = `SYST:TIME ${d.getHours()},${d.getMinutes()},${d.getSeconds()}`;
  socks.forEach((s) => s.write(cmd + '\n'));
  console.log(`sent "${cmd}" at PC ${new Date(Date.now()).toISOString()} (target ${d.toISOString()})`);
  await sleep(300);
  for (const [i, s] of socks.entries()) console.log(`${ips[i]} SYST:ERR? -> ${await ask(s, 'SYST:ERR?')}`);
  await report('after');
}
for (const s of socks) { s.write('SYST:LOC\n'); }
await sleep(200); socks.forEach((s) => s.destroy());
