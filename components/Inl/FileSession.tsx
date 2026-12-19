/**
 * E6 (D93; from L9a's ExportMenu.tsx): File ▾'s session items (Save session, Open session, Copy settings link;
 * `SessionItems`), the session file's input and the message beside the toolbar's File group (`SessionBits`), and the
 * loader of exportRun.ts (`exportRun`, loaded on first use). The exports
 * themselves live in the Export tab (ExportTab.tsx); the toolbar's Export button opens it.
 */
import { useI18n } from '../../lib/ui/i18n';
import { MenuItem, MenuSeparator } from '../Plotter/ToolbarMenu';
import { IconX } from './InlIcons';
import type { InlSession } from './useInlSession';
import type { ExportMessage } from './useSessionFile';
import type { SessionView } from '../../lib/inl/export/session';
import tb from '../../styles/PlotterToolbar.module.css';
import s from '../../styles/InlShell.module.css';

export type RunModule = typeof import('./exportRun');
let runMod: Promise<RunModule> | null = null;
export function exportRun(): Promise<RunModule> {
  // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
  runMod ??= import('./exportRun') as Promise<RunModule>;
  return runMod;
}

/** The session file's input, so File ▾'s Open session can press it (one per page). */
let sessionInput: HTMLInputElement | null = null;

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** File ▾'s session items, after a separator. `view`: the Analyser's source, code, chart tab, switches and dock tab,
 *  kept in the session file. K12 (BL277): Copy settings link with each log's choices, as a second link item. */
export function SessionItems({ x, view, setMsg }: { x: InlSession; view: SessionView; setMsg(m: ExportMessage | null): void }) {
  const { t } = useI18n();
  const save = () =>
    void exportRun()
      .then((m) => setMsg({ kind: 'info', text: t('inl.exp.saved', { name: m.saveSession(x, view) }) }))
      .catch((e: unknown) => setMsg({ kind: 'error', text: t('inl.exp.failed', { why: why(e) }) }));
  const copyLink = (logs: boolean) =>
    void exportRun().then(async (m) => {
      const link = m.settingsLink(x, logs);
      if (!link) return setMsg({ kind: 'error', text: t('inl.exp.linkTooLong') });
      try {
        await navigator.clipboard.writeText(link);
        setMsg({ kind: 'info', text: t('inl.exp.linkCopied'), link });
      } catch {
        setMsg({ kind: 'info', text: t('inl.exp.linkShown', { link }), link });
      }
    });
  return (
    <>
      <MenuSeparator />
      <MenuItem onSelect={save} disabled={x.phase !== 'ready'} title={t('inl.exp.saveSessionTitle')} testId="inl-menu-session-save">{t('inl.exp.saveSession')}</MenuItem>
      <MenuItem onSelect={() => sessionInput?.click()} testId="inl-menu-session-open">{t('inl.exp.openSession')}</MenuItem>
      <MenuItem onSelect={() => copyLink(false)} title={t('inl.exp.copyLinkTitle')} testId="inl-menu-link">{t('inl.exp.copyLink')}</MenuItem>
      <MenuItem onSelect={() => copyLink(true)} disabled={x.phase !== 'ready'} title={t('inl.exp.copyLinkLogsTitle')} testId="inl-menu-link-logs">{t('inl.exp.copyLinkLogs')}</MenuItem>
    </>
  );
}

/** The session file's input and the message of the session, the link and the tab's files (`inl-export-msg`). */
export function SessionBits({ x, msg, setMsg, openSession }: { x: InlSession; msg: ExportMessage | null; setMsg(m: ExportMessage | null): void; openSession(file: File, others: File[]): void }) {
  const { t } = useI18n();
  return (
    <>
      <input
        ref={(el) => {
          sessionInput = el;
        }}
        type="file"
        multiple
        hidden
        accept=".json,application/json,*/*"
        data-testid="inl-session-input"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          const ses = files.find((f) => /\.json$/i.test(f.name));
          if (ses) openSession(ses, files.filter((f) => f !== ses));
          else if (files.length) x.openFiles(files);
        }}
      />
      {msg && (
        <span className={s.exportMsg} role={msg.kind === 'error' ? 'alert' : 'status'} data-testid="inl-export-msg" data-kind={msg.kind} data-link={msg.link ?? undefined} title={msg.text}>
          {msg.text}
          <button type="button" className={tb.btn} onClick={() => setMsg(null)} aria-label={t('inl.exp.close')} title={t('inl.exp.close')}>
            <IconX />
          </button>
        </span>
      )}
    </>
  );
}
