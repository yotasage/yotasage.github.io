// K22 of the backlog sweep (docs/inl-dnl/notes-K22.md): the ADC tests' page, run by the area adc: the Test section's
// fields and what they give, the limits' verdict, the notes as warnings, the code range, a headline limit in the
// input's unit and the wait. Every number read from the page is compared with the engine compiled here and run on the
// same readings: the ADC fixture (`?inlFixture=adc`) and a two-column CSV made here (a 6-bit ADC swept up and down in mV
// with hysteresis). Saves k22-*.png, at most 1 000 px wide, with --shots.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { grab, SESSION, text } from './ui-exports.mjs';
import { openSection, pickChoice, showLogs, showResults } from './ui-insp.mjs';
import { ROOT } from './ui-site.mjs';

let compiled = null;
export function engine() {
  if (compiled) return compiled;
  const build = join(ROOT, 'scripts', 'harness', 'inl', '.build-k22');
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  const cfg = join(build, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({
    compilerOptions: { lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true, resolveJsonModule: true, isolatedModules: true, jsx: 'react-jsx', skipLibCheck: true, strict: false, outDir: build, rootDir: ROOT, typeRoots: [join(ROOT, 'node_modules', '@types')], types: ['node'] },
    files: ['worker/core.ts', 'adc/synth.ts', 'adc/limits.ts', 'adc/histogram.ts', 'adc/types.ts', 'export/adcTables.ts'].map((f) => join(ROOT, 'lib', 'inl', f)),
  }));
  const c = spawnSync(join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc'), ['-p', cfg], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (c.status !== 0) throw new Error('lib/inl did not compile');
  writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
  const req = createRequire(import.meta.url);
  const at = (f) => req(join(build, 'lib', 'inl', f));
  compiled = Object.assign({}, at('worker/core.js'), at('adc/synth.js'), at('adc/limits.js'), at('adc/histogram.js'), at('adc/types.js'), at('export/adcTables.js'));
  return compiled;
}
/** The fixture's sine histogram as the core runs it, with typed settings. */
export function sineRun(more, input = 'auto') {
  const e = engine();
  return e.analyseHistogram(e.adcFixtureParts()[0].values, null, { ...e.DEFAULT_ADC_SETTINGS, mode: 'histogram', input, ...more });
}

/** A 6-bit ADC swept up and then down in 0.5 mV steps (10 mV an LSB), its codes 0.4 LSB late on the way down. */
export function sweepCsv(perStep = 12) {
  const { adcLevels, steppedAdc } = engine();
  const t = adcLevels({ bits: 6, seed: 21, dnlSigma: 0.1, missing: [20] });
  const o = { fromLsb: -1, toLsb: 64, stepLsb: 0.05, perStep, noiseLsb: 0.25, lsbV: 10, zeroV: 0 };
  const up = steppedAdc(t, { ...o, seed: 22 });
  const down = steppedAdc(Float64Array.from(t, (v) => v - 0.4), { ...o, seed: 23 });
  const lines = ['Vin (mV),Code'];
  up.input.forEach((v, i) => lines.push(`${v.toFixed(3)},${up.codes[i]}`));
  for (let i = down.input.length - 1; i >= 0; i--) lines.push(`${down.input[i].toFixed(3)},${down.codes[i]}`);
  return lines.join('\n') + '\n';
}

export const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'true', null, { timeout: ms, polling: 100 }).then(() => true, () => false);
export const logId = (page, name) => page.evaluate((n) => document.querySelector(`[data-testid=inl-log][data-name="${n}"]`)?.dataset.logId ?? null, name);
export async function selectLog(page, name) {
  await showLogs(page);
  await page.click(`[data-testid=inl-log][data-name="${name}"] [data-testid=inl-log-name]`);
}
const tilesNow = () => {
  const rail = document.querySelector('[data-testid=inl-adc-rail][data-shown]');
  return rail ? Object.fromEntries([...rail.querySelectorAll('[data-testid=inl-adc-tiles] [data-k]')].map((r) => [r.dataset.k, { ...r.dataset, text: r.textContent }])) : null;
};
export async function untilTiles(page, pred, ms = 30000) {
  const t0 = Date.now();
  let b = null;
  while (Date.now() - t0 < ms) {
    b = await page.evaluate(tilesNow);
    if (b && pred(b)) return { ok: true, ...b };
    await page.waitForTimeout(100);
  }
  return { ok: false, ...(b ?? {}) };
}
/** Types a setting of the Test section (Enter); '' clears it. */
export async function type(page, id, value) {
  const f = page.locator(`[data-testid=inl-set-${id}]`);
  await f.fill(value);
  await f.press('Enter');
  await page.waitForTimeout(120);
  await idle(page);
}
const fields = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-adc-test] [data-setting]')].filter((r) => r.checkVisibility()).map((r) => r.dataset.setting));
export const undo = async (page) => {
  await page.click('[data-testid=inl-undo]');
  await page.waitForTimeout(150);
  await idle(page);
};
export const near = (a, b, tol = 1e-9) => a !== undefined && a !== '' && Math.abs(Number(a) - b) <= tol * Math.max(1, Math.abs(b));

/** Screenshots (≤ 1 000 px wide) in light and dark. */
export async function shots(page, flags, h, name, clip) {
  if (!flags.shots) return;
  for (const th of ['light', 'dark']) {
    await page.evaluate((v) => { document.documentElement.dataset.dsTheme = v; }, th);
    await page.waitForTimeout(300);
    await page.screenshot({ path: h.join(h.OUT, `k22-${name}-${th}.png`), ...(clip ? { clip } : {}) });
  }
  await page.evaluate(() => { document.documentElement.dataset.dsTheme = 'light'; });
}
const RIGHT = { x: 440, y: 0, width: 1000, height: 900 };
const LEFT = { x: 0, y: 0, width: 1000, height: 900 };

export async function openFixture(h, browser, base, ctx = {}, extra = '') {
  const o = await h.openPage(browser, base, ctx, `?inlFixture=adc${extra}`);
  await o.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3, null, { timeout: 60000 }).catch(() => {});
  await idle(o.page, 90000);
  const id = await logId(o.page, 'adc-sine');
  await pickChoice(o.page, 'inl-chart-source', id);
  await untilTiles(o.page, (t) => !!t['max-dnl']?.value, 90000);
  return { ...o, id };
}

const showAdcSine = async (o) => pickChoice(o.page, 'inl-chart-source', o.id);

/** BL404, BL444, BL445, BL402: the histogram's fields and what they give; undo, session and link round trips. */
async function histogram(h, browser, base, flags) {
  const { ok } = h;
  const first = await openFixture(h, browser, base);
  const { page, id, context, rec } = first;
  const had = await page.evaluate(tilesNow);
  await selectLog(page, 'adc-sine');
  await openSection(page, 'test');
  const f0 = await fields(page);
  ok(f0.join() === 'adc-mode,adc-input,adc-bits,adc-codeMin,adc-unit,adc-amplitude,adc-sineFit', 'BL404, K32: a sine histogram offers bits, lowest code, the unit, amplitude and the fit in time, nothing of another test', f0.join(' '));
  const auto = await page.evaluate(() => ['bits', 'codeMin'].map((k) => document.querySelector(`[data-setting=adc-${k}]`)?.dataset.auto));
  ok(auto.join() === '8,0', 'BL404: the bits and the lowest code show what was found (8 bits, 0)', auto.join());

  // The amplitude in volts: 1.3 V for 130 LSB, so the LSB is 10 mV.
  await type(page, 'adc-amplitude', '1.3 V');
  let t = await untilTiles(page, (q) => !!q.lsb?.value);
  let r = sineRun({ sine: { amplitude: 1.3, centre: null, u: null } });
  ok(t.ok && near(t.lsb.value, r.histogram.known.terminal.lsb) && near(t.lsb.u, r.histogram.known.terminal.lsbU), 'BL445: the amplitude typed gives the LSB in volts, equal to the engine\'s', `${t.lsb?.text}; ${t.gain?.text}`);
  const f1 = await fields(page);
  ok(['adc-sine-u', 'adc-centre', 'adc-fullScale', 'adc-rangeLow'].every((k) => f1.includes(k)), 'BL404: with the amplitude come its uncertainty, the centre, the full scale and the start of the range', f1.join(' '));
  ok(t.offset?.why === sineRun({ sine: { amplitude: 1.3, centre: null, u: null } }).transitions.offset.why.key && near(t['sine-offset']?.value, Number(had.offset.value)), 'BL402: the offset error says what is missing, the sine\'s own offset keeps its number', t.offset?.text);
  await type(page, 'adc-centre', '1.283');
  t = await untilTiles(page, (q) => q.offset?.why === 'offset-range');
  ok(t.ok, 'BL402: with the centre typed, that the start of the range is missing', t.offset?.text);
  await type(page, 'adc-rangeLow', '0');
  await type(page, 'adc-sine-u', '2 mV');
  await type(page, 'adc-fullScale', '2.56');
  const more = { fullScale: 2.56, rangeLow: 0, sine: { amplitude: 1.3, centre: 1.283, u: 0.002 } };
  r = sineRun(more);
  const off = r.transitions.offset.terminal;
  const g = r.transitions.gain.terminal;
  const full = (q) => q.gain?.fsFrom === 'typed' && near(q.offset?.value, off.offsetLsb) && near(q.offset.u, off.offsetLsbU) && near(q.offset.pct, off.pctFs) && near(q.offset.vos, off.vos) && near(q.gain.value, g.gainLsb) && near(q.gain.u, g.gainU);
  t = await untilTiles(page, full);
  ok(t.ok && /2\.56 V full scale, typed/.test(t.gain.text), 'BL444, BL402: the offset and gain errors against the typed range and full scale are the engine\'s, with their uncertainties', `${t.offset?.text} | ${t.gain?.text}`);
  // The transition level of the picked code in volts too, in the rail and on the chart.
  await page.click('[data-testid=inl-adc-tab-trans]');
  await page.locator('[data-testid=inl-adc-chart]').focus();
  await page.keyboard.press('Home');
  for (let k = 0; k < 10; k++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  const hv = await page.evaluate(() => ({ hover: document.querySelector('[data-testid=inl-adc-hover]')?.textContent, pick: { ...document.querySelector('[data-testid=inl-rail-pick] [data-k=pick]')?.dataset } }));
  ok(near(hv.pick.v, r.histogram.known.t[10]) && / = .*V/.test(hv.hover ?? ''), 'BL445: the picked code\'s level is given in volts as the engine has it, on the chart too', `${hv.pick.v}; ${hv.hover}`);
  // The sine fitted in time.
  await openSection(page, 'test');
  await page.check('[data-testid=inl-set-adc-sineFit]');
  const rf = sineRun({ ...more, sineFit: true }).histogram.fit;
  t = await untilTiles(page, (q) => !!q.fit);
  ok(rf.kind === 'fit' ? near(t.fit?.value, rf.amplitudeLsb) && near(t.fit?.residual, rf.residualLsb) : t.fit?.why === rf.why.key, 'BL402: the sine fitted in time, or its reason, is the engine\'s', t.fit?.text);
  await shots(page, flags, h, 'hist-inspector', RIGHT);
  await showResults(page);
  await page.locator('[data-testid=inl-rail-more] summary').first().click().catch(() => {});
  await shots(page, flags, h, 'hist-rail', RIGHT);

  // Session and link.
  const ses = await grab(page, SESSION);
  const saved = JSON.parse(text(ses)).edit.adc?.[id];
  const wantMore = { ...more, sineFit: true };
  ok(!!saved?.more && Object.keys(saved.more).sort().join() === Object.keys(wantMore).sort().join() && Object.keys(wantMore).every((k) => typeof wantMore[k] === 'object' ? Object.keys(wantMore[k]).every((q) => wantMore[k][q] === saved.more[k][q]) : wantMore[k] === saved.more[k]), 'BL404: the session file holds the typed settings and only those', JSON.stringify(saved));
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const link = await page.waitForFunction(() => document.querySelector('[data-testid=inl-export-msg]')?.dataset.link ?? null, null, { timeout: 20000 }).then((v) => v.jsonValue(), () => null);
  const s2 = await openFixture(h, browser, base);
  await s2.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await s2.page.waitForTimeout(500);
  await showAdcSine(s2);
  const fromSes = await untilTiles(s2.page, (q) => full(q) && !!q.fit, 60000);
  ok(fromSes.ok, 'BL404: the session opened again gives the same offset, gain and fitted sine', fromSes.offset?.text);
  await s2.context.close();
  const l2 = await openFixture(h, browser, base, {}, link ? link.slice(link.indexOf('#')) : '');
  await showAdcSine(l2);
  const fromLink = await untilTiles(l2.page, (q) => full(q) && !!q.fit, 60000);
  ok(!!link && fromLink.ok, 'BL404: the settings link gives them too', fromLink.offset?.text);
  await l2.context.close();

  // One undo entry each, back to the numbers from before.
  await openSection(page, 'test');
  for (let k = 0; k < 6; k++) await undo(page);
  t = await untilTiles(page, (q) => !q.lsb && !q.fit);
  const moved = ['max-dnl', 'max-inl', 'missing', 'offset', 'gain', 'rms', 'amplitude'].filter((k) => t[k]?.text !== had[k]?.text);
  ok(t.ok && !moved.length, 'BL404: six undos take the six settings back, every figure as before', moved.map((k) => `${k}: ${t[k]?.text} was ${had[k]?.text}`).join('; '));

  // The settings that change the codes; a value that is not one is refused.
  await type(page, 'adc-bits', '1');
  const bad = await page.getAttribute('[data-testid=inl-set-adc-bits]', 'aria-invalid');
  await type(page, 'adc-bits', '9');
  const r9 = sineRun({ bits: 9 });
  t = await untilTiles(page, (q) => q.missing?.value === String(r9.transitions.missing.length));
  ok(bad === 'true' && t.ok && (r9.transitions.terminal.maxInl ? near(t['max-inl']?.value, r9.transitions.terminal.maxInl.value) : t['max-inl']?.value === ''), 'BL404: 1 bit is refused; 9 bits typed gives the engine\'s 9-bit result', `max |INL| "${t['max-inl']?.text}", missing ${t.missing?.value}`);
  await page.click('[data-testid=inl-set-adc-bits-reset]');
  t = await untilTiles(page, (q) => q['max-dnl']?.value === had['max-dnl'].value);
  ok(t.ok, 'BL404: Automatic brings the 8 bits back');

  // A ramp: both ends before anything happens, then the engine's numbers.
  await pickChoice(page, 'inl-set-adc-input', 'ramp');
  await untilTiles(page, (q) => q.input?.value === 'ramp');
  await type(page, 'adc-ramp-from', '-10 mV');
  const half = await page.locator('[data-testid=inl-adc-ramp-pair]').count();
  await type(page, 'adc-ramp-to', '2.57');
  await type(page, 'adc-rangeLow', '0');
  const rr = sineRun({ ramp: { from: -0.01, to: 2.57, u: null }, rangeLow: 0 }, 'ramp');
  t = await untilTiles(page, (q) => !!q.lsb?.value && (!!q.offset?.value || q.offset?.why === rr.transitions.offset.why?.key));
  const ro = rr.transitions.offset;
  ok(half === 1 && t.ok && near(t.lsb.value, rr.histogram.known.terminal.lsb) && (ro.kind === 'offset' ? near(t.offset.value, ro.terminal.offsetLsb) : t.offset.why === ro.why.key), 'BL445: a ramp waits for both ends, then gives the engine\'s LSB and offset error', `${t.lsb?.text}; ${t.offset?.text}`);
  ok(rec.errors.length === 0, 'K22 histogram: no page error', rec.errors.join(' | '));
  await context.close();
}

/** Limit… on a headline tile. */
export async function setHeadLimit(page, fig, v) {
  await page.click(`[data-testid=inl-head-menu][data-fig=${fig}]`);
  await page.click('[data-testid=inl-head-menu-limit]');
  const label = await page.locator('[data-testid=inl-head-limit]').textContent();
  await page.fill('[data-testid=inl-head-limit-hi]', v);
  await page.click('[data-testid=inl-head-limit-set]');
  await idle(page);
  return label;
}
const headTile = (page, fig) => page.evaluate((f) => {
  const q = document.querySelector(`[data-testid=inl-head-tile][data-fig=${f}]`);
  return q ? { ...q.dataset, text: q.textContent } : null;
}, fig);

/** BL443, BL448, BL405, BL406: the verdict, the notes as warnings and the code range, on the sine histogram. */
async function verdictAndRange(h, browser, base, flags) {
  const { ok } = h;
  const { checkAdcLimits } = engine();
  const { page, context, rec, id } = await openFixture(h, browser, base);
  const r = sineRun({});
  await page.waitForSelector('[data-testid=inl-head-tile][data-fig=dnl]');
  for (const [inl, dnl] of [['0.5', '0.3'], ['5', '1.5']]) {
    await setHeadLimit(page, 'inl', inl);
    await setHeadLimit(page, 'dnl', dnl);
    const chk = checkAdcLimits(r, 'terminal', { inl: +inl, dnl: +dnl });
    const t = await untilTiles(page, (q) => q.limits?.state === (chk.pass ? 'pass' : 'fail') && q.limits.fails === chk.failCodes.join(','));
    const a = await headTile(page, 'inl');
    const b = await headTile(page, 'dnl');
    ok(t.ok && t.limits.inlFails === String(chk.inlFails) && t.limits.dnlFails === String(chk.dnlFails) && a.state === (chk.inlFails ? 'fail' : 'pass') && b.state === (chk.dnlFails ? 'fail' : 'pass'),
      `BL443, BL448: INL ± ${inl}, DNL ± ${dnl} LSB: the row and the INL and DNL tiles have the engine's verdict (${chk.failCodes.length} codes fail)`, `${t.limits?.text} | ${a?.state} ${b?.state}`);
  }
  await setHeadLimit(page, 'dnl', '0.3');
  await page.click('[data-testid=inl-head-customize]');
  await page.click('[data-testid=inl-head-preset-production]');
  await page.keyboard.press('Escape');
  const chk = checkAdcLimits(r, 'terminal', { inl: 5, dnl: 0.3 });
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-head-tile][data-fig=limits]')?.dataset.state === 'fail', null, { timeout: 8000 }).catch(() => {});
  const p = await headTile(page, 'limits');
  ok(p?.state === 'fail' && p.text.includes(`Fail at ${chk.failCodes.length}`), 'BL448: the Production strip gives an ADC log its verdict', p?.text);
  await showResults(page);
  await shots(page, flags, h, 'verdict', RIGHT);
  // The verdict row leads to its first failing code.
  await page.click('[data-testid=inl-adc-rail][data-shown] [data-k=limits] [data-testid=inl-rail-go]');
  const at = await page.waitForFunction(() => document.querySelector('[data-testid=inl-adc-chart]')?.dataset.pick || null, null, { timeout: 5000 }).then((v) => v.jsonValue(), () => null);
  ok(at === String(chk.failCodes[0]), 'BL443: the verdict row leads to the first code that fails', `${at} of ${chk.failCodes[0]}`);

  // BL405: the notes on the status line and in the dock's Notes; each opens the ADC charts.
  const chips = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-warn][data-kind=adc]')].map((q) => q.textContent));
  ok(chips.filter((q) => q.startsWith('adc-sine')).length === r.notes.length && chips.some((q) => /^adc-sine: missing codes: 1$/.test(q)), `BL405: the ${r.notes.length} notes of adc-sine are warnings on the status line`, chips.join(' | '));
  await page.click('[data-testid=inl-rail-warns]');
  // From the Sweep, so the press has to bring the ADC charts.
  await page.keyboard.press('Escape');
  await page.locator('[role=tab]', { hasText: 'Sweep' }).first().click();
  const note = page.locator('[data-testid=inl-note-warn][data-note=adc-missing]', { hasText: 'adc-sine' }).first();
  const full = await note.textContent();
  await shots(page, flags, h, 'notes', LEFT);
  await note.click();
  const led = await page.waitForFunction((i) => {
    const c = document.querySelector('[data-testid=inl-charts][data-adc]');
    return c?.dataset.log === i && c.querySelector('[data-testid=inl-adc-chart]')?.checkVisibility() && c.querySelector('[data-testid=inl-adc-chart]').dataset.pick === '77';
  }, id, { timeout: 5000 }).then(() => true, () => false);
  ok(/DNL of −0\.9/.test(full) && led, 'BL405: the Notes tab has the whole note, and a press shows the ADC charts with code 77 picked', full);

  // BL406: the code range.
  const chart = () => page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-adc-chart]').dataset;
    const b = document.querySelector('[data-testid=inl-adc-range]');
    return { x0: +c.x0, x1: +c.x1, range: b.dataset.value, text: b.getAttribute('aria-label') };
  });
  const setRange = async (a, b) => {
    await page.click('[data-testid=inl-adc-range]');
    await page.fill('[data-testid=inl-adc-range-from]', a);
    await page.fill('[data-testid=inl-adc-range-to]', b);
    await page.click('[data-testid=inl-adc-range-set]');
    await page.waitForTimeout(200);
  };
  await page.click('[data-testid=inl-adc-tab-hist]');
  const c0 = await chart();
  await setRange('60', '90');
  const c1 = await chart();
  ok(c0.range === '0-255' && c1.range === '60-90' && Math.abs(c1.x0 - 59.25) < 1e-9 && Math.abs(c1.x1 - 90.75) < 1e-9 && /60–90/.test(c1.text), 'BL406: codes 60 to 90 typed: the chart shows just those, and the button says so', JSON.stringify(c1));
  await page.click('[data-testid=inl-adc-range]');
  await shots(page, flags, h, 'range', LEFT);
  await page.keyboard.press('Escape');
  await page.click('[data-testid=inl-view-back]');
  await page.waitForTimeout(150);
  const c2 = await chart();
  await page.click('[data-testid=inl-view-fwd]');
  await page.waitForTimeout(150);
  const c3 = await chart();
  ok(c2.range === '0-255' && c3.range === '60-90', 'BL406: Back and Forward step over it as over any zoom', `${c2.range} then ${c3.range}`);
  await page.click('[data-testid=inl-adc-range]');
  await page.fill('[data-testid=inl-adc-range-to]', '900');
  await page.click('[data-testid=inl-adc-range-set]');
  const bad = await page.locator('[data-testid=inl-adc-range-bad]').textContent({ timeout: 3000 }).catch(() => null);
  await page.click('[data-testid=inl-adc-range-all]');
  await page.waitForTimeout(150);
  const c4 = await chart();
  ok(/0 to 255/.test(bad ?? '') && c4.range === '0-255', 'BL406: a range outside the ADC is refused with the codes it has; All codes shows them all', bad);
  // Dragged on the chart: the button follows; the session keeps it; Fit.
  await page.click('[data-testid=inl-adc-tab-trans]');
  await page.waitForTimeout(250);
  const bx = await page.locator('[data-testid=inl-adc-chart]').boundingBox();
  const d = await page.evaluate(() => ({ ...document.querySelector('[data-testid=inl-adc-chart]').dataset }));
  const px = (c) => bx.x + +d.plotX + ((c - +d.x0) / (+d.x1 - +d.x0)) * +d.plotW;
  await page.mouse.move(px(99.5), bx.y + 40);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(px(120), bx.y + 70, { steps: 4 });
  await page.mouse.move(px(140.5), bx.y + 100, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(250);
  const c5 = await chart();
  ok(/^(99|100)-1(39|40|41)$/.test(c5.range), 'BL406: a drag on the chart sets the same range (codes 100 to 140)', c5.range);
  await setRange('10', '20');
  const kept = text(await grab(page, SESSION));
  ok(/"adc-trans:[^"]*":\{"panels":\{"dnl":\{"x":\[9\.25,20\.75\]/.test(kept.replace(/\s/g, '')), 'BL406: the session file keeps the range', kept.replace(/\s/g, '').match(/"adc-trans.{0,90}/)?.[0]);
  await page.click('[data-testid=inl-fit]');
  await page.waitForTimeout(150);
  ok((await chart()).range === '0-255', 'BL406: Fit shows every code again');
  ok(rec.errors.length === 0, 'K22 verdict and range: no page error', rec.errors.join(' | '));
  await context.close();
}

/** BL401, BL403, BL442, BL812: two columns of one file, swept both ways in mV. */
async function twoColumns(h, browser, base, flags) {
  const { ok, openPage, dropFiles } = h;
  const { InlCore } = engine();
  const csv = Buffer.from(sweepCsv());
  const core = new InlCore({ budgetMs: Infinity });
  const opened = await core.open([{ name: 'sweep.csv', data: new Uint8Array(csv), lastModified: 1_700_000_000_000 }]);
  const run = (more = {}) => core.adc({ log: opened.logs[0].id, settings: { mode: 'stepped', input: 'auto', selection: {}, codes: null, ...more } });
  const o = await openPage(browser, base);
  const { page, rec } = o;
  await page.waitForSelector('[data-testid=inl-stage]');
  // Every wait the status line holds, shown or not (BL812).
  await page.evaluate(() => {
    window.__waits = [];
    new MutationObserver(() => {
      const w = document.querySelector('[data-testid=inl-wait]');
      if (w) window.__waits.push(`${w.dataset.kind}|${w.textContent}`);
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-kind', 'data-shown'] });
  });
  await dropFiles(page, [{ name: 'sweep.csv', b64: csv.toString('base64') }]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 1, null, { timeout: 60000 });
  await idle(page);
  const lid = await logId(page, 'sweep');
  await selectLog(page, 'sweep');
  await openSection(page, 'test');
  const hint = await page.locator('[data-testid=inl-adc-columnshint]').textContent({ timeout: 5000 }).catch(() => null);
  await pickChoice(page, 'inl-set-adc-mode', 'adc-stepped');
  let t = await untilTiles(page, (q) => !!q.steps?.value);
  const back = await page.evaluate(() => document.querySelector('[data-testid=inl-adc-test]').textContent);
  ok(/Vin and Code/.test(hint ?? '') && /goes back to ADC histogram/.test(back), 'BL401: the Test section says the file holds both columns, and what Default goes back to', hint);
  let e = run();
  const tr = e.result.transitions;
  ok(t.ok && e.columns.inputUnit === 'mV' && t.lsb.unit === 'mV' && near(t.lsb.value, tr.terminal.lsb) && near(t['max-inl'].value, tr.terminal.maxInl.value) && t.missing.codes === tr.missing.join(','), 'BL401: a file with Vin and Code runs the stepped test with no code log, levels in mV as the engine has them', `${t.lsb?.text}; ${t['max-inl']?.text}`);
  const H = e.result.stepped.hysteresis;
  ok(H.kind === 'hysteresis' && near(t.hysteresis?.value, H.max.value / H.lsb) && near(t.hysteresis?.mean, H.mean / H.lsb) && t.hysteresis.code === String(H.max.code), 'BL403: swept both ways, the hysteresis is the engine\'s (0.4 LSB made here)', t.hysteresis?.text);
  const f = await fields(page);
  ok(['adc-col-input', 'adc-col-codes', 'adc-bits', 'adc-codeMin', 'adc-groupTol', 'adc-fullScale', 'adc-rangeLow'].every((k) => f.includes(k)) && !f.some((k) => /amplitude|ramp|sineFit|level|correlated/.test(k)), 'BL404: the stepped test\'s fields, the advanced ones folded', f.join(' '));
  const ph = await page.evaluate(() => ({ tol: document.querySelector('[data-setting=adc-groupTol]').dataset.auto, fs: document.querySelector('[data-setting=adc-fullScale]').textContent }));
  ok(/mV$/.test(ph.tol) && /assumed 640 mV/.test(ph.fs), 'BL404: the step tolerance found and the full scale assumed are shown', `${ph.tol}; ${ph.fs}`);
  await shots(page, flags, h, 'stepped', RIGHT);
  await type(page, 'adc-rangeLow', '0');
  t = await untilTiles(page, (q) => !!q.offset?.value);
  e = run({ rangeLow: 0 });
  ok(near(t.offset?.value, e.result.transitions.offset.terminal.offsetLsb), 'BL444: the range\'s start typed gives the offset error', t.offset?.text);
  await page.click('[data-testid=inl-adc-advanced] summary');
  await pickChoice(page, 'inl-set-adc-level', 'half');
  await page.uncheck('[data-testid=inl-set-adc-correlated]');
  e = run({ rangeLow: 0, level: 'half', correlated: false });
  const dnlOf = (x) => (q) => near(q['max-dnl']?.u, x.result.transitions.terminal.maxDnl.u) && near(q['max-dnl'].value, x.result.transitions.terminal.maxDnl.value);
  t = await untilTiles(page, dnlOf(e));
  ok(t.ok, 'BL403: the ½ crossing, and the shared readings turned off, under Advanced, give the engine\'s DNL and uncertainty', t['max-dnl']?.text);
  await shots(page, flags, h, 'advanced', RIGHT);
  await undo(page);
  await undo(page);
  t = await untilTiles(page, dnlOf(run({ rangeLow: 0 })));
  ok(t.ok, 'BL403: two undos go back to the mean and the shared readings (on by default, K31)', t['max-dnl']?.text);
  await type(page, 'adc-groupTol', '0.2 mV');
  e = run({ rangeLow: 0, groupTol: 0.2 });
  t = await untilTiles(page, (q) => q.steps?.value === String(e.result.stepped.steps));
  ok(t.ok, 'BL404: a step tolerance typed in mV gives the engine\'s steps', t.steps?.text);
  await undo(page);

  // BL442: a headline limit on the LSB in mV.
  await page.click('[data-testid=inl-head-customize]');
  await page.locator('[data-testid=inl-head-cz-list] li[data-fig=lsb] [data-testid=inl-head-cz-tick]').check();
  await page.keyboard.press('Escape');
  for (const [hi, want] of [['12', 'pass'], ['9', 'fail']]) {
    const label = await setHeadLimit(page, 'lsb', hi);
    await page.waitForTimeout(200);
    const got = await headTile(page, 'lsb');
    ok(/mV/.test(label) && got?.state === want && got.text.includes(`≤ ${hi} mV`), `BL442: LSB ≤ ${hi} mV is typed and checked in mV: ${want}`, `${label} → ${got?.text}`);
  }
  const head = JSON.parse(text(await grab(page, SESSION))).headline?.tiles?.find((q) => q.fig === 'lsb');
  ok(head?.limit?.own === 'mV' && head.limit.hi === 9, 'BL442: the session file keeps the limit with its unit', JSON.stringify(head));

  // BL812: what the page said while it calculated.
  const waits = await page.evaluate(() => [...new Set(window.__waits)]);
  ok(waits.some((w) => /^adc\|Calculating the ADC test of sweep…/.test(w)) && waits.some((w) => /^adcLook\|Checking sweep for an ADC test…|^adc\|/.test(w)), 'BL812: the ADC calculation is a wait of the status line, with its words', waits.filter((w) => w.startsWith('adc')).join(' ; '));
  // The columns chosen by name, Automatic the way back.
  await openSection(page, 'test');
  await pickChoice(page, 'inl-set-adc-col-input', 'Vin');
  await idle(page);
  const typed = JSON.parse(text(await grab(page, SESSION))).edit.adc?.[lid]?.more?.columns;
  ok(typed?.input === 'Vin' && typed.codes === 'Code', 'BL401: the columns can be chosen by name and are kept', JSON.stringify(typed));
  await pickChoice(page, 'inl-set-adc-col-input', 'Code');
  await page.waitForTimeout(150);
  await idle(page);
  const sw = await page.evaluate(() => ['input', 'codes'].map((k) => document.querySelector(`[data-testid=inl-set-adc-col-${k}]`)?.dataset.value));
  ok(sw.join() === 'Code,Vin', 'BL401: choosing the code column as input gives the codes the other one, never the same twice', sw.join());
  await page.click('[data-testid=inl-set-adc-col-input-reset]');
  t = await untilTiles(page, (q) => near(q['max-inl']?.value, tr.terminal.maxInl.value));
  ok(t.ok, 'BL401: Automatic brings the found columns back');
  ok(rec.errors.length === 0 && rec.outside.length === 0, 'K22 two columns: no page error, no outside request', [...rec.errors, ...rec.outside].join(' | '));
  await o.context.close();
}

/** A calculation that takes longer than 150 ms shows its wait: the core's answer is held back half a second here, as
 *  the core itself needs under 0.1 s for half a million readings. */
async function longWait(h, browser, base) {
  const { ok, openPage, dropFiles } = h;
  const { page, context } = await openPage(browser, base);
  await page.waitForSelector('[data-testid=inl-stage]');
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...rest) {
      if (JSON.stringify(m)?.includes('"adc"')) setTimeout(() => post.call(this, m, ...rest), 500);
      else post.call(this, m, ...rest);
    };
  });
  const csv = Buffer.from(sweepCsv());
  await dropFiles(page, [{ name: 'sweep.csv', b64: csv.toString('base64') }]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 1, null, { timeout: 120000 });
  await idle(page, 120000);
  await selectLog(page, 'sweep');
  await openSection(page, 'test');
  await page.evaluate(() => {
    window.__shown = [];
    const f = () => {
      const w = document.querySelector('[data-testid=inl-wait][data-kind=adc]');
      if (w && !w.hidden) window.__shown.push(w.textContent);
      requestAnimationFrame(f);
    };
    f();
  });
  await pickChoice(page, 'inl-set-adc-mode', 'adc-stepped');
  await untilTiles(page, (q) => !!q.steps?.value, 60000);
  await page.click('[data-testid=inl-adc-advanced] summary');
  await page.uncheck('[data-testid=inl-set-adc-correlated]');
  await page.waitForTimeout(100);
  await idle(page);
  await pickChoice(page, 'inl-set-adc-level', 'half');
  await page.waitForTimeout(100);
  await idle(page);
  await page.waitForTimeout(400);
  const shown = await page.evaluate(() => [...new Set(window.__shown)]);
  ok(shown.some((s) => /Calculating the ADC test of sweep/.test(s)), 'BL812: a calculation over 150 ms says so on the status line', shown.join(' | '));
  await context.close();
}

/** On a phone: the fields, the range menu and the tiles fit, light and dark. */
async function phone(h, browser, base, flags) {
  const { ok, noOverflow } = h;
  const { page, context, rec } = await openFixture(h, browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.click('[data-testid=inl-adc-range]');
  const pop = await page.locator('[data-testid=inl-adc-range-to]').boundingBox();
  await shots(page, flags, h, 'phone-chart');
  await page.keyboard.press('Escape');
  const w1 = await noOverflow(page);
  await selectLog(page, 'adc-sine');
  await openSection(page, 'test');
  await type(page, 'adc-amplitude', '1.3');
  await page.locator('[data-testid=inl-set-adc-centre]').scrollIntoViewIfNeeded();
  const w2 = await noOverflow(page);
  const out = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-adc-more] input, [data-testid=inl-adc-more] button')].filter((q) => { const r = q.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth + 0.5); }).map((q) => q.dataset.testid));
  ok(!!pop && pop.x >= 0 && pop.x + pop.width <= 390 && w1.sw <= w1.w && w2.sw <= w2.w && !out.length, 'K22 phone 390×844: the code range and the Test fields fit without sideways overflow', JSON.stringify({ pop, w1, w2, out }));
  await shots(page, flags, h, 'phone-test');
  ok(rec.errors.length === 0, 'K22 phone: no page error', rec.errors.join(' | '));
  await context.close();
}

export async function areaAdcK22(browser, base, flags, h) {
  console.log('\n--- K22 adc (BL401–BL406, BL442–BL445, BL448, BL812)');
  for (const part of [histogram, verdictAndRange, twoColumns, longWait, phone]) {
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K22 ${part.name}: ran to its end`, String(e.message).slice(0, 400));
    }
  }
}
