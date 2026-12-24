// The site's ink tokens against the backgrounds they are set on, in every theme of styles/design-system.css
// (BL719: the dark theme's third ink was 3.7:1 on a card, so small notes all over the site were faint). WCAG 2's
// contrast, worked out here from the colours as written in the file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

type Rgba = [number, number, number, number];

function colour(text: string): Rgba {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(text.trim());
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])];
  throw new Error(`a colour this test cannot read: ${text}`);
}

const over = (top: Rgba, under: Rgba): Rgba => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as Rgba;

function luminance(c: Rgba): number {
  const [r, g, b] = [c[0], c[1], c[2]].map((x) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Every block of the file that sets the third ink, with the `--ds-*` colours it sets. */
function themes(): { name: string; set: Record<string, string> }[] {
  const css = fs.readFileSync(path.join(process.cwd(), 'styles', 'design-system.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const out: { name: string; set: Record<string, string> }[] = [];
  for (const block of css.matchAll(/([^{}]+)\{([^{}]*--ds-ink-3:[^{}]*)\}/g)) {
    const set: Record<string, string> = {};
    for (const d of block[2].matchAll(/--ds-([\w-]+):\s*([^;]+);/g)) set[d[1]] = d[2].trim();
    const selector = block[1].trim().split('\n').pop()!.trim();
    out.push({ name: /hc/.test(selector) ? 'high contrast' : /dark/.test(selector) ? 'dark' : /light/.test(selector) ? 'light' : set['color-scheme'] ?? selector, set });
  }
  return out;
}

const BACKGROUNDS = ['bg', 'surface', 'surface-solid', 'surface-elevated', 'well'];
const INKS = ['ink', 'ink-2', 'ink-3'];

test('every ink of every theme is at least 4.5:1 on the page, a card and a well (7:1 in high contrast)', () => {
  const list = themes();
  // light, the system's dark, dark, high contrast and print
  assert.ok(list.length >= 5, `${list.length} blocks of styles/design-system.css set --ds-ink-3`);
  let compared = 0;
  for (const { name, set } of list) {
    const page = colour(set.bg);
    const least = set.ink === '#ffffff' && set.bg === '#000000' ? 7 : 4.5;
    for (const ink of INKS) {
      for (const bg of BACKGROUNDS) {
        if (set[bg] === undefined) continue;
        const ratio = contrast(colour(set[ink]), over(colour(set[bg]), page));
        compared++;
        assert.ok(ratio >= least, `${name}: --ds-${ink} ${set[ink]} is ${ratio.toFixed(2)}:1 on --ds-${bg} ${set[bg]}, under ${least}:1`);
      }
    }
  }
  assert.ok(compared >= 60, `${compared} pairs compared`);
});

test('the three inks stay three steps: each is clearly quieter than the one before', () => {
  for (const { name, set } of themes()) {
    const page = colour(set.bg);
    const on = (ink: string) => contrast(colour(set[ink]), page);
    assert.ok(on('ink') > on('ink-2') && on('ink-2') > on('ink-3'), `${name}: ink ${on('ink').toFixed(1)}, ink-2 ${on('ink-2').toFixed(1)}, ink-3 ${on('ink-3').toFixed(1)} on the page`);
    const step = contrast(colour(set['ink-2']), colour(set['ink-3']));
    assert.ok(step >= 1.25, `${name}: --ds-ink-2 and --ds-ink-3 are ${step.toFixed(2)}:1 apart, too close to tell`);
  }
});

// --- the accent as text (BL736) ---------------------------------------------------------------------------------

/** The accents the site sets: useDesignSystemPage('#light', '#dark') of every page, and the home page's cards. */
function accents(): { light: Set<string>; dark: Set<string> } {
  const light = new Set<string>(['#2563eb']);
  const dark = new Set<string>(['#60a5fa']);
  const read = (file: string) => {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/useDesignSystemPage\(\s*'(#[0-9a-f]{6})',\s*'(#[0-9a-f]{6})'/gi)) { light.add(m[1]); dark.add(m[2]); }
    for (const m of text.matchAll(/accentLight: '(#[0-9a-f]{6})'/gi)) light.add(m[1]);
    for (const m of text.matchAll(/accentDark: '(#[0-9a-f]{6})'/gi)) dark.add(m[1]);
  };
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(dir, e.name));
      else if (e.name.endsWith('.tsx')) read(path.join(dir, e.name));
    }
  };
  for (const dir of ['pages', 'components']) walk(path.join(process.cwd(), dir));
  read(path.join(process.cwd(), 'lib', 'ui', 'toolCatalog.ts'));
  return { light, dark };
}

/** The luminances the file moves an accent to: `min(y, 0.12)` in the light theme, `max(y, 0.31)` in the dark one. */
function accentLimits(): { text: number; fill: number; darkText: number } {
  const css = fs.readFileSync(path.join(process.cwd(), 'styles', 'design-system.css'), 'utf8');
  const one = (pattern: RegExp) => {
    const found = [...new Set([...css.matchAll(pattern)].map((m) => m[1]))];
    assert.equal(found.length, 1, `${pattern} is ${found.join(', ') || 'nowhere'} in styles/design-system.css`);
    return Number(found[0]);
  };
  return {
    text: one(/--ds-accent-text: color\(from var\(--ds-accent\) xyz-d65 calc\([^;]*?\) min\(y, ([\d.]+)\)/g),
    fill: one(/--ds-accent-fill: color\(from var\(--ds-accent\) xyz-d65 calc\([^;]*?\) min\(y, ([\d.]+)\)/g),
    darkText: one(/--ds-accent-text: color\(from var\(--ds-accent\) xyz-d65 calc\([^;]*?\) max\(y, ([\d.]+)\)/g),
  };
}

const ratioOf = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

test('every accent as text is at least 4.5:1 on the page, a card, a well and its own tint, and under a button\'s words', () => {
  const list = accents();
  const limits = accentLimits();
  assert.ok(list.light.size >= 20 && list.dark.size >= 15, `${list.light.size} light and ${list.dark.size} dark accents were read`);
  let compared = 0;
  for (const { name, set } of themes()) {
    if (name !== 'light' && name !== 'dark') continue;
    const page = colour(set.bg);
    const tint = Number(/--ds-accent\) (\d+)%/.exec(`--ds-${set['accent-soft']?.split('--ds-')[1]}`)?.[1]) / 100;
    assert.ok(tint > 0.05 && tint < 0.3, `${name}: the accent's tint is ${set['accent-soft']}`);
    for (const hex of list[name]) {
      const accent = colour(hex);
      const own = luminance(accent);
      const asText: number = name === 'light' ? Math.min(own, limits.text) : Math.max(own, limits.darkText);
      for (const bg of BACKGROUNDS) {
        const plain = over(colour(set[bg]), page);
        const soft = over([accent[0], accent[1], accent[2], tint], plain);
        for (const [where, on] of [[`--ds-${bg}`, plain], [`its tint on --ds-${bg}`, soft]] as const) {
          compared++;
          assert.ok(ratioOf(asText, luminance(on)) >= 4.5, `${name}: the accent ${hex} as text is ${ratioOf(asText, luminance(on)).toFixed(2)}:1 on ${where}`);
        }
      }
      const asFill: number = name === 'light' ? Math.min(own, limits.fill) : own;
      compared++;
      assert.ok(ratioOf(asFill, luminance(colour(set['accent-ink']))) >= 4.5, `${name}: the words on a button of the accent ${hex} are ${ratioOf(asFill, luminance(colour(set['accent-ink']))).toFixed(2)}:1`);
    }
  }
  assert.ok(compared >= 350, `${compared} pairs compared`);
});

test('the state colours as text are at least 4.5:1 on the page, a card, a well and their own tint', () => {
  let compared = 0;
  for (const { name, set } of themes()) {
    if (name !== 'light' && name !== 'dark') continue;
    const page = colour(set.bg);
    for (const state of ['good', 'warn', 'bad']) {
      const value = set[`${state}-text`];
      assert.ok(value, `${name}: --ds-${state}-text is not set`);
      const text = colour(value.startsWith('var(') ? set[state] : value);
      for (const bg of BACKGROUNDS) {
        const plain = over(colour(set[bg]), page);
        for (const [where, on] of [[`--ds-${bg}`, plain], [`its tint on --ds-${bg}`, over(colour(set[`${state}-soft`]), plain)]] as const) {
          compared++;
          assert.ok(contrast(text, on) >= 4.5, `${name}: --ds-${state}-text is ${contrast(text, on).toFixed(2)}:1 on ${where}`);
        }
      }
    }
  }
  assert.ok(compared >= 60, `${compared} pairs compared`);
});
