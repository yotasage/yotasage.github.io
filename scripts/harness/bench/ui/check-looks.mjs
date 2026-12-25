// Instrument control, the page in a browser: the checks of step U3 (l1-l8), the card looks Standard and Screen
// (the third look, Front panel, was taken out in step U5: l6 checks that it is gone and that settings that still
// say it show the Screen look). Called by check.mjs last, on a page with four connected instruments in English and
// the light theme; leaves the page so (the default look, Screen since the redesign; nothing logging). What they check is in README.md.

import { sleep, until } from './cdp.mjs';
import { choose, closeSettings, openSettings } from './check-view.mjs';
import { button, OVERFLOW, PANELS, SESSION, THEME_GROUP } from './dom.mjs';

const LOOKS = ['standard', 'screen'];
const NAME = { standard: 'Standard', screen: 'Screen' };
const SETTINGS = `document.querySelector('[data-testid="bench-settings"]')`;
const SWITCH = `document.querySelector('[data-act="look-tool"]')`;

const READ = `${PANELS}.map((p) => {
  const f = p.querySelector('[data-face="front"]');
  const e = (n) => f.querySelector('[data-live="' + n + '"]');
  const g = (n) => { const x = e(n); return x === null ? null : x.textContent; };
  const s = f.querySelector('[data-testid="bench-screen"]');
  const v = e('value') || e('u1');
  return { look: p.dataset.look, stale: p.hasAttribute('data-stale'), status: p.dataset.status, value: g('value'), unit: g('unit'), u1: g('u1'), i1: g('i1'), u2: g('u2'), i2: g('i2'),
    w1: g('w1'), w2: g('w2'), age: g('age'), screen: s !== null, bezel: f.querySelector('[data-testid="bench-bezel"]') !== null, text: s !== null ? s.innerText : f.innerText,
    link: s !== null ? s.dataset.link : '', wide: s !== null ? s.scrollWidth - s.clientWidth : 0, colour: getComputedStyle(v).color, weight: getComputedStyle(v).fontWeight,
    box: e('value') !== null ? Math.round(e('value').getBoundingClientRect().width * 10) / 10 : 0 };
})`;

/** Contrast of every piece of text that is read on the screens (not the annunciators that are off, which are
 * hidden from a screen reader too) against the screen's surface. */
const CONTRAST = `(() => {
  const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\\(.*, 0\\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
  let min = 99, minRead = 99, n = 0, worst = '', surface = 0;
  for (const s of document.querySelectorAll('[data-testid="bench-screen"]')) {
    surface = Math.max(surface, lum(getComputedStyle(s).backgroundColor));
    const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const e = t.parentElement;
      if (t.textContent.trim() === '' || e.closest('li:not([data-lit])') !== null) continue;
      if (getComputedStyle(e).position === 'absolute') continue;
      const a = lum(getComputedStyle(e).color), b = lum(bgOf(e));
      const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      n++;
      if (r < min) { min = r; worst = t.textContent.trim(); }
      if (e.hasAttribute('data-live') && e.dataset.live !== 'age' && r < minRead) minRead = r;
    }
  }
  return { min, minRead, n, worst, surface, page: lum(getComputedStyle(document.body).backgroundColor) };
})()`;

/** What is left of the Front panel look on the page (nothing may be): a drawn front, a card that says the look,
 * an option or a button that offers it, its name in any text, and anything to focus or press inside a screen.
 * The look's spoken line was a `data-said=""` (empty) in its bezel; every other `data-said` on the page names what a
 * note says (the log plan's "mode" and "changes" since step L2, a refusal, "made"…), so only the empty one counts. */
const GONE = `(() => {
  const focusable = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable], [role="button"]';
  const options = [...document.querySelectorAll('option')].filter((o) => o.value === 'panel' || /front ?panel/i.test(o.textContent)).length;
  const buttons = [...document.querySelectorAll('[data-look="panel"]')].length;
  return { drawn: document.querySelectorAll('[data-testid="bench-bezel"], [data-drawing], [data-said=""]').length, options, buttons,
    named: /front panel look|frontpanel/i.test(document.querySelector('main, body').innerText) ? 1 : 0,
    inScreens: [...document.querySelectorAll('[data-testid="bench-screen"]')].reduce((a, e) => a + e.querySelectorAll(focusable).length, 0),
    offered: [...document.querySelectorAll('[data-act="look-tool"] button')].map((b) => b.textContent.trim()).join('/'),
    selects: [...document.querySelectorAll('[data-set^="look-"] select, [data-own="look"] select')].map((x) => [...x.options].map((o) => o.value).join('/')) };
})()`;

/** A value's form without its digits: the sign's place and the whole part as one mark, then the decimals and the unit. */
const shape = (text) => (text === null ? 'null' : text.replace(/^[-\u00a0]?\d+/, '#').replace(/\d/g, '9'));
const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };

async function setLook(page, look) {
  await page.click(`${SWITCH}.querySelector('[data-look="${look}"]')`);
  await until(`every card in the ${look} look`, 3000, () => page.eval(`${PANELS}.every((p) => p.dataset.look === '${look}')`));
  await sleep(350);
}

async function metrics(page) {
  const m = await page.send('Performance.getMetrics', {});
  const o = {};
  for (const x of m.metrics) o[x.name] = x.value;
  return o;
}

export async function lookChecks(page, { check, boot }) {
  const read = () => page.eval(READ);
  await page.size(1280, 900);
  if (await page.eval(`${PANELS}.some((p) => p.dataset.logging !== undefined)`)) await page.click(button(SESSION, 'Stop all'));
  await until('nothing logging, four connected', 8000, () => page.eval(`${PANELS}.length === 4 && ${PANELS}.every((p) => p.dataset.logging === undefined && p.dataset.status === 'connected')`));
  await page.click(button(SESSION, 'Start all'));
  await until('four logging', 6000, () => page.eval(`${PANELS}.every((p) => p.dataset.logging !== undefined)`));
  await sleep(2500);
  await page.send('Performance.enable', {});

  // ---- l1, l2, l4, l8: each look in turn, four instruments logging ------------------------------------------------
  const seen = {};
  const widths = {};
  const perf = {};
  const jitter = {};
  for (const look of LOOKS) {
    await setLook(page, look);
    seen[look] = await read();
    // The reading's box over 2 s of changing values.
    const boxes = new Set();
    for (let i = 0; i < 8; i++) { for (const p of (await read()).slice(0, 2)) boxes.add(p.box); await sleep(250); }
    jitter[look] = boxes.size;
    const m0 = await metrics(page);
    const t0 = Date.now();
    await sleep(10000);
    const m1 = await metrics(page);
    const s = (Date.now() - t0) / 1000;
    perf[look] = { cpu: (100 * (m1.ScriptDuration - m0.ScriptDuration + m1.LayoutDuration - m0.LayoutDuration + m1.RecalcStyleDuration - m0.RecalcStyleDuration)) / s,
      layouts: (m1.LayoutCount - m0.LayoutCount) / s, styles: (m1.RecalcStyleCount - m0.RecalcStyleCount) / s };
    const o1 = await page.eval(OVERFLOW);
    await page.size(390, 844, true);
    await sleep(500);
    const o2 = await page.eval(OVERFLOW);
    const wide = (await read()).map((p) => p.wide);
    await page.size(1280, 900);
    await sleep(300);
    widths[look] = { o1, o2, wide };
  }
  const std = seen.standard;
  const faces = LOOKS.every((l) => seen[l].length === 4 && seen[l].every((p) => p.look === l && p.screen === (l !== 'standard') && !p.bezel));
  const same = (a, b) => ['value', 'unit', 'u1', 'i1', 'u2', 'i2'].every((k) => shape(a[k]) === shape(b[k]));
  const power = (p) => { const v = parseFloat(p.u1); const i = parseFloat(p.i1) * (/mA/.test(p.i1) ? 1e-3 : 1); const w = parseFloat(p.w1) * (/mW/.test(p.w1) ? 1e-3 : 1); return { want: v * i, got: w }; };
  const pw = power(seen.screen[2]);
  const siOk = LOOKS.every((l) => seen[l].every((p, i) => same(p, std[i]))) && /\d\.\d{6}$/.test(std[0].value) && std[0].unit === 'V' && std[2].u1 === '6.000 V' && /^\d+\.\d mA$/.test(std[2].i1)
    && seen.screen[2].u1 === '6.000 V';
  const powerOk = /^\d+(\.\d+)? mW$/.test(seen.screen[2].w1) && Math.abs(pw.want - pw.got) < 2e-4 && std[2].w1 === null && seen.screen[3].w1 === '' && seen.screen[3].w2 === '';

  // The same in base units.
  await openSettings(page);
  await choose(page, `${SETTINGS}.querySelector('[data-set="units-tool"] select')`, 'base');
  const base = {};
  for (const look of LOOKS) { await setLook(page, look); await sleep(1300); base[look] = await read(); }
  await openSettings(page); // the look's switch is in the Instruments view, which the presses above went to
  await choose(page, `${SETTINGS}.querySelector('[data-set="units-tool"] select')`, 'si');
  await closeSettings(page);
  const baseOk = LOOKS.every((l) => base[l].every((p, i) => same(p, base.standard[i]))) && /^0\.0\d{3} A$/.test(base.standard[2].i1) && base.screen[2].i1 === base.standard[2].i1 && /^0\.0\d{3} W$/.test(base.screen[2].w1);
  check('l1 each look shows the four instruments with the Standard look\'s values', faces && siOk && powerOk && baseOk,
    `Standard / Screen: meter 1 "${std[0].value.trim()} ${std[0].unit}" / "${seen.screen[0].value.trim()} ${seen.screen[0].unit}" (same places and unit); supply 1 "${std[2].u1} · ${std[2].i1}" / "${seen.screen[2].u1} · ${seen.screen[2].i1}", power ${seen.screen[2].w1} (V·I = ${(pw.want * 1000).toFixed(1)} mW; none in Standard); in base units "${base.standard[2].i1}" / "${base.screen[2].i1}", power ${base.screen[2].w1}; a screen in 0 / 4 cards`);

  const zero = /(^|[^\d.])-?0(\.0+)?\s?[mµ]?[VAW]($|[^A-Za-z])/;
  const offOk = LOOKS.every((l) => { const p = seen[l][3]; return p.u1 === 'off' && p.u2 === 'off' && p.i1 === '' && p.i2 === '' && !zero.test(p.text) && seen[l][2].u2 === 'off' && !zero.test(seen[l][2].text); });
  check('l2 a channel that is off never shows 0 V', offOk,
    `supply 2 (master off) in the two looks: ${LOOKS.map((l) => `"${seen[l][3].u1}" and "${seen[l][3].u2}"`).join(', ')}, no current and no power beside them; supply 1's channel 2 "${seen.screen[2].u2}"; no "0 V", "0.000 V", "0 A" or "0 W" anywhere on those cards' faces`);

  const wOk = LOOKS.every((l) => widths[l].o1.scroll <= widths[l].o1.inner && widths[l].o2.scroll <= widths[l].o2.inner && widths[l].wide.every((w) => w <= 0));
  check('l4 no sideways scroll in any look', wOk && LOOKS.every((l) => jitter[l] === 2 || jitter[l] === 1),
    `${LOOKS.map((l) => `${NAME[l]}: 1280 px scrollWidth ${widths[l].o1.scroll}, 390 px scrollWidth ${widths[l].o2.scroll}, screens wider than their box ${widths[l].wide.filter((w) => w > 0).length}`).join('; ')}; the meters' reading boxes kept their widths over 2 s in every look`);

  // ---- l5: contrast on the screen surface, both themes --------------------------------------------------------------
  const con = {};
  {
    await setLook(page, 'screen');
    for (const theme of ['dark', 'light']) {
      await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme === 'dark' ? 1 : 0}]`);
      await sleep(450);
      con[`screen ${theme}`] = await page.eval(CONTRAST);
    }
  }
  const cs = Object.values(con);
  check('l5 the screen is dark in both themes and its text has contrast', cs.every((c) => c.min >= 4.5 && c.minRead >= 4.5 && c.surface < 0.05 && c.n >= 40) && con['screen light'].page > 0.5 && con['screen dark'].page < 0.1,
    `${Object.entries(con).map(([k, c]) => `${k}: surface luminance ${c.surface.toFixed(3)}, lowest contrast of ${c.n} texts ${c.min.toFixed(1)} ("${c.worst}"), of the readings ${c.minRead.toFixed(1)}`).join('; ')} (4.5 wanted; the annunciators that are off are not text to read)`);

  check('l8 each look costs little while four instruments log', LOOKS.every((l) => perf[l].cpu < 3),
    `10 s each: ${LOOKS.map((l) => `${NAME[l]} ${perf[l].cpu.toFixed(2)} % of a core (script, layout and style), ${perf[l].layouts.toFixed(1)} layouts/s, ${perf[l].styles.toFixed(1)} style recalcs/s`).join('; ')} (under 3 % wanted)`);

  // ---- l3: a meter that is not read looks so in every look ---------------------------------------------------------
  await setLook(page, 'standard');
  await page.click(button(`${PANELS}[0]`, 'Pause reading'));
  await until('meter 1 paused and stale', 6000, () => page.eval(`${PANELS}[0].dataset.status === 'paused' && ${PANELS}[0].hasAttribute('data-stale')`));
  const stale = {};
  for (const look of LOOKS) { await setLook(page, look); await sleep(900); stale[look] = await read(); }
  const staleOk = LOOKS.every((l) => { const [a, b] = stale[l]; const dim = l === 'standard' ? lum(a.colour) !== lum(b.colour) : lum(a.colour) < lum(b.colour) * 0.6;
    return a.stale && !b.stale && /not updating/.test(a.age) && !/not updating/.test(b.age) && a.colour !== b.colour && dim && (l === 'standard' || (a.link === 'paused' && b.link === 'read' && /Paused/.test(a.text) && /Reading/.test(b.text) && !/Remote|Local/.test(a.text + b.text))); });
  check('l3 a meter that is not read looks stale in every look', staleOk,
    `meter 1 with its reading paused, beside meter 2 (Paused and Reading, never Local or Remote, D61): ${LOOKS.map((l) => `${NAME[l]}: "${stale[l][0].age}", value colour ${stale[l][0].colour} against ${stale[l][1].colour}${l === 'standard' ? '' : `, the screen says ${stale[l][0].link} against ${stale[l][1].link}`}`).join('; ')}`);
  await page.click(button(`${PANELS}[0]`, 'Resume reading'));
  await until('meter 1 read again', 6000, () => page.eval(`${PANELS}[0].dataset.status === 'connected'`));
  await page.click(button(SESSION, 'Stop all'));
  await until('nothing logging', 8000, () => page.eval(`${PANELS}.every((p) => p.dataset.logging === undefined)`));

  // ---- l7: the look at three levels, remembered ---------------------------------------------------------------------
  const looks = () => page.eval(`${PANELS}.map((p) => p.dataset.look).join()`);
  const own = `${PANELS}[1].querySelector('[data-own="look"]')`;
  await setLook(page, 'screen').catch(() => {});
  await openSettings(page);
  await choose(page, `${SETTINGS}.querySelector('[data-set="look-HMC8042"] select')`, 'standard');
  const toolNote = await page.eval(`${SETTINGS}.querySelector('[data-set="look-tool"] select').value + '/' + ${SETTINGS}.querySelector('[data-set="look-HMC8012"] select').selectedOptions[0].textContent`);
  await closeSettings(page);
  const l1 = await looks();
  await page.click(`${PANELS}[1].querySelector('[data-act="flip"]')`);
  await sleep(300);
  const offer = await page.eval(`${own}.querySelector('select').selectedOptions[0].textContent`);
  await choose(page, `${own}.querySelector('select')`, 'standard');
  const l2 = await looks();
  const clearText = await page.eval(`(document.querySelector('[data-act="look-clear"]') || { textContent: '' }).textContent`);
  const stored = await page.eval(`JSON.parse(localStorage.getItem('bench.settings'))`);
  await page.send('Page.reload', {});
  await sleep(500);
  await boot(page);
  const l3 = await looks();
  const pressed = await page.eval(`[...${SWITCH}.querySelectorAll('button')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim()).join()`);
  await page.click(`${own}.querySelector('[data-act="look-inherit"]')`);
  await sleep(300);
  const l4 = await looks();
  const offer2 = await page.eval(`${own}.querySelector('select').value + '|' + (${own}.querySelector('[data-act="look-inherit"]') === null)`);
  await page.click(`${PANELS}[1].querySelector('[data-act="flip"]')`);
  await page.click(`document.querySelector('[data-act="look-clear"]')`);
  await sleep(300);
  const l5 = await looks();
  const clearGone = await page.eval(`document.querySelector('[data-act="look-clear"]') === null`);
  await setLook(page, 'standard');
  const end = await page.eval(`JSON.parse(localStorage.getItem('bench.settings'))`);
  const scopes = Object.keys(stored.levels).filter((k) => stored.levels[k].look !== undefined);
  check('l7 the look for the tool, a model and one instrument, remembered',
    l1 === 'screen,screen,standard,standard' && l2 === 'screen,standard,standard,standard' && l3 === l2 && l4 === l1 && l5 === 'screen,screen,screen,screen' && /2/.test(clearText) && clearGone && pressed === 'Screen'
      && /^As the tool: Screen$/.test(offer) && offer2 === '|true' && toolNote === 'screen/As the tool: Screen' && stored.v === 1 && stored.tool.look === 'screen' && scopes.length === 2 && end.tool.look === 'standard'
      && Object.keys(end.levels).every((k) => end.levels[k].look === undefined),
    `the bar's switch on Screen: all four; "Look of every HMC8042" Standard: ${l1}; meter 2's own (it offered "${offer}") Standard: ${l2}; stored under one key, version ${stored.v}, at ${scopes.join(' and ')}; after a reload ${l3}, the switch on "${pressed}"; meter 2's "As HMC8012"/"As the tool" button: ${l4}; "${clearText}": ${l5}; then Standard again`);

  // ---- l6: the Front panel look is gone, and settings that still say it show the Screen look -----------------------
  // Every place a look is chosen: the bar's switch, the settings panel (open), the backs of the four cards.
  await openSettings(page);
  const gone = [await page.eval(GONE)];
  await closeSettings(page);
  const meter2 = await page.eval(`${PANELS}[1].getAttribute('aria-label').replace(' ', ':')`);
  const old = { tool: { v: 1, tool: { look: 'panel' } }, model: { v: 1, levels: { 'm:HMC8012': { look: 'panel' } } }, instrument: { v: 1, levels: { [`i:${meter2}`]: { look: 'panel' } } } };
  const shown = {};
  for (const level of Object.keys(old)) {
    await page.eval(`localStorage.setItem('bench.settings', ${JSON.stringify(JSON.stringify(old[level]))})`);
    await page.send('Page.reload', {});
    await sleep(500);
    await boot(page);
    shown[level] = await page.eval(`${PANELS}.map((p) => p.dataset.look + (p.querySelector('[data-face="front"] [data-testid="bench-screen"]') !== null ? '+' : '-')).join()`);
    gone.push(await page.eval(GONE));
  }
  // The first change writes the settings back without the old word.
  await setLook(page, 'screen');
  const rewritten = await page.eval(`localStorage.getItem('bench.settings')`);
  await page.eval(`localStorage.removeItem('bench.settings')`);
  await page.send('Page.reload', {});
  await sleep(500);
  await boot(page);
  const back = await looks();
  const left = gone.reduce((a, g) => a + g.drawn + g.options + g.buttons + g.named + g.inScreens, 0);
  check('l6 no Front panel look anywhere, and a stored one shows the Screen look',
    left === 0 && gone.every((g) => g.offered === 'Standard/Screen') && gone[0].selects.length === 7 && gone[0].selects.filter((x) => x === 'standard/screen').length === 1 && gone[0].selects.filter((x) => x === '/standard/screen').length === 6
      && shown.tool === 'screen+,screen+,screen+,screen+' && shown.model === 'screen+,screen+,screen+,screen+' && shown.instrument === 'screen+,screen+,screen+,screen+'
      && !/panel/.test(rewritten) && /"i:[^"]+":\{"look":"screen"\}/.test(rewritten) && back === 'screen,screen,screen,screen',
    `the switch offers ${gone[0].offered}; the look selects of the settings panel and of the four cards' backs offer "standard/screen" for the tool (${gone[0].selects.filter((x) => x === 'standard/screen').length}) and "/standard/screen" under it (${gone[0].selects.filter((x) => x === '/standard/screen').length}); drawn fronts, lights, Front panel options, buttons or mentions on the page, and things to focus in a screen, over four states: ${left} (${['drawn', 'options', 'buttons', 'named', 'inScreens'].map((k) => k + ' ' + gone.map((g) => g[k]).join('/')).join(', ')}); settings stored with "look":"panel" at the tool: ${shown.tool}; at HMC8012: ${shown.model}; at ${meter2}: ${shown.instrument} (+ a screen on the card, - none; a4 has any error); after the next change the stored text says ${/panel/.test(rewritten) ? 'panel still' : 'screen there'}; the key removed: ${back}`);
}
