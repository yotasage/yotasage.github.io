// The toolbar's reading group (S5b, design.md "The shell"): Find (Ctrl+F), Filter (Ctrl+Shift+F), Colours ▾ (the colour
// rules' editor, D129, with ux.md's suggestions and the shared ColorSwatchPicker), Marks ▾ (bookmarks: toggle, next,
// previous, the list, D133), Undo and Redo (D134). Colour rules' one home is the Inspector (design.md); until S5c's
// Inspector holds them, Colours ▾ is where they are edited. The two popovers are ReadingPops.tsx, loaded on first use (S5d1).
import { useCallback, useRef, useState, type ReactNode } from 'react';
import tb from '../../styles/PlotterToolbar.module.css';
import ss from '../../styles/Serial.module.css';
import { ColoursPop, MarksPop } from './lazy';
import type { Reading } from './useReading';

const Svg = ({ children }: { children: ReactNode }) => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {children}
  </svg>
);
const IconFind = () => <Svg><circle cx="7" cy="7" r="4.25" /><path d="m10.2 10.2 3.3 3.3" /></Svg>;
const IconFilter = () => <Svg><path d="M2.5 3.5h11l-4.25 5v4l-2.5 1.25V8.5Z" /></Svg>;
const IconPalette = () => <Svg><path d="M8 2.25a5.75 5.75 0 1 0 0 11.5c1 0 1.25-.75.85-1.4-.5-.8.05-1.6 1-1.6h1.4a2.5 2.5 0 0 0 2.5-2.5c0-3.3-2.6-6-5.75-6Z" /><circle cx="5.25" cy="7" r=".6" /><circle cx="8" cy="5" r=".6" /><circle cx="10.75" cy="7" r=".6" /></Svg>;
const IconMark = () => <Svg><path d="M4.5 2.5h7v11L8 11l-3.5 2.5Z" /></Svg>;
const IconUndo = () => <Svg><path d="M5.5 4 2.5 7l3 3" /><path d="M2.5 7h7a4 4 0 0 1 0 8H7" /></Svg>;
const IconRedo = () => <Svg><path d="M10.5 4l3 3-3 3" /><path d="M13.5 7h-7a4 4 0 0 0 0 8H9" /></Svg>;

export default function ReadingTools({ rd }: { rd: Reading }) {
  const { t } = rd;
  const [pop, setPop] = useState<'colours' | 'marks' | null>(null);
  const colRef = useRef<HTMLButtonElement | null>(null);
  const markRef = useRef<HTMLButtonElement | null>(null);
  const has = !!rd.active;
  const filters = rd.filterList.filter((f) => f.on && f.text).length;
  const rules = rd.settings.rules.list.filter((r) => r.on).length;
  const close = useCallback(() => setPop(null), []);
  const filterText = filters ? t('serialSend.tb.filterN', { n: filters }) : t('serialSend.tb.filter');
  const coloursText = rules ? t('serialSend.tb.coloursN', { n: rules }) : t('serialSend.tb.colours');
  return (
    <div className={tb.group}>
      <button type="button" className={`${tb.btn} ${rd.find.open ? ss.tbOn : ''}`} aria-pressed={rd.find.open} disabled={!has} title={t('serialSend.tb.findTitle')} aria-label={t('serialSend.tb.find')} onClick={() => (rd.find.open ? rd.closeFind() : rd.openFind())} data-testid="serial-tb-find">
        <IconFind />
        <span className={ss.tbText}>{t('serialSend.tb.find')}</span>
      </button>
      <button type="button" className={`${tb.btn} ${filters ? ss.tbOn : ''}`} aria-pressed={rd.filterOpen} disabled={!has} title={t('serialSend.tb.filterTitle')} aria-label={filterText} onClick={() => (rd.filterOpen ? rd.setFilterOpen(false) : rd.openFilter())} data-testid="serial-tb-filter">
        <IconFilter />
        <span className={ss.tbText}>{filterText}</span>
        {filters > 0 && <span className={ss.tbCount} data-text={filters} aria-hidden="true" />}
      </button>
      <button ref={colRef} type="button" className={`${tb.btn} ${pop === 'colours' ? ss.tbOn : ''}`} aria-haspopup="dialog" aria-expanded={pop === 'colours'} title={t('serialSend.tb.coloursTitle')} aria-label={coloursText} onClick={() => setPop(pop === 'colours' ? null : 'colours')} data-testid="serial-tb-colours">
        <IconPalette />
        <span className={ss.tbText}>{coloursText}</span>
        {rules > 0 && <span className={ss.tbCount} data-text={rules} aria-hidden="true" />} ▾
      </button>
      <button ref={markRef} type="button" className={`${tb.btn} ${pop === 'marks' ? ss.tbOn : ''}`} aria-haspopup="dialog" aria-expanded={pop === 'marks'} disabled={!has} title={t('serialSend.tb.marksTitle')} aria-label={t('serialSend.tb.marks')} onClick={() => setPop(pop === 'marks' ? null : 'marks')} data-testid="serial-tb-marks">
        <IconMark />
        <span className={ss.tbText}>{t('serialSend.tb.marks')}</span> ▾
      </button>
      <button type="button" className={tb.btn} disabled={!rd.history.canUndo} title={rd.history.undoLabel ? t('serialSend.tb.undoWhat', { what: rd.history.undoLabel }) : t('serialSend.tb.undo')} aria-label={t('serialSend.tb.undo')} onClick={rd.undo} data-testid="serial-undo">
        <IconUndo />
      </button>
      <button type="button" className={tb.btn} disabled={!rd.history.canRedo} title={rd.history.redoLabel ? t('serialSend.tb.redoWhat', { what: rd.history.redoLabel }) : t('serialSend.tb.redo')} aria-label={t('serialSend.tb.redo')} onClick={rd.redo} data-testid="serial-redo">
        <IconRedo />
      </button>
      {pop === 'colours' && <ColoursPop rd={rd} anchor={colRef} onClose={close} />}
      {pop === 'marks' && <MarksPop rd={rd} anchor={markRef} onClose={close} />}
    </div>
  );
}
