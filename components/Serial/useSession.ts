// Sessions, saving and recovery on the page (S5e2, D7, D28, D107, D195–D209): Save session (the setup as a
// `.serial.json`), Open session (read, every regex tried in the D45 trial worker, a review of what came and what will
// start, send and repeat, then one undo entry through the hub; sources reopened, ports by profile through D27's path),
// Save the terminal (saveTerminal.ts), and the offer on load of the logs an earlier visit left (interrupted or unsaved:
// finished in the folder by itself when it is ready, else "Save what was kept", Download, Dismiss; each offered once).
// The session's logic is in lib/serial/page/sessionApply.ts and lib/logging/page/recoverOffer.ts, loaded on first use.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import type { DeviceId } from '../../lib/serial/devices';
import type { SourceMirror } from '../../lib/serial/mirror';
import { portKey } from '../../lib/serial/page/readingSettings';
import { lateRows, LOOK_AGAIN_MS, offerKind, offerRows, readSeen, writeSeen, type OfferKind } from '../../lib/logging/page/recoverOffer';
import type { Problem, Session } from '../../lib/serial/page/session';
import type { OpenSource, Runaway, SessionParts, SessionSummary } from '../../lib/serial/page/sessionApply';
import type { UndoHistory } from '../../lib/serial/page/undo';
import type { Settings, SettingsHub } from '../../lib/serial/settings';
import type { TimeStyle } from '../../lib/serial/view/time';
import type { TFunc } from '../../lib/ui/i18n';
import { CURATED_SWATCHES } from '../../lib/ui/swatches';
import type { LogRow } from '../../lib/logging/page/logs';
import type { PortsApi } from './usePorts';
import type { Loggers } from './useLoggers';
import type { Reading } from './useReading';
import type { SourceEntry } from './types';
import { pickSave, saveTerminal, writeOut } from './saveTerminal';
import { waits } from './waits';
import { loadModel } from './modelLoad';

type SessionModule = typeof import('../../lib/serial/page/session');
type ApplyModule = typeof import('../../lib/serial/page/sessionApply');
type TrialModule = typeof import('../../lib/logging/worker/spawnTrial');
type LinkModule = typeof import('../../lib/serial/page/link');
type LinkApplyModule = typeof import('../../lib/serial/page/linkApply');
// @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
const loadSession = () => import('../../lib/serial/page/session') as Promise<SessionModule>;
// @ts-expect-error -- as above
const loadApply = () => import('../../lib/serial/page/sessionApply') as Promise<ApplyModule>;
// @ts-expect-error -- as above
const loadTrial = () => import('../../lib/logging/worker/spawnTrial') as Promise<TrialModule>;
// @ts-expect-error -- as above
const loadLink = () => import('../../lib/serial/page/link') as Promise<LinkModule>;
// @ts-expect-error -- as above
const loadLinkApply = () => import('../../lib/serial/page/linkApply') as Promise<LinkApplyModule>;

/** S5d3: the address's hash without the settings link (a reload then does not ask again, D247). */
function clearLinkHash(): void {
  const h = window.location.hash;
  if (!/(^#|&)cfg=/.test(h)) return;
  const rest = h.replace(/^#/, '').split('&').filter((p) => p !== '' && !p.startsWith('cfg=')).join('&');
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${rest ? `#${rest}` : ''}`);
}

const PALETTE = CURATED_SWATCHES.map((s) => s.hex);
/** Newest lines of each open port the trial runs the file's patterns over (with STRESS_LINES), at most this many in all. */
const TRIAL_LINES = 200;
const PARTS: readonly (keyof SessionParts)[] = ['ports', 'macros', 'rules', 'tiles', 'loggers', 'filters', 'view', 'captures'];

export interface SessionDeps {
  t: TFunc;
  hub: SettingsHub;
  settings: Settings;
  history: UndoHistory;
  clientRef: MutableRefObject<SerialClient | null>;
  sources: readonly SourceEntry[];
  mirrors: Readonly<Record<string, SourceMirror>>;
  active: string | null;
  mirror: SourceMirror | null;
  lo: Loggers;
  rd: Reading;
  ports: PortsApi;
  openExample: (d: DeviceId) => Promise<void>;
  say: (text: string, kind?: 'info' | 'error') => void;
  /** The page's start (the zero of relative times). */
  start: number;
}

/** The review shown before an opened file runs anything (D198). */
export interface Review {
  name: string;
  saved: string;
  /** Null while the trial runs. */
  session: Session | null;
  problems: Problem[];
  summary: SessionSummary | null;
  trial: { n: number; done: number; untried: boolean };
  startLoggers: boolean;
}

/** One offered log and what became of it (D195). */
export interface Offer {
  row: LogRow;
  kind: OfferKind;
  state: 'idle' | 'saving' | 'saved' | 'failed';
}

/** The logs already offered back (their rows' keys). */
const SEEN_KEY = 'serial.recoverSeen';

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function safeSet(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    // private mode or full: offered again next time
  }
}

export function useSession(d: SessionDeps) {
  const { t, hub, history, lo, say } = d;
  const dRef = useRef(d);
  dRef.current = d;
  const [review, setReview] = useState<Review | null>(null);
  const reviewSeq = useRef(0);
  const lastText = useRef('');

  const openSources = useCallback((): OpenSource[] => dRef.current.sources.flatMap((s) => (s.kind === 'file' ? [] : [{
    id: s.id, kind: s.kind, device: s.device, key: portKey(s), profile: s.kind === 'port' ? dRef.current.ports.profileOf(s)?.id ?? null : null,
  }])), []);
  /** S5d3: the review came from a settings link (its hash is cleared once the review closes). */
  const fromLink = useRef(false);

  // --- Save session -------------------------------------------------------------------------------------------------
  const sessionText = useCallback(async (): Promise<string> => {
    const [ss, ap] = await Promise.all([loadSession(), loadApply()]);
    return ss.writeSession(ap.sessionOf(hub.get(), openSources()));
  }, [hub, openSources]);

  /** Call it first thing in the click (the save picker needs it). */
  const saveSession = useCallback(async () => {
    const wall = Date.now();
    const d2 = new Date(wall);
    const p = (n: number) => String(n).padStart(2, '0');
    const name = `serial-${d2.getFullYear()}-${p(d2.getMonth() + 1)}-${p(d2.getDate())}-${p(d2.getHours())}${p(d2.getMinutes())}.serial.json`;
    const handle = await pickSave(name, t('serialSession.menu'), 'application/json', '.json');
    if (handle === null) return;
    const w = waits.begin({ kind: 'session.write', name });
    try {
      const text = await sessionText();
      lastText.current = text;
      await writeOut(handle, new Blob([text], { type: 'application/json' }), name);
      say(t('serialSession.saved', { name }));
    } catch (e) {
      say(t('serialSession.saveFailed', { name, message: errText(e) }), 'error');
    } finally {
      w.end();
    }
  }, [say, sessionText, t]);

  // --- Open session: read, try, review ------------------------------------------------------------------------------
  const openText = useCallback(async (text: string, name: string) => {
    const seq = ++reviewSeq.current;
    const [ss, ap] = await Promise.all([loadSession(), loadApply()]);
    const r = ss.readSession(text);
    if (r.error) {
      say(t(`serialSession.err.${r.error}`, { name }), 'error');
      return;
    }
    fromLink.current = false;
    await trialReview(seq, ap, r.session, r.problems, name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [say, t]);

  /** The session's checks for a file or a link (D197, D246): every pattern in the trial worker, then the review. */
  const trialReview = async (seq: number, ap: ApplyModule, session: Session, problems: Problem[], name: string) => {
    const r = { session, problems };
    const pats = ap.sessionPatterns(r.session);
    const base: Review = { name, saved: r.session.saved, session: null, problems: r.problems, summary: null, trial: { n: pats.length, done: 0, untried: false }, startLoggers: true };
    setReview(base);
    // D197: every pattern in the throwaway trial worker over the open ports' newest lines and the stress lines
    const lines: string[] = [...ap.STRESS_LINES];
    for (const m of Object.values(dRef.current.mirrors)) {
      for (let n = Math.max(m.first, m.end - TRIAL_LINES); n < m.end && lines.length < TRIAL_LINES + ap.STRESS_LINES.length; n++) if (m.has(n)) lines.push(m.text(n));
    }
    const hits: Runaway[] = [];
    let untried = false;
    if (pats.length) {
      const sp = await loadTrial();
      const w = waits.begin({ kind: 'session.trial' });
      try {
        for (let i = 0; i < pats.length; i++) {
          if (seq !== reviewSeq.current) return;
          const p = pats[i];
          const res = await sp.trialRegex(p.pattern, p.flags, lines, { mode: 'first' });
          if (res.kind === 'timeout') hits.push({ ...p, kind: 'runaway', ms: res.ms });
          else if (res.kind === 'error') hits.push({ ...p, kind: 'regex', ms: 0, message: res.message });
          else if (res.kind === 'untried') untried = true;
          w.progress((i + 1) / pats.length, { n: i + 1, of: pats.length, unit: 'items' });
          setReview((rv) => (rv && seq === reviewSeq.current ? { ...rv, trial: { n: pats.length, done: i + 1, untried } } : rv));
        }
      } finally {
        w.end();
      }
    }
    if (seq !== reviewSeq.current) return;
    const kept = ap.withoutRunaways(r.session, hits);
    setReview((rv) => (rv && seq === reviewSeq.current ? {
      ...rv, session: kept.session, problems: [...r.problems, ...kept.problems], summary: ap.sessionSummary(kept.session, rv.startLoggers), trial: { n: pats.length, done: pats.length, untried },
    } : rv));
  };

  // --- Settings in a link (S5d3, D33, D108, D245–D249) -----------------------------------------------------------------
  const lastLink = useRef<{ url?: string; error?: string; length: number } | null>(null);
  /** Opens `#cfg=…` through the session's checks; nothing runs before the review's Open. */
  const openLink = useCallback(async (hash: string) => {
    const lk = await loadLink();
    const v = lk.linkValue(hash);
    if (v === null) return;
    const seq = ++reviewSeq.current;
    const r = await lk.decodeLink(hash);
    if (r.error) {
      clearLinkHash();
      if (r.error !== 'none') say(t(`serialFiles.link.err.${r.error}`, { n: v.length.toLocaleString(), max: lk.MAX_LINK.toLocaleString() }), 'error');
      return;
    }
    const [ap, la] = await Promise.all([loadApply(), loadLinkApply()]);
    const D = dRef.current;
    const sh = D.sources.find((x) => x.id === D.active);
    fromLink.current = true;
    await trialReview(seq, ap, la.sessionOfLink(r.setup, sh && sh.kind !== 'file' ? portKey(sh) : null), r.problems, t('serialFiles.link.name'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [say, t]);

  /** "Copy settings link": the shown tab's setup in the address (D245); too long: says so with its length. */
  const copyLink = useCallback(async () => {
    const [lk, la] = await Promise.all([loadLink(), loadLinkApply()]);
    const D = dRef.current;
    const sh = D.sources.find((x) => x.id === D.active);
    const shown = sh && sh.kind !== 'file' ? { id: sh.id, key: portKey(sh), device: sh.device, profile: sh.kind === 'port' ? D.ports.profileOf(sh) : null } : null;
    const enc = await lk.encodeLink(la.linkOf(hub.get(), shown));
    if ('length' in enc) {
      lastLink.current = { error: enc.error, length: enc.length };
      say(t('serialFiles.link.tooLong', { n: enc.length.toLocaleString(), max: lk.MAX_LINK.toLocaleString() }), 'error');
      return;
    }
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}${lk.withLink('', enc.value)}`;
    lastLink.current = { url, length: enc.value.length };
    try {
      await navigator.clipboard.writeText(url);
      say(t('serialFiles.link.copied', { n: url.length.toLocaleString() }));
    } catch {
      window.history.replaceState(window.history.state, '', url);
      say(t('serialFiles.link.shown', { n: url.length.toLocaleString() }));
    }
  }, [hub, say, t]);

  // A link in the address on load, or pasted into it later.
  useEffect(() => {
    const look = () => {
      if (!fromLink.current && /(^#|&)cfg=/.test(window.location.hash)) void openLink(window.location.hash);
    };
    look();
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, [openLink]);

  const openFile = useCallback(async (file: File) => {
    const w = waits.begin({ kind: 'session.read', name: file.name });
    let text: string;
    try {
      if (file.size > 8 * 1024 * 1024) {
        say(t('serialSession.err.too-large', { name: file.name }), 'error');
        return;
      }
      text = await file.text();
    } catch (e) {
      say(t('serialSession.readFailed', { name: file.name, message: errText(e) }), 'error');
      return;
    } finally {
      w.end();
    }
    await openText(text, file.name);
  }, [openText, say, t]);

  const setStartLoggers = useCallback((on: boolean) => {
    void loadApply().then((ap) => setReview((rv) => (rv ? { ...rv, startLoggers: on, summary: rv.session ? ap.sessionSummary(rv.session, on) : rv.summary } : rv)));
  }, []);

  const cancelReview = useCallback(() => {
    reviewSeq.current++;
    setReview(null);
    if (fromLink.current) clearLinkHash();
    fromLink.current = false;
  }, []);

  /** The plan's own left-outs (a logger without a port, a filter of a port not open), for the review. */
  const [planProblems, setPlanProblems] = useState<Problem[]>([]);
  useEffect(() => {
    const s = review?.session;
    if (!s) {
      setPlanProblems([]);
      return;
    }
    let gone = false;
    void loadApply().then((ap) => {
      if (gone) return;
      const D = dRef.current;
      const sh = D.sources.find((x) => x.id === D.active);
      setPlanProblems(ap.planOpen(s, hub.get(), { open: openSources(), fallback: sh ? { key: portKey(sh), name: sh.name } : null, startLoggers: true, palette: PALETTE }).problems);
    });
    return () => {
      gone = true;
    };
  }, [review?.session, hub, openSources]);

  /** Applies the reviewed session: the hub's parts as one undo entry (D200), then the sources (not undone: connects never are). */
  const confirm = useCallback(async () => {
    const rv = review;
    if (!rv?.session) return;
    // V2a (D560): the kept parts are read before the file's replace them
    const [ap] = await Promise.all([loadApply(), loadModel()]);
    const D = dRef.current;
    const sh = D.sources.find((x) => x.id === D.active);
    const plan = ap.planOpen(rv.session, hub.get(), { open: openSources(), fallback: sh ? { key: portKey(sh), name: sh.name } : null, startLoggers: rv.startLoggers, palette: PALETTE });
    const now = hub.get();
    const before = Object.fromEntries(PARTS.map((k) => [k, now[k]])) as SessionParts;
    const after = plan.after;
    const put = (v: SessionParts) => {
      for (const k of PARTS) hub.restore(k, v[k] as never);
    };
    put(after);
    history.push({ label: t('serialSession.undo.open', { name: rv.name }), undo: () => put(before), redo: () => put(after) });
    history.seal();
    setReview(null);
    if (fromLink.current) clearLinkHash();
    fromLink.current = false;
    say(t('serialSession.opened', { name: rv.name }));
    for (const dev of plan.examples) await D.openExample(dev);
    if (plan.ports.length) await D.ports.reopenProfiles(plan.ports);
  }, [history, hub, openSources, review, say, t]);

  // --- Save the terminal ----------------------------------------------------------------------------------------------
  const saveLines = useCallback((filtered: boolean, withTimes: boolean) => {
    const D = dRef.current;
    const m = D.mirror;
    const src = D.sources.find((x) => x.id === D.active);
    if (!m || !src) return;
    const v = D.settings.view;
    const time: TimeStyle | null = withTimes ? { form: v.time === 'off' ? 'absolute' : v.time, decimals: v.decimals, date: v.date, start: D.start } : null;
    void saveTerminal({ mirror: m, client: D.clientRef.current, filter: filtered ? D.rd.filterHandle() : null, time, port: src.name, cleared: t('serial.term.cleared'), t, say });
  }, [say, t]);

  // --- Recovery on load (D195, D196) ------------------------------------------------------------------------------------
  const logs = lo.logs;
  const scanAsked = useRef(false);
  useEffect(() => {
    if (!logs.checked || scanAsked.current) return;
    scanAsked.current = true;
    void logs.scan();
  }, [logs, logs.checked]);
  const [offered, setOffered] = useState<string[] | null>(null);
  const [states, setStates] = useState<Record<string, Offer['state']>>({});
  // BL841: the look a log is offered at: the first, then up to LOOK_AGAIN_MS.length more while another session is held (a
  // tab that has just died can hold its lock a moment longer). `was`: the sessions held at the look before.
  const look = useRef<{ n: number; was: readonly string[] | null }>({ n: 0, was: null });
  useEffect(() => {
    if (!logs.scanned) return;
    const { n, was } = look.current;
    if (was === logs.others || (was !== null && was.length === 0)) return;
    const seen = readSeen(safeGet(SEEN_KEY));
    const keys = (was === null ? offerRows(logs.rows, new Set(seen)) : lateRows(logs.rows, was, logs.others, new Set(seen))).map((r) => r.key);
    if (was === null || keys.length) setOffered((xs) => [...(xs ?? []), ...keys]);
    if (keys.length) safeSet(SEEN_KEY, writeSeen([...seen, ...keys]));
    look.current.was = n < LOOK_AGAIN_MS.length ? logs.others : [];
  }, [logs.rows, logs.scanned, logs.others]);
  useEffect(() => {
    if (!logs.scanned || logs.others.length === 0 || look.current.n >= LOOK_AGAIN_MS.length) return undefined;
    const id = setTimeout(() => {
      look.current.n++;
      void logs.scan();
    }, LOOK_AGAIN_MS[look.current.n]);
    return () => clearTimeout(id);
  }, [logs.scanned, logs.others, logs.scan]);
  const offers: Offer[] = useMemo(() => (offered ?? []).flatMap((k) => {
    const row = logs.rows.find((r) => r.key === k);
    return row ? [{ row, kind: offerKind(row, logs.folder.kind, logs.canPick), state: states[k] ?? 'idle' }] : [];
  }), [offered, logs.rows, logs.folder.kind, logs.canPick, states]);

  const keep = useCallback(async (o: Offer) => {
    setStates((s) => ({ ...s, [o.row.key]: 'saving' }));
    const ok = await dRef.current.lo.logs.save(o.row);
    setStates((s) => ({ ...s, [o.row.key]: ok ? 'saved' : 'failed' }));
    if (ok) void dRef.current.lo.logs.scan();
  }, []);
  // "Resumed": a folder logger's file is finished in a ready folder without a click
  useEffect(() => {
    for (const o of offers) if (o.kind === 'resume' && o.state === 'idle' && o.row.status !== 'folder') void keep(o);
  }, [offers, keep]);
  const dismiss = useCallback((key: string) => setOffered((xs) => (xs ? xs.filter((k) => k !== key) : xs)), []);

  // The harness's handle.
  const apiRef = useRef({ sessionText, openText, confirm, review, offers, planProblems, copyLink, openLink });
  apiRef.current = { sessionText, openText, confirm, review, offers, planProblems, copyLink, openLink };
  useEffect(() => {
    (window as unknown as { __serialSession?: unknown }).__serialSession = {
      text: () => apiRef.current.sessionText(),
      open: (text: string, name = 'test.serial.json') => apiRef.current.openText(text, name),
      confirm: () => apiRef.current.confirm(),
      review: () => apiRef.current.review,
      offers: () => apiRef.current.offers.map((o) => ({ key: o.row.key, kind: o.kind, state: o.state, status: o.row.status, target: o.row.entry.target, dest: o.row.entry.dest, parts: o.row.entry.parts })),
      lastText: () => lastText.current,
      copyLink: () => apiRef.current.copyLink().then(() => lastLink.current),
      openLink: (hash: string) => apiRef.current.openLink(hash),
    };
  }, []);

  return {
    saveSession, openFile, openText, openLink, copyLink, review, planProblems, setStartLoggers, cancelReview, confirm, saveLines,
    offers, keep, dismiss, download: logs.download, folder: logs.folder, canPick: logs.canPick, chooseFolder: logs.choose,
  };
}

export type SessionApi = ReturnType<typeof useSession>;
