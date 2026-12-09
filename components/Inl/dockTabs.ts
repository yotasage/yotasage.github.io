// The dock's tabs (L7b, V1a), here on their own (V6d, B-JS) so the page knows them while the dock's tables
// (InlDock.tsx and its tabs) load on the dock's first opening (lazyPart.tsx).
export const DOCK_TABS = ['codes', 'visits', 'runs', 'levels', 'notes'] as const;
export type DockTab = (typeof DOCK_TABS)[number];
