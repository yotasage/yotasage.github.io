// npm run ui, areas "load" and "loadnb" (P4b): the streaming load as the page shows it. gen-csv-100MB: the load
// panel's progress bar advances, its early overview appears before the file is read, and the file loads; opened
// again and cancelled from the keyboard half way: the card goes, "Stopped reading" is said and the dataset list is
// as before. gen-csv-messy: the error card names line 1042, column 3 with the "Skip lines" fix, which loads 4999 rows
// and says one line was skipped. A file with a decimal comma past the first lines: the "Read decimal commas" fix
// reads it. The precision select offers to read the open file again (it is then 32-bit, under the same traces) and
// says the example's datasets have no file at hand. At a lowered byte cap (`__plotter.lowerCap`) a 64-bit read is
// refused with the 32-bit offer, which reads it. "loadnb": the same cards in Norwegian.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, expect, note, section, skip } from './lib.mjs';
import { applyFix, choose, closeArea, openArea, openFiles, readState, waitFor } from './ui-lib.mjs';

const BIG = join(OUT, 'gen-csv-100MB.csv');
const MESSY = join(OUT, 'gen-csv-messy.csv');
const INPUT = '[data-testid=plotter-data-panel] input[type=file][multiple]';

/** A CSV made here: `rows` rows of `t;a;b` (or `t,a,b`), with `decimalAt` rows from which values use a decimal comma. */
function csv(name, rows, { sep = ',', decimalAt = -1 } = {}) {
  const lines = [sep === ';' ? 't;a;b' : 't,a,b'];
  for (let i = 0; i < rows; i++) {
    // A line is refused only when no field reads as a number: past `decimalAt` every field has a decimal comma.
    if (decimalAt >= 0 && i >= decimalAt) lines.push(`${i},0${sep}${i % 7},5${sep}${(i * 3) % 11},25`);
    else lines.push(`${i}${sep}${i % 7}${sep}${(i * 3) % 11}`);
  }
  return { name, mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n') + '\n') };
}

const datasets = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=plotter-data-panel] [data-testid=dataset-precision]')].map((e) => ({
  precision: e.textContent,
  meta: e.parentElement?.textContent ?? '',
  name: e.closest('[class*=runBlock]')?.querySelector('[class*=runName]')?.textContent ?? '',
})));
/** The traces of the autosave, after it has caught up (debounce 800 ms). */
async function tracesSaved(page) {
  await page.waitForTimeout(1200);
  const s = await readState(page);
  return (s?.traces ?? []).map((t) => `${t.datasetId}/${t.channelId}`).sort().join(' ');
}

/** Samples the progress bar and the overview every 15 ms from now until the card goes (at most `ms`). */
function watchProgress(page, ms = 60000) {
  return page.evaluate((limit) => new Promise((resolve) => {
    const values = [];
    let preview = 0;
    let previewBeforeEnd = false;
    const t0 = performance.now();
    const id = setInterval(() => {
      const bar = document.querySelector('[data-testid=plotter-load-progress] progress');
      const pv = document.querySelector('[data-testid=plotter-load-preview]');
      if (pv) { preview = Math.max(preview, Number(pv.dataset.rows) || 0); if (bar && bar.value < bar.max) previewBeforeEnd = true; }
      if (bar) values.push(bar.value / bar.max);
      else if (values.length > 0 || performance.now() - t0 > limit) { clearInterval(id); resolve({ values, preview, previewBeforeEnd }); }
    }, 15);
  }), ms);
}

async function bigFile(page) {
  if (!existsSync(BIG)) { skip('gen-csv-100MB: progress, overview and Cancel', 'fixture missing: run npm run fixtures'); return; }
  const n0 = (await datasets(page)).length;
  await page.click('[data-testid=sidebar-tab-data]');
  const watch = watchProgress(page);
  await page.locator(INPUT).setInputFiles(BIG);
  const w = await watch;
  const steps = w.values.filter((v, i) => i === 0 || v > w.values[i - 1]).length;
  const back = w.values.some((v, i) => i > 0 && v < w.values[i - 1]);
  expect('gen-csv-100MB: the load panel\'s progress bar shows and advances, never going back', [
    w.values.length > 0 ? '' : 'no progress bar seen',
    steps >= 3 ? '' : `only ${steps} distinct values`,
    back ? 'it went back' : '',
  ], `${w.values.length} samples, ${steps} steps, last ${(100 * (w.values.at(-1) ?? 0)).toFixed(0)} %`);
  expect('gen-csv-100MB: the early overview shows rows while the file is still being read', [
    w.preview > 0 ? '' : 'no overview seen',
    w.previewBeforeEnd ? '' : 'the overview came only at the end',
  ], `${w.preview.toLocaleString()} rows in the last overview seen`);
  const loaded = await waitFor(page, () => page.evaluate(() => [...document.querySelectorAll('[role=status]')].some((e) => /Loaded/.test(e.textContent))), 30000, 50);
  const n1 = (await datasets(page)).length;
  expect('gen-csv-100MB loads after its progress', [loaded ? '' : 'no "Loaded" toast', n1 === n0 + 1 ? '' : `datasets ${n0} → ${n1}`]);

  // Again, cancelled from the keyboard once 30 % is read.
  await page.locator(INPUT).setInputFiles(BIG);
  const half = await waitFor(page, () => page.evaluate(() => { const b = document.querySelector('[data-testid=plotter-load-progress] progress'); return !!b && b.value / b.max > 0.3; }), 30000, 5);
  if (!half) { expect('Cancel stops the read', ['the progress never passed 30 %']); return; }
  await page.focus('[data-testid=plotter-load-cancel]');
  await page.keyboard.press('Enter');
  const gone = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=plotter-load-progress]')), 10000, 20);
  const said = await waitFor(page, () => page.evaluate(() => [...document.querySelectorAll('[role=status]')].some((e) => /Stopped reading/.test(e.textContent))), 5000, 50);
  await page.waitForTimeout(300);
  const n2 = (await datasets(page)).length;
  const loadedAgain = await page.evaluate(() => [...document.querySelectorAll('[role=status]')].filter((e) => /Loaded/.test(e.textContent)).length);
  expect('Cancel (Enter on the focused button) stops the read: the card goes, "Stopped reading" is said, the dataset list is unchanged', [
    gone ? '' : 'the card stayed',
    said ? '' : 'no "Stopped reading" toast',
    n2 === n1 ? '' : `datasets ${n1} → ${n2}`,
  ], `datasets ${n2}; "Loaded" toasts now ${loadedAgain}`);
}

async function messy(page) {
  if (!existsSync(MESSY)) { skip('gen-csv-messy: error card and fixes', 'fixture missing: run npm run fixtures'); return; }
  const r = await openFiles(page, [MESSY], 30000);
  const card = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=plotter-load-error]');
    return c ? { where: c.querySelector('[data-testid=plotter-load-where]')?.textContent ?? '', text: c.textContent, fixes: [...c.querySelectorAll('[data-fix]')].map((b) => b.dataset.fix) } : null;
  });
  expect('gen-csv-messy: the error card names the file, line 1042, column 3, what was found and the "Skip lines" fix', [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    card ? '' : 'no error card',
    card?.where === 'Line 1042, column 3' ? '' : `where "${card?.where}"`,
    /gen-csv-messy\.csv could not be read/.test(card?.text ?? '') ? '' : 'no file name',
    /Found: /.test(card?.text ?? '') ? '' : 'no excerpt',
    card?.fixes.includes('skip-bad-lines') ? '' : `fixes ${card?.fixes.join(', ')}`,
  ], card ? `${card.where}; fixes ${card.fixes.join(', ')}` : '');
  if (!card?.fixes.includes('skip-bad-lines')) return;
  const f = await applyFix(page, 'skip-bad-lines', 30000);
  const last = (await datasets(page)).at(-1);
  const noteText = await page.evaluate(() => document.querySelector('[data-testid=plotter-load-note]')?.textContent ?? '');
  expect('the "Skip lines" fix loads gen-csv-messy with 4999 rows and says one line (1042) was skipped', [
    f.done?.ok ? '' : `not loaded: ${f.done?.error ?? 'timeout'}`,
    /4[,.\s  ]?999 pts/.test(last?.meta ?? '') ? '' : `last dataset "${last?.meta}"`,
    /1 line of gen-csv-messy\.csv could not be read and was skipped \(line 1042\)/.test(noteText) ? '' : `note "${noteText}"`,
  ], `${last?.meta}; ${noteText}`);
}

async function decimalComma(page) {
  const file = csv('decimal-late.csv', 40, { sep: ';', decimalAt: 30 });
  const r = await openFiles(page, [file], 20000);
  const fixes = r.done?.fixes ?? [];
  expect('a decimal comma past the first lines: the error card offers "Read decimal commas"', [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    fixes.includes('decimal-comma') ? '' : `fixes ${fixes.join(', ')}`,
  ], r.done?.error?.slice(0, 120));
  if (!fixes.includes('decimal-comma')) return;
  const f = await applyFix(page, 'decimal-comma', 20000);
  const last = (await datasets(page)).at(-1);
  expect('the "Read decimal commas" fix reads all 40 rows', [f.done?.ok ? '' : `not loaded: ${f.done?.error ?? 'timeout'}`, /\b40 pts/.test(last?.meta ?? '') ? '' : `last dataset "${last?.meta}"`], last?.meta);
}

async function precisionOffer(page) {
  // Only the example's datasets are open: they have no file at hand.
  await page.click('[data-testid=sidebar-tab-data]');
  await choose(page.locator('[data-testid=plotter-precision-select]'), 'f32');
  const only = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=plotter-reread-offer]')?.textContent ?? null), 3000);
  expect('with only the example open, changing the precision says its datasets have no file at hand (nothing to read again)', [
    /not opened from a file during this visit/.test(only ?? '') ? '' : `offer "${only}"`,
    /Read again/.test(only ?? '') ? 'offers to read again' : '',
  ], only?.slice(0, 120));
  await page.click('[data-testid=plotter-reread-keep]').catch(() => {});
  await choose(page.locator('[data-testid=plotter-precision-select]'), 'auto');
  await page.click('[data-testid=plotter-reread-keep]').catch(() => {});
  const file = csv('reread.csv', 2000);
  const r = await openFiles(page, [file], 20000);
  if (!r.done?.ok) { expect('re-read offer: the file opens', [`not loaded: ${r.done?.error ?? 'timeout'}`]); return; }
  const before = await datasets(page);
  const tracesBefore = await tracesSaved(page);
  await choose(page.locator('[data-testid=plotter-precision-select]'), 'f32');
  const offer = await waitFor(page, () => page.evaluate(() => {
    const o = document.querySelector('[data-testid=plotter-reread-offer]');
    return o ? { text: o.textContent, missing: !!o.querySelector('[data-testid=plotter-reread-missing]') } : null;
  }), 3000);
  expect('with a file opened in this visit, changing the precision offers to read it again', [
    offer ? '' : 'no offer',
    /1 open file was read at another precision/.test(offer?.text ?? '') ? '' : `offer "${offer?.text}"`,
  ], offer?.text.slice(0, 140));
  if (!offer) return;
  await page.click('[data-testid=plotter-reread]');
  const done = await waitFor(page, () => page.evaluate(() => [...document.querySelectorAll('[role=status]')].some((e) => /Read 1 files again/.test(e.textContent))), 20000, 50);
  const after = await datasets(page);
  const tracesAfter = await tracesSaved(page);
  expect('"Read again" reads it at 32-bit under the same dataset and traces', [
    done ? '' : 'no "Read … again" toast',
    after.length === before.length ? '' : `datasets ${before.length} → ${after.length}`,
    after.at(-1)?.precision === '32-bit' ? '' : `listed as ${after.at(-1)?.precision}`,
    after.at(-1)?.name === before.at(-1)?.name ? '' : `name ${before.at(-1)?.name} → ${after.at(-1)?.name}`,
    tracesAfter === tracesBefore && tracesAfter.length > 0 ? '' : `traces ${tracesBefore} → ${tracesAfter}`,
  ], `${after.at(-1)?.name}: ${after.at(-1)?.precision}; traces ${tracesAfter.split(' ').length} unchanged`);
  await choose(page.locator('[data-testid=plotter-precision-select]'), 'f64');
  await page.click('[data-testid=plotter-reread-keep]').catch(() => {});
}

async function capOffer(page) {
  // 100 000 rows of t,a,b: 2.4 MB of arrays at 64-bit, 1.6 MB at 32-bit, under a 2 MB cap.
  await page.evaluate(() => window.__plotter.lowerCap(2_000_000));
  await page.click('[data-testid=sidebar-tab-data]');
  await choose(page.locator('[data-testid=plotter-precision-select]'), 'f64');
  await page.click('[data-testid=plotter-reread-keep]').catch(() => {});
  const r = await openFiles(page, [csv('at-the-cap.csv', 100000)], 20000);
  const card = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=plotter-load-error]');
    return c ? { text: c.textContent, f32: !!c.querySelector('[data-testid=plotter-load-f32]') } : null;
  });
  expect('a file refused at the byte cap at 64-bit is offered at 32-bit', [r.done && !r.done.ok ? '' : 'the file was not refused', card?.f32 ? '' : `card "${card?.text?.slice(0, 120)}"`], card?.text.slice(0, 140));
  if (card?.f32) {
    await page.click('[data-testid=plotter-load-f32]');
    const ok = await waitFor(page, () => page.evaluate(() => [...document.querySelectorAll('[role=status]')].some((e) => /Loaded/.test(e.textContent) && /at-the-cap/.test(document.body.textContent))), 20000, 50);
    const last = (await datasets(page)).at(-1);
    expect('"Read at 32-bit" reads it', [ok ? '' : 'not loaded', last?.precision === '32-bit' ? '' : `listed as ${last?.precision}`], `${last?.name}: ${last?.precision}`);
  }
  await page.evaluate(() => window.__plotter.lowerCap(undefined));
}

/** Each part on a fresh page (a "Loaded" toast of the part before would answer `openFiles` at once). */
export async function runLoad(browser, base) {
  section('load: progress, Cancel, import errors, precision offers (P4b)');
  for (const [name, fn] of [['load:big', bigFile], ['load:messy', messy], ['load:comma', decimalComma], ['load:precision', precisionOffer], ['load:cap', capOffer]]) {
    const { context, page } = await openArea(browser, base, name);
    try {
      await fn(page);
    } finally {
      await closeArea(name, context, page);
    }
  }
}

export async function runLoadNb(browser, base) {
  section('load: Norwegian labels (P4b)');
  if (!existsSync(MESSY) || !existsSync(BIG)) { skip('load panel in Norwegian', 'fixture missing: run npm run fixtures'); return; }
  const prepare = (page) => page.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, 'loadnb', { prepare });
  try {
    await openFiles(page, [MESSY], 30000);
    const err = await page.evaluate(() => document.querySelector('[data-testid=plotter-load-error]')?.textContent ?? '');
    await page.click('[data-testid=plotter-load-dismiss]').catch(() => {});
    await page.locator(INPUT).setInputFiles(BIG);
    const prog = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=plotter-load-progress]')?.textContent ?? null), 10000, 10);
    await page.click('[data-testid=plotter-load-cancel]').catch(() => {});
    expect('the error card and the progress card in Norwegian', [
      /Linje 1042, kolonne 3/.test(err) ? '' : `error card "${err.slice(0, 100)}"`,
      /Hopp over linjer som ikke kan leses/.test(err) ? '' : 'no Norwegian fix label',
      /Leser gen-csv-100MB\.csv/.test(prog ?? '') && /Avbryt/.test(prog ?? '') && /rader/.test(prog ?? '') ? '' : `progress card "${prog?.slice(0, 100)}"`,
    ], `${err.slice(0, 60)} | ${prog?.slice(0, 60)}`);
    await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=plotter-load-progress]')), 10000, 50);
  } finally {
    await closeArea('loadnb', context, page);
  }
  note('load panel', 'every file takes the streaming path (no size threshold); pasted text and the CSV mapper still read whole');
}
