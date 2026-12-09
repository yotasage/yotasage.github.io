import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import { IconClose, IconPanel } from './icons';
import type { SourceEntry } from './types';

interface PanelProps {
  t: TFunc;
  open: boolean;
  sources: readonly SourceEntry[];
  states: Readonly<Record<string, string>>;
  active: string | null;
  onOpen: () => void;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
}

/**
 * The left panel's Ports section, S5a1's short form: each open source with its state dot, name and settings, a click
 * to show it, and Close. S5a2 makes it the whole Ports panel (signals, counters, RX/TX lights, the Inspector's port
 * section). Collapsed, the panel is a rail with one button that opens it.
 */
export default function PortsPanel({ t, open, sources, states, active, onOpen, onActivate, onClose }: PanelProps) {
  if (!open) {
    return (
      <div className={s.rail}>
        <button type="button" className={s.railBtn} onClick={onOpen} aria-label={t('serial.shell.showLeft')} title={t('serial.shell.showLeft')} aria-controls="serial-left-pane" aria-expanded={false}>
          <IconPanel />
        </button>
      </div>
    );
  }
  return (
    <aside className={s.panel} data-testid="serial-ports">
      <div className={s.panelHead}>{t('serial.ports.title')}</div>
      {sources.length === 0 ? (
        <p className={s.empty}>{t('serial.ports.none')}</p>
      ) : (
        <ul className={s.ports}>
          {sources.map((src) => (
            <li key={src.id} className={s.port} data-active={src.id === active ? '' : undefined}>
              <button type="button" className={s.portBtn} onClick={() => onActivate(src.id)} aria-current={src.id === active ? 'true' : undefined} data-testid="serial-port-row" data-id={src.id}>
                <span className={s.stateDot} data-state={states[src.id] ?? 'closed'} aria-hidden="true" />
                <span className={s.portName}>{src.name}</span>
                <span className={s.portLine}>
                  {src.kind === 'device' ? `${t('serial.start.simulated')} · ${src.settings}` : src.settings} · {t(`serial.state.${states[src.id] === 'failed' ? 'closed' : states[src.id] ?? 'closed'}`)}
                </span>
              </button>
              <button type="button" className={s.railBtn} onClick={() => onClose(src.id)} aria-label={t('serial.term.close', { name: src.name })} title={t('serial.term.close', { name: src.name })}>
                <IconClose />
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
