// npm run ui, areas "info" and "infonb" (O1c, the owner's requests 3 and 4 of 2026-12-07), on the committed excerpts
// of the owner's RTB2004 captures (fixtures/real/rtb2004):
// - WFMSS02.BIN and .BXM dropped on the plot together (a drop event with both files' bytes) load as one dataset;
// - a right-click on the dataset in Data & Layers opens the dataset info dialog: format, reader, instrument
//   "Rohde & Schwarz RTB2000 series, firmware 02.202", DataFormat UINT16, little-endian, 1 258 rows, the 400 ps step at
//   2.5 GS/s, the file size and the header's fields (RecordLength 1258, XStart in s); the row's info button opens it
//   from the keyboard; Copy as text puts the same facts on the clipboard;
// - after a reload (the autosave) the dialog still shows them;
// - a lone .BIN: the error card's drop zone refuses a .CSV naming WFMSS02.BXM, and takes the .BXM, which loads the pair.
// "infonb": the dialog's labels and the drop zone in Norwegian.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, expect, section, skip } from './lib.mjs';
import { BROWSER, closeArea, openArea, openFiles, readAutosave, waitFor } from './ui-lib.mjs';

const DIR = join(HERE, 'fixtures', 'real', 'rtb2004');
const bytes = (name) => ({ name, bytes: [...readFileSync(join(DIR, name))] });

/** Drops `files` (name and bytes) on the element `sel` with dragenter, dragover and drop events. */
async function drop(page, sel, files) {
  await page.evaluate(({ sel, list }) => {
    const dt = new DataTransfer();
    for (const { name, bytes } of list) dt.items.add(new File([new Uint8Array(bytes)], name));
    const el = document.querySelector(sel);
    for (const type of ['dragenter', 'dragover', 'drop']) el?.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, { sel, list: files });
}

/** The Data tab's datasets: name and point count. */
export async function datasets(page) {
  await page.click('[data-testid=sidebar-tab-data]');
  await page.waitForSelector('[data-testid=plotter-data-panel] [data-testid=dataset-precision]', { timeout: 8000 }).catch(() => {});
  return page.evaluate(() => [...document.querySelectorAll('[data-testid=plotter-data-panel] [data-dataset-id]')].map((b) => ({
    id: b.getAttribute('data-dataset-id'),
    name: b.querySelector('[class*=runName]')?.textContent ?? '',
    pts: Number((/([\d\s,. ]+)\s*pts/.exec(b.querySelector('[class*=runMeta]')?.textContent ?? '')?.[1] ?? '').replace(/[^\d]/g, '')) || 0,
  })));
}

/** Waits for a dataset named `name` with `pts` points. */
const datasetNamed = (page, name, pts, ms = 15000) => waitFor(page, async () => (await datasets(page)).find((d) => d.name === name && d.pts === pts) ?? null, ms, 150);

/** Opens the dialog of the dataset (right-click on its block, or its info button) and reads it. */
export async function openInfo(page, id, how = 'right-click') {
  const block = page.locator(`[data-testid=plotter-data-panel] [data-dataset-id="${id}"]`);
  if (how === 'right-click') await block.locator('[class*=runName]').click({ button: 'right' });
  else {
    await block.locator('[data-testid=dataset-info]').focus();
    await page.keyboard.press('Enter');
  }
  await page.waitForSelector('[data-testid=plotter-info-modal] [data-info=reader]', { timeout: 8000 }).catch(() => {});
  // The sampling row of a sampled axis comes from the core; a uniform one at once.
  return page.evaluate(() => {
    const m = document.querySelector('[data-testid=plotter-info-modal]');
    if (!m) return null;
    const rows = Object.fromEntries([...m.querySelectorAll('[data-info]')].map((r) => [r.getAttribute('data-info'), { label: r.querySelector('dt')?.textContent ?? '', value: r.querySelector('dd')?.textContent ?? '' }]));
    const fields = [...m.querySelectorAll('[data-testid=plotter-info-fields] tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? ''));
    return { rows, fields, title: m.querySelector('h2')?.textContent ?? '', heading: m.querySelector('h3')?.textContent ?? '', focusIn: m.contains(document.activeElement) };
  });
}

const closeInfo = async (page) => {
  await page.keyboard.press('Escape');
  await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=plotter-info-modal]')), 3000);
};

/** The facts the RTB pair's dialog must show (English). */
function rtbFacts(d) {
  const r = d?.rows ?? {};
  const v = (k) => r[k]?.value ?? '';
  const field = (k) => d?.fields.find((f) => f[0] === k);
  return [
    d ? '' : 'no dialog',
    v('format') === 'RS-RTB' ? '' : `format "${v('format')}"`,
    v('reader') === 'rsRtb' ? '' : `reader "${v('reader')}"`,
    v('instrument') === 'Rohde & Schwarz RTB2000 series, firmware 02.202' ? '' : `instrument "${v('instrument')}"`,
    v('dataFormat') === 'UINT16' ? '' : `data format "${v('dataFormat')}"`,
    v('byteOrder') === 'little-endian' ? '' : `byte order "${v('byteOrder')}"`,
    v('rows').replace(/[^\d]/g, '') === '1258' ? '' : `rows "${v('rows')}"`,
    /^Sample rate 2\.5 GS\/s \(step 400 ps\)$/.test(v('rate')) ? '' : `sampling "${v('rate')}"`,
    /^Evenly spaced/.test(v('spacing')) ? '' : `spacing "${v('spacing')}"`,
    /^3[\s,. ]?190 bytes/.test(v('size')) ? '' : `size "${v('size')}"`,
    v('file') === 'WFMSS02.BXM' ? '' : `file "${v('file')}"`,
    d?.fields.length === 11 ? '' : `${d?.fields.length} header fields`,
    field('RecordLength')?.[1] === '1258' ? '' : `RecordLength ${JSON.stringify(field('RecordLength'))}`,
    field('XStart')?.join('|') === 'XStart|-2.116e-07|s' ? '' : `XStart ${JSON.stringify(field('XStart'))}`,
    field('DataFormat')?.[1] === 'UINT16' && field('FWVersion')?.[1] === '02.202' ? '' : 'DataFormat or FWVersion field missing',
  ];
}

const short = (d) => (d ? `${d.rows.instrument?.value}; ${d.rows.dataFormat?.value}; ${d.rows.rate?.value}; ${d.fields.length} fields` : 'no dialog');

/** The pair dropped on the plot as one dataset; returns it. */
async function dropPair(page, label) {
  await drop(page, '[data-testid=plotter-canvas-stage]', ['WFMSS02.BIN', 'WFMSS02.BXM'].map(bytes));
  const ds = await datasetNamed(page, 'WFMSS02', 1258);
  const all = await datasets(page);
  expect(`${label}: WFMSS02.BIN and .BXM dropped on the plot together load as one dataset of 1258 samples`, [
    ds ? '' : `datasets ${JSON.stringify(all)}`,
    all.filter((d) => /WFMSS02/.test(d.name)).length === 1 ? '' : 'more than one WFMSS02 dataset',
  ], ds ? `${ds.name}: ${ds.pts} pts` : '');
  return ds;
}

async function dialogAndReload(page) {
  const ds = await dropPair(page, 'info');
  if (!ds) return;
  const d = await openInfo(page, ds.id);
  expect('info: a right-click on the dataset opens the dialog with format, reader, instrument, firmware, DataFormat, rows, step and the header fields', [...rtbFacts(d), d?.focusIn ? '' : 'focus is not in the dialog'], short(d));
  // Copy as text.
  let clip = '';
  if (BROWSER !== 'webkit') {
    await page.click('[data-testid=plotter-info-copy]');
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=plotter-info-copied]')?.textContent === 'Copied'), 3000);
    clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    expect('info: Copy as text puts the facts and the header fields on the clipboard', [
      /Likely instrument: Rohde & Schwarz RTB2000 series, firmware 02\.202/.test(clip) ? '' : 'no instrument line',
      // Windows' clipboard gives the lines back with CRLF.
      /RecordLength = 1258\r?\n/.test(clip) && /XStart = -2\.116e-07 s\r?\n/.test(clip) ? '' : `no header fields in ${JSON.stringify(clip.slice(-160))}`,
    ], clip.split('\n').slice(0, 2).join(' / '));
  }
  await closeInfo(page);
  const k = await openInfo(page, ds.id, 'keyboard');
  expect('info: the row\'s info button opens the dialog from the keyboard; Escape closes it', [k ? '' : 'no dialog by Enter on the info button'], k?.title ?? '');
  await closeInfo(page);
  // The autosave has written the dataset with its source record, then the page is reloaded.
  const stored = await waitFor(page, async () => {
    const w = JSON.parse((await readAutosave(page, true)) ?? 'null');
    return w?.datasets?.find((m) => m.source?.reader === 'rsRtb') ?? null;
  }, 20000, 250);
  await page.reload({ waitUntil: 'load' });
  const back = await datasetNamed(page, 'WFMSS02', 1258, 20000);
  const r = back ? await openInfo(page, back.id) : null;
  expect('info: after a reload (the autosave) the dialog still shows the instrument, firmware, DataFormat, step and header fields', [
    stored ? '' : 'the autosave holds no source record',
    back ? '' : 'the dataset did not come back',
    ...rtbFacts(r),
  ], short(r));
}

/** A lone .BIN: the card's drop zone refuses a .CSV and takes the .BXM. */
async function cardDrop(page, label, { zone, wrong }) {
  // WebKit gets the bytes (ui-rtb.mjs: it refuses picked files with the capture's modification time).
  const bin = join(DIR, 'WFMSS02.BIN');
  const r = await openFiles(page, [BROWSER === 'webkit' ? { name: 'WFMSS02.BIN', mimeType: 'application/octet-stream', buffer: readFileSync(bin) } : bin], 20000);
  const text = await page.locator('[data-testid=plotter-load-drop]').textContent({ timeout: 5000 }).catch(() => null);
  await drop(page, '[data-testid=plotter-load-drop]', [bytes('WFMSS02.CSV')]);
  const refused = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=plotter-load-drop-wrong]')?.textContent ?? null), 3000);
  expect(`${label}: a lone WFMSS02.BIN's card has a drop zone; a dropped .CSV is refused naming WFMSS02.BXM`, [
    r.done && !r.done.ok ? '' : 'the lone file was not refused',
    zone.test(text ?? '') ? '' : `zone "${text}"`,
    wrong.test(refused ?? '') ? '' : `refusal "${refused}"`,
  ], `${text} / ${refused}`);
  await drop(page, '[data-testid=plotter-load-drop]', [bytes('WFMSS02.BXM')]);
  const gone = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=plotter-load-error]') && !document.querySelector('[data-testid=plotter-load-progress]')), 15000, 100);
  const ds = await datasetNamed(page, 'WFMSS02', 1258);
  expect(`${label}: WFMSS02.BXM dropped on the card's drop zone loads the pair as one dataset of 1258 samples`, [
    gone ? '' : 'the card is still shown',
    ds ? '' : `datasets ${JSON.stringify(await datasets(page))}`,
  ], ds ? `${ds.name}: ${ds.pts} pts` : '');
}

const cardDropEn = (page) => cardDrop(page, 'info', {
  zone: /^Or drop WFMSS02\.BXM here$/,
  wrong: /^WFMSS02\.CSV is not the file this needs: drop WFMSS02\.BXM \(a \.BXM file\)\.$/,
});

export async function runInfo(browser, base) {
  section('info: the dataset info dialog and the missing file\'s drop zone (O1c)');
  if (!existsSync(join(DIR, 'WFMSS02.BXM'))) { skip('info', `${DIR} missing`); return; }
  for (const [name, fn] of [['info:dialog', dialogAndReload], ['info:card', cardDropEn]]) {
    const { context, page } = await openArea(browser, base, name);
    try {
      await fn(page);
    } finally {
      await closeArea(name, context, page);
    }
  }
}

export async function runInfoNb(browser, base) {
  section('info: the dialog and the drop zone in Norwegian (O1c)');
  if (!existsSync(join(DIR, 'WFMSS02.BXM'))) { skip('infonb', `${DIR} missing`); return; }
  const prepare = (page) => page.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, 'infonb', { prepare });
  try {
    await waitFor(page, () => page.evaluate(() => /Veiledning/.test(document.body.innerText)), 10000, 50);
    const ds = await dropPair(page, 'infonb');
    const d = ds ? await openInfo(page, ds.id) : null;
    const r = d?.rows ?? {};
    expect('infonb: the dialog in Norwegian: title, labels, instrument, byte order and the header fields\' heading', [
      d?.title === 'Om datasettet' ? '' : `title "${d?.title}"`,
      r.instrument?.label === 'Trolig instrument' ? '' : `label "${r.instrument?.label}"`,
      r.instrument?.value === 'Rohde & Schwarz RTB2000-serien, fastvare 02.202' ? '' : `instrument "${r.instrument?.value}"`,
      r.dataFormat?.label === 'Dataformat' && r.byteOrder?.label === 'Byterekkefølge' ? '' : 'labels of data format or byte order',
      r.size?.label === 'Filstørrelse' && /byte/.test(r.size?.value ?? '') ? '' : `size "${r.size?.label}: ${r.size?.value}"`,
      d?.heading === 'Felt i filens hode' ? '' : `heading "${d?.heading}"`,
      d?.fields.length === 11 ? '' : `${d?.fields.length} fields`,
    ], short(d));
    await closeInfo(page);
  } finally {
    await closeArea('infonb', context, page);
  }
  const card = await openArea(browser, base, 'infonb:card', { prepare });
  try {
    await waitFor(card.page, () => card.page.evaluate(() => /Veiledning/.test(document.body.innerText)), 10000, 50);
    await cardDrop(card.page, 'infonb', {
      zone: /^Eller slipp WFMSS02\.BXM her$/,
      wrong: /^WFMSS02\.CSV er ikke filen som trengs: slipp WFMSS02\.BXM \(en \.BXM-fil\)\.$/,
    });
  } finally {
    await closeArea('infonb:card', card.context, card.page);
  }
}
