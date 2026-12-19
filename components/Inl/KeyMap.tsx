/**
 * L14b: the INL & DNL analyser's key map, a dialog that lists every key the page uses by group (the plotter's
 * ShortcutsModal is the model). It opens from the toolbar's Keys button and from `?` (InlTool.tsx), keeps the focus
 * inside while open (the plotter's useDialogFocus), and closes on Esc, the close button or a click outside, giving the
 * focus back to what had it. The table is the one place the keys are written: InlTool, Overview, the charts, InlTable
 * and useInlLayout handle them.
 */
import '../../lib/ui/i18nRegister/inlLater';
import { useRef } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { useDialogFocus } from '../Plotter/useDialogFocus';
import { IconX } from './InlIcons';
import css from '../../styles/InlKeys.module.css';

type Group = 'page' | 'overview' | 'charts' | 'view' | 'tables' | 'panels';
type Word = 'drag' | 'shiftDrag' | 'arrows' | 'spaceDrag' | 'middleDrag' | 'dblClick' | 'twoFingers' | 'rightDrag' | 'axisDrag' | 'altClick' | 'altClickEdge' | 'altDragEdge';
/** A key is text as typed, a word to translate (`{ w }`), or a modifier with the wheel (`{ mod, wheel }`). */
type KeyText = string | { w: Word } | { mod: 'Ctrl' | 'Shift' | 'Ctrl+Shift' | 'Alt'; wheel: true };
interface KeyRow {
  id: string;
  group: Group;
  label: string;
  keys: KeyText[];
}

const GROUPS: Group[] = ['page', 'overview', 'charts', 'view', 'tables', 'panels'];

/** Every key of the page, with the label's i18n key (inl.keys.<label>). */
export const KEY_ROWS: KeyRow[] = [
  { id: 'open', group: 'page', label: 'open-files', keys: ['Ctrl+O'] },
  { id: 'paste', group: 'page', label: 'paste', keys: ['Ctrl+V'] },
  { id: 'undo', group: 'page', label: 'undo', keys: ['Ctrl+Z'] },
  { id: 'redo', group: 'page', label: 'redo', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'] },
  { id: 'escape', group: 'page', label: 'escape', keys: ['Esc'] },
  { id: 'keys', group: 'page', label: 'keys', keys: ['?'] },
  { id: 'palette', group: 'page', label: 'palette', keys: ['Ctrl+K'] },
  { id: 'tab', group: 'page', label: 'tab', keys: ['Tab', 'Shift+Tab'] },
  { id: 'overview-range', group: 'overview', label: 'overview-range', keys: [{ w: 'drag' }] },
  { id: 'overview-leave', group: 'overview', label: 'overview-leave', keys: [{ w: 'shiftDrag' }] },
  { id: 'overview-zoom', group: 'overview', label: 'overview-zoom', keys: [{ mod: 'Ctrl', wheel: true }] },
  { id: 'overview-box', group: 'overview', label: 'overview-box', keys: [{ w: 'rightDrag' }] },
  { id: 'overview-pan', group: 'overview', label: 'overview-pan', keys: [{ mod: 'Shift', wheel: true }] },
  { id: 'overview-step', group: 'overview', label: 'overview-step', keys: ['←', '→'] },
  { id: 'overview-visits', group: 'overview', label: 'overview-visits', keys: ['Enter'] },
  // K16 (BL259): visit edits on a log's lane (Overview.tsx, sweepEdits.ts).
  { id: 'overview-split', group: 'overview', label: 'overview-split', keys: [{ w: 'altClick' }, 'S'] },
  { id: 'overview-merge', group: 'overview', label: 'overview-merge', keys: [{ w: 'altClickEdge' }, 'M'] },
  { id: 'overview-edge', group: 'overview', label: 'overview-edge', keys: [{ w: 'altDragEdge' }, '[', ']'] },
  { id: 'chart-step', group: 'charts', label: 'chart-step', keys: ['←', '→'] },
  { id: 'chart-ends', group: 'charts', label: 'chart-ends', keys: ['Home', 'End'] },
  { id: 'chart-code', group: 'charts', label: 'chart-code', keys: ['PgUp', 'PgDn'] },
  { id: 'chart-hide', group: 'charts', label: 'chart-hide', keys: ['Esc'] },
  { id: 'fullscreen', group: 'charts', label: 'fullscreen', keys: ['F'] },
  // V4b-1: zoom and pan on every chart (usePlotView.ts, plotViews.ts).
  { id: 'view-zoom-x', group: 'view', label: 'view-zoom-x', keys: [{ mod: 'Ctrl', wheel: true }] },
  { id: 'view-zoom-y', group: 'view', label: 'view-zoom-y', keys: [{ mod: 'Ctrl+Shift', wheel: true }] },
  { id: 'view-pan-x', group: 'view', label: 'view-pan-x', keys: [{ mod: 'Shift', wheel: true }] },
  { id: 'view-pan-y', group: 'view', label: 'view-pan-y', keys: [{ mod: 'Alt', wheel: true }] },
  { id: 'view-drag', group: 'view', label: 'view-drag', keys: [{ w: 'drag' }] },
  { id: 'view-right', group: 'view', label: 'view-right', keys: [{ w: 'rightDrag' }] },
  { id: 'view-axis', group: 'view', label: 'view-axis', keys: [{ w: 'axisDrag' }] },
  { id: 'view-select', group: 'view', label: 'view-select', keys: ['V'] },
  { id: 'view-pan', group: 'view', label: 'view-pan', keys: ['H'] },
  { id: 'view-box', group: 'view', label: 'view-box', keys: ['Z'] },
  { id: 'view-space', group: 'view', label: 'view-space', keys: [{ w: 'spaceDrag' }] },
  { id: 'view-middle', group: 'view', label: 'view-middle', keys: [{ w: 'middleDrag' }] },
  { id: 'view-fit', group: 'view', label: 'view-fit', keys: ['R', { w: 'dblClick' }] },
  { id: 'view-fity', group: 'view', label: 'view-fity', keys: ['Y'] },
  { id: 'view-back', group: 'view', label: 'view-back', keys: ['B', 'Shift+B'] },
  { id: 'view-step', group: 'view', label: 'view-step', keys: ['+', '-'] },
  { id: 'view-touch', group: 'view', label: 'view-touch', keys: [{ w: 'twoFingers' }] },
  { id: 'view-text', group: 'view', label: 'view-text', keys: ['T'] },
  { id: 'view-arrow', group: 'view', label: 'view-arrow', keys: ['A'] },
  { id: 'view-marker', group: 'view', label: 'view-marker', keys: ['M'] },
  { id: 'view-tool-esc', group: 'view', label: 'view-tool-esc', keys: ['Esc'] },
  { id: 'view-note-edit', group: 'view', label: 'view-note-edit', keys: [{ w: 'dblClick' }] },
  { id: 'view-note-delete', group: 'view', label: 'view-note-delete', keys: ['Delete', 'Backspace'] },
  { id: 'table-rows', group: 'tables', label: 'table-rows', keys: ['↑', '↓'] },
  { id: 'table-page', group: 'tables', label: 'table-page', keys: ['PgUp', 'PgDn'] },
  { id: 'table-ends', group: 'tables', label: 'table-ends', keys: ['Home', 'End'] },
  { id: 'splitter', group: 'panels', label: 'splitter', keys: [{ w: 'arrows' }] },
  { id: 'splitter-ends', group: 'panels', label: 'splitter-ends', keys: ['Home', 'End'] },
  { id: 'field-apply', group: 'panels', label: 'field-apply', keys: ['Enter'] },
  { id: 'field-revert', group: 'panels', label: 'field-revert', keys: ['Esc'] },
  // K16 (BL250): a file moved between logs in the Logs panel (LogCards.tsx).
  { id: 'logs-move', group: 'panels', label: 'logs-move', keys: [{ w: 'drag' }, 'Space', '↑', '↓', 'Enter'] },
];

type T = ReturnType<typeof useI18n>['t'];
type Key = Parameters<T>[0];

function keyText(t: T, k: KeyText): string {
  if (typeof k === 'string') return k;
  if ('w' in k) return t(`inl.keys.${k.w}` as Key);
  return `${k.mod}+${t('inl.keys.wheel')}`;
}

export default function KeyMap({ open, onClose }: { open: boolean; onClose(): void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);
  useDialogFocus(open, ref, onClose);
  if (!open) return null;
  return (
    <div className={css.backdrop} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={css.dialog} role="dialog" aria-modal="true" aria-labelledby="inl-keys-title" tabIndex={-1} data-testid="inl-keys">
        <div className={css.head}>
          <div>
            <h2 id="inl-keys-title" className={css.title}>{t('inl.keys.title')}</h2>
            <p className={css.sub}>{t('inl.keys.subtitle')}</p>
          </div>
          <button type="button" className={css.close} onClick={onClose} aria-label={t('inl.keys.close')} title={t('inl.keys.close')} data-autofocus="">
            <IconX size={16} />
          </button>
        </div>
        <div className={css.body} tabIndex={0} role="region" aria-label={t('inl.keys.title')}>
          {GROUPS.map((g) => (
            <div key={g} role="group" className={css.group} data-key-group={g} aria-labelledby={`inl-keys-${g}`}>
              <h3 id={`inl-keys-${g}`} className={css.groupTitle}>{t(`inl.keys.g.${g}` as Key)}</h3>
              <dl className={css.list}>
                {KEY_ROWS.filter((r) => r.group === g).map((r) => (
                  <div key={r.id} className={css.row} data-key-id={r.id}>
                    <dt className={css.desc}>{t(`inl.keys.${r.label}` as Key)}</dt>
                    <dd className={css.keys}>
                      {r.keys.map((k, i) => (
                        <kbd key={i} className={css.kbd}>{keyText(t, k)}</kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
