// Instrument control: the browser checks of step U2 (a card's two faces, the trouble mark, pins, units, the stop
// question's setting) and of step U5's "Instruments that differ" in the settings panel (o1-o3, `differChecks`,
// run by `viewChecks` after v9). Called by check.mjs, on its page; see README.md for what each check asserts.

import { sleep, until } from './cdp.mjs';
import { MESSAGE_HOOK } from './hook.mjs';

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

/** Settings is a view now (the redesign): it is left by going to the Instruments view. */
export async function closeSettings(page) {
  if (await page.eval(`${SETTINGS} !== null`)) await page.click(`document.querySelector('[role="tab"][data-tab="instruments"]')`);
  await sleep(150);
}

/** Before the page's scripts: the worker's messages pass through a filter (hook.mjs) that v6 sets to say that an
 * instrument missed answers and has new warnings. The simulated bench has no way to miss one. */
const troublePatch = (key, n) => `window.__patch = (m) => { const walk = (o, depth) => { if (o === null || typeof o !== 'object' || depth > 4) return;
  if (Array.isArray(o)) { for (const x of o) walk(x, depth + 1); return; }
  if (o.key === ${JSON.stringify(key)}) { if (typeof o.timeouts === 'number') o.timeouts = ${n}; if (o.diag) o.diag = { ...o.diag, warnings: o.diag.warnings + ${n}, unseen: ${n} }; }
  for (const k of Object.keys(o)) if (typeof o[k] === 'object') walk(o[k], depth + 1); }; walk(m, 0); }; window.__replay(); 1`;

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
    face: p.dataset.face, label: f.textContent.trim(), expanded: f.getAttribute('aria-expanded'), text: p.innerText, h: p.getBoundingClientRect().height, w: p.getBoundingClientRect().width,
    frontShown: getComputedStyle(fr).visibility !== 'hidden' && fr.inert !== true && fr.getBoundingClientRect().height > 0, backShown: getComputedStyle(bk).display !== 'none' && bk.inert === false,
    backButtons: bk.querySelectorAll('button').length, others: ${FACES}.slice(1).join(), age: bk.querySelector('[data-live="b:age"]').textContent, rows: bk.querySelector('[data-live="b:rows"]').textContent }; })()`);
  const frozen1 = await page.eval(live(0, 'value'));
  const other1 = await page.eval(live(1, 'value'));
  check('v2 "Details" turns one card to its back',
    b.face === 'back' && b.label === 'Details' && b.expanded === 'true' && /Missed/.test(b.text) && /Firmware/.test(b.text) && /Last poll/.test(b.text) && /Units on this instrument/.test(b.text)
      && b.backShown && b.backButtons >= 15 && b.others === 'front,front,front' && b.w >= 299.5 && b.age !== '' && b.rows !== '',
    `meter 1: ${b.face}, button "${b.label}" (aria-expanded ${b.expanded}), counters, latency, firmware and its own units in sight, ${b.backButtons} pins; the other three stay on the front; the card is ${Math.round(b.w)} × ${Math.round(b.h)} px beside the inspector (never under its least width, 300 px; ${Math.round(d[0].h)} px high before)`);
  // The redesign: the back is an inspector beside the cards, so the front is not hidden, not inert and is written on.
  check('v3 the front stays in sight and is written to beside its details',
    b.frontShown && frozen0 !== frozen1 && other0 !== other1 && d[0].backGone,
    `meter 1's front beside its inspector: ${b.frontShown ? 'shown, not inert' : 'hidden or inert'}, its reading went from "${frozen0.trim()}" to "${frozen1.trim()}" in 1.5 s (meter 2's from "${other0.trim()}" to "${other1.trim()}"); a closed inspector is display: none`);

  // The keyboard: Enter on the button turns it back.
  await page.eval(`${act(0, 'flip')}.focus()`);
  await page.key('Enter', 'Enter', 13);
  await sleep(300);
  const keyed = await page.eval(`${FACES}[0] + ' ' + document.activeElement.textContent.trim()`);
  await page.key('Enter', 'Enter', 13);
  await sleep(300);

  // ---- v4: remembered over a reload; all cards at once --------------------------------------------------------------
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: MESSAGE_HOOK });
  await page.send('Page.reload', {});
  await sleep(500);
  await boot(page);
  const after = await page.eval(`${FACES}.join()`);
  check('v4 the face is remembered per instrument, and the keyboard turns a card', keyed === 'front Details' && after === 'back,front,front,front',
    `Enter on the focused button: "${keyed}"; turned again and the page reloaded: ${after}`);
  // The redesign: "Show details on all cards" is gone (one inspector at a time): a second card's Details closes the first.
  const allGone = await page.eval(`document.querySelector('[data-act="all-faces"]') === null`);
  await page.click(act(1, 'flip'));
  await sleep(300);
  const second = await page.eval(`${FACES}.join()`);
  await page.click(act(1, 'flip'));
  await sleep(300);
  const allFront = await page.eval(`${FACES}.join()`);
  check('v5 one card\'s details at a time: a second card\'s Details closes the first', allGone && second === 'front,back,front,front' && allFront === 'front,front,front,front',
    `${after} → Details on meter 2: ${second} → again: ${allFront}; no "Show details on all cards"`);

  // ---- v6: a counter that signals trouble shows on the front -------------------------------------------------------
  const key2 = await page.eval(`${PANELS}[1].getAttribute('aria-label').replace(' ', ':')`);
  await page.eval(troublePatch(key2, 3));
  await until('the trouble mark', 4000, () => page.eval(`getComputedStyle(${act(1, 'trouble')}).display !== 'none'`)).catch(() => {});
  const tr = await page.eval(`${PANELS}.map((p) => { const m = p.querySelector('[data-act="trouble"]'); return getComputedStyle(m).display === 'none' ? '' : m.textContent.replace(/\\s+/g, ' ').trim(); })`);
  await page.click(act(1, 'trouble'));
  await sleep(500);
  const led = await page.eval(`({ face: ${FACES}[1], missed: ${item(1, 'missed')}, mark: getComputedStyle(${act(1, 'trouble')}).display, focus: document.activeElement.textContent.trim() })`);
  await page.eval(`window.__patch = null; window.__replay(); 1`);
  await page.click(act(1, 'flip'));
  await until('the mark gone', 4000, () => page.eval(`getComputedStyle(${act(1, 'trouble')}).display === 'none'`)).catch(() => {});
  const gone = await page.eval(`getComputedStyle(${act(1, 'trouble')}).display`);
  check('v6 trouble is not hidden on the back',
    tr[0] === '' && tr[2] === '' && tr[3] === '' && /^3 new warnings since you last acknowledged\. Show the details\.$/.test(tr[1]) && led.face === 'back' && led.missed === '3' && led.focus === 'Details' && gone === 'none',
    `meter 2 made to miss 3 answers with 3 new warnings (the worker's messages changed on their way in): its front shows a mark "${tr[1]}", the others none; the mark leads to the back (${led.face}, Missed ${led.missed}, focus on "${led.focus}"); with the warnings back as the worker has them the mark is ${gone === 'none' ? 'gone' : 'still there'}`);

  // ---- v7, v8: pins ---------------------------------------------------------------------------------------------
  const box = `(() => { const o = ${PANELS}[0].getBoundingClientRect(); const r = ${PANELS}[0].querySelector('[data-live="value"]').getBoundingClientRect(); return [r.left - o.left, r.top - o.top, r.width, r.height].map((x) => x.toFixed(1)).join(); })()`;
  await sleep(600); // the cards go back to one row once the inspector has closed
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
  const u = () => page.eval(`({ i1: ${live(2, 'i1')}, u1: ${live(2, 'u1')}, set: ${item(2, 'set1')}, m: ${live(0, 'value')}.trim() + ' ' + ${live(0, 'unit')}, range: (${PANELS}[0].querySelector('[data-kind="settings"] div:nth-child(2) dd') || ${PANELS}[0].querySelector('[data-testid="bench-screen"] p b')).textContent })`);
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
  await openSettings(page); // the card's Details button led back to the Instruments view
  await choose(page, sel('HMC8042'), '');
  await sleep(1100);
  const u5 = await u();
  await choose(page, sel('tool'), 'si');
  await sleep(1100);
  const u6 = await u();
  const v1 = await page.eval(live(1, 'value'));
  const note = await page.eval(`${SETTINGS}.textContent`);
  const stored = await page.eval(`localStorage.getItem('bench.settings')`);
  const si = (x) => x.i1 === '10.7 mA' && x.u1 === '6.000 V' && x.set === '6 V · 500 mA';
  const base = (x) => x.i1 === '0.0107 A' && x.u1 === '6.000 V' && x.set === '6 V · 0.5 A';
  check('v9 units: the tool\'s default, a model\'s, one instrument\'s, and back at each',
    si(u0) && base(u1) && si(u2) && base(u3) && si(u4) && base(u5) && si(u6) && inherits === 'As HMC8042: SI prefixes | ' && /^-?\d\.\d{6} V$/.test(u0.m) && u0.range === '40 V' && v0 !== v1
      && /log files stay in base units/.test(note) && /^\{"v":1,/.test(stored),
    `supply 1 by default: ${say(u0)}; tool in base units: ${say(u1)}; HMC8042 with prefixes: ${say(u2)}; this supply in base units: ${say(u3)} (its choice offered "${inherits.split(' | ')[0]}"); "As HMC8042": ${say(u4)}; the model as the tool: ${say(u5)}; the tool with prefixes again: ${say(u6)}. `
      + `A meter on its 40 V range reads volts either way (${u0.m}), as the meter itself, and went on reading with the settings open; the panel says the log files stay in base units; stored under one key, version 1`);

  await differChecks(page, check, boot);
  await closeSettings(page); // the view shown is kept over a reload: the older checks read the cards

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

const DIFFER = `${SETTINGS}.querySelector('[data-set="differ"]')`;
/** The lines of "Instruments that differ", and what is around them. */
const READ_DIFFER = `(() => {
  const d = ${DIFFER};
  const text = (e) => e.innerText.replace(/\\s+/g, ' ').trim();
  const a = document.activeElement;
  return { count: Number(d.dataset.count), none: d.querySelector('[data-differ="none"]') !== null, reset: d.querySelector('[data-act="differ-reset"]') !== null,
    lines: [...d.querySelectorAll('li')].map((li) => ({ key: li.dataset.key, name: li.dataset.differ, away: li.hasAttribute('data-away'), text: text(li), button: li.querySelector('button').textContent.trim(),
      label: li.querySelector('button').getAttribute('aria-label'), h: Math.round(li.querySelector('button').getBoundingClientRect().height) })),
    ask: d.querySelector('[role="group"]') !== null ? text(d.querySelector('[role="group"]')) : '', focus: a === null ? '' : (a.dataset.act || a.id || a.tagName) + ':' + a.textContent.trim(),
    wide: document.documentElement.scrollWidth - window.innerWidth, over: d.scrollWidth - d.clientWidth };
})()`;

/**
 * Step U5, "Instruments that differ" (o1-o3). On a page with four connected instruments in English, the settings
 * panel open or not, no instrument with a setting of its own; leaves it so, with the panel open.
 */
export async function differChecks(page, check, boot) {
  const read = () => page.eval(READ_DIFFER);
  const card = (i) => page.eval(`(() => { const p = ${PANELS}[${i}]; return p.dataset.units + ' ' + p.dataset.look + ' ' + ${pinsOf(i)}; })()`);
  const keys = await page.eval(`${PANELS}.map((p) => p.getAttribute('aria-label').replace(' ', ':'))`);
  const [w, h] = await page.eval(`[window.innerWidth, window.innerHeight]`);
  await openSettings(page);
  const d0 = await read();
  const before = [await card(1), await card(2)];
  // Meter 2: base units and the Screen look of its own; supply 1: one more pin; each from the back of its card.
  await page.click(act(1, 'flip'));
  await sleep(250);
  await choose(page, `${back(1)}.querySelector('[data-own="units"] select')`, 'base');
  await choose(page, `${back(1)}.querySelector('[data-own="look"] select')`, 'standard');
  await page.click(act(1, 'flip'));
  await page.click(act(2, 'flip'));
  await sleep(250);
  await page.click(pin(2, 'latency'));
  await sleep(250);
  await page.click(act(2, 'flip'));
  await sleep(300);
  await openSettings(page);
  const d1 = await read();
  const set = [await card(1), await card(2)];
  // An instrument that is not here, known from the settings alone; then a reload.
  await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('bench.settings')); s.levels['i:HMC8012:AWAY01'] = { units: 'base' }; localStorage.setItem('bench.settings', JSON.stringify(s)); })()`);
  await page.send('Page.reload', {});
  await sleep(500);
  await boot(page);
  await openSettings(page);
  const d2 = await read();
  await page.size(390, 844, true);
  await sleep(400);
  const narrow = await read();
  await page.size(w, h);
  await sleep(300);
  const line = (d, key, name) => d.lines.find((l) => l.key === key && l.name === name) || { text: 'no line', button: '', away: null, h: 0, label: '' };
  const m2 = keys[1].replace(':', ' ');
  const s1 = keys[2].replace(':', ' ');
  const own = d1.lines.map((l) => `${l.key} ${l.name}`).join();
  const gone = line(d2, 'HMC8012:AWAY01', 'units');
  const here = d2.lines.filter((l) => l.key !== 'HMC8012:AWAY01');
  check('o1 the settings list every instrument\'s own settings, also after a reload and for one that is away',
    d0.count === 0 && d0.none && !d0.reset && d0.lines.length === 0 && d1.count === 3 && own === `${keys[1]} units,${keys[1]} look,${keys[2]} pins` && !d1.none && d1.reset
      && line(d1, keys[1], 'units').text === `${m2} Units: base units As the tool` && line(d1, keys[1], 'look').text === `${m2} Look: Standard As the tool`
      && line(d1, keys[2], 'pins').text === `${s1} Pins: Rows, Readings a second, Last poll As HMC8042` && line(d1, keys[2], 'pins').label === `As HMC8042: Pins on ${s1}`
      && d1.lines.every((l) => !l.away) && d2.count === 4 && gone.away === true && gone.text === 'HMC8012 AWAY01 (not connected) Units: base units As the tool'
      && here.map((l) => `${l.key} ${l.name}`).join() === own && here.every((l) => !l.away) && set[0] !== before[0] && /^base standard /.test(set[0]) && / rows,rate,latency$/.test(set[1])
      && narrow.wide <= 0 && narrow.over <= 0 && narrow.lines.length === 4 && narrow.lines.every((l) => l.h >= 40),
    `none at first ("${d0.none ? 'a line says so' : 'no line'}", no Reset all); after meter 2's units and look and supply 1's pin on their cards' backs: ${d1.lines.map((l) => `"${l.text}"`).join(', ')}; the cards: ${set.join(' / ')}; `
      + `with one more instrument in the stored settings and a reload: ${d2.count} lines, among them "${gone.text}", the connected ones without that note; at 390 px no sideways scroll (${narrow.wide} px), buttons ${narrow.lines.map((l) => l.h).join(', ')} px high`);

  // ---- o2: one line's button clears that setting, the card follows, the focus stays in the list -------------------
  await page.click(`[...${DIFFER}.querySelectorAll('li')].find((li) => li.dataset.key === ${JSON.stringify(keys[2])}).querySelector('button')`);
  await sleep(300);
  const d3 = await read();
  const cleared = await card(2);
  const levels3 = await page.eval(`Object.keys(JSON.parse(localStorage.getItem('bench.settings')).levels).sort().join()`);
  // By keyboard: Enter on the button of meter 2's look.
  await page.eval(`[...${DIFFER}.querySelectorAll('li')].find((li) => li.dataset.key === ${JSON.stringify(keys[1])} && li.dataset.differ === 'look').querySelector('button').focus()`);
  await page.key('Enter', 'Enter', 13);
  await sleep(300);
  const d4 = await read();
  const cleared2 = await card(1);
  check('o2 "As …" on a line clears that one setting and the card follows at once',
    d3.count === 3 && d3.lines.every((l) => l.key !== keys[2]) && cleared === before[1] && !levels3.includes(`i:${keys[2]}`) && /^differ-clear:/.test(d3.focus)
      && d4.count === 2 && d4.lines.map((l) => l.name).join() === 'units,units' && /^base screen /.test(cleared2) && /^differ-clear:/.test(d4.focus),
    `"As HMC8042" on supply 1's pins: ${d3.count} lines left, its card ${cleared} (as before: ${before[1]}), its level gone from the stored settings (${levels3}), the focus on a line that is left (${d3.focus}); `
      + `Enter there (meter 2's look): ${d4.count} lines (${d4.lines.map((l) => `${l.key} ${l.name}`).join(', ')}), its card ${cleared2}`);

  // ---- o3: Reset all asks, names the count, Escape keeps, yes clears ---------------------------------------------
  const reset = `${DIFFER}.querySelector('[data-act="differ-reset"]')`;
  await page.click(reset);
  await sleep(250);
  const a1 = await read();
  await page.key('Escape', 'Escape', 27);
  await sleep(250);
  const a2 = await read();
  const open2 = await page.eval(`${SETTINGS} !== null`);
  await page.click(reset);
  await sleep(250);
  const yes = await page.eval(`${DIFFER}.querySelector('[data-act="differ-reset-yes"]').textContent.trim()`);
  await page.click(`${DIFFER}.querySelector('[data-act="differ-reset-yes"]')`);
  await sleep(300);
  const a3 = await read();
  const after = [await card(1), await card(2)];
  const end = await page.eval(`JSON.parse(localStorage.getItem('bench.settings'))`);
  const scopes = Object.keys(end.levels).sort().join();
  check('o3 Reset all asks first, names how many, and clears every instrument\'s own settings',
    /^Clear all 2 own settings of the instruments listed\? This cannot be undone\. Clear 2 Keep them$/.test(a1.ask) && a1.focus === 'differ-reset-no:Keep them' && a1.count === 2
      && open2 && a2.ask === '' && a2.count === 2 && a2.focus === 'differ-reset:Reset all' && yes === 'Clear 2'
      && a3.count === 0 && a3.none && !a3.reset && a3.focus.startsWith('bench-differ-title') && after[0] === before[0] && after[1] === before[1] && scopes === 'm:HMC8012,m:HMC8042',
    `the question: "${a1.ask}", focus on "${a1.focus.split(':')[1]}"; Escape keeps both and the panel open, focus back on "${a2.focus.split(':')[1]}"; "${yes}": ${a3.count} left ("${a3.none ? 'a line says none differs' : 'no line'}"), `
      + `the cards as before (${after.join(' / ')}), the models' settings kept (${scopes})`);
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
  // The redesign: Settings is a view, so the card's Stop is pressed in the Instruments view and the setting read back there.
  const one = await page.eval(`(${front(3)}.querySelector('[role="group"]') || { innerText: '' }).innerText.replace(/\\n/g, ' / ')`);
  await page.key('Escape', 'Escape', 27);
  await sleep(300);
  await openSettings(page);
  await page.click(box);
  await sleep(300);
  await page.click(act(3, 'stop'));
  await until('supply 2 stopped', 3000, () => page.eval(`${PANELS}[3].dataset.logging === undefined`)).catch(() => {});
  const off = await page.eval(`({ asked: ${front(3)}.querySelector('[role="group"]') !== null, logging: ${PANELS}.map((p) => (p.dataset.logging !== undefined ? 1 : 0)).join('') })`);
  await openSettings(page);
  off.disabled = await page.eval(`${minutes}.disabled`);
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
