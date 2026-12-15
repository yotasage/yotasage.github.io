// Instrument control, the page in a browser: the checks of step U5 (r1-r13), the fixes from the review of the
// bench view and the knob that turns. Called by check-deck.mjs: `idleChecks` before anything logs, `reviewChecks`
// in the bench view at 1280 px with four instruments logging, English, light theme. What they check is in
// README.md. (No import from check-deck.mjs: that file imports this one.)

import { sleep, until } from './cdp.mjs';
import { LANGUAGE, SESSION } from './dom.mjs';

const DECK = `document.querySelector('[data-testid="bench-deck"]')`;
const FRONTS = `[...document.querySelectorAll('[data-testid="bench-front"]')]`;
const KEY = (n, id) => `${FRONTS}[${n}].querySelector('[data-key="${id}"]')`;
const RK = (n, id) => `${FRONTS}[${n}].querySelector('[data-rk="${id}"]')`;
const STRIP = (n) => `${FRONTS}[${n}].querySelector('[data-testid="bench-front-msg"]')`;
const ALL_OFF = `document.querySelector('[data-act="all-off"]')`;

/** Per front: the smallest text drawn on it, in px on the page (a drawing's text by its scale), the reading's
 * size and how much of the display's width it takes, and the size of a key. */
const FONTS = `${FRONTS}.map((p) => { let min = 99, worst = '', n = 0; const d = p.querySelector('[data-deck]'); const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) { const e = t.parentElement; if (t.textContent.trim() === '') continue; const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || e.getClientRects().length === 0 || (cs.position === 'absolute' && cs.clipPath !== 'none') || e.closest('[hidden]') !== null) continue;
    const svg = e.closest('svg'); const k = svg !== null && svg.viewBox.baseVal.width > 0 ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width : 1;
    const px = parseFloat(cs.fontSize) * k; n++; if (px < min) { min = px; worst = t.textContent.trim().slice(0, 16); } }
  const v = d.querySelector('[data-live="value"]'); const rd = v ? v.parentElement : null; const scr = d.querySelector('[data-testid="bench-screen"]');
  const others = [...scr.querySelectorAll('*')].filter((e) => rd !== null && !rd.contains(e) && e.getClientRects().length > 0 && e.childElementCount === 0 && e.textContent.trim() !== '').map((e) => parseFloat(getComputedStyle(e).fontSize));
  const key = d.querySelector('[data-key="dcv"], [data-key="ch1"]').getBoundingClientRect();
  return { min, worst, n, w: Math.round(d.getBoundingClientRect().width), reading: rd ? parseFloat(getComputedStyle(rd).fontSize) : 0, next: others.length > 0 ? Math.max(...others) : 0,
    fill: rd ? (v.getBoundingClientRect().width + rd.lastElementChild.getBoundingClientRect().width) / scr.getBoundingClientRect().width : 0, over: rd ? rd.scrollWidth - rd.clientWidth : 0, key: Math.round(key.width) + 'x' + Math.round(key.height) }; })`;
const HEIGHTS = `${FRONTS}.map((p) => Math.round(p.getBoundingClientRect().height * 10) / 10).join()`;
const TURN = (n) => `(() => { const m = new DOMMatrixReadOnly(getComputedStyle(${KEY(n, 'knob')}.firstElementChild).transform); return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI); })()`;
const FOCUS = `(() => { const a = document.activeElement; return a === null ? '' : (a.dataset.rk || a.dataset.act || a.id || a.tagName); })()`;
const said = (n) => `${STRIP(n)}.innerText.replace(/\\s+/g, ' ').trim()`;

/** r10, before anything logs: the session bar, the session's size and the events file say the same. */
export async function idleChecks(page, { check }) {
  const idle = await page.eval(`(() => { const s = ${SESSION}.innerText; const rows = [...document.querySelectorAll('[data-testid="bench-files"] li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim());
    return { idle: /Nothing is being logged\\./.test(s), size: /Written this session/.test(s), rows, download: [...document.querySelectorAll('[data-testid="bench-files"] li button')].map((b) => b.disabled).join() }; })()`);
  const ev = idle.rows.filter((r) => /Events/.test(r) && / open /.test(r));
  check('r10 idle: the session bar, the session\'s size and the events file agree', idle.idle && !idle.size && ev.length === 1 && / open · The events file is finished when logging stops or the page closes\./.test(ev[0]) && !idle.rows.some((r) => /being written/.test(r)),
    `before a start the session bar says "Nothing is being logged." and no "Written this session"; the files list has ${idle.rows.length} row(s): "${(ev[0] ?? '').slice(0, 150)}" (not "being written")`);
}

export async function reviewChecks(page, { check, shots, fronts, press, setDensity, posted }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  const key = (k, code, vk) => page.key(k, code, vk);
  await page.eval(`scrollTo(0, 0)`);

  // ---- r1: "All outputs off" is plainly not there yet ---------------------------------------------------------------
  const off0 = await page.eval(`(() => { const b = ${ALL_OFF}; const cs = getComputedStyle(b); const w = document.querySelector('[data-testid="bench-alloff-msg"]'); const c = cs.borderTopColor.match(/[\\d.]+/g).map(Number);
    return { label: b.innerText.replace(/\\s+/g, ' ').trim(), aria: b.getAttribute('aria-disabled'), disabled: b.disabled, style: cs.borderTopStyle, red: c[0] > c[1] * 1.6 && c[0] > c[2] * 1.6, icon: b.querySelector('svg') !== null, weight: cs.fontWeight, why: getComputedStyle(w).display, h: ${DECK}.getBoundingClientRect().height }; })()`);
  await page.click(ALL_OFF);
  await sleep(150);
  const off1 = await page.eval(`(() => { const w = document.querySelector('[data-testid="bench-alloff-msg"]'); return { why: getComputedStyle(w).display, text: w.innerText, pos: getComputedStyle(w).position, h: ${DECK}.getBoundingClientRect().height, described: ${ALL_OFF}.getAttribute('aria-describedby') === w.id }; })()`);
  await key('Escape', 'Escape', 27);
  await page.eval(`document.activeElement.blur()`);
  await sleep(100);
  const off2 = await page.eval(`getComputedStyle(document.querySelector('[data-testid="bench-alloff-msg"]')).display`);
  check('r1 "All outputs off" is drawn as not there yet', off0.label === 'All outputs off (not yet)' && off0.aria === 'true' && !off0.disabled && off0.style === 'solid' && !off0.red && !off0.icon && off0.why === 'none'
    && off1.why === 'block' && off1.pos === 'absolute' && off1.described && /does nothing yet/.test(off1.text) && off1.h === off0.h && off2 === 'none',
    `label "${off0.label}", aria-disabled ${off0.aria} and focusable, border ${off0.style} and not red, no icon, weight ${off0.weight}; a press opens "${off1.text.slice(0, 70)}…" over the page (the bench as high as before: ${off1.h} px), Escape and leaving it close it`);

  // ---- r2, r11: the default density, the smallest text and the reading, in each density ------------------------------
  const fonts = {};
  for (const [name, w, d] of [['one', 1280, 'one'], ['two', 1280, 'two'], ['single', 1280, 'single'], ['two@1600', 1600, 'two'], ['one@1024', 1024, 'one']]) {
    await page.size(w, 900);
    await setDensity(d);
    fonts[name] = await page.eval(FONTS);
  }
  await page.size(1280, 900);
  await setDensity('one');
  const F = Object.keys(fonts);
  const all = F.flatMap((k) => fonts[k]);
  const meters = F.flatMap((k) => fonts[k].filter((f) => f.reading > 0));
  check('r2 no text on a front under 10 px, and the reading fills its display', all.every((f) => f.min >= 10 && f.n >= 40) && meters.every((f) => f.fill >= 0.8 && f.over <= 0 && f.reading >= 2.5 * f.next) && fonts.one[0].reading >= 40,
    F.map((k) => `${k}: front ${fonts[k][0].w} px, smallest text ${Math.min(...fonts[k].map((f) => f.min)).toFixed(1)} px ("${fonts[k].reduce((a, b) => (a.min <= b.min ? a : b)).worst}"), keys ${fonts[k][0].key} px, reading ${fonts[k][0].reading.toFixed(0)} px = ${(100 * fonts[k][0].fill).toFixed(0)} % of the display's width, ${(fonts[k][0].reading / fonts[k][0].next).toFixed(1)} × the next largest text on it`).join('; ') + ' (10 px wanted; under 680 px of its own width a front flows, as two per row at 1280 px do)');
  check('r11 one at a time is the largest front', fonts.single[0].w > fonts.one[0].w && fonts.one[0].w > fonts.two[0].w,
    `at 1280 px: one at a time ${fonts.single[0].w} px, one per row ${fonts.one[0].w} px, two per row ${fonts.two[0].w} px; the details are a closed panel under the front (d6, d7)`);

  // ---- r3: colour says a key's state, a shape its kind ---------------------------------------------------------------
  const looks = await page.eval(`(() => { const bg = (e) => getComputedStyle(e).backgroundColor; const tick = (e) => getComputedStyle(e, '::after').content !== 'none'; const lamp = (e) => { const i = [...e.querySelectorAll('i')].pop(); return i ? Math.round(i.getBoundingClientRect().width) : 0; };
    const m = ${FRONTS}[0], s = ${FRONTS}[2], q = (f, id) => f.querySelector('[data-key="' + id + '"]');
    return { dcv: bg(q(m, 'dcv')), acv: bg(q(m, 'acv')), meas: bg(q(m, 'meas')), help: bg(q(m, 'help')), ch1: bg(q(s, 'ch1')), ch2: bg(q(s, 'ch2')), out1: bg(q(s, 'out1')), out2: bg(q(s, 'out2')), master: bg(q(s, 'master')), user: bg(q(s, 'user1')),
      ticks: [tick(q(m, 'meas')), tick(q(m, 'help')), tick(q(s, 'ch1')), tick(q(m, 'dcv')), tick(q(s, 'master'))].join(), lamps: [lamp(q(m, 'dcv')), lamp(q(m, 'acv')), lamp(q(s, 'master')), lamp(q(s, 'out2'))].join(), lit: [...m.querySelectorAll('[data-key][data-lit]')].map((k) => k.dataset.key).join() + ' / ' + [...s.querySelectorAll('[data-key][data-lit]')].map((k) => k.dataset.key + ':' + k.dataset.lit).join(),
      radius: [getComputedStyle(q(s, 'master')).borderTopLeftRadius, getComputedStyle(q(s, 'user1')).borderTopLeftRadius].join(' / '), setup: getComputedStyle(q(m, 'setup')).borderTopStyle }; })()`);
  const lampW = looks.lamps.split(',').map(Number);
  check('r3 a fill says a key is lit, a shape says its kind', looks.acv === looks.meas && looks.meas === looks.help && looks.user === looks.ch2 && looks.dcv !== looks.acv && looks.ch1 !== looks.ch2 && looks.out1 !== looks.out2 && looks.master !== looks.user
    && looks.ticks === 'true,true,true,false,false' && lampW[0] > lampW[1] * 2 && lampW[2] > lampW[3] * 2 && looks.setup === 'dashed' && /dcv/.test(looks.lit),
    `unlit view keys (MEAS, HELP, CH2) have the cap's own colour (${looks.meas}) and a corner tick; lit keys are filled (DC V ${looks.dcv}, CH1 ${looks.ch1}, CH1 ON/OFF ${looks.out1}, MASTER ${looks.master}) and their light is long (${lampW[0]} px against ${lampW[1]} px; MASTER ${lampW[2]} against ${lampW[3]}); output keys are rounder (${looks.radius}); a local key has a broken edge; lit now: ${looks.lit}`);

  // ---- r4, r5: one legend, a short answer, and nothing moves (two per row: a front has a neighbour in its row) --------
  await setDensity('two');
  const legend = await page.eval(`({ bar: document.querySelectorAll('[data-testid="bench-deck-legend"]').length, text: (document.querySelector('[data-testid="bench-deck-legend"]') || { innerText: '' }).innerText.replace(/\\s+/g, ' ').trim(), inFronts: ${FRONTS}.filter((p) => /this page only|read-only/.test(p.innerText)).length, strips: ${FRONTS}.map((p) => getComputedStyle(p.querySelector('[data-testid="bench-front-msg"]')).backgroundColor).join('|'), said: ${FRONTS}.map((p) => p.querySelector('[data-testid="bench-front-msg"]').innerText.trim()).join('') })`);
  const h = [await page.eval(HEIGHTS)];
  await press(0, 'dci');
  const short = await page.eval(said(0));
  h.push(await page.eval(HEIGHTS));
  await press(0, 'page');
  h.push(await page.eval(HEIGHTS));
  await press(0, 'page');
  await press(0, 'meas');
  await press(0, 'stats');
  await sleep(400);
  const long = await page.eval(`(() => { const s = ${STRIP(0)}; const p = s.querySelector('p'); return { more: s.querySelector('[data-act="msg-more"]') !== null, lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)), strip: s.getBoundingClientRect().height }; })()`);
  h.push(await page.eval(HEIGHTS));
  await page.click(`${STRIP(0)}.querySelector('[data-act="msg-more"]')`);
  await sleep(200);
  const open = await page.eval(`(() => { const s = ${STRIP(0)}; const p = s.querySelector('p'); return { expanded: s.querySelector('[data-act="msg-more"]').getAttribute('aria-expanded'), lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)), strip: s.getBoundingClientRect().height, pos: getComputedStyle(s).position }; })()`);
  h.push(await page.eval(HEIGHTS));
  await shot('u5-more-open');
  await page.click(`${STRIP(0)}.querySelector('[data-act="msg-clear"]')`);
  await press(0, 'stats');
  await press(0, 'back');
  await press(1, 'page');
  await press(1, 'link');
  await until('meter 2 given back', 6000, () => page.eval(`${FRONTS}[1].dataset.status === 'paused'`));
  await sleep(1200);
  h.push(await page.eval(HEIGHTS));
  const gave = (await fronts())[1];
  const count = (text, re) => (text.match(re) || []).length;
  await press(1, 'link');
  await until('meter 2 read again', 6000, () => page.eval(`${FRONTS}[1].dataset.status === 'connected'`));
  await press(1, 'page');
  await sleep(300);
  h.push(await page.eval(HEIGHTS));
  await setDensity('one');
  check('r4 one legend in the bar, a strip only after a press, a short answer', legend.bar === 1 && /View key/.test(legend.text) && /Control key/.test(legend.text) && /read-only/.test(legend.text) && legend.inFronts === 0 && legend.said === '' && /^(rgba\(0, 0, 0, 0\)\|?)+$/.test(legend.strips)
    && /^Control key ?DC I: measures DC current\. Not sent \(read-only\)\. ?Clear$/.test(short),
    `the legend stands once, in the bench's bar ("${legend.text.slice(0, 90)}…"), and in no front; before a press the four strips are empty and have no background; DC I answers "${short}"`);
  check('r5 a front is as high after a key, Stats, "more" and given back as before', new Set(h).size === 1 && long.more && long.lines === 2 && open.expanded === 'true' && open.lines > 2 && open.strip > long.strip && open.pos === 'absolute',
    `two per row, heights of the four fronts ${h[0]} px: the same before, after a control key, a view key, Stats on (its answer held to ${long.lines} lines with "more"), "more" opened (${open.lines} lines in a strip of ${Math.round(open.strip)} px laid over what is under it), given back, and taken again (${new Set(h).size} different set(s) of heights in ${h.length} readings)`);
  check('r6 reading paused: said once round the front, and "Paused" on its display (D61: the link, never Local)', count(gave.text, /Reading paused/gi) === 1 && gave.link === 'Paused' && gave.plate === '' && !/log has a gap/.test(gave.text),
    `the banner says "Reading paused…" ${count(gave.text, /Reading paused/gi)} time(s) in the front's text, the display says "${gave.link}" with no plate, and no paragraph stands under the front`);

  // ---- r7, r8: one tab stop, the arrow keys, the skip button; HELP and the local keys ----------------------------------
  const stops = await page.eval(`${FRONTS}.map((p) => [...p.querySelectorAll('[data-deck] button')].filter((b) => b.tabIndex >= 0 && !b.disabled).length).join()`);
  await page.eval(`${RK(0, 'dcv')}.focus()`);
  const walk = [];
  for (const [k, vk] of [['ArrowRight', 39], ['ArrowDown', 40], ['ArrowLeft', 37], ['ArrowLeft', 37], ['ArrowUp', 38], ['End', 35], ['Home', 36]]) { await key(k, k, vk); walk.push(await page.eval(FOCUS)); }
  await page.eval(`${RK(0, 'aci')}.focus()`);
  await key('ArrowRight', 'ArrowRight', 39); await key('ArrowRight', 'ArrowRight', 39);
  const toSide = await page.eval(FOCUS);
  const stop1 = await page.eval(`[...${FRONTS}[0].querySelectorAll('[data-deck] button')].filter((b) => b.tabIndex >= 0).map((b) => b.dataset.rk).join()`);
  await page.eval(`${RK(0, 'setup')}.focus()`);
  await key('Enter', 'Enter', 13);
  await sleep(150);
  const setup = await page.eval(`({ said: ${said(0)}, kind: ${STRIP(0)}.dataset.said, aria: ${RK(0, 'setup')}.getAttribute('aria-disabled'), disabled: ${RK(0, 'setup')}.disabled })`);
  await press(0, 'help');
  const helpOn = await page.eval(`({ pressed: ${KEY(0, 'help')}.getAttribute('aria-pressed'), said: ${said(0)} })`);
  await press(0, 'standby');
  const power = await page.eval(said(0));
  await press(0, 'help');
  const helpOff = await page.eval(`({ pressed: ${KEY(0, 'help')}.getAttribute('aria-pressed'), said: ${said(0)} })`);
  await page.eval(`document.querySelector('[data-act="skip-fronts"]').focus()`);
  const skipShown = await page.eval(`(() => { const b = document.querySelector('[data-act="skip-fronts"]'); const r = b.getBoundingClientRect(); return { text: b.textContent, w: r.width, h: r.height }; })()`);
  await key('Enter', 'Enter', 13);
  await sleep(200);
  const skipped = await page.eval(`({ focus: ${FOCUS}, top: Math.round(document.getElementById('bench-files').getBoundingClientRect().top) })`);
  await page.eval(`scrollTo(0, 0)`);
  check('r7 a front\'s keys are one tab stop, the arrow keys move among them, and a button skips the fronts', stops === '1,1,1,1' && walk.join() === 'acv,aci,dci,s3,s2,knob,s1' && toSide === 'save' && stop1 === 'save' && skipShown.text === 'Skip the instruments' && skipShown.w > 40 && skipShown.h >= 30 && skipped.focus === 'bench-files' && skipped.top < 900,
    `tab stops among the keys of each front: ${stops} (28 before); from DC V: Right, Down, Left, Left, Up, End, Home go to ${walk.join(', ')}; from AC I two Right reach ${toSide}, which is then the front's tab stop (${stop1}); "${skipShown.text}" shows on focus (${Math.round(skipShown.w)} × ${Math.round(skipShown.h)} px) and Enter puts the focus on the files list (${skipped.focus}, ${skipped.top} px from the window's top)`);
  check('r8 HELP is a toggle that says it is on, and local keys explain themselves', setup.aria === 'true' && !setup.disabled && setup.kind === 'local' && /^Instrument only ?SETUP: opens the instrument’s own settings.*Works at the instrument only\./.test(setup.said)
    && helpOn.pressed === 'true' && /^HELP ?Help is on: press any key/.test(helpOn.said) && /^HELP ?Instrument only ?POWER: switches the instrument between standby and on\. Works at the instrument only\./.test(power) && helpOff.pressed === 'false' && /help is off/.test(helpOff.said),
    `SETUP (aria-disabled, not disabled) answers Enter with "${setup.said.slice(0, 110)}…"; HELP has aria-pressed ${helpOn.pressed} and the strip says "${helpOn.said.slice(0, 60)}…"; POWER then says "${power.slice(0, 90)}…"; HELP again: aria-pressed ${helpOff.pressed}`);

  // ---- r13: the knob turns, on the page only -------------------------------------------------------------------------
  await page.click(`${STRIP(0)}.querySelector('[data-act="msg-clear"]')`);
  const kb = await page.eval(`(() => { ${KEY(0, 'knob')}.scrollIntoView({ block: 'center' }); const r = ${KEY(0, 'knob')}.getBoundingClientRect(); const k = ${KEY(0, 'knob')}; return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width * 0.3, role: k.getAttribute('role'), name: k.getAttribute('aria-label'), about: (k.getAttribute('aria-describedby') || '').split(' ').map((id) => document.getElementById(id).textContent).join(' ') }; })()`);
  const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseWheel' ? 'none' : 'left', buttons: type === 'mouseMoved' && extra.modifiers === undefined && extra.held ? 1 : 0, clickCount: type === 'mouseWheel' ? 0 : 1, deltaX: extra.deltaX, deltaY: extra.deltaY, modifiers: extra.modifiers });
  const sent0 = await posted();
  const hk = [await page.eval(HEIGHTS)];
  const a0 = await page.eval(TURN(0));
  await mouse('mouseMoved', kb.x + kb.r, kb.y);
  await mouse('mousePressed', kb.x + kb.r, kb.y);
  for (let a = 3; a <= 93; a += 3) await mouse('mouseMoved', kb.x + kb.r * Math.cos((a * Math.PI) / 180), kb.y + kb.r * Math.sin((a * Math.PI) / 180), { held: true });
  await mouse('mouseReleased', kb.x + kb.r * Math.cos((93 * Math.PI) / 180), kb.y + kb.r * Math.sin((93 * Math.PI) / 180));
  await sleep(300);
  const a1 = await page.eval(TURN(0));
  const dragSaid = await page.eval(said(0));
  hk.push(await page.eval(HEIGHTS));
  await page.eval(`document.activeElement.blur()`);
  const y0 = await page.eval(`scrollY`);
  await mouse('mouseWheel', kb.x, kb.y, { deltaX: 0, deltaY: 120 });
  await sleep(400);
  const plain = await page.eval(`({ y: scrollY, a: ${TURN(0)} })`);
  await page.eval(`scrollTo(0, ${y0})`);
  await sleep(200);
  for (let i = 0; i < 3; i++) { await mouse('mouseWheel', kb.x, kb.y, { deltaX: 0, deltaY: -120, modifiers: 2 }); await sleep(120); }
  await sleep(400);
  const ctrl = await page.eval(`({ y: scrollY, a: ${TURN(0)}, zoom: devicePixelRatio })`);
  await page.eval(`${KEY(0, 'knob')}.focus()`);
  await key('Enter', 'Enter', 13);
  await sleep(150);
  const turning = await page.eval(`({ on: ${KEY(0, 'knob')}.hasAttribute('data-turning'), pressed: ${KEY(0, 'knob')}.getAttribute('aria-pressed'), said: ${said(0)} })`);
  await key('ArrowLeft', 'ArrowLeft', 37); await key('ArrowLeft', 'ArrowLeft', 37);
  await sleep(300);
  const keys = await page.eval(`({ a: ${TURN(0)}, focus: ${FOCUS}, said: ${said(0)} })`);
  await key('Escape', 'Escape', 27);
  await key('ArrowLeft', 'ArrowLeft', 37);
  await sleep(150);
  const left = await page.eval(`({ focus: ${FOCUS}, on: ${KEY(0, 'knob')}.hasAttribute('data-turning') })`);
  hk.push(await page.eval(HEIGHTS));
  const norm = (d) => ((d % 360) + 540) % 360 - 180;
  check('r13 the knob turns by a drag, Ctrl and the wheel, and the arrow keys; a plain wheel scrolls the page', norm(a1 - a0) === 90 && /^Control key ?Knob: sets the selected value\. Not sent \(read-only\)\. ?Clear$/.test(dragSaid) && plain.a === a1 && plain.y > y0 && norm(ctrl.a - a1) === 45 && ctrl.y === y0
    && turning.on && turning.pressed === 'true' && /turning: the arrow keys turn it a step; Escape leaves/.test(turning.said) && norm(keys.a - ctrl.a) === -30 && keys.focus === 'knob' && /sets the selected value\. Not sent/.test(keys.said) && left.focus === 'left' && !left.on
    && kb.role === null && kb.name === 'Knob' && /Not sent \(read-only\)/.test(kb.about) && new Set(hk).size === 1 && (await posted()) === sent0,
    `a quarter circle (93°) dragged round the knob turns its mark ${norm(a1 - a0)}° in steps of 15° and the strip answers once: "${dragSaid}"; a plain wheel over it scrolls the page (${y0} to ${plain.y} px) and leaves it at ${plain.a}°; three notches with Ctrl turn it ${norm(ctrl.a - a1)}° and the page stays; Enter on the focused knob starts turning ("${turning.said.slice(0, 70)}…"), two Left turn it ${norm(keys.a - ctrl.a)}° with the focus still on the knob, Escape ends it and Left then goes to the ${left.focus} arrow; a button named "${kb.name}" (no slider role) described as "${kb.about.slice(0, 80)}…"; the fronts as high as before; nothing posted to the worker`);

  // ---- r12: what is drawn on the instrument is English in Norwegian too -----------------------------------------------
  await page.eval(`scrollTo(0, 0)`);
  await page.click(LANGUAGE);
  await sleep(600);
  await press(0, 'dci');
  const nb = await page.eval(`(() => { const p = ${FRONTS}[0], s = ${FRONTS}[2], d = p.querySelector('[data-deck]'); const txt = (e) => e.innerText.replace(/\\s+/g, ' ').trim();
    return { screen: txt(d.querySelector('[data-testid="bench-screen"]')), soft: [...d.querySelectorAll('ol li')].map(txt).join('|'), title: d.querySelector('p[aria-hidden="true"]').textContent, supply: txt(s.querySelector('[data-testid="bench-screen"]')),
      said: txt(p.querySelector('[data-testid="bench-front-msg"]')), bar: txt(${DECK}.firstElementChild), state: txt(p.querySelector('[role="status"]')), label: p.querySelector('[data-key="knob"]').getAttribute('aria-label') }; })()`);
  await page.click(`${STRIP(0)}.querySelector('[data-act="msg-clear"]')`);
  await page.click(LANGUAGE);
  await sleep(600);
  check('r12 Norwegian: the display, the soft keys and the legends are the instrument\'s own English; what stands round them is Norwegian', /Slow/.test(nb.screen) && /Trig: Auto/.test(nb.screen) && /Reading/.test(nb.screen) && !/Remote|Local/.test(nb.screen) && /Log\b/.test(nb.screen) && /Range:/.test(nb.screen) && /Null: off/.test(nb.screen) && /just now/.test(nb.screen)
    && !/Lokal|Leser|Fjernstyrt|Logg|Område|akkurat|av\b/.test(nb.screen) && /Output on/.test(nb.supply) && /Set /.test(nb.supply) && !/Utgang|Satt/.test(nb.supply) && nb.soft === 'Auto Range off|Range Up|Range Down|2nd Function|PAGE 1|2' && /Digital multimeter/i.test(nb.title)
    && /^Styretast ?DC I: måler likestrøm\. Ikke sendt \(bare lesing\)\. ?Fjern$/.test(nb.said) && /Paneler/.test(nb.bar) && /Alle utganger av \(kommer\)/.test(nb.bar) && nb.state !== '' && !/^Connected/.test(nb.state) && nb.label === 'Dreieknapp',
    `in Bokmål the meter's display reads "${nb.screen.slice(0, 90)}", its soft keys "${nb.soft}", the plate "${nb.title}", the supply's display "${nb.supply.slice(0, 40)}…"; round them: the bar "${nb.bar.slice(0, 70)}…", the state "${nb.state}", the strip "${nb.said}", the knob's name "${nb.label}"`);

  // ---- r9: a phone gets to the first reading within 700 px ---------------------------------------------------------------
  await page.size(390, 844, true);
  await setDensity('single');
  await page.eval(`scrollTo(0, 0)`);
  await sleep(500);
  const ph = await page.eval(`(() => { const q = (s) => document.querySelector(s); const box = (e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), h: Math.round(r.height), shown: e.getClientRects().length > 0 }; };
    const v = q('[data-testid="bench-front"] [data-live="value"]'); const strip = q('[data-testid="bench-log-strip"]'); const sr = strip.getBoundingClientRect();
    return { value: box(v), tab: box(q('[data-live^="tab:"]')), manage: box(q('[data-act="manage"]')), manageOpen: q('[data-act="manage"]').getAttribute('aria-expanded'), add: [...q('[data-testid="bench-connect"]').querySelectorAll('button')].filter((b) => b.getClientRects().length > 0).map((b) => b.textContent.trim()).join(),
      tips: box(q('[data-act="session-tips"]')), hints: q('[data-testid="bench-joins"]') !== null && q('[data-testid="bench-joins"]').getClientRects().length > 0, session: box(q('[data-testid="bench-session"]')), connect: box(q('[data-testid="bench-connect"]')),
      strip: { text: strip.innerText.replace(/\\s+/g, ' ').trim(), top: Math.round(sr.top), bottom: Math.round(sr.bottom), h: Math.round(sr.height), pos: getComputedStyle(strip).position, stop: Math.round(strip.querySelector('button').getBoundingClientRect().height) }, inner: innerHeight, pad: document.documentElement.style.scrollPaddingBottom }; })()`);
  await shot('u5-phone-top');
  await page.click(`document.querySelector('[data-act="manage"]')`);
  await page.click(`document.querySelector('[data-act="session-tips"]')`);
  await sleep(200);
  const phOpen = await page.eval(`({ buttons: [...document.querySelector('[data-testid="bench-connect"]').querySelectorAll('button')].filter((b) => b.getClientRects().length > 0).length, hints: document.querySelector('[data-testid="bench-joins"]').getClientRects().length > 0, sw: document.documentElement.scrollWidth })`);
  await page.eval(`${RK(0, 'trig')}.focus()`);
  await sleep(300);
  const covered = await page.eval(`(() => { const k = ${RK(0, 'trig')}.getBoundingClientRect(); const s = document.querySelector('[data-testid="bench-log-strip"]').getBoundingClientRect(); return { key: Math.round(k.bottom), strip: Math.round(s.top) }; })()`);
  await page.click(`document.querySelector('[data-act="manage"]')`);
  await page.click(`document.querySelector('[data-act="session-tips"]')`);
  await page.size(1280, 900);
  await setDensity('one');
  const wide = await page.eval(`({ strip: document.querySelector('[data-testid="bench-log-strip"]').getClientRects().length, manage: document.querySelector('[data-act="manage"]').getClientRects().length, hints: document.querySelector('[data-testid="bench-joins"]').getClientRects().length > 0 })`);
  check('r9 a phone: the first reading within 700 px, the bars folded, a strip with the time and Stop all', ph.value.bottom <= 700 && ph.manageOpen === 'false' && ph.add === 'Manage' && !ph.hints && phOpen.buttons >= 6 && phOpen.hints && phOpen.sw <= 390
    && /^Logging \d+:\d\d(:\d\d)? ?Stop all$/.test(ph.strip.text) && ph.strip.pos === 'sticky' && ph.strip.bottom === ph.inner && ph.strip.h <= 64 && ph.strip.stop >= 44 && ph.pad === '72px' && covered.key <= covered.strip && wide.strip === 0 && wide.manage === 0 && wide.hints,
    `at 390 × 844 while logging: the first front's reading ends ${ph.value.bottom} px down (1 489 px before; the first tab's reading at ${ph.tab.top} px); the Instruments bar is ${ph.connect.h} px with only "${ph.add}" (opened: ${phOpen.buttons} buttons), the session bar ${ph.session.h} px with its note and advice on a button (opened: shown); the strip "${ph.strip.text}" is ${ph.strip.h} px at the window's bottom (Stop all ${ph.strip.stop} px high) and a focused key ends at ${covered.key} px, above the strip's top at ${covered.strip} px; at 1280 px no strip and no Manage button, the advice in sight`);
}
