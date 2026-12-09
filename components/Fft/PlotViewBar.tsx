// U2b-1: the plot's tools and view buttons in the toolbar row (ux.md §4): Pointer (hover), Zoom box and Pan as one
// group, then Fit (R, double click), zoom Back (B) and Forward (Shift+B), icon buttons with the keys in the tooltips
// (the plotter's icons and order). U2b-2 (R5): Zoom to tone (T) and Zoom to band (Shift+T) in the zoom group, on the
// views with a frequency axis (Spectrum, Integrated noise; not shown on the others).
import type { ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { IconActivity, IconArrowLeft, IconArrowRight, IconArrowUpRight, IconHand, IconMousePointer, IconResetView, IconSearch, IconSpan, IconType } from '../Plotter/PlotterIcons';
import type { PlotTool } from './usePlotView';
import r from '../../styles/FftPanels.module.css';

export interface PlotViewBarProps {
  tool: PlotTool;
  onTool: (t: PlotTool) => void;
  onFit: () => void;
  onBack: () => void;
  onForward: () => void;
  onTone: () => void;
  onBand: () => void;
  /** The view has a frequency axis (Spectrum, Integrated noise). */
  canTarget: boolean;
  canBack: boolean;
  canForward: boolean;
}

export default function PlotViewBar(p: PlotViewBarProps) {
  const { t } = useI18n();
  // U8b: V, H and Z pick the tools (./usePlotKeys).
  const tools: { id: PlotTool; label: string; icon: ReactNode; key: string }[] = [
    { id: 'pointer', label: t('fft.view.pointer'), icon: <IconMousePointer />, key: 'V' },
    { id: 'zoom', label: t('fft.view.zoomBox'), icon: <IconSearch />, key: 'Z' },
    { id: 'pan', label: t('fft.view.pan'), icon: <IconHand />, key: 'H' },
    // U8d-2a (D43): the notes' tools (the plotter's icons); Text has no key (T is Zoom to tone), Arrow is A.
    { id: 'text', label: t('fft.view.text'), icon: <IconType />, key: '' },
    { id: 'arrow', label: t('fft.view.arrow'), icon: <IconArrowUpRight />, key: 'A' },
  ];
  const btn = (label: string, testId: string, onClick: () => void, icon: ReactNode, disabled = false, keys?: string) => (
    <button type="button" className={`${r.segItem} ${r.iconItem}`} title={label} aria-label={label} aria-keyshortcuts={keys} data-testid={testId} disabled={disabled} onClick={onClick}>
      {icon}
    </button>
  );
  return (
    <span className={r.viewBar} data-testid="fft-view-bar">
      <span className={r.seg} role="group" aria-label={t('fft.view.tools')}>
        {tools.map((tool) => (
          <button
            key={tool.id}
            type="button"
            className={`${r.segItem} ${r.iconItem}`}
            aria-pressed={p.tool === tool.id}
            title={tool.label}
            aria-label={tool.label}
            aria-keyshortcuts={tool.key || undefined}
            data-testid={`fft-tool-${tool.id}`}
            onClick={() => p.onTool(tool.id)}
          >
            {tool.icon}
          </button>
        ))}
      </span>
      <span className={r.seg} role="group" aria-label={t('fft.view.zoom')}>
        {btn(t('fft.view.fit'), 'fft-view-fit', p.onFit, <IconResetView />, false, 'R')}
        {p.canTarget && btn(t('fft.view.tone'), 'fft-view-tone', p.onTone, <IconActivity />, false, 'T')}
        {p.canTarget && btn(t('fft.view.band'), 'fft-view-band', p.onBand, <IconSpan />, false, 'Shift+T')}
        {btn(t('fft.view.back'), 'fft-view-back', p.onBack, <IconArrowLeft />, !p.canBack, 'B')}
        {btn(t('fft.view.forward'), 'fft-view-forward', p.onForward, <IconArrowRight />, !p.canForward, 'Shift+B')}
      </span>
    </span>
  );
}
