// The serial monitor's entry in the storage manager's Data tab (S5d3, D254–D256): its LogRoot, its keys and their words for
// the shared keptStore.ts. Loaded only when that tab opens (lib/ui/storageExtras.ts); the words come with keptStore.ts.
import { keptStore } from '../../logging/page/keptStore';
import { SERIAL_ROOT } from '../../logging/root';

/** The `serial.` keys whose meaning the Data tab names (others are listed without one). */
export const SERIAL_KEYS = [
  'serial.view', 'serial.layout', 'serial.ports', 'serial.send', 'serial.history', 'serial.macros', 'serial.colours',
  'serial.captures', 'serial.loggers', 'serial.tiles', 'serial.awake', 'serial.recordShown', 'serial.logsOpen',
  'serial.recoverSeen', 'serial.saveTimes', 'serial.examplesSeen',
] as const;

export const store = keptStore({
  root: SERIAL_ROOT,
  id: 'serial-logs',
  title: 'serialFilesStore.store.title',
  keysTitle: 'serialFilesStore.store.keys',
  keyPrefix: 'serial.',
  keyMeaning: (k) => ((SERIAL_KEYS as readonly string[]).includes(k) ? `serialFilesStore.key.${k}` : null),
});
