// U2b-1: the plot's tools and view buttons in the toolbar row (ux.md §4): Pointer (hover), Zoom box and Pan as one
// group, then Fit (R, double click), zoom Back (B) and Forward (Shift+B), icon buttons with the keys in the tooltips
// (the plotter's icons and order). U2b-2 (R5): Zoom to tone (T) and Zoom to band (Shift+T) in the zoom group, on the
// views with a frequency axis (Spectrum, Integrated noise; not shown on the others). X2b-1b: the keys in the tooltips and
// aria-keyshortcuts come from the key table.
import type { ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { IconActivity, IconArrowLeft, IconArrowRight, IconArrowUpRight, IconHand, IconMousePointer, IconResetView, IconSearch, IconSpan, IconType } from '../Plotter/PlotterIcons';
import type { PlotTool } from './usePlotView';
import type { RunKeyId } from '../../lib/fft/keys';
import { keyAttrs, useMac } from './useFftKeys';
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
  const mac = useMac();
  // X2b-1b: each button's tooltip and aria-keyshortcuts from the key table (lib/fft/keys.ts, ./useFftKeys `keyAttrs`).
  const keyed = (word: Parameters<typeof t>[0], id?: RunKeyId) => {
    const k = id ? keyAttrs(id, mac) : null;
    return { title: t(word, k ? { key: k.hint } : undefined), keys: k?.aria };
  };
  // U8b: V, H and Z pick the tools (./usePlotKeys); U8d-2a: Text has no key (T is Zoom to tone), Arrow is A.
  const tools: { id: PlotTool; word: Parameters<typeof t>[0]; icon: ReactNode; key?: RunKeyId }[] = [
    { id: 'pointer', word: 'fft.view.pointer', icon: <IconMousePointer />, key: 'tool.pointer' },
    { id: 'zoom', word: 'fft.view.zoomBox', icon: <IconSearch />, key: 'tool.zoom' },
    { id: 'pan', word: 'fft.view.pan', icon: <IconHand />, key: 'tool.pan' },
    { id: 'text', word: 'fft.view.text', icon: <IconType /> },
    { id: 'arrow', word: 'fft.view.arrow', icon: <IconArrowUpRight />, key: 'tool.arrow' },
  ];
  const btn = (word: Parameters<typeof t>[0], id: RunKeyId, testId: string, onClick: () => void, icon: ReactNode, disabled = false) => {
    const k = keyed(word, id);
    return (
      <button type="button" className={`${r.segItem} ${r.iconItem}`} title={k.title} aria-label={k.title} aria-keyshortcuts={k.keys} data-testid={testId} disabled={disabled} onClick={onClick}>
        {icon}
      </button>
    );
  };
  return (
    <span className={r.viewBar} data-testid="fft-view-bar">
      <span className={r.seg} role="group" aria-label={t('fft.view.tools')}>
        {tools.map((tool) => {
          const k = keyed(tool.word, tool.key);
          return (
            <button
              key={tool.id}
              type="button"
              className={`${r.segItem} ${r.iconItem}`}
              aria-pressed={p.tool === tool.id}
              title={k.title}
              aria-label={k.title}
              aria-keyshortcuts={k.keys}
              data-testid={`fft-tool-${tool.id}`}
              onClick={() => p.onTool(tool.id)}
            >
              {tool.icon}
            </button>
          );
        })}
      </span>
      <span className={r.seg} role="group" aria-label={t('fft.view.zoom')}>
        {btn('fft.view.fit', 'view.fit', 'fft-view-fit', p.onFit, <IconResetView />)}
        {p.canTarget && btn('fft.view.tone', 'view.tone', 'fft-view-tone', p.onTone, <IconActivity />)}
        {p.canTarget && btn('fft.view.band', 'view.band', 'fft-view-band', p.onBand, <IconSpan />)}
        {btn('fft.view.back', 'view.back', 'fft-view-back', p.onBack, <IconArrowLeft />, !p.canBack)}
        {btn('fft.view.forward', 'view.forward', 'fft-view-forward', p.onForward, <IconArrowRight />, !p.canForward)}
      </span>
    </span>
  );
}
