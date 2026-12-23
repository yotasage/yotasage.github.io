// K23 of the backlog sweep (docs/inl-dnl/notes-K23.md): an ADC test's files, report, figures, limits and theory on the
// real page, run by the areas adc, exports, report, exporttab and theory (`--area k23`: all of them). The saved Python
// script is run on the CSV saved beside it and its numbers compared with the page's tiles and with the engine compiled
// by ui-k22.mjs. Saves k23-*.png, at most 1 000 px wide, with --shots; the PDFs in out/k23/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { findPython, runPy } from './py-util.mjs';
import { grab, grabData, SESSION, text, toExport } from './ui-exports.mjs';
import { openSection, pickChoice, showResults } from './ui-insp.mjs';
import { idle, logId, near, openFixture, selectLog, sineRun, sweepCsv, type, untilTiles } from './ui-k22.mjs';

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

const PARTS = [['exports', files], ['report', report]];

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
