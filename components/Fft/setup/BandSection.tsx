// U1c-2a: the Band section: the analysis band [f1, f2] (empty is DC to Nyquist) and the two-tone IMD mode, the two
// settings that decide which part of the spectrum is the signal; they change the numbers, not the spectrum.
import { useI18n } from '../../../lib/ui/i18n';
import { formatSi } from '../../../lib/fft/metrics/analyze';
import { selectSetup } from '../../../lib/fft/state/store';
import { useFft } from '../fftStore';
import NumField, { shown } from './NumField';
import { CheckRow, SetupSection, useSetupPatch } from './Section';

export default function BandSection() {
  const { t } = useI18n();
  const setup = useFft(selectSetup);
  const { patch } = useSetupPatch();
  const nyq = setup.fs / 2;
  const pastNyq = (v: number | null) => (v !== null && v > nyq ? t('fft.field.cutNyquist', { nyq: formatSi(nyq, 'Hz', 4) }) : null);
  const lo = setup.band ? setup.band[0] : null;
  const hi = setup.band ? setup.band[1] : null;

  return (
    <SetupSection id="band">
      <NumField
        id="fft-band-lo"
        label={t('fft.setup.bandF1')}
        unit="Hz"
        value={lo}
        allowEmpty
        min={0}
        max={nyq}
        placeholder="0"
        check={(v) => (hi !== null && v >= hi ? t('fft.field.bandBelow', { f2: formatSi(hi, 'Hz', 4), value: lo === null ? '0' : shown(lo) }) : null)}
        note={pastNyq(lo)}
        onCommit={(v) => {
          if (v === null || v === 0) patch({ band: hi === null || hi >= nyq ? null : [0, hi] });
          else patch({ band: [v, hi ?? nyq] });
        }}
      />
      <NumField
        id="fft-band-hi"
        label={t('fft.setup.bandF2')}
        unit="Hz"
        value={hi}
        allowEmpty
        above={0}
        max={nyq}
        placeholder={t('fft.setup.bandFull')}
        check={(v) => (lo !== null && v <= lo ? t('fft.field.bandAbove', { f1: formatSi(lo, 'Hz', 4), value: hi === null ? '—' : shown(hi) }) : null)}
        note={pastNyq(hi)}
        onCommit={(v) => {
          if (v === null) patch({ band: lo !== null && lo > 0 ? [lo, nyq] : null });
          else patch({ band: [lo ?? 0, v] });
        }}
      />
      <CheckRow checked={setup.twoToneMode} onChange={(v) => patch({ twoToneMode: v })}>
        {t('fft.setup.twoTone')}
      </CheckRow>
    </SetupSection>
  );
}
