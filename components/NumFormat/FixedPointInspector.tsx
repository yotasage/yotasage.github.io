import React from 'react';

import {
  clampFixedSpec,
  decodeFixedPointRaw,
  encodeDecimalToFixedPoint,
  FIXED_POINT_PRESETS,
  generateFixedPointSnippets,
  parseFixedPointHex,
  parseFixedPointRawInt,
  toggleFixedPointBit,
} from '../../lib/numformat/fixedPoint';
import type {
  FixedOverflowMode,
  FixedPointSpec,
  FixedRoundingMode,
} from '../../lib/numformat/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/NumberFormats.module.css';

export interface FixedInspectorRequest {
  signed: boolean;
  totalBits: number;
  fracBits: number;
  input: string;
  rounding?: FixedRoundingMode;
  overflow?: FixedOverflowMode;
  seq: number;
}

interface FixedPointInspectorProps {
  quickMode: boolean;
  exampleRequest?: FixedInspectorRequest | null;
}

type FixedSnippetLang = 'c' | 'verilog' | 'python';

const DEFAULT_SPEC: FixedPointSpec = {
  signed: true,
  totalBits: 16,
  fracBits: 15,
  rounding: 'nearest-even',
  overflow: 'saturate',
};

export default function FixedPointInspector({
  quickMode,
  exampleRequest = null,
}: FixedPointInspectorProps) {
  const { t } = useI18n();
  const [spec, setSpec] = React.useState<FixedPointSpec>(DEFAULT_SPEC);
  const [decText, setDecText] = React.useState('0.5');
  const [rawUnsigned, setRawUnsigned] = React.useState<bigint>(
    () => encodeDecimalToFixedPoint(DEFAULT_SPEC, '0.5').decoded.rawUnsigned,
  );
  const [rawIntText, setRawIntText] = React.useState('16384');
  const [hexText, setHexText] = React.useState('4000');
  const [decError, setDecError] = React.useState<string | null>(null);
  const [rawError, setRawError] = React.useState<string | null>(null);
  const [hexError, setHexError] = React.useState<string | null>(null);
  const [saturated, setSaturated] = React.useState(false);
  const [wrapped, setWrapped] = React.useState(false);
  const [quantError, setQuantError] = React.useState<string | null>('0');
  const [errorLsb, setErrorLsb] = React.useState<number | null>(0);
  const [snippetLang, setSnippetLang] = React.useState<FixedSnippetLang>('c');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  const decoded = React.useMemo(() => decodeFixedPointRaw(spec, rawUnsigned), [spec, rawUnsigned]);
  const snippets = React.useMemo(() => generateFixedPointSnippets(decoded), [decoded]);

  const applyDecimalEncode = React.useCallback((nextSpec: FixedPointSpec, input: string) => {
    const clamped = clampFixedSpec(nextSpec);
    setSpec(clamped);
    setDecText(input);
    if (!input.trim()) {
      setDecError(null);
      return;
    }
    const res = encodeDecimalToFixedPoint(clamped, input);
    if (res.error) {
      setDecError(res.error);
      return;
    }
    setDecError(null);
    setRawError(null);
    setHexError(null);
    setRawUnsigned(res.decoded.rawUnsigned);
    setRawIntText(res.decoded.rawSigned.toString(10));
    setHexText(res.decoded.hex);
    setSaturated(res.saturated);
    setWrapped(res.wrapped);
    setQuantError(res.quantizationError);
    setErrorLsb(res.errorLsb);
  }, []);

  const applyRawBits = React.useCallback((nextSpec: FixedPointSpec, nextRaw: bigint) => {
    const clamped = clampFixedSpec(nextSpec);
    const next = decodeFixedPointRaw(clamped, nextRaw);
    setSpec(clamped);
    setRawUnsigned(next.rawUnsigned);
    setDecText(next.shortDecimal);
    setRawIntText(next.rawSigned.toString(10));
    setHexText(next.hex);
    setDecError(null);
    setRawError(null);
    setHexError(null);
    setSaturated(false);
    setWrapped(false);
    setQuantError('0');
    setErrorLsb(0);
  }, []);

  const lastSeqRef = React.useRef(0);
  React.useEffect(() => {
    if (!exampleRequest || exampleRequest.seq === lastSeqRef.current) return;
    lastSeqRef.current = exampleRequest.seq;
    const nextSpec: FixedPointSpec = clampFixedSpec({
      signed: exampleRequest.signed,
      totalBits: exampleRequest.totalBits,
      fracBits: exampleRequest.fracBits,
      rounding: exampleRequest.rounding ?? 'nearest-even',
      overflow: exampleRequest.overflow ?? 'saturate',
    });
    applyDecimalEncode(nextSpec, exampleRequest.input);
  }, [exampleRequest, applyDecimalEncode]);

  const updateSpec = (patch: Partial<FixedPointSpec>) => {
    const nextSpec = clampFixedSpec({ ...spec, ...patch });
    const src = decError ? decoded.exactDecimal : decText.trim() || decoded.exactDecimal;
    applyDecimalEncode(nextSpec, src);
  };

  const handleRawIntChange = (value: string) => {
    setRawIntText(value);
    if (!value.trim()) {
      setRawError(null);
      return;
    }
    const res = parseFixedPointRawInt(spec, value);
    if (res.error) {
      setRawError(res.error);
      return;
    }
    setRawError(null);
    setDecError(null);
    setHexError(null);
    setRawUnsigned(res.decoded.rawUnsigned);
    setDecText(res.decoded.shortDecimal);
    setHexText(res.decoded.hex);
    setSaturated(false);
    setWrapped(false);
    setQuantError('0');
    setErrorLsb(0);
  };

  const handleHexChange = (value: string) => {
    setHexText(value);
    if (!value.trim()) {
      setHexError(null);
      return;
    }
    const res = parseFixedPointHex(spec, value);
    if (res.error) {
      setHexError(res.error);
      return;
    }
    setHexError(null);
    setDecError(null);
    setRawError(null);
    setRawUnsigned(res.decoded.rawUnsigned);
    setDecText(res.decoded.shortDecimal);
    setRawIntText(res.decoded.rawSigned.toString(10));
    setSaturated(false);
    setWrapped(false);
    setQuantError('0');
    setErrorLsb(0);
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1400);
  };

  const maxFrac = spec.totalBits - (spec.signed ? 1 : 0);
  const signCount = spec.signed ? 1 : 0;

  return (
    <div className={styles.stack}>
      {/* Q-format configuration & presets */}
      <section className={styles.card} aria-label={t('nf.fixed.presetsLabel')}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>
              {decoded.tiNotation}
              {spec.signed ? ` / ${decoded.armNotation}` : ''} ({spec.totalBits}-bit)
            </h2>
            <p className={styles.cardSub}>
              {t('nf.fixed.notationNote', {
                ti: decoded.tiNotation,
                arm: decoded.armNotation,
                signCount,
                intBits: decoded.intBits,
                fracBits: spec.fracBits,
              })}
            </p>
          </div>

          <div className={styles.segmented} role="group" aria-label={t('nf.fixed.signed')}>
            <button
              type="button"
              className={[styles.segBtn, spec.signed ? styles.segBtnActive : ''].filter(Boolean).join(' ')}
              onClick={() => updateSpec({ signed: true })}
            >
              {t('nf.fixed.signed')}
            </button>
            <button
              type="button"
              className={[styles.segBtn, !spec.signed ? styles.segBtnActive : ''].filter(Boolean).join(' ')}
              onClick={() => updateSpec({ signed: false })}
            >
              {t('nf.fixed.unsigned')}
            </button>
          </div>
        </div>

        <div className={styles.presetRow} role="group" aria-label={t('nf.fixed.presetsLabel')}>
          {FIXED_POINT_PRESETS.map((preset) => {
            const active =
              preset.signed === spec.signed &&
              preset.totalBits === spec.totalBits &&
              preset.fracBits === spec.fracBits;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.useCase}
                className={[styles.buttonSmall, active ? styles.buttonActive : ''].filter(Boolean).join(' ')}
                onClick={() =>
                  updateSpec({
                    signed: preset.signed,
                    totalBits: preset.totalBits,
                    fracBits: preset.fracBits,
                  })
                }
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className={styles.qConfigGrid}>
          <div className={styles.field}>
            <label htmlFor="nf-q-width" className={styles.fieldLabel}>
              <span>{t('nf.fixed.wordWidth')}</span>
              <span>2–64</span>
            </label>
            <input
              id="nf-q-width"
              type="number"
              min={2}
              max={64}
              className={styles.monoInput}
              value={spec.totalBits}
              onChange={(e) => {
                const v = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(v)) updateSpec({ totalBits: v });
              }}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="nf-q-frac" className={styles.fieldLabel}>
              <span>{t('nf.fixed.fracBits')}</span>
              <span>0–{maxFrac}</span>
            </label>
            <input
              id="nf-q-frac"
              type="number"
              min={0}
              max={maxFrac}
              className={styles.monoInput}
              value={spec.fracBits}
              onChange={(e) => {
                const v = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(v)) updateSpec({ fracBits: v });
              }}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="nf-q-round" className={styles.fieldLabel}>
              <span>{t('nf.fixed.rounding')}</span>
            </label>
            <select
              id="nf-q-round"
              className={styles.selectInput}
              value={spec.rounding}
              onChange={(e) => updateSpec({ rounding: e.target.value as FixedRoundingMode })}
            >
              <option value="nearest-even">{t('nf.fixed.round.nearestEven')}</option>
              <option value="nearest-half-up">{t('nf.fixed.round.nearestHalfUp')}</option>
              <option value="floor">{t('nf.fixed.round.floor')}</option>
              <option value="trunc">{t('nf.fixed.round.trunc')}</option>
              <option value="ceil">{t('nf.fixed.round.ceil')}</option>
            </select>
          </div>

          <div className={styles.field}>
            <label htmlFor="nf-q-ovf" className={styles.fieldLabel}>
              <span>{t('nf.fixed.overflow')}</span>
            </label>
            <select
              id="nf-q-ovf"
              className={styles.selectInput}
              value={spec.overflow}
              onChange={(e) => updateSpec({ overflow: e.target.value as FixedOverflowMode })}
            >
              <option value="saturate">{t('nf.fixed.ovf.saturate')}</option>
              <option value="wrap">{t('nf.fixed.ovf.wrap')}</option>
            </select>
          </div>
        </div>
      </section>

      {/* Bidirectional value inputs */}
      <section className={styles.card} aria-label={t('nf.fixed.decimalInput')}>
        <div className={styles.inputGridThree}>
          <div className={styles.field}>
            <label htmlFor="nf-fixed-dec" className={styles.fieldLabel}>
              <span>{t('nf.fixed.decimalInput')}</span>
            </label>
            <input
              id="nf-fixed-dec"
              type="text"
              className={[styles.monoInput, decError ? styles.monoInputError : ''].filter(Boolean).join(' ')}
              value={decText}
              onChange={(e) => applyDecimalEncode(spec, e.target.value)}
              spellCheck={false}
              autoComplete="off"
              data-testid="fixed-decimal-input"
            />
            {decError && <span className={styles.fieldError}>{decError}</span>}
          </div>

          <div className={styles.field}>
            <label htmlFor="nf-fixed-raw" className={styles.fieldLabel}>
              <span>{t('nf.fixed.rawIntInput')}</span>
              <button
                type="button"
                className={styles.buttonSmall}
                onClick={() => handleCopy('raw', decoded.rawSigned.toString(10))}
              >
                {copiedKey === 'raw' ? t('nf.float.copied') : t('nf.float.copy')}
              </button>
            </label>
            <input
              id="nf-fixed-raw"
              type="text"
              className={[styles.monoInput, rawError ? styles.monoInputError : ''].filter(Boolean).join(' ')}
              value={rawIntText}
              onChange={(e) => handleRawIntChange(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              data-testid="fixed-raw-input"
            />
            {rawError && <span className={styles.fieldError}>{rawError}</span>}
          </div>

          <div className={styles.field}>
            <label htmlFor="nf-fixed-hex" className={styles.fieldLabel}>
              <span>{t('nf.fixed.hexInput')}</span>
              <button
                type="button"
                className={styles.buttonSmall}
                onClick={() => handleCopy('qhex', `0x${decoded.hex}`)}
              >
                {copiedKey === 'qhex' ? t('nf.float.copied') : `0x${decoded.hex}`}
              </button>
            </label>
            <input
              id="nf-fixed-hex"
              type="text"
              className={[styles.monoInput, hexError ? styles.monoInputError : ''].filter(Boolean).join(' ')}
              value={hexText}
              onChange={(e) => handleHexChange(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              data-testid="fixed-hex-input"
            />
            {hexError && <span className={styles.fieldError}>{hexError}</span>}
          </div>
        </div>

        {saturated && (
          <div className={styles.alertWarn} data-testid="fixed-overflow-warn">
            {t('nf.fixed.saturatedWarn')}
          </div>
        )}
        {wrapped && (
          <div className={styles.alertWarn} data-testid="fixed-overflow-warn">
            {t('nf.fixed.wrappedWarn')}
          </div>
        )}
      </section>

      {/* Interactive fixed-point bit strip & metrics */}
      <section className={styles.card} aria-label={t('nf.fixed.bitStripTitle')}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>{t('nf.fixed.bitStripTitle')}</h2>
            <div className={styles.bitLegendRow} style={{ marginTop: 6 }}>
              {spec.signed && (
                <span className={styles.legendItem}>
                  <span className={`${styles.legendSwatch} ${styles.swatchSign}`} />
                  {t('nf.fixed.signBit')} (1b)
                </span>
              )}
              {decoded.intBits > 0 && (
                <span className={styles.legendItem}>
                  <span className={`${styles.legendSwatch} ${styles.swatchExp}`} />
                  {t('nf.fixed.intField')} ({decoded.intBits}b)
                </span>
              )}
              {spec.fracBits > 0 && (
                <span className={styles.legendItem}>
                  <span className={`${styles.legendSwatch} ${styles.swatchMant}`} />
                  {t('nf.fixed.fracField')} ({spec.fracBits}b)
                </span>
              )}
            </div>
          </div>

          <div className={styles.inlineRow}>
            <button
              type="button"
              className={styles.buttonSmall}
              onClick={() => applyRawBits(spec, rawUnsigned - 1n)}
            >
              −1 LSB
            </button>
            <button
              type="button"
              className={styles.buttonSmall}
              onClick={() => applyRawBits(spec, rawUnsigned + 1n)}
            >
              +1 LSB
            </button>
            <button
              type="button"
              className={styles.buttonSmall}
              onClick={() => applyRawBits(spec, 0n)}
            >
              {t('nf.float.zero')}
            </button>
          </div>
        </div>

        <div className={styles.bitStripWrap} data-testid="fixed-bit-strip">
          {spec.signed && (
            <div className={styles.bitGroup}>
              <div className={`${styles.bitGroupHeader} ${styles.bitGroupHeaderSign}`}>
                <span>{t('nf.fixed.signBit')}</span>
                <span className={styles.bitGroupMeta}>−2^{decoded.intBits}</span>
              </div>
              <div className={styles.bitCells}>
                <div className={styles.bitCellCol}>
                  <button
                    type="button"
                    aria-pressed={decoded.binaryGrouped.sign === '1'}
                    aria-label={`Sign bit ${spec.totalBits - 1}, currently ${decoded.binaryGrouped.sign}`}
                    className={[
                      styles.bitBtn,
                      styles.bitBtnSign,
                      decoded.binaryGrouped.sign === '1' ? styles.bitBtnSignOn : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() =>
                      applyRawBits(spec, toggleFixedPointBit(spec, rawUnsigned, spec.totalBits - 1))
                    }
                  >
                    {decoded.binaryGrouped.sign}
                  </button>
                  <span className={styles.bitIdx}>{spec.totalBits - 1}</span>
                </div>
              </div>
            </div>
          )}

          {decoded.intBits > 0 && (
            <div className={styles.bitGroup}>
              <div className={`${styles.bitGroupHeader} ${styles.bitGroupHeaderExp}`}>
                <span>{t('nf.fixed.intField')} ({decoded.intBits})</span>
              </div>
              <div className={styles.bitCells}>
                {decoded.binaryGrouped.integer.split('').map((ch, idx) => {
                  const bitIdx = spec.totalBits - 1 - signCount - idx;
                  const isOn = ch === '1';
                  const showIdx = idx === 0 || idx === decoded.intBits - 1 || bitIdx % 4 === 0;
                  return (
                    <div
                      key={bitIdx}
                      className={[
                        styles.bitCellCol,
                        bitIdx % 4 === 0 && idx < decoded.intBits - 1 ? styles.bitNibbleGap : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <button
                        type="button"
                        aria-pressed={isOn}
                        aria-label={`Integer bit ${bitIdx}, currently ${ch}`}
                        className={[styles.bitBtn, styles.bitBtnExp, isOn ? styles.bitBtnExpOn : '']
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() =>
                          applyRawBits(spec, toggleFixedPointBit(spec, rawUnsigned, bitIdx))
                        }
                      >
                        {ch}
                      </button>
                      <span className={styles.bitIdx}>{showIdx ? bitIdx : ''}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {spec.fracBits > 0 && (
            <>
              <span className={styles.radixMarker} title={t('nf.fixed.radixPoint')} aria-hidden="true">
                .
              </span>
              <div className={styles.bitGroup}>
                <div className={`${styles.bitGroupHeader} ${styles.bitGroupHeaderMant}`}>
                  <span>{t('nf.fixed.fracField')} ({spec.fracBits})</span>
                  <span className={styles.bitGroupMeta}>2⁻¹ … 2⁻{spec.fracBits}</span>
                </div>
                <div className={styles.bitCells}>
                  {decoded.binaryGrouped.fractional.split('').map((ch, idx) => {
                    const bitIdx = spec.fracBits - 1 - idx;
                    const isOn = ch === '1';
                    const showIdx = idx === 0 || idx === spec.fracBits - 1 || bitIdx % 4 === 0;
                    return (
                      <div
                        key={bitIdx}
                        className={[
                          styles.bitCellCol,
                          bitIdx % 4 === 0 && bitIdx > 0 ? styles.bitNibbleGap : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <button
                          type="button"
                          aria-pressed={isOn}
                          aria-label={`Fractional bit ${bitIdx}, currently ${ch}`}
                          className={[styles.bitBtn, styles.bitBtnMant, isOn ? styles.bitBtnMantOn : '']
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() =>
                            applyRawBits(spec, toggleFixedPointBit(spec, rawUnsigned, bitIdx))
                          }
                        >
                          {ch}
                        </button>
                        <span className={styles.bitIdx}>{showIdx ? bitIdx : ''}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Hero exact decimal */}
        <div className={styles.heroValueBox}>
          <div className={styles.heroTopRow}>
            <span className={styles.heroLabel}>{t('nf.fixed.exactValue')}</span>
            <span className={styles.categoryTag}>{decoded.tiNotation}</span>
          </div>
          <div className={styles.heroNumber} data-testid="fixed-exact-decimal">
            {decoded.exactDecimal}
          </div>
          <div className={styles.formulaLine}>
            {decoded.rawSigned.toString(10)} × 2⁻{spec.fracBits} = {decoded.rawSigned.toString(10)} / {(1n << BigInt(spec.fracBits)).toString(10)}
          </div>
        </div>

        <div className={styles.metricsGrid}>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>{t('nf.fixed.quantError')}</span>
            <span className={styles.metricVal}>
              {quantError === null
                ? '—'
                : quantError === '0'
                  ? t('nf.float.exactZeroErr')
                  : quantError}
            </span>
            {errorLsb !== null && (
              <span className={styles.metricSub}>{errorLsb.toFixed(4)} LSB</span>
            )}
          </div>

          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>{t('nf.fixed.resolution')}</span>
            <span className={styles.metricVal}>{decoded.resolutionShort}</span>
            {decoded.resolutionExact !== decoded.resolutionShort && (
              <span className={styles.metricSub}>{decoded.resolutionExact}</span>
            )}
          </div>

          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>{t('nf.fixed.range')}</span>
            <span className={styles.metricVal}>
              [{decoded.minValue}, {decoded.maxValue}]
            </span>
          </div>

          {!quickMode && (
            <div className={styles.metricBox}>
              <span className={styles.metricLabel}>{t('nf.fixed.sqnr')}</span>
              <span className={styles.metricVal}>{decoded.sqnrDb} dB</span>
              <span className={styles.metricSub}>6.02 × {spec.totalBits} + 1.76 dB</span>
            </div>
          )}
        </div>
      </section>

      {!quickMode && (
        <section className={styles.card} aria-label={t('nf.fixed.snippetsTitle')}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>{t('nf.fixed.snippetsTitle')}</h2>
            <div className={styles.inlineRow}>
              <div className={styles.segmented} role="group" aria-label={t('nf.fixed.snippetsTitle')}>
                {(['c', 'verilog', 'python'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    className={[styles.segBtn, snippetLang === lang ? styles.segBtnActive : '']
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => setSnippetLang(lang)}
                  >
                    {lang === 'c' ? 'C' : lang === 'verilog' ? 'Verilog' : 'Python'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={styles.buttonSmall}
                onClick={() => handleCopy('qsnippet', snippets[snippetLang])}
              >
                {copiedKey === 'qsnippet' ? t('nf.float.copied') : t('nf.float.copy')}
              </button>
            </div>
          </div>
          <pre className={styles.codeBox}>
            <code>{snippets[snippetLang]}</code>
          </pre>
        </section>
      )}
    </div>
  );
}
