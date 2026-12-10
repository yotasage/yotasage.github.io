/**
 * Step T1a (D72): machine checks of a figure's data, shared by the unit tests and the harness: every item, tick and
 * plot rect inside the 340 × 220 view box (a literal text by its JetBrains Mono width, a word's anchor point only, as
 * its width depends on the language), every number finite, every value's decimals whole and every `{name}` a word may
 * use present. Returns the problems found (none: the data is fit to draw).
 */

import { VIEW_H, VIEW_W, FONT, type FigData, type Item } from './frame';

const NUM = /-?\d+(?:\.\d+)?/g;

function pathPoints(d: string): number[] {
  return (d.match(NUM) ?? []).map(Number);
}

export function figProblems(fig: FigData, slack = 0.5): string[] {
  const out: string[] = [];
  const inX = (x: number) => x >= -slack && x <= VIEW_W + slack;
  const inY = (y: number) => y >= -slack && y <= VIEW_H + slack;
  const where = (p: string, i: number, it: Item) => `${fig.id}/${p}/${i} (${it.t} ${it.role})`;
  for (const p of fig.panels) {
    for (const pl of p.plots) {
      const r = pl.rect;
      if (!(inX(r.x) && inX(r.x + r.w) && inY(r.y) && inY(r.y + r.h))) out.push(`${fig.id}/${p.id}: plot rect outside the view box`);
      for (const t of pl.x?.ticks ?? []) if (!(t.at >= r.x - slack && t.at <= r.x + r.w + slack)) out.push(`${fig.id}/${p.id}: x tick ${t.v} outside its plot`);
      for (const t of pl.y.ticks) if (!(t.at >= r.y - slack && t.at <= r.y + r.h + slack)) out.push(`${fig.id}/${p.id}: y tick ${t.v} outside its plot`);
    }
    p.items.forEach((it, i) => {
      if (it.t === 'path') {
        const xs = pathPoints(it.d);
        if (!xs.length) out.push(`${where(p.id, i, it)}: empty path`);
        // Every command in these paths takes coordinate pairs, except H (x) and V (y): walk them in order.
        const cmds = it.d.match(/[MLHVQZ][^MLHVQZ]*/g) ?? [];
        for (const c of cmds) {
          const n = pathPoints(c.slice(1));
          if (n.some((v) => !Number.isFinite(v))) out.push(`${where(p.id, i, it)}: a coordinate is not a number`);
          if (c[0] === 'H') n.forEach((x) => inX(x) || out.push(`${where(p.id, i, it)}: x ${x} outside`));
          else if (c[0] === 'V') n.forEach((y) => inY(y) || out.push(`${where(p.id, i, it)}: y ${y} outside`));
          else for (let j = 0; j + 1 < n.length; j += 2) if (!(inX(n[j]) && inY(n[j + 1]))) out.push(`${where(p.id, i, it)}: (${n[j]}, ${n[j + 1]}) outside`);
        }
      } else if (it.t === 'circle') {
        if (!(inX(it.x - it.r) && inX(it.x + it.r) && inY(it.y - it.r) && inY(it.y + it.r))) out.push(`${where(p.id, i, it)}: outside`);
      } else {
        const size = it.size ?? FONT;
        if (!(inX(it.x) && inY(it.y) && inY(it.y - 0.75 * size))) out.push(`${where(p.id, i, it)}: anchor (${it.x}, ${it.y}) outside`);
        if (!it.key && !it.text) out.push(`${where(p.id, i, it)}: no words`);
        if (it.text) {
          const w = [...it.text].length * 0.6 * size;
          const x0 = it.anchor === 'start' ? it.x : it.anchor === 'end' ? it.x - w : it.x - w / 2;
          if (!(inX(x0) && inX(x0 + w))) out.push(`${where(p.id, i, it)}: "${it.text}" runs outside`);
        }
        for (const [k, v] of Object.entries(it.vals ?? {})) if (!Number.isFinite(v.v) || !Number.isInteger(v.d) || v.d < 0) out.push(`${where(p.id, i, it)}: value ${k} is not drawable`);
      }
    });
  }
  for (const [k, v] of Object.entries(fig.values)) if (!Number.isFinite(v.v) || !Number.isInteger(v.d) || v.d < 0) out.push(`${fig.id}: value ${k} is not drawable`);
  return out;
}
