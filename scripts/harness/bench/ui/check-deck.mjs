// Instrument control, the page in a browser: the checks of step U4 (d1-d13), the bench view (the instruments'
// whole front panels). Called by check.mjs after the looks, on a page with four connected instruments in English
// and the light theme, nothing logging; `node check.mjs --deck` runs these alone. What they check is in README.md.
// The checks of step U5 (r1-r13, the review's fixes and the knob) are in check-u5.mjs and run from here.

import { sleep, until } from './cdp.mjs';
import { idleChecks, reviewChecks } from './check-u5.mjs';
import { x4Checks } from './check-x4.mjs';
import { x5Checks } from './check-x5.mjs';
import { MESSAGE_HOOK } from './hook.mjs';
import { button, OVERFLOW, PANELS, READ_FILES, rowsOf, SESSION, THEME_GROUP } from './dom.mjs';

export const DECK = `document.querySelector('[data-testid="bench-deck"]')`;
export const FRONTS = `[...document.querySelectorAll('[data-testid="bench-front"]')]`;
const VIEW = (v) => `document.querySelector('[data-act="page-view"] [data-view="${v}"]')`;
export const DENSITY = (d) => `document.querySelector('[data-act="density"][data-density="${d}"]')`;
export const KEY = (n, id) => `${FRONTS}[${n}].querySelector('[data-key="${id}"]')`;
const TABS = `[...document.querySelectorAll('[data-testid="bench-deck"] [role="tab"]')]`;

/** Every message the page posts to a worker, by its type (a `panel` with its direction), from before the page's
 * own scripts run. Nothing else can reach an instrument: the worker holds the ports. */
const RECORD = `(() => { const sent = []; window.__posted = sent; const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) { try { sent.push(m !== null && typeof m === 'object' ? String(m.type) + (m.type === 'panel' ? ':' + m.pause : '') : typeof m); } catch {} return post.call(this, m, ...rest); }; })()`;
export const POSTED = `(window.__posted || ['no recorder']).join()`;

const live = (root) => `(() => { const o = {}; for (const e of ${root}.querySelectorAll('[data-live]')) o[e.dataset.live] = e.textContent; return o; })()`;
const READ_CARDS = `${PANELS}.map((p) => { const f = p.querySelector('[data-face="front"]'); const o = {}; for (const e of f.querySelectorAll('[data-live]')) o[e.dataset.live] = e.textContent; return o; })`;
export const READ_FRONTS = `${FRONTS}.map((p) => { const o = {}; for (const e of p.querySelectorAll('[data-testid="bench-screen"] [data-live]')) o[e.dataset.live] = e.textContent; return {
  live: o, status: p.dataset.status, kind: p.dataset.front, logging: p.dataset.logging !== undefined, stale: p.hasAttribute('data-stale'), name: p.getAttribute('aria-label'),
  soft: [...p.querySelectorAll('ol li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim()), said: p.querySelector('[data-testid="bench-front-msg"]').innerText.replace(/\\s+/g, ' ').trim(),
  saidKind: p.querySelector('[data-testid="bench-front-msg"]').dataset.said || '', link: (p.querySelector('[data-deck] [data-ann="link"]') || { textContent: '' }).textContent, h: Math.round(p.getBoundingClientRect().height * 10) / 10, text: p.innerText, lit: [...p.querySelectorAll('[data-key][data-lit]')].map((k) => k.dataset.key + ':' + k.dataset.lit).join(),
  statsNote: (p.querySelector('[data-testid="bench-front-stats"] p') || { innerText: '' }).innerText,
  plate: [...p.querySelectorAll('[data-deck] p')].filter((e) => getComputedStyle(e).position === 'absolute' && getComputedStyle(e).clipPath === 'none').map((e) => e.innerText.trim()).join(), off: p.querySelector('[data-deck]').hasAttribute('data-off'),
  x: Math.round(p.getBoundingClientRect().left), w: Math.round(p.querySelector('[data-deck]').getBoundingClientRect().width), ratio: (() => { const r = p.querySelector('[data-deck]').getBoundingClientRect(); return r.width / r.height; })() }; })`;

/** The keys of every front: what kind of element, its name, its description, whether it can be pressed. */
const KEYS = `${FRONTS}.map((p) => { const all = [...p.querySelectorAll('[data-deck] [data-key], [data-deck] [data-soft]')];
  const inFront = [...p.querySelectorAll('[data-deck] button')];
  const said = (b) => (b.getAttribute('aria-describedby') || '').split(' ').map((id) => { const e = id ? document.getElementById(id) : null; return e ? e.textContent : ''; }).join(' ');
  return { n: all.length, buttons: all.filter((b) => b.tagName === 'BUTTON' && b.type === 'button').length, named: inFront.filter((b) => (b.getAttribute('aria-label') || b.textContent).trim().length > 1).length, inFront: inFront.length,
    control: all.filter((b) => b.dataset.kind === 'control' && !b.disabled && /Control key/.test(said(b))).length, controlAll: all.filter((b) => b.dataset.kind === 'control').length,
    view: all.filter((b) => b.dataset.kind === 'view' && !b.disabled && /View key/.test(said(b))).length, viewAll: all.filter((b) => b.dataset.kind === 'view').length,
    local: all.filter((b) => b.dataset.kind === 'local').map((b) => b.dataset.key + (!b.disabled && b.getAttribute('aria-disabled') === 'true' && /Works at the instrument only/.test(b.getAttribute('aria-label')) ? '' : '!')).join(),
    output: all.filter((b) => b.hasAttribute('data-output')).map((b) => b.dataset.key).join(), other: [...p.querySelectorAll('[data-deck] a, [data-deck] input, [data-deck] [tabindex]:not(button)')].length, stops: inFront.filter((b) => b.tabIndex >= 0 && !b.disabled).length,
    drawings: [...p.querySelectorAll('[data-deck] svg')].filter((s) => s.getAttribute('aria-hidden') !== 'true').length, names: all.map((b) => b.getAttribute('aria-label')).join(' | ') }; })`;

/** Contrast of the texts of the fronts (key legends, soft-key labels, the name, the display, the plate), of the
 * message strips, the bar and the tabs, each against what is drawn behind it (colours with alpha laid over their
 * parents'). Colours come as `rgb()` or, from `color-mix`, as `color(srgb …)`. */
const CONTRAST = `(() => {
  const parse = (c) => { const m = c.match(/-?[\\d.]+(e-?\\d+)?/g).map(Number); const k = /^color\\(/.test(c) ? 255 : 1; return [m[0] * k, m[1] * k, m[2] * k, m.length > 3 ? m[3] : 1]; };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const bgOf = (e) => { const chain = []; for (; e; e = e.parentElement) chain.push(parse(getComputedStyle(e).backgroundColor)); let c = [255, 255, 255, 1]; for (let i = chain.length - 1; i >= 0; i--) if (chain[i][3] > 0) c = over(chain[i], c); return c; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const out = { keys: { min: 99, n: 0, worst: '' }, said: { min: 99, n: 0, worst: '' }, screen: { min: 99, n: 0, worst: '' }, bar: { min: 99, n: 0, worst: '' } };
  const scan = (root, into, skip) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) { const e = t.parentElement; if (t.textContent.trim() === '' || (skip && e.closest(skip) !== null)) continue;
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || e.closest('[hidden]') !== null || (cs.position === 'absolute' && cs.clipPath !== 'none')) continue;
      const a = lum(over(parse(cs.color), bgOf(e))), b = lum(bgOf(e)); const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); into.n++; if (r < into.min) { into.min = r; into.worst = t.textContent.trim().slice(0, 24); } } };
  for (const f of document.querySelectorAll('[data-testid="bench-front"]')) {
    const d = f.querySelector('[data-deck]');
    for (const b of d.querySelectorAll('button')) scan(b, out.keys, 'i');
    for (const p of d.querySelectorAll('p[aria-hidden="true"]')) scan(p, out.keys, null);
    for (const p of d.querySelectorAll('div > span[aria-hidden="true"]')) scan(p, out.keys, null);
    scan(d.querySelector('[data-testid="bench-screen"]'), out.screen, 'li:not([data-lit])');
    for (const e of d.querySelectorAll('ol, [data-testid="bench-front-stats"]')) scan(e, out.screen, null);
    for (const e of [...d.querySelectorAll('p')].filter((p) => getComputedStyle(p).position === 'absolute' && getComputedStyle(p).clipPath === 'none')) scan(e, out.screen, null);
    scan(f.querySelector('[data-testid="bench-front-msg"]'), out.said, null);
    scan(f.querySelector('header'), out.bar, null);
  }
  const deck = document.querySelector('[data-testid="bench-deck"]');
  scan(document.querySelector('[data-testid="bench-connect"]'), out.bar, null);
  scan(document.querySelector('[data-testid="bench-alloff-msg"]'), out.said, null);
  for (const t of deck.querySelectorAll('[role="tab"]')) scan(t, out.bar, null);
  return { ...out, page: lum(bgOf(document.body)), display: Math.max(...[...document.querySelectorAll('[data-deck] ol')].map((o) => lum(bgOf(o)))) };
})()`;

export const TARGETS = `(() => { const small = []; let n = 0;
  for (const b of document.querySelectorAll('[data-testid="bench-deck"] button:not(:disabled), [data-testid="bench-connect"] [data-act="density"], [data-testid="bench-connect"] [data-act="density-auto"], [data-testid="bench-connect"] [data-act="deck-legend"], [data-testid="bench-connect"] [data-act="all-off"]')) { const r = b.getBoundingClientRect(); if (r.width === 0) continue; n++;
    if (Math.min(r.width, r.height) < 43.5 && !b.matches('[data-pin], [data-act="msg-clear"], [data-act="msg-more"], [data-act="skip-fronts"]') && b.closest('[data-testid="bench-alloff-msg"]') === null) small.push((b.dataset.key || b.dataset.act || b.textContent.trim().slice(0, 14)) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
  return { n, small }; })()`;

const shape = (text) => (text === null || text === undefined ? 'none' : text.replace(/^[- ]?\d+/, '#').replace(/\d/g, '9'));

async function metrics(page) {
  const m = await page.send('Performance.getMetrics', {});
  const o = {};
  for (const x of m.metrics) o[x.name] = x.value;
  return o;
}

export async function deckChecks(page, { check, boot, shots, downloads }) {
  const fronts = () => page.eval(READ_FRONTS);
  const posted = () => page.eval(POSTED);
  const press = async (n, id) => { await page.click(KEY(n, id)); await sleep(120); };
  const setDensity = async (d) => { await page.click(DENSITY(d)); await until(`density ${d}`, 3000, () => page.eval(`${DECK}.dataset.density === '${d}'`)); await sleep(300); };
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };

  await page.size(1280, 900);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: MESSAGE_HOOK });
  await page.eval(`localStorage.removeItem('bench.settings')`);
  await page.send('Page.reload', {});
  await boot(page);

  // ---- d1: cards by default; the bench shows the same four with the cards' values --------------------------------
  const before = await page.eval(`({ cards: ${PANELS}.length, deck: ${DECK} !== null, pressed: ${VIEW('cards')}.getAttribute('aria-pressed') + '/' + ${VIEW('bench')}.getAttribute('aria-pressed') })`);
  await idleChecks(page, { check });
  await page.click(button(SESSION, 'Start all'));
  await until('four cards logging', 6000, () => page.eval(`${PANELS}.every((p) => p.dataset.logging !== undefined)`));
  await sleep(2500);
  const cards = await page.eval(READ_CARDS);
  await page.click(VIEW('bench'));
  await until('four fronts', 4000, () => page.eval(`${FRONTS}.length === 4`));
  await sleep(1500);
  const f1 = await fronts();
  const same = (a, b) => ['value', 'unit', 'u1', 'i1', 'u2', 'i2'].every((k) => shape(a[k]) === shape(b[k]));
  const after = await page.eval(`({ cards: ${PANELS}.length, look: document.querySelector('[data-act="look-tool"]') !== null, session: ${SESSION} !== null, files: document.querySelector('[data-testid="bench-files"]') !== null, density: ${DECK}.dataset.density })`);
  check('d1 the bench view shows the four instruments with the cards\' values', before.cards === 4 && !before.deck && before.pressed === 'true/false' && after.cards === 0 && !after.look && after.session && after.files
    && f1.length === 4 && f1.every((f, i) => same(f.live, cards[i]) && f.logging && f.status === 'connected') && f1[2].live.u1 === '6.000 V' && cards[2].u1 === '6.000 V' && /^\d+\.\d mA$/.test(f1[2].live.i1) && f1[3].live.u1 === 'off'
    && f1.map((f) => f.kind).join() === 'meter,meter,supply,supply' && after.density === 'one',
    `cards by default (${before.cards} cards, View: Cards pressed); Bench: ${f1.length} fronts and ${after.cards} cards, the session bar and the files list still there; meter 1 card "${(cards[0].value ?? '').trim()} ${cards[0].unit}" / front "${(f1[0].live.value ?? '').trim()} ${f1[0].live.unit}" (same places and unit), supply 1 "${cards[2].u1} · ${cards[2].i1}" / "${f1[2].live.u1} · ${f1[2].live.i1}", supply 2 "${f1[3].live.u1}"; at 1280 px the density is "${after.density}"`);
  check('d1b a front keeps the half-rack proportions', f1.every((f) => Math.abs(f.ratio - 222 / 88) < 0.03) && new Set(f1.map((f) => f.x)).size === 1,
    `width / height of the four fronts: ${f1.map((f) => f.ratio.toFixed(3)).join(', ')} (222 / 88 = ${(222 / 88).toFixed(3)}); ${f1[0].w} px wide, one in a row`);
  await shot('deck-two-light');

  // ---- d2: every key is a button with a name and its kind --------------------------------------------------------
  const keys = await page.eval(KEYS);
  const k0 = keys[0];
  const k2 = keys[2];
  check('d2 every key is a button with an accessible name and its kind', keys.every((k) => k.n === 28 && k.buttons === 28 && k.named === k.inFront && k.control === k.controlAll && k.view === k.viewAll && !/!/.test(k.local) && k.other === 0 && k.drawings === 0 && k.stops === 1)
    && k0.local === 'standby,setup,shift,up,down' && k2.local === 'standby,setup,shift' && k0.output === '' && k2.output === 'out1,out2,master' && /DC V/.test(k0.names) && /MASTER ON\/OFF/.test(k2.names) && /Soft key 1: Auto Range/.test(k0.names),
    `per front ${keys.map((k) => `${k.buttons} of ${k.n} keys are buttons, ${k.named} of ${k.inFront} buttons named, ${k.control} control and ${k.view} view keys described as such`).join('; ')}; local keys (aria-disabled, pressable for their explanation, said to work at the instrument only): meter ${k0.local}; supply ${k2.local}; output keys: ${k2.output}; no other focusable element, no drawing that is read out, and one tab stop per front (${keys.map((k) => k.stops).join(', ')})`);

  // ---- d3: control keys say read-only, and nothing is posted to the worker --------------------------------------
  const sent0 = await posted();
  let pressed = 0;
  let refused = 0;
  const saidKinds = new Set();
  const pressControls = async (n) => {
    const ids = await page.eval(`[...${FRONTS}[${n}].querySelectorAll('[data-deck] button[data-kind="control"]:not(:disabled)')].map((b) => b.dataset.key)`);
    for (const id of ids) {
      await page.click(KEY(n, id));
      await sleep(60);
      const s = await page.eval(`(() => { const m = ${FRONTS}[${n}].querySelector('[data-testid="bench-front-msg"]'); return { text: m.innerText, kind: m.dataset.said || '' }; })()`);
      pressed++;
      if (/Not sent \(read-only\)\./.test(s.text) && (s.kind === 'control' || s.kind === 'output')) refused++;
      saidKinds.add(s.kind);
    }
    return ids;
  };
  const byFront = [];
  for (let n = 0; n < 4; n++) {
    const a = await pressControls(n);
    await press(n, 'page');
    const b = await pressControls(n);
    let c = [];
    if (n < 2) { await press(n, 'meas'); c = await pressControls(n); await press(n, 'back'); }
    await press(n, 'page');
    byFront.push(new Set([...a, ...b, ...c]).size);
  }
  const masterSaid = await (async () => { await press(2, 'master'); return (await fronts())[2]; })();
  await shot('deck-control-pressed');
  await page.click(`document.querySelector('[data-act="all-off"]')`);
  await sleep(150);
  const allOff = await page.eval(`({ text: document.querySelector('[data-testid="bench-alloff-msg"]').innerText, aria: document.querySelector('[data-act="all-off"]').getAttribute('aria-disabled') })`);
  const sent1 = await posted();
  const f3 = await fronts();
  check('d3 a control key answers "read-only" in place and nothing reaches the instruments', pressed >= 120 && refused === pressed && sent1 === sent0 && byFront.join() === '25,25,20,20' && masterSaid.saidKind === 'output' && /^Output key ?MASTER ON\/OFF: puts every armed channel/.test(masterSaid.said)
    && /It does nothing yet: the tool is read-only, and nothing is sent/.test(allOff.text) && allOff.aria === 'true' && f3[2].lit === f1[2].lit && f3[3].live.u1 === 'off' && !/undefined|bench\./.test(masterSaid.said),
    `${pressed} presses of control keys on the four fronts (${byFront.join(', ')} different keys: block, menu, arrows, knob and the soft keys of both pages and of MEAS), ${refused} answered in the strip under the front; MASTER: "${masterSaid.said.slice(0, 150)}…"; "All outputs off": "${allOff.text.slice(0, 90)}…"; messages posted to the worker before "${sent0}" and after "${sent1}" (the same); the supply's lights unchanged (${f3[2].lit})`);

  // ---- d4: view keys change the page only -------------------------------------------------------------------------
  const sentV0 = await posted();
  const softA = (await fronts())[0].soft;
  await press(0, 'page');
  const pageF = (await fronts())[0];
  await press(0, 'page');
  await press(0, 'meas');
  const measF = (await fronts())[0];
  await press(0, 'stats');
  await sleep(1600);
  const st1 = await page.eval(live(`${FRONTS}[0].querySelector('[data-testid="bench-front-stats"]')`));
  const statsF = (await fronts())[0];
  await sleep(1200);
  const st2 = await page.eval(live(`${FRONTS}[0].querySelector('[data-testid="bench-front-stats"]')`));
  await shot('deck-stats');
  await press(0, 'stats.reset');
  const st3 = await page.eval(live(`${FRONTS}[0].querySelector('[data-testid="bench-front-stats"]')`));
  await press(0, 'stats');
  const statsGone = await page.eval(`${FRONTS}[0].querySelector('[data-testid="bench-front-stats"]') === null`);
  await press(0, 'back');
  const backF = (await fronts())[0];
  await press(0, 'help');
  const helpOn = (await fronts())[0];
  await press(0, 'dcv');
  const helpKey = (await fronts())[0];
  await press(0, 'help');
  const helpOff = (await fronts())[0];
  await press(2, 'ch2');
  const ch2 = (await fronts())[2];
  await press(2, 'ch1');
  const num = (t) => parseFloat(String(t).replace(/\s/g, ''));
  const statsOk = Number(st1['s:n']) >= 4 && Number(st2['s:n']) > Number(st1['s:n']) && num(st2['s:min']) <= num(st2['s:mean']) && num(st2['s:mean']) <= num(st2['s:max']) && / V$/.test(st2['s:max']) && Number(st3['s:n']) <= 2
    && Math.abs(num(st2['s:pk']) - (num(st2['s:max']) - num(st2['s:min']))) < 2e-6 && /Stats · of the readings shown here/.test(statsF.statsNote);
  check('d4 view keys change what the page shows, and only that', softA.join('|') === 'Auto Range off|Range Up|Range Down|2nd Function|PAGE 1|2' && pageF.soft.join('|') === 'ADC Rate Slow|Auto Zero|Input Imp.|Pause Read|PAGE 2|2' && /^View key ?PAGE 1\|2: soft keys, page 2 of 2\./.test(pageF.said)
    && measF.soft[0] === 'Stats off' && /meas:on/.test(measF.lit) && statsF.soft.slice(0, 2).join('|') === 'Stats on|Reset' && /^View key ?Stats: on\. .*not the instrument’s own statistics/.test(statsF.said) && statsOk && statsGone && backF.soft[0] === 'Auto Range off'
    && /help:on/.test(helpOn.lit) && /^HELP ?Control key ?DC V: measures DC voltage\. Control key: would change the instrument/.test(helpKey.said) && /^HELP ?Help is on: press any key/.test(helpOn.said) && !/help:on/.test(helpOff.lit)
    && /^CH2 /.test(ch2.soft[0].replace('Voltage ', '')) && /refer to channel 2\. On the instrument itself CH1 is still selected/.test(ch2.said) && (await posted()) === sentV0,
    `meter 1: PAGE flips the soft keys "${softA.join(', ')}" to "${pageF.soft.join(', ')}" ("${pageF.said.slice(0, 60)}…"); MEAS shows "${measF.soft.join(', ')}"; Stats: count ${st1['s:n']} then ${st2['s:n']}, min ${st2['s:min']} ≤ mean ${st2['s:mean']} ≤ max ${st2['s:max']}, PktoPk ${st2['s:pk']} = max − min, labelled "of the readings shown here", after Reset count ${st3['s:n']}; back leaves the menu; HELP lights and DC V then only explains itself ("${helpKey.said.slice(0, 70)}…"); supply 1: CH2 makes the soft keys "${ch2.soft.slice(0, 2).join(', ')}" and says the instrument's own channel is still CH1; nothing posted to the worker`);

  // ---- d5: the one real action, from the panel; a front that is not read says so -----------------------------------
  const sentL0 = (await posted()).split(',').length;
  await press(1, 'page');
  await press(1, 'link');
  await until('meter 2 given back', 6000, () => page.eval(`${FRONTS}[1].dataset.status === 'paused'`));
  await sleep(1500);
  const gave = (await fronts())[1];
  const other = (await fronts())[0];
  const tone = await page.eval(`[0, 1].map((n) => getComputedStyle(${FRONTS}[n].querySelector('[data-deck]').firstElementChild).filter)`);
  await shot('deck-given-back');
  await press(1, 'link');
  await until('meter 2 read again', 6000, () => page.eval(`${FRONTS}[1].dataset.status === 'connected'`));
  await press(1, 'page');
  const sentL = (await posted()).split(',').slice(sentL0).join();
  const took = (await fronts())[1];
  check('d5 "Pause Read" pauses the tool\'s reading and the front says it is not read', gave.status === 'paused' && gave.off && gave.plate === '' && gave.link === 'Paused' && other.link === 'Reading' && gave.stale && /not updating/.test(gave.live.age) && gave.soft[3] === 'Resume Read'
    && !other.off && other.plate === '' && tone[0] === 'none' && /saturate/.test(tone[1]) && sentL === 'panel:true,panel:false' && took.status === 'connected' && !took.off && took.plate === '',
    `meter 2 after its soft key "Pause Read": status ${gave.status}, the front greyed (${tone[1]}), its display saying "${gave.link}" and "${gave.live.age}" (no plate), its soft key now "${gave.soft[3]}"; meter 1 beside it unchanged (its display also "${other.link}": the link, never the instrument's remote state, D61; was D57); "Resume Read" reads it again; posted to the worker in between: ${sentL}`);

  await reviewChecks(page, { check, shots, fronts, press, setDensity, posted });

  // ---- d6, d9, d12: the densities, no sideways scroll, what each costs ------------------------------------------
  await page.send('Performance.enable', {});
  const dens = {};
  for (const d of ['two', 'one', 'single']) {
    await setDensity(d);
    const f = await fronts();
    const m0 = await metrics(page);
    const t0 = Date.now();
    await sleep(10000);
    const m1 = await metrics(page);
    const s = (Date.now() - t0) / 1000;
    const o1 = await page.eval(OVERFLOW);
    if (d === 'single') await shot('deck-single-light');
    await page.size(390, 844, true);
    await sleep(600);
    const o2 = await page.eval(OVERFLOW);
    const targets = await page.eval(TARGETS);
    const narrow = await page.eval(`${FRONTS}.map((p) => { const b = p.querySelector('[data-deck]'); return b.scrollWidth - b.clientWidth; })`);
    if (d === 'single') await shot('deck-phone');
    await page.size(1280, 900);
    await sleep(400);
    dens[d] = { n: f.length, cols: new Set(f.map((x) => x.x)).size, w: f[0].w, o1, o2, targets, narrow, tabs: await page.eval(`${TABS}.length`), details: await page.eval(`document.querySelectorAll('[data-testid="bench-deck-details"]').length * 100 + document.querySelectorAll('[data-testid="bench-front"] [data-act="front-details"]').length`),
      cpu: (100 * (m1.ScriptDuration - m0.ScriptDuration + m1.LayoutDuration - m0.LayoutDuration + m1.RecalcStyleDuration - m0.RecalcStyleDuration)) / s, layouts: (m1.LayoutCount - m0.LayoutCount) / s, styles: (m1.RecalcStyleCount - m0.RecalcStyleCount) / s };
  }
  const D = ['two', 'one', 'single'];
  const autoBtn = await page.eval(`document.querySelector('[data-act="density-auto"]') !== null`);
  await page.click(`document.querySelector('[data-act="density-auto"]')`);
  await sleep(300);
  const fit = {};
  for (const w of [1600, 1280, 1000, 390]) { await page.size(w, 844, w < 500); await sleep(500); fit[w] = await page.eval(`${DECK}.dataset.density + (document.querySelector('[data-act="density-auto"]') === null ? '' : '!')`); }
  await page.size(1280, 900);
  await sleep(400);
  check('d6 two per row, one per row, one at a time; the window\'s width chooses until the visitor does', dens.two.n === 4 && dens.two.cols === 2 && dens.two.tabs === 0 && dens.one.n === 4 && dens.one.cols === 1 && dens.one.w > dens.two.w * 1.5
    && dens.single.n === 1 && dens.single.tabs === 4 && dens.single.details === 1 && dens.two.details === 4 && dens.one.details === 4 && dens.single.w > dens.one.w && autoBtn && fit[1600] === 'two' && fit[1280] === 'one' && fit[1000] === 'one' && fit[390] === 'single',
    `two per row: ${dens.two.n} fronts in ${dens.two.cols} columns, ${dens.two.w} px each; one per row: ${dens.one.n} fronts in ${dens.one.cols} column, ${dens.one.w} px; one at a time: ${dens.single.n} front (${dens.single.w} px), ${dens.single.tabs} tabs (the largest front of the three); a Details button on every front and no details open (${dens.two.details}, ${dens.one.details}, ${dens.single.details}); "Fit the window" then gives ${Object.entries(fit).map(([w, d]) => `${w} px: ${d}`).join(', ')}`);
  check('d9 no sideways scroll in any density', D.every((d) => dens[d].o1.scroll <= dens[d].o1.inner && dens[d].o2.scroll <= dens[d].o2.inner && dens[d].narrow.every((x) => x <= 0)),
    D.map((d) => `${d}: 1280 px scrollWidth ${dens[d].o1.scroll}, 390 px scrollWidth ${dens[d].o2.scroll}, fronts wider than their box ${dens[d].narrow.filter((x) => x > 0).length}`).join('; '));
  check('d11 at 390 px a front flows and every key is a touch target', D.every((d) => dens[d].targets.small.length === 0 && dens[d].targets.n >= 30),
    D.map((d) => `${d}: ${dens[d].targets.n} buttons that can be pressed, ${dens[d].targets.small.length} under 44 px${dens[d].targets.small.length > 0 ? ` (${dens[d].targets.small.slice(0, 6).join(', ')})` : ''}`).join('; ') + ' (the pins of the details and the "Clear" links left out)');
  check('d12 each density costs little while four instruments log', D.every((d) => dens[d].cpu < 3),
    `10 s each: ${D.map((d) => `${d} ${dens[d].cpu.toFixed(2)} % of a core (script, layout and style), ${dens[d].layouts.toFixed(1)} layouts/s, ${dens[d].styles.toFixed(1)} style recalcs/s`).join('; ')} (under 3 % wanted)`);

  // ---- d7: single mode, its tabs, and the instruments that are not shown --------------------------------------------
  await setDensity('single');
  const tabs = () => page.eval(`${TABS}.map((t) => ({ label: t.getAttribute('aria-label'), sel: t.getAttribute('aria-selected'), tab: t.tabIndex, text: t.innerText.replace(/\\s+/g, ' ').trim(), value: t.querySelector('[data-live^="tab:"]').textContent, focus: document.activeElement === t, mark: t.querySelector('i[data-state]').dataset.state, id: t.dataset.tab }))`);
  await page.click(`${TABS}[0]`);
  await page.click(`${FRONTS}[0].querySelector('[data-act="front-details"]')`);
  await sleep(300);
  const t0 = await tabs();
  const shown0 = (await fronts()).map((f) => f.name).join();
  const rowsNow = async () => { const files = await page.eval(READ_FILES); const r = {}; for (const f of files) r[f.name] = rowsOf(f.meta); return r; };
  const r0 = await rowsNow();
  const at0 = Date.now();
  await page.eval(`${TABS}[0].focus()`);
  await page.key('ArrowRight', 'ArrowRight', 39);
  await sleep(350);
  const t1 = await tabs();
  const shown1 = (await fronts()).map((f) => f.name).join();
  await page.key('ArrowRight', 'ArrowRight', 39);
  await sleep(350);
  const t2 = await tabs();
  const shown2 = (await fronts()).map((f) => f.name).join();
  await page.key('End', 'End', 35);
  await sleep(350);
  const t3 = await tabs();
  await page.key('Home', 'Home', 36);
  await sleep(2600);
  const t4 = await tabs();
  const detail = await page.eval(`(() => { const d = document.querySelector('[data-testid="bench-deck-details"]'); const files = ${READ_FILES}; const name = d.querySelector('[data-item="file"] dd').textContent;
    return { label: d.getAttribute('aria-label'), rows: d.querySelector('[data-live="b:fileRows"]').textContent, file: name, list: (files.find((f) => f.name === name) || { meta: '' }).meta, items: d.querySelectorAll('[data-item]').length }; })()`);
  const r1 = await rowsNow();
  const secs = (Date.now() - at0) / 1000;
  await page.click(`${FRONTS}[0].querySelector('[data-act="front-details"]')`); // closed again: the checks that follow had no details in sight
  const meterFiles = Object.keys(r0).filter((n) => /HMC8012/.test(n) && r1[n] > r0[n]);
  const rates = meterFiles.map((n) => (r1[n] - r0[n]) / secs);
  const frontsNow = await page.eval(`${FRONTS}.length`);
  check('d7 single mode: tabs by the keyboard, readings on the tabs of the hidden instruments, logging goes on', t0.length === 4 && t0.every((t) => /^HMC80(12|42), serial SIM000\d: Logging/.test(t.label)) && t0[0].sel === 'true' && t0[0].tab === 0 && t0[1].tab === -1
    && t1[1].sel === 'true' && t1[1].focus && shown0 !== shown1 && t2[2].sel === 'true' && /HMC8042/.test(shown2) && t3[3].sel === 'true' && t4[0].sel === 'true' && t4[0].focus && frontsNow === 1
    && t4[1].value !== t1[1].value && /\d\.\d{6} V$/.test(t4[1].value) && t4[2].value === '6.000 V · off' && t4[3].value === 'off · off' && t4[0].mark === 'on' && t4[3].mark === 'hold'
    && meterFiles.length === 2 && rates.every((r) => r >= 4 && r <= 6) && rowsOf(`${detail.rows} rows`) > 0 && Math.abs(rowsOf(`${detail.rows} rows`) - rowsOf(detail.list)) <= 1 && detail.items >= 15,
    `tabs: ${t0.map((t) => `"${t.label}"`).join(', ')}; Arrow right shows ${shown1} then ${shown2}, End the last, Home the first (focus follows); one front in the page; meter 2's tab read ${t1[1].value} and 2.6 s later ${t4[1].value} while meter 1 was shown, supply 1's "${t4[2].value}", supply 2's "${t4[3].value}" (marks ${t4.map((t) => t.mark).join(', ')}); over ${secs.toFixed(1)} s both meters' files gained ${rates.map((r) => r.toFixed(2)).join(' and ')} rows a second; the details, opened beside the front (${detail.items} items) say ${detail.rows} rows in ${detail.file}, the files list "${detail.list}"`);

  // ---- d10: contrast in both themes ---------------------------------------------------------------------------------
  await setDensity('two');
  await press(0, 'dcv');
  await press(2, 'master');
  await press(1, 'page');
  await press(1, 'link');
  await until('meter 2 given back', 6000, () => page.eval(`${FRONTS}[1].dataset.status === 'paused'`));
  await page.click(`document.querySelector('[data-act="all-off"]')`);
  const con = {};
  for (const theme of ['dark', 'light']) {
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme === 'dark' ? 1 : 0}]`);
    await sleep(500);
    con[theme] = await page.eval(CONTRAST);
    await shot(`deck-two-${theme}-states`);
  }
  await press(1, 'link');
  await until('meter 2 read again', 6000, () => page.eval(`${FRONTS}[1].dataset.status === 'connected'`));
  await press(1, 'page');
  const cOk = ['dark', 'light'].every((t) => ['keys', 'said', 'screen', 'bar'].every((g) => con[t][g].min >= 4.5) && con[t].keys.n >= 80 && con[t].display < 0.05) && con.dark.page < 0.1 && con.light.page > 0.5;
  check('d10 key legends, soft-key labels, messages and tabs have contrast in both themes', cOk,
    ['dark', 'light'].map((t) => `${t}: ${['keys', 'screen', 'said', 'bar'].map((g) => `${g} ${con[t][g].min.toFixed(1)} of ${con[t][g].n} texts ("${con[t][g].worst}")`).join(', ')}, display luminance ${con[t].display.toFixed(3)}`).join('; ') + ' (4.5 wanted; local keys included; a control key, an output key, a given-back front and "All outputs off" pressed)');

  // ---- x1-x10: step X4, after the first real run (two per row, four logging) ------------------------------------------
  await x4Checks(page, { check, shots });
  await x5Checks(page, { check, shots, downloads });

  // ---- d8: remembered ------------------------------------------------------------------------------------------------
  await page.click(button(SESSION, 'Stop all'));
  await until('nothing logging', 8000, () => page.eval(`${FRONTS}.every((p) => p.dataset.logging === undefined)`));
  await setDensity('single');
  await page.click(`${TABS}[2]`);
  await sleep(300);
  const stored = await page.eval(`JSON.parse(localStorage.getItem('bench.settings'))`);
  await page.send('Page.reload', {});
  await until('the bench again', 15000, () => page.eval(`${DECK} !== null && ${FRONTS}.length === 1 && ${FRONTS}[0].dataset.status === 'connected'`));
  await sleep(800);
  const again = await page.eval(`({ density: ${DECK}.dataset.density, sel: ${TABS}.findIndex((t) => t.getAttribute('aria-selected') === 'true'), front: ${FRONTS}[0].getAttribute('aria-label'), cards: ${PANELS}.length, pressed: ${VIEW('bench')}.getAttribute('aria-pressed') })`);
  check('d8 the view, the density and the instrument shown are remembered', stored.v === 1 && stored.view === 'bench' && stored.density === 'single' && /^HMC8042:/.test(stored.shown) && again.density === 'single' && again.sel === 2 && /^HMC8042 /.test(again.front) && again.cards === 0 && again.pressed === 'true',
    `stored under bench.settings (version ${stored.v}): view "${stored.view}", density "${stored.density}", shown "${stored.shown}"; after a reload: Bench pressed, "${again.density}", tab ${again.sel + 1} selected, front of ${again.front}`);

  // ---- d13: the empty bench, and the way back to the cards -----------------------------------------------------------
  // Without `#sim` nothing is connected: the simulated instruments are not remembered.
  await page.eval(`history.replaceState(null, '', location.pathname)`);
  await page.send('Page.reload', {});
  await until('the empty bench', 15000, () => page.eval(`document.querySelector('[data-testid="bench-deck-empty"]') !== null`));
  const empty = await page.eval(`(() => { const e = document.querySelector('[data-testid="bench-deck-empty"]'); return { text: e.innerText.replace(/\\s+/g, ' ').trim(), buttons: [...e.querySelectorAll('button')].map((b) => b.textContent), fronts: ${FRONTS}.length, tabs: ${TABS}.length }; })()`);
  await shot('deck-empty');
  await page.click(`document.querySelector('[data-act="deck-sim"]')`);
  await until('one front again', 10000, () => page.eval(`${FRONTS}.length === 1 && ${TABS}.length === 4`));
  await page.click(`document.querySelector('[data-act="density-auto"]')`);
  await sleep(300);
  await page.click(VIEW('cards'));
  await until('the cards again', 4000, () => page.eval(`${PANELS}.length === 4 && ${DECK} === null`));
  const back = await page.eval(`({ view: JSON.parse(localStorage.getItem('bench.settings')).view, look: document.querySelector('[data-act="look-tool"]') !== null })`);
  check('d13 an empty bench invites, and "Cards" is the way back', /The bench is empty/.test(empty.text) && empty.buttons.includes('Try with simulated instruments') && empty.fronts === 0 && empty.tabs === 0 && back.view === 'cards' && back.look,
    `with no instrument: "${empty.text.slice(0, 110)}…" with the buttons ${empty.buttons.join(', ')}; its "Try with simulated instruments" brings the four back; View: Cards shows the four cards and the Look switch again (stored view "${back.view}")`);
}
