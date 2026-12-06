// npm run ui, areas "rtb" and "rtbnb" (N1r-b): Rohde & Schwarz RTB2000 files on the page, from the committed excerpts
// of the owner's RTB2004 captures (fixtures/real/rtb2004). WFMSS02.BIN and .BXM opened together (data file first)
// load as one dataset, trace C2 in V with 1258 samples; the WFMSS01 .FXM/.FLT and .BXM/.BIN excerpt pairs as one
// dataset each (10 000 samples), and the .FXM/.FLT pair dropped on the plot too; WFMSS02.CSV as trace C2 in V; a lone
// .BIN gets the error card naming WFMSS02.BXM with a button to pick it, which loads the pair; a lone .FXM names
// WFMSS01.FLT. "rtbnb": the lone .BIN's card and button in Norwegian, and the pair loaded from it.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, expect, section, skip } from './lib.mjs';
import { BROWSER, closeArea, openArea, openFiles, traceListText, waitFor } from './ui-lib.mjs';

const DIR = join(HERE, 'fixtures', 'real', 'rtb2004');
// Playwright's WebKit on Windows refuses to read a picked file from disk whose modification time is the scope's
// (WFMSS02.* here carry the capture's own time, 2026-12-05 11:31:48): NotFoundError "The object can not be
// found here", for any reader. The same files with a fresh time, or handed over as bytes, read. So WebKit gets bytes.
const f = (name) => (BROWSER === 'webkit' ? { name, mimeType: 'application/octet-stream', buffer: readFileSync(join(DIR, name)) } : join(DIR, name));

/** The datasets of the Data tab: name and meta line (with "N pts"). */
const datasets = async (page) => {
  await page.click('[data-testid=sidebar-tab-data]');
  // The Data tab loads on first use (P5): wait for its panel.
  await page.waitForSelector('[data-testid=plotter-data-panel] [data-testid=dataset-precision]', { timeout: 8000 }).catch(() => {});
  return page.evaluate(() => [...document.querySelectorAll('[data-testid=plotter-data-panel] [data-testid=dataset-precision]')].map((e) => ({
    meta: e.parentElement?.textContent ?? '',
    name: e.closest('[class*=runBlock]')?.querySelector('[class*=runName]')?.textContent ?? '',
    // The signal chips' titles: "C2 [V]".
    chips: [...(e.closest('[class*=runBlock]')?.querySelectorAll('button[class*=signalChip]') ?? [])].map((b) => b.getAttribute('title') ?? ''),
  })));
};

/** Datasets in `after` that were not in `before` (the first file opened replaces the example's datasets). */
const newOnes = (before, after) => after.filter((d) => !before.some((b) => b.name === d.name && b.meta === d.meta));

const pts = (meta) => Number((/([\d,.\s  ]+)\s*pts/.exec(meta)?.[1] ?? '').replace(/[^\d]/g, '')) || 0;

/** The traces of the trace list as lines. */
async function traces(page) {
  return (await traceListText(page)).split('\n').map((l) => l.trim()).filter(Boolean);
}

/** Opens `files` on the page and returns what it added: datasets with their points, and the trace list. */
async function openAndRead(page, files) {
  const before = await datasets(page);
  const r = await openFiles(page, files, 20000);
  const after = await datasets(page);
  const added = newOnes(before, after);
  return { r, added, list: r.done?.ok ? await traces(page) : [] };
}

async function pairBin(page) {
  const { r, added, list } = await openAndRead(page, [f('WFMSS02.BIN'), f('WFMSS02.BXM')]);
  const text = list.join(' | ');
  expect('WFMSS02.BIN with .BXM (data file first) loads as one dataset: trace C2 in V with 1258 samples', [
    r.done?.ok ? '' : `not loaded: ${r.done?.error ?? 'timeout'}`,
    added.length === 1 ? '' : `${added.length} datasets added`,
    pts(added[0]?.meta ?? '') === 1258 ? '' : `meta "${added[0]?.meta}"`,
    /\bC2\b/.test(text) ? '' : `traces "${text.slice(0, 160)}"`,
    added[0]?.chips.join() === 'C2 [V]' ? '' : `channels ${added[0]?.chips.join(', ')}`,
  ], `${added[0]?.name}: ${added[0]?.meta}; ${added[0]?.chips.join(', ')}`);
}

async function pairsWfmss01(page) {
  const { r, added } = await openAndRead(page, [f('WFMSS01.FXM'), f('WFMSS01.FLT'), f('WFMSS01.BXM'), f('WFMSS01.BIN')]);
  expect('the WFMSS01 .FXM/.FLT and .BXM/.BIN excerpts opened together load as two datasets of 10 000 samples', [
    r.done?.ok ? '' : `not loaded: ${r.done?.error ?? 'timeout'}`,
    added.length === 2 ? '' : `${added.length} datasets added`,
    added.every((d) => pts(d.meta) === 10000) ? '' : added.map((d) => d.meta).join('; '),
  ], added.map((d) => `${d.name}: ${pts(d.meta)} pts`).join('; '));
}

async function scopeCsv(page) {
  const { r, added, list } = await openAndRead(page, [f('WFMSS02.CSV')]);
  const text = list.join(' | ');
  expect('WFMSS02.CSV (the scope\'s CSV) loads as trace C2 in V with 1258 samples', [
    r.done?.ok ? '' : `not loaded: ${r.done?.error ?? 'timeout'}`,
    added.length === 1 && pts(added[0].meta) === 1258 ? '' : `added ${added.map((d) => d.meta).join('; ')}`,
    /\bC2\b/.test(text) ? '' : `traces "${text.slice(0, 160)}"`,
    added[0]?.chips.join() === 'C2 [V]' ? '' : `channels ${added[0]?.chips.join(', ')}`,
  ], `${added[0]?.meta}; ${added[0]?.chips.join(', ')}`);
}

/** WFMSS01.FXM and .FLT dropped on the plot (a drop event with both files): one dataset of 10 000 samples. */
async function dropPair(page) {
  const files = ['WFMSS01.FLT', 'WFMSS01.FXM'].map((name) => ({ name, bytes: [...readFileSync(join(DIR, name))] }));
  const before = await datasets(page);
  await page.evaluate((list) => {
    const dt = new DataTransfer();
    for (const { name, bytes } of list) dt.items.add(new File([new Uint8Array(bytes)], name));
    const stage = document.querySelector('[data-testid=plotter-canvas-stage]');
    for (const type of ['dragenter', 'dragover', 'drop']) stage?.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, files);
  const after = (await waitFor(page, async () => { const d = await datasets(page); return newOnes(before, d).length > 0 ? d : null; }, 15000, 100)) || (await datasets(page));
  const added = newOnes(before, after);
  expect('WFMSS01.FLT and .FXM dropped on the plot load as one dataset of 10 000 samples', [
    added.length === 1 && pts(added[0].meta) === 10000 ? '' : `added ${added.map((d) => d.meta).join('; ') || 'nothing'}`,
    added[0]?.chips.length === 1 ? '' : `channels ${added[0]?.chips.join(', ')}`,
  ], `${added[0]?.name}: ${added[0]?.meta}; ${added[0]?.chips.join(', ')}`);
}

/** The error card's message and pick button, or null. */
const card = (page) => page.evaluate(() => {
  const c = document.querySelector('[data-testid=plotter-load-error]');
  return c ? { message: c.querySelector('[data-testid=plotter-load-message]')?.textContent ?? '', pick: c.querySelector('[data-testid=plotter-load-pick]')?.textContent ?? null } : null;
});

/** A lone file: the card's words match `message` and `button`; picking `other` loads the pair (1258 samples). */
async function lone(page, file, other, { message, button, points, label }) {
  const r = await openFiles(page, [f(file)], 20000);
  const c = await card(page);
  expect(`${label}: a lone ${file} is refused with a message naming ${other} and a button to pick it`, [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    c ? '' : 'no error card',
    message.test(c?.message ?? '') ? '' : `message "${c?.message}"`,
    button.test(c?.pick ?? '') ? '' : `button "${c?.pick}"`,
  ], `${c?.message} [${c?.pick}]`);
  if (!c?.pick || points === 0) return;
  const before = await datasets(page);
  await page.locator('[data-testid=plotter-load-pick-input]').setInputFiles(f(other));
  // Until the card goes (the pair loaded) or shows another message (it was refused); the same message: not yet.
  const done = await waitFor(page, () => page.evaluate((first) => {
    if (document.querySelector('[data-testid=plotter-load-progress]')) return null;
    const m = document.querySelector('[data-testid=plotter-load-error] [data-testid=plotter-load-message]')?.textContent;
    return m === undefined ? 'gone' : m === first ? null : `refused: ${m}`;
  }, c.message), 15000, 50);
  // The new dataset reaches the Data tab after the card has gone.
  const after = (await waitFor(page, async () => { const d = await datasets(page); return newOnes(before, d).length > 0 ? d : null; }, 10000, 100)) || (await datasets(page));
  const added = newOnes(before, after);
  expect(`${label}: picking ${other} on the card loads the pair as one dataset of ${points} samples`, [
    done === 'gone' ? '' : `card ${done ?? 'still shown'}`,
    added.length === 1 && pts(added[0].meta) === points ? '' : `added ${added.map((d) => d.meta).join('; ') || 'nothing'}`,
  ], `${added[0]?.name}: ${added[0]?.meta}`);
}

const loneBin = (page) => lone(page, 'WFMSS02.BIN', 'WFMSS02.BXM', {
  message: /WFMSS02\.BIN holds bare samples; open it together with its header file WFMSS02\.BXM\./, button: /^Choose WFMSS02\.BXM…$/, points: 1258, label: 'rtb',
});
const loneFxm = (page) => lone(page, 'WFMSS01.FXM', 'WFMSS01.FLT', {
  message: /WFMSS01\.FXM is the header of a Rohde & Schwarz waveform; open it together with its data file WFMSS01\.FLT\./, button: /^Choose WFMSS01\.FLT…$/, points: 10000, label: 'rtb',
});

/** Each part on a fresh page (a "Loaded" toast of the part before would answer `openFiles` at once). */
export async function runRtb(browser, base) {
  section('rtb: Rohde & Schwarz RTB2000 files on the page (N1r-b)');
  if (!existsSync(join(DIR, 'WFMSS02.BXM'))) { skip('rtb on the page', `${DIR} missing`); return; }
  for (const [name, fn] of [['rtb:pair', pairBin], ['rtb:wfmss01', pairsWfmss01], ['rtb:csv', scopeCsv], ['rtb:drop', dropPair], ['rtb:lonebin', loneBin], ['rtb:lonefxm', loneFxm]]) {
    const { context, page } = await openArea(browser, base, name);
    try {
      await fn(page);
    } finally {
      await closeArea(name, context, page);
    }
  }
}

export async function runRtbNb(browser, base) {
  section('rtb: the lone file\'s card in Norwegian (N1r-b)');
  if (!existsSync(join(DIR, 'WFMSS02.BXM'))) { skip('rtb in Norwegian', `${DIR} missing`); return; }
  const prepare = (page) => page.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, 'rtbnb', { prepare });
  try {
    // The Norwegian strings arrive after the first paint (P5): wait for the Norwegian Data tab label.
    await waitFor(page, () => page.evaluate(() => /Veiledning/.test(document.body.innerText)), 10000, 50);
    await lone(page, 'WFMSS02.BIN', 'WFMSS02.BXM', {
      message: /WFMSS02\.BIN har bare målepunktene; åpne den sammen med hodefilen WFMSS02\.BXM\./, button: /^Velg WFMSS02\.BXM…$/, points: 1258, label: 'rtbnb',
    });
  } finally {
    await closeArea('rtbnb', context, page);
  }
}
