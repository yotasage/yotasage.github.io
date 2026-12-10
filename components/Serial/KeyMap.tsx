// The serial monitor's key map (S6d2, ux.md "Keys", D320): the plotter's shortcut sheet (ShortcutsModal.tsx) with the
// serial keys of lib/serial/page/keyMap.ts, by group. Opened by `?` outside a text field and by the title bar's Keys
// button (useKeyMap.ts); Escape, ×, or a click outside close it and the focus goes back where it was
// (the plotter's useDialogFocus). Loaded on first use (lazy.tsx).
import { useEffect, useRef } from 'react';
import { KEY_GROUPS, KEY_TABLE, keyName } from '../../lib/serial/page/keyMap';
import type { TFunc } from '../../lib/ui/i18n';
// the map's words come with its part (B-JS): English at once, Norwegian when it is chosen
import '../../lib/ui/i18nRegister/serialKeys';
import css from '../../styles/SerialKeys.module.css';
import { useDialogFocus } from '../Plotter/useDialogFocus';

export default function KeyMap({ t, onClose }: { t: TFunc; onClose: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useDialogFocus(true, ref, onClose);
  // While the map is open the page's own keys (F-keys' macros, Ctrl+F, Ctrl+B, undo) wait: only Tab, Escape and `?`
  // (useKeyMap.ts closes on it) reach the page's listeners
  useEffect(() => {
    const hold = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' && e.key !== 'Escape' && e.key !== '?') e.stopPropagation();
    };
    window.addEventListener('keydown', hold, true);
    return () => window.removeEventListener('keydown', hold, true);
  }, []);
  const tr = (k: string) => t(k as Parameters<TFunc>[0]);
  return (
    <div className={css.backdrop} role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="serial-keys-title" aria-describedby="serial-keys-sub" tabIndex={-1} className={css.dialog} data-testid="serial-keys">
        <div className={css.head}>
          <div>
            <h2 id="serial-keys-title" className={css.title}>{t('serialKeys.title')}</h2>
            <p id="serial-keys-sub" className={css.subtitle}>{t('serialKeys.subtitle')}</p>
          </div>
          <button type="button" className={css.x} onClick={onClose} aria-label={t('serialKeys.close')} title={t('serialKeys.close')} data-autofocus data-testid="serial-keys-close">×</button>
        </div>
        <div className={css.body} tabIndex={0} role="region" aria-labelledby="serial-keys-title">
          {KEY_GROUPS.map(([group, title]) => (
            <section key={group} className={css.group} data-testid={`serial-keys-${group}`}>
              <h3 className={css.groupTitle}>{tr(title)}</h3>
              <dl className={css.list}>
                {KEY_TABLE.filter((e) => e.group === group).map((e) => (
                  <div key={e.id} className={css.row} data-key-id={e.id}>
                    <dt className={css.desc}>{tr(e.label)}</dt>
                    <dd className={css.keys}>
                      {e.keys.map((k) => <kbd key={k} className={css.kbd}>{keyName(k, tr)}</kbd>)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
