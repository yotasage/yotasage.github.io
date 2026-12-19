// Instrument control, the page in a browser: the checks of step BL566b (sn1–sn12, `--sensor`): an HMC8012's SENSOR
// (temperature) set-up on the page (docs/bench/notes-BL566-R0.md D-S3, D-S6 to D-S8). On `#sim-sensor` the simulated
// bench has both meters on SENSOR: meter 1 a 2-wire PT100 read in °F, meter 2 set to 4W on that 2-wire sensor, so it
// shows SENSOR? (BL566a, lib/bench/sim/hmc8012.ts `simSensor`). Checks the unit on the cards in both looks, in option
// Sizes' Detailed figures and Compact card, on the bench view's fronts and tabs; the Screen look's marks (PT100, RTD 2W
// or RTD 4W) and the Standard look's line; SENSOR? in the reading's place (never "over range"), with its reason on
// hover; the bench view's own SENSOR menu (PT Type, Connection with the set one marked, Unit, Null, PAGE) whose keys
// are refused as every control key is; the log files' sensor lines and column; the diagnostics' SENSOR? sentence;
// 390 px and 1366 px without sideways overflow; Bokmål. Nothing is sent to a real instrument.

import { sleep, until } from './cdp.mjs';
import { button, LANGUAGE, OVERFLOW, PANELS, READ_FILES, SESSION, TAB } from './dom.mjs';
import { checkMeterFile } from './files.mjs';
import { MESSAGE_HOOK } from './hook.mjs';

const M1 = 'HMC8012:SIM0001';
const M2 = 'HMC8012:SIM0002';
const CARD = (k) => `document.querySelector('[data-testid="bench-panel"][data-order-key="${k}"]')`;
const FRONT = (k) => `document.querySelector('[data-testid="bench-front"][data-order-key="${k}"]')`;
/** The reading of a card or front (its first `value` and `unit`), the value's title, the marks, the Standard line. */
const FACE = (item) => `(() => { const c = ${item}; if (!c) return null; const v = c.querySelector('[data-live="value"]'); const u = c.querySelector('[data-live="unit"]');
  const line = c.querySelector('[data-sensor]');
  return { value: v ? v.textContent.trim() : null, unit: u ? u.textContent.trim() : null, title: v ? v.getAttribute('title') : null,
    marks: [...c.querySelectorAll('[data-mark]')].map((m) => m.textContent.trim()), line: line ? line.textContent.replace(/\\s+/g, ' ').trim() : null }; })()`;
/** The soft labels beside a front's display: label, second line, the marked Connection. */
const SOFT = (k) => `(() => { const f = ${FRONT(k)}; const ol = f && [...f.querySelectorAll('ol')].find((o) => o.getAttribute('aria-hidden') === 'true'); if (!ol) return null;
  return [...ol.children].map((li) => ({ label: li.querySelector('span') ? li.querySelector('span').textContent : '', sub: li.querySelector('small') ? li.querySelector('small').textContent : '',
    on: [...li.querySelectorAll('small b[data-on]')].map((b) => b.textContent).join(), kind: li.dataset.kind || '' })); })()`;
const VIEW = (v) => `document.querySelector('[data-act="page-view"] [data-view="${v}"]')`;
const LOOK = (l) => `document.querySelector('[data-act="look-tool"] [data-look="${l}"]')`;
const brief = (f) => (f === null ? 'none' : `"${f.value}" "${f.unit}"${f.marks.length ? ` marks ${f.marks.join('|')}` : ''}${f.line ? ` line "${f.line}"` : ''}`);
/** Sideways overflow of the page, and the most any sensor line or mark sticks out of its screen or card. */
const OVER = `(() => { let o = 0; for (const l of document.querySelectorAll('[data-sensor]')) { const box = l.closest('[data-testid="bench-screen"], [data-std]') || l.parentElement; const b = box.getBoundingClientRect();
  for (const e of [l, ...l.querySelectorAll('*')]) { const r = e.getBoundingClientRect(); if (r.width > 0) o = Math.max(o, r.right - b.right, b.left - r.left); } if (l.scrollWidth > l.clientWidth + 1) o = Math.max(o, l.scrollWidth - l.clientWidth); }
  return { scroll: document.documentElement.scrollWidth, inner: window.innerWidth, over: +o.toFixed(1) }; })()`;

/** A picture of the window (at most 1000 px wide) with `item` in sight. */
async function shot(page, shots, name, item = null) {
  if (shots === null || shots === undefined) return;
  if (item !== null) {
    await page.eval(`(() => { (${item}).scrollIntoView({ block: 'center' }); return 1; })()`);
    await sleep(250);
  }
  const { writeFileSync } = await import('node:fs');
  const path = await import('node:path');
  const m = await page.eval('({ w: innerWidth, h: innerHeight })');
  const scale = Math.min(1, 1000 / m.w);
  const r = await page.send('Page.captureScreenshot', scale < 1 ? { format: 'png', clip: { x: 0, y: 0, width: m.w, height: m.h, scale } } : { format: 'png' });
  writeFileSync(path.join(shots, name), Buffer.from(r.data, 'base64'));
}

async function ready(page) {
  await until('both meters on SENSOR: meter 1 in °F, meter 2 SENSOR?', 20000, async () => {
    const a = await page.eval(FACE(CARD(M1)));
    const b = await page.eval(FACE(CARD(M2)));
    return a !== null && b !== null && /\d/.test(a.value ?? '') && a.unit === '°F' && b.value === 'SENSOR?';
  }, 200);
}

/** The page again, at Standard unless `keepSize` (the size switch's choice kept over the reload). */
async function reload(page, keepSize = false) {
  if (!keepSize) await page.eval(`(() => { localStorage.removeItem('bench.cards.size'); return 1; })()`);
  await page.eval(`(() => { history.replaceState(null, '', location.pathname + '#sim-sensor'); return 1; })()`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(300);
  await until('four connected cards', 15000, () => page.eval(`${PANELS}.length === 4 && ${PANELS}.every((p) => p.dataset.status === 'connected')`));
  await ready(page);
}

export async function sensorChecks(browser, base, { check, shots, errors, download }) {
  const page = await browser.newPage(`${base}/instruments/main#sim-sensor`, errors);
  // sn12 makes the worker's state say meter 1's null is on (the simulated bench has it off): hook.mjs's `__patch`.
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: MESSAGE_HOOK });
  await page.size(1366, 768);
  await until('four connected cards', 15000, () => page.eval(`${PANELS}.length === 4 && ${PANELS}.every((p) => p.dataset.status === 'connected')`));
  await reload(page);

  // ---- sn1: the Screen look: °F, the marks, SENSOR? ----------------------------------------------------------------
  await page.click(LOOK('screen'));
  await sleep(500);
  const s1 = await page.eval(FACE(CARD(M1)));
  const s2 = await page.eval(FACE(CARD(M2)));
  const align = await page.eval(`(() => { const c = ${CARD(M1)}; const l = c.querySelector('[data-sensor]'); const p = l.closest('p'); const v = c.querySelector('[data-live="value"]').getBoundingClientRect();
    const n = c.querySelector('[data-null]'); const ms = [...l.querySelectorAll('[data-mark]')].map((e) => e.getBoundingClientRect());
    return { left: +(ms[0].left - p.getBoundingClientRect().left).toFixed(1), oneRow: ms.every((r) => Math.abs(r.top - ms[0].top) < 1), above: ms[0].bottom <= v.top + 1,
      nullText: n ? n.textContent.replace(/\\s+/g, ' ').trim() : null, nullBelow: n !== null && n.getBoundingClientRect().top >= v.bottom - 1 }; })()`);
  check('sn1 the Screen look: meter 1 reads in °F with PT100 and RTD 2W at the left of the line above the reading (one row; where DC V has its range), its null under the reading as every function has it ("Null: Off"); meter 2 shows SENSOR? with no unit and RTD 4W',
    /^\s*\d+\.\d+$/.test(s1.value) && s1.unit === '°F' && s1.marks.join() === 'PT100,RTD 2W' && align.left <= 1 && align.oneRow && align.above && /^Null: off$/i.test(align.nullText ?? '') && align.nullBelow
      && s2.value === 'SENSOR?' && s2.unit === '' && s2.marks.join() === 'PT100,RTD 4W',
    `meter 1 ${brief(s1)} (first mark ${align.left} px from the line's left, one row ${align.oneRow}, above the reading ${align.above}; null "${align.nullText}" under it ${align.nullBelow}); meter 2 ${brief(s2)}`);
  await shot(page, shots, 'sensor-screen-cards.png', CARD(M1));

  // ---- sn2: SENSOR? is never over range, and says why on hover -------------------------------------------------------
  await sleep(1500);
  const s2b = await page.eval(FACE(CARD(M2)));
  const text2 = await page.eval(`${CARD(M2)}.innerText`);
  check('sn2 SENSOR? stays (not a number, not "over range") and its title says why',
    s2b.value === 'SENSOR?' && !/over range/i.test(text2) && s2b.title === 'No valid reading: check the sensor and the 2W/4W setting.',
    `meter 2 "${s2b.value}", title "${s2b.title}", "over range" on the card: ${/over range/i.test(text2)}`);

  // ---- sn3: the Standard look ----------------------------------------------------------------------------------------
  await page.click(LOOK('standard'));
  await sleep(600);
  const d1 = await page.eval(FACE(CARD(M1)));
  const d2 = await page.eval(FACE(CARD(M2)));
  check('sn3 the Standard look: "PT100 · 2-wire · °F" under meter 1\'s reading in °F, "PT100 · 4-wire · °C" under meter 2\'s SENSOR? with its reason',
    /\d/.test(d1.value) && d1.unit === '°F' && d1.line === 'PT100 · 2-wire · °F' && d2.value === 'SENSOR?' && d2.unit === '' && d2.line === 'PT100 · 4-wire · °C' && d2.title !== null,
    `meter 1 ${brief(d1)}; meter 2 ${brief(d2)}, title "${d2.title}"`);
  await shot(page, shots, 'sensor-standard-cards.png', CARD(M1));
  await page.click(LOOK('screen'));
  await sleep(300);

  // ---- sn4: the sizes: Detailed's figures in °F, Compact's SENSOR? ----------------------------------------------------
  await reload(page, true);
  await page.click(`document.querySelector('[data-act="card-size"] [data-size="detailed"]')`);
  await until('cards detailed', 3000, () => page.eval(`${PANELS}.every((p) => p.dataset.size === 'detailed')`));
  await sleep(3500);
  const figs = await page.eval(`(() => { const f = ${CARD(M1)}.querySelector('[data-testid="trend-figures"]'); const p = ${CARD(M1)}.querySelector('[data-trend-panel][data-variant="detail"]');
    return { figs: f ? f.innerText.replace(/\\s+/g, ' ') : '', labels: p ? [...p.querySelectorAll('[data-tl]')].map((e) => e.textContent).join('|') : '' }; })()`);
  await page.click(`document.querySelector('[data-act="card-size"] [data-size="compact"]')`);
  await until('cards compact', 3000, () => page.eval(`${PANELS}.every((p) => p.dataset.size === 'compact')`));
  await sleep(600);
  const c1 = await page.eval(FACE(CARD(M1)));
  const c2 = await page.eval(FACE(CARD(M2)));
  await page.click(`document.querySelector('[data-act="card-size"] [data-size="standard"]')`);
  check('sn4 the sizes: Detailed\'s figures and trend labels of meter 1 in °F (no °C); a Compact card shows meter 1 in °F and meter 2 SENSOR?',
    /°F/.test(figs.figs) && !/°C/.test(figs.figs + figs.labels) && /\d/.test(c1.value) && c1.unit === '°F' && c2.value === 'SENSOR?' && c2.unit === '',
    `figures "${figs.figs.slice(0, 160)}"; labels "${figs.labels}"; Compact: meter 1 ${brief(c1)}, meter 2 ${brief(c2)}`);
  await reload(page);

  // ---- sn5–sn7: the bench view's fronts -----------------------------------------------------------------------------
  await page.click(VIEW('bench'));
  await until('the bench view', 5000, () => page.eval(`${FRONT(M1)} !== null && ${FRONT(M2)} !== null`));
  await sleep(800);
  const f1 = await page.eval(FACE(FRONT(M1)));
  const f2 = await page.eval(FACE(FRONT(M2)));
  check('sn5 the bench view\'s fronts: meter 1 in °F with PT100 and RTD 2W, meter 2 SENSOR? with RTD 4W',
    /\d/.test(f1.value) && f1.unit === '°F' && f1.marks.join() === 'PT100,RTD 2W' && f2.value === 'SENSOR?' && f2.unit === '' && f2.marks.join() === 'PT100,RTD 4W',
    `meter 1 ${brief(f1)}; meter 2 ${brief(f2)}`);
  await shot(page, shots, 'sensor-front.png', FRONT(M1));

  const k1 = await page.eval(SOFT(M1));
  const k2 = await page.eval(SOFT(M2));
  const line = (k) => (k === null ? 'none' : k.map((x) => `${x.label}${x.sub ? `/${x.sub}` : ''}${x.on ? `[${x.on}]` : ''}`).join(', '));
  check('sn6 a front on SENSOR has the meter\'s SENSOR menu: PT Type/PT100, Connection 2W 4W with the set one marked, Unit/°F, Null/Off, PAGE in the fifth place',
    k1 !== null && line(k1) === 'PT Type/PT100, Connection/2W4W[2W], Unit/°F, Null/Off, PAGE 1|2' && k1.slice(0, 4).every((x) => x.kind === 'control') && k2 !== null && k2[1].on === '4W' && k2[2].sub === '°C',
    `meter 1: ${line(k1)}; meter 2: ${line(k2)}`);

  const said = [];
  for (const id of ['sens.pt', 'sens.wires', 'sens.unit', 'sens.null']) {
    await page.click(`${FRONT(M1)}.querySelector('button[data-key="${id}"]')`);
    await sleep(120);
    said.push(await page.eval(`(() => { const m = ${FRONT(M1)}.querySelector('[data-testid="bench-front-msg"]'); return { text: m.innerText.replace(/\\s+/g, ' '), kind: m.dataset.said || '' }; })()`));
  }
  const titles = await page.eval(`['sens.pt', 'sens.wires', 'sens.unit', 'sens.null'].map((id) => ${FRONT(M1)}.querySelector('button[data-key="' + id + '"]').title)`);
  await page.click(`${FRONT(M1)}.querySelector('button[data-key="page"]')`);
  await sleep(250);
  const p2 = await page.eval(SOFT(M1));
  await page.click(`${FRONT(M1)}.querySelector('button[data-key="page"]')`);
  await sleep(250);
  const p1 = await page.eval(SOFT(M1));
  check('sn7 the SENSOR keys are refused as every control key ("Not sent (read-only).") with help words of their own; PAGE reaches page 2 (ADC Rate, Pause Read; no Auto Zero or Input Imp.) and back',
    said.every((s) => s.kind === 'control' && /Not sent \(read-only\)\./.test(s.text)) && /^PT Type sets/.test(titles[0]) && /^Connection sets/.test(titles[1]) && /^Unit sets/.test(titles[2]) && /^Null sets/.test(titles[3])
      && line(p2) === 'ADC Rate/Slow, , , Pause Read, PAGE 2|2' && line(p1).startsWith('PT Type/PT100'),
    `said: ${said.map((s) => `${s.kind} "${s.text.slice(0, 70)}"`).join('; ')}; titles ${titles.map((x) => `"${x.slice(0, 30)}…"`).join(', ')}; page 2: ${line(p2)}; back: ${line(p1).slice(0, 40)}`);

  // ---- sn12: the null while it is on: at the right of the Screen look's line, on the Null key, in the Standard line ----
  const nullOn = (on) => page.eval(`(() => { window.__patch = ${on} ? (m) => { if (m.type !== 'state') return; for (const i of m.state.instruments) if (i.key === ${JSON.stringify(M1)} && i.meter) { i.meter.nullOn = true; i.meter.nullValue = 0.5; } } : null; window.__replay(); return 1; })()`);
  await nullOn(true);
  await sleep(400);
  const nk = await page.eval(SOFT(M1));
  const nFront = await page.eval(`(() => { const f = ${FRONT(M1)}; const n = f.querySelector('[data-null]'); const m = f.querySelectorAll('[data-sensor] [data-mark]');
    const r = (e) => e.getBoundingClientRect(); return n ? { text: n.textContent.replace(/\\s+/g, ' ').trim(), below: r(n).top > r(m[1]).bottom, left: Math.abs(r(n).left - r(n.closest('p')).left) <= 1 } : null; })()`);
  await shot(page, shots, 'sensor-null-front.png', FRONT(M1));
  await page.click(VIEW('cards'));
  await sleep(400);
  const nCard = await page.eval(`(() => { const n = ${CARD(M1)}.querySelector('[data-null]'); return n ? n.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  await shot(page, shots, 'sensor-null-card.png', CARD(M1));
  await page.click(LOOK('standard'));
  await sleep(400);
  const nStd = await page.eval(FACE(CARD(M1)));
  await page.click(LOOK('screen'));
  await nullOn(false);
  await sleep(400);
  const nOff = await page.eval(`(() => { const n = ${CARD(M1)}.querySelector('[data-null]'); return n !== null && n.textContent.replace(/\\s+/g, ' ').trim().toLowerCase() === 'null: off'; })()`);
  await page.click(VIEW('bench'));
  await until('the bench view', 5000, () => page.eval(`${FRONT(M1)} !== null`));
  await sleep(400);
  check('sn12 a null that is on: "Null: 0.5 °F" where every function has its null (the left of the line under the reading, below the marks; card and front), on the Null key, in the Standard line; "Null: Off" when off',
    nk !== null && nk[3].sub === '0.5 °F' && nFront !== null && nFront.text === 'Null: 0.5 °F' && nFront.below && nFront.left && nCard === 'Null: 0.5 °F' && nStd.line === 'PT100 · 2-wire · °F · Null 0.5 °F' && nOff,
    `Null key "${nk === null ? '' : nk[3].sub}"; front "${nFront?.text}" below the marks ${nFront?.below}, at the left ${nFront?.left}; card "${nCard}"; Standard "${nStd.line}"; off again "Null: Off" ${nOff}`);

  // ---- sn8: the bench view's tabs at 390 px, and nothing sticks out -------------------------------------------------
  const wide = await page.eval(OVER);
  await page.size(390, 844, true);
  await sleep(700);
  const tabs = await page.eval(`[${JSON.stringify(M1)}, ${JSON.stringify(M2)}].map((k) => { const e = document.querySelector('[data-live="tab:' + k + '"]'); return e ? e.textContent.trim() : null; })`);
  const phoneBench = await page.eval(OVER);
  if (await page.eval(`${FRONT(M1)} === null`)) await page.click(`document.querySelector('[data-tab="${M1}"]')`).catch(() => {});
  await sleep(400);
  await shot(page, shots, 'sensor-front-phone.png', FRONT(M1)).catch(() => {});
  await page.click(VIEW('cards')).catch(async () => {
    await page.size(1366, 768);
    await sleep(300);
    await page.click(VIEW('cards'));
    await page.size(390, 844, true);
  });
  await sleep(600);
  const phoneScreen = await page.eval(OVER);
  await page.size(1366, 768);
  await sleep(300);
  await page.click(LOOK('standard'));
  await page.size(390, 844, true);
  await sleep(600);
  const phoneStd = await page.eval(OVER);
  await shot(page, shots, 'sensor-standard-phone.png', CARD(M1));
  await page.size(1366, 768);
  await sleep(300);
  const wideStd = await page.eval(OVER);
  await page.click(LOOK('screen'));
  await sleep(300);
  const ok8 = (o) => o.scroll <= o.inner && o.over <= 0.5;
  check('sn8 the bench view\'s tabs at 390 px say meter 1 in °F and meter 2 SENSOR?; no sideways overflow and no sensor line past its screen or card at 390 × 844 and 1366 × 768 (both looks, cards and fronts)',
    tabs[0] !== null && /\d.*°F$/.test(tabs[0]) && tabs[1] === 'SENSOR?' && [wide, phoneBench, phoneScreen, phoneStd, wideStd].every(ok8),
    `tabs "${tabs[0]}", "${tabs[1]}"; scrollWidth/width/past: fronts 1366 ${wide.scroll}/${wide.inner}/${wide.over}, fronts 390 ${phoneBench.scroll}/${phoneBench.inner}/${phoneBench.over}, Screen 390 ${phoneScreen.scroll}/${phoneScreen.inner}/${phoneScreen.over}, Standard 390 ${phoneStd.scroll}/${phoneStd.inner}/${phoneStd.over}, Standard 1366 ${wideStd.scroll}/${wideStd.inner}/${wideStd.over}`);

  // ---- sn9: the log files --------------------------------------------------------------------------------------------
  await page.click(VIEW('cards'));
  await page.click(button(SESSION, 'Start all'));
  await sleep(5000);
  await page.click(`${SESSION}.querySelector('[data-act="stop-all"]')`);
  await page.click(TAB('files'));
  const mine = (serial) => async () => (await page.eval(READ_FILES) ?? []).find((f) => !f.recovered && f.name.includes(serial) && f.state === 'ready' && !/events/i.test(f.name)) ?? null;
  const r1 = await until('meter 1\'s file finished', 15000, mine('SIM0001'), 200).catch(() => null);
  const r2 = await until('meter 2\'s file finished', 15000, mine('SIM0002'), 200).catch(() => null);
  const t1 = r1 === null ? '' : await download(page, r1.name);
  const t2 = r2 === null ? '' : await download(page, r2.name);
  const head = (t) => t.split(/\r?\n/).filter((l) => l.startsWith('#') || /Flag;Timestamp/.test(l));
  const rows2 = t2.split(/\r?\n/).filter((l) => /;(Invalid|Overrange|);\d\d:/.test(l));
  const v1 = checkMeterFile(t1);
  // files.mjs wants a number in every row; a SENSOR? row has none (`;Invalid;`, hmcFormat.ts nanRow), so meter 2's
  // file is read here: the column line, then every row a value or blank, a flag and a time.
  const body2 = t2.split(/\r\n/);
  const col2 = body2.findIndex((l) => /^"TEMP\[degC\];Flag;Timestamp";?$/.test(l));
  const v2 = col2 < 0 ? { ok: false, why: 'no column line "TEMP[degC];Flag;Timestamp"' } : body2.slice(col2 + 1, -1).every((l) => /^(-?[\d.]+E[+-]\d+)?;(|Invalid);\d\d:\d\d:\d\d:\d{3};?$/.test(l))
    ? { ok: true, rows: body2.length - col2 - 2 } : { ok: false, why: 'a row is not value;flag;hh:mm:ss:mmm' };
  await page.click(TAB('instruments'));
  check('sn9 meter 1\'s HMC file says #Sensor;PT100, #Connection;2W, #Unit;degF with the column TEMP[degF]; meter 2\'s TEMP[degC] rows are Invalid with no value (both files well formed)',
    v1.ok && v2.ok && /^#Sensor;PT100\s*$/m.test(t1) && /^#Connection;2W\s*$/m.test(t1) && /^#Unit;degF\s*$/m.test(t1) && /^"TEMP\[degF\];Flag;Timestamp"/m.test(t1)
      && /^#Connection;4W\s*$/m.test(t2) && rows2.length > 3 && rows2.slice(-3).every((l) => /;Invalid;/.test(l)),
    `${r1 === null ? 'no file of meter 1' : r1.name}: ${v1.ok ? `${v1.rows} rows` : v1.why}; ${head(t1).join(' | ')}; ${r2 === null ? 'no file of meter 2' : r2.name}: ${v2.ok ? `${v2.rows} rows` : v2.why}, last rows ${rows2.slice(-2).join(' | ')}`);

  // ---- sn10: the diagnostics' SENSOR? sentence ---------------------------------------------------------------------
  const diagText = async () => {
    await page.click(TAB('diagnostics'));
    await until('the diagnostics view', 5000, () => page.eval(`document.querySelector('[data-testid="bench-diag"]') !== null`));
    await sleep(500);
    const w = await page.eval(`(() => { const b = document.querySelector('[data-testid="bench-diag"] button[data-kind="warnings"]'); if (b) b.click(); return !!b; })()`);
    await sleep(400);
    return { w, text: await page.eval(`document.querySelector('[data-testid="bench-diag"]').innerText.replace(/\\s+/g, ' ')`) };
  };
  const en = await diagText();
  await page.click(TAB('instruments'));
  await sleep(300);

  // ---- sn11: Bokmål --------------------------------------------------------------------------------------------------
  await page.click(LANGUAGE);
  await sleep(700);
  const nb = await diagText();
  await page.click(TAB('instruments'));
  await sleep(300);
  await page.click(LOOK('standard'));
  await sleep(500);
  const nbStd = await page.eval(FACE(CARD(M1)));
  const nbBad = await page.eval(FACE(CARD(M2)));
  await page.click(LOOK('screen'));
  await page.click(VIEW('bench'));
  await until('the bench view', 5000, () => page.eval(`${FRONT(M1)} !== null`));
  await sleep(400);
  const nbHelp = await page.eval(`${FRONT(M1)}.querySelector('button[data-key="sens.wires"]').title`);
  await page.click(VIEW('cards'));
  await page.click(LANGUAGE);
  await sleep(500);
  check('sn10 the diagnostics say when SENSOR? began on meter 2, as a warning, in a sentence of their own',
    /SENSOR\? on the meter: no valid reading/.test(en.text), `warnings chip ${en.w}; "${(/SENSOR\? on the meter[^.]*\./.exec(en.text) ?? [''])[0]}"`);
  check('sn11 in Bokmål: "PT100 · 2-leder · °F", SENSOR?\'s reason, the Connection key\'s help and the diagnostics\' SENSOR? sentence',
    nbStd.line === 'PT100 · 2-leder · °F' && nbBad.line === 'PT100 · 4-leder · °C' && /^Ingen gyldig måling/.test(nbBad.title ?? '') && /^Connection setter/.test(nbHelp) && /SENSOR\? på multimeteret: ingen gyldig måling/.test(nb.text),
    `line "${nbStd.line}", "${nbBad.line}"; title "${nbBad.title}"; help "${nbHelp.slice(0, 60)}"; diagnostics "${(/SENSOR\? på multimeteret[^.]*\./.exec(nb.text) ?? [''])[0]}"`);
  await browser.closePage(page);
}
