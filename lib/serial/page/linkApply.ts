// Settings in a link on the page (S5d3, D33, D108, D245–D248): the shown port's setup as a link (`linkOf`: its example
// or port profile, the loggers of that port, its macros and view filters, every colour rule, the tiles of those
// loggers), and a decoded link as a Session (`sessionOfLink`), so a link goes through the session's own checks
// (sessionApply.ts: the trial, withoutRunaways, the review, planOpen as one undo entry). Framework-free (Node tests in
// linkApply.test.ts).

import type { DeviceId } from '../devices';
import { defaultProfile, type PortProfile } from '../profiles';
import { captureValues } from '../../logging/page/captureList';
import { linkProfileOf, type LinkSetup } from './link';
import { emptySession, type FilterSpec, type Session } from './session';
import type { SessionParts } from './sessionApply';

/** The tab the link is made from: its source id, D130's port key, its example or its port's profile. */
export interface LinkShown {
  id: string;
  key: string;
  device?: DeviceId;
  profile: PortProfile | null;
}

/** The macro set's key of a shown tab (a profile's id, else its port key). */
const macroKey = (s: LinkShown): string => (s.profile ? s.profile.id : s.key);

/** The shown tab's setup as a link (D245); with no tab, every logger and no port. */
export function linkOf(parts: SessionParts, shown: LinkShown | null): LinkSetup {
  const loggers = parts.loggers.list.filter((e) => !shown || e.port === shown.key);
  // V2a (D568): the tiles of the shown port, and the captures those tiles and loggers use
  const tiles = parts.tiles.list.filter((t) => t.kind !== 'value' || !shown || t.port === shown.key);
  const used = new Set<string>([...loggers.flatMap((e) => e.values ?? []), ...tiles.flatMap((t) => (t.kind === 'value' ? [t.value] : []))]);
  const setup: LinkSetup = {
    loggers: loggers.map((e) => e.spec),
    colours: parts.rules.list.slice(),
    macros: shown ? (parts.macros.sets[macroKey(shown)] ?? []).slice() : [],
    tiles,
    filters: [],
  };
  const captures = parts.captures.list.filter((c) => captureValues(c).some((v) => used.has(v.name)));
  if (captures.length) setup.captures = captures;
  for (const e of loggers) if (e.values) (setup.picks ??= {})[e.spec.name] = { values: e.values, ...(e.headers ? { headers: e.headers } : {}) };
  if (shown?.device) setup.example = shown.device;
  else if (shown?.profile) setup.profile = linkProfileOf(shown.profile);
  for (const f of shown ? parts.filters.by[shown.id] ?? [] : []) {
    if (!f.text) continue;
    const x: FilterSpec = { text: f.text, regex: f.regex, caseSensitive: f.caseSensitive, mode: f.mode, source: '' };
    if (!f.on) x.on = false;
    setup.filters.push(x);
  }
  return setup;
}

/**
 * A decoded link as a Session (D246): an example becomes its source; a profile becomes a port profile (its id from its
 * device IDs, as the page's own; one for any port gets `link:any`) applied when such a port is connected, never opened
 * by itself; loggers come "on" (the review's "Start the loggers that were on" decides) on the example's port, the
 * profile's port, or (neither) the page's shown port at Open; macros go to the example's or profile's set; filters
 * apply to the example's or profile's port (`fallbackKey`, the shown port, when the link has neither).
 */
export function sessionOfLink(setup: LinkSetup, fallbackKey: string | null, now = Date.now()): Session {
  const s = emptySession();
  let key: string | null = null;
  let macros: string | null = null;
  if (setup.example) {
    s.sources.push({ kind: 'device', device: setup.example });
    key = `device:${setup.example}`;
    macros = key;
  } else if (setup.profile) {
    const lp = setup.profile;
    const base = defaultProfile(lp.ids ?? {}, now);
    const p: PortProfile = {
      ...base, id: lp.ids ? base.id : 'link:any', name: lp.name, settings: { ...lp.settings }, dtr: lp.dtr, rts: lp.rts,
      pacing: { ...lp.pacing }, lineEnd: lp.lineEnd, connectCommands: lp.connectCommands.slice(), connectDelay: lp.connectDelay,
    };
    s.profiles.push(p);
    macros = p.id;
    if (lp.ids) {
      const h = (n?: number) => (n === undefined ? 'x' : n.toString(16).padStart(4, '0'));
      key = `usb:${h(lp.ids.usbVendorId)}-${h(lp.ids.usbProductId)}`;
    }
  }
  s.loggers = setup.loggers.map((spec) => ({ ...(key ? { spec, on: true, port: key, portName: setup.example ?? setup.profile?.name ?? '' } : { spec, on: true }), ...setup.picks?.[spec.name] }));
  s.captures = setup.captures ?? [];
  if (macros && setup.macros.length) s.macros.push([macros, setup.macros]);
  else if (!macros && setup.macros.length && fallbackKey) s.macros.push([fallbackKey, setup.macros]);
  s.colours = setup.colours;
  const fk = key ?? fallbackKey;
  // a link is the shown port's setup: its port tiles go to the link's port (D568)
  s.tiles = setup.tiles.map((t) => (fk && t.kind === 'value' && 'port' in t ? { ...t, port: fk, portName: key ? setup.example ?? setup.profile?.name ?? t.portName : t.portName } : t));
  s.filters = fk ? setup.filters.map((f) => ({ ...f, source: fk })) : setup.filters.slice();
  return s;
}
