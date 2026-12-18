import type React from 'react';

/*
 * V6d (B-JS): the INL & DNL analyser's icons, the 28 it draws copied from the plotter's icon module
 * (components/Plotter/PlotterIcons.tsx, 69 icons), so its first load does not carry the others (the bundler keeps a
 * module whole). As there (U3a, F35, docs/plotter/design.md §11): drawn on a 24 px grid (a few on the 16 px grid,
 * `box={16}`), 16 px by default (`--pl-icon`), with one stroke weight scaled so it is 1.5 px on screen at any size.
 */

interface IconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

function Svg({ size = 16, box = 24, className, style, children }: IconProps & { box?: number; children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${box} ${box}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={(1.5 * box) / size}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={style}
    >
      {children}
    </svg>
  );
}

export const IconArrowLeft = (p: IconProps) => (
  <Svg {...p}>
    <line x1={19} y1={12} x2={5} y2={12} />
    <polyline points="12 19 5 12 12 5" />
  </Svg>
);

export const IconArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <line x1={5} y1={12} x2={19} y2={12} />
    <polyline points="12 5 19 12 12 19" />
  </Svg>
);

export const IconArrowUpRight = (p: IconProps) => (
  <Svg {...p}>
    <line x1={5} y1={19} x2={19} y2={5} />
    <polyline points="9 5 19 5 19 15" />
  </Svg>
);

export const IconDownload = (p: IconProps) => (
  <Svg {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1={12} y1={15} x2={12} y2={3} />
  </Svg>
);

export const IconFolderOpen = (p: IconProps) => (
  <Svg {...p}>
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </Svg>
);

export const IconGear = (p: IconProps) => (
  <Svg {...p} box={16}>
    <circle cx={8} cy={8} r={2} />
    <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" />
  </Svg>
);

/** The dock's open and close chevrons (16 px grid). */

export const IconHand = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 11V6a2 2 0 0 0-4 0v4" />
    <path d="M14 10V4a2 2 0 0 0-4 0v6" />
    <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
    <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
  </Svg>
);

export const IconHelpCircle = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={12} cy={12} r={10} />
    <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
    <line x1={12} y1={17} x2={12.01} y2={17} />
  </Svg>
);

/** K8 (BL417): the chart note's mark. */
export const IconInfo = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={12} cy={12} r={10} />
    <line x1={12} y1={16} x2={12} y2={11} />
    <line x1={12} y1={8} x2={12.01} y2={8} />
  </Svg>
);

export const IconLayers = (p: IconProps) => (
  <Svg {...p}>
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 12 12 17 22 12" />
    <polyline points="2 17 12 22 22 17" />
  </Svg>
);

export const IconMaximize = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1={21} y1={3} x2={14} y2={10} />
    <line x1={3} y1={21} x2={10} y2={14} />
  </Svg>
);

/** Reset view (F17): a counter-clockwise arrow around the plot frame, unlike Fullscreen's outward arrows. */

export const IconMinimize = (p: IconProps) => (
  <Svg {...p}><polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" /><line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" /></Svg>
);

export const IconMoon = (p: IconProps) => (
  <Svg {...p} box={16}>
    <path d="M8.5 2a4.75 4.75 0 0 0 5.5 5.5A6 6 0 1 1 8.5 2Z" />
  </Svg>
);

export const IconMore = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={5} cy={12} r={1.2} fill="currentColor" />
    <circle cx={12} cy={12} r={1.2} fill="currentColor" />
    <circle cx={19} cy={12} r={1.2} fill="currentColor" />
  </Svg>
);

/** Duplicate a selected item (Copy is the figure as PNG). */

export const IconMousePointer = (p: IconProps) => (
  <Svg {...p}><path d="m4 4 7.07 17 2.51-7.39L21 11.07z" /></Svg>
);

export const IconPanelLeft = (p: IconProps) => (
  <Svg {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="9" y1="3" x2="9" y2="21" /></Svg>
);

/** H2a: the headline strip's toggle (a panel's top row). */
export const IconPanelTop = (p: IconProps) => (
  <Svg {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="3" y1="9" x2="21" y2="9" /></Svg>
);

export const IconPanelRight = (p: IconProps) => (
  <Svg {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="15" y1="3" x2="15" y2="21" /></Svg>
);

export const IconPaste = (p: IconProps) => (
  <Svg {...p}>
    <rect x={8} y={2} width={8} height={4} rx={1} />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
  </Svg>
);

export const IconPin = (p: IconProps) => (
  <Svg {...p}>
    <polygon points="12 3 19 10 12 17 5 10 12 3" />
    <line x1={12} y1={17} x2={12} y2={22} />
  </Svg>
);

export const IconRedo = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15 14l5-5-5-5" />
    <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
  </Svg>
);

export const IconResetView = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 12a9 9 0 1 0 2.64-6.36L3 8.27" />
    <polyline points="3 3 3 8.27 8.27 8.27" />
    <rect x={9} y={9} width={6} height={6} rx={1} />
  </Svg>
);

/** Fit Y (O1a): a vertical double arrow between two bars. */

export const IconSearch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={11} cy={11} r={7} />
    <line x1={21} y1={21} x2={16.65} y2={16.65} />
  </Svg>
);

export const IconSparkles = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
    <line x1={19} y1={3} x2={19} y2={7} />
    <line x1={17} y1={5} x2={21} y2={5} />
  </Svg>
);

export const IconSun = (p: IconProps) => (
  <Svg {...p} box={16}>
    <circle cx={8} cy={8} r={2.75} />
    <path d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9" />
  </Svg>
);

/** W5a: remove a log or a file (the plotter's dataset trash). */
export const IconTrash = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </Svg>
);

export const IconType = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="4 7 4 4 20 4 20 7" />
    <line x1={9} y1={20} x2={15} y2={20} />
    <line x1={12} y1={4} x2={12} y2={20} />
  </Svg>
);

export const IconUndo = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 14L4 9l5-5" />
    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
  </Svg>
);

export const IconUploadCloud = (p: IconProps) => (
  <Svg {...p}><polyline points="16 16 12 12 8 16" /><line x1="12" y1="12" x2="12" y2="21" /><path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" /></Svg>
);

export const IconX = (p: IconProps) => (
  <Svg {...p}>
    <line x1={18} y1={6} x2={6} y2={18} />
    <line x1={6} y1={6} x2={18} y2={18} />
  </Svg>
);
