// K32 on the real page (called by ui-k32.mjs): the ADC test's two answers of 2026-12-24.
// - `offer` (adc, settings): a file with an input and a code column is offered the stepped test with a button, and stays as
//   it was until it is pressed; undo and Default go back; phone width, Norwegian.
// - `unit` (adc, exports, report, memory): a histogram's typed input in mV, then in a unit of the visitor's own: the same
//   DNL and INL as in volts, the unit in the tiles, the Codes tab and CSV, the results, the Python script (run), the report,
//   the session and the settings link; a limit in volts converted or undecided; undo and Default; phone, Norwegian.
import { mkdirSync, writeFileSync } from 'node:fs';
import { grab, grabData, SESSION, text, toAnalyser } from './ui-exports.mjs';
import { openSection, pickChoice, showResults } from './ui-insp.mjs';
import { idle, near, openFixture, selectLog, sineRun, sweepCsv, type, undo, untilTiles } from './ui-k22.mjs';
import { findPython, runPy } from './py-util.mjs';

const RAW = /\binl\.[a-zA-Z]+\.[a-zA-Z.]+/;
const modeOf = (page) => page.evaluate(() => ({ reason: document.querySelector('[data-testid=inl-adc-reason]')?.dataset.mode ?? '', set: document.querySelector('[data-testid=inl-set-adc-mode]')?.dataset.value ?? '' }));
const undoTitle = (page) => page.getAttribute('[data-testid=inl-undo]', 'title');

export async function offer(h, browser, base) {
  const { ok, OUT, join } = h;
  const b64 = Buffer.from(sweepCsv()).toString('base64');
  for (const phone of [false, true]) {
    const o = await h.openPage(browser, base, { viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 1000 } });
    const { page } = o;
    if (phone) {
      await page.evaluate(() => { document.documentElement.dataset.dsTheme = 'dark'; });
      await page.click('[data-testid=inl-lang]');
      await page.waitForTimeout(500);
    }
    await h.dropFiles(page, [{ name: 'sweep.csv', b64 }]);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 1, null, { timeout: 60000 });
    await idle(page);
    await selectLog(page, 'sweep');
    await openSection(page, 'test');
    const m0 = await modeOf(page);
    const btn = page.locator('[data-testid=inl-adc-use-columns]');
    await btn.scrollIntoViewIfNeeded();
    const box = await btn.boundingBox();
    const words = await page.evaluate(() => document.querySelector('[data-testid=inl-adc-test]').textContent);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(m0.set === 'auto' && m0.reason !== 'adc-stepped' && !!box && box.x + box.width <= (phone ? 390 : 1440) && wide <= (phone ? 391 : 1441) && !RAW.test(words), `K32: a file with Vin and Code is offered the stepped test and not tested by itself${phone ? ' (phone, Norwegian)' : ''}`, `${m0.reason}; ${await btn.textContent()}`);
    await page.screenshot({ path: join(OUT, `k32-offer${phone ? '-phone' : ''}.png`), ...(phone ? {} : { clip: { x: 440, y: 0, width: 1000, height: 1000 } }) });
    await btn.click();
    await page.waitForTimeout(200);
    await idle(page);
    const t = await untilTiles(page, (q) => !!q.steps?.value, phone ? 3000 : 30000);
    const m1 = await modeOf(page);
    ok(m1.set === 'adc-stepped' && (phone || t.ok) && !(await btn.count()) && /ADC/.test(await undoTitle(page) ?? ''), 'K32: the button runs the stepped test and goes away; one undo entry', `${await undoTitle(page)}; ${t.lsb?.text}`);
    if (!phone) {
      await undo(page);
      ok((await modeOf(page)).set === 'auto' && (await btn.count()) === 1, 'K32: undo goes back, the button with it');
      await btn.click();
      await untilTiles(page, (q) => !!q.steps?.value);
      await idle(page);
      await page.click('[data-testid=inl-set-adc-mode-reset]');
      await btn.waitFor({ timeout: 20000 }).catch(() => {});
      await idle(page);
      ok((await modeOf(page)).set === 'auto' && (await btn.count()) === 1, "K32: the field's own reset goes back too");
    }
    ok(o.rec.errors.length === 0, 'K32 offer: no page error', o.rec.errors.join(' | '));
    await o.context.close();
  }
}

const UNIT = '[data-testid=inl-set-adc-unit]';
const unitNow = (page) => page.evaluate((q) => document.querySelector(q)?.dataset.value ?? null, UNIT);
const lines = (d) => text(d).replace(/^\ufeff/, '').trimEnd().split('\r\n');

export async function unit(h, browser, base) {
  const { ok, OUT, join } = h;
  const o = await openFixture(h, browser, base);
  const { page, id } = o;
  await selectLog(page, 'adc-sine');
  await openSection(page, 'test');
  ok((await unitNow(page)) === 'V', 'K32: the unit of a typed input is V until another is chosen');
  await type(page, 'adc-amplitude', '1.3');
  const v0 = await untilTiles(page, (q) => !!q.lsb?.value);
  ok(/V$/.test(v0.lsb.text.split(' ± ')[0]) || / m?V/.test(v0.lsb.text), 'K32: volts as before', v0.lsb.text);
  // The unit alone: the number stays as typed.
  await pickChoice(page, 'inl-set-adc-unit', 'mV');
  const kept = await untilTiles(page, (q) => q.lsb?.unit === 'mV' || / mV/.test(q.lsb?.text ?? ''));
  ok((await page.inputValue('[data-testid=inl-set-adc-amplitude]')) === '1.3 mV' && near(kept.lsb.value, Number(v0.lsb.value)), 'K32: another unit keeps the number typed and says so in its field', kept.lsb.text);
  // The same input in mV; "1.3 V" typed in the mV field is 1300.
  await type(page, 'adc-amplitude', '1.3 V');
  for (const [k, v] of [['centre', '1283'], ['sine-u', '2'], ['fullScale', '2560'], ['rangeLow', '0']]) await type(page, `adc-${k}`, v);
  const more = { fullScale: 2560, rangeLow: 0, sine: { amplitude: 1300, centre: 1283, u: 2 } };
  const r = sineRun(more);
  const rv = sineRun({ fullScale: 2.56, rangeLow: 0, sine: { amplitude: 1.3, centre: 1.283, u: 0.002 } });
  const full = (q) => near(q.lsb?.value, r.histogram.known.terminal.lsb) && near(q.offset?.value, rv.transitions.offset.terminal.offsetLsb) && near(q.gain?.value, rv.transitions.gain.terminal.gainLsb);
  const t = await untilTiles(page, full);
  ok(t.ok && t['max-dnl'].text === v0['max-dnl'].text && t['max-inl'].text === v0['max-inl'].text && t['max-inl'].value === v0['max-inl'].value, 'K32: the same input typed in mV gives the DNL, INL, offset and gain errors of the one in volts, in LSB', `${t['max-inl'].text}; ${t.offset.text}`);
  ok(/ mV/.test(t.lsb.text) && /2560 mV/.test(t.gain.text) && / mV/.test(t.offset.text) && !/[^m]V\b/.test(`${t.lsb.text} ${t.gain.text} ${t.offset.text}`), 'K32: the LSB, the full scale and the offset are in mV', `${t.lsb.text} | ${t.gain.text} | ${t.offset.text}`);
  await page.screenshot({ path: join(OUT, 'k32-unit.png'), clip: { x: 440, y: 0, width: 1000, height: 1000 } });

  // The chart's readout, then the files.
  await page.click('[data-testid=inl-adc-tab-trans]');
  await page.locator('[data-testid=inl-adc-chart]').focus();
  await page.keyboard.press('Home');
  for (let k = 0; k < 10; k++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  const hv = await page.evaluate(() => document.querySelector('[data-testid=inl-adc-hover]')?.textContent ?? '');
  ok(/ = [−\d.]+ mV/.test(hv), 'K32: the level under the pointer is in mV', hv);
  const src = { source: `adc:${id}` };
  const codes = lines(await grabData(page, 'adc-codes-csv', src));
  const at = codes[0].split(',').indexOf('Transition (mV)');
  ok(at > 0 && !codes[0].includes('(V)') && near(codes[11].split(',')[at], r.histogram.known.t[10]), 'K32: the Codes CSV has the levels in mV', codes[0]);
  const res = lines(await grabData(page, 'adc-results-csv', src)).map((l) => l.split(','));
  ok(res.some((q) => q[3] === 'mV') && !res.some((q) => q[3] === 'V'), 'K32: the results CSV is in mV', res.filter((q) => q[3] === 'mV').map((q) => q[0]).join(', '));
  const dir = join(OUT, 'k32');
  mkdirSync(dir, { recursive: true });
  const py = await grabData(page, 'adc-script', src);
  const csv = await grabData(page, 'adc-hist-csv', src);
  for (const f of [py, csv]) writeFileSync(join(dir, f.name), f.bytes);
  const run = await runPy(findPython(), join(dir, py.name), dir);
  const js = await runPy(findPython(), join(dir, py.name), dir, {}, undefined, ['--json']);
  let j = null;
  try { j = JSON.parse(js.out); } catch { /* shown below */ }
  ok(/^UNIT = ["']mV["']/m.test(text(py)) && / mV/.test(run.out) && !!j && near(j.max_inl[0], Number(t['max-inl'].value)) && near(j.lsb[0], Number(t.lsb.value)) && near(j.offset.lsb[0], Number(t.offset.value)), 'K32: the Python script, run, prints the same numbers in mV', js.err.slice(-200) || run.out.split('\n').find((l) => / mV/.test(l)));
  const html = text(await grabData(page, 'report-html', { ms: 120000 }));
  ok(/Sine amplitude \(peak\): 1300 mV, u 2 mV; Sine centre: 1283 mV; Full scale: 2560 mV; Range starts at: 0 mV/.test(html), 'K32: the report names the input in mV', html.match(/Sine amplitude \(peak\)[^<]{0,120}/)?.[0]);

  // Session and link; a limit in volts on it.
  const ses = JSON.parse(text(await grab(page, SESSION)));
  ok(ses.edit.adc[id].more.unit === 'mV', 'K32: the session holds the unit', JSON.stringify(ses.edit.adc[id]));
  await toAnalyser(page);
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const link = await page.waitForFunction(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null, null, { timeout: 20000 }).then((v) => v.jsonValue(), () => null);
  const l2 = await openFixture(h, browser, base, {}, link ? link.slice(link.indexOf('#')) : '');
  await selectLog(l2.page, 'adc-sine');
  await openSection(l2.page, 'test');
  const fromLink = await untilTiles(l2.page, (q) => full(q) && / mV/.test(q.lsb.text), 60000);
  ok(!!link && fromLink.ok && (await unitNow(l2.page)) === 'mV', 'K32: the settings link gives the same, in mV', fromLink.lsb?.text);
  const lim = { unit: 'v' };
  for (const [u, want] of [['mV', 'pass'], ['mA', 'open']]) {
    ses.edit.stages.limits = { ...ses.edit.stages.limits, inl: 0.05, dnl: 0.05, inlForm: lim, dnlForm: lim };
    ses.edit.adc[id].more.unit = u;
    await l2.page.setInputFiles('[data-testid=inl-session-input]', { name: 'lim.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ses)) });
    const q = await untilTiles(l2.page, (x) => x.limits?.state === want, 60000);
    ok(q.ok, u === 'mV' ? 'K32: a limit of 0.05 V is 50 mV on an input in mV' : 'K32: a limit in volts is not decided on an input in mA, and the tile says why', q.limits?.text);
  }
  ok(l2.rec.errors.length === 0, 'K32 unit, session and link: no page error', l2.rec.errors.join(' | '));
  await l2.context.close();

  // A unit of one's own; what is not one is refused; undo; Default.
  await openSection(page, 'test');
  await pickChoice(page, 'inl-set-adc-unit', ' other');
  const own = page.locator('[data-testid=inl-set-adc-unit-own]');
  ok((await own.count()) === 1 && (await untilTiles(page, full, 3000)).ok, 'K32: "Another unit…" opens a field and changes nothing by itself');
  await own.fill('kPa');
  await own.press('Enter');
  const k = await untilTiles(page, (q) => / kPa/.test(q.lsb?.text ?? ''));
  ok(k.ok && k['max-inl'].value === t['max-inl'].value && (await page.inputValue('[data-testid=inl-set-adc-amplitude]')) === '1300 kPa', 'K32: a unit of one\'s own goes through', k.lsb?.text);
  await own.fill('   ');
  await own.press('Enter');
  ok((await own.getAttribute('aria-invalid')) === 'true', 'K32: an empty unit is refused');
  await own.press('Escape');
  await undo(page);
  ok((await unitNow(page)) === 'mV' && !(await own.count()) && (await untilTiles(page, (q) => / mV/.test(q.lsb?.text ?? ''))).ok, 'K32: undo brings mV back');
  await page.click('[data-testid=inl-set-adc-unit-reset]');
  ok((await untilTiles(page, (q) => !/ mV/.test(q.gain?.text ?? ' mV'))).ok && (await unitNow(page)) === 'V', 'K32: Default brings volts back', await page.getAttribute('[data-testid=inl-undo]', 'title'));
  ok(o.rec.errors.length === 0, 'K32 unit: no page error', o.rec.errors.join(' | '));
  await o.context.close();

  const m = await openFixture(h, browser, base, { viewport: { width: 390, height: 844 } });
  await m.page.evaluate(() => { document.documentElement.dataset.dsTheme = 'dark'; });
  await m.page.click('[data-testid=inl-lang]');
  await m.page.waitForTimeout(500);
  await selectLog(m.page, 'adc-sine');
  await openSection(m.page, 'test');
  await pickChoice(m.page, 'inl-set-adc-unit', ' other');
  await m.page.fill('[data-testid=inl-set-adc-unit-own]', 'mbar');
  await m.page.press('[data-testid=inl-set-adc-unit-own]', 'Enter');
  await type(m.page, 'adc-amplitude', '1300');
  await m.page.locator(UNIT).scrollIntoViewIfNeeded();
  await m.page.waitForTimeout(400);
  const words = await m.page.evaluate(() => ({ text: document.querySelector('[data-testid=inl-adc-more]').textContent, wide: document.documentElement.scrollWidth }));
  ok(/Enhet/.test(words.text) && /Din enhet/.test(words.text) && !RAW.test(words.text) && words.wide <= 391 && (await m.page.inputValue('[data-testid=inl-set-adc-amplitude]')) === '1300 mbar', 'K32: the unit on a phone, in Norwegian', String(words.wide));
  await m.page.screenshot({ path: join(OUT, 'k32-unit-phone.png') });
  await showResults(m.page).catch(() => {});
  ok(m.rec.errors.length === 0, 'K32 unit, phone: no page error', m.rec.errors.join(' | '));
  await m.context.close();
}
