// The serial monitor's few icons (16 px, currentColor), small enough for the first load instead of the plotter's set.
import type { ReactNode } from 'react';

function Svg({ size = 16, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const IconPlug = () => (
  <Svg>
    <path d="M6 2v3M10 2v3M4.5 5h7v2.5a3.5 3.5 0 0 1-7 0V5ZM8 11v3" />
  </Svg>
);
export const IconClock = () => (
  <Svg>
    <circle cx="8" cy="8" r="5.75" />
    <path d="M8 5v3.2l2 1.3" />
  </Svg>
);
export const IconText = () => (
  <Svg>
    <path d="M2.5 12.5 5.5 4l3 8.5M3.6 9.6h3.8M10 12.5l2-5.5 2 5.5M10.7 10.8h2.6" />
  </Svg>
);
/** S6d1: Wrap (a line running to the edge and turning back under itself). */
export const IconWrap = () => (
  <Svg>
    <path d="M2.5 4h11M2.5 8h9a2 2 0 0 1 0 4H8.5M10 10.5 8.5 12l1.5 1.5M2.5 12h3" />
  </Svg>
);
export const IconFreeze = () => (
  <Svg>
    <path d="M8 1.75v12.5M2.6 4.9l10.8 6.2M2.6 11.1l10.8-6.2M6.5 2.6 8 4l1.5-1.4M6.5 13.4 8 12l1.5 1.4" />
  </Svg>
);
export const IconCopy = () => (
  <Svg>
    <rect x="5.25" y="5.25" width="8" height="8.5" rx="1.5" />
    <path d="M10.75 5.25V3.5A1.25 1.25 0 0 0 9.5 2.25H4A1.25 1.25 0 0 0 2.75 3.5v6.25A1.25 1.25 0 0 0 4 11h1.25" />
  </Svg>
);
export const IconClear = () => (
  <Svg>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.5" />
  </Svg>
);
/** V0 (R23): the plotter's IconPanelLeft (`x` 6) and IconPanelRight (`x` 10) (PlotterIcons.tsx, 24 px grid) drawn on
 * this 16 px grid at the same size and stroke, so the toolbar's side panel toggles look as in the plotter and the INL &
 * DNL analyser without loading the plotter's icon set. */
export const IconPanelSide = ({ x }: { x: number }) => (
  <Svg>
    <rect x="2" y="2" width="12" height="12" rx="1.33" />
    <path d={`M${x} 2v12`} />
  </Svg>
);
export const IconClose = ({ size = 12 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Svg>
);
export const IconSun = () => (
  <Svg>
    <circle cx="8" cy="8" r="3" />
    <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
  </Svg>
);
export const IconMoon = () => (
  <Svg>
    <path d="M13.5 9.5A5.75 5.75 0 0 1 6.5 2.5a5.75 5.75 0 1 0 7 7Z" />
  </Svg>
);
export const IconSearch = ({ size = 16 }: { size?: number }) => (
  <Svg size={size}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3.25 3.25" />
  </Svg>
);
export const IconGear = () => (
  <Svg>
    <circle cx="8" cy="8" r="2.25" />
    <path d="M8 1.75v1.6M8 12.65v1.6M14.25 8h-1.6M3.35 8h-1.6M12.4 3.6l-1.15 1.15M4.75 11.25 3.6 12.4M12.4 12.4l-1.15-1.15M4.75 4.75 3.6 3.6" />
  </Svg>
);
export const IconKeys = () => (
  <Svg>
    <rect x="1.75" y="4" width="12.5" height="8" rx="1.5" />
    <path d="M4.25 6.5h.01M6.5 6.5h.01M8.75 6.5h.01M11 6.5h.01M4.25 8.5h.01M11 8.5h.01M6 10h4" />
  </Svg>
);
