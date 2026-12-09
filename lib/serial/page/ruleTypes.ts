// The colour rule's shape (S5p, D104), apart from colorRules.ts so the settings hub (lib/serial/settings.ts) can name it
// without pulling the theme swatches (lib/ui/swatches.ts) into lib/serial's own compiles (S5b).

export interface ColorRule {
  /** Unique in the list: [A-Za-z0-9_-], 1–32 characters. */
  id: string;
  text: string;
  regex: boolean;
  caseSensitive: boolean;
  /** Colour the whole line, or only the matched text. */
  scope: 'line' | 'match';
  /** Text colour or background. */
  target: 'fg' | 'bg';
  /** `#rrggbb`, lower case (a swatch, or any colour the picker gives). */
  colour: string;
  on: boolean;
}
