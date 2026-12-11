/**
 * V6d (B-JS): the shared ColorSwatchPicker (components/UI, since the serial monitor's merge; the legend's colour popover and a note's popover) loaded on
 * first use (lazyPart.tsx; fetched with the other parts while the first files are read), with the plotter's colour
 * list and styles. Until it is there an empty box of the trigger's size holds its place; the wait is on the status line
 * after 150 ms.
 */
import type ColorSwatchPickerComponent from '../UI/ColorSwatchPicker';
import { part, usePart } from './lazyPart';
import s from '../../styles/InlShell.module.css';

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const SWATCH = part('colour', () => import('../UI/ColorSwatchPicker') as Promise<{ default: typeof ColorSwatchPickerComponent }>);

export default function SwatchPart(props: Parameters<typeof ColorSwatchPickerComponent>[0]) {
  const p = usePart(SWATCH);
  return p.mod ? <p.mod.default {...props} /> : <span className={s.swatchWait} aria-busy="true" />;
}
