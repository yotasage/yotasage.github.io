// npm run ui, areas "formats" and "formatsnb" (N1d-3): a synthetic Tektronix RSA306B .r3f (fixtures/r3f.mjs: six
// frames of a 28 MHz tone at 112 MS/s) opens with its IF channel in V and every sample, and its info dialog names the
// RSA306B with its serial and lists the IF and RF centre, the gain scaling factor and the content line; a lone .r3a
// gets the card naming its .r3h (English and Norwegian), and the .r3h dropped on the card's drop zone loads the pair.

import { r3fFile } from './fixtures/r3f.mjs';
import { expect } from './lib.mjs';
import { datasets, openInfo } from './ui-info.mjs';
import { openFiles, waitFor } from './ui-lib.mjs';

const LONE = {
  en: /^rec\.r3a holds the bare IF samples of a Tektronix recording; open it together with its header file rec\.r3h\.$/,
  nb: /^rec\.r3a har bare IF-målepunktene til et Tektronix-opptak; åpne den sammen med hodefilen rec\.r3h\.$/,
};

/** Drops `files` ({ name, bytes }) on the element `sel`. */
async function drop(page, sel, files) {
  await page.evaluate(({ sel, list }) => {
    const dt = new DataTransfer();
    for (const { name, bytes } of list) dt.items.add(new File([new Uint8Array(bytes)], name));
    const el = document.querySelector(sel);
    for (const type of ['dragenter', 'dragover', 'drop']) el?.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, { sel, list: files });
}

export async function r3fRead(page, label, lang = 'en') {
  const oct = 'application/octet-stream';
  const e = r3fFile({ triggers: { 2: [100, 0xffff] } });
  const n = e.codes.length;
  await openFiles(page, [{ name: 'tone-28MHz.r3f', mimeType: oct, buffer: Buffer.from(e.bytes) }], 20000);
  const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'tone-28MHz' && d.pts === n) ?? null, 15000, 150);
  const block = ds ? await page.evaluate((id) => document.querySelector(`[data-testid=plotter-data-panel] [data-dataset-id="${id}"]`)?.textContent ?? '', ds.id) : '';
  const info = ds ? await openInfo(page, ds.id) : null;
  const ins = info?.rows?.instrument?.value ?? '';
  const f = Object.fromEntries((info?.fields ?? []).map((x) => [x[0], x.slice(1)]));
  expect(`${label}: a Tektronix .r3f opens with its IF channel and every sample; its info dialog names the RSA306B and lists the IF and RF centre, the gain and the content (N1d-3)`, [
    ds ? '' : `no dataset tone-28MHz with ${n} points: ${JSON.stringify(await datasets(page))}`,
    /IF\s*V/.test(block) ? '' : `IF (V) not in the dataset's block: "${block}"`,
    /^Tektronix RSA306B, /.test(ins) && /B012345/.test(ins) && /FPGA 2\.4\.7/.test(ins) ? '' : `instrument "${ins}"`,
    f['IF centre frequency']?.[0] === '28000000' && f['IF centre frequency']?.[1] === 'Hz' ? '' : `IF centre ${JSON.stringify(f['IF centre frequency'])}`,
    f['RF centre frequency']?.[0] === '2400000000' ? '' : `RF centre ${JSON.stringify(f['RF centre frequency'])}`,
    f['Gain scaling factor']?.[0] === '0.000030517578125' && f['Gain scaling factor']?.[1] === 'V' ? '' : `gain ${JSON.stringify(f['Gain scaling factor'])}`,
    f.Content?.[0] === 'Real IF samples at 112 MS/s around 28 MHz (RF centre 2.4 GHz)' ? '' : `content ${JSON.stringify(f.Content)}`,
    f['Trigger 1 indicators']?.[0] === '1 of 6 frames: frame 2 sample 100' ? '' : `trigger ${JSON.stringify(f['Trigger 1 indicators'])}`,
  ], `${ins}; ${f.Content?.[0]}`);
  await page.keyboard.press('Escape');
  await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=plotter-info-modal]')), 3000);

  // A lone .r3a: the card names its .r3h; the header dropped on the card loads the pair.
  const pair = r3fFile({ frames: 2, pair: true });
  // The card is the refusal (openFiles' "Loaded" toast may still be the .r3f's above).
  await openFiles(page, [{ name: 'rec.r3a', mimeType: oct, buffer: Buffer.from(pair.d) }], 20000);
  const card = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=plotter-load-error] [data-testid=plotter-load-message]')?.textContent ?? null), 10000, 100);
  await page.locator('[data-testid=plotter-load-drop]').waitFor({ timeout: 5000 }).catch(() => {});
  await drop(page, '[data-testid=plotter-load-drop]', [{ name: 'rec.r3h', bytes: [...pair.h] }]);
  const gone = await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=plotter-load-error]') && !document.querySelector('[data-testid=plotter-load-progress]')), 15000, 100);
  const two = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'rec' && d.pts === pair.codes.length) ?? null, 15000, 150);
  expect(`${label}: a lone .r3a gets the card naming its .r3h; the .r3h dropped on the card loads the pair (N1d-3)`, [
    LONE[lang].test((card ?? '').trim()) ? '' : `card "${card}"`,
    gone ? '' : 'the card is still shown',
    two ? '' : `no dataset rec with ${pair.codes.length} points: ${JSON.stringify(await datasets(page))}`,
  ], `${(card ?? '').trim()}`);
}
