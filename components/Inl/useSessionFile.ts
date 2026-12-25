/**
 * L9a: opening a session file and a settings link (security.md S3; lib/inl/export/session.ts, loaded on first use).
 * A session is read and checked; when its files are open (matched by name among the opened parts) its hand edits
 * become one undo entry and its view (source, picked code) is shown, else the page says which files to open and
 * applies it once they are. A `#inl=` link in the address is read when the page opens: its stage settings are applied
 * to the files opened next, as one undo entry. Anything refused says why in the toolbar's message. K29: what applies
 * them is sessionApply.ts, loaded with the first one; it also asks for the linked logs that are not open (BL823).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { LinkSettings, SessionV1, SessionView } from '../../lib/inl/export/session';
import type * as SessionApply from './sessionApply';
import type { PendingSession, SessionAskState } from './sessionApply';
import type { InlSession } from './useInlSession';

type SessionModule = typeof import('../../lib/inl/export/session');
let mod: Promise<SessionModule> | null = null;
export function sessionModule(): Promise<SessionModule> {
  // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
  mod ??= import('../../lib/inl/export/session') as Promise<SessionModule>;
  return mod;
}

// @ts-expect-error -- as above.
const applyModule = () => import('./sessionApply') as Promise<typeof SessionApply>;

export interface ExportMessage {
  kind: 'info' | 'error';
  text: string;
  link?: string;
}

export function useSessionFile(x: InlSession, applyView: (v: SessionView, s: SessionV1) => void) {
  const { t } = useI18n();
  const [msg, setMsg] = useState<ExportMessage | null>(null);
  /** K29 (BL823): the question after a session opened on other logs (SessionAsk.tsx). */
  const [ask, setAsk] = useState<SessionAskState | null>(null);
  const pending = useRef<PendingSession | null>(null);
  const link = useRef<(LinkSettings & { m: typeof SessionApply }) | null>(null);
  const xRef = useRef(x);
  xRef.current = x;
  const viewRef = useRef(applyView);
  viewRef.current = applyView;

  const tryApply = useCallback(async (here = false) => {
    if (!pending.current || xRef.current.phase !== 'ready' || !xRef.current.logs) return;
    const m = await applyModule();
    const p = pending.current;
    const cur = xRef.current;
    if (!p || cur.phase !== 'ready' || !cur.logs) return;
    if (m.applyPending(p, cur, t, here, viewRef.current, (text) => setMsg({ kind: 'info', text }), setAsk, () => void tryRef.current(true))) pending.current = null;
  }, [t]);
  const tryRef = useRef(tryApply);
  tryRef.current = tryApply;

  // A settings link in the address: read once when the page opens.
  useEffect(() => {
    if (!/[#&]inl=/.test(location.hash)) return;
    void Promise.all([sessionModule(), applyModule()]).then(([m, am]) => {
      const r = m.parseLinkHash(location.hash);
      if (!r) return;
      if (r.ok === false) setMsg({ kind: 'error', text: t('inl.exp.linkBad', { why: r.why }) });
      else {
        link.current = { ...r.value, m: am };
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
    l.m.applyLinkTo(l, cur, t, (text) => setMsg({ kind: 'info', text }));
  };

  // Files opened: the link's settings, then a waiting session.
  useEffect(() => {
    if (x.phase === 'empty') setAsk(null);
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

  return { msg, setMsg, ask, setAsk, openSession, applySession };
}
