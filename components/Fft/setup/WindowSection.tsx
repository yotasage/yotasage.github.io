// U1c-2a: the Window section: the window (Auto names the one it chose) and its parameter's slider, whose drag is one
// undo entry (the shell's useSliderGestures). X2d-2: the Auto mark under the window (./AutoMark.tsx), declared here
// for the Estimator and Record sections too.
import dynamic from 'next/dynamic';
import { useI18n } from '../../../lib/ui/i18n';
import type { AnalysisResult, WindowKind } from '../../../lib/fft/types';
import { WINDOW_CATALOGUE } from '../../../lib/dsp/windows';
import { CHEBYSHEV_DB, GAUSSIAN_SIGMA, KAISER_BETA, TUKEY_ALPHA } from '../../../lib/dsp/limits';
import { fmtField, windowShortName } from '../../../lib/fft/format';
import { selectSetup } from '../../../lib/fft/state/store';
import PlSelect, { type PlOption } from '../../Plotter/PlSelect';
import { useFft } from '../fftStore';
import { Row, SetupSection, useSetupPatch } from './Section';
import type AutoMarkComponent from './AutoMark';
import s from '../../../styles/FftSetup.module.css';

/**
 * X2d-2: a Setup field's Auto mark with its menu, a chunk of its own with lib/fft/autoChoices.ts, autoText.ts and the
 * words (the sections are in the first load); nothing while it loads.
 */
export const AutoMark = dynamic(
  // @ts-expect-error TS2835: our own files want no extension for Turbopack (CLAUDE.md).
  () => import('./AutoMark') as Promise<{ default: typeof AutoMarkComponent }>,
  { ssr: false, loading: () => null },
);

interface SliderProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  text: string;
  onChange: (v: number) => void;
}

function Slider({ id, label, value, min, max, step, text, onChange }: SliderProps) {
  return (
    <Row label={label} htmlFor={id}>
      <input id={id} className={s.range} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className={s.readout}>{text}</span>
    </Row>
  );
}

export default function WindowSection({ result }: { result: AnalysisResult | null }) {
  const { t } = useI18n();
  const setup = useFft(selectSetup);
  const { patchWin, patch } = useSetupPatch();
  const p = setup.windowParams;
  // X1b-1a: before a result (the start screen's empty page) plain "Auto": the pick needs the data.
  const auto = result ? t('fft.setup.windowAuto', { w: windowShortName(result.resolvedWindow, null, t) }) : t('fft.setup.auto');

  return (
    <SetupSection id="window">
      <Row label={t('fft.setup.window')}>
        <PlSelect<WindowKind>
          value={setup.window}
          ariaLabel={t('fft.setup.window')}
          testId="fft-window"
          options={[['auto', auto], ...WINDOW_CATALOGUE.map((w) => [w.id, t(`fft.wname.${w.id}`)] as PlOption<WindowKind>)]}
          onChange={(v) => patch({ window: v })}
        />
      </Row>
      <AutoMark id="window" result={result} />
      {setup.window === 'kaiser' && (
        <Slider id="fft-kaiser-beta" label={t('fft.setup.kaiserBeta')} value={p.kaiserBeta} min={KAISER_BETA.min} max={KAISER_BETA.max} step={0.5}
          text={fmtField(p.kaiserBeta)} onChange={(v) => patchWin({ kaiserBeta: v })} />
      )}
      {setup.window === 'chebyshev' && (
        <Slider id="fft-cheb-db" label={t('fft.setup.chebDb')} value={p.chebyshevDb} min={CHEBYSHEV_DB.min} max={CHEBYSHEV_DB.max} step={5}
          text={`${p.chebyshevDb} dB`} onChange={(v) => patchWin({ chebyshevDb: v })} />
      )}
      {setup.window === 'gaussian' && (
        <Slider id="fft-gauss-sigma" label={t('fft.setup.gaussSigma')} value={p.gaussianSigma} min={GAUSSIAN_SIGMA.min} max={GAUSSIAN_SIGMA.max} step={0.05}
          text={fmtField(p.gaussianSigma)} onChange={(v) => patchWin({ gaussianSigma: v })} />
      )}
      {setup.window === 'tukey' && (
        <Slider id="fft-tukey-alpha" label={t('fft.setup.tukeyAlpha')} value={p.tukeyAlpha} min={TUKEY_ALPHA.min} max={TUKEY_ALPHA.max} step={0.05}
          text={fmtField(p.tukeyAlpha)} onChange={(v) => patchWin({ tukeyAlpha: v })} />
      )}
    </SetupSection>
  );
}
