import React, { useEffect, useId, useState } from 'react';
import { whyOf } from '../../lib/bench/view/console';
import type { BenchClient } from '../../lib/bench/worker/client';
import { cleanNickname, nicknameRefusal } from '../../lib/bench/worker/names';
import { errorText, type InstrumentView } from '../../lib/bench/worker/protocol';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import tools from '../../styles/BenchTools.module.css';
import HelpNote from './frame/HelpNote';

type Named = Pick<InstrumentView, 'model' | 'serial' | 'nickname'>;

/** An instrument's name for labels: "Left meter (HMC8012 123456)", or "HMC8012 123456" without a nickname (D65). */
export function instName(inst: Named): string {
  return inst.nickname !== '' ? `${inst.nickname} (${inst.model} ${inst.serial})` : `${inst.model} ${inst.serial}`;
}

/** Simulated instruments are not remembered by the worker (their names last for its life), so the page keeps their
 * names for the visit in `sessionStorage` (a reload of the tab keeps them, a new tab does not) and gives them to the
 * worker again when the simulated bench comes back (`BenchTool`). Real instruments' names are the worker's, in
 * `instruments.json`. */
const SIM_NAMES = 'bench.simNames';
let simCache: Record<string, string> | null = null;

export function simNames(): Readonly<Record<string, string>> {
  if (simCache !== null) return simCache;
  simCache = {};
  try {
    const o: unknown = JSON.parse(window.sessionStorage.getItem(SIM_NAMES) ?? '{}');
    if (o !== null && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v !== '') simCache[k] = v;
  } catch {
    // No storage, or not ours: no names kept.
  }
  return simCache;
}

function keepSimName(key: string, name: string): void {
  const next = { ...simNames() };
  if (name === '') delete next[key];
  else next[key] = name;
  simCache = next;
  try {
    window.sessionStorage.setItem(SIM_NAMES, JSON.stringify(next));
  } catch {
    // Kept until the page goes.
  }
}

/** A worker's or the gate's English reason in the visitor's words. */
export function whyText(text: string, t: TFunc): string {
  const w = whyOf(text);
  return t(w.key, w.vars);
}

/** What follows the model where a card or a front names its instrument (K3, D65): the nickname (if any), the serial
 * number and the simulated badge. */
export function Ident({ inst, className }: { inst: InstrumentView; className: string }) {
  const { t } = useI18n();
  return (
    <>
      {inst.nickname !== '' && <span className={tools.nick} data-testid="bench-nick" title={inst.nickname}>{inst.nickname}</span>}
      <span className={className}>{t('bench.panel.serial')} <b>{inst.serial}</b></span>
      {inst.simulated && <span className={bench.simBadge}>{t('bench.sim.badge')}</span>}
    </>
  );
}

/** The nickname field on a card's back and in the bench view's details (K3, D65). Checked here as the worker checks
 * it (`nicknameRefusal`), so a refused name is never posted; the worker's own refusal is shown in words too. */
export function NicknameField({ inst, client }: { inst: InstrumentView; client: BenchClient }) {
  const { t } = useI18n();
  const id = useId();
  const [value, setValue] = useState(inst.nickname);
  const [dirty, setDirty] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!dirty) setValue(inst.nickname);
  }, [inst.nickname, dirty]);
  const save = (e: React.FormEvent): void => {
    e.preventDefault();
    const name = cleanNickname(value);
    const why = nicknameRefusal(name);
    if (why !== null) {
      setSaid({ ok: false, text: whyText(why, t) });
      return;
    }
    setSaid(null);
    client.nickname(inst.key, name).then(
      () => {
        if (inst.simulated) keepSimName(inst.key, name);
        setDirty(false);
        setValue(name);
        setSaid({ ok: true, text: t(name === '' ? 'bench.nick.removed' : 'bench.nick.saved') });
      },
      (err: unknown) => setSaid({ ok: false, text: whyText(errorText(err), t) }),
    );
  };
  return (
    <form className={tools.block} data-testid="bench-nickname" onSubmit={save}>
      <label className={tools.label} htmlFor={id}>{t('bench.nick.label')}</label>
      <HelpNote id={`${id}-help`} about={t('bench.nick.label')}>
        {t('bench.nick.help')}
        {inst.simulated && ` ${t('bench.nick.visit')}`}
      </HelpNote>
      <div className={tools.row}>
        <input
          id={id}
          className={tools.field}
          data-act="nick-field"
          value={value}
          placeholder={t('bench.nick.placeholder')}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-describedby={`${id}-help`}
          onChange={(e) => {
            setValue(e.target.value);
            setDirty(true);
            setSaid(null);
          }}
        />
        <button type="submit" className={bench.btnSmall} data-act="nick-save" disabled={!dirty}>{t('bench.nick.save')}</button>
      </div>
      {said !== null && <p className={said.ok ? tools.ok : tools.refused} role={said.ok ? 'status' : 'alert'} data-said={said.ok ? 'ok' : 'refused'}>{said.text}</p>}
    </form>
  );
}
