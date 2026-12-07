// O3c: Send to FFT and the FFT tool show what runs, how far it is and about how long is left (milestones-2.md O3;
// the owner, 2026-12-07). Area "waits3" (and "waits3nb", the Norwegian words):
// - gen-10M-4ch (10 M samples) sent whole with Advanced: the plotter's status line and the dialog's busy note say
//   "Preparing CH1 for the FFT tool (10.0 M samples)" with a rising share (the core slowed as on a slow machine, else
//   the copy takes about 0.1 s and shows nothing), with Cancel in the dialog; then "Opening the FFT tool with CH1" until
//   the new tab took the send; the FFT tab says "Receiving CH1 from the plotter (80 MB)", then computes the spectrum
//   and shows it;
// - a second send cancelled in the dialog: "Send to FFT cancelled", nothing reaches the FFT tab, the core idle;
// - a 40 MB WAV (10 M float32 samples) opened in the FFT tool (its reads slowed as on a slow disk): "Reading
//   waits3-40MB.wav (40 MB)" with "x MB of 40 MB" rising; then a long Welch analysis (75 % overlap, segments of
//   2^19) shows "Computing the Welch spectrum of …", "segment n of m" rising and a time left within a factor of two of
//   the time it then took;
// - a small file in the FFT tool: nothing shown.
import { writeFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OUT, expect, note, section, skip } from './lib.mjs';
import { choose, closeArea, openArea, openFiles, readState, session, waitFor, whenIdle } from './ui-lib.mjs';

const W = {
  en: {
    prep: /^Preparing .+ for the FFT tool \(10\.0 M samples\)…$/, open: /^Opening the FFT tool with .+…$/, recv: /^Receiving .+ from the plotter \(80 MB\)…$/,
    cancelled: 'Send to FFT cancelled; nothing was sent.', read: /^Reading waits3-40MB\.wav \(40 MB\)…$/, of: /^[\d.]+ (kB|MB) of 40 MB$/,
    welch: /^Computing the Welch spectrum of waits3-40MB\.wav…$/, seg: /^segment \d+ of \d+$/,
  },
  nb: {
    prep: /^Klargjør .+ for FFT-verktøyet \(10\.0 M sampler\)…$/, open: /^Åpner FFT-verktøyet med .+…$/, recv: /^Tar imot .+ fra plotteren \(80 MB\)…$/,
    cancelled: 'Send til FFT ble avbrutt; ingenting ble sendt.', read: /^Leser waits3-40MB\.wav \(40 MB\)…$/, of: /^[\d.]+ (kB|MB) av 40 MB$/,
    welch: /^Beregner Welch-spekteret til waits3-40MB\.wav…$/, seg: /^segment \d+ av \d+$/,
  },
};

/**
 * Records, on every page of the context from its start: the plotter's status line item, the Advanced dialog's busy
 * note and the FFT tool's wait (each change with its time; `gone` when the FFT wait leaves).
 */
function recorder() {
  const rec = { status: [], dialog: [], fft: [] };
  window.__w3 = rec;
  const push = (list, e, key) => {
    const last = list[list.length - 1];
    if (!last || key.some((k) => last[k] !== e[k])) list.push(e);
  };
  const look = () => {
    const t = performance.now();
    const s = document.querySelector('[data-testid=plotter-status-wait]');
    if (s) push(rec.status, { t, kind: s.dataset.kind, what: s.querySelector('[data-testid=plotter-status-wait-what]')?.textContent ?? '', pct: s.dataset.progress ?? '', left: s.dataset.left ?? '' }, ['kind', 'what', 'pct', 'left']);
    const d = document.querySelector('[data-testid=plotter-send-busy]');
    if (d) push(rec.dialog, { t, shown: d.dataset.shown, text: d.textContent.replace(/\s+/g, ' ').trim(), pct: d.dataset.progress, cancel: !!document.querySelector('[data-testid=plotter-send-busy-cancel]') }, ['shown', 'text', 'pct', 'cancel']);
    const f = document.querySelector('[data-testid=fft-wait]');
    if (f) push(rec.fft, { t, kind: f.dataset.kind, shown: f.dataset.shown, what: f.querySelector('[data-testid=fft-wait-what]')?.textContent ?? '', pct: f.dataset.progress, left: f.dataset.left, count: f.dataset.countText ?? '' }, ['kind', 'shown', 'what', 'pct', 'left', 'count']);
    else if (document.querySelector('[data-testid=fft-shell]')) push(rec.fft, { t, kind: 'gone' }, ['kind']);
  };
  // A popup's first document (about:blank) keeps its window when the page loads into it, so the observer is attached
  // again to the document of the moment, and a poll catches what an observer of an old document would miss.
  let seen = null;
  const watch = () => {
    if (document.documentElement && document.documentElement !== seen) {
      seen = document.documentElement;
      new MutationObserver(look).observe(seen, { subtree: true, childList: true, attributes: true, characterData: true });
    }
    look();
  };
  setInterval(watch, 30);
  watch();
}

/**
 * Slows every file read of the page (Blob.prototype.stream) by `window.__slowRead` ms per MiB, as a slow disk: a
 * 40 MB file then takes about a second, long enough to be shown.
 */
function slowReads() {
  const orig = Blob.prototype.stream;
  Blob.prototype.stream = function stream() {
    const ms = window.__slowRead;
    if (!ms) return orig.call(this);
    const src = orig.call(this).getReader();
    let since = 0;
    return new ReadableStream({
      async pull(c) {
        const { done, value } = await src.read();
        if (done) return c.close();
        since += value.length;
        if (since >= 1 << 20) {
          since = 0;
          await new Promise((r) => setTimeout(r, ms));
        }
        c.enqueue(value);
      },
      cancel(reason) {
        return src.cancel(reason);
      },
    });
  };
}

const take = (page) => page.evaluate(() => {
  const r = JSON.parse(JSON.stringify(window.__w3 ?? {}));
  for (const k of Object.keys(window.__w3 ?? {})) window.__w3[k] = [];
  return r;
});
const nowMs = (page) => page.evaluate(() => performance.now());
const nums = (list, k) => list.map((e) => e[k]).filter((v) => v !== '' && v !== undefined).map(Number);
const rising = (a) => a.every((v, i) => i === 0 || v >= a[i - 1]);
const between = (a) => a.filter((v) => v > 0 && v < 100);
const slow = (page, ms) => page.evaluate((ms) => window.__plotter?.slow(ms), ms);
const shell = (p) => p.evaluate(() => { const e = document.querySelector('[data-testid=fft-shell]'); return e ? { ...e.dataset } : null; });

/** Seconds in a time-left text ("about 15 s left", "under a minute left", "about 2 min left"; NB alike). */
function leftSeconds(text) {
  const s = /(\d+)\s*s\b/.exec(text);
  if (s) return Number(s[1]);
  const m = /(\d+)\s*min\b/.exec(text);
  if (m) return 60 * Number(m[1]);
  return /minute|minutt/.test(text) ? 50 : null;
}

/** A mono 32-bit float WAV of 10 M samples (40 MB) at 100 MS/s: a 1.234 MHz tone with a little noise, in the OS temp folder. */
function wav40() {
  const file = join(tmpdir(), 'waits3-40MB.wav');
  if (existsSync(file)) return file;
  const n = 10_000_000;
  const fs = 100_000_000;
  const b = Buffer.alloc(44 + 4 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 4 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(fs, 24); b.writeUInt32LE(4 * fs, 28);
  b.writeUInt16LE(4, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(4 * n, 40);
  let seed = 7;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    b.writeFloatLE(0.8 * Math.sin((2 * Math.PI * 1.234e6 * i) / fs) + 1e-3 * (seed / 2 ** 32 - 0.5), 44 + 4 * i);
  }
  writeFileSync(file, b);
  return file;
}

/** A small CSV (20 000 samples) for "short waits show nothing". */
function smallCsv() {
  const rows = ['time,v'];
  for (let i = 0; i < 20_000; i++) rows.push(`${(i * 1e-6).toPrecision(10)},${Math.sin(i / 7).toPrecision(8)}`);
  return { name: 'waits3-small.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}

async function sendFlow(browser, base, area, w, nb) {
  const file = join(OUT, 'gen-10M-4ch.wav');
  if (!existsSync(file)) {
    skip(`${area}: Send to FFT of 10 M samples`, 'fixture missing: run npm run fixtures');
    return;
  }
  const { context, page } = await openArea(browser, base, area, {
    start: 'keep',
    prepare: async (p) => {
      await p.context().addInitScript(recorder);
      if (nb) await p.evaluate(() => localStorage.setItem('site.lang', 'nb'));
    },
  });
  try {
    const r = await openFiles(page, [file], 120000);
    if (!r.done?.ok) throw new Error(`gen-10M-4ch did not open: ${JSON.stringify(r.done)}`);
    await whenIdle(page);
    await page.waitForTimeout(1000);
    const st = await readState(page);
    const first = st?.traces?.find((t) => t.visible !== false)?.id;
    const openDialog = async () => {
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.keyboard.press('Shift+Q');
      const pop = page.locator('[data-testid=plotter-send-modal]');
      await pop.waitFor({ state: 'visible', timeout: 5000 });
      if (first) await choose(page.locator('[data-testid=plotter-send-trace]'), first);
      await page.locator('[data-testid=plotter-send-range-all]').check();
      await page.locator('[data-testid=plotter-send-keep]').check();
      // The summary (the core's plan) names the count the wait says.
      await waitFor(page, async () => /10/.test((await page.locator('[data-testid=plotter-send-summary]').textContent().catch(() => '')) ?? ''), 5000, 100);
      return pop;
    };

    // 1. The send, the core slowed (15 ms after each of its 2^18-sample steps: about 0.6 s for 10 M samples).
    await openDialog();
    await take(page);
    await slow(page, 15);
    const t0 = await nowMs(page);
    const ev = context.waitForEvent('page', { timeout: 60000 }).catch(() => null);
    await page.click('[data-testid=plotter-send-go]');
    const fft = await ev;
    if (fft) fft.on('pageerror', (e) => session.pageErrors.push({ area, text: String(e.message).slice(0, 300) }));
    await slow(page, 0);
    const res = fft ? await waitFor(fft, async () => { const d = await shell(fft); return d && Number(d.full) === 10_000_000 && Number(d.received) >= 1 && d.analysing === '0' ? d : null; }, 120000, 200) : null;
    await waitFor(page, async () => !(await page.evaluate(() => document.querySelector('[data-testid=plotter-status-wait]'))), 30000, 100);
    const tEnd = await nowMs(page);
    const rec = await take(page);
    const frec = fft ? await take(fft) : { fft: [] };
    const prep = rec.status.filter((s) => s.kind === 'sendFft');
    const pcts = nums(prep, 'pct');
    const dlg = rec.dialog.filter((d) => d.shown === 'true');
    const opening = rec.status.filter((s) => s.kind === 'sendFftOpen');
    const recv = frec.fft.filter((f) => f.kind === 'receive');
    const recvNamed = recv.filter((f) => w.recv.test(f.what));
    const ana = frec.fft.filter((f) => f.kind === 'analysis');
    expect(`${area}: a 10 M-sample send says "Preparing … for the FFT tool (10.0 M samples)" on the status line and in the dialog with a rising share and Cancel, then "Opening the FFT tool"`, [
      prep.some((s) => w.prep.test(s.what)) ? '' : `status words ${JSON.stringify(prep.slice(0, 2))}`,
      between(pcts).length >= 3 && rising(pcts) ? '' : `percentages ${JSON.stringify(pcts.slice(0, 12))}`,
      dlg.some((d) => w.prep.test(d.text.split('…')[0] + '…') && d.cancel) ? '' : `dialog busy note ${JSON.stringify(rec.dialog.slice(0, 2))}`,
      opening.some((s) => w.open.test(s.what)) ? '' : `no "Opening the FFT tool" (${JSON.stringify([...new Set(rec.status.map((s) => s.kind))])})`,
    ], `${((tEnd - t0) / 1000).toFixed(1)} s; ${prep.length} changes, ${pcts.slice(0, 3).join(', ')} … ${pcts.at(-1)} %; ${opening[0]?.what ?? ''}`);
    expect(`${area}: the FFT tab says "Receiving … from the plotter (80 MB)" while it checks and keeps the send, then computes the spectrum and shows it`, [
      fft ? '' : 'no FFT page opened',
      recvNamed.length ? '' : `receive words ${JSON.stringify(recv.slice(0, 3))}`,
      rising(nums(recv, 'pct')) ? '' : `receive shares ${JSON.stringify(nums(recv, 'pct'))}`,
      ana.length ? '' : `no analysis wait (${JSON.stringify([...new Set(frec.fft.map((f) => f.kind))])})`,
      res ? '' : 'no spectrum of 10 M samples',
    ], `${recvNamed[0]?.what ?? recv[0]?.what} (${recv.some((f) => f.shown === 'true') ? 'shown' : 'under 150 ms, not shown'}, ${recv.length ? (((frec.fft.find((f) => f.t > recv.at(-1).t && f.kind !== 'receive')?.t ?? recv.at(-1).t) - recv[0].t) / 1000).toFixed(2) : '?'} s); shares ${nums(recv, 'pct').join(', ')}; analysis "${ana[0]?.what}" ${ana.filter((a) => a.count).map((a) => a.count).slice(-1)[0] ?? ''}; worker ${res?.ms} ms`);

    // 2. A second send cancelled in the dialog: nothing reaches the FFT tab.
    if (!nb && fft) {
      const sends = Number((await shell(fft))?.sends ?? 0);
      await openDialog();
      await take(page);
      await slow(page, 40);
      await page.click('[data-testid=plotter-send-go]');
      // Cancel once the core has begun the copy (its share is in), clicked in the page as soon as it is there.
      const could = await waitFor(page, () => page.evaluate(() => {
        const busy = document.querySelector('[data-testid=plotter-send-busy]');
        const b = document.querySelector('[data-testid=plotter-send-busy-cancel]');
        if (!b || !busy?.dataset.progress) return false;
        b.click();
        return true;
      }), 10000, 20);
      await slow(page, 0);
      const dlgRec = (await take(page)).dialog;
      const said = await page.locator('[data-testid=plotter-send-cancelled]').textContent({ timeout: 5000 }).catch(() => '');
      const idle = await whenIdle(page, 10000).then(() => true, () => false);
      await page.waitForTimeout(1500);
      const after = Number((await shell(fft))?.sends ?? 0);
      expect(`${area}: a send cancelled in the dialog says so, nothing reaches the FFT tab, the core is idle`, [
        could ? '' : `no Cancel beside the busy note (${JSON.stringify(dlgRec.slice(0, 4))})`,
        said?.trim() === w.cancelled ? '' : `note "${said}"`,
        after === sends ? '' : `the FFT tab got ${after - sends} more`,
        idle ? '' : 'the core is not idle',
      ], `"${said?.trim()}"; FFT sends ${sends} → ${after}`);
      await page.keyboard.press('Escape');
    }
  } finally {
    for (const p of context.pages()) if (p !== page) await p.close().catch(() => {});
    await closeArea(area, context, page);
  }
}

async function fftFlow(browser, base, area, w, nb) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(recorder);
  await context.addInitScript(slowReads);
  if (nb) await context.addInitScript(() => localStorage.setItem('site.lang', 'nb'));
  const page = await context.newPage();
  page.on('pageerror', (e) => session.pageErrors.push({ area, text: String(e.message).slice(0, 300) }));
  page.on('console', (m) => { if (m.type() === 'error') session.consoleErrors.push({ area, text: m.text().slice(0, 300) }); });
  try {
    await page.goto(`${base}/fft/main`);
    await page.locator('[data-testid=fft-shell]').waitFor({ timeout: 30000 });
    await page.waitForTimeout(500);
    const input = page.locator('input[type=file]').first();

    // 1. A small file: nothing shown.
    await take(page);
    await input.setInputFiles(smallCsv());
    await waitFor(page, async () => { const d = await shell(page); return d && Number(d.full) === 20_000 && d.analysing === '0' ? d : null; }, 30000, 100);
    await page.waitForTimeout(300);
    let rec = await take(page);
    const shownSmall = rec.fft.filter((f) => f.shown === 'true');
    expect(`${area}: a small file in the FFT tool shows no wait`, [shownSmall.length ? `shown: ${JSON.stringify(shownSmall.slice(0, 2))}` : ''], `${rec.fft.filter((f) => f.kind !== 'gone').length} waits laid out, none shown`);

    // 2. The 40 MB WAV, its reads slowed to about 40 ms per MiB: MB of MB rising.
    const file = wav40();
    await page.evaluate(() => (window.__slowRead = 40));
    const t0 = await nowMs(page);
    await input.setInputFiles(file);
    const loaded = await waitFor(page, async () => { const d = await shell(page); return d && Number(d.full) === 10_000_000 && d.analysing === '0' ? d : null; }, 120000, 200);
    await page.evaluate(() => (window.__slowRead = 0));
    rec = await take(page);
    const reads = rec.fft.filter((f) => f.kind === 'read');
    const counts = reads.map((f) => f.count).filter(Boolean);
    const rp = nums(reads, 'pct');
    expect(`${area}: a 40 MB file opened in the FFT tool says "Reading waits3-40MB.wav (40 MB)" with MB of 40 MB rising`, [
      loaded ? '' : 'the file was not analysed',
      reads.some((f) => f.shown === 'true' && w.read.test(f.what)) ? '' : `read words ${JSON.stringify(reads.slice(0, 2))}`,
      counts.length >= 3 && counts.every((c) => w.of.test(c)) ? '' : `counts ${JSON.stringify(counts.slice(0, 4))}`,
      between(rp).length >= 3 && rising(rp) ? '' : `percentages ${JSON.stringify(rp.slice(0, 12))}`,
    ], `${counts[0]} … ${counts.at(-1)}; ${reads.length} changes in ${((((reads.at(-1)?.t ?? t0) - t0)) / 1000).toFixed(1)} s`);

    // 3. A long Welch analysis: 75 % overlap gives 73 segments of 2^19 samples over the 10 M (about 2 s).
    await take(page);
    const t1 = await nowMs(page);
    await page.locator('#fft-w-ov').selectOption('0.75');
    await waitFor(page, async () => (await shell(page))?.analysing === '1', 5000, 20);
    const done = await waitFor(page, async () => { const d = await shell(page); return d && d.analysing === '0' ? d : null; }, 120000, 50);
    const tEnd = await nowMs(page);
    rec = await take(page);
    const ana = rec.fft.filter((f) => f.kind === 'analysis');
    const segs = ana.map((f) => f.count).filter(Boolean);
    const ap = nums(ana, 'pct');
    const firstLeft = ana.find((f) => f.left);
    const said = firstLeft ? leftSeconds(firstLeft.left) : null;
    const took = firstLeft ? (tEnd - firstLeft.t) / 1000 : null;
    const ratio = said !== null && took ? said / took : null;
    expect(`${area}: a long Welch analysis says "Computing the Welch spectrum of …" with its segments and share rising`, [
      done ? '' : 'the analysis did not end',
      ana.some((f) => f.shown === 'true' && w.welch.test(f.what)) ? '' : `analysis words ${JSON.stringify(ana.slice(0, 2))}`,
      segs.length >= 3 && segs.every((c) => w.seg.test(c)) ? '' : `counts ${JSON.stringify(segs.slice(0, 4))}`,
      between(ap).length >= 3 && rising(ap) ? '' : `percentages ${JSON.stringify(ap.slice(0, 12))}`,
    ], `${((tEnd - t1) / 1000).toFixed(1)} s; ${segs[0]} … ${segs.at(-1)}; ${ap.slice(0, 3).join(', ')} … ${ap.at(-1)} %`);
    if (!nb) {
      expect(`${area}: the analysis's first time left is within a factor of two of the time it then took`, [
        firstLeft ? '' : `no time left shown (${ana.length} changes, ${((tEnd - t1) / 1000).toFixed(1)} s)`,
        ratio !== null && ratio >= 0.5 && ratio <= 2 ? '' : `said ${said} s, took ${took?.toFixed(1)} s`,
      ], `"${firstLeft?.left}" at ${(((firstLeft?.t ?? t1) - t1) / 1000).toFixed(1)} s (${firstLeft?.pct} %), then ${took?.toFixed(1)} s in fact (ratio ${ratio?.toFixed(2)})`);
      note(`${area}: the analysis's estimates`, ana.filter((f) => f.left).slice(0, 8).map((f) => `${((f.t - t1) / 1000).toFixed(1)} s ${f.pct} % "${f.left}"`).join('; '));
    }
  } finally {
    await context.close().catch(() => {});
  }
}

export async function runWaits3(browser, base) {
  section('waits3');
  await sendFlow(browser, base, 'waits3', W.en, false);
  await fftFlow(browser, base, 'waits3', W.en, false);
}

export async function runWaits3Nb(browser, base) {
  section('waits3 nb');
  await sendFlow(browser, base, 'waits3nb', W.nb, true);
  await fftFlow(browser, base, 'waits3nb', W.nb, true);
}
