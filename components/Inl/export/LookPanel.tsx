/**
 * E5b (D85, D86, D87): the Export tab's Look, one for every figure of the batch, in the plotter's Inspector sections and
 * rows: the preset choice (the tab's look presets and the visitor's saved presets, "Custom" once anything is changed
 * after one) with "Save look as preset…", Rename and Delete of a saved one, and the page through the plotter's
 * `ExportSetupFields` imported unchanged (its page presets, size, text, lines, font and DPI; the setup shared with the
 * plotter and the FFT tool, D54); the palette with its colours and the colour-blind check of the chosen figure (Machado
 * et al.'s simulation and greyscale print, two shown traces of one panel closer than ΔE00 10 named, D87), the palettes'
 * and the check's sources cited through the page's Bibliography; grid, frame, ticks, marker size and background; the
 * legend every figure without its own takes. Every change is one edit of the doc and the preview draws it at once.
 */
import { Fragment, useState, type ReactNode } from 'react';
import type { BibEntry } from '../../../lib/bibtex';
import { BACKGROUNDS, EXPORT_LIMITS, FRAME_MODES, GRID_MODES, LEGEND_SPOTS, MARKER_SCALE, TICK_MODES, type ExportDoc, type ExportFigure, type LegendLook, type LegendSpot, type LookChoice } from '../../../lib/inl/exportTab/doc';
import { closePairs, paletteOf, PALETTE_IDS, type CheckTrace, type PaletteId, type Vision } from '../../../lib/inl/exportTab/palettes';
import { LOOK_PRESET_IDS } from '../../../lib/inl/exportTab/presets';
import type { ChartTrace } from '../../../lib/inl/plot/frame';
import type { Built } from '../../../lib/inl/plot/frameLook';
import { setupLayout, type ExportSetup } from '../../../lib/plotter/exportPresets';
import { useI18n } from '../../../lib/ui/i18n';
import '../../../lib/ui/i18nRegister/plotterExport';
import Bibliography from '../../Bibliography';
import ExportSetupFields from '../../Plotter/ExportSetupFields';
import { Field, Row, Section } from '../../Plotter/inspector/Field';
import type { PlOption } from '../../Plotter/PlSelect';
import s from '../../../styles/InlSettings.module.css';
import css from '../../../styles/InlExportTab.module.css';
import { Buttons, CheckField, ChoiceField, NumField } from './fields';
import type { EditFn } from './FigurePanel';
import { OWN_SIZE } from './figureInput';
import { paletteLooks } from './look';

export interface CvdPair {
  a: string;
  b: string;
  vision: Vision;
}

const BLIND: readonly Vision[] = ['normal', 'protan', 'deutan', 'tritan'];
const GREY: readonly Vision[] = ['grey'];

/** The colour check of `fig` in the palette `palette` (D87): its shown data traces, per panel, after the palette and
 *  the figure's own looks; each pair of names once, at its closest vision of `visions` (normal vision and the three
 *  colour blindnesses by default; `['grey']` for greyscale print, told apart in the panel: a palette made for colour
 *  blindness, as Okabe–Ito, need not keep apart in grey). */
export function cvdPairs(fig: ExportFigure, traces: readonly ChartTrace[], palette: PaletteId, visions: readonly Vision[] = BLIND): CvdPair[] {
  const pal = paletteLooks(traces, palette);
  const out: CvdPair[] = [];
  const seen = new Set<string>();
  for (const panel of new Set(traces.map((q) => q.panel))) {
    const list = traces.filter((q) => q.panel === panel && q.kind !== 'guide' && !fig.looks[q.id]?.hidden);
    const check: CheckTrace[] = list.map((q) => {
      const own = fig.looks[q.id] ?? {};
      return { colour: own.colour ?? pal[q.id]?.colour ?? q.colour, dash: own.dash ?? pal[q.id]?.dash ?? q.drawn?.dash ?? 'solid', marker: own.marker ?? pal[q.id]?.marker ?? q.drawn?.marker ?? 'none' };
    });
    for (const p of closePairs(check, undefined, visions)) {
      const a = fig.looks[list[p.a].id]?.label ?? list[p.a].label;
      const b = fig.looks[list[p.b].id]?.label ?? list[p.b].label;
      const k = `${a}\u0000${b}`;
      if (a === b || seen.has(k)) continue;
      seen.add(k);
      out.push({ a, b, vision: p.vision });
    }
  }
  return out;
}

/** `text` with `{key}` placeholders replaced by nodes. */
function withNodes(text: string, nodes: Readonly<Record<string, ReactNode>>): ReactNode[] {
  return text.split(/(\{[a-z]+\})/).map((part, i) => {
    const m = /^\{([a-z]+)\}$/.exec(part);
    return <Fragment key={i}>{m && m[1] in nodes ? nodes[m[1]] : part}</Fragment>;
  });
}

export interface LookPanelProps {
  doc: ExportDoc;
  fig: ExportFigure | undefined;
  built: Built | null;
  references: readonly BibEntry[];
  edit: EditFn;
}

export default function LookPanel({ doc, fig, built, references, edit }: LookPanelProps) {
  const { t } = useI18n();
  const look = doc.look;
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const [naming, setNaming] = useState<{ mode: 'save' | 'rename'; text: string } | null>(null);
  const sec = (id: string) => ({ id, open: !shut.has(id), testId: 'inl-xt', title: t(`inl.xt.sec.${id}`), onToggle: () => setShut((o) => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n; }) });

  const saved = look.choice.startsWith('saved:') ? doc.presets.find((p) => `saved:${p.id}` === look.choice) : undefined;
  const presetOpts: PlOption<LookChoice>[] = [
    ...LOOK_PRESET_IDS.map((id): PlOption<LookChoice> => [id, t(`inl.exp.preset.${id}`)]),
    ...doc.presets.map((p): PlOption<LookChoice> => [`saved:${p.id}`, t('inl.xt.l.saved', { name: p.name })]),
    ...(look.choice === 'custom' ? [['custom', t('inl.xt.l.custom')] as PlOption<LookChoice>] : []),
  ];
  const full = doc.presets.length >= EXPORT_LIMITS.presets;
  const commitName = () => {
    if (!naming) return;
    const name = naming.text.trim();
    if (!name) return;
    if (naming.mode === 'save') edit({ kind: 'savePreset', name });
    else if (saved) edit({ kind: 'renamePreset', id: saved.id, name });
    setNaming(null);
  };

  const setSetup = (next: ExportSetup) => {
    const cur = look.setup;
    const patch: Partial<Omit<ExportSetup, 'preset'>> = {};
    for (const k of Object.keys(next) as (keyof ExportSetup)[]) if (k !== 'preset' && next[k] !== cur[k]) (patch as Record<string, unknown>)[k] = next[k];
    if (next.preset !== cur.preset && next.preset !== 'custom' && Object.keys(patch).length) edit({ kind: 'pagePreset', preset: next.preset });
    else if (Object.keys(patch).length) edit({ kind: 'setup', patch });
    else if (next.preset !== cur.preset) edit({ kind: 'pagePreset', preset: next.preset });
  };
  const layout = setupLayout(look.setup, OWN_SIZE.chart.width / OWN_SIZE.chart.height);

  // K27b: a theory figure hands over its panels but no traces: nothing to compare.
  const seen = !!fig && fig.source.kind !== 'theory';
  const pairs = seen && built ? cvdPairs(fig, built.traces, look.palette) : null;
  const greys = seen && built ? cvdPairs(fig, built.traces, look.palette, GREY) : [];
  const named = (ps: readonly CvdPair[], vision: boolean) =>
    ps
      .slice(0, 3)
      .map((p) => (vision ? t('inl.xt.l.cvdPair', { a: p.a, b: p.b, vision: t(`inl.xt.l.vision.${p.vision}`) }) : t('inl.xt.l.greyPair', { a: p.a, b: p.b })))
      .join('; ') + (ps.length > 3 ? ` ${t('inl.xt.l.cvdMore', { n: ps.length - 3 })}` : '');
  const swatches = look.palette === 'analyser' ? [] : paletteOf(look.palette, 8);
  const bib = new Bibliography(references as BibEntry[]);
  const cite = (key: string) => (references.some((r) => r.key === key) ? bib.cite(key) : null);
  const sources = withNodes(t('inl.xt.l.sources'), { oi: cite('OkabeItoCUD'), tol: cite('TolColourSchemes'), mach: cite('Machado2009'), de: cite('Sharma2005') });

  const setLegend = (patch: Partial<LegendLook>) => edit({ kind: 'look', patch: { legend: { ...look.legend, ...patch } } });
  const placeOf = (lg: LegendLook): LegendSpot | 'free' => (typeof lg.place === 'string' ? lg.place : 'free');

  return (
    <div className={css.panelBody} data-testid="inl-xt-look-panel" data-choice={look.choice}>
      <Section {...sec('preset')}>
        <ChoiceField<LookChoice> label={t('inl.xt.l.preset')} value={look.choice} options={presetOpts} onChange={(v) => v !== 'custom' && edit({ kind: 'lookPreset', preset: v })} testId="inl-xt-l-preset" />
        <p className={s.note}>{t('inl.xt.l.presetNote')}</p>
        {naming ? (
          <div className={css.naming}>
            <Field label={t('inl.xt.l.saveName')}>
              <input
                className={`${s.input} ${s.text}`}
                type="text"
                maxLength={EXPORT_LIMITS.name}
                autoFocus
                value={naming.text}
                onChange={(e) => setNaming({ ...naming, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitName();
                  else if (e.key === 'Escape') {
                    e.preventDefault();
                    setNaming(null);
                  }
                }}
                data-testid="inl-xt-l-name"
              />
            </Field>
            <Buttons>
              <button type="button" className={s.back} disabled={!naming.text.trim()} onClick={commitName} data-testid="inl-xt-l-name-ok">
                {t(naming.mode === 'save' ? 'inl.xt.l.saveOk' : 'inl.xt.l.renameOk')}
              </button>
              <button type="button" className={s.back} onClick={() => setNaming(null)} data-testid="inl-xt-l-name-cancel">
                {t('inl.xt.l.cancel')}
              </button>
            </Buttons>
          </div>
        ) : (
          <Buttons>
            <button type="button" className={s.back} disabled={full} title={full ? t('inl.xt.l.presetsFull', { n: EXPORT_LIMITS.presets }) : undefined} onClick={() => setNaming({ mode: 'save', text: '' })} data-testid="inl-xt-l-save">
              {t('inl.xt.l.save')}
            </button>
            {saved && (
              <>
                <button type="button" className={s.back} onClick={() => setNaming({ mode: 'rename', text: saved.name })} data-testid="inl-xt-l-rename">
                  {t('inl.xt.l.rename')}
                </button>
                <button type="button" className={s.back} onClick={() => edit({ kind: 'deletePreset', id: saved.id })} data-testid="inl-xt-l-delete">
                  {t('inl.xt.l.delete')}
                </button>
              </>
            )}
          </Buttons>
        )}
        <h4 className={css.subHead}>{t('inl.xt.l.page')}</h4>
        <div className={css.setup}>
          <ExportSetupFields setup={look.setup} layout={layout} showDpi onChange={setSetup} />
        </div>
      </Section>

      <Section {...sec('colours')}>
        <ChoiceField<PaletteId> label={t('inl.xt.l.palette')} value={look.palette} options={PALETTE_IDS.map((p): PlOption<PaletteId> => [p, t(`inl.exp.palette.${p}`)])} onChange={(v) => edit({ kind: 'look', patch: { palette: v } })} testId="inl-xt-l-palette" />
        {swatches.length > 0 && (
          <div className={css.swatches} aria-hidden="true" data-testid="inl-xt-l-swatches">
            {swatches.map((e, i) => (
              <span key={i} className={css.swatch} style={{ background: e.colour ?? 'transparent' }} />
            ))}
          </div>
        )}
        <div className={css.cvd} role="status" data-testid="inl-xt-l-cvd" data-state={pairs === null ? 'none' : pairs.length ? 'warn' : 'ok'} data-pairs={pairs?.length ?? 0} data-grey={greys.length}>
          {pairs === null && <p className={s.note}>{t('inl.xt.l.cvdNone')}</p>}
          {pairs && pairs.length === 0 && <p className={s.note}>{t('inl.xt.l.cvdOk')}</p>}
          {pairs && pairs.length > 0 && (
            <>
              <p className={css.warn}>
                <span aria-hidden="true">⚠ </span>
                {t('inl.xt.l.cvdWarn')} {named(pairs, true)}
              </p>
              <p className={s.note}>{t('inl.xt.l.cvdHint')}</p>
            </>
          )}
          {greys.length > 0 && (
            <p className={s.note} data-testid="inl-xt-l-grey">
              {t('inl.xt.l.greyWarn')} {named(greys, false)}
            </p>
          )}
        </div>
        <p className={css.sources} data-testid="inl-xt-l-sources">{sources}</p>
        <div className={css.refs}>{bib.list()}</div>
      </Section>

      <Section {...sec('frame')}>
        <ChoiceField label={t('inl.xt.l.grid')} value={look.grid} options={GRID_MODES.map((v) => [v, t(`inl.xt.l.grid.${v}`)] as const)} onChange={(v) => edit({ kind: 'look', patch: { grid: v } })} testId="inl-xt-l-grid" />
        <ChoiceField label={t('inl.xt.l.frame')} value={look.frame} options={FRAME_MODES.map((v) => [v, t(`inl.xt.l.frame.${v}`)] as const)} onChange={(v) => edit({ kind: 'look', patch: { frame: v } })} testId="inl-xt-l-frame" />
        <ChoiceField label={t('inl.xt.l.ticks')} value={look.ticks} options={TICK_MODES.map((v) => [v, t(`inl.xt.l.ticks.${v}`)] as const)} onChange={(v) => edit({ kind: 'look', patch: { ticks: v } })} testId="inl-xt-l-ticks" />
        <NumField label={t('inl.xt.l.markers')} unit="×" value={look.markerScale} min={MARKER_SCALE[0]} max={MARKER_SCALE[1]} onCommit={(v) => v !== null && edit({ kind: 'look', patch: { markerScale: v } })} testId="inl-xt-l-markers" />
        <ChoiceField label={t('inl.xt.l.background')} value={look.background} options={BACKGROUNDS.map((v) => [v, t(`inl.xt.l.background.${v}`)] as const)} onChange={(v) => edit({ kind: 'look', patch: { background: v } })} testId="inl-xt-l-background" />
      </Section>

      <Section {...sec('legend')}>
        <ChoiceField<LegendSpot | 'free'>
          label={t('inl.xt.f.place')}
          value={placeOf(look.legend)}
          options={[...LEGEND_SPOTS.map((p): PlOption<LegendSpot | 'free'> => [p, t(`inl.xt.f.place.${p}`)]), ...(placeOf(look.legend) === 'free' ? [['free', t('inl.xt.f.place.free')] as PlOption<'free'>] : [])]}
          onChange={(v) => v !== 'free' && setLegend({ place: v })}
          testId="inl-xt-l-legend-place"
        />
        <NumField label={t('inl.xt.f.columns')} value={look.legend.columns} min={1} max={6} onCommit={(v) => v !== null && setLegend({ columns: Math.round(v) })} testId="inl-xt-l-legend-cols" />
        <CheckField label={t('inl.xt.f.box')} checked={look.legend.frame} onChange={(on) => setLegend({ frame: on })} testId="inl-xt-l-legend-frame" />
        <Row>
          <span className={s.note}>{t('inl.xt.l.legendNote')}</span>
        </Row>
      </Section>
    </div>
  );
}
