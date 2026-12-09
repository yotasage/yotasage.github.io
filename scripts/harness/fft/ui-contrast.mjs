// Contrast helpers of area `a11y` (U6b-2a, design.md §2 and §6, ux.md §9): the focus ring's ratio against what it is
// drawn on at every stop of the keyboard walk and the limit marks' against their tile (WCAG 1.4.11, ≥ 3:1), the states
// with limits for the axe scans, and axe's colour-contrast findings gathered by colour pair over every scan (written
// whole to out/a11y-contrast.json, so a failing run names every pair, not the first).

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitFor } from './ui-lib.mjs';
import { jsClick } from './shots-states.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out');

/**
 * In the page: `window.__col`, the colour helpers the probes share. Colours are read through a canvas, so
 * `color(srgb …)` and `color-mix()` results read as `rgb()` does; a background is composed up the ancestors to the
 * first opaque one (over white), a background-image's first colour (a flat gradient tint) laid over its colour.
 */
export function installColour() {
  if (window.__col) return;
  const cx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = '#010203';
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const FIRST = /(?:[a-z-]+\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]+|\b[a-z]+\b)/i;
  const tint = (cs) => { const m = /gradient\((.*)\)/.exec(cs.backgroundImage)?.[1].match(/(?:rgba?|color|oklab|oklch|lab|lch)\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]+/i); return m ? rgba(m[0]) : null; };
  const bgOf = (e) => {
    const layers = [];
    for (let p = e; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      const t = tint(cs);
      if (t && t[3] > 0) layers.push(t);
      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    return layers.reduceRight((b, f) => over(f, b), [255, 255, 255, 1]);
  };
  const lum = (c) => { const l = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const ratio = (f, b) => { const x = lum(f), y = lum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
  const hex = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  /** A computed box-shadow list: each drawn shadow's colour and whether it is inset. */
  const shadows = (s) => {
    if (!s || s === 'none') return [];
    const out = [];
    let d = 0, cur = '';
    for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur);
    return out.map((x) => x.trim()).flatMap((sh) => {
      const m = sh.match(FIRST);
      if (!m || m.index !== 0) return [];
      const [x = 0, y = 0, blur = 0, spread = 0] = sh.slice(m[0].length).replace('inset', '').trim().split(/\s+/).map(parseFloat).filter((v) => !Number.isNaN(v));
      return spread <= 0 && blur === 0 && x === 0 && y === 0 ? [] : [{ c: m[0], inside: /\binset\b/.test(sh) }];
    });
  };
  window.__col = { rgba, over, bgOf, ratio, hex, shadows };
}

/**
 * In the page (after installColour): the focused element's ring candidates, its own (outline, box shadows) and its
 * parent's (a :focus-within ring), each the best ratio of a drawn ring colour (alpha laid over the background) against
 * the background it is drawn on: the parent's for an outline outside the box or an outer shadow, the element's own for
 * an inset shadow or an outline drawn inside. Running transitions are finished first, so the ring is its end colour.
 */
export function ringMeasure() {
  const a = document.activeElement;
  if (!a || a === document.body || !window.__col) return null;
  const { rgba, over, bgOf, ratio, hex, shadows } = window.__col;
  for (const e of [a, a.parentElement]) for (const an of e?.getAnimations?.() ?? []) { try { an.finish(); } catch { /* infinite */ } }
  const measure = (e) => {
    if (!e) return null;
    const cs = getComputedStyle(e);
    const cands = shadows(cs.boxShadow);
    if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) cands.push({ c: cs.outlineColor, inside: parseFloat(cs.outlineOffset) + parseFloat(cs.outlineWidth) <= 0 });
    let best = null;
    for (const k of cands) {
      const b = bgOf(k.inside ? e : e.parentElement ?? e);
      const f = over(rgba(k.c), b);
      const r = ratio(f, b);
      if (!best || r > best.ratio) best = { ratio: r, ring: hex(f), bg: hex(b) };
    }
    return best;
  };
  return { own: measure(a), parent: measure(a.parentElement) };
}

/** The ring a stop drew (`own` or `parent`, as the probe found) with its ratio, or null when it drew none. */
export const ringOf = (stop) => (stop.ring === 'own' ? stop.rm?.own : stop.ring === 'parent' ? stop.rm?.parent : null) ?? null;

/**
 * In the page (after installColour): every shown pass or fail mark of a `[data-verdict]` element (a tile's inset
 * stripe and its border when that is the stripe's colour, against the tile's own tinted background and the one around
 * it; the ✓ or ✗ symbol, `[class*=_sym]`, against the tile's background, as a graphic at 3:1): the worst of each
 * element. A neutral border (the collapsed tab's) carries no verdict and is not a mark.
 */
export function limitMarks() {
  const { rgba, over, bgOf, ratio, hex, shadows } = window.__col;
  const out = [];
  for (const e of document.querySelectorAll('[data-verdict=pass], [data-verdict=fail]')) {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(e);
    const stripes = shadows(cs.boxShadow).filter((s) => s.inside).map((s) => s.c);
    const same = (x, y) => rgba(x).join() === rgba(y).join();
    const marks = stripes.map((c) => [c, true]);
    if (cs.borderLeftStyle !== 'none' && parseFloat(cs.borderLeftWidth) > 0 && stripes.some((c) => same(c, cs.borderLeftColor))) marks.push([cs.borderLeftColor, true]);
    for (const g of e.querySelectorAll('[class*=_sym]')) if (g.getBoundingClientRect().width > 0) marks.push([getComputedStyle(g).color, false]);
    const inner = bgOf(e);
    const outer = bgOf(e.parentElement ?? e);
    let worst = null;
    for (const [m, edge] of marks) {
      for (const b of edge ? [inner, outer] : [inner]) {
        const f = over(rgba(m), b);
        const x = ratio(f, b);
        if (!worst || x < worst.ratio) worst = { ratio: x, mark: hex(f), bg: hex(b) };
      }
    }
    if (worst) out.push({ id: e.dataset.testid ?? e.className.split(' ')[0].slice(-24), verdict: e.dataset.verdict, ...worst });
  }
  return out;
}

const MENU = '[data-testid=fft-tile-menu-panel]';
/** Sets a tile's limit from its ⋮ menu by script clicks (the menu then closes). */
async function limitOn(page, fig, dir, text) {
  // U8d-2a: the headline strip is lazy: its tile's ⋮ may come a moment later (up to 5 s).
  await page.waitForSelector(`[data-testid="fft-tile-menu-${fig}"]`, { state: 'attached', timeout: 5000 }).catch(() => {});
  if (!(await jsClick(page, `[data-testid="fft-tile-menu-${fig}"]`))) throw new Error(`no menu of ${fig}`);
  await page.waitForSelector(`${MENU} [data-testid=fft-limit-value]`, { timeout: 20_000 });
  await jsClick(page, `${MENU} [data-testid=fft-limit-dir-${dir}]`);
  await page.fill(`${MENU} [data-testid=fft-limit-value]`, text);
  await jsClick(page, `${MENU} [data-testid=fft-limit-set]`);
  await waitFor(page, () => page.evaluate((m) => !document.querySelector(m), MENU), 3000);
}
/** The states with limits: SNR ≥ 0 dB passes, SFDR ≥ 999 dB fails (both tiles of the ADC preset the page opens on). */
export async function withLimits(page) {
  await limitOn(page, 'M-SNR', 'ge', '0');
  await limitOn(page, 'M-SFDR', 'ge', '999');
  if (!(await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-verdict=pass]') && !!document.querySelector('[data-verdict=fail]')), 5000))) throw new Error('no pass and fail tiles');
}
/** The collapsed strip with its tab naming the failing limit. */
export async function collapsedWithLimits(page) {
  await withLimits(page);
  await jsClick(page, '[data-testid=fft-strip-collapse]');
  await page.waitForSelector('[data-testid=fft-strip-expand]', { timeout: 5000 });
  await page.waitForTimeout(300);
}

/**
 * axe's colour-contrast nodes of every scan by pair (`fg on bg ratio (selector)`), with the scans each was found in;
 * written to out/a11y-contrast.json. Returns the per-theme scan counts and the pairs, worst first.
 */
export function contrastByPair(rows) {
  const pairs = new Map();
  const scans = { light: new Set(), dark: new Set(), hc: new Set() };
  for (const { state, at, where } of rows) {
    scans[at.split('-')[1]]?.add(`${state} ${at}`);
    for (const w of where) {
      const p = pairs.get(w) ?? { pair: w, ratio: parseFloat(w.split(' ')[3]) || 0, scans: [] };
      p.scans.push(`${state} ${at}`);
      pairs.set(w, p);
    }
  }
  const list = [...pairs.values()].sort((x, y) => x.ratio - y.ratio);
  try { mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, 'a11y-contrast.json'), JSON.stringify(list, null, 1)); } catch { /* report only */ }
  return { per: Object.fromEntries(Object.entries(scans).map(([k, v]) => [k, v.size])), list };
}
