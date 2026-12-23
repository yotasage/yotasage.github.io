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
