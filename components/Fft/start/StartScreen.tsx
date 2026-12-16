// X1b-1a (ux.md §6, D21, D22; the plotter's start screen as prior art, notes-X1-research.md §1): the FFT tool's start
// screen, over the stage. On a first visit (no session) the page shows it instead of analysing an example; the title
// bar's Start button shows it over the work, and Continue or Escape goes back with nothing lost. In ux.md §6's order:
// Continue (only over the work), the drop zone with Open and Paste data, the recent files (X1b-1b, ./RecentFiles), the
// examples as cards with their spectra's thumbnails (lib/fft/data/exampleThumbs.ts, no generator needed), the formats
// in one line and the note that files stay on the device. X2c-2: a settings link waiting for its file has its card
// above Open (./LinkCard). Loaded on first use (../lazy.tsx `StartScreen`), with its
// own words (lib/ui/i18nRegister/fftStart.ts) and styles (styles/FftStart.module.css): never a first-load CSS module.
import { useEffect, useRef, useState, type DragEvent } from 'react';
import '../../../lib/ui/i18nRegister/fftStart';
import { useI18n } from '../../../lib/ui/i18n';
import type { TranslationKey } from '../../../lib/ui/translations';
import { BUILTIN_PRESETS, type BuiltinPresetId } from '../../../lib/fft/data/presets';
import { OPEN_ACCEPT } from '../../../lib/fft/data/accept';
import { exampleThumb } from '../../../lib/fft/data/exampleThumbs';
import { thumbPath } from '../../../lib/fft/recentThumb';
import styles from '../../../styles/FftStart.module.css';
import RecentFiles, { type StartRecent } from './RecentFiles';
import LinkCard, { type StartLink } from './LinkCard';

export interface StartScreenProps {
  /** The work's name when the screen shows over it (Continue is offered), else null (an empty page). */
  session: string | null;
  onContinue: () => void;
  /** Files dropped on the screen or picked with Open (read through the page's opener: its wait, Cancel and fixes). */
  onFiles: (files: File[]) => void;
  /** Opens the paste text box of Data & Setup (when the clipboard cannot be read or holds no data). */
  onPaste: () => void;
  /** X1b-2: data-like text read from the clipboard, opened through the page's opener. */
  onText: (text: string) => void;
  onExample: (id: BuiltinPresetId) => void;
  /** X1b-1b: the page's storage and reader for the recent files (notes-X1a.md §4), between the drop zone and the examples. */
  recent?: StartRecent;
  /** X2c-2: a settings link waiting for its file (its card above Open), else null. */
  link?: StartLink | null;
  /** X2c-2: the card's × (useFftSession's `forgetLink`). */
  onForgetLink?: () => void;
}

/** The thumbnail's box (SVG user units; drawn at the card's size). */
const W = 120;
const H = 48;
/** The formats in one line: the opener's accept list, spaced. */
const FORMATS = OPEN_ACCEPT.split(',').join(' ');

function Thumb({ id }: { id: BuiltinPresetId }) {
  const line = thumbPath(exampleThumb(id), W, H);
  return (
    <svg className={styles.thumb} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className={styles.thumbFill} d={`${line}L${W} ${H}L0 ${H}Z`} />
      <path className={styles.thumbLine} d={line} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function StartScreen(p: StartScreenProps) {
  const { t, locale } = useI18n();
  const headRef = useRef<HTMLHeadingElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const openRef = useRef<HTMLButtonElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const over = p.session !== null;
  const { onContinue } = p;

  // Over the work: the heading takes the focus (the Start button's press moved it here), Escape goes back.
  useEffect(() => {
    if (!over) return;
    headRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      onContinue();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [over, onContinue]);

  // X1b-2: Paste data reads the clipboard first (the plotter's); denied, missing or no data: today's text box, with no
  // browser error shown.
  const paste = async () => {
    let text = '';
    try {
      text = (await navigator.clipboard?.readText?.()) ?? '';
    } catch {
      // Not allowed: the text box (where Ctrl+V works).
    }
    if (/\d/.test(text) && text.trim().split(/\r?\n/).length >= 2) p.onText(text);
    else p.onPaste();
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    if (files.length) p.onFiles(files);
  };

  return (
    <section className={styles.start} aria-labelledby="fft-start-title" data-testid="fft-start" data-over={over ? '' : undefined}>
      <div className={styles.inner}>
        <h2 id="fft-start-title" ref={headRef} tabIndex={-1} className={styles.title}>{t('fft.start.title')}</h2>
        {over && (
          <button type="button" className={styles.continue} onClick={p.onContinue} data-testid="fft-start-continue">
            <span className={styles.continueHead}>{t('fft.start.continue')}</span>
            <span className={styles.continueNote}>{t('fft.start.continueNote', { name: p.session ?? '' })}</span>
          </button>
        )}
        {p.link && (
          <LinkCard
            link={p.link}
            recent={p.recent}
            t={t}
            onPick={() => fileRef.current?.click()}
            onForget={() => {
              p.onForgetLink?.();
              openRef.current?.focus();
            }}
          />
        )}
        <div
          className={styles.drop}
          data-dragging={dragging ? '' : undefined}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          data-testid="fft-start-drop"
        >
          <p className={styles.dropHead}>{dragging ? t('fft.start.dropping') : t('fft.start.drop')}</p>
          <div className={styles.dropActions}>
            <button ref={openRef} type="button" className={styles.primary} onClick={() => fileRef.current?.click()} data-testid="fft-start-open">
              {t('fft.start.open')}
            </button>
            <button type="button" className={styles.secondary} onClick={() => void paste()} data-testid="fft-start-paste">
              {t('fft.start.paste')}
            </button>
          </div>
          <p className={styles.quiet}>{t('fft.start.pasteHint')}</p>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={OPEN_ACCEPT}
            className={styles.file}
            tabIndex={-1}
            aria-hidden="true"
            data-testid="fft-start-file"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              if (files.length) p.onFiles(files);
            }}
          />
        </div>

        {p.recent && <RecentFiles recent={p.recent} t={t} locale={locale} />}

        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>{t('fft.start.examples')}</h3>
          <p className={styles.quiet}>{t('fft.start.examplesLead')}</p>
          <ul className={styles.cards} data-testid="fft-start-examples">
            {BUILTIN_PRESETS.map((e) => (
              <li key={e.id}>
                <button type="button" className={styles.card} onClick={() => p.onExample(e.id)} data-testid={`fft-start-example-${e.id}`}>
                  <Thumb id={e.id} />
                  <span className={styles.cardName}>{t(`fft.preset.${e.id}` as TranslationKey)}</span>
                  <span className={styles.cardTip}>{t(`fft.preset.${e.id}.tip` as TranslationKey)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <p className={styles.quiet} data-testid="fft-start-formats">{t('fft.start.formats', { list: FORMATS })}</p>
        <p className={styles.privacy} data-testid="fft-start-privacy">{t('fft.start.privacy')}</p>
      </div>
    </section>
  );
}
