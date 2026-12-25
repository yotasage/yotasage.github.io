// K29 on the real page (called by ui-k29.mjs):
// - `every` (BL825, areas drift and settings): the reference for every log in the Linked logs section, one log that takes
//   none or another one and goes back, its settings, the reference's own side, undo, the session file, English and
//   Norwegian, and a phone's width.
// `logFiles` also serves ui-k29-session.mjs. Saves k29-every*.png (at most 1 000 px wide).
import { grab, SESSION, text, tiles, untilTiles } from './ui-exports.mjs';
import { openSection } from './ui-insp.mjs';
import { choose, idle, logId, RAW, selectLog, textOf, undo, until } from './ui-k24b.mjs';

/** Four DAC logs of two runs of 16 codes measured at the same time, 50, 60, 40 and 30 mV per code at the reference's 2 V, and
 *  two references, the moving one R and the steady S, one file each. */
export function logFiles() {
  let s = 777;
  const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const iso = (i) => new Date(Date.UTC(2026, 11, 2, 8) + 1000 * i).toISOString().replace('Z', '');
  const out = Object.fromEntries(['D', 'E', 'F', 'G', 'R', 'S'].map((n) => [n, ['time,DCV (V)']]));
  const lsb = { D: 0.05, E: 0.06, F: 0.04, G: 0.03 };
  let w = 0;
  for (let i = -20; i < 32 * 40 + 20; i++) {
    w = 0.95 * w + 0.31 * g();
    const v = 2 * (1 + 3e-4 * w);
    out.R.push(`${iso(i)},${v.toFixed(9)}`);
    out.S.push(`${iso(i)},${(2.5 + 1e-7 * g()).toFixed(9)}`);
    if (i < 0 || i >= 32 * 40) continue;
    const k = Math.floor(i / 40);
    const c = k < 16 ? k : k - 16;
    for (const n of Object.keys(lsb)) out[n].push(`${iso(i)},${(lsb[n] * (1 + c) * (v / 2) + 2e-6 * g()).toFixed(9)}`);
  }
  return out;
}
export const asFile = (name, lines) => ({ name: `${name}.csv`, b64: Buffer.from(lines.join('\n') + '\n').toString('base64'), lastModified: 1_700_000_000_000 });
export async function drop(h, page, files, n) {
  await h.dropFiles(page, files);
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=inl-log]').length === n, n, { timeout: 60000 });
  await idle(page);
}
export const valueOf = (page, id) => page.evaluate((id) => document.querySelector(`[data-testid=${id}]`)?.dataset.value ?? null, id);
const VV = (t) => /V\/V/.test(t.lsb?.text ?? '');
const V = (t) => /V/.test(t.lsb?.text ?? '') && !VV(t);

export async function every(h, browser, base) {
  const { ok, OUT, join } = h;
  const f = logFiles();
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 1200 } });
  const { page } = o;
  await drop(h, page, ['D', 'E', 'F', 'R', 'S'].map((n) => asFile(n, f[n])), 5);
  const id = Object.fromEntries(await Promise.all(['D', 'E', 'F', 'R', 'S'].map(async (n) => [n, await logId(page, n)])));
  const at = async (name) => {
    await selectLog(page, name);
    await openSection(page, 'links');
    await page.waitForTimeout(400);
  };
  await at('D');
  await choose(page, 'link-reference-all', id.R);
  const on = [];
  for (const n of ['D', 'E', 'F']) on.push((await untilTiles(page, n, VV)).t?.lsb?.text);
  ok(on.every((q) => /V\/V/.test(q ?? '')) && !(await tiles(page, 'R')) && !!(await tiles(page, 'S')), 'BL825: one choice puts every log on the reference, which is not analysed itself', on.join(' | '));
  ok(/^As every log: R/.test(await textOf(page, 'inl-set-link-reference')) && (await textOf(page, 'inl-link-chip')) === 'D ÷ R' && !!(await textOf(page, 'inl-link-follows')), "BL825: the log's own field says that it follows", await textOf(page, 'inl-insp-links'));
  await page.locator('[data-testid=inl-insp-links]').screenshot({ path: join(OUT, 'k29-every.png') });

  // One log takes none, then follows again by its reset; then another reference.
  await at('E');
  await choose(page, 'link-reference', '-');
  const none = await untilTiles(page, 'E', V);
  ok(none.ok && VV(await tiles(page, 'D')) && /With a choice of their own: E\./.test(await textOf(page, 'inl-link-apart')), 'BL825: one log takes no reference, the others keep it, and the section says which', `${none.t?.lsb?.text}; ${await textOf(page, 'inl-link-apart')}`);
  await page.click('[data-testid=inl-set-link-reference-reset]');
  ok((await untilTiles(page, 'E', VV)).ok && (await textOf(page, 'inl-link-apart')) === '', 'BL825: its reset puts it back with the others');
  await choose(page, 'link-reference', id.S);
  const chip = await until(page, () => textOf(page, 'inl-link-chip'), (v) => v === 'E ÷ S');
  ok(!!chip && !(await tiles(page, 'S')) && VV(await tiles(page, 'D')), 'BL825: it may take another reference');

  // A setting of the shared reference holds for all that follow it, not for E.
  await at('F');
  await choose(page, 'link-mode', 'difference');
  const df = await untilTiles(page, 'D', V);
  await at('D');
  const chipD = await textOf(page, 'inl-link-chip');
  await at('E');
  ok(df.ok && chipD === 'D − R' && (await textOf(page, 'inl-link-chip')) === 'E ÷ S', 'BL825: a setting of the shared reference holds for every log that follows it, and not for the one with its own', `${chipD}; ${await textOf(page, 'inl-link-chip')}`);
  const ses = JSON.parse(text(await grab(page, SESSION))).edit.links;
  ok(ses['*']?.reference?.log === id.R && ses['*'].reference.mode === 'difference' && ses[id.E].reference.log === id.S, 'BL825: the session file holds it', JSON.stringify(ses));

  // The reference's own side, and the ways back.
  await at('R');
  const said = await textOf(page, 'inl-insp-links');
  await page.click('[data-testid=inl-link-unuse]');
  await idle(page);
  ok(/reference for every log/.test(said) && (await untilTiles(page, 'R', V)).ok && (await tiles(page, 'E')).lsb.text.includes('V/V'), 'BL825: the reference says how it is used and can stop; a log with its own reference keeps it', said);
  await undo(page);
  await at('D');
  ok((await textOf(page, 'inl-link-chip')) === 'D − R', 'BL825: undo brings it back');
  await page.click('[data-testid=inl-set-link-reference-all-reset]');
  await idle(page);
  ok((await valueOf(page, 'inl-set-link-reference')) === '' && !(await textOf(page, 'inl-link-chip')), 'BL825: its own reset takes it away for every log');
  await undo(page);
  await page.click('[data-testid=inl-lang]');
  await page.waitForTimeout(600);
  const nb = await textOf(page, 'inl-insp-links');
  ok(/Referanse for alle logger/.test(nb) && /Som alle logger: R/.test(nb) && !RAW.test(nb), 'BL825: in Norwegian too', nb.slice(0, 240));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await selectLog(page, 'D');
  await openSection(page, 'links');
  await page.locator('[data-testid=inl-set-link-reference-all]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const wide = await page.evaluate(() => { const e = document.querySelector('[data-testid=inl-insp-links]'); return { w: e.scrollWidth, c: e.clientWidth, page: document.documentElement.scrollWidth, right: e.getBoundingClientRect().right }; });
  ok(wide.w <= wide.c + 1 && wide.page <= 391 && wide.right <= 391, 'BL825: it fits a phone', JSON.stringify(wide));
  await page.screenshot({ path: join(OUT, 'k29-every-phone.png') });
  ok(o.rec.errors.length === 0, 'K29 every: no page error', o.rec.errors.join(' | '));
  await o.context.close();
}
