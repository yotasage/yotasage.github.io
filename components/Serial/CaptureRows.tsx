// V2b (feedback-2.md "The model": Used by; D570–D575): the rows of the Captures section, loaded on first use. One row
// per capture of the list: its short form (steps in V1a's words, a regex as itself, pairs as "label=value pairs"), a
// click on it opens the capture (`openCapture`, Inspector › Capture), and under it its values, each with its latest
// reading on the port shown when a tile or logger of that port feeds it ("—" otherwise; read from the worker's value
// tracks on a timer, written straight into the DOM so a busy port never renders React), its unit and a pin that makes
// a tile of the port shown and that value; then "Used by" with a link to each tile (Inspector › Tile) and logger (its
// editor). × deletes the capture: when tiles or loggers use its values a question names them first; the delete is one
// undo entry that also removes those tiles and unpicks those values (model.ts `deleteCapture`, BL622).
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import { newerText } from '../../lib/serial/page/newerText';
import { captureValues, type ListCapture } from '../../lib/logging/page/captureList';
import type { LoggerEntry, PortRef } from '../../lib/logging/page/loggers';
import type { StripTileSpec } from '../../lib/serial/page/tiles';
import type { UndoHistory } from '../../lib/serial/page/undo';
import type { SettingsHub } from '../../lib/serial/settings';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialCapsList';
import s from '../../styles/Serial.module.css';
import cl from '../../styles/SerialCapList.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import pp from '../../styles/SerialPorts.module.css';
import vs from '../../styles/SerialValues.module.css';
import { captureText, linesText } from '../Logging/captureText';
import { portLabel } from './LoggersPanel';
import { loadModel } from './modelLoad';
import type { Loggers } from './useLoggers';
import type { Values } from './useValues';

/** How often the readings are looked at (ms; the tiles' paint step). */
const READ_MS = 250;

/** A capture's name in sentences: its values' names. */
const nameOf = (c: ListCapture): string => captureValues(c).map((v) => v.name).join(', ');

/** The capture in a few words: steps as V1a's sentences, a regex as itself, pairs as "label=value pairs: …". */
function shortText(c: ListCapture, t: TFunc): string {
  return c.kind === 'pairs' ? linesText(c, t) + t('serialCaps.pairs', { labels: c.values.map((v) => v.label ?? v.name).join(', ') }) : captureText(c, t);
}

/**
 * The latest text of `value` on port `port`: from the watch of a tile of that port and value (D561), else from a
 * logger of that port that picks it (its column is the value's header); the newest of them that gave the value. Null
 * when none feeds it or none has given it yet.
 */
export function latestReading(client: SerialClient | null, lo: Loggers, tiles: readonly StripTileSpec[], port: string, value: string): string | null {
  if (!client) return null;
  // BL624 (D728): the value's own newest text, not the newest record's (which is empty for it when another capture of
  // the same logger matched the newest line)
  const best = { time: -Infinity, text: '' };
  const look = (key: number | null | undefined, column: string) => {
    if (key !== null && key !== undefined) newerText(best, client.values.get(key), column);
  };
  for (const t of tiles) {
    if (t.kind !== 'value' || t.port !== port || t.value !== value) continue;
    const f = lo.tileFeed(t.id);
    if (f) look(f.key, f.column);
  }
  for (const e of lo.list) if (e.port === port && e.values?.includes(value)) look(lo.placedKey(e.id), e.headers?.[value] ?? value);
  return best.text !== '' ? best.text : null;
}

interface Users {
  tiles: StripTileSpec[];
  loggers: LoggerEntry[];
}

/** The tiles and loggers that use any value of a capture (modelParts.ts `usedBy`, by capture). */
function usersOf(c: ListCapture, tiles: readonly StripTileSpec[], loggers: readonly LoggerEntry[]): Users {
  const names = new Set(captureValues(c).map((v) => v.name));
  return {
    tiles: tiles.filter((t) => t.kind === 'value' && names.has(t.value)),
    loggers: loggers.filter((e) => e.values?.some((v) => names.has(v))),
  };
}

export default function CaptureRows({ t, v, lo, hub, history, client, port, openCapture, selected, toMonitor, bodyId = 'serial-captures-body', compact = false }: {
  t: TFunc;
  v: Values;
  lo: Loggers;
  hub: SettingsHub;
  history: UndoHistory;
  client: () => SerialClient | null;
  /** The port shown (not a saved log), or null. */
  port: PortRef | null;
  openCapture: (id: string | null) => void;
  /** V3b (D590): the capture open in the builder, marked (the Captures view adds it). */
  selected?: string | null;
  /** V3b: called before a "Used by" link selects its tile or opens its logger (the Captures view goes to the Monitor). */
  toMonitor?: () => void;
  /** The list's id (the Captures view has its own). */
  bodyId?: string;
  /** W1 (R35, D652): the Monitor's section: one line per capture, its name and ×; the words, values, readings, pins
   * and "Used by" are the Captures view's (the capture's words are the name's tooltip). */
  compact?: boolean;
}) {
  const captures = v.captures;
  const tiles = v.tiles.list;
  const [asking, setAsking] = useState<{ id: string; name: string; users: Users } | null>(null);

  // the readings: written into their cells on a timer, never through React
  const cells = useRef(new Map<string, HTMLElement>());
  const live = useRef({ lo, tiles, port, client, compact });
  live.current = { lo, tiles, port, client, compact };
  useEffect(() => {
    const read = () => {
      if (document.hidden) return;
      const { lo: l, tiles: ts, port: p, client: c } = live.current;
      for (const [value, el] of cells.current) {
        const text = p ? latestReading(c(), l, ts, p.key, value) : null;
        const shown = text ?? '—';
        if (el.textContent !== shown) el.textContent = shown;
        const has = text !== null ? '' : null;
        if ((el.getAttribute('data-has') ?? null) !== has) {
          if (has === null) el.removeAttribute('data-has');
          else el.setAttribute('data-has', has);
        }
      }
    };
    if (live.current.compact) return;
    read();
    const id = window.setInterval(read, READ_MS);
    return () => window.clearInterval(id);
  }, []);
  const cell = (value: string) => (el: HTMLElement | null) => {
    if (el) cells.current.set(value, el);
    else cells.current.delete(value);
  };

  const portName = (p: { port: string; portName: string }) => portLabel(t, p);
  const shownName = port ? portName({ port: port.key, portName: port.name }) : '';

  const pin = async (value: string) => {
    if (!port) return;
    const m = await loadModel();
    const now = hub.get();
    const had = now.tiles.list.some((x) => x.kind === 'value' && x.port === port.key && x.value === value);
    const next = m.togglePin(now.tiles.list, port, value, now.captures.list);
    if (next.length !== now.tiles.list.length && hub.set('tiles', { list: next }, t(had ? 'serialCaps.undo.unpin' : 'serialCaps.undo.pin', { name: value }))) history.seal();
  };

  const remove = async (id: string) => {
    setAsking(null);
    const m = await loadModel();
    const now = hub.get();
    const c = now.captures.list.find((x) => x.id === id);
    const r = c ? m.deleteCapture(now, id) : null;
    if (!c || !r) return;
    m.commitParts(hub, history, { captures: r.captures, loggers: r.loggers, tiles: r.tiles }, t('serialCaps.undo.delete', { name: nameOf(c) }));
    // an open logger editor stops picking the values too (as a rename carries them, D553)
    const gone = new Set(captureValues(c).map((x) => x.name));
    const dr = lo.draft;
    if (dr?.entry.values?.some((x) => gone.has(x)) && dr.entry.values.some((x) => !gone.has(x))) {
      lo.setDraft((e) => ({
        ...e,
        values: (e.values ?? []).filter((x) => !gone.has(x)),
        spec: e.spec.columns ? { ...e.spec, columns: e.spec.columns.filter((n) => !gone.has(n)) } : e.spec,
      }));
    }
  };

  const ask = (c: ListCapture) => {
    const users = usersOf(c, tiles, lo.list);
    if (users.tiles.length === 0 && users.loggers.length === 0) void remove(c.id);
    else setAsking({ id: c.id, name: nameOf(c), users });
  };

  const tileName = (x: StripTileSpec) => t('serialCaps.tile', { name: x.label || (x.kind === 'value' ? x.value : x.counts), port: x.kind === 'value' ? portName(x) : '' });

  if (compact) {
    return (
      <>
        <ul className={`${lg.list} ${cl.list}`} id={bodyId}>
          {captures.map((c) => {
            const name = nameOf(c);
            return (
              <li key={c.id} className={cl.line} data-id={c.id} data-kind={c.kind} data-testid="serial-capture-row">
                <button type="button" className={`${lg.main} ${cl.main}`} onClick={() => openCapture(c.id)} title={`${t('serialCaps.openTitle', { name })}\n${shortText(c, t)}`} data-testid="serial-capture-open">
                  <span className={cl.name} data-testid="serial-capture-name">{name}</span>
                </button>
                <button type="button" className={`${s.railBtn} ${lg.x}`} onClick={() => ask(c)} aria-label={t('serialCaps.delete', { name })} title={t('serialCaps.delete', { name })} data-testid="serial-capture-delete">
                  ×
                </button>
              </li>
            );
          })}
        </ul>
        <DeleteQuestion t={t} asking={asking} tileName={tileName} onCancel={() => setAsking(null)} onGo={(id) => void remove(id)} />
      </>
    );
  }

  return (
    <>
      <ul className={`${lg.list} ${cl.list}`} id={bodyId}>
        {captures.map((c) => {
          const users = usersOf(c, tiles, lo.list);
          const name = nameOf(c);
          return (
            <li key={c.id} className={cl.row} data-id={c.id} data-kind={c.kind} data-selected={selected === c.id ? '' : undefined} data-testid="serial-capture-row">
              <div className={cl.head}>
                <button type="button" className={`${lg.main} ${cl.main}`} onClick={() => openCapture(c.id)} aria-current={selected === c.id ? 'true' : undefined} title={t('serialCaps.openTitle', { name })} data-testid="serial-capture-open">
                  <span className={cl.text} data-testid="serial-capture-text">{shortText(c, t)}</span>
                </button>
                <button type="button" className={`${s.railBtn} ${lg.x}`} onClick={() => ask(c)} aria-label={t('serialCaps.delete', { name })} title={t('serialCaps.delete', { name })} data-testid="serial-capture-delete">
                  ×
                </button>
              </div>
              <ul className={cl.values} aria-label={t('serialCaps.values', { name })}>
                {captureValues(c).map((x) => {
                  const on = !!port && tiles.some((y) => y.kind === 'value' && y.port === port.key && y.value === x.name);
                  const pinLabel = port ? t(on ? 'serialCaps.unpin' : 'serialCaps.pin', { name: x.name, port: shownName }) : '';
                  return (
                    <li key={x.name} className={cl.value} data-value={x.name} data-testid="serial-capture-value">
                      <span className={cl.valueName}>{x.name}</span>
                      <span
                        ref={cell(x.name)}
                        className={cl.reading}
                        title={port ? t('serialCaps.readingTitle', { port: shownName }) : t('serialCaps.noPort')}
                        data-testid="serial-capture-reading"
                      >
                        —
                      </span>
                      <span className={cl.unit}>{x.unit}</span>
                      {port && (
                        <button type="button" className={vs.pin} aria-pressed={on} aria-label={pinLabel} title={pinLabel} onClick={() => void pin(x.name)} data-testid="serial-capture-pin" data-value={x.name}>
                          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                            <path d="M6 1.5h4l-.6 4.2 2.6 2.3v1.5H8.7V15L8 15.8 7.3 15V9.5H4V8l2.6-2.3z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                          </svg>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className={cl.used} data-testid="serial-capture-usedby">
                {users.tiles.length + users.loggers.length === 0 ? (
                  <span className={cl.unused}>{t('serialCaps.unused')}</span>
                ) : (
                  <>
                    <span className={cl.usedLabel}>{t('serialCaps.usedBy')}</span>{' '}
                    {users.tiles.map((x, i) => (
                      <Fragment key={x.id}>
                        {i > 0 ? ' ' : ''}
                        <span className={cl.useItem}>
                          <button type="button" className={lg.link} onClick={() => { toMonitor?.(); v.select(x.id); }} title={t('serialCaps.tileTitle', { name: x.label || x.id })} data-testid="serial-capture-use" data-kind="tile" data-id={x.id}>
                            {tileName(x)}
                          </button>
                          {i < users.tiles.length - 1 || users.loggers.length > 0 ? ',' : ''}
                        </span>
                      </Fragment>
                    ))}
                    {users.loggers.map((e, i) => (
                      <Fragment key={e.id}>
                        {i > 0 || users.tiles.length > 0 ? ' ' : ''}
                        <span className={cl.useItem}>
                          <button type="button" className={lg.link} onClick={() => { toMonitor?.(); lo.edit(e.id); }} title={t('serialCaps.loggerTitle', { name: e.spec.name })} data-testid="serial-capture-use" data-kind="logger" data-id={e.id}>
                            {t('serialCaps.logger', { name: e.spec.name })}
                          </button>
                          {i < users.loggers.length - 1 ? ',' : ''}
                        </span>
                      </Fragment>
                    ))}
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      <DeleteQuestion t={t} asking={asking} tileName={tileName} onCancel={() => setAsking(null)} onGo={(id) => void remove(id)} />
    </>
  );
}

/** The question before a capture that tiles or loggers use goes (the Logs view's dialog, D575). */
function DeleteQuestion({ t, asking: a, tileName, onCancel, onGo }: {
  t: TFunc;
  asking: { id: string; name: string; users: Users } | null;
  tileName: (x: StripTileSpec) => string;
  onCancel: () => void;
  onGo: (id: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // W1: the Monitor's section and the Captures view each hold a question, so the title's id is the instance's own
  const titleId = `${useId()}-capture-remove-title`;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (a && !d.open) d.showModal();
    else if (!a && d.open) d.close();
  }, [a]);
  const names = a ? [...a.users.tiles.map(tileName), ...a.users.loggers.map((e) => t('serialCaps.logger', { name: e.spec.name }))] : [];
  const users = names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')}${t('serialCaps.and')}${names[names.length - 1]}`;
  return (
    <dialog ref={ref} className={pp.dialog} aria-labelledby={titleId} data-testid="serial-capture-remove-dialog" onCancel={(ev) => { ev.preventDefault(); onCancel(); }}>
      <h2 id={titleId} className={pp.dialogTitle}>{t('serialCaps.ask.title', { name: a?.name ?? '' })}</h2>
      <p className={pp.dialogText} data-testid="serial-capture-remove-text">
        {a ? `${t('serialCaps.ask.users', { users: users.charAt(0).toUpperCase() + users.slice(1) })} ${a.users.tiles.length > 0 ? `${t('serialCaps.ask.tiles')} ` : ''}${a.users.loggers.length > 0 ? `${t('serialCaps.ask.loggers')} ` : ''}${t('serialCaps.ask.undo')}` : ''}
      </p>
      <div className={pp.dialogRow}>
        <button type="button" className={pp.btn} onClick={onCancel} data-testid="serial-capture-remove-cancel" autoFocus>
          {t('serialCaps.ask.cancel')}
        </button>
        <button type="button" className={pp.btn} data-primary="" onClick={() => a && onGo(a.id)} data-testid="serial-capture-remove-go">
          {t('serialCaps.ask.go')}
        </button>
      </div>
    </dialog>
  );
}
