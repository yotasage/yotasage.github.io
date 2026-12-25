// Instrument control, the page in a browser: the checks of step M6a (z1–z10; z9: BL538; z10: L2's combined .gz), the clocks (D74, D75) and the combined
// file (D73). Called by check.mjs after step M2's checks (and alone with `--m6a`). The page is opened on
// `#sim-ownlog`: the simulated bench with the second meter's own log running, as when the owner starts it at the
// meter. The simulated clocks start at the owner's four offsets (lib/bench/sim/bench.ts SIM_CLOCKS, copied below).
// Nothing is sent to a real instrument.
//
// Its own recorder (`window.__m6`, `Worker.prototype.postMessage` wrapped before the page's scripts) keeps the
// `clocks` and `combine` commands posted and can hold a `combine` back for a moment (`delay`, ms), so the page's
// state while a combine runs can be read; `hook.mjs`'s `__patch` makes a state say what the simulated bench cannot.

import { sleep, until } from './cdp.mjs';
import { CONTRAST } from './check-x4.mjs';
import { button, LANGUAGE, OVERFLOW, READ_FILES, SESSION, TAB, THEME_GROUP } from './dom.mjs';
import { MESSAGE_HOOK } from './hook.mjs';

/** The simulated clocks' offsets from the PC at the start, s: meter 1, meter 2, supply 1, supply 2. */
const SIM = [15.716, -6.116, -7.642, -8.995];
const KEYS = ['HMC8012:SIM0001', 'HMC8012:SIM0002', 'HMC8042:SIM0003', 'HMC8042:SIM0004'];

const HOOK = `(() => {
  if (window.__m6) return;
  window.__m6 = { posts: [], delay: 0, held: false, after: [] };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    if (m !== null && typeof m === 'object' && (m.type === 'clocks' || m.type === 'combine')) window.__m6.posts.push(JSON.parse(JSON.stringify(m)));
    if (m !== null && typeof m === 'object' && m.type === 'combine' && window.__m6.delay > 0) {
      const w = this;
      const k = window.__m6;
      // BL538: a Cancel posted while a make is held goes right after it, so it reaches a combine that runs.
      if (m.action === 'cancel' && k.held) {
        k.after.push(() => post.call(w, m, ...rest));
        return undefined;
      }
      k.held = true;
      k.after = [];
      setTimeout(() => {
        k.held = false;
        post.call(w, m, ...rest);
        for (const f of k.after.splice(0)) f();
      }, k.delay);
      return undefined;
    }
    return post.call(this, m, ...rest);
  };
})()`;

const CLOCKS = `(() => {
  const s = document.querySelector('[data-testid="bench-clocks"]');
  if (!s) return null;
  return {
    text: s.innerText,
    items: [...s.querySelectorAll('li[data-key]')].map((li) => { const c = li.querySelector('[data-clock]');
      return { key: li.dataset.key, text: li.innerText.replace(/\\s+/g, ' ').trim(), clock: c ? c.dataset.clock : null, offset: c && c.dataset.offset !== undefined ? Number(c.dataset.offset) : null,
        unc: c && c.dataset.unc !== undefined ? Number(c.dataset.unc) : null, t: c && c.dataset.t !== undefined ? Number(c.dataset.t) : null }; }),
    busy: [...s.querySelectorAll(':scope > [data-testid="bench-busy"]')].map((b) => b.textContent),
  };
})()`;
const DIALOG = `(() => {
  const d = document.querySelector('[data-testid="bench-setclocks"]');
  if (!d) return null;
  const a = document.activeElement;
  return {
    open: d.open, modal: d.matches(':modal'), phase: d.dataset.phase, text: d.innerText,
    focus: a === null ? '' : a.dataset.act || a.tagName, focusKey: a !== null && a.closest('li') ? a.closest('li').dataset.key : '',
    items: [...d.querySelectorAll('li')].map((li) => { const box = li.querySelector('input[type=checkbox]'); const note = li.querySelector('[data-note]'); const why = li.querySelector('[data-said="why"]');
      return { key: li.dataset.key, ticked: box ? box.checked : null, disabled: box ? box.disabled : null, note: note ? note.textContent : '', noteKey: note ? note.dataset.note : '',
        result: li.dataset.result ?? null, before: li.dataset.before !== undefined ? Number(li.dataset.before) : null, after: li.dataset.after !== undefined ? Number(li.dataset.after) : null,
        why: why ? why.textContent : '', text: li.innerText.replace(/\\s+/g, ' ').trim() }; }),
    confirm: d.querySelector('[data-testid="bench-setclocks-confirm"]') ? d.querySelector('[data-testid="bench-setclocks-confirm"]').innerText : '',
    width: d.getBoundingClientRect().width, scroll: d.scrollWidth, client: d.clientWidth,
  };
})()`;
const COMBINE = `(() => {
  const c = document.querySelector('[data-testid="bench-combine"]');
  if (!c) return null;
  const made = c.querySelector('[data-said="made"]');
  const no = c.querySelector('[data-said="refused"]');
  const make = c.querySelector('[data-act="comb-make"]');
  return {
    text: c.innerText,
    files: [...c.querySelectorAll('li')].map((li) => { const box = li.querySelector('input'); return { name: li.dataset.file, why: li.dataset.why ?? '', ticked: box.checked, disabled: box.disabled, text: li.innerText.replace(/\\s+/g, ' ').trim() }; }),
    rate: c.querySelector('[data-act="comb-rate"]').value,
    make: make.textContent + (make.disabled ? ' (off)' : ''),
    made: made ? { name: made.dataset.name, rows: Number(made.dataset.rows), text: made.textContent } : null,
    refused: no ? no.textContent : null,
    busy: [...c.querySelectorAll('[data-testid="bench-busy"]')].map((b) => ({ text: b.textContent, progress: b.querySelectorAll('progress').length })),
  };
})()`;
const TOP_BUSY = `[...document.querySelectorAll('[data-testid="bench-busy"]')].filter((b) => b.closest('[data-testid="bench-clocks"]') === null && b.closest('[data-testid="bench-combine"]') === null && b.closest('dialog') === null).map((b) => b.dataset.what)`;
const DELETES = `[...document.querySelectorAll('[data-testid="bench-files"] li')].filter((li) => li.querySelector('[data-act="file-delete"]')).map((li) => ({ name: li.firstElementChild.textContent, off: li.querySelector('[data-act="file-delete"]').disabled }))`;
const DLG = (sel) => `document.querySelector('[data-testid="bench-setclocks"] ${sel}')`;
const TICK = (key) => `document.querySelector('[data-testid="bench-setclocks"] li[data-key="${key}"] input')`;

/** Close enough to a simulated clock: within its stated uncertainty, plus 15 ms for the drift since it started. */
const near = (it, s) => it !== undefined && it.offset !== null && Math.abs(it.offset - s) <= it.unc / 1000 + 0.015;
const todOf = (hh, mm, ss, ms) => ((Number(hh) * 60 + Number(mm)) * 60 + Number(ss)) * 1000 + Number(ms);

/** An instrument's rows from its HMC file: times of day (ms) and the fields (a meter: [value], a supply: [U1, I1, U2, I2]). */
function hmcRows(text, supply) {
  const all = text.split('\r\n');
  const head = all.findIndex((l) => (supply ? /^U1\[V\];I1\[A\];U2\[V\];I2\[A\];Timestamp$/ : /;Flag;Timestamp"?;?$/).test(l));
  const out = [];
  for (const l of all.slice(head + 1)) {
    const f = l.replace(/;$/, '').split(';');
    const m = /^(\d\d):(\d\d):(\d\d):(\d\d\d)$/.exec(f[f.length - 1] ?? '');
    if (m === null) continue;
    // A meter's over-range or invalid row is no number: its cell is blank (D73).
    const fields = supply ? f.slice(0, 4).map((v) => v.trim()) : [f[1] === '' ? f[0].trim() : ''];
    out.push({ t: todOf(m[1], m[2], m[3], m[4]), fields });
  }
  return out;
}

/** The cells D73 gives at time of day `T` from one file's rows: the latest at or before T, blank when older than
 * `keepMs`, after the file's last row, or before its first. Computed here from the files, not by the site's code. */
function expected(rows, T, keepMs, width) {
  let lo = -1;
  for (let i = 0; i < rows.length && rows[i].t <= T; i++) lo = i;
  if (lo < 0 || (lo === rows.length - 1 && T > rows[lo].t) || T - rows[lo].t > keepMs) return new Array(width).fill('');
  return rows[lo].fields;
}

// BL538 (z9): the worker's Blob reads take 400 ms more while on, so a Cancel reaches a combine that runs (set over
// the worker's own DevTools session, as check-k4.mjs's refusal of the folder is).
const SLOW = (on) => `(() => {
  if (self.__m6slow === undefined) {
    self.__m6slow = false;
    const ab = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function () { const p = ab.call(this); return self.__m6slow ? p.then((x) => new Promise((ok) => setTimeout(() => ok(x), 400))) : p; };
  }
  self.__m6slow = ${on};
  return true;
})()`;

async function slowReads(page, on) {
  let n = 0;
  for (const w of [...(page.workers ?? [])].reverse()) {
    try { if (await Promise.race([w.eval(SLOW(on)), sleep(3000).then(() => false)])) n++; } catch { /* a worker of an earlier load */ }
  }
  return n;
}

export async function m6aChecks(page, { check, boot, shots, download, downloads }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: MESSAGE_HOOK });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  await page.size(1280, 900);
  await page.eval(`localStorage.removeItem('bench.settings'); sessionStorage.removeItem('bench.stopTimes'); sessionStorage.removeItem('bench.simNames'); 1`);
  await page.eval(`history.replaceState(null, '', location.pathname + '#sim-ownlog'); 1`);
  await page.send('Page.reload', {}).catch(() => {});
  await sleep(200);
  // While the four connect, every wait shown is noted: the clocks' after-connect wait shows in the Clocks section only.
  const seen = { section: [], top: [] };
  const t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    const c = await page.eval(CLOCKS).catch(() => null);
    const top = await page.eval(TOP_BUSY).catch(() => []);
    if (c !== null) for (const b of c.busy) if (!seen.section.includes(b.replace(/\d+ s so far.*$/, ''))) seen.section.push(b.replace(/\d+ s so far.*$/, ''));
    for (const w of top ?? []) if (w === 'clocks' && !seen.top.includes(w)) seen.top.push(w);
    if (c !== null && c.items.length === 4 && c.items.every((x) => x.clock === 'connect')) break;
    await sleep(60);
  }
  await boot(page);
  if (await page.eval(`document.querySelector('[data-testid="bench-clocks"] h2') !== null && document.querySelector('[data-testid="bench-clocks"] h2').textContent !== 'Clocks'`)) await page.click(LANGUAGE);
  await page.click(TAB('clocks')); // the redesign: the clocks are a view of their own; its words are read while it shows
  await until('four clocks measured after connect', 10000, async () => { const c = await page.eval(CLOCKS); return c !== null && c.items.length === 4 && c.items.every((x) => x.clock === 'connect'); });

  // ---- z1: offsets shown after connect, the wait in its section, the line on a card's back, Check clocks ---------------
  const c1 = await page.eval(CLOCKS);
  const wordsOk = c1.items.every((x, i) => new RegExp(`^${i < 2 ? 'HMC8012' : 'HMC8042'} SIM000${i + 1} (.+ )?\\d+\\.\\d{3} s ${SIM[i] > 0 ? 'ahead of' : 'behind'} this computer, ± \\d+ ms · measured just now( .+)?$`).test(x.text));
  await page.click(`document.querySelector('[data-testid="bench-panel"] [data-act="flip"]')`);
  await until('the clock line on meter 1\'s back', 3000, () => page.eval(`document.querySelector('[data-testid="bench-panel"] [data-testid="bench-clock"]') !== null`));
  const back = await page.eval(`(() => { const b = document.querySelector('[data-testid="bench-panel"] [data-testid="bench-clock"]'); const c = b.querySelector('[data-clock]'); return { text: b.innerText.replace(/\\s+/g, ' '), offset: Number(c.dataset.offset), check: b.querySelector('[data-act="clock-check"]').getAttribute('aria-label') }; })()`);
  await page.click(`document.querySelector('[data-testid="bench-panel"] [data-act="flip"]')`);
  const posts0 = (await page.eval(`window.__m6.posts.length`));
  await page.click(`document.querySelector('[data-act="clocks-check"]')`);
  await until('four clocks measured on request', 10000, async () => (await page.eval(CLOCKS)).items.every((x) => x.clock === 'request'));
  const c1b = await page.eval(CLOCKS);
  const posted = (await page.eval(`window.__m6.posts`)).slice(posts0);
  check('z1 after connect each instrument\'s clock is shown as measured ("15.716 s ahead of this computer, ± n ms · measured just now"), within its ± of the simulated offset; the wait shows in the Clocks section only; Check clocks measures again',
    c1.items.length === 4 && c1.items.every((x, i) => x.key === KEYS[i] && near(x, SIM[i])) && wordsOk && seen.top.length === 0 && Math.abs(back.offset - c1.items[0].offset) < 1e-9 && /^Clock /.test(back.text) && back.check === 'Check the clock of HMC8012 SIM0001'
      && c1b.items.every((x, i) => near(x, SIM[i])) && posted.length === 1 && posted[0].action === 'measure' && posted[0].keys === undefined,
    `${c1.items.map((x) => `"${x.text}"`).join('; ')}; waits seen in the section ${JSON.stringify(seen.section)}, at the top ${JSON.stringify(seen.top)}; meter 1's back "${back.text}"; Check clocks posted ${JSON.stringify(posted)} → ${c1b.items.map((x) => x.offset).join(', ')} s`);

  // ---- z2: the dialog: a meter ticked, the meter whose own log runs not tickable, the supplies unticked with the sentence --
  await page.click(`document.querySelector('[data-act="clocks-set"]')`);
  await until('the set dialog', 3000, () => page.eval(`(${DIALOG}) !== null`));
  await sleep(150);
  const d2 = await page.eval(DIALOG);
  const SUPPLY_NOTE = 'The tool cannot tell whether this supply logs on its own (its Log is not read): tick it only if it does not.';
  const it = (d, k) => d.items.find((x) => x.key === k) ?? {};
  check('z2 "Set clocks from this computer" is a modal dialog: meter 1 ticked, meter 2 (its own log runs) not tickable with the reason, both supplies unticked with the sentence; it says it was checked on simulated instruments only',
    d2.open && d2.modal && d2.phase === 'pick' && d2.items.length === 4 && it(d2, KEYS[0]).ticked === true && it(d2, KEYS[0]).disabled === false
      && it(d2, KEYS[1]).ticked === false && it(d2, KEYS[1]).disabled === true && /^Its own log runs/.test(it(d2, KEYS[1]).note)
      && [KEYS[2], KEYS[3]].every((k) => it(d2, k).ticked === false && it(d2, k).disabled === false && it(d2, k).note === SUPPLY_NOTE)
      && /checked on simulated instruments only and has not been tried on the real ones yet/.test(d2.text) && d2.focusKey === KEYS[0],
    `${d2.items.map((x) => `${x.key}: ${x.ticked ? 'ticked' : 'unticked'}${x.disabled ? ' (off)' : ''}${x.note ? ` "${x.note.slice(0, 60)}"` : ''}`).join('; ')}; focus on ${d2.focus} of ${d2.focusKey}`);

  // ---- z3: supply 1 ticked too: the confirmation says what is sent; set; before and after; supply 2 untouched --------------
  await page.click(TICK(KEYS[2]));
  await sleep(100);
  await page.click(DLG('[data-act="clocks-set-ticked"]'));
  await until('the confirmation', 3000, async () => (await page.eval(DIALOG)).phase === 'confirm');
  const d3a = await page.eval(DIALOG);
  const p3 = (await page.eval(`window.__m6.posts.length`));
  await page.click(DLG('[data-act="clocks-set-yes"]'));
  await until('the clocks set', 15000, async () => (await page.eval(DIALOG)).phase === 'done', 100);
  const d3 = await page.eval(DIALOG);
  const sent3 = (await page.eval(`window.__m6.posts`)).slice(p3);
  await shot('m6a-set-done');
  await page.click(DLG('[data-act="clocks-close"]'));
  await until('the dialog closed', 3000, () => page.eval(`(${DIALOG}) === null`));
  const focusBack = await page.eval(`document.activeElement !== null ? document.activeElement.dataset.act : ''`);
  const tCheck = Date.now();
  await page.click(`document.querySelector('[data-act="clocks-check"]')`);
  await until('measured again after the set', 10000, async () => (await page.eval(CLOCKS)).items.every((x) => x.clock === 'request' && x.t >= tCheck - 50), 100);
  const c3 = await page.eval(CLOCKS);
  const r3 = (k) => d3.items.find((x) => x.key === k);
  check('z3 with supply 1 ticked the confirmation names meter 1 and supply 1 and the lines sent; after the set both are within ±50 ms, shown before and after; meter 2 and supply 2 got nothing and keep their offsets',
    /HMC8012 SIM0001, HMC8042 SIM0003/.test(d3a.confirm) && /SYST:DATE/.test(d3a.confirm) && /SYST:TIME/.test(d3a.confirm) && !/SIM0002|SIM0004/.test(d3a.confirm) && d3a.focus === 'clocks-set-no'
      && sent3.length === 1 && sent3[0].action === 'set' && sent3[0].keys.join() === `${KEYS[0]},${KEYS[2]}` && sent3[0].supplies.join() === KEYS[2]
      && d3.items.length === 2 && [KEYS[0], KEYS[2]].every((k, n) => r3(k) && r3(k).result === 'set' && Math.abs(r3(k).before - SIM[n * 2]) < 0.06 && Math.abs(r3(k).after) <= 0.05 && /Before: .* After: .* ms/.test(r3(k).text))
      && Math.abs(c3.items[0].offset) <= 0.05 && Math.abs(c3.items[2].offset) <= 0.05 && near(c3.items[1], SIM[1]) && near(c3.items[3], SIM[3]) && focusBack === 'clocks-set',
    `confirm "${d3a.confirm.slice(0, 140)}…" (focus ${d3a.focus}); posted ${JSON.stringify(sent3)}; results ${d3.items.map((x) => `${x.key} ${x.result} ${x.before} → ${x.after}`).join('; ')}; measured again ${c3.items.map((x) => x.offset).join(', ')} s; focus back on ${focusBack}`);

  // ---- z4: a meter whose own log runs is refused by the worker, which asks again right before (the page made to think it is off)
  await page.eval(`window.__patch = (m) => { if (m.type === 'state') for (const i of m.state.instruments) if (i.serial === 'SIM0002' && i.meter) i.meter.logging = false; }; window.__replay(); 1`);
  await sleep(200);
  await page.click(`document.querySelector('[data-act="clocks-set"]')`);
  await until('the set dialog', 3000, () => page.eval(`(${DIALOG}) !== null`));
  const d4a = await page.eval(DIALOG);
  await page.click(TICK(KEYS[0]));
  await sleep(100);
  await page.click(DLG('[data-act="clocks-set-ticked"]'));
  await until('the confirmation', 3000, async () => (await page.eval(DIALOG)).phase === 'confirm');
  await page.click(DLG('[data-act="clocks-set-yes"]'));
  await until('the answer', 15000, async () => (await page.eval(DIALOG)).phase === 'done', 100);
  const d4 = await page.eval(DIALOG);
  await page.click(DLG('[data-act="clocks-close"]'));
  await page.eval(`window.__patch = null; window.__replay(); 1`);
  await until('the dialog closed', 3000, () => page.eval(`(${DIALOG}) === null`));
  const c4 = await page.eval(CLOCKS);
  const m2r = d4.items.find((x) => x.key === KEYS[1]) ?? {};
  check('z4 meter 2, its own log running but shown as off, is ticked by default and refused by the worker in words ("Its own log runs…"), its clock unchanged',
    it(d4a, KEYS[1]).ticked === true && d4.items.length === 1 && m2r.result === 'refused' && /^Its own log runs: setting its clock would make that log’s times jump\. Nothing was sent to set it\.$/.test(m2r.why) && near(c4.items[1], SIM[1]),
    `ticked by default: ${it(d4a, KEYS[1]).ticked}; result ${m2r.result} "${m2r.why}"; its offset ${c4.items[1].offset} s`);

  // ---- z5: a combined file from a short run, parsed, a column per instrument, blanks where D73 says ----------------------
  await page.click(button(SESSION, 'Start all'));
  await sleep(4000);
  const during = await page.eval(COMBINE);
  await sleep(8000);
  await page.click(`${SESSION}.querySelector('[data-act="stop-all"]')`);
  await until('every file finished', 10000, async () => (await page.eval(READ_FILES)).filter((f) => !f.recovered).every((f) => f.state === 'ready'), 100);
  const files = (await page.eval(READ_FILES)).filter((f) => !f.recovered);
  const data = files.filter((f) => /^HMC80(12|42)_SIM\d+_\d+\.CSV$/.test(f.name));
  const ready = await page.eval(COMBINE);
  const writing = during.files.filter((f) => f.why === 'bench.comb.no.writing');
  const mine = ready.files.filter((f) => data.some((d) => d.name === f.name));
  await page.eval(`window.__m6.delay = 1500; 1`);
  const p5 = (await page.eval(`window.__m6.posts.length`));
  await page.click(`document.querySelector('[data-act="comb-make"]')`);
  await sleep(300);
  const locked = await page.eval(DELETES);
  const runningMake = (await page.eval(COMBINE)).make;
  await until('the combined file', 15000, async () => (await page.eval(COMBINE)).made !== null, 100);
  await page.eval(`window.__m6.delay = 0; 1`);
  const made = (await page.eval(COMBINE)).made;
  const sent5 = (await page.eval(`window.__m6.posts`)).slice(p5);
  await until('the combined file listed', 5000, async () => (await page.eval(READ_FILES)).some((f) => f.name === made.name && f.state === 'ready'));
  const row = (await page.eval(READ_FILES)).find((f) => f.name === made.name);
  const text = await download(page, made.name);
  const src = {};
  for (const f of data) src[f.name] = await download(page, f.name);
  // Parse: `#` lines, the names, rows of the local ISO time and the cells.
  const lines = text.split('\r\n').filter((l) => l !== '');
  const headAt = lines.findIndex((l) => !l.startsWith('#'));
  const names = lines[headAt].split(',');
  const rows = lines.slice(headAt + 1).map((l) => l.split(','));
  const iso = /^\d{4}-\d\d-\d\dT(\d\d):(\d\d):(\d\d)\.(\d{3})[+-]\d\d:\d\d$/;
  const tods = rows.map((r) => { const m = iso.exec(r[0]); return m === null ? Number.NaN : todOf(m[1], m[2], m[3], m[4]); });
  const steps = tods.slice(1).map((t, i) => t - tods[i]);
  const tracks = data.map((f) => {
    const supply = f.name.startsWith('HMC8042');
    const serial = /_(SIM\d+)_/.exec(f.name)[1];
    const cols = names.map((n, i) => (n.includes(serial) ? i : -1)).filter((i) => i >= 0);
    // The reading period as the combined file's `#` lines state it (from the file's own header); the rule is computed here.
    const said = lines.slice(0, headAt).filter((l) => l.includes(serial)).map((l) => /(?:a reading every|polled every) ([\d.]+) s/.exec(l)).find((m) => m !== null);
    const periodMs = said ? Number(said[1]) * 1000 : supply ? 1000 : 200;
    return { name: f.name, supply, serial, cols, rows: hmcRows(src[f.name], supply), keepMs: Math.max(1000, 1.5 * periodMs), periodMs };
  });
  let mismatches = 0;
  let firstBad = '';
  let blanks = 0;
  for (let r = 0; r < rows.length; r++) {
    for (const tr of tracks) {
      const want = expected(tr.rows, tods[r], tr.keepMs, tr.cols.length);
      tr.cols.forEach((c, k) => {
        const got = rows[r][c] ?? '';
        if (got === '') blanks++;
        if (got !== want[k]) { mismatches++; if (firstBad === '') firstBad = `${rows[r][0]} ${names[c]}: "${got}", the files give "${want[k]}"`; }
      });
    }
  }
  // Every whole second the files cover where any cell stands must be a row, and no other.
  const lo = Math.min(...tracks.map((tr) => tr.rows[0].t));
  const hi = Math.max(...tracks.map((tr) => tr.rows[tr.rows.length - 1].t));
  let ticks = 0;
  for (let T = Math.ceil(lo / 1000) * 1000; T <= hi; T += 1000) if (tracks.some((tr) => expected(tr.rows, T, tr.keepMs, tr.cols.length).some((v) => v !== ''))) ticks++;
  const offCh2 = tracks.filter((tr) => tr.supply && tr.rows.every((x) => x.fields[2] === ''));
  check('z5 a combined file of a 12 s run at 1 s: listed as a combined file with Download, Delete off on its files while it is made; a row every whole second, a column per meter and four per supply; every cell as computed here from the files (blank before and after a file and for an off channel)',
    writing.length === data.length && writing.every((f) => f.disabled && !f.ticked && /Still being written: stop its log first/.test(f.text))
      && mine.length === data.length && mine.every((f) => f.ticked && !f.disabled) && ready.files.filter((f) => f.ticked).length === data.length && ready.rate === '1000'
      && sent5.length === 1 && sent5[0].rateMs === 1000 && sent5[0].files.length === data.length
      && locked.filter((x) => data.some((f) => f.name === x.name)).every((x) => x.off) && locked.filter((x) => !data.some((f) => f.name === x.name)).every((x) => !x.off) && /Making/.test(runningMake)
      && row !== undefined && /^Combined file/.test(row.meta) && row.buttons.some((b) => b === 'Download')
      && /^Combined_\d{4}-\d\d-\d\d_\d{6}\.csv$/.test(made.name) && made.rows === rows.length && /rows and \d+ columns, from \d\d:\d\d:\d\d to \d\d:\d\d:\d\d/.test(made.text)
      && names[0] === 'Time' && names.length === 1 + tracks.reduce((n, tr) => n + tr.cols.length, 0) && tracks.every((tr) => tr.cols.length === (tr.supply ? 4 : 1))
      && headAt > 0 && tods.every((t) => t % 1000 === 0) && steps.every((s) => s > 0 && s % 1000 === 0) && rows.length >= 8 && ticks === rows.length && mismatches === 0 && offCh2.every((tr) => rows.every((r) => r[tr.cols[2]] === '' && r[tr.cols[3]] === '')),
    `during the run ${writing.length} files off ("${writing[0] ? writing[0].text.slice(0, 80) : ''}"); after: ${mine.filter((f) => f.ticked).length} of the run's ${data.length} ticked (${ready.files.length} listed), rate ${ready.rate}; posted ${JSON.stringify(sent5.map((s) => ({ rateMs: s.rateMs, files: s.files.length })))}; while made "${runningMake}", Delete ${JSON.stringify(locked)}; `
      + `"${made.text.slice(0, 120)}"; list "${row ? row.meta.slice(0, 40) : 'none'}"; ${rows.length} rows (${ticks} ticks the files cover), ${names.length} columns ${JSON.stringify(names)}, ${headAt} # lines, ${blanks} blank cells, ${mismatches} cells differ${firstBad ? `: ${firstBad}` : ''}; off channel 2 on ${offCh2.map((x) => x.serial).join(', ') || 'none'}`);

  // ---- z10 (L2, the owner 2026-12-17): the combined file also downloads compressed, from Combine files ------------------------
  const gzButton = await page.eval(`(() => { const b = document.querySelector('[data-testid="bench-combine"] [data-act="comb-download-gz"]'); return b ? { text: b.textContent, label: b.getAttribute('aria-label') } : null; })()`);
  let gzText = null;
  let gzBytes = 0;
  if (gzButton !== null && downloads !== undefined) {
    await page.click(`document.querySelector('[data-testid="bench-combine"] [data-act="comb-download-gz"]')`);
    const gzPath = await until('the combined .gz', 10000, () => downloads.get(`${made.name}.gz`)).catch(() => null);
    if (gzPath !== null) {
      const { readFileSync } = await import('node:fs');
      const { gunzipSync } = await import('node:zlib');
      const gz = readFileSync(gzPath);
      gzBytes = gz.length;
      gzText = gunzipSync(gz).toString('utf8');
      downloads.delete(`${made.name}.gz`);
    }
  }
  check('z10 (L2) the combined file is also offered compressed beside its Download (".gz", "Download compressed (.gz)"), and the .gz holds the same bytes',
    gzButton !== null && gzButton.text === '.gz' && gzButton.label === 'Download compressed (.gz)' && gzText === text && gzBytes > 0 && gzBytes < Buffer.byteLength(text, 'utf8'),
    `button ${JSON.stringify(gzButton)}; ${made.name}.gz ${gzText === null ? 'not downloaded' : `${gzBytes} B for ${Buffer.byteLength(text, 'utf8')} B, same bytes ${gzText === text}`}`);

  // ---- z6: the combine's wait (made longer than it is through the state) in rows with time left, after 150 ms, in its part --
  await page.eval(`window.__m6.extra = []; window.__patch = (m) => { if (m.type === 'state' && window.__m6.extra.length) m.state.busy.push(...window.__m6.extra); }; 1`);
  await page.eval(`window.__m6.extra = [{ id: 990101, what: 'combine', key: null, done: 1000, total: 4000, since: Date.now() - 3000 }]; window.__replay(); 1`);
  await until('the combine\'s wait', 3000, async () => (await page.eval(COMBINE)).busy.length === 1);
  await sleep(1100);
  const w6 = (await page.eval(COMBINE)).busy[0];
  const top6 = await page.eval(TOP_BUSY);
  await page.eval(`window.__m6.extra = [{ id: 990102, what: 'combine', key: null, done: 0, total: 4000, since: Date.now() }]; window.__replay(); 1`);
  await sleep(60);
  const early = (await page.eval(COMBINE)).busy.length;
  await sleep(500);
  const late = (await page.eval(COMBINE)).busy.length;
  await page.eval(`window.__m6.extra = []; window.__patch = null; window.__replay(); 1`);
  check('z6 the combined file\'s wait says what it does in rows with the time so far and left and a progress bar, in its own part and not at the top; a new one shows only after 150 ms',
    /^Making the combined file… 1000 of 4000 · \d s so far · about \d+ s left$/.test(w6.text) && w6.progress === 1 && !top6.includes('combine') && early === 0 && late === 1,
    `"${w6.text}" (${w6.progress} progress bar), at the top ${JSON.stringify(top6)}; a new wait shown ${early} at 60 ms, ${late} at 560 ms`);

  // ---- z7: the worker's refusal in words: a file the page lists that the worker does not know (put in the state) ----------
  await page.eval(`window.__patch = (m) => { if (m.type === 'state') m.state.files.push({ session: 'z7', id: 'j999999', name: 'HMC8012_SIM0009_1.CSV', kind: 'data', model: 'HMC8012', serial: 'SIM0009', n: 1, size: 1000, rows: 10, state: 'ready', started: 0, ended: 0, error: null, toFolder: false, target: '', copied: 0, saved: false, current: true }); }; window.__replay(); 1`);
  await until('the made-up file listed', 3000, async () => (await page.eval(COMBINE)).files.some((f) => f.name === 'HMC8012_SIM0009_1.CSV'));
  const before7 = (await page.eval(READ_FILES)).filter((f) => /^Combined_/.test(f.name)).length;
  await page.click(`document.querySelector('[data-act="comb-make"]')`);
  await until('the refusal', 10000, async () => (await page.eval(COMBINE)).refused !== null, 100);
  const c7 = await page.eval(COMBINE);
  await page.eval(`window.__patch = null; window.__replay(); 1`);
  await sleep(300);
  const after7 = (await page.eval(READ_FILES)).filter((f) => /^Combined_/.test(f.name)).length;
  const rates = await page.eval(`[...document.querySelectorAll('[data-act="comb-rate"] option')].map((o) => o.value + ':' + o.textContent).join()`);
  check('z7 a file the worker does not know is refused in words ("Not made: One of the files is gone.") and no combined file is added; the rate list offers exactly 0.2, 0.5, 1, 2, 5, 10 and 60 s',
    c7.refused === 'Not made: One of the files is gone.' && c7.made === null && after7 === before7 && rates === '200:0.2 s,500:0.5 s,1000:1 s,2000:2 s,5000:5 s,10000:10 s,60000:60 s',
    `"${c7.refused}"; combined files ${before7} → ${after7}; rates ${rates}`);

  // ---- z9 (BL538): Cancel beside the wait stops the combine; its half-made file is not kept ----------------------------
  const before9 = (await page.eval(READ_FILES)).filter((f) => /^Combined_/.test(f.name)).length;
  const slowed = await slowReads(page, true); // a combine of a few kB is over in a moment: its reads take 400 ms each here
  await page.eval(`window.__m6.delay = 1500; 1`);
  await page.click(`document.querySelector('[data-act="comb-make"]')`);
  await sleep(300);
  const btn9 = `document.querySelector('[data-act="comb-cancel"]')`;
  const offered = await page.eval(`${btn9} ? ${btn9}.textContent : null`);
  await page.click(btn9);
  await sleep(100);
  const pressed = await page.eval(`${btn9} ? ${btn9}.textContent + (${btn9}.disabled ? ' (off)' : '') : null`);
  await until('the cancel', 10000, async () => page.eval(`document.querySelector('[data-testid="bench-combine"] [data-said="cancelled"]') !== null`), 100);
  await page.eval(`window.__m6.delay = 0; 1`);
  await slowReads(page, false);
  await sleep(500);
  const c9 = await page.eval(COMBINE);
  const after9 = (await page.eval(READ_FILES)).filter((f) => /^Combined_/.test(f.name)).length;
  const gone9 = await page.eval(`${btn9} === null`);
  check('z9 (BL538) while a combined file is made a Cancel shows beside Make ("Cancelling…" once pressed); the worker stops it, the page says "Cancelled: no combined file was kept." and no combined file is added',
    slowed > 0 && offered === 'Cancel' && pressed === 'Cancelling… (off)' && /Cancelled: no combined file was kept\./.test(c9.text) && c9.made === null && c9.refused === null && after9 === before9 && gone9,
    `reads slowed in ${slowed} worker(s); offered "${offered}", pressed "${pressed}"; made ${JSON.stringify(c9.made)}, refused ${JSON.stringify(c9.refused)}; combined files ${before9} → ${after9}; Cancel gone ${gone9}`);

  // ---- z8: 390 px without overflow (the dialog open too), 44 px tick boxes, dark contrast, Bokmål --------------------------
  await page.size(390, 844);
  await sleep(400);
  const o1 = await page.eval(OVERFLOW);
  // The redesign: the combined file's part is in the Files view and the clocks in theirs: each is measured while it shows.
  await page.click(TAB('files'));
  await sleep(300);
  const sizes = await page.eval(`[...document.querySelectorAll('[data-testid="bench-combine"] button, [data-testid="bench-combine"] label:has(input), [data-testid="bench-combine"] select')].map((b) => Math.round(b.getBoundingClientRect().height))`);
  const o1f = await page.eval(OVERFLOW);
  await page.click(TAB('clocks'));
  await sleep(300);
  sizes.push(...await page.eval(`[...document.querySelectorAll('[data-testid="bench-clocks"] button')].map((b) => Math.round(b.getBoundingClientRect().height))`));
  await page.click(`document.querySelector('[data-act="clocks-set"]')`);
  await until('the set dialog', 3000, () => page.eval(`(${DIALOG}) !== null`));
  await sleep(200);
  const d8 = await page.eval(DIALOG);
  const o2 = await page.eval(OVERFLOW);
  const tick8 = await page.eval(`[...document.querySelectorAll('[data-testid="bench-setclocks"] label, [data-testid="bench-setclocks"] button')].map((b) => Math.round(b.getBoundingClientRect().height))`);
  await shot('m6a-set-phone');
  await page.click(THEME_GROUP + `.querySelectorAll('button')[1]`).catch(() => {});
  await sleep(300);
  const darkDlg = await page.eval(CONTRAST('[data-testid="bench-setclocks"]'));
  await page.eval(`document.querySelector('[data-testid="bench-setclocks"]').close(); 1`);
  await sleep(200);
  const darkPage = await page.eval(CONTRAST('[data-testid="bench-clocks"]'));
  await page.click(TAB('files'));
  await sleep(300);
  const darkComb = await page.eval(CONTRAST('[data-testid="bench-combine"]'));
  if (darkComb.min < darkPage.min) Object.assign(darkPage, darkComb);
  await page.click(`${THEME_GROUP}.querySelectorAll('button')[0]`);
  await page.size(1280, 900);
  await page.click(LANGUAGE);
  await sleep(400);
  const nb = await page.eval(`({ clocks: document.querySelector('[data-testid="bench-clocks"]').innerText, combine: document.querySelector('[data-testid="bench-combine"]').innerText, files: document.querySelector('[data-testid="bench-files"]').innerText })`);
  await page.click(LANGUAGE);
  await sleep(200);
  check('z8 at 390 px nothing overflows, the dialog open too, and its tick boxes and buttons are at least 44 px high; dark has contrast ≥ 4.5; Bokmål has the words',
    o1.scroll <= o1.inner && o1f.scroll <= o1f.inner && o2.scroll <= o2.inner && d8.scroll <= d8.client + 1 && d8.width <= 390 && sizes.every((h) => h >= 42) && tick8.every((h) => h >= 42)
      && darkDlg.min >= 4.5 && darkPage.min >= 4.5 && /Klokker/.test(nb.clocks) && /bak denne datamaskinen/.test(nb.clocks) && /Still klokkene etter denne datamaskinen/.test(nb.clocks) && /Slå sammen filer/.test(nb.combine) && /Samlet fil/.test(nb.files),
    `scrollWidth ${o1.scroll} / ${o1.inner} (Files view ${o1f.scroll} / ${o1f.inner}), with the dialog ${o2.scroll} / ${o2.inner} (dialog ${Math.round(d8.width)} px, ${d8.scroll} / ${d8.client}); heights ${[...new Set(sizes)].join(', ')} px, in the dialog ${[...new Set(tick8)].join(', ')} px; dark: dialog ${darkDlg.min.toFixed(2)} (${darkDlg.n} texts, worst "${darkDlg.worst}"), sections ${darkPage.min.toFixed(2)} (worst "${darkPage.worst}"); Bokmål "${nb.clocks.slice(0, 50).replace(/\s+/g, ' ')}…"`);
}
