// K24b's linked logs on the page (called by areaK24b of ui-k24b.mjs, area `drift`):
// - `units` (BL297): D ÷ R on the linked-logs fixture reads V/V in the tiles, the tables, the charts' files and the CSV,
//   and V again without the reference; the auxiliary slope is per °C.
// - `clocks` (BL293, BL296): dropped CSV files, a DAC log, its code log and two references whose clocks are off by an hour:
//   fitted from the steps and from the shared movement; a steady reference keeps the typed offset and says why; the
//   nearest match and the largest gap; the code log recognised as it is opened, offered from both sides; an ADC's
//   readings left to the visitor; the session keeps it all, also on renamed files.
// - `codes` (BL295): the code log C2 moves one visit to another code's level; the runs and levels name the log's codes.
import { chartTab } from './ui-strip.mjs';
import { choiceOptions, openSection } from './ui-insp.mjs';
import { grab, grabData, grabFigure, SESSION, text, tiles, untilTiles } from './ui-exports.mjs';
import { choose, fixture, guarded, idle, logId, RAW, selectLog, textOf, undo, until } from './ui-k24b.mjs';

const rowsOf = (page, table) => page.evaluate((table) => [...document.querySelectorAll(`[data-testid=${table}] [role=row]`)].map((r) => Object.fromEntries([...r.querySelectorAll('[data-col]')].map((c) => [c.dataset.col, c.textContent]))), table);
async function dock(page, id) {
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.click(`[data-testid=inl-dock-tab-${id}]`);
  await page.waitForTimeout(250);
}
const svgTexts = (d) => [...text(d).matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));

/** BL297. */
export const k24bUnits = guarded('units', async (browser, base, flags, h) => {
  const { ok, OUT, join } = h;
  console.log("\n=== K24b: a ratio's units (BL297)");
  const o = await fixture(h, browser, base);
  const { page } = o;
  await selectLog(page, 'D');
  await openSection(page, 'links');
  const before = await tiles(page, 'D');
  ok(/\bmV$/.test(before.lsb.text), 'BL297: without a reference the LSB is in volts', before.lsb.text);
  await choose(page, 'link-reference', await logId(page, 'R'));
  const after = await untilTiles(page, 'D', (t) => /V\/V/.test(t.lsb?.text ?? ''));
  const all = Object.values(after.t ?? {}).map((q) => q.text).join(' | ');
  ok(after.ok && /^1\d\.\d+ mV\/V$/.test(after.t.lsb.text) && !/\d [mµ]?V(?!\/V)/.test(all), 'BL297: D ÷ R: every tile in V/V, none left in volts', all.slice(0, 300));
  await chartTab(page, 'transfer');
  await page.waitForTimeout(300);
  const svg = svgTexts(await grabFigure(page, 'inl-chart-export', 'svg'));
  ok(svg.some((s) => /V\/V/.test(s)) && !svg.some((s) => /\([mµ]?V\)/.test(s)), "BL297: the Transfer chart's file has V/V on its axis", svg.filter((s) => /V/.test(s)).join(' | '));
  await page.locator('[data-testid=inl-charts]').screenshot({ path: join(OUT, 'k24b-ratio-transfer.png') });
  await dock(page, 'codes');
  const head = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-codes] [role=columnheader]')].map((q) => ({ t: q.textContent, cut: q.scrollWidth > q.clientWidth + 1 })));
  ok(head.some((q) => /V\/V/.test(q.t)) && !head.some((q) => /\([mµ]?V\)/.test(q.t)), "BL297: the Codes table's heads in V/V", head.map((q) => q.t).join(' | '));
  await page.locator('[data-testid=inl-dock-body]').screenshot({ path: join(OUT, 'k24b-ratio-codes.png') });
  const csv = text(await grabData(page, 'codes-csv', { source: `dac:${await logId(page, 'D')}` })).split(/\r?\n/)[0];
  ok(/V\/V/.test(csv) && !/\([mµ]?V\)/.test(csv), "BL297: the codes' CSV has its heads in V/V", csv.slice(0, 240));
  await selectLog(page, 'D');
  await openSection(page, 'links');
  await undo(page);
  const back = await untilTiles(page, 'D', (t) => t.lsb?.text === before.lsb.text);
  ok(back.ok, 'BL297: undo takes the reference and the unit away', back.t?.lsb?.text);
  await choose(page, 'link-auxiliary', await logId(page, 'T'));
  const aux = await until(page, () => textOf(page, 'inl-link-aux-facts'), (v) => /°C/.test(v));
  ok(/[\d.]+ [mµn]?V ± [\d.]+ [mµn]?V per °C/.test(aux ?? ''), "BL297: the shared slope is per the auxiliary log's unit", aux ?? (await textOf(page, 'inl-link-aux-facts')));
  ok(o.rec.errors.length === 0, 'BL297: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
});

/** Files: a DAC log of 3 runs of 16 codes with uneven visits, its code log (one entry per code set), a reference that
 *  wanders and one that is steady, all three an hour behind it, and an ADC's readings of the same hour. */
function files() {
  let s = 12345;
  const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const T0 = Date.UTC(2026, 11, 1, 8);
  const HOUR = 3_600_000;
  const iso = (t) => new Date(t).toISOString().replace('Z', '');
  const [D, C, R, S, X] = [['time,DCV (V)'], ['time,Code'], ['time,DCV (V)'], ['time,DCV (V)'], ['time,Code']];
  const codes = [];
  for (let k = 0; k < 48; k++) { const n = 60 + Math.floor(40 * r()); for (let i = 0; i < n; i++) codes.push({ c: k < 16 ? k : k < 32 ? 31 - k : k - 32, first: i === 0 }); }
  let w = 0;
  for (let i = -300; i < codes.length + 300; i++) {
    w = 0.95 * w + 0.31 * g();
    const v = 2 * (1 + 3e-4 * w);
    const t = T0 + 1000 * i;
    R.push(`${iso(t - HOUR)},${v.toFixed(9)}`);
    S.push(`${iso(t - HOUR)},${(2.5 + 1e-7 * g()).toFixed(9)}`);
    const q = codes[i];
    if (!q) continue;
    if (q.first) C.push(`${iso(t - HOUR - 300)},${q.c + 200}`);
    D.push(`${iso(t)},${((0.05 + 0.05 * q.c) * v + 2e-6 * g()).toFixed(9)}`);
    X.push(`${iso(t)},${Math.floor(4096 * r())}`);
  }
  return { D, C, R, S, X };
}
const asFile = (name, lines) => ({ name, b64: Buffer.from(lines.join('\n') + '\n').toString('base64'), lastModified: 1_700_000_000_000 });
const facts = (page, id) => textOf(page, `inl-link-${id}-clock-facts`);
const secondsIn = (s) => Number(/([+−-]?\d+(?:\.\d+)?) s/.exec(s ?? '')?.[1].replace('−', '-') ?? NaN);

/** BL293, BL296. */
export const k24bClocks = guarded('clocks', async (browser, base, flags, h) => {
  const { ok, openPage, dropFiles, noOverflow, OUT, join } = h;
  console.log("\n=== K24b: a linked log's clock (BL293, BL296)");
  const f = files();
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1300 } });
  const { page } = o;
  const drop = async (list, n) => {
    await dropFiles(page, list);
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid=inl-log]').length === n, n, { timeout: 60000 });
    await idle(page);
  };
  await drop([asFile('D.csv', f.D), asFile('C.csv', f.C), asFile('R.csv', f.R), asFile('S.csv', f.S), asFile('X.csv', f.X)], 5);
  const id = Object.fromEntries(await Promise.all(['D', 'C', 'R', 'S', 'X'].map(async (n) => [n, await logId(page, n)])));
  await selectLog(page, 'D');
  await openSection(page, 'links');
  const marks = await choiceOptions(page, 'inl-set-link-codeLog');
  const say = JSON.stringify(marks);
  ok(/C[^"]*\((looks like a code log|whole numbers)/.test(say) && /X[^"]*\(whole numbers/.test(say) && !/[RS][^"]*\((looks|whole)/.test(say), 'BL296: the logs of whole numbers are marked, an ADC\'s readings are left to the visitor', say.slice(0, 300));

  // The code log: an hour off, it covers nothing until its clock is fitted.
  await choose(page, 'link-codeLog', id.C);
  await choose(page, 'link-codeLog-clock', 'fit');
  const k = await until(page, () => facts(page, 'codeLog'), (v) => /s/.test(v), 40000);
  ok(Math.abs(secondsIn(k) - 3600) < 2, "BL293: the code log's clock is fitted from its changes of code: one hour", `${k}; ${await textOf(page, 'inl-link-codeLog-clock-note')}`);
  await dock(page, 'runs');
  const runs = await until(page, () => rowsOf(page, 'inl-runs-table').then((r) => (r.length ? r : rowsOf(page, 'inl-runs'))), (r) => r.some((q) => /200 → 215/.test(q.codes ?? '')));
  ok(!!runs && runs.some((q) => /214 → 200/.test(q.codes ?? '')), "BL295: the runs' first and last codes are the log's", runs?.map((q) => q.codes).filter(Boolean).join(' | '));

  // The wandering reference, an hour behind.
  await choose(page, 'link-reference', id.R);
  const err = await until(page, () => textOf(page, 'inl-link-error'), (v) => /does not cover/.test(v));
  ok(!!err, 'BL293: with one clock the reference does not cover the log, and the page says so', err?.slice(0, 160));
  await choose(page, 'link-reference-clock', 'fit');
  const c = await until(page, () => facts(page, 'reference'), (v) => /s/.test(v), 60000);
  const why = await page.evaluate(() => { const e = document.querySelector('[data-testid=inl-link-reference-clock-note]'); return e ? { t: e.textContent, m: e.dataset.method } : null; });
  ok(Math.abs(secondsIn(c) - 3600) < 1.5 && why?.m === 'wander', "BL293: the reference's clock is fitted from the movement both share: one hour", `${c}; ${why?.t}`);
  await page.locator('[data-testid=inl-insp-links]').screenshot({ path: join(OUT, 'k24b-links.png') });
  const t1 = await untilTiles(page, 'D', (t) => /V\/V/.test(t.lsb?.text ?? ''));
  ok(t1.ok && /^50\.0/.test(t1.t.lsb.text), 'BL293: on the fitted clock the ratio gives 50 mV/V per code', t1.t?.lsb?.text);
  await choose(page, 'link-match', 'nearest');
  ok((await textOf(page, 'inl-link-ref-facts')).length > 0 && /nearest/.test(await textOf(page, 'inl-set-link-match')), 'BL296: the nearest reading instead of the line between two');
  const gap = page.locator('[data-testid=inl-set-link-gap]');
  await gap.fill('0.5');
  await gap.press('Enter');
  const e2 = await until(page, () => textOf(page, 'inl-link-error'), (v) => /gaps over 0\.5 s/.test(v));
  ok(!!e2, 'BL296: a largest gap under the reference\'s interval bridges nothing, and the page says so', e2?.slice(0, 200));
  await undo(page);
  ok(!!(await until(page, () => facts(page, 'reference'), (v) => /s/.test(v), 60000)), 'BL296: undo takes the gap back');

  // The session on the same files under other names.
  const ses = await grab(page, SESSION);
  const links = JSON.parse(text(ses)).edit.links[id.D];
  ok(links.reference.fit === true && links.reference.match === 'nearest' && links.codeClock?.fit === true, 'BL296: the session holds the links, their clocks and the match', JSON.stringify(links));
  const q = await openPage(browser, base, { viewport: { width: 1440, height: 1300 } });
  await dropFiles(q.page, [asFile('D run.csv', f.D), asFile('C run.csv', f.C), asFile('R run.csv', f.R), asFile('S.csv', f.S), asFile('X.csv', f.X)]);
  await q.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 5, null, { timeout: 60000 });
  await idle(q.page);
  await q.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await q.page.waitForTimeout(800);
  await idle(q.page);
  const names = await q.page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-log]')].map((e) => e.dataset.name));
  await selectLog(q.page, names.find((n) => /^D/.test(n)));
  await openSection(q.page, 'links');
  const c2 = await until(q.page, () => facts(q.page, 'reference'), (v) => /s/.test(v), 60000);
  ok(Math.abs(secondsIn(c2) - 3600) < 1.5 && !!(await facts(q.page, 'codeLog')), 'BL296: opened on the same files renamed, the links follow the logs', `${names.join(', ')}; ${c2}`);
  ok(q.rec.errors.length === 0, 'BL296 renamed: no page error', q.rec.errors.slice(0, 3).join(' '));
  await q.context.close();

  // A steady reference: no fit, said in words, the typed offset used.
  await choose(page, 'link-reference', id.S);
  const off = page.locator('[data-testid=inl-set-link-offset]');
  await off.fill('3600');
  await off.press('Enter');
  await idle(page);
  const st = await until(page, () => textOf(page, 'inl-link-reference-clock-note'), (v) => /No fit/.test(v), 60000);
  ok(!!st && !(await facts(page, 'reference')) && /V\/V/.test((await tiles(page, 'D')).lsb.text), 'BL293: a steady reference gives no fit; the typed hour is used and the page says so', st);

  // From the code log's side, and the button on the log's.
  await choose(page, 'link-codeLog', '');
  await selectLog(page, 'X');
  await openSection(page, 'links');
  ok(!(await textOf(page, 'inl-link-codes-of')), "BL296: an ADC's readings are not called a code log");
  ok(!RAW.test(await textOf(page, 'inl-insp-links')), 'BL296: no word is missing');
  ok(o.rec.errors.length === 0, 'BL293: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // On one clock the code log is recognised as it is opened, from both sides; Norwegian; phone width.
  const p = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const same = f.C.map((l, i) => (i ? l.replace(/^[^,]+/, (t) => new Date(Date.parse(`${t}Z`) + 3_600_000).toISOString().replace('Z', '')) : l));
  await dropFiles(p.page, [asFile('D.csv', f.D), asFile('C.csv', same)]);
  await p.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 2, null, { timeout: 60000 });
  await idle(p.page);
  await selectLog(p.page, 'C');
  await openSection(p.page, 'links');
  const of = await until(p.page, () => textOf(p.page, 'inl-link-codes-of'), (v) => /D/.test(v));
  ok(!!of, 'BL296: the code log itself says whose codes it holds', of);
  await p.page.locator('[data-testid=inl-link-use-for]').click();
  await idle(p.page);
  const usedAs = await until(p.page, () => textOf(p.page, 'inl-insp-links'), (v) => /code log of D/.test(v));
  ok(!!usedAs, 'BL296: one press links it', usedAs);
  await selectLog(p.page, 'D');
  await openSection(p.page, 'links');
  const w = await noOverflow(p.page);
  ok(w.sw <= w.w && w.bw <= w.w, 'BL296: phone 390×844: the section fits', JSON.stringify(w));
  await p.page.locator('[data-testid=inl-insp-links]').screenshot({ path: join(OUT, 'k24b-links-phone.png') });
  ok(p.rec.errors.length === 0, 'BL296 phone: no page error', p.rec.errors.slice(0, 3).join(' '));
  await p.context.close();
});

/** BL295. */
export const k24bCodes = guarded('codes', async (browser, base, flags, h) => {
  const { ok } = h;
  console.log("\n=== K24b: a code log's codes on single visits (BL295)");
  const o = await fixture(h, browser, base);
  const { page } = o;
  await selectLog(page, 'D');
  await openSection(page, 'links');
  await choose(page, 'link-codeLog', await logId(page, 'C'));
  await dock(page, 'levels').catch(() => {});
  const level = async (code) => (await rowsOf(page, 'inl-levels-table')).find((r) => r.code === code) ?? null;
  const pageRows = async (codes) => { const out = {}; for (const c of codes) out[c] = await level(c); return out; };
  const a = await until(page, () => pageRows(['105', '106']), (v) => v['105'] && v['106']);
  await choose(page, 'link-codeLog', await logId(page, 'C2'));
  const b = await until(page, () => pageRows(['105', '106']), (v) => v['105'] && v['106'] && v['105'].visits !== a?.['105']?.visits);
  ok(!!a && !!b && +b['105'].visits === +a['105'].visits - 1 && +b['106'].visits === +a['106'].visits + 1, 'BL295: the visit the log calls 106 leaves level 105 for level 106', `${a?.['105']?.visits}, ${a?.['106']?.visits} → ${b?.['105']?.visits}, ${b?.['106']?.visits}`);
  await undo(page);
  const c = await until(page, () => pageRows(['105', '106']), (v) => v['105']?.visits === a?.['105']?.visits);
  ok(!!c, 'BL295: undo takes it back');
  ok(o.rec.errors.length === 0, 'BL295: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
});
