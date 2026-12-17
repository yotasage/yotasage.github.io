// Instrument control: the browser checks of step X5 (y1-y12): the diagnostics view (R1's W1) and "Copy debug"
// (W2). Called by check-deck.mjs after x4Checks on its page: the Bench view, two per row, four instruments logging,
// the light theme. Real entries come from the simulated bench (connect, state read, a reading paused and resumed);
// warnings and long lists are made by changing the worker's messages on their way in (hook.mjs): the state's
// `diag` summary and the `diagnostics` replies get the same made-up entries, numbered from SEQ so they never meet
// the worker's own numbers. The acknowledge round trip is real: the page posts `ackDiagnostics` and the made-up
// summary follows what it posted (`window.__acks`).

import { readFileSync } from 'node:fs';
import { sleep, until } from './cdp.mjs';
import { CONTRAST } from './check-x4.mjs';
import { fill } from './check-view.mjs';
import { LANGUAGE, PANELS, TAB, THEME_GROUP } from './dom.mjs';

const SEQ = 2000000;
const FR = `[...document.querySelectorAll('[data-testid="bench-front"]')]`;
const DECKQ = `document.querySelector('[data-testid="bench-deck"]')`;
const VIEW = (v) => `document.querySelector('[data-act="page-view"] [data-view="${v}"]')`;
const DENS = (d) => `document.querySelector('[data-act="density"][data-density="${d}"]')`;
const DIAG = `document.querySelector('[data-testid="bench-diag"]')`;
const DBG = `document.querySelector('[data-testid="bench-debug"]')`;
const IN_DIAG = (sel) => `${DIAG}.querySelector('${sel}')`;
const IN_DBG = (sel) => `${DBG}.querySelector('${sel}')`;
const BAR = (act) => `document.querySelector('${act === 'diagnostics' ? '[role="tab"]' : '[data-testid="bench-settings"] '}[data-act="${act}"]')`;
const KINDS = ['missed', 'fault', 'errorQueue', 'lost', 'panel', 'settings', 'state'];

/** The made-up entries: `window.__x5.fake[key]`, oldest first. The patch adds them to the state's summary and to
 * every `diagnostics` reply that asks for entries (a reply with limit 0 gets only the counts). */
const SETUP = `(() => {
  window.__x5 = { fake: {}, asks: new Map() };
  const post = Worker.prototype.postMessage;
  if (!window.__x5posted) {
    window.__x5posted = true;
    Worker.prototype.postMessage = function (m, ...rest) {
      if (m !== null && typeof m === 'object' && m.type === 'diagnostics' && window.__x5) window.__x5.asks.set(m.req, { since: m.since || 0, limit: m.limit });
      return post.call(this, m, ...rest);
    };
  }
  window.__patch = (m) => {
    const f = window.__x5.fake;
    if (m.type === 'state') {
      for (const i of m.state.instruments) {
        const list = f[i.key];
        if (!list || list.length === 0) continue;
        const acked = Math.max(i.diag.acked, 0, ...window.__acks.filter((a) => a.key === i.key || a.key === undefined).map((a) => a.upTo));
        const warn = list.filter((e) => e.warning);
        i.diag = { total: i.diag.total + list.length, warnings: i.diag.warnings + warn.length, unseen: warn.filter((e) => e.seq > acked).length, last: Math.max(i.diag.last, list[list.length - 1].seq), acked };
      }
    }
    if (m.type === 'done' && m.diagnostics) {
      for (const i of m.diagnostics.instruments) {
        const list = f[i.key];
        if (!list) continue;
        for (const e of list) i.counts[e.kind] = (i.counts[e.kind] || 0) + 1;
        const ask = window.__x5.asks.get(m.req) || { since: 0 };
        if (ask.limit !== 0) i.entries.push(...list.filter((e) => e.seq > ask.since));
      }
    }
  };
  return true;
})()`;

/** What the diagnostics view shows. */
const READ_DIAG = `(() => {
  const d = ${DIAG};
  if (d === null) return null;
  const t = d.querySelector('[data-testid="bench-diag-table"]');
  const rows = [...t.querySelectorAll('[role="row"][data-seq]')];
  const a = document.activeElement;
  return {
    region: d.getAttribute('role') === 'region' && !d.matches('dialog'), tab: document.querySelector('[role="tab"][data-act="diagnostics"]').getAttribute('aria-selected'), label: document.getElementById(d.getAttribute('aria-labelledby')).textContent,
    focusIn: d.contains(a), focus: a ? (a.dataset.inst !== undefined ? 'inst:' + a.dataset.inst : a.dataset.act || a.tagName) : '',
    pressed: (d.querySelector('[data-inst][aria-pressed="true"]') || { dataset: {} }).dataset.inst,
    insts: [...d.querySelectorAll('[data-inst]')].map((b) => ({ key: b.dataset.inst, status: b.dataset.status || '', text: b.innerText.replace(/\\s+/g, ' ').trim() })),
    chips: [...d.querySelectorAll('[data-kind] > b')].map((b) => ({ kind: b.parentElement.dataset.kind, n: Number(b.textContent.replace(/[^0-9]/g, '')), on: b.parentElement.getAttribute('aria-pressed') === 'true' })),
    rows: Number(t.dataset.rows), drawn: rows.length, rowIndex: rows.map((r) => Number(r.getAttribute('aria-rowindex'))),
    first: rows.length ? { seq: Number(rows[0].dataset.seq), kind: rows[0].dataset.kind, isNew: rows[0].dataset.new !== undefined } : null,
    newRows: t.querySelectorAll('[role="row"][data-new]').length, kinds: [...new Set(rows.map((r) => r.dataset.kind))],
    names: [...new Set(rows.map((r) => r.children[1].textContent))],
    showing: d.querySelector('[data-testid="bench-diag-showing"]').textContent,
    bar: document.querySelector('[role="tab"][data-act="diagnostics"]').dataset.unseen || '0',
  };
})()`;

async function metrics(page) {
  const m = await page.send('Performance.getMetrics', {});
  const o = {};
  for (const x of m.metrics) o[x.name] = x.value;
  return o;
}

/** A CSV parser that keeps quoted commas, quotes and line breaks. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\r' && text[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
    else cell += c;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

export async function x5Checks(page, { check, shots, downloads }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  const diag = () => page.eval(READ_DIAG);
  const esc = async () => { await page.key('Escape', 'Escape', 27); await sleep(300); };
  const fake = async (fakeMap) => {
    await page.eval(`(() => { window.__x5.fake = ${JSON.stringify(fakeMap)}; return window.__replay(); })()`);
    await sleep(500);
  };
  const openFromBar = async () => {
    await page.click(BAR('diagnostics'));
    await until('the diagnostics view', 4000, () => page.eval(`${DIAG} !== null && ${IN_DIAG('[data-testid="bench-diag-table"]')}.dataset.rows !== '0'`));
    await sleep(250);
  };
  /** The redesign: Diagnostics is a view, left by going to another one (Escape does not close it). */
  const closeDiag = async () => { await page.click(TAB('instruments')); await sleep(300); };
  const setDensity = async (d) => { await page.click(DENS(d)); await until(`density ${d}`, 3000, () => page.eval(`${DECKQ}.dataset.density === '${d}'`)); await sleep(300); };
  await page.eval(SETUP);
  await page.conn.send('Browser.grantPermissions', { origin: new URL(await page.eval('location.href')).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }).catch(() => {});
  const keys = await page.eval(`${FR}.map((f) => f.getAttribute('aria-label').replace(' ', ':'))`);
  const [m1, m2, s1] = keys;
  const entry = (seq, key, kind, o = {}) => ({ seq, t: Date.now() - 1000 + (seq % 1000), key, kind, warning: ['missed', 'fault', 'errorQueue', 'trip', 'lost', 'notAnswering', 'frozen'].includes(kind), message: `Made up ${kind} ${seq}.`, raw: '', command: null, ...o });

  // ---- y1: from the Instruments bar; modal, labelled, the focus kept inside, Escape and the focus back -----------
  await openFromBar();
  const a = await diag();
  // The redesign: a view under a tab, not a modal dialog: no focus trap, and Escape leaves it open; another tab closes it.
  await esc();
  const aKept = await page.eval(`${DIAG} !== null`);
  await closeDiag();
  const aBack = await page.eval(`({ gone: ${DIAG} === null, shown: document.querySelector('[role="tab"][aria-selected="true"]').dataset.tab })`);
  const connected = a.insts.filter((i) => i.status === 'connected');
  check('y1 the Diagnostics tab opens the view of every instrument; another tab closes it', a.region && a.tab === 'true' && a.label === 'Diagnostics' && a.insts.length === 5 && a.insts[0].text.startsWith('All instruments')
    && connected.length === 4 && connected.every((i) => /Connected/.test(i.text)) && a.rows >= 8 && a.chips.some((c) => c.kind === 'connect' && c.n >= 4) && aKept && aBack.gone && aBack.shown === 'instruments',
    `a region (no dialog) ${a.region}, its tab selected ${a.tab}, labelled "${a.label}", instruments ${a.insts.map((i) => `"${i.text}"`).join(', ')}; ${a.rows} entries (${a.showing}); counts ${a.chips.map((c) => `${c.kind} ${c.n}`).join(', ')}; Escape leaves it open (${aKept}); the Instruments tab closes it (${aBack.gone}, view "${aBack.shown}")`);

  // ---- y2: an entry made while it is open shows without a reload (a reading paused and resumed, real entries) --
  await openFromBar();
  const b0 = await diag();
  const nOf = (x, k) => (x.chips.find((c) => c.kind === k) || { n: 0 }).n;
  const tPause = Date.now();
  // The Instruments view is not shown while the Diagnostics view is; the check presses the front's button from script.
  await page.eval(`${FR}[0].querySelector('[data-act="give"]').click()`);
  await until('one more "Reading paused" entry', 5000, async () => nOf(await diag(), 'panel') === nOf(b0, 'panel') + 1);
  const pausedMs = Date.now() - tPause;
  await until('Resume reading', 3000, () => page.eval(`${FR}[0].querySelector('[data-act="take"]') !== null`));
  await page.eval(`${FR}[0].querySelector('[data-act="take"]').click()`);
  await until('one more "Reading resumed" entry', 5000, async () => nOf(await diag(), 'panelEnd') === nOf(b0, 'panelEnd') + 1);
  await sleep(300);
  const b1 = await diag();
  check('y2 entries made while the view is open arrive in it (the page fetches when a snapshot says a new one came)', b1.first !== null && b1.first.kind === 'panelEnd' && b1.rows >= b0.rows + 2 && pausedMs < 2000 && b1.tab === 'true',
    `meter 1's reading paused and resumed: ${b0.rows} → ${b1.rows} entries (Reading paused ${nOf(b0, 'panel')} → ${nOf(b1, 'panel')}, resumed ${nOf(b0, 'panelEnd')} → ${nOf(b1, 'panelEnd')}), the newest "${b1.first && b1.first.kind}", the new entry shown ${pausedMs} ms after the press`);

  // ---- y3: filters by kind and by text, counts by kind --------------------------------------------------------
  await page.click(IN_DIAG('[data-kind="panel"]'));
  await sleep(250);
  const c1 = await diag();
  await page.click(IN_DIAG('[data-kind="all"]'));
  await fill(page, IN_DIAG('[data-act="diag-find"]'), 'SIM0002');
  await sleep(300);
  const c2 = await diag();
  await fill(page, IN_DIAG('[data-act="diag-find"]'), 'no entry says this');
  await sleep(300);
  const c3 = await diag();
  const c3text = await page.eval(`${DIAG}.innerText`);
  await fill(page, IN_DIAG('[data-act="diag-find"]'), '');
  await sleep(300);
  const c4 = await diag();
  const sumKinds = c4.chips.filter((c) => c.kind !== 'all' && c.kind !== 'warnings').reduce((s, c) => s + c.n, 0);
  const allChip = c4.chips.find((c) => c.kind === 'all');
  check('y3 filters by kind and by text, with the counts by kind', c1.kinds.join() === 'panel' && c1.rows === nOf(c1, 'panel') && c1.rows >= 1 && c1.chips.find((c) => c.kind === 'panel').on
    && c2.names.join() === 'HMC8012 SIM0002' && c2.rows >= 2 && c3.rows === 0 && /No entry matches/.test(c3text) && c4.rows === b1.rows && allChip.n === sumKinds && allChip.n === c4.rows,
    `"Reading paused": ${c1.rows} row(s) of kinds ${c1.kinds.join()}; "SIM0002": ${c2.rows} rows, all of ${c2.names.join()}; a text no entry has: ${c3.rows} rows; cleared: ${c4.rows}; counts ${c4.chips.map((c) => `${c.kind} ${c.n}`).join(', ')} (the kinds sum to ${sumKinds})`);

  // ---- y4: one click switches the instrument ------------------------------------------------------------------
  await page.click(IN_DIAG(`[data-inst="${m2}"]`));
  await sleep(250);
  const d1 = await diag();
  await page.click(IN_DIAG(`[data-inst="${s1}"]`));
  await sleep(250);
  const d2 = await diag();
  await page.click(IN_DIAG('[data-inst=""]'));
  await sleep(250);
  const d3 = await diag();
  check('y4 one click shows one instrument, another, or all', d1.pressed === m2 && d1.names.join() === m2.replace(':', ' ') && d2.pressed === s1 && d2.names.join() === s1.replace(':', ' ') && d3.pressed === '' && d3.names.length === 4 && d3.rows > d1.rows + d2.rows,
    `meter 2: ${d1.rows} entries of ${d1.names.join()}; supply 1: ${d2.rows} of ${d2.names.join()}; all: ${d3.rows} of ${d3.names.length} instruments`);

  // ---- y5: Acknowledge (one, all) takes the marks away; a new warning brings them back while it is open ----------
  const w = [entry(SEQ + 1, m2, 'missed', { command: 'FETC?' }), entry(SEQ + 2, m2, 'fault', { command: 'SYST:ERR?', raw: 'An unknown system error has occurred.' }), entry(SEQ + 3, m2, 'errorQueue', { raw: '-410,"Query INTERRUPTED"' })];
  await fake({ [m2]: w });
  await until('3 new rows', 4000, async () => (await diag()).newRows === 3);
  const e1 = await diag();
  await page.click(IN_DIAG(`[data-inst="${m2}"]`));
  await sleep(250);
  const acks0 = await page.eval('window.__acks.length');
  await page.click(IN_DIAG('[data-act="diag-ack"]'));
  await until('the marks gone', 4000, async () => { const x = await diag(); return x.newRows === 0 && x.bar === '0'; });
  const e2 = await diag();
  const ack1 = await page.eval(`window.__acks.slice(${acks0})`);
  await fake({ [m2]: [...w, entry(SEQ + 4, m2, 'lost', { raw: 'The device has been lost.' })] });
  await until('1 new row', 4000, async () => (await diag()).newRows === 1);
  const e3 = await diag();
  await page.click(IN_DIAG('[data-act="diag-ack-all"]'));
  await until('the mark gone again', 4000, async () => (await diag()).bar === '0');
  const e4 = await diag();
  const ack2 = await page.eval(`window.__acks.slice(${acks0 + ack1.length})`);
  const m2Text = (x) => (x.insts.find((i) => i.key === m2) || { text: '' }).text;
  check('y5 Acknowledge takes the marks away, a new warning brings them back while the view is open, Acknowledge all', e1.newRows === 3 && e1.bar === '3' && /3 new/.test(m2Text(e1))
    && ack1.length === 1 && ack1[0].key === m2 && ack1[0].upTo === SEQ + 3 && e2.newRows === 0 && !/new/.test(m2Text(e2)) && e3.first.seq === SEQ + 4 && e3.first.isNew && e3.bar === '1' && /1 new/.test(m2Text(e3))
    && ack2.length === 1 && ack2[0].key === undefined && e4.newRows === 0 && e4.bar === '0',
    `3 warnings on meter 2: ${e1.newRows} rows marked new, "${m2Text(e1)}", the bar's count ${e1.bar}; Acknowledge posted ${JSON.stringify(ack1)}, then ${e2.newRows} marked, "${m2Text(e2)}", bar ${e2.bar}; one more: the newest row ${e3.first.seq} (${e3.first.kind}) new, "${m2Text(e3)}", bar ${e3.bar}; Acknowledge all posted ${JSON.stringify(ack2)}, bar ${e4.bar}`);
  await page.click(IN_DIAG('[role="row"][data-seq] button'));
  await sleep(250);
  const shown = await page.eval(`${IN_DIAG('[data-testid="bench-diag-entry"]')}.innerText`);
  check('y5b a row opens in full: the date with milliseconds, the question asked and the raw text', /\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}/.test(shown) && /The device has been lost\./.test(shown) && /Link lost \(Warning\)/.test(shown),
    `"${shown.replace(/\s+/g, ' ').slice(0, 160)}"`);
  await shot('x5-diag');
  await closeDiag();

  // ---- y6, y7: 2 000 entries of each of four instruments: fast to open, scroll and filter; costs little when open
  const many = {};
  keys.forEach((k, n) => { many[k] = Array.from({ length: 2000 }, (_, i) => entry(SEQ + 100000 * (n + 1) + i, k, KINDS[i % KINDS.length], { command: i % 7 === 0 ? 'FETC?' : null, raw: i % 5 === 0 ? `raw ${i}` : '' })); });
  await fake(many);
  const t0 = Date.now();
  await page.click(BAR('diagnostics'));
  await until('8 000 entries', 8000, () => page.eval(`${DIAG} !== null && Number(${IN_DIAG('[data-testid="bench-diag-table"]')}.dataset.rows) >= 8000`));
  const openMs = Date.now() - t0;
  const f0 = await diag();
  const t1 = Date.now();
  await page.eval(`(() => { const s = ${IN_DIAG('[role="rowgroup"][tabindex="0"]')}; s.scrollTop = s.scrollHeight; return true; })()`);
  await until('the oldest row drawn', 3000, async () => { const x = await diag(); return x.rowIndex.includes(x.rows + 1); });
  const scrollMs = Date.now() - t1;
  const f1 = await diag();
  const t2 = Date.now();
  await fill(page, IN_DIAG('[data-act="diag-find"]'), 'raw 1995');
  await until('the filtered rows', 3000, async () => (await diag()).rows === 4);
  const findMs = Date.now() - t2;
  await fill(page, IN_DIAG('[data-act="diag-find"]'), '');
  await sleep(400);
  check('y6 8 000 entries open, scroll to the oldest and filter quickly, drawing only the rows in sight', f0.rows >= 8000 && f0.drawn <= 60 && f1.drawn <= 60 && openMs < 1500 && scrollMs < 800 && findMs < 800,
    `${f0.rows} entries; opened in ${openMs} ms with ${f0.drawn} rows drawn; scrolled to the oldest in ${scrollMs} ms (${f1.drawn} drawn, row ${Math.max(...f1.rowIndex)} of ${f1.rows + 1}); "raw 1995" found in ${findMs} ms`);
  await page.eval(`(() => { const s = ${IN_DIAG('[role="rowgroup"][tabindex="0"]')}; s.scrollTop = 0; return true; })()`);
  await sleep(500);
  const p0 = await metrics(page);
  await sleep(10000);
  const p1 = await metrics(page);
  const s = p1.Timestamp - p0.Timestamp;
  const cpu = (100 * (p1.ScriptDuration - p0.ScriptDuration + p1.LayoutDuration - p0.LayoutDuration + p1.RecalcStyleDuration - p0.RecalcStyleDuration)) / s;
  check('y7 the open view costs little while four instruments log', cpu < 3 && (await page.eval(`${DIAG} !== null`)),
    `10 s with 8 000 entries in the view: ${cpu.toFixed(2)} % of a core (script, layout and style), ${((p1.LayoutCount - p0.LayoutCount) / s).toFixed(1)} layouts/s, ${((p1.RecalcStyleCount - p0.RecalcStyleCount) / s).toFixed(1)} style recalcs/s (under 3 % wanted, as d12 and l8)`);
  await closeDiag();
  await fake({});

  // ---- y8: Copy debug from the bar: the chosen parts only ------------------------------------------------------
  const clip = async () => JSON.parse(await page.eval('navigator.clipboard.readText()'));
  const copyNow = async () => {
    await page.eval('navigator.clipboard.writeText("")');
    await page.click(IN_DBG('[data-act="debug-copy"]'));
    await until('copied', 3000, () => page.eval(`${IN_DBG('[data-testid="bench-debug-copied"]')}.textContent === 'Copied'`));
    return clip();
  };
  const tick = async (part, on) => {
    if ((await page.eval(`${IN_DBG(`[data-part="${part}"]`)}.checked`)) !== on) await page.click(IN_DBG(`[data-part="${part}"]`));
    await sleep(150);
  };
  await page.click(TAB('settings'));
  await until('the settings view', 3000, () => page.eval(`${BAR('debug')} !== null`));
  await page.click(BAR('debug'));
  await until('the debug report', 5000, () => page.eval(`${DBG} !== null && ${IN_DBG('[data-testid="bench-debug-size"]')}.dataset.bytes !== undefined`));
  await sleep(200);
  const g0 = await page.eval(`({ modal: ${DBG}.matches(':modal'), label: document.getElementById(${DBG}.getAttribute('aria-labelledby')).textContent, focus: document.activeElement.dataset.act, size: ${IN_DBG('[data-testid="bench-debug-size"]')}.textContent,
    checked: [...${DBG}.querySelectorAll('input[type="checkbox"]')].map((c) => c.checked).join() })`);
  const j1 = await copyNow();
  const instOk = (j, keysWanted, max) => Array.isArray(j.instruments) && j.instruments.length === 4 && j.instruments.every((i) => keysWanted.every((k) => k in i) && (max === null || i.diagnostics.entries.length <= max));
  await tick('page', false);
  await tick('session', false);
  await fill(page, IN_DBG('[data-part="entries"]'), '5');
  const j2 = await copyNow();
  await tick('instruments', false);
  await tick('counters', false);
  await tick('diagnostics', false);
  await tick('debugLog', false); // G3: the debug log's summary is a sixth part
  const j3 = await copyNow();
  for (const p of ['instruments', 'counters', 'diagnostics', 'session', 'page', 'debugLog']) await tick(p, true);
  // G3: the debug log's part is in `included` when ticked (its summary only while the log is on).
  const parts = (j, base) => j.included.join() === base || j.included.join() === `${base},debugLog`;
  await fill(page, IN_DBG('[data-part="entries"]'), '200');
  const noContents = j1.session.files.every((f) => !('text' in f) && !('content' in f) && !('blob' in f));
  check('y8 Copy debug copies JSON with the chosen parts only', g0.modal && g0.label === 'Copy debug' && g0.focus === 'debug-copy' && g0.checked === 'true,true,true,true,true,true'
    && j1.kind === 'bench-debug' && parts(j1, 'instruments,counters,diagnostics,session,page') && 'session' in j1 && 'page' in j1 && /Edg|Chrome/.test(j1.page.userAgent) && j1.page.screen.width > 0 && typeof j1.page.commit === 'string' && instOk(j1, ['status', 'counters', 'latency', 'diagnostics', 'reading'], 200) && noContents
    && parts(j2, 'instruments,counters,diagnostics') && !('page' in j2) && !('session' in j2) && !('ports' in j2) && !('clock' in j2) && instOk(j2, ['status', 'counters', 'diagnostics'], 5) && j2.instruments.some((i) => i.diagnostics.entries.length === 5)
    && j3.included.join() === '' && !('instruments' in j3) && Object.keys(j3).join() === 'kind,format,protocol,t,iso,included',
    `modal ${g0.modal}, "${g0.label}", focus on "${g0.focus}", all parts ticked, "${g0.size}"; all parts: ${Object.keys(j1).join(', ')} (page ${j1.page.window.width}×${j1.page.window.height}, commit "${j1.page.commit}"), entries per instrument ${j1.instruments.map((i) => i.diagnostics.entries.length).join('/')}; without page and session, 5 entries: ${Object.keys(j2).join(', ')}, entries ${j2.instruments.map((i) => i.diagnostics.entries.length).join('/')}; nothing ticked: ${Object.keys(j3).join(', ')}`);

  // ---- y9: a refused clipboard gives the text selected in a field -----------------------------------------------
  await page.eval(`(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')); return true; })()`);
  await page.click(IN_DBG('[data-act="debug-copy"]'));
  await until('the text field', 3000, () => page.eval(`${IN_DBG('[data-testid="bench-debug-text"]')} !== null`));
  await sleep(200);
  const r = await page.eval(`(() => { const a = ${IN_DBG('[data-testid="bench-debug-text"]')}; let ok = false; try { ok = JSON.parse(a.value).kind === 'bench-debug'; } catch {} return { ok, focus: document.activeElement === a, all: a.selectionStart === 0 && a.selectionEnd === a.value.length, said: ${DBG}.querySelector('[role="alert"]').textContent, copied: ${IN_DBG('[data-testid="bench-debug-copied"]')}.textContent }; })()`);
  await page.eval('delete navigator.clipboard.writeText');
  check('y9 a refused clipboard shows the JSON selected in a field to copy by hand', r.ok && r.focus && r.all && /did not allow the clipboard/.test(r.said) && r.copied === '',
    `"${r.said}"; the field holds the report (${r.ok}), has the focus (${r.focus}) and all of it selected (${r.all}); "Copied" not said`);

  // ---- y10: Download JSON and CSV: their names, and they parse -------------------------------------------------
  const got = async (re) => {
    const name = await until(`a download named ${re}`, 8000, () => [...downloads.keys()].find((n) => re.test(n)));
    const file = downloads.get(name);
    downloads.delete(name);
    await until('the file on disk', 3000, () => { try { return readFileSync(file, 'utf8').length > 0; } catch { return false; } });
    return { name, text: readFileSync(file, 'utf8') };
  };
  await page.click(IN_DBG('[data-act="debug-json"]'));
  const dj = await got(/^bench-debug-\d{8}-\d{6}\.json$/);
  await page.click(IN_DBG('[data-act="debug-csv"]'));
  const dc = await got(/^bench-debug-\d{8}-\d{6}\.csv$/);
  const json = JSON.parse(dj.text);
  const csv = parseCsv(dc.text);
  const blank = csv.findIndex((row) => row.length === 1 && row[0] === '');
  const head = csv[blank + 1] || [];
  const state = csv.slice(1, blank);
  const entries = csv.slice(blank + 2);
  const nEntries = json.instruments.reduce((n, i) => n + i.diagnostics.entries.length, 0);
  check('y10 Download JSON and Download CSV give files with the report\'s time in the name that parse', json.kind === 'bench-debug' && json.included.length === 5 && dj.name.slice(0, -5) === dc.name.slice(0, -4)
    && csv[0].join() === 'key,value' && state.length > 50 && state.every((row) => row.length === 2) && state.some((row) => row[0] === 'kind' && row[1] === 'bench-debug')
    && head.join() === 'seq,time,instrument,kind,warning,message,command,raw' && entries.length === nEntries && entries.every((row) => row.length === 8 && /^\d{4}-\d\d-\d\dT/.test(row[1])),
    `${dj.name} (${dj.text.length} bytes, parts ${json.included.join(', ')}); ${dc.name}: ${state.length} key,value rows, then ${entries.length} entries of 8 fields (the JSON has ${nEntries})`);
  await esc();
  const h0 = await page.eval(`({ gone: ${DBG} === null, focus: document.activeElement.dataset.act })`);

  // ---- y11: Copy debug from inside the view: on top of it, Escape closes one at a time --------------------------
  await openFromBar();
  await page.click(IN_DIAG('[data-act="diag-debug"]'));
  await until('the debug dialog on top', 4000, () => page.eval(`${DBG} !== null && ${DBG}.matches(':modal')`));
  await sleep(300);
  const i0 = await page.eval(`({ both: ${DIAG} !== null && ${DBG} !== null, inDebug: ${DBG}.contains(document.activeElement) })`);
  await esc();
  const i1 = await page.eval(`({ debug: ${DBG} !== null, diag: ${DIAG} !== null, focus: document.activeElement.dataset.act })`);
  await esc();
  const i2 = await page.eval(`({ diag: ${DIAG} !== null })`);
  await closeDiag();
  check('y11 Copy debug opens from Settings and from inside the view; Escape closes it and the focus goes back each time; the view stays', h0.gone && h0.focus === 'debug' && i0.both && i0.inDebug && !i1.debug && i1.diag && i1.focus === 'diag-debug' && i2.diag,
    `from Settings (About), closed with the focus on "${h0.focus}"; from the view: both there, focus in the dialog (${i0.inDebug}); Escape: debug ${i1.debug ? 'open' : 'closed'}, view ${i1.diag ? 'open' : 'closed'}, focus on "${i1.focus}"; Escape again leaves the view ${i2.diag ? 'open' : 'closed'} (a tab closes it)`);

  // ---- y12: from an instrument's Warnings block, on its card and in the Bench view's details ----------------------
  await page.click(`${FR}[1].querySelector('[data-act="front-details"]')`);
  await until('the details of meter 2', 4000, () => page.eval(`document.querySelector('[data-testid="bench-deck-details"] [data-act="diag-open"]') !== null`));
  await page.click(`document.querySelector('[data-testid="bench-deck-details"] [data-act="diag-open"]')`);
  await until('the view on meter 2', 4000, () => page.eval(`${DIAG} !== null`));
  await sleep(400);
  const k1 = await diag();
  await closeDiag();
  const k1b = await page.eval(`document.querySelector('[data-testid="bench-deck-details"]') !== null`);
  await setDensity('two');
  await page.click(VIEW('cards'));
  await until('the cards', 4000, () => page.eval(`${PANELS}.length === 4`));
  await page.click(`${PANELS}[0].querySelector('[data-act="flip"]')`);
  await until('meter 1\'s back', 3000, () => page.eval(`${PANELS}[0].querySelector('[data-act="diag-open"]') !== null`));
  await page.click(`${PANELS}[0].querySelector('[data-act="diag-open"]')`);
  await until('the view on meter 1', 4000, () => page.eval(`${DIAG} !== null`));
  await sleep(400);
  const k2 = await diag();
  await closeDiag();
  const k2b = await page.eval(`({ gone: ${DIAG} === null, face: ${PANELS}[0].dataset.face })`);
  check('y12 "Show the history" in an instrument\'s warnings opens the view on that instrument, in the Bench view\'s details and on a card', k1.pressed === m2 && k1.names.join() === m2.replace(':', ' ') && k1b
    && k2.pressed === m1 && k2.names.join() === m1.replace(':', ' ') && k2b.gone && k2b.face === 'back',
    `Bench view, meter 2's details: the view on ${k1.pressed} (${k1.rows} entries of ${k1.names.join()}), back in the Instruments view its details still open (${k1b}); card, meter 1's inspector: on ${k2.pressed} (${k2.rows} of ${k2.names.join()}), back in the Instruments view the view is gone (${k2b.gone}) and the card's details open (${k2b.face})`);

  if (await page.eval(`${PANELS}[0].dataset.face === 'back'`)) await page.click(`${PANELS}[0].querySelector('[data-act="flip"]')`); // on a phone the inspector is a sheet over the view
  // ---- y13: at 390 px: the whole screen, a strip of instruments, cards for rows, 44 px targets, no sideways scroll
  await page.size(390, 844, true);
  await sleep(600);
  const openPhone = openFromBar; // the redesign: no Manage button; the tabs are a bar at the bottom
  const SMALL = (root, sel) => `[...${root}.querySelectorAll('${sel}')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && Math.min(r.width, r.height) < 43.5; }).map((b) => b.dataset.act || b.dataset.kind || b.dataset.inst || b.dataset.part || b.textContent.trim().slice(0, 20))`;
  // Two warnings newer than every acknowledge so far: rows marked new, and the bar's count.
  const fresh = [entry(SEQ + 11, m2, 'missed', { command: 'FETC?' }), entry(SEQ + 12, m2, 'fault', { command: 'SYST:ERR?', raw: 'An unknown system error has occurred.' })];
  await fake({ [m2]: fresh });
  await openPhone();
  await sleep(400);
  const ph = await page.eval(`(() => { const d = ${DIAG}; const r = d.getBoundingClientRect(); const row = d.querySelector('[role="row"][data-seq]').getBoundingClientRect(); const strip = d.querySelector('[data-testid="bench-diag-insts"]');
    return { w: r.width, doc: document.documentElement.scrollWidth, inner: window.innerWidth, dsw: d.scrollWidth, dcw: d.clientWidth, head: getComputedStyle(d.querySelector('[role="columnheader"]').parentElement.parentElement).display, rowH: row.height, rowW: row.width, strip: getComputedStyle(strip).overflowX, small: ${SMALL('d', 'button:not([aria-pressed][title]), input')} }; })()`);
  await shot('x5-phone');
  await page.click(IN_DIAG('[data-act="diag-debug"]'));
  await until('the debug report', 5000, () => page.eval(`${DBG} !== null && ${IN_DBG('[data-testid="bench-debug-size"]')}.dataset.bytes !== undefined`));
  const pd = await page.eval(`(() => { const d = ${DBG}; return { dsw: d.scrollWidth, dcw: d.clientWidth, w: d.getBoundingClientRect().width, small: ${SMALL('d', 'button, label')} }; })()`);
  await esc();
  await closeDiag();
  await page.size(1280, 900);
  await sleep(500);
  check('y13 at 390 px the view and Copy debug fill the screen without sideways scroll, the instruments are a strip, rows are cards, targets 44 px', ph.w === 390 && ph.doc <= ph.inner && ph.dsw <= ph.dcw && ph.head === 'none' && Math.abs(ph.rowH - 104) < 1 && ph.rowW <= 390 && ph.strip === 'auto' && ph.small.length === 0
    && pd.dsw <= pd.dcw && pd.w === 390 && pd.small.length === 0,
    `view ${ph.w} px wide, document scrollWidth ${ph.doc} (window ${ph.inner}), dialog ${ph.dsw}/${ph.dcw}; column heads ${ph.head}; a row is a card ${ph.rowW}×${ph.rowH} px; the instrument strip overflow-x ${ph.strip}; under 44 px: ${ph.small.length ? ph.small.join(', ') : 'none'} (a row's time button covers its card); Copy debug ${pd.w} px, ${pd.dsw}/${pd.dcw}, under 44 px: ${pd.small.length ? pd.small.join(', ') : 'none'}`);

  // ---- y14: contrast in both themes; Norwegian words ----------------------------------------------------------
  const con = {};
  // The bar's button showed every instrument (y1); the tab must too, also after "Show the history" was on one (y12).
  const tabOn = [];
  for (const theme of ['dark', 'light']) {
    await page.click(`${THEME_GROUP}.querySelectorAll('button')[${theme === 'dark' ? 1 : 0}]`);
    await sleep(400);
    await page.click(VIEW('bench'));
    await sleep(300);
    await openFromBar();
    tabOn.push((await diag()).pressed);
    if (tabOn[tabOn.length - 1] !== '') { await page.click(IN_DIAG('[data-inst=""]')); await sleep(300); }
    await page.click(IN_DIAG('[role="row"][data-new] button'));
    await sleep(250);
    con[theme] = { diag: await page.eval(CONTRAST('[data-testid="bench-diag"]')) };
    if (theme === 'dark') await shot('x5-diag-dark');
    await page.click(IN_DIAG('[data-act="diag-debug"]'));
    await until('the debug report', 5000, () => page.eval(`${DBG} !== null && ${IN_DBG('[data-testid="bench-debug-size"]')}.dataset.bytes !== undefined`));
    con[theme].debug = await page.eval(CONTRAST('[data-testid="bench-debug"]'));
    await esc();
    await closeDiag();
    con[theme].bar = await page.eval(CONTRAST('[role="tab"][data-act="diagnostics"]'));
  }
  await page.click(LANGUAGE);
  await sleep(600);
  await openFromBar();
  const nb = await page.eval(`({ title: document.getElementById('bench-diag-title').textContent, bar: ${BAR('diagnostics')}.textContent, debug: ${IN_DIAG('[data-act="diag-debug"]')}.textContent, kind: ${IN_DIAG('[role="row"][data-seq]')}.children[2].textContent })`);
  await closeDiag();
  await page.click(LANGUAGE);
  await sleep(500);
  const cOk = ['dark', 'light'].every((t) => con[t].diag.min >= 4.5 && con[t].debug.min >= 4.5 && con[t].bar.min >= 4.5 && con[t].diag.n >= 30 && con[t].debug.n >= 10);
  check('y14 contrast in both themes, and the words in Norwegian', cOk && tabOn.every((p) => p === '') && nb.title === 'Diagnostikk' && /^Diagnostikk/.test(nb.bar) && nb.debug === 'Kopier feilsøking',
    `${['dark', 'light'].map((t) => `${t}: view ${con[t].diag.min.toFixed(1)} of ${con[t].diag.n} texts ("${con[t].diag.worst}"), debug ${con[t].debug.min.toFixed(1)} of ${con[t].debug.n} ("${con[t].debug.worst}"), the bar's button ${con[t].bar.min.toFixed(1)}`).join('; ')} (4.5 wanted); the tab opened the view on ${tabOn.map((p) => (p === '' ? 'all instruments' : p)).join(', ')}; Bokmål: "${nb.title}", the bar "${nb.bar}", "${nb.debug}", a kind "${nb.kind}"`);

  // Back as d8 expects it: nothing made up, the Bench view two per row, the light theme, meter 1's card on its front.
  await page.eval(`(() => { window.__x5.fake = {}; window.__patch = null; return window.__replay(); })()`);
  await page.click(VIEW('cards'));
  await until('the cards', 4000, () => page.eval(`${PANELS}.length === 4`));
  if (await page.eval(`${PANELS}[0].dataset.face === 'back'`)) await page.click(`${PANELS}[0].querySelector('[data-act="flip"]')`);
  await page.click(VIEW('bench'));
  await until('the fronts', 4000, () => page.eval(`${FR}.length > 0`));
  await setDensity('two');
}
