// O3b: file loads, the autosave's restore and exports show what runs, how far it is and about how long is left
// (milestones-2.md O3; the owner, 2026-12-07). Area "waits2" (and "waits2nb", the Norwegian words):
// - gen-csv-100MB.csv: the status line says "Reading gen-csv-100MB.csv (… MB)" with "x MB of y MB" rising, the load
//   card is shown with its time left, the Data tab shows the read in its list, and the first time left is within a
//   factor of two of the time the read then took;
// - two RTB pairs opened together (gen-rtb-flt-40MB and gen-rtb-bin-40MB): "File 2 of 2: reading gen-rtb-bin-40MB
//   (2 files, … MB)";
// - a small CSV: nothing shown (no status item, the card never shown);
// - a reload: the autosave's restore of what was read shows "Restoring the last session (4 datasets, … MB)" with a
//   rising share;
// - a 10 M-sample WAV exported as PDF and CSV: the Export dialog's busy note and the status line say "Building the
//   PDF" / "Writing CSV" with a rising share (the CSV with its rows counted), the Export button is busy and disabled,
//   the file is downloaded; a CSV export cancelled in the dialog leaves "Export cancelled" and no download, and the
//   core idle.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, expect, note, section, skip } from './lib.mjs';
import { closeArea, openArea, openFiles, readAutosave, waitFor, whenIdle } from './ui-lib.mjs';
import { squareWav } from './ui-edges.mjs';

const BIG = join(OUT, 'gen-csv-100MB.csv');
const PAIRS = ['gen-rtb-flt-40MB.FLT', 'gen-rtb-flt-40MB.FXM', 'gen-rtb-bin-40MB.BIN', 'gen-rtb-bin-40MB.BXM'].map((f) => join(OUT, f));

const W = {
  en: { reading: 'Reading', file2: /^File 2 of 2: reading gen-rtb-bin-40MB \(2 files, [\d.]+ MB\)$/, of: / of /, restore: /^Restoring the last session \((1 dataset|\d+ datasets), [\d.]+ MB\)$/, pdf: 'Building the PDF', csv: 'Writing CSV', rows: /rows$/, cancelled: 'Export cancelled', exporting: 'Exporting' },
  nb: { reading: 'Leser', file2: /^Fil 2 av 2: leser gen-rtb-bin-40MB \(2 filer, [\d.]+ MB\)$/, of: / av /, restore: /^Gjenoppretter forrige økt \(\d+ datasett, [\d.]+ MB\)$/, pdf: 'Bygger PDF-en', csv: 'Skriver CSV', rows: /rader$/, cancelled: 'Eksporten ble avbrutt', exporting: 'Eksporterer' },
};

/**
 * Records from the page's start (an init script, so a reload's restore is seen): the status line's item, the load
 * card, the Data tab's read and the Export dialog's busy notes, each change with its time (performance.now()).
 */
function recorder() {
  const rec = { status: [], card: [], data: [], exp: [], btn: [] };
  window.__w2 = rec;
  const push = (list, e, key) => {
    const last = list[list.length - 1];
    if (!last || key.some((k) => last[k] !== e[k])) list.push(e);
  };
  const look = () => {
    const t = performance.now();
    const s = document.querySelector('[data-testid=plotter-status-wait]');
    if (s) push(rec.status, { t, kind: s.dataset.kind, what: s.querySelector('[data-testid=plotter-status-wait-what]')?.textContent ?? '', pct: s.dataset.progress, left: s.dataset.left, count: s.dataset.countText ?? '' }, ['kind', 'what', 'pct', 'left', 'count']);
    const c = document.querySelector('[data-testid=plotter-load-progress]');
    if (c) push(rec.card, { t, shown: c.dataset.shown, left: c.dataset.left, bytes: c.querySelector('[data-testid=plotter-load-bytes]')?.textContent ?? '' }, ['shown', 'left', 'bytes']);
    const d = document.querySelector('[data-testid=plotter-data-loading]');
    if (d) push(rec.data, { t, shown: d.dataset.shown, text: d.innerText.replace(/\s+/g, ' ').trim(), pct: d.dataset.progress }, ['shown', 'text', 'pct']);
    const x = document.querySelector('[data-testid=plotter-export-busy]');
    if (x) push(rec.exp, { t, shown: x.dataset.shown, text: x.innerText.replace(/\s+/g, ' ').trim(), pct: x.dataset.progress, count: x.dataset.countText ?? '' }, ['shown', 'text', 'pct', 'count']);
    const b = document.querySelector('[data-testid=export-download-btn]');
    if (b) push(rec.btn, { t, disabled: b.disabled, text: b.textContent }, ['disabled', 'text']);
  };
  const start = () => {
    new MutationObserver(look).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    look();
  };
  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start);
}

const take = (page) => page.evaluate(() => {
  const r = JSON.parse(JSON.stringify(window.__w2 ?? {}));
  for (const k of Object.keys(window.__w2 ?? {})) window.__w2[k] = [];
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

/** The harness's slow machine (usePlotHost.ts `__plotter.slow`): every core job step and read pause takes `ms` more. */
const slow = (page, ms) => page.evaluate((ms) => window.__plotter?.slow(ms), ms);

const nbPrep = async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb'));

async function loads(page, area, w, nb) {
  // 1. The 100 MB CSV: the status line, the card, the Data tab and the time left. It reads in about 0.9 s here, so the
  // core is slowed (a pause of 15 ms between the read's slices, as on a slow machine) for a time left to be shown.
  await take(page);
  await slow(page, 15);
  const t0 = await nowMs(page);
  const r = await openFiles(page, [BIG], 120000);
  const tEnd = await nowMs(page);
  await slow(page, 0);
  let rec = await take(page);
  const st = rec.status.filter((s) => s.kind === 'load');
  const counts = st.map((s) => s.count).filter(Boolean);
  const pcts = nums(st, 'pct');
  const firstLeft = st.find((s) => s.left);
  const said = firstLeft ? leftSeconds(firstLeft.left) : null;
  const took = firstLeft ? (tEnd - firstLeft.t) / 1000 : null;
  const ratio = said !== null && took ? said / took : null;
  const card = rec.card;
  const data = rec.data.filter((d) => d.shown === 'true');
  expect(`${area}: reading gen-csv-100MB.csv shows the file and its size, MB of MB rising, the card with its time left and the read in the Data tab`, [
    r.done?.ok ? '' : `the file did not open: ${JSON.stringify(r.done)}`,
    st.some((s) => new RegExp(`^${w.reading} gen-csv-100MB\\.csv \\([\\d.]+ MB\\)…$`).test(s.what)) ? '' : `status words ${JSON.stringify(st.slice(0, 2))}`,
    counts.length >= 3 && counts.every((c) => /MB/.test(c) && w.of.test(c)) ? '' : `counts ${JSON.stringify(counts.slice(0, 4))}`,
    between(pcts).length >= 3 && rising(pcts) ? '' : `percentages ${JSON.stringify(pcts.slice(0, 12))}`,
    card.some((c) => c.shown === 'true') ? '' : 'the card was never shown',
    card.some((c) => c.left) ? '' : 'the card showed no time left',
    data.some((d) => d.text.startsWith(`${w.reading} gen-csv-100MB.csv`)) ? '' : `Data tab ${JSON.stringify(rec.data.slice(0, 2))}`,
  ], `${((tEnd - t0) / 1000).toFixed(1)} s; ${st.length} status changes, ${counts[0]} … ${counts[counts.length - 1]}`);
  if (!nb) {
    expect(`${area}: the read's first time left is within a factor of two of the time it then took`, [
      firstLeft ? '' : `no time left shown (${st.length} status changes, read ${((tEnd - t0) / 1000).toFixed(1)} s)`,
      ratio !== null && ratio >= 0.5 && ratio <= 2 ? '' : `said ${said} s, took ${took?.toFixed(1)} s`,
    ], `"${firstLeft?.left}" at ${(((firstLeft?.t ?? t0) - t0) / 1000).toFixed(1)} s (${firstLeft?.pct} %), then ${took?.toFixed(1)} s in fact (ratio ${ratio?.toFixed(2)})`);
    note(`${area}: the read's estimates`, st.filter((s) => s.left).slice(0, 10).map((s) => `${((s.t - t0) / 1000).toFixed(1)} s ${s.pct} % "${s.left}"`).join('; '));
  }
  await whenIdle(page, 30000);

  // 2. Two RTB pairs opened together: the second is "File 2 of 2".
  if (PAIRS.every(existsSync)) {
    await take(page);
    const t1 = await nowMs(page);
    const p = await openFiles(page, PAIRS, 120000);
    // The toast of the first pair may come first: wait for the second dataset.
    await waitFor(page, () => page.evaluate(() => /gen-rtb-bin-40MB/.test(document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? '') && !document.querySelector('[data-testid=plotter-load-progress]')), 60000, 100);
    const t2 = await nowMs(page);
    rec = await take(page);
    const ws = rec.status.filter((s) => s.kind === 'load').map((s) => s.what.replace(/…$/, ''));
    expect(`${area}: two RTB pairs opened together say which file of the two is read ("File 2 of 2", both files of the pair and their size)`, [
      p.done?.ok ? '' : `not opened: ${JSON.stringify(p.done)}`,
      ws.some((s) => w.file2.test(s)) ? '' : `status words ${JSON.stringify([...new Set(ws)].slice(0, 4))}`,
    ], `${((t2 - t1) / 1000).toFixed(1)} s: ${[...new Set(ws)].join(' / ')}`);
    await whenIdle(page, 30000);
  } else skip(`${area}: two RTB pairs`, 'fixtures missing: run npm run fixtures');

  // 3. A small file: nothing shown.
  await take(page);
  const rows = ['t,a', ...Array.from({ length: 2000 }, (_, i) => `${i},${i % 7}`)].join('\n');
  const s = await openFiles(page, [{ name: 'small.csv', mimeType: 'text/csv', buffer: Buffer.from(rows) }], 20000);
  await page.waitForTimeout(300);
  rec = await take(page);
  expect(`${area}: a small file's read shows nothing (no status item, the card never shown)`, [
    s.done?.ok ? '' : `not opened: ${JSON.stringify(s.done)}`,
    rec.status.some((x) => x.kind === 'load') ? `status ${JSON.stringify(rec.status.slice(0, 2))}` : '',
    rec.card.some((c) => c.shown === 'true') ? 'the card was shown' : '',
  ], `${s.ms} ms`);
}

async function restore(page, area, w) {
  // The autosave holds what was read (the 100 MB CSV, the two pairs, the small file) once it is steady; then a reload.
  await take(page);
  let last = '';
  let same = 0;
  const saved = await waitFor(page, async () => {
    const keys = (JSON.parse((await readAutosave(page)) ?? 'null')?.datasetKeys ?? []).join();
    same = keys === last ? same + 1 : 0;
    last = keys;
    return same >= 3 && keys.split(',').length >= 2 ? keys : null;
  }, 60000, 400);
  await page.reload({ waitUntil: 'load' });
  const ok = await waitFor(page, () => page.evaluate(() => /gen-csv-100MB/.test(document.querySelector('[data-testid=plotter-data-panel]')?.textContent ?? document.body.textContent ?? '')), 60000, 100);
  await whenIdle(page, 30000);
  const rec = await take(page);
  const st = rec.status.filter((s) => s.kind === 'restore');
  const pcts = nums(st, 'pct');
  const t0 = rec.status[0]?.t ?? 0;
  expect(`${area}: after a reload the autosave's restore says what it restores (datasets and MB) and how far it is`, [
    saved ? '' : 'the autosave did not settle',
    ok ? '' : 'the dataset did not come back',
    st.some((s) => w.restore.test(s.what.replace(/…$/, ''))) ? '' : `status words ${JSON.stringify(st.slice(0, 3))}`,
    between(pcts).length >= 1 && rising(pcts) ? '' : `percentages ${JSON.stringify(pcts)}`,
    st.some((s) => /MB/.test(s.count)) ? '' : `counts ${JSON.stringify(st.map((s) => s.count).slice(0, 3))}`,
  ], `${st.length} changes over ${(((st[st.length - 1]?.t ?? t0) - (st[0]?.t ?? t0)) / 1000).toFixed(1)} s: ${st[0]?.what} ${pcts.join(' ')}`);
}

async function exportOnce(page, format) {
  await page.click(`[data-testid=export-fmt-${format}]`);
  // A CSV's code preview writes every row first (its own wait); the download waits for it.
  if (format === 'csv') await page.locator('[data-testid=export-code-preview]').waitFor({ timeout: 120000 });
  await whenIdle(page, 30000);
  await take(page);
  // A PDF of a 10 M-sample trace is 32 page items, about 0.1 s here: written on a slow machine (40 ms per step).
  if (format === 'pdf') await slow(page, 40);
  const t0 = await nowMs(page);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('[data-testid=export-download-btn]')]);
  const t1 = await nowMs(page);
  await slow(page, 0);
  await page.waitForTimeout(100);
  return { dl, ms: t1 - t0, rec: await take(page) };
}

async function exports(browser, base, area, w, nb) {
  const { context, page } = await openArea(browser, base, `${area}:export`, { start: 'keep', prepare: nb ? nbPrep : null });
  await context.addInitScript(recorder);
  await page.evaluate(recorder);
  try {
    const r0 = await openFiles(page, [squareWav(10_000_000, 10_000_000)], 90000);
    if (!r0.done?.ok) throw new Error(`the 10 M WAV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);
    await page.click('[data-testid=plotter-open-export]');
    await page.locator('[data-testid=plotter-export-modal]').waitFor({ timeout: 5000 });
    for (const [format, words, counted] of [['pdf', w.pdf, null], ['csv', w.csv, w.rows]]) {
      const { dl, ms, rec } = await exportOnce(page, format);
      const exp = rec.exp.filter((e) => e.shown === 'true');
      const st = rec.status.filter((s) => s.kind === 'export');
      const pcts = nums(exp, 'pct');
      expect(`${area}: a ${format.toUpperCase()} export of a 10 M-sample trace shows "${words}" in the dialog and on the status line with a rising share${counted ? ' and its rows' : ''}; the Export button is busy`, [
        dl ? '' : 'no download',
        exp.some((e) => e.text.startsWith(`${words}…`)) ? '' : `dialog ${JSON.stringify(rec.exp.slice(0, 2))}`,
        st.some((s) => s.what === `${words}…`) ? '' : `status ${JSON.stringify(rec.status.slice(0, 2))}`,
        between(pcts).length >= 2 && rising(pcts) ? '' : `percentages ${JSON.stringify(pcts.slice(0, 12))}`,
        !counted || exp.some((e) => counted.test(e.count)) ? '' : `counts ${JSON.stringify(exp.map((e) => e.count).slice(0, 3))}`,
        rec.btn.some((b) => b.disabled && b.text.startsWith(w.exporting)) ? '' : `button ${JSON.stringify(rec.btn.slice(0, 2))}`,
      ], `${(ms / 1000).toFixed(1)} s, ${dl?.suggestedFilename()}: ${pcts.slice(0, 6).join(' ')} … ${exp[exp.length - 1]?.count ?? ''}`);
    }
    // Cancel: the CSV export again, cancelled in the dialog once shown.
    await take(page);
    let downloads = 0;
    const onDl = () => downloads++;
    page.on('download', onDl);
    await page.click('[data-testid=export-download-btn]');
    const shown = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=plotter-export-busy]')?.dataset.shown === 'true'), 20000, 20);
    await page.click('[data-testid=plotter-export-busy-cancel]');
    const said = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=plotter-export-status]')?.textContent ?? null), 10000, 50);
    const idle = await page.evaluate(() => Promise.race([window.__plotter?.whenIdle().then(() => true), new Promise((r) => setTimeout(() => r(false), 3000))]));
    await page.waitForTimeout(500);
    page.off('download', onDl);
    const left = await page.evaluate(() => !!document.querySelector('[data-testid=plotter-export-busy]') || !!document.querySelector('[data-testid=plotter-status-wait][data-kind=export]'));
    expect(`${area}: a CSV export cancelled in the dialog stops: "${w.cancelled}", no download, the core idle at once`, [
      shown ? '' : 'the busy note was not shown',
      said?.startsWith(w.cancelled) ? '' : `status "${said}"`,
      downloads === 0 ? '' : `${downloads} downloads`,
      idle ? '' : 'the core was not idle within 3 s',
      left ? 'a wait is still shown' : '',
    ], said ?? '');
  } finally {
    await closeArea(`${area}:export`, context, page);
  }
}

async function flow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'waits2nb' : 'waits2';
  const w = W[lang];
  if (!existsSync(BIG)) { skip(area, 'fixture gen-csv-100MB.csv missing: run npm run fixtures'); return; }
  const { context, page } = await openArea(browser, base, area, { prepare: nb ? nbPrep : null });
  await context.addInitScript(recorder);
  await page.evaluate(recorder);
  try {
    await loads(page, area, w, nb);
    await restore(page, area, w);
  } finally {
    await closeArea(area, context, page);
  }
  await exports(browser, base, area, w, nb);
}

export async function runWaits2(browser, base) {
  section('waits2: file loads, the restore and exports show their waits (O3b)');
  await flow(browser, base, 'en');
}

export async function runWaits2Nb(browser, base) {
  section('waits2nb: the same in Norwegian (O3b)');
  await flow(browser, base, 'nb');
}
