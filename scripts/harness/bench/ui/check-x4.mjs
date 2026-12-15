// Instrument control: the browser checks of step X4 (x1-x9): after the first real run, the page never claims Remote,
// "Log" is the meter's own log, HOLD at a meter's panel, a mode told from the readback, warnings that can be
// acknowledged on the cards and the fronts, the way from a front to its details, a supply's total power, and a lost
// link said in the site's words. Called by check-deck.mjs (between d10 and d8) on its page: the Bench view, two per
// row, four instruments logging. What the simulated bench cannot be made to do from the page (hold a meter, give no
// CV/CC bit, miss answers, lose its port) the worker's messages are made to say on their way in (hook.mjs).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, until } from './cdp.mjs';
import { LANGUAGE, OVERFLOW, PANELS, THEME_GROUP } from './dom.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const FR = `[...document.querySelectorAll('[data-testid="bench-front"]')]`;
const DECKQ = `document.querySelector('[data-testid="bench-deck"]')`;
const VIEW = (v) => `document.querySelector('[data-act="page-view"] [data-view="${v}"]')`;
const DENS = (d) => `document.querySelector('[data-act="density"][data-density="${d}"]')`;
const TABS = `[...document.querySelectorAll('[data-testid="bench-deck"] [role="tab"]')]`;
const text = (e) => `((${e}) ? (${e}).innerText.replace(/\\s+/g, ' ').trim() : '')`;
const SEQ = 1000000;

/** What the worker's messages are made to say: `window.__x4`, read by `window.__patch` (hook.mjs). */
const SETUP = `(() => {
  window.__x4 = { held: null, ownLog: null, inferred: null, lost: null, diag: {} };
  window.__patch = (m) => {
    const s = window.__x4;
    if (m.type === 'state') {
      for (const i of m.state.instruments) {
        if (i.meter && i.key === s.held) i.meter.held = true;
        if (i.meter && i.key === s.ownLog) i.meter.logging = true;
        if (i.supply && i.key === s.inferred) { i.supply.channels[0].mode = 'CV'; i.supply.channels[0].modeInferred = true; }
        if (i.key === s.lost) { i.status = 'lost'; i.reason = 'unplugged'; i.message = ''; i.raw = 'An unknown system error has occurred.'; }
        const d = s.diag[i.key];
        if (d) {
          const acked = Math.max(i.diag.acked, 0, ...window.__acks.filter((a) => a.key === i.key).map((a) => a.upTo));
          i.diag = { total: i.diag.total + d.seqs.length, warnings: d.seqs.length, unseen: d.seqs.filter((q) => q > acked).length, last: Math.max(i.diag.last, ...d.seqs), acked };
        }
      }
    }
    if (m.type === 'done' && m.diagnostics) for (const i of m.diagnostics.instruments) { const d = s.diag[i.key]; if (d) Object.assign(i.counts, d.counts); }
  };
  return true;
})()`;

/** Contrast of every text under the elements `sel` matches, against what is drawn behind it. */
export const CONTRAST = (sel) => `(() => {
  const parse = (c) => { const m = c.match(/-?[\\d.]+(e-?\\d+)?/g).map(Number); const k = /^color\\(/.test(c) ? 255 : 1; return [m[0] * k, m[1] * k, m[2] * k, m.length > 3 ? m[3] : 1]; };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const bgOf = (e) => { const chain = []; for (; e; e = e.parentElement) chain.push(parse(getComputedStyle(e).backgroundColor)); let c = [255, 255, 255, 1]; for (let i = chain.length - 1; i >= 0; i--) c = over(chain[i], c); return c; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const out = { min: 99, n: 0, worst: '' };
  for (const r of document.querySelectorAll(${JSON.stringify(sel)})) {
    const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const e = t.parentElement; const cs = getComputedStyle(e);
      if (t.textContent.trim() === '' || cs.display === 'none' || cs.visibility === 'hidden' || e.closest('[hidden]') !== null || e.closest('li[aria-hidden="true"]') !== null || (cs.position === 'absolute' && cs.clipPath !== 'none')) continue;
      const a = lum(over(parse(cs.color), bgOf(e))), b = lum(bgOf(e)); const q = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      out.n++; if (q < out.min) { out.min = q; out.worst = t.textContent.trim().slice(0, 30); }
    }
  }
  return out;
})()`;

export async function x4Checks(page, { check, shots }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  const fake = async (change) => {
    await page.eval(`(() => { Object.assign(window.__x4, ${JSON.stringify(change)}); return window.__replay(); })()`);
    await sleep(450);
  };
  const setDensity = async (d) => { await page.click(DENS(d)); await until(`density ${d}`, 3000, () => page.eval(`${DECKQ}.dataset.density === '${d}'`)); await sleep(300); };
  await page.eval(SETUP);
  const keys = await page.eval(`${FR}.map((f) => f.getAttribute('aria-label').replace(' ', ':'))`);
  const [m1, m2, s1] = keys;

  // ---- x1: never Remote (D57) -------------------------------------------------------------------------------------
  const words = ['bench.ts', 'benchDeck.ts', 'benchView.ts', 'benchWarn.ts'].map((f) => readFileSync(path.join(root, 'lib/ui/i18n', f), 'utf8')).join('\n');
  const claims = words.match(/[^'\n]*(\bremote\b|Unlock Keys|keys lock|tastene låses|låses|fjernstyr)[^'\n]*/gi) || [];
  const linkOf = `${FR}.map((f) => { const s = f.querySelector('[data-testid="bench-screen"]'); return s.dataset.link + ':' + s.querySelector('[data-ann="link"]').textContent; })`;
  const a = await page.eval(`({ links: ${linkOf}, remote: /\\bRemote\\b/.test(document.body.innerText), give: (${FR}[0].querySelector('[data-act="give"]') || { textContent: '' }).textContent, help: (${FR}[0].querySelector('[data-act="give"]') || { title: '' }).title })`);
  await page.click(`${FR}[0].querySelector('[data-act="give"]')`);
  await until('meter 1 paused', 6000, () => page.eval(`${FR}[0].dataset.status === 'paused'`));
  await sleep(300);
  const b = await page.eval(`({ links: ${linkOf}, state: ${text(`${FR}[0].querySelector('[role="status"]')`)}, take: (${FR}[0].querySelector('[data-act="take"]') || { textContent: '' }).textContent })`);
  await page.click(`${FR}[0].querySelector('[data-act="take"]')`);
  await until('meter 1 read again', 6000, () => page.eval(`${FR}[0].dataset.status === 'connected'`));
  check('x1 the page never claims Remote: Local while read, the button pauses the reading', a.links.every((l) => l === 'local:Local') && !a.remote && a.give === 'Pause reading' && /stays in Local/.test(a.help)
    && b.links[0] === 'paused:Local' && b.links[1] === 'local:Local' && /^Reading paused/.test(b.state) && b.take === 'Resume reading' && claims.length === 0,
    `four fronts read: ${a.links.join(', ')}; no "Remote" on the page; the button "${a.give}" ("${a.help.slice(0, 60)}…"); after it meter 1's display says ${b.links[0]}, its state "${b.state.slice(0, 60)}", the button "${b.take}"; the words of lib/ui/i18n/bench*.ts claim remote or locked keys ${claims.length} time(s)${claims.length > 0 ? `: ${claims.slice(0, 2).join(' | ')}` : ''}`);

  // ---- x2: Log is the meter's own (D58) ---------------------------------------------------------------------------
  const logOf = `${FR}.map((f) => { const l = f.querySelector('[data-testid="bench-screen"] [data-ann="log"]'); return (l.hasAttribute('data-lit') ? 'lit' : 'off') + (l.getAttribute('aria-hidden') === 'true' ? '/hidden' : ''); })`;
  const toolSigns = `${FR}.slice(0, 3).map((f) => f.hasAttribute('data-logging') && /^Logging$/.test(f.querySelector('header [data-state]').textContent.trim()) && f.querySelector('header [class*="file"]') !== null)`;
  const log0 = await page.eval(logOf);
  await fake({ ownLog: m1 });
  const log1 = await page.eval(`({ log: ${logOf}, title: ${FR}[0].querySelector('[data-ann="log"]').title, tool: ${toolSigns}, hint: ${text(`${FR}[0]`)} })`);
  await fake({ ownLog: null });
  const log2 = await page.eval(logOf);
  check('x2 "Log" on a display is the meter\'s own log; the tool\'s logging keeps its own signs', log0.every((l) => l === 'off/hidden') && log1.log.join() === 'lit,off/hidden,off/hidden,off/hidden' && /writing a log of its own/.test(log1.title)
    && log1.tool.every(Boolean) && /The meter is also writing a log of its own/.test(log1.hint) && log2.every((l) => l === 'off/hidden'),
    `four instruments logged by the tool, no meter logging on its own: Log ${log0.join(', ')}; meter 1 made to log on its own: ${log1.log.join(', ')} ("${log1.title}"), and back: ${log2.join(', ')}; the tool's own signs (outline, "Logging", the file) on the three with a file: ${log1.tool.join()}`);

  // ---- x3: HOLD at a meter's panel (F6) ---------------------------------------------------------------------------
  const v0 = await page.eval(`${FR}[0].querySelector('[data-live="value"]').textContent`);
  await fake({ held: m1 });
  const h = await page.eval(`(() => { const f = ${FR}[0]; const s = f.querySelector('[data-testid="bench-screen"]'); const ann = s.querySelector('[data-ann="hold"]');
    return { key: f.querySelector('[data-key="hold"]').dataset.lit || '', other: ${FR}[1].querySelector('[data-key="hold"]').dataset.lit || '', held: s.hasAttribute('data-held'), ann: (ann.hasAttribute('data-lit') ? 'lit ' : 'off ') + ann.textContent,
      tag: (s.querySelector('[data-held-tag]') || { textContent: '' }).textContent, value: f.querySelector('[data-live="value"]').textContent, state: ${text(`${FR}[0].querySelector('[role="status"]')`)},
      pill: f.querySelector('header [data-state]').textContent.trim(), keyName: f.querySelector('[data-key="hold"]').getAttribute('aria-label') }; })()`);
  check('x3 a meter held at its panel: HOLD lit, "Held on the instrument", the reading kept and marked, rows paused', h.key === 'on' && h.other === '' && h.held && h.ann === 'lit Hold' && h.tag === 'Hold' && /\d/.test(h.value)
    && /^Held on the instrument No rows are written while it is held/.test(h.state) && h.pill === 'Logging paused',
    `meter 1 made held: its HOLD key lit "${h.key}" ("${h.keyName}"), meter 2's "${h.other}"; the display's status line "${h.ann}", the reading "${h.value.trim()}" (was "${v0.trim()}") with the tag "${h.tag}"; the state "${h.state}"; the pill "${h.pill}"`);

  // ---- x4 (display part), x7: a mode told from the readback, the supply's total power -------------------------------
  await fake({ inferred: s1 });
  const inf = await page.eval(`(() => { const b = ${FR}[2].querySelector('[data-ch="1"] [data-mode]'); return b === null ? null : { mode: b.dataset.mode, inferred: b.hasAttribute('data-inferred'), title: b.title, said: b.querySelector('span:not([aria-hidden])') ? b.querySelector('span:not([aria-hidden])').textContent : '', shown: b.querySelector('[aria-hidden]') ? b.querySelector('[aria-hidden]').textContent : '' }; })()`);
  const pw = await page.eval(`[2, 3].map((n) => { const s = ${FR}[n].querySelector('[data-testid="bench-screen"]'); const g = (k) => (s.querySelector('[data-live="' + k + '"]') || { textContent: '' }).textContent; const t = s.querySelector('[data-ann="total"]');
    return { w1: g('w1'), w2: g('w2'), wt: g('wt'), label: t.innerText.trim(), shown: getComputedStyle(t).visibility }; })`);
  const watts = (s) => { const v = parseFloat(s); return Number.isFinite(v) ? v * (/mW/.test(s) ? 1e-3 : /µW|uW/.test(s) ? 1e-6 : 1) : 0; };
  const sum = watts(pw[0].w1) + watts(pw[0].w2);
  check('x4 a mode told from the readback is marked, with its reason', inf !== null && inf.mode === 'CV' && inf.inferred && inf.shown === 'CV≈' && inf.said === 'CV (told from the readback)' && /neither CV nor CC/.test(inf.title),
    inf === null ? 'supply 1 channel 1 shows no mode' : `supply 1 channel 1 made inferred: the display's badge "${inf.shown}" (dashed edge ${inf.inferred}), read out "${inf.said}", on hover "${inf.title.slice(0, 70)}…"`);
  check('x7 a supply\'s total power on its display, as its own status line has it', /^Total \d+(\.\d+)? m?W$/.test(pw[0].label) && pw[0].shown === 'visible' && Math.abs(watts(pw[0].wt) - sum) <= 1.5e-4 && pw[1].wt === '' && pw[1].shown === 'hidden',
    `supply 1: "${pw[0].label}" against ${pw[0].w1} + ${pw[0].w2 || '0'} = ${(sum * 1000).toFixed(2)} mW; supply 2 (master off): "${pw[1].wt}", the line ${pw[1].shown}`);

  // ---- x8 and x6 (W6): a lost link in the site's words; a front leads to its details ---------------------------------
  await fake({ lost: m2 });
  const lost = await page.eval(`(() => { const f = ${FR}[1]; return { state: ${text(`${FR}[1].querySelector('[role="status"]')`)}, link: f.querySelector('[data-testid="bench-screen"]').dataset.link + ':' + f.querySelector('[data-ann="link"]').textContent, all: f.innerText, plate: [...f.querySelectorAll('[data-deck] p[data-reason]')].map((e) => e.innerText.trim()).join(), details: !!f.querySelector('[data-act="front-details"]') }; })()`);
  await page.click(`${FR}[1].querySelector('[data-act="front-details"]')`);
  await until('one at a time with details', 4000, () => page.eval(`${DECKQ}.dataset.density === 'single' && document.querySelector('[data-testid="bench-deck-details"]') !== null`));
  await sleep(300);
  const det = await page.eval(`(() => { const d = document.querySelector('[data-testid="bench-deck-details"]'); return { label: d.getAttribute('aria-label'), raw: d.querySelector('[data-item="raw"] dd').textContent, focus: d.contains(document.activeElement), shown: ${FR}.map((f) => f.getAttribute('aria-label')).join(), auto: document.querySelector('[data-act="density-auto"]') !== null, warn: !!d.querySelector('[data-testid="bench-warnings"]') }; })()`);
  await fake({ lost: null });
  const count = (s, re) => (s.match(re) || []).length;
  check('x8 a lost link says its state once with the reason in the site\'s words; the browser\'s text only in the details', count(lost.all, /Lost/g) === 1 && lost.state === 'Lost: waiting for it to come back' && lost.plate === '! Its USB port went away: a cable, the hub or its power.' && count(lost.all, /USB port went away/g) === 1 && !/unknown system error/.test(lost.all)
    && lost.link === 'none:No link' && det.raw === 'An unknown system error has occurred.',
    `meter 2 made lost (unplugged, with Chrome's text): its state "${lost.state}", across its display "${lost.plate}" ("Lost" ${count(lost.all, /Lost/g)} time(s) on the front, the browser's text ${/unknown system error/.test(lost.all) ? 'shown' : 'not shown'}), its display "${lost.link}"; its details: "Last text from the link" "${det.raw}"`);
  check('x6 every front leads to its details: two per row shows it one at a time with them open', lost.details && /HMC8012 SIM0002/.test(det.label) && det.shown === 'HMC8012 SIM0002' && det.focus && det.auto && det.warn,
    `meter 2's "Details" (in every front's line, two per row): the bench now shows ${det.shown} one at a time, its details open ("${det.label}") with the focus in them and their warnings block, and "Fit the window" offered to go back`);

  // ---- x5 (Bench view, W5): new warnings marked on the front and its tab; acknowledged in the details ----------------
  await setDensity('two');
  await fake({ diag: { [m2]: { seqs: [SEQ + 1, SEQ + 2, SEQ + 3], counts: { missed: 2, fault: 1, busy: 1, hold: 1 } } } });
  const marks = await page.eval(`${FR}.map((f) => { const m = f.querySelector('header [data-act="trouble"]'); return m === null ? '' : m.textContent.replace(/\\s+/g, ' ').trim(); })`);
  await page.click(`${FR}[1].querySelector('header [data-act="trouble"]')`);
  await until('the details of meter 2', 4000, () => page.eval(`${DECKQ}.dataset.density === 'single' && document.querySelector('[data-testid="bench-deck-details"] [data-testid="bench-warnings"]') !== null`));
  await sleep(600);
  const W = `document.querySelector('[data-testid="bench-deck-details"] [data-testid="bench-warnings"]')`;
  const w0 = await page.eval(`({ text: ${text(W)}, tab: ${TABS}.map((t) => t.querySelector('[data-live^="tabn:"]').textContent).join('|'), focus: document.querySelector('[data-testid="bench-deck-details"]').contains(document.activeElement) })`);
  await page.click(`${W}.querySelector('[data-act="ack"]')`);
  await until('acknowledged', 4000, () => page.eval(`${FR}[0].querySelector('header [data-act="trouble"]') === null && ${W}.dataset.unseen === '0'`)).catch(() => {});
  await sleep(300);
  const w1 = await page.eval(`({ text: ${text(W)}, acks: JSON.stringify(window.__acks), mark: ${FR}[0].querySelector('header [data-act="trouble"]') !== null, tab: ${TABS}.map((t) => t.querySelector('[data-live^="tabn:"]').textContent).join('|') })`);
  await fake({ diag: { [m2]: { seqs: [SEQ + 1, SEQ + 2, SEQ + 3, SEQ + 4], counts: { missed: 3, fault: 1, busy: 1, hold: 1 } } } });
  const w2 = await page.eval(`({ mark: (${FR}[0].querySelector('header [data-act="trouble"]') || { textContent: '' }).textContent.replace(/\\s+/g, ' ').trim(), tab: ${TABS}.map((t) => t.querySelector('[data-live^="tabn:"]').textContent).join('|') })`);
  check('x5 new warnings are marked on a front and its tab, and go when acknowledged until a new one comes', marks[0] === '' && marks[2] === '' && marks[3] === '' && /^3 new warnings since you last acknowledged\. Show the details\.$/.test(marks[1])
    && /3 new since you last acknowledged · 3 in all since it connected/.test(w0.text) && /Missed answers 2/.test(w0.text) && /Faults 1/.test(w0.text) && /Not warnings: Busy while its own log started or stopped 1/.test(w0.text) && /HOLD at its panel 1/.test(w0.text) && w0.focus && w0.tab === '|!||'
    && /Nothing new since you last acknowledged\. · 3 in all/.test(w1.text) && w1.acks === JSON.stringify([{ key: m2, upTo: SEQ + 3 }]) && !w1.mark && w1.tab === '|||' && /^1 new warning since you last acknowledged/.test(w2.mark) && w2.tab === '|!||',
    `marks beside the model names: ${marks.map((m) => `"${m.slice(0, 40)}"`).join(', ')}; meter 2's mark opens its details (focus in them) saying "${w0.text.slice(0, 160)}"; the tabs' marks "${w0.tab}"; "Acknowledge" posted ${w1.acks} and the details then say "${w1.text.slice(0, 80)}", no mark, tabs "${w1.tab}"; one new warning brings "${w2.mark.slice(0, 40)}" and the tab's mark back`);

  // ---- x5 (cards, W4) and x4 (focus): the card's mark and its back; a mode told from the readback in Standard ----------
  await page.click(VIEW('cards'));
  await until('the cards', 4000, () => page.eval(`${PANELS}.length === 4`));
  await sleep(500);
  const P = (n) => `${PANELS}[${n}]`;
  const c0 = await page.eval(`${PANELS}.map((p) => getComputedStyle(p.querySelector('[data-act="trouble"]')).display === 'none' ? '' : p.querySelector('[data-act="trouble"]').textContent.replace(/\\s+/g, ' ').trim())`);
  await page.click(`${P(1)}.querySelector('[data-act="trouble"]')`);
  await sleep(700);
  const CW = `${P(1)}.querySelector('[data-testid="bench-warnings"]')`;
  const cw0 = await page.eval(`({ face: ${P(1)}.dataset.face, text: ${text(CW)} })`);
  await shot('x4-card-warnings');
  await page.click(`${CW}.querySelector('[data-act="ack"]')`);
  await until('the card acknowledged', 4000, () => page.eval(`${CW}.dataset.unseen === '0'`)).catch(() => {});
  await sleep(300);
  const cw1 = await page.eval(`({ text: ${text(CW)}, focus: document.activeElement.textContent.trim(), acks: window.__acks.length })`);
  await page.click(`${P(1)}.querySelector('[data-act="flip"]')`);
  await sleep(400);
  const cMark = await page.eval(`getComputedStyle(${P(1)}.querySelector('[data-act="trouble"]')).display`);
  const held = await page.eval(`({ state: ${text(`${P(0)}.querySelector('[role="status"]')`)}, tag: (${P(0)}.querySelector('[data-testid="bench-held"]') || { textContent: '' }).textContent, value: ${P(0)}.querySelector('[data-live="value"]').textContent, pill: ${P(0)}.querySelector('header [data-state]').textContent.trim() })`);
  await page.eval(`${P(2)}.querySelector('[data-act="flip"]').focus()`);
  await page.key('Tab', 'Tab', 9);
  await sleep(250);
  const focusInf = await page.eval(`(() => { const a = document.activeElement; const tip = a && a.nextElementSibling; return { name: a ? a.getAttribute('aria-label') : '', tip: tip ? getComputedStyle(tip).display : '', tipText: tip ? tip.textContent : '', badge: ${P(2)}.querySelector('b[data-inferred]') !== null, item: ${P(2)}.querySelector('[data-item="mode1"] dd').textContent }; })()`);
  check('x9 a card\'s mark shows its new warnings, the back acknowledges them; HOLD and an inferred mode on a card', c0[0] === '' && c0[2] === '' && /^1 new warning since you last acknowledged/.test(c0[1]) && cw0.face === 'back' && /1 new since you last acknowledged · 4 in all since it connected/.test(cw0.text) && /Missed answers 3/.test(cw0.text)
    && /Nothing new since you last acknowledged/.test(cw1.text) && cw1.focus === 'Back to reading' && cw1.acks === 2 && cMark === 'none'
    && /^Held on the instrument/.test(held.state) && held.tag === 'Held' && /\d/.test(held.value) && held.pill === 'Logging paused'
    && focusInf.name === 'CV (told from the readback)' && focusInf.tip === 'block' && /neither CV nor CC/.test(focusInf.tipText) && focusInf.badge && focusInf.item === 'CV, told from the readback',
    `cards' marks ${c0.map((m) => `"${m.slice(0, 30)}"`).join(', ')}; meter 2's leads to its back: "${cw0.text.slice(0, 110)}"; Acknowledge: "${cw1.text.slice(0, 60)}", focus on "${cw1.focus}", the mark ${cMark === 'none' ? 'gone' : 'still there'} on its front; meter 1 held: "${held.state.slice(0, 60)}", tag "${held.tag}", reading "${held.value.trim()}", pill "${held.pill}"; supply 1's ≈ reached by Tab: "${focusInf.name}", its reason shown (${focusInf.tip}): "${focusInf.tipText.slice(0, 50)}…"; the back's mode "${focusInf.item}"`);

  // Norwegian words for HOLD and the warnings.
  await fake({ diag: { [m2]: { seqs: [SEQ + 1, SEQ + 2, SEQ + 3, SEQ + 4, SEQ + 5], counts: { missed: 4, fault: 1, busy: 1, hold: 1 } } } });
  await page.click(LANGUAGE);
  await sleep(700);
  const nb = await page.eval(`({ held: ${text(`${P(0)}.querySelector('[role="status"]')`)}, mark: ${P(1)}.querySelector('[data-act="trouble"]').textContent.replace(/\\s+/g, ' ').trim() })`);
  await page.click(LANGUAGE);
  await sleep(500);

  // ---- widths and contrast with everything shown --------------------------------------------------------------------
  await page.click(`${P(1)}.querySelector('[data-act="trouble"]')`);
  await sleep(500);
  const con = {};
  const SEL = '[data-testid="bench-warnings"], [data-testid="bench-held"], [data-testid="bench-panel"] [data-act="trouble"], [data-testid="bench-panel"] [role="status"], [data-testid="bench-panel"] b[data-inferred], [data-testid="bench-front"] header, [data-testid="bench-front"] [role="status"], [data-testid="bench-screen"] [data-ann], [data-testid="bench-screen"] [data-held-tag], [data-testid="bench-screen"] [data-mode]';
  const widths = {};
  for (const theme of ['dark', 'light']) {
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme === 'dark' ? 1 : 0}]`);
    await sleep(400);
    con[theme] = { cards: await page.eval(CONTRAST(SEL)) };
    await page.click(VIEW('bench'));
    await until('the fronts', 4000, () => page.eval(`${FR}.length > 0`));
    await sleep(500);
    con[theme].deck = await page.eval(CONTRAST(SEL));
    if (theme === 'dark') await shot('x4-deck-dark');
    await page.click(VIEW('cards'));
    await until('the cards', 4000, () => page.eval(`${PANELS}.length === 4`));
    await sleep(300);
  }
  await page.size(390, 844, true);
  await sleep(600);
  widths.cards = await page.eval(OVERFLOW);
  await page.size(1280, 900);
  await sleep(400);
  await page.click(VIEW('bench'));
  await sleep(600);
  for (const d of ['two', 'single']) {
    await page.click(DENS(d));
    await page.size(390, 844, true);
    await sleep(600);
    widths[d] = await page.eval(OVERFLOW);
    widths[`${d}Small`] = await page.eval(`[...document.querySelectorAll('[data-testid="bench-front"] header [data-act="trouble"], [data-testid="bench-front"] [data-act="front-details"], [data-testid="bench-warnings"] button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && Math.min(r.width, r.height) < 43.5; }).length`);
    await page.size(1280, 900);
    await sleep(400);
  }
  const wOk = ['cards', 'two', 'single'].every((k) => widths[k].scroll <= widths[k].inner) && widths.twoSmall === 0 && widths.singleSmall === 0;
  const cOk = ['dark', 'light'].every((t) => con[t].cards.min >= 4.5 && con[t].deck.min >= 4.5 && con[t].cards.n >= 10 && con[t].deck.n >= 10);
  check('x10 Norwegian words, no sideways scroll at 390 px and contrast with the marks, HOLD and the warnings shown', /^Holdt på instrumentet/.test(nb.held) && /^1 ny advarsel siden du sist kvitterte/.test(nb.mark) && wOk && cOk,
    `Bokmål: "${nb.held.slice(0, 50)}", the mark "${nb.mark.slice(0, 50)}"; at 390 px scrollWidth cards ${widths.cards.scroll}, two per row ${widths.two.scroll}, one at a time ${widths.single.scroll} (window ${widths.cards.inner}), marks and Details buttons under 44 px: ${widths.twoSmall + widths.singleSmall}; contrast ${['dark', 'light'].map((t) => `${t}: cards ${con[t].cards.min.toFixed(1)} of ${con[t].cards.n} texts ("${con[t].cards.worst}"), fronts ${con[t].deck.min.toFixed(1)} of ${con[t].deck.n} ("${con[t].deck.worst}")`).join('; ')} (4.5 wanted)`);

  // Back as d8 expects it: nothing faked, the Bench view two per row, the light theme.
  await page.eval(`(() => { window.__x4 = { held: null, ownLog: null, inferred: null, lost: null, diag: {} }; return window.__replay(); })()`);
  await setDensity('two');
  await sleep(400);
}
