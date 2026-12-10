import type { SerialView } from '../../lib/serial/page/layoutExtras';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialViews';
import sv from '../../styles/Serial.module.css';

/**
 * U1a (R17, D346, D355): the title bar's Logs and Guide tabs, each a view over the Monitor (SerialShell's `view` slot),
 * a part loaded on first use (lazy.tsx `SerialViewPanel`, with its words in serialViews.ts). For now each says in one
 * line that it comes in a later step: U3 fills Logs (the saved logs' browser and tabbed reader), U4 the Guide. The
 * panel's id and labelling match PillTabs' `serial-ws` prefix.
 */
export default function SerialViewPanel({ t, view }: { t: TFunc; view: Exclude<SerialView, 'monitor'> }) {
  return (
    <section id={`serial-ws-panel-${view}`} className={sv.wsView} role="tabpanel" aria-labelledby={`serial-ws-tab-${view}`} tabIndex={-1} data-testid={`serial-view-${view}`}>
      <h2 className={sv.wsHead}>{t(`serial.ws.${view}`)}</h2>
      <p className={sv.wsNote}>{t(`serialViews.${view}Soon`)}</p>
    </section>
  );
}
