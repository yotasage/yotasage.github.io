/**
 * A font in figure units and its CSS form, apart from figure.ts (which imports most of the plotter) so the display
 * list writers (canvas.ts, svg.ts) and other tools' charts (the INL & DNL analyser, D12) can use them without it.
 * figure.ts re-exports both.
 */

/** A font in figure units. */
export interface SceneFont {
  weight: string;
  size: number;
  family: string;
}

export const fontCss = (f: SceneFont): string => `${f.weight} ${f.size}px ${f.family}`;
