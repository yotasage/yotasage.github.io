// N6 (BL222): the Bode gain and phase margins on the page. Area "bode" (and "bodenb", the same in Norwegian): the
// third-order loop of fixtures/bode.mjs (an ngspice ASCII .raw made here) opens in Bode lanes; the dock's Measurements
// tab has the Margins button; turned on, the tiles read "Gain margin 12.3 dB at 1.25 kHz" style lines within 0.1 dB
// and 0.5° of the analytic margins, the chips on the plot say the same, two vertical cursors GM and PM sit at the
// phase and gain crossovers (in the saved state, at the tiles' frequencies, within 0.5 % of the analytic ones, inside
// the X range in view), and turned off the chips and both cursors go.
import { BODE_LOOPS, bodeAnalytic, bodeRawText } from './fixtures/bode.mjs';
import { expect, section } from './lib.mjs';
import { closeArea, openArea, openFiles, readState, waitFor, whenIdle } from './ui-lib.mjs';

const NAME = 'gen-bode-3rd';

async function openMeasurements(page) {
  if (await page.locator('[data-testid=plotter-tab-measurements]').isVisible().catch(() => false)) await page.click('[data-testid=plotter-tab-measurements]');
  else await page.click('[data-testid=plotter-status-tab-measurements]');
  await page.waitForSelector('[data-testid=plotter-bode-toggle]', { timeout: 8000 });
}

const tileOf = (page, k) =>
  page.locator(`[data-testid=plotter-bode-${k}]`).evaluate((e) => ({ text: e.innerText.replace(/\s+/g, ' ').trim(), f: Number(e.dataset.f), margin: Number(e.dataset.margin) })).catch(() => null);

/** "12.3 dB at 1.25 kHz" → [12.3, 1250]. */
function parseLine(text, unit, at) {
  const m = new RegExp(`(-?[\\d.]+) ?${unit} ${at} ([\\d.]+) (k|M)?Hz`).exec(text);
  return m ? [Number(m[1]), Number(m[2]) * (m[3] === 'k' ? 1e3 : m[3] === 'M' ? 1e6 : 1)] : null;
}

async function flow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'bodenb' : 'bode';
  const want = bodeAnalytic(BODE_LOOPS[NAME]);
  const { context, page } = await openArea(browser, base, area, {
    start: 'keep',
    prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null,
  });
  try {
    const r = await openFiles(page, [{ name: `${NAME}.raw`, mimeType: 'application/octet-stream', buffer: Buffer.from(bodeRawText(NAME)) }], 30000);
    if (!r.done?.ok) throw new Error(`the loop did not open: ${JSON.stringify(r.done)}`);
    const st0 = (await waitFor(page, async () => { const x = await readState(page); return x?.traces?.some((t) => t.unit === 'deg') ? x : null; }, 8000, 200)) || (await readState(page));
    const lanes = [...new Set(st0.traces.filter((t) => t.visible).map((t) => `${t.unit}@${t.subplot}`))].sort().join(' ');
    expect(`${area}: the loop opens in Bode lanes with log X`, [lanes === 'dB@0 deg@1' ? '' : `lanes ${lanes}`, st0.figure.xScale === 'log' ? '' : 'X not log', st0.figure.subplotMode === 'stacked' ? '' : `mode ${st0.figure.subplotMode}`], lanes);

    await openMeasurements(page);
    const toggle = page.locator('[data-testid=plotter-bode-toggle]');
    const toggleText = (await toggle.innerText()).trim();
    await toggle.click();
    const tiles = await waitFor(page, async () => {
      await whenIdle(page);
      const g = await tileOf(page, 'gm');
      const p = await tileOf(page, 'pm');
      return g && p && Number.isFinite(g.f) && g.f > 0 && Number.isFinite(p.f) && p.f > 0 ? { g, p } : null;
    }, 10000, 100);
    if (!tiles) throw new Error('the margin tiles did not fill');
    const at = nb ? 'ved' : 'at';
    const gl = parseLine(tiles.g.text, 'dB', at);
    const pl = parseLine(tiles.p.text, '°', at);
    const labels = nb ? ['Forsterkningsmargin', 'Fasemargin', 'Marginer'] : ['Gain margin', 'Phase margin', 'Margins'];
    const p = [
      toggleText === labels[2] ? '' : `button "${toggleText}"`,
      tiles.g.text.startsWith(labels[0]) ? '' : `GM tile "${tiles.g.text}"`,
      tiles.p.text.startsWith(labels[1]) ? '' : `PM tile "${tiles.p.text}"`,
      gl && Math.abs(gl[0] - want.gm) <= 0.1 + 0.05 ? '' : `GM line "${tiles.g.text}" vs ${want.gm.toFixed(2)} dB`,
      pl && Math.abs(pl[0] - want.pm) <= 0.5 + 0.05 ? '' : `PM line "${tiles.p.text}" vs ${want.pm.toFixed(2)}°`,
      Math.abs(tiles.g.margin - want.gm) <= 0.1 ? '' : `GM ${tiles.g.margin} vs ${want.gm}`,
      Math.abs(tiles.p.margin - want.pm) <= 0.5 ? '' : `PM ${tiles.p.margin} vs ${want.pm}`,
      gl && Math.abs(gl[1] / want.f180 - 1) <= 0.005 ? '' : `GM frequency "${tiles.g.text}" vs ${want.f180.toFixed(1)} Hz`,
      pl && Math.abs(pl[1] / want.fc - 1) <= 0.005 ? '' : `PM frequency "${tiles.p.text}" vs ${want.fc.toFixed(1)} Hz`,
    ];
    expect(`${area}: Margins shows the gain and phase margins within 0.1 dB and 0.5° of the analytic values`, p, `${tiles.g.text} | ${tiles.p.text} (analytic ${want.gm.toFixed(2)} dB at ${want.f180.toFixed(1)} Hz, ${want.pm.toFixed(2)}° at ${want.fc.toFixed(1)} Hz)`);

    // The chips on the plot and the two cursors.
    const chips = await waitFor(page, async () => {
      const t = await page.locator('[data-testid=plotter-meas-chips][data-bode=true]').innerText().catch(() => '');
      return t && !t.includes('…') ? t.replace(/\s+/g, ' ').trim() : null;
    }, 6000, 100);
    const st = await waitFor(page, async () => { const x = await readState(page); return x?.cursors?.extraCursors?.some((c) => c.id === 'bode-pm') ? x : null; }, 8000, 200);
    const cur = Object.fromEntries((st?.cursors?.extraCursors ?? []).map((c) => [c.id, c]));
    const dom = await page.evaluate(() => window.__plotter?.domains() ?? null);
    const inView = (x) => !!dom && x >= dom.x[0] && x <= dom.x[1];
    const c = [
      chips && chips.includes(tiles.g.text.slice(labels[0].length).trim()) && chips.includes(tiles.p.text.slice(labels[1].length).trim()) ? '' : `chips "${chips}"`,
      st?.cursors?.bodeMargins === true ? '' : 'bodeMargins not saved',
      cur['bode-gm']?.orientation === 'v' && cur['bode-gm'].label === 'GM' && cur['bode-gm'].value === tiles.g.f ? '' : `GM cursor ${JSON.stringify(cur['bode-gm'])}, tile at ${tiles.g.f}`,
      cur['bode-pm']?.orientation === 'v' && cur['bode-pm'].label === 'PM' && cur['bode-pm'].value === tiles.p.f ? '' : `PM cursor ${JSON.stringify(cur['bode-pm'])}, tile at ${tiles.p.f}`,
      cur['bode-gm'] && Math.abs(cur['bode-gm'].value / want.f180 - 1) <= 0.005 ? '' : 'GM cursor not at the phase crossover',
      cur['bode-pm'] && Math.abs(cur['bode-pm'].value / want.fc - 1) <= 0.005 ? '' : 'PM cursor not at the gain crossover',
      cur['bode-gm'] && cur['bode-pm'] && inView(cur['bode-gm'].value) && inView(cur['bode-pm'].value) ? '' : `cursors outside the view ${JSON.stringify(dom?.x)}`,
    ];
    expect(`${area}: the chips give the margins and the GM and PM cursors sit at the crossover frequencies`, c, `${chips} · GM at ${cur['bode-gm']?.value?.toFixed(2)} Hz, PM at ${cur['bode-pm']?.value?.toFixed(2)} Hz`);

    // Off again: no margin chips, no cursors.
    await toggle.click();
    const off = await waitFor(page, async () => { const x = await readState(page); return x && !x.cursors?.bodeMargins && !(x.cursors?.extraCursors ?? []).some((k) => k.id.startsWith('bode-')) ? x : null; }, 8000, 200);
    const chipsOff = await page.locator('[data-testid=plotter-meas-chips][data-bode=true]').count();
    expect(`${area}: turned off, the margin chips and both cursors go`, [off ? '' : 'cursors or the flag stayed', chipsOff === 0 ? '' : 'margin chips stayed'], '');
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runBode(browser, base) {
  section('bode');
  await flow(browser, base, 'en');
}

export async function runBodeNb(browser, base) {
  section('bode nb');
  await flow(browser, base, 'nb');
}
