import React from 'react';

/**
 * Instrument control's own icons: inline SVG on a 16 px grid, 1.5 px strokes with round joins, drawn in
 * `currentColor`. Each is decoration (`aria-hidden`): the control it sits in carries the words.
 */
export type IconName =
  | 'home' | 'instruments' | 'files' | 'clock' | 'pulse' | 'sliders' | 'plus' | 'link' | 'unlink' | 'play' | 'stop'
  | 'pause' | 'note' | 'timer' | 'warn' | 'info' | 'pin' | 'more' | 'download' | 'trash' | 'folder' | 'cards'
  | 'bench' | 'close' | 'check' | 'search' | 'sun' | 'moon' | 'contrast' | 'share' | 'gear' | 'panel' | 'rail' | 'chevron'
  | 'eye' | 'copy' | 'merge' | 'usb' | 'keys' | 'power' | 'external' | 'row2' | 'row1' | 'single' | 'fit' | 'trend';

const PATHS: Readonly<Record<IconName, React.ReactNode>> = {
  home: <path d="M2.5 7.2 8 2.6l5.5 4.6V13a.6.6 0 0 1-.6.6H9.9V9.8H6.1v3.8H3.1a.6.6 0 0 1-.6-.6z" />,
  instruments: <><rect x="1.8" y="3.2" width="12.4" height="9.6" rx="1.6" /><path d="M4.2 9.4 6 6.6l1.7 3.6 1.5-2.4h2.6" /></>,
  files: <><path d="M4 1.9h5l3 3v8.6a.6.6 0 0 1-.6.6H4a.6.6 0 0 1-.6-.6v-11a.6.6 0 0 1 .6-.6z" /><path d="M8.8 2v3.2H12M5.6 8.4h4.8M5.6 10.8h3.2" /></>,
  clock: <><circle cx="8" cy="8" r="5.9" /><path d="M8 4.6V8l2.3 1.5" /></>,
  pulse: <path d="M1.6 8.4h2.7l1.6-4.6 2.6 8.6 1.9-5.4.9 1.4h3.1" />,
  sliders: <><path d="M2.2 4.6h6.2M11.6 4.6h2.2M2.2 11.4h2.2M7.6 11.4h6.2" /><circle cx="10" cy="4.6" r="1.6" /><circle cx="6" cy="11.4" r="1.6" /></>,
  plus: <path d="M8 3v10M3 8h10" />,
  link: <><path d="M6.7 9.3a2.7 2.7 0 0 0 3.8 0l2.3-2.3A2.7 2.7 0 0 0 9 3.2l-.8.8" /><path d="M9.3 6.7a2.7 2.7 0 0 0-3.8 0L3.2 9A2.7 2.7 0 0 0 7 12.8l.8-.8" /></>,
  unlink: <><path d="M9.6 10.2 10.5 9.3l2.3-2.3A2.7 2.7 0 0 0 9 3.2l-.8.8M6.4 5.8l-.9.9L3.2 9A2.7 2.7 0 0 0 7 12.8l.8-.8" /><path d="M2.6 2.6l10.8 10.8" /></>,
  play: <path d="M5 3.4v9.2a.4.4 0 0 0 .6.3l7.1-4.6a.4.4 0 0 0 0-.6L5.6 3.1a.4.4 0 0 0-.6.3z" fill="currentColor" stroke="none" />,
  stop: <rect x="3.6" y="3.6" width="8.8" height="8.8" rx="1.2" fill="currentColor" stroke="none" />,
  pause: <path d="M5.4 3.4v9.2M10.6 3.4v9.2" strokeWidth="2.2" />,
  note: <><path d="M9.9 3.1 12.9 6 6.2 12.7l-3.3.5.4-3.4z" /><path d="M8.6 4.4l3 3" /></>,
  timer: <><circle cx="8" cy="9" r="5" /><path d="M8 6.4V9l1.8 1.2M6.4 1.9h3.2M8 1.9V4" /></>,
  warn: <><path d="M8 2.3 14.2 13H1.8z" /><path d="M8 6.5v3.2M8 11.4v.1" /></>,
  info: <><circle cx="8" cy="8" r="5.9" /><path d="M8 7.3v3.6M8 5.1v.1" /></>,
  pin: <path d="M10.2 1.6 14.4 5.8 13 6.4 10.6 8.8 10.9 12 9.8 13.1 6.4 9.7 2.6 13.9 2 14 2.1 13.4 6.3 9.6 2.9 6.2 4 5.1 7.2 5.4 9.6 3z" strokeWidth="1.2" />,
  more: <><circle cx="3.4" cy="8" r="1.1" fill="currentColor" stroke="none" /><circle cx="8" cy="8" r="1.1" fill="currentColor" stroke="none" /><circle cx="12.6" cy="8" r="1.1" fill="currentColor" stroke="none" /></>,
  download: <path d="M8 2.4v7.4M4.9 7 8 10l3.1-3M2.8 12.9h10.4" />,
  trash: <path d="M2.8 4.4h10.4M6.2 4.2V2.8h3.6v1.4M4.2 4.6l.6 8.2a.8.8 0 0 0 .8.8h4.8a.8.8 0 0 0 .8-.8l.6-8.2M6.6 7v4M9.4 7v4" />,
  folder: <path d="M1.9 4.2a.8.8 0 0 1 .8-.8h3.1l1.5 1.7h6a.8.8 0 0 1 .8.8v6.3a.8.8 0 0 1-.8.8H2.7a.8.8 0 0 1-.8-.8z" />,
  cards: <><rect x="1.9" y="2.6" width="5.2" height="10.8" rx="1.2" /><rect x="8.9" y="2.6" width="5.2" height="10.8" rx="1.2" /></>,
  bench: <><rect x="1.6" y="3.4" width="12.8" height="9.2" rx="1.4" /><rect x="3.4" y="5.3" width="4.6" height="3.6" rx=".5" /><path d="M10 6h2.6M10 8.2h2.6M3.6 10.9h.1M5.8 10.9h.1M10.4 10.6h1.8" /></>,
  close: <path d="M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8" />,
  check: <path d="M3 8.4 6.4 11.6 13 4.6" />,
  search: <><circle cx="7.1" cy="7.1" r="4.4" /><path d="M10.4 10.4 13.6 13.6" /></>,
  sun: <><circle cx="8" cy="8" r="2.7" /><path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M3.5 12.5l1-1M11.5 4.5l1-1" /></>,
  moon: <path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8z" />,
  contrast: <><circle cx="8" cy="8" r="5.9" /><path d="M8 2.1a5.9 5.9 0 0 1 0 11.8z" fill="currentColor" stroke="none" /></>,
  share: <><rect x="2.2" y="2.2" width="4.4" height="4.4" rx=".7" /><rect x="9.4" y="2.2" width="4.4" height="4.4" rx=".7" /><rect x="2.2" y="9.4" width="4.4" height="4.4" rx=".7" /><path d="M9.6 9.6h1.8v1.8H9.6zM13.6 9.6v2M9.6 13.6h1.8M13.6 13.5v.1" /></>,
  gear: <><circle cx="8" cy="8" r="2" /><path d="M8 1.7v1.6M8 12.7v1.6M1.7 8h1.6M12.7 8h1.6M3.5 3.5l1.2 1.2M11.3 11.3l1.2 1.2M3.5 12.5l1.2-1.2M11.3 4.7l1.2-1.2" /></>,
  rail: <><rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.6" /><path d="M6.2 2.9v10.2M3.5 5.6h1.2M3.5 7.8h1.2" /></>,
  panel: <><rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.6" /><path d="M9.6 2.9v10.2M11.3 5.6h1.2M11.3 7.8h1.2" /></>,
  chevron: <path d="M4.4 6.2 8 9.8l3.6-3.6" />,
  eye: <><path d="M1.6 8S4 3.6 8 3.6 14.4 8 14.4 8 12 12.4 8 12.4 1.6 8 1.6 8z" /><circle cx="8" cy="8" r="1.9" /></>,
  copy: <><rect x="5.4" y="5.4" width="8" height="8" rx="1.2" /><path d="M10.6 5.2V3.4a.8.8 0 0 0-.8-.8H3.4a.8.8 0 0 0-.8.8v6.4a.8.8 0 0 0 .8.8h1.8" /></>,
  merge: <path d="M3 3.4h2.4c1.6 0 2.6 4.6 4.6 4.6H13M3 12.6h2.4c1.6 0 2.6-4.6 4.6-4.6M11 5.8 13.2 8 11 10.2" />,
  usb: <><path d="M8 14V3.4M6.2 5.2 8 3.2l1.8 2M8 10.6 4.8 8.8V7.2M8 12l3.2-1.8V8.6" /><circle cx="4.8" cy="6.4" r=".9" /><path d="M10.4 7.2h1.6v1.4h-1.6z" /></>,
  keys: <><rect x="2" y="2.6" width="4.6" height="4.2" rx=".8" /><rect x="9.4" y="2.6" width="4.6" height="4.2" rx=".8" /><rect x="2" y="9.2" width="4.6" height="4.2" rx=".8" /><rect x="9.4" y="9.2" width="4.6" height="4.2" rx=".8" strokeDasharray="1.6 1.4" /></>,
  power: <><path d="M8 2.2v5.4" /><path d="M4.7 4.4a5 5 0 1 0 6.6 0" /></>,
  external: <path d="M9.4 2.6h4v4M13.2 2.8 7.6 8.4M11.6 9.2v3.4a.8.8 0 0 1-.8.8H3.4a.8.8 0 0 1-.8-.8V5.2a.8.8 0 0 1 .8-.8h3.4" />,
  row2: <><rect x="1.8" y="2.6" width="5.4" height="4.4" rx=".8" /><rect x="8.8" y="2.6" width="5.4" height="4.4" rx=".8" /><rect x="1.8" y="9" width="5.4" height="4.4" rx=".8" /><rect x="8.8" y="9" width="5.4" height="4.4" rx=".8" /></>,
  row1: <><rect x="2.2" y="2.6" width="11.6" height="4.4" rx=".8" /><rect x="2.2" y="9" width="11.6" height="4.4" rx=".8" /></>,
  single: <><rect x="2.2" y="5.6" width="11.6" height="7.8" rx=".8" /><path d="M2.4 2.8h2.8M6.6 2.8h2.8M10.8 2.8h2.8" /></>,
  trend: <><path d="M2.2 2.4v11.4h11.6" /><path d="M4.6 10.6 7.2 7.2l2.2 1.9 3.8-4.8" /></>,
  fit: <path d="M2.6 6V3.4a.8.8 0 0 1 .8-.8H6M10 2.6h2.6a.8.8 0 0 1 .8.8V6M13.4 10v2.6a.8.8 0 0 1-.8.8H10M6 13.4H3.4a.8.8 0 0 1-.8-.8V10" />,
};

export default function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
