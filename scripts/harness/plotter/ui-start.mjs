// X1: the start screen and recent files (ux.md §6, D22, F43). A fresh profile shows the start screen; a file opened
// from it adds a recent entry with a thumbnail; a new page of the same profile restores the session, "Continue where
// you left off" returns to it as it was (traces, view, cursors), and the recent entry opens the data again from
// IndexedDB without the file (the same sample under the pointer); removing one entry and clearing all free their
// stored data; a hostile recent list written into IndexedDB is ignored without a crash. Then axe on the start screen
// in Light, Dark and High Contrast, and the phone width. `runStartNb` repeats the first part in Norwegian.

import { expect, note, section } from './lib.mjs';
import { axeScan } from './ui-a11y.mjs';
import { CANVAS, ROUTE, START, closeArea, openArea, readState, settle, waitFor, whenIdle } from './ui-lib.mjs';

function csv(rows, f) {
  let s = 'time,v1,v2\n';
  for (let i = 0; i < rows; i++) s += `${(i * 1e-5).toFixed(5)},${f(i).toFixed(6)},${i % 200 < 100 ? 1 : 0}\n`;
  return Buffer.from(s);
}
const FILE_A = { name: 'x1-start-a.csv', mimeType: 'text/csv', buffer: csv(4000, (i) => Math.sin(i / 40) + 0.001 * i) };
const FILE_B = { name: 'x1-start-b.csv', mimeType: 'text/csv', buffer: csv(3000, (i) => Math.cos(i / 25)) };
const ITEM = `${START} [data-testid=plotter-start-recent-item]`;

/** Opens files through the start screen's own input; resolves once the start screen is gone and the plot is drawn. */
async function openFromStart(page, file) {
  const before = await readState(page);
  await page.locator('[data-testid=plotter-start-file]').setInputFiles(file);
  const gone = await page.locator(START).waitFor({ state: 'detached', timeout: 20000 }).then(() => true, () => false);
  await settle(page, before, (st) => (st?.traces?.length ?? 0) > 0, 6000);
  await whenIdle(page);
  return gone;
}

async function showStart(page) {
  await page.click('[data-testid=plotter-start-button]');
  await page.locator(START).waitFor({ timeout: 10000 });
  // The list is read from the core when the start screen shows.
  await waitFor(page, async () => (await page.locator(`${START} [data-testid=plotter-start-recent] p`).count()) === 0 || (await page.locator(`${START} [data-testid=plotter-start-recent-none]`).count()) > 0 ? true : null, 6000);
}

async function recentNames(page) {
  return page.locator(`${ITEM} [data-testid=plotter-start-recent-open]`).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
}

/** The samples under the middle of the plot (the core's hover query). */
async function centerSamples(page) {
  const b = await page.locator(CANVAS).boundingBox();
  // Trace ids are new on every open: the samples are compared by their values (asked again until the plot is laid out).
  const got = await waitFor(page, async () => {
    const r = await page.evaluate(([x, y]) => window.__plotter.hover(x, y), [Math.round(b.width / 2), Math.round(b.height / 2)]);
    const s = (r?.samples ?? []).map((q) => `${q.x ?? q.sampleX ?? ''}|${q.y}`).join(' ');
    return s || null;
  }, 5000, 150);
  return got || '';
}

/** Dataset records and chunk keys in the autosave database. */
async function stored(page) {
  return page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('yotasage_plotter_studio_v1');
    r.onerror = () => res(null);
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction(['datasets', 'chunks'], 'readonly');
      const a = tx.objectStore('datasets').count();
      const b = tx.objectStore('chunks').count();
      tx.oncomplete = () => { res({ datasets: a.result, chunks: b.result }); db.close(); };
    };
  }));
}

const viewOf = (st) => JSON.stringify({ traces: (st?.traces ?? []).map((t) => [t.id, t.datasetId, t.channelId, t.visible]), view: st?.view, cursors: st?.cursors });

async function flow(browser, base, lang) {
  const nb = lang === 'nb';
  const tag = nb ? ' (nb)' : '';
  const { context, page } = await openArea(browser, base, `start${tag}`, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  let page2 = null;
  try {
    // A fresh profile: the start screen, no traces, the privacy note and an empty recent list.
    const shown = await page.locator(START).isVisible();
    const st0 = await readState(page);
    const privacy = await page.locator('[data-testid=plotter-start-privacy]').innerText().catch(() => '');
    expect(`fresh profile shows the start screen${tag}`, [
      !shown && 'no start screen',
      (st0?.traces?.length ?? 0) > 0 && `${st0.traces.length} traces on a fresh page`,
      !(nb ? /enheten/ : /stay on this device/).test(privacy) && `privacy note "${privacy}"`,
      (await page.locator(`${START} [data-testid=plotter-start-recent-none]`).count()) !== 1 && 'recent files not empty',
      (await page.locator(`${START} [data-testid=plotter-start-examples] button`).count()) < 3 && 'no example cards',
      (await page.locator(`${START} [data-testid=plotter-start-continue]`).count()) !== 0 && 'a Continue bar without a session',
    ]);

    // Open a file from the start screen: a recent entry with a thumbnail.
    const opened = await openFromStart(page, FILE_A);
    const a = await centerSamples(page);
    const state1 = await readState(page);
    await showStart(page);
    const names = await recentNames(page);
    const thumb = await page.locator(`${ITEM} svg path`).first().getAttribute('d').catch(() => '');
    const meta = await page.locator(ITEM).first().innerText().catch(() => '');
    expect(`an opened file is a recent entry with a thumbnail${tag}`, [
      !opened && 'the start screen stayed after the open',
      !a && 'no sample under the pointer',
      names.length !== 1 && `${names.length} entries`,
      names[0] && !names[0].includes(FILE_A.name) && `entry "${names[0]}"`,
      !(thumb && thumb.length > 40 && thumb.includes('Z')) && `thumbnail path "${(thumb ?? '').slice(0, 40)}"`,
      !/kB/.test(meta) && `entry text "${meta.replace(/\s+/g, ' ')}"`,
      (await page.locator(`${START} [data-testid=plotter-start-continue]`).count()) !== 1 && 'no Continue bar over the open session',
    ], `${names[0]}; thumbnail ${thumb?.length} characters`);
    await page.click(`${START} [data-testid=plotter-start-continue]`);
    await page.locator(START).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(900);

    // A new page of the same profile: the session restores; Continue returns to it as it was.
    page2 = await context.newPage();
    await page.close();
    await page2.goto(base + ROUTE, { waitUntil: 'load', timeout: 30000 });
    await page2.waitForSelector(CANVAS, { timeout: 20000 });
    await waitFor(page2, async () => ((await readState(page2))?.traces?.length ?? 0) > 0, 10000);
    await whenIdle(page2);
    const restoredNoStart = !(await page2.locator(START).isVisible().catch(() => false));
    await showStart(page2);
    await page2.click(`${START} [data-testid=plotter-start-continue]`);
    await page2.locator(START).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await whenIdle(page2);
    const state2 = await readState(page2);
    expect(`"Continue where you left off" restores the last session${tag}`, [
      !restoredNoStart && 'the start screen showed over a saved session',
      viewOf(state2) !== viewOf(state1) && `traces/view/cursors differ: ${viewOf(state2).slice(0, 160)} vs ${viewOf(state1).slice(0, 160)}`,
    ], `${state2?.traces?.length} traces, cursors ${JSON.stringify(state2?.cursors).slice(0, 60)}`);

    // The recent entry opens the data again from IndexedDB, without the file: the same sample under the pointer.
    await showStart(page2);
    const before = await readState(page2);
    await page2.locator(`${ITEM} [data-testid=plotter-start-recent-open]`).first().click();
    await page2.locator(START).waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
    await settle(page2, before, (st) => (st?.traces?.length ?? 0) > 0, 4000);
    await whenIdle(page2);
    const b = await centerSamples(page2);
    expect(`a recent file reopens with the same samples, no file input${tag}`, [
      (await page2.locator(START).count()) !== 0 && 'the start screen stayed',
      b !== a && `samples ${b.slice(0, 120)} vs ${a.slice(0, 120)}`,
    ], a.slice(0, 80));
    if (nb) return;

    // Remove one entry and clear all: their stored data goes too.
    await showStart(page2);
    await openFromStart(page2, FILE_B);
    await page2.waitForTimeout(1200);
    const s2 = await stored(page2);
    await showStart(page2);
    const two = await recentNames(page2);
    await page2.locator(`${ITEM}:has-text("${FILE_A.name}") [data-testid=plotter-start-recent-remove]`).click();
    await waitFor(page2, async () => ((await recentNames(page2)).length === 1 ? true : null), 5000);
    const one = await recentNames(page2);
    const s1 = await stored(page2);
    await page2.click(`${START} [data-testid=plotter-start-clear]`);
    await page2.locator(`${START} [data-testid=plotter-start-recent-none]`).waitFor({ timeout: 5000 }).catch(() => {});
    const s0 = await stored(page2);
    expect('removing one recent file and clearing all free their stored data', [
      two.length !== 2 && `${two.length} entries after a second file`,
      !(one.length === 1 && one[0].includes(FILE_B.name)) && `left after removing: ${one.join(', ')}`,
      !(s2 && s1 && s1.chunks < s2.chunks) && `chunks ${s2?.chunks} → ${s1?.chunks} after removing one`,
      (await page2.locator(ITEM).count()) !== 0 && 'entries left after Clear all',
      !(s0 && s0.datasets <= 1 && s0.chunks <= s1.chunks) && `after Clear all: ${JSON.stringify(s0)} (the open workspace keeps one dataset)`,
    ], `datasets/chunks ${s2?.datasets}/${s2?.chunks} → ${s1?.datasets}/${s1?.chunks} → ${s0?.datasets}/${s0?.chunks}`);

    // A hostile recent list in IndexedDB: ignored, no crash.
    await page2.evaluate(() => new Promise((res) => {
      const r = indexedDB.open('yotasage_plotter_studio_v1');
      r.onsuccess = () => {
        const db = r.result;
        const tx = db.transaction('sessions', 'readwrite');
        tx.objectStore('sessions').put({ v: 1, entries: [
          { id: '<img src=x onerror="window.__x1pwn=1">', name: '<img src=x onerror="window.__x1pwn=1">', key: 'nope', size: 1, format: 'csv', at: 1, rows: 1, channels: 1, bytes: 1, thumb: { columns: 64, lanes: [new Uint8Array(128)] } },
          { id: 'b', name: 'b', key: 'x', size: -5, thumb: '<svg onload=alert(1)>' }, 'junk', null, { __proto__: { polluted: true } },
        ] }, 'recent');
        tx.oncomplete = () => { db.close(); res(); };
      };
    }));
    await page2.reload({ waitUntil: 'load' });
    await page2.waitForSelector(CANVAS, { timeout: 20000 });
    await whenIdle(page2);
    await showStart(page2);
    const hostile = await page2.locator(ITEM).count();
    const pwn = await page2.evaluate(() => window.__x1pwn ?? null);
    expect('a hostile recent list in IndexedDB is ignored without a crash', [
      hostile !== 0 && `${hostile} entries listed`,
      pwn !== null && 'markup from storage ran',
      (await page2.locator(`${START} [data-testid=plotter-start-recent-none]`).count()) !== 1 && 'no empty-list note',
    ]);
  } finally {
    await closeArea(`start${tag}`, context, page2 ?? page);
  }
}

async function axe(browser, base, theme) {
  const { context, page } = await openArea(browser, base, 'start axe', {
    start: 'keep',
    prepare: async (p) => p.evaluate((th) => localStorage.setItem('site.theme', th), theme),
  });
  try {
    await page.locator(`${START} [data-testid=plotter-start-examples] button`).first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(200);
    const v = await axeScan(page);
    const bad = v.filter((x) => x.impact === 'serious' || x.impact === 'critical');
    const soft = v.filter((x) => !bad.includes(x));
    expect(`start screen ${theme}: no serious or critical axe violation`, bad.map((x) => `${x.impact} ${x.id} ×${x.n}: ${x.where.join(' | ')}`), `${v.length} violations in all`);
    if (soft.length) note(`start screen ${theme}: moderate/minor`, soft.map((x) => `${x.id} ×${x.n} (${x.impact})`).join(', '));
  } finally {
    await closeArea('start axe', context, page);
  }
}

async function phone(browser, base) {
  const { context, page } = await openArea(browser, base, 'start phone', { viewport: { width: 390, height: 844 }, mobile: true, start: 'keep' });
  try {
    await page.locator(`${START} [data-testid=plotter-start-examples] button`).first().waitFor({ timeout: 10000 });
    const r = await page.evaluate((sel) => {
      const root = document.querySelector(sel);
      const small = [...root.querySelectorAll('button')].filter((b) => b.offsetParent !== null).map((b) => [b, b.getBoundingClientRect()]).filter(([, r]) => r.height < 40 || r.width < 40).map(([b, r]) => `${(b.getAttribute('aria-label') || b.innerText).slice(0, 30)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      const box = root.getBoundingClientRect();
      return { small, overflow: root.scrollWidth - root.clientWidth, w: Math.round(box.width), h: Math.round(box.height) };
    }, START);
    const before = await readState(page);
    await page.locator(`${START} [data-testid=plotter-start-examples] button`).first().click();
    const gone = await page.locator(START).waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false);
    await settle(page, before, (st) => (st?.traces?.length ?? 0) > 0, 4000);
    expect('start screen at phone width: targets ≥ 40 px, no sideways scroll, an example opens', [
      ...r.small.map((s) => `small target ${s}`),
      r.overflow > 1 && `${r.overflow} px sideways scroll`,
      r.h < 300 && `start screen only ${r.h} px tall`,
      !gone && 'the example did not open',
    ], `${r.w}×${r.h} px`);
  } finally {
    await closeArea('start phone', context, page);
  }
}

export async function runStart(browser, base) {
  section('start');
  await flow(browser, base, 'en');
  for (const theme of ['light', 'dark', 'hc']) await axe(browser, base, theme);
  await phone(browser, base);
}

export async function runStartNb(browser, base) {
  section('start nb');
  await flow(browser, base, 'nb');
}
