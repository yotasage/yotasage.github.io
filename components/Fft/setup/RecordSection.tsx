// U1c-2a: the Record section: fs, N with the coherence home under it (U4c-1, P2, D37: CoherenceBox with "Snap to
// integer cycles", "Coherent setup…" and the Simulation setup link; P42), the start sample, the resampling method when the time grid needs it; Δf in the header. D18's chips say when fs or N followed the
// data, with the way back to the visitor's own value. X2d-2: the Auto marks under fs and N (./AutoMark.tsx through
// ./WindowSection's lazy `AutoMark`), after the D18 chips.
import { useI18n } from '../../../lib/ui/i18n';
import type { AnalysisResult } from '../../../lib/fft/types';
import { FFT_N } from '../../../lib/dsp/limits';
import { fmtSi } from '../../../lib/fft/format';
import { MAX_FFT_N, plannedLength } from '../../../lib/fft/metrics/setupDefaults';
import { selectActiveDataset, selectSetup, type FftState } from '../../../lib/fft/state/store';
import PlSelect from '../../Plotter/PlSelect';
import { useFft, useStore } from '../fftStore';
import NumField, { by1, byPow2, shown } from './NumField';
import { Row, SetupSection, useSetupPatch } from './Section';
import CoherenceBox from './CoherenceBox';
import { AutoMark } from './WindowSection';
import s from '../../../styles/FftSetup.module.css';

const selectFollowed = (st: FftState) => st.history.present.followed;
const selectRows = (st: FftState) => selectActiveDataset(st)?.rows ?? 16384;

/** fs without trailing zeros: "100 MHz". */
const fsText = (v: number) => fmtSi(v, 'Hz', 7);

export default function RecordSection({ result, onSnapIntegerCycles, onOpenCoherent }: { result: AnalysisResult | null; onSnapIntegerCycles: () => boolean; onOpenCoherent: () => void }) {
  const { t } = useI18n();
  const store = useStore();
  const setup = useFft(selectSetup);
  const followed = useFft(selectFollowed);
  const maxRows = useFft(selectRows);
  const { patch } = useSetupPatch();
  const backToOwn = (field: 'fs' | 'n') => store.dispatch({ type: 'followBack', field });

  // E39: N cut by the record or the transform's limit, said under the field.
  const nUsed = plannedLength(maxRows, setup);
  const rowsLeft = maxRows - Math.max(0, Math.floor(setup.start));
  const nNote =
    nUsed < setup.n
      ? setup.estimator !== 'welch' && nUsed === MAX_FFT_N && rowsLeft > MAX_FFT_N
        ? t('fft.field.cutFft', { max: shown(MAX_FFT_N), used: shown(nUsed) })
        : t('fft.field.cutRecord', { used: shown(nUsed) })
      : null;
  const needsResample = result?.timeGrid.kind === 'nonuniform' || result?.timeGrid.kind === 'gaps';

  const chip = (key: 'fs' | 'n', label: string, own: string) => (
    <div className={s.chips}>
      <span className={s.chip} data-testid={`fft-chip-${key}`}>
        {label}
      </span>
      <button type="button" className={s.chipBtn} title={t('fft.chip.useTitle')} onClick={() => backToOwn(key)}>
        {t('fft.chip.use', { value: own })}
      </button>
    </div>
  );

  return (
    <SetupSection id="record" extra={result ? `Δf ${fmtSi(result.spectrum.df, 'Hz', 4)}` : undefined}>
      <NumField
        id="fft-fs"
        label={t('fft.setup.fs')}
        unit="Hz"
        value={setup.fs}
        above={0}
        max={1e15}
        onCommit={(v) => v !== null && patch({ fs: v })}
        after={
          <>
            {followed.fs && chip('fs', t('fft.chip.fs'), fsText(followed.fs.own))}
            <AutoMark id="fs" result={result} />
          </>
        }
      />
      <NumField
        id="fft-n"
        label={t('fft.setup.n')}
        value={setup.n}
        integer
        min={FFT_N.min}
        max={Math.max(FFT_N.min, maxRows)}
        step={byPow2}
        note={nNote}
        onCommit={(v) => v !== null && patch({ n: v })}
        after={
          <>
            {followed.n && chip('n', t('fft.chip.n'), shown(followed.n.own))}
            <AutoMark id="n" result={result} />
          </>
        }
      />
      <CoherenceBox result={result} onSnap={onSnapIntegerCycles} onOpenCoherent={onOpenCoherent} />
      <NumField
        id="fft-start"
        label={t('fft.setup.start')}
        value={setup.start}
        integer
        min={0}
        max={Math.max(0, maxRows - FFT_N.min)}
        step={by1}
        onCommit={(v) => v !== null && patch({ start: v })}
      />
      {needsResample && (
        <Row label={t('fft.setup.resampleMethod')}>
          <PlSelect
            value={setup.resampleMethod}
            ariaLabel={t('fft.setup.resampleMethod')}
            testId="fft-rs-method"
            options={[
              ['cubic', t('fft.setup.resampleCubic')],
              ['linear', t('fft.setup.resampleLinear')],
            ]}
            onChange={(v) => patch({ resampleMethod: v })}
          />
        </Row>
      )}
    </SetupSection>
  );
}
