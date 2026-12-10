import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SourceMirror } from '../../lib/serial/mirror';
import { MAX_DELAY } from '../../lib/serial/pacing';
import { bufferSizeFor, COMMON_BAUDS, MAX_BAUD, RASPBERRY_PI_VENDOR, type LineSettings } from '../../lib/serial/portRules';
import type { SourceCounters } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import ins from '../../styles/PlotterInspector.module.css';
import s from '../../styles/Serial.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { IconPanel } from './icons';
import type { SourceEntry } from './types';
import { formatBytes, idsOf, type PortsApi } from './usePorts';

interface InspectorProps {
  t: TFunc;
  open: boolean;
  entry: SourceEntry;
  /** S5a1's state kind of the source (closed, opening, open, waiting, ask, failed). */
  state: string;
  mirror: SourceMirror | null;
  ports: PortsApi;
  onOpen: (open: boolean) => void;
  onClose: (id: string) => void;
}

type SectionId = 'connection' | 'signals' | 'traffic' | 'pacing' | 'reconnect';
const CLOSED_KEY = 'serial.inspector.closed';

function readClosed(): SectionId[] {
  try {
    const v = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v.filter((x) => typeof x === 'string') as SectionId[]) : [];
  } catch {
    return [];
  }
}

function Section({ id, title, closed, onToggle, children }: { id: SectionId; title: string; closed: boolean; onToggle: (id: SectionId) => void; children: ReactNode }) {
  return (
    <section className={ins.section} data-testid={`serial-insp-section-${id}`}>
      <button type="button" className={ins.sectionHead} aria-expanded={!closed} onClick={() => onToggle(id)}>
        <span className={ins.chev} aria-hidden="true">›</span>
        {title}
      </button>
      {!closed && <div className={ins.sectionBody}>{children}</div>}
    </section>
  );
}

function Field({ label, children, group = false, testId }: { label: string; children: ReactNode; group?: boolean; testId?: string }) {
  if (group) {
    return (
      <div className={ins.field} role="group" aria-label={label} data-testid={testId}>
        <span className={ins.label}>{label}</span>
        <span className={ins.ctrl}>{children}</span>
      </div>
    );
  }
  return (
    <label className={ins.field} data-testid={testId}>
      <span className={ins.label}>{label}</span>
      <span className={ins.ctrl}>{children}</span>
    </label>
  );
}

/** A number field that commits on Enter or blur and goes back to the kept value on Escape or a bad entry. */
function NumberField({ value, min, max, step, onCommit, testId, label }: { value: number; min: number; max: number; step: number; onCommit: (v: number) => void; testId: string; label: string }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const v = Number(draft.trim().replace(',', '.'));
    if (draft.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onCommit(v);
    else setDraft(String(value));
  };
  return (
    <input
      className={pp.input}
      type="text"
      inputMode="decimal"
      value={draft}
      aria-label={label}
      data-testid={testId}
      data-step={step}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        else if (e.key === 'Escape') setDraft(String(value));
      }}
    />
  );
}

const COUNTS: [keyof SourceCounters, string][] = [
  ['breaks', 'serial.port.breaks'],
  ['framing', 'serial.port.framing'],
  ['parity', 'serial.port.parityErr'],
  ['overruns', 'serial.port.overruns'],
  ['unknown', 'serial.port.otherErr'],
  ['losses', 'serial.port.losses'],
  ['reconnects', 'serial.port.reconnects'],
];

const INPUTS: [string, string][] = [
  ['clearToSend', 'serial.port.cts'],
  ['dataSetReady', 'serial.port.dsr'],
  ['dataCarrierDetect', 'serial.port.dcd'],
  ['ringIndicator', 'serial.port.ri'],
];

const clock = (ms: number): string => new Date(ms).toLocaleTimeString();

/**
 * The Inspector's port section (S5a2, design.md "One home per control"): Connection (name, baud, data bits, parity,
 * stop bits, flow control with the "no XON/XOFF" note, the read buffer, Reboot to BOOTSEL on a Raspberry Pi board),
 * Signals (DTR, RTS, break while open; CTS, DSR, DCD, RI or "not reported"; DTR and RTS at open), Traffic and line
 * errors (D29), Send pacing (D24) and Reconnect (state, Reconnect, the choice, Reopen after a reload, D27). Changes go
 * through `ports.change` (the settings hub, one undo entry each); a line setting reopens the port, the rest apply at
 * the next open. The 1200-baud confirmation (D17) is a modal dialog. Collapsed, it is a rail with one button.
 */
export default function PortInspector({ t, open, entry, state, mirror, ports, onOpen, onClose }: InspectorProps) {
  const [closed, setClosed] = useState<SectionId[]>([]);
  useEffect(() => setClosed(readClosed()), []);
  const toggle = (id: SectionId) =>
    setClosed((c) => {
      const n = c.includes(id) ? c.filter((x) => x !== id) : [...c, id];
      try {
        localStorage.setItem(CLOSED_KEY, JSON.stringify(n));
      } catch {
        // not kept
      }
      return n;
    });

  // Counters and the signals' state, read four times a second while shown.
  const [counters, setCounters] = useState<SourceCounters | null>(null);
  useEffect(() => {
    if (!open || !mirror) {
      setCounters(null);
      return;
    }
    const read = () => setCounters(mirror.counters ? { ...mirror.counters } : null);
    read();
    const id = window.setInterval(read, 250);
    return () => window.clearInterval(id);
  }, [open, mirror]);

  const dialog = useRef<HTMLDialogElement>(null);
  const touching = ports.touch?.id === entry.id;
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (touching && !d.open) d.showModal();
    else if (!touching && d.open) d.close();
  }, [touching]);

  const profile = ports.profileOf(entry);
  const [baudOther, setBaudOther] = useState(false);
  const [baudBad, setBaudBad] = useState(false);
  useEffect(() => {
    setBaudOther(false);
    setBaudBad(false);
  }, [entry.id]);

  if (!open) {
    return (
      <div className={`${s.rail} ${pp.railRight}`}>
        <button type="button" className={s.railBtn} onClick={() => onOpen(true)} aria-label={t('serial.port.showInspector')} title={t('serial.port.showInspector')} aria-controls="serial-right-pane" aria-expanded={false} data-testid="serial-insp-show">
          <IconPanel />
        </button>
      </div>
    );
  }

  const isPort = entry.kind === 'port';
  const isOpen = state === 'open';
  // U4a (D440, D443): a paused source says so in the head and in Signals' Reading row (its home is the port's row)
  const held = ports.paused[entry.id] ?? 0;
  const st = ports.full[entry.id];
  const sig = ports.signals[entry.id] ?? null;
  const ids = idsOf(entry);
  const settings: LineSettings | null = profile?.settings ?? null;
  const setLine = (patch: Partial<LineSettings>, what: string) => ports.changeLine(entry.id, patch, what);
  const commitBaud = (raw: string) => {
    const v = Number(raw.trim());
    if (!Number.isInteger(v) || v < 1 || v > MAX_BAUD) {
      setBaudBad(true);
      return;
    }
    setBaudBad(false);
    setBaudOther(false);
    setLine({ baudRate: v }, `${t('serial.port.baud')} ${v}`);
  };
  const bauds = settings && !COMMON_BAUDS.includes(settings.baudRate) ? [...COMMON_BAUDS, settings.baudRate].sort((a, b) => a - b) : COMMON_BAUDS;

  return (
    <aside className={ins.inspector} data-testid="serial-inspector" aria-label={t('serial.a11y.inspector')}>
      <div className={ins.head}>
        <span className={`${s.stateDot} ${pp.pausedDot}`} data-state={held && isOpen ? 'paused' : state} aria-hidden="true" />
        <span className={ins.title}>
          {entry.name} <span className={ins.titleKind}>· {t(isPort ? 'serial.port.kindPort' : 'serial.port.kindSim')}</span>
        </span>
        <button type="button" className={s.railBtn} onClick={() => onOpen(false)} aria-label={t('serial.port.hideInspector')} title={t('serial.port.hideInspector')} data-testid="serial-insp-hide">
          <IconPanel />
        </button>
      </div>
      <div className={ins.body}>
        <Section id="connection" title={t('serial.port.sec.connection')} closed={closed.includes('connection')} onToggle={toggle}>
          {!isPort || !settings || !profile ? (
            <>
              <div className={ins.readout}>{entry.settings}</div>
              <p className={ins.hint}>{t('serial.port.simSettings')}</p>
            </>
          ) : (
            <>
              <Field label={t('serial.port.name')}>
                <NameInput key={entry.id} value={profile.name} placeholder={entry.name} onCommit={(v) => ports.change(entry.id, { name: v }, `${t('serial.port.name')} “${v || entry.name}”`)} />
              </Field>
              <Field label={t('serial.port.baud')}>
                {baudOther ? (
                  <BaudInput value={settings.baudRate} bad={baudBad} label={t('serial.port.baud')} listLabel={t('serial.port.baudList')} setLabel={t('serial.port.baudSet')} onCommit={commitBaud} onList={() => { setBaudOther(false); setBaudBad(false); }} />
                ) : (
                  <select
                    className={pp.select}
                    value={String(settings.baudRate)}
                    data-testid="serial-insp-baud"
                    onChange={(e) => {
                      if (e.target.value === 'other') setBaudOther(true);
                      else commitBaud(e.target.value);
                    }}
                  >
                    {bauds.map((b) => (
                      <option key={b} value={String(b)}>
                        {b.toLocaleString('en-US').replace(/,/g, ' ')}
                      </option>
                    ))}
                    <option value="other">{t('serial.port.baudOther')}</option>
                  </select>
                )}
              </Field>
              {baudBad && <p className={`${ins.hint} ${pp.bad}`} role="alert">{t('serial.port.baudBad')}</p>}
              <Field label={t('serial.port.dataBits')}>
                <select className={pp.select} value={settings.dataBits} data-testid="serial-insp-databits" onChange={(e) => setLine({ dataBits: e.target.value === '7' ? 7 : 8 }, `${t('serial.port.dataBits')} ${e.target.value}`)}>
                  <option value="8">8</option>
                  <option value="7">7</option>
                </select>
              </Field>
              <Field label={t('serial.port.parity')}>
                <select className={pp.select} value={settings.parity} data-testid="serial-insp-parity" onChange={(e) => setLine({ parity: e.target.value as LineSettings['parity'] }, `${t('serial.port.parity')} ${t(`serial.port.parity.${e.target.value}`)}`)}>
                  {(['none', 'even', 'odd'] as const).map((p) => (
                    <option key={p} value={p}>{t(`serial.port.parity.${p}`)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('serial.port.stopBits')}>
                <select className={pp.select} value={settings.stopBits} data-testid="serial-insp-stopbits" onChange={(e) => setLine({ stopBits: e.target.value === '2' ? 2 : 1 }, `${t('serial.port.stopBits')} ${e.target.value}`)}>
                  <option value="1">1</option>
                  <option value="2">2</option>
                </select>
              </Field>
              <Field label={t('serial.port.flow')}>
                <select className={pp.select} value={settings.flowControl} data-testid="serial-insp-flow" onChange={(e) => setLine({ flowControl: e.target.value === 'hardware' ? 'hardware' : 'none' }, `${t('serial.port.flow')} ${t(`serial.port.flow.${e.target.value}`)}`)}>
                  <option value="none">{t('serial.port.flow.none')}</option>
                  <option value="hardware">{t('serial.port.flow.hardware')}</option>
                </select>
              </Field>
              <p className={ins.hint}>{t('serial.port.noXon')}</p>
              <Field label={t('serial.port.buffer')} group>
                <span className={pp.value}>{t('serial.port.bufferValue', { size: formatBytes(bufferSizeFor(settings)) })}</span>
              </Field>
              <p className={ins.hint}>{t('serial.port.lineHint')}</p>
              {ids.usbVendorId === RASPBERRY_PI_VENDOR && (
                <>
                  <button type="button" className={pp.btn} onClick={() => ports.askTouch(entry.id)} data-testid="serial-insp-bootsel">
                    {t('serial.port.bootsel')}
                  </button>
                  <p className={ins.hint}>{t('serial.port.bootselHint')}</p>
                </>
              )}
            </>
          )}
        </Section>

        {(isPort ? !!profile : entry.kind === 'device') && (
          <Section id="signals" title={t('serial.port.sec.signals')} closed={closed.includes('signals')} onToggle={toggle}>
            {(['dtr', 'rts'] as const).map((k) => {
              const on = !!counters?.[k];
              return (
                <Field key={k} label={t(`serial.port.${k}`)} group>
                  <button type="button" className={pp.toggle} aria-pressed={on} disabled={!isOpen} onClick={() => ports.setOut(entry.id, { [k]: !on })} data-testid={`serial-insp-${k}`}>
                    {on ? t('serial.port.on') : t('serial.port.off')}
                  </button>
                </Field>
              );
            })}
            <Field label={t('serial.port.break')} group>
              <button type="button" className={pp.btn} disabled={!isOpen} onClick={() => ports.sendBreak(entry.id)} data-testid="serial-insp-break" data-on={counters?.brk ? '' : undefined}>
                {t('serial.port.sendBreak')}
              </button>
            </Field>
            {!isOpen && <p className={ins.hint}>{t('serial.port.notOpen')}</p>}
            <Field label={t('serial.port.reading')} group testId="serial-insp-reading">
              <span className={pp.value} data-paused={held ? '' : undefined}>
                {held ? t('serial.port.readingPaused', { t: new Date(held).toLocaleTimeString(), size: formatBytes(counters?.dropped ?? 0) }) : t('serial.port.readingOn')}
              </span>
            </Field>
            {isPort && profile && (
            <>
            <Field label={t('serial.port.inputs')} group testId="serial-insp-inputs">
              {sig ? (
                <span className={pp.inputs}>
                  {INPUTS.map(([k, label]) => (
                    <span key={k} className={pp.input1} title={t(label)}>
                      <span className={pp.light} data-on={(sig as unknown as Record<string, boolean>)[k] ? '' : undefined} />
                      {t(label).split(' ')[0]}
                    </span>
                  ))}
                </span>
              ) : (
                <span className={pp.muted} title={t('serial.port.notReportedHint')}>{t('serial.port.notReported')}</span>
              )}
            </Field>
            {!sig && <p className={ins.hint}>{t('serial.port.notReportedHint')}</p>}
            <Field label={t('serial.port.atOpen')} group>
              <span className={pp.checks}>
                <label className={pp.check}>
                  <input type="checkbox" checked={profile.dtr} data-testid="serial-insp-dtr-open" onChange={(e) => ports.change(entry.id, { dtr: e.target.checked }, `${t('serial.port.dtrOn')}: ${e.target.checked ? t('serial.port.on') : t('serial.port.off')}`)} />
                  {t('serial.port.dtrOn')}
                </label>
                <label className={pp.check}>
                  <input type="checkbox" checked={profile.rts} data-testid="serial-insp-rts-open" onChange={(e) => ports.change(entry.id, { rts: e.target.checked }, `${t('serial.port.rtsOn')}: ${e.target.checked ? t('serial.port.on') : t('serial.port.off')}`)} />
                  {t('serial.port.rtsOn')}
                </label>
              </span>
            </Field>
            <p className={ins.hint}>{t('serial.port.atOpenHint')}</p>
            </>
            )}
          </Section>
        )}

        <Section id="traffic" title={t('serial.port.sec.traffic')} closed={closed.includes('traffic')} onToggle={toggle}>
          <dl className={pp.counts}>
            <div className={pp.countRow}>
              <dt>{t('serial.port.received')}</dt>
              <dd data-testid="serial-insp-count-rxBytes">{formatBytes(counters?.rxBytes ?? 0)}</dd>
            </div>
            <div className={pp.countRow}>
              <dt>{t('serial.port.sent')}</dt>
              <dd data-testid="serial-insp-count-txBytes">{formatBytes(counters?.txBytes ?? 0)}</dd>
            </div>
            {isPort && (
              <div className={pp.countRow}>
                <dt>{t('serial.port.queued')}</dt>
                <dd data-testid="serial-insp-count-queued">{formatBytes(counters?.queued ?? 0)}</dd>
              </div>
            )}
            {COUNTS.map(([k, label]) => {
              const n = (counters?.[k] as number | undefined) ?? 0;
              return (
                <div key={k} className={pp.countRow} data-nonzero={n > 0 && k !== 'reconnects' ? '' : undefined}>
                  <dt>{t(label)}</dt>
                  <dd data-testid={`serial-insp-count-${k}`}>{n.toLocaleString()}</dd>
                </div>
              );
            })}
          </dl>
          <p className={ins.hint}>{t('serial.port.errorsHint')}</p>
        </Section>

        {isPort && profile && (
          <Section id="pacing" title={t('serial.port.sec.pacing')} closed={closed.includes('pacing')} onToggle={toggle}>
            <Field label={t('serial.port.charDelay')} group>
              <NumberField value={profile.pacing.charDelay} min={0} max={MAX_DELAY} step={0.5} label={t('serial.port.charDelay')} testId="serial-insp-char-delay" onCommit={(v) => ports.change(entry.id, { pacing: { ...(ports.profileOf(entry)?.pacing ?? profile.pacing), charDelay: v } }, `${t('serial.port.charDelay')} ${v} ms`)} />
              <span className={ins.unit}>{t('serial.port.ms')}</span>
            </Field>
            <Field label={t('serial.port.lineDelay')} group>
              <NumberField value={profile.pacing.lineDelay} min={0} max={MAX_DELAY} step={1} label={t('serial.port.lineDelay')} testId="serial-insp-line-delay" onCommit={(v) => ports.change(entry.id, { pacing: { ...(ports.profileOf(entry)?.pacing ?? profile.pacing), lineDelay: v } }, `${t('serial.port.lineDelay')} ${v} ms`)} />
              <span className={ins.unit}>{t('serial.port.ms')}</span>
            </Field>
            <p className={ins.hint}>{t('serial.port.pacingHint')}</p>
          </Section>
        )}

        {isPort && profile && (
          <Section id="reconnect" title={t('serial.port.sec.reconnect')} closed={closed.includes('reconnect')} onToggle={toggle}>
            <p className={pp.stateText} data-testid="serial-insp-state">
              {st?.kind === 'open' && state === 'open'
                ? t('serial.port.stateOpen', { t: clock(st.since) })
                : (st?.kind === 'waiting' || st?.kind === 'ask') && (state === 'waiting' || state === 'ask')
                  ? t('serial.port.stateWaiting', { t: clock(st.since) })
                  : state === 'closed' || state === 'failed'
                    ? t('serial.port.stateClosed')
                    : t(`serial.state.${state}`)}
            </p>
            {state === 'waiting' && st?.kind === 'waiting' && st.reconnect && (
              <button type="button" className={pp.btn} data-primary="" onClick={() => ports.reconnect(entry.id)} title={t('serial.port.reconnectTitle')}>
                {t('serial.port.reconnect')}
              </button>
            )}
            {state === 'ask' && st?.kind === 'ask' && (
              <div className={ins.row} role="group" aria-label={t('serial.port.ask', { n: st.choices })}>
                {Array.from({ length: st.choices }, (_, i) => (
                  <button key={i} type="button" className={pp.btn} onClick={() => ports.choose(entry.id, i)}>
                    {t('serial.port.choice', { n: i + 1 })}
                  </button>
                ))}
                <p className={ins.hint}>{t('serial.port.askHint')}</p>
              </div>
            )}
            {(state === 'closed' || state === 'failed') && (
              <button type="button" className={pp.btn} data-primary="" onClick={() => (ports.needsGrant[entry.id] ? ports.reconnect(entry.id) : void ports.reopen(entry.id))}>
                {ports.needsGrant[entry.id] ? t('serial.port.reconnect') : t('serial.port.openAgain')}
              </button>
            )}
            <p className={ins.hint}>{t('serial.port.reconnectHint')}</p>
            <label className={pp.check}>
              <input type="checkbox" checked={profile.reopen} data-testid="serial-insp-reopen" onChange={(e) => ports.change(entry.id, { reopen: e.target.checked }, `${t('serial.port.reopen')}: ${e.target.checked ? t('serial.port.on') : t('serial.port.off')}`)} />
              {t('serial.port.reopen')}
            </label>
            <p className={ins.hint}>{t('serial.port.reopenHint')}</p>
            {ports.pending(entry) && (
              <div className={pp.pending} role="status" data-testid="serial-insp-pending">
                <span>{t('serial.port.nextOpen')}</span>
                <button type="button" className={pp.btn} onClick={() => void ports.reopen(entry.id)}>{t('serial.port.reopenNow')}</button>
              </div>
            )}
            <button type="button" className={pp.btn} onClick={() => onClose(entry.id)} data-testid="serial-insp-close">
              {t('serial.port.close')}
            </button>
          </Section>
        )}
      </div>

      <dialog ref={dialog} className={pp.dialog} aria-labelledby="serial-touch-title" data-testid="serial-touch-dialog" onCancel={(e) => { e.preventDefault(); ports.cancelTouch(); }}>
        <h2 id="serial-touch-title" className={pp.dialogTitle}>{t('serial.port.touchTitle', { name: ports.touch?.name ?? entry.name })}</h2>
        <p className={pp.dialogText}>{t('serial.port.touchText')}</p>
        <div className={pp.dialogRow}>
          <button type="button" className={pp.btn} onClick={ports.cancelTouch} data-testid="serial-touch-cancel" autoFocus>
            {t('serial.port.touchCancel')}
          </button>
          <button type="button" className={pp.btn} data-primary="" onClick={() => void ports.confirmTouch()} data-testid="serial-touch-go">
            {t('serial.port.touchGo')}
          </button>
        </div>
      </dialog>
    </aside>
  );
}

function NameInput({ value, placeholder, onCommit }: { value: string; placeholder: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const v = draft.trim().slice(0, 64);
    if (v !== value) onCommit(v);
  };
  return (
    <input
      className={pp.input}
      type="text"
      value={draft}
      placeholder={placeholder}
      maxLength={64}
      data-testid="serial-insp-name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        else if (e.key === 'Escape') setDraft(value);
      }}
    />
  );
}

function BaudInput({ value, bad, label, listLabel, setLabel, onCommit, onList }: { value: number; bad: boolean; label: string; listLabel: string; setLabel: string; onCommit: (raw: string) => void; onList: () => void }) {
  const [draft, setDraft] = useState(String(value));
  return (
    <>
      <input
        className={pp.input}
        type="text"
        inputMode="numeric"
        value={draft}
        aria-label={label}
        aria-invalid={bad || undefined}
        data-testid="serial-insp-baud-other"
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onCommit(draft);
          else if (e.key === 'Escape') onList();
        }}
      />
      <button type="button" className={pp.btn} onClick={() => onCommit(draft)} data-testid="serial-insp-baud-set">{setLabel}</button>
      <button type="button" className={pp.mini} onClick={onList} title={listLabel} aria-label={listLabel}>▾</button>
    </>
  );
}
