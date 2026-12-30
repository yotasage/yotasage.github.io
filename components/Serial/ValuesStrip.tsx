// The values strip above the terminal (S5c3, design.md "Values strip", D165–D170): one tile per pinned capture or
// counter, in its logger's colour, drawn live by the TileBoard (tileBoard.ts) outside React; the "Values in these lines"
// offer (D26); and two small parts used elsewhere: the logger editor's pin beside a capture column and the status
// line's keep-awake chip (D11, D171).
import { useLayoutEffect, type CSSProperties } from 'react';
import type { LoggerEntry } from '../../lib/logging/page/loggers';
import type { StripTileSpec as TileSpec } from '../../lib/serial/page/tiles';
import type { TFunc } from '../../lib/ui/i18n';
import { shownPort } from '../../lib/serial/simPorts';
import { askRename } from '../../lib/serial/page/tileRename';
import css from '../../styles/SerialValues.module.css';
import { TileMeter } from './lazy';
import type { Values } from './useValues';

const tileName = (tile: TileSpec): string => tile.label || (tile.kind === 'value' ? tile.value : tile.counts);

/** W5 (R39, D694): a double-click or F2 on a tile renames it in Inspector › Tile (a double-click's second click is no
 * toggle). */
function rename(v: Values, id: string): void {
  askRename(id);
  v.select(id);
}

function Tile({ t, v, tile, colour, folded, shown }: { t: TFunc; v: Values; tile: TileSpec; colour: string | null; folded: boolean; shown: boolean }) {
  const hide = tile.kind === 'value' ? tile.hide ?? [] : ['min', 'max', 'mean', 'spark'];
  const style = colour ? ({ '--se-tile-c': colour } as CSSProperties) : undefined;
  const name = tileName(tile);
  return (
    <button
      type="button"
      ref={(el) => v.board.bind(tile.id, el)}
      className={css.tile}
      style={style}
      aria-pressed={v.selected === tile.id}
      title={`${tile.kind === 'value' ? t('serialValues.tileOf', { name, port: shownPort(tile.port, tile.portName), value: tile.value }) : t('serialValues.tileTitle', { name })}. ${t('serialValues.renameHint')}`}
      onClick={(ev) => ev.detail < 2 && v.select(v.selected === tile.id && shown ? null : tile.id)}
      onDoubleClick={() => rename(v, tile.id)}
      onKeyDown={(ev) => {
        if (ev.key !== 'F2') return;
        ev.preventDefault();
        rename(v, tile.id);
      }}
      data-testid="serial-tile"
      data-id={tile.id}
      data-kind={tile.kind}
    >
      <span className={css.label}>{name}</span>
      <span className={css.val}>
        <b data-f="value" data-testid="serial-tile-value" />
        <span className={css.unit} data-f="unit" data-testid="serial-tile-unit" />
      </span>
      {!folded && (
        <>
          {!hide.includes('spark') && (
            <svg className={css.spark} viewBox="0 0 80 20" preserveAspectRatio="none" aria-hidden="true">
              <path data-f="spark" />
            </svg>
          )}
          {tile.kind === 'value' && hide.length < 3 && (
            <span className={css.stats}>
              {!hide.includes('min') && <span><i>{t('serialValues.min')}</i> <span data-f="min" data-testid="serial-tile-min" /></span>}
              {!hide.includes('max') && <span><i>{t('serialValues.max')}</i> <span data-f="max" data-testid="serial-tile-max" /></span>}
              {!hide.includes('mean') && <span><i>{t('serialValues.mean')}</i> <span data-f="mean" data-testid="serial-tile-mean" /></span>}
            </span>
          )}
          <span className={css.age} data-f="age" data-testid="serial-tile-age" />
          <span className={css.age} data-f="note" data-testid="serial-tile-note" />
        </>
      )}
    </button>
  );
}

/** `tileShown`: Inspector › Tile is the shown tab (U4b, D487): a click on the selected tile then closes it, else brings
 * its tab forward. `canAdd`: a port is shown (V2a, D565: "+ Tile" with values in the list, and "+ Lines/s"). */
export default function ValuesStrip({ t, v, loggers, canAdd, tileShown = true }: { t: TFunc; v: Values; loggers: readonly LoggerEntry[]; canAdd: boolean; tileShown?: boolean }) {
  const { list, collapsed } = v.tiles;
  const meter = v.meter;
  // React drew new frames: write their live parts at once (the board's timer does the rest)
  useLayoutEffect(() => {
    v.board.paint(true);
  });
  const canTile = canAdd && v.captures.length > 0;
  if (list.length === 0 && !v.offer && !canTile) return null;
  // a tile takes the colour of a logger of its port that picks its value (V2a)
  const colourOf = (tile: TileSpec) => (tile.kind === 'value' ? loggers.find((e) => e.port === tile.port && e.values?.includes(tile.value))?.colour ?? null : null);
  const tiles = list.map((tile) => (
    <li key={tile.id}>
      <Tile t={t} v={v} tile={tile} colour={colourOf(tile)} folded={collapsed && !meter} shown={tileShown} />
    </li>
  ));
  // W4 (R41): the same tiles as meters over the stage (a lazy part), the strip's place left empty
  if (meter) return <section className={css.strip} aria-label={t('serialValues.strip')} data-testid="serial-values" data-meter=""><TileMeter t={t} v={v} list={list}>{tiles}</TileMeter></section>;
  return (
    <section className={css.strip} aria-label={t('serialValues.strip')} data-testid="serial-values" data-collapsed={collapsed ? '' : undefined}>
      {v.offer && (
        <div className={css.offer} role="status" data-testid="serial-values-offer">
          <span>{t('serialValues.offer', { names: '' })}<b>{v.offer.names.join(', ')}</b></span>
          <button type="button" className={css.add} onClick={() => v.offer && v.take(v.offer.source, v.offer.names)} title={t('serialValues.offerTakeTitle')} data-testid="serial-values-take">
            {t('serialValues.offerTake')}
          </button>
          <button type="button" className={css.fold} onClick={v.dismiss} data-testid="serial-values-dismiss">{t('serialValues.offerDismiss')}</button>
        </div>
      )}
      {(list.length > 0 || canTile) && (
        <div className={css.row}>
          {list.length > 0 && <button type="button" className={css.fold} onClick={() => v.setCollapsed(!collapsed)} aria-expanded={!collapsed} title={t(collapsed ? 'serialValues.expand' : 'serialValues.collapse')} aria-label={t(collapsed ? 'serialValues.expand' : 'serialValues.collapse')} data-testid="serial-values-fold">
            {collapsed ? '▸' : '▾'}
          </button>}
          <ul className={css.tiles}>{tiles}</ul>
          {canTile && <button type="button" className={css.add} onClick={v.addTile} title={t('serialValues.addTileTitle')} data-testid="serial-values-tile">{t('serialValues.addTile')}</button>}
          {canAdd && list.length > 0 && (
            <button type="button" className={css.add} onClick={v.addRate} title={t('serialValues.addRateTitle')} data-testid="serial-values-rate">{t('serialValues.addRate')}</button>
          )}
          {list.length > 0 && (
            <button type="button" className={css.fold} onClick={() => v.setMeter(true)} aria-pressed="false" aria-label={t('serialValues.meter')} title={t('serialValues.meter')} data-testid="serial-values-meter">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2 4h5v4H2zM9 4h5v4H9zM2 10h5v3H2zM9 10h5v3H9z" /></svg>
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** The logger editor's pin beside a capture column (design.md "One home per control": pin on a capture). */
export function TilePin({ t, v, column, isNew }: { t: TFunc; v: Values; /** The value's name. */ column: string; isNew: boolean }) {
  const on = v.pinned(column);
  const label = t(isNew ? 'serialValues.pinNew' : on ? 'serialValues.unpin' : 'serialValues.pin', { name: column });
  return (
    <button
      type="button"
      className={css.pin}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.preventDefault();
        v.togglePin(column);
      }}
      data-testid="serial-le-pin"
      data-column={column}
    >
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M6 1.5h4l-.6 4.2 2.6 2.3v1.5H8.7V15L8 15.8 7.3 15V9.5H4V8l2.6-2.3z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/** The status line's keep-awake chip while a logger runs (D11, D171): it turns keep awake off and on (undo entries). */
export function AwakeChip({ t, v }: { t: TFunc; v: Values }) {
  if (v.running === 0) return null;
  const n = v.running;
  if (!v.awakeOn) {
    return (
      <button type="button" className={css.awake} data-state="off" title={t('serialValues.awake.offTitle', { n })} onClick={() => v.setAwakeOn(true)} data-testid="serial-awake">
        {t('serialValues.awake.off')}
      </button>
    );
  }
  if (v.awake === 'none' || v.awake === 'refused') {
    return (
      <button type="button" className={css.awake} data-state={v.awake} title={t('serialValues.awake.noTitle', { n, why: t(`serialValues.awake.why.${v.awake}`) })} onClick={() => v.setAwakeOn(false)} data-testid="serial-awake">
        {t('serialValues.awake.no')}
      </button>
    );
  }
  return (
    <button type="button" className={css.awake} data-state={v.awake} title={t('serialValues.awake.onTitle', { n })} onClick={() => v.setAwakeOn(false)} data-testid="serial-awake">
      {t('serialValues.awake.on')}
    </button>
  );
}
