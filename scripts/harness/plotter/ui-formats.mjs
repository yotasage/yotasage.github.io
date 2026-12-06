// npm run ui, areas "formats" and "formatsnb" (N1b-1): recognition by content on the page. A Keysight .bin (the
// downloaded RigolWFM agilent_1.bin, or a synthetic AG10 header when `npm run public` has not run) gets the import
// error card saying the format is recognised but not read yet, with the "Read as raw samples" form guessing float32;
// a synthetic binary file of 10 000 float32 little-endian samples gets the card for an unknown format, and the form
// with float32, little-endian, 1 channel and 1 µs reads it as one dataset of 10 000 points.
// "formatsnb": the card and the form in Norwegian.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, expect, section } from './lib.mjs';
import { closeArea, openArea, openFiles, waitFor } from './ui-lib.mjs';

const PUBLIC_BIN = join(HERE, 'fixtures', 'out', 'public', 'rigolwfm', 'tests', 'files', 'bin', 'agilent_1.bin');
const N = 10000;

function keysightBin() {
  if (existsSync(PUBLIC_BIN)) return { name: 'agilent_1.bin', mimeType: 'application/octet-stream', buffer: readFileSync(PUBLIC_BIN), source: 'RigolWFM agilent_1.bin' };
  const b = Buffer.alloc(8164);
  b.write('AG10', 0, 'latin1');
  b.writeUInt32LE(8164, 4);
  b.writeUInt32LE(1, 8);
  b.writeUInt32LE(140, 12);
  return { name: 'scope.bin', mimeType: 'application/octet-stream', buffer: b, source: 'synthetic AG10 header (npm run public not run)' };
}

/** 10 000 float32 LE samples of a sine (zero bytes in the first 4 KiB make it binary). */
function samples() {
  const b = Buffer.alloc(4 * N);
  for (let i = 0; i < N; i++) b.writeFloatLE(Math.sin((2 * Math.PI * i) / 1000), 4 * i);
  return { name: 'capture.f32', mimeType: 'application/octet-stream', buffer: b };
}

const card = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid=plotter-load-error]');
    if (!c) return null;
    const m = c.querySelector('[data-testid=plotter-load-message]');
    const form = c.querySelector('[data-testid=plotter-raw-form]');
    return {
      message: m?.textContent ?? '',
      problem: m?.getAttribute('data-problem') ?? null,
      form: !!form,
      title: form?.querySelector('[class*=rawTitle]')?.textContent ?? '',
      type: form?.querySelector('[data-testid=plotter-raw-type]')?.value ?? null,
      order: form?.querySelector('[data-testid=plotter-raw-order]')?.value ?? null,
      frames: form?.querySelector('[data-testid=plotter-raw-frames]')?.textContent ?? '',
      read: form?.querySelector('[data-testid=plotter-raw-read]')?.textContent ?? '',
    };
  });

async function recognised(page, label, words) {
  const file = keysightBin();
  const r = await openFiles(page, [{ name: file.name, mimeType: file.mimeType, buffer: file.buffer }], 20000);
  const c = await card(page);
  expect(`${label}: a Keysight .bin gets the card "recognised, not supported yet" with Read as raw samples (float32 guessed)`, [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    c ? '' : 'no error card',
    c?.problem === 'unsupported' ? '' : `problem ${c?.problem}`,
    words.message.test(c?.message ?? '') ? '' : `message "${c?.message}"`,
    c?.form ? '' : 'no raw-samples form',
    words.title.test(c?.title ?? '') ? '' : `title "${c?.title}"`,
    words.read.test(c?.read ?? '') ? '' : `button "${c?.read}"`,
    c?.type === 'float32' && c?.order === 'le' ? '' : `guess ${c?.type} ${c?.order}`,
  ], `${file.source}: ${c?.message} [${c?.title}; ${c?.frames}]`);
}

async function rawRead(page) {
  const file = samples();
  const r = await openFiles(page, [file], 20000);
  const c = await card(page);
  expect('formats: a binary file no reader claims gets the card for an unknown format with the raw-samples form', [
    r.done && !r.done.ok ? '' : 'the file was not refused',
    c?.problem === 'unknown' ? '' : `problem ${c?.problem}`,
    c?.form ? '' : 'no raw-samples form',
  ], c?.message ?? '');
  if (!c?.form) return;
  await page.selectOption('[data-testid=plotter-raw-type]', 'float32');
  await page.selectOption('[data-testid=plotter-raw-order]', 'le');
  await page.fill('[data-testid=plotter-raw-offset]', '0');
  await page.fill('[data-testid=plotter-raw-channels]', '2');
  const two = await card(page);
  await page.fill('[data-testid=plotter-raw-channels]', '1');
  await page.fill('[data-testid=plotter-raw-interval]', '1e-6');
  await page.fill('[data-testid=plotter-raw-scale]', '1');
  const one = await card(page);
  await page.click('[data-testid=plotter-raw-read]');
  const done = await waitFor(page, () => page.evaluate(() => {
    if (document.querySelector('[data-testid=plotter-load-progress]')) return null;
    const m = document.querySelector('[data-testid=plotter-load-error] [data-testid=plotter-load-message]')?.textContent;
    return m === undefined ? 'gone' : `refused: ${m}`;
  }), 15000, 50);
  // The dataset's points and a value, from the Data tab's meta line.
  await page.click('[data-testid=sidebar-tab-data]');
  const all = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=plotter-data-panel] [data-testid=dataset-precision]')].map((e) => e.closest('[class*=runBlock]')?.textContent ?? e.parentElement?.textContent ?? ''));
  const meta = (await waitFor(page, async () => (await all()).find((t) => /capture/.test(t)) ?? null, 10000, 100)) || (await all()).join(' / ');
  const pts = Number((/([\d,.\s  ]+)\s*pts/.exec(meta || '')?.[1] ?? '').replace(/[^\d]/g, '')) || 0;
  expect('formats: Read as raw samples (float32, little-endian, 1 channel, 1 µs) loads 10 000 points; 2 channels would give 5 000', [
    /5[,.\s  ]?000/.test(two?.frames ?? '') ? '' : `2 channels: "${two?.frames}"`,
    /10[,.\s  ]?000/.test(one?.frames ?? '') ? '' : `1 channel: "${one?.frames}"`,
    done === 'gone' ? '' : `card ${done || 'still shown'}`,
    pts === N ? '' : `meta "${meta}" (card ${done})`,
  ], `${one?.frames}; ${meta}`);
}

export async function runFormats(browser, base) {
  section('formats: files recognised by content, Read as raw samples (N1b-1)');
  for (const [name, fn] of [
    ['formats:recognised', (p) => recognised(p, 'formats', { message: /looks like a Keysight\/Agilent or Rigol \.bin file\. The plotter recognises that format but cannot read it yet\./, title: /^Read as raw samples$/, read: /^Read$/ })],
    ['formats:raw', rawRead],
  ]) {
    const { context, page } = await openArea(browser, base, name);
    try {
      await fn(page);
    } finally {
      await closeArea(name, context, page);
    }
  }
}

export async function runFormatsNb(browser, base) {
  section('formats: the card in Norwegian (N1b-1)');
  const prepare = (page) => page.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  const { context, page } = await openArea(browser, base, 'formatsnb', { prepare });
  try {
    await waitFor(page, () => page.evaluate(() => /Veiledning/.test(document.body.innerText)), 10000, 50);
    await recognised(page, 'formatsnb', { message: /ser ut som en Keysight\/Agilent or Rigol \.bin-fil\. Plotteren kjenner igjen formatet, men kan ikke lese det ennå\./, title: /^Les som rå målepunkter$/, read: /^Les$/ });
  } finally {
    await closeArea('formatsnb', context, page);
  }
}
