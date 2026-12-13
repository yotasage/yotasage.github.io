import { useState, type MouseEvent, type ReactNode } from 'react';
import { KEY_GROUPS, KEY_TABLE, keyName } from '../../lib/serial/page/keyMap';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/serialGuide';
// the Keys section lists the key map's own table with its words (D490)
import '../../lib/ui/i18nRegister/serialKeys';
import { FlowFigure, LatestFigure, RegexFigure, StepsFigure, UsesFigure } from './GuideFigures';
import sv from '../../styles/Serial.module.css';
import g from '../../styles/SerialGuide.module.css';

/**
 * U4b (R18, R20; D480–D490): the title bar's Guide tab, a view over the Monitor (SerialShell's `view` slot, U1a), a part
 * loaded on first use (lazy.tsx `SerialViewPanel`) with its words in serialGuide.ts and serialGuideNb.ts. A readable
 * page: a contents list (a column beside the text; at phone width a fold, D483) that jumps to each section without
 * touching the address (the hash holds settings links, S5d3), the sections in R18's order, a CSS sketch, the chapter's figures (V6a) and the
 * table that tells the ways of pausing apart. The panel's id and labelling match PillTabs' `serial-ws` prefix.
 *
 * The words carry a small markup, read by `rich`: `{{test-id|Name}}` is a control of the page named as it is labelled
 * there (bold, with `data-control`, so the harness checks that each one exists; D484), `**bold**` and `` `code` ``.
 */

type Sec = readonly [id: string, blocks: readonly string[]];

/**
 * The sections and their blocks, each a key under `serialGuide.<section>.`: a paragraph by its key, `ul:a,b` and
 * `ol:a,b` lists of keys, `h:a` a heading inside the section (id `serial-guide-<section>-<a>`), `fig:shell` the
 * sketch of the page, `fig:flow`, `fig:steps`, `fig:uses`, `fig:latest` and `fig:regex` the chapter's figures F1–F5
 * (V6a, GuideFigures.tsx), `table` the pausing table, `keys` the key table.
 */
const GUIDE: readonly Sec[] = [
  ['first', ['p1', 'fig:shell', 'ol:s1,s2,s3,s4', 'p2']],
  ['ports', ['connect', 'settings', 'reconnect', 'sim', 'profiles', 'bootsel']],
  // V6a (R28, D630): the chapter that replaced "Tiles and their loggers" and the logging section's captures paragraph
  ['captures', [
    'p1', 'fig:flow',
    'h:list', 'list', 'noport', 'h:steps', 'steps', 'fig:steps', 'ul:lines,narrow,read,mods', 'case', 'many',
    'h:build', 'ul:fromValue,fromNothing,fromExample,fromStrip', 'where', 'sample', 'regex', 'fig:regex',
    'h:tiles', 'tile', 'ul:hover,name,own,rate', 'meter',
    'h:logs', 'logger', 'ul:csv,names,text,raw', 'fig:uses', 'when', 'fig:latest',
    'h:used', 'used', 'rename', 'delete',
  ]],
  ['logging', ['p1', 'ul:value,record,new', 'editor', 'port', 'files', 'logs', 'select', 'awake']],
  ['reading', ['p1', 'ul:find,filter,colours,marks,wrap,time,freeze,select,macros']],
  ['sessions', ['save', 'link', 'terminal']],
  ['keys', ['p1', 'keys']],
  ['signals', ['p1', 'table', 'ul:freeze,stop,pause,close,dtr,rts,home']],
];

/** The pausing table's rows and, per row, the columns port open, lines kept, logged, the device notices: y, n or m (may). */
const SIGNALS: readonly (readonly [string, string])[] = [
  ['freeze', 'yyyn'],
  ['stop', 'yynn'],
  ['pause', 'ynnn'],
  ['close', 'nnnm'],
  ['dtr', 'yyym'],
  ['rts', 'yyym'],
];
const SIG_COLS = ['open', 'kept', 'logged', 'device'] as const;
const CELL = { y: 'yes', n: 'no', m: 'may' } as const;

const RICH = /\{\{([a-z0-9-]+)\|([^}]+)\}\}|\*\*([^*]+)\*\*|`([^`]+)`/g;

/** The words' markup as React nodes (see the file's comment). */
function rich(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(RICH)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    if (m[1]) out.push(<b key={i++} className={g.ctrl} data-control={m[1]}>{m[2]}</b>);
    else if (m[3]) out.push(<b key={i++}>{m[3]}</b>);
    else out.push(<code key={i++} className={g.code}>{m[4]}</code>);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const headId = (id: string) => `serial-guide-${id}-h`;
type Words = (k: string, vars?: Record<string, string | number>) => string;

function ShellSketch({ w }: { w: Words }) {
  return (
    <figure className={g.fig}>
      <div className={g.shell} role="img" aria-label={w('fig.shellAlt')} data-testid="serial-guide-fig-shell">
        <span className={g.sTitle}>{w('fig.title')}</span>
        <span className={g.sTool}>{w('fig.toolbar')}</span>
        <span className={g.sLeft}>{w('fig.left')}</span>
        <span className={g.sStrip}>{w('fig.strip')}</span>
        <span className={g.sTerm}>{w('fig.term')}</span>
        <span className={g.sSend}>{w('fig.send')}</span>
        <span className={g.sRight}>{w('fig.right')}</span>
      </div>
      <figcaption className={g.caption}>{w('fig.shellCaption')}</figcaption>
    </figure>
  );
}

function SignalsTable({ w }: { w: Words }) {
  return (
    <div className={g.tableWrap}>
      <table className={g.table} data-testid="serial-guide-signals">
        <caption className={g.caption}>{w('sig.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{w('sig.what')}</th>
            {SIG_COLS.map((c) => <th key={c} scope="col">{w(`sig.col.${c}`)}</th>)}
          </tr>
        </thead>
        <tbody>
          {SIGNALS.map(([row, cells]) => (
            <tr key={row} data-row={row}>
              <th scope="row">
                {w(`sig.${row}`)}
                <small>{w(`sig.${row}.where`)}</small>
              </th>
              {SIG_COLS.map((c, k) => {
                const v = cells[k] as keyof typeof CELL;
                return <td key={c} data-v={v}>{w(`sig.${CELL[v]}`)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KeyTable({ t, w, onKeys }: { t: TFunc; w: Words; onKeys?: () => void }) {
  const tr = (k: string) => t(k as Parameters<TFunc>[0]);
  return (
    <>
      <div className={g.keys} data-testid="serial-guide-keys">
        {KEY_GROUPS.map(([group, title]) => (
          <section key={group} className={g.keyGroup}>
            <h4 className={g.keyHead}>{tr(title)}</h4>
            <dl className={g.keyList}>
              {KEY_TABLE.filter((e) => e.group === group).map((e) => (
                <div key={e.id} className={g.keyRow}>
                  <dt>{tr(e.label)}</dt>
                  <dd>{e.keys.map((k) => <kbd key={k} className={g.kbd}>{keyName(k, tr)}</kbd>)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      {onKeys && (
        <p>
          <button type="button" className={g.btn} onClick={onKeys} data-testid="serial-guide-keymap">{w('keys.open')}</button>
        </p>
      )}
    </>
  );
}

export default function SerialViewPanel({ t, view, onKeys }: { t: TFunc; view: 'guide'; onKeys?: () => void }) {
  const [tocOpen, setTocOpen] = useState(false);
  const w: Words = (k, vars) => t(`serialGuide.${k}` as Parameters<TFunc>[0], vars);
  // a jump moves the view, not the address: the hash is the settings link's (S5d3)
  const go = (id: string) => (e: MouseEvent) => {
    e.preventDefault();
    const h = document.getElementById(headId(id));
    if (!h) return;
    setTocOpen(false);
    // only the view scrolls (scrollIntoView would scroll the document too, taking the title bar away on a phone)
    const v = h.closest<HTMLElement>('[role=tabpanel]');
    if (v) v.scrollTop += h.getBoundingClientRect().top - v.getBoundingClientRect().top - 12;
    h.focus({ preventScroll: true });
  };
  const block = (sec: string, b: string): ReactNode => {
    if (b === 'fig:shell') return <ShellSketch key={b} w={w} />;
    if (b === 'fig:flow') return <FlowFigure key={b} w={w} />;
    if (b === 'fig:steps') return <StepsFigure key={b} t={t} w={w} />;
    if (b === 'fig:uses') return <UsesFigure key={b} w={w} />;
    if (b === 'fig:latest') return <LatestFigure key={b} w={w} />;
    if (b === 'fig:regex') return <RegexFigure key={b} t={t} w={w} />;
    if (b.startsWith('h:')) return <h4 key={b} id={`serial-guide-${sec}-${b.slice(2)}`} className={g.h4} tabIndex={-1}>{w(`${sec}.${b.slice(2)}H`)}</h4>;
    if (b === 'table') return <SignalsTable key={b} w={w} />;
    if (b === 'keys') return <KeyTable key={b} t={t} w={w} onKeys={onKeys} />;
    if (b.startsWith('ul:') || b.startsWith('ol:')) {
      const items = b.slice(3).split(',').map((k) => <li key={k}>{rich(w(`${sec}.${k}`))}</li>);
      return b.startsWith('ol:') ? <ol key={b} className={g.list}>{items}</ol> : <ul key={b} className={g.list}>{items}</ul>;
    }
    return <p key={b}>{rich(w(`${sec}.${b}`))}</p>;
  };
  return (
    <section id={`serial-ws-panel-${view}`} className={sv.wsView} role="tabpanel" aria-labelledby={`serial-ws-tab-${view}`} tabIndex={-1} data-testid={`serial-view-${view}`}>
      <div className={g.page}>
        <nav className={g.toc} aria-label={w('contents')} data-testid="serial-guide-toc" data-open={tocOpen ? '' : undefined}>
          <button type="button" className={g.tocBtn} aria-expanded={tocOpen} aria-controls="serial-guide-toc-list" onClick={() => setTocOpen(!tocOpen)} data-testid="serial-guide-toc-btn">
            <span className={g.caret} aria-hidden="true">›</span>
            {w('contents')}
          </button>
          <p className={g.tocHead} aria-hidden="true">{w('contents')}</p>
          <ol id="serial-guide-toc-list" className={g.tocList}>
            {GUIDE.map(([id]) => (
              <li key={id}>
                <a href={`#${headId(id)}`} onClick={go(id)} data-testid="serial-guide-toc-link" data-target={id}>{w(`${id}.h`)}</a>
              </li>
            ))}
          </ol>
        </nav>
        <article className={g.text}>
          <h2 className={g.title}>{t('serial.ws.guide')}</h2>
          <p className={g.lead}>{w('lead')}</p>
          {GUIDE.map(([id, blocks]) => (
            <section key={id} className={g.sec} aria-labelledby={headId(id)} data-testid="serial-guide-section" data-section={id}>
              <h3 id={headId(id)} className={g.h} tabIndex={-1}>{w(`${id}.h`)}</h3>
              {blocks.map((b) => block(id, b))}
            </section>
          ))}
        </article>
      </div>
    </section>
  );
}
