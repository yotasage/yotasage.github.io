// K29 (BL723) on the real page (called by ui-k29.mjs, areas memory and exports): a session of D with the reference R and the
// auxiliary log S, opened on other logs:
// - `asks`: with D and Q open, the session opens at once and a strip asks which log takes each place; nothing is linked
//   until the button is pressed, one undo entry; leaving all out; R opened later is offered as it was; phone width.
// - on E and Q (no file of the session): it says which files it needs and can be used on the open logs, then asks for D's
//   place first. In Norwegian.
// Saves k29-ask*.png (at most 1 000 px wide on a phone, 1 440 cut to the top).
import { grab, SESSION, text, untilTiles } from './ui-exports.mjs';
import { choiceOptions, openSection, pickChoice } from './ui-insp.mjs';
import { choose, idle, logId, RAW, selectLog, textOf, undo, until } from './ui-k24b.mjs';
import { asFile, drop, logFiles, valueOf } from './ui-k29-links.mjs';

const ASK = '[data-testid=inl-session-ask]';
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-ask-row]')].map((e) => ({ id: e.dataset.ask, label: e.querySelector('label').textContent, value: e.querySelector('[role=combobox]')?.dataset.value ?? '' })));
const linksIn = async (page) => JSON.parse(text(await grab(page, SESSION))).edit.links ?? {};
const openSes = async (page, ses) => {
  await page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await page.waitForSelector(ASK, { timeout: 20000 });
  await idle(page);
};
const undoTitle = (page) => page.getAttribute('[data-testid=inl-undo]', 'title');

export async function asks(h, browser, base) {
  const { ok, OUT, join } = h;
  const f = logFiles();
  const size = { viewport: { width: 1440, height: 1000 } };
  const o = await h.openPage(browser, base, size);
  await drop(h, o.page, ['D', 'R', 'S'].map((n) => asFile(n, f[n])), 3);
  const id = { D: await logId(o.page, 'D'), R: await logId(o.page, 'R'), S: await logId(o.page, 'S') };
  await selectLog(o.page, 'D');
  await openSection(o.page, 'links');
  await choose(o.page, 'link-reference', id.R);
  await choose(o.page, 'link-mode', 'difference');
  await choose(o.page, 'link-auxiliary', id.S);
  const ses = await grab(o.page, SESSION);
  await o.context.close();

  // D and another reference under another name.
  const q = await h.openPage(browser, base, size);
  const { page } = q;
  await drop(h, page, [asFile('D', f.D), asFile('Q', f.R.map((l, i) => (i ? `${l}1` : l)))], 2);
  const Q = await logId(page, 'Q');
  await openSes(page, ses);
  const r0 = await rows(page);
  ok(r0.length === 2 && r0.every((r) => r.value === '') && /^Reference of D \(was R\)$/.test(r0[0].label) && /^Auxiliary log of D \(was S\)$/.test(r0[1].label), 'BL723: each link that finds no log is asked for, left out until chosen', JSON.stringify(r0));
  const opts = (await choiceOptions(page, `inl-ask-${r0[0].id}`)).map((c) => c.text);
  ok(opts.join() === 'Leave out,Q', 'BL723: the choices are to leave it out and the other open logs', opts.join());
  const [done, title] = [await textOf(page, 'inl-export-msg'), await undoTitle(page)];
  const l0 = (await linksIn(page))[id.D];
  ok(l0?.reference === null && l0.auxiliary === null && /applied/.test(done) && /Session/.test(title), 'BL723: the rest of the session is open meanwhile, and nothing is linked', `${JSON.stringify(l0)}; ${done}; ${title}`);
  ok(await page.isDisabled('[data-testid=inl-ask-link]'), 'BL723: with nothing chosen there is nothing to link');
  await page.screenshot({ path: join(OUT, 'k29-ask.png'), clip: { x: 0, y: 0, width: 1000, height: 420 } });
  const pick = (p, k, v) => pickChoice(p, `inl-ask-${k}`, v);
  await pick(page, r0[0].id, Q);
  await page.click('[data-testid=inl-ask-link]');
  await idle(page);
  const l1 = (await linksIn(page))[id.D];
  ok(l1.reference?.log === Q && l1.reference.mode === 'difference' && l1.auxiliary === null && !(await page.locator(ASK).count()), 'BL723: the chosen log is linked as the old one was used; the one left out is not', JSON.stringify(l1));
  await undo(page);
  ok((await linksIn(page))[id.D].reference === null, 'BL723: one undo takes the links away');
  // The reference itself opened later: offered as it was.
  await openSes(page, ses);
  await drop(h, page, [asFile('R', f.R)], 3);
  const r1 = await until(page, () => rows(page), (v) => v[0]?.value === id.R);
  await page.click('[data-testid=inl-ask-link]');
  await idle(page);
  ok(!!r1 && (await linksIn(page))[id.D].reference?.log === id.R, 'BL723: a log of the session opened later is offered in its place', JSON.stringify(r1));
  // Leaving all out.
  await openSes(page, ses);
  await page.click('[data-testid=inl-ask-none]');
  ok(!(await page.locator(ASK).count()), 'BL723: the question can be left');
  ok(q.rec.errors.length === 0, 'K29 asks: no page error', q.rec.errors.join(' | '));
  await q.context.close();

  // On a phone.
  const m = await h.openPage(browser, base, { viewport: { width: 390, height: 844 } });
  await drop(h, m.page, [asFile('D', f.D), asFile('Q', f.R.map((l, i) => (i ? `${l}1` : l)))], 2);
  await openSes(m.page, ses);
  const fit = await m.page.evaluate((s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { r: b.right, h: b.height, sw: e.scrollWidth, cw: e.clientWidth, page: document.documentElement.scrollWidth }; }, ASK);
  ok(fit.r <= 391 && fit.sw <= fit.cw + 1 && fit.page <= 391 && fit.h <= 0.46 * 844, 'BL723: the question fits a phone and leaves the page visible', JSON.stringify(fit));
  await m.page.screenshot({ path: join(OUT, 'k29-ask-phone.png') });
  await pick(m.page, (await rows(m.page))[0].id, await logId(m.page, 'Q'));
  await m.page.click('[data-testid=inl-ask-link]');
  await idle(m.page);
  ok(!(await m.page.locator(ASK).count()) && m.rec.errors.length === 0, 'BL723: answered on a phone, no page error', m.rec.errors.join(' | '));
  await m.context.close();

  // No file of the session open, in Norwegian.
  const n = await h.openPage(browser, base, size);
  await n.page.click('[data-testid=inl-lang]');
  await n.page.waitForTimeout(500);
  await drop(h, n.page, [asFile('E', f.E), asFile('Q', f.R)], 2);
  // Q has R's content, so R is known by it; D and S are not there.
  await openSes(n.page, ses);
  const need = await textOf(n.page, 'inl-session-ask');
  ok(/D\.csv, S\.csv/.test(need) && !/R\.csv/.test(need) && !RAW.test(need), 'BL723: a session of other logs says which files it needs, in Norwegian', need);
  await n.page.click('[data-testid=inl-ask-here]');
  await idle(n.page);
  const h0 = await until(n.page, () => rows(n.page), (v) => v.length > 0);
  ok(h0?.length === 1 && h0[0].label === 'I stedet for D' && h0[0].value === '', "BL723: used on the open logs, it asks for the analysed log's place first", JSON.stringify(h0));
  const [E2, Q2] = [await logId(n.page, 'E'), await logId(n.page, 'Q')];
  await pickChoice(n.page, 'inl-ask-host-0', E2);
  const h1 = await rows(n.page);
  await n.page.screenshot({ path: join(OUT, 'k29-ask-hosts.png'), clip: { x: 0, y: 0, width: 1000, height: 420 } });
  ok(h1.length === 3 && h1[1].value === Q2 && h1[2].value === '' && /^Referanse for E \(var Q\)$/.test(h1[1].label), 'BL723: then for its links, the log known by its content offered as it was', JSON.stringify(h1));
  await n.page.click('[data-testid=inl-ask-link]');
  const lk = (await linksIn(n.page))[E2];
  ok(lk?.reference?.log === Q2 && lk.reference.mode === 'difference' && lk.auxiliary === null && (await untilTiles(n.page, 'E', (t) => !!t.lsb)).ok, "BL723: the session's links are on the chosen log", JSON.stringify(lk));
  ok((await valueOf(n.page, 'inl-ask-host-0')) === null && n.rec.errors.length === 0, 'K29 asks (other logs): no page error', n.rec.errors.join(' | '));
  await n.context.close();
}
