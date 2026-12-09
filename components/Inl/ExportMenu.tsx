/**
 * L9a: the toolbar's Export menu (milestones.md L9a): the button, the message beside it (outcomes and refusals) and
 * the session file's input. P6c-1 (D56, B-JS): the items (the tables, the figures, the report, the script, the
 * session and the settings link; ExportItems.tsx) are the part `exportMenu`, loaded when the menu first opens (its
 * wait in the menu, as Traces ▾'s rows) and with the other parts on idle. The work is in exportRun.ts, loaded on first
 * use (`exportRun`, also for the charts' FigureButton).
 */
import { useRef, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu from '../Plotter/ToolbarMenu';
import { IconDownload, IconX } from './InlIcons';
import { PartLoading, usePart } from './lazyPart';
import { EXPORT_MENU } from './exportMenuPart';
import type * as ExportItemsModule from './ExportItems';
import type { ResultSource } from './resultSources';
import type { AdcShown } from './adcView';
import type { InlSession } from './useInlSession';
import type { ExportMessage } from './useSessionFile';
import tb from '../../styles/PlotterToolbar.module.css';
import s from '../../styles/InlShell.module.css';

export type RunModule = typeof import('./exportRun');
let runMod: Promise<RunModule> | null = null;
export function exportRun(): Promise<RunModule> {
  // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
  runMod ??= import('./exportRun') as Promise<RunModule>;
  return runMod;
}

export interface ExportMenuProps {
  x: InlSession;
  /** L11c: the ADC log shown (its tables) and every ADC log (the report). */
  adc: AdcShown | null;
  adcAll: readonly AdcShown[];
  sources: readonly ResultSource[];
  source: ResultSource | null;
  view: { source: string | null; pick: number | null };
  msg: ExportMessage | null;
  setMsg(m: ExportMessage | null): void;
  openSession(file: File, others: File[]): void;
  phone: boolean;
}

/**
 * The items once the part is there, its wait in their place before (rendered only while the menu is open); `late`
 * when they arrive after the menu opened. P6c-2: also the charts' FigureButton's items (`FigureItems`).
 */
export function MenuPart({ render }: { render(m: typeof ExportItemsModule, late: boolean): ReactNode }) {
  const late = useRef(!EXPORT_MENU.mod);
  const p = usePart(EXPORT_MENU);
  return p.mod ? render(p.mod, late.current) : <PartLoading name="exportMenu" failed={p.failed} />;
}

export default function ExportMenu({ x, sources, source, adc, adcAll, view, msg, setMsg, openSession, phone }: ExportMenuProps) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <ToolbarMenu label={t('inl.exp.menu')} icon={<IconDownload />} text={phone ? undefined : t('inl.exp.menu')} testId="inl-export-menu">
        <MenuPart render={(m, late) => <m.ExportItems x={x} sources={sources} source={source} adc={adc} adcAll={adcAll} view={view} setMsg={setMsg} pickSession={() => input.current?.click()} late={late} />} />
      </ToolbarMenu>
      <input
        ref={input}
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
