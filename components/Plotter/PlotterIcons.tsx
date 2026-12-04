import React from 'react';

interface IconProps {
  size?: number;
  style?: React.CSSProperties;
}

function Svg({ size = 14, style, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      {children}
    </svg>
  );
}

export const IconEye = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx={12} cy={12} r={3} />
  </Svg>
);

export const IconEyeOff = (p: IconProps) => (
  <Svg {...p}>
    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94" />
    <path d="M9.9 4.24A10.9 10.9 0 0 1 12 4c6.5 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
    <line x1={2} y1={2} x2={22} y2={22} />
  </Svg>
);

export const IconUpload = (p: IconProps) => (
  <Svg {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1={12} y1={3} x2={12} y2={15} />
  </Svg>
);

export const IconPaste = (p: IconProps) => (
  <Svg {...p}>
    <rect x={8} y={2} width={8} height={4} rx={1} />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
  </Svg>
);

export const IconPlus = (p: IconProps) => (
  <Svg {...p}>
    <line x1={12} y1={5} x2={12} y2={19} />
    <line x1={5} y1={12} x2={19} y2={12} />
  </Svg>
);

export const IconTrash = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </Svg>
);

export const IconCrosshair = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={12} cy={12} r={8} />
    <line x1={22} y1={12} x2={18} y2={12} />
    <line x1={6} y1={12} x2={2} y2={12} />
    <line x1={12} y1={6} x2={12} y2={2} />
    <line x1={12} y1={22} x2={12} y2={18} />
  </Svg>
);

export const IconSearch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={11} cy={11} r={7} />
    <line x1={21} y1={21} x2={16.65} y2={16.65} />
  </Svg>
);

export const IconHand = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 11V6a2 2 0 0 0-4 0v4" />
    <path d="M14 10V4a2 2 0 0 0-4 0v6" />
    <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
    <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
  </Svg>
);

export const IconGrid = (p: IconProps) => (
  <Svg {...p}>
    <rect x={3} y={3} width={18} height={18} rx={2} />
    <line x1={3} y1={9} x2={21} y2={9} />
    <line x1={3} y1={15} x2={21} y2={15} />
    <line x1={9} y1={3} x2={9} y2={21} />
    <line x1={15} y1={3} x2={15} y2={21} />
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
export const IconResetView = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 12a9 9 0 1 0 2.64-6.36L3 8.27" />
    <polyline points="3 3 3 8.27 8.27 8.27" />
    <rect x={9} y={9} width={6} height={6} rx={1} />
  </Svg>
);

export const IconDownload = (p: IconProps) => (
  <Svg {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1={12} y1={15} x2={12} y2={3} />
  </Svg>
);

export const IconActivity = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
  </Svg>
);

export const IconCopy = (p: IconProps) => (
  <Svg {...p}>
    <rect x={9} y={9} width={13} height={13} rx={2} />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </Svg>
);

export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="20 6 9 17 4 12" />
  </Svg>
);

export const IconX = (p: IconProps) => (
  <Svg {...p}>
    <line x1={18} y1={6} x2={6} y2={18} />
    <line x1={6} y1={6} x2={18} y2={18} />
  </Svg>
);

export const IconRuler = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 7h18v10H3z" />
    <line x1={7} y1={7} x2={7} y2={11} />
    <line x1={11} y1={7} x2={11} y2={13} />
    <line x1={15} y1={7} x2={15} y2={11} />
  </Svg>
);

export const IconChart = (p: IconProps) => (
  <Svg {...p}>
    <line x1={18} y1={20} x2={18} y2={10} />
    <line x1={12} y1={20} x2={12} y2={4} />
    <line x1={6} y1={20} x2={6} y2={14} />
  </Svg>
);

export const IconCalculator = (p: IconProps) => (
  <Svg {...p}>
    <rect x={4} y={2} width={16} height={20} rx={2} />
    <line x1={8} y1={6} x2={16} y2={6} />
    <line x1={8} y1={11} x2={8} y2={11.01} />
    <line x1={12} y1={11} x2={12} y2={11.01} />
    <line x1={16} y1={11} x2={16} y2={11.01} />
    <line x1={8} y1={15} x2={8} y2={15.01} />
    <line x1={12} y1={15} x2={12} y2={15.01} />
    <line x1={16} y1={15} x2={16} y2={18} />
  </Svg>
);

export const IconSliders = (p: IconProps) => (
  <Svg {...p}>
    <line x1={4} y1={6} x2={20} y2={6} />
    <line x1={4} y1={12} x2={20} y2={12} />
    <line x1={4} y1={18} x2={20} y2={18} />
    <circle cx={9} cy={6} r={2} />
    <circle cx={15} cy={12} r={2} />
    <circle cx={10} cy={18} r={2} />
  </Svg>
);

export const IconPin = (p: IconProps) => (
  <Svg {...p}>
    <polygon points="12 3 19 10 12 17 5 10 12 3" />
    <line x1={12} y1={17} x2={12} y2={22} />
  </Svg>
);

export const IconType = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="4 7 4 4 20 4 20 7" />
    <line x1={9} y1={20} x2={15} y2={20} />
    <line x1={12} y1={4} x2={12} y2={20} />
  </Svg>
);

export const IconArrowUpRight = (p: IconProps) => (
  <Svg {...p}>
    <line x1={5} y1={19} x2={19} y2={5} />
    <polyline points="9 5 19 5 19 15" />
  </Svg>
);

export const IconMagnet = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 15v-2a6 6 0 1 1 12 0v2" />
    <rect x={4} y={15} width={4} height={5} rx={1} />
    <rect x={16} y={15} width={4} height={5} rx={1} />
  </Svg>
);

export const IconChevronDown = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="6 9 12 15 18 9" />
  </Svg>
);

export const IconChevronUp = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="18 15 12 9 6 15" />
  </Svg>
);

export const IconChevronLeft = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="15 18 9 12 15 6" />
  </Svg>
);

export const IconChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <polyline points="9 18 15 12 9 6" />
  </Svg>
);

export const IconUndo = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 14L4 9l5-5" />
    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
  </Svg>
);

export const IconRedo = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15 14l5-5-5-5" />
    <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
  </Svg>
);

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

export const IconKeyboard = (p: IconProps) => (
  <Svg {...p}>
    <rect x={2} y={5} width={20} height={14} rx={2} />
    <line x1={6} y1={9} x2={6.01} y2={9} />
    <line x1={10} y1={9} x2={10.01} y2={9} />
    <line x1={14} y1={9} x2={14.01} y2={9} />
    <line x1={18} y1={9} x2={18.01} y2={9} />
    <line x1={7} y1={15} x2={17} y2={15} />
  </Svg>
);

export const IconDatabase = (p: IconProps) => (
  <Svg {...p}>
    <ellipse cx={12} cy={5} rx={8} ry={3} />
    <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
    <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3" />
  </Svg>
);

export const IconSave = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
  </Svg>
);

export const IconFolderOpen = (p: IconProps) => (
  <Svg {...p}>
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </Svg>
);

export const IconSunPaper = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={12} cy={12} r={4} />
    <line x1={12} y1={2} x2={12} y2={4} />
    <line x1={12} y1={20} x2={12} y2={22} />
    <line x1={4.93} y1={4.93} x2={6.34} y2={6.34} />
    <line x1={17.66} y1={17.66} x2={19.07} y2={19.07} />
    <line x1={2} y1={12} x2={4} y2={12} />
    <line x1={20} y1={12} x2={22} y2={12} />
    <line x1={4.93} y1={19.07} x2={6.34} y2={17.66} />
    <line x1={17.66} y1={6.34} x2={19.07} y2={4.93} />
  </Svg>
);

export const IconAlertTriangle = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <line x1={12} y1={9} x2={12} y2={13} />
    <line x1={12} y1={17} x2={12.01} y2={17} />
  </Svg>
);

export const IconGripVertical = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={9} cy={6} r={1} fill="currentColor" />
    <circle cx={15} cy={6} r={1} fill="currentColor" />
    <circle cx={9} cy={12} r={1} fill="currentColor" />
    <circle cx={15} cy={12} r={1} fill="currentColor" />
    <circle cx={9} cy={18} r={1} fill="currentColor" />
    <circle cx={15} cy={18} r={1} fill="currentColor" />
  </Svg>
);

export const IconEdit = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </Svg>
);

export const IconSparkles = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
    <line x1={19} y1={3} x2={19} y2={7} />
    <line x1={17} y1={5} x2={21} y2={5} />
  </Svg>
);

export const IconHelpCircle = (p: IconProps) => (
  <Svg {...p}>
    <circle cx={12} cy={12} r={10} />
    <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
    <line x1={12} y1={17} x2={12.01} y2={17} />
  </Svg>
);


