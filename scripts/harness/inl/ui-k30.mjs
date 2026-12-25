// K30 of the backlog sweep (docs/inl-dnl/notes-K30.md), on the page:
// - drift (`drift`, BL816): a log of two runs one way under a drift that bends says in the Inspector's Drift model
//   section that these runs cannot tell the drift from INL, with a size in volts, in both languages; the same drift with
//   runs both ways, and two runs without a drift, say nothing of it. The page's words are read against the made drift.
// - adc (`adcClock`, BL824): a stepped ADC test whose code log is five hours behind: on one clock the test finds no codes and
//   says so; with the code log's clock fitted the Linked logs section gives the five hours with its uncertainty and the steps it
//   was found by, and the test the levels of the ADC made here; undo takes the fit back.
// - reference (`reference`, in the area `drift`): three logs on one reference, one of them measured a day later: it alone goes
//   without results, the rail, Linked logs and its pair say why and what to do, in both languages and on a phone; no level is
//   shown in V under a V/V heading; "None" for it gives it its volts back; with no log served the page still says why.
// Saves k30-*.png, at most 1 000 px wide.
import { choose, idle, logId, selectLog, textOf, undo, until } from './ui-k24b.mjs';
import { openSection } from './ui-insp.mjs';

const T0 = Date.UTC(2026, 11, 1, 8);
const iso = (t) => new Date(t).toISOString().replace('Z', '');
export const asFile = (name, lines) => ({ name, b64: Buffer.from(lines.join('\n') + '\n').toString('base64'), lastModified: 1_700_000_000_000 });
/** Gaussian noise from a seed. */
export function noise(seed) {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

/** A DAC's log, 32 codes of 20 mV, 40 readings a code, with an offset drift of a·x + b·x² (V), x −1 to 1 over the log. */
function driftLog(codes, a, b, seed) {
  const g = noise(seed);
  const n = codes.length * 40;
  const inl = Array.from({ length: 32 }, () => 4e-4 * g());
  return ['time,DCV (V)', ...Array.from({ length: n }, (_, i) => {
    const c = codes[Math.floor(i / 40)];
    const x = (2 * i) / (n - 1) - 1;
    return `${iso(T0 + 1000 * i)},${(0.1 + 0.02 * c + inl[c] + a * x + b * x * x + 3e-6 * g()).toFixed(8)}`;
  })];
}
const down = Array.from({ length: 32 }, (_, i) => 31 - i);
const up = [...down].reverse();
const ONE_WAY = [...down, ...down];
const BOTH_WAYS = [...up, ...down.slice(1), ...up.slice(1), ...down.slice(1)];

async function drift(h, browser, base) {
  const { ok, openPage, dropFiles, OUT, join } = h;
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1100 } });
  const { page } = o;
  await dropFiles(page, [asFile('Oneway.csv', driftLog(ONE_WAY, 5e-4, 3e-4, 7)), asFile('Bothways.csv', driftLog(BOTH_WAYS, 5e-4, 3e-4, 8)), asFile('Still.csv', driftLog(ONE_WAY, 0, 0, 9))]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 3, null, { timeout: 60000 });
  await idle(page);
  await selectLog(page, 'Oneway');
  await openSection(page, 'linearity');
  await choose(page, 'combine', 'drift');
  await openSection(page, 'drift');
  const facts = () => until(page, () => textOf(page, 'inl-drift-facts'), (v) => v.length > 0, 30000);
  await facts();
  const note = await until(page, () => textOf(page, 'inl-drift-alias'), (v) => v.length > 0);
  const size = /about ([\d.]+) (µV|mV)/.exec(note ?? '');
  const volts = size ? size[1] * (size[2] === 'mV' ? 1e-3 : 1e-6) : NaN;
  ok(/cannot tell a drift that bends from INL/.test(note ?? '') && volts > 5e-6 && volts < 1e-3, 'BL816: two runs one way under a drift that bends: the Drift model section says the runs cannot tell it from INL, with a size', note);
  await page.locator('[data-testid=inl-insp-drift]').screenshot({ path: join(OUT, 'k30-drift-note.png') });
  await page.click('[data-testid=inl-lang]');
  const nb = await until(page, () => textOf(page, 'inl-drift-alias'), (v) => /drift som bøyer seg/.test(v));
  ok(!!nb && !/\binl\.[a-z]+\./.test(nb), 'BL816: the same in Norwegian', nb);
  await page.click('[data-testid=inl-lang]');
  for (const [name, what] of [['Bothways', 'the same drift with runs both ways'], ['Still', 'two runs one way without a drift']]) {
    await selectLog(page, name);
    await idle(page);
    await openSection(page, 'drift');
    const f = await facts();
    await page.waitForTimeout(300);
    ok(!!f && (await page.locator('[data-testid=inl-drift-alias]').count()) === 0, `BL816: ${what} says nothing of it`, f?.slice(0, 200));
  }
  ok(o.rec.errors.length === 0, 'K30 drift: no page error', o.rec.errors.join(' | '));
  await o.context.close();
}

/** A 4-bit ADC's input (10 mV a code, a code at a time for 20 to 59 s, up and down) and its codes, the code log's PC five
 *  hours behind and its readings 0.3 s earlier. */
function adcLogs() {
  const g = noise(11);
  const levels = Array.from({ length: 18 }, (_, i) => -0.95 + i);
  const [x, c] = [['time,DCV (V)'], ['time,Code']];
  let i = 0;
  let s = 5;
  for (const v of [...levels, ...[...levels].reverse()]) {
    s = (s * 1103515245 + 12345) % 2147483648;
    for (let n = 20 + (s >> 8) % 40; n > 0; n--, i++) {
      x.push(`${iso(T0 + 1000 * i)},${(0.01 * v + 5e-6 * g()).toFixed(7)}`);
      c.push(`${iso(T0 + 1000 * i - 18_000_300)},${Math.max(0, Math.min(15, Math.floor(v + 0.5 + 0.02 * g())))}`);
    }
  }
  return { x, c };
}

async function adcClock(h, browser, base) {
  const { ok, openPage, dropFiles, OUT, join } = h;
  const f = adcLogs();
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1100 } });
  const { page } = o;
  await dropFiles(page, [asFile('Vin.csv', f.x), asFile('Codes.csv', f.c)]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 2, null, { timeout: 60000 });
  await idle(page);
  await selectLog(page, 'Vin');
  await openSection(page, 'links');
  await choose(page, 'link-codeLog', await logId(page, 'Codes'));
  await openSection(page, 'test');
  await choose(page, 'adc-mode', 'adc-stepped');
  const lsb = () => page.evaluate(() => Number(document.querySelector('[data-testid=inl-adc-rail][data-shown] [data-testid=inl-adc-tiles] [data-k=lsb]')?.dataset.value ?? NaN));
  await page.waitForTimeout(500);
  ok(!((await lsb()) > 0), 'BL824: on one clock the code log five hours behind gives the stepped test nothing', String(await lsb()));
  await openSection(page, 'links');
  await choose(page, 'link-codeLog-clock', 'fit');
  const k = await until(page, () => textOf(page, 'inl-link-codeLog-clock-facts'), (v) => /s/.test(v), 40000);
  const why = await page.evaluate(() => { const e = document.querySelector('[data-testid=inl-link-codeLog-clock-note]'); return e ? { t: e.textContent, m: e.dataset.method } : null; });
  const at = Number(/([+−-]?\d+(?:\.\d+)?) s/.exec(k ?? '')?.[1].replace('−', '-') ?? NaN);
  ok(Math.abs(at - 18000.3) < 1 && why?.m === 'steps', "BL824: the code log's clock is fitted from the steps both logs show, five hours, and the Linked logs section says so", `${k}; ${why?.t}`);
  const v = await until(page, lsb, (q) => q > 0);
  ok(Math.abs(v - 0.01) < 2e-4, 'BL824: the test on the fitted clock gives an LSB of 10 mV', String(v));
  await page.locator('[data-testid=inl-insp-links]').screenshot({ path: join(OUT, 'k30-adc-clock.png') });
  await undo(page);
  ok(!!(await until(page, () => lsb().then((q) => ({ q })), (q) => !(q.q > 0))), 'BL824: undo takes the fit back');
  ok(o.rec.errors.length === 0, 'K30 adcClock: no page error', o.rec.errors.join(' | '));
  await o.context.close();
}

async function reference(h, browser, base) {
  const { ok, openPage, dropFiles, OUT, join } = h;
  const log = (at, lsb, seed) => {
    const g = noise(seed);
    return ['time,DCV (V)', ...Array.from({ length: 32 * 40 }, (_, i) => `${iso(at + 1000 * i)},${(lsb * (1 + (Math.floor(i / 40) % 16)) + 2e-6 * g()).toFixed(8)}`)];
  };
  const LATE = T0 + 30 * 3_600_000;
  const ref = ['time,DCV (V)', ...Array.from({ length: 32 * 40 + 60 }, (_, i) => `${iso(T0 + 1000 * (i - 30))},2.00000000`)];
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1100 } });
  const { page } = o;
  await dropFiles(page, [asFile('Early.csv', log(T0, 0.05, 1)), asFile('Second.csv', log(T0, 0.04, 2)), asFile('Later.csv', log(LATE, 0.05, 3)), asFile('Ref.csv', ref)]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 4, null, { timeout: 60000 });
  await idle(page);
  const id = Object.fromEntries(await Promise.all(['Early', 'Later', 'Ref'].map(async (n) => [n, await logId(page, n)])));
  // The first pair by name is Early and Later.
  await page.click('[data-testid=inl-pair-make], [data-testid=inl-pair-accept]');
  await idle(page);
  const pair = () => page.evaluate(() => { const e = document.querySelector('[data-testid=inl-pair]:not([data-state=none])'); return e ? { ...e.dataset, text: e.textContent } : null; });
  const p0 = await pair();
  await selectLog(page, 'Early');
  await openSection(page, 'links');
  await choose(page, 'link-reference-all', id.Ref);
  const rail = () => page.evaluate(() => ({ groups: [...document.querySelectorAll('[data-testid=inl-summary-log]')].map((e) => [e.dataset.name, e.textContent]), pairs: document.querySelectorAll('[data-testid=inl-summary-pair]').length, out: [...document.querySelectorAll('[data-testid=inl-left-out]')].map((e) => ({ log: e.dataset.log, text: e.textContent })), pairNote: document.querySelector('[data-testid=inl-left-out-pair]')?.textContent ?? '', error: document.querySelector('[data-testid=inl-error]')?.textContent ?? '' }));
  const r = await until(page, rail, (v) => v.out.length > 0);
  ok(!!r && r.out.length === 1 && r.out[0].log === 'Later' && /Later has no results: its reference Ref does not cover 1\s?280 of its readings/.test(r.out[0].text) && /choose another reference for it, or None/.test(r.out[0].text) && !r.error, 'reference: the log measured a day later is named with its reference and what to do, and it is no error of the whole', JSON.stringify(r?.out));
  ok(r?.groups.map((g) => g[0]).sort().join() === 'Early,Second' && r.groups.every((g) => /V\/V/.test(g[1])), 'reference: the two other logs have their results, in V/V', JSON.stringify(r?.groups.map((g) => g[0])));
  const p1 = await pair();
  ok(p0?.p === 'Early' && p0.n === 'Later' && r?.pairs === 0 && /Early − Later has no result, because Later has none/.test(r.pairNote) && p1?.state === 'left-out' && /because Later has none/.test(p1.text), 'reference: the pair with it stays in the Logs panel and says why it has no result', `${p0?.text?.slice(0, 80)} → ${p1?.text}`);
  await selectLog(page, 'Later');
  await openSection(page, 'links');
  const own = await until(page, () => textOf(page, 'inl-link-error'), (v) => v.length > 0);
  ok(/Later has no results/.test(own ?? ''), 'reference: its own Linked logs section says the same', own);
  await page.screenshot({ path: join(OUT, 'k30-reference.png') });
  await page.click('[data-testid=inl-lang]');
  const nb = await until(page, rail, (v) => /har ingen resultater/.test(v.out[0]?.text ?? ''));
  ok(!!nb && /har ikke noe resultat, fordi Later/.test(nb.pairNote) && /Koblede logger/.test(nb.out[0].text) && !/\binl\.[a-z]+\./.test(nb.out[0].text + nb.pairNote), 'reference: the same in Norwegian', `${nb?.out[0].text} ${nb?.pairNote}`);
  await page.click('[data-testid=inl-lang]');
  await choose(page, 'link-reference', '-');
  const back = await until(page, rail, (v) => v.out.length === 0 && v.groups.some((g) => g[0] === 'Later'));
  const unit = Object.fromEntries((back?.groups ?? []).map((g) => [g[0], /V\/V/.test(g[1])]));
  ok(unit.Later === false && unit.Early === true && unit.Second === true && (await pair())?.state === 'accepted', 'reference: with None it has its volts and the others keep their V/V; the pair is back', JSON.stringify(unit));
  await undo(page);
  ok((await until(page, rail, (v) => v.out.length === 1))?.out[0].log === 'Later', 'reference: undo leaves it out again');
  // No log served: a clock a day off for all of them.
  await selectLog(page, 'Early');
  await openSection(page, 'links');
  const off = page.locator('[data-testid=inl-set-link-offset]');
  await off.fill('500000');
  await off.press('Enter');
  const none = await until(page, rail, (v) => v.out.length === 3);
  ok(!!none && none.groups.length === 0 && /because neither log has one/.test(none.pairNote), 'reference: with no log served every one is named and no old figure stays', JSON.stringify(none?.groups.map((g) => g[0])));
  await page.screenshot({ path: join(OUT, 'k30-reference-none.png') });
  await undo(page);
  await until(page, rail, (v) => v.out.length === 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.click('[data-testid=inl-sheet-right]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, 'k30-reference-phone.png') });
  const wide = await page.evaluate(() => { const e = document.querySelector('[data-testid=inl-left-out]'); return { w: e.scrollWidth, c: e.clientWidth, page: document.documentElement.scrollWidth }; });
  ok(wide.c > 100 && wide.w <= wide.c + 1 && wide.page <= 391, 'reference: it fits a phone', JSON.stringify(wide));
  ok(o.rec.errors.length === 0, 'K30 reference: no page error', o.rec.errors.join(' | '));
  await o.context.close();
}

const PARTS = [[['drift'], drift], [['adc'], adcClock], [['drift'], reference]];

export async function k30Areas(browser, base, flags, h, want, alone) {
  for (const [areas, part] of PARTS) {
    if (!alone && !areas.some((a) => want(a))) continue;
    console.log(`\n--- K30 ${part.name} (areas ${areas.join(', ')})`);
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K30 ${part.name}: ran to its end`, String(e.stack ?? e.message).slice(0, 600));
    }
  }
}
