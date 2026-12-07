/**
 * E3a: a publication font in an SVG file. The text stays text (selectable, searchable, editable) under the font's own
 * family names ("CMU Serif", "STIX Two Text"), and each face that draws a character of the file is embedded as an
 * `@font-face` with a subset font program (subset.ts: only the glyphs used, no layout tables) in a data URL, its
 * unicode-range the characters it draws, its weight range that of registry.ts. So a browser shows the file as the
 * canvas and the PDF do; an editor that ignores `@font-face` falls back to an installed font of that name, then serif
 * (notes-E3a.md).
 */

import type { SceneFont } from '../scene/figure';
import { type Steps, base64Steps } from '../scene/steps';
import { type PubFace, type PubFontSet, faceWeights, unicodeRange } from './load';
import { PUB_FONTS, isBoldWeight, pubFontOf } from './registry';
import { subsetFont } from './subset';

export class SvgPubFonts {
  /** Per face: code point → glyph id of the characters drawn. */
  private used = new Map<PubFace, Map<number, number>>();

  constructor(private readonly set: PubFontSet) {}

  /** The family list written in the file: the font's own names for the canvas names. */
  family(css: string): string {
    if (pubFontOf(css) !== this.set.id) return css;
    let out = css;
    for (const d of Object.values(PUB_FONTS)) out = out.split(d.canvasFamily).join(d.family);
    return out;
  }

  /** Records the characters of a text item set in the font. */
  note(text: string, font: SceneFont): void {
    if (pubFontOf(font.family) !== this.set.id) return;
    const bold = isBoldWeight(font.weight);
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const f = this.set.faceFor(cp, bold);
      if (!f) continue;
      let m = this.used.get(f);
      if (!m) this.used.set(f, (m = new Map()));
      m.set(cp, f.cps.get(cp)!);
    }
  }

  /** The `@font-face` rules of every face used (empty when the font drew nothing). */
  *style(): Steps<string> {
    const rules: string[] = [];
    for (const f of this.set.faces()) {
      const m = this.used.get(f);
      if (!m || m.size === 0) continue;
      const program = subsetFont(f.face, m.values(), m);
      const data = yield* base64Steps(program);
      const mime = f.face.cff ? 'font/otf' : 'font/ttf';
      const fmt = f.face.cff ? 'opentype' : 'truetype';
      rules.push(
        `@font-face{font-family:"${f.def.family}";font-weight:${faceWeights(f.bold)};unicode-range:${unicodeRange(m.keys())};src:url(data:${mime};base64,${data}) format("${fmt}")}`
      );
      yield;
    }
    return rules.join('\n');
  }
}
