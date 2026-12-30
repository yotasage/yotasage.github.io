// A text logger's row from a template (V1b, R29, D504, D542): `{time}  T1 = {temp} °C` writes the line's time, the
// text, the value `temp` as the line had it (after its modifiers) and the text again. `{name}` is one of the logger's
// values (the engine's capture columns) or a field of the line: `{time}` (as the logger's time setting writes it),
// `{port}` (the source), `{line}` (the whole line), `{deviceTime}`. A brace itself is written twice: `{{` and `}}`.
// A value the line did not give writes nothing. Parsed here once (the engine compiles the parts when the logger is
// made; the page checks and renames with the same parser). Framework-free.

export type TemplatePart = string | { name: string };

/** Longest template (characters). */
export const MAX_TEMPLATE = 512;
/** The fields a template may name besides the logger's values. */
export const TEMPLATE_FIELDS: readonly string[] = ['time', 'port', 'line', 'deviceTime'];

export type ParsedTemplate = { parts: TemplatePart[]; error?: undefined } | { parts?: undefined; error: string };

/** The parts of a template (adjacent texts joined), or why it is not one (the place counted from 1). */
export function parseTemplate(src: string): ParsedTemplate {
  const parts: TemplatePart[] = [];
  let lit = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') {
      if (src[i + 1] === '{') {
        lit += '{';
        i++;
        continue;
      }
      const j = src.indexOf('}', i + 1);
      const k = src.indexOf('{', i + 1);
      if (j < 0 || (k >= 0 && k < j)) return { error: `The “{” at ${i + 1} is not closed by a “}” (write {{ for the brace itself).` };
      if (j === i + 1) return { error: `The “{}” at ${i + 1} names nothing.` };
      if (lit !== '') parts.push(lit);
      lit = '';
      parts.push({ name: src.slice(i + 1, j) });
      i = j;
    } else if (c === '}') {
      if (src[i + 1] !== '}') return { error: `The “}” at ${i + 1} closes nothing (write }} for the brace itself).` };
      lit += '}';
      i++;
    } else lit += c;
  }
  if (lit !== '') parts.push(lit);
  return { parts };
}

/** The names a template's parts use, each once, in order. */
export function templateNames(parts: readonly TemplatePart[]): string[] {
  const out: string[] = [];
  for (const p of parts) if (typeof p !== 'string' && !out.includes(p.name)) out.push(p.name);
  return out;
}

/** A text written so a template reads it back as itself (each brace doubled). */
export const escapeTemplate = (text: string): string => text.replace(/[{}]/g, '$&$&');

/** The template of `parts` (the inverse of parseTemplate). */
export function writeTemplate(parts: readonly TemplatePart[]): string {
  let s = '';
  for (const p of parts) s += typeof p === 'string' ? escapeTemplate(p) : `{${p.name}}`;
  return s;
}

/** The template with each name `map` gives a new one for renamed (null: unchanged, or it does not parse). */
export function renameInTemplate(src: string, map: (name: string) => string): string | null {
  const t = parseTemplate(src);
  if (!t.parts) return null;
  let changed = false;
  const parts = t.parts.map((p) => {
    if (typeof p === 'string') return p;
    const n = map(p.name);
    if (n === p.name) return p;
    changed = true;
    return { name: n };
  });
  return changed ? writeTemplate(parts) : null;
}
