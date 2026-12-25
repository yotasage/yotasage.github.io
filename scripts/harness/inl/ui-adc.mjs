// Area `adc` of npm run ui (step L11b of docs/inl-dnl/milestones.md): the ADC tests on the page. On the ADC fixture
// (`?inlFixture=adc`, lib/inl/adc/synth.ts adcFixtureParts: adc-sine, an 8-bit sine histogram with code 77 missing;
// adc-in, a 6-bit stepped input with its code log adc-code, code 20 missing): the Test section's detected mode and
// reason; the sine's tiles against the core's own arrays (the Codes TSV, full precision) and the fixture's truth
// (amplitude 130, offset 0.3 LSB); code 77 shaded on both charts, in the hover and marked in the Codes table; the input
// typed as a ramp and undone; adc-in linked to adc-code and switched to ADC stepped (steps, code 20 missing), then
// undone to a DAC staircase. On the owner's A0.CSV and B0.CSV (exact paths, skipped with a note when absent): both
// detected as DAC staircases, no ADC test shown, Checkpoint E's DNL and INL tiles unchanged. 390×844 has no sideways
// overflow. Called by ui.mjs with its helpers. L11c (exportsFlow): the Codes CSV (a line per code and the header, its
// largest |DNL| the tile's) and the histogram CSV (its samples the tile's), an SVG of each ADC chart from the box's
// export button and a PDF from the Export menu, the report's HTML (the ADC table against the tiles, its charts) and
// PDF, and the typed mode and input coming back from a saved session, the settings link and the kept settings.

import { chartToTab, figureOk, grab, grabData, saveSelected, text, toAnalyser } from './ui-exports.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';
import { areaAdcK11b } from './ui-k11b.mjs';
import { areaAdcK22 } from './ui-k22.mjs';

const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'true', null, { timeout: ms, polling: 100 }).then(() => true, () => false);
const logId = (page, name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.dataset.logId ?? null, name);
const selectLog = (page, name) => page.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.querySelector('[data-testid=inl-log-name]')?.click(), name);


async function until(page, f, arg, ms = 30000) {
  const t0 = Date.now();
  let v = null;
  while (Date.now() - t0 < ms) {
    v = await page.evaluate(f, arg);
    if (v && v.ok) return v;
    await page.waitForTimeout(100);
  }
  return v ?? { ok: false };
}

/** The ADC test: the log shown (V1b: the stage's ADC charts, `inl-charts` with `data-adc`, else the rail's ADC tiles),
 * its mode and tiles, the chart's data. */
const box = () => {
  const st = document.querySelector('[data-testid=inl-charts][data-adc]');
  // V1c: every ADC log has a group in the rail; the one shown (else the first) is read.
  const rail = document.querySelector('[data-testid=inl-adc-rail][data-shown]') ?? document.querySelector('[data-testid=inl-adc-rail]');
  const b = st ?? rail;
  if (!b) return null;
  const tiles = Object.fromEntries([...(rail?.querySelectorAll('[data-testid=inl-adc-tiles] [data-k]') ?? [])].map((r) => [r.dataset.k, { ...r.dataset, text: r.querySelector('dd')?.textContent ?? '' }]));
  const c = st?.querySelector('[data-testid=inl-adc-chart]');
  return { log: b.dataset.log, name: st?.dataset.name, mode: st?.dataset.mode, typed: st?.dataset.typed, tiles, chart: c ? { ...c.dataset } : null, notes: [...(rail?.querySelectorAll('[data-testid=inl-adc-notes] li') ?? [])].map((li) => li.dataset.k), error: st?.querySelector('[data-testid=inl-adc-error]')?.textContent ?? null };
};

async function untilBox(page, pred, ms = 30000) {
  const t0 = Date.now();
  let b = null;
  while (Date.now() - t0 < ms) {
    b = await page.evaluate(box);
    if (b && (await idle(page, 1000)) && pred(b)) return { ok: true, b };
    await page.waitForTimeout(100);
  }
  return { ok: false, b };
}

async function choose(page, id, value) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.scrollIntoViewIfNeeded();
  await pickChoice(page, `inl-set-${id}`, value);
  await page.waitForTimeout(150);
  await idle(page);
}

async function undo(page) {
  await page.click('[data-testid=inl-undo]');
  await page.waitForTimeout(150);
  await idle(page);
}

const reason = (page) => page.evaluate(() => {
  const r = document.querySelector('[data-testid=inl-adc-reason]');
  return r ? { mode: r.dataset.mode, key: r.dataset.key, text: r.textContent } : null;
});

/** V1b (D31): shows the ADC log `id` (the first ADC log when left out) through the toolbar's source switch. */
async function showAdc(page, id) {
  if (!(await page.locator('[data-testid=inl-chart-source]').count())) return;
  const v = id ?? (await page.evaluate(() => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean)[0] ?? null));
  if (v) await pickChoice(page, 'inl-chart-source', v);
}

/** Hovers the chart at `code` and returns the readout. */
async function hoverCode(page, code) {
  const c = await page.evaluate(() => ({ ...document.querySelector('[data-testid=inl-adc-chart]').dataset }));
  const el = page.locator('[data-testid=inl-adc-chart]');
  await el.scrollIntoViewIfNeeded();
  const r = await el.boundingBox();
  const x = +c.plotX + ((code - +c.x0) / (+c.x1 - +c.x0)) * +c.plotW;
  await page.mouse.move(r.x + x, r.y + r.height / 3);
  await page.waitForTimeout(150);
  return page.evaluate(() => {
    const h = document.querySelector('[data-testid=inl-adc-hover]');
    return h ? { code: +h.dataset.code, text: h.textContent } : null;
  });
}

async function tsv(page) {
  await page.evaluate(() => { window.__inlTsv = null; });
  await page.click('[data-testid=inl-codes-copy]');
  const t = await until(page, () => (window.__inlTsv ? { ok: true, text: window.__inlTsv } : null), null, 5000);
  return t.ok ? t.text.split('\n').map((l) => l.split('\t')) : null;
}

async function synth(h, browser, base) {
  const { ok, openPage } = h;
  const o = await openPage(browser, base, {}, '?inlFixture=adc');
  const page = o.page;
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3, null, { timeout: 60000 }).catch(() => {});
  await idle(page, 90000);
  const ids = { sine: await logId(page, 'adc-sine'), input: await logId(page, 'adc-in'), code: await logId(page, 'adc-code') };
  ok(!!(ids.sine && ids.input && ids.code), 'fixture: the logs adc-sine, adc-in and adc-code are open', JSON.stringify(ids));

  // The detected mode and its reason.
  await selectLog(page, 'adc-sine');
  await openSection(page, 'test');
  let rs = await until(page, () => {
    const r = document.querySelector('[data-testid=inl-adc-reason]');
    return r?.dataset.mode ? { ok: true, mode: r.dataset.mode, key: r.dataset.key, text: r.textContent, sel: document.querySelector('[data-testid=inl-set-adc-mode]')?.textContent } : null;
  });
  ok(rs.ok && rs.mode === 'adc-histogram' && rs.key === 'codes-only' && /whole numbers only: 255 codes/.test(rs.text) && /Automatic: ADC histogram/.test(rs.sel), 'adc-sine: detected as an ADC histogram with the reason (whole numbers only: the 255 codes seen), the switch at "Automatic: ADC histogram"', rs.text && `${rs.sel}; ${rs.text}`);
  await selectLog(page, 'adc-in');
  rs = await until(page, () => {
    const r = document.querySelector('[data-testid=inl-adc-reason]');
    return r?.dataset.mode === 'dac-staircase' ? { ok: true, mode: r.dataset.mode, key: r.dataset.key, text: r.textContent } : null;
  });
  ok(rs.ok && rs.key === 'levels-only', 'adc-in: its volts alone are detected as a DAC staircase (levels-only)', rs.text);

  // The sine's tiles, charts and Codes table.
  await showAdc(page, ids.sine);
  // V1b: the stage's charts appear after the switch; wait for the drawn chart, not only the rail's tiles.
  let b = await untilBox(page, (b) => b.log === ids.sine && !!b.tiles.amplitude && !!b.chart?.bars);
  const T = b.b?.tiles ?? {};
  ok(b.ok && T.input?.value === 'sine' && T.input?.from === 'assumed' && /assumed/.test(T.input.text), 'adc-sine: the input tile says sine, assumed', T.input?.text);
  ok(b.ok && T.missing?.value === '1' && T.missing?.codes === '77', 'adc-sine: the missing-codes tile names code 77', T.missing && `${T.missing.value}: ${T.missing.codes}`);
  ok(b.ok && Math.abs(+T.amplitude.value - 130) < 0.1 && Math.abs(+T.offset.value - 0.3) < 0.1 && T.overdrive?.state === 'both', 'adc-sine: amplitude about 130 LSB, offset about 0.3 LSB from mid-scale, both ends clipped (the fixture\'s sine)', b.b && `A ${T.amplitude?.value} ± ${T.amplitude?.u}, offset ${T.offset?.value} ± ${T.offset?.u}, ends ${T.overdrive?.state}`);
  // H1b: the gain error's row is in every ADC log's group; a histogram's says why it has none.
  ok(b.ok && T.gain?.why === 'gain-hist' && /–/.test(T.gain.text), 'adc-sine: the gain error row is "–" with its reason (a histogram cannot see a gain error)', T.gain && `${T.gain.text} (${T.gain.why})`);
  let c = b.b?.chart ?? {};
  ok(b.ok && b.b.chart && b.b.chart.kind === 'hist' && c.missing === '77' && c.missingN === '1' && c.bars === '255' && c.ideal === '256', 'adc-sine: the histogram draws 255 bars, the ideal density over 256 codes and code 77 shaded', JSON.stringify({ kind: c.kind, bars: c.bars, ideal: c.ideal, missing: c.missing }));
  let hv = await hoverCode(page, 77);
  ok(hv && hv.code === 77 && /Code 77: 0 samples/.test(hv.text) && /missing/.test(hv.text), 'adc-sine: the hover at code 77 reads 0 samples, missing', hv?.text);
  await page.click('[data-testid=inl-adc-tab-trans]');
  b = await untilBox(page, (b) => b.chart?.kind === 'trans');
  c = b.b?.chart ?? {};
  ok(b.ok && c.missing === '77' && +c.bars >= 250 && +c.inlPoints >= 250, 'adc-sine: the transition-level chart draws the DNL bars and the INL line with code 77 shaded', JSON.stringify({ bars: c.bars, inl: c.inlPoints, missing: c.missing }));
  hv = await hoverCode(page, 77);
  ok(hv && hv.code === 77 && /DNL −0\.9|DNL −1\.0/.test(hv.text) && /missing/.test(hv.text), 'adc-sine: the hover at code 77 reads its DNL near −1 LSB, missing', hv?.text);
  // A pick by arrow keys moves the code.
  await page.locator('[data-testid=inl-adc-chart]').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  const pk = await page.evaluate(() => document.querySelector('[data-testid=inl-adc-chart]')?.dataset.pick);
  ok(pk === '1', 'adc-sine: Home and → pick code 1 on the chart', pk);

  // The Codes table: the core's arrays in full precision.
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.locator('[data-testid=inl-dock-body]').waitFor({ timeout: 5000 }).catch(() => {});
  await page.click('[data-testid=inl-dock-tab-codes]').catch(() => {});
  const codesOk = await until(page, (id) => (document.querySelector('[data-testid=inl-adc-codes]')?.dataset.source === id ? { ok: true } : null), ids.sine, 10000);
  const rows = codesOk.ok ? await tsv(page) : null;
  let maxDnl = 0;
  let maxInl = 0;
  let row77 = null;
  if (rows) {
    const hd = rows[0];
    const iD = hd.indexOf('DNL end-point (LSB)');
    const iI = hd.indexOf('INL end-point (LSB)');
    for (const r of rows.slice(1)) {
      if (r[iD] !== '' && Math.abs(+r[iD]) > Math.abs(maxDnl)) maxDnl = +r[iD];
      if (r[iI] !== '' && Math.abs(+r[iI]) > Math.abs(maxInl)) maxInl = +r[iI];
      if (r[0] === '77') row77 = r;
    }
  }
  ok(rows && rows.length === 257 && row77 && row77[row77.length - 1] === 'missing' && row77[1] === '0', 'adc-sine: the Codes TSV has 256 codes, code 77 with 0 samples and the state missing', rows && `${rows.length - 1} rows; 77: ${row77?.join(' ')}`);
  ok(rows && +T['max-dnl'].value === maxDnl && +T['max-inl'].value === maxInl, 'adc-sine: the max |DNL| and |INL| tiles equal the largest of the core\'s arrays (TSV, full precision)', `${T['max-dnl']?.value} vs ${maxDnl}; ${T['max-inl']?.value} vs ${maxInl}`);
  // Code 76 picked from the table: the row of 77 next to it is marked.
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('[data-testid=inl-adc-codes-table-row]')].find((r) => r.firstElementChild?.textContent === '1');
    row?.click();
  });
  await page.locator('[data-testid=inl-adc-chart]').focus();
  for (let i = 0; i < 75; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const marked = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-adc-codes-table-row][data-marked]')].map((r) => r.firstElementChild?.textContent));
  ok(marked.includes('77'), 'adc-sine: the Codes table marks the row of code 77', marked.join(','));

  // The input kind typed as a ramp, then undone.
  await selectLog(page, 'adc-sine');
  await openSection(page, 'test');
  await choose(page, 'adc-input', 'ramp');
  b = await untilBox(page, (b) => b.log === ids.sine && b.tiles.input?.value === 'ramp');
  ok(b.ok && b.b.tiles.input.from === 'typed' && !b.b.tiles.amplitude && !!b.b.tiles.range, 'adc-sine: a typed ramp input is used (input tile typed, the ramp\'s range in place of the sine\'s amplitude)', b.b && JSON.stringify(b.b.tiles.input));
  await undo(page);
  b = await untilBox(page, (b) => b.log === ids.sine && b.tiles.input?.value === 'sine');
  ok(b.ok && b.b.tiles.input.from === 'assumed' && b.b.tiles.amplitude?.value === T.amplitude.value, 'adc-sine: undo gives back the assumed sine and the same amplitude', b.b?.tiles.amplitude?.value);

  // adc-in: linked to its code log and switched to ADC stepped, then undone.
  await selectLog(page, 'adc-in');
  await openSection(page, 'links');
  await choose(page, 'link-codeLog', ids.code);
  const hint = await until(page, () => (document.querySelector('[data-testid=inl-adc-codehint]') ? { ok: true } : null), null, 15000);
  ok(hint.ok, 'adc-in: with a code log linked, the Test section suggests ADC stepped');
  await openSection(page, 'test');
  await choose(page, 'adc-mode', 'adc-stepped');
  await showAdc(page, ids.input);
  b = await untilBox(page, (b) => b.log === ids.input && !!b.tiles.steps);
  const S = b.b?.tiles ?? {};
  ok(b.ok && b.b.mode === 'adc-stepped' && b.b.typed === 'true' && S.missing?.codes === '20' && +S.steps.value > 600 && Math.abs(+S.lsb.value - 0.01) < 2e-4, 'adc-in: ADC stepped gives the transition levels (over 600 steps, LSB about 10 mV, code 20 missing)', b.b && `steps ${S.steps?.value}, LSB ${S.lsb?.value}, missing ${S.missing?.codes}`);
  // H1b: the fixture's code width is exactly 10 mV (no gain): the gain error against 0.64 V assumed lies within 4.5 u of 0.
  ok(b.ok && S.gain?.fs === '0.64' && Number.isFinite(+S.gain.value) && Math.abs(+S.gain.value) < 4.5 * +S.gain.u && Number.isFinite(+S.gain.pct) && /LSB/.test(S.gain.text), 'adc-in: the gain error row shows the gain against 0.64 V full scale, within its uncertainty of 0 (the fixture has no gain)', S.gain && `${S.gain.text}; ${S.gain.pct} % FS; fs ${S.gain.fs}`);
  ok(b.ok && b.b.chart?.kind === 'trans' && b.b.chart.missing === '20' && !(await page.locator('[data-testid=inl-adc-tab-hist]').count()), 'adc-in: a stepped test shows the transition-level chart only, code 20 shaded', JSON.stringify(b.b?.chart ?? {}));
  const sumIn = await page.evaluate((n) => !!document.querySelector(`[data-testid=inl-summary-log][data-name="${n}"]`), 'adc-in');
  ok(!sumIn, 'adc-in: in an ADC mode it is not analysed as a DAC (no DAC summary)');
  const undoLabel = await page.evaluate(() => document.querySelector('[data-testid=inl-undo]')?.getAttribute('title') ?? '');
  ok(/ADC stepped/.test(undoLabel), 'adc-in: the undo button names the switch', undoLabel);
  await undo(page);
  rs = await until(page, (id) => {
    const r = document.querySelector('[data-testid=inl-adc-reason]');
    const sel = document.querySelector('[data-testid=inl-set-adc-mode]')?.dataset.value;
    const shownIn = document.querySelector('[data-testid=inl-charts][data-adc]')?.dataset.log === id || (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').includes(id);
    return r?.dataset.mode === 'dac-staircase' && sel === 'auto' && !shownIn ? { ok: true } : null;
  }, ids.input);
  ok(rs.ok, 'adc-in: undo goes back to the automatic DAC staircase, no ADC test shown for it');
  ok(o.rec.errors.length === 0, 'fixture: no page errors', o.rec.errors.join(' | '));
  await o.context.close();
}

const csvRows = (d) => text(d).replace(/\r\n$/, '').split('\r\n').map((l) => l.split(','));

async function untilLink(page, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const l = await page.evaluate(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null);
    if (l) return l;
    await page.waitForTimeout(100);
  }
  return null;
}

/** L11c: the ADC test's tables, charts, report, session, link and kept settings on the fixture. */
async function exportsFlow(h, browser, base) {
  const { ok, openPage } = h;
  const o = await openPage(browser, base, {}, '?inlFixture=adc');
  const page = o.page;
  // adc-code (not linked) is an ADC histogram too and comes first: adc-sine is chosen in the box.
  await untilBox(page, (b) => !!b.tiles['max-dnl']?.value, 90000);
  const sineId = await logId(page, 'adc-sine');
  await showAdc(page, sineId);
  let b = await untilBox(page, (b) => b.log === sineId && !!b.tiles['max-dnl']?.value && !!b.chart);
  const T = b.b?.tiles ?? {};

  // Tables: the Codes CSV and the code histogram CSV.
  // E6m: the Export tab's rows have their own source (the first one by default): adc-sine is chosen there.
  const codes = await grabData(page, 'adc-codes-csv', { source: `adc:${sineId}` });
  const rows = csvRows(codes);
  const hd = rows[0];
  const iD = hd.indexOf('DNL end-point (LSB)');
  let maxDnl = 0;
  for (const r of rows.slice(1)) if (r[iD] !== '' && Math.abs(+r[iD]) > Math.abs(maxDnl)) maxDnl = +r[iD];
  ok(b.ok && rows.length === 257 && /adc-sine_adc_codes\.csv$/.test(codes.name) && rows.slice(1).every((r) => r.length === hd.length), 'exports: the ADC Codes CSV has the header and one line per code (256)', `${codes.name}: ${rows.length - 1} lines, ${hd.length} columns`);
  ok(+T['max-dnl']?.value === maxDnl, 'exports: the Codes CSV\'s largest |DNL| equals the max |DNL| tile', `${maxDnl} vs ${T['max-dnl']?.value}`);
  const hist = csvRows(await grabData(page, 'adc-hist-csv', { source: `adc:${sineId}` }));
  const sum = hist.slice(1).reduce((s, r) => s + +r[1], 0);
  ok(hist.length === 257 && hist[0].join(',') === 'Code,Samples,Ideal samples,State' && sum === +T.samples?.value && hist.find((r) => r[0] === '77')?.[3] === 'missing', 'exports: the code histogram CSV has 256 codes, its samples sum to the samples tile and code 77 is missing', `${hist.length - 1} codes, ${sum} vs ${T.samples?.value}`);

  // Figures (E6): each chart through the box's button into the Export tab, an SVG from its Save ▾; the last also PDF and PNG.
  const figs = [];
  let pr = [];
  for (const kind of ['hist', 'trans']) {
    await page.click(`[data-testid=inl-adc-tab-${kind}]`);
    await untilBox(page, (b) => b.chart?.kind === kind);
    const f = await chartToTab(page, 'inl-adc-export');
    const d = await saveSelected(page, 'svg');
    figs.push({ kind, sel: f.kind, name: d.name, ...(await figureOk(page, 'svg', d)) });
    if (kind === 'trans') pr = [await figureOk(page, 'pdf', await saveSelected(page, 'pdf')), await figureOk(page, 'png', await saveSelected(page, 'png'))];
    await toAnalyser(page);
  }
  ok(figs.every((f) => f.ok && f.sel === `adc-${f.kind}`) && /adc-hist\.svg$/.test(figs[0].name) && /adc-trans\.svg$/.test(figs[1].name), 'exports: an SVG of each ADC chart (code histogram, transition levels) through its button and the Export tab has text and shapes', figs.map((f) => `${f.sel} ${f.name}: ${f.what}`).join('; '));
  ok(pr.length === 2 && pr.every((r) => r.ok), 'exports: the Export tab saves the ADC chart as PDF (font embedded) and PNG (ink)', pr.map((r) => r.what).join('; '));

  // The report: HTML opened in the page (the ADC table against the tiles, its charts) and the PDF.
  const html = await grabData(page, 'report-html');
  const rep = await page.evaluate((src) => {
    const doc = new DOMParser().parseFromString(src, 'text/html');
    const t = doc.querySelector('table[data-k=adc]');
    // The column of adc-sine (adc-code, not linked, is an ADC histogram too).
    const col = [...(t?.querySelectorAll('thead th') ?? [])].findIndex((th) => /adc-sine/.test(th.textContent));
    const row = (k) => (col > 0 ? t.querySelector(`tr[data-k="${k}"]`)?.children[col]?.textContent ?? null : null);
    return { head: [...doc.querySelectorAll('h2')].map((x) => x.textContent), mode: row('mode'), input: row('input'), dnl: row('max-dnl'), inl: row('max-inl'), missing: row('missing'), amp: row('amplitude'), offset: row('offset'), over: row('overdrive'), notes: doc.querySelectorAll('[data-k=adc-note]').length, captions: [...doc.querySelectorAll('figcaption')].map((x) => x.textContent), svgs: doc.querySelectorAll('figure svg').length };
  }, text(html));
  const sum2 = `${rep.mode} | ${rep.input} | ${rep.dnl} | ${rep.inl} | ${rep.missing} | ${rep.amp} | ${rep.offset} | ${rep.over}`;
  ok(rep.head.includes('ADC tests') && /ADC histogram/.test(rep.mode ?? '') && /sine/i.test(rep.input ?? '') && /assumed/.test(rep.input ?? '')
    && rep.dnl?.startsWith(T['max-dnl'].text) && rep.inl?.startsWith(T['max-inl'].text) && rep.missing?.startsWith('1') && rep.amp === T.amplitude.text && rep.offset?.startsWith(T.offset.text) && rep.over?.startsWith(T.overdrive.text),
  'exports: the report\'s HTML holds the ADC summary (mode, input assumed, max |DNL| and |INL|, missing codes, amplitude, offset, the ends) as the tiles show it', sum2);
  ok(rep.captions.some((c) => /Code histogram of adc-sine/.test(c)) && rep.captions.some((c) => /Transition levels of adc-sine/.test(c)) && rep.svgs >= 4, 'exports: the report\'s HTML draws the ADC charts beside the DAC ones', `${rep.svgs} charts: ${rep.captions.join('; ')}`);
  const rpdf = await grabData(page, 'report-pdf');
  const rp = rpdf.bytes.toString('latin1');
  ok(rp.startsWith('%PDF-') && (rp.match(/\/Type\s*\/Page\b/g) ?? []).length === 1, 'exports: the report PDF with the ADC tests is one page', `${rpdf.bytes.length} B`);

  // The mode and input typed, then the session, the link and the kept settings.
  await selectLog(page, 'adc-sine');
  await openSection(page, 'test');
  await choose(page, 'adc-mode', 'adc-histogram');
  await choose(page, 'adc-input', 'ramp');
  b = await untilBox(page, (b) => b.log === sineId && b.typed === 'true' && b.tiles.input?.value === 'ramp' && b.tiles.input?.from === 'typed');
  const R = b.b?.tiles ?? {};
  const same = (q) => q.ok && q.b.typed === 'true' && q.b.mode === 'adc-histogram' && q.b.tiles.input?.from === 'typed' && q.b.tiles['max-dnl']?.value === R['max-dnl']?.value && q.b.tiles['max-inl']?.value === R['max-inl']?.value && q.b.tiles.range?.text === R.range?.text;
  const what = (q) => q.b && `mode ${q.b.mode} (typed ${q.b.typed}), input ${q.b.tiles.input?.value} ${q.b.tiles.input?.from}, DNL ${q.b.tiles['max-dnl']?.value}, range ${q.b.tiles.range?.text}`;
  const ses = await grab(page, '[data-testid=inl-menu-session-save]');
  const json = JSON.parse(text(ses));
  ok(b.ok && JSON.stringify(json.edit.adc?.[sineId]) === '{"mode":"adc-histogram","input":"ramp"}', 'exports: the session file keeps the typed mode and input of adc-sine', JSON.stringify(json.edit.adc));
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const link = await untilLink(page);
  ok(!!link && !/adc-sine/.test(Buffer.from(link.split('#inl=')[1] ?? '', 'base64url').toString('utf8')), 'exports: the settings link carries the typed test without the log\'s name', link && `${link.length} characters`);
  // The kept settings: a new page of the same browser opens the fixture with the typed test.
  await page.waitForTimeout(800);
  const kp = await o.context.newPage();
  await kp.goto(page.url(), { waitUntil: 'load' });
  await untilBox(kp, (b) => !!b.tiles['max-dnl']?.value, 90000);
  await showAdc(kp, sineId);
  const kept = await untilBox(kp, (b) => b.log === sineId && b.typed === 'true' && !!b.tiles.range);
  ok(same(kept), 'exports: the kept settings give the fixture opened again the typed test and the same tiles', what(kept));
  await o.context.close();

  // A new browser: the fixture, then the session file.
  const s2 = await openPage(browser, base, {}, '?inlFixture=adc');
  await untilBox(s2.page, (b) => !!b.tiles['max-dnl']?.value, 90000);
  await s2.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await s2.page.waitForTimeout(500);
  await showAdc(s2.page, sineId);
  const fromSes = await untilBox(s2.page, (b) => b.log === sineId && b.typed === 'true' && !!b.tiles.range, 60000);
  ok(same(fromSes), 'exports: the session opened with the fixture gives the typed mode and input and the same ADC tiles', what(fromSes));
  await s2.context.close();
  // A new browser with the link.
  if (link) {
    const l2 = await openPage(browser, base, {}, `?inlFixture=adc${link.slice(link.indexOf('#'))}`);
    await untilBox(l2.page, (b) => !!b.tiles['max-dnl']?.value, 90000);
    await showAdc(l2.page, sineId);
    const fromLink = await untilBox(l2.page, (b) => b.log === sineId && b.typed === 'true' && !!b.tiles.range);
    ok(same(fromLink), 'exports: the settings link opened with the fixture gives the typed mode and input and the same ADC tiles', what(fromLink));
    ok(l2.rec.errors.length === 0, 'exports: no page errors after the link', l2.rec.errors.join(' | '));
    await l2.context.close();
  }
  ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'exports: no page error, no outside request', [...o.rec.errors, ...o.rec.outside].slice(0, 3).join(' | '));
}

async function owner(h, browser, base) {
  const { ok, openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) {
    console.log(`NOTE owner's logs not found at ${ownerDir}: the owner's checks are skipped`);
    return;
  }
  const o = await openPage(browser, base);
  const page = o.page;
  await dropFiles(page, [
    { name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') },
    { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') },
  ]);
  await waitSummary(page, { logs: 2 });
  for (const name of ['A', 'B']) {
    await selectLog(page, name);
    await openSection(page, 'test');
    const r = await until(page, () => {
      const r = document.querySelector('[data-testid=inl-adc-reason]');
      return r?.dataset.mode ? { ok: true, mode: r.dataset.mode, key: r.dataset.key, text: r.textContent } : null;
    });
    ok(r.ok && r.mode === 'dac-staircase' && r.key === 'levels-only', `owner ${name}: detected as a DAC staircase (levels-only)`, r.text);
  }
  ok(!(await page.locator('[data-testid=inl-adc-rail]').count()) && !(await page.locator('[data-testid=inl-charts][data-adc]').count()), 'owner: no ADC test is shown');
  const exp = { A: { dnl: -0.207, dnlAt: [31, 32], inl: -0.106, inlAt: 32 }, B: { dnl: -0.204, dnlAt: [31, 32], inl: -0.108, inlAt: 32 } };
  for (const name of ['A', 'B']) {
    const t = await page.evaluate((name) => {
      const g = document.querySelector(`[data-testid=inl-summary-log][data-name="${name}"]`);
      if (!g) return null;
      const d = (k) => g.querySelector(`[data-k=${k}]`)?.dataset ?? {};
      return { dnl: +d('dnl').value, prev: +d('dnl').prev, code: +d('dnl').code, inl: +d('inl').value, inlCode: +d('inl').code };
    }, name);
    const e = exp[name];
    ok(t && Math.abs(t.dnl - e.dnl) < 6e-4 && t.prev === e.dnlAt[0] && t.code === e.dnlAt[1] && Math.abs(t.inl - e.inl) < 6e-4 && t.inlCode === e.inlAt, `owner ${name}: the DAC tiles are unchanged (Checkpoint E: DNL ${e.dnl} at ${e.dnlAt.join('→')}, INL ${e.inl} at ${e.inlAt})`, t && `DNL ${t.dnl.toFixed(4)} at ${t.prev}→${t.code}, INL ${t.inl.toFixed(4)} at ${t.inlCode}`);
  }
  ok(o.rec.errors.length === 0, 'owner: no page errors', o.rec.errors.join(' | '));
  await o.context.close();
}

export async function areaAdc(browser, base, flags, h) {
  const { ok, openPage, noOverflow } = h;
  console.log('\n=== area adc');
  await synth(h, browser, base);
  await exportsFlow(h, browser, base);
  await owner(h, browser, base);

  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, '?inlFixture=adc');
  await untilBox(ph.page, (b) => !!b.tiles['max-dnl'], 90000);
  await showAdc(ph.page);
  const b = await untilBox(ph.page, (b) => !!b.chart && !!b.tiles['max-dnl'], 90000);
  let fits = false;
  if (b.ok) {
    await ph.page.locator('[data-testid=inl-adc-chart]').scrollIntoViewIfNeeded();
    const w = await noOverflow(ph.page);
    const tw = await ph.page.evaluate(() => document.querySelector('[data-testid=inl-adc-tiles]')?.scrollWidth ?? 0);
    fits = w.sw <= w.w && w.bw <= w.w && tw <= w.w;
    if (!fits) console.log(`  ${JSON.stringify(w)} tiles ${tw}`);
    if (flags.shots) await ph.page.screenshot({ path: `${h.OUT}/adc-phone.png` });
  }
  if (!b.ok) console.log(`  ${JSON.stringify(b.b)?.slice(0, 400)}`);
  ok(fits, 'phone 390×844: the ADC test draws without sideways overflow');
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
  // K11b (BL419): the ADC rail's picked-code block (ui-k11b.mjs).
  await areaAdcK11b(browser, base, flags, h);
  // K22 (BL401–BL406, BL442–BL445, BL448, BL812): the fields, verdict, warnings, code range and wait (ui-k22.mjs).
  await areaAdcK22(browser, base, flags, h);
}
