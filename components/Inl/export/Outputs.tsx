/**
 * E5c (D81, D90–D92): the Export tab's Save, Save all ▾ (ZIP, One PDF) and Copy ▾ (image, SVG, Python, TikZ, data) in
 * the toolbar's Files group, and the line under the toolbar that shows a save while it runs (past 150 ms: the step,
 * a bar, the steps and bytes so far, the time left from the rate, Cancel) and what was saved or copied after it. The
 * status line has the same wait (kind `export`, named by the step, with Cancel). The work is saving.ts, loaded with
 * `await import` on the first use. Copy hands the clipboard a promise of its contents (ClipboardItem), so the press's
 * permission holds while the figure is made; where the browser refuses, the line says so and points to Save.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { batchOf, type ExportDoc, type ExportFigure } from '../../../lib/inl/exportTab/doc';
import { catalogKind } from '../../../lib/inl/exportTab/catalog';
import { inlWaits } from '../../../lib/inl/waits';
import { SHOW_AFTER_MS } from '../../../lib/waits/registry';
import { useI18n } from '../../../lib/ui/i18n';
import { IconCopy, IconDownload } from '../../Plotter/PlotterIcons';
import ToolbarMenu, { MenuItem, MenuSeparator } from '../../Plotter/ToolbarMenu';
import tb from '../../../styles/PlotterToolbar.module.css';
import css from '../../../styles/InlExportTab.module.css';
import { bytesText } from '../format';
import { formatList } from './fileNames';
import { FIG_LINK_MAX_CHARS } from '../../../lib/inl/export/figLink';
import type { CopyKind, SaveEnv, SaveProgress, SaveRun } from './saving';

type SavingMod = typeof import('./saving');
let savingMod: Promise<SavingMod> | null = null;
/** saving.ts, loaded once (again after a failed load). */
export const loadSaving = (): Promise<SavingMod> =>
  // @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
  (savingMod ??= import('./saving').catch((e: unknown) => {
    savingMod = null;
    throw e;
  }));

/** What the line under the toolbar says after a save or a copy (`data-out` for the harness). */
type OutKind = 'saved' | 'cancelled' | 'failed' | 'none' | 'plain' | 'copied' | 'refused' | 'beside' | '';

export interface Outputs {
  /** A save runs (shown past 150 ms). */
  busy: boolean;
  shown: boolean;
  progress: SaveProgress | null;
  msg: { kind: OutKind; text: string };
  save(what: 'save' | 'zip' | 'book'): void;
  copy(kind: CopyKind): void;
  cancel(): void;
  say(kind: OutKind, text: string): void;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The tab's saves and copies; `se` is the doc, the session and the words as they are now. */
export function useOutputs(se: SaveEnv | null): Outputs {
  const { t } = useI18n();
  const seRef = useRef(se);
  seRef.current = se;
  const runRef = useRef<{ run: SaveRun | null; cancelled: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [progress, setProgress] = useState<SaveProgress | null>(null);
  const [msg, setMsg] = useState<Outputs['msg']>({ kind: '', text: '' });
  const say = useCallback((kind: OutKind, text: string) => setMsg({ kind, text }), []);
  const cancel = useCallback(() => {
    const r = runRef.current;
    if (!r) return;
    r.cancelled = true;
    r.run?.cancel();
  }, []);

  const save = useCallback(
    (what: 'save' | 'zip' | 'book') => {
      const cur = seRef.current;
      if (!cur || runRef.current) return;
      const me: { run: SaveRun | null; cancelled: boolean } = { run: null, cancelled: false };
      runRef.current = me;
      setMsg({ kind: '', text: '' });
      setBusy(true);
      const startedAt = performance.now();
      let label = t('inl.xt.save');
      let wait = inlWaits.begin({ kind: 'export', name: label }, { cancel, startedAt });
      const slow = window.setTimeout(() => setShown(true), SHOW_AFTER_MS);
      const onProgress = (p: SaveProgress) => {
        if (p.label !== label) {
          // The status line names the step: a new wait from the same start, so its time left goes on.
          label = p.label;
          wait.end();
          wait = inlWaits.begin({ kind: 'export', name: label }, { cancel, startedAt });
        }
        wait.progress(p.share);
        setProgress(p);
      };
      void (async () => {
        try {
          const m = await loadSaving();
          if (me.cancelled) {
            setMsg({ kind: 'cancelled', text: t('inl.xt.cancelled') });
            return;
          }
          me.run = m.startSave(what, cur, onProgress);
          const o = await me.run.result;
          if (o.k === 'saved') setMsg({ kind: 'saved', text: `${t('inl.xt.saved', { name: o.name })}${o.skipped ? ` ${t('inl.xt.skipped', { n: o.skipped })}` : ''}` });
          else if (o.k === 'cancelled') setMsg({ kind: 'cancelled', text: t('inl.xt.cancelled') });
          else if (o.k === 'plain') setMsg({ kind: 'plain', text: t('inl.xt.noFiles', { name: o.name, formats: formatList(cur.doc.files.formats) }) });
          else setMsg({ kind: 'none', text: t(what === 'save' ? 'inl.xt.saveNone' : 'inl.xt.noneChecked') });
        } catch (e) {
          setMsg({ kind: 'failed', text: t('inl.xt.saveFailed', { why: errText(e) }) });
        } finally {
          window.clearTimeout(slow);
          wait.end();
          runRef.current = null;
          setBusy(false);
          setShown(false);
          setProgress(null);
        }
      })();
    },
    [t, cancel],
  );

  const copy = useCallback(
    (kind: CopyKind) => {
      const cur = seRef.current;
      if (!cur) return;
      const what = t(`inl.xt.copyWhat.${kind}`);
      const name = cur.doc.figures.find((f) => f.id === cur.doc.selected)?.name ?? '';
      setMsg({ kind: '', text: '' });
      const wait = inlWaits.begin({ kind: 'export', name: t('inl.xt.w.copy', { what, name }) });
      const out = loadSaving().then((m) => m.copyOut(kind, cur));
      const type = kind === 'png' ? 'image/png' : 'text/plain';
      const blob = out.then((o) => {
        if (!o || o.tooLong) throw new Error('nothing to copy');
        return o.blob;
      });
      let wrote: Promise<void>;
      try {
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) wrote = navigator.clipboard.write([new ClipboardItem({ [type]: blob })]);
        else if (kind !== 'png' && navigator.clipboard?.writeText) wrote = blob.then((b) => b.text()).then((s) => navigator.clipboard.writeText(s));
        else wrote = Promise.reject(new Error('no clipboard'));
      } catch (e) {
        wrote = Promise.reject(e);
      }
      void (async () => {
        const o = await out.catch(() => null);
        if (o?.tooLong) {
          await wrote.catch(() => undefined);
          setMsg({ kind: 'failed', text: t('inl.xt.figLinkTooLong', { n: o.tooLong, max: FIG_LINK_MAX_CHARS }) });
          wait.end();
          return;
        }
        try {
          await wrote;
          if (kind === 'link' && o) setMsg({ kind: 'copied', text: t('inl.xt.figLinkCopied', { n: o.name }) });
          else if (o?.beside && kind === 'python') setMsg({ kind: 'beside', text: t('inl.xt.copyBeside', { file: o.beside }) });
          else setMsg({ kind: 'copied', text: t('inl.xt.copied', { what, name }) });
        } catch {
          setMsg({ kind: 'refused', text: t('inl.xt.copyRefused', { what }) });
        } finally {
          wait.end();
        }
      })();
      blob.catch(() => undefined);
    },
    [t],
  );

  // A save running when the tab closes is stopped (nothing half-made is saved).
  useEffect(() => () => cancel(), [cancel]);
  return { busy, shown, progress, msg, save, copy, cancel, say };
}

/** The toolbar's Files group: Save, Save all ▾ and Copy ▾. */
export function OutTools({ out, doc, fig }: { out: Outputs; doc: ExportDoc; fig: ExportFigure | undefined }) {
  const { t } = useI18n();
  const n = batchOf(doc).length;
  const formats = formatList(doc.files.formats);
  // K19c (BL478): a figure drawn only has no Python, TikZ or data to copy; K26b (BL596): the theory's figures have their
  // Python and TikZ (the drawn shapes) but no data.
  const family = fig ? catalogKind(fig.kind)?.formats : undefined;
  const drawnOnly = family === 'drawn';
  const noData = drawnOnly || family === 'shapes';
  return (
    <div className={tb.group} role="group" aria-label={t('inl.xt.filesGroup')}>
      <button type="button" className={tb.btn} onClick={() => out.save('save')} disabled={!fig || out.busy} title={fig ? t('inl.xt.saveTip', { name: fig.name, formats }) : t('inl.xt.saveNone')} aria-label={fig ? t('inl.xt.saveTip', { name: fig.name, formats }) : t('inl.xt.save')} data-testid="inl-xt-save">
        <IconDownload />
        <span className={tb.wideText}>{t('inl.xt.save')}</span>
      </button>
      <ToolbarMenu label={t('inl.xt.saveAll')} text={t('inl.xt.saveAll')} testId="inl-xt-save-all">
        <MenuItem onSelect={() => out.save('zip')} disabled={!n || out.busy} title={n ? t('inl.xt.saveZipTip', { formats }) : t('inl.xt.noneChecked')} testId="inl-xt-save-zip">
          {t('inl.xt.saveZip', { n })}
        </MenuItem>
        <MenuItem onSelect={() => out.save('book')} disabled={!n || out.busy} title={n ? t('inl.xt.saveBookTip') : t('inl.xt.noneChecked')} testId="inl-xt-save-book">
          {t('inl.xt.saveBook', { n })}
        </MenuItem>
      </ToolbarMenu>
      <ToolbarMenu label={t('inl.xt.copy')} icon={<IconCopy />} text={t('inl.xt.copy')} textClass={tb.wideText} testId="inl-xt-copy">
        <MenuItem onSelect={() => out.copy('png')} disabled={!fig} testId="inl-xt-copy-png">{t('inl.xt.copy.png')}</MenuItem>
        <MenuItem onSelect={() => out.copy('svg')} disabled={!fig} testId="inl-xt-copy-svg">{t('inl.xt.copy.svg')}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => out.copy('python')} disabled={!fig || drawnOnly} testId="inl-xt-copy-python">{t('inl.xt.copy.python')}</MenuItem>
        <MenuItem onSelect={() => out.copy('tikz')} disabled={!fig || drawnOnly} testId="inl-xt-copy-tikz">{t('inl.xt.copy.tikz')}</MenuItem>
        <MenuItem onSelect={() => out.copy('data')} disabled={!fig || noData} testId="inl-xt-copy-data">{t('inl.xt.copy.data')}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => out.copy('link')} disabled={!doc.figures.length} title={t('inl.xt.copy.linkTip')} testId="inl-xt-copy-link">{t('inl.xt.copy.link')}</MenuItem>
      </ToolbarMenu>
    </div>
  );
}

/** "about 12 s left" from the rate so far (none before the first step is done). */
function leftText(t: ReturnType<typeof useI18n>['t'], ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '';
  const s = Math.max(1, Math.ceil(ms / 1000));
  return t('inl.wait.left', { time: s < 90 ? t('inl.wait.seconds', { n: s }) : t('inl.wait.minutes', { n: Math.ceil(s / 60) }) });
}

/** The line under the toolbar: the save running (past 150 ms) with its bar and Cancel, else the last message. */
export function OutRow({ out }: { out: Outputs }) {
  const { t } = useI18n();
  const p = out.progress;
  const live = out.shown && !!p;
  return (
    <div className={css.outRow} role="status" aria-label={t('inl.xt.out')} data-testid="inl-xt-out" data-state={out.shown ? 'busy' : out.busy ? 'quiet' : 'idle'} data-out={out.msg.kind}>
      {live && (
        <>
          <span className={css.outLabel} data-testid="inl-xt-wait-label">{p.label}</span>
          {p.share !== null && <progress className={css.outBar} max={1} value={p.share} data-testid="inl-xt-wait-bar" />}
          {p.steps > 0 && <span className={css.outMeta}>{t('inl.xt.w.files', { n: p.step, of: p.steps, size: bytesText(p.bytes) })}</span>}
          {p.leftMs !== null && <span className={css.outMeta} data-testid="inl-xt-wait-left">{leftText(t, p.leftMs)}</span>}
          <button type="button" className={css.chip} onClick={out.cancel} title={t('inl.xt.cancelTip')} data-testid="inl-xt-cancel">
            {t('inl.xt.cancel')}
          </button>
        </>
      )}
      {!live && out.msg.text && (
        <span className={css.outMsg} data-testid="inl-xt-msg">
          {out.msg.text}
        </span>
      )}
    </div>
  );
}
