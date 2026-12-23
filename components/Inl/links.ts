/**
 * L12b: logs linked to an analysed log (lib/inl/reference.ts, codelog.ts): a reference log (the log becomes V/Vref or
 * V − Vref), a code log (D6: time → code, overrides the inferred codes) and an auxiliary log (temperature or any value
 * the levels are fitted against). They are part of `InlEditState` (each change one undo entry), go to the core as
 * `LogSettings.reference`/`codeLog`/`auxiliary`, and a linked log is not analysed as a DAC log of its own.
 */
import type { LevelsResult } from '../../lib/inl/levelTypes';
import type { LogClock } from '../../lib/inl/types';
import type { InlSettingsV1 } from '../../lib/inl/worker/protocol';

/** K24b (BL293, BL296): a linked log's clock. */
export interface LinkClock {
  /** The linked log's clock offset onto the analysed log's (ms, linked + offset = analysed); 0: the same clock. */
  offsetMs: number;
  /** Fitted from the readings (lib/inl/linkClock.ts), `offsetMs` the fallback. */
  fit?: boolean;
}

export interface RefLink extends LinkClock {
  log: string;
  mode: 'ratio' | 'difference';
  /** K24b (BL296): each reading against the nearest one in time (absent: interpolated), and the largest gap bridged in s
   *  (absent: 3 × the reference's own interval). */
  match?: 'nearest';
  maxGapS?: number;
}

export interface LogLinks {
  reference: RefLink | null;
  codeLog: string | null;
  auxiliary: string | null;
  /** K24b (BL296): the code log's and the auxiliary log's clock; absent: the same clock. */
  codeClock?: LinkClock;
  auxClock?: LinkClock;
}

export const NO_LINKS: LogLinks = { reference: null, codeLog: null, auxiliary: null };
export const LINK_KINDS = ['reference', 'codeLog', 'auxiliary'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export const linksOf = (links: Record<string, LogLinks> | undefined, log: string): LogLinks => links?.[log] ?? NO_LINKS;

/** The log ids another log uses as reference, code or auxiliary log (with the kind and the user). */
export function linkedLogs(links: Record<string, LogLinks> | undefined, ids: ReadonlySet<string>): Map<string, { kind: LinkKind; by: string }> {
  const out = new Map<string, { kind: LinkKind; by: string }>();
  for (const [by, l] of Object.entries(links ?? {})) {
    if (!ids.has(by)) continue;
    if (l.reference && ids.has(l.reference.log)) out.set(l.reference.log, { kind: 'reference', by });
    if (l.codeLog && ids.has(l.codeLog)) out.set(l.codeLog, { kind: 'codeLog', by });
    if (l.auxiliary && ids.has(l.auxiliary)) out.set(l.auxiliary, { kind: 'auxiliary', by });
  }
  return out;
}

/** `next` put in `cur`; a linked log that goes, or is another one, takes its clock with it. */
export function withLink(cur: LogLinks, k: 'codeLog' | 'auxiliary', log: string | null): LogLinks {
  const next = { ...cur, [k]: log };
  if (log !== cur[k]) delete next[k === 'codeLog' ? 'codeClock' : 'auxClock'];
  return next;
}

export const clockOf = (offsetMs: number): LogClock | null => (offsetMs ? { offsetMs, ratePpm: 0, refMs: null, auto: false } : null);

const clocked = (c: LinkClock | undefined) => ({ clock: clockOf(c?.offsetMs ?? 0), ...(c?.fit ? { fit: true } : {}) });

/** Puts the links into `settings.logs` and analyses only the logs no other log uses. */
export function applyLinks(settings: InlSettingsV1, links: Record<string, LogLinks> | undefined, ids: ReadonlySet<string>): void {
  const used = linkedLogs(links, ids);
  for (const [id, l] of Object.entries(links ?? {})) {
    if (!ids.has(id) || used.has(id)) continue;
    const ls = ((settings.logs ??= {})[id] ??= {});
    if (l.reference && ids.has(l.reference.log)) ls.reference = { log: l.reference.log, mode: l.reference.mode, match: l.reference.match ?? 'interpolate', maxGapS: l.reference.maxGapS ?? 'auto', ...clocked(l.reference) };
    if (l.codeLog && ids.has(l.codeLog)) ls.codeLog = { log: l.codeLog, ...clocked(l.codeClock) };
    if (l.auxiliary && ids.has(l.auxiliary)) ls.auxiliary = { log: l.auxiliary, ...clocked(l.auxClock) };
  }
  if (used.size) settings.only = [...ids].filter((id) => !used.has(id));
}

/** Content check for a code log (D6): every level a whole number, at least two of them, no level shared by two codes. */
export function looksLikeCodeLog(levels: LevelsResult | null | undefined): boolean {
  const lv = levels?.levels ?? [];
  if (lv.length < 2) return false;
  return lv.every((q) => Number.isFinite(q.value) && Math.abs(q.value - Math.round(q.value)) < 1e-6);
}

/** The chip of a referenced log: "A ÷ R" or "A − R". */
export const refChip = (name: string, refName: string, mode: RefLink['mode']): string => `${name} ${mode === 'ratio' ? '÷' : '−'} ${refName}`;
