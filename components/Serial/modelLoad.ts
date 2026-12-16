// V2a (D560): the page's model part (lib/serial/page/model.ts) loaded on first use: once the page is up, SerialTool asks
// for it, and before anything else sees it the hub reads the kept captures, loggers and tiles through it (`adopt`), so
// whoever awaits `loadModel()` finds them read. Everything that changes those parts goes through it.
import type { SettingsHub } from '../../lib/serial/settings';
import { waits } from './waits';

export type Model = typeof import('../../lib/serial/page/model');

let mod: Model | null = null;
let pending: Promise<Model> | null = null;
let hubOf: SettingsHub | null = null;

/** The model part once loaded (null before). */
export const model = (): Model | null => mod;

/** The hub that reads its kept parts through the model when it arrives. */
export const modelHub = (hub: SettingsHub): void => {
  hubOf = hub;
};

export function loadModel(): Promise<Model> {
  if (!pending) {
    const w = waits.begin({ kind: 'model' });
    // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
    pending = (import('../../lib/serial/page/model') as Promise<Model>).then((m) => {
      if (hubOf) hubOf.adopt(m.CODECS, m.keptParts(hubOf.read));
      mod = m;
      return m;
    });
    pending.catch(() => {
      pending = null;
    }).finally(() => w.end());
  }
  return pending;
}
