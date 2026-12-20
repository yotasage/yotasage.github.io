// K11 of the backlog sweep (docs/inl-dnl/notes-K11.md): codes and per-code views. Run by the areas codesel (BL439:
// Shift+Page steps of ten, the Max |INL| / Max |DNL| jumps), arch (BL289: Averaging's low, mid and high codes and the
// strip of every code's minimum), drift (BL268: a visit picked on Drift, its readings strip, Show in overview, several
// codes; BL266: the pair's P − N per paired visit) and the others named in each function. Saves k11-<what>-<theme>.png (≤ 1 000 px wide).
import { chartShow, chartTab, offered } from './ui-strip.mjs';
import { box, sourceId, waitBox } from './ui-compare.mjs';
import { pickChoice } from './ui-insp.mjs';

const THEMES = ['light', 'dark'];

/** The example, or the owner's A0 and B0 when the example offers none of `kinds`. */
export async function openFor(h, browser, base, kinds, ctx = {}) {
  const { openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  const o = await openPage(browser, base, ctx);
  await o.page.click('[data-testid=inl-start-example]');
  await waitSummary(o.page, { logs: 2, chip: false });
  let all = true;
  for (const k of kinds) if (!(await offered(o.page, k))) all = false;
  if (all) return { o, what: 'example' };
  await o.context.close();
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  if (!existsSync(a0p) || !existsSync(b0p)) {
    console.log(`NOTE K11: the example offers no ${kinds.join(', ')} and the owner's logs are not in ${ownerDir}: skipped`);
    return null;
  }
  const q = await openPage(browser, base, ctx);
  await dropFiles(q.page, [
    { name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') },
    { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') },
  ]);
  await waitSummary(q.page, { logs: 2 });
  return { o: q, what: 'owner' };
}

/** Light, then dark, then light again: a screenshot of `sel` per theme, downscaled to at most 1 000 px wide. */
export async function shots(page, sel, name, h) {
  const { OUT, join } = h;
  for (const theme of THEMES) {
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
    await el.screenshot({ path: join(OUT, `k11-${name}-${theme}.png`) });
    await page.evaluate(() => {
      document.body.style.zoom = '';
    });
  }
  await page.evaluate(() => {
    document.documentElement.dataset.dsTheme = 'light';
  });
}

const selState = (page) =>
  page.evaluate(() => {
    const s = document.querySelector('[data-testid=inl-code-sel]');
    if (!s) return null;
    const j = (k) => document.querySelector(`[data-testid=inl-code-max${k}]`);
    return { code: s.dataset.code, inl: j('inl')?.dataset.to ?? null, dnl: j('dnl')?.dataset.to ?? null, inlOff: !!j('inl')?.disabled, dnlOff: !!j('dnl')?.disabled };
  });

async function waitCode(page, code, ms = 6000) {
  const t0 = Date.now();
  let s = null;
  while (Date.now() - t0 < ms) {
    s = await selState(page);
    if (s && s.code === String(code)) return { ok: true, s };
    await page.waitForTimeout(60);
  }
  return { ok: false, s };
}

/** BL439 on one chart: Shift+Page Down steps ten codes with data and Shift+Page Up back; the jumps go to the codes of the largest |INL| and |DNL|. */
async function stepsAndJumps(h, page, kind, label) {
  const { ok } = h;
  const clear = page.locator('[data-testid=inl-pick] button');
  if (await clear.count()) await clear.first().click();
  await page.waitForTimeout(150);
  // To the first code with data (Shift+Page Up in the field until ◀ is disabled), then the next eleven codes one by one.
  const field = page.locator('[data-testid=inl-code-field]');
  await field.focus();
  // Each press waits for the code shown to change (Drift redraws more slowly than the keys come).
  const press = async (key) => {
    const was = (await selState(page))?.code;
    await page.keyboard.press(key);
    const t0 = Date.now();
    while (Date.now() - t0 < 3000 && (await selState(page))?.code === was) await page.waitForTimeout(40);
  };
  for (let i = 0; i < 400 && !(await page.locator('[data-testid=inl-code-prev]').isDisabled()); i++) await press('Shift+PageUp');
  const first = (await selState(page))?.code;
  const codes = [first];
  for (let i = 0; i < 11; i++) {
    await press('PageDown');
    const c = (await selState(page))?.code;
    if (c && c !== codes[codes.length - 1]) codes.push(c);
  }
  // Back to the first, then Shift+Page Down once on the focused chart.
  await field.focus();
  for (let i = 0; i < 3 && (await selState(page))?.code !== first; i++) await press('Shift+PageUp');
  await waitCode(page, first);
  await page.focus('[data-testid=inl-chart]');
  await page.keyboard.press('Shift+PageDown');
  const want = codes.length >= 11 ? codes[10] : codes[codes.length - 1];
  const r = await waitCode(page, want);
  ok(r.ok, `${label}: Shift+Page Down on the chart steps ten codes with data (${first} → ${want})`, `got ${r.s?.code}; codes ${codes.join(',')}`);
  await page.keyboard.press('Shift+PageUp');
  const back = await waitCode(page, first);
  ok(back.ok, `${label}: Shift+Page Up steps ten back (${want} → ${first})`, `got ${back.s?.code}`);
  // The jumps.
  const s = await selState(page);
  ok(!!s && s.inl !== null && s.dnl !== null && s.inl !== '' && s.dnl !== '', `${label}: the head has Max |INL| and Max |DNL| with their codes`, JSON.stringify(s));
  if (!s || !s.inl) return;
  for (const k of ['inl', 'dnl']) {
    const to = s[k];
    if (to === s.code) continue;
    await page.click(`[data-testid=inl-code-max${k}]`);
    const j = await waitCode(page, to);
    const off = j.s && (k === 'inl' ? j.s.inlOff : j.s.dnlOff);
    ok(j.ok && off, `${label}: Max |${k.toUpperCase()}| jumps to code ${to} and is then disabled`, JSON.stringify(j.s));
  }
  // The jump agrees with the INL chart's own largest |INL| (read from the Codes of the source: the INL chart's data).
  await chartTab(page, 'inl');
  const pk = await waitBox(page, (c) => c.kind === 'inl' && c.pick === s.dnl);
  ok(pk.ok, `${label}: after Max |DNL| the INL chart's pick is code ${s.dnl}`, pk.c && `pick ${pk.c.pick}`);
  await chartTab(page, kind);
}

/** Area codesel (BL439): Drift and Averaging. */
export async function areaCodeselK11(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K11 codesel (BL439)');
  const w = await openFor(h, browser, base, ['drift']);
  if (!w) return;
  const page = w.o.page;
  for (const [kind, label] of [['drift', 'Drift'], ['allan', 'Averaging']]) {
    if (!(await offered(page, kind))) {
      console.log(`NOTE K11 ${w.what}: no ${label} tab`);
      continue;
    }
    await chartTab(page, kind);
    await page.waitForFunction(() => !!document.querySelector('[data-testid=inl-code-sel]'), null, { timeout: 8000 }).catch(() => {});
    await stepsAndJumps(h, page, kind, `K11 ${label} (${w.what})`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await chartTab(page, 'drift');
  await page.waitForTimeout(300);
  await shots(page, '[data-testid=inl-charts]', 'codesel', h);
  ok(w.o.rec.errors.length === 0, `K11 codesel ${w.what}: no page error`, w.o.rec.errors.slice(0, 3).join(' '));
  await w.o.context.close();
}

/** Area arch (BL289): Averaging's other codes and strip; a click on the strip picks its code. */
export async function areaArchK11(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K11 arch (BL289)');
  const w = await openFor(h, browser, base, ['allan']);
  if (!w) return;
  const page = w.o.page;
  await page.setViewportSize({ width: 1280, height: 860 });
  await chartTab(page, 'allan');
  let r = await waitBox(page, (c) => c.kind === 'allan' && +c.marks > 0);
  ok(r.ok && r.c.others === '' && r.c.strip === '', 'K11 Averaging: by default one code, no strip', r.c && `others "${r.c.others}", strip "${r.c.strip}"`);
  await chartShow(page, 'allan-others', true);
  r = await waitBox(page, (c) => c.kind === 'allan' && c.others !== '');
  const others = r.c?.others.split('|') ?? [];
  ok(r.ok && others.length >= 1 && others.length <= 3 && !others.includes(r.c.code), 'K11 Averaging: "Low, mid and high codes" draws up to three other codes, never the one shown', r.c && `code ${r.c.code}, others ${r.c.others}`);
  await chartShow(page, 'allan-strip', true);
  r = await waitBox(page, (c) => c.kind === 'allan' && +c.strip >= 2);
  ok(r.ok && +r.c.stripY > 0 && +r.c.stripH > 20, 'K11 Averaging: "Minimum per code" adds the strip under the plot', r.c && `strip ${r.c.strip} codes at y ${r.c.stripY}`);
  if (r.ok) {
    // Click near the strip's left end: the lowest level's code becomes the pick and the chart's code.
    const bb = await page.locator('[data-testid=inl-chart]').boundingBox();
    const before = r.c.code;
    await page.mouse.move(bb.x + +r.c.plotX + 3, bb.y + +r.c.stripY + +r.c.stripH / 2);
    const hv = await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart-hover]')?.dataset.stripCode ?? null, null, { timeout: 4000 }).then((x) => x.jsonValue()).catch(() => null);
    await page.mouse.click(bb.x + +r.c.plotX + 3, bb.y + +r.c.stripY + +r.c.stripH / 2);
    const q = hv ? await waitBox(page, (c) => c.kind === 'allan' && c.code === hv) : { ok: false, c: await box(page) };
    ok(!!hv && q.ok, 'K11 Averaging: the strip reads a code under the pointer and a click shows that code', `hover ${hv}, before ${before}, now ${q.c?.code}`);
  }
  await shots(page, '[data-testid=inl-charts]', 'allan', h);
  await chartShow(page, 'allan-others', false);
  await chartShow(page, 'allan-strip', false);
  r = await waitBox(page, (c) => c.kind === 'allan' && c.others === '' && c.strip === '');
  ok(r.ok, 'K11 Averaging: both off again leaves one code and no strip', r.c && `others "${r.c.others}", strip "${r.c.strip}"`);
  ok(w.o.rec.errors.length === 0, `K11 arch ${w.what}: no page error`, w.o.rec.errors.slice(0, 3).join(' '));
  await w.o.context.close();
}

/** Area drift (BL268, BL266): the comparison Drift chart's visits, readings, other codes and the pair's differential. */
export async function areaDriftK11(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K11 drift (BL268, BL266)');
  const w = await openFor(h, browser, base, ['drift']);
  if (!w) return;
  const page = w.o.page;
  await page.setViewportSize({ width: 1280, height: 860 });
  await chartTab(page, 'drift');
  let r = await waitBox(page, (c) => c.kind === 'drift' && +c.visits > 0);
  ok(r.ok && r.c.pickVisit === '-1' && r.c.readings === '', 'K11 Drift: no visit picked at first, no readings strip', r.c && `pickVisit ${r.c.pickVisit}`);
  if (!r.ok) return w.o.context.close();
  // Click the middle visit's point.
  const ms = r.c.visitMs.split('|').map(Number);
  const k = Math.floor(ms.length / 2);
  const bb = await page.locator('[data-testid=inl-chart]').boundingBox();
  const means = r.c.visitMeans.split('|').map(Number);
  const px = +r.c.plotX + ((ms[k] - +r.c.x0) / (+r.c.x1 - +r.c.x0)) * +r.c.plotW;
  // On the point itself (a corner may hold the legend, which takes presses).
  const yAt = bb.y + +r.c.plotY + +r.c.plotH - ((means[k] - +r.c.y0) / (+r.c.y1 - +r.c.y0)) * +r.c.plotH;
  const under = await page.evaluate(([x, y]) => {
    const e = document.elementFromPoint(x, y);
    return e ? `${e.tagName} ${e.getAttribute('data-testid') ?? ''} ${e.className}` : 'none';
  }, [bb.x + px, yAt]);
  await page.mouse.click(bb.x + px, yAt);
  // The tool the toolbar has (a zoom or pan tool takes presses on the plot): for the record.
  const tool = await page.evaluate(() => [...document.querySelectorAll('[aria-pressed=true]')].map((b) => b.getAttribute('data-testid')).join(','));
  r = await waitBox(page, (c) => c.kind === 'drift' && c.pickVisit === String(k) && c.readings !== '', 10000);
  ok(r.ok, `K11 Drift: a click on visit ${k + 1} of ${ms.length} picks it and draws its readings under the plot`, r.c && `pickVisit ${r.c.pickVisit}, readings ${r.c.readings}, strip at ${r.c.visitY}; under the pointer ${under}; px ${px.toFixed(1)}; pressed ${tool}; pick "${await page.evaluate(() => document.querySelector('[data-testid=inl-pick]')?.textContent ?? '')}"`);
  if (!r.ok) {
    ok(w.o.rec.errors.length === 0, `K11 drift ${w.what}: no page error`, w.o.rec.errors.slice(0, 3).join(' '));
    return w.o.context.close();
  }
  const pick = await page.evaluate(() => document.querySelector('[data-testid=inl-pick]')?.textContent ?? '');
  ok(/visit|besøk|Code|Kode/i.test(pick), 'K11 Drift: the status line names the pick', pick);
  // Several codes.
  const field = '[data-testid=inl-chart-drift-codes]';
  const others = (r.c.driftCode === '1' ? ['2', '3'] : ['1', '2']).join(', ');
  await page.click('[data-testid=inl-chart-show]');
  await page.locator(field).fill(others);
  await page.locator(field).press('Enter');
  await page.click('[data-testid=inl-chart-show]');
  let m = await waitBox(page, (c) => c.kind === 'drift' && c.moreCodes === others.replace(/, /g, '|'));
  ok(m.ok && +m.c.marks > +r.c.marks, `K11 Drift: "Also codes" ${others} adds their visits as level − pooled`, m.c && `moreCodes ${m.c.moreCodes}, marks ${m.c.marks}`);
  await shots(page, '[data-testid=inl-charts]', 'drift', h);
  await page.click('[data-testid=inl-chart-show]');
  await page.locator(field).fill('');
  await page.locator(field).press('Enter');
  await page.click('[data-testid=inl-chart-show]');
  m = await waitBox(page, (c) => c.kind === 'drift' && c.moreCodes === '');
  ok(m.ok && Math.abs(+m.c.visitMeans.split('|')[0] - means[0]) < 1e-12, 'K11 Drift: an empty field goes back to the code alone on its level', m.c && `means ${m.c.visitMeans.slice(0, 60)}`);
  // Show in overview.
  await page.click('[data-testid=inl-drift-show]');
  const sw = await page.waitForFunction(() => document.querySelector('[data-testid=inl-chart-tab-sweep]')?.getAttribute('aria-selected') === 'true', null, { timeout: 5000 }).then(() => true).catch(() => false);
  ok(sw, 'K11 Drift: Show in overview opens the Sweep at the visit');
  await chartTab(page, 'drift');
  // BL266: the pair's Drift is P − N per paired visit; Show ▾ goes back to P's visits.
  const acc = page.locator('[data-testid=inl-pair-accept]');
  if (await acc.count()) {
    await acc.click();
    await h.waitSummary(page, { pair: true });
  }
  const pid = await sourceId(page, 'pair');
  if (!pid) console.log('NOTE K11: no pair source: BL266 not checked');
  else {
    await chartTab(page, 'drift');
    await pickChoice(page, 'inl-chart-source', pid);
    let q = await waitBox(page, (c) => c.kind === 'drift' && c.source === 'pair' && c.driftDiff === 'true' && +c.visits > 0, 10000);
    const lvl = q.c ? Math.abs(+q.c.visitMeans.split('|')[0]) : NaN;
    ok(q.ok && /P − N|−/.test(q.c.note), 'K11 Drift of the pair: P − N per paired visit, the note says so', q.c && `diff ${q.c.driftDiff}, visits ${q.c.visits}, first ${lvl}; "${q.c.note.slice(0, 120)}"`);
    await chartShow(page, 'drift-diff', false);
    const q2 = await waitBox(page, (c) => c.kind === 'drift' && c.driftDiff === 'false' && +c.visits > 0);
    ok(q2.ok && Math.abs(+q2.c.visitMeans.split('|')[0]) !== lvl, 'K11 Drift of the pair: Show ▾ off shows P’s own visits', q2.c && `first ${q2.c.visitMeans.split('|')[0]}`);
    await chartShow(page, 'drift-diff', true);
    q = await waitBox(page, (c) => c.kind === 'drift' && c.driftDiff === 'true');
    ok(q.ok, 'K11 Drift of the pair: and on again P − N');
    await shots(page, '[data-testid=inl-charts]', 'drift-pair', h);
  }
  ok(w.o.rec.errors.length === 0, `K11 drift ${w.what}: no page error`, w.o.rec.errors.slice(0, 3).join(' '));
  await w.o.context.close();
}
