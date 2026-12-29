// Instrument control, the page in a browser: the checks of step C6b (rm1–rm6 on `#sim`, rm7–rm8 over the fake Web
// Serial), Remove an instrument (the owner's C6 answer, docs/bench/ui-combine-answers.md): Remove on a card's menu, in
// the inspector and in the rail's roster, Remove's dialog, and Settings' "Hidden instruments" with Show again and
// Forget completely. `c6Checks` is called by check.mjs after M6b's checks (and alone with `--c6`); `c6SerialChecks`
// by check-serial.mjs after w12, in a third tab of its own. Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { CONTRAST } from './check-x4.mjs';
import { button, LANGUAGE, OVERFLOW, PANELS, READ_PANELS, THEME_GROUP } from './dom.mjs';
import { fakeTab } from './fake/inject.mjs';

const CONNECT = `document.querySelector('[data-testid="bench-connect"]')`;
const DIALOG = `document.querySelector('[data-testid="bench-remove"]')`;
const MENU = `document.querySelector('[data-testid="bench-roster-menu"]')`;
const LIST = `document.querySelector('[data-testid="hidden-list"]')`;
const TAB = (id) => `document.querySelector('[data-tab="${id}"]')`;
const cardOf = (serial) => `${PANELS}.find((p) => p.querySelector('header b') !== null && p.querySelector('header b').textContent === ${JSON.stringify(serial)})`;
const rosterOf = (serial) => `[...document.querySelectorAll('[data-roster]')].find((b) => b.title.includes(${JSON.stringify(serial)}))`;
const ROSTER = `[...document.querySelectorAll('[data-roster]')].map((b) => b.title.split('\\n')[0])`;
const FOCUS = `(() => { const a = document.activeElement; return a === null ? '' : a.dataset.act || (a.dataset.tab ? 'tab ' + a.dataset.tab : a.id || a.tagName); })()`;
const READ_DIALOG = `(() => { const d = ${DIALOG}; if (d === null) return null; const r = d.getBoundingClientRect();
  return { open: d.open, title: d.querySelector('h2').textContent, text: d.innerText.replace(/\\s+/g, ' '), forget: d.querySelector('[data-act="remove-forget-port"]') === null ? null : d.querySelector('[data-act="remove-forget-port"]').checked,
    box: { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }, focus: ${FOCUS} }; })()`;
const READ_HIDDEN = `(() => { const l = ${LIST}; if (l === null) return null; return { none: l.dataset.hidden === 'none', text: l.innerText.replace(/\\s+/g, ' '),
  rows: [...l.querySelectorAll('li')].map((li) => ({ key: li.dataset.key, sim: li.dataset.sim !== undefined, present: li.dataset.present !== undefined, text: li.innerText.replace(/\\s+/g, ' ') })) }; })()`;

/** Remove's dialog is open; Remove pressed in it; the card gone. */
async function confirmRemove(page, serial, cards) {
  await until('Remove\'s dialog', 3000, () => page.eval(`${DIALOG} !== null && ${DIALOG}.open`));
  const seen = await page.eval(READ_DIALOG);
  await page.click(`${DIALOG}.querySelector('[data-act="remove-confirm"]')`);
  await until(`${cards} cards without ${serial}`, 10000, () => page.eval(`${DIALOG} === null && ${PANELS}.length === ${cards} && !${PANELS}.some((p) => p.innerText.includes(${JSON.stringify(serial)}))`));
  return seen;
}

/** Settings' list: Show again on `serial`, then Connect all until `cards` cards are connected. */
async function showAgain(page, serial, cards) {
  await page.click(TAB('settings'));
  await until('the hidden list', 3000, () => page.eval(`${LIST} !== null && ${LIST}.innerText.includes(${JSON.stringify(serial)})`));
  const before = await page.eval(READ_HIDDEN);
  const t0 = Date.now();
  await page.click(`[...${LIST}.querySelectorAll('li')].find((li) => li.innerText.includes(${JSON.stringify(serial)})).querySelector('[data-act="hidden-show"]')`);
  await until('the row gone', 5000, () => page.eval(`${LIST} !== null && !${LIST}.innerText.includes(${JSON.stringify(serial)})`));
  const ms = Date.now() - t0;
  const after = await page.eval(READ_HIDDEN);
  const focus = await page.eval(FOCUS);
  await page.click(TAB('instruments'));
  await page.click(button(CONNECT, 'Connect all'));
  await until(`${cards} connected`, 20000, async () => (await page.eval(READ_PANELS)).filter((p) => p.status === 'connected').length === cards);
  return { before, after, ms, focus };
}

export async function c6Checks(page, { check, boot, shots }) {
  const shot = async (name, w) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); void w; };
  await page.size(1280, 900);
  await page.eval(`window.__patch = null; localStorage.removeItem('bench.settings'); sessionStorage.removeItem('bench.tab'); history.replaceState(null, '', location.pathname + '#sim'); 1`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await boot(page);
  if (await page.eval(`document.documentElement.lang === 'nb'`)) await page.click(LANGUAGE);
  const panels = await page.eval(READ_PANELS);
  const serial2 = panels[1].serial;

  // ---- rm1: the card's menu, Remove's dialog, Escape, Remove ----------------------------------------------------------
  await page.click(`${cardOf(serial2)}.querySelector('[data-act="card-more"]')`);
  await until('the card\'s menu', 3000, () => page.eval(`${cardOf(serial2)}.querySelector('[data-act="remove"]') !== null`));
  const menuFocus = await page.eval(FOCUS);
  // BL554: the menu opens on its first enabled item (Move earlier since step C7e, when the card can move), as a menu does.
  const menuFirst = await page.eval(`(() => { const b = [...${cardOf(serial2)}.querySelectorAll('[data-act="card-earlier"], [data-act="card-later"], [data-act="remove"]')].find((x) => !x.disabled); return b ? b.dataset.act : null; })()`);
  await page.click(`${cardOf(serial2)}.querySelector('[data-act="remove"]')`);
  await until('Remove\'s dialog', 3000, () => page.eval(`${DIALOG} !== null && ${DIALOG}.open`));
  const dlg1 = await page.eval(READ_DIALOG);
  await page.key('Escape', 'Escape', 27);
  await until('the dialog closed', 3000, () => page.eval(`${DIALOG} === null`));
  const esc = { focus: await page.eval(FOCUS), cards: (await page.eval(READ_PANELS)).length };
  await page.click(`${cardOf(serial2)}.querySelector('[data-act="card-more"]')`);
  await until('the card\'s menu', 3000, () => page.eval(`${cardOf(serial2)}.querySelector('[data-act="remove"]') !== null`));
  await page.click(`${cardOf(serial2)}.querySelector('[data-act="remove"]')`);
  await confirmRemove(page, serial2, 3);
  await sleep(300);
  const after1 = { cards: await page.eval(READ_PANELS), roster: await page.eval(ROSTER), focus: await page.eval(FOCUS) };
  check('rm1 Remove on a card\'s menu: the focus on its first enabled item, its dialog (no port option for a simulated one, Cancel focused), Escape keeps it with the focus on ⋯; Remove takes it out of the cards and the roster',
    menuFocus === menuFirst && menuFirst !== null && dlg1.open && dlg1.forget === null && /^Remove .+\?$/.test(dlg1.title) && /Hidden instruments/.test(dlg1.text) && /disconnected first/.test(dlg1.text) && dlg1.focus === 'remove-cancel'
      && esc.focus === 'card-more' && esc.cards === 4 && after1.cards.length === 3 && after1.cards.every((p) => p.status === 'connected') && after1.roster.length === 3 && !after1.roster.some((r) => r.includes(serial2)) && after1.focus === 'tab instruments',
    `menu focus ${menuFocus} (first enabled item ${menuFirst}); dialog "${dlg1.title}" (${dlg1.forget === null ? 'no port option' : 'port option'}, focus ${dlg1.focus}): "${dlg1.text.slice(0, 120)}…"; after Escape ${esc.cards} cards, focus ${esc.focus}; after Remove ${after1.cards.length} cards (${after1.cards.map((p) => p.serial).join(', ')}), roster ${after1.roster.join(' | ')}, focus ${after1.focus}`);

  // ---- rm2: Settings' list, Show again, Connect all -------------------------------------------------------------------
  const s2 = await showAgain(page, serial2, 4);
  const row2 = s2.before.rows.find((r) => r.text.includes(serial2));
  check('rm2 Settings lists the hidden simulated meter (serial, Sim tag, in the simulated bench, last seen); Show again empties the list at once and Connect all brings it back',
    s2.before.rows.length === 1 && row2 !== undefined && row2.sim && row2.present && /SIM/.test(row2.text) && /In the simulated bench/.test(row2.text) && /Last seen/.test(row2.text) && s2.after.none && /No hidden instruments/.test(s2.after.text) && s2.focus === 'bench-hidden-title' || false,
    `row "${row2 === undefined ? 'none' : row2.text}"; Show again answered in ${s2.ms} ms, then "${s2.after.text}" (focus ${s2.focus}); four connected after Connect all`);

  // ---- rm3: the roster's menu by keyboard on the 60 px folded rail ------------------------------------------------------
  await page.size(1366, 768);
  await sleep(500);
  const railW = await page.eval(`Math.round(document.querySelector('nav[data-rail]').getBoundingClientRect().width)`);
  await page.eval(`${rosterOf(serial2)}.focus(); 1`);
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F10', code: 'F10', windowsVirtualKeyCode: 121, nativeVirtualKeyCode: 121, modifiers: 8 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F10', code: 'F10', windowsVirtualKeyCode: 121, nativeVirtualKeyCode: 121, modifiers: 8 });
  await until('the roster\'s menu', 3000, () => page.eval(`${MENU} !== null`));
  await sleep(200);
  const menu3 = await page.eval(`(() => { const r = ${MENU}.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: innerWidth, h: innerHeight, focus: ${FOCUS}, text: ${MENU}.innerText.replace(/\\s+/g, ' ') }; })()`);
  await page.key('Escape', 'Escape', 27);
  await sleep(200);
  const esc3 = { menu: await page.eval(`${MENU} !== null`), focus: await page.eval(`document.activeElement === ${rosterOf(serial2)}`) };
  await page.eval(`${rosterOf(serial2)}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 200 })); 1`);
  await until('the roster\'s menu', 3000, () => page.eval(`${MENU} !== null`));
  await page.click(`${MENU}.querySelector('[data-act="remove"]')`);
  await confirmRemove(page, serial2, 3);
  const roster3 = await page.eval(ROSTER);
  check('rm3 Remove from the roster on the folded rail: Shift+F10 opens its menu beside the rail inside the window (Details focused), Escape gives the focus back; a right-click\'s Remove takes it away',
    railW <= 64 && menu3.l >= railW && menu3.r <= menu3.w && menu3.t >= 0 && menu3.b <= menu3.h && menu3.focus === 'roster-details' && /Remove…/.test(menu3.text) && !esc3.menu && esc3.focus && roster3.length === 3 && !roster3.some((r) => r.includes(serial2)),
    `rail ${railW} px; menu ${menu3.l}–${menu3.r} × ${menu3.t}–${menu3.b} in ${menu3.w} × ${menu3.h}, focus ${menu3.focus}, "${menu3.text}"; after Escape menu ${esc3.menu ? 'open' : 'closed'}, focus on the item ${esc3.focus}; roster ${roster3.join(' | ')}`);
  await page.size(1280, 900);
  await showAgain(page, serial2, 4);

  // ---- rm4: the inspector's Remove, then Forget completely ---------------------------------------------------------------
  await page.click(`${cardOf(serial2)}.querySelector('[data-act="flip"]')`);
  await until('the inspector', 3000, () => page.eval(`${cardOf(serial2)}.querySelector('[data-own="remove"] [data-act="remove"]') !== null`));
  await page.click(`${cardOf(serial2)}.querySelector('[data-own="remove"] [data-act="remove"]')`);
  await confirmRemove(page, serial2, 3);
  await page.click(TAB('settings'));
  await until('the hidden list', 3000, () => page.eval(`${LIST} !== null && ${LIST}.innerText.includes(${JSON.stringify(serial2)})`));
  await page.click(`${LIST}.querySelector('[data-act="hidden-forget"]')`);
  await sleep(200);
  const ask4 = await page.eval(`(() => { const g = ${LIST}.querySelector('[role="group"]'); return g === null ? '' : g.innerText.replace(/\\s+/g, ' '); })()`);
  await page.click(`${LIST}.querySelector('[data-act="hidden-forget-yes"]')`);
  await until('the list empty', 5000, () => page.eval(`${LIST} !== null && ${LIST}.dataset.hidden === 'none'`));
  const none4 = await page.eval(READ_HIDDEN);
  await page.click(TAB('instruments'));
  await page.click(button(CONNECT, 'Connect all'));
  await sleep(3000);
  const back4 = await page.eval(READ_PANELS);
  check('rm4 Remove from the inspector; Forget completely asks first, then drops it from the list',
    /^Forget .+ completely\?.*Forget completely Keep it$/.test(ask4) && none4.none,
    `the question "${ask4}"; then "${none4.text}"; Connect all after it: ${back4.length} cards (${back4.map((p) => `${p.serial} ${p.status}`).join(', ')})`);
  if (back4.length < 4) {
    await page.send('Page.reload', {}).catch(() => {});
    await sleep(300);
    await boot(page);
  }

  // ---- rm5: at 390 × 844: the menu, the dialog as a sheet, Settings' card; nothing overflows -------------------------------
  const p5 = (await page.eval(READ_PANELS))[1].serial;
  await page.size(390, 844, true);
  await sleep(500);
  await page.click(`${cardOf(p5)}.querySelector('[data-act="card-more"]')`);
  await until('the card\'s menu', 3000, () => page.eval(`${cardOf(p5)}.querySelector('[data-act="remove"]') !== null`));
  await page.click(`${cardOf(p5)}.querySelector('[data-act="remove"]')`);
  await until('Remove\'s dialog', 3000, () => page.eval(`${DIALOG} !== null && ${DIALOG}.open`));
  await sleep(300);
  const dlg5 = await page.eval(READ_DIALOG);
  const btn5 = await page.eval(`[...${DIALOG}.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().height))`);
  await shot('c6-dialog-phone');
  await page.click(`${DIALOG}.querySelector('[data-act="remove-confirm"]')`);
  await until('three cards', 10000, () => page.eval(`${PANELS}.length === 3`));
  await page.click(TAB('settings'));
  await until('the hidden list', 3000, () => page.eval(`${LIST} !== null && ${LIST}.querySelector('li') !== null`));
  await page.eval(`document.getElementById('bench-hidden-title').scrollIntoView({ block: 'start' }); 1`);
  await sleep(300);
  const o5 = await page.eval(OVERFLOW);
  const list5 = await page.eval(`(() => { const l = ${LIST}; return { over: l.scrollWidth - l.clientWidth, btns: [...l.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().height)) }; })()`);
  await shot('c6-settings-phone');
  check('rm5 at 390 × 844 Remove\'s dialog is a sheet inside the screen with 42 px buttons, and Settings\' hidden list fits with 36 px buttons; nothing overflows',
    dlg5.box.l >= 0 && dlg5.box.r <= 390 && dlg5.box.b <= 844 && dlg5.box.t > 0 && btn5.every((h) => h >= 42) && o5.scroll <= o5.inner && list5.over <= 0 && list5.btns.every((h) => h >= 36),
    `dialog ${dlg5.box.l}–${dlg5.box.r} × ${dlg5.box.t}–${dlg5.box.b}, buttons ${btn5.join(', ')} px; page scrollWidth ${o5.scroll} / ${o5.inner}; list overflow ${list5.over}, buttons ${list5.btns.join(', ')} px`);

  // ---- rm6: dark and high contrast, Bokmål --------------------------------------------------------------------------------
  await page.size(1366, 768);
  await sleep(400);
  await shot('c6-settings-light');
  await page.click(`${THEME_GROUP}.querySelectorAll('button')[1]`);
  await sleep(300);
  const darkList = await page.eval(CONTRAST('[data-testid="hidden-list"]'));
  await shot('c6-settings-dark');
  await page.click(TAB('instruments'));
  const left = (await page.eval(READ_PANELS))[0].serial;
  await page.click(`${cardOf(left)}.querySelector('[data-act="card-more"]')`);
  await until('the card\'s menu', 3000, () => page.eval(`${cardOf(left)}.querySelector('[data-act="remove"]') !== null`));
  await page.click(`${cardOf(left)}.querySelector('[data-act="remove"]')`);
  await until('Remove\'s dialog', 3000, () => page.eval(`${DIALOG} !== null && ${DIALOG}.open`));
  await sleep(300);
  const darkDlg = await page.eval(CONTRAST('[data-testid="bench-remove"]'));
  await shot('c6-dialog-dark');
  // The page behind the modal dialog is inert to a press: the theme is changed from the page's script.
  await page.eval(`${THEME_GROUP}.querySelectorAll('button')[2].click(); 1`);
  await sleep(300);
  const hcDlg = await page.eval(`${DIALOG} !== null && ${DIALOG}.open`) ? await page.eval(CONTRAST('[data-testid="bench-remove"]')) : { min: 0, n: 0, worst: 'the dialog closed' };
  await page.eval(`${THEME_GROUP}.querySelectorAll('button')[0].click(); 1`);
  await sleep(300);
  await shot('c6-dialog-light');
  await page.key('Escape', 'Escape', 27);
  await until('the dialog closed', 3000, () => page.eval(`${DIALOG} === null`));
  await page.click(LANGUAGE);
  await sleep(300);
  await page.click(TAB('settings'));
  await until('the hidden list', 3000, () => page.eval(`${LIST} !== null`));
  const nb = await page.eval(`document.querySelector('[data-set="hidden"]').innerText.replace(/\\s+/g, ' ')`);
  await page.click(LANGUAGE);
  await sleep(200);
  await showAgain(page, p5, 4);
  check('rm6 dark and high contrast give the dialog and the hidden list a contrast ≥ 4.5; Bokmål has the words',
    darkList.min >= 4.5 && darkDlg.min >= 4.5 && hcDlg.min >= 4.5 && /Skjulte instrumenter/.test(nb) && /Vis igjen/.test(nb) && /Glem helt/.test(nb),
    `dark list ${darkList.min.toFixed(2)} (${darkList.n} texts, worst "${darkList.worst}"), dark dialog ${darkDlg.min.toFixed(2)} (worst "${darkDlg.worst}"), high contrast dialog ${hcDlg.min.toFixed(2)} (${hcDlg.n} texts, worst "${hcDlg.worst}"); Bokmål "${nb.slice(0, 110)}…"`);
}

/**
 * rm7–rm8 over the fake Web Serial, in a tab of their own: four granted ports, Connect on load on (tab 1 set it).
 * `make(options, ports)` builds the fake's script, `setScript` hands it to the worker hook, `benchWorker(page)` finds
 * the tab's worker with the fake.
 */
export async function c6SerialChecks(browser, base, { check, errors, make, setScript, benchWorker, SERIALS }) {
  const script = make({}, [{ device: 'bench-port-1', granted: true }, { device: 'bench-port-2', granted: true }, { device: 'bench-port-3', granted: true }, { device: 'bench-port-4', granted: true }, { device: 'bench-other', granted: true }]);
  setScript(script);
  const page = await fakeTab(browser, `${base}/instruments/main`, script, errors);
  try {
    await page.size(1280, 900);
    const connected = async () => (await page.eval(READ_PANELS).catch(() => [])).filter((p) => p.status === 'connected').length;
    await until('four connected on load', 20000, async () => (await connected()) === 4);
    const serial2 = SERIALS[1];
    await page.click(button(`${cardOf(serial2)}`, 'Start logging'));
    await until('meter 2 logging', 8000, () => page.eval(`${cardOf(serial2)}.dataset.logging !== undefined`));
    await sleep(1500);
    await page.eval(`window.__now = Date.now; Date.now = () => window.__now() + 11 * 60000; 1`);
    // The PC's clock away from the readings' (10.6 s after the owner's nine days; here 11 min): the ages are the readings' own.
    await sleep(1500);
    const aged = await page.eval(`[...${PANELS}].map((p) => ({ status: p.dataset.status, stale: p.hasAttribute('data-stale') || p.querySelector('[data-stale]') !== null, text: p.innerText.replace(/\\s+/g, ' ') }))`);
    check('rm6b with the PC\'s clock 11 min ahead of the readings\' the four live cards are not stale, their trends neither, and none says "not updating"',
      aged.length === 4 && aged.every((a) => a.status === 'connected' && !a.stale && !/not updating/.test(a.text)), aged.map((a) => `${a.status}${a.stale ? ' stale' : ''}${/not updating/.test(a.text) ? ' "not updating"' : ''}`).join(', '));
    await page.click(`${cardOf(serial2)}.querySelector('[data-act="card-more"]')`);
    await until('the card\'s menu', 3000, () => page.eval(`${cardOf(serial2)}.querySelector('[data-act="remove"]') !== null`));
    await page.click(`${cardOf(serial2)}.querySelector('[data-act="remove"]')`);
    await sleep(300);
    const ask = await page.eval(`(() => { const y = ${cardOf(serial2)}.querySelector('[data-act="remove-yes"]'); return y === null ? null : { text: y.parentElement.innerText.replace(/\\s+/g, ' '), dialog: ${DIALOG} !== null, focus: ${FOCUS} }; })()`);
    await page.click(`${cardOf(serial2)}.querySelector('[data-act="remove-yes"]')`);
    const dlg = await confirmRemove(page, serial2, 3);
    await page.eval(`Date.now = window.__now; 1`);
    check('rm7 over Web Serial, Remove on the logging meter 2 asks the long-run question first, then its dialog offers to forget the port\'s permission (off by default) with the serial monitor\'s words; three cards stay',
      ask !== null && !ask.dialog && /^Logging has run for 0:1\d:\d\d, and this would stop it\./.test(ask.text) && ask.focus === 'remove-no' && dlg.forget === false
        && /Forget it completely, with this port’s permission in the browser/.test(dlg.text) && /not kept under Hidden instruments/.test(dlg.text) && /serial monitor on this site loses the port too/.test(dlg.text) && /Add instrument and the browser’s list/.test(dlg.text) && /disconnected first/.test(dlg.text),
      `question "${ask === null ? 'none' : ask.text}" (focus ${ask === null ? '' : ask.focus}); dialog "${dlg.title}", option ${dlg.forget === null ? 'missing' : dlg.forget ? 'ticked' : 'off'}: "${dlg.text.slice(0, 160)}…"`);

    // A reload: Connect on load and Connect all; meter 2's port is asked *IDN? once, then SYST:LOC, and nothing else.
    await page.send('Page.reload', {}).catch(() => {});
    await sleep(500);
    await until('three connected on load', 20000, async () => (await connected()) === 3);
    await until('Connect all enabled', 5000, () => page.eval(`(() => { const b = ${button(CONNECT, 'Connect all')}; return b !== undefined && !b.disabled; })()`));
    await page.click(button(CONNECT, 'Connect all'));
    await sleep(3000);
    const w = await until('the reloaded tab\'s worker', 5000, () => benchWorker(page));
    const lines = JSON.parse(await w.eval(`JSON.stringify(self.__benchFake.since(0))`));
    const to2 = lines.filter((l) => l.inst === 'm2').map((l) => l.line);
    const state = { cards: await page.eval(READ_PANELS), roster: await page.eval(ROSTER), ports: await page.eval(`[...document.querySelectorAll('li[data-port]')].map((li) => li.dataset.status + ' ' + li.textContent.slice(0, 40))`) };
    await page.click(TAB('settings'));
    await until('the hidden list', 3000, () => page.eval(`${LIST} !== null && ${LIST}.innerText.includes(${JSON.stringify(serial2)})`));
    const row = (await page.eval(READ_HIDDEN)).rows.find((r) => r.text.includes(serial2));
    const s8 = await showAgain(page, serial2, 4);
    const back = await page.eval(READ_PANELS);
    check('rm8 after a reload, Connect on load and Connect all, the hidden meter 2 is not listed and its fake got only *IDN? and SYST:LOC; Settings lists it as plugged in; Show again and Connect all bring it back',
      state.cards.length === 3 && !state.cards.some((p) => p.serial === serial2) && !state.roster.some((r) => r.includes(serial2)) && to2.length >= 1 && to2[0] === '*IDN?' && to2.every((l) => l === '*IDN?' || l === 'SYST:LOC') && to2.includes('SYST:LOC')
        && row !== undefined && !row.sim && row.present && /Plugged in now/.test(row.text) && back.some((p) => p.serial === serial2 && p.status === 'connected'),
      `after the reload ${state.cards.length} cards (${state.cards.map((p) => p.serial).join(', ')}), roster ${state.roster.join(' | ')}, ports ${state.ports.join(' | ') || 'none listed'}; lines to meter 2: ${to2.join(' | ') || 'none'}; its row "${row === undefined ? 'none' : row.text}"; Show again in ${s8.ms} ms, then ${back.map((p) => `${p.serial} ${p.status}`).join(', ')}`);
  } finally {
    await browser.closePage(page);
  }
}
