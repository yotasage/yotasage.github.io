/**
 * E5c (D81, D92): the preview's code modes, Python, TikZ and CSV: the chosen figure's file as Save writes it
 * (saving.ts `codeText`, the same jobs), read-only in monospace, the first 2 000 lines with how many more, and Copy
 * (the whole file). Written once per frame with the newest change; past 150 ms "Writing the … file" shows over the
 * old text, and the status line has the wait (kind `export`). The settling chart is drawn only and says so.
 */
import { useEffect, useState } from 'react';
import type { ExportDoc, ExportFigure } from '../../../lib/inl/exportTab/doc';
import { inlWaits } from '../../../lib/inl/waits';
import { SHOW_AFTER_MS } from '../../../lib/waits/registry';
import { useI18n } from '../../../lib/ui/i18n';
import css from '../../../styles/InlExportTab.module.css';
import type { FigureEnv } from './figureInput';
import { FORMAT_NAME } from './fileNames';
import { loadSaving, type Outputs } from './Outputs';
import type { CodeText } from './saving';

export const SHOWN_LINES = 2000;
export type CodeFormat = 'python' | 'tikz' | 'csv';

type State = { k: 'none' } | { k: 'plain' } | { k: 'text'; c: CodeText; head: string; lines: number } | { k: 'failed'; why: string };

export default function CodeView({ format, fig, doc, env, session, say }: { format: CodeFormat; fig: ExportFigure | undefined; doc: ExportDoc; env: FigureEnv; session: string; say: Outputs['say'] }) {
  const { t } = useI18n();
  const [state, setState] = useState<State>({ k: 'none' });
  const [busy, setBusy] = useState(false);
  const { look, files } = doc;

  useEffect(() => {
    if (!fig) {
      setState({ k: 'none' });
      return;
    }
    let live = true;
    let wait: ReturnType<typeof inlWaits.begin> | null = null;
    const slow = window.setTimeout(() => live && setBusy(true), SHOW_AFTER_MS);
    const raf = requestAnimationFrame(() => {
      wait = inlWaits.begin({ kind: 'export', name: `${fig.name} (${FORMAT_NAME[format]})` });
      void (async () => {
        try {
          const m = await loadSaving();
          const c = await m.codeText(format, { doc: { ...doc, selected: fig.id }, env, t, session });
          if (!live) return;
          if (c === null) setState({ k: 'none' });
          else if (c === 'plain') setState({ k: 'plain' });
          else {
            const all = c.text.split('\n');
            const lines = all.length - (all[all.length - 1] === '' ? 1 : 0);
            setState({ k: 'text', c, lines, head: all.slice(0, SHOWN_LINES).join('\n') });
          }
        } catch (e) {
          if (live) setState({ k: 'failed', why: e instanceof Error ? e.message : String(e) });
        } finally {
          window.clearTimeout(slow);
          wait?.end();
          wait = null;
          if (live) setBusy(false);
        }
      })();
    });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(slow);
      wait?.end();
    };
    // `doc` itself changes with the selection and the list's checks; the file depends on these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format, fig, look, files, env, t, session]);

  const name = state.k === 'text' ? state.c.name : '';
  const more = state.k === 'text' ? Math.max(0, state.lines - SHOWN_LINES) : 0;
  const copyAll = () => {
    if (state.k !== 'text') return;
    const what = t(`inl.xt.copyWhat.${format === 'csv' ? 'data' : format}`);
    navigator.clipboard
      ?.writeText(state.c.text)
      .then(() => say('copied', t('inl.xt.copied', { what, name: fig?.name ?? '' })))
      .catch(() => say('refused', t('inl.xt.copyRefused', { what })));
  };
  return (
    <section className={css.code} aria-label={t('inl.xt.code.label', { format: FORMAT_NAME[format], name: fig?.name ?? '' })} data-testid="inl-xt-code" data-format={format} data-state={busy ? 'writing' : state.k} data-name={name} data-lines={state.k === 'text' ? state.lines : undefined} data-shown={state.k === 'text' ? Math.min(state.lines, SHOWN_LINES) : undefined}>
      {state.k === 'text' && (
        <>
          <div className={css.codeHead}>
            <span className={css.codeName}>{name}</span>
            <span className={css.outMeta}>{t('inl.xt.code.lines', { n: state.lines })}</span>
            {state.c.beside.length > 0 && <span className={css.outMeta}>{t('inl.xt.code.beside', { files: state.c.beside.join(', ') })}</span>}
            <button type="button" className={css.chip} onClick={copyAll} title={t('inl.xt.code.copyTip')} data-testid="inl-xt-code-copy">
              {t('inl.xt.code.copy')}
            </button>
          </div>
          <pre className={css.codeText} tabIndex={0} aria-label={name} data-testid="inl-xt-code-text" data-busy={busy ? '' : undefined}>
            {state.head}
          </pre>
          {more > 0 && (
            <p className={css.codeMore} data-testid="inl-xt-code-more">
              {t('inl.xt.code.more', { n: more })}
            </p>
          )}
        </>
      )}
      {state.k === 'none' && <p className={css.empty}>{t('inl.xt.code.pick')}</p>}
      {state.k === 'plain' && <p className={css.empty} data-testid="inl-xt-code-plain">{t('inl.xt.code.none', { format: FORMAT_NAME[format] })}</p>}
      {state.k === 'failed' && (
        <p className={css.miss} role="alert" data-testid="inl-xt-code-failed">
          {t('inl.xt.failed', { why: state.why })}
        </p>
      )}
      {busy && (
        <p className={css.drawing} role="status" data-testid="inl-xt-code-wait">
          {t('inl.xt.w.code', { format: FORMAT_NAME[format], name: fig?.name ?? '' })}
        </p>
      )}
    </section>
  );
}
