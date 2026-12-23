/**
 * L9a: opening a session file and a settings link (security.md S3; lib/inl/export/session.ts, loaded on first use).
 * A session is read and checked; when its files are open (matched by name among the opened parts) its hand edits
 * become one undo entry and its view (source, picked code) is shown, else the page says which files to open and
 * applies it once they are. A `#inl=` link in the address is read when the page opens: its stage settings are applied
 * to the files opened next, as one undo entry. Anything refused says why in the toolbar's message.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { LinkSettings, SessionV1, SessionView } from '../../lib/inl/export/session';
import { looksPlots, type InlSession } from './useInlSession';
import { viewsFrom } from '../../lib/inl/plot/view';
import { setViews } from './plotViews';
import { setHeadFlags } from './headState';
import { PAIR_SOURCE } from './resultSources';
import { applyCharts } from './chartView';

type SessionModule = typeof import('../../lib/inl/export/session');
let mod: Promise<SessionModule> | null = null;
export function sessionModule(): Promise<SessionModule> {
  // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
  mod ??= import('../../lib/inl/export/session') as Promise<SessionModule>;
  return mod;
}

export interface ExportMessage {
  kind: 'info' | 'error';
  text: string;
  link?: string;
}

export function useSessionFile(x: InlSession, applyView: (v: SessionView, s: SessionV1) => void) {
  const { t } = useI18n();
  const [msg, setMsg] = useState<ExportMessage | null>(null);
  const pending = useRef<{ s: SessionV1; name: string; label?: string; done?: string; dropped?: string[] } | null>(null);
  const link = useRef<(LinkSettings & { m: SessionModule }) | null>(null);
  const xRef = useRef(x);
  xRef.current = x;
  const viewRef = useRef(applyView);
  viewRef.current = applyView;

  const tryApply = useCallback(async () => {
    const p = pending.current;
    const cur = xRef.current;
    if (!p || cur.phase !== 'ready' || !cur.logs) return;
    const m = await sessionModule();
    const missing = m.missingFiles(p.s, cur.logs.parts);
    if (missing.length) {
      setMsg({ kind: 'info', text: t('inl.exp.sessionNeeds', { name: p.name, files: missing.join(', ') }) });
      return;
    }
    pending.current = null;
    // K24b (BL296): files renamed since are known by their content, and what was set for their logs follows them.
    p.s = m.followRenamed(p.s, cur.logs.parts, cur.logs.logs);
    // V4b-2 (D37): the file's looks and notes with its edits (one undo entry) and its views; a file without plots keeps
    // the page's looks.
    const sp = p.s.plots;
    const plots = sp ? { views: {}, looks: sp.looks, notes: sp.notes } : cur.edit.plots;
    // H2b (D43): the file's headline with its edits (a file without one keeps the page's); a reference to a source that
    // did not open is dropped, and every part left out is named.
    const hl = m.sessionHead(p.s, [PAIR_SOURCE, ...p.s.edit.pairs.flatMap((q) => q.as ?? []), ...cur.logs.logs.map((q) => q.id)]);
    const head = hl ? hl.head : cur.edit.head;
    cur.commit(p.label ?? t('inl.exp.undoSession', { name: p.name }), { ...m.remapEdit(p.s, cur.logs.parts), ...(plots ? { plots } : {}), ...(head ? { head } : {}) });
    if (hl) setHeadFlags({ collapsed: hl.collapsed, meter: hl.meter });
    if (sp) setViews(viewsFrom(sp.views));
    viewRef.current(p.s.view, p.s);
    const dropped = [...(p.dropped ?? []), ...(hl?.dropped ?? [])];
    const done = p.done ?? t('inl.exp.sessionApplied', { name: p.name });
    setMsg({ kind: 'info', text: dropped.length ? `${done} ${t('inl.head.droppedFile', { name: p.name, parts: dropped.join(', ') })}` : done });
  }, [t]);

  // A settings link in the address: read once when the page opens.
  useEffect(() => {
    if (!/[#&]inl=/.test(location.hash)) return;
    void sessionModule().then((m) => {
      const r = m.parseLinkHash(location.hash);
      if (!r) return;
      if (r.ok === false) setMsg({ kind: 'error', text: t('inl.exp.linkBad', { why: r.why }) });
      else {
        link.current = { ...r.value, m };
        setMsg({ kind: 'info', text: t('inl.exp.linkWaiting') });
        if (xRef.current.phase === 'ready') applyLink();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyLink = () => {
    const l = link.current;
    const cur = xRef.current;
    if (!l || cur.phase !== 'ready') return;
    link.current = null;
    const ids = cur.logs?.logs.map((q) => q.id) ?? [];
    const adc = l.m.adcFromLink(l.adc, ids, cur.edit.adc);
    // V4b-2: the link's hidden, shown and coloured traces over the page's looks (legend places kept); K12 (BL427): a
    // log's traces on the opened log of its key.
    const ll = l.m.linkLooksOn(l.looks, ids);
    const looks = ll ? looksPlots(l.m.withLinkLooks(cur.edit.plots?.looks ?? {}, ll)) : null;
    // K12 (BL277): each log's range, left-out stretches and visit edits, on the opened log of its key.
    // K27a (BL581): first the time corrections, which move what the page already holds; the link's ranges are on them.
    const edit = l.m.withTimes(cur.edit, cur.logs?.logs ?? [], l.m.timesFromLink(l, ids, cur.edit.times));
    const lg = l.logs ? l.m.logsFromLink(l.logs, ids, edit) : null;
    // K24c (BL256): the logs' own Steps and Levels settings come with the shared ones they differ from.
    const { own: _own, ...rest } = edit;
    const own = l.m.ownFromLink(l.own, ids);
    cur.commit(t('inl.exp.undoLink'), { ...rest, stages: l.stages, flagsIn: l.flagsIn, ...(own ? { own } : {}), ...(adc ? { adc } : {}), ...(looks ? { plots: { ...looks, notes: cur.edit.plots?.notes ?? {} } } : {}), ...(lg ? { selections: lg.selections, visitEdits: lg.visitEdits } : {}) });
    // K26a (BL589): the sender's chart switches (an older link has none and leaves the receiver's as they are).
    if (l.view) applyCharts({ link: true, ...Object.fromEntries(l.view.map((f) => [f, true])) });
    setMsg({ kind: 'info', text: lg?.missed ? t('inl.exp.linkLogsMissed', { n: lg.missed }) : t('inl.exp.linkApplied') });
  };

  // Files opened: the link's settings, then a waiting session.
  useEffect(() => {
    if (x.phase !== 'ready' || !x.logs) return;
    applyLink();
    void tryApply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x.phase, x.logs, tryApply]);

  /** A session file chosen (with data files or alone): checked, then applied when its files are open. */
  const openSession = useCallback(async (file: File, others: File[]) => {
    const m = await sessionModule();
    const r = file.size > m.SESSION_MAX_BYTES ? { ok: false as const, why: `the file is larger than ${m.SESSION_MAX_BYTES / 1024} kB` } : m.parseSession(await file.text());
    if (r.ok === false) {
      setMsg({ kind: 'error', text: t('inl.exp.sessionBad', { name: file.name, why: r.why }) });
      return;
    }
    pending.current = { s: r.value, name: file.name, ...(r.dropped?.length ? { dropped: r.dropped } : {}) };
    if (others.length) xRef.current.openFiles(others);
    else void tryApply();
    if (xRef.current.phase !== 'ready' && !others.length) {
      setMsg({ kind: 'info', text: t('inl.exp.sessionNeeds', { name: file.name, files: r.value.files.map((f) => f.name).join(', ') }) });
    }
  }, [t, tryApply]);

  /** L10: a checked session (from the recent logs) applied once its files are open, with its own undo label and message. */
  const applySession = useCallback((s: SessionV1, name: string, label?: string, done?: string) => {
    pending.current = { s, name, label, done };
    void tryApply();
  }, [tryApply]);

  return { msg, setMsg, openSession, applySession };
}
