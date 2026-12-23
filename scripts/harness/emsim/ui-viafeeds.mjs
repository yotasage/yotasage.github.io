// The Via section's feeds over return vias in the installed Edge (BL142): the pair preset (its button, from the default
// via) has its feeds at 180° on L1 and 0° on L6 and no warning, in the section's list and before a full-wave run; the
// L1 feeds turned to 270° (typed) run over return vias 3 and 6, which the section says in the engine's words (the
// English of `em.via.feedOverReturn`) and, in a context of its own, in Norwegian; the via model's numbers do not move
// with a feed's direction (the page's values before and after, and the engine's in Node on the setup the link holds);
// undo takes the warning away; the single preset turned over return via 1 is warned of too; the example "The LVDS
// pair's via" opens the preset's via from its link, with the numbers its text quotes and no warning; no page errors.
// Screenshots `emsim-viafeeds-{preset,turned}-1440-light` (the section with the drawings).
//   tsx ui-viafeeds.mjs [screenshot folder | -] [base URL]      (part of npm run ui)

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright-core';
import { EDGE_ARGS } from './edge.mjs';

import * as importedLink from '../../../lib/emsim/link.ts';
import * as importedVia from '../../../lib/emsim/via.ts';
import * as importedModel from '../../../lib/emsim/viamodel.ts';
import * as importedExamples from '../../../lib/emsim/examples.ts';

const d = (m) => m.default ?? m;
const LK = d(importedLink), V = d(importedVia), VM = d(importedModel), EX = d(importedExamples);

const shots = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null;
const base = process.argv[3] ?? 'http://localhost:3022';
const URL0 = `${base}/em-sim/main`;

let pass = 0;
const fails = [];
const check = (ok, what) => { if (ok) { pass++; console.log(`ok   ${what}`); } else { fails.push(what); console.log(`FAIL ${what}`); } };
const urlOf = (s, hash = '#via') => `${URL0}?${LK.encodeLink(s)}${hash}`;
const widthOf = (s) => (s.trace.kind === 'general' ? s.trace.signals?.[0]?.w?.v ?? 0.15 : s.trace.w?.v ?? 0.15);

const browser = await chromium.launch({ channel: 'msedge', args: EDGE_ARGS });
try {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const settled = async (p) => {
    await p.waitForTimeout(40);
    await p.waitForSelector('[data-via-results]:not([data-stale="true"])', { timeout: 60000, state: 'attached' });
  };
  const open = async (url, c = ctx) => {
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(url);
    await p.waitForSelector('[data-ready="true"]', { timeout: 30000 });
    await p.waitForSelector('[data-via-results]', { timeout: 30000, state: 'attached' });
    await settled(p);
    return p;
  };
  const linked = async (p) => { await p.waitForTimeout(150); return LK.decodeLink(new URL(p.url()).search.slice(1)).setup; };
  const overs = (p) => p.locator('[data-via-issues] [data-issue="feed-over-return"]');
  const q = async (p, name) => Number(await p.locator(`[data-via-results] [data-via-q="${name}"]`).getAttribute('data-v'));
  const type = async (p, name, text) => { const f = p.locator(`[data-field="${name}"] input`).first(); await f.fill(text); await f.press('Enter'); await settled(p); };
  const shot = async (p, name) => { if (!shots) return; mkdirSync(shots, { recursive: true }); await p.locator('#via').screenshot({ path: join(shots, `emsim-viafeeds-${name}-1440-light.png`) }).catch(() => p.screenshot({ path: join(shots, `emsim-viafeeds-${name}-1440-light.png`) })); };

  // ---- the pair preset from the default via ----
  const page = await open(`${URL0}#via`);
  await page.click('[data-via-preset="pair"]'); await settled(page);
  const pre = await linked(page);
  check(V.sameVia(pre.via, V.presetVia('pair', pre.stackup)), 'the pair preset\'s button gives presetVia(\'pair\')');
  check(pre.via.feeds.map((f) => `${f.layer}:${f.angle}`).join() === 'L1:180,L6:0', `the pair preset's feeds leave at 180° on L1 and 0° on L6 (${pre.via.feeds.map((f) => `${f.layer}:${f.angle}`)})`);
  check(await overs(page).count() === 0 && V.feedsOverReturns(pre.via, widthOf(pre)).length === 0, 'the pair preset: no feed over a return via, on the page and in the engine');
  check(await page.locator('[data-via-top] [data-via-return]').count() === 6, 'top view: six return vias');
  const numbers = async (p) => ({ barrel: await q(p, 'barrel-zdiff'), zdiff: await q(p, 'section-zdiff'), zcm: await q(p, 'section-zcm'), delay: await q(p, 'delay'), l: await q(p, 'L'), c: await q(p, 'C') });
  const before = await numbers(page);
  await shot(page, 'preset');

  // ---- the L1 feeds turned to 270°: over return vias 3 and 6 ----
  await type(page, 'via.feed.1.angle', '270');
  const ov = await overs(page).allInnerTexts();
  check(ov.length === 2 && ov[0].endsWith(V.feedOverReturnText('entry A', 3)) && ov[1].endsWith(V.feedOverReturnText('entry B', 6)), `the L1 feeds turned to 270° run over return vias 3 and 6, and the section says so in the engine's words (${JSON.stringify(ov)})`);
  check((await overs(page).locator('[data-level]').first().getAttribute('data-level')) === 'warn', 'it is a warning, and the via is still solved');
  const turned = await linked(page);
  const eng = V.viaIssues(turned.stackup, turned.via, widthOf(turned)).filter((i) => i.code === 'feed-over-return');
  check(turned.via.feeds[0].angle === 270 && eng.length === 2 && ov.every((x, i) => x.endsWith(eng[i].message)), 'the engine warns of the same two on the setup the link holds');
  const after = await numbers(page);
  check(Object.keys(before).every((k) => Number.isFinite(before[k]) && before[k] === after[k]), `the via model's numbers do not move with the feed's direction (${JSON.stringify(before)} / ${JSON.stringify(after)})`);
  const r = VM.viaModel(turned.stackup, turned.via, turned.trace, { tr: 35e-12, z0: 50, nf: 401 });
  check(r.ok && Math.abs(after.zdiff - r.lumped.zdiff) <= 1e-9 * r.lumped.zdiff && Math.abs(after.zcm - r.lumped.zcm) <= 1e-9 * r.lumped.zcm, `the section's Zdiff ${after.zdiff.toFixed(4)} Ω and Zcm ${after.zcm.toFixed(4)} Ω equal the engine's (${r.lumped?.zdiff.toFixed(4)}, ${r.lumped?.zcm.toFixed(4)})`);
  await shot(page, 'turned');

  // ---- the same in Norwegian ----
  const nctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await nctx.addInitScript(() => { try { localStorage.setItem('site.lang', 'nb'); } catch { /* no storage */ } });
  const np = await open(urlOf(turned), nctx);
  await np.waitForFunction(() => /returvia 3/.test(document.querySelector('[data-via-issues] [data-issue="feed-over-return"]')?.textContent ?? ''), null, { timeout: 30000 }).catch(() => {});
  const nb = await overs(np).allInnerTexts();
  check(nb.length === 2 && /Tilførselen ved inngang A går over returvia 3, som kobler den til planene/.test(nb[0]) && /inngang B går over returvia 6/.test(nb[1]), `the same in Norwegian (${JSON.stringify(nb)})`);
  await nctx.close();

  // ---- undo; the single preset turned over return via 1 ----
  await page.click('[data-undo]'); await settled(page);
  check(await overs(page).count() === 0 && (await linked(page)).via.feeds[0].angle === 180, 'undo turns the feed back: no warning');
  await page.click('[data-via-preset="single"]'); await settled(page);
  check(await overs(page).count() === 0, 'the single preset: no feed over a return via');
  await type(page, 'via.feed.1.angle', '90');
  const one = await overs(page).allInnerTexts();
  check(one.length === 1 && one[0].endsWith(V.feedOverReturnText('entry', 1)), `the single via's L1 feed turned to 90° runs over return via 1 (${JSON.stringify(one)})`);
  await type(page, 'via.feed.1.length', '0.3');
  check(await overs(page).count() === 0, 'made 0.3 mm long it ends before the return via: no warning');

  // ---- the example's link: the preset's via with the 0.11/0.2 pair's feeds, the numbers its text quotes ----
  const ex = EX.EXAMPLES.find((e) => e.id === 'ex-via-pair');
  const ep = await open(`${base}${ex.links.find((l) => l.name === 'via').link}#via`);
  const es = await linked(ep);
  check(V.sameVia(es.via, V.presetVia('pair', es.stackup)) && es.trace.kind === 'pair-microstrip', 'the example "The LVDS pair\'s via" opens the pair preset with the pair as its feeds');
  const [ez, ec, ed] = [await q(ep, 'section-zdiff'), await q(ep, 'section-zcm'), await q(ep, 'delay')];
  check(ez.toFixed(2) === '89.08' && ec.toFixed(2) === '48.09' && ed.toFixed(2) === '13.43', `the example's section: ${ez.toFixed(2)} Ω differential, ${ec.toFixed(2)} Ω common, ${ed.toFixed(2)} ps (its text: 89.08, 48.09, 13.43)`);
  check(await overs(ep).count() === 0, 'the example\'s via: no feed over a return via');
  await ep.close();

  check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`);
} finally {
  await browser.close();
}
console.log(fails.length ? `\nFAILED ${fails.length} of ${pass + fails.length}:\n${fails.map((x) => `  ${x}`).join('\n')}` : `\nui-viafeeds: all ${pass} checks passed`);
process.exitCode = fails.length ? 1 : 0;
