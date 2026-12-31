// Inspector › Tile (S5c3, design.md "One home per control": a tile's one home): label, unit, decimals, SI prefixes, the
// window and which statistics show, when it counts as stale, where it comes from (its logger and column, first since
// U4b, with "Edit the logger", or a port's counter), its place in the strip and Remove. Every change is one undo entry; a typed label joins its
// keystrokes until the field is left (D109).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { valuesOf } from '../../lib/logging/page/captureList';
import { narrowerLoggers } from '../../lib/serial/page/modelParts';
import type { LoggerEntry } from '../../lib/logging/page/loggers';
import { portChoices } from '../../lib/serial/page/portChoices';
import { portKey } from '../../lib/serial/page/readingSettings';
import { TILE_RENAME_EVENT, takeRename } from '../../lib/serial/page/tileRename';
import { MAX_DECIMALS, siDefault, TILE_STATS, WINDOW_MS, WINDOWS, windowOf, type PortTileSpec, type StripTileSpec as TileSpec, type TileStat } from '../../lib/serial/page/tiles';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialTile';
import ins from '../../styles/PlotterInspector.module.css';
import s from '../../styles/Serial.module.css';
import pp from '../../styles/SerialPorts.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import css from '../../styles/SerialValues.module.css';
import type { SourceEntry } from './types';
import type { Values } from './useValues';
import type { Loggers } from './useLoggers';
import { captureText } from '../Logging/captureText';
import PortSelect from './PortSelect';
import { DEVICE_IDS } from './SerialToolbar';
import { shownPort, simPortName } from '../../lib/serial/simPorts';
import '../../lib/ui/i18nRegister/serialLoggerEd';

type ValueTileSpec = PortTileSpec;

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  const [closed, setClosed] = useState(false);
  return (
    <section className={ins.section} data-testid={testId}>
      <button type="button" className={ins.sectionHead} aria-expanded={!closed} onClick={() => setClosed(!closed)}>
        <span className={ins.chev} aria-hidden="true">›</span>
        {title}
      </button>
      {!closed && <div className={ins.sectionBody}>{children}</div>}
    </section>
  );
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={wide ? `${ins.field} ${css.fieldWide}` : ins.field}>
      <span className={ins.label}>{label}</span>
      <span className={ins.ctrl}>{children}</span>
    </label>
  );
}

interface Props {
  t: TFunc;
  v: Values;
  lo: Loggers;
  sources: readonly SourceEntry[];
  open: boolean;
  /** V2b (D571): opens a capture of the list (Inspector › Capture). */
  openCapture?: (id: string | null) => void;
}

export default function TileInspector({ t, v, lo, sources, open, openCapture }: Props) {
  const loggers: readonly LoggerEntry[] = lo.list;
  const tile = v.tiles.list.find((x) => x.id === v.selected);
  if (!tile) return null;
  if (!open) return null;
  const i = v.tiles.list.indexOf(tile);
  const name = tile.label || (tile.kind === 'value' ? tile.value : tile.counts);
  const colour = tile.kind === 'value' ? loggers.find((e) => e.port === tile.port && e.values?.includes(tile.value))?.colour : undefined;
  const set = (patch: Partial<TileSpec>, seal = true) => v.update(tile.id, patch, seal);
  return (
    <aside className={ins.inspector} data-testid="serial-tile-inspector" aria-label={t('serialValues.ins.title')}>
      <div className={ins.head}>
        <span className={lg.dot} style={colour ? { background: colour } : undefined} aria-hidden="true" />
        <span className={ins.title}>
          {name} <span className={ins.titleKind}>· {t('serialValues.ins.kind')}</span>
        </span>
        <button type="button" className={s.railBtn} onClick={() => v.select(null)} aria-label={t('serialValues.ins.close')} title={t('serialValues.ins.close')} data-testid="serial-ti-close">
          ×
        </button>
      </div>
      <div className={ins.body}>
        {/* W5 (R39, D693): the tile's own name comes first, then (U4b, R18, D485) where it comes from */}
        <NameField key={tile.id} t={t} tile={tile} set={set} seal={v.seal} />
        <Section title={t('serialValues.ins.secSource')} testId="serial-ti-source">
          {tile.kind === 'value' ? (
            <TileFrom t={t} v={v} lo={lo} tile={tile} sources={sources} openCapture={openCapture} />
          ) : (
            <p className={ins.hint} data-testid="serial-ti-from">{t('serialValues.ins.port', { name: tile.source.startsWith('device:') ? simPortName(tile.source.slice(7)) : sources.find((x) => x.id === tile.source || portKey(x) === tile.source)?.name ?? tile.source })}</p>
          )}
        </Section>
        <div className={lg.actions}>
          <button type="button" className={lg.act} disabled={i <= 0} onClick={() => v.move(tile.id, -1)} data-testid="serial-ti-left">← {t('serialValues.ins.left')}</button>
          <button type="button" className={lg.act} disabled={i >= v.tiles.list.length - 1} onClick={() => v.move(tile.id, 1)} data-testid="serial-ti-right">{t('serialValues.ins.right')} →</button>
          <button type="button" className={lg.act} onClick={() => v.remove(tile.id)} data-testid="serial-ti-remove">{t('serialValues.ins.remove')}</button>
        </div>
        <Section title={t('serialValues.ins.secValue')} testId="serial-ti-value">
          {tile.kind === 'value' && <ValueFields t={t} tile={tile} set={set} v={v} />}
          {tile.kind === 'counter' && (
            <Field label={t('serialValues.ins.counts')}>
              <select className={pp.select} value={tile.counts} onChange={(e) => set({ counts: e.target.value as 'lines' | 'bytes' })} data-testid="serial-ti-counts">
                <option value="lines">{t('serialValues.ins.counts.lines')}</option>
                <option value="bytes">{t('serialValues.ins.counts.bytes')}</option>
              </select>
            </Field>
          )}
        </Section>
        {tile.kind === 'value' && <StatsFields t={t} tile={tile} set={set} />}
      </div>
    </aside>
  );
}

/**
 * W5 (R39, D693, D694): "Name on the tile", the tile's own name, with the name it shows without one as the
 * placeholder: a value tile's capture value (a label equal to it is no name of its own, so the field shows it empty
 * and the tile follows a rename of the value, modelPlan.ts `renameValue`), a counter's kind. Typing joins its
 * keystrokes into one undo entry until the field is left (D109). A double-click or F2 on the tile puts the focus here
 * (tileRename.ts).
 */
function NameField({ t, tile, set, seal }: { t: TFunc; tile: TileSpec; set: (patch: Partial<TileSpec>, seal?: boolean) => void; seal: () => void }) {
  const field = useRef<HTMLInputElement | null>(null);
  const id = tile.id;
  useEffect(() => {
    const focus = () => {
      const f = field.current;
      if (!f) return;
      f.focus();
      f.select();
      f.scrollIntoView({ block: 'nearest' });
    };
    if (takeRename(id)) focus();
    const on = (ev: Event) => {
      if ((ev as CustomEvent<string>).detail === id && takeRename(id)) focus();
    };
    window.addEventListener(TILE_RENAME_EVENT, on);
    return () => window.removeEventListener(TILE_RENAME_EVENT, on);
  }, [id]);
  const fallback = tile.kind === 'value' ? tile.value : tile.counts;
  const own = tile.kind === 'value' && tile.label === tile.value ? '' : tile.label;
  // what is typed stays while it is the label (typing the value's own name does not empty the field); a change from
  // elsewhere (a rename, undo) shows the label
  const [text, setText] = useState(own);
  useEffect(() => setText((x) => (x === tile.label ? x : own)), [own, tile.label]);
  return (
    <div className={css.nameField} data-testid="serial-ti-name">
      <Field label={t('serialValues.ins.label')} wide>
        <input className={pp.input} ref={field} type="text" value={text} placeholder={fallback} maxLength={64} spellCheck={false} onChange={(e) => {
          setText(e.target.value);
          set({ label: e.target.value }, false);
        }} onBlur={() => {
          setText(own);
          seal();
        }} data-testid="serial-ti-label" />
      </Field>
      <p className={ins.hint}>{t(tile.kind === 'value' ? 'serialValues.ins.nameHint' : 'serialValues.ins.nameHintCounter')}</p>
    </div>
  );
}

/**
 * V2a (D564, D566): where a port tile's value comes from: its Port (open ports, kept profiles, examples; it waits for a
 * port that is not open) and its Value (the list's values), each change one undo entry; "Comes from" names the port,
 * the value and its capture; "Edit the capture" opens the editor of a logger that picks the value (V3 brings the
 * capture's own editor), and is not shown when none does.
 */
function TileFrom({ t, v, lo, tile, sources, openCapture }: { t: TFunc; v: Values; lo: Loggers; tile: PortTileSpec; sources: readonly SourceEntry[]; openCapture?: (id: string | null) => void }) {
  const choices = portChoices(lo.sources, lo.profiles, DEVICE_IDS, simPortName, { key: tile.port, name: tile.portName });
  const values = valuesOf(v.captures);
  const value = values.find((x) => x.name === tile.value);
  const capture = value ? v.captures.find((c) => c.id === value.captureId) : undefined;
  const open = sources.some((x) => portKey(x) === tile.port);
  const port = choices.find((c) => c.key === tile.port);
  const portName = port ? (port.key.startsWith('device:') ? simPortName(port.key.slice(7)) : port.name) : shownPort(tile.port, tile.portName);
  const narrow = narrowerLoggers(tile, lo.list);
  return (
    <>
      <p className={ins.hint} data-testid="serial-ti-from" data-port={tile.port} data-value={tile.value} data-capture={capture?.id ?? ''}>
        {capture ? <FromText t={t} value={tile.value} port={portName} capture={captureText(capture, t)} onCapture={openCapture && (() => openCapture(capture.id))} /> : t('serialValues.ins.noValue', { value: tile.value, port: portName })}
      </p>
      {!open && <p className={ins.hint} role="note" data-testid="serial-ti-waits">{t('serialValues.waits', { port: portName })}</p>}
      {/* BL667 (D730): a tile reads every line of its port; a logger of that port with include or exclude steps does not */}
      {narrow.length > 0 && <p className={ins.hint} role="note" data-testid="serial-ti-every">{t('serialValues.ins.everyLine', { port: portName, loggers: narrow.map((e) => e.spec.name).join(', ') })}</p>}
      <Field label={t('serialValues.ins.portField')} wide>
        <PortSelect className={pp.select} t={t} choices={choices} value={tile.port} otherLabel={t('serialValues.ins.portOther')} onChange={(c) => v.setPort(tile.id, c)} testId="serial-ti-port" />
      </Field>
      <Field label={t('serialValues.ins.value')} wide>
        <select className={pp.select} value={value ? tile.value : ''} onChange={(e) => v.setValue(tile.id, e.target.value)} data-testid="serial-ti-pick">
          {!value && <option value="">{tile.value}</option>}
          {values.map((x) => <option key={x.name} value={x.name}>{x.unit ? `${x.name} [${x.unit}]` : x.name}</option>)}
        </select>
      </Field>
      {capture && <button type="button" className={lg.act} onClick={() => v.editCapture(tile.id)} data-testid="serial-ti-logger">{t('serialValues.ins.editCapture')}</button>}
    </>
  );
}

/** V2b (D571): "Comes from" with its capture as a link that opens it (Inspector › Capture); the sentence stays whole. */
function FromText({ t, value, port, capture, onCapture }: { t: TFunc; value: string; port: string; capture: string; onCapture?: () => void }) {
  if (!onCapture) return <>{t('serialValues.ins.from', { value, port, capture })}</>;
  const [before, after = ''] = t('serialValues.ins.from', { value, port, capture: '\u0000' }).split('\u0000');
  return (
    <>
      {before}
      <button type="button" className={lg.link} onClick={onCapture} data-testid="serial-ti-capture">{capture}</button>
      {after}
    </>
  );
}

function ValueFields({ t, tile, set, v }: { t: TFunc; tile: ValueTileSpec; set: (p: Partial<ValueTileSpec>, seal?: boolean) => void; v: Values }) {
  return (
    <>
      <Field label={t('serialValues.ins.unit')}>
        <input className={pp.input} type="text" value={tile.unit} maxLength={16} onChange={(e) => set({ unit: e.target.value.trim() }, false)} onBlur={v.seal} data-testid="serial-ti-unit" />
      </Field>
      <Field label={t('serialValues.ins.decimals')}>
        <select className={pp.select} value={tile.decimals === null ? 'auto' : String(tile.decimals)} onChange={(e) => set({ decimals: e.target.value === 'auto' ? null : Number(e.target.value) })} data-testid="serial-ti-decimals">
          <option value="auto">{t('serialValues.ins.decimalsAuto')}</option>
          {Array.from({ length: MAX_DECIMALS + 1 }, (_, k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </Field>
      <Field label={t('serialValues.ins.si')}>
        <select className={pp.select} value={tile.si === null ? 'auto' : tile.si ? 'on' : 'off'} onChange={(e) => set({ si: e.target.value === 'auto' ? null : e.target.value === 'on' })} data-testid="serial-ti-si">
          <option value="auto">{t('serialValues.ins.siAuto', { v: t(siDefault(tile.unit) ? 'serialValues.ins.on' : 'serialValues.ins.off') })}</option>
          <option value="on">{t('serialValues.ins.on')}</option>
          <option value="off">{t('serialValues.ins.off')}</option>
        </select>
      </Field>
    </>
  );
}

function StatsFields({ t, tile, set }: { t: TFunc; tile: ValueTileSpec; set: (p: Partial<ValueTileSpec>) => void }) {
  const hide = tile.hide ?? [];
  const toggle = (k: TileStat) => {
    const next = hide.includes(k) ? hide.filter((x) => x !== k) : TILE_STATS.filter((x) => x === k || hide.includes(x));
    set({ hide: next.length ? next : undefined });
  };
  const staleS = tile.staleMs === null ? '' : String(tile.staleMs / 1000);
  return (
    <>
      <Section title={t('serialValues.ins.secStats')} testId="serial-ti-stats">
        <Field label={t('serialValues.ins.window')}>
          <select className={pp.select} value={windowOf(tile)} onChange={(e) => set({ windowMs: Number(e.target.value) === WINDOW_MS ? undefined : Number(e.target.value) })} data-testid="serial-ti-window">
            {WINDOWS.map((w) => <option key={w} value={w}>{t(`serialValues.ins.win.${w}`)}</option>)}
          </select>
        </Field>
        <div className={ins.field}>
          <span className={ins.label}>{t('serialValues.ins.show')}</span>
          <span className={`${ins.ctrl} ${css.checks}`}>
            {TILE_STATS.map((k) => (
              <label key={k} className={pp.check}>
                <input type="checkbox" checked={!hide.includes(k)} onChange={() => toggle(k)} data-testid={`serial-ti-show-${k}`} />
                {t(`serialValues.ins.stat.${k}`)}
              </label>
            ))}
          </span>
        </div>
        <p className={ins.hint}>{t('serialValues.ins.windowHint')}</p>
      </Section>
      <Section title={t('serialValues.ins.stale')} testId="serial-ti-stale">
        <Field label={t('serialValues.ins.stale')}>
          <select className={pp.select} value={tile.staleMs === null ? 'auto' : 'set'} onChange={(e) => set({ staleMs: e.target.value === 'auto' ? null : 10_000 })} data-testid="serial-ti-stale-kind">
            <option value="auto">{t('serialValues.ins.staleAuto')}</option>
            <option value="set">{t('serialValues.ins.staleSet')}</option>
          </select>
        </Field>
        {tile.staleMs === null && <p className={ins.hint}>{t('serialValues.ins.staleAutoHint')}</p>}
        {tile.staleMs !== null && (
          <Field label={t('serialValues.ins.staleS')}>
            <input
              className={pp.input}
              type="number"
              min={0.1}
              step="any"
              defaultValue={staleS}
              key={staleS}
              onBlur={(e) => {
                const n = Number(e.target.value.replace(',', '.'));
                if (Number.isFinite(n) && n >= 0.1) set({ staleMs: Math.min(86_400_000, Math.round(n * 1000)) });
              }}
              data-testid="serial-ti-stale-s"
            />
          </Field>
        )}
      </Section>
    </>
  );
}
