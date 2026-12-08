// U2b-1: the plot's tools and view buttons in the toolbar row (ux.md §4): Pointer (hover), Zoom box and Pan as one
// group, then Fit (R, double click), zoom Back (B) and Forward (Shift+B), icon buttons with the keys in the tooltips
// (the plotter's icons and order).
import type { ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { IconArrowLeft, IconArrowRight, IconHand, IconMousePointer, IconResetView, IconSearch } from '../Plotter/PlotterIcons';
import type { PlotTool } from './usePlotView';
import r from '../../styles/FftPanels.module.css';

export interface PlotViewBarProps {
  tool: PlotTool;
  onTool: (t: PlotTool) => void;
  onFit: () => void;
  onBack: () => void;
  onForward: () => void;
  canBack: boolean;
  canForward: boolean;
}

export default function PlotViewBar(p: PlotViewBarProps) {
  const { t } = useI18n();
  const tools: { id: PlotTool; label: string; icon: ReactNode }[] = [
    { id: 'pointer', label: t('fft.view.pointer'), icon: <IconMousePointer /> },
    { id: 'zoom', label: t('fft.view.zoomBox'), icon: <IconSearch /> },
    { id: 'pan', label: t('fft.view.pan'), icon: <IconHand /> },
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
            data-testid={`fft-tool-${tool.id}`}
            onClick={() => p.onTool(tool.id)}
          >
            {tool.icon}
          </button>
        ))}
      </span>
      <span className={r.seg} role="group" aria-label={t('fft.view.zoom')}>
        {btn(t('fft.view.fit'), 'fft-view-fit', p.onFit, <IconResetView />, false, 'R')}
        {btn(t('fft.view.back'), 'fft-view-back', p.onBack, <IconArrowLeft />, !p.canBack, 'B')}
        {btn(t('fft.view.forward'), 'fft-view-forward', p.onForward, <IconArrowRight />, !p.canForward, 'Shift+B')}
      </span>
    </span>
  );
}
