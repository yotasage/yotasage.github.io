// U8d-3 (D43): a note's style popover, a chunk of its own loaded by ./NotesList when a row's Style button is first used
// (or hovered or focused). The plotter's Inspector parts cannot be imported here (notes-U8d-research §5), so it is built
// from the plotter's ColorSwatchPicker (its swatch words registered below, English at once and Norwegian through the
// Norwegian loader) and PlSelect, both unchanged. Fields as lib/fft/state/noteStyle.ts: the colour of the text and
// border (an arrow: of the arrow and its text), the box's fill, the text size and weight; a text box also its
// alignment, the fill's opacity, the border and the padding. "Theme" by a colour clears it (the theme's ink, which
// follows Light, Dark and High Contrast). Each change is one undo entry "Style note" / "Style arrow". The line under the
// fields gives the text's contrast on its box in the three plot themes the page draws (Light, Dark, High Contrast), each
// below 4.5:1 marked low. Escape (when no list of its own is open) and Close give the focus back to the Style button;
// a press outside closes it. The styles object and everything of the page come in as props, apart from this chunk's
// own CSS module (no first-load module is imported here: notes-U8b).
import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import ColorSwatchPicker from '../../Plotter/ColorSwatchPicker';
import PlSelect, { type PlOption } from '../../Plotter/PlSelect';
import { contrastRatio } from '../../../lib/plotter/contrast';
import { parseColour } from '../../../lib/plotter/colour';
import { resolvePlotTheme, type SiteShade } from '../../../lib/plotter/types';
import { en as shellEn } from '../../../lib/ui/i18n/plotterShell';
import type * as ShellNb from '../../../lib/ui/i18n/plotterShellNb';
import { registerI18n, registerI18nNbLoader } from '../../../lib/ui/i18nCore';
import type { FftNote } from '../../../lib/fft/state/doc';
import type { FftStore } from '../../../lib/fft/state/store';
import type { TFunc } from '../../../lib/ui/i18n';
import { NOTE_STYLE_RESET, hasNoteStyle, noteStyleDefaults, noteStyleEdit, type NoteStylePatch } from '../../../lib/fft/state/noteStyle';
import s from '../../../styles/FftNoteStyle.module.css';

// The swatch picker's words (`plotter.swatch.*`), which the FFT page does not register otherwise.
const swatchWords = (all: Record<string, string>) => Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('plotter.swatch.')));
registerI18n(swatchWords(shellEn), {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
  (import('../../../lib/ui/i18n/plotterShellNb') as Promise<typeof ShellNb>).then((m) => [{ ...swatchWords(m.nb) }]),
);

export interface NoteStyleProps {
  note: FftNote;
  /** The note's name in the list ("Note 2", "Arrow 3"). */
  name: string;
  store: FftStore;
  t: TFunc;
  /** Closes the popover; `focusBack` gives the focus to the Style button. */
  onClose: (focusBack: boolean) => void;
}

const SIZES = [6, 7, 8, 9, 10, 11, 11.5, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48];
const OPACITIES = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.94, 1];
const BORDERS = [0, 0.5, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
const PADDINGS = [0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40];
const LOW = 4.5;
const THEMES: readonly [SiteShade, 'light' | 'dark' | 'hc'][] = [[false, 'light'], [true, 'dark'], ['hc', 'hc']];

/** The text's contrast on its box in a plot theme, as every writer draws the note (lib/plotter/scene/displayOverlay.ts). */
export function noteContrast(n: Pick<FftNote, 'kind' | 'color' | 'bgColor' | 'bgOpacity'>, shade: SiteShade): number {
  const th = resolvePlotTheme('auto', shade);
  const fg = n.color || th.fg;
  if (n.kind === 'arrow') return contrastRatio(fg, n.bgColor || th.legendBg, th.bg);
  const op = Math.max(0, Math.min(1, n.bgOpacity ?? 0.94));
  if (op <= 0.01) return contrastRatio(fg, th.bg);
  const c = parseColour(n.bgColor || th.bg) ?? { r: 255, g: 255, b: 255, a: 1 };
  return contrastRatio(fg, `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a * op})`, th.bg);
}

/** Options of a number field: the list, the stored value if it is not in it, the default marked. */
function numOptions(list: readonly number[], value: number, def: number, word: (v: number) => string, t: TFunc): PlOption<number>[] {
  const all = list.includes(value) ? list : [...list, value].sort((a, b) => a - b);
  return all.map((v) => [v, v === def ? t('fft.noteStyle.default', { value: word(v) }) : word(v)] as const);
}

export default function NoteStyle({ note: n, name, store, t, onClose }: NoteStyleProps) {
  const panel = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const arrow = n.kind === 'arrow';
  const d = noteStyleDefaults(n.kind);
  const set = (patch: NoteStylePatch) => store.dispatch(noteStyleEdit(n.id, n.kind, patch));
  const px = (v: number) => `${v} px`;
  const pct = (v: number) => `${Math.round(v * 100)} %`;

  const close = useRef(onClose);
  close.current = onClose;
  // Opening scrolls the popover into view (the dock's list may hold it below the fold) and puts the focus on its
  // first control; a press outside closes (the focus stays where it went; the Style
  // buttons, `data-note-style-for`, toggle it themselves).
  useEffect(() => {
    panel.current?.scrollIntoView?.({ block: 'nearest' });
    panel.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node | null;
      if (el && panel.current && !panel.current.contains(el) && !(el instanceof Element && el.closest('[data-note-style-for]'))) close.current(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // A list of the swatch picker or a select closes first.
    if (e.key !== 'Escape' || panel.current?.querySelector('[aria-expanded="true"]')) return;
    e.preventDefault();
    e.stopPropagation();
    onClose(true);
  };

  const colour = (key: 'color' | 'bgColor', label: string) => {
    const v = n[key];
    return (
      <>
        <span className={s.label}>{label}</span>
        <span className={s.colour}>
          <ColorSwatchPicker
            value={v ?? ''}
            mixed={v ? undefined : t('fft.noteStyle.theme')}
            ariaLabel={label}
            testId={`fft-note-style-${key}`}
            onChange={(hex) => set({ [key]: hex })}
          />
          <button
            type="button"
            className={s.btn}
            aria-pressed={!v}
            title={t('fft.noteStyle.themeTip', { what: label })}
            aria-label={t('fft.noteStyle.themeTip', { what: label })}
            data-testid={`fft-note-style-${key}-theme`}
            onClick={() => set({ [key]: undefined })}
          >
            {t('fft.noteStyle.theme')}
          </button>
        </span>
      </>
    );
  };
  const select = <T extends string | number>(key: string, label: string, value: T, options: readonly PlOption<T>[], change: (v: T) => void) => (
    <>
      <span className={s.label}>{label}</span>
      <PlSelect<T> value={value} options={options} onChange={change} ariaLabel={label} testId={`fft-note-style-${key}`} />
    </>
  );

  const ratios = THEMES.map(([shade, key]) => ({ key, r: noteContrast(n, shade) }));
  return (
    <div ref={panel} className={s.pop} role="dialog" aria-labelledby={titleId} data-testid="fft-note-style-panel" data-id={n.id} onKeyDown={onKeyDown}>
      <div className={s.head}>
        <h4 id={titleId} className={s.title}>
          {t('fft.notes.styleTip', { name })}
        </h4>
        <button type="button" className={`${s.btn} ${s.close}`} aria-label={t('fft.noteStyle.close')} title={t('fft.noteStyle.close')} data-testid="fft-note-style-close" onClick={() => onClose(true)}>
          ×
        </button>
      </div>
      <div className={s.grid}>
        {colour('color', t(arrow ? 'fft.noteStyle.colorArrow' : 'fft.noteStyle.colorBox'))}
        {colour('bgColor', t('fft.noteStyle.bg'))}
        {select('fontSize', t('fft.noteStyle.size'), n.fontSize ?? d.fontSize, numOptions(SIZES, n.fontSize ?? d.fontSize, d.fontSize, px, t), (v) => set({ fontSize: v }))}
        {select<'bold' | 'normal'>('fontWeight', t('fft.noteStyle.weight'), n.fontWeight ?? 'bold', [['bold', t('fft.noteStyle.default', { value: t('fft.noteStyle.bold') })], ['normal', t('fft.noteStyle.normal')]], (v) => set({ fontWeight: v }))}
        {!arrow && (
          <>
            {select<'left' | 'center' | 'right'>(
              'textAlign',
              t('fft.noteStyle.align'),
              n.textAlign ?? 'left',
              [['left', t('fft.noteStyle.default', { value: t('fft.noteStyle.left') })], ['center', t('fft.noteStyle.center')], ['right', t('fft.noteStyle.right')]],
              (v) => set({ textAlign: v }),
            )}
            {select('bgOpacity', t('fft.noteStyle.opacity'), n.bgOpacity ?? d.bgOpacity, numOptions(OPACITIES, n.bgOpacity ?? d.bgOpacity, d.bgOpacity, pct, t), (v) => set({ bgOpacity: v }))}
            {select('borderWidth', t('fft.noteStyle.border'), n.borderWidth ?? d.borderWidth, numOptions(BORDERS, n.borderWidth ?? d.borderWidth, d.borderWidth, px, t), (v) => set({ borderWidth: v }))}
            {select('padding', t('fft.noteStyle.padding'), n.padding ?? d.padding, numOptions(PADDINGS, n.padding ?? d.padding, d.padding, px, t), (v) => set({ padding: v }))}
          </>
        )}
      </div>
      <p className={s.contrast} data-testid="fft-note-style-contrast" data-ratios={ratios.map((x) => x.r.toFixed(2)).join(',')}>
        {t('fft.noteStyle.contrast')}{' '}
        {ratios.map(({ key, r }, i) => (
          <span key={key} className={`${s.ratio} ${r < LOW ? s.low : ''}`}>
            {t(`fft.noteStyle.${key}`)} {r.toFixed(1)}:1{r < LOW ? ` ${t('fft.noteStyle.low')}` : ''}
            {i < ratios.length - 1 ? ' · ' : ''}
          </span>
        ))}
        {ratios.some((x) => x.r < LOW) && <> {t('fft.noteStyle.lowHint')}</>}
      </p>
      <div className={s.foot}>
        <button type="button" className={s.btn} disabled={!hasNoteStyle(n)} data-testid="fft-note-style-reset" onClick={() => set(NOTE_STYLE_RESET)}>
          {t('fft.noteStyle.reset')}
        </button>
      </div>
    </div>
  );
}
