// Area `arch` of npm run ui (step L13b of docs/inl-dnl/milestones.md): the DAC architecture view on the page. On the
// owner's A0.CSV and B0.CSV (read by exact path, skipped with a note when absent): the Bits tab draws 6 bits with
// intervals and each run beside them, its change-between-runs view's largest bar is bit 5 (A about +0.96 mV,
// notes-CPE.md); the DNL chart marks the major carries and names bit 5 at 31→32, hover gives the weights' prediction;
// the Averaging tab draws for code 32 (A: still falling); the curve fit changes the INL chart and the note gives the
// shares (A: 24 % and 42 %); the effective-resolution tile shows about 14.4 bits; the Results rail's "What stands out" (V1c; the Notes tab before)
// has the bit-5 carry with its numbers in English and Norwegian and its link shows the DNL chart at code 32; Bits and
// Averaging export SVG. 390×844 has no sideways overflow. Called by ui.mjs with its helpers.
import { sourceId, tab, waitBox } from './ui-compare.mjs';
import { chartShow, offered } from './ui-strip.mjs';
import { figureOk, grabFigure, tiles } from './ui-exports.mjs';
import { areaArchK11 } from './ui-k11.mjs';

/** V1c (D32): what stands out is in the Results rail, under the shown source's rows; "All (n)" unfolds the rest. */
async function railHints(page) {
  const found = await page
    .waitForFunction(() => document.querySelectorAll('[data-testid=inl-results] [data-shown] [data-testid=inl-hints] li').length > 0, null, { timeout: 8000 })
    .then(() => true, () => false);
  const all = page.locator('[data-testid=inl-results] [data-shown] [data-testid=inl-hints-all][aria-expanded=false]');
  if (await all.count()) await all.click();
  return found;
}

const hint = (page, name, key) =>
  page.evaluate(({ name, key }) => {
    const sec = [...document.querySelectorAll('[data-testid=inl-hints] section')].find((q) => q.dataset.name === name);
    return sec?.querySelector(`li[data-key=${key}]`)?.textContent ?? null;
  }, { name, key });

async function svgOf(h, page, label, kind) {
  const d = await grabFigure(page, 'inl-chart-export', 'svg');
  const r = await figureOk(page, 'svg', d);
  h.ok(r.ok, `${label}: the ${kind} chart exports SVG`, `${d.name}: ${r.what}`);
}

async function owner(h, browser, base, flags) {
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
  await page.locator('[data-testid=inl-charts]').scrollIntoViewIfNeeded();

  // Bits: 6 bits with intervals, each run's dots, the residual strip.
  let r = await tab(page, 'bits', 'A');
  ok(r.ok && r.c.bars === '6' && r.c.intervals === '6' && r.c.cats === 'b0|b1|b2|b3|b4|b5' && +r.c.dots >= 6 && +r.c.strip > 30, 'owner A: Bits draws 6 bits with intervals, the runs beside them and the residual strip', r.c && `${r.c.cats}; bars ${r.c.bars}, intervals ${r.c.intervals}, dots ${r.c.dots}, strip ${r.c.strip}; ${r.c.note}`);
  await svgOf(h, page, 'owner A', 'Bits');
  await chartShow(page, 'change');
  r = await waitBox(page, (c) => c.kind === 'bits' && c.view === 'change' && +c.marks > 0);
  const [cat, v] = (r.c?.largest ?? '|').split('|');
  ok(r.ok && cat === 'b5' && Math.abs(+v - 0.958e-3) < 0.05e-3, 'owner A: the change between runs is largest for bit 5, about +0.96 mV', r.c && `${cat} ${(+v * 1e3).toFixed(3)} mV; ${r.c.note}`);
  await chartShow(page, 'change');

  // DNL: the major carries marked, bit 5 named at 31 → 32, hover reads the prediction.
  r = await tab(page, 'dnl', 'A');
  const labels = (r.c?.carryLabels ?? '').split('|');
  ok(r.ok && +r.c.carries >= 31 && labels.includes('32:bit 5'), 'owner A: the DNL chart marks the major carries and names bit 5 at 31→32', r.c && `${r.c.carries} marks; ${r.c.carryLabels}`);
  if (r.ok) {
    const bb = await page.locator('[data-testid=inl-chart]').boundingBox();
    const px = bb.x + +r.c.plotX + ((32 - +r.c.x0) / (+r.c.x1 - +r.c.x0)) * +r.c.plotW;
    await page.mouse.click(px, bb.y + bb.height * 0.5);
    const hv = await page.waitForFunction(() => {
      const e = document.querySelector('[data-testid=inl-chart-hover]');
      return e && e.dataset.code === '32' ? e.textContent : null;
    }, null, { timeout: 4000 }).then((x) => x.jsonValue(), () => null);
    ok(hv && /bit 5 carry, the weights predict −0\.20\d\d LSB/.test(hv), 'owner A: hover on the 31→32 step reads the bit and the weights\' prediction', hv);
    await page.mouse.move(bb.x - 20, bb.y - 20);
  }

  // Averaging for the picked code 32.
  r = await tab(page, 'allan', 'A');
  r = await waitBox(page, (c) => c.kind === 'allan' && c.code === '32' && +c.marks > 4);
  ok(r.ok && r.c.code === '32', 'owner A: Averaging draws the Allan deviation and batch means for code 32', r.c && `code ${r.c.code}, ${r.c.marks} points, ${r.c.curves} curves, min ${(+r.c.minAdev * 1e6).toFixed(1)} µV at ${(+r.c.minTau).toFixed(0)} s, falling ${r.c.falling}; ${r.c.note}`);
  ok(r.ok && r.c.falling === 'true' && /still falling at 256 s/.test(r.c.note), 'owner A: at code 32 the Allan deviation is still falling at 256 s, and the note says so', r.c?.note);
  await svgOf(h, page, 'owner A', 'Averaging');
  await tab(page, 'allan', 'B');
  const idB = await sourceId(page, 'B');
  const rB = await waitBox(page, (c) => c.kind === 'allan' && c.code === '32' && c.source === idB && +c.marks > 4);
  ok(rB.ok && rB.c.falling === 'false', 'owner B: at code 32 the Allan deviation has a minimum (about 91 s)', rB.c && `${(+rB.c.minAdev * 1e6).toFixed(1)} µV at ${(+rB.c.minTau).toFixed(0)} s; ${rB.c.note}`);

  // The curve fit on the INL chart.
  r = await tab(page, 'inl', 'A');
  const before = r.c;
  await chartShow(page, 'poly');
  r = await waitBox(page, (c) => c.kind === 'inl' && c.polys === '2');
  ok(r.ok && before?.polys === '0' && r.c.ink !== before.ink && /2nd order explains 24\.\d % of the INL, 3rd order 41\.\d %/.test(r.c.note), 'owner A: the curve fit draws the 2nd- and 3rd-order INL and the note gives their shares', r.c && `curves ${before?.polys} → ${r.c.polys}, ink ${before?.ink} → ${r.c.ink}; ${r.c.note}`);
  await chartShow(page, 'poly');

  // The effective-resolution tile.
  const ta = await tiles(page, 'A');
  const bits = ta?.resolution ? +ta.resolution.value : NaN;
  ok(Math.abs(bits - 14.41) < 0.05 && /14\.4 bits/.test(ta.resolution.text), 'owner A: the effective-resolution tile shows about 14.4 bits', ta?.resolution?.text);

  // What stands out, in English, then its link; then Norwegian.
  ok(await railHints(page), 'owner: the Results rail lists what stands out for the shown source');
  const en = await hint(page, 'A', 'carryLargest');
  ok(en && /bit 5's major carry 31→32: DNL −0\.207\d ± 0\.0\d{3} LSB, where the bit weights predict −0\.207\d LSB \(the mid-scale step\)/.test(en), 'owner A: what stands out says the bit-5 carry with its numbers (EN)', en);
  const mv = await hint(page, 'A', 'bitMoved');
  ok(mv && /bit 5's weight moved \+9[56]\d µV/.test(mv), 'owner A: and that bit 5 moved about +0.96 mV between the runs (EN)', mv);
  await page.locator('[data-testid=inl-hints] section[data-name="A"] li[data-key=carryLargest] [data-testid=inl-hint-link]').click();
  r = await waitBox(page, (c) => c.kind === 'dnl' && c.pick === '32');
  ok(r.ok, 'owner A: the carry fact\'s link shows the DNL chart with code 32 picked', r.c && `kind ${r.c.kind}, pick ${r.c.pick}`);
  await page.click('[data-testid=inl-lang]');
  const nb = await page.waitForFunction(() => {
    const sec = [...document.querySelectorAll('[data-testid=inl-hints] section')].find((q) => q.dataset.name === 'A');
    const t = sec?.querySelector('li[data-key=carryLargest]')?.textContent ?? '';
    return /største mente/.test(t) ? t : null;
  }, null, { timeout: 5000 }).then((x) => x.jsonValue(), () => null);
  ok(nb && /største mente fra bit 5, 31→32: DNL −0\.207\d ± 0\.0\d{3} LSB, der bitvektene forutsier −0\.207\d LSB/.test(nb), 'owner A: what stands out says the bit-5 carry with its numbers (NB)', nb);
  await page.click('[data-testid=inl-lang]');
  if (flags.shots) {
    await tab(page, 'bits', 'A');
    await page.waitForTimeout(300);
    await page.locator('[data-testid=inl-charts]').screenshot({ path: join(h.OUT, 'ui-arch-bits.png') });
    await tab(page, 'allan', 'A');
    await page.waitForTimeout(300);
    await page.locator('[data-testid=inl-charts]').screenshot({ path: join(h.OUT, 'ui-arch-allan.png') });
  }
  ok(o.rec.errors.length === 0, 'owner: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

export async function areaArch(browser, base, flags, h) {
  const { ok, openPage, waitSummary, noOverflow } = h;
  console.log('\n=== area arch');
  await owner(h, browser, base, flags);

  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  const fits = [];
  for (const k of ['bits', 'allan']) {
    if (!(await offered(ph.page, k))) {
      console.log(`NOTE phone: the example offers no ${k} tab`);
      continue;
    }
    const q = await tab(ph.page, k);
    const w = await noOverflow(ph.page);
    fits.push(q.ok && w.sw <= w.w && w.bw <= w.w);
  }
  ok(fits.length > 0 && fits.every(Boolean), 'phone 390×844: Bits and Averaging draw without sideways overflow', fits.join(','));
  ok(ph.rec.errors.length === 0, 'phone: no page errors', ph.rec.errors.join(' | '));
  await ph.context.close();
  // K11 (BL289): Averaging's other codes and strip (ui-k11.mjs).
  await areaArchK11(browser, base, flags, h);
  // K7p (BL285, BL286): the pair's Averaging, its bounds and the clipping (ui-k7p.mjs).
  await (await import('./ui-k7p.mjs')).areaArchK7p(browser, base, flags, h);
}
