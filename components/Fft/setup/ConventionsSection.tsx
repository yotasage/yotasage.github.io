// U1c-2a (P6): the Conventions section: how the headline numbers are counted, in words with each setting inline
// ("Harmonics counted: 10 (H2 to H10; MATLAB uses 6)", "☑ SNR leaves out H2–H10 (IEEE 1241)…") instead of codes, and
// the references some numbers need (the impedance for dBm, the power for the figures of merit).
import { useI18n } from '../../../lib/ui/i18n';
import { selectSetup } from '../../../lib/fft/state/store';
import { useFft } from '../fftStore';
import NumField, { by1 } from './NumField';
import { CheckRow, Hint, SetupSection, useSetupPatch } from './Section';

export default function ConventionsSection() {
  const { t } = useI18n();
  const setup = useFft(selectSetup);
  const { patch, patchConv } = useSetupPatch();
  const c = setup.conventions;
  const n = c.harmonicsCount;

  return (
    <SetupSection id="conventions">
      <NumField
        id="fft-harm-count"
        label={t('fft.setup.harmonics')}
        value={n}
        integer
        min={2}
        max={50}
        step={by1}
        onCommit={(v) => v !== null && patchConv({ harmonicsCount: v })}
        after={<Hint>{t('fft.setup.harmonicsHint', { n })}</Hint>}
      />
      <CheckRow checked={c.snrExcludesHarmonics} onChange={(v) => patchConv({ snrExcludesHarmonics: v })}>
        {t(setup.twoToneMode ? 'fft.setup.convSnrExclIm' : 'fft.setup.convSnrExcl', { n })}
      </CheckRow>
      <CheckRow checked={c.thdNegativeDb} onChange={(v) => patchConv({ thdNegativeDb: v })}>
        {t('fft.setup.convThdNeg')}
      </CheckRow>
      <CheckRow checked={c.enobFsCorrection} onChange={(v) => patchConv({ enobFsCorrection: v })}>
        {t('fft.setup.convEnobFs')}
      </CheckRow>
      <CheckRow checked={c.noiseBinCompensation} onChange={(v) => patchConv({ noiseBinCompensation: v })}>
        {t('fft.setup.convNoiseComp')}
      </CheckRow>
      <NumField
        id="fft-zref"
        label={t('fft.setup.convImpedance')}
        unit="Ω"
        value={c.refImpedanceOhm}
        min={1}
        max={1e6}
        onCommit={(v) => v !== null && patchConv({ refImpedanceOhm: v })}
      />
      <NumField
        id="fft-power"
        label={t('fft.setup.powerWatts')}
        unit="W"
        value={setup.powerWatts}
        allowEmpty
        above={0}
        placeholder={t('fft.setup.egPower')}
        onCommit={(v) => patch({ powerWatts: v })}
      />
    </SetupSection>
  );
}
