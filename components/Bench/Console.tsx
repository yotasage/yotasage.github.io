import React, { useEffect, useId, useRef, useState } from 'react';
import { type Answer, ConsoleMemory, pageRefusal, recall, whyOf } from '../../lib/bench/view/console';
import type { BenchClient } from '../../lib/bench/worker/client';
import { errorText, type InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import HelpNote from './frame/HelpNote';
import { instName } from './Nickname';

/** The lines sent and the answers shown, per instrument, for the visit: a card turned over or the details opened
 * again find them as they were (D64: Up/Down recall is page memory). */
const MEMORY = new ConsoleMemory();

const clock = (t: number): string => {
  const d = new Date(t);
  const p = (n: number, w = 2): string => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

/**
 * The console (K3, D64) on a card's back and in the bench view's details: one read-only query per line. A line the
 * gate refuses whatever the instrument is refused here and never posted; the worker says whether the query is on
 * this instrument's list, and its reason is shown in words, the line kept for editing. The wait is the worker's
 * `console` busy line, which the card and the front show.
 */
export default function Console({ inst, client }: { inst: InstrumentView; client: BenchClient }) {
  const { t } = useI18n();
  const id = useId();
  const key = inst.key;
  const [line, setLine] = useState('');
  const [answers, setAnswers] = useState<readonly Answer[]>(() => MEMORY.shown(key));
  const [said, setSaid] = useState<{ sent: boolean; text: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const at = useRef(-1);
  const draft = useRef('');
  const list = useRef<HTMLOListElement | null>(null);
  useEffect(() => {
    if (list.current !== null) list.current.scrollTop = list.current.scrollHeight;
  }, [answers]);
  const linked = inst.status === 'connected' || inst.status === 'starting';

  const send = (e: React.FormEvent): void => {
    e.preventDefault();
    if (asking) return;
    const text = line;
    const why = pageRefusal(text);
    if (why !== null) {
      const w = whyOf(why);
      setSaid({ sent: false, text: t('bench.con.refused', { why: t(w.key, w.vars) }) });
      return;
    }
    MEMORY.remember(key, text.trim());
    at.current = -1;
    setSaid(null);
    setAsking(true);
    client
      .console(key, text)
      .then(
        (r) => {
          setAnswers(MEMORY.add(key, { sent: r.sent, text: r.text, t: r.t, ms: r.ms, timeout: r.timeout, errors: r.errors }));
          setLine('');
        },
        (err: unknown) => {
          const w = whyOf(errorText(err));
          // The gate's and the worker's known reasons mean nothing was sent; anything else came after sending.
          const sent = w.key === 'bench.con.why.other';
          setSaid({ sent, text: t(sent ? 'bench.con.failed' : 'bench.con.refused', { why: t(w.key, w.vars) }) });
        },
      )
      .finally(() => setAsking(false));
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const h = MEMORY.history(key);
    const pos = at.current < 0 ? h.length : at.current;
    const next = recall(h, pos, e.key === 'ArrowUp' ? -1 : 1);
    if (next === pos) return;
    e.preventDefault();
    if (pos === h.length) draft.current = line;
    at.current = next === h.length ? -1 : next;
    setLine(next === h.length ? draft.current : h[next]);
  };

  return (
    <section className={tools.block} data-testid="bench-console" aria-labelledby={`${id}-t`}>
      <h4 className={tools.title} id={`${id}-t`}>{t('bench.con.title')}</h4>
      <HelpNote id={`${id}-help`} about={t('bench.con.title')}>{t('bench.con.help')}</HelpNote>
      <form className={tools.row} onSubmit={send}>
        <input
          className={`${tools.field} ${tools.mono}`}
          data-act="console-line"
          value={line}
          aria-label={t('bench.con.field', { name: instName(inst) })}
          aria-describedby={`${id}-help`}
          placeholder="*IDN?"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="send"
          onKeyDown={onKey}
          onChange={(e) => {
            setLine(e.target.value);
            at.current = -1;
            if (said !== null) setSaid(null);
          }}
        />
        <button type="submit" className={bench.btnSmall} data-act="console-send" data-primary="" disabled={!linked || asking}>{t('bench.con.send')}</button>
      </form>
      {!linked && <p className={tools.note} data-said="idle">{t(inst.status === 'paused' ? 'bench.con.paused' : 'bench.con.notLinked')}</p>}
      {said !== null && <p className={tools.refused} role="alert" data-said={said.sent ? 'failed' : 'refused'}>{said.text}</p>}
      {answers.length > 0 && (
        <>
          <ol ref={list} className={tools.answers} role="log" aria-label={t('bench.con.answers')} data-testid="bench-console-log">
            {answers.map((a) => (
              <li key={a.id} data-kind={a.timeout ? 'timeout' : 'reply'}>
                <div className={tools.meta}>
                  <code className={tools.sent}>{a.sent}</code>
                  <span>{clock(a.t)}{a.ms !== null && ` · ${t('bench.con.ms', { ms: a.ms.toFixed(a.ms < 10 ? 1 : 0) })}`}</span>
                </div>
                {a.timeout ? (
                  <p className={tools.timeout}>
                    {t('bench.con.timeout')} {a.errors.length > 0 ? t('bench.con.errors', { list: a.errors.join(' | ') }) : t('bench.con.noErrors')}
                  </p>
                ) : (
                  <pre className={tools.reply} data-reply="">{a.text !== '' ? a.text : t('bench.con.emptyReply')}</pre>
                )}
              </li>
            ))}
          </ol>
          <button type="button" className={bench.btnSmall} data-act="console-clear" onClick={() => { MEMORY.clear(key); setAnswers([]); }}>{t('bench.con.clear')}</button>
        </>
      )}
    </section>
  );
}
