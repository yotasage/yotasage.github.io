// Area `numbers`, U7h-2 (D45, BL328's page half): a two-tone record's words and numbers on the page. On the Two-Tone
// example the dock's table lists its 108 distortion products of orders 2–10 by name (2f₁ − f₂ …, with an order column),
// the 10 of orders 2–3 at their closed-form levels (the example's noiseless polynomial projected on each product's bin, as check-tone.mjs'
// A-TWO computes it) to ±0.05 dB, the rail's SNR and SINAD are 91.4 and 69.2 dB, the Cycles row gives both tones'
// cycles (919, 967) and coherence, and the conditions say the SNR convention as the IM products; the results CSV names
// every product with m, n and its order (E2c-1: by its id m<m>n<n>, with the dock's level). The 12-bit example (one tone) keeps its Harmonics table, Cycles row and words.
// Norwegian: the same table title, Cycles row and convention line in its words.
import { readFile } from 'node:fs/promises';
import { check, closeArea, closeExport, idle, openArea, openExportFrom, stored, waitFor } from './ui-lib.mjs';

const A = 'numbers';
const VIEW = { width: 1440, height: 900 };

/** The Two-Tone example (lib/fft/data/presets.ts) in closed form: each product's level in dBc to the weaker tone. */
function closedForm() {
  const n = 8192, m1 = 919, m2 = 967, a = 0.45;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = a * Math.sin((2 * Math.PI * m1 * i) / n) + a * Math.sin((2 * Math.PI * m2 * i) / n);
    y[i] = x + 3e-4 * x * x - 1.4e-3 * x * x * x;
  }
  const power = (b) => {
    let c = 0, s = 0;
    for (let i = 0; i < n; i++) { const ph = (2 * Math.PI * ((b * i) % n)) / n; c += y[i] * Math.cos(ph); s += y[i] * Math.sin(ph); }
    return 2 * ((c / n) ** 2 + (s / n) ** 2);
  };
  const weak = Math.min(power(m1), power(m2));
  return [[2, 0], [1, 1], [0, 2], [-1, 1], [3, 0], [2, 1], [1, 2], [0, 3], [2, -1], [-1, 2]].map(([m, k]) => ({ m, n: k, dbc: 10 * Math.log10(power(Math.abs(m * m1 + k * m2)) / weak) }));
}

/** The table, the rail's rows and the conditions as the page shows them. */
const read = (page) => page.evaluate(() => {
  const t = document.querySelector('[data-testid=fft-harmonics-table] table');
  const row = (id) => {
    const e = document.querySelector(`[data-testid=fft-results-list] [data-metric="${id}"]`);
    return e ? { label: e.querySelector('[data-part=label]')?.firstChild?.textContent?.trim() ?? '', value: e.querySelector('[data-part=value]')?.textContent?.trim() ?? '' } : null;
  };
  return {
    caption: t?.querySelector('caption')?.textContent?.trim() ?? '',
    heads: t ? [...t.querySelectorAll('thead th')].map((h) => h.textContent.trim()) : [],
    rows: t ? [...t.querySelectorAll('tbody tr')].map((r) => ({ m: r.dataset.m, n: r.dataset.n, order: r.dataset.order, cells: [...r.querySelectorAll('td')].map((c) => c.textContent.trim()) })) : [],
    snr: row('M-SNR'),
    sinad: row('M-SNDR'),
    cycles: row('M-CYCLES'),
    conditions: [...document.querySelectorAll('[data-testid=fft-conditions] li')].map((l) => l.textContent.trim()),
  };
});

async function openTable(page) {
  if (!(await page.evaluate(() => document.querySelector('[data-testid=fft-shell]').hasAttribute('data-dock-open')))) await page.locator('[data-testid=fft-toggle-dock]').click();
  await page.locator('[data-testid=fft-dock-tab-harmonics]').click();
  await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-dock-panel][data-tab=harmonics] [data-testid=fft-harmonics-table]')), 5000);
}

async function twoTone(page) {
  await page.locator('[data-testid=fft-example-two-tone]').evaluate((e) => e.click());
  await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-results-list] [data-metric="M-FUND2"]')), 30_000);
  await idle(page);
  await openTable(page);
}

const num = (s) => Number(String(s ?? '').replace(/[−–]/g, '-').replace(/[^\d.-]/g, ''));

export async function runTwoTone(browser, base) {
  let { context, page } = await openArea(browser, base, `${A}-two`, { viewport: VIEW, downloads: true });
  try {
    // One tone (the 12-bit example the page opens with): its table and rows as before U7h-2.
    await openTable(page);
    const one = await read(page);
    check(A, 'one tone (12-bit example): the Harmonics table names H2, H3 … under "Order" with no product column, the Cycles row is "Cycles in record (M)" and the SNR line says H2–Hn',
      /^Harmonics \(H2–Hn, folded\)/.test(one.caption) && one.heads[0] === 'Order' && !one.heads.includes('Product') && one.rows[0]?.cells[0] === 'H2' && one.rows.every((r) => r.m === undefined) &&
        one.cycles?.label === 'Cycles in record (M)' && one.conditions.some((l) => /^SNR leaves out H2–H\d+$/.test(l)),
      `"${one.caption}"; heads ${one.heads.join(' | ')}; first ${one.rows[0]?.cells.join(' | ')}; Cycles "${one.cycles?.label}" ${one.cycles?.value}; ${one.conditions.find((l) => /^SNR/.test(l))}`);

    await twoTone(page);
    const two = await read(page);
    const truth = closedForm();
    let worst = 0, at = '', found = 0;
    const names = [];
    for (const p of truth) {
      const r = two.rows.find((x) => Number(x.m) === p.m && Number(x.n) === p.n);
      if (!r) { worst = Infinity; at = `${p.m},${p.n} missing`; continue; }
      found++;
      names.push(r.cells[0]);
      const d = Math.abs(num(r.cells[5]) - p.dbc);
      if (d > worst) { worst = d; at = `${r.cells[0]}: ${r.cells[5]} against ${p.dbc.toFixed(3)}`; }
    }
    const wantNames = ['2f₁', 'f₁ + f₂', '2f₂', 'f₂ − f₁', '3f₁', '2f₁ + f₂', 'f₁ + 2f₂', '3f₂', '2f₁ − f₂', '2f₂ − f₁'];
    // The example counts H = 10 harmonics: 2k products of each order k = 2…H, H(H + 1) − 2 in all, each row's order |m| + |n|.
    const h = Number(/^Distortion products \(orders 2–(\d+), folded\)/.exec(two.caption)?.[1]);
    const all = h * (h + 1) - 2;
    const orderOk = two.rows.every((r) => Number(r.cells[1]) === Math.abs(Number(r.m)) + Math.abs(Number(r.n)) && Number(r.order) === Number(r.cells[1]));
    check(A, 'Two-Tone example: the dock lists its distortion products of orders 2–H by name with subscripts and an order column, the 10 of orders 2–3 at their closed-form levels to ±0.05 dB',
      h >= 3 && two.caption.endsWith(`(${all})`) && two.rows.length === all && two.heads[0] === 'Product' && two.heads[1] === 'Order' && found === 10 &&
        worst <= 0.05 && wantNames.every((w) => names.includes(w)) && orderOk && !two.rows.some((r) => /f[12]/.test(r.cells[0])),
      `"${two.caption}"; ${names.join(', ')}; orders ${orderOk ? 'each |m| + |n|' : 'wrong'}; largest difference ${worst.toFixed(3)} dB (${at})`);
    const snr = num(two.snr?.value), sinad = num(two.sinad?.value);
    check(A, 'Two-Tone example: the rail reads SNR 91.4 dB and SINAD 69.2 dB (both tones the signal, the products the distortion)',
      snr.toFixed(1) === '91.4' && sinad.toFixed(1) === '69.2', `SNR "${two.snr?.value}", SINAD "${two.sinad?.value}"`);
    check(A, 'Two-Tone example: the Cycles row gives both tones\' cycles, 919 and 967, each coherent; the conditions say the SNR leaves out the IM products of orders 2–H',
      two.cycles?.label === 'Cycles in record (M₁, M₂)' && /^919, 967\s*coherent$/.test(two.cycles?.value ?? '') && two.conditions.includes(`SNR leaves out the IM products of orders 2–${h}`),
      `"${two.cycles?.label}" "${two.cycles?.value}"; ${two.conditions.find((l) => /^SNR/.test(l))}`);

    // E1e (P4): the Results card's one "Export…" link opens the Export dialog at Results CSV.
    await openExportFrom(page, 'results');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.locator('[data-testid=fft-export-download]').click()]);
    await closeExport(page);
    // E2c-1: the CSV of lib/fft/export/resultsText.ts (Section, Id, Field, Label, Shown, Unit, Value, Code): a product's
    // id is m<m>n<n>, its name the page's ("2f₁ − f₂"), its order and level rows of their own, each level as the dock shows it.
    const csv = await readFile(await dl.path(), 'utf8');
    const lines = csv.split(/\r?\n/);
    const levels = lines.filter((l) => /^product,m-?\d+n-?\d+,level,/.test(l)).map((l) => l.split(','));
    const order = lines.find((l) => l.startsWith('product,m2n-1,order,')) ?? '';
    const dockLevel = new Map(two.rows.map((r) => [`m${r.m}n${r.n}`, r.cells[5]]));
    // The formula guard's ' before a level that starts with '-' (lib/plotter/escape.ts csvCell) taken off.
    const sameLevels = levels.every(([, id, , , shown]) => dockLevel.get(id) === shown.replace(/^'(?=[=+\-@])/, ''));
    check(A, 'Two-Tone example: the results CSV lists every product by m and n (m2n-1 is "2f₁ − f₂", order 3) with its level as the dock shows it, and has no harmonic row',
      levels.length === two.rows.length && order === 'product,m2n-1,order,2f₁ − f₂,3,,3,' && sameLevels && !/\nharmonic,/.test(csv),
      `${levels.length} products (dock ${two.rows.length}); levels ${sameLevels ? 'equal to' : 'NOT equal to'} the dock's; ${order || 'no m2n-1 order row'}`);
    await dl.delete().catch(() => {});
  } finally {
    await closeArea(`${A}-two`, context, page);
  }

  ({ context, page } = await openArea(browser, base, `${A}-two-nb`, { viewport: VIEW, init: [stored('site.lang', 'nb')] }));
  try {
    await page.waitForFunction(() => document.documentElement.lang === 'nb');
    await twoTone(page);
    const nb = await read(page);
    check(A, 'Two-Tone example in Norwegian: "Forvrengningsprodukter (orden 2–10, foldet)", "Perioder i opptaket (M₁, M₂)" and "SNR utelater IM-produktene av orden 2–10"',
      /^Forvrengningsprodukter \(orden 2–10, foldet\) \(108\)$/.test(nb.caption) && nb.heads[0] === 'Produkt' && nb.cycles?.label === 'Perioder i opptaket (M₁, M₂)' && /koherent$/.test(nb.cycles?.value ?? '') &&
        nb.conditions.includes('SNR utelater IM-produktene av orden 2–10'),
      `"${nb.caption}"; "${nb.cycles?.label}" "${nb.cycles?.value}"; ${nb.conditions.find((l) => /^SNR/.test(l))}`);
  } finally {
    await closeArea(`${A}-two-nb`, context, page);
  }
}
