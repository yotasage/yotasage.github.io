/**
 * L9a, K29: what puts a session file or a settings link on the open logs, loaded with the first session or link
 * (useSessionFile.ts). A session whose files are all open is applied as one undo entry. K29 (BL723): when only logs it
 * links to are missing, it is applied without those links and the visitor is asked which open log takes each place
 * (SessionAsk.tsx; K32: with the missing log's own Steps and Levels settings); when more is missing it waits for the files, and the visitor may use it on the open logs instead.
 */
import type { ComponentType } from 'react';
import { followRenamed, missingFiles, remapEdit, adcFromLink, linkLooksOn, logsFromLink, ownFromLink, sessionHead, timesFromLink, withLinkLooks, withTimes, type LinkSettings, type SessionV1, type SessionView } from '../../lib/inl/export/session';
import { sessionLinksLost, type LinkAsk } from '../../lib/inl/export/sessionLinks';
import { viewsFrom } from '../../lib/inl/plot/view';
import type { TFunc } from '../../lib/ui/i18n';
import { applyCharts } from './chartView';
import { setHeadFlags } from './headState';
import { setViews } from './plotViews';
import { PAIR_SOURCE } from './resultSources';
import SessionAsk from './SessionAsk';
import { looksPlots, type InlSession } from './useInlSession';

/** A session opened and not applied yet. */
export interface PendingSession {
  s: SessionV1;
  name: string;
  label?: string;
  done?: string;
  dropped?: string[];
}

/** What SessionAsk shows: the places to choose logs for, or (`files`) the files a waiting session needs. */
export interface SessionAskState {
  View: ComponentType<{ x: InlSession; ask: SessionAskState; onClose(): void }>;
  /** A new one for each question, so its choices start empty. */
  key: number;
  name: string;
  ask: LinkAsk;
  files: string[];
  /** Applies the waiting session to the logs that are open. */
  here?: () => void;
}

let asked = 0;

/** The pending session put on the open logs; false: it still waits for its files. `here`: on the logs that are open. */
export function applyPending(p: PendingSession, cur: InlSession, t: TFunc, here: boolean, applyView: (v: SessionView, s: SessionV1) => void, setMsg: (text: string) => void, setAsk: (a: SessionAskState | null) => void, useHere: () => void): boolean {
  const { parts, logs } = cur.logs!;
  const missing = missingFiles(p.s, parts);
  // K24b (BL296): files renamed since are known by their content, and what was set for their logs follows them.
  const fit = sessionLinksLost(followRenamed(p.s, parts, logs), missing, logs, parts);
  const base = { View: SessionAsk, key: ++asked, name: p.name };
  if (missing.length && !fit.onlyLinks && !here) {
    setMsg(t('inl.exp.sessionNeeds', { name: p.name, files: missing.join(', ') }));
    setAsk(logs.length ? { ...base, ask: { hosts: [], links: [], own: [] }, files: missing, here: useHere } : null);
    return false;
  }
  const s = fit.session;
  // V4b-2 (D37): the file's looks and notes with its edits (one undo entry) and its views; a file without plots keeps
  // the page's looks.
  const sp = s.plots;
  const plots = sp ? { views: {}, looks: sp.looks, notes: sp.notes } : cur.edit.plots;
  // H2b (D43): the file's headline with its edits (a file without one keeps the page's); a reference to a source that
  // did not open is dropped, and every part left out is named.
  const hl = sessionHead(s, [PAIR_SOURCE, ...s.edit.pairs.flatMap((q) => q.as ?? []), ...logs.map((q) => q.id)]);
  const head = hl ? hl.head : cur.edit.head;
  cur.commit(p.label ?? t('inl.exp.undoSession', { name: p.name }), { ...remapEdit(s, parts), ...(plots ? { plots } : {}), ...(head ? { head } : {}) });
  if (hl) setHeadFlags({ collapsed: hl.collapsed, meter: hl.meter });
  if (sp) setViews(viewsFrom(sp.views));
  applyView(s.view, s);
  const dropped = [...(p.dropped ?? []), ...(hl?.dropped ?? [])];
  const done = p.done ?? t('inl.exp.sessionApplied', { name: p.name });
  setMsg(dropped.length ? `${done} ${t('inl.head.droppedFile', { name: p.name, parts: dropped.join(', ') })}` : done);
  setAsk(fit.ask.links.length || fit.ask.hosts.length ? { ...base, ask: fit.ask, files: [] } : null);
  return true;
}

/** A settings link's settings put on the open logs, as one undo entry. */
export function applyLinkTo(l: LinkSettings, cur: InlSession, t: TFunc, setMsg: (text: string) => void): void {
  const ids = cur.logs?.logs.map((q) => q.id) ?? [];
  const adc = adcFromLink(l.adc, ids, cur.edit.adc);
  // V4b-2: the link's hidden, shown and coloured traces over the page's looks (legend places kept); K12 (BL427): a
  // log's traces on the opened log of its key.
  const ll = linkLooksOn(l.looks, ids);
  const looks = ll ? looksPlots(withLinkLooks(cur.edit.plots?.looks ?? {}, ll)) : null;
  // K12 (BL277): each log's range, left-out stretches and visit edits, on the opened log of its key.
  // K27a (BL581): first the time corrections, which move what the page already holds; the link's ranges are on them.
  const edit = withTimes(cur.edit, cur.logs?.logs ?? [], timesFromLink(l, ids, cur.edit.times));
  const lg = l.logs ? logsFromLink(l.logs, ids, edit) : null;
  // K24c (BL256): the logs' own Steps and Levels settings come with the shared ones they differ from.
  const { own: _own, ...rest } = edit;
  const own = ownFromLink(l.own, ids);
  cur.commit(t('inl.exp.undoLink'), { ...rest, stages: l.stages, flagsIn: l.flagsIn, ...(own ? { own } : {}), ...(adc ? { adc } : {}), ...(looks ? { plots: { ...looks, notes: cur.edit.plots?.notes ?? {} } } : {}), ...(lg ? { selections: lg.selections, visitEdits: lg.visitEdits } : {}) });
  // K26a (BL589): the sender's chart switches (an older link has none and leaves the receiver's as they are).
  if (l.view) applyCharts({ link: true, ...Object.fromEntries(l.view.map((f) => [f, true])) });
  setMsg(lg?.missed ? t('inl.exp.linkLogsMissed', { n: lg.missed }) : t('inl.exp.linkApplied'));
}
