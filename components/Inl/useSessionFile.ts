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
import type { InlSession } from './useInlSession';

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

export function useSessionFile(x: InlSession, applyView: (v: SessionView) => void) {
  const { t } = useI18n();
  const [msg, setMsg] = useState<ExportMessage | null>(null);
  const pending = useRef<{ s: SessionV1; name: string; label?: string; done?: string } | null>(null);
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
    cur.commit(p.label ?? t('inl.exp.undoSession', { name: p.name }), m.remapEdit(p.s, cur.logs.parts));
    viewRef.current(p.s.view);
    setMsg({ kind: 'info', text: p.done ?? t('inl.exp.sessionApplied', { name: p.name }) });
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
    const adc = l.m.adcFromLink(l.adc, cur.logs?.logs.map((q) => q.id) ?? [], cur.edit.adc);
    cur.commit(t('inl.exp.undoLink'), { ...cur.edit, stages: l.stages, flagsIn: l.flagsIn, ...(adc ? { adc } : {}) });
    setMsg({ kind: 'info', text: t('inl.exp.linkApplied') });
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
    pending.current = { s: r.value, name: file.name };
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
