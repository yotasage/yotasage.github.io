// K32 on the real page (called by ui-k32.mjs, area memory): a session of D, with Steps and Levels settings of its own and
// S as its auxiliary log, opened on E and Q. The question asks for D's place; E then takes D's settings over, each stage
// with a tick; undo; the log's own settings kept where it has them already; phone width and Norwegian.
// Saves k32-own*.png.
import { grab, SESSION, text, untilTiles } from './ui-exports.mjs';
import { choose, idle, logId, RAW, selectLog, textOf, undo } from './ui-k24b.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';
import { asFile, drop, logFiles } from './ui-k29-links.mjs';

const ASK = '[data-testid=inl-session-ask]';
const json = async (page) => JSON.parse(text(await grab(page, SESSION)));
const ticks = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-ask-own]')].map((e) => ({ text: e.textContent, on: e.querySelector('input').checked, taken: e.dataset.taken !== undefined })));
const load = async (page, s) => {
  await page.setInputFiles('[data-testid=inl-session-input]', { name: 'bench.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(s)) });
  await page.waitForSelector(ASK, { timeout: 20000 });
  await idle(page);
};

export async function own(h, browser, base) {
  const { ok, OUT, join } = h;
  const f = logFiles();
  const size = { viewport: { width: 1440, height: 1000 } };
  const o = await h.openPage(browser, base, size);
  await drop(h, o.page, ['D', 'S'].map((n) => asFile(n, f[n])), 2);
  const id = { D: await logId(o.page, 'D'), S: await logId(o.page, 'S') };
  await selectLog(o.page, 'D');
  await openSection(o.page, 'links');
  await choose(o.page, 'link-auxiliary', id.S);
  const s = await json(o.page);
  s.edit.own = { [id.D]: { steps: { k: 9 }, levels: { firstCode: 3 } } };
  await o.context.close();

  const q = await h.openPage(browser, base, size);
  const { page } = q;
  await drop(h, page, [asFile('E', f.E), asFile('Q', f.R)], 2);
  const E = await logId(page, 'E');
  const Q = await logId(page, 'Q');
  const here = async (p) => {
    await load(p, s);
    await p.click('[data-testid=inl-ask-here]');
    await idle(p);
    await p.waitForSelector('[data-testid=inl-ask-row]');
  };
  await here(page);
  const said = await textOf(page, 'inl-session-ask');
  ok(/its own Steps and Levels settings/.test(said) && !(await ticks(page)).length && (await json(page)).edit.own?.[E] === undefined, "K32: the question says that the chosen log takes over the missing one's own settings; before a choice nothing is", said);
  await pickChoice(page, 'inl-ask-host-0', E);
  const t0 = await ticks(page);
  ok(t0.length === 2 && t0.every((v) => v.on && !v.taken && /^E takes over D’s own settings: /.test(v.text)), 'K32: a tick for each stage, on, says what E takes over', JSON.stringify(t0));
  await page.screenshot({ path: join(OUT, 'k32-own.png'), clip: { x: 0, y: 0, width: 1000, height: 420 } });
  await page.click('[data-testid=inl-ask-link]');
  await idle(page);
  const e1 = (await json(page)).edit;
  const card = await page.evaluate((i) => document.querySelector(`[data-testid=inl-log][data-log-id="${CSS.escape(i)}"] [data-testid=inl-log-own]`)?.textContent ?? '', E);
  ok(JSON.stringify(e1.own) === JSON.stringify({ [E]: s.edit.own[id.D] }) && /own settings: Steps, Levels and codes/.test(card) && (await untilTiles(page, 'E', (t) => !!t.lsb)).ok, "K32: E has D's own settings, also with no log linked, and its card says so", `${JSON.stringify(e1.own)}; ${card}`);
  await undo(page);
  ok((await json(page)).edit.own?.[E] === undefined, 'K32: one undo takes them away');

  // One stage left out; the auxiliary log's place too.
  await here(page);
  await pickChoice(page, 'inl-ask-host-0', E);
  await page.uncheck('[data-testid=inl-ask-own-0]');
  await pickChoice(page, 'inl-ask-link-0', Q);
  await page.click('[data-testid=inl-ask-link]');
  await idle(page);
  const e2 = (await json(page)).edit;
  ok(JSON.stringify(e2.own?.[E]) === '{"levels":{"firstCode":3}}' && e2.links[E].auxiliary === Q, 'K32: a tick taken away leaves that stage on the shared settings; the link is made with it', JSON.stringify(e2.own));

  // E with settings of its own already, in the session's own edit.
  s.logs.push({ id: E, name: 'E', parts: ['E.csv:0:0'] });
  const eParts = (await json(page)).logs.find((l) => l.id === E);
  s.logs[s.logs.length - 1] = eParts;
  s.edit.own[E] = { steps: { k: 7 } };
  await here(page);
  await pickChoice(page, 'inl-ask-host-0', E);
  const t2 = await ticks(page);
  ok(t2.length === 2 && t2[0].taken && !t2[0].on && /E has its own settings for Steps/.test(t2[0].text) && t2[1].on, 'K32: where E has settings of its own they stay unless ticked, and the line says so', JSON.stringify(t2));
  await page.click('[data-testid=inl-ask-link]');
  await idle(page);
  ok(JSON.stringify((await json(page)).edit.own[E]) === '{"steps":{"k":7},"levels":{"firstCode":3}}', "K32: E keeps its own Steps and takes D's Levels");
  await here(page);
  await pickChoice(page, 'inl-ask-host-0', E);
  await page.check('[data-testid=inl-ask-own-0]');
  await page.click('[data-testid=inl-ask-link]');
  await idle(page);
  ok((await json(page)).edit.own[E].steps.k === 9, "K32: ticked, D's take their place");
  ok(q.rec.errors.length === 0, 'K32 own: no page error', q.rec.errors.join(' | '));
  await q.context.close();

  // On a phone, dark, in Norwegian.
  const m = await h.openPage(browser, base, { viewport: { width: 390, height: 844 } });
  await m.page.evaluate(() => { document.documentElement.dataset.dsTheme = 'dark'; });
  await m.page.click('[data-testid=inl-lang]');
  await m.page.waitForTimeout(500);
  await drop(h, m.page, [asFile('E', f.E), asFile('Q', f.R)], 2);
  await here(m.page);
  await pickChoice(m.page, 'inl-ask-host-0', await logId(m.page, 'E'));
  const nb = await textOf(m.page, 'inl-session-ask');
  const fit = await m.page.evaluate((a) => { const e = document.querySelector(a); return { sw: e.scrollWidth, cw: e.clientWidth, page: document.documentElement.scrollWidth, h: e.getBoundingClientRect().height }; }, ASK);
  ok(/E overtar de egne innstillingene til D/.test(nb) && !RAW.test(nb) && fit.sw <= fit.cw + 1 && fit.page <= 391 && fit.h <= 0.46 * 844, 'K32: the question fits a phone, in Norwegian', JSON.stringify(fit));
  await m.page.screenshot({ path: join(OUT, 'k32-own-phone.png') });
  await m.page.click('[data-testid=inl-ask-link]');
  await idle(m.page);
  ok(!(await m.page.locator(ASK).count()) && m.rec.errors.length === 0, 'K32: answered on a phone, no page error', m.rec.errors.join(' | '));
  await m.context.close();
}
