// Instrument control: the browser checks of step U2 (a card's two faces, the trouble mark, pins, units, the stop
// question's setting). Called by check.mjs, on its page; see README.md for what each check asserts.

import { sleep, until } from './cdp.mjs';

const PANELS = `[...document.querySelectorAll('[data-testid="bench-panel"]')]`;
const SETTINGS = `document.querySelector('[data-testid="bench-settings"]')`;
const FACES = `${PANELS}.map((p) => p.dataset.face)`;
const front = (i) => `${PANELS}[${i}].querySelector('[data-face="front"]')`;
const back = (i) => `${PANELS}[${i}].querySelector('[data-face="back"]')`;
const act = (i, name) => `${PANELS}[${i}].querySelector('[data-act="${name}"]')`;
const pin = (i, id) => `${back(i)}.querySelector('[data-pin="${id}"]')`;
const live = (i, name) => `(${PANELS}[${i}].querySelector('[data-live="${name}"]') || { textContent: '' }).textContent`;
const pinsOf = (i) => `[...${front(i)}.querySelectorAll('[data-pin]')].map((li) => li.dataset.pin).join(',')`;
const item = (i, id) => `${back(i)}.querySelector('[data-item="${id}"] dd').textContent`;

/** Chooses an option of a `<select>` as a visitor would (React hears the change event). */
export async function choose(page, select, value) {
  await page.eval(`(() => { const s = ${select}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(250);
}

/** Types into an `<input>` as a visitor would. */
export async function fill(page, input, value) {
  await page.eval(`(() => { const s = ${input}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(250);
}

export async function openSettings(page) {
  if (!(await page.eval(`${SETTINGS} !== null`))) await page.click(`document.querySelector('[data-act="settings"]')`);
  await until('the settings panel', 3000, () => page.eval(`${SETTINGS} !== null`));
}

export async function closeSettings(page) {
  if (await page.eval(`${SETTINGS} !== null`)) await page.click(`${SETTINGS}.querySelector('[data-act="settings-close"]')`);
  await sleep(150);
}

/** Before the page's scripts: answers of the worker pass through a filter that, while `window.__trouble` names an
 * instrument, says it missed that many answers. The simulated bench has no way to miss one. */
const TROUBLE_HOOK = `(() => {
  const d = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage');
  const bump = (o, depth) => {
    if (o === null || typeof o !== 'object' || depth > 4) return;
    if (Array.isArray(o)) { for (const x of o) bump(x, depth + 1); return; }
    if (typeof o.timeouts === 'number' && o.key === window.__trouble.key) o.timeouts = window.__trouble.n;
    for (const k of Object.keys(o)) if (typeof o[k] === 'object') bump(o[k], depth + 1);
  };
  Object.defineProperty(Worker.prototype, 'onmessage', {
    configurable: true,
    get() { return d.get.call(this); },
    set(fn) { d.set.call(this, typeof fn !== 'function' ? fn : (e) => { if (window.__trouble) bump(e.data, 0); return fn.call(this, e); }); },
  });
})()`;

/**
 * Runs on a page that has just booted with nothing stored, nothing logging. Leaves every card on its front, with
 * "rows" and "rows a second" pinned for both models (through the page's own controls), which the older checks read.
 */
export async function viewChecks(page, check, boot) {
  // ---- v1, v2: front and back ------------------------------------------------------------------------------------
  const d = await page.eval(`${PANELS}.map((p) => { const f = p.querySelector('[data-act="flip"]'); const b = p.querySelector('[data-face="back"]'); return {
    face: p.dataset.face, label: f.textContent.trim(), expanded: f.getAttribute('aria-expanded'), controls: f.getAttribute('aria-controls') === b.id && b.id !== '',
    backGone: getComputedStyle(b).display === 'none', busy: /Missed|Faults|Held|Firmware|Last poll|An hour is about/.test(p.innerText), pins: p.querySelector('[data-testid="bench-pins"]') !== null,
    trouble: getComputedStyle(p.querySelector('[data-act="trouble"]')).display, h: p.getBoundingClientRect().height }; })`);
  check('v1 a card shows its front, without the statistics',
    d.length === 4 && d.every((x) => x.face === 'front' && x.label === 'Details' && x.expanded === 'false' && x.controls && x.backGone && !x.busy && !x.pins && x.trouble === 'none'),
    `four cards: ${d.map((x) => `${x.face}, button "${x.label}" (aria-expanded ${x.expanded})`).join('; ')}; no counter, firmware or latency in sight, nothing pinned, no trouble mark; the back takes no room`);

  await page.click(act(0, 'flip'));
  await sleep(400);
  const frozen0 = await page.eval(live(0, 'value'));
  const other0 = await page.eval(live(1, 'value'));
  await sleep(1500);
  const b = await page.eval(`(() => { const p = ${PANELS}[0]; const f = p.querySelector('[data-act="flip"]'); const fr = ${front(0)}; const bk = ${back(0)}; return {
    face: p.dataset.face, label: f.textContent.trim(), expanded: f.getAttribute('aria-expanded'), text: p.innerText, h: p.getBoundingClientRect().height,
    frontHidden: getComputedStyle(fr).visibility === 'hidden' && fr.inert === true, backShown: getComputedStyle(bk).display !== 'none' && bk.inert === false,
    backButtons: bk.querySelectorAll('button').length, others: ${FACES}.slice(1).join(), age: bk.querySelector('[data-live="b:age"]').textContent, rows: bk.querySelector('[data-live="b:rows"]').textContent }; })()`);
  const frozen1 = await page.eval(live(0, 'value'));
  const other1 = await page.eval(live(1, 'value'));
  check('v2 "Details" turns one card to its back',
    b.face === 'back' && b.label === 'Back to reading' && b.expanded === 'true' && /Missed/.test(b.text) && /Firmware/.test(b.text) && /Last poll/.test(b.text) && /Units on this instrument/.test(b.text)
      && b.backShown && b.backButtons >= 15 && b.others === 'front,front,front' && b.h >= d[0].h - 0.5 && b.age !== '' && b.rows !== '',
    `meter 1: ${b.face}, button "${b.label}" (aria-expanded ${b.expanded}), counters, latency, firmware and its own units in sight, ${b.backButtons} pins; the other three stay on the front; the card is ${Math.round(b.h)} px high (${Math.round(d[0].h)} before: never shorter)`);
  check('v3 the hidden face is out of the tab order and is not written to',
    b.frontHidden && frozen0 === frozen1 && other0 !== other1 && d[0].backGone,
    `meter 1's front under its back: hidden and inert, its reading still "${frozen0.trim()}" after 1.5 s while meter 2's went from "${other0.trim()}" to "${other1.trim()}"; a hidden back is display: none`);

  // The keyboard: Enter on the button turns it back.
  await page.eval(`${act(0, 'flip')}.focus()`);
  await page.key('Enter', 'Enter', 13);
  await sleep(300);
  const keyed = await page.eval(`${FACES}[0] + ' ' + document.activeElement.textContent.trim()`);
  await page.key('Enter', 'Enter', 13);
  await sleep(300);

  // ---- v4: remembered over a reload; all cards at once --------------------------------------------------------------
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: TROUBLE_HOOK });
  await page.send('Page.reload', {});
  await sleep(500);
  await boot(page);
  const after = await page.eval(`${FACES}.join()`);
  check('v4 the face is remembered per instrument, and the keyboard turns a card', keyed === 'front Details' && after === 'back,front,front,front',
    `Enter on the focused button: "${keyed}"; turned again and the page reloaded: ${after}`);
  const all = `document.querySelector('[data-act="all-faces"]')`;
  const all0 = await page.eval(`${all}.textContent.trim()`);
  await page.click(all);
  await sleep(300);
  const allBack = await page.eval(`${FACES}.join() + ' / ' + ${all}.textContent.trim()`);
  await page.click(all);
  await sleep(300);
  const allFront = await page.eval(`${FACES}.join() + ' / ' + ${all}.textContent.trim()`);
  check('v5 details on all cards, and hidden on all', all0 === 'Show details on all cards' && allBack === 'back,back,back,back / Hide details on all cards' && allFront === 'front,front,front,front / Show details on all cards',
    `"${all0}" → ${allBack} → ${allFront}`);

  // ---- v6: a counter that signals trouble shows on the front -------------------------------------------------------
  const key2 = await page.eval(`${PANELS}[1].getAttribute('aria-label').replace(' ', ':')`);
  await page.eval(`window.__trouble = { key: ${JSON.stringify(key2)}, n: 3 }; 1`);
  await until('the trouble mark', 4000, () => page.eval(`getComputedStyle(${act(1, 'trouble')}).display !== 'none'`)).catch(() => {});
  const tr = await page.eval(`${PANELS}.map((p) => { const m = p.querySelector('[data-act="trouble"]'); return getComputedStyle(m).display === 'none' ? '' : m.textContent.replace(/\\s+/g, ' ').trim(); })`);
  await page.click(act(1, 'trouble'));
  await sleep(500);
  const led = await page.eval(`({ face: ${FACES}[1], missed: ${item(1, 'missed')}, mark: getComputedStyle(${act(1, 'trouble')}).display, focus: document.activeElement.textContent.trim() })`);
  await page.eval(`window.__trouble = null; 1`);
  await page.click(act(1, 'flip'));
  await until('the mark gone', 4000, () => page.eval(`getComputedStyle(${act(1, 'trouble')}).display === 'none'`)).catch(() => {});
  const gone = await page.eval(`getComputedStyle(${act(1, 'trouble')}).display`);
  check('v6 trouble is not hidden on the back',
    tr[0] === '' && tr[2] === '' && tr[3] === '' && /^3 missed answers, faults or lost connections\. Show the details\.$/.test(tr[1]) && led.face === 'back' && led.missed === '3' && led.focus === 'Back to reading' && gone === 'none',
    `meter 2 made to miss 3 answers (the worker's message changed on its way in): its front shows a mark "${tr[1]}", the others none; the mark leads to the back (${led.face}, Missed ${led.missed}, focus on "${led.focus}"); with the count back at 0 the mark is ${gone === 'none' ? 'gone' : 'still there'}`);

  // ---- v7, v8: pins ---------------------------------------------------------------------------------------------
  const box = `(() => { const o = ${PANELS}[0].getBoundingClientRect(); const r = ${PANELS}[0].querySelector('[data-live="value"]').getBoundingClientRect(); return [r.left - o.left, r.top - o.top, r.width, r.height].map((x) => x.toFixed(1)).join(); })()`;
  const box0 = await page.eval(box);
  await page.click(act(0, 'flip'));
  await sleep(300);
  await page.eval(`${pin(0, 'rate')}.focus()`);
  await page.key('Enter', 'Enter', 13);
  await sleep(300);
  const pressed = await page.eval(`${pin(0, 'rate')}.getAttribute('aria-pressed') + ' ' + ${pin(0, 'rate')}.getAttribute('aria-label')`);
  await page.click(act(0, 'flip'));
  await sleep(1200);
  const p1 = await page.eval(`({ mine: ${pinsOf(0)}, other: ${pinsOf(1)}, text: (${front(0)}.querySelector('[data-pin="rate"]') || { innerText: '' }).innerText.replace(/\\s+/g, ' ').trim(), box: ${box} })`);
  await page.send('Page.reload', {});
  await sleep(500);
  await boot(page);
  await sleep(1200);
  const p2 = await page.eval(`({ mine: ${pinsOf(0)}, text: (${front(0)}.querySelector('[data-pin="rate"]') || { innerText: '' }).innerText.replace(/\\s+/g, ' ').trim() })`);
  await page.click(`${front(0)}.querySelector('[data-pin="rate"] button')`);
  await sleep(300);
  const p3 = await page.eval(`${pinsOf(0)}`);
  check('v7 an item pinned on the back shows on the front, survives a reload and is unpinned on the front',
    pressed === 'true Unpin Readings a second from the front' && p1.mine === 'rate' && p1.other === '' && /^Readings a second \d\.\d ×$/.test(p1.text) && p1.box === box0 && p2.mine === 'rate' && /^Readings a second \d\.\d ×$/.test(p2.text) && p3 === '',
    `pin pressed with Enter (${pressed}); meter 1's front: "${p1.text}", meter 2's: nothing; the large reading's box before and after ${box0} / ${p1.box}; after a reload "${p2.text}"; after its × on the front: ${p3 === '' ? 'nothing pinned' : p3}`);

  // Per model: meter 1's pins made the HMC8012's, then one meter's own choice and back.
  await page.click(act(0, 'flip'));
  await sleep(250);
  await page.click(pin(0, 'rows'));
  await page.click(pin(0, 'rate'));
  await sleep(250);
  await page.click(act(0, 'pins-model'));
  await sleep(300);
  await page.click(act(0, 'flip'));
  await sleep(300);
  const m1 = await page.eval(`[${pinsOf(0)}, ${pinsOf(1)}, ${pinsOf(2)}].join(' / ')`);
  await page.click(act(1, 'flip'));
  await sleep(250);
  await page.click(pin(1, 'rate'));
  await sleep(250);
  const own = await page.eval(`${back(1)}.querySelector('[data-own="pins"]').innerText.replace(/\\s+/g, ' ').trim()`);
  await page.click(act(1, 'flip'));
  await sleep(250);
  const m2 = await page.eval(`[${pinsOf(0)}, ${pinsOf(1)}].join(' / ')`);
  await page.click(act(1, 'flip'));
  await sleep(250);
  await page.click(act(1, 'pins-inherit'));
  await sleep(250);
  await page.click(act(1, 'flip'));
  await sleep(250);
  const m3 = await page.eval(`[${pinsOf(0)}, ${pinsOf(1)}].join(' / ')`);
  // The same for the supplies, so the older checks find rows and rate on every front.
  await page.click(act(2, 'flip'));
  await sleep(250);
  await page.click(pin(2, 'rows'));
  await page.click(pin(2, 'rate'));
  await sleep(250);
  await page.click(act(2, 'pins-model'));
  await sleep(250);
  await page.click(act(2, 'flip'));
  await sleep(300);
  const m4 = await page.eval(`[${pinsOf(2)}, ${pinsOf(3)}].join(' / ') + ' ; ' + ${FACES}.join()`);
  await openSettings(page);
  const listed = await page.eval(`[...${SETTINGS}.querySelectorAll('[data-set^="pins-"]')].map((r) => r.innerText.replace(/\\s+/g, ' ').trim()).join(' ; ')`);
  check('v8 pins per model, one instrument\'s own choice, and back',
    m1 === 'rows,rate / rows,rate / ' && m2 === 'rows,rate / rows' && /its own choice/.test(own) && m3 === 'rows,rate / rows,rate' && m4 === 'rows,rate / rows,rate ; front,front,front,front'
      && /every HMC8012 Rows, Readings a second Unpin all/.test(listed) && /every HMC8042 Rows, Readings a second Unpin all/.test(listed),
    `"Use these on every HMC8012" on meter 1: ${m1}(supply 1 none); meter 2 unpins one ("${own}"): ${m2}; "As HMC8012": ${m3}; the supplies the same: ${m4}; the settings panel lists: ${listed}`);

  // ---- v9: units at the three levels ------------------------------------------------------------------------------
  const sel = (name) => `${SETTINGS}.querySelector('[data-set="units-${name}"] select')`;
  const own2 = `${back(2)}.querySelector('[data-own="units"] select')`;
  const u = () => page.eval(`({ i1: ${live(2, 'i1')}, u1: ${live(2, 'u1')}, set: ${item(2, 'set1')}, m: ${live(0, 'value')}.trim() + ' ' + ${live(0, 'unit')}, range: ${PANELS}[0].querySelector('[data-kind="settings"] div:nth-child(2) dd').textContent })`);
  const say = (x) => `${x.u1}, ${x.i1} (set ${x.set})`;
  const v0 = await page.eval(live(1, 'value'));
  const u0 = await u();
  await choose(page, sel('tool'), 'base');
  const u1 = await u();
  await choose(page, sel('HMC8042'), 'si');
  const u2 = await u();
  await page.click(act(2, 'flip'));
  await sleep(250);
  const inherits = await page.eval(`${own2}.options[0].textContent + ' | ' + ${own2}.value`);
  await choose(page, own2, 'base');
  await page.click(act(2, 'flip'));
  await sleep(1300);
  const u3 = await u();
  await page.click(act(2, 'flip'));
  await sleep(250);
  await page.click(act(2, 'units-inherit'));
  await sleep(250);
  await page.click(act(2, 'flip'));
  await sleep(1300);
  const u4 = await u();
  await choose(page, sel('HMC8042'), '');
  await sleep(1100);
  const u5 = await u();
  await choose(page, sel('tool'), 'si');
  await sleep(1100);
  const u6 = await u();
  const v1 = await page.eval(live(1, 'value'));
  const note = await page.eval(`${SETTINGS}.innerText`);
  const stored = await page.eval(`localStorage.getItem('bench.settings')`);
  const si = (x) => x.i1 === '10.7 mA' && x.u1 === '6.000 V' && x.set === '6 V · 500 mA';
  const base = (x) => x.i1 === '0.0107 A' && x.u1 === '6.000 V' && x.set === '6 V · 0.5 A';
  check('v9 units: the tool\'s default, a model\'s, one instrument\'s, and back at each',
    si(u0) && base(u1) && si(u2) && base(u3) && si(u4) && base(u5) && si(u6) && inherits === 'As HMC8042: SI prefixes | ' && /^-?\d\.\d{6} V$/.test(u0.m) && u0.range === '40 V' && v0 !== v1
      && /log files stay in base units/.test(note) && /^\{"v":1,/.test(stored),
    `supply 1 by default: ${say(u0)}; tool in base units: ${say(u1)}; HMC8042 with prefixes: ${say(u2)}; this supply in base units: ${say(u3)} (its choice offered "${inherits.split(' | ')[0]}"); "As HMC8042": ${say(u4)}; the model as the tool: ${say(u5)}; the tool with prefixes again: ${say(u6)}. `
      + `A meter on its 40 V range reads volts either way (${u0.m}), as the meter itself, and went on reading with the settings open; the panel says the log files stay in base units; stored under one key, version 1`);

  // ---- v10: storage that cannot be read ------------------------------------------------------------------------------
  const good = stored;
  await page.eval(`localStorage.setItem('bench.settings', '{"v":99,"tool":{"units":"base"}} not json'); 1`);
  await page.send('Page.reload', {});
  await sleep(500);
  await boot(page);
  const bad = await page.eval(`({ faces: ${FACES}.join(), pins: ${pinsOf(0)}, i1: ${live(2, 'i1')} })`);
  await page.eval(`localStorage.setItem('bench.settings', ${JSON.stringify(good)}); 1`);
  // The reloads above each left a file of events from between runs; the older checks count files from an empty
  // store. Leave the page (its worker closes its files), empty the origin's private files, and open it again.
  const url = await page.eval(`location.href`);
  const origin = await page.eval(`location.origin`);
  await page.send('Page.navigate', { url: 'about:blank' });
  await sleep(1000);
  await page.send('Storage.clearDataForOrigin', { origin, storageTypes: 'file_systems' });
  await page.send('Page.navigate', { url });
  await sleep(500);
  await boot(page);
  await sleep(1200);
  const again = await page.eval(`({ faces: ${FACES}.join(), pins: [${pinsOf(0)}, ${pinsOf(1)}, ${pinsOf(2)}, ${pinsOf(3)}].join(' / '), files: document.querySelectorAll('[data-testid="bench-files"] li').length })`);
  check('v10 unreadable settings fall back to the defaults', bad.faces === 'front,front,front,front' && bad.pins === '' && bad.i1 === '10.7 mA' && again.pins === 'rows,rate / rows,rate / rows,rate / rows,rate',
    `with text that is no JSON under the key the page opens as new (${bad.faces}, nothing pinned, ${bad.i1}) and reports no error (a4); with the stored settings put back: ${again.pins} (the files the reloads left were removed for the checks that follow; ${again.files} listed now)`);
}

/**
 * While logging, with the page's clock 11 minutes on (check.mjs has just seen Stop all ask): the question's setting.
 * Leaves the setting at "ask after 30 minutes", so the Stop all that follows stops at once.
 */
export async function stopSettingChecks(page, check) {
  await openSettings(page);
  const box = `${SETTINGS}.querySelector('[data-set="stop"] input[type="checkbox"]')`;
  const minutes = `${SETTINGS}.querySelector('[data-set="stop"] input[type="number"]')`;
  const s0 = await page.eval(`({ on: ${box}.checked, minutes: ${minutes}.value, text: ${SETTINGS}.querySelector('[data-set="stop"]').innerText.replace(/\\s+/g, ' ').trim() })`);
  // One instrument's own Stop asks too, in its own words.
  await page.click(act(3, 'stop'));
  await sleep(300);
  const one = await page.eval(`(${PANELS}[3].querySelector('[role="group"]') || { innerText: '' }).innerText.replace(/\\n/g, ' / ')`);
  await page.key('Escape', 'Escape', 27);
  await sleep(300);
  await page.click(box);
  await sleep(300);
  await page.click(act(3, 'stop'));
  await until('supply 2 stopped', 3000, () => page.eval(`${PANELS}[3].dataset.logging === undefined`)).catch(() => {});
  const off = await page.eval(`({ asked: ${PANELS}[3].querySelector('[role="group"]') !== null, logging: ${PANELS}.map((p) => (p.dataset.logging !== undefined ? 1 : 0)).join(''), disabled: ${minutes}.disabled })`);
  await page.click(box);
  await fill(page, minutes, '30');
  const s1 = await page.eval(`JSON.parse(localStorage.getItem('bench.settings'))`);
  await closeSettings(page);
  check('u4 the stop question is a setting',
    s0.on && s0.minutes === '10' && /^Ask before stopping a log that has run for minutes$/.test(s0.text)
      && /^This log has run for 0:1\d:\d\d\. Stop logging this instrument\? Its file so far is kept\. \/ Stop logging \/ Keep logging$/.test(one)
      && !off.asked && off.logging === '1110' && off.disabled && s1.stopAsk === true && s1.stopMinutes === 30,
    `settings: "${s0.text.replace('for minutes', `for [${s0.minutes}] minutes`)}", on; 11 minutes in, supply 2's own Stop asks "${one}"; with the setting off it stops at once (logging ${off.logging}); set to 30 minutes, the Stop all that follows must stop at once too (c1)`);
}
