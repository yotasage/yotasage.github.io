// The EM simulation page's short lines in the installed Edge (step M2.4d; components/EmSim/whys.ts, Why.tsx, from
// docs/em-sim/theory-lines.md). Every key of whys.ts is on the page exactly once, with its text and its link, in the
// states that show it (the default microstrip with the picker, the fields and all four tools open; a pair with the
// field drive on one line; the pair as a general structure, unequal, then three traces, with the Calculators; a
// broadside pair; a coplanar line with ground; a stripline pair, whose modes are not resolved; a link with an unknown
// unit and a mask εr under 1; a plane above below the trace; the Via section's default via and pair (M3.1a); the
// owner's KiCad board and project where they are), and
// no key is left unseen. The links: one of every topic followed by mouse (the theory loads, the topic is the target, in
// view and highlighted; a second click replays the highlight), the Calculators panel's links likewise, by keyboard
// (Tab reaches a link, Enter follows it) and by touch at 390 px. No sideways scroll at 320/390/1440 in both themes;
// screenshots `emsim-why-trace-*` of the Trace section.
// Since the page's tabs (BL711): the lines are shown by the header's Teaching mode (the root's data-whys follows it;
// the bar's own switch is gone), off in Standard, which is the default, and in Quick; on a phone the mode is chosen in
// Settings. Every state below is looked at in Teaching mode, tab by tab: a line counts as on the page for a state when
// it is on a part that state opens (not under `hidden`), and a link is followed from the tab it is on, which takes the
// page to the Theory workspace and the script back to the tab.
//   tsx ui-why.mjs [screenshot folder | -] [base URL]      (part of npm run ui)

import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright-core';
import { screenFit } from '../kit/index.mjs';
import { launchEdge } from './edge.mjs';
import { finish } from './rows.mjs';
import { openTab, partTab, waitOpen } from './tabs.mjs';

import * as importedLink from '../../../lib/emsim/link.ts';
import * as importedSetup from '../../../lib/emsim/setup.ts';
import * as importedStackup from '../../../lib/emsim/stackup.ts';
import * as importedStructure from '../../../lib/emsim/structure.ts';
import * as importedVia from '../../../lib/emsim/via.ts';
import * as importedWhys from '../../../components/EmSim/whys.ts';
import * as importedTopics from '../../../components/EmSim/whyTopics.ts';

const d = (m) => m.default ?? m;
const LK = d(importedLink), SU = d(importedSetup), S = d(importedStackup), ST = d(importedStructure), VI = d(importedVia);
const { WHYS, TOPIC_TITLE } = d(importedWhys);
const { WHY_TOPIC, TOPIC_IDS } = d(importedTopics);

const shots = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null;
const base = process.argv[3] ?? 'http://localhost:3022';
const URL0 = `${base}/em-sim/main`;
const PCB = 'E:/OneDrive - NTNU/ULDAC/PCB';
const CARRIER = [`${PCB}/ARTI-CARRIER-PICO2/ARTI-CARRIER-PICO2.kicad_pcb`, `${PCB}/ARTI-CARRIER-PICO2/ARTI-CARRIER-PICO2.kicad_pro`];
const KICAD_KEYS = ['kicad-board', 'net-classes'];

// Rows the script must reach (rows.mjs); two fewer without the owner's KiCad board (said in a NOTE line).
const ROWS = 145;
let pass = 0, skipped = 0;
const fails = [];
const check = (ok, what) => { if (ok) pass++; else { fails.push(what); console.log(`FAIL ${what}`); } };
const urlOf = (s) => `${URL0}?${LK.encodeLink(s)}`;
const withTrace = (kind, w) => { const s = SU.defaultSetup(); s.trace = ST.presetStructure(kind, s.stackup, w); return s; };
const pairSetup = () => { const s = withTrace('pair-microstrip', 0.11); s.trace = { ...s.trace, s: S.val(0.2) }; return s; };

// ---- the data ----
const keys = Object.keys(WHYS);
check(keys.length === 226, `${keys.length} short lines (225 of theory-lines.md and the switch's own)`);
check(keys.every((k) => WHYS[k].text && WHYS[k].label && (WHYS[k].topic === null || TOPIC_TITLE[WHYS[k].topic])), 'every line has a label, a text and a known topic or none');
check(keys.every((k) => WHYS[k].text.split(/\s+/).length <= 22), 'every line at most about 20 words');
// What the page draws a line from (its key and topic, whyTopics.ts: whys.ts is not in the page, BL732) says what whys.ts says.
{
  const off = keys.filter((k) => WHY_TOPIC.get(k) !== (WHYS[k].topic ?? '')), extra = [...WHY_TOPIC.keys()].filter((k) => !WHYS[k]);
  const topics = Object.keys(TOPIC_TITLE);
  check(off.length === 0 && extra.length === 0 && WHY_TOPIC.size === keys.length && TOPIC_IDS.size === topics.length && topics.every((t) => TOPIC_IDS.has(t)),
    `whyTopics.ts has every line of whys.ts with its topic, and its topics (differs: ${[...off, ...extra].slice(0, 8).join(', ')}; ${WHY_TOPIC.size} of ${keys.length} lines, ${TOPIC_IDS.size} of ${topics.length} topics)`);
}
const fullText = (k) => `${WHYS[k].text}${WHYS[k].topic ? ' → theory' : ''}`;

// WebGPU on (webgpu/runner.mjs's flags): the Waves section's result lines need a run, a few seconds on the GPU.
const browser = await launchEdge(chromium, { args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
try {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const open = async (url, c = ctx) => {
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(url);
    await p.waitForSelector('[data-ready="true"]', { timeout: 30000 });
    await solved(p);
    return p;
  };
  // The trace's results are on the Trace tab, in the page (hidden) while another tab is open: attached, not visible.
  const solved = async (p) => {
    await p.waitForTimeout(40);
    await p.waitForSelector('[data-results]:not([data-stale="true"])', { state: 'attached', timeout: 60000 });
  };
  const modeButton = (p, name) => p.locator('header').getByRole('button', { name, exact: true });
  const whysOn = (p) => p.getAttribute('[data-whys]', 'data-whys');
  /** Lines a visitor can read now: laid out (not under a hidden tab, a closed box or a mode that hides them). */
  const visible = (p) => p.$$eval('[data-why]', (es) => es.filter((e) => e.checkVisibility()).length);
  const seen = new Map(); // key → the state it was first seen in
  const lines = (p) => p.$$eval('[data-why]', (es) => es.map((e) => ({ k: e.getAttribute('data-why'), t: e.textContent.replace(/\u00a0/g, ' '), href: e.querySelector('a')?.getAttribute('href') ?? null, open: !e.closest('[hidden]') })));
  /**
   * A state of the page: every line in the page (all parts) once, known, as written and linked; the wanted lines on
   * the parts named, each opened in turn by its tab (a line under `hidden` is not on the page for a visitor); a
   * part given as a function is a step inside a tab (one of the Trace tab's tools, which show one at a time).
   */
  const state = async (p, what, want = [], parts = []) => {
    const here = new Set();
    for (const part of parts) {
      if (typeof part === 'function') await part(p); else await openTab(p, part);
      for (const g of await lines(p)) if (g.open) here.add(g.k);
    }
    const got = await lines(p);
    if (!parts.length) for (const g of got) if (g.open) here.add(g.k);
    const n = new Map();
    for (const g of got) n.set(g.k, (n.get(g.k) ?? 0) + 1);
    const twice = [...n].filter(([, c]) => c > 1).map(([k]) => k);
    check(twice.length === 0, `${what}: no line twice (${twice.join(', ')})`);
    const unknown = got.filter((g) => !WHYS[g.k]).map((g) => g.k);
    check(unknown.length === 0, `${what}: no unknown key (${unknown.join(', ')})`);
    const wrong = got.filter((g) => WHYS[g.k] && !(g.t === fullText(g.k) || g.t === `${WHYS[g.k].label}: ${fullText(g.k)}`)).map((g) => `${g.k}: "${g.t}"`);
    check(wrong.length === 0, `${what}: every line says what was written (${wrong.slice(0, 3).join('; ')})`);
    const badLink = got.filter((g) => WHYS[g.k] && g.href !== (WHYS[g.k].topic ? `#${WHYS[g.k].topic}` : null)).map((g) => g.k);
    check(badLink.length === 0, `${what}: every link points at its topic, lines without a topic have none (${badLink.join(', ')})`);
    const missing = want.filter((k) => !here.has(k));
    check(missing.length === 0, `${what}: ${want.length} expected lines on the open part${parts.length > 1 ? 's' : ''} (missing ${missing.map((k) => (n.has(k) ? `${k} (under a hidden part)` : k)).join(', ')})`);
    for (const k of here) if (!seen.has(k)) seen.set(k, what);
    console.log(`  ${what}: ${got.length} lines in the page, ${here.size} on the open part${parts.length > 1 ? 's' : ''}`);
  };
  const tool = async (p, k) => {
    await p.click(`[data-tool-tab="${k}"]`);
    await p.waitForSelector(`[data-tool="${k}"]`, { timeout: 30000 });
  };
  const fieldsOn = async (p) => { await p.check('[data-field-on]'); await p.waitForSelector('[data-field-qty]'); };

  // ---- the mode: Standard, the default, shows no line; Teaching shows them and is remembered; Quick hides them ----
  const page = await open(URL0);
  check(await visible(page) === 0 && await whysOn(page) === 'off' && await modeButton(page, 'Standard').getAttribute('aria-pressed') === 'true',
    `in Standard mode, the default, no line is shown (${await visible(page)} shown, data-whys ${await whysOn(page)})`);
  await modeButton(page, 'Teaching').click();
  await page.waitForSelector('[data-whys="on"]', { timeout: 5000 }).catch(() => {});
  const shownTeaching = await visible(page);
  check(shownTeaching > 25 && await whysOn(page) === 'on', `Teaching mode shows the lines of the open tab (${shownTeaching} shown)`);
  await page.reload();
  await page.waitForSelector('[data-ready="true"]', { timeout: 30000 });
  await page.waitForSelector('[data-whys="on"]', { timeout: 5000 }).catch(() => {});
  check(await visible(page) === shownTeaching && await modeButton(page, 'Teaching').getAttribute('aria-pressed') === 'true', `Teaching and its lines are remembered over a reload (${await visible(page)} shown)`);
  await modeButton(page, 'Quick').click();
  await page.waitForSelector('[data-whys="off"]', { timeout: 5000 }).catch(() => {});
  check(await visible(page) === 0, `Quick mode hides every line (${await visible(page)} shown)`);
  await modeButton(page, 'Standard').click();
  await page.reload();
  await page.waitForSelector('[data-ready="true"]', { timeout: 30000 });
  await solved(page);
  check(await visible(page) === 0 && await whysOn(page) === 'off', `back in Standard no line is shown, also after a reload (${await visible(page)} shown)`);
  await modeButton(page, 'Teaching').click(); // stays for every page of this context
  await page.waitForSelector('[data-whys="on"]', { timeout: 5000 });

  // ---- 1: the default microstrip, picker, fields and every tool open ----
  await openTab(page, 'stackup');
  await page.click('[data-jlc-open]');
  await page.waitForSelector('[data-jlc-picker][data-loaded="true"]', { timeout: 30000 });
  await openTab(page, 'trace');
  await fieldsOn(page);
  await page.click('[data-eq-open="z0"]');
  await page.waitForSelector('[data-eq-panel="z0-lc"] [data-eq-derive]', { timeout: 30000 });
  await state(page, 'default microstrip', ['eq-open', 'eq-derive', 'status', 'home', 'nav', 'undo', 'whys', 'theme', 'units', 'digits', 'copy-link', 'preset', 'jlc-open', 'kicad',
    'summary', 'stackup-drawing', 'stackup-widen', 'diel-t', 'er', 'tand', 'er-freq', 'cu-t', 'calc-t', 'etch', 'mask-laminate', 'mask-copper',
    'mask-between', 'mask-er', 'tol', 'src', 'sources', 'jlc-filter', 'jlc-withdrawn', 'jlc-row', 'structure', 'to-general', 'class-structure',
    'trace-view', 'handles', 'trace-reset', 'trace-widen', 'layer', 'plane', 'width', 'masked', 'field-on', 'field-qty', 'field-scale-kind',
    'probe-keys', 'field-scale', 'probe', 'z0', 'eeff', 'delay', 'err', 'solve-status', 'quick', 'matrices', 'tools', 'target-key',
    'target-vary', 'target-input', 'target-result', 'target-use', 'sweep-input', 'sweep-range', 'sweep-outs', 'plot', 'plot-cursor',
    'sweep-table', 'cancel', 'tol-note', 'tol-corners', 'mc', 'mc-stats', 'rank', 'calc-field', 'calc-jlc', 'calc-stated', 'calc-use',
    'calc-parts', 'calc-reduced', 'cf', 'calc-kj', 'calc-neglect'], ['stackup', 'trace', ...['target', 'sweep', 'tolerance', 'calc'].map((k) => (p) => tool(p, k))]);

  // ---- 2: the pair, one line driven; then as general, unequal, then three traces, with the Calculators ----
  const pp = await open(urlOf(pairSetup()));
  await openTab(pp, 'trace');
  await fieldsOn(pp);
  await pp.selectOption('[data-field-drive]', 'line');
  await pp.waitForSelector('[data-field-line]');
  await state(pp, 'pair', ['gap', 'zdiff', 'zcm', 'zodd', 'zeven', 'modes', 'zdiff-b', 'ztdr', 'kb', 'kf', 'zc-kk', 'field-drive', 'field-line'], ['trace']);
  await pp.click('[data-trace-to-general]');
  await pp.waitForSelector('[data-gen-editor]');
  const w2 = pp.locator('[data-field="gen.sig.1.w"] input').first();
  await w2.fill('0.15');
  await w2.press('Enter');
  await pp.waitForSelector('[data-q="zdc"]', { timeout: 60000 });
  await solved(pp);
  await state(pp, 'unequal pair as general', ['gen-layer', 'gen-add', 'gen-remove', 'gen-position', 'width', 'gen-edges', 'zdc'], ['trace']);
  await pp.click('[data-gen-add="signal"]');
  await pp.waitForSelector('[data-results][data-n="3"]', { timeout: 60000 });
  await solved(pp);
  await tool(pp, 'calc');
  await state(pp, 'three traces', ['lines-each', 'modes', 'calc-none'], ['trace']);
  await pp.close();

  // ---- 3: broadside, coplanar with ground, stripline pair, issues ----
  const one = async (s, what, want, suffix = '') => { const p = await open(urlOf(s) + suffix); await state(p, what, want, ['stackup', 'trace']); await p.close(); };
  await one(withTrace('broadside'), 'broadside pair', ['layer2', 'offset']);
  await one(withTrace('cpwg'), 'coplanar with ground', ['ground-gap', 'ground-width']);
  await one(withTrace('pair-stripline'), 'stripline pair', ['flags']);
  const bad = SU.defaultSetup();
  const mask = bad.stackup.layers.find((l) => l.kind === 'mask');
  mask.er = { ...mask.er, v: 0.5 };
  await one(bad, 'unknown unit, mask εr 0.5', ['link-issues', 'stackup-issues'], '&u=furlong');
  const above = SU.defaultSetup();
  above.trace = { ...above.trace, above: above.trace.below };
  await one(above, 'plane above below the trace', ['structure-issues']);
  // ---- 4: the Via section (M3.1a): the default via with its issues, then the pair ----
  const vp = await open(`${URL0}#via`);
  await waitOpen(vp, 'via');
  await vp.waitForSelector('[data-via-results][data-state="done"]:not([data-stale="true"])', { timeout: 60000 });
  await state(vp, 'default via', ['via-kind', 'via-preset', 'via-use-trace', 'via-barrel', 'via-signal', 'via-drill', 'via-plating', 'via-layer-table',
    'via-pad', 'via-plane', 'via-antipad', 'via-shape', 'via-antipad-all', 'via-returns', 'via-return-add', 'via-return-remove', 'via-return-planes',
    'via-backdrill', 'via-feeds', 'via-side', 'via-top', 'via-handles', 'via-reset', 'via-add-tap', 'via-remove-sel', 'via-issues', 'via-solve', 'via-barrel-z', 'via-section-z', 'via-delay', 'via-lc',
    'via-segments', 'via-crossings', 'via-stubs', 'via-feed-z', 'via-valid', 'via-flags', 'via-assumptions', 'via-next',
    'eq-via-open', 'via-tdr', 'via-tr', 'via-port', 'via-tdt', 'via-s', 'via-s-ports', 'via-cursor', 'via-fields', 'via-target', 'via-target-vary', 'via-target-use', 'via-3d'], ['via']);
  await vp.click('[data-via-preset="pair"]');
  await vp.waitForSelector('[data-via-results][data-n="2"]:not([data-stale="true"])', { timeout: 60000 });
  await vp.waitForSelector('[data-via-plots][data-stale="false"] [data-via-s-mode]', { timeout: 60000 });
  await state(vp, 'via pair', ['via-pitch', 'via-tdr-mode', 'via-s-mode'], ['via']);
  await vp.check('[data-viafield-on]');
  await vp.waitForSelector('[data-viafield-qty]');
  await state(vp, 'via fields', ['via-field-qty', 'via-field-drive', 'via-field-scale', 'via-field-probe-keys', 'via-field-probe', 'via-field-side'], ['via']);
  // M5.1: the 3D view's controls (they show without WebGL too).
  await vp.click('[data-via3d-open]');
  await vp.waitForSelector('[data-via3d] [data-via3d-png]', { timeout: 30000 });
  await state(vp, 'via 3D view', ['via-3d-reset', 'via-3d-cut', 'via-3d-laminate', 'via-3d-png', 'via-3d-fields'], ['via']);
  await vp.close();
  // ---- 4b: the Waves section (M7.1a): before a run, the trace's length, then the default via's run ----
  const wp = await open(`${URL0}#waves`);
  await waitOpen(wp, 'waves');
  await wp.waitForSelector('[data-waves-estimate="ready"]', { timeout: 60000 });
  await state(wp, 'waves', ['waves-kind', 'waves-tr', 'waves-backend', 'waves-estimate', 'waves-run', 'waves-progress', 'waves-checked'], ['waves']);
  await wp.click('[data-waves-kind-set="trace"]');
  await wp.waitForSelector('[data-field="waves.length"]', { timeout: 30000 });
  await state(wp, 'waves trace', ['waves-length'], ['waves']);
  await wp.click('[data-waves-kind-set="via"]');
  await wp.waitForSelector('[data-field="waves.length"]', { state: 'detached', timeout: 30000 });
  await wp.waitForSelector('[data-waves-estimate="ready"]', { timeout: 60000 });
  await wp.close();
  // the run on the LVDS via pair (C45 with the fixture's feeds): the player's drive choice is there (M7.2a)
  const pairVia = SU.defaultSetup();
  const pre = VI.presetVia('pair', pairVia.stackup);
  pairVia.via = { ...pre, feeds: [{ ...pre.feeds[0], angle: 180 }, { ...pre.feeds[1], angle: 0 }] };
  const wq = await open(`${urlOf(pairVia)}#waves`);
  await waitOpen(wq, 'waves');
  await wq.waitForSelector('[data-waves-estimate="ready"]', { timeout: 60000 });
  await wq.click('[data-waves-run]');
  await wq.waitForSelector('[data-waves-results][data-stale="false"]', { timeout: 900000 });
  await state(wq, 'waves result', ['waves-plots', 'waves-notes', 'waves-player', 'waves-view', 'waves-comp', 'waves-mode', 'waves-play', 'waves-time', 'waves-speed', 'waves-loop', 'waves-scale', 'waves-3d'], ['waves']);
  // the player's 3D view (M7.2b)
  await wq.click('[data-waves3d-open]');
  await wq.waitForSelector('[data-waves3d][data-waves3d-ready="true"]', { timeout: 30000 });
  await state(wq, 'waves 3D view', ['waves-3d', 'waves-3d-planes', 'waves-3d-reset', 'waves-3d-cut', 'waves-3d-laminate'], ['waves']);
  await wq.close();
  // ---- 5: the Export section (M8.1b) ----
  const ep = await open(`${URL0}#export`);
  await waitOpen(ep, 'export');
  await ep.waitForSelector('[data-export-ready] [data-export-preview]', { timeout: 30000 });
  await state(ep, 'export', ['export-figure', 'export-size', 'export-colour', 'export-format', 'export-scale', 'export-name', 'export-copy', 'export-save', 'export-preview', 'data-set', 'data-format', 'data-numbers', 'data-copy', 'data-save', 'project-save', 'project-open', 'project-link'], ['export']);
  await ep.close();
  let kicadSeen = false;
  if (CARRIER.every(existsSync)) {
    const p = await open(URL0);
    await p.locator('[data-kicad-input]').setInputFiles(CARRIER);
    await p.waitForSelector('[data-stackup-summary][data-source="kicad"]', { timeout: 30000 });
    await p.waitForSelector('[data-kicad-project]', { timeout: 30000 });
    await state(p, 'KiCad board and project', KICAD_KEYS, ['stackup', 'trace']);
    await p.close();
    kicadSeen = true;
  } else { skipped += 5; console.log(`NOTE ${CARRIER[0]} not found: the KiCad lines are not checked (5 rows skipped)`); }
  const unseen = keys.filter((k) => !seen.has(k) && (kicadSeen || !KICAD_KEYS.includes(k)));
  check(unseen.length === 0, `every line of whys.ts seen on the page (${seen.size} of ${keys.length}; unseen ${unseen.join(', ')})`);

  // ---- the links: one of every topic by mouse ----
  const reached = async (p, topic, what) => {
    let r = null;
    for (let i = 0; i < 120; i++) {
      r = await p.evaluate((id) => {
        const el = document.getElementById(id);
        if (!el) return null;
        const top = el.getBoundingClientRect().top;
        return { top, shown: el.checkVisibility(), target: el.matches(':target'), anim: el.getAnimations().length, hash: location.hash };
      }, topic);
      if (r && r.shown && r.target && r.top >= -2 && r.top < 220) break;
      await p.waitForTimeout(125);
    }
    check(!!r && r.shown && r.hash === `#${topic}` && r.target && r.top >= -2 && r.top < 220 && r.anim > 0, `${what} reaches #${topic}: in view and highlighted (${JSON.stringify(r)})`);
  };
  // The links a visitor can press on the Stackup and the Trace tab (page 1, in Teaching mode): one per topic, with its tab.
  const byTopic = new Map(); // href → [key, part]
  for (const part of ['stackup', 'trace']) {
    await openTab(page, part);
    const shownLinks = await page.$$eval('[data-why-link]', (as) => as.filter((a) => a.checkVisibility()).map((a) => ({ k: a.getAttribute('data-why-link'), href: a.getAttribute('href') })));
    for (const l of shownLinks) if (!byTopic.has(l.href)) byTopic.set(l.href, [l.k, part]);
  }
  check(byTopic.size >= 10, `${byTopic.size} topics among the shown lines' links`);
  let first = true;
  for (const [href, [k, part]] of byTopic) {
    await openTab(page, part);
    await page.locator(`[data-why-link="${k}"]`).click();
    if (first) { await waitOpen(page, 'theory'); first = false; }
    await reached(page, href.slice(1), `the line ${k}'s link`);
  }
  check(await page.evaluate((ids) => ids.every((id) => !!document.getElementById(id)), Object.keys(TOPIC_TITLE)), 'every topic a line can link to exists in the theory');
  // a second click of the same link replays the highlight (the link is back on its tab; the address still names the topic)
  const [lastHref, [lastK, lastPart]] = [...byTopic].pop();
  await page.evaluate((id) => { const el = document.getElementById(id); el.getAnimations().forEach((a) => a.finish()); }, lastHref.slice(1));
  const restAnim = await page.evaluate((id) => document.getElementById(id).getAnimations().length, lastHref.slice(1));
  await openTab(page, lastPart);
  await page.locator(`[data-why-link="${lastK}"]`).click();
  const replayed = await page.waitForFunction((id) => { const el = document.getElementById(id); return !el.closest('[hidden]') && el.getAnimations().length > 0; }, lastHref.slice(1), { timeout: 5000 }).then(() => true, () => false);
  check(restAnim === 0 && replayed, `a second click of ${lastK}'s link opens the theory again and replays the highlight (at rest ${restAnim} animations)`);

  // ---- the Calculators panel's links (on the pair: the Kirschning–Jansen note and the copper sentence too) ----
  const cp = await open(urlOf(pairSetup()));
  await openTab(cp, 'trace');
  await tool(cp, 'calc');
  await cp.waitForSelector('[data-calc-kj]', { timeout: 60000 });
  const calcLinks = await cp.$$eval('[data-calc-link]', (as) => [...new Set(as.map((a) => a.getAttribute('data-calc-link')))]);
  const wantCalc = ['solder-mask', 'trapezoid', 'field-solver', 'copper-thickness', 'closed-forms'];
  check(wantCalc.every((t) => calcLinks.includes(t)), `the Calculators panel links to ${wantCalc.join(', ')} (${calcLinks.join(', ')})`);
  check(await cp.locator('[data-calc-kj] [data-calc-link="copper-thickness"]').count() === 1 && await cp.locator('[data-calc-reduced] [data-calc-link="field-solver"]').count() === 1
    && await cp.locator('[data-cf-range] [data-calc-link="closed-forms"]').count() >= 1, 'the links sit in the Kirschning–Jansen note, the reduction paragraph and the ranges');
  check(calcLinks.length >= wantCalc.length, `${calcLinks.length} Calculators links to follow`);
  for (const t of calcLinks) {
    await openTab(cp, 'trace');
    await cp.locator(`[data-calc-link="${t}"]`).first().click();
    await reached(cp, t, `the Calculators link`);
  }
  await cp.close();

  // ---- keyboard: Tab reaches a line's link, Enter follows it ----
  const kp = await open(URL0);
  await kp.focus('[data-copy-link]');
  let k = null;
  for (let i = 0; i < 40 && !k; i++) {
    await kp.keyboard.press('Tab');
    k = await kp.evaluate(() => document.activeElement?.getAttribute('data-why-link') ?? null);
  }
  check(!!k, `Tab from Copy link reaches a line's link (${k})`);
  if (k) {
    await kp.keyboard.press('Enter');
    await reached(kp, WHYS[k].topic, `Enter on ${k}'s link`);
  } else check(false, 'Enter on a line\'s link (no link was reached by Tab)');
  await kp.close();

  // ---- Norwegian: every line of every tab in Norwegian (BL732: the Via, Waves and Export tabs' lines come with their
  // parts; a line whose words were not loaded would fall back to the English of whys.ts) ----
  const nctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const np = await open(URL0, nctx);
  await modeButton(np, 'Teaching').click();
  await np.locator('header button[aria-label^="Bytt til norsk"]').click();
  await np.waitForFunction(() => document.documentElement.lang === 'nb', null, { timeout: 5000 }).catch(() => {});
  const english = [];
  let nbLines = 0;
  for (const part of ['stackup', 'trace', 'via', 'waves', 'export']) {
    await openTab(np, part);
    if (part === 'via') await np.waitForSelector('[data-via-results][data-state="done"]:not([data-stale="true"])', { timeout: 60000 });
    if (part === 'waves') await np.waitForSelector('[data-waves-estimate="ready"]', { timeout: 60000 });
    for (const g of await lines(np)) {
      if (!g.open || !WHYS[g.k]) continue;
      nbLines++;
      if (g.t === fullText(g.k) || g.t === `${WHYS[g.k].label}: ${fullText(g.k)}`) english.push(`${g.k} [${part}]`);
    }
  }
  check(await np.evaluate(() => document.documentElement.lang) === 'nb' && nbLines > 150 && english.length === 0, `in Norwegian every line of the Stackup, Trace, Via, Waves and Export tabs is in Norwegian (${nbLines} lines; still English: ${english.slice(0, 8).join(', ')})`);
  await nctx.close();

  // ---- touch at 390 px: the mode is in Settings there (the header has no room for it) ----
  const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' });
  const tp = await open(URL0, tctx);
  check(!(await modeButton(tp, 'Teaching').isVisible()) && await visible(tp) === 0, 'at 390 px the header has no mode buttons and no line is shown at first');
  await tp.locator('[data-settings-trigger]').tap();
  const teachCard = tp.locator('dialog[open]').getByRole('group', { name: 'Experience mode' }).getByRole('button', { name: /^Teaching/ });
  await teachCard.scrollIntoViewIfNeeded();
  await teachCard.tap();
  await tp.keyboard.press('Escape');
  await tp.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 5000 });
  check(await whysOn(tp) === 'on' && await visible(tp) > 25, `Teaching chosen in Settings by touch shows the lines (${await visible(tp)} shown)`);
  await partTab(tp, 'trace').tap();
  await waitOpen(tp, 'trace');
  await tp.locator('[data-why-link="width"]').scrollIntoViewIfNeeded();
  await tp.locator('[data-why-link="width"]').tap();
  await reached(tp, 'trapezoid', 'a tap on the width line\'s link');
  await tctx.close();

  // ---- widths, themes, screenshots of the Trace section ----
  const shrink = async (buf) => {
    const p = await ctx.newPage();
    const b64 = await p.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const w = Math.min(1000, img.width), h = Math.round((img.height * w) / img.width);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/png').split(',')[1];
    }, `data:image/png;base64,${buf.toString('base64')}`);
    await p.close();
    return Buffer.from(b64, 'base64');
  };
  const sp = await open(URL0);
  await sp.click('[data-jlc-open]');
  await sp.waitForSelector('[data-jlc-picker][data-loaded="true"]', { timeout: 30000 });
  await openTab(sp, 'trace');
  await fieldsOn(sp);
  for (const t of ['target', 'tolerance', 'calc']) await tool(sp, t);
  let hid = false;
  for (const scheme of ['light', 'dark']) {
    await sp.emulateMedia({ colorScheme: scheme });
    for (const width of [320, 390, 1440]) {
      await sp.setViewportSize({ width, height: 900 });
      await sp.waitForFunction((w) => window.innerWidth === w, width, { timeout: 5000 });
      // Both tabs with lines and everything open: the kit's measure (the page must not move sideways, nothing cut off).
      for (const part of ['stackup', 'trace']) {
        await openTab(sp, part);
        const fit = await screenFit(sp, { screen: width });
        check(fit.fits && await visible(sp) > 25, `the ${part} tab fits ${width} px, ${scheme}, lines shown (${fit.problems ?? ''})`);
      }
      if (shots && width !== 320) {
        if (!hid) { hid = true; await sp.addStyleTag({ content: 'header { visibility: hidden !important; }' }); } // the sticky header would lie over the picture
        await sp.click(`[data-tool-tab="calc"]`); // closes the tool: the Trace section without the panel
        const el = sp.locator('#trace');
        await el.scrollIntoViewIfNeeded();
        await sp.waitForTimeout(400);
        writeFileSync(join(shots, `emsim-why-trace-${width}-${scheme}.png`), await shrink(await el.screenshot()));
        await sp.click(`[data-tool-tab="calc"]`);
      }
    }
  }
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
} finally {
  await browser.close();
}
finish('ui-why', { pass, fails, skipped, declared: ROWS, note: shots ? `; screenshots in ${shots}` : '' });
