// The storage rows of npm run check (S3b): Edge started by path with a fresh profile (a headed window: the native
// folder dialog needs one) and driven over CDP, the page page/storage.html on 127.0.0.1:3050 with the compiled
// lib/serial bundle.
// 1. Recovery (B-JOURNAL): the worker streams the fire hose at B-RATE through a raw and a CSV logger into the
//    journal; after a few seconds every renderer is killed (CDP SystemInfo.getProcessInfo, then process.kill:
//    TerminateProcess, as in research-storage-view 1.1); a new tab's recover.ts must find both logs intact up to a
//    batch at most 100 ms before the kill, and at least to the last batch the page had heard of.
// 2. Real folder (B-COPY): the test folder E:\repos\yotasage-serial\.local\serial-disk-test\ picked through the
//    native dialog (Win32 messages, then UI Automation for Edge's "Allow"), a part per interval and per MB up to
//    100 MB, one 10 MB part, the join; the joined file must match the journal's SHA-256. The folder is emptied and
//    removed afterwards, also on failure. When the dialog cannot be driven the row is SKIP and an OPFS stand-in runs.

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HERE, PORT, ROOT, serve, timeLimit } from './lib.mjs';

export const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9351;
export const MARKER = 'serial-storage-edge-';
export const DISK = join(ROOT, '.local', 'serial-disk-test');
const MB = 1 << 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function dialog(mode, args = {}, timeoutSec = 15) {
  const a = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(HERE, 'win', 'folder-dialog.ps1'), '-mode', mode, '-marker', MARKER, '-timeoutSec', String(timeoutSec)];
  if (args.path) a.push('-path', args.path);
  if (args.arg) a.push('-arg', args.arg);
  const r = spawnSync('powershell', a, { encoding: 'utf8', timeout: (timeoutSec + 30) * 1000 });
  return `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
}

export async function launch(profile) {
  const { chromium } = await import('playwright-core');
  const proc = spawn(EDGE, [`--user-data-dir=${profile}`, `--remote-debugging-port=${CDP_PORT}`, '--no-first-run', '--no-default-browser-check',
    '--window-size=1100,800', '--disable-sync', '--disable-features=msEdgeWelcomePage,msUndersideButton,msImplicitSignin', 'about:blank'], { stdio: 'ignore' });
  const t0 = Date.now();
  for (;;) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
      return { proc, browser, context: browser.contexts()[0] };
    } catch (e) {
      if (Date.now() - t0 > 20_000) {
        proc.kill();
        throw new Error(`Edge did not start: ${e.message}`);
      }
      await sleep(300);
    }
  }
}

export async function close(e) {
  try {
    const s = await e.browser.newBrowserCDPSession();
    await timeLimit(s.send('Browser.close'), 5000, 'Browser.close');
  } catch {
    // killed below
  }
  const t0 = Date.now();
  while (e.proc.exitCode === null && Date.now() - t0 < 10_000) await sleep(200);
  if (e.proc.exitCode === null) e.proc.kill();
  dialog('kill', {}, 10);
}

async function openPage(context) {
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/storage.html`);
  await page.waitForFunction(() => typeof self.runCopy === 'function', null, { timeout: 10_000 });
  return page;
}

const ms = (x) => (x ?? NaN).toFixed(1);
const quant = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN;
};

async function recoveryRow(e, record) {
  const page = await openPage(e.context);
  const started = await timeLimit(page.evaluate(() => self.startStream()), 15_000, 'stream start');
  await sleep(4000);
  const heard = await page.evaluate(() => ({ progress: self.progress, stats: self.stats, error: self.workerError ?? null }));
  if (heard.error) throw new Error(heard.error);
  const s = await e.browser.newBrowserCDPSession();
  const { processInfo } = await s.send('SystemInfo.getProcessInfo');
  await s.detach();
  const pids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
  const tKill = Date.now();
  for (const pid of pids) {
    try {
      process.kill(pid);
    } catch {
      // already gone
    }
  }
  await sleep(2500);
  const page2 = await openPage(e.context);
  const got = await timeLimit(page2.evaluate((session) => self.recoverCheck(session), started.session), 60_000, 'recovery');
  await page2.close();
  const raw = got.raw ?? { lines: 0, intact: false };
  const csv = got.csv ?? { rows: 0, intact: false };
  const lastHeard = heard.progress.seq;
  const atKill = (tKill - started.t0) * 15;
  const lostMs = (atKill - raw.lines) / 15;
  const statuses = got.found.map((f) => `${f.logger} ${f.status}`).join(', ');
  record('storage', 'recovery: killed renderer, the journal intact to the last batch (B-JOURNAL)',
    got.found.length === 2 && got.found.every((f) => f.status === 'interrupted') && raw.intact && csv.intact && raw.lines >= lastHeard && csv.rows >= lastHeard && lostMs <= 100 && !got.heldMine,
    `${pids.length} renderers killed ${((tKill - started.t0) / 1000).toFixed(1)} s in; found ${statuses}; raw ${raw.lines} lines intact=${raw.intact}, CSV ${csv.rows} rows intact=${csv.intact}; last batch the page heard ${lastHeard}; lost ≤ ${lostMs.toFixed(0)} ms of data (stream position at the kill minus kept, kill latency included)`);
  const st = heard.stats;
  record('storage', 'journal: flush and write cost per batch at B-RATE (≤ 2 ms)', !!st && st.flushP95 <= 2 && st.writeP95 <= 2,
    st ? `${st.flushes} flushes: median ${ms(st.flushP50)}, p95 ${ms(st.flushP95)}, longest ${ms(st.flushMax)} ms; ${st.writes} writes: p95 ${ms(st.writeP95)}, longest ${ms(st.writeMax)} ms (write ${st.writeMaxAt}); ${st.manifests} manifest writes` : 'no stats');
}

async function copyRow(e, record, { standIn }) {
  const page = await openPage(e.context);
  if (!standIn) {
    await page.click('#pick');
    const filled = dialog('fill', { path: DISK }, 20);
    let picked = await waitPicked(page, 3000);
    let allow = '';
    if (!picked) {
      allow = dialog('allow', {}, 10);
      picked = await waitPicked(page, 5000);
    }
    if (!picked || picked.error) {
      await page.close();
      return `the folder dialog could not be driven (${filled}; ${allow || 'no sheet'}; ${picked?.error ?? 'no handle'})`;
    }
  }
  const o = { standIn, intervalMs: 500, streamMs: 2100, toMB: 100, bigPartMB: 10 };
  const r = await timeLimit(page.evaluate((x) => self.runCopy(x), o), 300_000, 'disk copy');
  await page.close();
  const where = standIn ? 'OPFS stand-in' : 'E:\\…\\.local\\serial-disk-test';
  const t = r.timings;
  const near = (mb) => t.reduce((a, b) => (Math.abs(b.at - mb * MB) < Math.abs(a.at - mb * MB) ? b : a));
  const marks = [1, 10, 100].map((mb) => ({ mb, ...near(mb) }));
  const big = t[t.length - 1];
  const all = t.map((x) => x.ms);
  const p95 = quant(all, 0.95);
  record('storage', `B-COPY: a part per copy at 1, 10 and 100 MB (≤ 150 ms; ${where})`,
    marks.every((m) => m.ms <= 150) && p95 <= 150 && big.ms <= 150 && r.errors.length === 0,
    `${marks.map((m) => `${(m.at / MB).toFixed(1)} MB: ${ms(m.ms)} ms (${(m.bytes / MB).toFixed(2)} MB part)`).join('; ')}; ${t.length} copies (${r.timerParts} by the ${r.intervalMs} ms timer): median ${ms(quant(all, 0.5))}, p95 ${ms(p95)}, longest ${ms(Math.max(...all))} ms; a ${(big.bytes / MB).toFixed(1)} MB part at ${(big.at / MB).toFixed(0)} MB: ${ms(big.ms)} ms${r.errors.length ? `; errors: ${r.errors.join(' | ')}` : ''}`);
  const jr = r.joins[0];
  let same = false;
  let detail = '';
  if (standIn) {
    same = r.joinedHash === r.journalHash;
  } else {
    const names = existsSync(DISK) ? readdirSync(DISK) : [];
    const file = join(DISK, r.target);
    const hash = existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'missing';
    same = hash === r.journalHash && names.length === 1 && names[0] === r.target;
    detail = `; the folder holds ${names.join(', ') || 'nothing'}`;
  }
  record('storage', `B-COPY: the join (≤ 2 s per 100 MB) byte-identical to the journal (${where})`,
    !!jr && same && r.done && jr.fromParts && jr.ms <= 2000 * (r.journalSize / (100 * MB)) && r.lastJoin?.[0] === r.journalSize,
    jr ? `${jr.parts} parts and the rest, ${(r.journalSize / MB).toFixed(1)} MB in ${ms(jr.ms)} ms (${ms(jr.ms / (r.journalSize / (100 * MB)))} ms per 100 MB), fromParts=${jr.fromParts}; SHA-256 ${same ? 'equal' : 'DIFFERENT'} (${r.journalHash.slice(0, 12)}…)${detail}` : `no join; errors: ${r.errors.join(' | ')}`);
  return null;
}

async function waitPicked(page, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await page.evaluate(() => ({ ok: !!self.picked, error: self.pickError }));
    if (s.ok) return s;
    if (s.error) return s;
    await sleep(200);
  }
  return null;
}

/** Adds the storage rows; `bundle` is the compiled lib/serial (lib.mjs bundleSerial). */
export async function runStorage(bundle, record) {
  if (!existsSync(EDGE)) {
    record('storage', 'Edge by path', null, `SKIP: ${EDGE} is missing`);
    return;
  }
  const profile = mkdtempSync(join(tmpdir(), MARKER));
  const server = await serve(join(HERE, 'page'), PORT, { '/serial-lib.js': bundle });
  let e = null;
  try {
    e = await launch(profile);
    try {
      await recoveryRow(e, record);
    } catch (err) {
      record('storage', 'recovery: killed renderer, the journal intact to the last batch (B-JOURNAL)', false, String(err));
    }
    rmSync(DISK, { recursive: true, force: true });
    mkdirSync(DISK, { recursive: true });
    try {
      const skip = await copyRow(e, record, { standIn: false });
      if (skip) {
        record('storage', 'B-COPY: the real folder', null, `SKIP: ${skip}`);
        await copyRow(e, record, { standIn: true });
      }
    } catch (err) {
      record('storage', 'B-COPY: the real folder', false, String(err));
    }
  } catch (err) {
    record('storage', 'Edge by path', false, String(err));
  } finally {
    if (e) await close(e);
    else dialog('kill', {}, 10);
    rmSync(DISK, { recursive: true, force: true });
    for (let i = 0; i < 10 && existsSync(profile); i++) {
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        await sleep(500);
      }
    }
    await new Promise((resolve) => server.close(resolve));
  }
}
