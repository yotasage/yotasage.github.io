// A capture of the list in a few words (V2a, D566): the "Comes from" line of Inspector › Tile and the logger editor's
// Values. Steps read as V1a's sentences (their words register with this part), a regex as itself, pairs as their labels.
import type { ListCapture } from '../../lib/serial/page/captureList';
import type { RuleStep } from '../../lib/serial/logger/rule';
import { stepsWords, stepText } from '../../lib/serial/logger/steps';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialCapture';

/** One of a capture's own include and exclude steps as a sentence (BL666): which lines it reads. */
export function lineText(s: RuleStep, t: TFunc): string {
  const ignoreCase = s.caseSensitive === false;
  if (!s.regex) return stepText({ kind: s.kind === 'include' ? 'contains' : 'notContains', text: s.text, ignoreCase }, t);
  return t(s.kind === 'include' ? 'serialCapture.step.matches' : 'serialCapture.step.notMatches', { regex: `/${s.text}/${ignoreCase ? 'i' : ''}` });
}

/** The lines a capture reads, in front of its text ('' for every line). */
export const linesText = (c: ListCapture, t: TFunc): string => (c.kind === 'steps' ? '' : (c.lines ?? []).map((s) => `${lineText(s, t)}. `).join(''));

export function captureText(c: ListCapture, t: TFunc): string {
  // V6b: one sentence per step, ended so that two never run together on one line
  if (c.kind === 'steps') return stepsWords(c, t).slice(0, -1).join('. ');
  if (c.kind === 'regex') return `${linesText(c, t)}/${c.pattern}/`;
  return linesText(c, t) + c.values.map((v) => `${v.label ?? v.name}=…`).join(', ');
}
