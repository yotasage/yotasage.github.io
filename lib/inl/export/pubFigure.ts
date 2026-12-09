/**
 * P6c-2 (D54, D55): the files of the dialog "Figure for publication…" (components/Inl/FigureExport.tsx), at an export
 * setup: PNG at the setup's DPI with its pHYs chunk, SVG and PDF (figures.ts), the matplotlib script (pyspec +
 * python.ts) and a ZIP of all five (PDF, SVG, PNG, the script and its `_data.csv`) through fflate. The drawn files
 * come from one display list, built once per ZIP; the ZIP's script always reads its data from the CSV beside it
 * (`embedLimit: 0`) and saves its own PDF and PNG under `<stem>_matplotlib`, so running it does not overwrite the
 * drawn ones. Loaded with the dialog (the part `figExport`), never in the first load.
 */
import { strToU8, zipSync } from 'fflate';
import type { ExportSetup } from '../../plotter/exportPresets';
import { LIGHT_THEME, type ChartTheme } from '../chart/theme';
import { figureLayout, figureList, figurePdf, figurePng, figureSvg, pubFont, type FigureLayout, type FigureSize, type FigureSource } from './figures';
import { withDpi } from './pngDpi';
import type { PyExtras } from './pyspec/common';
import { figureSpec, type FigureInput } from './pyspec/index';
import { pythonScript, type PythonFile } from './python';
import { safeFileName } from './tables';

/** A chart the dialog can export (components/Inl/figureRegistry.ts' `Figure`). */
export interface PubSource extends FigureSource {
  name: string;
  py?(theme: ChartTheme, size: FigureSize): [FigureInput, PyExtras?];
}

/** The file stem of a figure (its name made safe, as the one-click exports). */
export const pubStem = (src: PubSource): string => safeFileName(src.name, 'x').slice(0, -2);

async function printSet(lay: FigureLayout) {
  const set = await pubFont(lay.font);
  return { set, theme: { ...LIGHT_THEME, sans: set.css, mono: set.css } as ChartTheme };
}

/** The display list the files draw, with its font and layout (the preview draws the same). */
export async function pubList(src: PubSource, setup: ExportSetup) {
  const lay = figureLayout(setup, src.size);
  const { set, theme } = await printSet(lay);
  return { lay, set, list: figureList(src, theme, lay) };
}

/** The matplotlib script of `src` at `setup` (null when the chart has no Python figure). */
export async function pubPython(src: PubSource, setup: ExportSetup, o: { stem?: string; embedLimit?: number } = {}): Promise<PythonFile | null> {
  if (!src.py) return null;
  const lay = figureLayout(setup, src.size);
  const { theme } = await printSet(lay);
  const [k, extra] = src.py(theme, { width: lay.widthU, height: lay.heightU });
  return pythonScript(figureSpec(k, extra), setup, { stem: o.stem ?? pubStem(src), title: src.name, ...(o.embedLimit !== undefined ? { embedLimit: o.embedLimit } : {}) });
}

/** The PNG at the layout's DPI, the DPI written into the file. */
async function pngBytes(list: Awaited<ReturnType<typeof pubList>>): Promise<Uint8Array> {
  const blob = await figurePng(list.list, list.set, list.lay.pngScale);
  return withDpi(new Uint8Array(await blob.arrayBuffer()), list.lay.dpi);
}

export type DrawnFormat = 'png' | 'svg' | 'pdf';

/** One drawn file of `src` at `setup`. */
export async function pubDrawn(src: PubSource, setup: ExportSetup, format: DrawnFormat): Promise<Uint8Array> {
  const l = await pubList(src, setup);
  if (format === 'png') return pngBytes(l);
  if (format === 'svg') return strToU8(figureSvg(l.list, l.set, l.lay.ptPerUnit));
  return figurePdf(l.list, l.set, src.name, l.lay.ptPerUnit);
}

/** How many files the ZIP of `src` holds (three drawn, and the script and its data when the chart has them). */
export const zipCount = (src: PubSource): number => (src.py ? 5 : 3);

const yieldNow = () => new Promise<void>((r) => setTimeout(r, 0));

/** The ZIP of `src` at `setup`; `step(n)` after each of its files is made. */
export async function pubZip(src: PubSource, setup: ExportSetup, step: (n: number) => void): Promise<Uint8Array> {
  const stem = pubStem(src);
  const l = await pubList(src, setup);
  const files: Record<string, Uint8Array> = {};
  let n = 0;
  const done = async () => {
    step(++n);
    await yieldNow();
  };
  files[`${stem}.pdf`] = await figurePdf(l.list, l.set, src.name, l.lay.ptPerUnit);
  await done();
  files[`${stem}.svg`] = strToU8(figureSvg(l.list, l.set, l.lay.ptPerUnit));
  await done();
  files[`${stem}.png`] = await pngBytes(l);
  await done();
  const py = await pubPython(src, setup, { stem: `${stem}_matplotlib`, embedLimit: 0 });
  if (py) {
    files[`${py.stem}.py`] = strToU8(py.script);
    await done();
    if (py.csv !== null && py.csvName) files[py.csvName] = strToU8(py.csv);
    await done();
  }
  // PNG and PDF are compressed already: stored; the text files deflated.
  const opts: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (const [name, bytes] of Object.entries(files)) opts[name] = [bytes, { level: /\.(png|pdf)$/.test(name) ? 0 : 6 }];
  return zipSync(opts);
}
