// The FFT tool's own waits (plotter milestones-2.md O3, CLAUDE.md "Every wait is shown"), area `waits` of `npm run ui`
// (moved in S1b from the plotter harness's ui-waits3.mjs, whose send waits stay there), in English and Norwegian:
// - a small file: nothing shown;
// - a 40 MB WAV (10 M float32 samples, its reads slowed as on a slow disk): "Reading waits-40MB.wav (40 MB)" with
//   "x MB of 40 MB" rising;
// - a long Welch analysis (75 % overlap, segments of 2^19): "Computing the Welch spectrum of …", "segment n of m"
//   rising and (English) a first time left within a factor of two of the time it then took.
// A flow with a failing check runs once more (one retry for wait-based checks); the second run's rows count.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from './lib.mjs';
import { check, closeArea, note, openArea, shell, stored, waitFor } from './ui-lib.mjs';

const A = 'waits';
const NAME = 'waits-40MB.wav';
const W = {
  en: {
    read: /^Reading waits-40MB\.wav \(40 MB\)…$/, of: /^[\d.]+ (kB|MB) of 40 MB$/,
    welch: /^Computing the Welch spectrum of waits-40MB\.wav…$/, seg: /^segment \d+ of \d+$/,
  },
  nb: {
    read: /^Leser waits-40MB\.wav \(40 MB\)…$/, of: /^[\d.]+ (kB|MB) av 40 MB$/,
    welch: /^Beregner Welch-spekteret til waits-40MB\.wav…$/, seg: /^segment \d+ av \d+$/,
  },
};

/** Records every change of the FFT tool's wait (`gone` when it leaves), from the page's start. */
function recorder() {
  const rec = { fft: [] };
  window.__w3 = rec;
  const push = (list, e, key) => {
    const last = list[list.length - 1];
    if (!last || key.some((k) => last[k] !== e[k])) list.push(e);
  };
  const look = () => {
    const t = performance.now();
    const f = document.querySelector('[data-testid=fft-wait]');
    if (f) push(rec.fft, { t, kind: f.dataset.kind, shown: f.dataset.shown, what: f.querySelector('[data-testid=fft-wait-what]')?.textContent ?? '', pct: f.dataset.progress, left: f.dataset.left, count: f.dataset.countText ?? '' }, ['kind', 'shown', 'what', 'pct', 'left', 'count']);
    else if (document.querySelector('[data-testid=fft-shell]')) push(rec.fft, { t, kind: 'gone' }, ['kind']);
  };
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

/** Seconds in a time-left text ("about 15 s left", "under a minute left", "about 2 min left"; NB alike). */
function leftSeconds(text) {
  const s = /(\d+)\s*s\b/.exec(text);
  if (s) return Number(s[1]);
  const m = /(\d+)\s*min\b/.exec(text);
  if (m) return 60 * Number(m[1]);
  return /minute|minutt/.test(text) ? 50 : null;
}

/** A mono 32-bit float WAV of 10 M samples (40 MB) at 100 MS/s: a 1.234 MHz tone with a little noise, in fixtures/out/. */
function wav40() {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, NAME);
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
  return { name: 'waits-small.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}

/** One run of the flow; returns its rows as `{ name, problems, detail }` (and notes). */
async function flow(browser, base, area, w, nb) {
  const out = [];
  const row = (name, problems, detail) => out.push({ name, problems: problems.filter(Boolean), detail });
  const init = [[recorder], [slowReads]];
  if (nb) init.push(stored('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, area, { init });
  try {
    await page.waitForTimeout(500);
    const input = page.locator('input[type=file]').first();

    // 1. A small file: nothing shown.
    await take(page);
    await input.setInputFiles(smallCsv());
    await waitFor(page, async () => { const d = await shell(page); return d && Number(d.full) === 20_000 && d.analysing === '0' ? d : null; }, 30000, 100);
    await page.waitForTimeout(300);
    let rec = await take(page);
    const shownSmall = rec.fft.filter((f) => f.shown === 'true');
    row('a small file shows no wait', [shownSmall.length ? `shown: ${JSON.stringify(shownSmall.slice(0, 2))}` : ''], `${rec.fft.filter((f) => f.kind !== 'gone').length} waits laid out, none shown`);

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
    row(`a 40 MB file says "Reading ${NAME} (40 MB)" with MB of 40 MB rising`, [
      loaded ? '' : 'the file was not analysed',
      reads.some((f) => f.shown === 'true' && w.read.test(f.what)) ? '' : `read words ${JSON.stringify(reads.slice(0, 2))}`,
      counts.length >= 3 && counts.every((c) => w.of.test(c)) ? '' : `counts ${JSON.stringify(counts.slice(0, 4))}`,
      between(rp).length >= 3 && rising(rp) ? '' : `percentages ${JSON.stringify(rp.slice(0, 12))}`,
    ], `${counts[0]} … ${counts.at(-1)}; ${reads.length} changes in ${(((reads.at(-1)?.t ?? t0) - t0) / 1000).toFixed(1)} s`);

    // 3. A long Welch analysis: 75 % overlap gives 64 segments of 590 490 samples over the 10 M (about 1 s since A1a's
    // FFT, 2 s before).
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
    row('a long Welch analysis says "Computing the Welch spectrum of …" with its segments and share rising', [
      done ? '' : 'the analysis did not end',
      ana.some((f) => f.shown === 'true' && w.welch.test(f.what)) ? '' : `analysis words ${JSON.stringify(ana.slice(0, 2))}`,
      segs.length >= 3 && segs.every((c) => w.seg.test(c)) ? '' : `counts ${JSON.stringify(segs.slice(0, 4))}`,
      between(ap).length >= 3 && rising(ap) ? '' : `percentages ${JSON.stringify(ap.slice(0, 12))}`,
    ], `${((tEnd - t1) / 1000).toFixed(1)} s; ${segs[0]} … ${segs.at(-1)}; ${ap.slice(0, 3).join(', ')} … ${ap.at(-1)} %`);
    // A time left shows once a wait has run 1 s with at least 0.5 s left (lib/waits/timeLeft.ts): an analysis that
    // ends sooner has none to judge (a NOTE; the estimate itself is checked by lib/waits' unit tests).
    const tooShort = !firstLeft && tEnd - t1 < 1500 + 500;
    if (!nb && tooShort) {
      out.push({ note: true, name: "the analysis's first time left", detail: `none due: the analysis ended in ${((tEnd - t1) / 1000).toFixed(1)} s (a time left needs 1 s run and 0.5 s left)` });
    } else if (!nb) {
      row("the analysis's first time left is within a factor of two of the time it then took", [
        firstLeft ? '' : `no time left shown (${ana.length} changes, ${((tEnd - t1) / 1000).toFixed(1)} s)`,
        ratio !== null && ratio >= 0.5 && ratio <= 2 ? '' : `said ${said} s, took ${took?.toFixed(1)} s`,
      ], `"${firstLeft?.left}" at ${(((firstLeft?.t ?? t1) - t1) / 1000).toFixed(1)} s (${firstLeft?.pct} %), then ${took?.toFixed(1)} s in fact (ratio ${ratio?.toFixed(2)})`);
      out.push({ note: true, name: "the analysis's estimates", detail: ana.filter((f) => f.left).slice(0, 8).map((f) => `${((f.t - t1) / 1000).toFixed(1)} s ${f.pct} % "${f.left}"`).join('; ') });
    }
  } finally {
    await closeArea(area, context, page);
  }
  return out;
}

async function judged(browser, base, area, w, nb) {
  let rows = await flow(browser, base, area, w, nb);
  let retried = false;
  if (rows.some((r) => !r.note && r.problems.length)) {
    retried = true;
    rows = await flow(browser, base, area, w, nb);
  }
  for (const r of rows) {
    if (r.note) note(area, r.name, r.detail);
    else check(area, r.name, r.problems.length === 0, `${r.problems.length ? r.problems.join('; ') + ' | ' : ''}${r.detail}${retried ? ' (retried)' : ''}`);
  }
}

/** Area `waits`: the English flow, then the Norwegian words (rows of `waits-nb`). */
export async function runWaits(browser, base) {
  await judged(browser, base, A, W.en, false);
  await judged(browser, base, `${A}-nb`, W.nb, true);
}
