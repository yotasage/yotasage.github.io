import { IconSearch as Search } from './PlotterIcons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import type { StudioCommandItem } from './usePlotterStudioHelpers';

export type { StudioCommandItem };

interface CommandPaletteProps {
  open: boolean;
  commands: StudioCommandItem[];
  onClose: () => void;
}

export default function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(open, dialogRef, onClose);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    const tokens = q.split(/\s+/);
    return commands.filter((cmd) => {
      const hay = `${cmd.label} ${cmd.category} ${cmd.keywords ?? ''}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [commands, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  return (
    <div
      className={studio.paletteBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={t('plotter.studio.commandPalette')}
      data-testid="plotter-command-palette"
        ref={dialogRef}
        tabIndex={-1}
      onClick={onClose}
    >
      <div className={studio.paletteCard} onClick={(e) => e.stopPropagation()}>
        <div className={studio.paletteSearchRow}>
          <Search size={16} />
          <input
            ref={inputRef}
            type="text"
            className={studio.paletteInput}
            placeholder={t('plotter.studio.commandSearch')}
            value={query}
            data-testid="plotter-command-search"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                filtered[activeIdx].run();
                onClose();
              }
            }}
          />
          <span className={studio.paletteShortcut}>Esc</span>
        </div>

        <div className={studio.paletteList} role="listbox">
          {filtered.length === 0 ? (
            <div className={studio.inspectorEmpty}>{t('plotter.studio.noCommands')}</div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className={`${studio.paletteItem} ${idx === activeIdx ? studio.paletteItemActive : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  cmd.run();
                  onClose();
                }}
              >
                <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span>{cmd.label}</span>
                  <span className={studio.paletteCategory}>{cmd.category}</span>
                </span>
                {cmd.shortcut && <span className={studio.paletteShortcut}>{cmd.shortcut}</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
