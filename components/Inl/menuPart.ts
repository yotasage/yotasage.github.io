/**
 * K13c (BL454, BL431, B-JS): the part `chartMenu` (lazyPart.tsx): the charts' context menu (ChartMenu.tsx) and the legend's
 * keys (LegendKeys.tsx), through menuParts.ts. Fetched without a wait once a chart draws a legend (useChartLegend.tsx'
 * slot), with its wait shown when a menu opens before it is there.
 */
import type * as MenuPartsModule from './menuParts';
import { part } from './lazyPart';

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
export const MENU = part('chartMenu', () => import('./menuParts') as Promise<typeof MenuPartsModule>);
