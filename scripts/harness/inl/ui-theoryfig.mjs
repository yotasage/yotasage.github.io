// Area `theoryfig` of npm run ui (step T2 of docs/inl-dnl/milestones-6.md, D67, D68, D70–D72; notes-T0.md §5): the
// theory's figures. At 1440×900 and 390×844, in EN and NB: every figure of DRAWN_FIGS there once, numbered 1…n in
// reading order, with a caption "Figure n. …" / "Figur n. …" and every panel an SVG `role=img` whose name is its text
// alternative, captions, names and every label's text and numbers (`data-v`) equal to the reference the engine writes
// in Node (check-theoryfig.mjs `writeFigRef`, out/theoryfig/ref.json, rewritten when lib/inl/theory or the words are
// newer); no SVG text under 10 px; no figure wider than the column and no sideways scroll at 390; every "Figure n"
// link names a figure of that number and moves the view to it with the focus on it, also from a folded topic; `sum`'s
// slider by keyboard (Home, End, steps up to −1.35 LSB: "not monotonic at code 4", and back) with its readouts and
// `aria-valuetext` against the reference. At 1440 in Light, Dark and High Contrast (switched by the title bar without a
// reload): every SVG text ≥ 4.5:1 and every data mark ≥ 3:1 against the panel, the readouts ≥ 4.5:1, and the data
// colours differ from theme to theme. The part `theory`'s gzip size from the chunks the Theory tab's opening fetches
// (D72: T2's baseline, later steps at most 35 kB more). No console error, no request outside the site.
// T3: `ramp`'s samples slider by keyboard over every position (Home, each step, End) with its readouts, name and
// `aria-valuetext` against the reference, every move timed in the page (under 150 ms, or the wait shown, which a
// 20× slower CPU forces once); no two SVG texts of a panel overlapping; the first render of all figures drawn so far
// (User Timing `inl-fig:<id>`, components/Inl/theoryFig/Kit.tsx `TimedFig`) under 30 ms, printed.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { DRAWN_FIGS, FIG_REF_FILE } from './check-theoryfig.mjs';
import { COLOUR_JS } from './ui-a11y.mjs';
import { openTheory } from './ui-theory.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..', '..');
/** D72: the part `theory`'s gzip size measured in T2 (kB); later steps may add at most 35 kB. */
export const THEORY_PART_BASE_KB = 103.8;
const THEORY_PART_ROOM_KB = 35;

/** The reference, rewritten when the engine's figure files or the words are newer. */
function reference() {
  const srcs = [...readdirSync(join(ROOT, 'lib', 'inl', 'theory')).map((f) => join(ROOT, 'lib', 'inl', 'theory', f)), join(ROOT, 'lib', 'ui', 'i18n', 'inlTheoryFig.ts')];
  const newest = Math.max(...srcs.map((f) => statSync(f).mtimeMs));
  if (!existsSync(FIG_REF_FILE) || statSync(FIG_REF_FILE).mtimeMs < newest) {
    const r = spawnSync(process.execPath, [join(here, 'check-theoryfig.mjs'), '--ref'], { cwd: here, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`check-theoryfig.mjs --ref failed: ${r.stderr || r.stdout}`);
  }
  return JSON.parse(readFileSync(FIG_REF_FILE, 'utf8'));
}

/** What the page draws: per figure its number, caption, panels' names, labels, and the sizes and places. */
const drawn = () => {
  const col = document.querySelector('[data-testid=inl-theory-column]')?.getBoundingClientRect();
  const figs = [...document.querySelectorAll('#inl-theory figure[data-fig]')].map((f) => {
    const r = f.getBoundingClientRect();
    const svgs = [...f.querySelectorAll('svg')];
    let minPx = Infinity;
    for (const svg of svgs) {
      const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      for (const t of svg.querySelectorAll('text')) minPx = Math.min(minPx, parseFloat(getComputedStyle(t).fontSize) * k);
    }
    return {
      id: f.dataset.fig, no: Number(f.dataset.no), id2: f.id,
      cap: f.querySelector('figcaption')?.textContent ?? '',
      names: svgs.map((s) => (s.getAttribute('role') === 'img' ? s.getAttribute('aria-label') ?? '' : '!role')),
      labels: [...f.querySelectorAll('svg text[data-label]')].map((t) => ({ key: t.dataset.label, dv: t.dataset.v ?? '', text: t.textContent })),
      minPx, left: r.left, right: r.right, colL: col?.left ?? 0, colR: col?.right ?? 0,
    };
  });
  const links = [...document.querySelectorAll('#inl-theory a[data-fig-ref]')].map((a) => ({ id: a.dataset.figRef, text: a.textContent, href: a.getAttribute('href') }));
  return { figs, links, sw: document.documentElement.scrollWidth, w: window.innerWidth };
};

/** The slider's state: its value, `aria-valuetext`, the readouts. */
const sliderState = () => {
  const s = document.querySelector('[data-testid=inl-fig-sum-slider]');
  const o = document.querySelector('[data-testid=inl-fig-sum-readout]');
  const r = o?.querySelector('[data-label=readout]');
  const st = o?.querySelector('[data-label]:not([data-label=readout])');
  const f = document.querySelector('figure[data-fig=sum]');
  return {
    value: Number(s?.value), vt: s?.getAttribute('aria-valuetext'), live: o?.getAttribute('aria-live'), focus: document.activeElement === s,
    readout: { dv: r?.dataset.v ?? '', text: r?.textContent ?? '' }, state: { key: st?.dataset.label, dv: st?.dataset.v ?? '', text: st?.textContent ?? '' },
    name: f?.querySelector('svg')?.getAttribute('aria-label') ?? '',
  };
};

/** T3: `ramp`'s slider state; every change of its readout since the last call, timed against the last input. */
const rampState = () => {
  const s = document.querySelector('[data-testid=inl-fig-ramp-slider]');
  const o = document.querySelector('[data-testid=inl-fig-ramp-readout]');
  const r = o?.querySelector('[data-label=readout]');
  const f = document.querySelector('figure[data-fig=ramp]');
  const log = (window.__rampLog ??= { input: 0, done: 0, busySeen: false });
  if (s && !s.dataset.watched) {
    s.dataset.watched = '1';
    s.addEventListener('input', () => {
      log.input = performance.now();
      log.done = 0;
      log.busySeen = false;
    }, true);
    new MutationObserver(() => {
      if (o.querySelector('[data-label=busy]')) log.busySeen = true;
      else log.done = performance.now();
    }).observe(o, { subtree: true, childList: true, characterData: true, attributes: true });
  }
  return {
    value: Number(s?.value), vt: s?.getAttribute('aria-valuetext'), live: o?.getAttribute('aria-live'), busy: o?.getAttribute('aria-busy'), focus: document.activeElement === s,
    readout: { dv: r?.dataset.v ?? '', text: r?.textContent ?? '' }, names: [...(f?.querySelectorAll('svg') ?? [])].map((x) => x.getAttribute('aria-label') ?? ''),
    ms: log.done && log.input ? log.done - log.input : 0, busySeen: log.busySeen,
  };
};

/** T3: pairs of SVG texts of one panel whose boxes overlap (by more than half a pixel each way). */
const overlaps = () => {
  const out = [];
  for (const svg of document.querySelectorAll('#inl-theory figure[data-fig] svg')) {
    const ts = [...svg.querySelectorAll('text')].map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() })).filter((x) => x.t.trim());
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
      const a = ts[i].r;
      const b = ts[j].r;
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) out.push(`${svg.closest('figure').dataset.fig}: "${ts[i].t}" / "${ts[j].t}"`);
    }
  }
  return out;
};

/** T3: the first render of each figure drawn (ms). */
const firstRenders = () => Object.fromEntries(performance.getEntriesByType('measure').filter((e) => e.name.startsWith('inl-fig:')).map((e) => [e.name.slice(8), Number(e.duration.toFixed(2))]));

/** Contrast in the shown theme: SVG text and data marks against the panel, the readouts against the page. */
const contrast = () => {
  const A = window.__a11y;
  const out = { text: Infinity, marks: Infinity, readout: Infinity, worst: '', c0: '', first: '' };
  for (const f of document.querySelectorAll('#inl-theory figure[data-fig]')) {
    out.c0 ||= getComputedStyle(f).getPropertyValue('--fig-c0').trim();
    for (const svg of f.querySelectorAll('svg')) {
      const bg = A.bgOf(svg);
      for (const t of svg.querySelectorAll('text')) {
        const r = A.ratio(A.over(A.rgba(getComputedStyle(t).fill), bg), bg);
        if (r < out.text) [out.text, out.worst] = [r, `${f.dataset.fig} text "${t.textContent.slice(0, 20)}"`];
      }
      for (const m of svg.querySelectorAll('[data-role]')) {
        if (['guide', 'zero', 'leader', 'band'].includes(m.dataset.role)) continue;
        const cs = getComputedStyle(m);
        const paint = cs.stroke !== 'none' && m.dataset.role !== 'dot' && m.dataset.role !== 'fill' && m.dataset.role !== 'head' ? cs.stroke : cs.fill;
        const r = A.ratio(A.over(A.rgba(paint), bg), bg);
        if (m.dataset.role === 'dot') out.first ||= paint;
        if (r < out.marks) [out.marks, out.worst] = [r, `${f.dataset.fig} ${m.dataset.role} ${paint}`];
      }
    }
  }
  for (const e of document.querySelectorAll('[data-testid=inl-fig-sum-readout] span, [data-testid=inl-fig-ramp-readout] span, figure[data-fig] figcaption')) {
    const bg = A.bgOf(e);
    out.readout = Math.min(out.readout, A.ratio(A.over(A.rgba(getComputedStyle(e).color), bg), bg));
  }
  for (const k of ['text', 'marks', 'readout']) out[k] = Number(out[k].toFixed(2));
  return out;
};

export async function areaTheoryFig(browser, base, flags, h) {
  const { ok, openPage } = h;
  console.log('\n=== area theoryfig');
  const ref = reference();
  const ids = ref.ids;
  const NO = { en: 'Figure', nb: 'Figur' };
  const pos0 = ref.sum['0'];
  for (const [w, ht] of [[1440, 900], [390, 844]]) {
    const phone = w < 768;
    const o = await openPage(browser, base, phone ? { viewport: { width: w, height: ht }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: ht } });
    const { page } = o;
    let part = null;
    for (const lang of ['en', 'nb']) {
      if (lang === 'nb') {
        await page.click('[data-testid=inl-lang]');
        await page.waitForTimeout(400);
      }
      // The part `theory`: the scripts the first opening fetches.
      const js = [];
      const onReq = (r) => {
        const u = r.url();
        if (u.startsWith(base) && /\/_next\/static\/.+\.js(\?|$)/.test(u)) js.push(new URL(u).pathname);
      };
      if (!part) {
        // Only the Theory tab's own chunks: the parts fetched on idle first (the part `theory` is not one of them).
        await page.waitForLoadState('networkidle').catch(() => {});
        await page.waitForTimeout(1500);
        page.on('request', onReq);
      }
      const t0 = Date.now();
      await openTheory(page);
      await page.waitForSelector('#inl-theory figure[data-fig=sum] svg', { timeout: 15000 });
      if (!part) {
        page.off('request', onReq);
        part = { files: js, ms: Date.now() - t0 };
      }
      await page.waitForTimeout(200);
      const d = await page.evaluate(drawn);
      const got = d.figs.map((f) => f.id);
      ok(JSON.stringify(got) === JSON.stringify(ids) && d.figs.every((f, i) => f.no === i + 1 && f.id2 === `inl-fig-${f.id}`),
        `${w} ${lang}: the figures ${ids.join(', ')} each there once, numbered 1…${ids.length} in reading order, id inl-fig-<id>`, JSON.stringify(d.figs.map((f) => [f.id, f.no])));
      const bad = [];
      for (const f of d.figs) {
        const r = f.id === 'sum' ? pos0 : f.id === 'ramp' ? ref.ramp[String(ref.rampDefault)] : ref.figs[f.id];
        if (!r) continue;
        if (f.cap !== `${NO[lang]} ${f.no}. ${r.cap[lang]}`) bad.push(`${f.id} caption "${f.cap.slice(0, 60)}"`);
        if (JSON.stringify(f.names) !== JSON.stringify(r.alts.map((a) => a[lang]))) bad.push(`${f.id} names ${JSON.stringify(f.names).slice(0, 80)}`);
        const want = r.labels.map((l) => ({ key: l.key, dv: l.dv, text: l[lang] }));
        if (JSON.stringify(f.labels) !== JSON.stringify(want)) bad.push(`${f.id} labels ${JSON.stringify(f.labels).slice(0, 200)} ≠ ${JSON.stringify(want).slice(0, 200)}`);
      }
      ok(bad.length === 0, `${w} ${lang}: captions, accessible names and every label's text and numbers (data-v) equal the engine's reference`, bad.join('; '));
      if (lang === 'en') {
        const fr = await page.evaluate(firstRenders);
        const total = Object.values(fr).reduce((a, b) => a + b, 0);
        const missing = ids.filter((id) => !(id in fr));
        ok(missing.length === 0 && total < 30, `${w}: the first render of all ${ids.length} figures ${total.toFixed(1)} ms, under 30 ms (D72)`, JSON.stringify({ fr, missing }));
        console.log(`    first render per figure (ms): ${Object.entries(fr).map(([k, v]) => `${k} ${v}`).join(', ')}`);
      }
      const ov = await page.evaluate(overlaps);
      ok(ov.length === 0, `${w} ${lang}: no two words of a panel overlap`, ov.slice(0, 6).join('; '));
      const small = d.figs.filter((f) => f.minPx < 9.95).map((f) => `${f.id} ${f.minPx.toFixed(2)} px`);
      ok(small.length === 0, `${w} ${lang}: no SVG text under 10 px`, small.join(', ') || `smallest ${Math.min(...d.figs.map((f) => f.minPx)).toFixed(2)} px`);
      const wide = d.figs.filter((f) => f.left < f.colL - 0.5 || f.right > f.colR + 0.5).map((f) => f.id);
      ok(wide.length === 0 && d.sw <= d.w, `${w} ${lang}: no figure wider than the column, no sideways scroll`, JSON.stringify({ wide, sw: d.sw, w: d.w }));
      // "Figure n" links: each names its figure's number, moves the view to it and focuses it.
      const nos = Object.fromEntries(d.figs.map((f) => [f.id, f.no]));
      const linkBad = d.links.filter((l) => !nos[l.id] || l.text !== `${NO[lang]} ${nos[l.id]}` || l.href !== `#inl-fig-${l.id}`);
      const moved = [];
      for (const l of d.links) {
        await page.evaluate(() => {
          const b = document.querySelector('[data-theory-body]');
          if (b) b.scrollTop = 0;
        });
        await page.click(`#inl-theory a[data-fig-ref=${l.id}]`);
        await page.waitForTimeout(250);
        moved.push(await page.evaluate((id) => {
          const f = document.getElementById(`inl-fig-${id}`);
          const b = document.querySelector('[data-theory-body]');
          const top = f.getBoundingClientRect().top - b.getBoundingClientRect().top;
          return { id, focus: document.activeElement === f, top: Math.round(top), y: window.scrollY };
        }, l.id));
      }
      const moveBad = moved.filter((m) => !m.focus || m.top < -2 || m.top > 40 || m.y !== 0);
      ok(d.links.length >= 3 && linkBad.length === 0 && moveBad.length === 0, `${w} ${lang}: ${d.links.length} "${NO[lang]} n" links name existing figures and each moves the view (not the page) to its figure and focuses it`, JSON.stringify({ linkBad, moveBad }));
      // From a folded topic: the topic opens first.
      const folded = await page.evaluate(async () => {
        const det = document.querySelector('details[data-topic=lines]');
        det.open = false;
        await new Promise((r) => setTimeout(r, 120));
        const was = det.open;
        det.querySelector('a[data-fig-ref=sum]').click();
        await new Promise((r) => setTimeout(r, 300));
        const f = document.getElementById('inl-fig-sum');
        const b = document.querySelector('[data-theory-body]');
        return { was, open: det.open, focus: document.activeElement === f, top: Math.round(f.getBoundingClientRect().top - b.getBoundingClientRect().top) };
      });
      ok(!folded.was && folded.open && folded.focus && folded.top >= -2 && folded.top <= 40, `${w} ${lang}: a "${NO[lang]} n" link into a folded topic opens it, moves the view to the figure and focuses it`, JSON.stringify(folded));
      // The slider by keyboard.
      const slider = '[data-testid=inl-fig-sum-slider]';
      const steps = [];
      const want = (i) => ref.sum[String(i)];
      const check = async (what, i) => {
        await page.waitForTimeout(60);
        const s = await page.evaluate(sliderState);
        const r = want(i);
        const good = Math.abs(s.value - i / 20) < 1e-9 && s.vt === r.value[lang] && s.live === 'polite' && s.focus &&
          s.readout.dv === r.readout.dv && s.readout.text === r.readout[lang] && s.state.key === r.state.key && s.state.dv === r.state.dv && s.state.text === r.state[lang] && s.name === r.alts[0][lang];
        steps.push(good ? null : `${what}: ${JSON.stringify(s)} ≠ ${JSON.stringify({ vt: r.value[lang], readout: r.readout, state: r.state })}`);
        return s;
      };
      await page.focus(slider);
      await check('start', 0);
      await page.keyboard.press('Home');
      const low = await check('Home', -32);
      await page.keyboard.press('End');
      await check('End', 20);
      await page.keyboard.press('Home');
      for (let k = 0; k < 5; k++) await page.keyboard.press('ArrowRight');
      const at = await check('−1.35', -27);
      await page.keyboard.press('ArrowRight');
      const above = await check('−1.30', -26);
      for (let k = 0; k < 26; k++) await page.keyboard.press('ArrowRight');
      await check('back to 0', 0);
      const errs = steps.filter(Boolean);
      ok(errs.length === 0 && low.state.key === 'nonMono' && at.state.key === 'nonMono' && /4/.test(at.state.text) && above.state.key === 'mono',
        `${w} ${lang}: the slider by keyboard (Home, End, steps to −1.35 LSB: "${at.state.text}", −1.30: "${above.state.text}") updates aria-valuetext, the polite readouts and the name as the engine says`, errs.join('; ').slice(0, 600));
      // T3: `ramp`'s samples slider by keyboard over every position, each move timed.
      const rs = '[data-testid=inl-fig-ramp-slider]';
      const rSteps = [];
      const times = [];
      const rCheck = async (what, i) => {
        await page.waitForFunction(() => document.querySelector('[data-testid=inl-fig-ramp-readout]')?.getAttribute('aria-busy') === 'false', null, { timeout: 10000 });
        await page.waitForTimeout(40);
        const s = await page.evaluate(rampState);
        const r = ref.ramp[String(i)];
        const good = s.value === i && s.vt === r.value[lang] && s.live === 'polite' && s.focus && s.readout.dv === r.readout.dv && s.readout.text === r.readout[lang] &&
          JSON.stringify(s.names) === JSON.stringify(r.alts.map((a) => a[lang]));
        if (s.ms) times.push({ what, ms: Number(s.ms.toFixed(1)), busy: s.busySeen });
        rSteps.push(good ? null : `${what}: ${JSON.stringify(s).slice(0, 300)} ≠ ${JSON.stringify({ vt: r.value[lang], readout: r.readout[lang] })}`);
      };
      await page.evaluate(rampState);
      await page.focus(rs);
      await rCheck('start', ref.rampDefault);
      await page.keyboard.press('Home');
      await rCheck('Home', 0);
      for (let i = 1; i <= ref.rampLast; i++) {
        await page.keyboard.press('ArrowRight');
        await rCheck(`step ${i}`, i);
      }
      await page.keyboard.press('Home');
      await rCheck('Home again', 0);
      await page.keyboard.press('End');
      await rCheck('End', ref.rampLast);
      const rErrs = rSteps.filter(Boolean);
      ok(rErrs.length === 0, `${w} ${lang}: the ramp's samples slider by keyboard over all ${ref.rampLast + 1} positions (Home, each step, End) updates aria-valuetext, the polite readouts and the names as the engine says`, rErrs.join('; ').slice(0, 600));
      const slowMoves = times.filter((t) => t.ms >= 150 && !t.busy);
      ok(slowMoves.length === 0, `${w} ${lang}: every ramp slider move done under 150 ms or shown as a wait (slowest ${Math.max(0, ...times.map((t) => t.ms)).toFixed(1)} ms)`, JSON.stringify(times));
      if (flags.shots && lang === 'en') for (const id of ids) await page.locator(`[data-fig=${id}]`).screenshot({ path: join(h.OUT, `theoryfig-${id}-${w}.png`) });
      await page.click('[data-testid=inl-ws-analyser]');
      await page.waitForTimeout(200);
    }
    if (part && !phone) {
      const files = [...new Set(part.files)];
      const kb = files.reduce((t, f) => {
        const p = join(ROOT, '.next', f.replace(/^\/_next\//, ''));
        return t + (existsSync(p) ? gzipSync(readFileSync(p), { level: 9 }).byteLength / 1000 : NaN);
      }, 0);
      const room = THEORY_PART_BASE_KB ? `, at most ${THEORY_PART_BASE_KB + THEORY_PART_ROOM_KB} kB (D72)` : ' (T2 measures the baseline)';
      ok(Number.isFinite(kb) && (!THEORY_PART_BASE_KB || kb <= THEORY_PART_BASE_KB + THEORY_PART_ROOM_KB),
        `the part theory: ${kb.toFixed(1)} kB gzip in ${files.length} chunk(s) fetched by the Theory tab's first opening, shown in ${part.ms} ms${room}`, files.map((f) => f.split('/').pop()).join(', '));
    }
    ok(o.rec.outside.length === 0 && o.rec.errors.length === 0 && o.rec.console.length === 0, `${w}: no request outside the site, no page error, no console error`, JSON.stringify({ outside: o.rec.outside.slice(0, 2), errors: o.rec.errors.slice(0, 2), console: o.rec.console.slice(0, 2) }));
    await o.context.close();
  }

  // T3: a slow move shows its wait: with the CPU 20× slower, 10⁶ samples take long enough for "Counting … samples".
  {
    const o = await openPage(browser, base);
    await openTheory(o.page);
    await o.page.waitForSelector('#inl-theory figure[data-fig=ramp] svg', { timeout: 15000 });
    const cdp = await o.context.newCDPSession(o.page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
    await o.page.focus('[data-testid=inl-fig-ramp-slider]');
    const t0 = Date.now();
    await o.page.keyboard.press('End');
    const shown = await o.page.waitForFunction(() => {
      const b = document.querySelector('[data-testid=inl-fig-ramp-readout] [data-label=busy]');
      return b && Number(getComputedStyle(b).opacity) > 0.99 ? b.textContent : null;
    }, null, { timeout: 20000, polling: 'raf' }).then((h) => h.jsonValue()).catch(() => null);
    await o.page.waitForFunction(() => document.querySelector('[data-testid=inl-fig-ramp-readout]')?.getAttribute('aria-busy') === 'false', null, { timeout: 60000 });
    const ms = Date.now() - t0;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const end = await o.page.evaluate(rampState);
    const want = ref.ramp[String(ref.rampLast)];
    ok(!!shown && /Counting/.test(shown) && end.readout.dv === want.readout.dv, `a slow ramp move (CPU 20× slower, ${ms} ms) shows "${shown}" while it counts, then the readouts of 10⁶ samples`, JSON.stringify({ shown, end: end.readout.text }));
    ok(o.rec.errors.length === 0 && o.rec.console.length === 0, 'slow move: no page error, no console error', JSON.stringify({ errors: o.rec.errors.slice(0, 2), console: o.rec.console.slice(0, 2) }));
    await o.context.close();
  }

  // Contrast in Light, Dark and High Contrast, switched without a reload.
  const o = await openPage(browser, base);
  await o.page.evaluate(COLOUR_JS);
  await openTheory(o.page);
  await o.page.waitForSelector('#inl-theory figure[data-fig=sum] svg', { timeout: 15000 });
  // The slider at its low end, so the readout's "not monotonic" (in --pl-bad) is measured too.
  await o.page.focus('[data-testid=inl-fig-sum-slider]');
  await o.page.keyboard.press('Home');
  const seen = {};
  for (const [n, theme] of [[1, 'light'], [2, 'dark'], [3, 'hc']]) {
    await o.page.click(`[data-testid=inl-title-bar] [role=group] button:nth-child(${n})`);
    await o.page.waitForFunction((th) => document.documentElement.dataset.dsTheme === th, theme, { timeout: 5000 });
    await o.page.waitForTimeout(250);
    const c = await o.page.evaluate(contrast);
    seen[theme] = c;
    ok(c.text >= 4.5 && c.marks >= 3 && c.readout >= 4.5, `${theme}: every figure's SVG text ≥ 4.5:1 and every data mark ≥ 3:1 on its panel, readouts ("not monotonic" too) and captions ≥ 4.5:1`, JSON.stringify(c));
    if (flags.shots) await o.page.locator('[data-fig=lines]').screenshot({ path: join(h.OUT, `theoryfig-lines-${theme}.png`) });
  }
  const c0 = new Set(Object.values(seen).map((c) => c.c0));
  const first = new Set(Object.values(seen).map((c) => c.first));
  ok(c0.size === 3 && first.size === 3, 'the data colours change with the theme without a reload (Light, Dark, High Contrast)', JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, c]) => [k, `${c.c0} ${c.first}`]))));
  ok(o.rec.outside.length === 0 && o.rec.errors.length === 0 && o.rec.console.length === 0, 'themes: no request outside the site, no page error, no console error', JSON.stringify({ outside: o.rec.outside.slice(0, 2), errors: o.rec.errors.slice(0, 2), console: o.rec.console.slice(0, 2) }));
  await o.context.close();
}
