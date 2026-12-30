// The logger editor's Port field (U2b, R14, R15; D395, D397): the ports a logger can be made for or moved to, by
// D130's port key, in three groups: the ports open now, the kept port profiles (D57) not open, and the examples not
// open. A logger's own port that is none of these (a saved log's tab, a profile since dropped) is listed first so the
// field always shows what the logger has. Loaded with the editor only. Framework-free (portChoices.test.ts).

import type { PortRef } from '../../logging/page/loggers';
import { portKey } from './readingSettings';
import type { PortIds } from '../portRules';
import { portLabel } from '../usbNames';

export type PortGroup = 'open' | 'kept' | 'example' | 'other';

export interface PortChoice extends PortRef {
  group: PortGroup;
}

/** What the field needs of an open source (the page's SourceEntry). */
export interface ChoiceSource {
  kind: string;
  name: string;
  device?: string;
  file?: string;
  usb?: { vendorId?: number; productId?: number };
}

/** D130's key of a kept profile: the key its port has when it opens (the USB IDs; a Bluetooth port has none). */
export const profileKey = (ids: PortIds): string => portKey({ kind: 'port', usb: { vendorId: ids.usbVendorId, productId: ids.usbProductId } });

/**
 * The choices in order: open ports (saved logs' tabs left out: no logger runs over a finished file, D286), kept
 * profiles, examples; each key once. `current` (the logger's own port) is added as `other` when it is none of them.
 */
export function portChoices(
  sources: readonly ChoiceSource[],
  profiles: readonly { ids: PortIds; name: string }[],
  examples: readonly string[],
  exampleName: (id: string) => string,
  current?: PortRef,
): PortChoice[] {
  const out: PortChoice[] = [];
  const seen = new Set<string>();
  const add = (key: string, name: string, group: PortGroup) => {
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ key, name, group });
  };
  for (const s of sources) if (s.kind !== 'file') add(portKey(s), s.kind === 'device' && s.device ? exampleName(s.device) : s.name, 'open');
  for (const p of profiles) add(profileKey(p.ids), portLabel(p.ids, p.name), 'kept');
  for (const id of examples) add(`device:${id}`, exampleName(id), 'example');
  if (current && current.key && !seen.has(current.key)) out.unshift({ key: current.key, name: current.name || current.key, group: 'other' });
  return out;
}

/** The port a logger made with no port shown starts on (D397): the first open port, else the newest kept profile, else
 * the first example; the visitor sees it in the Port field and changes it there. */
export function defaultChoice(choices: readonly PortChoice[]): PortChoice | null {
  return choices.find((c) => c.group === 'open') ?? choices.find((c) => c.group === 'kept') ?? choices.find((c) => c.group === 'example') ?? null;
}
