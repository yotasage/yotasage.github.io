import { useEffect, useRef, type DragEvent } from 'react';
import type { RecentInfo, RecentThumb } from '../../lib/plotter/storage/recent';
import styles from '../../styles/PlotterStart.module.css';
import ExamplesGallery, { type ExampleCardItem } from '../UI/ExamplesGallery';
import { IconPaste } from './PlotterIcons';
import type { RecentFiles } from './recentFiles';
import type { TFunc } from '../../lib/ui/i18n';

export interface StartScreenProps {
  t: TFunc;
  locale: string;
  recent: RecentFiles;
  examples: readonly ExampleCardItem[];
  /** Trace colours of the plot's theme (the thumbnails' lanes). */
  palette: readonly string[];
  /** The open workspace's name when there is one ("Continue where you left off"). */
  session: string | null;
  /** Asked for by the visitor (the focus moves to the heading), not shown by itself on an empty page. */
  asked: boolean;
  onContinue(): void;
  onFiles(files: FileList | File[]): void;
  onPaste(text: string): void;
  onRecent(id: string): void;
  onExample(id: string): void;
  toast(text: string): void;
}

const ACCEPT = '.csv,.tsv,.txt,.raw,.log,.vcd,.npy,.npz,.wav,.bxm,.bin,.fxm,.flt,.tiq,.siq,.siqh,.siqd,.r3f,.r3h,.r3a,.json,.s1p,.s2p,.s3p,.s4p,.s5p,.s6p,.s7p,.s8p,.s9p,.s10p,.s12p,.s16p,.s24p,.s32p,.ts';

function sizeText(b: number): string {
  if (b < 1000) return `${b} B`;
  if (b < 1e6) return `${(b / 1e3).toFixed(b < 1e4 ? 1 : 0)} kB`;
  if (b < 1e9) return `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
  return `${(b / 1e9).toFixed(1)} GB`;
}

/** The SVG path of one envelope lane: runs of columns from max down to min, in a 64 × 40 box. */
function lanePath(lane: Uint8Array, columns: number): string {
  const y = (q: number) => (38 - (q / 254) * 36).toFixed(1);
  let d = '';
  for (let c = 0; c < columns; ) {
    while (c < columns && lane[2 * c] > lane[2 * c + 1]) c++;
    const c0 = c;
    while (c < columns && lane[2 * c] <= lane[2 * c + 1]) c++;
    if (c === c0) continue;
    let top = '';
    let bottom = '';
    for (let i = c0; i < c; i++) top += `${top ? 'L' : 'M'}${(i * 64) / columns + 0.5} ${y(lane[2 * i + 1])}`;
    for (let i = c - 1; i >= c0; i--) bottom += `L${(i * 64) / columns + 0.5} ${y(lane[2 * i])}`;
    d += `${top}${bottom}Z`;
  }
  return d;
}

function Thumb({ thumb, palette }: { thumb: RecentThumb; palette: readonly string[] }) {
  return (
    <svg className={styles.thumb} viewBox="0 0 64 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {thumb.lanes.map((lane, i) => {
        const color = palette[i % Math.max(1, palette.length)];
        return <path key={i} d={lanePath(lane, thumb.columns)} fill={color} fillOpacity={0.25} stroke={color} strokeWidth={1.25} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />;
      })}
    </svg>
  );
}

function RecentItem({ e, t, locale, palette, onOpen, onRemove }: { e: RecentInfo; t: TFunc; locale: string; palette: readonly string[]; onOpen(): void; onRemove(): void }) {
  const when = new Date(e.at).toLocaleString(locale === 'nb' ? 'nb-NO' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <li className={styles.recentItem} data-testid="plotter-start-recent-item" data-id={e.id}>
      <button type="button" className={styles.recentOpen} onClick={onOpen} aria-label={t('plotter.start.openRecent', { name: e.name })} data-testid="plotter-start-recent-open">
        <Thumb thumb={e.thumb} palette={palette} />
        <span className={styles.recentText}>
          <span className={styles.recentName} title={e.name}>{e.name}</span>
          <span className={styles.recentMeta}>
            {sizeText(e.size)} · {e.format} · <time dateTime={new Date(e.at).toISOString()}>{when}</time>
          </span>
          <span className={styles.recentMeta}>{t('plotter.start.rows', { rows: e.rows.toLocaleString(), channels: e.channels })}</span>
        </span>
      </button>
      <button type="button" className={styles.recentRemove} onClick={onRemove} aria-label={t('plotter.start.remove', { name: e.name })} title={t('plotter.start.remove', { name: e.name })} data-testid="plotter-start-recent-remove">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
    </li>
  );
}

/**
 * The start screen (X1, ux.md §6, D22), in the canvas region of the shell: "Continue where you left off" over an open
 * workspace, the drop zone with Open and Paste, recent files from the data core's storage (thumbnail, name, size,
 * format, when; open, remove, clear all), the examples, the formats read and the note that files stay on the device.
 * Loaded on first use (lazy.tsx), so the first load carries none of it.
 */
export default function StartScreen(p: StartScreenProps) {
  const { t, recent } = p;
  const headRef = useRef<HTMLHeadingElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const refresh = recent.refresh;
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (p.asked) headRef.current?.focus();
  }, [p.asked]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files?.length) p.onFiles(e.dataTransfer.files);
  };
  const paste = async () => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // No clipboard access: the hint says to press Ctrl+V.
    }
    if (text.trim().split(/\r?\n/).length >= 2 && /\d/.test(text)) p.onPaste(text);
    else p.toast(t('plotter.start.pasteNone'));
  };
  const entries = recent.entries;

  return (
    <section className={styles.start} aria-labelledby="plotter-start-title" data-testid="plotter-start">
      <div className={styles.inner}>
        <h2 id="plotter-start-title" ref={headRef} tabIndex={-1} className={styles.srTitle}>{t('plotter.start.title')}</h2>
        {p.session !== null && (
          <button type="button" className={styles.continue} onClick={p.onContinue} data-testid="plotter-start-continue">
            <span className={styles.continueHead}>{t('plotter.start.continue')}</span>
            <span className={styles.continueNote}>{t('plotter.start.continueNote', { name: p.session })}</span>
          </button>
        )}
        <div className={styles.drop} onDragOver={(e) => e.preventDefault()} onDrop={onDrop} data-testid="plotter-start-drop">
          <p className={styles.dropHead}>{t('plotter.start.drop')}</p>
          <div className={styles.dropActions}>
            <button type="button" className={styles.primary} onClick={() => fileRef.current?.click()} data-testid="plotter-start-open">
              {t('plotter.start.open')}
            </button>
            <button type="button" className={styles.secondary} onClick={() => void paste()} data-testid="plotter-start-paste">
              <IconPaste size={14} />
              {t('plotter.start.paste')}
            </button>
          </div>
          <p className={styles.hint}>{t('plotter.start.pasteHint')}</p>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPT}
            className={styles.file}
            tabIndex={-1}
            aria-hidden="true"
            data-testid="plotter-start-file"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              if (files.length) p.onFiles(files);
            }}
          />
        </div>

        <div className={styles.section} data-testid="plotter-start-recent">
          <div className={styles.sectionHead}>
            <h3 className={styles.sectionTitle}>{t('plotter.start.recent')}</h3>
            {entries && entries.length > 0 && (
              <button type="button" className={styles.clear} onClick={() => void recent.remove(null)} title={t('plotter.start.clearTitle')} data-testid="plotter-start-clear">
                {t('plotter.start.clear')}
              </button>
            )}
          </div>
          {entries === null ? (
            <p className={styles.quiet}>{t('plotter.start.loading')}</p>
          ) : entries.length === 0 ? (
            <p className={styles.quiet} data-testid="plotter-start-recent-none">{recent.storage ? t('plotter.start.recentNone') : t('plotter.start.recentNoStorage')}</p>
          ) : (
            <ul className={styles.recentList}>
              {entries.map((e) => (
                <RecentItem key={e.id} e={e} t={t} locale={p.locale} palette={p.palette} onOpen={() => p.onRecent(e.id)} onRemove={() => void recent.remove(e.id)} />
              ))}
            </ul>
          )}
        </div>

        <div className={styles.examples} data-testid="plotter-start-examples">
          <ExamplesGallery title={t('plotter.start.examples')} subtitle={t('plotter.start.examplesLead')} items={p.examples} defaultActionLabel={t('plotter.ws.workbench')} onSelect={p.onExample} />
        </div>

        <p className={styles.quiet}>{t('plotter.start.formats')}</p>
        <p className={styles.privacy} data-testid="plotter-start-privacy">{t('plotter.start.privacy')}</p>
      </div>
    </section>
  );
}
