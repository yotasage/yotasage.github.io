// Instrument control, the page in a browser: the checks that run last, on the tab that is open after the reload
// and crash checks. Called by check.mjs; what they check is in README.md (j6, j7, k1; n1-n5, s1).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sleep, until } from './cdp.mjs';
import { button, count, LANGUAGE, PANELS, READ_FILES, READ_PANELS, SESSION, TAB, THEME_GROUP } from './dom.mjs';

/** j6, j7: the dark and the light theme; k1: Norwegian. Leaves the page light and in English. */
export async function themeAndWords(page2, { check, shots }) {
  await page2.click(`${THEME_GROUP}.querySelectorAll('button')[1]`);
  await sleep(500);
  const colours = await page2.eval(`(() => {
    const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\\(.*, 0\\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
    const ratio = (e) => { const a = lum(getComputedStyle(e).color), b = lum(bgOf(e)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    const link = document.querySelector('[data-bench-view="files"] a');
    const value = document.querySelector('[data-testid="bench-panel"] [data-live="value"]');
    const title = document.querySelector('[data-testid="bench-panel"] h3');
    return { page: lum(getComputedStyle(document.body).backgroundColor), link: ratio(link), value: ratio(value), title: ratio(title) };
  })()`);
  check('j6 dark theme', colours.page < 0.1 && colours.link >= 4.5 && colours.value >= 4.5 && colours.title >= 4.5,
    `page background luminance ${colours.page.toFixed(3)}; contrast of the files-hint link ${colours.link.toFixed(1)}, a meter value ${colours.value.toFixed(1)}, a panel title ${colours.title.toFixed(1)} (4.5 wanted)`);
  if (shots !== null) {
    await page2.eval(`document.querySelector('[data-testid="bench-session"]').scrollIntoView({ block: 'start' })`);
    await page2.screenshot(path.join(shots, 'desktop-dark.png'));
  }
  await page2.click(`${THEME_GROUP}.querySelectorAll('button')[0]`);
  await sleep(300);
  const light = await page2.eval(`(() => {
    const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\\(.*, 0\\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
    const e = document.querySelector('[data-bench-view="files"] a'); const a = lum(getComputedStyle(e).color), b = lum(bgOf(e));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  })()`);
  check('j7 link colour, light theme', light >= 4.5, `contrast of the files-hint link on its background ${light.toFixed(1)} (4.5 wanted)`);

  await page2.click(LANGUAGE);
  await until('Norwegian words', 5000, () => page2.eval(`${SESSION}.innerText.includes('Start alle')`)).catch(() => {});
  await sleep(300);
  // The redesign: the words are in five views, a chip's panel and one inspector at a time; each is shown in turn.
  const nbRead = `[${SESSION}, ...${PANELS}, document.querySelector('[data-testid="bench-files"]'), document.querySelector('[data-testid="bench-connect"]'), document.querySelector('[role="tablist"]'), document.querySelector('[data-testid="bench-settings"]')].map((e) => (e ? e.innerText : '')).join('\\n')`;
  await page2.click(TAB('instruments'));
  await page2.click(`${SESSION}.querySelector('[data-act="run-note"]')`);
  await sleep(300);
  let nb = await page2.eval(nbRead);
  for (let i = 0; i < 4; i++) {
    await page2.click(`${PANELS}[${i}].querySelector('[data-act="flip"]')`);
    await sleep(300);
    nb += '\n' + (await page2.eval(nbRead));
  }
  await page2.click(`${PANELS}[3].querySelector('[data-act="flip"]')`);
  for (const tab of ['files', 'settings']) {
    await page2.click(TAB(tab));
    await sleep(400);
    nb += '\n' + (await page2.eval(nbRead));
  }
  await page2.click(TAB('instruments'));
  const english = ['Start all', 'Stop all', 'Not logging', 'Rows a second', 'Readings a second', 'Last reading', 'Connected', 'Pause reading', 'Disconnect', 'Master output',
    'Note for the events file', 'Add note', 'Written this session', 'Nothing is being logged', 'Function', 'Range', 'Serial', 'Simulated', 'Channel', 'not armed', 'Connection lost', 'Size', 'Held',
    'Missed', 'Faults', 'Rows', 'rows', 'Download', 'Delete', 'recovered', 'finished', 'Files', 'Instruments', 'Add instrument', 'Connect all', 'off', 'ago', 'DC voltage', 'auto range', 'Details', 'Settings', 'Units', 'Pinned', 'Firmware', 'Null value', 'minutes', 'Close'];
  const left = english.filter((w) => new RegExp(`(^|[^A-Za-zÆØÅæøå])${w}($|[^A-Za-zÆØÅæøå])`).test(nb));
  const norwegian = ['Start alle', 'Stopp alle', 'Tilkoblet', 'Avlesninger i sekundet', 'Logger ikke', 'Hovedutgang', 'Notat til hendelsesfilen', 'Last ned', 'Simulert', 'Koble til alle', 'Detaljer', 'Innstillinger', 'SI-prefikser', 'Festet på forsiden', 'Spør før en logg stoppes'];
  const missing = norwegian.filter((w) => !nb.includes(w));
  check('k1 Norwegian', left.length === 0 && missing.length === 0, `of ${english.length} English labels ${left.length} are left${left.length ? ` (${left.join(', ')})` : ''}; of ${norwegian.length} Norwegian ones ${missing.length} are missing${missing.length ? ` (${missing.join(', ')})` : ''}`);
  await page2.click(LANGUAGE);
  await sleep(300);
}

/** n1-n5 (step G1): one instrument connected again, joining a run, events between runs; s1: a streaming meter's words. */
export async function againChecks(page2, { check, download, root }) {
  {
    const p2 = page2;
    const panel = (n) => `${PANELS}[${n}]`;
    const read = () => p2.eval(READ_PANELS);
    const eventFiles = async () => (await p2.eval(READ_FILES)).filter((f) => /events/i.test(f.name) && !f.recovered);
    if ((await read()).some((p) => p.logging)) await p2.click(button(SESSION, 'Stop all'));
    await until('nothing logging, four connected', 8000, async () => (await read()).every((p) => !p.logging && p.status === 'connected'));
    await p2.click(button(panel(1), 'Disconnect'));
    await until('meter 2 disconnected', 5000, async () => (await read())[1].status === 'disconnected');
    let ps = await read();
    // The redesign: a disconnected card has one main action, Connect (the disabled "Start logging" beside it is gone).
    const offered = ps[1].buttons.includes('Connect') && !ps[1].buttons.some((b) => b.startsWith('Start logging')) && /Connect brings it back/.test(ps[1].statusText);
    await p2.click(button(SESSION, 'Start all'));
    await until('three panels logging', 5000, async () => (await read()).filter((p) => p.logging).length === 3);
    const tRun = Date.now();
    await sleep(1200);
    const opensBefore = (await read()).map((p) => p.status).join();
    await p2.click(button(panel(1), 'Connect'));
    await until('meter 2 back and logging by itself', 8000, async () => { const q = (await read())[1]; return q.status === 'connected' && q.logging && count(q.live.rows) > 0; }).catch(() => {});
    ps = await read();
    check('n1 one instrument connected again from its own panel', offered && ps[1].status === 'connected' && opensBefore === 'connected,disconnected,connected,connected',
      `meter 2 disconnected by hand showed "Connect" and no "Start logging"; its Connect brought it back (${ps[1].status}) while the others stayed ${opensBefore.replace(',disconnected', '')}`);
    check('n2 it joined the Start all run by itself', ps[1].logging && count(ps[1].live.rows) > 0, `meter 2 logging: ${ps[1].logging}, ${ps[1].live.rows} rows, without a click on Start`);
    // Stopped by hand, it stays stopped when it comes back.
    await p2.click(button(panel(0), 'Stop logging'));
    await until('meter 1 stopped', 5000, async () => !(await read())[0].logging);
    await p2.click(button(panel(0), 'Disconnect'));
    await until('meter 1 disconnected', 5000, async () => (await read())[0].status === 'disconnected');
    await p2.click(button(panel(0), 'Connect'));
    await until('meter 1 back', 8000, async () => (await read())[0].status === 'connected');
    await sleep(1500);
    ps = await read();
    const el = await p2.eval(`${SESSION}.querySelector('[data-live="elapsed"]')?.textContent ?? ''`);
    const elS = el.split(':').reduce((a, x) => a * 60 + Number(x), 0);
    const ran = (Date.now() - tRun) / 1000;
    check('n3 stopped by hand stays stopped', ps[0].status === 'connected' && !ps[0].logging && ps[1].logging && ps[0].buttons.includes('Start logging') && Math.abs(elS - ran) <= 2.5,
      `meter 1 after Stop logging, Disconnect and Connect: ${ps[0].status}, logging ${ps[0].logging}, its Start offered; the run's time ${el} after ${ran.toFixed(1)} s, although its oldest file is closed`);
    // The run's events file by name, not by its place: the Files view lists the newest first since BL548.
    const run1Name = (await eventFiles()).find((f) => f.state === 'writing')?.name ?? '?';
    await p2.click(button(SESSION, 'Stop all'));
    await until('events file finished', 5000, async () => { const e = await eventFiles(); return e.length > 0 && e.every((f) => f.state === 'ready'); });
    let evs = await eventFiles();
    const run1 = await download(p2, run1Name);
    const auto = run1.split('\n').filter((l) => /\tauto-start\t/.test(l));
    // Between two runs: the front panel of supply 1 given back and taken again, with no events file open.
    await p2.click(button(panel(2), 'Pause reading'));
    await until('supply 1 paused', 5000, async () => (await read())[2].status === 'paused');
    await sleep(1200);
    const betweenNames = new Set((await eventFiles()).map((f) => f.name));
    const between = betweenNames.size;
    await p2.click(button(panel(2), 'Resume reading'));
    await until('supply 1 polled again', 5000, async () => (await read())[2].status === 'connected');
    await p2.click(button(SESSION, 'Start all'));
    await until('logging', 5000, async () => (await read()).every((p) => p.logging));
    await sleep(1500);
    await p2.click(button(SESSION, 'Stop all'));
    await until('second events file finished', 5000, async () => { const e = await eventFiles(); return e.length === between + 1 && e.every((f) => f.state === 'ready'); });
    evs = await eventFiles();
    const run2Name = evs.find((f) => !betweenNames.has(f.name))?.name ?? '?';
    const run2 = (await download(p2, run2Name)).split('\n');
    const startAt = run2.findIndex((l) => /\tsession\tstart\t/.test(l));
    const keptLines = run2.slice(0, startAt).filter((l) => l !== '' && l[0] !== '#');
    const present = run2.slice(startAt + 1).filter((l) => /\tpresent\t/.test(l));
    const states = run2.slice(startAt + 1, startAt + 9).filter((l) => /\tstate\t/.test(l));
    check('n4 auto-start in the events file', auto.length === 1 && auto[0].includes(ps[1].serial), `${run1Name}: ${auto.length} auto-start line, naming meter ${ps[1].serial}`);
    check('n5 events between two runs are kept, and each events file is self-contained',
      between === evs.length - 1 && /^# clock pair: /.test(run2[2]) && /^# \d+ events? from before this file was opened/.test(run2[3]) && keptLines.some((l) => /\tpanel-pause\t/.test(l)) && keptLines.some((l) => /\tpanel-resume\t/.test(l))
        && present.length === 4 && states.length === 4 && new Set(evs.map((f) => f.name)).size === evs.length,
      `${run2Name}: clock pair on line 3, ${keptLines.length} kept events before "start" (panel-pause and panel-resume of supply 1 among them: no file was opened for them), then ${present.length} "present" and ${states.length} "state" lines; ${evs.length} events files, all names different`);
  }
  const words = readFileSync(path.join(root, 'lib', 'ui', 'i18n', 'bench.ts'), 'utf8').split('\n');
  const streaming = words.map((l, n) => (/'bench\.port\.streaming':/.test(l) ? `${l} ${words[n + 1]}` : '')).filter((l) => l !== '');
  check('s1 a streaming meter: what to do at the meter, in both languages',
    streaming.length === 2 && /switch the meter off and on/.test(streaming[0]) && /from the program that started it/.test(streaming[0]) && /Nothing is sent to it unless you press "Stop the stream"/.test(streaming[0])
      && /slå multimeteret av og på/.test(streaming[1]) && /fra programmet som startet den/.test(streaming[1]) && /Ingenting blir sendt til det med mindre du trykker «Stopp strømmen»/.test(streaming[1]),
    'the port line of a meter left streaming says: nothing is sent unless you press "Stop the stream" (step K3; q5 checks the button on #sim-stream), or switch the meter off and on or stop it from the program that started it (EN and NB, read from lib/ui/i18n/bench.ts)');
}
