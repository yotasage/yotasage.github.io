// npm run ui, areas "formats" and "formatsnb" (N1c-3): a Parquet file written by pyarrow (codec-zstd.parquet from
// ref-parquet.py: a zoned millisecond time, v and n, zstd, three row groups) opens with v and n and every row, with
// clock time on X from the file's first time (the figure's xTimeOrigin equals pyarrow's), and its info dialog names
// the codec and the time column; an all-LZO file gets the card naming the codec (English and Norwegian); nothing is
// requested from another origin. /licenses lists hyparquet, hyparquet-compressors, fzstd and hysnappy.
// Without Python and pyarrow the area SKIPs (the files are made by pyarrow).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parquetFixtures } from './check-parquet.mjs';
import { expect, skip } from './lib.mjs';
import { datasets, openInfo } from './ui-info.mjs';
import { openFiles, readState, waitFor } from './ui-lib.mjs';

const LZO = {
  en: /^lzo-all\.parquet is a Parquet file compressed with LZO, which this site does not read yet\.$/,
  nb: /^lzo-all\.parquet er en Parquet-fil komprimert med LZO, som dette nettstedet ikke kan lese ennå\.$/,
};

export async function parquetRead(page, label, base, lang = 'en') {
  const fx = parquetFixtures();
  if (fx.missing) {
    skip(`${label}: a Parquet file opens (N1c-3)`, fx.missing);
    return;
  }
  const urls = [];
  const onRequest = (r) => urls.push(r.url());
  page.context().on('request', onRequest);
  const p = [];
  let note = '';
  try {
    const want = fx.ref['codec-zstd.parquet'];
    await openFiles(page, [{ name: 'codec-zstd.parquet', mimeType: 'application/octet-stream', buffer: readFileSync(join(fx.dir, 'codec-zstd.parquet')) }], 30000);
    const ds = await waitFor(page, async () => (await datasets(page)).find((d) => d.name === 'codec-zstd' && d.pts === 1000) ?? null, 30000, 150);
    if (!ds) p.push(`no dataset codec-zstd with 1000 points: ${JSON.stringify(await datasets(page))}`);
    const st = await waitFor(page, async () => {
      const s = await readState(page);
      const names = (s?.traces ?? []).map((t) => t.label ?? t.name);
      return typeof s?.figure?.xTimeOrigin === 'number' && names.some((x) => /^v\b/.test(x)) && names.some((x) => /^n\b/.test(x)) ? s : null;
    }, 15000, 200);
    if (!st) p.push(`no traces v and n with a clock origin: ${((await readState(page))?.traces ?? []).map((t) => t.label ?? t.name).join(', ')}`);
    const origin = st?.figure?.xTimeOrigin;
    if (!(Math.abs(origin - want.origin) <= 1e-6)) p.push(`xTimeOrigin ${origin}, pyarrow ${want.origin}`);
    const info = ds ? await openInfo(page, ds.id) : null;
    const fields = Object.fromEntries((info?.fields ?? []).map((f) => [f[0], f[1]]));
    if (fields.Compression !== 'zstd' || !/^time \(timestamp\[ms, UTC\], UTC\)$/.test(fields['Time column'] ?? '')) p.push(`fields ${JSON.stringify(info?.fields ?? null)}`);
    await page.keyboard.press('Escape');
    note = `X from ${origin ? new Date(origin * 1000).toISOString() : '?'}; ${fields['Created by'] ?? ''}`;

    await openFiles(page, [{ name: 'lzo-all.parquet', mimeType: 'application/octet-stream', buffer: readFileSync(join(fx.dir, 'lzo-all.parquet')) }], 30000);
    const card = await waitFor(page, () => page.evaluate(() => {
      const m = document.querySelector('[data-testid=plotter-load-error] [data-testid=plotter-load-message]');
      return m ? { message: m.textContent ?? '', problem: m.getAttribute('data-problem') } : null;
    }), 15000, 150);
    if (!card || card.problem !== 'parquet-codec' || !LZO[lang].test(card.message.trim())) p.push(`LZO card ${JSON.stringify(card)}`);
  } finally {
    page.context().off('request', onRequest);
  }
  const foreign = urls.filter((u) => /^https?:/.test(u) && new URL(u).origin !== new URL(base).origin);
  if (foreign.length) p.push(`requests to other origins: ${foreign.join(', ')}`);
  expect(`${label}: a zstd Parquet file opens with v and n, every row and clock time on X from its first time; its info dialog names zstd and the time column; an LZO file gets the card naming the codec; nothing leaves the origin (N1c-3)`, p, note);
}

export async function parquetLicenses(page, base) {
  await page.goto(`${base}/licenses`, { waitUntil: 'load' });
  const text = await page.evaluate(() => document.body.textContent ?? '');
  const want = ['hyparquet', 'hyparquet-compressors', 'fzstd', 'hysnappy'];
  expect('licenses: /licenses lists hyparquet, hyparquet-compressors, fzstd and hysnappy (N1c-3)', want.filter((w) => !text.includes(w)).map((w) => `missing "${w}"`), want.join(', '));
}
