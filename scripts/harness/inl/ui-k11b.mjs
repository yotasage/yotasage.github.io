// K11b of the backlog sweep (docs/inl-dnl/notes-K11b.md): run by the area results (BL263: the crosshair's readings as
// badges on the axes, the readout box a choice kept per browser; BL267: Runs' differences after each run's fit) and
// the area adc (BL419: the ADC rail's picked-code block). Saves k11b-<what>-<theme>.png (≤ 1 000 px wide).
import { chartShow, chartTab, offered } from './ui-strip.mjs';
import { box, waitBox } from './ui-compare.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';
import { openFor } from './ui-k11.mjs';

const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy !== 'true', null, { timeout: ms, polling: 100 }).then(() => true, () => false);
const MINUS = '\u2212';
const signed = (v, d) => {
  const s = Math.abs(v).toFixed(d);
  return v < 0 && Number(s) !== 0 ? MINUS + s : s;
};

/** Light, then dark: a screenshot of `sel` per theme, downscaled to at most 1 000 px wide; `before` runs after each switch. */
async function shots(page, sel, name, h, before) {
  const { OUT, join } = h;
  for (const theme of ['light', 'dark']) {
    await page.evaluate((th) => {
      document.documentElement.dataset.dsTheme = th;
    }, theme);
    await page.waitForTimeout(250);
    const el = page.locator(sel).first();
    const bb = await el.boundingBox();
    const scale = bb && bb.width > 1000 ? 1000 / bb.width : 1;
    await page.evaluate((s) => {
      document.body.style.zoom = String(s);
    }, scale);
    await page.waitForTimeout(150);
    if (before) await before();
    await el.screenshot({ path: join(OUT, `k11b-${name}-${theme}.png`) });
    await page.evaluate(() => {
      document.body.style.zoom = '';
    });
  }
  await page.evaluate(() => {
    document.documentElement.dataset.dsTheme = 'light';
  });
}

/** Hovers the results chart at `code` (its middle height); returns the chart's dataset and the readout box's. */
async function hoverAt(page, code) {
  const c = await page.evaluate(() => ({ ...document.querySelector('[data-testid=inl-chart]').dataset }));
  const r = await page.locator('[data-testid=inl-chart]').boundingBox();
  const x = r.x + +c.plotX + ((code - +c.x0) / (+c.x1 - +c.x0)) * +c.plotW;
  await page.mouse.move(x - 3, r.y + r.height * 0.4);
  await page.mouse.move(x, r.y + r.height * 0.42, { steps: 2 });
  return page
    .waitForFunction(() => {
      const el = document.querySelector('[data-testid=inl-chart]');
      const h = document.querySelector('[data-testid=inl-chart-hover]');
      return el?.dataset.badges ? { badges: el.dataset.badges, kind: el.dataset.kind, hover: h ? { ...h.dataset } : null } : null;
    }, null, { timeout: 8000 })
    .then((v) => v.jsonValue(), () => null);
}

const readoutAt = (page) => page.evaluate(() => !!document.querySelector('[data-testid=inl-chart-hover]'));

/** BL263: the badges on INL, DNL and Transfer; the readout box off in Show ▾, kept across a reload, on again. */
export async function areaResultsK11b(browser, base, flags, h) {
  const { ok, openPage, waitSummary } = h;
  console.log('\n--- K11b results (BL263, BL267)');
  const o = await openPage(browser, base);
  const page = o.page;
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  await chartTab(page, 'inl');
  const codes = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-chart]').dataset;
    return { x0: +c.x0, x1: +c.x1 };
  });
  const code = Math.round(codes.x0 + 0.6 * (codes.x1 - codes.x0));
  let v = await hoverAt(page, code);
  const parts = v ? v.badges.split('|') : [];
  const hc = v?.hover?.code;
  const inlText = v?.hover && v.hover.inl !== '' ? signed(+v.hover.inl, 4) : null;
  ok(!!v && parts[0] === `x:${hc}` && parts.includes(`yl:${inlText}`), 'K11b INL: hovering shows the code on the code axis and its INL on the value axis as badges', v && `${v.badges}; readout code ${hc}, INL ${inlText}`);
  await shots(page, '[data-testid=inl-chart]', 'badges-inl', h, async () => void (await hoverAt(page, code)));
  for (const k of ['dnl', 'transfer']) {
    await chartTab(page, k);
    await page.waitForFunction((kk) => document.querySelector('[data-testid=inl-chart]')?.dataset.kind === kk, k, { timeout: 8000 }).catch(() => {});
    v = await hoverAt(page, code);
    const n = v ? v.badges.split('|').filter((b) => b.startsWith('yl:')).length : 0;
    ok(!!v && v.badges.startsWith('x:') && n >= 1 && (k !== 'transfer' || n === 2), `K11b ${k}: the badges show the code and ${k === 'transfer' ? 'the level and the residual' : 'the DNL of the step into it'}`, v?.badges);
  }
  await chartTab(page, 'inl');
  await hoverAt(page, code);
  ok(await readoutAt(page), 'K11b: the readout box shows by default');
  await chartShow(page, 'readout', false);
  v = await hoverAt(page, code);
  ok(!!v && !(await readoutAt(page)), 'K11b: Show ▾ "Readout box" off hides the box; the badges stay', v?.badges);
  await page.reload();
  await waitSummary(page, { logs: 2, chip: false }).catch(() => {});
  if (!(await page.locator('[data-testid=inl-chart]').count())) {
    await page.click('[data-testid=inl-start-example]').catch(() => {});
    await waitSummary(page, { logs: 2, chip: false }).catch(() => {});
  }
  await chartTab(page, 'inl');
  v = await hoverAt(page, code);
  ok(!!v && !(await readoutAt(page)), 'K11b: the box stays off after a reload (inl.view.v1 "readout")');
  await chartShow(page, 'readout', true);
  await hoverAt(page, code);
  ok(await readoutAt(page), 'K11b: on again, the box shows');
  ok(o.rec.errors.length === 0, 'K11b results: no page errors', o.rec.errors.join(' | '));
  await o.context.close();
  await runsK11b(browser, base, flags, h);
}

/** BL267: Runs' differences after each run's normalised fit, on by default once the runs are combined normalised. */
async function runsK11b(browser, base, flags, h) {
  const { ok } = h;
  const w = await openFor(h, browser, base, ['runs']);
  if (!w) return;
  const page = w.o.page;
  await page.setViewportSize({ width: 1280, height: 860 });
  await chartTab(page, 'runs');
  let r = await waitBox(page, (c) => c.kind === 'runs' && c.runsFit !== undefined && c.runsFit !== '');
  ok(r.ok && r.c.runsFit === 'false', `K11b Runs (${w.what}): combined pooled, the differences are raw by default`, r.c && `runsFit ${r.c.runsFit}`);
  await chartShow(page, 'diff', true);
  r = await waitBox(page, (c) => c.kind === 'runs' && c.diffView === 'true');
  const raw = r.c ? +r.c.maxAbs : NaN;
  await chartShow(page, 'diff-fit', true);
  const f = await waitBox(page, (c) => c.kind === 'runs' && c.runsFit === 'true');
  const fit = f.c ? +f.c.maxAbs : NaN;
  ok(f.ok && Number.isFinite(fit) && fit !== raw && fit <= raw + 1e-9, `K11b Runs (${w.what}): "After each run’s fit" leaves the shape only, the largest |run − pooled| smaller`, `raw ${raw.toFixed(4)} LSB, after the fit ${fit.toFixed(4)} LSB`);
  await shots(page, '[data-testid=inl-chart]', 'runs-fit', h);
  await chartShow(page, 'diff-fit', false);
  r = await waitBox(page, (c) => c.kind === 'runs' && c.runsFit === 'false');
  ok(r.ok && Math.abs(+r.c.maxAbs - raw) < 1e-12, `K11b Runs (${w.what}): off again, the raw differences come back`);
  // Combined normalised: on by default (a default, not a mode: the box stays a choice).
  const fresh = await openFor(h, browser, base, ['runs']);
  if (fresh) {
    const p2 = fresh.o.page;
    await openSection(p2, 'linearity');
    const can = await pickChoice(p2, 'inl-set-combine', 'normalised').then(() => true, () => false);
    await p2.waitForTimeout(300);
    await idle(p2);
    const chosen = await p2.evaluate(() => document.querySelector('[data-testid=inl-set-combine]')?.textContent ?? '');
    await chartTab(p2, 'runs');
    const n = await waitBox(p2, (c) => c.kind === 'runs' && c.runsFit === 'true', 30000);
    ok(can && n.ok && n.c.runsFit === 'true', `K11b Runs (${fresh.what}): combined normalised, the differences are after each run’s fit by default`, `combine "${chosen}", runsFit ${n.c?.runsFit}`);
    ok(fresh.o.rec.errors.length === 0, 'K11b Runs normalised: no page errors', fresh.o.rec.errors.join(' | '));
    await fresh.o.context.close();
  }
  ok(w.o.rec.errors.length === 0, 'K11b Runs: no page errors', w.o.rec.errors.join(' | '));
  await w.o.context.close();
}

/** BL419: a code picked on the ADC chart shows its transition level, DNL and INL with their bars in the rail. */
export async function areaAdcK11b(browser, base, flags, h) {
  const { ok, openPage } = h;
  console.log('\n--- K11b adc (BL419)');
  const o = await openPage(browser, base, { viewport: { width: 1280, height: 860 } }, '?inlFixture=adc');
  const page = o.page;
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3, null, { timeout: 60000 }).catch(() => {});
  await idle(page, 90000);
  await page.waitForFunction(() => !!document.querySelector('[data-testid=inl-source-switch][data-adc]'), null, { timeout: 60000 }).catch(() => {});
  const v = await page.evaluate(() => (document.querySelector('[data-testid=inl-source-switch]')?.dataset.adc ?? '').split(' ').filter(Boolean)[0] ?? null);
  if (v) await pickChoice(page, 'inl-chart-source', v);
  const drawn = await page.waitForFunction(() => !!document.querySelector('[data-testid=inl-charts][data-adc] [data-testid=inl-adc-chart]')?.dataset.plotX, null, { timeout: 60000 }).then(() => true, () => false);
  ok(drawn, 'K11b ADC: the ADC chart of the fixture is drawn', `source ${v}`);
  if (!drawn) return void (await o.context.close());
  ok(!(await page.locator('[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-pick]').count()), 'K11b ADC: no picked block before a code is picked');
  const c = await page.evaluate(() => ({ ...document.querySelector('[data-testid=inl-adc-chart]')?.dataset }));
  const el = page.locator('[data-testid=inl-adc-chart]');
  await el.scrollIntoViewIfNeeded();
  const bb = await el.boundingBox();
  const want = Math.round(+c.x0 + 0.55 * (+c.x1 - +c.x0));
  await page.mouse.click(bb.x + +c.plotX + ((want - +c.x0) / (+c.x1 - +c.x0)) * +c.plotW, bb.y + bb.height / 3);
  const got = await page
    .waitForFunction(() => {
      const ch = document.querySelector('[data-testid=inl-adc-chart]');
      const q = document.querySelector('[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-pick] [data-k=pick]');
      return ch?.dataset.pick && q ? { pick: ch.dataset.pick, d: { ...q.dataset }, text: q.textContent } : null;
    }, null, { timeout: 8000 })
    .then((x) => x.jsonValue(), () => null);
  const fin = (s) => s !== undefined && s !== '' && Number.isFinite(+s);
  ok(!!got && got.d.code === got.pick && fin(got.d.t) && fin(got.d.tu) && fin(got.d.dnl) && fin(got.d.inl) && /DNL .*±.*INL .*±/.test(got.text), 'K11b ADC: the rail shows the picked code’s transition level, DNL and INL with their bars', got && `${got.pick}: ${got.text}`);
  if (got) {
    // The block's row leads to the transition levels at its code, whose readout reads the same DNL and INL with bars.
    await shots(page, '[data-testid=inl-adc-rail][data-shown]', 'adc-pick', h);
    await page.click('[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-pick] [data-testid=inl-rail-go]');
    const tr = await page
      .waitForFunction((code) => {
        const ch = document.querySelector('[data-testid=inl-adc-chart]');
        return ch && ch.dataset.kind === 'trans' && ch.dataset.pick === code && ch.dataset.plotX ? { ...ch.dataset } : null;
      }, got.d.code, { timeout: 8000 })
      .then((x) => x.jsonValue(), () => null);
    const m = /DNL (\S+) ± (\S+) · INL (\S+) ± (\S+) LSB/.exec(got.text);
    let hv = '';
    if (tr && m) {
      const cb = await page.locator('[data-testid=inl-adc-chart]').boundingBox();
      await page.mouse.move(cb.x + +tr.plotX + ((+got.d.code - +tr.x0) / (+tr.x1 - +tr.x0)) * +tr.plotW, cb.y + cb.height / 3);
      hv = await page.waitForFunction(() => document.querySelector('[data-testid=inl-adc-hover]')?.textContent ?? null, null, { timeout: 4000 }).then((x) => x.jsonValue(), () => '');
    }
    ok(!!tr && !!m && hv.includes(`Code ${got.d.code}:`) && hv.includes(`DNL ${m[1]} ± ${m[2]} LSB`) && hv.includes(`INL ${m[3]} ± ${m[4]} LSB`), 'K11b ADC: the block’s row opens the transition levels at the code, whose readout has the same DNL and INL with their bars', `${hv} | ${got.text}`);
  }
  ok(o.rec.errors.length === 0, 'K11b ADC: no page errors', o.rec.errors.join(' | '));
  await o.context.close();
}
