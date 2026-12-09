// U4d-1 (D38): the headline strip's Customize… panel (`fig` null: the presets, every figure with a tick box, the
// strip's tiles reordered by dragging their handle or with ↑ ↓ on it, a unit where a figure has two) and a tile's
// menu (`fig` the tile's figure: its unit, move left or right, remove). Loaded on first use (./lazy, B-JS). Placed
// under the button that opened it, fixed to the window so the strip's sideways scroll on a phone does not clip it;
// Escape and a press outside close it with the focus back on that button. Every change is one undo entry
// (./HeadlineStrip editStrip).
// U4d-2a: both hold a tile's limit editor (≥ or ≤, a value typed in the tile's unit, Set and Remove the limit); in
// Customize… a ticked figure's "Limit…" opens it under its row. A preset keeps the limits of the figures it shares.
// U4d-2b: Customize… is where the reference dataset is chosen ("Differences to": none or one of the listed datasets;
// one undo entry naming it); each tile then shows its difference to that dataset's same figure.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { editStrip, STRIP_PRESETS, STRIP_UNITS, toggleFigure, type StripFigure, type StripLimit, type StripUnit } from '../../lib/fft/strip';
import {
  changeLabel,
  presetOf,
  defaultDir,
  limitIn,
  limitText,
  presetFrom,
  moveTile,
  offeredFigures,
  parseLimit,
  removeTile,
  setTileLimit,
  setReference,
  setTileUnit,
  takesLimit,
  tileName,
  tileView,
  type BandWords,
  type TileView,
} from '../../lib/fft/stripView';
import { fmtSig } from '../../lib/fft/format';
import { selectDatasets, selectStrip, type FftState, type FftStore } from '../../lib/fft/state/store';
import { useFftStore } from '../../lib/fft/state/useFftStore';
import type { AnalysisResult } from '../../lib/fft/types';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { figName, limitWords } from './HeadlineStrip';
import PlSelect from '../Plotter/PlSelect';
import s from '../../styles/FftStripPop.module.css';
import type { Words } from '../../lib/fft/resultsWords';

const selectActiveId = (st: FftState) => st.history.present.datasets.activeId;

export interface StripPopoverProps {
  store: FftStore;
  result: AnalysisResult;
  band: BandWords | null;
  /** The tile whose menu this is; null: Customize…. */
  fig: StripFigure | null;
  anchor: HTMLElement;
  onClose: () => void;
}

/** A unit's words: the figure's own unit is its rail row's ("dBc", "dB"). */
function unitWord(t: TFunc, result: AnalysisResult, fig: StripFigure, u: StripUnit | undefined): string {
  if (u) return t(`fft.strip.unit.${u}`);
  return result.metrics.find((m) => m.id === fig)?.unit || t('fft.strip.unit.db');
}

/** The value a limit editor starts with: the limit in the tile's unit, as typed (no padded zeros). */
const startText = (l: StripLimit | null) => (l ? fmtSig(l.value, 6) : '');

/**
 * A tile's limit (U4d-2a): ≥ or ≤ (the figure's sensible side first), the value in the tile's unit (Enter or Set), and
 * Remove the limit; one undo entry each. A tile showing "—" says a limit is set while it has a value.
 */
function LimitEditor({ store, view, onSet, labelled }: { store: FftStore; view: TileView; onSet?: () => void; labelled?: boolean }) {
  const { t } = useI18n();
  const id = useId();
  const { tile, limitUnit: unit } = view;
  const fig = tile.fig;
  const name = figName(t, fig);
  const shown = tile.limit && unit !== null ? limitIn(fig, tile.limit, unit) : null;
  const [dir, setDir] = useState<StripLimit['dir']>(shown?.dir ?? defaultDir(fig, unit ?? ''));
  const [text, setText] = useState(() => startText(shown));
  if (!takesLimit(fig)) return null;
  const index = () => store.getState().history.present.strip.tiles.findIndex((x) => x.fig === fig);
  const clear = tile.limit ? (
    <button type="button" className={s.limitBtn} data-testid="fft-limit-clear" onClick={() => editStrip(store, (st) => setTileLimit(st, index(), undefined), changeLabel)}>
      {t('fft.strip.limitClear')}
    </button>
  ) : null;
  if (unit === null) {
    return (
      <div className={s.limit} role="group" aria-label={t('fft.strip.limitFor', { name })} data-testid={`fft-limit-${fig}`}>
        <p className={s.limitNote}>{tile.limit ? limitText(tile.limit) : t('fft.strip.limitNoValue')}</p>
        {clear}
      </div>
    );
  }
  const value = parseLimit(text, unit);
  const bad = text.trim() !== '' && value === null;
  const set = () => {
    if (value === null) return;
    editStrip(store, (st) => setTileLimit(st, index(), { dir, value, unit }), changeLabel);
    onSet?.();
  };
  return (
    <div className={s.limit} role="group" aria-label={t('fft.strip.limitFor', { name })} data-testid={`fft-limit-${fig}`}>
      {tile.limit && !shown && <p className={s.limitNote}>{t('fft.strip.limitOther', { limit: limitText(tile.limit) })}</p>}
      <div className={s.limitRow}>
        {labelled && <span className={s.limitLabel}>{t('fft.strip.limit')}</span>}
        <span className={s.units} role="group" aria-label={t('fft.strip.limitFor', { name })}>
          {(['ge', 'le'] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={s.unitBtn}
              aria-pressed={dir === d}
              aria-label={t(d === 'ge' ? 'fft.strip.limitGe' : 'fft.strip.limitLe')}
              title={t(d === 'ge' ? 'fft.strip.limitGe' : 'fft.strip.limitLe')}
              data-testid={`fft-limit-dir-${d}`}
              onClick={() => setDir(d)}
            >
              {d === 'ge' ? '≥' : '≤'}
            </button>
          ))}
        </span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          className={s.limitInput}
          value={text}
          placeholder={view.exact !== null ? fmtSig(view.exact, 4) : ''}
          aria-label={t('fft.strip.limitValue', { name, unit: unit || '1' })}
          aria-invalid={bad}
          spellCheck={false}
          autoComplete="off"
          data-testid="fft-limit-value"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            set();
          }}
        />
        {unit && (
          <label htmlFor={id} className={s.limitUnit}>
            {unit}
          </label>
        )}
        <button type="button" className={s.limitBtn} disabled={value === null} data-testid="fft-limit-set" onClick={set}>
          {t('fft.strip.limitSet')}
        </button>
      </div>
      {bad && (
        <p className={s.limitNote} role="alert">
          {t('fft.strip.limitBad', { unit: unit || '1' })}
        </p>
      )}
      {clear}
    </div>
  );
}

export default function StripPopover({ store, result, band, fig, anchor, onClose }: StripPopoverProps) {
  const { t } = useI18n();
  const strip = useFftStore(store, selectStrip);
  const datasets = useFftStore(store, selectDatasets);
  const activeId = useFftStore(store, selectActiveId);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; r: number; end: boolean } | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number; id: number } | null>(null);
  const focusFig = useRef<StripFigure | null>(null);
  const [openLimit, setOpenLimit] = useState<StripFigure | null>(null);

  // Under its button, again after a move (the tile went) or a resize or scroll.
  useLayoutEffect(() => {
    const place = () => {
      const b = anchor.getBoundingClientRect();
      setPos((p) => {
        const n = { x: Math.round(b.left), y: Math.round(b.bottom + 4), r: Math.round(innerWidth - b.right), end: fig === null || b.left > innerWidth / 2 };
        return p && p.x === n.x && p.y === n.y && p.r === n.r && p.end === n.end ? p : n;
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, fig, strip]);

  // Closes on a press outside it (its own button toggles it) and on Escape.
  useEffect(() => {
    const down = (e: globalThis.PointerEvent) => {
      const n = e.target as Node;
      if (!panel.current?.contains(n) && !anchor.contains(n)) onClose();
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [anchor, onClose]);
  // The focus goes in once the panel is placed (it is hidden until then, and a hidden element takes no focus).
  const placed = pos !== null;
  useEffect(() => {
    if (placed) panel.current?.querySelector<HTMLElement>('input:checked, button:not(:disabled)')?.focus({ preventScroll: true });
  }, [placed]);
  // The handle moved by a key keeps the focus.
  useEffect(() => {
    if (!focusFig.current) return;
    panel.current?.querySelector<HTMLElement>(`[data-handle="${focusFig.current}"]`)?.focus();
    focusFig.current = null;
  }, [strip]);

  const close = () => {
    onClose();
    (anchor.isConnected ? anchor : document.querySelector<HTMLElement>('[data-testid=fft-strip-customize]'))?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  };
  const style = pos ? ({ '--pop-x': `${pos.x}px`, '--pop-y': `${pos.y}px`, '--pop-r': `${pos.r}px` } as CSSProperties) : undefined;
  const common = { ref: panel, className: s.pop, style, 'data-end': pos?.end ? '' : undefined, hidden: !pos, onKeyDown };

  if (fig !== null) {
    const i = strip.tiles.findIndex((x) => x.fig === fig);
    const tile = strip.tiles[i];
    if (!tile) return null;
    const name = tileName(t, fig, result);
    const units = STRIP_UNITS[fig];
    return (
      <div {...common} role="group" aria-label={t('fft.strip.menu', { name })} data-testid="fft-tile-menu-panel">
        {takesLimit(fig) && <LimitEditor key={`${tile.unit ?? ''}`} store={store} view={tileView(result, tile, band, t as Words)} onSet={close} labelled />}
        {units &&
          [undefined, ...units].map((u) => (
            <button
              key={u ?? 'own'}
              type="button"
              className={s.item}
              aria-pressed={tile.unit === u}
              data-testid={`fft-tile-unit-${u ?? 'own'}`}
              onClick={() => {
                editStrip(store, (st) => setTileUnit(st, i, u), changeLabel);
                close();
              }}
            >
              {t('fft.strip.unitIn', { unit: unitWord(t, result, fig, u) })}
            </button>
          ))}
        <button type="button" className={s.item} disabled={i === 0} data-testid="fft-tile-move-left" onClick={() => editStrip(store, (st) => moveTile(st, i, i - 1), changeLabel)}>
          {t('fft.strip.moveLeft')}
        </button>
        <button type="button" className={s.item} disabled={i === strip.tiles.length - 1} data-testid="fft-tile-move-right" onClick={() => editStrip(store, (st) => moveTile(st, i, i + 1), changeLabel)}>
          {t('fft.strip.moveRight')}
        </button>
        <button
          type="button"
          className={s.item}
          data-testid="fft-tile-remove"
          onClick={() => {
            editStrip(store, (st) => removeTile(st, i), changeLabel);
            close();
          }}
        >
          {t('fft.strip.remove')}
        </button>
      </div>
    );
  }

  const preset = presetOf(strip);
  const on = strip.tiles.map((x) => x.fig);
  const off = offeredFigures(strip, band !== null).filter((f) => !on.includes(f));
  const notNow = (f: StripFigure) => tileView(result, strip.tiles.find((x) => x.fig === f) ?? { fig: f }, band, t as Words).value === null;

  // Dragging a handle: the row under the pointer is where the tile goes; one entry when it is let go.
  const overAt = (y: number) => {
    const rows = [...(panel.current?.querySelectorAll<HTMLElement>('[data-on-row]') ?? [])];
    for (let k = 0; k < rows.length; k++) if (y < rows[k].getBoundingClientRect().bottom) return k;
    return Math.max(0, rows.length - 1);
  };
  const handle = (k: number, f: StripFigure) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ from: k, over: k, id: e.pointerId });
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      if (!drag || drag.id !== e.pointerId) return;
      const over = overAt(e.clientY);
      if (over !== drag.over) setDrag({ ...drag, over });
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      if (!drag || drag.id !== e.pointerId) return;
      setDrag(null);
      if (drag.over !== drag.from) editStrip(store, (st) => moveTile(st, drag.from, drag.over), changeLabel);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      focusFig.current = f;
      editStrip(store, (st) => moveTile(st, k, k + d), changeLabel);
    },
  });

  const figRow = (f: StripFigure, k: number) => {
    const ticked = k >= 0;
    // U7g: f₁ for f₀ on a two-tone record, as the tiles name it.
    const name = tileName(t, f, result);
    const units = ticked ? STRIP_UNITS[f] : undefined;
    const tile = strip.tiles[k];
    return (
      <li key={f} className={s.figRow} data-on-row={ticked ? '' : undefined} data-drop={drag && drag.over === k && drag.from !== k ? (drag.over > drag.from ? 'after' : 'before') : undefined} data-dragging={drag?.from === k ? '' : undefined}>
        {ticked ? (
          <button type="button" className={s.handle} aria-label={t('fft.strip.move', { name })} title={t('fft.strip.move', { name })} data-handle={f} data-testid={`fft-strip-handle-${f}`} {...handle(k, f)}>
            <span aria-hidden="true">⠿</span>
          </button>
        ) : (
          <span className={s.handleGap} aria-hidden="true" />
        )}
        <label className={s.tick}>
          <input type="checkbox" checked={ticked} data-testid={`fft-strip-tick-${f}`} onChange={() => editStrip(store, (st) => toggleFigure(st, f), changeLabel)} />
          <span>{name}</span>
          {notNow(f) && <span className={s.note}>({t('fft.strip.notNow')})</span>}
        </label>
        {units && tile && (
          <span className={s.units} role="group" aria-label={`${name}: ${t('fft.strip.unit')}`}>
            {[undefined, ...units].map((u) => (
              <button
                key={u ?? 'own'}
                type="button"
                className={s.unitBtn}
                aria-pressed={tile.unit === u}
                data-testid={`fft-strip-unit-${f}-${u ?? 'own'}`}
                onClick={() => editStrip(store, (st) => setTileUnit(st, k, u), changeLabel)}
              >
                {unitWord(t, result, f, u)}
              </button>
            ))}
          </span>
        )}
        {tile && takesLimit(f) && (
          <button
            type="button"
            className={s.limitToggle}
            aria-expanded={openLimit === f}
            aria-label={`${t('fft.strip.limitFor', { name })}${tile.limit ? `: ${limitWords(t, tileView(result, tile, band, t as Words)) || limitText(tile.limit)}` : ''}`}
            data-testid={`fft-strip-limit-${f}`}
            data-set={tile.limit ? '' : undefined}
            onClick={() => setOpenLimit(openLimit === f ? null : f)}
          >
            {tile.limit ? limitWords(t, tileView(result, tile, band, t as Words)) || limitText(tile.limit) : t('fft.strip.limitAdd')}
          </button>
        )}
        {tile && openLimit === f && takesLimit(f) && <LimitEditor key={`${tile.unit ?? ''}`} store={store} view={tileView(result, tile, band, t as Words)} onSet={() => setOpenLimit(null)} />}
      </li>
    );
  };

  return (
    <div {...common} role="dialog" aria-label={t('fft.strip.customizeTitle')} data-testid="fft-strip-panel">
      <h2 className={s.title}>{t('fft.strip.customizeTitle')}</h2>
      <fieldset className={s.presets}>
        <legend className={s.legend}>{t('fft.strip.presets')}</legend>
        {[...STRIP_PRESETS, ...(preset === 'custom' ? (['custom'] as const) : [])].map((p) => (
          <label key={p} className={s.preset}>
            <input
              type="radio"
              name="fft-strip-preset"
              checked={preset === p}
              disabled={p === 'custom'}
              data-testid={`fft-strip-preset-${p}`}
              onChange={() => p !== 'custom' && editStrip(store, (st) => presetFrom(p, st), changeLabel)}
            />
            <span>{t(`fft.strip.preset.${p}`)}</span>
          </label>
        ))}
      </fieldset>
      <div className={s.refRow}>
        <span className={s.legend} aria-hidden="true">{t('fft.strip.ref')}</span>
        <PlSelect<string>
          className={s.refSelect}
          value={datasets.some((d) => d.id === strip.reference) ? (strip.reference as string) : ''}
          options={[['', t('fft.strip.refNone')] as const, ...datasets.map((d) => [d.id, d.id === activeId ? t('fft.strip.refShown', { name: d.name }) : d.name] as const)]}
          disabled={datasets.length < 2 && !strip.reference}
          ariaLabel={t('fft.strip.ref')}
          testId="fft-strip-ref"
          onChange={(v) => {
            const id = v || undefined;
            const name = datasets.find((d) => d.id === id)?.name ?? '';
            editStrip(store, (st) => setReference(st, id), (a, b) => (b.reference ? { key: 'fft.undo.stripRef', params: { name } } : changeLabel(a, b)));
          }}
        />
        {datasets.length < 2 && <span className={s.hint}>{t('fft.strip.refOne')}</span>}
      </div>
      <p className={s.hint}>{t('fft.strip.figures')}</p>
      <ul className={s.figs} data-testid="fft-strip-figures">
        {on.map((f, k) => figRow(f, k))}
        {off.map((f) => figRow(f, -1))}
      </ul>
      <div className={s.actions}>
        <button type="button" className={s.done} data-testid="fft-strip-done" onClick={close}>
          {t('fft.strip.done')}
        </button>
      </div>
    </div>
  );
}
