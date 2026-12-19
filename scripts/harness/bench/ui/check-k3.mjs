// Instrument control, the page in a browser: the checks of step K3 (q1–q6, and BL526's q7–q8), the console, nicknames, "Stop the
// stream" and Connect on load. Called by check.mjs after the bench view's checks (and alone with `--k3`). Its own
// recorder (`window.__k3`, wrapping `Worker.prototype.postMessage` before the page's scripts run) keeps the commands
// the page posts that these checks are about, so "nothing reached the worker" is read, not assumed. The simulated
// bench's two test forms come from the page's hash: `#sim-stream` (the second meter left streaming) and `#sim-idle`
// (added, not connected). Nothing is sent to a real instrument.

import { readFileSync } from 'node:fs';
import { sleep, until } from './cdp.mjs';
import { fill, openSettings } from './check-view.mjs';
import { CONTRAST } from './check-x4.mjs';
import { LANGUAGE, OVERFLOW, PANELS, THEME_GROUP } from './dom.mjs';

/** BL526: a driver's console list as its source file writes it (the block after `console: new Set([` in the meter's
 * file, `const CONSOLE … = new Set([` in the supply's), read here so q7 compares the page with the driver, not with
 * itself. A spread of a list of its own (`...SENSOR_CONSOLE`, BL566a) is read from the driver file that exports it
 * (`export const SENSOR_CONSOLE = [`), in place. */
const driverText = (file) => readFileSync(new URL(`../../../../lib/bench/drivers/${file}`, import.meta.url), 'utf8');
function listAt(text, from, files) {
  let depth = 0;
  let end = text.indexOf('[', from);
  for (; end < text.length; end++) {
    if (text[end] === '[') depth++;
    else if (text[end] === ']' && --depth === 0) break;
  }
  const out = [];
  for (const m of text.slice(from, end).matchAll(/'([^']+)'|\.\.\.([A-Z_][A-Z0-9_]*)/g)) {
    if (m[1] !== undefined) { out.push(m[1]); continue; }
    const at = files.map((f) => [f, driverText(f)]).find(([, t]) => t.includes(`export const ${m[2]} = [`));
    if (at === undefined) throw new Error(`q7: no list ${m[2]} in the drivers`);
    out.push(...listAt(at[1], at[1].indexOf(`export const ${m[2]} = [`), files));
  }
  return out;
}
function consoleList(file, start) {
  const text = driverText(file);
  return listAt(text, text.indexOf(start), [file, file.replace('.ts', 'sensor.ts')].filter((f) => { try { driverText(f); return true; } catch { return false; } }));
}

const RECORD = `(() => { const sent = []; window.__k3 = sent; const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    try { if (m !== null && typeof m === 'object' && ['console', 'nickname', 'streamStop', 'connect', 'simulate'].includes(m.type)) sent.push({ type: m.type, key: m.key ?? null, line: m.line ?? null, name: m.name ?? null, port: m.port ?? null, test: m.test ?? null }); } catch {}
    return post.call(this, m, ...rest); }; })()`;
const K3 = `(window.__k3 || [])`;
const CARD = (n) => `${PANELS}[${n}]`;
const IN = (n, sel) => `${CARD(n)}.querySelector('${sel}')`;
const VIEW = (v) => `document.querySelector('[data-act="page-view"] [data-view="${v}"]')`;
const FRONTS = `[...document.querySelectorAll('[data-testid="bench-front"]')]`;
const TABS = `[...document.querySelectorAll('[data-testid="bench-deck"] [role="tab"]')]`;
const BOX = `document.querySelector('#bench-set-connect-on-load input')`;
const STREAMING = `document.querySelector('li[data-status="streaming"]')`;
const STOP = `document.querySelector('[data-act="stream-stop"]')`;
const LAST = (n) => `(() => { const l = ${IN(n, '[data-testid="bench-console-log"]')}; const li = l && l.lastElementChild; if (!li) return null;
  const r = li.querySelector('[data-reply]'); return { kind: li.dataset.kind, text: r ? r.textContent : li.textContent, meta: li.querySelector('div').textContent, n: l.children.length, field: ${IN(n, '[data-act="console-line"]')}.value }; })()`;
const SAID = (n) => `(() => { const e = ${IN(n, '[data-testid="bench-console"] [data-said="refused"], [data-testid="bench-console"] [data-said="failed"]')}; return e ? e.dataset.said + ': ' + e.textContent : ''; })()`;
const posted = (page, type) => page.eval(`${K3}.filter((m) => m.type === '${type}')`);

async function at(page, hash) {
  await page.eval(`history.replaceState(null, '', location.pathname + '${hash}')`);
  await page.send('Page.reload', {});
  await sleep(300);
}

async function back(page, n) {
  if (await page.eval(`${CARD(n)}.dataset.face === 'back'`)) return;
  await page.click(IN(n, '[data-act="flip"]'));
  await until(`card ${n + 1}'s back`, 3000, () => page.eval(`${CARD(n)}.dataset.face === 'back' && ${IN(n, '[data-testid="bench-console"]')} !== null`));
}

async function ask(page, n, line) {
  await fill(page, IN(n, '[data-act="console-line"]'), line);
  await page.click(IN(n, '[data-act="console-send"]'));
}

export async function k3Checks(page, { check, boot, shots }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  await page.size(1280, 900);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
  await page.eval(`localStorage.removeItem('bench.settings')`);
  await at(page, '#sim');
  await boot(page);

  // ---- q1: the console answers a query on a meter and on a supply --------------------------------------------------
  // The redesign: one inspector at a time, so the meter is asked and read before the supply's details open.
  await back(page, 0);
  await ask(page, 0, '*IDN?');
  await until('the meter\'s answer', 5000, () => page.eval(`${LAST(0)} !== null`));
  const m = await page.eval(LAST(0));
  await back(page, 2);
  await ask(page, 2, ' *idn? ');
  await until('the supply\'s answer', 5000, () => page.eval(`${LAST(2)} !== null`));
  const s = await page.eval(LAST(2));
  const sent1 = await posted(page, 'console');
  check('q1 the console answers a query on a meter and a supply', m.kind === 'reply' && /^HAMEG,HMC8012,SIM0001,/.test(m.text) && /\d\d:\d\d:\d\d\.\d{3}/.test(m.meta) && /ms/.test(m.meta) && m.field === ''
    && s.kind === 'reply' && /^Rohde&Schwarz,HMC8042,SIM0003,/.test(s.text) && sent1.length === 2 && sent1[0].line === '*IDN?' && /^HMC8012:/.test(sent1[0].key) && /^HMC8042:/.test(sent1[1].key),
    `meter 1: "${m.text}" (${m.meta.replace(/\s+/g, ' ')}), the field emptied; supply 1: "${s.text}"; ${sent1.length} console commands posted: ${sent1.map((c) => `${c.key} "${c.line}"`).join(', ')}`);

  // ---- q2: a write, a MEAS query and a ";" line are refused in words and never posted; the list is the worker's ------
  const n0 = (await posted(page, 'console')).length;
  await back(page, 0);
  await ask(page, 0, 'MEAS:VOLT?');
  await until('the MEAS refusal', 3000, () => page.eval(`${SAID(0)} !== ''`));
  const r1 = await page.eval(`({ said: ${SAID(0)}, field: ${IN(0, '[data-act="console-line"]')}.value })`);
  await ask(page, 0, '*RST;*IDN?');
  await until('the ";" refusal', 3000, () => page.eval(`/One query per line/.test(${SAID(0)})`));
  const r2 = await page.eval(`({ said: ${SAID(0)}, field: ${IN(0, '[data-act="console-line"]')}.value })`);
  await ask(page, 0, 'SYST:TIME 1,2,3');
  await until('the write\'s refusal', 3000, () => page.eval(`/is not a query/.test(${SAID(0)})`));
  const r3 = await page.eval(SAID(0));
  const n1 = (await posted(page, 'console')).length;
  await ask(page, 0, 'FOO:BAR?');
  await until('the worker\'s refusal', 4000, () => page.eval(`/list of read-only queries/.test(${SAID(0)})`));
  const r4 = await page.eval(SAID(0));
  const n2 = await posted(page, 'console');
  const answers = await page.eval(`${IN(0, '[data-testid="bench-console-log"]')}.children.length`);
  // Up and Down: the lines sent, newest first, and back to what was being typed.
  await fill(page, IN(0, '[data-act="console-line"]'), 'SYST:');
  await page.eval(`${IN(0, '[data-act="console-line"]')}.focus()`);
  const seq = [];
  for (const [k, vk] of [['ArrowUp', 38], ['ArrowUp', 38], ['ArrowUp', 38], ['ArrowDown', 40], ['ArrowDown', 40], ['ArrowDown', 40]]) {
    await page.key(k, k, vk);
    await sleep(120);
    seq.push(await page.eval(`${IN(0, '[data-act="console-line"]')}.value`));
  }
  check('q2 refused lines say why in words and are never posted; Up and Down recall the lines sent', /^refused: Not sent\. MEAS queries are never sent/.test(r1.said) && r1.field === 'MEAS:VOLT?' && /^refused: Not sent\. One query per line/.test(r2.said) && r2.field === '*RST;*IDN?'
    && /^refused: Not sent\. "SYST:TIME 1,2,3" is not a query/.test(r3) && n1 === n0 && n2.length === n0 + 1 && n2[n2.length - 1].line === 'FOO:BAR?' && /^refused: Not sent\. "FOO:BAR\?" is not on this instrument's list/.test(r4) && answers === 1
    && seq.join('|') === 'FOO:BAR?|*IDN?|*IDN?|FOO:BAR?|SYST:|SYST:',
    `MEAS:VOLT? "${r1.said}" (kept in the field), *RST;*IDN? "${r2.said}", SYST:TIME 1,2,3 "${r3}": ${n1 - n0} posted; FOO:BAR? posted and refused by the worker: "${r4}"; answers shown ${answers}; Up ×3, Down ×3 from "SYST:": ${seq.join(' → ')}`);

  // ---- q3: a nickname on the card, the front, the tab, the details and the diagnostics; kept after a reload ----------
  const nk0 = (await posted(page, 'nickname')).length;
  await fill(page, IN(0, '[data-act="nick-field"]'), 'x;y');
  await page.click(IN(0, '[data-act="nick-save"]'));
  await until('the name refused', 3000, () => page.eval(`${IN(0, '[data-testid="bench-nickname"] [data-said="refused"]')} !== null`));
  const bad = await page.eval(`${IN(0, '[data-testid="bench-nickname"] [data-said="refused"]')}.textContent`);
  const nk1 = (await posted(page, 'nickname')).length;
  await fill(page, IN(0, '[data-act="nick-field"]'), '  Left meter ');
  await page.click(IN(0, '[data-act="nick-save"]'));
  await until('the name on the card', 4000, () => page.eval(`(${IN(0, 'header [data-testid="bench-nick"]')} || {}).textContent === 'Left meter'`));
  const card = await page.eval(`({ label: ${CARD(0)}.getAttribute('aria-label'), said: (${IN(0, '[data-testid="bench-nickname"] [data-said="ok"]')} || {}).textContent, others: ${PANELS}.slice(1).filter((p) => p.querySelector('[data-testid="bench-nick"]')).length })`);
  await page.click(`document.querySelector('[data-act="diagnostics"]')`);
  await until('the diagnostics view', 4000, () => page.eval(`document.querySelector('[data-testid="bench-diag"]') !== null`));
  await sleep(300);
  const diag = await page.eval(`document.querySelector('[data-testid="bench-diag"]').innerText.includes('Left meter (HMC8012 SIM0001)')`);
  await page.key('Escape', 'Escape', 27);
  await sleep(300);
  await page.click(VIEW('bench'));
  await until('four fronts', 4000, () => page.eval(`${FRONTS}.length === 4`));
  const front = await page.eval(`({ nick: (${FRONTS}[0].querySelector('[data-testid="bench-nick"]') || {}).textContent, label: ${FRONTS}[0].getAttribute('aria-label') })`);
  await page.click(`document.querySelector('[data-act="density"][data-density="single"]')`);
  await until('the tabs', 4000, () => page.eval(`${TABS}.length === 4`));
  const tab = await page.eval(`({ small: ${TABS}[0].querySelector('small').textContent, label: ${TABS}[0].getAttribute('aria-label') })`);
  if (await page.eval(`document.querySelector('[data-testid="bench-deck-details"]') === null`)) await page.click(`${FRONTS}[0].querySelector('[data-act="front-details"]')`);
  await until('the details', 3000, () => page.eval(`document.querySelector('[data-testid="bench-deck-details"] [data-testid="bench-console"]') !== null`));
  const details = await page.eval(`({ field: document.querySelector('[data-testid="bench-deck-details"] [data-act="nick-field"]').value, answers: document.querySelectorAll('[data-testid="bench-deck-details"] [data-testid="bench-console-log"] li').length })`);
  await page.click(`document.querySelector('[data-act="density-auto"]')`);
  await sleep(200);
  await page.click(VIEW('cards'));
  await until('the cards', 4000, () => page.eval(`${PANELS}.length === 4`));
  await at(page, '#sim');
  await boot(page);
  await until('the name after a reload', 5000, () => page.eval(`(${IN(0, 'header [data-testid="bench-nick"]')} || {}).textContent === 'Left meter'`));
  const kept = await page.eval(`${CARD(0)}.getAttribute('aria-label')`);
  await back(page, 0);
  await fill(page, IN(0, '[data-act="nick-field"]'), '');
  await page.click(IN(0, '[data-act="nick-save"]'));
  await until('the name taken away', 4000, () => page.eval(`${IN(0, 'header [data-testid="bench-nick"]')} === null`));
  const gone = await page.eval(`({ label: ${CARD(0)}.getAttribute('aria-label'), kept: sessionStorage.getItem('bench.simNames') })`);
  check('q3 a nickname shows on the card, the front, the tab, the details and the diagnostics, survives a reload and is taken away by clearing it',
    /cannot hold a line break, a tab, a control character or ";"/.test(bad) && nk1 === nk0 && card.label === 'Left meter (HMC8012 SIM0001)' && /Saved/.test(card.said ?? '') && card.others === 0 && diag
    && front.nick === 'Left meter' && front.label === 'Left meter (HMC8012 SIM0001)' && tab.small === 'Left meter' && /^Left meter, HMC8012, serial SIM0001/.test(tab.label) && details.field === 'Left meter' && details.answers >= 1
    && kept === 'Left meter (HMC8012 SIM0001)' && gone.label === 'HMC8012 SIM0001' && gone.kept === '{}',
    `"x;y" refused ("${bad}"), ${nk1 - nk0} posted; "  Left meter " saved: card "${card.label}" (${card.others} other cards named), in the diagnostics ${diag}, front "${front.label}" with "${front.nick}", tab "${tab.small}" / "${tab.label}", the details' field "${details.field}" and ${details.answers} answers kept; after a reload "${kept}"; cleared: "${gone.label}", kept for the tab ${gone.kept}`);

  // ---- q4: Connect on load, off by default; on, a reload connects without a click ------------------------------------
  await openSettings(page);
  const def = await page.eval(`({ box: ${BOX}.checked, stored: JSON.parse(localStorage.getItem('bench.settings') || '{}').connectOnLoad })`);
  // G3: "Reconnect after a reload" (on by default) brings back what this tab had connected: off while q4 checks Connect on load.
  const RECON = `document.querySelector('#bench-set-reconnect input')`;
  const reconDefault = await page.eval(`${RECON} !== null && ${RECON}.checked`);
  if (reconDefault) {
    await page.click(RECON);
    await sleep(300);
  }
  await at(page, '#sim-idle');
  await sleep(4000);
  const off = await page.eval(`({ panels: ${PANELS}.length, connects: ${K3}.filter((m) => m.type === 'connect').length, sim: ${K3}.filter((m) => m.type === 'simulate').map((m) => m.test).join(), done: document.querySelector('[data-testid="bench-col-done"]') !== null })`);
  await openSettings(page);
  await page.click(BOX);
  await sleep(300);
  const stored = await page.eval(`JSON.parse(localStorage.getItem('bench.settings')).connectOnLoad`);
  await at(page, '#sim-idle');
  const t0 = Date.now();
  await boot(page);
  const ms = Date.now() - t0;
  const on = await page.eval(`({ connects: ${K3}.filter((m) => m.type === 'connect').map((m) => m.key).join(), done: (document.querySelector('[data-testid="bench-col-done"]') || {}).textContent })`);
  await page.click(`document.querySelector('[data-act="col-change"]')`);
  await until('the setting focused', 3000, () => page.eval(`document.activeElement === ${BOX}`));
  await page.click(BOX);
  await sleep(300);
  const after = await page.eval(`JSON.parse(localStorage.getItem('bench.settings')).connectOnLoad`);
  if (reconDefault && !(await page.eval(`${RECON}.checked`))) {
    await page.click(RECON);
    await sleep(300);
  }
  check('q4 Connect on load is off by default; on, a reload connects every instrument without a click and says so', def.box === false && def.stored !== true && off.panels === 0 && off.connects === 0 && off.sim === 'idle' && !off.done
    && stored === true && on.connects === '' && /^Connected on load \(setting\)\./.test(on.done ?? '') && after === false && reconDefault,
    `default: box ${def.box}, stored ${def.stored}; off, #sim-idle: ${off.panels} panels, ${off.connects} connect posted after 4 s; on (stored ${stored}): four connected ${ms} ms after the reload with ${on.connects === '' ? 'one "Connect all"' : `connects "${on.connects}"`}, "${on.done}"; its Change focused the setting, turned off again (${after})`);

  // ---- q5: Stop the stream, only on a streaming port, behind its Confirm; the meter ends connected ----------------------
  await at(page, '#sim-stream');
  await until('three connected and one port streaming', 12000, () => page.eval(`${PANELS}.filter((p) => p.dataset.status === 'connected').length === 3 && ${STREAMING} !== null && ${STOP} !== null`));
  await sleep(1500);
  const s0 = await page.eval(`({ offers: document.querySelectorAll('[data-act="stream-stop"]').length, line: ${STREAMING}.textContent, sim: ${K3}.filter((m) => m.type === 'simulate').map((m) => m.test).join() })`);
  await page.click(STOP);
  await until('the question', 2000, () => page.eval(`document.querySelector('[data-act="stream-stop-yes"]') !== null`));
  const q = await page.eval(`({ text: ${STREAMING}.querySelector('[role="group"]').textContent, focus: document.activeElement.dataset.act })`);
  await page.click(`document.querySelector('[data-act="stream-stop-no"]')`);
  await sleep(1500);
  const kept5 = await page.eval(`({ stops: ${K3}.filter((m) => m.type === 'streamStop').length, streaming: ${STREAMING} !== null, focus: document.activeElement.dataset.act })`);
  // The redesign: on a phone an open inspector is a sheet over the view, so meter 1's (open since q3) is closed first.
  if (await page.eval(`${CARD(0)}.dataset.face === 'back'`)) await page.click(IN(0, '[data-act="flip"]'));
  await page.size(390, 844, true);
  await sleep(400);
  await page.click(STOP);
  await until('the question at 390 px', 2000, () => page.eval(`document.querySelector('[data-act="stream-stop-yes"]') !== null`));
  await sleep(200);
  const phone = await page.eval(`({ ...${OVERFLOW}, yes: Math.round(document.querySelector('[data-act="stream-stop-yes"]').getBoundingClientRect().height) })`);
  await shot('k3-stream-phone');
  await page.click(`document.querySelector('[data-act="stream-stop-yes"]')`);
  await until('four connected', 12000, () => page.eval(`${PANELS}.filter((p) => p.dataset.status === 'connected').length === 4 && ${STREAMING} === null`));
  const end = await page.eval(`({ stops: ${K3}.filter((m) => m.type === 'streamStop').map((m) => m.port).join(), meter2: ${PANELS}.map((p) => p.getAttribute('aria-label') + ' ' + p.dataset.status).join(', '), offers: document.querySelectorAll('[data-act="stream-stop"]').length })`);
  await page.size(1280, 900);
  await sleep(300);
  check('q5 "Stop the stream" is offered on the streaming port only, asks first saying what is sent, and the meter ends connected',
    s0.offers === 1 && s0.sim === 'stream' && /streaming its readings by itself/.test(s0.line) && /Send "DATA:STREAM 0" to .+\? It is the only line sent/.test(q.text) && q.focus === 'stream-stop-no'
    && kept5.stops === 0 && kept5.streaming && kept5.focus === 'stream-stop' && phone.scroll <= phone.inner && end.stops === 'sim2' && /HMC8012 SIM0002 connected/.test(end.meter2) && end.offers === 0,
    `${s0.offers} offer, on the streaming port; the question "${q.text.slice(0, 110)}…" with the focus on "${q.focus}"; "Leave it streaming": ${kept5.stops} posted, still streaming, focus back on "${kept5.focus}"; at 390 px scrollWidth ${phone.scroll} of ${phone.inner}, "Send" ${phone.yes} px high; after "Send DATA:STREAM 0" (port "${end.stops}"): ${end.meter2}`);

  // ---- q6: at phone width the console and the name field fit, with 44 px targets -----------------------------------------
  await page.size(390, 844, true);
  await sleep(400);
  await back(page, 0);
  await ask(page, 0, 'SYST:ERR?');
  await until('an answer at 390 px', 5000, () => page.eval(`(${LAST(0)} || {}).n >= 1`));
  await page.eval(`${IN(0, '[data-testid="bench-console"]')}.scrollIntoView({ block: 'center' })`);
  await sleep(300);
  const small = await page.eval(`({ ...${OVERFLOW}, h: ['console-line', 'console-send', 'nick-field', 'nick-save'].map((a) => Math.round(${IN(0, '[data-act="\' + a + \'"]')}.getBoundingClientRect().height)),
    wide: [...${CARD(0)}.querySelectorAll('[data-testid="bench-console"] *, [data-testid="bench-nickname"] *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length })`);
  await shot('k3-console-phone');
  await page.size(1280, 900);
  await sleep(300);
  check('q6 at 390 px the console and the name field fit, every target 44 px high', small.scroll <= small.inner && small.wide === 0 && small.h.every((h) => h >= 44),
    `scrollWidth ${small.scroll} of ${small.inner}, ${small.wide} elements past the edge; heights of the query field, Ask, the name field and Save name: ${small.h.join(', ')} px`);

  // ---- q7 (BL526): "Which queries?" lists the driver's own read-only queries; a pick fills the field, sends nothing ----
  await at(page, '#sim');
  await boot(page);
  const Q = (n) => IN(n, '[data-act="console-queries"]');
  const LIST = (n) => IN(n, '[data-testid="bench-console-queries"]');
  const PICKS = (n) => `[...${LIST(n)}.querySelectorAll('[data-act="console-pick"]')].map((b) => b.dataset.query)`;
  const FIELD = IN(0, '[data-act="console-line"]');
  await back(page, 0);
  const shut = await page.eval(`({ exp: ${Q(0)}.getAttribute('aria-expanded'), list: ${LIST(0)} !== null })`);
  await page.click(Q(0));
  await until('the meter\'s list', 3000, () => page.eval(`${LIST(0)} !== null`));
  const meterList = await page.eval(PICKS(0));
  const openExp = await page.eval(`${Q(0)}.getAttribute('aria-expanded')`);
  const c0 = (await posted(page, 'console')).length;
  await fill(page, FIELD, 'half typed');
  await page.click(`${LIST(0)}.querySelector('[data-query="SYST:VERS?"]')`);
  await sleep(250);
  const picked = await page.eval(`({ field: ${FIELD}.value, focus: document.activeElement === ${FIELD}, open: ${LIST(0)} !== null, exp: ${Q(0)}.getAttribute('aria-expanded') })`);
  const c1 = (await posted(page, 'console')).length;
  await page.click(IN(0, '[data-act="console-send"]'));
  await until('the picked query\'s answer', 5000, () => page.eval(`${LAST(0)} !== null`));
  const asked = await page.eval(`(() => { const li = ${IN(0, '[data-testid="bench-console-log"]')}.lastElementChild; return { kind: li.dataset.kind, sent: li.querySelector('code').textContent }; })()`);
  const c2 = await posted(page, 'console');
  await back(page, 2);
  await page.click(Q(2));
  await until('the supply\'s list', 3000, () => page.eval(`${LIST(2)} !== null`));
  const supplyList = await page.eval(PICKS(2));
  const wantMeter = consoleList('hmc8012.ts', 'console: new Set([');
  const wantSupply = consoleList('hmc8042.ts', 'const CONSOLE');
  const never = [...meterList, ...supplyList].filter((q) => /^(MEAS|READ|DATA|HCOP|LOG)/.test(q) || !q.endsWith('?'));
  check('q7 "Which queries?" shows each instrument\'s own list from its driver; a query picked fills the field and focuses it, nothing is posted until Ask',
    shut.exp === 'false' && !shut.list && openExp === 'true' && wantMeter.length >= 10 && meterList.join() === wantMeter.join() && supplyList.join() === wantSupply.join() && meterList.join() !== supplyList.join() && never.length === 0
      && picked.field === 'SYST:VERS?' && picked.focus && !picked.open && picked.exp === 'false' && c1 === c0 && c2.length === c0 + 1 && c2[c2.length - 1].line === 'SYST:VERS?' && asked.kind === 'reply' && asked.sent === 'SYST:VERS?',
    `closed at first (${shut.exp}); meter's list ${meterList.length} (${meterList.join() === wantMeter.join() ? 'the driver\'s' : `NOT the driver's ${wantMeter.length}`}), supply's ${supplyList.length} (${supplyList.join() === wantSupply.join() ? 'the driver\'s' : `NOT the driver's ${wantSupply.length}`}), never-sent kinds listed: ${never.length}; SYST:VERS? picked over "half typed": field "${picked.field}", focus ${picked.focus}, list ${picked.open ? 'still open' : 'closed'}; posted ${c1 - c0} before Ask, ${c2.length - c1} after; answer ${asked.kind} to "${asked.sent}"`);

  // ---- q8 (BL526, K3's own gap): the console's parts in the dark theme by contrast, in Bokmål, and at 390 px -------------
  await back(page, 0);
  await ask(page, 0, 'MEAS:VOLT?');
  await until('the MEAS refusal', 3000, () => page.eval(`${SAID(0)} !== ''`));
  await page.click(Q(0));
  await until('the list again', 3000, () => page.eval(`${LIST(0)} !== null`));
  const con = {};
  for (const theme of ['dark', 'light']) {
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme === 'dark' ? 1 : 0}]`);
    await sleep(400);
    con[theme] = await page.eval(CONTRAST('[data-testid="bench-console"]'));
    if (theme === 'dark') await shot('k3-console-dark');
  }
  await page.click(LANGUAGE);
  await sleep(600);
  const nb = await page.eval(`(() => { const c = ${IN(0, '[data-testid="bench-console"]')}; return { title: c.querySelector('h4').textContent, which: ${Q(0)}.textContent, help: ${LIST(0)}.querySelector('p').textContent,
    list: ${LIST(0)}.querySelector('ul').getAttribute('aria-label'), pick: ${LIST(0)}.querySelector('[data-act="console-pick"]').title, field: ${FIELD}.getAttribute('aria-label'), ask: ${IN(0, '[data-act="console-send"]')}.textContent, said: ${SAID(0)} }; })()`);
  await page.size(390, 844, true);
  await sleep(500);
  await page.eval(`${LIST(0)}.scrollIntoView({ block: 'center' })`);
  await sleep(300);
  const ph = await page.eval(`({ ...${OVERFLOW}, low: [...${LIST(0)}.querySelectorAll('button'), ${Q(0)}].filter((b) => b.getBoundingClientRect().height < 43.5).length,
    wide: [...${IN(0, '[data-testid="bench-console"]')}.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length })`);
  await shot('k3-queries-phone-nb');
  await page.size(1280, 900);
  await page.click(LANGUAGE);
  await sleep(500);
  const cOk = ['dark', 'light'].every((t) => con[t].min >= 4.5 && con[t].n >= 20);
  check('q8 the console\'s parts (the list, a pick, a refusal, an answer) keep 4.5:1 in both themes, are in Bokmål, and fit at 390 px with 44 px targets',
    cOk && nb.title === 'Konsoll' && nb.which === 'Hvilke spørringer?' && /^Lesespørringene/.test(nb.help) && /^Lesespørringer for /.test(nb.list) && /^Sett .+ i feltet$/.test(nb.pick) && /^Spørring til /.test(nb.field) && nb.ask === 'Spør'
      && /^refused: Ikke sendt\. MEAS-spørringer sendes aldri/.test(nb.said) && ph.scroll <= ph.inner && ph.wide === 0 && ph.low === 0,
    `${['dark', 'light'].map((t) => `${t}: ${con[t].min.toFixed(2)} of ${con[t].n} texts ("${con[t].worst}")`).join('; ')} (4.5 wanted); Bokmål: "${nb.title}", "${nb.which}", "${nb.help.slice(0, 40)}…", the list "${nb.list}", a pick "${nb.pick}", the field "${nb.field}", "${nb.ask}", the refusal shown before the change "${nb.said.slice(0, 60)}"; at 390 px scrollWidth ${ph.scroll} of ${ph.inner}, ${ph.wide} past the edge, ${ph.low} targets under 44 px`);
}
