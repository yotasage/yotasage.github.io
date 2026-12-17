import React, { useCallback, useEffect, useRef, useState } from 'react';
import { connectWaits, countdown, nextTick, retrying, secondsLeft } from '../../lib/bench/view/linkSlot';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView } from '../../lib/bench/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';

/**
 * C7f (BL547): Connect on a card or a front, for an instrument that is disconnected, lost or not answering. A press
 * asks the worker to try its port now (its try count set back, PROTOCOL 9); a second press before the first is
 * answered, or while the worker is trying its port by itself, does nothing (`waits`: the button is disabled and
 * `NextTry` says "Trying to connect…").
 */
export function useConnect(client: BenchClient, run: (action: () => Promise<unknown>) => void, inst: InstrumentView, busy: readonly BusyView[]): { waits: boolean; press: () => void } {
  const [pending, setPending] = useState(false);
  const going = useRef(false);
  const key = inst.key;
  const press = useCallback(() => {
    if (going.current) return;
    going.current = true;
    setPending(true);
    run(() =>
      client.connect(key).finally(() => {
        going.current = false;
        setPending(false);
      }),
    );
  }, [client, run, key]);
  const scanning = busy.some((b) => b.what === 'connecting');
  return { waits: connectWaits(inst.status, inst.nextTry, pending, scanning), press };
}

/**
 * Under a lost or not-answering instrument's actions (on a front, on its display's plate): the next automatic try as a
 * countdown ("Next try 00:20"), or "Trying to connect…" while its port is tried. Not a live region: a screen reader
 * would read it every second; the status paragraph beside it says the state. Nothing for other states.
 */
export function NextTry({ inst, waits, t, className }: { inst: InstrumentView; waits: boolean; t: TFunc; className?: string }) {
  const at = inst.nextTry;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null || waits) return undefined;
    let timer = 0;
    const tick = (): void => {
      const t0 = Date.now();
      setNow(t0);
      if (t0 < at) timer = window.setTimeout(tick, nextTick(at, t0));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [at, waits]);
  if (!waits && (at === null || !retrying(inst.status))) return null;
  return (
    <span className={className} data-testid="bench-next-try" data-trying={waits ? '' : undefined}>
      {waits ? t('bench.link.trying') : t('bench.link.nextTry', { time: countdown(secondsLeft(at as number, now)) })}
    </span>
  );
}
