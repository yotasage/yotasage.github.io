/**
 * K13b (BL469): a `Pick` (SettingFields.tsx, the plotter's PlSelect) in a part of the page's first load, loaded with
 * the part `pick` when it shows, so the select's code stays out of the first load (B-JS). Until it is there the chosen
 * option's words show in its place (`inl-pick-wait`), and the wait is on the status line after 150 ms (lazyPart.tsx).
 */
import type { PlOption } from '../Plotter/PlSelect';
import type * as PickModule from './pickPart';
import { part, usePart } from './lazyPart';
import s from '../../styles/InlResults.module.css';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
const PICK = part('pick', () => import('./pickPart') as Promise<typeof PickModule>);

export default function LazyPick<T extends string>(p: { id: string; label: string; value: T; options: readonly PlOption<T>[]; onChange(v: T): void }) {
  const { mod } = usePart(PICK);
  if (!mod) return <span className={s.pickWait} data-testid="inl-pick-wait">{p.options.find(([v]) => v === p.value)?.[1] ?? ''}</span>;
  const P = mod.Pick;
  return <P {...p} />;
}
