import {
  ArrowUpRight,
  Crosshair,
  Hand,
  Magnet,
  MapPin,
  MousePointer2,
  RectangleHorizontal,
  Search,
  Type,
} from './StudioIcons';
import { CursorSnapMode, InteractionTool } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';

interface CanvasToolRailProps {
  tool: InteractionTool;
  snapMode: CursorSnapMode;
  onSelectTool: (tool: InteractionTool) => void;
  onCycleSnapMode: () => void;
}

export default function CanvasToolRail({
  tool,
  snapMode,
  onSelectTool,
  onCycleSnapMode,
}: CanvasToolRailProps) {
  const { t } = useI18n();

  const items: Array<{
    id: InteractionTool;
    kbd: string;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'cursors', kbd: '1', label: t('plotter.tool.cursors'), icon: <MousePointer2 size={15} /> },
    { id: 'zoom', kbd: '2', label: t('plotter.tool.zoom'), icon: <Search size={15} /> },
    { id: 'pan', kbd: '3', label: t('plotter.tool.pan'), icon: <Hand size={15} /> },
    { id: 'marker', kbd: '4', label: t('plotter.tool.marker'), icon: <MapPin size={15} /> },
    { id: 'textbox', kbd: '5', label: t('plotter.tool.textbox'), icon: <Type size={15} /> },
    { id: 'arrow', kbd: '6', label: t('plotter.tool.arrow'), icon: <ArrowUpRight size={15} /> },
    { id: 'span', kbd: '7', label: t('plotter.studio.toolSpan'), icon: <RectangleHorizontal size={15} /> },
  ];

  const snapLabel =
    snapMode === 'free'
      ? 'Snap: Free (S)'
      : snapMode === 'selected'
        ? 'Snap: Selected Trace (S)'
        : 'Snap: Closest Trace (S)';

  return (
    <div
      className={studio.toolRail}
      role="toolbar"
      aria-label={t('plotter.studio.toolRail')}
      data-testid="plotter-tool-rail"
    >
      {items.map((item, idx) => (
        <div key={item.id} style={{ display: 'contents' }}>
          {idx === 3 && <div className={studio.toolRailDivider} />}
          <button
            type="button"
            className={`${studio.toolRailBtn} ${tool === item.id ? studio.toolRailBtnActive : ''}`}
            title={`${item.label} (${item.kbd})`}
            aria-label={item.label}
            aria-pressed={tool === item.id}
            data-testid={`plotter-tool-${item.id}`}
            onClick={() => onSelectTool(item.id)}
          >
            {item.icon}
            <span className={studio.toolRailKbd} aria-hidden="true">
              {item.kbd}
            </span>
          </button>
        </div>
      ))}
      <div className={studio.toolRailDivider} />
      <button
        type="button"
        className={`${studio.toolRailBtn} ${snapMode !== 'free' ? studio.toolRailBtnActive : ''}`}
        title={snapLabel}
        aria-label={snapLabel}
        data-testid="plotter-snap-toggle"
        onClick={onCycleSnapMode}
      >
        {snapMode === 'free' ? <Crosshair size={14} /> : <Magnet size={14} />}
        <span className={studio.toolRailKbd} aria-hidden="true">
          S
        </span>
      </button>
    </div>
  );
}
