// A capture of the list in a few words (V2a, D566): the "Comes from" line of Inspector › Tile and the logger editor's
// Values. Steps read as V1a's sentences (their words register with this part), a regex as itself, pairs as their labels.
import type { ListCapture } from '../../lib/serial/page/captureList';
import { stepsWords } from '../../lib/serial/logger/steps';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialCapture';

export function captureText(c: ListCapture, t: TFunc): string {
  // V6b: one sentence per step, ended so that two never run together on one line
  if (c.kind === 'steps') return stepsWords(c, t).slice(0, -1).join('. ');
  if (c.kind === 'regex') return `/${c.pattern}/`;
  return c.values.map((v) => `${v.label ?? v.name}=…`).join(', ');
}
