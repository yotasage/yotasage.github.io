// B-SOAK (performance.md, S6b): two pages of the real serial monitor side by side in headless Edge, each in its own
// context with the fake Web Serial:
//  - hose: the fire hose at a tenth of its speed (fakeSerial `clockScale` 0.1: 1 500 lines/s, 100 kB/s) with B-RATE-LOG's
//    four loggers (raw, text, CSV with 3 captures, filtered JSON lines) into the browser journal;
//  - lab: the lab board at 1 line/s with four loggers (raw, text, the temperature CSV, JSON lines of "not ready").
// Every SAMPLE minutes: page + worker memory after a GC (ui-perf.mjs `memory`), 5 s of frame intervals, the lines and
// each logger's counts. At the end the ports close and each page checks: every kept hose line equal to its sequence's
// line and the backlog; each logger's records against the lines (raw bytes = lines × 67); memory flat after the store's
// limit (hose) and the lab page's growth extrapolated to 24 h (B-MEM ≤ 50 MB a day); frames no slower at the end.
//   node soak.mjs <base URL> [--hose-min 120] [--lab-min 120] [--sample 5]
// A base URL is required (a `next start` of the current build; the harness lock held around it).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { devicesBundle, launchEdge, printSummary, record, ROOT } from './lib.mjs';
import { f1, openArea, pct, startFrames, stopFrames, waitFor } from './ui-lib.mjs';
import { memory, verifyHose } from './ui-perf.mjs';

const G = 'soak';
const arg = (name, d) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!/^http/.test(base)) {
  console.log('usage: node soak.mjs <base URL> [--hose-min 120] [--lab-min 120] [--sample 5]');
  process.exit(2);
}
const HOSE_MIN = arg('--hose-min', 120), LAB_MIN = arg('--lab-min', 120), SAMPLE = arg('--sample', 5);
const LOG = join(ROOT, '.local', 'serial-soak.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = performance.now();

const HOSE_LOGGERS = [
  { name: 'hose-raw', format: 'raw' },
  { name: 'hose-text', format: 'text' },
  { name: 'hose-csv', format: 'csv', capture: { kind: 'regex', pattern: String.raw`^(?<seq>\d{10}) (?<head>[A-Za-z0-9]{3})\S{49}(?<tail>[A-Za-z0-9]{3})$` }, columns: ['time', 'seq', 'head', 'tail'] },
  { name: 'hose-json', format: 'json', rule: { steps: [{ kind: 'include', text: String.raw`^\d{9}[05] `, regex: true }] }, capture: { kind: 'regex', pattern: String.raw`^(?<seq>\d{10}) ` }, columns: ['time', 'seq'] },
];
const LAB_LOGGERS = [
  { name: 'lab-raw', format: 'raw' },
  { name: 'lab-text', format: 'text' },
  { name: 'lab-temp', format: 'csv', capture: { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` }, columns: ['time', 'temp'] },
  { name: 'lab-notready', format: 'json', rule: { steps: [{ kind: 'include', text: 'not ready' }] }, columns: ['time', 'line'] },
];

/** A page with one fake port (`port`), connected through the port menu, and `loggers` added and started on it. */
async function setUp(browser, port, loggers) {
  const { context, page } = await openArea(browser, base, G, { bundle: devicesBundle(), fake: { ports: [{ granted: true, ...port }] } });
  await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
  await page.evaluate(() => window.__fakeSerial.choose(0));
  await page.click('[data-testid=serial-port-menu]');
  await page.click('[data-testid=serial-menu-connect]');
  const id = await waitFor(page, () => page.evaluate(() => window.__serial.sources().find((s) => s.kind === 'port')?.id ?? null), 15000);
  if (!id) throw new Error(`${port.device}: the port did not open`);
  for (const spec of loggers) await page.evaluate((s) => window.__serialLoggers.api.addSpec(s, true), spec);
  const ok = await waitFor(page, () => page.evaluate((n) => Object.values(window.__serialLoggers.infos()).filter((x) => x.state === 'running').length >= n, loggers.length), 15000);
  if (!ok) throw new Error(`${port.device}: the loggers did not start: ${JSON.stringify(await page.evaluate(() => window.__serialLoggers.infos()))}`);
  return { context, page, id };
}

const counts = (p) => p.page.evaluate((id) => {
  const m = window.__serial.client.mirrors.get(id);
  const infos = Object.values(window.__serialLoggers.infos()).map((x) => ({ name: x.name, state: x.state, pause: x.pause, lines: x.lines, records: x.records, bytes: x.bytes, files: x.files }));
  return { first: m.first, end: m.end, state: m.state.kind, infos };
}, p.id);

async function sample(browser, p, min) {
  await startFrames(p.page);
  await sleep(5000);
  const fr = await stopFrames(p.page);
  const mem = await memory(browser, p.page);
  const c = await counts(p);
  return { min, mem: mem.total, page: mem.page, worker: mem.worker, frameP95: pct(fr, 95), frameMax: Math.max(...fr), ...c };
}

const browser = await launchEdge();
const log = { started: new Date().toISOString(), hoseMin: HOSE_MIN, labMin: LAB_MIN, hose: [], lab: [] };
const save = () => {
  mkdirSync(join(ROOT, '.local'), { recursive: true });
  writeFileSync(LOG, JSON.stringify(log, null, 1));
};
let hose = null, lab = null;
try {
  hose = await setUp(browser, { device: 'fire-hose', clockScale: 0.1 }, HOSE_LOGGERS);
  lab = await setUp(browser, { device: 'lab-board' }, LAB_LOGGERS);
  const start = performance.now();
  const until = Math.max(HOSE_MIN, LAB_MIN);
  let hoseDone = false, labDone = false;
  for (let k = 0; ; k++) {
    const min = (performance.now() - start) / 60000;
    if (!hoseDone) log.hose.push(await sample(browser, hose, min));
    if (!labDone) log.lab.push(await sample(browser, lab, min));
    save();
    const h = log.hose[log.hose.length - 1], l = log.lab[log.lab.length - 1];
    console.log(`${f1(min)} min: hose ${h.end} lines, ${f1(h.mem)} MB, frames p95 ${f1(h.frameP95)}; lab ${l.end} lines, ${f1(l.mem)} MB`);
    if (!hoseDone && min >= HOSE_MIN) {
      hoseDone = true;
      await hose.page.evaluate((id) => window.__serial.client.closeSource(id), hose.id);
    }
    if (!labDone && min >= LAB_MIN) {
      labDone = true;
      await lab.page.evaluate((id) => window.__serial.client.closeSource(id), lab.id);
    }
    if (min >= until) break;
    const next = start + (k + 1) * SAMPLE * 60000;
    await sleep(Math.max(1000, next - performance.now()));
  }

  // The hose: every kept line, the backlog, every logger complete, memory flat after the limit, frames steady.
  await sleep(5000);
  const hc = await counts(hose);
  const v = await verifyHose(hose.page, [[hc.first, hc.end]], hose.id, 1.5);
  log.hoseEnd = { counts: hc, verify: v };
  // The loggers start a moment after the port opens (they need it shown), so each sees the lines from L0 on.
  const by = Object.fromEntries(hc.infos.map((x) => [x.name, x]));
  const seen = by['hose-text']?.lines ?? 0, L0 = hc.end - seen;
  const fives = (a, b) => Math.floor((b - 1) / 5) - Math.floor((a - 1) / 5);
  const want = { 'hose-raw': ['bytes', seen * 67], 'hose-text': ['records', seen], 'hose-csv': ['records', seen], 'hose-json': ['records', fives(L0 + v.off, hc.end + v.off)] };
  const logs = hc.infos.map((x) => `${x.name} ${x[want[x.name][0]]}/${want[x.name][1]} ${want[x.name][0]}${x.pause ? ` paused ${x.pause}` : ''}`);
  const complete = hc.infos.length === 4 && L0 >= 0 && L0 < 20000 && hc.infos.every((x) => x[want[x.name][0]] === want[x.name][1] && !x.pause);
  record(G, `B-SOAK hose: ${HOSE_MIN} min at 100 kB/s, every kept line and every log complete`, v.bad < 0 && v.checked === hc.end - hc.first && complete,
    `${hc.end} lines (${f1((hc.end * 67) / 1e6)} MB), ${v.checked} kept and equal${v.bad >= 0 ? `, differs at ${v.bad}` : ''}; backlog ${f1(v.backlog[0])} ms; loggers from line ${L0}: ${logs.join('; ')}`);
  const full = log.hose.filter((s) => s.first > 0);
  const after = full.length ? full[0] : null, last = log.hose[log.hose.length - 2] ?? log.hose[log.hose.length - 1];
  const grow = after ? last.mem - after.mem : NaN;
  record(G, 'B-SOAK hose: memory flat after the store\'s limit (≤ 25 MB growth)', !!after && grow <= 25,
    after ? `${f1(after.mem)} MB at ${f1(after.min)} min (store full) → ${f1(last.mem)} MB at ${f1(last.min)} min (${grow >= 0 ? '+' : ''}${f1(grow)} MB); peak ${f1(Math.max(...log.hose.map((s) => s.mem)))} MB` : 'the store never reached its limit');
  const fr0 = log.hose.slice(0, 3).map((s) => s.frameP95), fr1 = log.hose.slice(-4, -1).map((s) => s.frameP95);
  record(G, 'B-SOAK hose: no growth in frame time', Math.max(...fr1) <= Math.max(Math.max(...fr0) + 2, 20),
    `frames p95 first ${fr0.map(f1).join(', ')} ms, last ${fr1.map(f1).join(', ')} ms; worst max ${f1(Math.max(...log.hose.map((s) => s.frameMax)))} ms`);

  // The lab board: every logger against the lines, growth per day.
  const lc = await counts(lab);
  const lby = Object.fromEntries(lc.infos.map((x) => [x.name, x]));
  const lseen = lby['lab-text']?.lines ?? 0;
  const lines = await lab.page.evaluate(async ([id, from]) => {
    const m = window.__serial.client.mirrors.get(id);
    m.want(from, m.end);
    for (let k = 0; k < 500 && !(m.has(from) && m.has(m.end - 1)); k++) await new Promise((r) => setTimeout(r, 10));
    let temp = 0, notReady = 0, bytes = 0, missing = 0;
    const enc = new TextEncoder();
    for (let n = from; n < m.end; n++) {
      if (!m.has(n)) { missing++; continue; }
      const t = m.text(n);
      bytes += enc.encode(t).length + 2;
      if (/T1 -?\d+(?:\.\d+)? C/.test(t)) temp++;
      if (t.includes('not ready')) notReady++;
    }
    return { temp, notReady, bytes, missing, first: m.first, end: m.end, from };
  }, [lab.id, lc.end - lseen]);
  const lwant = { 'lab-raw': ['bytes', lines.bytes], 'lab-text': ['records', lseen], 'lab-temp': ['records', lines.temp], 'lab-notready': ['records', lines.notReady] };
  const lcomplete = lc.infos.length === 4 && lines.first <= lines.from && lines.missing === 0 && lc.infos.every((x) => x[lwant[x.name][0]] === lwant[x.name][1] && !x.pause);
  record(G, `B-SOAK lab: ${LAB_MIN} min at 1 line/s, every log complete`, lcomplete,
    `${lines.end} lines, the loggers' from line ${lines.from}; ${lc.infos.map((x) => `${x.name} ${x[lwant[x.name][0]]}/${lwant[x.name][1]} ${lwant[x.name][0]}${x.pause ? ` paused ${x.pause}` : ''}`).join('; ')}`);
  const l0 = log.lab[1] ?? log.lab[0], l1 = log.lab[log.lab.length - 2] ?? log.lab[log.lab.length - 1];
  const perDay = ((l1.mem - l0.mem) / Math.max(1e-9, l1.min - l0.min)) * 60 * 24;
  record(G, 'B-SOAK lab and B-MEM: growth at 1 line/s ≤ 50 MB a day (extrapolated)', perDay <= 50,
    `${f1(l0.mem)} MB at ${f1(l0.min)} min → ${f1(l1.mem)} MB at ${f1(l1.min)} min: ${f1(perDay)} MB a day; frames p95 ${f1(l0.frameP95)} → ${f1(l1.frameP95)} ms`);
} catch (e) {
  record(G, 'B-SOAK ran to the end', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '));
} finally {
  save();
  for (const p of [hose, lab]) if (p) await p.context.close().catch(() => {});
  await browser.close().catch(() => {});
}
process.exit(printSummary(t0) ? 1 : 0);
