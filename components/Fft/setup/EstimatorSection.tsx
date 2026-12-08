// U1c-2a: the Estimator section: DFT, Welch (segments and overlap) or the zoom FFT (its span).
import { useI18n } from '../../../lib/ui/i18n';
import type { EstimatorKind } from '../../../lib/fft/types';
import { welchLayout } from '../../../lib/dsp/welch';
import { WELCH_SEGMENTS } from '../../../lib/dsp/limits';
import { formatSi } from '../../../lib/fft/metrics/analyze';
import { plannedLength } from '../../../lib/fft/metrics/record';
import { selectActiveDataset, selectSetup, type FftState } from '../../../lib/fft/state/store';
import PlSelect from '../../Plotter/PlSelect';
import { useFft } from '../fftStore';
import NumField, { by1, shown } from './NumField';
import { Row, SetupSection, useSetupPatch } from './Section';

const selectRows = (st: FftState) => selectActiveDataset(st)?.rows ?? 16384;

export default function EstimatorSection() {
  const { t } = useI18n();
  const setup = useFft(selectSetup);
  const maxRows = useFft(selectRows);
  const { patch } = useSetupPatch();

  const welch = setup.estimator === 'welch' ? welchLayout(plannedLength(maxRows, setup), setup.welchSegments, setup.welchOverlap) : null;
  const segNote =
    welch && welch.count < setup.welchSegments ? t('fft.field.cutSegments', { count: welch.count, len: shown(welch.segLen) }) : null;
  const nyq = setup.fs / 2;
  const pastNyq = (v: number | null) => (v !== null && v > nyq ? t('fft.field.cutCzt', { nyq: formatSi(nyq, 'Hz', 4) }) : null);

  return (
    <SetupSection id="estimator">
      <Row label={t('fft.setup.estimator')}>
        <PlSelect<EstimatorKind>
          value={setup.estimator}
          ariaLabel={t('fft.setup.estimator')}
          testId="fft-est"
          options={[
            ['dft', t('fft.setup.estDft')],
            ['welch', t('fft.setup.estWelch')],
            ['czt', t('fft.setup.estCzt')],
          ]}
          onChange={(v) => patch({ estimator: v })}
        />
      </Row>
      {setup.estimator === 'welch' && (
        <>
          <NumField
            id="fft-w-seg"
            label={t('fft.setup.welchSegments')}
            value={setup.welchSegments}
            integer
            min={WELCH_SEGMENTS.min}
            max={WELCH_SEGMENTS.max}
            step={by1}
            note={segNote}
            onCommit={(v) => v !== null && patch({ welchSegments: v })}
          />
          <Row label={t('fft.setup.welchOverlap')}>
            <PlSelect<number>
              value={setup.welchOverlap}
              ariaLabel={t('fft.setup.welchOverlap')}
              testId="fft-w-ov"
              options={[
                [0, t('fft.setup.overlapNone')],
                [0.25, '25 %'],
                [0.5, '50 %'],
                [0.75, '75 %'],
              ]}
              onChange={(v) => patch({ welchOverlap: v })}
            />
          </Row>
        </>
      )}
      {setup.estimator === 'czt' && (
        <>
          <NumField
            id="fft-czt-f1"
            label={t('fft.setup.cztF1')}
            unit="Hz"
            value={setup.cztF1}
            allowEmpty
            min={0}
            placeholder={t('fft.setup.auto')}
            note={pastNyq(setup.cztF1)}
            onCommit={(v) => patch({ cztF1: v })}
          />
          <NumField
            id="fft-czt-f2"
            label={t('fft.setup.cztF2')}
            unit="Hz"
            value={setup.cztF2}
            allowEmpty
            min={0}
            placeholder={t('fft.setup.auto')}
            note={pastNyq(setup.cztF2)}
            onCommit={(v) => patch({ cztF2: v })}
          />
        </>
      )}
    </SetupSection>
  );
}
