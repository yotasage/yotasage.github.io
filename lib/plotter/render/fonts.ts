/**
 * The plot's self-hosted fonts (F51, P3b1). The plot themes and `MONO_FONT` name the site's faces first
 * ("Inter Variable", "JetBrains Mono Variable", declared in `styles/design-system.css` and served from
 * `public/fonts/`), with the names used before as fallbacks. A canvas uses a face only if it was loaded before the
 * first use of its family name: a worker that measured a name unloaded keeps its fallback for its life (notes-P3a.md
 * §3). So the page awaits `loadPlotFontsInDocument(document.fonts)` before its first plot, and the data worker awaits
 * `loadPlotFontsInWorker(self.fonts, FontFace)` before it posts `ready` (P3b2).
 */

export interface PlotFontFace {
  family: string;
  style: 'normal' | 'italic';
  weight: string;
  /** Path under the site root, as in the CSS. */
  url: string;
  unicodeRange: string;
}

const LATIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, ' +
  'U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const LATIN_EXT =
  'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, ' +
  'U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF';

export const PLOT_SANS = 'Inter Variable';
export const PLOT_MONO = 'JetBrains Mono Variable';

/** Every face the plot can use, with the descriptors of the site's `@font-face` rules (checked by render.test.ts). */
export const PLOT_FONT_FACES: readonly PlotFontFace[] = [
  { family: PLOT_SANS, style: 'normal', weight: '100 900', url: '/fonts/inter-latin-ext-wght-normal.woff2', unicodeRange: LATIN_EXT },
  { family: PLOT_SANS, style: 'normal', weight: '100 900', url: '/fonts/inter-latin-wght-normal.woff2', unicodeRange: LATIN },
  { family: PLOT_SANS, style: 'italic', weight: '100 900', url: '/fonts/inter-latin-wght-italic.woff2', unicodeRange: LATIN },
  { family: PLOT_MONO, style: 'normal', weight: '100 800', url: '/fonts/jetbrains-mono-latin-ext-wght-normal.woff2', unicodeRange: LATIN_EXT },
  { family: PLOT_MONO, style: 'normal', weight: '100 800', url: '/fonts/jetbrains-mono-latin-wght-normal.woff2', unicodeRange: LATIN },
];

/** Text that touches both unicode ranges, so `FontFaceSet.load` loads the latin and the latin-ext file. */
const SAMPLE = 'Aā';

/** The part of a `FontFaceSet` used here (the document's or a worker's `self.fonts`). */
export interface PlotFontSet {
  load(font: string, text?: string): Promise<unknown>;
  add(face: FontFace): unknown;
}

let documentFonts: Promise<void> | null = null;

/**
 * Loads the plot's faces declared by the page's CSS (once per page; later calls return the same promise). Never
 * rejects: a face that cannot load leaves the fallback names in charge, as before F51.
 */
export function loadPlotFontsInDocument(fonts: PlotFontSet): Promise<void> {
  documentFonts ??= Promise.all(
    PLOT_FONT_FACES.filter((f, i, all) => all.findIndex((g) => g.family === f.family && g.style === f.style) === i).map(
      (f) => fonts.load(`${f.style} 400 16px "${f.family}"`, SAMPLE).catch(() => undefined)
    )
  ).then(() => undefined);
  return documentFonts;
}

/**
 * Adds and loads every face in a worker's font set (`self.fonts`), with URLs resolved against `base` (the site's
 * origin; a worker has no stylesheet). Resolves with the number of faces loaded; never rejects.
 */
export async function loadPlotFontsInWorker(
  fonts: PlotFontSet,
  FontFaceCtor: new (family: string, source: string, descriptors?: FontFaceDescriptors) => FontFace,
  base: string
): Promise<number> {
  const loaded = await Promise.all(
    PLOT_FONT_FACES.map(async (f) => {
      try {
        const face = new FontFaceCtor(f.family, `url(${new URL(f.url, base).href}) format("woff2")`, {
          style: f.style,
          weight: f.weight,
          unicodeRange: f.unicodeRange,
        });
        fonts.add(face);
        await face.load();
        return 1;
      } catch {
        return 0;
      }
    })
  );
  return loaded.reduce((a: number, b) => a + b, 0);
}
