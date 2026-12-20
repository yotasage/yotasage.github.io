/**
 * K19c (BL478): the theory's figures as figures of the Export tab, the provider's side. `theoryLoad` loads, once each,
 * the data modules of lib/inl/theory/ the figures need (a lazy chunk per module, the same the Theory tab's figure
 * groups share: components/Inl/theoryFig/figViews.ts `FIG_GROUPS`) and the figures' words; `theoryMake` then gives a
 * figure's plain build (figureInput.ts `FigureMake` without the look: lib/inl/export/theoryDraw.ts `theoryList` in the
 * export's print theme, at the page's size), or `empty` while its module is not loaded. Callers await `theoryLoad`
 * first (Preview.tsx, thumbs.ts, saving.ts), inside their own wait, and ask `makeFigure`, `figureSetup` and
 * `figureSize` (figureInput.ts' three for every other figure). The figures' data is the Theory tab's (memoised in
 * those modules), the two interactive ones at the figure's own position (`delta`, `pos`). Plain TypeScript; the part
 * `exportTab`.
 */
import { FIG_BY_ID, type FigModule } from '../../../lib/inl/theory/figures';
import type { FigData, Loc } from '../../../lib/inl/theory/frame';
import { theoryData, theoryFigSize, theoryIdOf, theoryList, theoryOwnSize, theoryPage, THEORY_XGRID, type TheoryWords } from '../../../lib/inl/export/theoryDraw';
import type { ExportSetup } from '../../../lib/plotter/exportPresets';
import { figureMake, ownSetup, ownSize, type FigureEnv, type FigureMake, type FigureMiss } from './figureInput';
import type { SweepLanes } from '../overviewLanes';
import type { ExportFigure } from '../../../lib/inl/exportTab/doc';
import type { ChartTheme } from '../../../lib/inl/chart/theme';
import type { DisplayList } from '../../../lib/plotter/scene/list';
import type { FigureSize } from '../../../lib/inl/export/figures';
import type { TFunc } from '../../../lib/ui/i18n';

type DataModule = Readonly<Record<string, unknown>>;

/** Each data module as one `import()` (TS2835: TypeScript wants an extension, which Turbopack does not resolve). */
const LOADERS: Readonly<Record<FigModule, () => Promise<DataModule>>> = {
  // @ts-expect-error TS2835 (CLAUDE.md)
  linesFig: () => import('../../../lib/inl/theory/linesFig') as Promise<DataModule>,
  // @ts-expect-error TS2835
  poolFig: () => import('../../../lib/inl/theory/poolFig') as Promise<DataModule>,
  // @ts-expect-error TS2835
  bitsFig: () => import('../../../lib/inl/theory/bitsFig') as Promise<DataModule>,
  // @ts-expect-error TS2835
  noiseFig: () => import('../../../lib/inl/theory/noiseFig') as Promise<DataModule>,
  // @ts-expect-error TS2835
  adcFig: () => import('../../../lib/inl/theory/adcFig') as Promise<DataModule>,
  // @ts-expect-error TS2835
  fullscaleFig: () => import('../../../lib/inl/theory/fullscaleFig') as Promise<DataModule>,
  // @ts-expect-error TS2835
  driftFig: () => import('../../../lib/inl/theory/driftFig') as Promise<DataModule>,
};

const loaded = new Map<FigModule, DataModule>();
const loading = new Map<FigModule, Promise<void>>();
let wordsLoad: Promise<unknown> | null = null;
let wordsDone = false;

/** True when every theory figure of `kinds` can be drawn now. */
export function theoryReady(kinds: readonly string[]): boolean {
  for (const k of kinds) {
    const id = theoryIdOf(k);
    const f = id ? FIG_BY_ID.get(id) : undefined;
    if (f && !loaded.has(f.mod)) return false;
  }
  return wordsDone || !kinds.some((k) => theoryIdOf(k));
}

/** Loads what the theory figures of `kinds` need (nothing for other kinds); a failed load is tried again next time. */
export async function theoryLoad(kinds: readonly string[]): Promise<void> {
  const mods = new Set<FigModule>();
  for (const k of kinds) {
    const id = theoryIdOf(k);
    const f = id ? FIG_BY_ID.get(id) : undefined;
    if (f && !loaded.has(f.mod)) mods.add(f.mod);
  }
  if (!mods.size && (wordsDone || !kinds.some((k) => theoryIdOf(k)))) return;
  // @ts-expect-error TS2835
  wordsLoad ??= import('../../../lib/ui/i18nRegister/inlTheoryFigs').then(
    () => {
      wordsDone = true;
    },
    (e: unknown) => {
      wordsLoad = null;
      throw e;
    },
  );
  const jobs: Promise<unknown>[] = [wordsLoad];
  for (const mod of mods) {
    let p = loading.get(mod);
    if (!p) {
      p = LOADERS[mod]().then(
        (m) => {
          loaded.set(mod, m);
          loading.delete(mod);
        },
        (e: unknown) => {
          loading.delete(mod);
          throw e;
        },
      );
      loading.set(mod, p);
    }
    jobs.push(p);
  }
  await Promise.all(jobs);
}

/** Figure `id`'s data at `options`, or null while its module is not loaded. */
export function theoryFigData(id: string, options: Readonly<Record<string, unknown>> = {}): FigData | null {
  const f = FIG_BY_ID.get(id);
  const m = f ? loaded.get(f.mod) : undefined;
  return m ? theoryData(m, id, options) : null;
}

/** The figures' words in the page's language (`inl.xt.th.loc` says which; the placeholders kept for frame.ts). */
export function theoryWords(id: string, t: TFunc): TheoryWords {
  const loc: Loc = t('inl.xt.th.loc') === 'nb' ? 'nb' : 'en';
  return { loc, raw: (key) => t(`inl.th.fig.${id}.${key}`) };
}

export type TheoryMake = { look: false; size: FigureSize; build(theme: ChartTheme, width: number, height: number): DisplayList };

/** How to draw theory figure `fig` (figureInput.ts' `FigureMake` without the look), or `empty` before `theoryLoad`. */
export function theoryMake(fig: Pick<ExportFigure, 'kind' | 'options' | 'title'>, t: TFunc): TheoryMake | 'empty' {
  const id = theoryIdOf(fig.kind);
  if (!id) return 'empty';
  const data = theoryFigData(id, fig.options);
  if (!data || !wordsDone) return 'empty';
  const words = theoryWords(id, t);
  const xGrid = THEORY_XGRID.has(id);
  return { look: false, size: theoryOwnSize(id, !!fig.title.trim()), build: (th, w, h) => theoryList(data, words, th, w, h, { title: fig.title, xGrid }) };
}

// ---- The pipeline's three questions, with the theory's figures answered here ----
// K19c: figureInput.ts (`figureMake`, `ownSetup`, `ownSize`) answers them for every other figure; the preview, the
// thumbnails and the files ask through these, so a theory figure never needs the session.

/** How to draw `fig`: a theory figure's plain build, any other's `figureMake`. */
export function makeFigure(fig: ExportFigure, env: FigureEnv, lanes?: SweepLanes | null): FigureMake | FigureMiss {
  return fig.source.kind === 'theory' ? theoryMake(fig, env.t) : figureMake(fig, env, lanes);
}

/** The page `fig` is drawn on: its own size, a theory figure's as high as its panels need at the page's width
 *  (theoryDraw.ts `theoryPage`), else `ownSetup`. */
export function figureSetup(setup: ExportSetup, fig: ExportFigure): ExportSetup {
  const id = fig.size ? null : theoryIdOf(fig.kind);
  return id ? theoryPage(setup, id, !!fig.title.trim()) : ownSetup(setup, fig);
}

/** `fig`'s own size: a theory figure's panels side by side, else `ownSize`. */
export const figureSize = (fig: ExportFigure): FigureSize => theoryFigSize(fig) ?? ownSize(fig);
