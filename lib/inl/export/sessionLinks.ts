/**
 * K29 (BL723): a session opened on other logs than it was saved with. `sessionLinksLost` says which of its files are not
 * open, whether only its linked logs (reference, code, auxiliary) are among them, the session without the logs that are
 * not there, and the question for the visitor: which open log takes the place of each. `linksChosen` puts the answer
 * into the links. Nothing is linked here that was not chosen (components/Inl/SessionAsk.tsx).
 * K32: a missing log's own Steps and Levels settings are asked for too, and go to the log chosen in its place
 * (`takeOvers`, `ownChosen`), except a stage that log already has settings of its own for, unless the visitor says so.
 */
import type { OwnStages } from '../../../components/Inl/stageEdit';
import { withOwn, type OwnKey } from '../../../components/Inl/stageOps';
import type { InlEditState } from '../../../components/Inl/useInlSession';
import { EVERY, ownLinks, type LinkKind, type LogLinks } from '../../../components/Inl/links';
import { withoutRemoved } from '../removed';
import type { GroupEdit } from '../worker/protocol';
import type { SessionV1 } from './session';
import type { RenamedPart } from './sessionRename';

/** A log the session names, by its id there and its name. */
export interface NamedLog { id: string; name: string }

/** One link to choose a log for. */
export interface LostLink {
  /** The log it is a link of: a log that is open, one in `LinkAsk.hosts` that is not, or `EVERY`. */
  of: NamedLog;
  kind: LinkKind;
  was: NamedLog;
  /** Whether the log it pointed at is open (only its host is not): offered as it was. */
  open: boolean;
  /** The host's links in the session: how the reference was used, and whether a clock was fitted. */
  from: LogLinks;
}

/** K32: a log that is not open and the stages it has settings of its own for. */
export interface LostOwn { of: NamedLog; stages: OwnStages }

export interface LinkAsk {
  /** Logs with links (K32: or Steps and Levels settings) of their own that are not open: a log is chosen in their place first. */
  hosts: NamedLog[];
  links: LostLink[];
  /** K32: the Steps and Levels settings the logs that are not open have of their own. */
  own: LostOwn[];
}

export interface SessionFit {
  /** The session's files that are not open. */
  files: string[];
  /** Whether only linked logs are missing: the rest of the session is for the logs that are open. */
  onlyLinks: boolean;
  /** The session without the logs that are not open, and what named them. */
  session: SessionV1;
  ask: LinkAsk;
}

const KINDS: readonly LinkKind[] = ['reference', 'codeLog', 'auxiliary'];
const targetOf = (l: LogLinks, k: LinkKind): string | null => (k === 'reference' ? l.reference?.log ?? null : l[k]);
const fileOf = (part: string) => /^(.*):\d+:\d*$/.exec(part)?.[1] ?? part;

/** `missing`: `missingFiles` of the session; `s` already follows renamed files (`followRenamed`). */
export function sessionLinksLost(s: SessionV1, missing: readonly string[], open: ReadonlyArray<NamedLog>, parts: readonly RenamedPart[]): SessionFit {
  if (!missing.length) return { files: [], onlyLinks: false, session: s, ask: { hosts: [], links: [], own: [] } };
  const gone = new Set(missing);
  const have = new Set(parts.map((p) => p.id));
  const lostPart = (p: string) => !have.has(p) && gone.has(fileOf(p));
  const openIds = new Set(open.map((l) => l.id));
  // A log with a part that is open is there still, unless no open log has its id.
  const lost = s.logs.filter((l) => l.parts.some(lostPart) && (l.parts.every(lostPart) || !openIds.has(l.id)));
  const lostIds = new Set(lost.map((l) => l.id));
  // A renamed file's log goes by the name it is open under.
  const named = new Map([...open, ...s.logs].map((l) => [l.id, { id: l.id, name: s.edit.names[l.id] ?? l.name }]));
  const nameOf = (id: string): NamedLog => named.get(id) ?? { id, name: id };
  const all = Object.entries(s.edit.links ?? {});
  const links: LostLink[] = [];
  const hosts = new Map<string, NamedLog>();
  const targets = new Set<string>();
  for (const [host, l] of all) {
    for (const kind of KINDS) {
      const to = targetOf(l, kind);
      if (!to) continue;
      targets.add(to);
      if (!lostIds.has(host) && !lostIds.has(to)) continue;
      if (lostIds.has(host)) hosts.set(host, nameOf(host));
      links.push({ of: host === EVERY ? { id: EVERY, name: '' } : nameOf(host), kind, was: nameOf(to), open: !lostIds.has(to), from: l });
    }
  }
  // K32: a log with settings of its own that no link names is asked for as an analysed log is.
  const own = lost.flatMap((l): LostOwn[] => (s.edit.own?.[l.id] ? [{ of: nameOf(l.id), stages: s.edit.own[l.id] }] : []));
  for (const o of own) if (!targets.has(o.of.id)) hosts.set(o.of.id, o.of);
  const inPair = new Set(s.edit.pairs.flatMap((p) => [p.p, p.n]));
  const only = (l: SessionV1['logs'][number]) => targets.has(l.id) && !hosts.has(l.id) && !inPair.has(l.id) && l.parts.every(lostPart);
  const onlyLinks = missing.every((f) => {
    const of = s.logs.filter((l) => l.parts.some((p) => fileOf(p) === f));
    return of.length > 0 && of.every(only);
  });
  const edits = s.edit.edits.flatMap((e): GroupEdit[] => {
    if (e.kind === 'move') return lostPart(e.part) ? [] : [e];
    if (e.kind === 'split') return lostPart(e.at) ? [] : [e];
    if (e.kind === 'join') {
      const logs = e.logs.filter((id) => !lostIds.has(id));
      return logs.length > 1 ? [{ ...e, logs }] : [];
    }
    const left = e.parts.filter((p) => !lostPart(p));
    return left.length ? [{ ...e, parts: left, ...(e.open ? { open: e.open.filter((p) => !lostPart(p)) } : {}) }] : [];
  });
  const source = s.view.source !== null && lostIds.has(s.view.source) ? { source: null, pick: null } : {};
  return {
    files: [...missing], onlyLinks,
    session: { ...s, edit: { ...withoutRemoved(s.edit, lostIds), edits }, view: { ...s.view, ...source } },
    ask: { hosts: [...hosts.values()], links, own },
  };
}

/** The visitor's choices: the open log in place of each absent host, and the log for each link (`linkKey`); absent: left out. */
export interface AskAnswer {
  hosts: Readonly<Record<string, string>>;
  links: Readonly<Record<string, string>>;
  /** K32: whether a missing log's own settings of a stage go to the log in its place (`TakeOver.key`); absent: the default. */
  own?: Readonly<Record<string, boolean>>;
}

export const linkKey = (l: LostLink): string => `${l.kind}|${l.of.id}`;

/** The open log (or `EVERY`) whose link this is now; null while none is chosen for a host that is not there. */
export const hostNow = (ask: LinkAsk, l: LostLink, a: AskAnswer): string | null => (ask.hosts.some((h) => h.id === l.of.id) ? a.hosts[l.of.id] ?? null : l.of.id);

/**
 * `links` with the chosen logs linked. A link keeps how it was used (ratio or difference, match, largest gap, a fitted
 * clock); a typed clock offset was the other log's and starts from 0. A log is never linked to itself, and a choice that is
 * no longer open is left out. Null: nothing was chosen.
 */
export function linksChosen(links: Record<string, LogLinks> | undefined, ask: LinkAsk, a: AskAnswer, open: ReadonlySet<string>): Record<string, LogLinks> | null {
  let out: Record<string, LogLinks> | null = null;
  for (const l of ask.links) {
    const host = hostNow(ask, l, a);
    const to = a.links[linkKey(l)];
    if (!host || !to || to === host || !open.has(to) || (host !== EVERY && !open.has(host))) continue;
    out ??= { ...links };
    const same = to === l.was.id;
    const cur = ownLinks(out, host);
    if (l.kind === 'reference') {
      const { noRef: _n, ...rest } = cur;
      out[host] = { ...rest, reference: { ...l.from.reference!, log: to, ...(same ? {} : { offsetMs: 0 }) } };
    } else {
      const k = l.kind === 'codeLog' ? 'codeClock' : 'auxClock';
      const { [k]: _c, ...rest } = cur;
      const was = l.from[k];
      out[host] = { ...rest, [l.kind]: to, ...(was && (same || was.fit) ? { [k]: same ? was : { offsetMs: 0, fit: true } } : {}) };
    }
  }
  return out;
}

/** K32: one stage of a missing log's own settings, and the open log chosen in its place that may take them over. */
export interface TakeOver {
  key: string;
  from: NamedLog;
  to: string;
  stage: OwnKey;
  /** The chosen log already has settings of its own for the stage: kept, unless the visitor says otherwise. */
  taken: boolean;
  /** Whether it takes them over. */
  on: boolean;
}

/**
 * K32: what the logs chosen take over, in the order asked. Two missing logs may get the same log in their place: the first
 * one's settings go to it, and for the second it has settings of its own.
 */
export function takeOvers(own: InlEditState['own'], ask: LinkAsk, a: AskAnswer, open: ReadonlySet<string>): TakeOver[] {
  const out: TakeOver[] = [];
  const has = new Set(Object.entries(own ?? {}).flatMap(([id, o]) => Object.keys(o).map((k) => `${id}|${k}`)));
  for (const { of, stages } of ask.own) {
    const places = new Set<string>();
    if (a.hosts[of.id]) places.add(a.hosts[of.id]);
    for (const l of ask.links) {
      const host = hostNow(ask, l, a);
      const to = a.links[linkKey(l)];
      if (l.was.id === of.id && to && host && host !== to && (host === EVERY || open.has(host))) places.add(to);
    }
    for (const to of places) {
      if (!open.has(to)) continue;
      for (const stage of ['steps', 'levels'] as const) {
        if (!stages[stage]) continue;
        const key = `${of.id}|${to}|${stage}`;
        const taken = has.has(`${to}|${stage}`);
        const on = a.own?.[key] ?? !taken;
        if (on) has.add(`${to}|${stage}`);
        out.push({ key, from: of, to, stage, taken, on });
      }
    }
  }
  return out;
}

/** K32: `edit` with the settings of `takeOvers` that are on put in place; null: none is. */
export function ownChosen(edit: InlEditState, ask: LinkAsk, a: AskAnswer, open: ReadonlySet<string>): InlEditState | null {
  let out: InlEditState | null = null;
  for (const q of takeOvers(edit.own, ask, a, open)) {
    const v = ask.own.find((o) => o.of.id === q.from.id)?.stages[q.stage];
    if (q.on && v) out = withOwn(out ?? edit, q.to, q.stage, v);
  }
  return out;
}
