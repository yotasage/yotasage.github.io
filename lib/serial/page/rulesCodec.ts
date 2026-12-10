// The colour rules' kept form for the settings hub (S5b, D129): the page hands it to `new SettingsHub(store, { rules })`,
// so lib/serial/settings.ts never imports colorRules.ts (which needs lib/ui/swatches.ts, outside lib/serial's compiles).
import type { PartCodec } from '../settings';
import { checkRules, COLOURS_KEY, readRules, writeRules } from './colorRules';

export const RULES_CODEC: PartCodec<'rules'> = {
  key: COLOURS_KEY,
  read: (raw) => ({ list: readRules(raw) }),
  write: (v) => writeRules(checkRules(v.list)),
};
