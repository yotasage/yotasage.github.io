// K23 of the backlog sweep (docs/inl-dnl/notes-K23.md): an ADC test's files, report, figures, limits and theory on the
// real page, run by the areas adc, exports, report, exporttab and theory (`--area k23`: all of them). The saved Python
// script is run on the CSV saved beside it and its numbers compared with the page's tiles and with the engine compiled
// by ui-k22.mjs. Saves k23-*.png, at most 1 000 px wide, with --shots; the PDFs in out/k23/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { findPython, runPy } from './py-util.mjs';
import { chartToTab, grab, grabData, saveSelected, SESSION, text, toAnalyser, toExport } from './ui-exports.mjs';
import { openSection, pickChoice, showResults } from './ui-insp.mjs';
import { engine, idle, logId, near, openFixture, selectLog, setHeadLimit, sineRun, sweepCsv, type, untilTiles } from './ui-k22.mjs';
import { openTheory } from './ui-theory.mjs';

const rowsOf = (d) => text(d).trim().split(/\r?\n/).map((l) => {
  const out = [];
  for (const m of l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) out.push(m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]);
  return out;
});
const LANG = (page) => page.click('[data-testid=inl-lang]');

/** The fixture with the sine typed (1.3 V, centre 1.283 V, 0 … 2.56 V) and limits of ±0.3 LSB INL and ±0.5 LSB DNL. */
const TYPED = { fullScale: 2.56, rangeLow: 0, sine: { amplitude: 1.3, centre: 1.283, u: 0.002 } };
async function typedFixture(h, browser, base, ctx) {
  const o = await openFixture(h, browser, base, ctx);
  await selectLog(o.page, 'adc-sine');
  await openSection(o.page, 'test');
  for (const [k, v] of [['amplitude', '1.3'], ['centre', '1.283'], ['sine-u', '2 mV'], ['fullScale', '2.56'], ['rangeLow', '0']]) await type(o.page, `adc-${k}`, v);
  await untilTiles(o.page, (t) => !!t.offset?.pct);
  return o;
}
async function sweepPage(h, browser, base) {
  const o = await h.openPage(browser, base);
  const { page } = o;
  await page.waitForSelector('[data-testid=inl-stage]');
  await h.dropFiles(page, [{ name: 'sweep.csv', b64: Buffer.from(sweepCsv()).toString('base64') }]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 1, null, { timeout: 60000 });
  await idle(page);
  const id = await logId(page, 'sweep');
  await selectLog(page, 'sweep');
  await openSection(page, 'test');
  await pickChoice(page, 'inl-set-adc-mode', 'adc-stepped');
  await untilTiles(page, (q) => !!q.steps?.value);
  await type(page, 'adc-fullScale', '640');
  await type(page, 'adc-rangeLow', '0');
  await untilTiles(page, (q) => !!q.offset?.pct);
  return { ...o, id };
}

/** The script and its CSV saved from the page, run as a visitor would, against the tiles. */
async function runScript(h, page, id, csvKind, t, name) {
  const { ok } = h;
  const dir = h.join(h.OUT, 'k23', name);
  mkdirSync(dir, { recursive: true });
  const py = await grabData(page, 'adc-script', { source: `adc:${id}` });
  const csv = await grabData(page, csvKind, { source: `adc:${id}` });
  for (const f of [py, csv]) writeFileSync(h.join(dir, f.name), f.bytes);
  const r = await runPy(findPython(), h.join(dir, py.name), dir, {}, undefined, ['--json']);
  let j = null;
  try {
    j = JSON.parse(r.out);
  } catch { /* shown below */ }
  const eq = (a, v, u) => !!a && near(v, a[0]) && near(u, a[1]);
  ok(!!j && !r.err.trim() && eq(j.max_dnl, t['max-dnl'].value, t['max-dnl'].u) && eq(j.max_inl, t['max-inl'].value, t['max-inl'].u) && j.missing.join() === t.missing.codes
    && eq(j.lsb, t.lsb.value, j.lsb[1]) && eq(j.gain.lsb, t.gain.value, t.gain.u) && eq(j.offset.lsb, t.offset.value, t.offset.u),
  `BL407: ${name}'s script, run on the CSV saved beside it (${csv.name}), prints the tiles' DNL, INL, missing codes, LSB, gain and offset errors to 1e-9`,
  j ? `INL ${j.max_inl[0]} against ${t['max-inl'].value}, offset ${j.offset.lsb[0]} against ${t.offset.value}` : r.err.slice(-300));
  return j;
}

/** BL407 and the tables: script, readings, Codes with their new columns, results in EN and NB. */
async function files(h, browser, base) {
  const { ok } = h;
  let o = await typedFixture(h, browser, base);
  let t = await untilTiles(o.page, (q) => !!q.offset?.pct);
  await runScript(h, o.page, o.id, 'adc-hist-csv', t, 'histogram');
  const e = sineRun(TYPED);
  let c = rowsOf(await grabData(o.page, 'adc-codes-csv', { source: `adc:${o.id}` }));
  const at = (r, name) => r[c[0].indexOf(name)];
  ok(c[0].includes('Transition (V)') && c.slice(1).every((r, k) => (at(r, 'Transition (V)') === '' ? !Number.isFinite(e.histogram.known.t[k]) : near(at(r, 'Transition (V)'), e.histogram.known.t[k]) && near(at(r, 'Transition u (V)'), e.histogram.known.tU[k]))),
    'the Codes CSV has the levels in volts with u when the input is typed, equal to the engine\'s', c[0].join(' | '));
  for (const lang of ['en', 'nb']) {
    if (lang === 'nb') {
      await LANG(o.page);
      await o.page.waitForTimeout(400);
      t = await untilTiles(o.page, (q) => !!q.offset?.pct);
    }
    const r = rowsOf(await grabData(o.page, 'adc-results-csv', { source: `adc:${o.id}` }));
    const find = (label, unit) => r.find((q) => q[0] === label && (unit === undefined || q[3] === unit));
    const W = lang === 'en' ? ['Offset error', 'Gain error', 'Range starts at', 'Sine amplitude (peak)'] : ['Forskyvningsfeil', 'Forsterkningsfeil'];
    const off = find(W[0], 'LSB');
    ok(!!off && near(off[1], Number(t.offset.value)) && near(off[2], Number(t.offset.u)) && near(find(W[0], '% FS')?.[1], Number(t.offset.pct)) && near(find(W[1], 'LSB')?.[1], Number(t.gain.value)) && r.every((q) => q.length === 6),
      `the results CSV (${lang}) has the offset and gain errors in full with u, in the page's words`, off?.join(' | ') ?? r.map((q) => q[0]).join(', '));
    ok(r.filter((q) => q[5] === (lang === 'en' ? 'typed setting' : 'skrevet innstilling')).length === 4, `the results CSV (${lang}) lists the typed settings (amplitude, centre, full scale, start)`, r.filter((q) => /typed setting|skrevet innst/.test(q[5])).map((q) => `${q[0]}: ${q[4]}`).join('; '));
  }
  ok(o.rec.errors.length === 0, 'K23 files: no page error', o.rec.errors.join(' | '));
  await o.context.close();

  o = await sweepPage(h, browser, base);
  t = await untilTiles(o.page, (q) => !!q.hysteresis?.value && !!q.offset?.pct);
  const j = await runScript(h, o.page, o.id, 'adc-steps-csv', t, 'stepped');
  ok(!!j?.hysteresis && near(j.hysteresis.max[0], Number(t.hysteresis.value)) && near(j.hysteresis.max[1], Number(t.hysteresis.u)) && near(j.hysteresis.mean[0], Number(t.hysteresis.mean)), 'BL407: the script\'s hysteresis is the tile\'s', t.hysteresis?.text);
  c = rowsOf(await grabData(o.page, 'adc-codes-csv', { source: `adc:${o.id}` }));
  const iH = c[0].indexOf('Hysteresis (mV)');
  const max = Math.max(...c.slice(1).map((r) => Math.abs(Number(r[iH] || 0))));
  ok(iH > 0 && near(max / Number(t.lsb.value), Math.abs(Number(t.hysteresis.value)), 1e-6), 'the Codes CSV of a test swept both ways has the hysteresis per transition, its largest the tile\'s', `${max} mV`);
  await o.context.close();
}

/** The report's ADC table, notes and setup lines against the tiles, and one page. */
async function report(h, browser, base) {
  const { ok } = h;
  const parse = (page, d) => page.evaluate((src) => {
    const doc = new DOMParser().parseFromString(src, 'text/html');
    const tb = doc.querySelector('table[data-k=adc]');
    const heads = [...(tb?.querySelectorAll('thead th') ?? [])].map((q) => q.textContent);
    return { cols: heads.map((name, i) => ({ name, rows: Object.fromEntries([...tb.querySelectorAll('tbody tr')].map((r) => [r.dataset.k, r.children[i]?.textContent])) })), notes: [...doc.querySelectorAll('[data-k=adc-note]')].map((q) => q.textContent), body: doc.body.textContent };
  }, text(d));
  const save = (name, d) => {
    mkdirSync(h.join(h.OUT, 'k23'), { recursive: true });
    writeFileSync(h.join(h.OUT, 'k23', name), d.bytes);
    return (d.bytes.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
  };
  const o = await typedFixture(h, browser, base);
  await showResults(o.page);
  const shown = await untilTiles(o.page, (q) => !!q.offset?.pct);
  const r = await parse(o.page, await grabData(o.page, 'report-html'));
  const col = r.cols.find((q) => /adc-sine/.test(q.name))?.rows ?? {};
  const val = (k) => col[k]?.split(' · ')[0].replace(/ from mid-scale$/, '');
  ok(['offset', 'gain', 'lsb', 'sine-offset'].every((k) => val(k) && shown[k]?.text.includes(val(k))), 'the report\'s ADC table has the offset and gain errors, the LSB in volts and the sine\'s own offset as the rail shows them', ['offset', 'gain', 'lsb', 'sine-offset'].map((k) => `${k}: ${col[k]} (${shown[k]?.text})`).join(' | '));
  ok(/ADC test of adc-sine, typed: Sine amplitude \(peak\): 1\.3 V, u 0\.002 V; Sine centre: 1\.283 V; Full scale: 2\.56 V; Range starts at: 0 V\./.test(r.body), 'the report\'s setup names the typed settings', r.body.match(/ADC test of adc-sine[^.]*(\.\d[^.]*)*\./)?.[0]);
  ok(r.notes.some((n) => /adc-code · ADC: Gain error: A histogram sees a gain error only when/.test(n)) && r.cols.find((q) => /adc-code/.test(q.name))?.rows.gain === '–', 'the report says why adc-code has no gain error, in the page\'s words', r.notes.join(' | '));
  ok(save('report-typed.pdf', await grabData(o.page, 'report-pdf', { ms: 120000 })) === 1, 'the report with three ADC tests stays one page');
  // The last row: scrolled to first, as a scroll closes its list.
  await toExport(o.page);
  await o.page.locator('[data-testid=inl-xt-data-row][data-kind="session-python"]').scrollIntoViewIfNeeded();
  await o.page.waitForTimeout(500);
  const ses = text(await grabData(o.page, 'session-python', { source: `adc:${o.id}`, ms: 120000 }));
  ok(ses.includes('Offset error') && ses.includes('Gain error') && ses.includes('typed: Sine amplitude'), 'the session script\'s numbers have the offset and gain errors and the typed settings');
  ok(o.rec.errors.length === 0, 'K23 report: no page error', o.rec.errors.join(' | '));
  await o.context.close();
  const s = await sweepPage(h, browser, base);
  const t = await untilTiles(s.page, (q) => !!q.hysteresis?.value);
  const q = await parse(s.page, await grabData(s.page, 'report-html'));
  ok(q.cols[1]?.rows.hysteresis && t.hysteresis.text.includes(q.cols[1].rows.hysteresis.split(' · ')[0]), 'the report has a swept test\'s hysteresis', q.cols[1]?.rows.hysteresis);
  ok(save('report-sweep.pdf', await grabData(s.page, 'report-pdf', { ms: 120000 })) === 1, 'the swept test\'s report is one page');
  await s.context.close();
}

const setCodes = async (page, a, b) => {
  await page.click('[data-testid=inl-adc-range]');
  if (a === null) await page.click('[data-testid=inl-adc-range-all]');
  else {
    await page.fill('[data-testid=inl-adc-range-from]', String(a));
    await page.fill('[data-testid=inl-adc-range-to]', String(b));
    await page.click('[data-testid=inl-adc-range-set]');
  }
  await page.waitForTimeout(250);
};
const pic = async (page, flags, h, name, clip) => {
  if (flags.shots) await page.screenshot({ path: h.join(h.OUT, `k23-${name}.png`), clip: clip ?? { x: 440, y: 0, width: 1000, height: 900 } });
};

/** The figures' codes: the page's by default, all, typed axes, undo; the preview's axis and the saved files. */
async function figures(h, browser, base, flags) {
  const { ok } = h;
  const { page, context, rec } = await openFixture(h, browser, base);
  await selectLog(page, 'adc-sine');
  await page.click('[data-testid=inl-adc-tab-trans]');
  await setCodes(page, 60, 90);
  const F = '[data-testid=inl-xt-figure-panel]';
  const state = async () => {
    await page.waitForTimeout(400);
    if (!(await page.locator(F).count())) await page.click('[data-testid=inl-xt-tab-figure]');
    await page.waitForSelector('[data-testid=inl-xt-f-codes]', { timeout: 10000 });
    return page.evaluate(() => {
      const x = [...document.querySelectorAll('[data-testid=inl-xt-f-range][data-axis=x]')].map((q) => (q.matches('input') ? q : q.querySelector('input')));
      const c = document.querySelector('[data-testid=inl-xt-f-codes]');
      return { codes: c.dataset.value ?? c.querySelector('[data-value]')?.dataset.value, text: c.textContent, x: x.map((q) => q.value || q.placeholder), fitAll: !document.querySelector('[data-testid=inl-xt-f-fitall]').disabled };
    });
  };
  const files = async () => {
    const out = {};
    for (const f of ['python', 'tikz', 'svg']) {
      const d = await saveSelected(page, f);
      out[f] = text(d);
      mkdirSync(h.join(h.OUT, 'k23'), { recursive: true });
    }
    return { out, py: /59\.25, 90\.75/.test(out.python), tikz: /xmin\s*=\s*59\.25/.test(out.tikz) && /xmax\s*=\s*90\.75/.test(out.tikz), svg: />80</.test(out.svg) && !/>200</.test(out.svg) };
  };
  await toExport(page);
  await page.click('[data-testid=inl-xt-add]');
  await page.waitForSelector('[data-testid=inl-xt-add-panel]');
  const key = `adc:${await logId(page, 'adc-sine')}`;
  if ((await page.getAttribute('[data-testid=inl-xt-add-panel]', 'data-source')) !== key) {
    await page.click('[data-testid=inl-xt-add-source]');
    await page.click(`[data-testid=inl-xt-add-source-list] [role=option][data-value="${key}"]`);
  }
  await page.click('[data-testid=inl-xt-kind][data-kind="adc-trans"]');
  const is = (q, codes, a, b) => q.codes === codes && q.x.length >= 2 && Math.abs(Number(q.x[0].replace('−', '-')) - a) < 0.3 && Math.abs(Number(q.x[1]) - b) < 0.3;
  const s1 = await state();
  await pic(page, flags, h, 'figure-page');
  ok(is(s1, 'page', 59.25, 90.75) && /60 to 90/.test(s1.text) && s1.fitAll, 'a new transition figure shows the codes the Analyser shows, and its Codes field says so', JSON.stringify(s1));
  const f1 = await files();
  ok(f1.py && f1.tikz && f1.svg, 'its SVG, Python and TikZ have the axis of codes 60 to 90', JSON.stringify({ py: f1.py, tikz: f1.tikz, svg: f1.svg, l: f1.out.python.match(/.*xlim.*/)?.[0], t: f1.out.tikz.match(/xmin.{0,40}/)?.[0] }));
  await state();
  await pickChoice(page, 'inl-xt-f-codes', 'all');
  const s2 = await state();
  await pic(page, flags, h, 'figure-all');
  // Undone before any file is saved: the choice of formats is a step of its own.
  await page.click('[data-testid=inl-export-view] [data-testid=inl-xt-undo]');
  ok(is(await state(), 'page', 59.25, 90.75), 'undo takes the choice back');
  await page.click('[data-testid=inl-export-view] [data-testid=inl-xt-redo]');
  const f2 = await files();
  ok(s2.codes === 'all' && Number(s2.x[1]) > 250 && !f2.py && !f2.tikz && !f2.svg, 'All codes shows them all, in the files too', JSON.stringify(s2));
  await state();
  await pickChoice(page, 'inl-xt-f-codes', 'page');
  await state();
  await page.click('[data-testid=inl-xt-f-fitall]');
  ok((await state()).codes === 'all', 'Fit all shows all codes while the figure follows the Analyser');
  await pickChoice(page, 'inl-xt-f-codes', 'page');
  await state();
  const input = page.locator('[data-testid=inl-xt-f-range][data-axis=x][data-end="0"]').first();
  const box = (await input.evaluate((q) => q.matches('input'))) ? input : input.locator('input');
  await box.fill('70');
  await box.press('Enter');
  const s3 = await state();
  ok(s3.codes === 'own' && Number(s3.x[0]) === 70, 'an axis typed goes first, and the field says so', JSON.stringify(s3));
  await pickChoice(page, 'inl-xt-f-codes', 'page');
  ok(is(await state(), 'page', 59.25, 90.75), 'the Analyser\'s codes can be chosen again');
  await toAnalyser(page);
  await setCodes(page, 100, 140);
  await toExport(page);
  const s4 = await state();
  ok(is(s4, 'page', 99.25, 140.75), 'the figure follows the range changed in the Analyser', JSON.stringify(s4));
  ok(rec.errors.length === 0, 'K23 figures: no page error', rec.errors.join(' | '));
  await context.close();
}

/** The limits on the chart, in the Codes tab and its CSV, against checkAdcLimits. */
async function limits(h, browser, base, flags) {
  const { ok } = h;
  const { page, context, rec, id } = await openFixture(h, browser, base);
  await selectLog(page, 'adc-sine');
  await page.click('[data-testid=inl-adc-tab-trans]');
  const lim = () => page.evaluate(() => JSON.parse(document.querySelector('[data-testid=inl-adc-chart]').dataset.limits || '{}'));
  const none = await lim();
  await setHeadLimit(page, 'inl', '0.5');
  await setHeadLimit(page, 'dnl', '0.3');
  await page.waitForTimeout(300);
  const l = await lim();
  ok(!none.inl && !none.dnl && l.inl?.value === 0.5 && l.dnl?.value === 0.3, 'the ADC chart draws ±0.5 LSB INL and ±0.3 LSB DNL once they are typed, and none before', JSON.stringify(l));
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.click('[data-testid=inl-dock-tab-codes]');
  await page.waitForSelector('[data-testid=inl-adc-codes]');
  const heads = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-adc-codes] [role=columnheader], [data-testid=inl-adc-codes] th')].map((q) => q.textContent.trim()));
  ok(heads.some((q) => /^Limits/.test(q)), 'the Codes tab has the verdict per code', heads.join(' | '));
  await pic(page, flags, h, 'limits-light', { x: 0, y: 0, width: 1000, height: 900 });
  await page.evaluate(() => { document.documentElement.dataset.dsTheme = 'dark'; });
  await page.waitForTimeout(400);
  await pic(page, flags, h, 'limits-dark', { x: 0, y: 0, width: 1000, height: 900 });
  await page.evaluate(() => { document.documentElement.dataset.dsTheme = 'light'; });
  const c = rowsOf(await grabData(page, 'adc-codes-csv', { source: `adc:${id}` }));
  const i = c[0].findIndex((q) => /^Limits/.test(q));
  const chk = engine().checkAdcLimits(sineRun({}), 'terminal', { inl: 0.5, dnl: 0.3 });
  const bad = c.slice(1).filter((r, k) => {
    const [a, b] = [chk.inl[k], chk.dnl[k]];
    const want = a === 'fail' && b === 'fail' ? 'fail INL and DNL' : a === 'fail' ? 'fail INL' : b === 'fail' ? 'fail DNL' : a || b ? 'pass' : '';
    return r[i] !== want;
  });
  ok(i > 0 && c.length === 257 && bad.length === 0 && chk.failCodes.length > 0, `the Codes CSV has the engine's verdict on all 256 codes (${chk.failCodes.length} fail)`, `${c[0][i]}: ${JSON.stringify([...new Set(c.slice(1).map((r) => r[i]))])} ${bad.slice(0, 3).join(' / ')}`);
  await setCodes(page, 60, 90);
  const f = await chartToTab(page, 'inl-adc-export');
  const svg = text(await saveSelected(page, 'svg'));
  await pic(page, flags, h, 'limits-figure');
  ok(f.kind === 'adc-trans' && /INL ±0\.5 LSB/.test(svg) && /DNL ±0\.3 LSB/.test(svg), 'the figure has the limits, named in its legend', f.kind);
  ok(rec.errors.length === 0, 'K23 limits: no page error', rec.errors.join(' | '));
  await context.close();
}

/** The new paragraphs and the results' links to them, on a swept test and on a sine fitted in time. */
async function theory(h, browser, base, flags) {
  const { ok } = h;
  const follow = async (page, k, part) => {
    await showResults(page);
    const more = page.locator('[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-more]:not([open]) > summary');
    while (await more.count()) await more.first().click();
    const a = page.locator(`[data-testid=inl-adc-rail][data-shown] [data-k="${k}"] [data-testid=inl-rail-info]`).first();
    const href = await a.getAttribute('href', { timeout: 5000 }).catch(() => null);
    if (href) await a.click();
    await page.waitForFunction((q) => document.activeElement?.closest('section[data-part]')?.id === q, `inl-theory-adc-${part}`, { timeout: 8000 }).catch(() => {});
    const q = await page.evaluate((i) => {
      const s = document.getElementById(i);
      const b = s?.getBoundingClientRect();
      return { focus: document.activeElement?.closest('section[data-part]')?.id, seen: !!b && b.top >= 0 && b.top < innerHeight, eq: !!s?.querySelector('.katex') && !s.querySelector('.katex-error'), p: s?.querySelector('p')?.textContent ?? '' };
    }, `inl-theory-adc-${part}`);
    await pic(page, flags, h, `theory-${part}`, { x: 220, y: 0, width: 1000, height: 900 });
    ok(href === `#inl-theory-adc-${part}` && q.focus === `inl-theory-adc-${part}` && q.seen && q.eq, `the ${k} result links to its own paragraph, with its formula`, JSON.stringify({ href, ...q, p: q.p.slice(0, 60) }));
    await page.click('[data-testid=inl-ws-analyser]');
    await page.waitForTimeout(300);
    return q.p;
  };
  const s = await sweepPage(h, browser, base);
  const hyst = await follow(s.page, 'hysteresis', 'hysteresis');
  ok(/tool’s own definition/.test(hyst) && !/IEEE/.test(hyst), 'the hysteresis paragraph calls its definition the tool\'s own');
  await follow(s.page, 'offset', 'offset');
  await LANG(s.page);
  await openTheory(s.page);
  await s.page.waitForTimeout(400);
  const nb = await s.page.evaluate(() => ['offset', 'hysteresis', 'fit'].map((p) => document.querySelector(`#inl-theory-adc-${p} p`)?.textContent ?? ''));
  ok(/ideelle/.test(nb[0]) && /verktøyets egen definisjon/.test(nb[1]) && /minste kvadraters/.test(nb[2]), 'the three paragraphs are there in Norwegian', nb.map((q) => q.slice(0, 40)).join(' | '));
  ok(s.rec.errors.length === 0, 'K23 theory: no page error', s.rec.errors.join(' | '));
  await s.context.close();
  const o = await openFixture(h, browser, base);
  await selectLog(o.page, 'adc-sine');
  await openSection(o.page, 'test');
  await o.page.check('[data-testid=inl-set-adc-sineFit]');
  await untilTiles(o.page, (q) => !!q.fit);
  await follow(o.page, 'fit', 'fit');
  await o.context.close();
}

const PARTS = [['adc', limits], ['exports', files], ['report', report], ['exporttab', figures], ['theory', theory]];

export async function k23Areas(browser, base, flags, h, want, all) {
  for (const [area, part] of PARTS) {
    if (!all && !want(area)) continue;
    console.log(`\n--- K23 ${part.name} (area ${area})`);
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K23 ${part.name}: ran to its end`, String(e.stack ?? e.message).slice(0, 600));
    }
  }
}
