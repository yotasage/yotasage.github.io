// V3a (R24, R25; D521, D553, D587): the capture builder's values: each value's name (unique in the list; a change is
// applied as a rename, so its tiles and loggers follow), its unit, its modifiers as a small list (V1a's catalogue:
// lower, upper, trim, replace, × ÷ +, words to numbers, decimals) and what it gives on the sample (`= 31.25 °C`, run
// as the worker runs it), then "Used by" with its tiles and loggers as links. A regex capture shows a row per group, a
// pairs capture a row per label. Loaded with the builder.
import { useState } from 'react';
import type { ColumnSpec, ValueMod } from '../../lib/logging/capture';
import { MAX_MODS, MAX_NAME, MAX_UNIT } from '../../lib/logging/steps';
import type { LineValues } from '../../lib/logging/page/captureBuild';
import type { ListCapture, PairValue } from '../../lib/logging/page/captureList';
import type { TFunc } from '../../lib/ui/i18n';
import ins from '../../styles/PlotterInspector.module.css';
import c from '../../styles/CaptureBuilder.module.css';
import type { UsedLinks } from './host';

const MOD_KINDS: readonly ValueMod['kind'][] = ['lower', 'upper', 'trim', 'replace', 'scale', 'words', 'decimals'];

function newMod(kind: ValueMod['kind']): ValueMod {
  switch (kind) {
    case 'replace':
      return { kind, find: '', with: '' };
    case 'scale':
      return { kind, factor: 1 };
    case 'words':
      return { kind, words: [{ text: 'ON', value: 1 }, { text: 'OFF', value: 0 }] };
    case 'decimals':
      return { kind, places: 2 };
    default:
      return { kind };
  }
}

const wordsText = (words: readonly { text: string; value: number }[]): string => words.map((w) => `${w.text}=${w.value}`).join(', ');
function wordsOf(text: string): { text: string; value: number }[] {
  const out: { text: string; value: number }[] = [];
  for (const part of text.split(',')) {
    const k = part.lastIndexOf('=');
    if (k <= 0) continue;
    const v = Number(part.slice(k + 1).trim());
    const w = part.slice(0, k).trim();
    if (w && Number.isFinite(v)) out.push({ text: w, value: v });
  }
  return out;
}

/** What is typed in a field, kept while it is not yet a value (`1.`, `ON=`), and replaced when the value changes from
 *  outside: Revert, or a row above taken away (BL629). `shown` is the value as text, `canon` what a typed text gives. */
function useTyped(shown: string, canon: (text: string) => string): [string, (text: string) => void] {
  const [s, setS] = useState({ text: shown, shown });
  if (s.shown !== shown) setS({ text: shown, shown });
  return [s.shown === shown ? s.text : shown, (text) => setS({ text, shown: canon(text) })];
}

const numText = (n: number | undefined): string => (n === undefined || Number.isNaN(n) ? '' : String(n));
const canonNum = (text: string): string => (text === '' ? '' : numText(Number(text)));

function NumField({ value, onChange, label, testId }: { value: number | undefined; onChange: (n: number | undefined) => void; label: string; testId?: string }) {
  const [text, type] = useTyped(numText(value), canonNum);
  return (
    <input type="number" step="any" value={text} aria-label={label} title={label} placeholder={label}
      onChange={(e) => { type(e.target.value); onChange(e.target.value === '' ? undefined : Number(e.target.value)); }} data-testid={testId} />
  );
}

function WordsField({ m, set, label }: { m: Extract<ValueMod, { kind: 'words' }>; set: (m: ValueMod) => void; label: string }) {
  const [text, type] = useTyped(wordsText(m.words), (x) => wordsText(wordsOf(x)));
  return <input type="text" value={text} aria-label={label} title={label} onChange={(e) => { type(e.target.value); set({ ...m, words: wordsOf(e.target.value) }); }} data-testid="serial-cb-words" />;
}

function ModRow({ t, m, set }: { t: TFunc; m: ValueMod; set: (m: ValueMod) => void }) {
  switch (m.kind) {
    case 'replace':
      return (
        <>
          <input type="text" value={m.find} aria-label={t('serialCapture.b.find')} placeholder={t('serialCapture.b.find')} onChange={(e) => set({ ...m, find: e.target.value })} />
          <span className={c.small}>→</span>
          <input type="text" value={m.with} aria-label={t('serialCapture.b.with')} placeholder={t('serialCapture.b.with')} onChange={(e) => set({ ...m, with: e.target.value })} />
        </>
      );
    case 'scale':
      return (
        <>
          <span className={c.small}>×</span>
          <NumField value={m.factor} label={t('serialCapture.b.factor')} onChange={(n) => set({ ...m, factor: n ?? NaN })} testId="serial-cb-factor" />
          <span className={c.small}>÷</span>
          <NumField value={m.div} label={t('serialCapture.b.div')} onChange={(n) => set(n === undefined ? { kind: 'scale', factor: m.factor, ...(m.offset !== undefined ? { offset: m.offset } : {}) } : { ...m, div: n })} />
          <span className={c.small}>+</span>
          <NumField value={m.offset} label={t('serialCapture.b.offset')} onChange={(n) => set(n === undefined ? { kind: 'scale', factor: m.factor, ...(m.div !== undefined ? { div: m.div } : {}) } : { ...m, offset: n })} />
        </>
      );
    case 'words':
      return <WordsField m={m} set={set} label={t('serialCapture.b.words')} />;
    case 'decimals':
      return <NumField value={m.places} label={t('serialCapture.b.places')} onChange={(n) => set({ ...m, places: n ?? NaN })} />;
    default:
      return null;
  }
}

export function ModsList({ t, mods, set }: { t: TFunc; mods: readonly ValueMod[]; set: (m: ValueMod[]) => void }) {
  return (
    <>
      {mods.length > 0 && (
        <ol className={c.mods} data-testid="serial-cb-mods">
          {mods.map((m, i) => (
            <li key={`${i}-${m.kind}`} className={c.mod} data-kind={m.kind}>
              <span className={c.modName}>{t(`serialCapture.b.m.${m.kind}`)}</span>
              <ModRow t={t} m={m} set={(x) => set(mods.map((y, k) => (k === i ? x : y)))} />
              <button type="button" className={c.iconBtn} onClick={() => set(mods.filter((_, k) => k !== i))} aria-label={t('serialCapture.b.removeMod')} title={t('serialCapture.b.removeMod')}>×</button>
            </li>
          ))}
        </ol>
      )}
      {mods.length < MAX_MODS && (
        <select value="" aria-label={t('serialCapture.b.addMod')} onChange={(e) => e.target.value && set([...mods, newMod(e.target.value as ValueMod['kind'])])} data-testid="serial-cb-addmod">
          <option value="">{t('serialCapture.b.addMod')}</option>
          {MOD_KINDS.map((k) => <option key={k} value={k}>{t(`serialCapture.b.m.${k}`)}</option>)}
        </select>
      )}
    </>
  );
}

/** What a value gives on the sample; `pending`: not known yet, a line of room without a word. */
function Result({ t, v, pending }: { t: TFunc; v: LineValues['values'][number] | undefined; pending: boolean }) {
  if (pending) return <p className={c.result} aria-hidden="true">{'\u00a0'}</p>;
  if (!v || v.text === '') return <p className={c.result} data-none="" data-testid="serial-cb-result">{t('serialCapture.b.noValue')}</p>;
  // the number a tile shows, when the text does not read as it (hex, a time, words): `0x1A3F (6719)`
  const n = Number.isFinite(v.num) && Number(v.text) !== v.num ? ` (${v.num})` : '';
  return <p className={c.result} data-testid="serial-cb-result" data-text={v.text}>= {v.text}{v.unit ? ` ${v.unit}` : ''}{n}</p>;
}

function UsedBy({ t, used, onTile, onLogger }: { t: TFunc; used: UsedLinks; onTile?: (id: string) => void; onLogger: (id: string) => void }) {
  // a tile is named only where it can be opened
  const tiles = onTile ? used.tiles ?? [] : [];
  const none = tiles.length + used.loggers.length === 0;
  return (
    <p className={c.used} data-testid="serial-cb-used">
      <span>{t('serialCapture.b.usedBy')}</span>
      {none && <span>{t('serialCapture.b.usedNone')}</span>}
      {tiles.map((x) => <button key={`t${x.id}`} type="button" className={c.linkBtn} onClick={() => onTile?.(x.id)} data-testid="serial-cb-used-tile">{t('serialCapture.b.usedTile', { name: x.label })}</button>)}
      {used.loggers.map((x) => <button key={`l${x.id}`} type="button" className={c.linkBtn} onClick={() => onLogger(x.id)} data-testid="serial-cb-used-logger">{t('serialCapture.b.usedLogger', { name: x.label })}</button>)}
    </p>
  );
}

interface ValueRow {
  /** The value's name, unit and modifiers. */
  name: string;
  unit: string;
  mods: readonly ValueMod[];
  /** A regex's group or a pair's label, shown above the fields. */
  head?: string;
  label?: string;
}

function rowsOf(cap: ListCapture): ValueRow[] {
  if (cap.kind === 'steps') return [{ name: cap.name, unit: cap.unit ?? '', mods: cap.mods ?? [] }];
  if (cap.kind === 'pairs') return cap.values.map((v) => ({ name: v.name, unit: v.unit ?? '', mods: v.mods ?? [], label: v.label ?? v.name }));
  return (cap.columns ?? []).map((col) => ({ name: col.name, unit: col.unit ?? '', mods: col.mods ?? [], head: String(col.group ?? col.name) }));
}

function withRow(cap: ListCapture, i: number, r: Partial<ValueRow>): ListCapture {
  const tidy = <T extends { unit?: string; mods?: readonly ValueMod[] }>(x: T): T => {
    const o = { ...x };
    if (o.unit === '') delete o.unit;
    if (o.mods && o.mods.length === 0) delete o.mods;
    return o;
  };
  if (cap.kind === 'steps') return tidy({ ...cap, ...(r.name !== undefined ? { name: r.name } : {}), ...(r.unit !== undefined ? { unit: r.unit } : {}), ...(r.mods !== undefined ? { mods: r.mods } : {}) });
  if (cap.kind === 'pairs') {
    return { ...cap, values: cap.values.map((v, k): PairValue => (k !== i ? v : tidy({ ...v, ...(r.name !== undefined ? { name: r.name } : {}), ...(r.unit !== undefined ? { unit: r.unit } : {}), ...(r.mods !== undefined ? { mods: r.mods } : {}), ...(r.label !== undefined ? { label: r.label } : {}) }))) };
  }
  return { ...cap, columns: (cap.columns ?? []).map((col, k): ColumnSpec => (k !== i ? col : tidy({ ...col, ...(r.name !== undefined ? { name: r.name } : {}), ...(r.unit !== undefined ? { unit: r.unit } : {}), ...(r.mods !== undefined ? { mods: r.mods } : {}) }))) };
}

export function ValueFields({ t, cap, set, values, pending, used, nameErr, onTile, onLogger }: {
  t: TFunc;
  cap: ListCapture;
  set: (c: ListCapture) => void;
  /** What the capture gives on the sample. */
  values: LineValues | null;
  /** The capture was opened this moment, and its first answers are on their way. */
  pending: boolean;
  used: (name: string) => UsedLinks;
  /** A message about a value's name (taken, not a name), by its place. */
  nameErr: (i: number) => string | null;
  onTile?: (id: string) => void;
  onLogger: (id: string) => void;
}) {
  const rows = rowsOf(cap);
  return (
    <>
      {rows.map((r, i) => {
        const err = nameErr(i);
        const body = (
          <>
            {r.label !== undefined && (
              <label className={ins.field}>
                <span className={ins.label}>{t('serialCapture.b.label')}</span>
                <span className={ins.ctrl}><input type="text" value={r.label} spellCheck={false} onChange={(e) => set(withRow(cap, i, { label: e.target.value }))} data-testid="serial-cb-label" /></span>
              </label>
            )}
            <label className={ins.field}>
              <span className={ins.label}>{t('serialCapture.b.name')}</span>
              <span className={ins.ctrl}><input type="text" value={r.name} maxLength={MAX_NAME} spellCheck={false} onChange={(e) => set(withRow(cap, i, { name: e.target.value }))} data-testid="serial-cb-name" data-autofocus={i === 0 ? '' : undefined} /></span>
            </label>
            {err && <p className={c.err} role="alert" data-testid="serial-cb-name-err">{err}</p>}
            <label className={ins.field}>
              <span className={ins.label}>{t('serialCapture.b.unit')}</span>
              <span className={ins.ctrl}><input type="text" value={r.unit} maxLength={MAX_UNIT} spellCheck={false} onChange={(e) => set(withRow(cap, i, { unit: e.target.value }))} data-testid="serial-cb-unit" /></span>
            </label>
            <span className={ins.label}>{t('serialCapture.b.mods')}</span>
            <ModsList t={t} mods={r.mods} set={(mods) => set(withRow(cap, i, { mods }))} />
            <Result t={t} v={values?.values[i]} pending={pending} />
            {r.name !== '' && <UsedBy t={t} used={used(r.name)} onTile={onTile} onLogger={onLogger} />}
          </>
        );
        return rows.length === 1 && r.head === undefined && r.label === undefined ? <div key={i} className={c.stack}>{body}</div> : (
          <div key={i} className={c.group} data-testid="serial-cb-value">
            <span className={c.groupHead}>{r.label !== undefined ? t('serialCapture.b.pair', { n: i + 1 }) : t('serialCapture.b.group', { group: r.head ?? '' })}</span>
            {body}
          </div>
        );
      })}
    </>
  );
}
