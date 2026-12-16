// U1c-2a: the Signal section: which columns make the signal (single-ended, A − B or (A + B)/2, the time column), its
// unit, gain and offset, then what the converter is (input gain, full scale, bits, interleaved channels).
import { useI18n } from '../../../lib/ui/i18n';
import type { ParsedDataset, SignalDef, SignalKind, SignalUnit } from '../../../lib/fft/types';
import { selectSetup, selectSignal } from '../../../lib/fft/state/store';
import PlSelect, { type PlOption } from '../../Plotter/PlSelect';
import { useFft, useStore } from '../fftStore';
import NumField, { by1, shown } from './NumField';
import { Hint, Row, SetupSection, useSetupPatch } from './Section';

export default function SignalSection({ dataset }: { dataset: ParsedDataset | undefined }) {
  const { t } = useI18n();
  const store = useStore();
  const signal = useFft(selectSignal);
  const setup = useFft(selectSetup);
  const { patch } = useSetupPatch();
  const change = (next: Partial<SignalDef>) => store.dispatch({ type: 'signal', patch: next });

  const cols = dataset ? dataset.columns.filter((c) => c.kind !== 'text') : [];
  const colOptions: PlOption<number>[] = cols.map((c) => [c.index, c.name] as const);
  const kinds: PlOption<SignalKind>[] = [['single', t('fft.data.modeSingle')]];
  if (cols.length >= 2) kinds.push(['diff', t('fft.data.modeDiff')], ['cm', t('fft.data.modeCm')]);

  const changeKind = (kind: SignalKind) => {
    let colB = signal.colB;
    if (kind !== 'single' && colB === null && cols.length >= 2) {
      const other = cols.find((c) => c.index !== signal.colA && c.index !== signal.timeCol);
      colB = other ? other.index : cols[cols.length - 1].index;
    }
    change({ kind, colB });
  };

  return (
    <SetupSection id="signal">
      {dataset && (
        <>
          <Row label={t('fft.data.signalMode')}>
            <PlSelect<SignalKind> value={signal.kind} ariaLabel={t('fft.data.signalMode')} testId="fft-sig-mode" options={kinds} onChange={changeKind} />
          </Row>
          {dataset.defaultKind === 'diff' && signal.kind === 'diff' && <Hint>{t('fft.data.autoPaired')}</Hint>}
          <Row label={t('fft.data.timeCol')}>
            <PlSelect<string>
              value={signal.timeCol === null ? '' : String(signal.timeCol)}
              ariaLabel={t('fft.data.timeCol')}
              testId="fft-time-col"
              options={[['', t('fft.data.noTimeCol')], ...cols.map((c) => [String(c.index), c.name] as const)]}
              onChange={(v) => change({ timeCol: v === '' ? null : Number(v) })}
            />
          </Row>
          <Row label={t('fft.data.colA')}>
            <PlSelect<number> value={signal.colA} ariaLabel={t('fft.data.colA')} testId="fft-col-a" options={colOptions} onChange={(v) => change({ colA: v })} />
          </Row>
          {signal.kind !== 'single' ? (
            <Row label={t('fft.data.colB')}>
              <PlSelect<number> value={signal.colB ?? -1} ariaLabel={t('fft.data.colB')} testId="fft-col-b" options={colOptions} onChange={(v) => change({ colB: v })} />
            </Row>
          ) : (
            <Row label={t('fft.data.unit')}>
              <PlSelect<SignalUnit>
                value={signal.unit}
                ariaLabel={t('fft.data.unit')}
                testId="fft-unit"
                options={[
                  ['V', 'V'],
                  ['A', 'A'],
                  ['code', 'code'],
                  ['none', t('fft.setup.unitless')],
                ]}
                onChange={(v) => change({ unit: v })}
              />
            </Row>
          )}
          <NumField
            id="fft-gain"
            label={t('fft.data.gain')}
            value={signal.gain}
            check={(v) => (v === 0 ? t('fft.setup.gainZero', { value: shown(signal.gain) }) : null)}
            onCommit={(v) => v !== null && change({ gain: v })}
          />
          <NumField id="fft-offset" label={t('fft.data.offset')} value={signal.offset} onCommit={(v) => v !== null && change({ offset: v })} />
        </>
      )}
      <NumField
        id="fft-in-gain"
        label={t('fft.setup.inputGain')}
        unit="V/V"
        value={setup.inputGain}
        min={1e-9}
        max={1e9}
        onCommit={(v) => v !== null && patch({ inputGain: v })}
      />
      <NumField id="fft-fs-scale" label={t('fft.setup.fullScale')} value={setup.fullScale} allowEmpty above={0} placeholder={t('fft.setup.none')} onCommit={(v) => patch({ fullScale: v })} />
      <NumField
        id="fft-bits"
        label={t('fft.setup.bits')}
        value={setup.bits}
        allowEmpty
        integer
        min={1}
        max={32}
        step={by1}
        placeholder={t('fft.setup.egBits')}
        onCommit={(v) => patch({ bits: v })}
      />
      <NumField
        id="fft-interleave"
        label={t('fft.setup.interleave')}
        value={setup.interleaveChannels}
        integer
        min={1}
        max={64}
        step={by1}
        onCommit={(v) => v !== null && patch({ interleaveChannels: v })}
      />
    </SetupSection>
  );
}
